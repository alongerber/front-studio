import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, basic, call } from './helpers.js';
import { GET } from '../api/admin/summary.js';
import { campaignIds, economics, mediaCosts } from '../lib/noa-economics.js';
import { migrate } from '../lib/db.js';

const dashboard = async () => {
  const r = await call(GET,'GET','/api/admin/summary?view=noa',{headers:basic()});
  assert.equal(r.status,200);
  return r.data;
};
const route = (data,channel) => data.routes.find(r => r.channel === channel);
const metrics = (data,channel) => route(data,channel).economics;

test('new campaign mappings use exact string IDs, reject conflicting assignments and never infer an arm', () => {
  const ads = [{campaign:'new',ad:'50000',qa:true},{campaign:'new',ad:'60000'}];
  const raw = JSON.stringify({new:['50000','70000','70000','80000','unassigned',12345,'1234567890123456789012'],old:['80000']});
  assert.deepEqual(campaignIds('new',ads,raw),['60000','70000','1234567890123456789012']);
  assert.deepEqual(campaignIds('other',ads,raw),[]);
  for (const bad of ['null','{','[]','{"new":"99999"}']) assert.deepEqual(campaignIds('new',[],bad),[]);
  assert.deepEqual(mediaCosts([{channel:'site_ad',campaign:'new',spend_ils:60,valid_snapshot:true}],[],['50000']),{site_ad:6000});
});

test('zero denominators, missing spend, repeat buyers and the exact unrounded target', () => {
  const row = {leads:4,buyers:3,new_buyers:3,checkouts:0,completed:0,paid_orders:6,unmatched:0};
  const m = economics(row,18000);
  assert.equal(m.cac_ils,60);
  assert.equal(m.within_target,true);
  assert.equal(m.cost_per_order_ils,30);
  assert.equal(m.checkout_to_paid_pct,null);
  assert.equal(economics(row,18001).within_target,false);
  assert.equal(economics(row,0).cac_ils,0);
  assert.equal(economics(row,null).within_target,null);
  assert.equal(economics(row,null).lead_to_paid_pct,75);
  assert.equal(economics({...row,new_buyers:0},6000).cac_ils,null);
  assert.equal(economics({...row,unmatched:1},6000).lead_to_paid_pct,null);
});

