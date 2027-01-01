// Three films with Noa, paid on a page of their own: the full price for a new customer, or the rest of it for whoever
// already paid for one film. What was already paid is read from that first order on the server; the browser never says a sum.
import { one } from './db.js';
import { cfg, orderProduct } from './config.js';
import { roastChannel } from './noa-channel.js';

// A paid order for one film of Noa's own, at her price. A film from another ad is another product and does not count,
// and neither does a groom roast, which costs the same and is not for a business.
export function firstFilm(order) {
  const product = order?.product === cfg.noa.id && order.status === 'paid' && order.paid_at ? orderProduct(order) : null;
  return product && !product.scene && order.noa_channel !== roastChannel ? { completes:order.order_id, credit:product.amount, amount:(Number(cfg.three.amount) - Number(product.amount)).toFixed(2) } : null;
}
// One film can be completed to three only once. A payment that is still being settled holds the place.
export async function completedBy(firstId, exceptId = null) {
  return one(`SELECT order_id FROM orders WHERE environment=$1 AND product=$2 AND brief->'three'->>'completes'=$3 AND order_id IS DISTINCT FROM $4
    AND status IN ('approved','pending','paid','partially_refunded') LIMIT 1`, [cfg.environment, cfg.three.id, firstId, exceptId]);
}
// Checked again right before a PayPal order is opened and before the money is taken.
export async function threeBlock(order) {
  const completes = order.brief?.three?.completes;
  if (!completes) return null;
  const first = firstFilm(await one('SELECT * FROM orders WHERE order_id=$1 AND environment=$2', [completes, cfg.environment]));
  if (!first || Number(first.amount) !== Number(order.amount)) return 'first_order_changed';
  return await completedBy(completes, order.order_id) ? 'already_completed' : null;
}
