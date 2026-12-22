import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg, mock, uuid4 } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as redeem } from '../api/whatsapp/checkout.js';
import { POST as anonymousOrder } from '../api/order.js';
import { POST as prepare } from '../api/noa/prepare.js';
import { POST as checkout } from '../api/paypal/create.js';
import { POST as capture } from '../api/paypal/capture.js';
import { POST as paypalHook } from '../api/paypal/webhook.js';
import { GET as storefrontConfig } from '../api/config.js';
import { unpackWarmReply } from '../lib/noa-agent.js';
import { approvedDraftCode, noaIntroduction } from '../lib/noa-warm.js';
import { campaignOverview } from '../lib/noa-overview.js';
import { effectiveStage, setStage, deliverNoa, recordNoaRevision, recordNoaDocument } from '../lib/production.js';

const site='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: וילה למסיבות רווקים';
const opening=noaIntroduction + ' מה העסק שלך מוכר?';
const a='972500008001', b='972500008002';
const scene='בקבוצת הרווקים כולם מוכנים לדאוג למוזיקה, לאלכוהול ולמצב רוח ממש טוב. אף אחד לא מוכן לכתוב את ההודעה שמתחילה בשאלה של מי הרכב הגדול ומי מביא את כולם. אחד מקליד לרגע ומוחק את ההודעה.';
const productBeat='הם מגיעים, נכנסים לתוך וילה למסיבות רווקים ומניחים את הטלפונים על אותו שולחן.';
const evidence='נכנסים לתוך וילה למסיבות רווקים';
const payoff='על השאר תחליטו בקבוצה, או שתפתחו עוד קבוצה. גם ככה כולם כבר השתקו את הראשונה.';
const payoffEvidence='כולם כבר השתקו את הראשונה';
const endCard='וילה למסיבות רווקים. שלחו הודעה עם התאריך שלכם.';
const script=[scene,productBeat,payoff,endCard,'עמד בציפיות?'].join(' ');
const req=(handler,path,body)=>call(handler,'POST',path,{body});
let sent, calls, model, review, original, seq;
beforeEach(async () => {
  await freshDb();
  Object.assign(process.env,{NOA_WARM_FLOW:'true',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',WA_CONNECTION_ID:'connection-1',
    WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret'});
  sent=[];calls=[];seq=0;original=globalThis.fetch;
  model = () => ({drafts:[]});
  review = (_payload,input) => ({reviews:input.map(draft=>({id:draft.id,issue:'pass',observation:'הקבוצה סוף סוף בוחרת מקום.',evidence,payoff_evidence:payoffEvidence,turn:'reversal'}))});
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(String(url));
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);calls.push(payload);
      if (model===null) return Response.json({error:{type:'quota'}},{status:402});
      let result;
      if (payload.response_format?.json_schema.name === 'noa_comedy_review') {
        const latest=JSON.parse(payload.messages.at(-1).content);
        result=review(payload,Array.isArray(latest) ? latest : latest.drafts);
      } else {
        result=model(payload);
      }
      return Response.json({choices:[{message:{content:JSON.stringify(result)},finish_reason:'stop'}]});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      const payload=JSON.parse(opts.body);sent.push(payload);
      return Response.json({messages:[{id:'mock-out-'+sent.length}]});
    }
    return original(url,opts);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET','WA_QA_START_CODE','NOA_WARM_METRICS_START','NOA_SITE_ADS_BY_CAMPAIGN','NOTIFY_TEST_RECIPIENTS','NOA_LAUNCH_PAUSED']) delete process.env[key];
  await pg.close();
});
async function forward(fields,id='unit-in-'+(++seq)) {
  const t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    ...fields(id,t)}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  const res=await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
  assert.equal(res.status,200,JSON.stringify(res.data));
}
async function say(text,from=a,referral=null,id) {
  await forward((key,t)=>({messages:[{id:key,from,type:'text',timestamp:t,text:{body:text},...(referral?{referral}:{})}]}),id);
  return sent.at(-1)?.text.body;
}
const draftCode = async (phone = a) => (await sql(
  'SELECT noa_draft_code FROM wa_messages WHERE contact_id=(SELECT contact_id FROM wa_chats WHERE phone=$1) AND noa_draft_code IS NOT NULL ORDER BY created_at DESC LIMIT 1',[phone]))[0]?.noa_draft_code;
