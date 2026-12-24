import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql } from './helpers.js';
import { migrate } from '../lib/db.js';
import { campaigns } from '../assets/noa/experiment.js';
import { activation, syncNoaSpend } from '../lib/noa-meta-sync.js';
import { campaignOverview } from '../lib/noa-overview.js';
import { GET } from '../api/cron/noa-spend.js';

const account_id='2099510930803463';
const ids=Object.keys(campaigns), hour=3600000;
const event=(object_id,at)=>({object_id,event_type:'update_campaign_run_status',
  event_time:new Date(at).toISOString(),extra_data:JSON.stringify({run_status:{old_value:2,new_value:1}})});

test('approval, another campaign and reactivation cannot start or reset the clock',()=>{
  const first=event(ids[0],1000), other=event(ids[1],3000);
  assert.equal(activation([other,{...first,event_type:'ad_review_approved'}],ids[0],0,4000),null);
  assert.equal(activation([event(ids[0],2000),first],ids[0],0,4000),1000);
  assert.equal(activation([{...first,event_type:'first_delivery_event'}],ids[0],0,4000),1000);
  assert.throws(()=>activation([first],ids[0],0,999));
});

test('hourly read-only sync on isolated Postgres, four-way reconciliation and safe failure',async t=>{
  await freshDb();
  await migrate();
  const original=globalThis.fetch, env=process.env.FRONT_ENV;
  t.after(()=>{globalThis.fetch=original;process.env.FRONT_ENV=env;delete process.env.META_ADS_READ_TOKEN;});
  const url='https://front.test/api/cron/noa-spend';
  assert.equal((await GET(new Request(url))).status,401);
  const request=()=>new Request(url,{headers:{authorization:'Bearer cron-secret'}});
  assert.equal((await (await GET(request())).json()).ran,false);
  process.env.FRONT_ENV='production';
  process.env.META_ADS_READ_TOKEN='fixture';
  const start=Math.floor(Date.now()/hour)*hour-3*hour+120000;
  const starts=ids.map((id,i)=>start+i*hour);
  let mode='off', queries=0;
  const probes=[];
  globalThis.fetch=async (url,options)=>{
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer fixture');
    assert.equal(url.origin,'https://graph.facebook.com');
    assert.ok(!url.href.includes('fixture'));
    const [,,campaign_id,path]=url.pathname.split('/');
    if(mode==='denied') return Response.json({error:{code:200,message:'fixture'}},{status:403});
    if(campaign_id==='act_'+account_id)
      return Response.json({account_id,currency:mode==='wrong'?'USD':'ILS',timezone_name:'UTC'});
    const parent=ids.find(id=>Object.hasOwn(campaigns[id].ads,campaign_id));
    if(parent) {
      assert.equal(path,'insights');
      assert.equal(url.searchParams.get('level'),'ad');
      const {since,until}=JSON.parse(url.searchParams.get('time_range'));
      probes.push(campaign_id);
      return Response.json({data:mode==='off'?[]:[{account_id,campaign_id:parent,ad_id:campaign_id,
        date_start:since,date_stop:until,account_currency:'ILS',spend:'0.00',impressions:'0'}]});
    }
    const i=ids.indexOf(campaign_id);
    assert.ok(i>=0);
    const ads=Object.keys(campaigns[campaign_id].ads);
    if(!path) return Response.json({id:campaign_id,account_id,effective_status:mode==='off'?'PAUSED':'ACTIVE',
      created_time:new Date(start-hour).toISOString()});
    if(path==='ads') return Response.json({data:ads.map(id=>({id,campaign_id,account_id}))});
    if(path==='activities' && mode==='noHistory') return Response.json({error:{code:200}},{status:403});
    if(path==='activities') return Response.json({data:mode==='off'||mode==='unknown'||(mode==='one'&&i)?
      []:[event(campaign_id,starts[i])]});
    assert.equal(path,'insights');
    queries++;
    const iso=new Date(starts[i]).toISOString(), day=iso.slice(0,10), h=iso.slice(11,13);
    const base={campaign_id,account_id,account_currency:'ILS',date_start:day,date_stop:day,impressions:'30',
      hourly_stats_aggregated_by_advertiser_time_zone:h+':00:00 - '+h+':59:59'};
    if(url.searchParams.get('level')==='campaign')
      return Response.json({data:[{...base,impressions:mode==='unreconciled'?'59':'60',spend:mode==='mismatch'?'9.20':'3.30'}]});
    const data=ads.map((ad_id,j)=>({...base,ad_id,spend:j?'2.20':'1.10'}));
    return Response.json({data:mode==='partial'&&i?data.slice(1):data});
  };
  const poll=async scenario=>{
    await sql("UPDATE noa_meta_sync SET started_at=now()-interval '1 hour'");
    mode=scenario;
    return (await syncNoaSpend()).state;
  };
  assert.equal((await (await GET(request())).json()).state,'waiting');
  assert.deepEqual(probes.sort(),ids.flatMap(id=>Object.keys(campaigns[id].ads)).sort());
  assert.ok((await campaignOverview()).registered.every(a=>a.pending.spend_ils===null && a.spend_ils===null));
  assert.equal((await syncNoaSpend()).state,'duplicate');
  assert.equal(await poll('noHistory'),'history_unavailable');
  assert.ok((await campaignOverview()).registered.every(a=>a.pending.spend_ils==='0.00' && !a.starts_at));
  assert.equal(await poll('unknown'),'awaiting_evidence');
  assert.ok((await campaignOverview()).registered.every(a=>a.pending.spend_ils==='0.00' && a.spend_ils===null));
  assert.equal(queries,0);
  assert.equal(await poll('one'),'awaiting_evidence');
  assert.equal((await campaignOverview()).registered.filter(a=>a.starts_at).length,2);
  assert.equal(queries,2);
  assert.equal((await campaignOverview()).registered.filter(a=>a.latest_ils!=null).length,2);
  assert.equal(await poll('partial'),'incomplete');
  assert.ok((await campaignOverview()).registered.every(a=>a.spend_ils===null));
  assert.equal(await poll('unreconciled'),'synced');
  const withoutViews=await campaignOverview();
  assert.ok(withoutViews.flights.every(f=>f.impressions==null));
  assert.ok(withoutViews.registered.every(a=>a.impressions==null && a.spend_ils>0));
  assert.equal(await poll('ok'),'synced');
  const result=await campaignOverview();
  assert.deepEqual(result.registered.map(a=>a.spend_ils),[1.1,2.2,1.1,2.2]);
  assert.ok(result.registered.every(a=>a.impressions===30));
  assert.ok(result.flights.every(f=>Number(f.impressions)===60));
  for(const row of result.flights) {
    assert.equal(Date.parse(row.starts_at),starts[ids.indexOf(row.campaign)]);
    assert.equal(Date.parse(row.ends_at)-Date.parse(row.starts_at),72*hour);
  }
  assert.equal(await poll('mismatch'),'mismatch');
  assert.equal(await poll('wrong'),'account');
  assert.equal(await poll('denied'),'access_required');
  const after=await campaignOverview();
  assert.equal(after.sync.state,'access_required');
  assert.ok(after.sync.last_success_at);
  assert.deepEqual(after.registered,result.registered);
  await sql('UPDATE noa_campaign_ads SET qa=true WHERE campaign=$1',[ids[0]]);
  assert.equal(await poll('ok'),'mapping');
});
