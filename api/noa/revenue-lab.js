import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { newState, view, turn, control, requiresModel, MODEL, MAX_TURNS } from '../../lib/noa-revenue-core.js';
import { infer, QA_MODEL, EDITOR_RULE } from '../../lib/noa-revenue-gateway.js';

export const config = { maxDuration: 60 };
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'}});
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const fail=(error,status)=>Object.assign(new Error(error),{status});
function configFromEnv() {
  if(process.env.VERCEL_ENV!=='preview')throw fail('preview_only',404);
  let c;try{c=JSON.parse(process.env.NOA_REVENUE_LAB_CONFIG||'{}');}catch{throw fail('lab_unavailable',503);}
  if(!c.secret||c.secret.length<40||!c.keyHash||!Number.isFinite(c.expires)||Date.now()>c.expires)throw fail('lab_unavailable',503);
  return c;
}
const mac=(body,secret)=>createHmac('sha256',secret).update(body).digest('base64url');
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
const publicReply=(result,c)=>({ok:true,reply:result.reply,action:result.action,analysis:{...result.analysis,usage:result.state.usage||null},token:sign(result.state,c)});
export async function POST(request) {
  try {
    const c=configFromEnv();
    const origin=request.headers.get('origin');
    if(origin&&origin!==new URL(request.url).origin)throw fail('origin',403);
    const key=request.headers.get('x-noa-lab-key')||'';
    if(key.length>120||!equal(hash(key),c.keyHash))throw fail('access_required',401);
    const raw=await request.text();if(raw.length>120000)throw fail('too_large',413);
    let b;try{b=JSON.parse(raw);}catch{throw fail('invalid_json',400);}
    if(b.action==='start'){
      throttle();
      const model=b.qaModel===true?QA_MODEL:MODEL;
      const s=newState({business:b.business,pilot:b.pilot,model});
      return response(publicReply({state:s,reply:s.history[0].content,action:'none',analysis:view(s)},c));
    }
    const s=unseal(b.token,c);
    if(b.action!=='message'){
      let result;try{result=control(s,b.action);}catch{throw fail('invalid_transition',409);}
      return response(publicReply(result,c));
    }
    const input=typeof b.text==='string'?b.text.trim():'';
    if(!input||input.length>1000)throw fail('invalid_message',400);
    if(s.turns>=MAX_TURNS)throw fail('turn_limit',429);
    if(!requiresModel(s,input))return response(publicReply(turn(s,input),c));
    throttle();if((s.usage?.calls||0)>=30)throw fail('lab_call_limit',429);
    let final, u=s.usage, correction='';
    for(let i=0;i<2;i++){
      const result=await infer(s,input,correction);
      u=totalUsage(u,result.usage);
      try{
        if(result.response.intent==='script'&&s.model===MODEL){
          const edited=await infer(s,input,EDITOR_RULE,fetch,null,{candidate:result.response.script,timeoutMs:18000});
          u=totalUsage(u,edited.usage);
          if(edited.response.intent!=='script')throw Error('editor_invalid');
          final=turn(s,input,{...result.response,script:edited.response.script});
        }else final=turn(s,input,result.response);
        break;
      }catch(e){
        correction='הטיוטה הקודמת לא עברה את כללי השרת. תקני בלי לשנות עובדות: '+e.message+'. החזירי JSON מלא. אם תסריט, 70–100 מילים, אין מחיר אחר ואין קישור. אם שאלה, רק אחת.';
        if(i===1||result.response.intent==='script')throw fail('quality_retry_required',422);
      }
    }
    final.state.usage=u;
    return response(publicReply(final,c));
  }catch(e){
    const allowed=['preview_only','lab_unavailable','origin','access_required','too_large','invalid_json','session_invalid','session_expired','lab_rate_limit','invalid_transition','invalid_message','turn_limit','lab_call_limit','sol_requires_credits','model_unavailable','model_identity_unavailable','model_output_incomplete','model_output_invalid','quality_retry_required'];
    const error=allowed.includes(e?.message)?e.message:'lab_error';
    return response({ok:false,error},e?.status||500);
  }
}
