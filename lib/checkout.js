// What every payment is checked for before it opens, whoever clears it.
import { cfg, orderProduct } from './config.js';
import { httpError } from './util.js';
import { briefMissing } from './store.js';
import { noaPaymentBlock } from './noa-checkout.js';

export async function payable(o) {
  const product = orderProduct(o);
  if (!product) throw httpError(409, 'order_product_mismatch');
  const blocked = await noaPaymentBlock(o);
  if (blocked) throw httpError(409, blocked);
  if (product.id === cfg.noa.id && (!o.contact?.name || !(o.noa_draft_approved_at ? o.contact?.email : o.contact?.phone) || briefMissing(o.brief).length)) throw httpError(409, 'brief_required');
  if (product.id === cfg.three.id && !(o.contact?.name && o.contact?.phone && o.contact?.email && o.brief?.business_name)) throw httpError(409, 'brief_required');
  if (o.paid_at) throw httpError(409, 'already_paid');
  return product;
}
