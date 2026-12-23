import { q, one, transaction } from '../../lib/db.js';
import { handle,json,readJson,httpError } from '../../lib/util.js';
import { requireAdmin } from '../../lib/admin.js';
import { cfg } from '../../lib/config.js';
export const GET=handle(async request=>{
  await requireAdmin(request);
  const p=new URL(request.url).searchParams, contact=p.get('contact'), tests=p.get('tests')==='1';
  const cards=await q(`SELECT c.contact_id,c.phone,c.is_test,c.paused_until,c.opted_out_at,c.handoff_at,c.handoff_reason,c.last_inbound_at,s.facts,s.analysis,s.analyzed_at,
    l.order_id,l.product,o.status AS payment_status,o.paid_at,
    (SELECT count(*)::int FROM wa_messages m WHERE m.environment=c.environment AND m.contact_id=c.contact_id AND m.direction='in') AS messages
    FROM wa_chats c LEFT JOIN wa_customers s USING(environment,contact_id)
    LEFT JOIN LATERAL (SELECT order_id, product FROM wa_checkout_links WHERE environment=c.environment AND contact_id=c.contact_id AND product=CASE WHEN c.noa_route_id IS NOT NULL THEN 'noa_590' ELSE 'ad_1290' END ORDER BY created_at DESC LIMIT 1) l ON true
    LEFT JOIN orders o ON o.order_id=l.order_id
    WHERE c.environment=$1 AND ($2 OR NOT c.is_test) AND ($3::text IS NULL OR c.contact_id=$3)
    ORDER BY c.last_inbound_at DESC NULLS LAST LIMIT 100`,[cfg.environment,tests,contact]);
  const messages=contact?await q(`SELECT direction,body,message_at,status,delivery_status,message_type,asset_id,noa_sales_review,
    COALESCE(conversation_id LIKE 'noa-%',false) OR noa_sales_review IS NOT NULL AS is_noa FROM wa_messages
    WHERE environment=$1 AND contact_id=$2 ORDER BY message_at DESC,created_at DESC LIMIT 300`,[cfg.environment,contact]):[];
  messages.reverse();
  return json({ok:true,cards,messages});
});
export const POST=handle(async request=>{
  const admin=await requireAdmin(request), b=await readJson(request,2048);
  if(typeof b.contact_id!=='string'||!['pause','resume'].includes(b.action))throw httpError(400,'invalid_action');
  if(!await one('SELECT 1 FROM wa_chats WHERE environment=$1 AND contact_id=$2',[cfg.environment,b.contact_id]))throw httpError(404,'not_found');
  await transaction([
    {text:`UPDATE wa_chats SET paused_until=CASE WHEN $3='pause' THEN now()+interval '7 days' ELSE NULL END,
      handoff_at=CASE WHEN $3='resume' THEN NULL ELSE handoff_at END,
      handoff_reason=CASE WHEN $3='resume' THEN NULL ELSE handoff_reason END,
      conversation_id=CASE WHEN $3='resume' THEN NULL ELSE conversation_id END,updated_at=now() WHERE environment=$1 AND contact_id=$2`,params:[cfg.environment,b.contact_id,b.action]},
    {text:'INSERT INTO admin_audit (admin_user,action,details) VALUES ($1,$2,$3::jsonb)',params:[admin,'wa_'+b.action,JSON.stringify({contact_id:b.contact_id})]}
  ]);
  return json({ok:true});
});
