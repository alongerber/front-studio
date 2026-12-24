import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, sql } from './helpers.js';
import { migrate } from '../lib/db.js';
import { campaignOverview } from '../lib/noa-overview.js';
import { dashboardMetrics } from '../lib/noa-dashboard-view.js';
import { campaigns, experiment } from '../assets/noa/experiment.js';

const statement=readFileSync(new URL('../scripts/noa-ads-manager.sql',import.meta.url),'utf8');
const stamp=ms=>new Date(ms).toISOString();
const day=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(ms);

test('Ads Manager backup updates only a reconciled, current, non-test snapshot while native sync is down', async t=>{
  await freshDb();
  await migrate();
  const old=process.env.FRONT_ENV;
  t.after(()=>{process.env.FRONT_ENV=old;});
  process.env.FRONT_ENV='production'; // In-memory test database only.
  const now=Date.now(), start=now-7200000, last=stamp(now-3600000);
  const snapshot={
    account_id:'2099510930803463',currency:'ILS',time_zone:'Asia/Jerusalem',
    since:day(start),through:day(now-60000),observed_at:stamp(now-60000),
    total_ils:'6.60',total_impressions:200,ads:{},campaigns:{}
  };
  for(const [campaign,config] of Object.entries(campaigns)){
    snapshot.campaigns[campaign]='3.30';
    for(const [i,ad] of Object.keys(config.ads).entries()) {
      snapshot.ads[ad]={campaign,spend_ils:i?'1.10':'2.20',impressions:50};
    }
  }
  await sql(`UPDATE noa_media_flights SET starts_at=$1,ends_at=$1::timestamptz+interval '72 hours',delivery='ACTIVE',
    metrics_at=$2,checked_at=$2,spend_ils=1.00,impressions=20 WHERE experiment=$3`,[stamp(start),last,experiment]);
  await sql('UPDATE noa_campaign_ads SET metrics_at=$1,spend_ils=0.50 WHERE ad=ANY($2)',[last,Object.keys(snapshot.ads)]);
  await sql(`INSERT INTO noa_meta_sync(environment,experiment,state,reports)
    VALUES('production',$1,'access_required','{"other":"preserve"}')`,[experiment]);
  const [ad1,ad2]=Object.keys(snapshot.ads);
  const attempt=async(change=()=>{})=>{
    const copy=structuredClone(snapshot);
    change(copy);
    return sql(statement,[JSON.stringify(copy)]);
  };
  for(const mutate of [
    v=>v.currency='USD', v=>v.account_id='0',v=>v.since='2001-01-01',v=>v.through='2001-01-01',
    v=>v.time_zone='UTC',v=>v.observed_at=stamp(now+60000),v=>v.observed_at=last,
    v=>delete v.ads[ad1],v=>v.ads[ad1].campaign='bad',v=>v.ads[ad1].spend_ils='2.2',
    v=>v.ads[ad1].spend_ils='2.23',v=>v.total_ils='6.61',v=>v.total_impressions=199,
    v=>{v.ads[ad1].spend_ils='0.40';v.ads[ad2].spend_ils='2.90';},
    v=>v.campaigns[Object.keys(campaigns)[0]]='3.31',v=>v.ads.extra={...v.ads[ad1]},
  ]) assert.deepEqual(await attempt(mutate),[]);
  await sql('UPDATE noa_campaign_ads SET qa=true WHERE ad=$1',[ad1]);
  assert.deepEqual(await attempt(),[]);
  await sql('UPDATE noa_campaign_ads SET qa=false WHERE ad=$1',[ad1]);
  for(const state of ['running','synced','complete','account','mapping']){
    await sql('UPDATE noa_meta_sync SET state=$1',[state]);
    assert.deepEqual(await attempt(),[]);
  }
  await sql("UPDATE noa_meta_sync SET state='access_required'");
  assert.ok((await campaignOverview()).registered.every(a=>a.spend_ils===0.5));
  const result=await attempt();
  assert.equal(Number(result[0].ad_count),4);
  assert.equal(Number(result[0].spend_ils),6.6);
  assert.deepEqual(await attempt(),[]);
  const report=dashboardMetrics(await campaignOverview());
  assert.equal(report.sync.state,'access_required');
  assert.equal(report.sync.last_success_at,null);
  assert.equal(report.sync.ads_manager_at,snapshot.observed_at);
  assert.equal(report.sync.reports,undefined);
  assert.equal((await sql("SELECT reports->>'other' as val FROM noa_meta_sync"))[0].val,'preserve');
  assert.ok(report.registered.every(a=>a.impressions===50 && a.spend_ils===Number(snapshot.ads[a.ad].spend_ils)));
  assert.ok(report.flights.every(f=>Number(f.impressions)===100 && Number(f.spend_ils)===3.3));
  await sql("UPDATE noa_meta_sync SET reports=jsonb_set(reports,'{ads_manager,observed_at}',to_jsonb($1::text))",[last]);
  const stale=await campaignOverview();
  assert.equal(stale.sync.ads_manager_at,undefined);
  assert.ok(stale.registered.every(a=>a.impressions===undefined));
});
