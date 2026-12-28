import { one } from './db.js';
import { cfg } from './config.js';
import { noaLaunchPaused } from './noa-warm.js';
import { roastChannel } from './noa-channel.js';
import { threeBlock } from './noa-three.js';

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

// The places belong to Noa's own launch: a film from the thief ad neither takes one nor needs one.
// A live draft link holds the offer until it expires. Unsettled provider
// payments and verified sales keep their place even after the link expires.
// The places are for businesses: a groom roast neither takes one nor needs one.
const launchPlacesSql = `SELECT l.contact_id, bool_or(o.paid_at IS NOT NULL) AS paid
  FROM wa_checkout_links l JOIN wa_chats c USING(environment,contact_id)
  LEFT JOIN orders o ON o.order_id=l.order_id AND o.environment=l.environment
  WHERE l.environment=$1 AND l.product=$2 AND l.noa_channel IS DISTINCT FROM '${cfg.scene.channel}' AND l.noa_channel IS DISTINCT FROM '${roastChannel}' AND NOT c.is_test AND (
    o.paid_at IS NOT NULL OR o.status IN ('approved','pending') OR
    (l.revoked_at IS NULL AND l.expires_at>now() AND EXISTS (${currentNoaDraftSql}))
  ) GROUP BY l.contact_id`;

export const launchPlaceAvailableSql = `NOT EXISTS (SELECT 1 FROM launch_places WHERE contact_id=$3 AND paid)
  AND ((SELECT count(*) FROM launch_places)<$4 OR EXISTS (SELECT 1 FROM launch_places WHERE contact_id=$3))`;

export const launchPlacesCte = `WITH launch_places AS (${launchPlacesSql})`;

export async function noaLaunchAvailable(contact) {
  if (contact.is_test || [cfg.scene.channel, roastChannel].includes(contact.noa_channel)) return true;
  const row = await one(`${launchPlacesCte} SELECT ${launchPlaceAvailableSql} AS available`,
    [cfg.environment,cfg.noa.id,contact.contact_id,cfg.noa.launchBusinessLimit]);
  return row?.available === true;
}

// Launch places still free. Test chats never hold one.
export async function noaLaunchPlacesLeft() {
  const row = await one(`${launchPlacesCte} SELECT count(*)::int AS taken FROM launch_places`,[cfg.environment,cfg.noa.id]);
  return Math.max(0, cfg.noa.launchBusinessLimit - (row?.taken || 0));
}

export async function noaPaymentBlock(order) {
  if (order.product === cfg.three.id && !order.paid_at) return noaLaunchPaused() ? 'noa_paused' : threeBlock(order);
  if (order.product !== cfg.noa.id || order.paid_at) return null;
  if (noaLaunchPaused()) return 'noa_paused';
  if (!order.noa_draft_approved_at) return 'draft_approval_required';
  const current = await one(`SELECT 1 FROM wa_checkout_links l WHERE l.order_id=$1 AND l.environment=$2 AND l.product=$3
    AND l.revoked_at IS NULL AND (l.expires_at>now() OR $4 IN ('approved','pending'))
    AND EXISTS (${currentNoaDraftSql})`, [order.order_id,order.environment,cfg.noa.id,order.status]);
  return current ? null : 'draft_superseded';
}
