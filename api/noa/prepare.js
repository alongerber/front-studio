// Save the direction and contact details together. A retry can never prepare a different offer.
import {updatesEnabled} from '../../lib/noa-service.js';
import { cfg, orderLink } from '../../lib/config.js';
import { transaction } from '../../lib/db.js';
import { ownedOrder, rateLimit, serverEvent } from '../../lib/store.js';
import { noaPaymentBlock } from '../../lib/noa-checkout.js';
import { handle, readJson, json, httpError } from '../../lib/util.js';

export const POST = handle(async request => {
  const b = await readJson(request, 6400);
  const order = await ownedOrder(b.order_id, b.token);
  if (order.product !== cfg.noa.id) throw httpError(409, 'wrong_offer');
  const blocked = await noaPaymentBlock(order);
  if (blocked) throw httpError(409,blocked);
  await rateLimit('noa-prepare:' + order.order_id, 15);
  const field = (name, max) => typeof b[name] === 'string' ? b[name].trim().slice(0, max) : '';
  const contact = {name:field('name', 80), phone:order.noa_draft_approved_at ? (order.contact?.phone || '') : field('phone', 20), email:field('email', 120)};
  const brief = {business_name:field('business', 120), promote:order.noa_draft_approved_at ? String(order.brief?.approved_script || '') : field('direction', 900)};
  if (contact.name.length < 2 || (!order.noa_draft_approved_at && !/^\+?\d{9,15}$/.test(contact.phone.replace(/[\s()-]/g, ''))) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) || brief.business_name.length < 2 || brief.promote.length < 2 ||
      b.accepted !== true) throw httpError(400, 'details_required');
  const canMail = cfg.environment === 'production' || cfg.make.testRecipients.includes(contact.email.toLowerCase());
  const [updated] = await transaction([
    {text:`UPDATE orders SET contact=$2::jsonb,noa_updates_consent=$4,brief=brief || $3::jsonb,updated_at=now() WHERE order_id=$1
            AND paid_at IS NULL AND status IN ('created','checkout','failed') RETURNING order_id`,
     params:[order.order_id,JSON.stringify(contact),JSON.stringify(brief),updatesEnabled() && b.service_updates===true]},
    {text:`INSERT INTO notify_outbox(id,action,order_id,secret_link)
            SELECT 'receipt:' || order_id,'receipt',order_id,$2 FROM orders WHERE order_id=$1 AND paid_at IS NULL AND status IN ('created','checkout','failed') AND $3
            ON CONFLICT (id) DO UPDATE SET secret_link=EXCLUDED.secret_link WHERE notify_outbox.status='pending'`,
     params:[order.order_id,orderLink(order,b.token),canMail]}
  ]);
  if (!updated.length) throw httpError(409, 'order_locked');
  await serverEvent('lead_captured',{orderId:order.order_id,sessionId:order.session_id,anonymousId:order.anonymous_id});
  return json({saved:true});
});
