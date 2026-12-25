// "Help with an order": requests saved on our server, shown in the dashboard, and announced to the owner by email
// through the existing Make scenario (action "support"). Saving never depends on the email: the request is stored first.
import { q, one } from './db.js';
import { cfg } from './config.js';
import { clip } from './util.js';
import { notify } from './notify.js';
import { leadSubject } from './noa-page.js';

export const supportRef = (id) => 'P-' + String(id).padStart(5, '0');

export async function saveSupport({ clientRef, email, message, orderId, claimedRef, source, name = null, phone = null, kind = 'support', isTest = false }) {
  const ins = await one(
    `INSERT INTO support_requests (client_ref, environment, email, message, order_id, claimed_order_ref, source, contact_name, phone, request_kind, is_test, contact_consent_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $10 = 'contact' THEN now() ELSE NULL END) ON CONFLICT (client_ref) DO NOTHING RETURNING id, request_kind, is_test, created_at`,
    [clientRef, cfg.environment, email, message, orderId || null, claimedRef || null, source || null, name, phone, kind, isTest]);
  if (ins) return { ...ins, duplicate: false };
  const prev = await one(`SELECT id, request_kind, is_test, created_at FROM support_requests WHERE client_ref = $1 AND environment = $2`, [clientRef, cfg.environment]);
  return prev ? { ...prev, duplicate: true } : null;
}

export async function contactSummary(days) {
  return one(`SELECT
    count(*) FILTER (WHERE request_kind = 'contact' AND NOT is_test)::int AS callbacks,
    count(*) FILTER (WHERE request_kind = 'contact' AND NOT is_test AND status = 'open')::int AS open_callbacks,
    count(*) FILTER (WHERE request_kind = 'support' AND NOT is_test)::int AS support_requests,
    count(*) FILTER (WHERE is_test)::int AS test_requests
    FROM support_requests WHERE environment = $1 AND created_at >= now() - ($2 * interval '1 day')`, [cfg.environment, days]);
}

// Deliver owner emails for new requests. Make must answer {"ok":true}; anything else is retried with backoff and
// stays visible in the dashboard. The customer's request is already saved either way.
export async function flushSupport({ id = null, limit = 10 } = {}) {
  const rows = await q(
    `WITH due AS (SELECT id FROM support_requests
     WHERE notify_status = 'pending' AND notify_next_at <= now() AND environment = $1 AND ($2::bigint IS NULL OR id = $2)
     ORDER BY id LIMIT $3 FOR UPDATE SKIP LOCKED)
     UPDATE support_requests s SET notify_next_at = now() + interval '5 minutes', notify_error = 'delivery_in_progress'
     FROM due WHERE s.id = due.id
     RETURNING s.id, s.email, s.message, s.order_id, s.claimed_order_ref, s.source, s.notify_attempts, s.contact_name, s.phone, s.request_kind, s.is_test`, [cfg.environment, id, limit]);
  const out = [];
  for (const r of rows) {
    if (!cfg.make.notifyUrl) {
      await q(`UPDATE support_requests SET notify_error = 'not_configured', notify_next_at = now() + interval '1 hour' WHERE id = $1`, [r.id]);
      out.push({ id: r.id, ok: false, error: 'not_configured' }); continue;
    }
    // Keep the existing owner-only Make route. Contact details are also inside its existing message field,
    // so phone-only requests work without a new template or a fabricated customer email address.
    const message = (r.is_test ? 'בדיקת מערכת — לא פנייה מלקוח.\n' : '') +
      (r.request_kind === 'contact' ? 'בקשה ליצירת קשר\nשם: ' + r.contact_name + '\nטלפון: ' + (r.phone || 'לא נמסר') + '\nאימייל: ' + (r.email || 'לא נמסר') + '\n\n' : '') + r.message;
    const res = await notify('support', { ref: supportRef(r.id), email: r.email, // A lead alert carries a whole conversation; every other request stays short.
      message: clip(message, message.includes(leadSubject) ? 9000 : 2400),
      order: r.order_id || '', order_verified: r.order_id ? '1' : '0', claimed_order: r.claimed_order_ref || '', source: r.source || '',
      environment: cfg.environment });
    const attempts = r.notify_attempts + 1;
    await q(`UPDATE support_requests SET notify_attempts = $2, notify_error = $3,
               notify_status = CASE WHEN $4 THEN 'sent' WHEN $2 >= 10 THEN 'failed' ELSE 'pending' END,
               notify_next_at = now() + make_interval(mins => LEAST(720, power(2, $2)::int)) WHERE id = $1`,
      [r.id, attempts, res.ok ? null : clip(res.reason || ('http_' + res.status), 300), res.ok]);
    out.push({ id: r.id, ok: res.ok, error: res.ok ? null : res.reason });
  }
  return out;
}

export async function openSupport(limit = 50) {
  return q(`SELECT id, email, message, order_id, claimed_order_ref, source, status, notify_status, notify_error, created_at, handled_at, handled_by, contact_name, phone, request_kind, is_test
            FROM support_requests WHERE environment = $1 ORDER BY (status = 'open') DESC, id DESC LIMIT $2`, [cfg.environment, limit]);
}

export async function closeSupport(id, admin) {
  const r = await one(`UPDATE support_requests SET status = 'done', handled_at = now(), handled_by = $2
                       WHERE id = $1 AND environment = $3 AND status = 'open' RETURNING id`, [id, admin, cfg.environment]);
  if (r) await q(`INSERT INTO admin_audit (admin_user, action, details) VALUES ($1,'support_done',$2::jsonb)`, [admin, JSON.stringify({ id })]);
  return { closed: !!r };
}
