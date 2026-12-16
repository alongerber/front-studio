import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { POST } from '../api/noa/revenue-lab.js';
const key='qa-test-key-not-secret';
const cfg={secret:'f'.repeat(64),keyHash:createHash('sha256').update(key).digest('hex'),expires:Date.now()+3600000};
const req=(body,k=key)=>new Request('https://preview.example/api/noa/revenue-lab',{method:'POST',headers:{'content-type':'application/json','x-noa-lab-key':k,origin:'https://preview.example'},body:JSON.stringify(body)});
test('lab denies production, missing and forged key, expired config, and state forgery',async()=>{
 process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);process.env.VERCEL_ENV='production';
 assert.equal((await POST(req({action:'start'}))).status,404);
 process.env.VERCEL_ENV='preview';
 assert.equal((await POST(req({action:'start'},'bad'))).status,401);
 const start=await POST(req({action:'start',business:'מוסך הדגמה'}));assert.equal(start.status,200);const a=await start.json();
 assert.equal(a.analysis.model,'openai/gpt-6.2-sol');assert.equal(a.analysis.facts.business.value,'מוסך הדגמה');
 assert.equal((await POST(req({action:'simulate_payment',token:a.token}))).status,409);
 assert.equal((await POST(req({action:'message',text:'היי',token:a.token+'bad'}))).status,400);
 process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify({...cfg,expires:1});assert.equal((await POST(req({action:'start'}))).status,503);
});
test('requests use GPT-6.2 Sol only, gateway rejection remains explicit and 4.1 requires opt-in',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);process.env.AI_GATEWAY_API_KEY='test-not-real';
 const original=globalThis.fetch;
 let calls=[];globalThis.fetch=async(url,options)=>{assert.equal(url,'https://ai-gateway.vercel.sh/v1/chat/completions');calls.push(JSON.parse(options.body));return new Response('{}',{status:403});};
 try{
  let s=await (await POST(req({action:'start'}))).json();const r=await POST(req({action:'message',token:s.token,text:'יש לי מוסך'}));
  assert.equal(r.status,403);assert.equal((await r.json()).error,'sol_requires_credits');assert.equal(calls.length,1);assert.equal(calls[0].model,'openai/gpt-6.2-sol');
  s=await (await POST(req({action:'start',qaModel:true}))).json();await POST(req({action:'message',token:s.token,text:'יש לי מוסך'}));assert.equal(calls.at(-1).model,'openai/gpt-4.1');
 }finally{globalThis.fetch=original;delete process.env.AI_GATEWAY_API_KEY;}
});
test('gateway response records actual token counts, with no payment or Whatsapp action',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);process.env.AI_GATEWAY_API_KEY='test-not-real';
 const original=globalThis.fetch;
 globalThis.fetch=async(u,o)=>{
  assert.equal(u,'https://ai-gateway.vercel.sh/v1/chat/completions');
  return new Response(JSON.stringify({model:'openai/gpt-6.2-sol',choices:[{finish_reason:'stop',message:{content:JSON.stringify({intent:'ask',reply:'מה תרצה לקדם במוסך?',script:'',facts:[{field:'business',value:'מוסך דוד',quote:'מוסך דוד'}],objection:{kind:'none',quote:'',hypothesis:''},need:{kind:'none',quote:''},resolved:false})}}],usage:{prompt_tokens:2100,completion_tokens:300}}),{status:200});
 };
 try{let s=await (await POST(req({action:'start'}))).json();const r=await POST(req({action:'message',token:s.token,text:'מוסך דוד'}));const a=await r.json();
 assert.equal(r.status,200);assert.equal(a.analysis.facts.business.value,'מוסך דוד');assert.equal(a.analysis.usage.calls,1);assert.equal(a.analysis.usage.input,2100);assert.equal(a.analysis.usage.output,300);assert.equal(a.action,'none');
 }finally{globalThis.fetch=original;delete process.env.AI_GATEWAY_API_KEY;}
});

