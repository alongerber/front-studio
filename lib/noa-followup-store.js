import {q,one,transaction} from './db.js';
import {sha256,uuid} from './util.js';
import {followupPlan,followupSignal,generateNoaFollowup} from './noa-followup-rules.js';

const MAX_TICK=2;
const noOrder='NOT EXISTS (SELECT 1 FROM orders o WHERE o.environment=l.environment AND o.noa_revenue_lead_id=l.lead_id)';
const leadOpen="l.state->>'stage' IN ('brief','draft') AND nullif(l.state->'facts'->'offer'->>'value','') IS NOT NULL AND coalesce(l.state->'events'->>-1,'')<>'deferred'";
const afterAnchor=`NOT EXISTS (SELECT 1 FROM wa_messages later
 WHERE later.environment=f.environment AND later.contact_id=f.contact_id
 AND later.direction IN ('in','owner')
 AND (later.message_at,later.created_at,later.id)>(anchor.message_at,anchor.created_at,anchor.id))`;
const relation=`FROM noa_followups f
 JOIN wa_chats c ON c.environment=f.environment AND c.contact_id=f.contact_id AND c.noa_route_id=f.route_id
 JOIN noa_revenue_leads l ON l.environment=f.environment AND l.route_id=f.route_id
 JOIN wa_messages anchor ON anchor.environment=f.environment AND anchor.id=f.consent_message_id AND anchor.contact_id=f.contact_id AND anchor.direction='in'`;
const ready=`f.expires_at>now() AND f.due_at<=now() AND c.last_inbound_at=anchor.message_at
 AND NOT c.is_test AND NOT l.qa AND (c.phone IS NOT NULL OR c.bsuid IS NOT NULL)
 AND (c.paused_until IS NULL OR c.paused_until<=now()) AND ${leadOpen} AND ${afterAnchor} AND ${noOrder}`;
