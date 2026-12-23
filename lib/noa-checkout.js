
import { one } from './db.js';
import { cfg } from './config.js';
import { noaLaunchPaused } from './noa-warm.js';

// The link already binds an explicit approval to its draft. The active route and latest version
// are checked again before any new payment. The query expects `l` to be a wa_checkout_links row.
export const currentNoaDraftSql = `SELECT d.body,d.noa_brief_quote,d.noa_action_quote,a.created_at FROM wa_chats c
  JOIN LATERAL (
    SELECT id,body,noa_brief_quote,noa_action_quote,created_at,status,delivery_status FROM wa_messages
    WHERE environment=c.environment AND contact_id=c.contact_id AND conversation_id=c.noa_route_id
      AND direction='out' AND noa_draft_code IS NOT NULL
    ORDER BY created_at DESC,id DESC LIMIT 1
  ) d ON d.id=l.noa_draft_id AND d.status='accepted' AND d.delivery_status IS DISTINCT FROM 'failed'
  JOIN wa_messages a ON a.environment=c.environment AND a.contact_id=c.contact_id AND a.id=l.noa_approval_id
    AND a.direction='in' AND a.created_at>=d.created_at
  WHERE c.environment=l.environment AND c.contact_id=l.contact_id`;

export async function noaPaymentBlock(order) {
  if (order.product !== cfg.noa.id || order.paid_at) return null;
  if (noaLaunchPaused()) return 'noa_paused';
  if (!order.noa_draft_approved_at) return 'draft_approval_required';
  // Preview Sandbox simulation only: never in production, never with live PayPal.
  if (cfg.environment !== 'production' && cfg.paypal.env === 'sandbox' && order.brief?.sandbox_simulated_approval) return null;
  const current = await one(`SELECT 1 FROM wa_checkout_links l WHERE l.order_id=$1 AND l.environment=$2 AND l.product=$3
    AND l.revoked_at IS NULL AND EXISTS (${currentNoaDraftSql})`, [order.order_id,order.environment,cfg.noa.id]);
  return current ? null : 'draft_superseded';
}
