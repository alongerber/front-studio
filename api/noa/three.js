// The page of three films. GET: what this link opens, an order of three or the rest of the price after a first film.
// POST: the customer's details, kept together with the sum before PayPal opens.
import { cfg } from '../../lib/config.js';
import { one } from '../../lib/db.js';
import { createOrder, ownedOrder, publicOrder, rateLimit, serverEvent } from '../../lib/store.js';
import { noaPaymentBlock } from '../../lib/noa-checkout.js';
import { firstFilm, completedBy } from '../../lib/noa-three.js';
import { clientIp, handle, httpError, json, readJson } from '../../lib/util.js';

// The page needs no more of an order than this.
const view = order => {
  const { brief, ...shown } = publicOrder(order);
  return { ...shown, business:brief.business_name || '', completes:brief.three?.completes || null };
};
async function quote(first) {
  const rest = firstFilm(first);
  if (!rest) throw httpError(409, 'first_order_unavailable');
  if (await completedBy(rest.completes)) throw httpError(409, 'already_completed');
  return rest;
}

export const GET = handle(async request => {
  const order = await ownedOrder(new URL(request.url).searchParams.get('order_id'), request.headers.get('x-order-token'));
  if (order.product === cfg.three.id) return json({ ok:true, order:view(order) });
  const rest = await quote(order);
  return json({ ok:true, rest:{ ...rest, contact:view(order).contact, business:view(order).business } });
});

export const POST = handle(async request => {
  const b = await readJson(request, 6400);
  await rateLimit('noa-three:' + (clientIp(request) || 'noip'), 15);
  const field = (name, max) => typeof b[name] === 'string' ? b[name].trim().slice(0, max) : '';
  const contact = { name:field('name', 80), phone:field('phone', 20), email:field('email', 120) };
  const business = field('business', 120);
  if (contact.name.length < 2 || business.length < 2 || !/^\+?\d{9,15}$/.test(contact.phone.replace(/[\s()-]/g, '')) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) || b.accepted !== true) throw httpError(400, 'details_required');
  let order, token;
  if (b.order) {
    order = await ownedOrder(b.order.order_id, b.order.token);
    token = b.order.token;
    if (order.product !== cfg.three.id) throw httpError(409, 'wrong_offer');
  } else {
    const rest = b.first ? await quote(await ownedOrder(b.first.order_id, b.first.token)) : null;
    const consent = { analytics:'denied', ads:'denied' };
    const made = await createOrder({ consent, clientRef:b.client_ref, product:{ ...cfg.three, amount:rest?.amount || cfg.three.amount } });
    token = made.token;
    order = await one(`UPDATE orders SET amount=$2,brief=$3::jsonb,updated_at=now() WHERE order_id=$1 AND paid_at IS NULL RETURNING *`,
      [made.orderId, rest?.amount || cfg.three.amount, JSON.stringify({ three:rest ? { completes:rest.completes, credit:rest.credit } : {} })]);
    if (!order) throw httpError(409, 'order_locked');
  }
  const blocked = await noaPaymentBlock(order);
  if (blocked) throw httpError(409, blocked);
  const saved = await one(`UPDATE orders SET contact=$2::jsonb,brief=brief || $3::jsonb,updated_at=now()
    WHERE order_id=$1 AND paid_at IS NULL AND status IN ('created','checkout','failed') RETURNING *`,
    [order.order_id, JSON.stringify(contact), JSON.stringify({ business_name:business, promote:cfg.three.name + (order.brief?.three?.completes ? ', השלמה להזמנה ' + order.brief.three.completes : '') })]);
  if (!saved) throw httpError(409, 'order_locked');
  await serverEvent('lead_captured', { orderId:order.order_id });
  return json({ ok:true, order_id:order.order_id, token, amount:saved.amount });
});
