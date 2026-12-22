import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, call, uuid4, failNext } from './helpers.js';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { q } from '../lib/db.js';
import { POST as diagnostic } from '../api/diagnostics.js';
import { POST as track } from '../api/track.js';
import { processElevenEvent } from '../api/elevenlabs/webhook.js';
import { summary } from '../lib/report.js';

beforeEach(freshDb);
const headers = { origin: 'https://front.test' };
test('operational counts aggregate without visitor records, cookies or arbitrary fields', async () => {
  const body = { event: 'page_shell', context: 'facebook', qa: false };
  for (let i=0;i<2;i++) {
    const r=await call(diagnostic,'POST','/api/diagnostics',{body,headers});
    assert.equal(r.status,200); assert.equal(r.headers.get('set-cookie'),null);
  }
  const rows=await q('SELECT * FROM diagnostic_counts');
  assert.equal(rows.length,1); assert.equal(Number(rows[0].total),2);
  assert.deepEqual(Object.keys(rows[0]).sort(),['browser_context','environment','event_name','hour','is_test','total']);
  assert.equal((await q('SELECT * FROM sessions')).length,0);
  for (const extra of [{anonymous_id:uuid4()},{url:'https://private.test/?email=test@example.test'},{event:'arbitrary'},{campaign:'personal@example.test'}]) {
    assert.equal((await call(diagnostic,'POST','/api/diagnostics',{body:{...body,...extra},headers})).status,400);
  }
  assert.equal((await call(diagnostic,'POST','/api/diagnostics',{body,headers:{origin:'https://other.test'}})).status,403);
});
test('campaign load totals are independent of consent, separated from QA, and atomic with overall totals', async () => {
  const campaign='front_perfume_website_20261130';
  for (const qa of [false,true]) for (const event of ['page_shell','app_ready','page_visible']) {
    assert.equal((await call(diagnostic,'POST','/api/diagnostics',{headers,body:{event,context:'mobile',qa,campaign}})).status,200);
  }
  const report=await summary(1);
  assert.equal(report.consenting_sessions,0);
  assert.equal(report.campaign_loads.length,2);
  for (const row of report.campaign_loads) {
    assert.equal(row.campaign,campaign); assert.equal(row.html_loaded,1);
    assert.equal(row.app_ready,1); assert.equal(row.page_visible,1);
  }
  failNext(/INSERT INTO diagnostic_campaign_counts/);
  assert.equal((await call(diagnostic,'POST','/api/diagnostics',{headers,body:{event:'page_shell',context:'mobile',qa:false,campaign}})).status,500);
  const totals=await q("SELECT total FROM diagnostic_counts WHERE event_name='page_shell' AND NOT is_test");
  assert.equal(Number(totals[0].total),1);
});
test('browser sends only allowlisted campaign labels and counts a visible ready page once', () => {
  const source=readFileSync(new URL('../assets/diagnostics.js',import.meta.url),'utf8');
  for (const tag of ['front_perfume_website_20261130','private@example.test']) {
    const requests=[], listeners={};
    const document={readyState:'complete',visibilityState:'hidden',addEventListener:(name,fn)=>{listeners[name]=fn;}};
    const window={};
    runInNewContext(source,{window,document,URLSearchParams,location:{search:'?utm_source=qa&utm_campaign='+encodeURIComponent(tag)+'&fbclid=private-click-id'},navigator:{userAgent:'iPhone FBAV/400'},requestAnimationFrame:fn=>fn(),fetch:(url,opts)=>{requests.push(JSON.parse(opts.body));return Promise.resolve();}});
    window.FRONT.diagnostic('app_ready');
    assert.equal(requests.length,2);
    document.visibilityState='visible';listeners.visibilitychange();listeners.visibilitychange();
    window.FRONT.diagnostic('app_ready');
    assert.equal(requests.length,3);
    assert.equal(requests[2].event,'page_visible');
    for (const request of requests) {
      assert.deepEqual(Object.keys(request).sort(),['campaign','context','event','qa']);
      assert.equal(request.campaign,tag.startsWith('front_')?tag:'other');
      assert.equal(request.qa,true);
    }
  }
});
test('WhatsApp link clicks count without consent, visitor identifiers or navigation interception', async () => {
  const source=readFileSync(new URL('../assets/diagnostics.js',import.meta.url),'utf8');
  for (const ua of ['iPhone FBAV/400','Android Instagram 400','Android Chrome/130']) {
    const requests=[], listeners={};
    runInNewContext(source,{window:{},document:{readyState:'complete',visibilityState:'hidden',addEventListener:(n,f)=>{listeners[n]=f;}},
      URLSearchParams,location:{search:'?utm_source=qa'},navigator:{userAgent:ua},requestAnimationFrame:f=>f(),
      fetch:(url,opts)=>{requests.push({url,opts,body:JSON.parse(opts.body)});return Promise.resolve();}});
    const link = { hasAttribute:k=>k==='href',getAttribute:()=>null };
    for(let i=0;i<2;i++) listeners.click({target:{closest:s=>s==='a[data-wa]'?link:null},preventDefault:()=>{throw Error('must navigate immediately');}});
    const previewLink = { hasAttribute:()=>false,getAttribute:k=>k==='aria-disabled'?'true':null };
    listeners.click({target:{closest:()=>previewLink}}); // QA previews never open WhatsApp or count synthetic CTA activations.
    const clicks=requests.filter(r=>r.body.event==='whatsapp_click');
    assert.equal(clicks.length,2);
    for(const r of clicks){
      assert.equal(r.opts.keepalive,true);assert.equal(r.opts.credentials,'omit');assert.equal(r.opts.referrerPolicy,'no-referrer');
      assert.deepEqual(Object.keys(r.body).sort(),['campaign','context','event','qa']);
      assert.equal(r.body.context,ua.includes('Instagram')?'instagram':ua.includes('FBAV')?'facebook':'mobile');
      assert.equal((await call(diagnostic,'POST','/api/diagnostics',{headers,body:r.body})).status,200);
    }
  }
  assert.equal((await q('SELECT * FROM sessions')).length,0);
  const report=await summary(1);
  assert.equal(report.campaign_loads.reduce((n,r)=>n+r.whatsapp_clicks,0),6);
});
test('report excludes marked QA, retains unknown visits, and exposes readiness independently from opening', async () => {
  for (const source of ['qa','meta']) {
    const session=uuid4();
    const r=await call(track,'POST','/api/track',{body:{consent:{analytics:'granted'},anonymous_id:uuid4(),session_id:session,
      first_touch:{utm_source:source},events:['landing_view','agent_opened',...(source==='qa'?['agent_ui_ready']:[])].map(name=>({id:uuid4(),name,at:new Date().toISOString()}))}});
    assert.equal(r.status,200);
  }
  await processElevenEvent({type:'post_call_transcription',data:{conversation_id:'qa-conversation',agent_id:'test',status:'done',
    conversation_initiation_client_data:{dynamic_variables:{front_qa:'true'}},transcript:[{role:'user',message:'QA'},{role:'agent',message:'received'}]}});
  const report=await summary(1);
  assert.equal(report.consenting_sessions,1);
  assert.equal(report.funnel.find(x=>x.key==='agent_open').count,1);
  assert.equal(report.funnel.find(x=>x.key==='agent_ui_ready').count,0);
  assert.equal(report.conversations.with_user_message,0);
  assert.equal(report.excluded_tests.sessions,1); assert.equal(report.excluded_tests.conversations,1);
  assert.equal((await q('SELECT * FROM sessions')).length,2);
  assert.equal((await q('SELECT * FROM conversations')).length,1);
});
test('detailed failure analytics still require consent and preserve retry idempotency', async () => {
  const body={consent:{analytics:'denied'},anonymous_id:uuid4(),session_id:uuid4(),events:[{id:uuid4(),name:'agent_load_failed',at:new Date().toISOString(),props:{reason:'script_timeout',email:'not-allowed'}}]};
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,0);
  body.consent.analytics='granted';
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,1);
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,0);
  const rows=await q('SELECT props FROM events');
  assert.equal(rows.length,1); assert.equal(rows[0].props.reason,'script_timeout'); assert.equal(rows[0].props.email,undefined);
});

