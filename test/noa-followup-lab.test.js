import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { POST } from '../api/noa/revenue-lab.js';
const key='qa-test-key-not-secret';
const cfg={secret:'f'.repeat(64),keyHash:createHash('sha256').update(key).digest('hex'),expires:Date.now()+3600000};
const req=(body,k=key)=>new Request('https://preview.example/api/noa/revenue-lab',{method:'POST',headers:{'content-type':'application/json','x-noa-lab-key':k,origin:'https://preview.example'},body:JSON.stringify(body)});
test('F6 lab creates one proof-based reminder only with simulated consent, never a WhatsApp send',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);process.env.AI_GATEWAY_API_KEY='test-not-real';
 const original=globalThis.fetch;const schemas=[];
 globalThis.fetch=async(u,o)=>{
  assert.equal(u,'https://ai-gateway.vercel.sh/v1/chat/completions');
  const b=JSON.parse(o.body),n=b.response_format.json_schema.name;schemas.push(n);
  const outputs={
   noa_direct_turn:{kind:'idea',reply:'כתם על הספה זה לא סוף הקשר. זה רק דבר אחד שכדאי לדבר עליו.',next_step:'draft',sales_move:'none',proof_line:'',facts:[{field:'offer',value:'ניקוי ספות',quote:'ניקוי ספות'}],objection:{kind:'none',quote:'',hypothesis:''}},
   noa_direct_facts:{faithful:true,family_safe:true,cta_matches:true},
   noa_followup:{body:'הפתיח על הכתם שם את הבעיה בפריים. רוצה שאכתוב ממנו תסריט בחינם?'}
  };
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(outputs[n])}}]}),{status:200});
 };
 try{
  const s=await (await POST(req({action:'start',researchProfile:'direct_front'}))).json();
  assert.equal((await POST(req({action:'direct_followup_preview',simulateConsent:true,token:s.token}))).status,409);
  const a=await (await POST(req({action:'message',text:'אני מציע ניקוי ספות',token:s.token}))).json();
  assert.equal(a.analysis.direct.mayPreviewFollowup,true);
  assert.equal((await POST(req({action:'direct_followup_preview',token:a.token}))).status,409);
  const b=await (await POST(req({action:'direct_followup_preview',simulateConsent:true,token:a.token}))).json();
  assert.equal(b.action,'draft_only_no_send');assert.match(b.reply,/כתם/);
  assert.equal(b.analysis.direct.mayPreviewFollowup,false);
  assert.equal((await POST(req({action:'direct_followup_preview',simulateConsent:true,token:b.token}))).status,409);
  assert.equal((await POST(req({action:'simulate_payment',token:b.token}))).status,409);
  assert.deepEqual(schemas,['noa_direct_turn','noa_direct_facts','noa_followup']);
 }finally{globalThis.fetch=original;delete process.env.AI_GATEWAY_API_KEY;}
});

test('F6 distinguishes missing gateway credit from quality rejection and preserves the lab session',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);process.env.AI_GATEWAY_API_KEY='test-not-real';
 const original=globalThis.fetch;let attempts=0;
 globalThis.fetch=async()=>{attempts++;return new Response(JSON.stringify({error:{message:'private upstream billing info'}}),{status:402});};
 try{
  const initial=await (await POST(req({action:'start',researchProfile:'direct_front'}))).json();
  const res=await POST(req({action:'message',text:'תראי לי סרטון דוגמה',token:initial.token}));
  assert.equal(res.status,402);const body=await res.json();assert.equal(body.error,'gateway_credits_required');
  assert.ok(body.token);assert.doesNotMatch(JSON.stringify(body),/private upstream/u);assert.equal(attempts,1);
 }finally{globalThis.fetch=original;delete process.env.AI_GATEWAY_API_KEY;}
});
