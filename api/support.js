// "Help with an order" from the site. Works without Meital and without any paid conversation.
// An order is attached only from a verified order page (order id + its token). A number typed by hand is stored as
// text and grants nothing: the answer never contains order details. Saved before anything is sent; a repeated send
// (same client_ref) returns the same request.
import { json, handle, readJson, clip, httpError, isUuid, clientIp, sha256, isOrderId } from '../lib/util.js';
import { ownedOrder, rateLimit, serverEvent } from '../lib/store.js';
import { saveSupport, flushSupport, supportRef } from '../lib/support.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export const POST = handle(async (request) => {
  const b = await readJson(request, 8 * 1024);
  await rateLimit('support:' + sha256(clientIp(request) || 'noip').slice(0, 16), 5);
  if (!isUuid(b.client_ref)) throw httpError(400, 'bad_request');
  const contact = b.kind === 'contact';
  const name = clip(String(b.name || '').trim(), 100);
  const email = clip(String(b.email || '').trim(), 160);
  const rawPhone = String(b.phone || '').trim();
  const phone = rawPhone.replace(/[\s().-]/g, '');
  const message = clip(String(b.message || (contact ? 'בקשה ליצירת קשר לגבי פרסומת לעסק' : '')).trim(), 3000);
  if ((!contact || email) && !EMAIL.test(email)) throw httpError(400, 'invalid_email');
  if (contact) {
    if (name.length < 2) throw httpError(400, 'name_required');
    if (phone && !/^\+?[0-9]{9,15}$/.test(phone)) throw httpError(400, 'invalid_phone');
    if (!phone && !email) throw httpError(400, 'contact_required');
    if (b.contact_consent !== true) throw httpError(400, 'contact_consent_required');
  }
  if (!contact && message.length < 5) throw httpError(400, 'message_required');
  let orderId = null, claimed = null;
  if (b.order_id && b.token) {
    try { orderId = (await ownedOrder(b.order_id, b.token)).order_id; }
    catch { claimed = isOrderId(b.order_id) ? b.order_id : null; }        // not verified: kept as a claim only
  }
  if (!orderId && b.order_ref) claimed = clip(String(b.order_ref).trim().toUpperCase(), 40) || null;
  const saved = await saveSupport({ clientRef: b.client_ref, email, message, orderId, claimedRef: claimed,
    source: ['home', 'thanks', 'agent', 'checkout', 'terms', 'accessibility', 'noa'].includes(b.source) || (contact && ['noa_a','noa_b'].includes(b.source)) ? b.source : null,
    name: contact ? name : null, phone: contact ? phone : null, kind: contact ? 'contact' : 'support', isTest: b.is_test === true });
  if (!saved) throw httpError(409, 'conflict');
  // The persisted request decides eligibility, including on retries whose body may have changed.
  const isLead = saved.request_kind === 'contact' && !saved.is_test;
  if (isLead) {
    try { await serverEvent('callback_captured', { eventId: 'callback_captured:' + saved.id, at: saved.created_at }); }
    catch (e) { console.error('[callback measurement]', e.message); } // a saved callback must remain successful
  }
  if (!saved.duplicate) {
    if (b.is_test !== true) await serverEvent('support_requested', { eventId: 'support_requested:' + saved.id, orderId, props: { verified_order: !!orderId, source: b.source || null, kind: contact ? 'contact' : 'support' } });
    try { await flushSupport({ id: saved.id }); } catch (e) { console.error('[support notify]', e.message); }
  }
  return json({ ok: true, saved: true, ref: supportRef(saved.id), order_attached: !!orderId,
    ...(isLead ? { lead_event_id: 'callback:' + b.client_ref } : {}) });
});