test('Noa page counts distinguish tagged ads, untagged entry and referrals without recording identifiers',()=>{
  const source=readFileSync(new URL('../assets/diagnostics.js',import.meta.url),'utf8');
  for (const [search,referrer,expected] of [['','', 'site_direct'],['','https://instagram.com/','site_other'],['?fbclid=anonymous','', 'site_other'],['?utm_campaign=front_noa_website','', 'site_ad']]) {
    const requests=[];
    const window={};
    const document={body:{dataset:{offer:'noa'}},readyState:'complete',referrer,addEventListener(){}};
    runInNewContext(source,{window,document,URL,URLSearchParams,location:{search,origin:'https://front.test'},navigator:{userAgent:'mobile'},fetch:(_url,opts)=>{requests.push(JSON.parse(opts.body));return Promise.resolve();}});
    assert.equal(window.FRONT.noaChannel,expected);
    assert.equal(requests[0].campaign,'noa_'+expected);
    assert.deepEqual(Object.keys(requests[0]).sort(),['campaign','context','event','qa']);
  }
});

test('Noa daily comparison joins the Meta day and ad and keeps test visits and missing metrics separate',async()=>{
  const {adSignal,campaignDays,saveMetaDay}=await import('../lib/noa-measure.js');
  const day=(await q("SELECT to_char(now() AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD') AS date"))[0].date;
  for(const [event,qa] of [['server_request',false],['page_visible',false],['server_request',true]]) {
    const signal=adSignal(event,'12345000',qa);
    await q(signal.text,signal.params);
  }
  await saveMetaDay({day,ad:'12345000',outbound:3,landing:null});
  const rows=await campaignDays(1), live=rows.find(r=>!r.qa), probe=rows.find(r=>r.qa);
  assert.equal(live.outbound,3);assert.equal(live.landing,null);assert.equal(Number(live.requests),1);
  assert.equal(Number(live.visible),1);assert.equal(probe.outbound,null);
});

