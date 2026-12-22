// Operational totals only. No cookies, IP hashes, raw user agents, URLs, identifiers or content are stored.
import { adSignal } from '../lib/noa-measure.js';
import { transaction } from '../lib/db.js';
import { cfg } from '../lib/config.js';
import { json, handle, readJson } from '../lib/util.js';
import { rateLimit } from '../lib/store.js';

const NOA_EVENTS = new Set(['sample_seen','sample_play','sample_complete','main_play','chat_focus','opening_click','order_view','measured_visit','funnel_visible','offer_seen','sample_click','sample_3s','sample_slow', 'main_slow', 'sample_error','main_click','main_3s','main_complete','main_error','order_click','order_submit','order_ready','order_error','wa_seen','samples_section_seen','package_section_seen','scroll_25','scroll_50','scroll_75','scroll_90', 'sample_25', 'sample_50', 'sample_75', 'main_25', 'main_50', 'main_75']);
export const DIAGNOSTIC_EVENTS = new Set(['page_shell', 'app_ready', 'page_visible', 'whatsapp_click', 'agent_requested', 'agent_ui_ready', 'agent_load_failed', 'agent_config_failed', 'agent_render_timeout', ...NOA_EVENTS]);
const CONTEXTS = new Set(['facebook', 'instagram', 'mobile', 'desktop']);
const CAMPAIGNS = new Set(['front_perfume_20261129', 'front_perfume_website_20261130', 'front_noa_website', 'noa_site_ad', 'noa_site_direct', 'noa_site_other', 'other']);
export const POST = handle(async request => {
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ ok: false }, 403);
  const b = await readJson(request, 512);
  if (!b || Object.keys(b).some(k => !['event', 'context', 'qa', 'campaign', 'ad', 'analytics'].includes(k)) || !DIAGNOSTIC_EVENTS.has(b.event) || !CONTEXTS.has(b.context) || typeof b.qa !== 'boolean' || (b.campaign !== undefined && !CAMPAIGNS.has(b.campaign))) return json({ ok: false }, 400);
  if (NOA_EVENTS.has(b.event) && !['noa_site_ad','noa_site_direct','noa_site_other'].includes(b.campaign)) return json({ ok: false }, 400);
  if (b.event === 'measured_visit' && b.analytics !== true) return json({ ok: true, stored: 0 }, 202);
  // A fixed global bucket avoids introducing a visitor identifier for abuse protection.
  await rateLimit('diagnostics:' + cfg.environment, 3000);
  await transaction([{ text: `INSERT INTO diagnostic_counts (environment,hour,event_name,browser_context,is_test,total)
           VALUES ($1,date_trunc('hour',now()),$2,$3,$4,1)
           ON CONFLICT (environment,hour,event_name,browser_context,is_test)
           DO UPDATE SET total=diagnostic_counts.total+1`, params: [cfg.environment,b.event,b.context,b.qa] },
    { text: `INSERT INTO diagnostic_campaign_counts (environment,hour,campaign,event_name,browser_context,is_test,total)
           VALUES ($1,date_trunc('hour',now()),$2,$3,$4,$5,1)
           ON CONFLICT (environment,hour,campaign,event_name,browser_context,is_test)
           DO UPDATE SET total=diagnostic_campaign_counts.total+1`, params: [cfg.environment,b.campaign || 'not_classified',b.event,b.context,b.qa] },
    ...(b.campaign === 'noa_site_ad' ? [adSignal(b.event,b.ad,b.qa)] : [])]);
  return json({ ok: true });
});