const studio=()=>({reply:'',script,brief_quote:'וילה למסיבות רווקים',action_quote:'שלחו הודעה עם התאריך שלכם'});
const candidate = (overrides={}) => ({setup_goal:'החברים רוצים לבחור מקום בלי להודות שכולם השתקו את הקבוצה.',reversal:'הווילה סוגרת את ההתלבטות, אבל אף אחד לא ישמע על ההחלטה בקבוצה המקורית.',scene,product_beat:productBeat,payoff,end_card:endCard,action_quote:studio().action_quote,extra_beat:'', ...overrides});
const writer = () => ({drafts:[candidate()]});

test('end-to-end: tagged WhatsApp → revised free draft → exact approval → same checkout → verified capture and fulfillment',async()=>{
  await say(site);
  assert.equal((await sql('SELECT noa_channel FROM wa_chats'))[0].noa_channel,'site_ad_b');
  const price=await say('מה המחיר?');
  assert.match(price,/^590 ₪/);
  assert.match(price,/590 ₪ במקום 990 ₪ לעשרת העסקים הראשונים/);
  assert.equal(calls.length,0);
  model=writer;
  const first = await say('תכתבי לי תסריט מלא');
  const firstCode=await draftCode();
  assert.match(first,/עמד בציפיות\?$/u);
  assert.doesNotMatch(first,/https?:/);
  model=()=>({reply:'מחמאה לא עולה כסף. אם תרצה להפיק, השורה לאישור מחכה בטיוטה.',script:'',brief_quote:''});
  assert.doesNotMatch(await say('אהבתי, כן'),/https?:/);
  assert.doesNotMatch(await say('שלחי לי קישור לתשלום'),/https?:/);
  model=()=>({drafts:[candidate({scene:scene.replace('מוזיקה','פלייליסט')})]});
  const second=await say('תכתבי טיוטה חדשה');
  assert.match(second,/עמד בציפיות\?$/u);
  const secondCode=await draftCode();
  assert.notEqual(secondCode,firstCode);
  assert.doesNotMatch(await say('מאשר את התסריט '+firstCode),/https?:/);
  await say('היי נועה, גם אני רוצה להזמין',b);
  assert.doesNotMatch(await say('מאשר את התסריט '+secondCode,b),/https?:/);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n,0);
  const approved=await say('מאשרת את התסריט '+secondCode);
  assert.match(approved,/^590 ₪ במקום 990 ₪ לעשרת העסקים הראשונים/);
  assert.match(approved,/התסריט שאישרת הוא זה שנפיק\.$/u);
  assert.doesNotMatch(approved,/\?/u);
  const token=approved.match(/#w=([^\s]+)/u)?.[1];
  assert.ok(token);
  assert.equal((await say('מאשר את התסריט '+secondCode)).match(/#w=([^\s]+)/u)?.[1],token);
  const firstOpen=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  assert.equal(opened.order_id, firstOpen.order_id);
  assert.equal(opened.order.noa_draft_approved,true);
  assert.match(opened.order.brief.approved_script,/פלייליסט/);
  assert.equal(opened.order.brief.call_to_action,studio().action_quote);
  assert.doesNotMatch(opened.order.brief.approved_script,/590 ₪/);
  const own={order_id:opened.order_id,token:opened.token};
  assert.equal((await req(checkout,'/api/paypal/create',own)).status,409);
  assert.equal((await req(prepare,'/api/noa/prepare',{...own,name:'בדיקה',email:'unit@example.test',
    business:'בדיקת אתר',direction:'אסור לשנות',accepted:true})).data.saved,true);
  const pp=(await req(checkout,'/api/paypal/create',own)).data;
  assert.deepEqual([pp.amount,pp.currency],['590.00','ILS']);
  mock.approve(pp.id);mock.amount='590.00';
  const p={...own,paypal_order_id:pp.id};
  assert.equal((await req(capture,'/api/paypal/capture',p)).data.paid,true);
  assert.equal((await req(capture,'/api/paypal/capture',p)).data.paid,true);
  const [o]=await sql("SELECT noa_channel,brief,brief_done_at,paid_at FROM orders WHERE order_id=$1",[own.order_id]);
  assert.equal(o.noa_channel,'site_ad_b');assert.ok(o.paid_at && o.brief_done_at);
  assert.equal(o.brief.promote, script.replace('מוזיקה','פלייליסט'));
  assert.equal((await sql("SELECT count(*)::int AS n FROM events WHERE event_name='purchase_verified'"))[0].n,1);
  assert.equal((await sql("SELECT count(*)::int AS n FROM notify_outbox WHERE action='finish'"))[0].n,1);
  assert.match(await say('מאשר את התסריט '+secondCode),/כבר נקלט/);
  const metaCalls=sent.length;
  await say('מאשרת את התסריט '+secondCode,a,null,'unit-in-100');
  const delivered=sent.length;
  await say('מאשרת את התסריט '+secondCode,a,null,'unit-in-100');
  assert.equal(delivered,metaCalls+1);assert.equal(sent.length,delivered);
  assert.ok(calls.every(c=>c.model!=='openai/gpt-6.2-sol')); // sol is blocked on the free tier; 4.1/mini/gemini only
});

test('a new draft closes an already open checkout in both the buyer and provider approval paths',async()=>{
  await say(site);
  model=writer;
  await say('תכתבי תסריט');
  const first=await draftCode();
  const token=(await say('מאשרת את התסריט '+first)).match(/#w=([^\s]+)/u)?.[1];
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  const own={order_id:opened.order_id,token:opened.token};
  const details={...own,name:'בדיקה',email:'unit@example.test',business:'וילה',accepted:true};
  assert.equal((await req(prepare,'/api/noa/prepare',details)).status,200);
  const pp=(await req(checkout,'/api/paypal/create',own)).data;
  assert.ok(pp.id);
  mock.approve(pp.id);
  await say('תכתבי טיוטה חדשה');
  assert.equal((await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data.error,'draft_superseded');
  assert.equal((await req(prepare,'/api/noa/prepare',details)).data.error,'draft_superseded');
  assert.equal((await req(checkout,'/api/paypal/create',own)).data.error,'draft_superseded');
  assert.equal((await req(capture,'/api/paypal/capture',{...own,paypal_order_id:pp.id})).data.error,'draft_superseded');
  const evt={id:'stale-draft-1',event_type:'CHECKOUT.ORDER.APPROVED',resource:mock.pp.get(pp.id)};
  const signed=await call(paypalHook,'POST','/api/paypal/webhook',{body:evt,headers:{'paypal-transmission-sig':'good','paypal-cert-url':'https://api.paypal.com/cert'}});
  assert.equal(signed.status,200);
  assert.equal(mock.count(/\/capture$/u),0);
  assert.equal((await sql(`SELECT error FROM webhook_events WHERE event_id=$1`,[evt.id]))[0].error,'draft_superseded');
});

test('direct ad route keeps the draft and receipt; a pending capture enters production only after verification',async()=>{
  process.env.NOTIFY_TEST_RECIPIENTS='unit@example.test';
  const referral={source_type:'ad',source_id:'120253469095480391'};
  await say('היי, ראיתי את הסרטון של נועה. העסק שלי: וילה למסיבות רווקים',a,referral);
  model=writer;
  await say('תכתבי תסריט');
  const first=await draftCode();
  await forward(()=>({statuses:[{status:'delivered',id:'mock-out-2'}]}));
  const [draft]=await sql(`SELECT noa_draft_code,delivery_status FROM wa_messages WHERE provider_id='mock-out-2'`);
  assert.deepEqual(draft,{noa_draft_code:first,delivery_status:'delivered'});
  const close=await say('כן');
  assert.match(close,/590 ₪ במקום 990 ₪/u);
  assert.doesNotMatch(close,/\?/u);
  const token=close.match(/#w=([^\s]+)/u)?.[1];
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  const own={order_id:opened.order_id,token:opened.token};
  assert.equal((await req(prepare,'/api/noa/prepare',{...own,name:'בדיקה',email:'unit@example.test',business:'וילה',accepted:true})).status,200);
  const pp=(await req(checkout,'/api/paypal/create',own)).data;
  mock.approve(pp.id);mock.amount='590.00';mock.captureStatus='PENDING';
  const pay={...own,paypal_order_id:pp.id};
  assert.equal((await req(capture,'/api/paypal/capture',pay)).data.pending,true);
  const order=async()=>(await sql('SELECT * FROM orders WHERE order_id=$1',[own.order_id]))[0];
  assert.equal(effectiveStage(await order()).stage,null);
  mock.pp.get(pp.id).purchase_units[0].payments.captures[0].status='COMPLETED';
  await Promise.all([req(capture,'/api/paypal/capture',pay),req(capture,'/api/paypal/capture',pay)]).then(results=>{
    assert.ok(results.every(r=>r.data.paid));
  });
  const paid=await order();
  assert.equal(paid.noa_channel,'wa_ad');
  assert.equal(effectiveStage(paid).stage,'ready_for_production');
  assert.deepEqual((await sql('SELECT status FROM payments')),[{status:'COMPLETED'}]);
  assert.deepEqual((await sql(`SELECT status FROM notify_outbox WHERE action='receipt'`)),[{status:'sent'}]);
  const { data: offer } = await call(storefrontConfig,'GET','/api/config?product=noa_590');
  const receipt = mock.calls.find(request => request.url.startsWith('https://hook.make.test/') && new URLSearchParams(request.body).get('a') === 'receipt');
  assert.match(offer.delivery_time,/ביום העסקים שאחרי התשלום המאומת/);
  assert.equal(new URLSearchParams(receipt.body).get('delivery'),offer.delivery_time);
  assert.equal((await sql("SELECT count(*)::int n FROM events WHERE event_name='purchase_verified'"))[0].n,1);
  await recordNoaDocument(own.order_id,'QA-590','test');
  await setStage(own.order_id,'in_production','ready_for_production','test');
  await assert.rejects(deliverNoa(own.order_id,{url:'https://front.test/order.html',from:'in_production',checked:true},'test'),{message:'direct_mp4_required'});
  await deliverNoa(own.order_id,{url:'https://front.test/final.mp4',from:'in_production',checked:true},'test');
  await recordNoaRevision(own.order_id,'הערות מרוכזות','test');
  await assert.rejects(recordNoaRevision(own.order_id,'סבב נוסף','test'),{message:'revision_closed'});
  assert.equal((await order()).noa_accounting_ref,'QA-590');
  assert.equal((await order()).noa_delivery_url,'https://front.test/final.mp4');
});

test('handoff persists outside the message that requested it and explicit opt-out survives manual resumption',async()=>{
  await say(site);
  const before=sent.length;
  await say('אני רוצה לדבר עם אלון בבקשה');
  await say('מה המחיר');
  let chat=(await sql('SELECT * FROM wa_chats WHERE contact_id=$1',[a]))[0];
  assert.ok(chat.handoff_at);
  assert.equal(chat.handoff_reason,'requested_human');
  assert.equal(sent.length,before);
  await say('הסר אותי בבקשה');
  await sql('UPDATE wa_chats SET handoff_at=NULL,paused_until=NULL WHERE contact_id=$1',[a]);
  await say('מה המחיר');
  chat=(await sql('SELECT * FROM wa_chats WHERE contact_id=$1',[a]))[0];
  assert.ok(chat.opted_out_at);
  assert.equal(sent.length,before);
});

test('no public-pay path: URL or opening a legacy API order cannot send or create a PayPal order',async()=>{
  const o=(await req(anonymousOrder,'/api/order',{product:'noa_590',client_ref:uuid4()})).data;
  const own={order_id:o.order_id,token:o.token};
  assert.equal((await req(prepare,'/api/noa/prepare',{...own,name:'בדיקה',email:'x@example.test',
    business:'מוצר דמה',direction:'תסריט דמה',accepted:true})).data.error,'draft_approval_required');
  assert.equal((await req(checkout,'/api/paypal/create',own)).data.error,'draft_approval_required');
  assert.equal(mock.pp.size,0);
});

test('price, lost buyer, competitor, ChatGPT and failed model have bounded responses without unsolicited payment',async()=>{
  let last=await say(site);
  const ref={source_type:'ad',source_id:'111111111',headline:'נועה · פרסומת ב־590 ₪'};
  last=await say('כמה עולה',b,ref);
  assert.match(last,/590 ₪/);
  assert.equal((await sql('SELECT noa_channel FROM wa_chats WHERE contact_id=$1',[b]))[0].noa_channel,'wa_ad');
  const competitor = await say('יקר, מתחרים נותנים בדיוק אותו דבר ב־400');
  assert.match(competitor,/תסריט שנכתב לעסק שלך/u);
  assert.doesNotMatch(competitor,/400|590|https?:/u);
  assert.match(await say('יש לי ChatGPT'),/דוגמת המאפייה של FRONT/u);
  assert.doesNotMatch(sent.at(-1).text.body,/\?/u);
  assert.match(await say('לא'),/עוצרת כאן/);
  assert.equal(calls.length,0);
  model=null;
  assert.match(await say('תכתבי תסריט'),/נסי שוב/);
  assert.equal(calls.length,1);
  assert.match(await say('מה את מציעה עכשיו?'),/אנחנו FRONT/);
  assert.match(await say('לא תודה'),/לא אשלח/);
  assert.equal(calls.length,1);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n,0);
  assert.equal((await sql("SELECT count(*)::int AS n FROM wa_messages WHERE status='dispatching'"))[0].n,0);
});

test('draft validator rejects contextless script and accepts explicit opt-in; unrecognized payment text is not approval',()=>{
  const history=[{role:'user',content:site},{role:'assistant',content:'רוצה שאכתוב לך תסריט?'},{role:'user',content:'כן'}];
  assert.equal(unpackWarmReply(JSON.stringify(studio()),history).script,true);
  assert.equal(unpackWarmReply(JSON.stringify({...studio(),brief_quote:'יש בריכה אולימפית'}),history),null);
  assert.equal(unpackWarmReply(JSON.stringify({reply:'https://front.test/noa-order',script:'',brief_quote:'',action_quote:''}),history),null);
  assert.equal(approvedDraftCode('כן, תביאי קישור'),null);
  assert.equal(approvedDraftCode('מאשר את התסריט AABBCCDDEE אבל רק אם יורידו מחיר'),null);
});

test('dashboard preserves missing warm measurements; live registration enables dated journey rows',async()=>{
  await say(site);
  model=writer;
  await say('תכתבי לי טיוטה מלאה');
  await say('מאשר את התסריט ' + await draftCode());
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','543210987','site_ad',now()-interval '1 hour',now()+interval '1 hour',98,'ACTIVE',now()),
     ('test','543210988','wa_ad',now()-interval '1 hour',now()+interval '1 hour',98,'ACTIVE',now())`);
  await sql("INSERT INTO noa_ad_counts(environment,day,ad,event,qa,total) VALUES('test',(now() AT TIME ZONE 'Asia/Jerusalem')::date,'123456789','scroll_90',false,4)");
  process.env.NOA_SITE_ADS_BY_CAMPAIGN='{"543210987":["123456789","wrong-id"]}';
  const prior=await campaignOverview();
  assert.equal(prior.routes.find(r=>r.channel==='site_ad').wa_drafts,null);
  assert.equal(prior.traffic[0].landing,null);
  process.env.NOA_WARM_METRICS_START=new Date(Date.now()-7200000).toISOString();
  const ready=await campaignOverview();
  const route=ready.routes.find(r=>r.channel==='site_ad');
  assert.deepEqual([route.wa_drafts,route.wa_approvals],[1,1]);
  assert.equal(Number(ready.traffic[0].scroll_90),4);
  assert.equal(ready.routes.find(r=>r.channel==='wa_ad').wa_approvals,0);
});

test('media gets an honest words-please reply, never silence; tester phone is pilot-eligible',async()=>{
  process.env.WA_TESTER_PHONES='050-000-8001';
  await say(site);
  await forward((key,t)=>({messages:[{id:key,from:a,type:'image',timestamp:t,image:{id:'img-1'}}]}));
  assert.match(sent.at(-1).text.body,/לא רואה תמונות/);
  const [chat]=await sql('SELECT is_test,noa_pilot_eligible,handoff_at FROM wa_chats WHERE contact_id=$1',[a]);
  assert.deepEqual([chat.is_test,chat.noa_pilot_eligible,chat.handoff_at],[true,true,null]);
  delete process.env.WA_TESTER_PHONES;
});

test('opening never echoes the customer: clear intro, offer, one question', async () => {
  const { warmState, validateWarm, selectExamples } = await import('../lib/noa-warm-core.js');
  const fixed = 'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?';
  for (const history of [
    [{role:'user',content:'שלום נועה'}],
    [{role:'user',content:'שלום נועה'},{role:'assistant',content:'אז שלום נועה. לכתוב לך תסריט בחינם לקריאה?'},{role:'user',content:'איך קוראים לך?'}],
  ]) {
    const state = warmState(history);
    assert.equal(state.needsOfferExplanation, true);
    assert.equal(validateWarm(fixed, state, selectExamples(state)).ok, true);
    assert.equal(validateWarm('אז שלום נועה. לכתוב לך תסריט בחינם לקריאה?', state, selectExamples(state)).ok, false);
  }
});

test('compliment after a fresh greeting never drags the old business back', async () => {
  const { warmState, validateWarm, selectExamples, currentConversation } = await import('../lib/noa-warm-core.js');
  const { warmFallback } = await import('../lib/noa-agent.js');
  const history = [
    {role:'user',content:'חיתולים לסוסים'},
    {role:'assistant',content:'חיתולים לסוסים, מי קונה אצלך?'},
    {role:'user',content:'שלום נועה'},
    {role:'assistant',content:opening},
    {role:'user',content:'את מהממת'},
  ];
  assert.equal(currentConversation(history).length, 3);
  const state = warmState(history);
  assert.equal(state.compliment, true);
  assert.equal(state.knows, false);
  assert.equal(state.hasBusinessSignal, false);
  assert.doesNotMatch(state.facts.joined, /חיתולים|סוסים/);
  assert.match(warmFallback(state), /^תודה[^?]+איך קוראים לעסק\?$/u);
  assert.equal(validateWarm(warmFallback(state), state, selectExamples(state)).ok, true);
  assert.equal(validateWarm('חיתולים לסוסים זה לא משהו שרואים כל יום. רוצה תסריט קצר בחינם שיפתיע גם את הרוכבים הכי ותיקים?', state, selectExamples(state)).ok, false);
});

test('WhatsApp answers a personal compliment and a compound price question without generating a draft or checkout', async () => {
  await say(site);
  const callsBefore = calls.length;
  assert.match(await say('את אלופה'), /^תודה, כיף לשמוע\./u);
  const price = await say('את אלופה, מה המחיר?');
  assert.match(price, /^590 ₪/u);
  assert.doesNotMatch(price, /וילה|רווקים|https?:/u);
  assert.equal(calls.length, callsBefore);

  await say('שלום נועה');
  const callsAfterGreeting = calls.length;
  await sql(`UPDATE wa_messages SET message_at = date_trunc('second',now()) - INTERVAL '1 second' +
    CASE WHEN direction='out' THEN INTERVAL '500 milliseconds' ELSE INTERVAL '0 seconds' END`);
  assert.match(await say('את אלופה'), /^תודה[^?]+איך קוראים לעסק\?$/u);
  assert.equal(calls.length, callsAfterGreeting);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_messages WHERE noa_draft_code IS NOT NULL'))[0].n, 0);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n, 0);
});

test('a direct question pauses the sale and a later yes cannot approve a prior draft', async () => {
  assert.match(await say('היי נועה'), /מה העסק שלך מוכר\?$/u);
  assert.match(await say('אני משכיר וילה למסיבות רווקים'), /איך קוראים לעסק\?$/u);
  model=writer;
  assert.equal(await say('מקום לשישי'), script);
  assert.equal(calls.length,3);

  const info=await say('אני צריך פרטים עליכם');
  assert.match(info,/אנחנו FRONT.*עריכה.*כתוביות/u);
  assert.doesNotMatch(info,/מסיבות|תסריט קצר על זה|https?:/u);
  assert.doesNotMatch(await say('כן'),/#w=/u);
  assert.equal(await say('באיזה כלים?'), 'AI, וגם אני. אלון מנהל את ההפקה.');
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n,0);
  const code=await draftCode();
  assert.match(await say('מאשר את התסריט ' + code), /#w=/u);
});

test('a short draft uses a generated beat before the payoff and its single call to action', async () => {
  await say(site);
  const extra = 'עד שהקבוצה תחליט על השאר, לפחות יש לה מקום לדבר עליו.';
  const story = 'בקבוצת הרווקים אף אחד לא מחליט איפה נפגשים. כל פעם שעולה מקום חדש מישהו מחזיר את הדיון למוזיקה. המארגן מצמיד לקבוצה הודעה שאף אחד לא קורא.';
  model=()=>({drafts:[candidate({scene:story,extra_beat:extra})]});
  const draft = await say('תכתבי תסריט');
  assert.match(draft,/עמד בציפיות\?$/u);
  assert.ok(draft.includes(extra + ' ' + payoff));
  assert.ok(draft.split(/\s+/u).length >= 70);
  assert.equal(calls.length,3);
});

test('two invalid drafts do not create a payable script or a generic fallback', async () => {
  await say(site);
  model=()=>({drafts:[candidate({scene:scene.replace('לאלכוהול','למשלוח מהיר')})]});
  const text=await say('שם העסק שלי מקום לשישי');
  assert.match(text,/נסי שוב/u);
  assert.doesNotMatch(text,/משלוח|590|https?:/u);
  assert.equal(await draftCode(),undefined);
  assert.equal(calls.length,2);
});

test('a closing line that sends the viewer elsewhere is replaced before review', async () => {
  await say(site);
  const action='תפתחו את המגירה שלכם';
  model=()=>({drafts:[candidate({end_card:'וילה למסיבות רווקים. ' + action + '.',action_quote:action})]});
  const text=await say('תכתבי תסריט');
  assert.match(text,/פנו אלינו לפרטים\. עמד בציפיות\?$/u);
  assert.doesNotMatch(text,/תפתחו את המגירה שלכם/u);
  assert.ok(await draftCode());
  assert.equal(calls.length,3);
});

test('mentioning the product only in the closing card cannot qualify as a filmed product beat', async () => {
  await say(site);
  model=()=>({drafts:[candidate({product_beat:'אחד החברים מראה לכולם את הטלפון שלו. כולם מסתכלים וממשיכים לדבר באותו קצב.'})]});
  assert.match(await say('תכתבי תסריט'),/נסי שוב/u);
  assert.equal(await draftCode(),undefined);
  assert.equal(calls.length,2);
});

test('an approving review needs a real quote from the product action', async () => {
  await say(site);
  model=writer;
  review=(_payload,input)=>({reviews:input.map(draft=>({id:draft.id,issue:'pass',observation:'הם מתאספים אצל הכלה.',evidence:'הכלה פותחת את הדלת',payoff_evidence:payoffEvidence,turn:'reversal'}))});
  assert.match(await say('תכתבי תסריט'),/נסי שוב/u);
  assert.equal(await draftCode(),undefined);
  assert.equal(calls.length,4);
});

test('a product demonstration is not approved as a comic turn', async () => {
  await say(site);
  model=writer;
  review=(_payload,input)=>({reviews:input.map(draft=>({id:draft.id,issue:'pass',observation:'הם מצאו את מה שחיפשו.',evidence,payoff_evidence:payoffEvidence,turn:'demonstration'}))});
  assert.match(await say('תכתבי תסריט'),/נסי שוב/u);
  assert.equal(await draftCode(),undefined);
  assert.match(calls[2].messages.at(-1).content,/predictable/u);
});

test('a reader sees only the scene, and only a checked alternate becomes an approvable draft', async () => {
  await say(site);
  model=()=>({drafts:[candidate(),candidate({payoff:'החבר שמינה את עצמו לדיג׳יי מצמיד את הרמקול לכיסא שלו, כאילו זה הסיכום היחיד שהצליח לחלץ מהקבוצה.'})]});
  review = (payload,input) => {
    const incoming=JSON.parse(payload.messages.at(-1).content);
    if (Array.isArray(incoming)) {
      assert.deepEqual(Object.keys(incoming[0]),['id','scene']);
      assert.doesNotMatch(incoming[0].scene,/שלחו הודעה/u);
      return {reviews:input.map(({id})=>({id,issue:id==='A'?'predictable':'pass',observation:'המינוי העצמי מסגיר אותו בלי הסבר.',evidence,payoff_evidence:'מצמיד את הרמקול לכיסא שלו',turn:'reversal'}))};
    }
    assert.equal(incoming.brief.offer,'וילה למסיבות רווקים');
    assert.deepEqual(input.map(({id})=>id),['B']);
    assert.equal(input[0].end_card,endCard);
    return {reviews:[{id:'B',issue:'pass',observation:'הווילה נחוצה לבחירה של הקבוצה.',evidence,payoff_evidence:'מצמיד את הרמקול לכיסא שלו',turn:'reversal'}]};
  };
  const text=await say('תכתבי תסריט');
  assert.match(text,/מצמיד את הרמקול לכיסא שלו/u);
  assert.doesNotMatch(text,/השתיקו את הראשונה/u);
  assert.ok(await draftCode());
  assert.match(await say('כן'),/#w=/u);
});

test('a rejected reveal causes a different attempt and never sends the rejected draft', async () => {
  await say(site);
  model=writer;
  review=(_payload,input)=>({reviews:input.map(draft=>({id:draft.id,issue:draft.end_card?'unsupported_claim':'pass',observation:'השורה האחרונה מוסיפה יתרון שלא נמסר.',evidence,payoff_evidence:payoffEvidence,turn:'reversal'}))});
  assert.match(await say('תכתבי תסריט'),/נסי שוב/u);
  assert.equal(await draftCode(),undefined);
  assert.equal(calls.length,6);
  assert.match(calls[3].messages.at(-1).content,/unsupported_claim/u);
});

test('the tenth launch place is held by an approved link, while prior test sales do not take a place', async () => {
  await say(site);
  await sql(`INSERT INTO wa_chats(environment,contact_id,is_test)
    SELECT 'test','launch-fixture-' || n,n=10 FROM generate_series(1,10) n`);
  await sql(`INSERT INTO orders(order_id,token_hash,environment,status,amount,currency,product,paid_at)
    SELECT contact_id,'fixture-token','test','paid',590,'ILS','noa_590',now()
    FROM wa_chats WHERE contact_id LIKE 'launch-fixture-%'`);
  await sql(`INSERT INTO wa_checkout_links(id,environment,contact_id,product,order_id)
    SELECT gen_random_uuid(),'test',order_id,'noa_590',order_id FROM orders WHERE order_id LIKE 'launch-fixture-%'`);
  model=writer;
  assert.match(await say('תכתבי תסריט'),/עמד בציפיות\?$/u);
  assert.match(await say('כן'),/#w=/u);
  assert.match(await say(site,b),/איך קוראים לעסק\?$/u);
  assert.match(await say('מה המחיר?',b),/כל מקומות ההשקה תפוסים/u);
  assert.match(await say('תכתבי תסריט',b),/עמד בציפיות\?$/u);
  const full=await say('כן',b);
  assert.match(full,/כל מקומות ההשקה תפוסים/u);
  assert.doesNotMatch(full,/#w=|990 ₪/u);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links WHERE noa_draft_id IS NOT NULL'))[0].n,1);
});
