import { q, one } from '../lib/db.js';
import { cfg, orderLink, orderProduct } from '../lib/config.js';
import { handle, readJson, json, httpError } from '../lib/util.js';
import { ownedOrder } from '../lib/store.js';
import { createPaypalOrder, capturePaypalOrder, getPaypalOrder, capturesOf, paypalError } from '../lib/paypal.js';
import { applyCapture } from '../lib/payment.js';
import { flushNotify } from '../lib/notify.js';
import { flushOutbox } from '../lib/meta.js';
export const config = { maxDuration: 30 };
export const POST = handle(async (request) => {
  if (cfg.environment === 'production' || cfg.paypal.env !== 'sandbox') throw httpError(404, 'not_found');
  const b = await readJson(request, 4096);
  const order = await ownedOrder(b.order_id, b.token);
  if (order.product !== cfg.noa.id) throw httpError(409, 'wrong_offer');
  if (order.paid_at) {
    const meta = await flushOutbox({ orderId: order.order_id });
    return json({ ok: true, already_paid: true, order_id: order.order_id, meta });
  }
  const email = cfg.make.testRecipients[0];
  if (!email) throw httpError(409, 'no_test_recipient');
  const script = 'תסריט בדיקה מדומה. עמד בציפיות?';
  const contact = { name: 'בדיקת Sandbox', phone: '', email };
  const brief = { ...(order.brief || {}), business_name: 'עסק בדיקה', promote: script, approved_script: script, sandbox_simulated_approval: true };
  await q(`UPDATE orders SET contact=$2::jsonb, brief=$3::jsonb, noa_draft_approved_at=now(), updated_at=now() WHERE order_id=$1 AND paid_at IS NULL`, [order.order_id, JSON.stringify(contact), JSON.stringify(brief)]);
  await q(`INSERT INTO notify_outbox(id,action,order_id,secret_link) VALUES ('receipt:'||$1,'receipt',$1,$2) ON CONFLICT (id) DO UPDATE SET secret_link=EXCLUDED.secret_link WHERE notify_outbox.status='pending'`, [order.order_id, orderLink(order, b.token)]);
  const fresh = await one('SELECT * FROM orders WHERE order_id=$1', [order.order_id]);
  const product = orderProduct(fresh);
  let ppId = fresh.paypal_order_id;
  let ppOrder = null;
  if (!ppId) {
    const pp = await createPaypalOrder(fresh.order_id, product);
    ppId = pp.id; ppOrder = pp;
    await q(`UPDATE orders SET paypal_order_id=$2, status='checkout', updated_at=now() WHERE order_id=$1`, [fresh.order_id, ppId]);
  } else {
    ppOrder = await getPaypalOrder(ppId);
  }
  const approve = (ppOrder.links || []).find(l => l.rel === 'approve')?.href || `https://www.sandbox.paypal.com/checkoutnow?token=${ppId}`;
  if (ppOrder.status !== 'APPROVED' && ppOrder.status !== 'COMPLETED') {
    return json({ ok: false, stage: 'awaiting_buyer_approval', order_id: fresh.order_id, paypal_order_id: ppId, approve_url: approve, paypal_status: ppOrder.status });
  }
  let res = await capturePaypalOrder(ppId);
  if (!res.ok && res.status === 422) ppOrder = await getPaypalOrder(ppId);
  else if (!res.ok) return json({ ok: false, stage: 'capture', paypal: paypalError(res), order_id: fresh.order_id, paypal_order_id: ppId }, 502);
  else ppOrder = res.data;
  const caps = capturesOf(ppOrder);
  let result = null;
  for (const c of caps) result = await applyCapture(fresh.order_id, c, 'sandbox_sim');
  await flushNotify({ orderId: fresh.order_id });
  const meta = await flushOutbox({ orderId: fresh.order_id });
  const final = await one('SELECT order_id,status,paid_at,paid_via,amount,currency FROM orders WHERE order_id=$1', [fresh.order_id]);
  const outbox = await q('SELECT event_id,status,attempts,last_error FROM meta_outbox WHERE order_id=$1', [fresh.order_id]);
  return json({ ok: true, order: final, paypal_order_id: ppId, captures: caps.map(c => ({ id: c.id, status: c.status, amount: c.amount })), result, meta, outbox });
});