test('an order page reached from an experiment arm retains the anonymous ad counter',()=>{
  const source=readFileSync(new URL('../assets/diagnostics.js',import.meta.url),'utf8');
  for(const arm of ['site_ad_a','site_ad_b']) {
    const requests=[];
    const window={};
    const document={body:{dataset:{offer:'noa-order'}},readyState:'complete',visibilityState:'visible',referrer:'',addEventListener(){}};
    runInNewContext(source,{window,document,URL,URLSearchParams,location:{search:'?via='+arm+'&ad_id=12345678&test=1',pathname:'/noa-order',origin:'https://front.test'},navigator:{userAgent:'mobile'},fetch:(_url,opts)=>{requests.push(JSON.parse(opts.body));return Promise.resolve();}});
    assert.equal(requests[0].campaign,'noa_site_ad');
    assert.equal(requests[0].ad,'12345678');
    assert.equal(requests[0].qa,true);
  }
});

test('Noa anonymous playback stages work without granting analytics and keep QA separate', async () => {
  const base = {campaign:'noa_site_ad', ad:'120253469089810391', context:'mobile', qa:true};
  for (const event of ['funnel_visible','sample_click','sample_play','sample_3s','sample_complete','sample_slow','sample_error','order_view','order_ready']) {
    assert.equal((await call(diagnostic,'POST','/api/diagnostics',{headers,body:{...base,event}})).status,200);
  }
  assert.equal((await call(diagnostic,'POST','/api/diagnostics',{headers,body:{...base,event:'measured_visit'}})).data.stored,0);
  assert.equal((await q('SELECT * FROM sessions')).length,0);
  assert.equal((await q('SELECT * FROM noa_ad_counts WHERE NOT qa')).length,0);
  assert.equal((await q('SELECT * FROM noa_ad_counts WHERE qa')).length,9);
});

