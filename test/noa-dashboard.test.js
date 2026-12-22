import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, call, basic } from './helpers.js';
import { GET } from '../api/admin/summary.js';

test('private Noa dashboard counts a sender once across paid routes and preserves absent Meta data', async () => {
  await freshDb();
  const dashboard = headers => call(GET,'GET','/api/admin/summary?view=noa',{headers});
  assert.equal((await dashboard({})).status,401);
  assert.deepEqual((await dashboard(basic())).data.flights,[]);
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','120253469086080391','site_ad',now()-interval '1 hour',now()+interval '1 day',150,'ACTIVE',now()),
    ('test','2','wa_ad',now()-interval '1 hour',now()+interval '1 day',150,'ACTIVE',now())`);
  await sql(`INSERT INTO wa_messages(environment,id,contact_id,direction,message_at,status,is_test,noa_channel)
    VALUES ('test','first','visitor','in',now()-interval '5 minutes','received',false,'site_ad'),
    ('test','second','visitor','in',now()-interval '4 minutes','received',false,'wa_ad'),
    ('test','check','tester','in',now()-interval '3 minutes','received',true,'site_ad')`);
  await sql(`INSERT INTO noa_campaign_ads(environment,campaign,ad) VALUES ('test','120253469086080391','120253469089810391')`);
  await sql(`INSERT INTO noa_ad_counts(environment,day,ad,event,qa,total)
    VALUES ('test',(now() AT TIME ZONE 'Asia/Jerusalem')::date,'120253469089810391','page_visible',false,4),
    ('test',(now() AT TIME ZONE 'Asia/Jerusalem')::date,'120253469089810391','page_visible',true,9)`);
  const r=await dashboard(basic());
  assert.equal(r.status,200);
  assert.equal(r.data.flights.length,2);
  assert.equal(r.data.flights[0].spend_ils,null);
  assert.equal(r.data.routes.find(x=>x.channel==='site_ad').contacts,1);
  assert.equal(r.data.routes.find(x=>x.channel==='wa_ad').contacts,0);
  assert.equal(Number(r.data.traffic[0].visible),4);
  assert.equal(r.data.traffic[0].outbound,null);
  assert.ok(!JSON.stringify(r.data).includes('visitor'));
});

test('the website total includes both experiment arms without counting one sender twice', async () => {
  await freshDb();
  await call(GET,'GET','/api/admin/summary?view=noa',{headers:basic()});
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','campaign-ab','site_ad',now()-interval '1 hour',now()+interval '1 day',150,'ACTIVE',now())`);
  await sql(`INSERT INTO wa_messages(environment,id,contact_id,direction,message_at,status,is_test,noa_channel)
    VALUES ('test','a1','contact-a','in',now()-interval '5 minutes','received',false,'site_ad_a'),
    ('test','b2','contact-a','in',now()-interval '3 minutes','received',false,'site_ad_b'),
    ('test','b1','contact-b','in',now()-interval '2 minutes','received',false,'site_ad_b'),
    ('test','qa','test-contact','in',now()-interval '1 minute','received',true,'site_ad_a')`);
  await sql(`INSERT INTO support_requests(client_ref,environment,email,message,source,request_kind,is_test)
    VALUES ('form-a','test','','synthetic','noa_a','contact',false),('form-b','test','','synthetic','noa_b','contact',false),
    ('form-qa','test','','synthetic','noa_b','contact',true),('form-other','test','','synthetic','noa','contact',false)`);
  const r=await call(GET,'GET','/api/admin/summary?view=noa',{headers:basic()});
  const route=channel=>r.data.routes.find(row=>row.channel===channel);
  assert.equal(route('site_ad').contacts,2);
  assert.equal(route('site_ad_a').contacts,1);
  assert.equal(route('site_ad_b').contacts,1);
  assert.equal(route('site_ad').contact_forms,2);
  assert.equal(route('site_ad_a').contact_forms,1);
  assert.equal(route('site_ad_b').contact_forms,1);
  assert.ok(!JSON.stringify(r.data).includes('contact-a'));
});

test('Clarity preserves the last measured window after a pending check, including zero and missing fields', async () => {
  await freshDb();
  await call(GET,'GET','/api/admin/summary?view=noa',{headers:basic()});
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','2','wa_ad',now()-interval '1 day',now()+interval '1 day',150,'ACTIVE',now())`);
  await sql(`INSERT INTO noa_clarity_reports(environment,project,checked_at,state,period_start,period_end,sessions,quick_back_percent)
    VALUES ('test','znr64nlhwh',now()-interval '10 minutes','ready',now()-interval '12 hours',now()-interval '11 minutes',8,0)`);
  await sql(`INSERT INTO noa_clarity_reports(environment,project,checked_at,state) VALUES ('test','znr64nlhwh',now(),'unavailable')`);
  const r = await call(GET,'GET','/api/admin/summary?view=noa',{headers:basic()});
  assert.equal(r.status,200);
  assert.equal(r.data.clarity.state,'unavailable');
  assert.equal(r.data.clarity.sessions,8);
  assert.equal(Number(r.data.clarity.quick_back_percent),0);
  assert.equal(r.data.clarity.scroll_percent,null);
  assert.ok(Date.parse(r.data.clarity.measured_at)<Date.parse(r.data.clarity.checked_at));
});

