import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, sql } from './helpers.js';
import { migrate, splitSql } from '../lib/db.js';
import { campaignOverview } from '../lib/noa-overview.js';
import { websiteArm } from '../assets/noa/experiment.js';
import { prepare, record } from '../scripts/noa-snapshot.js';

// Synthetic timestamps, events, buyers and amounts. No Meta or production connections.
const time = hours => new Date(Date.UTC(2025, 2, 27, 12) + hours * 3600000).toISOString();
const wa = '120253770359450391', site = '120253770514270391';
function fixture(cut = 80) {
  const flight = (campaign, start, ids) => {
    const period = {from:time(start),until:time(Math.min(start+72,cut))};
    return {campaign, activated_at:time(start), delivery:'PAUSED', is_test:false, ...period, spend_ils:'120.01',
      ads:ids.map((ad,i)=>({ad,qa:false,...period,spend_ils:i ? '60.01' : '60.00'}))};
  };
  return {account_id:'2099510930803463', source:'meta_delivery', is_test:false, checked_at:time(cut+1),
    currency:'ILS', metrics_at:time(cut), campaigns:[
      flight(wa,0,['120253770359440391','120253770446600391']),
      flight(site,1,['120253770514260391','120253770540820391'])
    ]};
}

test('ID beats a conflicting destination letter, while QA and ambiguous links get no arm', () => {
  const get = query => websiteArm(new URLSearchParams('utm_campaign=front_noa_website&'+query),'site_ad');
  assert.equal(get('ad_id=120253770514260391&utm_content=noa_hook_b'),'site_ad_a');
  assert.equal(get('ad_id=120253770540820391'),'site_ad_b');
  assert.equal(get('ad_id=120253770359440391&utm_content=noa_hook_a'),null);
  assert.equal(get('ad_id=120253770514260391&test=1'),null);
  assert.equal(get('ad_id=120253770514260391&ad_id=120253770540820391'),null);
  assert.equal(get('ad_id=52612787340323&utm_content=noa_hook_b'),'site_ad_b');
});

test('reject unverified, partial, wrong-currency, test, mixed-period and imprecise data', () => {
  for (const change of [
    x=>x.source='approval', x=>x.currency='USD', x=>x.is_test=true, x=>x.account_id='other',
    x=>x.campaigns.pop(), x=>x.campaigns[0].ads.pop(), x=>x.campaigns[0].is_test=true,
    x=>x.campaigns[0].activated_at=null, x=>x.campaigns[0].ads[0].qa=true,
    x=>x.campaigns[0].ads[0].ad=Number(x.campaigns[0].ads[0].ad),
    x=>x.campaigns[1].ads[0].ad=x.campaigns[0].ads[0].ad,
    x=>x.campaigns[1].ads[1].until=time(72), x=>x.campaigns[0].until=time(80),
    x=>x.campaigns[0].spend_ils='120.00', x=>x.campaigns[1].ads[0].spend_ils=null,
    x=>x.campaigns[1].ads[0].spend_ils='60.001', x=>x.metrics_at=time(90)
  ]) {
    const input=fixture();
    change(input);
    assert.throws(()=>prepare(input));
  }
});

