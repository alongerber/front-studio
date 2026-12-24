import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, sql } from './helpers.js';
import { migrate, splitSql } from '../lib/db.js';

test('the paused four-cell experiment is registered with exact ads and arms and no spend', async () => {
  await freshDb();
  await migrate();
  const script = readFileSync(new URL('../db/migrations/028_noa_campaign_registration.sql', import.meta.url), 'utf8');
  for (const statement of splitSql(script)) await sql(statement);

  const flights = await sql(`SELECT campaign,channel,delivery,budget_ils,spend_ils,metrics_at,is_test,
      extract(epoch FROM ends_at-starts_at)/3600 AS hours
    FROM noa_media_flights WHERE environment='production' AND campaign IN ('52612780302723','52612780317123') ORDER BY channel`);
  assert.deepEqual(flights.map(f => [f.campaign, f.channel, f.delivery, Number(f.budget_ils), f.spend_ils, f.metrics_at, f.is_test, Number(f.hours)]), [
    ['52612780317123', 'site_ad', 'PAUSED', 600, null, null, false, 72],
    ['52612780302723', 'wa_ad', 'PAUSED', 600, null, null, false, 72]
  ]);
  const starts = await sql(`SELECT count(DISTINCT starts_at)::int AS n FROM noa_media_flights WHERE environment='production' AND campaign IN ('52612780302723','52612780317123')`);
  assert.equal(starts[0].n, 1);

  const ads = await sql(`SELECT campaign,ad,arm,spend_ils,metrics_at,qa
    FROM noa_campaign_ads WHERE environment='production' AND campaign IN ('52612780302723','52612780317123') ORDER BY arm`);
  assert.deepEqual(ads.map(a => [a.campaign, a.ad, a.arm, a.spend_ils, a.metrics_at, a.qa]), [
    ['52612780317123', '52612787316923', 'site_ad_a', null, null, false],
    ['52612780317123', '52612787340323', 'site_ad_b', null, null, false],
    ['52612780302723', '52612780500723', 'wa_ad_a', null, null, false],
    ['52612780302723', '52612780509523', 'wa_ad_b', null, null, false]
  ]);
});
