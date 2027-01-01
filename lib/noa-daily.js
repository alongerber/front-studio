// The owner's daily funnel email: how many of Noa's chats reached each step, yesterday and in the last week, by
// where the customer came from. Numbers only: no names, phone numbers or words from any chat.
// It goes out through the same Make route as every other owner email.
import { q, one } from './db.js';
import { cfg } from './config.js';
import { notify } from './notify.js';
import { leadSubject } from './noa-page.js';

const channelName = {wa_thief:'מודעת הגנב', wa_ad:'מודעה לוואטסאפ', wa_direct:'פנייה ישירה בוואטסאפ', wa_status:'סטטוס בוואטסאפ', site_ad:'מודעה דרך האתר', site_ad_a:'מודעה דרך האתר (א)',
  site_ad_b:'מודעה דרך האתר (ב)', site_direct:'האתר, בלי מודעה', site_other:'האתר, אחר'};
const steps = [['wrote','כתבו'], ['scripts','קיבלו תסריט'], ['approved','אישרו תסריט'], ['paid','שילמו']];

export async function funnelNumbers() {
  const scope = [cfg.environment];
  const chats = `SELECT contact_id, COALESCE(noa_channel,'none') AS channel FROM wa_chats
    WHERE environment=$1 AND NOT is_test AND noa_route_id IS NOT NULL`;
  const talk = await q(`WITH chats AS (${chats})
    SELECT c.channel,
      count(DISTINCT w.contact_id) FILTER (WHERE w.direction='in' AND w.created_at>now()-interval '24 hours')::int AS wrote_day,
      count(DISTINCT w.contact_id) FILTER (WHERE w.direction='in')::int AS wrote_week,
      count(DISTINCT w.contact_id) FILTER (WHERE w.direction='out' AND w.status='accepted' AND w.noa_draft_code IS NOT NULL AND w.created_at>now()-interval '24 hours')::int AS scripts_day,
      count(DISTINCT w.contact_id) FILTER (WHERE w.direction='out' AND w.status='accepted' AND w.noa_draft_code IS NOT NULL)::int AS scripts_week
    FROM wa_messages w JOIN chats c USING (contact_id)
    WHERE w.environment=$1 AND w.created_at>now()-interval '7 days' GROUP BY c.channel`, scope);
  const links = await q(`WITH chats AS (${chats})
    SELECT c.channel,
      count(DISTINCT l.contact_id) FILTER (WHERE l.created_at>now()-interval '24 hours')::int AS approved_day,
      count(DISTINCT l.contact_id)::int AS approved_week
    FROM wa_checkout_links l JOIN chats c USING (contact_id)
    WHERE l.environment=$1 AND l.created_at>now()-interval '7 days' GROUP BY c.channel`, scope);
  // The steps after the script, by where the customer came from: the script's own page, the payment page, the payment.
  const after = await q(`SELECT channel,sum(pages)::int AS pages_week,sum(orders)::int AS orders_week,sum(paid)::int AS paid_source_week FROM (
      SELECT COALESCE(props->>'source','none') AS channel,count(*) AS pages,0 AS orders,0 AS paid FROM events
        WHERE environment=$1 AND event_name='noa_script_opened' AND occurred_at>now()-interval '7 days' GROUP BY 1
      UNION ALL SELECT COALESCE(o.noa_channel,'none'),0,count(*) FILTER (WHERE o.created_at>now()-interval '7 days'),
          count(*) FILTER (WHERE o.status IN ('paid','partially_refunded') AND o.paid_at>now()-interval '7 days') FROM orders o
        WHERE o.environment=$1 AND o.product IN ($2,'noa_three') AND EXISTS (SELECT 1 FROM wa_checkout_links l JOIN wa_chats c USING(environment,contact_id)
          WHERE l.order_id=o.order_id AND NOT c.is_test) GROUP BY 1
    ) x GROUP BY channel`, [cfg.environment, cfg.noa.id]);
  const rest = await one(`SELECT
    (SELECT count(*) FROM orders WHERE environment=$1 AND product IN ($2,'noa_three') AND status IN ('paid','partially_refunded')
      AND paid_at>now()-interval '24 hours')::int AS paid_day,
    (SELECT count(*) FROM orders WHERE environment=$1 AND product IN ($2,'noa_three') AND status IN ('paid','partially_refunded')
      AND paid_at>now()-interval '7 days')::int AS paid_week,
    (SELECT count(*) FROM support_requests WHERE environment=$1 AND source='whatsapp' AND NOT is_test
      AND position($3 in message)>0 AND created_at>now()-interval '24 hours')::int AS leads_day,
    (SELECT count(*) FROM support_requests WHERE environment=$1 AND source='whatsapp' AND NOT is_test
      AND position($3 in message)>0 AND created_at>now()-interval '7 days')::int AS leads_week,
    (SELECT count(*) FROM support_requests WHERE environment=$1 AND source='whatsapp' AND NOT is_test
      AND position($3 in message)=0 AND created_at>now()-interval '24 hours')::int AS alerts_day`,
    [cfg.environment, cfg.noa.id, leadSubject]);
  const channels = {};
  for (const row of [...talk, ...links, ...after]) channels[row.channel] = {...channels[row.channel], ...row};
  return {channels:Object.values(channels), ...rest};
}

// The email as the owner reads it. Each line is a step, and the percentage is of the people who wrote.
export function funnelText(numbers, day) {
  const sum = key => numbers.channels.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const block = period => {
    const count = {wrote:sum('wrote_' + period), scripts:sum('scripts_' + period), approved:sum('approved_' + period), paid:Number(numbers['paid_' + period]) || 0};
    return steps.map(([key, label]) => label + ': ' + count[key] +
      (key !== 'wrote' && count.wrote ? ' (' + Math.round(100 * count[key] / count.wrote) + '%)' : '')).join('\n');
  };
  const sources = numbers.channels.filter(row => Number(row.wrote_week) > 0)
    .sort((a, b) => b.wrote_week - a.wrote_week)
    .map(row => (channelName[row.channel] || (row.channel === 'none' ? 'לא משויך' : row.channel)) + ': כתבו ' + row.wrote_week +
      ', תסריט ' + (row.scripts_week || 0) + ', אישרו ' + (row.approved_week || 0) + ', שילמו ' + (row.paid_source_week || 0) +
      (row.pages_week || row.orders_week ? ' (פתחו את דף התסריט ' + (row.pages_week || 0) + ', את עמוד התשלום ' + (row.orders_week || 0) + ')' : ''));
  return ['דוח יומי של נועה, ' + day, '', '24 השעות האחרונות', block('day'),
    'לידים רציניים: ' + (numbers.leads_day || 0), 'התראות אחרות: ' + (numbers.alerts_day || 0), '',
    '7 הימים האחרונים', block('week'), 'לידים רציניים: ' + (numbers.leads_week || 0), '',
    'לפי מקור, 7 ימים', ...(sources.length ? sources : ['אין שיחות']), '',
    'בלי שיחות בדיקה. ״אישרו״ פירושו שנשלח להם קישור תשלום.'].join('\n');
}

export async function sendDailyFunnel(now = new Date()) {
  const day = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', day:'numeric', month:'numeric', year:'numeric'}).format(now);
  const message = funnelText(await funnelNumbers(), day);
  const sent = await notify('support', {ref:'דוח יומי ' + day, email:'', message, order:'', order_verified:'0', claimed_order:'',
    source:'noa-daily', environment:cfg.environment});
  return {ok:sent.ok, state:sent.ok ? 'sent' : 'not_sent:' + (sent.reason || sent.status || 'unknown')};
}
