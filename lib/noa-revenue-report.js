import { behaviorReport } from './noa-behavior.js';
import { cfg } from './config.js';
import { q } from './db.js';
import { httpError } from './util.js';
export async function saveRevenueMeta(b){
 const keys=['impressions','reach','outbound','landing','video_3s','video_complete','conversations'], numeric=n=>Number.isInteger(n)&&n>=0&&n<=2147483647;
 const day=new Date(b.day+'T00:00:00Z');
 if(b.account!=='act_2099510930803463'||!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==b.day||
 !/^\d{5,22}$/.test(b.ad||'')||!/^\d{5,22}$/.test(b.campaign||'')||!['site_ad','wa_ad'].includes(b.channel)||
 keys.some(k=>b[k]!==null&&!numeric(b[k]))||b.spend!==null&&(!Number.isFinite(b.spend)||b.spend<0||b.spend>10000000)||b.channel==='wa_ad'&&b.landing!==null)throw httpError(400,'invalid_meta_row');
 if([b.spend,...keys.map(k=>b[k])].every(v=>v===null))throw httpError(400,'missing_meta_row');
 await q(`INSERT INTO noa_revenue_meta_daily(environment,day,ad,campaign,channel,spend,impressions,reach,outbound,landing,video_3s,video_complete,conversations)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
 ON CONFLICT(environment,day,ad) DO UPDATE SET campaign=EXCLUDED.campaign,channel=EXCLUDED.channel,
 spend=EXCLUDED.spend,impressions=EXCLUDED.impressions,reach=EXCLUDED.reach,outbound=EXCLUDED.outbound,landing=EXCLUDED.landing,
 video_3s=EXCLUDED.video_3s,video_complete=EXCLUDED.video_complete,conversations=EXCLUDED.conversations,checked_at=now()`,
 [cfg.environment,b.day,b.ad,b.campaign,b.channel,b.spend,...keys.map(k=>b[k])]);return {saved:true};
}
export async function revenueReport(days=7){
 const vals=[cfg.environment,days], cutoff="(now() AT TIME ZONE 'Asia/Jerusalem')::date - ($2::int-1)";
 const [meta,web,leads,handoffs,objections,behavior]=await Promise.all([
 q(`SELECT to_char(day,'YYYY-MM-DD') AS day,ad,campaign,channel,spend,impressions,reach,outbound,landing,video_3s,video_complete,conversations,checked_at FROM noa_revenue_meta_daily WHERE environment=$1 AND day >= ${cutoff} ORDER BY day DESC,ad`,vals),
 q(`SELECT to_char(day,'YYYY-MM-DD') AS day,ad,event,qa,total FROM noa_ad_counts WHERE environment=$1 AND day >= ${cutoff} ORDER BY day DESC,ad,event`,vals),
 q(`WITH turns AS (
 SELECT t.lead_id,count(*)::int turns,bool_or(t.kind='script') script_generated,
 bool_or(t.kind='script' AND w.status='accepted') script_accepted,
 bool_or(t.kind='script' AND r.status IN ('delivered','read')) script_delivered,
 bool_or(w.status='accepted') reply_accepted,bool_or(r.status IN ('delivered','read')) reply_delivered,
 bool_or(t.kind='checkout' AND t.error IS NULL AND w.status='accepted') checkout_accepted,
 bool_or(t.error IS NOT NULL OR w.status IN ('failed','uncertain','held')) errors
 FROM noa_revenue_turns t LEFT JOIN wa_reply_claims c ON c.environment=t.environment AND c.user_message_id=t.message_id
 LEFT JOIN wa_messages w ON w.environment=c.environment AND w.id=c.reply_id
 LEFT JOIN wa_delivery_receipts r ON r.environment=w.environment AND r.provider_id=w.provider_id
 WHERE t.environment=$1 GROUP BY t.lead_id
 ), facts AS (
 SELECT l.*,t.turns,t.script_generated,t.script_accepted,t.script_delivered,t.reply_accepted,t.reply_delivered,t.checkout_accepted,t.errors,o.order_id,o.status,o.paid_at,o.noa_approved_at,o.paypal_order_id,o.first_delivered_at,
 EXISTS(SELECT 1 FROM events e WHERE e.environment=l.environment AND e.order_id=o.order_id AND e.event_name='noa_revenue_link_issued') link_issued,
 EXISTS(SELECT 1 FROM events e WHERE e.environment=l.environment AND e.order_id=o.order_id AND e.event_name='noa_revenue_order_opened') link_opened
 FROM noa_revenue_leads l LEFT JOIN turns t ON t.lead_id=l.lead_id LEFT JOIN orders o ON o.environment=l.environment AND o.noa_revenue_lead_id=l.lead_id
 WHERE l.environment=$1 AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= ${cutoff}
 )
 SELECT to_char(created_at AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD') AS day,channel,ad,ad_source,qa,
 count(*)::int leads,count(*) FILTER(WHERE state->'facts'?'offer')::int qualified,
 count(*) FILTER(WHERE reply_accepted)::int reply_accepted,count(*) FILTER(WHERE reply_delivered)::int reply_delivered,
 count(*) FILTER(WHERE script_generated)::int script_generated,count(*) FILTER(WHERE script_accepted)::int script_accepted,
 count(*) FILTER(WHERE script_delivered)::int script_delivered,
 count(*) FILTER(WHERE state->'approved'->>'id' IS NOT NULL)::int approved,
 count(*) FILTER(WHERE link_issued)::int link_issued,count(*) FILTER(WHERE checkout_accepted AND link_issued)::int link_sent,
 count(*) FILTER(WHERE link_opened)::int link_opened,count(*) FILTER(WHERE paypal_order_id IS NOT NULL)::int paypal_started,
 count(*) FILTER(WHERE paid_at IS NOT NULL AND status IN('paid','partially_refunded'))::int paid,
 count(*) FILTER(WHERE status='refunded')::int refunded,count(*) FILTER(WHERE first_delivered_at IS NOT NULL)::int film_delivered,
 count(*) FILTER(WHERE state->'events'?'satisfaction_confirmed')::int satisfied,
 count(*) FILTER(WHERE state->'need'->>'kind' IS NOT NULL)::int business_need,
 count(*) FILTER(WHERE errors)::int errors
 FROM facts GROUP BY 1,2,3,4,5 ORDER BY 1 DESC,2,3`,vals),
 q(`SELECT to_char(clicked_at AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD') AS day,channel,ad,qa,count(*)::int handoffs FROM noa_revenue_handoffs WHERE environment=$1 AND (clicked_at AT TIME ZONE 'Asia/Jerusalem')::date >= ${cutoff} GROUP BY 1,2,3,4 ORDER BY 1 DESC,2,3`,vals),
 q(`SELECT to_char(l.created_at AT TIME ZONE 'Asia/Jerusalem','YYYY-MM-DD') AS day,l.channel,l.ad,l.qa,t.objection,count(DISTINCT t.lead_id)::int leads FROM noa_revenue_turns t JOIN noa_revenue_leads l USING(environment,lead_id) WHERE l.environment=$1 AND t.objection IS NOT NULL AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= ${cutoff} GROUP BY 1,2,3,4,5 ORDER BY 1 DESC`,vals),
 behaviorReport(days)
 ]);
 return {ok:true,environment:cfg.environment,checked_at:new Date().toISOString(),timezone:'Asia/Jerusalem',days,meta,web,leads,handoffs,objections,behavior,meta_state:meta.length?'reported':'unavailable',revenue_state:leads.length?'recorded':'no_observations'};
}