async function setup(t) {
  await freshDb();
  await migrate();
  // Only the isolated PGlite adapter is used. Exercise the actual production seed.
  const original = process.env.FRONT_ENV;
  process.env.FRONT_ENV='production';
  t.after(()=>{process.env.FRONT_ENV=original;});
}
const metric = (data,channel)=>data.routes.find(r=>r.channel===channel).economics;
test('pending registration, independent delivery clocks, exact 72h, replay and rollback protection', async t=>{
  await setup(t);
  const pending=await campaignOverview();
  assert.equal(pending.issue,'activation');
  assert.equal(pending.currency,'ILS');
  assert.equal(pending.target_ils,60);
  assert.deepEqual(pending.registered.map(a=>[a.ad,a.arm,a.spend_ils]),[
    ['120253770514260391','site_ad_a',null],['120253770540820391','site_ad_b',null],
    ['120253770359440391','wa_ad_a',null],['120253770446600391','wa_ad_b',null]
  ]);
  const old = await sql("SELECT * FROM noa_media_flights WHERE campaign LIKE '526%' ORDER BY campaign");
  const initial=fixture();
  initial.metrics_at=null;
  for (const f of initial.campaigns) for (const r of [f,...f.ads]) r.spend_ils=null;
  await record(initial);
  assert.equal(metric(await campaignOverview(),'wa_ad_a').spend_ils,null);
  await record(fixture());
  await record(fixture());
  const script=readFileSync(new URL('../db/migrations/030_noa_verified_flights.sql',import.meta.url),'utf8');
  for (const stmt of splitSql(script)) await sql(stmt);
  const data=await campaignOverview();
  assert.equal(data.flights.length,2);
  assert.deepEqual(data.registered.map(a=>a.spend_ils),[60,60.01,60,60.01]);
  for (const f of data.flights) {
    assert.equal(+new Date(f.ends_at)-Date.parse(f.starts_at),72*3600000);
    assert.equal(f.budget_ils,null);
    assert.equal(new Date(f.metrics_at).toISOString(),time(f.campaign===wa?72:73));
  }
  assert.deepEqual(old,await sql("SELECT * FROM noa_media_flights WHERE campaign LIKE '526%' ORDER BY campaign"));
  await assert.rejects(record(fixture(2)),/Blocked/);
  await assert.rejects(record(initial),/Blocked/);
  await sql("UPDATE noa_campaign_ads SET qa=true WHERE ad='120253770540820391'");
  const update=fixture();
  update.campaigns[0].spend_ils='61.01';
  update.campaigns[0].ads[0].spend_ils='1.00';
  await assert.rejects(record(update),/Blocked/);
  assert.equal((await campaignOverview()).issue,'mapping');
  assert.equal(Number((await sql('SELECT spend_ils FROM noa_media_flights WHERE campaign=$1',[wa]))[0].spend_ils),120.01);
  await sql("UPDATE noa_campaign_ads SET qa=false,spend_ils=NULL WHERE ad='120253770540820391'");
  const missing=await campaignOverview();
  assert.ok(missing.routes.every(r=>r.economics.spend_ils===null));
  assert.ok(missing.registered.every(a=>a.spend_ils===null));
});

test('both route windows exclude pre-start, exact end, tests and repeats from CAC', async t=>{
  await setup(t);
  await record(fixture(5));
  async function order(id,person,arm,hour,qa=false) {
    await sql("INSERT INTO wa_chats(environment,contact_id) VALUES ('production',$1) ON CONFLICT DO NOTHING",[person]);
    await sql(`INSERT INTO wa_messages(environment,id,contact_id,direction,message_at,status,noa_channel,is_test)
      VALUES ('production',$1,$2,'in',$3,'received',$4,$5)`,[id,person,time(hour),arm,qa]);
    await sql(`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,noa_channel,status,paid_at)
      VALUES ($1,'xx','production',590,'ILS','noa_590',$2,'paid',$3)`,[id,arm,time(hour)]);
    await sql(`INSERT INTO wa_checkout_links(id,environment,contact_id,order_id,product,noa_channel,noa_approval_id)
      VALUES (gen_random_uuid(),'production',$1,$2,'noa_590',$3,$2)`,[person,id,arm]);
  }
  for (const arm of ['site_ad_a','site_ad_b','wa_ad_a','wa_ad_b']) {
    const start=arm.startsWith('site') ? 1 : 0;
    await order(arm,arm,arm,start);
    await order('again'+arm,arm,arm,start+1);
    await order('early'+arm,'early'+arm,arm,start-0.5);
    await order('late'+arm,'late'+arm,arm,start+72);
    await order('test'+arm,'test'+arm,arm,start+1,true);
    await order('qa'+arm,'qa'+arm,arm,start+1);
  }
  await sql(`UPDATE orders SET attribution='{"first":{"utm_source":"QA"}}' WHERE order_id LIKE 'qa%'`);
  await order('at-cutoff','cutoff','wa_ad_a',5);
  await order('pre-existing','return','site_ad_a',-10);
  await order('returning','return','site_ad_a',2);
  const partial=await campaignOverview();
  assert.equal(metric(partial,'wa_ad_a').new_buyers,1);
  assert.equal(metric(partial,'site_ad_a').buyers,2);
  for (const r of partial.routes.filter(r=>/_[ab]$/.test(r.channel))) {
    assert.equal(r.economics.new_buyers,1);
    assert.equal(r.economics.within_target,r.channel.endsWith('_a'));
  }
  await record(fixture());
  const end=await campaignOverview();
  assert.equal(metric(end,'wa_ad_a').new_buyers,2);
  assert.equal(metric(end,'wa_ad_b').paid_orders,2);
  assert.equal(metric(end,'site_ad_b').paid_orders,2);
  assert.equal(metric(end,'site_ad_a').new_buyers,1);
  assert.equal(metric(end,'site_ad_a').cac_ils,60);
  assert.equal(metric(end,'site_ad_b').cac_ils,60.01);
});
