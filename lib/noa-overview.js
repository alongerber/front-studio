import { campaigns, experiment } from '../assets/noa/experiment.js';
import { q } from './db.js';
import { cfg } from './config.js';
import { targetIls, campaignIds, experimentArms, mediaCosts, economics } from './noa-economics.js';

export async function campaignOverview() {
  const env = cfg.environment;
  // Keep the flight and its reported ad costs in the same database snapshot.
  const flights = await q(`WITH latest AS (
      SELECT experiment,starts_at FROM noa_reporting_flights
      WHERE environment=$1 AND (starts_at<=now() OR starts_at IS NULL)
      ORDER BY coalesce(starts_at,registered_at) DESC LIMIT 1
    ) SELECT f.experiment,f.campaign,f.channel,f.starts_at,f.ends_at,f.budget_ils,f.delivery,f.checked_at,
      f.spend_ils,f.impressions,f.metrics_at,
      coalesce(f.metrics_at >= f.starts_at AND f.metrics_at <= now(),false) AS valid_snapshot,
      EXISTS (SELECT 1 FROM noa_reporting_flights sibling WHERE sibling.environment=f.environment
        AND NOT sibling.is_test AND sibling.channel=f.channel AND sibling.campaign<>f.campaign
        AND sibling.starts_at<=now() AND sibling.starts_at<f.ends_at AND sibling.ends_at>f.starts_at) AS ambiguous,
      (SELECT json_agg(json_build_object('campaign',a.campaign,'ad',a.ad,'qa',a.qa,'arm',a.arm,
        'spend_ils',a.spend_ils,'same_snapshot',a.metrics_at=f.metrics_at))
       FROM noa_campaign_ads a WHERE a.environment=f.environment AND a.campaign=f.campaign) AS ads
    FROM noa_reporting_flights f JOIN latest l ON
      (l.experiment IS NOT NULL AND f.experiment=l.experiment)
      OR (l.experiment IS NULL AND f.experiment IS NULL AND f.starts_at=l.starts_at)
    WHERE f.environment=$1 ORDER BY f.channel`, [env]);
  const blocked = issue => ({ flights: [], routes: [], traffic: [], issue });
  if (!flights.length) return { flights, routes: [], traffic: [] };
  if (flights.some(f => f.ambiguous)) return blocked('overlap');
  const verifiedGroup = flights[0].experiment === experiment;
  if (verifiedGroup) {
    for (const [id, expected] of Object.entries(campaigns)) {
      const f = flights.find(row => row.campaign === id && row.channel === expected.channel);
      if (f?.ads?.length !== Object.keys(expected.ads).length ||
          f.ads.some(a => a.qa || expected.ads[a.ad] !== a.arm)) return blocked('mapping');
    }
  }
  // Return the verified DB rows even before delivery. Never expose unvalidated raw costs.
  const registered = verifiedGroup ? flights.flatMap(f => f.ads.map(({ ad, arm }) =>
    ({ ad, arm, campaign: f.campaign, starts_at: f.starts_at, spend_ils: null }))).sort((a,b) => a.arm.localeCompare(b.arm)) : [];
  const [sync] = verifiedGroup ? await q(`SELECT state,started_at,finished_at,last_success_at,reports FROM noa_meta_sync
    WHERE environment=$1 AND experiment=$2`,[env,experiment]) : [];
  if (sync) {
    for (const row of registered) {
      const pending=sync.reports?.pending;
      const check=pending?.ads?.[row.ad];
      if (!row.starts_at && check?.campaign===row.campaign && ['waiting','awaiting_evidence','history_unavailable'].includes(sync.state)
          && Date.parse(pending.checked_at)<=Date.parse(sync.finished_at)+1000) {
        row.pending={since:check.since,until:check.until,checked_at:pending.checked_at,spend_ils:check.spend_ils};
      }
      const report=sync.reports?.[row.campaign];
      const item=report?.ads?.find(a=>a.ad===row.ad);
      if (item && report.campaign===row.campaign && report.is_test===false && item.qa===false &&
          Date.parse(report.from)===new Date(row.starts_at).getTime() && Date.parse(report.until)<=Date.now() &&
          /^\d{1,10}\.\d{2}$/.test(item.spend_ils)) {
        row.latest_ils=Number(item.spend_ils);
        row.latest_at=report.until;
        const f=flights.find(f=>f.campaign===row.campaign);
        if (new Date(f.metrics_at).getTime()===Date.parse(report.until) &&
            f.impressions!=null && Number(f.impressions)===report.impressions &&
            Number.isSafeInteger(item.impressions) && item.impressions>=0 &&
            report.ads.length===2 && report.ads.every(a=>Number.isSafeInteger(a.impressions) && a.impressions>=0) &&
            report.ads.reduce((n,a)=>n+a.impressions,0)===report.impressions) row.impressions=item.impressions;
      }
    }
    // A manual Ads Manager observation must match the current four-ad snapshot.
    // The API's last_success_at remains independent, even if the import is newer.
    const ui=sync.reports?.ads_manager;
    if (ui?.source==='ads_manager' && ui.account_id==='2099510930803463' && ui.currency==='ILS' &&
        ui.time_zone==='Asia/Jerusalem' && Date.parse(ui.observed_at)<=Date.now() &&
        flights.every(f=>f.valid_snapshot && new Date(f.metrics_at).getTime()===Date.parse(ui.observed_at) &&
          f.ads.every(a=>{
            const item=ui.ads?.[a.ad];
            return item?.campaign===f.campaign && a.same_snapshot && a.spend_ils!=null &&
              /^\d{1,10}\.\d{2}$/.test(item.spend_ils) && Number(item.spend_ils)===Number(a.spend_ils) &&
              Number.isSafeInteger(item.impressions) && item.impressions>=0;
          }) && f.impressions!=null && f.ads.reduce((n,a)=>n+ui.ads[a.ad].impressions,0)===Number(f.impressions))) {
      sync.ads_manager_at=ui.observed_at;
      for (const row of registered) row.impressions=ui.ads[row.ad].impressions;
    }
    delete sync.reports;
  }
  const registration = verifiedGroup ? { registered, sync:sync || null, currency: 'ILS', target_ils: targetIls } : {};
  if (flights.some(f => !f.starts_at || Date.parse(f.starts_at) > Date.now()))
    return { ...blocked('activation'), ...registration, generated_at: new Date().toISOString() };

  const start = new Date(Math.min(...flights.map(f => Date.parse(f.starts_at)))).toISOString();
  const end = new Date(Math.max(...flights.map(f => Date.parse(f.ends_at)))).toISOString();
  const site = flights.find(f => f.channel === 'site_ad');
  const direct = flights.find(f => f.channel === 'wa_ad');
  const ads = flights.flatMap(f => f.ads || []);
  const ids = campaignIds(site?.campaign, ads, verifiedGroup ? '{}' : undefined);
  const costs = mediaCosts(flights, ads, ids);
  const cutoff = Math.max(...flights.map(f => Date.parse(f.metrics_at)));
  if (verifiedGroup && flights.some(f =>
    Date.parse(f.metrics_at) !== Math.min(cutoff, Date.parse(f.ends_at)) ||
    experimentArms[f.channel].some(arm => costs[arm] == null))) {
    // Never publish a mixed or partial four-way cost comparison.
    for (const key of Object.keys(costs)) costs[key] = null;
    if (sync) delete sync.ads_manager_at;
    for (const row of registered) delete row.impressions;
  }
  for (const row of registered) {
    if (costs[row.arm] != null) {
      row.spend_ils = costs[row.arm] / 100;
      if (Date.parse(row.latest_at) <= new Date(flights.find(f=>f.campaign===row.campaign).metrics_at).getTime()) {
        delete row.latest_ils;
        delete row.latest_at;
      }
    }
  }
  for (const f of flights) {
    if (f.ads?.some(a => a.qa) || (verifiedGroup && costs[f.channel] == null)) { f.spend_ils = null; f.impressions = null; }
    f.has_arms = Boolean(f.ads?.some(a => !a.qa && experimentArms[f.channel]?.includes(a.arm)));
    delete f.ads;
    delete f.valid_snapshot;
    delete f.ambiguous;
  }
  const from = process.env.NOA_WARM_METRICS_START;
  const warmFrom = from && Number.isFinite(Date.parse(from)) && /(?:Z|[+-]\d\d:\d\d)$/u.test(from) ? new Date(from).toISOString() : null;

  const [routes, traffic, clarity] = await Promise.all([
    q(`WITH windows(channel,since,until,snapshot) AS (VALUES
      ('site_ad',$2::timestamptz,LEAST($3::timestamptz,now()),$6::timestamptz),
      ('wa_ad',$8::timestamptz,LEAST($5::timestamptz,now()),$7::timestamptz)
    ), scopes(channel,source,route) AS (VALUES
      ('site_ad','site_ad','site_ad'),('site_ad','site_ad_a','site_ad'),('site_ad','site_ad_b','site_ad'),
      ('wa_ad','wa_ad','wa_ad'),('wa_ad','wa_ad_a','wa_ad'),('wa_ad','wa_ad_b','wa_ad'),
      ('site_ad_a','site_ad_a','site_ad'),('site_ad_b','site_ad_b','site_ad'),
      ('wa_ad_a','wa_ad_a','wa_ad'),('wa_ad_b','wa_ad_b','wa_ad')
    ), channels AS (
      SELECT DISTINCT s.channel,w.since,w.until,LEAST(w.until,w.snapshot) AS cutoff
      FROM scopes s JOIN windows w ON w.channel=s.route
    ), qa_contacts AS (
      SELECT DISTINCT m.contact_id FROM wa_messages m
      JOIN scopes s ON s.channel=s.route AND s.source=m.noa_channel
      JOIN windows w ON w.channel=s.route
      WHERE m.environment=$1 AND m.direction='in' AND m.is_test AND m.entry_offer IS DISTINCT FROM 'noa_test'
        AND m.message_at>=w.since AND m.message_at<w.until
    ), incoming AS (
      SELECT m.contact_id,m.noa_channel,m.id,m.message_at,m.noa_opening,m.status
      FROM wa_messages m JOIN windows w ON w.channel=CASE WHEN m.noa_channel IN ('wa_ad','wa_ad_a','wa_ad_b') THEN 'wa_ad' ELSE 'site_ad' END
      WHERE m.environment=$1 AND NOT m.is_test AND m.direction='in'
        AND m.noa_channel IN ('site_ad','site_ad_a','site_ad_b','wa_ad','wa_ad_a','wa_ad_b')
        AND m.message_at >= w.since AND m.message_at < w.until
        AND NOT EXISTS (SELECT 1 FROM qa_contacts q WHERE q.contact_id=m.contact_id)
        AND NOT EXISTS (SELECT 1 FROM wa_chats c WHERE c.environment=$1 AND c.contact_id=m.contact_id AND c.is_test)
    ), contacts AS (
      SELECT i.contact_id,min(i.message_at) AS first_at,(array_agg(i.noa_channel ORDER BY i.message_at,i.id))[1] AS channel,
        bool_or(i.noa_opening AND i.status='replied') AS opening,
        bool_or(a.status='accepted') AS answered,
        bool_or(a.noa_draft_code IS NOT NULL AND a.status='accepted' AND a.delivery_status IS DISTINCT FROM 'failed') AS draft,
        bool_or(a.delivery_status IN ('read','delivered') OR d.status IN ('read','delivered')) AS delivered
      FROM incoming i LEFT JOIN wa_reply_claims c ON c.environment=$1 AND c.user_message_id=i.id
      LEFT JOIN wa_messages a ON a.environment=c.environment AND a.id=c.reply_id AND NOT a.is_test
      LEFT JOIN wa_delivery_receipts d ON d.environment=a.environment AND d.provider_id=a.provider_id
      GROUP BY i.contact_id
    ), links AS (
      SELECT l.order_id,CASE WHEN count(DISTINCT l.contact_id)=1 THEN min(l.contact_id) END AS contact_id,
        bool_or(c.is_test OR coalesce(m.is_test,false) OR coalesce(d.is_test,false)) AS qa
      FROM wa_checkout_links l JOIN wa_chats c USING(environment,contact_id)
      LEFT JOIN wa_messages m ON m.environment=l.environment AND m.id=l.noa_approval_id
      LEFT JOIN wa_messages d ON d.environment=l.environment AND d.id=l.noa_draft_id
      WHERE l.environment=$1 AND l.product='noa_590' AND l.order_id IS NOT NULL GROUP BY l.order_id
    ), eligible AS (
      SELECT r.order_id,o.noa_channel,l.contact_id,
        CASE WHEN r.status IN ('paid','partially_refunded') THEN r.paid_at END AS paid_at
      FROM reporting_orders r JOIN orders o USING(order_id) LEFT JOIN links l USING(order_id)
      WHERE r.environment=$1 AND r.product='noa_590' AND l.qa IS NOT TRUE
        AND NOT EXISTS (SELECT 1 FROM qa_contacts q WHERE q.contact_id=l.contact_id)
        AND NOT EXISTS (SELECT 1 FROM (VALUES (r.attribution),(r.attribution->'first'),(r.attribution->'last')) tags(t)
          WHERE lower(t->>'utm_source')='qa' OR lower(t->>'test') IN ('1','true')
          OR EXISTS (SELECT 1 FROM noa_campaign_ads a JOIN noa_media_flights f USING(environment,campaign)
            WHERE a.environment=$1 AND a.ad=t->>'ad_id' AND (a.qa OR f.is_test)))
    ), history AS (
      SELECT *,row_number() OVER (PARTITION BY contact_id ORDER BY paid_at NULLS LAST,order_id) AS purchase_no
      FROM eligible
    ), starts AS (
      SELECT order_id,min(occurred_at) AS checkout_at FROM reporting_events
      WHERE environment=$1 AND event_name='checkout_created' AND occurred_at >= LEAST($2,$8) AND occurred_at < GREATEST($3,$5)
      GROUP BY order_id
    ), sales AS (
      SELECT k.channel,count(*) FILTER (WHERE h.paid_at>=k.since AND h.paid_at<k.until)::int AS paid,
        count(*) FILTER (WHERE b.checkout_at>=k.since AND b.checkout_at<k.until)::int AS checkout,
        count(*) FILTER (WHERE b.checkout_at>=k.since AND b.checkout_at<k.cutoff)::int AS checkouts,
        count(*) FILTER (WHERE b.checkout_at>=k.since AND b.checkout_at<=h.paid_at AND h.paid_at<k.cutoff)::int AS completed,
        count(*) FILTER (WHERE h.paid_at>=k.since AND h.paid_at<k.cutoff)::int AS paid_orders,
        count(*) FILTER (WHERE h.paid_at>=k.since AND h.paid_at<k.cutoff AND t.contact_id IS NULL)::int AS unmatched,
        count(DISTINCT t.contact_id) FILTER (WHERE h.paid_at<k.cutoff)::int AS buyers,
        count(DISTINCT t.contact_id) FILTER (WHERE h.paid_at<k.cutoff AND h.purchase_no=1)::int AS new_buyers
      FROM channels k JOIN scopes s ON s.channel=k.channel
      LEFT JOIN history h ON h.noa_channel=s.source
      LEFT JOIN starts b ON b.order_id=h.order_id
      LEFT JOIN contacts t ON t.contact_id=h.contact_id AND t.channel=h.noa_channel AND t.first_at<=h.paid_at
      GROUP BY k.channel
    ), approvals AS (
      SELECT k.channel,count(DISTINCT l.contact_id)::int AS wa_approvals,
        count(DISTINCT l.contact_id) FILTER (WHERE l.created_at<k.cutoff AND m.message_at<k.cutoff)::int AS approvals
      FROM channels k JOIN scopes s ON s.channel=k.channel
      JOIN wa_checkout_links l ON l.environment=$1 AND l.product='noa_590' AND l.noa_channel=s.source
        AND l.created_at >= k.since AND l.created_at < k.until
      LEFT JOIN wa_messages draft ON draft.environment=l.environment AND draft.id=l.noa_draft_id
      JOIN incoming m ON m.id=l.noa_approval_id AND m.contact_id=l.contact_id AND m.noa_channel=l.noa_channel
      WHERE draft.is_test IS NOT TRUE
      GROUP BY k.channel
    ), leads AS (
      SELECT k.channel,k.since,k.cutoff,count(t.contact_id)::int AS contacts,
        count(t.contact_id) FILTER (WHERE t.first_at<k.cutoff)::int AS leads,
        count(*) FILTER (WHERE t.answered)::int AS answered,count(*) FILTER (WHERE t.delivered)::int AS delivered,
        count(*) FILTER (WHERE t.opening)::int AS wa_openings,
        CASE WHEN k.since >= $4::timestamptz THEN count(*) FILTER (WHERE t.draft)::int END AS wa_drafts,
        (SELECT count(*)::int FROM noa_dialogs WHERE environment=$1 AND NOT is_test AND qualified_channel IN (SELECT source FROM scopes WHERE channel=k.channel)
          AND qualified_at >= k.since AND qualified_at < k.until) AS site_openings,
        (SELECT count(*)::int FROM support_requests WHERE environment=$1 AND NOT is_test AND request_kind='contact'
          AND source IN (SELECT CASE source WHEN 'site_ad_a' THEN 'noa_a' WHEN 'site_ad_b' THEN 'noa_b' END FROM scopes WHERE channel=k.channel)
          AND created_at >= k.since AND created_at < k.until) AS contact_forms
      FROM channels k LEFT JOIN contacts t ON t.channel IN (SELECT source FROM scopes WHERE channel=k.channel)
      GROUP BY k.channel,k.since,k.until,k.cutoff
    ) SELECT leads.*,sales.paid,sales.checkout,sales.checkouts,sales.completed,sales.paid_orders,
        sales.unmatched,sales.buyers,sales.new_buyers,
        CASE WHEN leads.since >= $4::timestamptz THEN coalesce(a.wa_approvals,0) END AS wa_approvals,
        CASE WHEN leads.since >= $4::timestamptz THEN coalesce(a.approvals,0) END AS approvals
      FROM leads JOIN sales USING(channel) LEFT JOIN approvals a USING(channel)`,
    [env,site?.starts_at || start,site?.ends_at || start,warmFrom,direct?.ends_at || start,costs.site_ad != null ? site.metrics_at : null,
      costs.wa_ad != null ? direct.metrics_at : null,direct?.starts_at || start]),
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
      WHERE NOT EXISTS (SELECT 1 FROM noa_campaign_ads a WHERE a.environment=$1 AND a.ad=coalesce(days.ad,meta.ad)
        AND (a.qa OR a.campaign<>$5))
        AND day BETWEEN ($3::timestamptz AT TIME ZONE 'Asia/Jerusalem')::date
        AND ((LEAST($4::timestamptz,now()) - interval '1 microsecond') AT TIME ZONE 'Asia/Jerusalem')::date ORDER BY day DESC,ad`,[env,ids,site?.starts_at || start,site?.ends_at || start,site?.campaign || null]),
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
  const report = routes.map(({ since,cutoff,leads,approvals,buyers,new_buyers,unmatched,checkouts,completed,paid_orders,...route }) => {
    const active = route.channel === 'wa_ad' || experimentArms.wa_ad.includes(route.channel) ? direct : site;
    const metrics = active ? economics({ cutoff, leads, approvals, buyers, new_buyers, unmatched, checkouts, completed, paid_orders },
      costs[route.channel]) : null;
    return { ...route, economics: metrics };
  });
  return { ...registration, flights, routes: report, traffic, clarity: clarity[0] || null, generated_at: new Date().toISOString() };
}

