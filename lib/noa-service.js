// Service updates never reuse marketing consent, expose tokens in logs, or retry an ambiguous send.
import {one,q} from './db.js';
import {cfg,orderLink} from './config.js';
import {newToken,sha256} from './util.js';

export function updatesEnabled() {
  return process.env.NOA_SERVICE_UPDATES!=='false' && cfg.environment==='production' &&
    process.env.WA_MODE==='live' && !!process.env.WA_META_TOKEN && /^\d+$/.test(process.env.WA_PHONE_ID||'');
}
export async function serviceUpdate(id,event) {
  if (!updatesEnabled()) return;
  const row=await one(`SELECT o.order_id,o.product,o.noa_delivery_version,o.production_stage,c.phone,c.bsuid,
    c.last_inbound_at>now()-interval '24 hours' AS recent FROM orders o
    JOIN wa_checkout_links l USING(order_id,environment) JOIN wa_chats c USING(contact_id,environment)
    WHERE o.order_id=$1 AND o.environment=$2 AND o.noa_updates_consent AND o.product='noa_590'
    AND o.paid_at IS NOT NULL AND o.status IN ('paid','partially_refunded') AND o.noa_draft_approved_at IS NOT NULL
    AND NOT c.is_test AND c.opted_out_at IS NULL AND c.handoff_at IS NULL
    AND (c.paused_until IS NULL OR c.paused_until<=now()) AND (c.phone IS NOT NULL OR c.bsuid IS NOT NULL)
    AND l.noa_approval_id IS NOT NULL`,[id,cfg.environment]);
  if(!row) return;
  const paid=event==='paid';
  if(!paid && (row.production_stage!=='delivered'||event!=='delivery-'+row.noa_delivery_version)) return;
  // Outside the service window only an approved utility template with one body URL parameter may be used.
  const template=process.env[paid?'NOA_PAID_TEMPLATE':'NOA_DELIVERY_TEMPLATE'];
  // Consent covers a payment confirmation and one ready notification per order.
  const manual=(!paid && row.noa_delivery_version>1) || (!row.recent && !template);
  const claimed=await one(`INSERT INTO noa_service_updates(order_id,event,state)
    VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event`,[id,event,manual?'manual':'sending']);
  if(!claimed||manual)return;
  let state='uncertain',provider=null;
  try {
    const token=newToken();
    await q(`INSERT INTO order_access(order_id,token_hash,issued_by,expires_at)
      VALUES ($1,$2,'noa-service',now()+interval '30 days')`,[id,sha256(token)]);
    const link=orderLink(row,token);
    const body=(paid?'התשלום התקבל. התסריט שאישרת שמור אצלנו. אפשר לצרף חומרים ולעקוב אחרי ההפקה בקישור האישי.':
      'הסרטון שלך מוכן. אפשר לצפות, להוריד ולאשר אותו בקישור האישי.')+'\n'+link;
    const message=row.recent?{type:'text',text:{body,preview_url:false}}:
      {type:'template',template:{name:template,language:{code:'he'},components:[{type:'body',parameters:[{type:'text',text:link}]}]}};
    const res=await fetch('https://graph.facebook.com/'+cfg.meta.version+'/'+process.env.WA_PHONE_ID+'/messages',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{authorization:'Bearer '+process.env.WA_META_TOKEN,'content-type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',...(row.phone?{to:row.phone}:{recipient:row.bsuid}),...message})
    });
    if(!res.ok) state='failed';
    else {
      provider=(await res.json()).messages?.[0]?.id||null;
      if(provider) state='accepted';
    }
  } catch { /* a timeout may mean Meta already accepted the message */ }
  await q('UPDATE noa_service_updates SET state=$3,provider_id=$4 WHERE order_id=$1 AND event=$2',[id,event,state,provider]);
}
