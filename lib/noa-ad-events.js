// What Meta is told about a chat that an ad opened, so that it can look for owners who buy and not only for people who
// write. Three facts, each once per chat: a real business got a script, a payment link was sent, a film was paid for.
// WA_AD_EVENTS: unset or anything else keeps and sends nothing; "check" only asks Meta what this number's key may do;
// "keep" also stores the click of a new chat; "on" also reports. Nothing the customer wrote, and no name or number, is sent.
import { q, one } from './db.js';
import { cfg } from './config.js';
import { sha256 } from './util.js';
import { readScene } from './noa-scene.js';

const mode = () => ['check', 'keep', 'on'].includes(process.env.WA_AD_EVENTS) ? process.env.WA_AD_EVENTS : 'off';
const keeps = () => ['keep', 'on'].includes(mode());
const token = () => process.env.WA_META_TOKEN || '';
const number = key => /^\d{5,25}$/.test(process.env[key] || '') ? process.env[key] : null;
const permission = 'whatsapp_business_manage_events';
const most = 8;

// The click arrives with the customer's first message only. Never throws: a chat is answered with or without it.
export async function keepAdClick(referral, contact, at) {
  if (!keeps() || referral?.source_type !== 'ad') return false;
  const click = referral.ctwa_clid;
  if (typeof click !== 'string' || !/^[\w.~+/=-]{8,1000}$/u.test(click)) {
    console.info('[ad events]', JSON.stringify({click:'missing'}));
    return false;
  }
  try {
    await q(`INSERT INTO wa_ad_clicks(environment,contact_id,click_id,clicked_at) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [cfg.environment, contact, click, at]);
    return true;
  } catch { console.warn('[ad events] click not kept'); return false; }
}

// What happened in a chat after its click and within the seven days Meta counts. Test chats and whoever asked not to be
// written to are left out, and so is a customer who chose "only what is necessary" on the order page.
async function due() {
  const rows = await q(`WITH clicks AS (
      SELECT DISTINCT ON (k.contact_id) k.contact_id,k.click_id,k.clicked_at FROM wa_ad_clicks k
      JOIN wa_chats c USING(environment,contact_id)
      WHERE k.environment=$1 AND NOT c.is_test AND c.opted_out_at IS NULL AND k.clicked_at>now()-interval '7 days'
      ORDER BY k.contact_id,k.clicked_at DESC
    ), facts AS (
      SELECT * FROM (SELECT DISTINCT ON (k.contact_id) 'LeadSubmitted' AS name,k.click_id,m.created_at AS at,m.body,NULL::numeric AS amount,NULL::text AS currency
        FROM clicks k JOIN wa_messages m ON m.environment=$1 AND m.contact_id=k.contact_id AND m.direction='out' AND m.status='accepted'
          AND m.noa_draft_code IS NOT NULL AND m.created_at>=k.clicked_at ORDER BY k.contact_id,m.created_at DESC) lead
      UNION ALL
      SELECT * FROM (SELECT DISTINCT ON (k.contact_id) 'InitiateCheckout',k.click_id,l.created_at,NULL,NULL::numeric,NULL
        FROM clicks k JOIN wa_checkout_links l ON l.environment=$1 AND l.contact_id=k.contact_id AND l.noa_draft_id IS NOT NULL
          AND l.created_at>=k.clicked_at ORDER BY k.contact_id,l.created_at) link
      UNION ALL
      SELECT 'Purchase',k.click_id,o.paid_at,o.order_id,o.amount,o.currency
        FROM clicks k JOIN wa_checkout_links l ON l.environment=$1 AND l.contact_id=k.contact_id
        JOIN orders o ON o.order_id=l.order_id AND o.environment=$1
        WHERE o.status='paid' AND o.paid_at>=k.clicked_at
          AND NOT EXISTS (SELECT 1 FROM meta_outbox b WHERE b.order_id=o.order_id AND b.status='sent')
          AND NOT EXISTS (SELECT 1 FROM events e WHERE e.order_id=o.order_id AND e.event_name='consent_changed' AND COALESCE(o.consent->>'ads','denied')<>'granted')
    ) SELECT name,click_id,extract(epoch FROM at)::bigint AS at,body,amount,currency FROM facts ORDER BY at`, [cfg.environment]);
  const found = [];
  for (const row of rows) {
    // A script without the name of a business is not yet a lead: whoever came to pass the time gives none.
    const scene = row.name === 'LeadSubmitted' ? readScene(row.body) : null;
    if (scene && !scene.business) continue;
    const id = row.name + ':' + sha256(row.click_id + (row.name === 'Purchase' ? ':' + row.body : ''));
    const known = await one('SELECT status,next_attempt_at<=now() AS ready FROM wa_ad_events WHERE environment=$1 AND id=$2', [cfg.environment, id]);
    if (known && (known.status !== 'pending' || !known.ready)) continue;
    found.push({id, ...row, at:Number(row.at)});
  }
  return found.slice(0, 20);
}

export function adEvent(fact, account) {
  return {event_name:fact.name, event_time:fact.at, event_id:fact.id, action_source:'business_messaging', messaging_channel:'whatsapp',
    user_data:{whatsapp_business_account_id:account, ctwa_clid:fact.click_id},
    ...(fact.name === 'Purchase' ? {custom_data:{currency:fact.currency, value:Number(fact.amount)}} : {})};
}

async function graph(path, options = {}) {
  const response = await fetch('https://graph.facebook.com/' + cfg.meta.version + '/' + path, {redirect:'error', signal:AbortSignal.timeout(8000), ...options,
    headers:{authorization:'Bearer ' + token(), ...(options.body ? {'content-type':'application/json'} : {})}});
  const data = await response.json().catch(() => null);
  return {ok:response.ok && !data?.error, data, code:Number(data?.error?.code) || response.status};
}

// Reads only: may this key report, for which WhatsApp account, and does that account have a place to report to.
// The log gets yes and no and the two public account numbers, never the key.
export async function checkAdEvents() {
  if (!token()) return {key:false};
  const key = await graph('debug_token?input_token=' + encodeURIComponent(token()));
  if (!key.ok) return {key:true, read:false, code:key.code};
  const scopes = key.data?.data?.scopes || [], fine = key.data?.data?.granular_scopes || [];
  const accounts = fine.find(entry => entry.scope === permission)?.target_ids || fine.find(entry => entry.scope === 'whatsapp_business_management')?.target_ids || [];
  const account = number('WA_BUSINESS_ACCOUNT_ID') || (accounts.length === 1 ? accounts[0] : null);
  const dataset = account ? await graph(account + '/dataset') : null;
  return {key:true, read:true, permission:scopes.includes(permission), account, dataset:dataset?.data?.id || dataset?.data?.data?.[0]?.id || null,
    ...(dataset && !dataset.ok ? {dataset_code:dataset.code} : {})};
}

export async function sendAdEvents() {
  if (mode() === 'off') return {state:'off'};
  if (mode() === 'check') return {state:'check', ...await checkAdEvents()};
  if (mode() !== 'on') return {state:'keep'};
  const account = number('WA_BUSINESS_ACCOUNT_ID'), dataset = number('WA_AD_DATASET_ID');
  if (cfg.environment !== 'production' || !token() || !account || !dataset) return {state:'not_configured'};
  let sent = 0, failed = 0;
  for (const fact of await due()) {
    // Claimed before it is sent, so two runs at once report it once.
    const claim = await one(`INSERT INTO wa_ad_events(environment,id,event_name,status,attempts,next_attempt_at) VALUES($1,$2,$3,'pending',1,now()+interval '10 minutes')
      ON CONFLICT(environment,id) DO UPDATE SET attempts=wa_ad_events.attempts+1,next_attempt_at=now()+make_interval(mins=>LEAST(720,10*power(2,wa_ad_events.attempts)::int))
      WHERE wa_ad_events.status='pending' AND wa_ad_events.next_attempt_at<=now() RETURNING attempts`, [cfg.environment, fact.id, fact.name]);
    if (!claim) continue;
    // Meta does not remove doubles here, so a report whose answer was lost is left as it is and never repeated.
    let ok = false, error = null, lost = false;
    try {
      const result = await graph(dataset + '/events', {method:'POST', body:JSON.stringify({data:[adEvent(fact, account)]})});
      ok = result.ok && result.data?.events_received === 1;
      if (!ok) error = 'code_' + result.code;
    } catch (e) { lost = true; error = e?.name || 'unavailable'; }
    await q(`UPDATE wa_ad_events SET status=$3,error=$4,sent_at=CASE WHEN $3='sent' THEN now() END WHERE environment=$1 AND id=$2`,
      [cfg.environment, fact.id, ok ? 'sent' : lost ? 'uncertain' : claim.attempts >= most ? 'failed' : 'pending', error]);
    ok ? sent++ : failed++;
  }
  return {state:'on', sent, failed};
}
