import {followupExchange,followupPlan,generateNoaFollowup} from '../../lib/noa-followup-rules.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { newState, view, turn, control, requiresModel, MODEL, MAX_TURNS } from '../../lib/noa-revenue-core.js';
import { behaviorReport } from '../../lib/noa-behavior.js';
import { QA_MODEL } from '../../lib/noa-revenue-gateway.js';
import { generateRevenueTurn } from '../../lib/noa-creative-room.js';
import { isResearchProfile, runResearchTurn } from '../../lib/noa-research-flow.js';
import { RECAST_PROFILE, recastReadiness, runRecastChat, runRecastDraft } from '../../lib/noa-recast.js';

import { DIRECT_PROFILE, DIRECT_MODEL } from '../../lib/noa-prompts/direct.js';
import { runDirectTurn } from '../../lib/noa-direct.js';

export const config = { maxDuration: 120 };
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'}});
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const fail=(error,status)=>Object.assign(new Error(error),{status});
const mac=(body,secret)=>createHmac('sha256',secret).update(body).digest('base64url');
const parseConfig=raw=>{try{return JSON.parse(raw||'null');}catch{return null;}};
const active=(c,now)=>typeof c?.keyHash==='string'&&/^[a-f0-9]{64}$/.test(c.keyHash)
  &&Number.isFinite(c.expires)&&c.expires>now;
function configFromEnv(key) {
  if(process.env.VERCEL_ENV!=='preview')throw fail('preview_only',404);
  const primary=parseConfig(process.env.NOA_REVENUE_LAB_CONFIG);
  if(typeof primary?.secret!=='string'||primary.secret.length<40)throw fail('lab_unavailable',503);
  const invite=parseConfig(process.env.NOA_REVENUE_LAB_INVITE);
  const now=Date.now(), primaryActive=active(primary,now), inviteActive=active(invite,now);
  if(!primaryActive&&!inviteActive)throw fail('lab_unavailable',503);
  if(!key||key.length>120)throw fail('access_required',401);
  const digest=hash(key);
  if(primaryActive&&equal(digest,primary.keyHash))return primary;
  if(inviteActive&&equal(digest,invite.keyHash))return {
    secret:mac('noa-lab-invite:'+digest,primary.secret),expires:invite.expires,inviteOnly:true
  };
  throw fail('access_required',401);
}
function sign(s,c) {
  const body=Buffer.from(JSON.stringify({expires:Math.min(c.expires,Date.now()+6*3600000),s})).toString('base64url');
  return body+'.'+mac(body,c.secret);
}
function unseal(token,c) {
  if(typeof token!=='string'||token.length>100000)throw fail('session_invalid',400);
  const [body,signature,extra]=token.split('.');
  if(extra||!body||!signature||!equal(mac(body,c.secret),signature))throw fail('session_invalid',400);
  let parsed;try{parsed=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));}catch{throw fail('session_invalid',400);}
  if(!parsed.s||parsed.expires<Date.now())throw fail('session_expired',400);
  return parsed.s;
}
// Short-lived isolated QA access. No production DB, real customer, WhatsApp or payment integration is touched.
const minute={at:0,count:0};
function throttle(){
  const now=Date.now();if(now-minute.at>60000){minute.at=now;minute.count=0;}
  if(++minute.count>20)throw fail('lab_rate_limit',429);
}
const totalUsage=(old,u)=>{const prev=old||{calls:0,input:0,output:0,unknown:0,estimatedUsd:0};
  return {calls:prev.calls+1,input:prev.input+(u?.input||0),output:prev.output+(u?.output||0),unknown:prev.unknown+(u?0:1),estimatedUsd:prev.estimatedUsd+(u?.estimatedUsd||0)};};
