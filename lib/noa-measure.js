import { q } from './db.js';
import { httpError } from './util.js';
import { cfg } from './config.js';

// Ad IDs identify a creative, never a person. A copied URL without an ID stays visible.
export function adKey(value) {
  return typeof value === 'string' && /^\d{5,22}$/.test(value) ? value : 'unassigned';
}
export function adSignal(event, ad, qa) {
  return {text:`INSERT INTO noa_ad_counts(environment,day,ad,event,qa,total)
    VALUES ($1,(now() AT TIME ZONE 'Asia/Jerusalem')::date,$2,$3,$4,1)
    ON CONFLICT(environment,day,ad,event,qa) DO UPDATE SET total=noa_ad_counts.total+1`,
    params:[cfg.environment,adKey(ad),event,qa]};
}
export function campaignDays(days) {
  return q(`WITH entries AS (
    SELECT day,ad,qa,
      sum(total) FILTER(WHERE event='server_request') requests,
      sum(total) FILTER(WHERE event='page_shell') loads,
      sum(total) FILTER(WHERE event='page_visible') visible,
      sum(total) FILTER(WHERE event='whatsapp_click') clicks,
      sum(total) FILTER(WHERE event='prefetch') previews
    FROM noa_ad_counts WHERE environment=$1 AND day >= (now() AT TIME ZONE 'Asia/Jerusalem')::date - ($2::int-1)
    GROUP BY day,ad,qa
  ), meta AS (
    SELECT day,ad,outbound,landing FROM noa_meta_daily WHERE environment=$1
      AND day >= (now() AT TIME ZONE 'Asia/Jerusalem')::date - ($2::int-1)
  ) SELECT to_char(coalesce(e.day,m.day),'YYYY-MM-DD') AS day,coalesce(e.ad,m.ad) ad,
     coalesce(e.qa,false) qa,m.outbound,m.landing,e.requests,e.loads,e.visible,e.clicks,e.previews
    FROM entries e FULL JOIN meta m ON e.day=m.day AND e.ad=m.ad AND NOT e.qa
    ORDER BY day DESC,ad,qa`,[cfg.environment,days]);
}

export async function saveMetaDay({day,ad,outbound,landing}) {
  const count=n=>Number.isSafeInteger(n) && n>=0 && n<=2147483647;
  if (adKey(ad)==='unassigned' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !count(outbound) || (landing!==null && !count(landing))) throw httpError(400,'invalid_daily_total');
  const value=new Date(day+'T00:00:00Z');
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0,10)!==day) throw httpError(400,'invalid_day');
  await q(`INSERT INTO noa_meta_daily(environment,day,ad,outbound,landing) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(environment,day,ad) DO UPDATE SET outbound=EXCLUDED.outbound,landing=EXCLUDED.landing,updated_at=now()`,
    [cfg.environment,day,ad,outbound,landing]);
  return {saved:true};
}