async function setup() {
  await freshDb();
  await migrate();
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,
    delivery,checked_at,spend_ils,metrics_at,is_test) VALUES
    ('test','new','site_ad',now()-interval '2 hours',now()+interval '1 hour',800,'ACTIVE',now(),140,now()-interval '10 minutes',false),
    ('test','direct','wa_ad',now()-interval '2 hours',now()-interval '12 minutes',800,'ACTIVE',now(),0,now(),false),
    ('test','ignore','site_ad',now()-interval '1 hour',now()+interval '1 hour',800,'ACTIVE',now(),999,now(),true)`);
  await sql(`INSERT INTO noa_campaign_ads(environment,campaign,ad,arm,spend_ils,metrics_at)
    SELECT environment,campaign,id,arm,cost,metrics_at FROM noa_media_flights CROSS JOIN
    (VALUES ('10001','site_ad_a',15),('10002','site_ad_a',45),('10003','site_ad_b',80)) ads(id,arm,cost)
    WHERE campaign='new'`);
}

test('admin compares matched cohorts, keeps live counts, removes tests and never leaks customer data', async () => {
  await setup();
  await sql(`INSERT INTO wa_chats(environment,contact_id,is_test)
    SELECT 'test',id,id='qa-chat' FROM unnest(ARRAY['buyer-secret','other','returning','qa-chat','direct','b']) id`);
  await sql(`INSERT INTO wa_messages(environment,id,contact_id,direction,message_at,status,is_test,noa_channel)
    SELECT 'test',id,person,'in',now()-mins*interval '1 minute','received',id='probe',channel FROM (VALUES
    ('one','buyer-secret',80,'site_ad_a'),('two','buyer-secret',79,'site_ad_b'),('three','other',75,'site_ad_a'),
    ('four','returning',75,'site_ad_b'),('five','qa-chat',80,'site_ad_a'),('probe','test-msg',74,'site_ad_b'),
    ('six','direct',65,'wa_ad'),('seven','b',80,'site_ad_b'),('late','live',5,'site_ad_a'),
    ('ended','after-end',11,'wa_ad'),('plain','no-arm',80,'site_ad')) v(id,person,mins,channel)`);
  await sql(`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,noa_channel,status,paid_at)
    SELECT id,'xx','test',590,'ILS','noa_590',channel,status,now()-mins*interval '1 minute' FROM (VALUES
    ('p1','site_ad_a','paid',55),('p2','site_ad_a','partially_refunded',50),('refund','site_ad_a','refunded',60),
    ('pending','site_ad_a','pending',55),('old','wa_ad','paid',180),('again','site_ad_b','paid',50),
    ('qa','site_ad_a','paid',60),('excluded','site_ad_a','paid',60),('qa-probe','site_ad_a','paid',55),
    ('new-b','site_ad_b','paid',50),('late-sale','site_ad_a','paid',3),('wa','wa_ad','paid',40),
    ('qa-touch','site_ad_a','paid',60)) v(id,channel,status,mins)`);
  await sql(`UPDATE orders SET attribution='{"last":{"utm_source":"qa"}}' WHERE order_id='qa-touch'`);
  await sql(`INSERT INTO report_exclusions VALUES ('order','excluded','QA')`);
  await sql(`INSERT INTO wa_checkout_links(id,environment,contact_id,order_id,product,noa_approval_id)
    SELECT gen_random_uuid(),'test',person,id,'noa_590',CASE WHEN id='qa-probe' THEN 'probe' END FROM (VALUES
      ('p1','buyer-secret'),('p1','buyer-secret'),('p2','buyer-secret'),('old','returning'),('again','returning'),
      ('qa','qa-chat'),('new-b','b'),('qa-probe','other'),('wa','direct')) v(id,person)`);
  await sql(`INSERT INTO events(event_id,event_name,occurred_at,order_id,channel,environment)
    SELECT id,'checkout_created',now()-interval '65 minutes',oid,'paypal',env FROM (VALUES
    ('a','p1','test'),('retry','p1','test'),('b','refund','test'),('c','qa','test'),
    ('d','excluded','test'),('e','p2','preview'),('f','qa-probe','test'),('g','qa-touch','test')) v(id,oid,env)`);
  const data = await dashboard();
  assert.equal(data.flights.length,2);
  assert.ok(!JSON.stringify(data).includes('buyer-secret'));
  const a = metrics(data,'site_ad_a'), b = metrics(data,'site_ad_b');
  assert.equal(route(data,'site_ad_a').contacts,3);
  assert.equal(route(data,'site_ad_a').paid,3);
  assert.equal(a.leads,2);
  assert.equal(a.cpl_ils,30);
  assert.equal(a.paid_orders,2);
  assert.equal(a.cost_per_order_ils,30);
  assert.equal(a.buyers,1);
  assert.equal(a.new_buyers,1);
  assert.equal(a.lead_to_paid_pct,50);
  assert.equal(a.checkouts,2);
  assert.equal(a.checkout_to_paid_pct,50);
  assert.equal(a.cac_ils,60);
  assert.equal(a.within_target,true);
  assert.equal(b.leads,2);
  assert.equal(b.lead_to_paid_pct,100);
  assert.equal(b.new_buyers,1);
  assert.equal(b.cac_ils,80);
  assert.equal(b.within_target,false);
  assert.equal(metrics(data,'site_ad').leads,5);
  assert.equal(metrics(data,'site_ad').cac_ils,70);
  assert.equal(metrics(data,'wa_ad').leads,1);
  assert.equal(metrics(data,'wa_ad').cac_ils,0);
  await sql(`UPDATE orders SET paid_at=now()-interval '30 minutes' WHERE order_id='late-sale'`);
  const incomplete = metrics(await dashboard(),'site_ad_a');
  assert.equal(incomplete.unmatched,1);
  assert.equal(incomplete.cac_ils,null);
  assert.equal(incomplete.within_target,null);
  assert.equal(incomplete.paid_orders,3);
});

test('no partial or stale splits, no QA traffic and no double credit for overlapping campaigns', async () => {
  await setup();
  await sql(`INSERT INTO noa_ad_counts(environment,day,ad,event,qa,total)
    SELECT 'test',(now() AT TIME ZONE 'Asia/Jerusalem')::date,id,'page_visible',qa,n FROM (VALUES
      ('10001',false,4),('10001',true,8),('10002',false,2),('unassigned',false,12),('90000',false,17)) v(id,qa,n)`);
  let data = await dashboard();
  assert.deepEqual(data.traffic.map(r=>Number(r.visible)),[4,2]);
  assert.equal(metrics(data,'site_ad_a').spend_ils,60);
  assert.equal(metrics(data,'site_ad_a').lead_to_paid_pct,null);
  assert.equal(metrics(data,'site_ad_a').within_target,null);
  for (const change of ['spend_ils=46','spend_ils=NULL','spend_ils=45,metrics_at=now()']) {
    await sql('UPDATE noa_campaign_ads SET '+change+" WHERE ad='10002'");
    data = await dashboard();
    assert.equal(metrics(data,'site_ad').spend_ils,140);
    assert.equal(metrics(data,'site_ad_a').spend_ils,null);
    assert.equal(metrics(data,'site_ad_b').spend_ils,null);
  }
  await sql("UPDATE noa_campaign_ads SET qa=true WHERE ad='10002'");
  data = await dashboard();
  assert.deepEqual(data.traffic.map(r=>r.ad),['10001']);
  assert.equal(metrics(data,'site_ad').spend_ils,null);
  await sql("UPDATE noa_media_flights SET is_test=false WHERE campaign='ignore'");
  assert.equal((await dashboard()).issue,'overlap');
});

test('the four cells keep direct WhatsApp spend and verified buyers separate by creative', async () => {
  await setup();
  await sql("UPDATE noa_media_flights SET spend_ils=120 WHERE campaign='direct'");
  await sql(`INSERT INTO noa_campaign_ads(environment,campaign,ad,arm,spend_ils,metrics_at)
    SELECT environment,campaign,ad,arm,spend,metrics_at FROM noa_media_flights CROSS JOIN
    (VALUES ('21001','wa_ad_a',46),('21002','wa_ad_b',74)) w(ad,arm,spend) WHERE campaign='direct'`);
  await sql(`INSERT INTO wa_chats(environment,contact_id)
    VALUES ('test','studio-buyer'),('test','carwash-buyer')`);
  await sql(`INSERT INTO wa_messages(environment,id,contact_id,direction,message_at,status,noa_channel)
    VALUES ('test','studio-start','studio-buyer','in',now()-interval '50 minutes','replied','wa_ad_a'),
           ('test','wash-start','carwash-buyer','in',now()-interval '40 minutes','replied','wa_ad_b')`);
  await sql(`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,noa_channel,status,paid_at)
    VALUES ('studio-paid','xx','test',590,'ILS','noa_590','wa_ad_a','paid',now()-interval '34 minutes'),
           ('wash-paid','xx','test',590,'ILS','noa_590','wa_ad_b','paid',now()-interval '28 minutes')`);
  await sql(`INSERT INTO wa_checkout_links(id,environment,contact_id,order_id,product,noa_channel)
    VALUES (gen_random_uuid(),'test','studio-buyer','studio-paid','noa_590','wa_ad_a'),
           (gen_random_uuid(),'test','carwash-buyer','wash-paid','noa_590','wa_ad_b')`);
  const data = await dashboard();
  assert.deepEqual(['wa_ad_a','site_ad_a','wa_ad_b','site_ad_b'].map(channel=>metrics(data,channel).spend_ils),[46,60,74,80]);
  assert.equal(metrics(data,'wa_ad_a').cac_ils,46);
  assert.equal(metrics(data,'wa_ad_b').cac_ils,74);
  assert.equal(metrics(data,'wa_ad').cac_ils,60);
  assert.equal(metrics(data,'wa_ad').new_buyers,2);
  assert.ok(data.flights.find(f=>f.channel==='wa_ad').has_arms);
  await sql("UPDATE noa_campaign_ads SET metrics_at=now()+interval '1 hour' WHERE ad='21002'");
  assert.equal(metrics(await dashboard(),'wa_ad_a').spend_ils,null);
});

test('the historic campaign is backfilled idempotently, with neither spend nor a guessed split', async () => {
  const { readFileSync } = await import('node:fs');
  const { splitSql } = await import('../lib/db.js');
  await setup();
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','120253469086080391','site_ad',now()-interval '12 days',now()-interval '10 days',100,'COMPLETED',now())`);
  const script = readFileSync(new URL('../db/migrations/024_noa_campaign_ads.sql',import.meta.url),'utf8');
  for (let i=0;i<2;i++) for (const statement of splitSql(script)) await sql(statement);
  const rows = await sql("SELECT arm,spend_ils FROM noa_campaign_ads WHERE campaign='120253469086080391'");
  assert.equal(rows.length,2);
  assert.ok(rows.every(r => r.arm===null && r.spend_ils===null));
});

test('unknown assignment or missing snapshot never turns a budget or total into arm spend', async () => {
  await setup();
  await sql("UPDATE noa_campaign_ads SET arm=NULL WHERE ad='10002'");
  let data = await dashboard();
  assert.equal(metrics(data,'site_ad_a').spend_ils,null);
  assert.equal(metrics(data,'site_ad_b').spend_ils,null);
  assert.equal(metrics(data,'site_ad').spend_ils,140);
  await sql("UPDATE noa_media_flights SET metrics_at=NULL WHERE campaign='new'");
  data = await dashboard();
  assert.equal(metrics(data,'site_ad').spend_ils,null);
  assert.equal(Number(data.flights.find(f => f.campaign==='new').spend_ils),140);
  await sql("UPDATE noa_media_flights SET spend_ils=NULL,metrics_at=now() WHERE campaign='new'");
  assert.equal(metrics(await dashboard(),'site_ad').spend_ils,null);
});