const labFollowupPlan=s=>{
 if(s.researchProfile!==DIRECT_PROFILE||s.followupLab?.used||s.direct?.approvalId||s.direct?.blockedFollowup||s.direct?.retryDraft||!['question','chat','idea','script'].includes(s.direct?.kind))return null;
 const exchange={...followupExchange(s),kind:s.direct.kind};
 return followupPlan(s,{
  deliveredDraft:!!s.direct.draftId&&!s.direct.approvalId,
  offeredPreview:s.direct.kind==='idea'||s.direct.nextStep==='opening',exchange
 });
};
const publicReply=(result,c)=>({ok:true,reply:result.reply,action:result.action,analysis:{
  ...result.analysis,researchProfile:result.state.researchProfile||'baseline',
  ...(result.state.researchProfile===RECAST_PROFILE?{recast:{...result.state.recast,
    readiness:recastReadiness(result.state),mayWrite:result.state.stage==='brief'&&recastReadiness(result.state).ready,
    autoWrite:result.state.stage==='brief'&&result.state.recast?.autoWrite===true}}:{}),
  ...(result.state.researchProfile===DIRECT_PROFILE?{direct:{...result.state.direct,mayPreviewFollowup:!!labFollowupPlan(result.state)}}:{}),
  researchTexture:result.state.researchTexture||null,mayRetryDraft:result.state.researchProfile==='taste'&&result.state.tasteRetry===true,usage:result.state.usage||null
},token:sign(result.state,c)});
export async function POST(request) {
  try {
    const c=configFromEnv(request.headers.get('x-noa-lab-key')||'');
    const origin=request.headers.get('origin');
    if(origin&&origin!==new URL(request.url).origin)throw fail('origin',403);
    const raw=await request.text();if(raw.length>120000)throw fail('too_large',413);
    let b;try{b=JSON.parse(raw);}catch{throw fail('invalid_json',400);}
    if(b.action==='behavior_report'){
      if(c.inviteOnly)throw fail('access_required',401);
      throttle();const behavior=await behaviorReport(Math.max(1,Math.min(30,Number(b.days)||7)),{qaOnly:true});
      return response({ok:true,environment:'preview',checked_at:new Date().toISOString(),behavior});
    }
    if(b.action==='start'){
      throttle();
      const isDirect=b.qaModel!==true&&b.researchProfile===DIRECT_PROFILE;
      const model=isDirect?DIRECT_MODEL:b.qaModel===true?QA_MODEL:MODEL;
      const s=newState({business:b.business,pilot:b.pilot,model});
      if(isDirect)s.history=[];
      s.researchProfile=isDirect?DIRECT_PROFILE:model===MODEL&&(isResearchProfile(b.researchProfile)||b.researchProfile===RECAST_PROFILE)?b.researchProfile:'baseline';
      return response(publicReply({state:s,reply:s.history[0]?.content||null,action:'none',analysis:view(s)},c));
    }
    const s=unseal(b.token,c);
    const isRecast=s.researchProfile===RECAST_PROFILE;
    const isDirect=s.researchProfile===DIRECT_PROFILE;
    if(isDirect&&b.action==='direct_followup_preview'){
      const plan=labFollowupPlan(s);
      if(!plan||b.simulateConsent!==true)throw fail('invalid_transition',409);
      throttle();
      if((s.usage?.calls||0)>=30)throw fail('lab_call_limit',429);
      let body=null;
      try{body=await generateNoaFollowup(s,plan,{standaloneTopic:true});}catch(e){if(e?.message==='gateway_credits_required')throw e;}
      if(!body)return response({ok:false,error:'followup_draft_unavailable'},422);
      s.followupLab={used:true};
      s.usage=totalUsage(s.usage,null);
      s.history=[...s.history,{role:'assistant',content:body}].slice(-32);
      return response(publicReply({state:s,reply:body,action:'draft_only_no_send',analysis:view(s)},c));
    }
    const recastDraft=isRecast&&b.action==='recast_write';
    if(b.action!=='message'&&!recastDraft){
      if(isRecast||isDirect)throw fail('invalid_transition',409);
      let result;try{result=control(s,b.action);}catch{throw fail('invalid_transition',409);}
      return response(publicReply(result,c));
    }
    const input=typeof b.text==='string'?b.text.trim():'';
    if(!recastDraft&&(!input||input.length>1000))throw fail('invalid_message',400);
    if(!recastDraft&&s.turns>=MAX_TURNS)throw fail('turn_limit',429);
    if(isDirect&&s.stage!=='brief')throw fail('invalid_transition',409);
    if(!isDirect&&!recastDraft&&!requiresModel(s,input))return response(publicReply(turn(s,input),c));
    if(recastDraft&&(s.stage!=='brief'||!recastReadiness(s).ready))throw fail('invalid_transition',409);
    throttle();if((s.usage?.calls||0)>=30)throw fail('lab_call_limit',429);
    let u=s.usage,final,reserved=s.usage?.calls||0;
    const beforeCall=()=>{if(reserved>=30)throw fail('lab_call_limit',429);reserved++;};
    const onUsage=usage=>{u=totalUsage(u,usage);};
    try{
      final=isDirect
        ?await runDirectTurn(s,input,{beforeCall,onUsage})
        :isRecast
        ?await (recastDraft?runRecastDraft(s,{beforeCall,onUsage}):runRecastChat(s,input,{beforeCall,onUsage}))
        :isResearchProfile(s.researchProfile)
        ?await runResearchTurn(s,input,{beforeCall,onUsage})
        :await generateRevenueTurn(s,input,{budgetMs:110000,initialTimeout:18000,qualityProfile:s.model===MODEL?'deep':'bounded',beforeCall,onUsage});
    }catch(e){
      if(e?.message==='gateway_credits_required')return response({ok:false,error:'gateway_credits_required',token:sign({...s,usage:u},c)},402);
      if(['TimeoutError','AbortError'].includes(e?.name)||e?.message==='creative_deadline'){
        return response({ok:false,error:'lab_model_timeout',token:sign({...s,usage:u},c)},504);
      }
      if(['sol_requires_credits','model_unavailable','model_identity_unavailable','model_output_incomplete','model_output_invalid','lab_call_limit'].includes(e.message))throw e;
      // QA-only diagnostics: reason code, no draft or customer content in logs.
      const detail=/^(?:direct_rules_rejected(?::[a-z_]+)?|research_(?:reply_invalid|middle_invalid|reader_declined|fact_mismatch)|creative_(?:timeout_\w+|deadline|room_invalid(?::(?:structure|fact_bank|format_\d+_length_\d+_guard_\d+))?|quality_gate:judge_\w+)|script_validation)$/.test(e.message)?e.message:'validation';
      console.info('[noa creative QA]',detail,'calls',u?.calls||0);
      return response({ok:false,error:'quality_retry_required',detail,usage:u,token:sign({...s,usage:u},c)},422);
    }
    final.state.usage=u;
    return response(publicReply(final,c));
  }catch(e){
    const allowed=['preview_only','lab_unavailable','origin','access_required','too_large','invalid_json','session_invalid','session_expired','lab_rate_limit','invalid_transition','invalid_message','turn_limit','lab_call_limit','sol_requires_credits','gateway_credits_required','model_unavailable','model_identity_unavailable','model_output_incomplete','model_output_invalid','quality_retry_required'];
    const error=allowed.includes(e?.message)?e.message:'lab_error';
    return response({ok:false,error},e?.status||500);
  }
}