const dayHours="EXTRACT(hour FROM now() AT TIME ZONE 'Asia/Jerusalem') BETWEEN 9 AND 19";
export async function scheduleNoaFollowup(environment,contact,route,message){
 if(followupSignal(message?.body)!=='consent'||contact?.is_test||!contact?.contact_id||!route||!message?.id)return null;
 return one(`INSERT INTO noa_followups(environment,route_id,contact_id,consent_message_id,consented_at,due_at,expires_at)
 SELECT c.environment,c.noa_route_id,c.contact_id,w.id,w.message_at,w.message_at+interval '18 hours',w.message_at+interval '23 hours 30 minutes'
 FROM wa_chats c JOIN noa_revenue_leads l ON l.environment=c.environment AND l.route_id=c.noa_route_id
 JOIN wa_messages w ON w.environment=c.environment AND w.contact_id=c.contact_id AND w.id=$4 AND w.direction='in' AND w.status='replied' AND w.body=$5
 JOIN wa_reply_claims ack ON ack.environment=w.environment AND ack.user_message_id=w.id
 JOIN wa_messages out ON out.environment=ack.environment AND out.id=ack.reply_id AND out.status='accepted'
 WHERE c.environment=$1 AND c.contact_id=$2 AND c.noa_route_id=$3 AND c.last_inbound_at=w.message_at
   AND w.message_at>=now()-interval '5 minutes' AND NOT c.is_test AND NOT l.qa
   AND (c.paused_until IS NULL OR c.paused_until<=now()) AND ${leadOpen} AND ${noOrder}
   AND NOT EXISTS (SELECT 1 FROM noa_followups recent WHERE recent.environment=c.environment
      AND recent.contact_id=c.contact_id AND recent.consented_at>now()-interval '7 days')
 ON CONFLICT DO NOTHING RETURNING route_id,due_at`,[environment,contact.contact_id,route,message.id,message.body]);
}
export async function cancelNoaFollowup(environment,contact){
 return q(`UPDATE noa_followups SET status='cancelled',result_code='withdrawn',claim=NULL,updated_at=now()
  WHERE environment=$1 AND contact_id=$2 AND status IN ('queued','preparing')`,[environment,contact]);
}
export async function followupConsentCandidate(environment,contact,route){
 const state=await one(`SELECT l.state FROM noa_revenue_leads l JOIN wa_chats c ON c.environment=l.environment AND c.noa_route_id=l.route_id
   WHERE l.environment=$1 AND l.route_id=$2 AND c.contact_id=$3 AND NOT l.qa AND NOT c.is_test
   AND (c.paused_until IS NULL OR c.paused_until<=now()) AND ${leadOpen} AND ${noOrder}
   AND EXISTS (SELECT 1 FROM wa_messages prior WHERE prior.environment=c.environment AND prior.contact_id=c.contact_id
       AND prior.conversation_id=l.route_id AND prior.direction='out' AND prior.status='accepted'
       AND prior.delivery_status IS DISTINCT FROM 'failed' AND prior.entry_offer IS DISTINCT FROM 'noa_followup')
   AND NOT EXISTS (SELECT 1 FROM noa_followups f WHERE f.environment=c.environment AND f.contact_id=c.contact_id
       AND (f.route_id=l.route_id OR f.consented_at>now()-interval '7 days'))`,[environment,route,contact]);
 return !!state;
}
async function finish(environment,route,claim,status,resultCode,outboundId,providerId){
 await transaction([
  {text:`UPDATE noa_followups SET status=$4,result_code=$5,claim=NULL,prepare_until=NULL,updated_at=now()
      WHERE environment=$1 AND route_id=$2 AND claim=$3 AND status IN ('preparing','sending')`,
   params:[environment,route,claim,status,resultCode||null]},
  {text:`UPDATE wa_messages SET status=$3,provider_id=$4,error=$5
      WHERE environment=$1 AND id=$2 AND direction='out' AND entry_offer='noa_followup' AND status='sending'`,
   params:[environment,outboundId||null,status==='sent'?'accepted':status,providerId||null,resultCode||null]}
 ]);
}
async function oneReminder(environment,job,{draft,send}){
 const {route_id:route,claim,contact_id:contact}=job;
 // Hold the same per-chat dispatch lease used by the inbound bridge. Candidate validity is checked again immediately before send.
 const lock=await one(`UPDATE wa_chats SET dispatch_token=$3,dispatch_until=now()+interval '45 seconds'
   WHERE environment=$1 AND contact_id=$2 AND (dispatch_until IS NULL OR dispatch_until<now()) RETURNING contact_id`,[environment,contact,claim]);
 if(!lock){
  await q(`UPDATE noa_followups SET claim=NULL,prepare_until=NULL,status='queued',updated_at=now()
   WHERE environment=$1 AND route_id=$2 AND claim=$3 AND status='preparing'`,[environment,route,claim]);
  return 'busy';
 }
 let outboundId=null;
 try{
  const eligible=await one(`SELECT l.state, EXISTS (SELECT 1 FROM noa_revenue_turns t
   JOIN wa_reply_claims rc ON rc.environment=t.environment AND rc.user_message_id=t.message_id
   JOIN wa_messages w ON w.environment=rc.environment AND w.id=rc.reply_id
   WHERE t.environment=l.environment AND t.lead_id=l.lead_id AND t.kind='script'
     AND w.status='accepted' AND w.delivery_status IN ('delivered','read')
     AND t.created_at=(SELECT max(t2.created_at) FROM noa_revenue_turns t2
       WHERE t2.environment=t.environment AND t2.lead_id=l.lead_id AND t2.kind='script')) AS delivered
   ${relation} WHERE f.environment=$1 AND f.route_id=$2 AND f.claim=$3 AND ${ready} AND ${dayHours}`,[environment,route,claim]);
  if(!eligible){await finish(environment,route,claim,'cancelled','conversation_changed');return 'cancelled';}
  const plan=followupPlan(eligible.state,{deliveredDraft:eligible.delivered,offeredPreview:true});
  if(!plan){await finish(environment,route,claim,'cancelled','not_in_sales_stage');return 'cancelled';}
  let body;
  try{body=await draft(eligible.state,plan);}catch{await finish(environment,route,claim,'failed','draft_unavailable');return 'failed';}
  if(!body){await finish(environment,route,claim,'failed','draft_rejected');return 'failed';}
  const candidateId='noa-followup:'+sha256(environment+':'+route);
  const [_,claimed,logged]=await transaction([
   {text:'SELECT contact_id FROM wa_chats WHERE environment=$1 AND contact_id=$2 FOR UPDATE',params:[environment,contact]},
   {text:`UPDATE noa_followups dst SET status='sending',outbound_id=$4,updated_at=now() WHERE dst.environment=$1
     AND dst.route_id=$2 AND dst.claim=$3 AND dst.status='preparing' AND EXISTS
      (SELECT 1 ${relation} WHERE f.environment=$1 AND f.route_id=$2 AND f.claim=$3
       AND c.dispatch_token=$3 AND c.dispatch_until>now() AND ${ready} AND ${dayHours}) RETURNING route_id`,params:[environment,route,claim,candidateId]},
   {text:`INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,conversation_id,is_test,entry_offer)
     SELECT f.environment,$4,f.contact_id,'out',$5,now(),'sending',f.route_id,false,'noa_followup'
     FROM noa_followups f WHERE f.environment=$1 AND f.route_id=$2 AND f.claim=$3 AND f.status='sending'
     ON CONFLICT DO NOTHING RETURNING id`,params:[environment,route,claim,candidateId,body]}
  ]);
  if(!claimed.length){await finish(environment,route,claim,'cancelled','conversation_changed');return 'cancelled';}
  if(!logged.length){await finish(environment,route,claim,'uncertain','outbound_id_already_seen');return 'uncertain';}
  outboundId=candidateId;
  const recipient=await one(`SELECT c.phone,c.bsuid ${relation} WHERE f.environment=$1 AND f.route_id=$2
    AND f.claim=$3 AND f.status='sending' AND c.dispatch_token=$3 AND c.dispatch_until>now() AND ${ready} AND ${dayHours}`,[environment,route,claim]);
  if(!recipient){await finish(environment,route,claim,'cancelled','conversation_changed',outboundId);return 'cancelled';}
  let result;
  try{result=await send(recipient,body);}catch{result={status:'uncertain'};}
  const status=result?.status==='sent'&&result.providerId?'sent':result?.status==='failed'?'failed':'uncertain';
  await finish(environment,route,claim,status,status==='sent'?null:'delivery_'+status,outboundId,result?.providerId);
  return status;
 }finally{
  await q(`UPDATE wa_chats SET dispatch_token=NULL,dispatch_until=NULL
    WHERE environment=$1 AND contact_id=$2 AND dispatch_token=$3`,[environment,contact,claim]);
 }
}
export async function runNoaFollowups(environment,{send,draft=generateNoaFollowup}={}){
 if(typeof send!=='function')throw Error('followup_sender_required');
 await q(`UPDATE noa_followups SET status=CASE WHEN status='sending' THEN 'uncertain' ELSE 'expired' END,
  claim=NULL,result_code=CASE WHEN status='sending' THEN 'delivery_not_confirmed' ELSE 'window_closed' END,updated_at=now()
  WHERE environment=$1 AND (status IN ('queued','preparing') AND expires_at<=now() OR status='sending' AND updated_at<now()-interval '2 minutes')`,[environment]);
 const claim=uuid();
 const jobs=await q(`WITH due AS (SELECT environment,route_id FROM noa_followups
   WHERE environment=$1 AND due_at<=now() AND expires_at>now() AND ${dayHours}
   AND (status='queued' OR status='preparing' AND prepare_until<now()) ORDER BY due_at
   LIMIT $3 FOR UPDATE SKIP LOCKED)
  UPDATE noa_followups f SET status='preparing',claim=$2,prepare_until=now()+interval '2 minutes',updated_at=now()
   FROM due WHERE f.environment=due.environment AND f.route_id=due.route_id RETURNING f.route_id,f.contact_id,f.claim`,[environment,claim,MAX_TICK]);
 const outcomes=[];
 for(const job of jobs)try{outcomes.push(await oneReminder(environment,job,{draft,send}));}
 catch{outcomes.push('error');}
 return {attempted:jobs.length,counts:outcomes.reduce((m,k)=>(m[k]=(m[k]||0)+1,m),{})};
}