test('preview start pins A/B/C/D persona selection and model; 4.1 cannot select either persona variant',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);
 for(const researchProfile of ['research','persona','persona_examples','taste']){
  const a=await (await POST(req({action:'start',researchProfile}))).json();
  assert.equal(a.analysis.researchProfile,researchProfile);
  assert.equal(a.analysis.model,'openai/gpt-6.2-sol');
 }
 const qa=await (await POST(req({action:'start',qaModel:true,researchProfile:'taste'}))).json();
 assert.equal(qa.analysis.researchProfile,'baseline');assert.equal(qa.analysis.model,'openai/gpt-4.1');
});

test('short-lived invite coexists with the old key, keeps state isolated and denies reports',async()=>{
 const invite='qa-invite-example';
 const iv={keyHash:createHash('sha256').update(invite).digest('hex'),expires:Date.now()+60000};
 process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);
 process.env.NOA_REVENUE_LAB_INVITE=JSON.stringify(iv);
 process.env.VERCEL_ENV='preview';
 try{
  const inviteStart=await POST(req({action:'start',researchProfile:'taste'},invite));
  assert.equal(inviteStart.status,200);
  const a=await inviteStart.json();
  assert.equal(a.analysis.researchProfile,'taste');
  assert.equal(a.analysis.model,'openai/gpt-6.2-sol');
  assert.equal((await POST(req({action:'start'}))).status,200);
  assert.equal((await POST(req({action:'start'},''))).status,401);
  assert.equal((await POST(req({action:'behavior_report'},invite))).status,401);
  assert.equal((await POST(req({action:'message',token:a.token,text:'לא תודה'}))).status,400);
  assert.equal((await POST(req({action:'message',token:a.token,text:'לא תודה'},invite))).status,200);
  process.env.NOA_REVENUE_LAB_INVITE=JSON.stringify({...iv,expires:1});
  assert.equal((await POST(req({action:'start'},invite))).status,401);
  assert.equal((await POST(req({action:'start'}))).status,200);
  process.env.NOA_REVENUE_LAB_INVITE=JSON.stringify(iv);
  process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify({...cfg,expires:1});
  assert.equal((await POST(req({action:'start'},invite))).status,200);
  assert.equal((await POST(req({action:'start'}))).status,401);
  process.env.VERCEL_ENV='production';
  assert.equal((await POST(req({action:'start'},invite))).status,404);
 }finally {
  delete process.env.NOA_REVENUE_LAB_INVITE;
  process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);
  process.env.VERCEL_ENV='preview';
 }
});

test('E preview profile keeps writing and approval separate and never opens checkout',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);
 const initial=await (await POST(req({action:'start',researchProfile:'recast'}))).json();
 assert.equal(initial.analysis.researchProfile,'recast');
 assert.equal(initial.analysis.recast.mayWrite,false);
 assert.equal((await POST(req({action:'recast_write',token:initial.token}))).status,409);
 assert.equal((await POST(req({action:'approve',token:initial.token}))).status,409);
 assert.equal((await POST(req({action:'simulate_payment',token:initial.token}))).status,409);
 const m=await (await POST(req({action:'message',token:initial.token,text:'יש לי ChatGPT אבל אין לי זמן להצטלם'}))).json();
 assert.equal(m.action,'none');
 assert.match(m.reply,/לא צריך.*מגישה ועורכת/);
 assert.equal(m.analysis.mayPay,false);
 assert.equal(m.analysis.usage,null);
 const qa=await (await POST(req({action:'start',researchProfile:'recast',qaModel:true}))).json();
 assert.equal(qa.analysis.researchProfile,'baseline');
});

test('F lab starts with Astra only on explicit profile and blocks simulated payment',async()=>{
 process.env.VERCEL_ENV='preview';process.env.NOA_REVENUE_LAB_CONFIG=JSON.stringify(cfg);
 const f=await (await POST(req({action:'start',researchProfile:'direct_front'}))).json();
 assert.equal(f.analysis.model,'openai/gpt-6.3-astra');
 assert.equal(f.analysis.researchProfile,'direct_front');
 assert.equal(f.reply,null); // F6 has no programmed opening message.
 assert.equal((await POST(req({action:'simulate_payment',token:f.token}))).status,409);
});
