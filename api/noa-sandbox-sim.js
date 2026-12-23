// Preview-only acceptance simulation: simulated script approval -> Sandbox card payment ->
// verified capture -> paid email queue -> production queue. 404 in production / live PayPal.
// Caller must own the order (order_id + token from POST /api/order). No real money can move:
// cfg.paypal.env is sandbox outside production, and this handler re-checks both.
import { q, one } from '../lib/db.js';
import { cfg, orderLink, orderProduct } from '../lib/config.js';
import { handle, readJson, json, httpError } from '../lib/util.js';
import { ownedOrder } from '../lib/store.js';
import { noaPaymentBlock } from '../lib/noa-checkout.js';
import { createSandboxCardOrder, capturePaypalOrder, getPaypalOrder, capturesOf, paypalError } from '../lib/paypal.js';
import { applyCapture } from '../lib/payment.js';
import { flushNotify } from '../lib/notify.js';

export const config = { maxDuration: 30 };

// Preview/Sandbox only: finish an already buyer-approved Sandbox order whose return to the
// site failed, then report capture, mail queue and production-queue state. Idempotent:
// an already-paid order is only read and its pending mail flushed.
export const GET = handle(async (request) => {
  if (cfg.environment === 'production' || cfg.paypal.env !== 'sandbox') throw httpError(404, 'not_found');
  const orderId = new URL(request.url).searchParams.get('order_id');
  const order = orderId && await one('SELECT * FROM orders WHERE order_id=$1 AND environment=$2', [orderId, cfg.environment]);
  if (!order) throw httpError(404, 'not_found');
  let caps = [], result = null;
  if (!order.paid_at && order.paypal_order_id) {
    const blocked = await noaPaymentBlock(order);
    if (blocked) throw httpError(409, blocked);
    let res = await capturePaypalOrder(order.paypal_order_id);
    let ppOrder = res.data;
    if (!res.ok && res.status === 422) ppOrder = await getPaypalOrder(order.paypal_order_id);
    else if (!res.ok) return json({ ok: false, stage: 'capture', paypal: paypalError(res), order_id: order.order_id, paypal_order_id: order.paypal_order_id, paypal_status: ppOrder && ppOrder.status || null }, 502);
    caps = capturesOf(ppOrder);
    for (const c of caps) result = await applyCapture(order.order_id, c, 'sandbox_sim_finish');
    if (!caps.length) return json({ ok: true, paid: false, paypal_status: ppOrder && ppOrder.status || 'UNKNOWN', order_id: order.order_id, paypal_order_id: order.paypal_order_id });
  }
  await flushNotify({ orderId: order.order_id });
  const final = await one('SELECT order_id,status,paid_at,paid_via,brief_done_at,due_base,amount,currency FROM orders WHERE order_id=$1', [order.order_id]);
  const mail = await q('SELECT action,status,attempts,last_error FROM notify_outbox WHERE order_id=$1 ORDER BY id', [order.order_id]);
  return json({ ok: true, order: final, paypal_order_id: order.paypal_order_id,
    captures: caps.map(c => ({ id: c.id, status: c.status, amount: c.amount })), result, mail,
    in_production_queue: !!(final.paid_at && final.brief_done_at) });
});

export const POST = handle(async (request) => {
  if (cfg.environment === 'production' || cfg.paypal.env !== 'sandbox') throw httpError(404, 'not_found');
  const b = await readJson(request, 4096);
  const order = await ownedOrder(b.order_id, b.token);
  if (order.product !== cfg.noa.id) throw httpError(409, 'wrong_offer');
  if (order.paid_at) throw httpError(409, 'already_paid');
  const email = cfg.make.testRecipients[0];
  if (!email) throw httpError(409, 'no_test_recipient');
  const script = 'תסריט בדיקה מדומה לפיצה בלה בנשר. נועה נכנסת רעבה, המגש מגיע, והיא שותקת. עמד בציפיות?';
  const contact = { name: 'בדיקת Sandbox', phone: '', email };
  const brief = { ...(order.brief || {}), business_name: 'פיצה בלה בנשר', promote: script,
    approved_script: script, sandbox_simulated_approval: true };
  await q(`UPDATE orders SET contact=$2::jsonb, brief=$3::jsonb, noa_draft_approved_at=now(), updated_at=now()
           WHERE order_id=$1 AND paid_at IS NULL`, [order.order_id, JSON.stringify(contact), JSON.stringify(brief)]);
  await q(`INSERT INTO notify_outbox(id,action,order_id,secret_link) VALUES ('receipt:'||$1,'receipt',$1,$2)
           ON CONFLICT (id) DO UPDATE SET secret_link=EXCLUDED.secret_link WHERE notify_outbox.status='pending'`,
    [order.order_id, orderLink(order, b.token)]);
  const fresh = await one('SELECT * FROM orders WHERE order_id=$1', [order.order_id]);
  const blocked = await noaPaymentBlock(fresh);
  if (blocked) throw httpError(409, blocked);
  const product = orderProduct(fresh);
  let ppId = fresh.paypal_order_id;
  if (!ppId) {
    let pp; try { pp = await createSandboxCardOrder(fresh.order_id, product); } catch (e) { return json({ ok: false, stage: 'create_card_order', paypal: e.paypal || String(e.message || e), order_id: fresh.order_id }, 502); }
    ppId = pp.id;
    await q(`UPDATE orders SET paypal_order_id=$2, status='checkout', updated_at=now() WHERE order_id=$1`, [fresh.order_id, ppId]);
  }
  let res = await capturePaypalOrder(ppId);
  let ppOrder = res.data;
  if (!res.ok && res.status === 422) ppOrder = await getPaypalOrder(ppId);
  else if (!res.ok) return json({ ok: false, stage: 'capture', paypal: paypalError(res), order_id: fresh.order_id, paypal_order_id: ppId }, 502);
  const caps = capturesOf(ppOrder);
  let result = null;
  for (const c of caps) result = await applyCapture(fresh.order_id, c, 'sandbox_sim');
  await flushNotify({ orderId: fresh.order_id });
  const final = await one('SELECT order_id,status,paid_at,paid_via,brief_done_at,due_base,amount,currency FROM orders WHERE order_id=$1', [fresh.order_id]);
  const mail = await q('SELECT action,status,attempts,last_error FROM notify_outbox WHERE order_id=$1 ORDER BY id', [fresh.order_id]);
  return json({ ok: true, simulated_approval: true, order: final, paypal_order_id: ppId,
    captures: caps.map(c => ({ id: c.id, status: c.status, amount: c.amount })), result, mail });
});
