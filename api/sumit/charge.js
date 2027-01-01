// Charge one of our orders through SUMIT. The sum comes from the server, and the card is known here only as a one-time token.
import { one, q } from '../../lib/db.js';
import { clientIp, handle, httpError, json, readJson, sha256 } from '../../lib/util.js';
import { ownedOrder, rateLimit, serverEvent } from '../../lib/store.js';
import { cfg } from '../../lib/config.js';
import { checkoutStatus } from '../../lib/readiness.js';
import { payable } from '../../lib/checkout.js';
import { noaPaymentBlock } from '../../lib/noa-checkout.js';
import { chargeSumit } from '../../lib/sumit.js';
import { applySumit, refuseSumit, releaseSumit } from '../../lib/payment.js';
import { settleSumit } from '../../lib/sumit-check.js';
import { sendInitiateCheckout } from '../../lib/meta.js';

export const config = { maxDuration: 60 };
const TERMS_VERSION = '2027-01-01';       // change it with the words in terms.html
const TRIES = 6;                          // refused cards on one order; after that a person helps

// SUMIT's one-time token. A bare number is refused, so a card number can never pass for one.
const isToken = t => typeof t === 'string' && /^[\w.~+/=:-]{8,300}$/.test(t) && !/^[\d-]+$/.test(t);

export const POST = handle(async request => {
  const checkout = checkoutStatus();
  if (!checkout.open) throw httpError(409, checkout.reason);
  if (!cfg.sumit.on) throw httpError(409, 'other_provider');
  await rateLimit('sumit-ip:' + (clientIp(request) || 'noip'), 10);
  const b = await readJson(request, 2 * 1024);
  let o = await ownedOrder(b.order_id, b.token);
  if (!isToken(b.card_token)) throw httpError(400, 'card_token_required');
  if (b.accepted !== true) throw httpError(400, 'terms_required');       // the customer's own tick, on the page or beside the card
  await rateLimit('sumit:' + o.order_id, 5);
  o = await withBuyer(o, b.buyer);
  const product = await payable(o);
  if (o.status === 'pending' || o.status === 'approved') return json({ ok: true, paid: false, pending: true });
  const { c } = await one(`SELECT count(*)::int AS c FROM payments WHERE order_id=$1 AND provider='sumit' AND status='REFUSED'`, [o.order_id]);
  if (c >= TRIES) throw httpError(409, 'too_many_tries');

  // The order is taken before SUMIT is called. A second press, tab or repeated request finds it taken and charges nothing.
  const attempt = 'sumit-try:' + sha256(b.card_token).slice(0, 40);
  const [taken] = await q(`WITH taken AS (
      UPDATE orders SET status='pending', updated_at=now() WHERE order_id=$1 AND paid_at IS NULL AND status IN ('created','checkout','failed')
        AND NOT EXISTS (SELECT 1 FROM payments WHERE capture_id=$2) RETURNING order_id)
    INSERT INTO payments (order_id, provider, capture_id, status, amount, currency) SELECT order_id, 'sumit', $2, 'STARTED', $3::numeric, $4 FROM taken RETURNING id`,
    [o.order_id, attempt, product.amount, product.currency]);
  if (!taken) return state(o.order_id);
  // The rest of three films, opened twice: the other one may have been taken a moment ago.
  const blocked = await noaPaymentBlock({ ...o, status: 'pending' });
  if (blocked) { await releaseSumit(o.order_id, attempt, 'NOT_SENT'); throw httpError(409, blocked); }

  // Which terms this customer ticked, and when: what the card companies ask for if a payment is disputed.
  await serverEvent('terms_accepted', { eventId: `terms_accepted:${o.order_id}:${TERMS_VERSION}`, orderId: o.order_id, channel: 'sumit', props: { version: TERMS_VERSION, product: product.id } });
  await serverEvent('checkout_created', { eventId: `checkout_created:${o.order_id}`, orderId: o.order_id, sessionId: o.session_id, anonymousId: o.anonymous_id, channel: 'sumit' });
  if (product.id === cfg.noa.id && c === 0) { try { await sendInitiateCheckout(o); } catch (e) { console.error('[meta ic]', e.message); } }

  const res = await chargeSumit(o, product, b.card_token);
  if (res.end === 'paid') { await applySumit(o.order_id, attempt, res, 'charge'); return state(o.order_id); }
  if (res.end === 'refused') { await refuseSumit(o.order_id, attempt, res); return json({ ok: true, paid: false, declined: true, last: c + 1 >= TRIES }); }
  console.error('[sumit] no clear answer to a charge', o.order_id, res.reason);
  await q(`UPDATE payments SET status='UNKNOWN', raw=$2::jsonb WHERE capture_id=$1 AND status='STARTED'`, [attempt, JSON.stringify({ reason: res.reason })]);
  await serverEvent('payment_pending', { eventId: `payment_pending:${attempt}`, orderId: o.order_id, props: { reason: 'no_answer' } });
  try { await settleSumit({ orderId: o.order_id }); } catch (e) { console.error('[sumit check]', e.message); }
  return state(o.order_id);
});

async function state(id) {
  const o = await one('SELECT status, paid_at FROM orders WHERE order_id=$1', [id]);
  const paid = !!o.paid_at && o.status !== 'refunded';
  return json({ ok: true, paid, pending: !paid && o.status === 'pending' });
}

// The document needs a name and an address to go to. Noa's pages ask before this step; the 1,290 page asks beside the card.
async function withBuyer(o, buyer) {
  if (o.product !== cfg.product.id || (o.contact?.name && o.contact?.email)) return o;
  const name = String(buyer?.name || o.contact?.name || '').trim().slice(0, 80), email = String(buyer?.email || o.contact?.email || '').trim().slice(0, 120);
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'buyer_required');
  return await one(`UPDATE orders SET contact=COALESCE(contact,'{}'::jsonb) || $2::jsonb, updated_at=now() WHERE order_id=$1 AND paid_at IS NULL RETURNING *`,
    [o.order_id, JSON.stringify({ name, email })]) || o;
}
