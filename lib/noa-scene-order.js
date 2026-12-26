// What a film from the thief ad costs this customer, and the page on which its scene is read and approved.
// Prices come from settings (cfg.scene). Whatever has no setting is not offered, and nothing here needs a new table:
// what was agreed is kept with the message that carried the script, and with the order.
import { createHmac } from 'node:crypto';
import { one, q } from './db.js';
import { cfg } from './config.js';
import { safeEqual, httpError } from './util.js';
import { chatOffer, friendOpening, againOpening } from './noa-channel.js';

const env = () => cfg.environment;
const whatsapp = '972559501280';
const signature = value => {
  const secret = process.env.WA_ELEVENLABS_REPLY_SECRET;
  if (!secret) throw httpError(503, 'sales_not_configured');
  return createHmac('sha256', secret).update(value).digest();
};
const chatLink = text => 'https://wa.me/' + whatsapp + (text ? '?text=' + encodeURIComponent(text) : '');

/* ── Price ── */

// A customer's own code, for a friend's first message. It says nothing about the customer and cannot be guessed.
export const friendCode = contact => signature('scene-friend-v1:' + env() + ':' + contact).toString('hex').slice(0, 8).toUpperCase();
const codeIn = body => String(body || '').startsWith(friendOpening) ? body.match(/קוד ([A-F0-9]{8})(?![A-F0-9])/u)?.[1] || null : null;
const paidScenes = `FROM orders o JOIN wa_checkout_links l ON l.order_id=o.order_id AND l.environment=o.environment
  WHERE o.environment=$1 AND o.product='${cfg.noa.id}' AND o.noa_channel='${cfg.scene.channel}' AND o.paid_at IS NOT NULL AND o.status IN ('paid','partially_refunded')`;
const less = (amount, by) => Math.max(Number(cfg.scene.floor), Number(amount) - by).toFixed(2);

