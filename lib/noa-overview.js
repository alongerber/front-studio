import { q } from './db.js';
import { cfg } from './config.js';

// Only the website ads for this flight. QA, unassigned traffic and other offers are excluded.
const websiteAds = {
  '120253469086080391': ['120253469089810391','120253469091030391']
};

export async function campaignOverview() {
  const env = cfg.environment;
  const flights = await q(`SELECT campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at,spend_ils,impressions,metrics_at
    FROM noa_media_flights WHERE environment=$1 AND starts_at=(
      SELECT max(starts_at) FROM noa_media_flights WHERE environment=$1 AND starts_at<=now()
    ) ORDER BY channel`, [env]);
  if (!flights.length) return { flights, routes: [], traffic: [] };

  const start = flights[0].starts_at;
  const end = new Date(Math.max(...flights.map(f => Date.parse(f.ends_at)))).toISOString();
  const campaign = flights.find(f => f.channel === 'site_ad')?.campaign;
  let mapped;
  try { mapped = JSON.parse(process.env.NOA_SITE_ADS_BY_CAMPAIGN || '{}')?.[campaign]; } catch {}
  const ids = [...new Set([...(websiteAds[campaign] || []),
    ...(Array.isArray(mapped) ? mapped.filter(a=>typeof a==='string' && /^\d{5,22}$/.test(a)).slice(0,80) : [])])];
  const from = process.env.NOA_WARM_METRICS_START;
  const warmFrom = from && Number.isFinite(Date.parse(from)) && /(?:Z|[+-]\d\d:\d\d)$/u.test(from) ? new Date(from).toISOString() : null;

  const [routes, traffic, clarity] = await Promise.all([
    q(`WITH incoming AS (
      SELECT m.contact_id,m.noa_channel,m.id,m.message_at,m.noa_opening,m.status
      FROM wa_messages m WHERE m.environment=$1 AND NOT m.is_test AND m.direction='in'
        AND m.noa_channel IN ('site_ad','site_ad_a','site_ad_b','wa_ad') AND m.message_at >= $2 AND m.message_at < LEAST($3,now())
    ), contacts AS (
      SELECT i.contact_id,(array_agg(i.noa_channel ORDER BY i.message_at,i.id))[1] AS channel,
        bool_or(i.noa_opening AND i.status='replied') AS opening,
        bool_or(a.status='accepted') AS answered,
        bool_or(a.noa_draft_code IS NOT NULL AND a.status='accepted' AND a.delivery_status IS DISTINCT FROM 'failed') AS draft,
        bool_or(a.delivery_status IN ('read','delivered') OR d.status IN ('read','delivered')) AS delivered
      FROM incoming i LEFT JOIN wa_reply_claims c ON c.environment=$1 AND c.user_message_id=i.id
      LEFT JOIN wa_messages a ON a.environment=c.environment AND a.id=c.reply_id
      LEFT JOIN wa_delivery_receipts d ON d.environment=a.environment AND d.provider_id=a.provider_id
      GROUP BY i.contact_id
    ), scopes(channel,source) AS (VALUES ('site_ad','site_ad'),('site_ad','site_ad_a'),('site_ad','site_ad_b'),
      ('wa_ad','wa_ad'),('site_ad_a','site_ad_a'),('site_ad_b','site_ad_b')),
    channels(channel) AS (SELECT DISTINCT channel FROM scopes)
    SELECT k.channel,count(t.contact_id)::int AS contacts,
      count(*) FILTER (WHERE t.answered)::int AS answered,count(*) FILTER (WHERE t.delivered)::int AS delivered,
      count(*) FILTER (WHERE t.opening)::int AS wa_openings,
      CASE WHEN $4::timestamptz IS NOT NULL AND $2::timestamptz >= $4::timestamptz
        THEN count(*) FILTER (WHERE t.draft)::int ELSE NULL END AS wa_drafts,
      CASE WHEN $4::timestamptz IS NOT NULL AND $2::timestamptz >= $4::timestamptz THEN
        (SELECT count(DISTINCT l.contact_id)::int FROM wa_checkout_links l JOIN wa_messages m
          ON m.environment=l.environment AND m.id=l.noa_approval_id AND m.direction='in' AND NOT m.is_test
          WHERE l.environment=$1 AND l.product='noa_590' AND l.noa_channel IN (SELECT source FROM scopes WHERE channel=k.channel)
            AND l.created_at >= $2 AND l.created_at < LEAST($3,now())) ELSE NULL END AS wa_approvals,
      (SELECT count(*)::int FROM noa_dialogs WHERE environment=$1 AND NOT is_test AND qualified_channel IN (SELECT source FROM scopes WHERE channel=k.channel)
        AND qualified_at >= $2 AND qualified_at < LEAST($3,now())) AS site_openings,
      (SELECT count(*)::int FROM support_requests WHERE environment=$1 AND NOT is_test AND request_kind='contact'
        AND source IN (SELECT CASE source WHEN 'site_ad_a' THEN 'noa_a' WHEN 'site_ad_b' THEN 'noa_b' END FROM scopes WHERE channel=k.channel)
        AND created_at >= $2 AND created_at < LEAST($3,now())) AS contact_forms,
      (SELECT count(*)::int FROM reporting_orders r JOIN orders o USING(order_id)
        WHERE r.environment=$1 AND r.product='noa_590' AND o.noa_channel IN (SELECT source FROM scopes WHERE channel=k.channel)
        AND r.paid_at >= $2 AND r.paid_at < LEAST($3,now()) AND r.status<>'refunded') AS paid,
      (SELECT count(DISTINCT o.order_id)::int FROM reporting_orders r JOIN orders o USING(order_id) JOIN events e ON e.order_id=o.order_id
        AND e.event_name='checkout_created' WHERE r.environment=$1 AND r.product='noa_590' AND o.noa_channel IN (SELECT source FROM scopes WHERE channel=k.channel)
        AND e.occurred_at >= $2 AND e.occurred_at < LEAST($3,now())) AS checkout
    FROM channels k LEFT JOIN contacts t ON t.channel IN (SELECT source FROM scopes WHERE channel=k.channel) GROUP BY k.channel`,[env,start,end,warmFrom]),
    q(`WITH days AS (
      SELECT day,ad,sum(total) FILTER (WHERE event='page_visible') AS visible,
        sum(total) FILTER (WHERE event='whatsapp_click') AS wa_clicks,
        sum(total) FILTER (WHERE event='server_request') AS requests,
        sum(total) FILTER (WHERE event='page_shell') AS loaded,
        sum(total) FILTER (WHERE event='prefetch') AS previews,
        sum(total) FILTER (WHERE event='funnel_visible') AS funnel_visible,
        sum(total) FILTER (WHERE event='offer_seen') AS offer_seen,
        sum(total) FILTER (WHERE event='samples_section_seen') AS samples_section_seen,
        sum(total) FILTER (WHERE event='package_section_seen') AS package_section_seen,
        sum(total) FILTER (WHERE event='scroll_25') AS scroll_25,
        sum(total) FILTER (WHERE event='scroll_50') AS scroll_50,
        sum(total) FILTER (WHERE event='scroll_75') AS scroll_75,
        sum(total) FILTER (WHERE event='scroll_90') AS scroll_90,
        sum(total) FILTER (WHERE event='sample_click') AS sample_click,
        sum(total) FILTER (WHERE event='sample_3s') AS sample_3s,
        sum(total) FILTER (WHERE event='sample_25') AS sample_25,
        sum(total) FILTER (WHERE event='sample_50') AS sample_50,
        sum(total) FILTER (WHERE event='sample_75') AS sample_75,
        sum(total) FILTER (WHERE event='main_25') AS main_25,
        sum(total) FILTER (WHERE event='main_50') AS main_50,
        sum(total) FILTER (WHERE event='main_75') AS main_75,
        sum(total) FILTER (WHERE event='sample_slow') AS sample_slow,
        sum(total) FILTER (WHERE event='main_slow') AS main_slow,
        sum(total) FILTER (WHERE event='sample_error') AS sample_error,
        sum(total) FILTER (WHERE event='main_click') AS main_click,
        sum(total) FILTER (WHERE event='main_3s') AS main_3s,
        sum(total) FILTER (WHERE event='main_complete') AS main_complete,
        sum(total) FILTER (WHERE event='main_error') AS main_error,
        sum(total) FILTER (WHERE event='order_click') AS order_click,
        sum(total) FILTER (WHERE event='order_submit') AS order_submit,
        sum(total) FILTER (WHERE event='order_ready') AS order_ready,
        sum(total) FILTER (WHERE event='order_error') AS order_error,
        sum(total) FILTER (WHERE event='wa_seen') AS wa_seen,
        sum(total) FILTER (WHERE event='measured_visit') AS measured_visit,
        sum(total) FILTER (WHERE event='sample_seen') AS sample_seen,
        sum(total) FILTER (WHERE event='sample_play') AS sample_play,
        sum(total) FILTER (WHERE event='sample_complete') AS sample_complete,
        sum(total) FILTER (WHERE event='main_play') AS main_play,
        sum(total) FILTER (WHERE event='chat_focus') AS chat_focus,
        sum(total) FILTER (WHERE event='opening_click') AS opening_click,
        sum(total) FILTER (WHERE event='agent_requested') AS agent_requested,
        sum(total) FILTER (WHERE event='order_view') AS order_view
      FROM noa_ad_counts WHERE environment=$1 AND NOT qa AND ad=ANY($2::text[]) GROUP BY day,ad
    ), meta AS (
      SELECT day,ad,outbound,landing,updated_at AS meta_at FROM noa_meta_daily WHERE environment=$1 AND ad=ANY($2::text[])
    ) SELECT to_char(day,'YYYY-MM-DD') AS day,ad,outbound,landing,meta_at,visible,wa_clicks,requests,loaded,previews,funnel_visible,offer_seen,samples_section_seen,package_section_seen,scroll_25,scroll_50,scroll_75,scroll_90,sample_click,sample_3s,sample_25,sample_50,sample_75,main_25,main_50,main_75,sample_slow,main_slow,sample_error,main_click,main_3s,main_complete,main_error,order_click,order_submit,order_ready,order_error,wa_seen,measured_visit,sample_seen,sample_play,sample_complete,main_play,chat_focus,opening_click,agent_requested,order_view
      FROM days FULL JOIN meta USING(day,ad)
      WHERE day BETWEEN ($3::timestamptz AT TIME ZONE 'Asia/Jerusalem')::date
        AND (LEAST($4::timestamptz,now()) AT TIME ZONE 'Asia/Jerusalem')::date ORDER BY day DESC,ad`,[env,ids,start,end]),
    q(`WITH checks AS (
      SELECT checked_at,state,period_start,period_end,sessions,scroll_percent,
        dead_click_percent,quick_back_percent FROM noa_clarity_reports
      WHERE environment=$1 AND project='znr64nlhwh' AND checked_at >= $2
    )
    SELECT c.state,c.checked_at,r.checked_at AS measured_at,r.period_start,r.period_end,
      r.sessions,r.scroll_percent,r.dead_click_percent,r.quick_back_percent
    FROM (SELECT * FROM checks ORDER BY checked_at DESC LIMIT 1) c
    LEFT JOIN (SELECT * FROM checks WHERE state='ready' AND period_end >= $2 AND period_start < $3
      ORDER BY checked_at DESC LIMIT 1) r ON true`,[env,start,end])
  ]);
  return { flights, routes, traffic, clarity: clarity[0] || null, generated_at: new Date().toISOString() };
}

