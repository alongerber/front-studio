// Offline validation by default. The write path only records measurements in Postgres.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { campaigns, experiment } from '../assets/noa/experiment.js';
import { transaction } from '../lib/db.js';
import { cfg } from '../lib/config.js';

function requireValue(ok, reason) {
  if (!ok) throw new Error(reason);
}
function instant(value) {
  const ms = Date.parse(value);
  requireValue(typeof value === 'string' && Number.isFinite(ms) &&
    new Date(ms).toISOString() === value.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z'), 'Expected UTC ISO timestamp');
  return ms;
}
function agorot(value) {
  requireValue(typeof value === 'string' && /^\d{1,10}\.\d\d$/.test(value), 'Expected exact ILS amount');
  return Number(value.replace('.', ''));
}

export function prepare(input) {
  requireValue(input.account_id === '2099510930803463' && input.currency === 'ILS' &&
    input.source === 'meta_delivery' && input.is_test === false, 'Invalid account, source, currency or test flag');
  const checked = instant(input.checked_at);
  requireValue(checked <= Date.now(), 'Future report');
  const measured = input.metrics_at !== null;
  const asOf = measured ? instant(input.metrics_at) : null;
  requireValue(asOf <= checked, 'Future cutoff');
  requireValue(Array.isArray(input.campaigns) && input.campaigns.length === 2, 'Expected both campaigns');
  const rows = [];
  for (const [campaign, { channel, ads }] of Object.entries(campaigns)) {
    const f = input.campaigns.find(c => c.campaign === campaign);
    requireValue(f && f.is_test === false && ['ACTIVE','PAUSED','COMPLETED','CAMPAIGN_PAUSED'].includes(f.delivery),
      'Missing campaign or invalid delivery');
    const start = instant(f.activated_at);
    requireValue(start <= checked && (!measured || start < asOf), 'Invalid activation time');
    const until = measured ? new Date(Math.min(asOf, start + 72 * 3600000)).toISOString() : null;
    requireValue(Array.isArray(f.ads) && f.ads.length === 2, 'Expected two verified ads per campaign');
    let sum = 0;
    for (const [ad, arm] of Object.entries(ads)) {
      const a = f.ads.find(row => row.ad === ad);
      requireValue(a && a.qa === false, 'Missing or QA ad');
      for (const item of [a, f]) {
        if (measured) {
          requireValue(instant(item.from) === start && instant(item.until) === Date.parse(until),
            'Spend period differs from activation or cutoff');
        } else requireValue(item.spend_ils == null, 'Spend requires a cutoff');
      }
      if (measured) sum += agorot(a.spend_ils);
      rows.push({campaign, channel, ad, arm, delivery:f.delivery, starts_at:f.activated_at,
        metrics_at:until, total:f.spend_ils ?? null, spend:a.spend_ils ?? null});
    }
    if (measured) requireValue(sum === agorot(f.spend_ils), 'Campaign and ad amounts differ');
  }
  return rows;
}

export async function record(input) {
  const rows = prepare(input);
  const env = cfg.environment;
  const params = [env, experiment];
  // Lock first so that a delayed import cannot overwrite a newer report. All four rows
  // must match before either UPDATE can run. No upsert or reassignment is allowed.
  const [, , result] = await transaction([
    {text:'SELECT campaign FROM noa_media_flights WHERE environment=$1 AND experiment=$2 ORDER BY campaign FOR UPDATE',params},
    {text:`SELECT ad FROM noa_campaign_ads JOIN noa_media_flights USING(environment,campaign)
      WHERE environment=$1 AND experiment=$2 ORDER BY ad FOR UPDATE OF noa_campaign_ads`,params},
    {text:`WITH input AS (
        SELECT * FROM jsonb_to_recordset($3::jsonb) AS i(campaign text,channel text,ad text,arm text,
          delivery text,starts_at timestamptz,metrics_at timestamptz,total numeric,spend numeric)
      ), matched AS (
        SELECT i.* FROM input i JOIN noa_media_flights f USING(campaign,channel)
        JOIN noa_campaign_ads a ON a.environment=f.environment AND a.campaign=f.campaign AND a.ad=i.ad AND a.arm=i.arm
        WHERE f.environment=$1 AND f.experiment=$2 AND NOT f.is_test AND NOT a.qa
          AND (SELECT count(*) FROM noa_campaign_ads x WHERE x.environment=$1 AND x.campaign=i.campaign)=2
          AND (f.starts_at IS NULL OR f.starts_at=i.starts_at)
          AND (f.checked_at IS NULL OR f.checked_at <= $4::timestamptz)
          AND (f.metrics_at IS NULL OR f.metrics_at<=i.metrics_at)
          AND (a.metrics_at IS NULL OR a.metrics_at<=i.metrics_at)
      ), complete AS (
        SELECT * FROM matched WHERE (SELECT count(*) FROM matched)=4
      ), updated AS (
        UPDATE noa_media_flights f SET starts_at=i.starts_at,ends_at=i.starts_at+interval '72 hours',
          delivery=i.delivery,checked_at=$4,metrics_at=i.metrics_at,spend_ils=i.total,impressions=NULL
        FROM (SELECT DISTINCT campaign,starts_at,delivery,metrics_at,total FROM complete) i
        WHERE f.environment=$1 AND f.campaign=i.campaign RETURNING f.campaign
      )
      UPDATE noa_campaign_ads a SET metrics_at=i.metrics_at,spend_ils=i.spend
      FROM complete i JOIN updated USING(campaign)
      WHERE a.environment=$1 AND a.campaign=i.campaign AND a.ad=i.ad RETURNING a.ad`,
      params:[env,experiment,JSON.stringify(rows),input.checked_at]}
  ]);
  requireValue(result.length === 4, 'Blocked missing, conflicting, QA or stale registration');
  return result.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const flags = process.argv.slice(2);
  if (!flags.length) console.log(JSON.stringify(prepare(input), null, 2));
  else {
    requireValue(flags.length === 1 && flags[0] === '--record' && cfg.environment === 'production',
      'Expected --record with production reporting database');
    console.log('Recorded ad rows:', await record(input));
  }
}