// One price, never two reductions together: the lowest of the regular price, a second film and a friend's credit.
export async function sceneQuote(contact, route = null) {
  const regular = {price:cfg.scene.amount, deal:null};
  const told = route && await one(`SELECT noa_sales_review->>'price' AS price, noa_sales_review->>'deal' AS deal FROM wa_messages
    WHERE environment=$1 AND contact_id=$2 AND conversation_id=$3 AND direction='out' AND status='accepted'
      AND noa_sales_review->>'price' IS NOT NULL AND created_at>now()-interval '7 days' ORDER BY created_at LIMIT 1`, [env(), contact, route]);
  // Whoever was already told a price in this chat keeps it for a week, also when the setting changes meanwhile.
  if (told && !told.deal && Number(told.price) > 0) regular.price = Number(told.price).toFixed(2);
  const options = [regular];
  if (cfg.scene.again) {
    const second = await secondFilm(contact);
    if (second && await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND direction='in'
      AND body LIKE $3 AND created_at>=$4 LIMIT 1`, [env(), contact, againOpening + '%', second.delivered_at]))
      options.push({price:less(cfg.scene.again, 0), deal:'again', until:second.until});
  }
  if (cfg.scene.referral) {
    const credit = await one(`SELECT (SELECT count(DISTINCT o.order_id) ${paidScenes} AND o.brief->'scene'->>'friend_of'=$2 AND l.contact_id<>$3)
      - (SELECT count(DISTINCT o.order_id) ${paidScenes} AND l.contact_id=$3 AND o.brief->'scene'->>'deal'='friend') AS left`, [env(), friendCode(contact), contact]);
    if (Number(credit?.left) > 0) options.push({price:less(regular.price, Number(cfg.scene.referral)), deal:'friend'});
  }
  return options.reduce((best, option) => Number(option.price) < Number(best.price) ? option : best);
}

// The first film's delivery opens two weeks for a second one, once.
async function secondFilm(contact) {
  const row = await one(`SELECT min(s.changed_at) AS delivered_at, min(s.changed_at)+make_interval(days=>$3) AS until ${paidScenes.replace('WHERE',
    "JOIN order_stage_log s ON s.order_id=o.order_id AND s.to_stage='delivered' WHERE")} AND l.contact_id=$2
    AND NOT EXISTS (SELECT 1 ${paidScenes} AND l.contact_id=$2 AND o.brief->'scene'->>'deal'='again')`, [env(), contact, cfg.scene.againDays]);
  return row?.delivered_at && new Date(row.until) > new Date() ? row : null;
}

// What goes into the order with the approved script: its price, why, and who sent the customer.
export async function sceneOrder(link) {
  const draft = await one('SELECT noa_sales_review AS review,conversation_id FROM wa_messages WHERE environment=$1 AND id=$2', [env(), link.noa_draft_id]);
  const price = Number(draft?.review?.price) > 0 ? Number(draft.review.price).toFixed(2) : (await sceneQuote(link.contact_id, draft?.conversation_id)).price;
  const friend = await one(`SELECT body FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND direction='in' AND body LIKE $3 ORDER BY created_at LIMIT 1`,
    [env(), link.contact_id, friendOpening + '%']);
  const code = codeIn(friend?.body);
  return {amount:price, scene:{price, ...(draft?.review?.deal ? {deal:draft.review.deal} : {}),
    ...(code && code !== friendCode(link.contact_id) ? {friend_of:code} : {})}};
}

// The one extra on the order page. The total is always the film's own price plus it, computed here and nowhere else.
export const extraName = 'סיום נוסף וגרסה קצרה לסטורי';
export function sceneTotal(order, extra) {
  const base = Number(order.brief?.scene?.price);
  if (chatOffer(order.noa_channel) !== 'scene' || !(base >= Number(cfg.scene.floor))) return null;
  const adds = !!extra && !!cfg.scene.extra;
  return {amount:(base + (adds ? Number(cfg.scene.extra) : 0)).toFixed(2), extras:adds ? extraName : null};
}
// What the order page shows of this offer.
export function sceneView(order) {
  if (chatOffer(order.noa_channel) !== 'scene') return {};
  return {offer:'scene', ...(!order.paid_at && cfg.scene.extra && order.brief?.scene?.price
    ? {extra:{name:extraName, amount:cfg.scene.extra, base:Number(order.brief.scene.price).toFixed(2), chosen:!!order.brief.extras}} : {})};
}
// After delivery, on the customer's own page: a second film while it is open, and a link for a friend.
export async function sceneNext(order) {
  if (chatOffer(order.noa_channel) !== 'scene' || !['delivered','completed'].includes(order.production_stage)) return {};
  const link = await one('SELECT contact_id FROM wa_checkout_links WHERE environment=$1 AND order_id=$2 ORDER BY created_at LIMIT 1', [env(), order.order_id]);
  if (!link) return {};
  const second = cfg.scene.again ? await secondFilm(link.contact_id) : null;
  return {
    ...(second ? {again:{amount:less(cfg.scene.again, 0), until:new Date(second.until).toISOString(), link:chatLink(againOpening)}} : {}),
    ...(cfg.scene.referral ? {friend:{amount:cfg.scene.referral, link:chatLink(friendOpening + ' קוד ' + friendCode(link.contact_id) + '. העסק שלי: ')}} : {}),
  };
}

/* ── The scene's own page ── */

export const scenePageEnabled = () => process.env.NOA_SCENE_PAGE === 'on';
export const chatUrl = () => chatLink('');
// The link opens one script and nothing else. The message it names is the server's own.
export function sceneToken(replyId) {
  const id = String(replyId).match(/^reply:([a-f0-9]{64})$/u)?.[1];
  if (!id) return null;
  return Buffer.from(id, 'hex').toString('base64url') + '.' + signature('scene-page-v1:' + env() + ':' + id).subarray(0, 18).toString('base64url');
}
export const sceneUrl = replyId => { const token = sceneToken(replyId); return token && cfg.siteUrl + '/script#d=' + token; };
export function sceneMessageId(token) {
  const [part, , extra] = String(token || '').split('.');
  const id = /^[\w-]{43}$/u.test(part) ? Buffer.from(part, 'base64url').toString('hex') : '';
  if (extra !== undefined || !/^[a-f0-9]{64}$/u.test(id) || !safeEqual(sceneToken('reply:' + id), String(token))) throw httpError(404, 'script_not_found');
  return 'reply:' + id;
}
export const sceneMessage = id => one(`SELECT m.*,c.noa_route_id,c.noa_channel AS chat_channel FROM wa_messages m JOIN wa_chats c USING(environment,contact_id)
  WHERE m.environment=$1 AND m.id=$2 AND m.direction='out' AND m.noa_draft_code IS NOT NULL`, [env(), id]);
export const linkFor = draftId => q(`SELECT l.id,o.paid_at,o.status FROM wa_checkout_links l LEFT JOIN orders o ON o.order_id=l.order_id
  WHERE l.environment=$1 AND l.noa_draft_id=$2 AND l.revoked_at IS NULL AND l.expires_at>now() ORDER BY l.created_at DESC LIMIT 1`, [env(), draftId]).then(rows => rows[0] || null);
