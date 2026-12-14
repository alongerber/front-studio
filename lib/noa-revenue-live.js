// Durable pre-payment script flow. Only explicitly enabled Noa routes call this module.
// Payments are created from server-verified approval, never from a model output or a customer claim.
import { cfg } from './config.js';
import { q,one,transaction } from './db.js';
import { uuid,sha256,newToken,newOrderId,httpError } from './util.js';
import { newState,turn,requiresModel,control,MODEL } from './noa-revenue-core.js';
import { infer, EDITOR_RULE } from './noa-revenue-gateway.js';
import { validApprovedOrder } from './noa-revenue-policy.js';
import { checkoutStatus } from './readiness.js';
import { isPaid,serverEvent } from './store.js';
import { adKey } from './noa-measure.js';
const env=()=>cfg.environment;
const trim=(s,n=1000)=>typeof s==='string'?s.trim().slice(0,n):'';
const approved=s=>s?.stage==='approved'&&s.approved?.version===s.version&&typeof s.script==='string'&&s.approved.id===sha256(s.script).slice(0,16);
const approvedWords=s=>s.trim().split(/\s+/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
const safeSite=()=>cfg.environment==='production'?cfg.siteUrl:(process.env.VERCEL_URL&&/^[\w.-]+\.vercel\.app$/.test(process.env.VERCEL_URL)?'https://'+process.env.VERCEL_URL:cfg.siteUrl);
const approvalText=/^(?:כן|סגור|מאשר(?:ת)?(?: את התסריט)?|אישרתי|יאללה|אני רוצה להזמין|אפשר לשלם|איך מתקדמים|שלחי (?:לי )?(?:קישור|לינק))(?:[.!?\s]|$)/u;
const satisfaction=/^(?:כן,? )?(?:אני )?(?:מאוד )?(?:מרוצה|אהבתי את הסרטון|אחלה סרטון|יצא מעולה|יצא מצוין|סרטון מעולה|מעולה,? תודה|מושלם)(?:[.!\s]|$)/u;
const noSatisfaction=/אבל|לא מרוצה|לא אהבתי|לא טוב|לא עובד|תיקון|לשנות/u;
export async function ensureRevenueLead({contact,route,channel,message,business=''}) {
  if(!contact?.contact_id||!route)throw httpError(400,'missing_route');
  const key=sha256(env()+':'+contact.contact_id);
  const qa=!!contact.is_test||env()!=='production';
  const existing=await one('SELECT * FROM noa_revenue_leads WHERE environment=$1 AND route_id=$2',[env(),route]);
  if(existing){if(existing.contact_key!==key)throw httpError(409,'route_conflict');return existing;}
  let pilot='observe';
  if(!qa&&process.env.NOA_REVENUE_UPSELL_APPROVED==='true'){
    const prev=await one('SELECT pilot FROM noa_revenue_leads WHERE environment=$1 AND contact_key=$2 AND NOT qa ORDER BY created_at LIMIT 1',[env(),key]);
    const count=await one('SELECT count(DISTINCT contact_key)::int AS n FROM noa_revenue_leads WHERE environment=$1 AND NOT qa',[env()]);
    if(prev?.pilot==='after_pilot'||(!prev&&count?.n>=10))pilot='after_pilot';
  }
  const code=/^[a-f0-9]{20}$/.test(message?.noa_handoff_code||'')?message.noa_handoff_code:null;
  const handoff=code&&await one('SELECT ad,channel,qa FROM noa_revenue_handoffs WHERE environment=$1 AND code=$2',[env(),code]);
  // A direct Meta referral wins. A handoff is counted as matched only if server observed the explicit click.
  const matched=handoff&&handoff.qa===qa&&channel===handoff.channel;
  const source=message?.noa_ad_source==='meta_referral'?'meta_referral':matched?'site_handoff':message?.noa_ad_source==='tagged'?'tagged':'unassigned';
  const ad=adKey(source==='meta_referral'?message.noa_ad:matched?handoff.ad:source==='tagged'?message.noa_ad:null);
  const state=newState({business,pilot,model:MODEL});
  // The WhatsApp customer has not seen the lab's greeting.
  state.history=[];state.questions=0;
  await q(`INSERT INTO noa_revenue_leads(environment,route_id,lead_id,contact_key,channel,ad,ad_source,handoff_code,qa,pilot,state)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb) ON CONFLICT(environment,route_id) DO NOTHING`,
    [env(),route,state.id,key,channel||'wa_direct',ad,source,matched?code:null,qa,pilot,JSON.stringify(state)]);
  const lead=await one('SELECT * FROM noa_revenue_leads WHERE environment=$1 AND route_id=$2',[env(),route]);
  if(!lead||lead.contact_key!==key)throw httpError(409,'route_conflict');
  return lead;
}
export async function revenueOrder(lead) {
  return one('SELECT * FROM orders WHERE environment=$1 AND noa_revenue_lead_id=$2',[env(),lead.lead_id]);
}
export async function issueRevenueCheckout(lead) {
  // QA on the live database may not create a real order. Preview proceeds only against sandbox.
  if(lead.qa&&env()==='production')return {ok:false,reason:'qa_live_payment_disabled'};
  if(!checkoutStatus().open)return {ok:false,reason:'checkout_unavailable'};
  const fresh=await one('SELECT * FROM noa_revenue_leads WHERE environment=$1 AND lead_id=$2',[env(),lead.lead_id]);
  if(!fresh||!approved(fresh.state)||approvedWords(fresh.state.script)<70||approvedWords(fresh.state.script)>100||!fresh.state.facts?.offer)throw httpError(409,'script_approval_required');
  const state=fresh.state, id=newOrderId(), original=newToken(), access=newToken(), hash=sha256(state.script);
  const facts=state.facts,brief={business_name:facts.business?.value||'',business_type:facts.offer.value,promote:facts.offer.value,liked_direction:state.script,
    ...(facts.goal?{goal:facts.goal.value}:{}),...(facts.audience?{audience:facts.audience.value}:{}),...(facts.cta?{call_to_action:facts.cta.value}:{})};
  const r=await transaction([
   {text:'SELECT lead_id FROM noa_revenue_leads WHERE environment=$1 AND lead_id=$2 FOR UPDATE',params:[env(),fresh.lead_id]},
   {text:`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,brief,brief_done_at,brief_started_at,consent,noa_channel,noa_revenue_lead_id,noa_approved_hash,noa_approved_at)
    SELECT $3,$4,$1,590.00,'ILS','noa_590',$5::jsonb,now(),now(),'{"analytics":"denied","ads":"denied"}'::jsonb,$6,$2,$7,now()
    FROM noa_revenue_leads WHERE environment=$1 AND lead_id=$2 AND state->>'stage'='approved' AND state->>'script'=$8
      AND state->'approved'->>'id'=$9 ON CONFLICT(noa_revenue_lead_id) DO NOTHING RETURNING order_id`,
    params:[env(),fresh.lead_id,id,sha256(original),JSON.stringify(brief),fresh.channel,hash,state.script,state.approved.id]},
   {text:`SELECT * FROM orders WHERE environment=$1 AND noa_revenue_lead_id=$2`,params:[env(),fresh.lead_id]},
   {text:`INSERT INTO order_access(order_id,token_hash,issued_by,expires_at)
    SELECT order_id,$3,'noa-revenue',now()+interval '7 days' FROM orders WHERE environment=$1 AND noa_revenue_lead_id=$2
      AND noa_approved_hash=$4 AND paid_at IS NULL AND status IN ('created','checkout','failed')
      ON CONFLICT DO NOTHING RETURNING order_id`,params:[env(),fresh.lead_id,sha256(access),hash]}
  ]);
  const o=r[2][0];
  if(!validApprovedOrder(o)||o.noa_approved_hash!==hash)throw httpError(409,'approval_mismatch');
  if(isPaid(o))return {ok:false,reason:'already_paid'};
  if(!r[3].length)return {ok:false,reason:'checkout_unavailable'};
  await serverEvent('order_created',{orderId:o.order_id,channel:'whatsapp'});
  await serverEvent('noa_revenue_link_issued',{orderId:o.order_id,channel:'whatsapp'});
  return {ok:true,amount:590,currency:'ILS',order_id:o.order_id,url:safeSite()+'/noa-order#o='+encodeURIComponent(o.order_id)+'&t='+encodeURIComponent(access)};
}
async function reserve() {
  const n=Number(process.env.NOA_DAILY_MODEL_CALLS)||240;
  const row=await one(`INSERT INTO noa_model_usage(environment,requests) VALUES($1,1)
    ON CONFLICT(environment,usage_day) DO UPDATE SET requests=noa_model_usage.requests+1 WHERE noa_model_usage.requests<$2 RETURNING requests`,[env(),Math.max(1,Math.min(n,1000))]);
  if(!row)throw httpError(429,'noa_daily_limit');
}
function persistEvent(s,event){s.events=[...(s.events||[]),event].slice(-60);}
function syncOrder(state,order) {
 const s=structuredClone(state);
 if(order?.status==='refunded'){s.stage='closed';persistEvent(s,'payment_refunded');return s;}
 if(isPaid(order)&&validApprovedOrder(order)){
  if(['approved','draft','brief'].includes(s.stage)){s.stage='paid';persistEvent(s,'payment_verified');}
  if(order.first_delivered_at&&s.stage==='paid'){s.stage='delivered';persistEvent(s,'film_delivered');}
 }
 return s;
}
function replyOnly(s,input,reply,action='none') {
 s=structuredClone(s);s.turns++;s.history=[...(s.history||[]),{role:'user',content:input},{role:'assistant',content:reply}].slice(-32);
 return {state:s,reply,action};
}
async function showCheckout(lead,result) {
 const link=await issueRevenueCheckout(lead);
 if(!link.ok)return {text:link.reason==='already_paid'?'התשלום אומת. אין צורך לשלם שוב.':'התסריט שמור ומאושר. קישור התשלום עדיין לא זמין; אפשר לחזור אליי בהמשך.',kind:'checkout_blocked',error:link.reason};
 return {text:'התסריט שאישרת הוא זה שעליו עובדים. 590 ₪, לתשלום בקישור: '+link.url,kind:'checkout',error:null};
}
async function cached(lead,m) {
 const row=await one('SELECT * FROM noa_revenue_turns WHERE environment=$1 AND message_id=$2 AND lead_id=$3',[env(),m.id,lead.lead_id]);
 if(!row)return null;
 if(row.kind==='checkout') {try{return await showCheckout(lead,row);}catch(e){return {text:'התסריט שמור. קישור התשלום עדיין לא זמין.',kind:'checkout_blocked',error:'checkout_error'};}}
 return {text:row.reply,kind:row.kind,error:row.error};
}
export async function revenueTurn({contact,route,channel,message,input,business='',inferFn=infer}) {
 const lead=await ensureRevenueLead({contact,route,channel,message,business});
 const old=await cached(lead,message);if(old)return old;
 const claim=uuid();
 const row=await one(`UPDATE noa_revenue_leads SET claim=$3,claim_until=now()+interval '65 seconds'
  WHERE environment=$1 AND route_id=$2 AND (claim IS NULL OR claim_until<now()) RETURNING *`,[env(),route,claim]);
 if(!row)throw httpError(409,'revenue_busy');
 let result,kind='reply',error=null;
 try {
  const duplicate=await cached(row,message);if(duplicate)return duplicate;
  let s=syncOrder(row.state,await revenueOrder(row));
  const text=trim(input);
  if(s.turns>=24)result=replyOnly(s,text,'הפרטים נשמרו. להמשך טיפול אפשר לפנות לאלון.');
  else if(!text)result=replyOnly(s,'','נועה כאן. מה העסק שלך מוכר?');
  else if(s.stage==='closed'&&s.events.includes('payment_refunded'))result=replyOnly(s,text,'ההחזר נרשם. אם דרוש בירור, אפשר לפנות לאלון.');
  else if(s.stage==='closed'||s.stage==='completed')result=replyOnly(s,text,'אם יש משהו חדש שתרצה לקדם, אפשר לפנות ואשמח לעזור.');
  else if(s.stage==='approved'&&/שילמתי|שולם/u.test(text))result=replyOnly(s,text,'בדקתי. עדיין אין אישור תשלום. לא צריך לשלם שוב אם כבר ביצעת תשלום.');
  else if(s.stage==='approved'&&/שינוי|לשנות|תיקון|לא מאשר|לא אישרתי|לא רוצה|לבטל/u.test(text))result=replyOnly(s,text,'התסריט שאישרת שמור. אם רוצים לשנות אותו לפני ההפקה, נעצור ונבדוק עם אלון לפני כל תשלום. אל תשלם בינתיים.');
  else if(s.stage==='approved'&&/תשלום|לשלם|קישור|לינק|איך מתקדמים/u.test(text))result=replyOnly(s,text,'התסריט אושר.','checkout');
  else if(['paid','delivered','permission','demo'].includes(s.stage)&&/שילמתי|שולם|אישור תשלום|תשלום התקבל/u.test(text))result=replyOnly(s,text,'התשלום של 590 ₪ אומת בהזמנה שלך. אין צורך לשלם שוב.');
  else if(s.stage==='delivered'&&satisfaction.test(text)&&!noSatisfaction.test(text)){
   const next=control(s,'satisfied');result={...next,state:{...next.state,history:[...(s.history||[]),{role:'user',content:text},{role:'assistant',content:next.reply}].slice(-32)}};kind='satisfaction';
  }
  else if(s.stage==='permission'&&/^(?:כן|כן בבקשה|תראי|אשמח|יאללה|ברור)[.! ]*$/u.test(text)){
   const next=control(s,'demo_yes');result=replyOnly(next.state,text,'מעולה. אשמור את זה לבדיקת הדגמה ממוקדת לפי מה שסיפרת. אין כאן התחייבות או תשלום נוסף.');kind='demo_permission';
  }
  else if(s.stage==='permission'&&/^(?:לא|לא תודה|לא עכשיו)[.! ]*$/u.test(text)){result=control(s,'demo_no');kind='demo_declined';}
  else if(s.stage==='draft'&&approvalText.test(text)&&!/(?:אבל|לא בטוח|יקר|לפני|מה אם)/u.test(text)){
   // An internally generated but never accepted draft is NOT a delivered draft.
   const accepted=await one(`SELECT 1 AS ok FROM noa_revenue_turns t JOIN wa_reply_claims c ON c.environment=t.environment AND c.user_message_id=t.message_id
     JOIN wa_messages w ON w.environment=c.environment AND w.id=c.reply_id
     WHERE t.environment=$1 AND t.lead_id=$2 AND t.kind='script' AND w.status='accepted'
       AND t.created_at=(SELECT max(t2.created_at) FROM noa_revenue_turns t2 WHERE t2.environment=$1 AND t2.lead_id=$2 AND t2.kind='script')`,[env(),row.lead_id]);
   if(!accepted)result=replyOnly(s,text,s.script+'\n\nעמד בציפיות?','script');
   else if(!requiresModel(s,text))result=turn(s,text);
  }
  if(!result){
   if(!requiresModel(s,text))result=turn(s,text);
   else {
    try{
      await reserve();const r=await inferFn(s,text,'',fetch,null,{timeoutMs:14000});
      if(r.response?.intent==='script'){
        await reserve();const edited=await inferFn(s,text,EDITOR_RULE,fetch,null,{candidate:r.response.script,timeoutMs:14000});
        if(edited.response?.intent!=='script')throw Error('editor_invalid');
        result=turn(s,text,{...r.response,script:edited.response.script});
      }else result=turn(s,text,r.response);
    }
    catch(e){error=e?.message==='sol_requires_credits'?'model_credit':e?.message==='noa_daily_limit'?'model_quota':'model_or_validation_error';kind='agent_error';
      result=replyOnly(s,text,'משהו נתקע לי בתשובה. מה שכתבת נשמר; אפשר לנסות שוב בהמשך.');}
   }
  }
  if(result.action==='checkout_simulation'||result.action==='checkout'){kind='checkout';error=null;}
  else if(result.action==='script')kind='script';
  const r=await one(`WITH upd AS (UPDATE noa_revenue_leads SET state=$4::jsonb,updated_at=now() WHERE environment=$1 AND route_id=$2 AND claim=$3 RETURNING lead_id)
    INSERT INTO noa_revenue_turns(environment,message_id,lead_id,kind,reply,objection,need,error)
    SELECT $1,$5,lead_id,$6,$7,$8,$9,$10 FROM upd ON CONFLICT(environment,message_id) DO NOTHING RETURNING lead_id`,
    [env(),route,claim,JSON.stringify(result.state),message.id,kind,result.reply,result.state.objection?.kind||null,result.state.need?.kind||null,error]);
  if(!r)throw httpError(409,'revenue_claim_lost');
  if(kind==='checkout'){
    let outcome;try{outcome=await showCheckout(row,result);}catch(e){outcome={text:'התסריט שמור. קישור התשלום עדיין לא זמין.',kind:'checkout_blocked',error:'checkout_error'};}
    if(outcome.error)await q('UPDATE noa_revenue_turns SET error=$3 WHERE environment=$1 AND message_id=$2',[env(),message.id,outcome.error]);
    return outcome;
  }
  return {text:result.reply,kind,error};
 }finally{await q('UPDATE noa_revenue_leads SET claim=NULL,claim_until=NULL WHERE environment=$1 AND route_id=$2 AND claim=$3',[env(),route,claim]);}
}
