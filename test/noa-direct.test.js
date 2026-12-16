import test from 'node:test';
import assert from 'node:assert/strict';
import {newState} from '../lib/noa-revenue-core.js';
import {runDirectTurn} from '../lib/noa-direct.js';
import {DIRECT_MODEL,DIRECT_PROFILE} from '../lib/noa-prompts/direct.js';
import {infer} from '../lib/noa-revenue-gateway.js';

const qa=()=>({...newState({model:DIRECT_MODEL}),history:[],researchProfile:DIRECT_PROFILE});
const none={kind:'none',quote:'',hypothesis:''};
const answer=(kind,reply,{facts=[],next_step='none',objection=none}={})=>({kind,reply,facts,next_step,objection});
const yes={faithful:true,family_safe:true,cta_matches:true};
const no={...yes,faithful:false};
const runner=(steps,calls=[])=>async(_state,_msg,_offer,_fetch,_key,opts)=>{
 const next=steps.shift();
 assert.ok(next,'unexpected extra model request');
 calls.push({name:opts.schemaName,request:JSON.parse(opts.blindMessages[1].content)});
 return {response:next,usage:null};
};
const intro='קטיף תותים למשפחות';
const detail='הם באים קוטפים תותים אוכלים וגם לוקחים הביתה';
const offer={field:'offer',value:'קטיף תותים',quote:intro};
const copy='בסופר שואלים מי נגע בתותים. פה כל המשפחה מודה. באתם לקטיף, אז הילדים קוטפים, אתם טועמים, ובסוף מה שנשאר הולך הביתה. אין חשודים, יש רק מי שלא הספיק לנגב את הפה. פנו לפרטים.';
const second='לוקחים את הילדים לקטוף תותים ומגלים שהם יודעים להחזיר משהו לסלסלה. בדרך כלל זה נגמר לפני הסלסלה, לכן אצלנו מותר גם לאכול במקום. ובסוף, לוקחים תותים הביתה. דברו איתנו לפרטים.';
const draft=(s={...qa(),facts:{offer}})=>runDirectTurn(s,'תכתבי תסריט',{inferFn:runner([answer('script',copy),yes])});

test('different valid model wording survives the same identity rule, without a template or internal name',async()=>{
 const facts={offer:{field:'offer',value:'דירות AIR B AND B בדרום תל אביב',quote:'דירות AIR B AND B בדרום תל אביב'}};
 const s={...qa(),facts,history:[{role:'assistant',content:'מי בדרך כלל סוגר אצלך דירה?'}]};
 const audience={field:'audience',value:'ישראלים',quote:'ישראלים'};
 const variants=[
  'נועה מ־FRONT, כותבת ומגישה סרטונים לעסקים. אם תרצה, אכתוב לך פתיח לדירות בחינם.',
  'אני נועה, הפנים של הסרטון, לא של הדירות. תסריט לסרטון אני מגישה בעצמי. רוצה לראות פתיח ללא עלות?'
 ];
 for(const reply of variants){
  const calls=[];
  const x=await runDirectTurn(s,'ישראלים. מי את?',{inferFn:runner([answer('chat',reply,{facts:[audience],next_step:'opening'})],calls)});
  assert.equal(x.reply,reply);
  assert.equal(calls[0].request.state_mode,'identity_business');
  assert.equal(calls[0].request.possible_audience_answer,'ישראלים');
  assert.equal(x.state.facts.audience.value,'ישראלים');
  assert.equal(x.state.direct.nextStep,'opening');
 }
});

test('invalid identity copy is discarded and the model, not canned fallback, writes its replacement',async()=>{
 const s={...qa(),facts:{offer}};
 const fixed='אני נועה מ־FRONT. אני כותבת ומגישה סרטונים, ויכולה להראות לך פתיח בחינם.';
 const calls=[];
 const x=await runDirectTurn(s,'מי את?',{inferFn:runner([answer('chat','אני דמות AI ואלון מנהל את זה.'),answer('chat',fixed)],calls)});
 assert.equal(x.reply,fixed);
 assert.deepEqual(calls.map(c=>c.name),['noa_direct_turn','noa_direct_recover']);
 assert.equal(calls[1].request.rejected_for,'chat_format');
});

test('explicit questions about AI or being human allow honest generated disclosure',async()=>{
 const calls=[];
 const x=await runDirectTurn(qa(),'את בן אדם?',{inferFn:runner([answer('chat','אני נועה הדיגיטלית של FRONT, לא בן אדם. התפקיד שלי הוא לכתוב ולהגיש סרטונים.')],calls)});
 assert.match(x.reply,/לא בן אדם/);
 assert.equal(calls[0].request.state_mode,'identity_explicit_technology');
});

test('accepting the no-cost opening returns fresh creative without restarting intake',async()=>{
 const s={...qa(),facts:{offer},direct:{nextStep:'opening',questions:1}};
 const idea='קוטפים תות אחד בשביל הסלסלה ועוד אחד בשביל לבדוק שלא עבדו עלינו.';
 const calls=[];
 const x=await runDirectTurn(s,'כן',{inferFn:runner([answer('idea',idea),yes],calls)});
 assert.equal(x.reply,idea);assert.equal(x.action,'qa_idea');assert.equal(x.state.direct.nextStep,'draft');
 assert.equal(x.state.direct.questions,1);assert.equal(calls[0].request.state_mode,'write_opening');
});

test('a bare category loses a quoted unsolicited joke; an echo generates a usable opening instead of a draft',async()=>{
 const cat="הדברת ג'וקים",q='מטפלים בעיקר בדירות או גם בעסקים?';
 const start=await runDirectTurn(qa(),cat,{inferFn:runner([answer('question','״הכפכף לא זמין היום.״ '+q,{facts:[{field:'offer',value:cat,quote:cat}]})])});
 assert.equal(start.reply,q);
 const idea='ג׳וק אחד במטבח ופתאום כל מי שתכנן לבשל מאוד בעד להזמין אוכל.';
 const x=await runDirectTurn(start.state,"שיש ג'וקים",{inferFn:runner([answer('script',copy),answer('idea',idea),yes])});
 assert.equal(x.reply,idea);assert.equal(x.action,'qa_idea');assert.equal(x.state.direct.questions,1);
});

test('genuine details are grounded and a full script is audited independently',async()=>{
 const s={...qa(),facts:{offer},direct:{questions:1}};
 const calls=[];
 const x=await runDirectTurn(s,detail,{inferFn:runner([answer('script',copy),yes],calls)});
 assert.equal(x.state.facts.differentiator.value,detail);assert.equal(x.action,'qa_candidate');assert.equal(x.reply,copy);
 assert.equal(x.analysis.mayPay,false);assert.equal(x.state.approved,null);
 assert.equal(x.state.direct.nextStep,'approve_draft');assert.deepEqual(calls.map(c=>c.name),['noa_direct_turn','noa_direct_facts']);
});

test('a failed factual check is never replaced by business-specific stock copy; one fresh retry is allowed',async()=>{
 const s={...qa(),facts:{offer}};
 const x=await runDirectTurn(s,'תכתבי תסריט',{inferFn:runner([answer('script',copy),no,answer('script',second),yes])});
 assert.equal(x.reply,second);
 await assert.rejects(()=>runDirectTurn(s,'תכתבי תסריט',{inferFn:runner([answer('script',copy),no,answer('script',second),{...yes,family_safe:false}])}),/direct_rules_rejected/);
});

test('price and price ceiling are rules, not dictated sentences; unsafe price and pressure are retried',async()=>{
 const s={...qa(),facts:{offer}};
 const price='590 ₪ לסרטון ערוך. אפשר להתחיל מהצעה לפתיח בחינם.';
 const x=await runDirectTurn(s,'מה המחיר',{inferFn:runner([answer('chat','290 ₪ לסרטון.'),answer('chat',price,{next_step:'opening'})])});
 assert.equal(x.reply,price);assert.equal(x.state.direct.nextStep,'opening');
 const limit='המחיר הוא 590 ₪ והוא מעל התקציב שנתת. נעצור פה.';
 const y=await runDirectTurn(s,'מקסימום 400',{inferFn:runner([answer('chat','590 ₪. רוצה שאכתוב בכל זאת?'),answer('chat',limit)])});
 assert.equal(y.reply,limit);assert.equal(y.state.direct.nextStep,null);assert.equal(y.state.objection.kind,'price');
});

test('asking for payment is not approval; explicit approval is attached only to the current draft',async()=>{
 const first=await draft();
 const s=first.state;
 const requests=[];
 const ask=await runDirectTurn(s,'תשלחי לי את הקישור לתשלום',{inferFn:runner([answer('chat','צריך קודם אישור לתסריט האחרון. הסרטון עולה 590 ₪; בחדר הזה אי אפשר לשלם.')],requests)});
 assert.equal(ask.state.direct.approvalId,null);assert.equal(requests[0].request.state_mode,'checkout_waiting_approval');
 const quote='קיבלתי אישור על הטיוטה. ההפקה עולה 590 ₪; זו בדיקה ואין חיוב.';
 const x=await runDirectTurn(ask.state,'מאשר את התסריט',{inferFn:runner([answer('chat',quote)])});
 assert.equal(x.reply,quote);assert.equal(x.state.direct.approvalId,s.direct.draftId);assert.equal(x.analysis.mayPay,false);
 const y=await runDirectTurn(x.state,'זה לא שנון',{inferFn:runner([answer('script',second),yes])});
 assert.equal(y.state.direct.approvalId,null);assert.notEqual(y.state.direct.draftId,s.direct.draftId);
});

test('a generated charge claim, payment link or premature approval is not displayed',async()=>{
 const s={...qa(),facts:{offer}};
 const codes=[answer('chat','התשלום התקבל.'),answer('chat','מצרפת קישור לתשלום https://example.com')];
 await assert.rejects(()=>runDirectTurn(s,'אפשר לשלם',{inferFn:runner(codes)}),/direct_rules_rejected/);
 const x=await runDirectTurn(s,'אפשר לשלם',{inferFn:runner([answer('chat','התסריט אושר.'),answer('chat','עדיין אין טיוטה לאשר. אפשר להתחיל בפתיח בחינם.')])});
 assert.equal(x.state.direct.approvalId,null);
});

test('hard decline prohibits a new offer even when the model proposes one',async()=>{
 const s={...qa(),facts:{offer},direct:{nextStep:'opening'}};
 const out=await runDirectTurn(s,'לא תודה',{inferFn:runner([answer('chat','רוצה שאכתוב בכל זאת?'),answer('chat','קיבלתי, עוצרת פה.')])});
 assert.equal(out.reply,'קיבלתי, עוצרת פה.');assert.equal(out.state.stage,'closed');assert.equal(out.state.direct.nextStep,null);
 const fallback=await runDirectTurn(s,'לא תודה',{inferFn:async()=>{throw Error('model_unavailable');}});
 assert.equal(fallback.reply,null);assert.equal(fallback.state.stage,'closed');
 assert.equal(fallback.state.history.at(-1).role,'user');
});

test('generated repeat is rejected even if otherwise valid',async()=>{
 const repeated='ראיתי. נתקדם כשתרצה.';
 const s={...qa(),history:[{role:'assistant',content:repeated}],facts:{offer}};
 const x=await runDirectTurn(s,'כמה עולה הסרטון',{inferFn:runner([answer('chat',repeated),answer('chat','המחיר לסרטון הוא 590 ₪.')])});
 assert.equal(x.reply,'המחיר לסרטון הוא 590 ₪.');
});

test('GPT-6.3 Astra is pinned and there is no silent fallback',async()=>{
 const fixture=async(_url,opts)=>{
  const d=JSON.parse(opts.body);
  assert.equal(d.model,'openai/gpt-6.3-astra');
  assert.equal(d.reasoning_effort,'low');
  return Response.json({choices:[{finish_reason:'stop',message:{content:'{"reply":"בדיקה"}'}}],usage:{prompt_tokens:100,completion_tokens:20}});
 };
 await assert.rejects(()=>infer({...qa(),researchProfile:'taste'},'', '',fixture,'test',{blindMessages:[]}),/invalid_model/);
 const r=await infer(qa(),'','',fixture,'test',{blindMessages:[]});
 assert.equal(r.usage.estimatedUsd,.0016);
});

test('a bare multilingual business stays verbatim even if the model skips fact extraction',async()=>{
 const input='דירות AIR B AND B בדרום תל אביב';
 const x=await runDirectTurn(qa(),input,{inferFn:runner([answer('question','מי בדרך כלל מזמין אצלך את הדירות?')])});
 assert.equal(x.state.facts.offer.value,input);
 const y=await runDirectTurn(x.state,'ישראלים. מי את?',{inferFn:runner([answer('chat','נועה מ־FRONT. אכתוב ואגיש את הסרטון. בא לך לראות פתיח בחינם?',{facts:[{field:'audience',value:'ישראלים',quote:'ישראלים'}]})])});
 assert.equal(y.state.direct.nextStep,'opening');
 assert.equal(y.state.facts.audience.value,'ישראלים');
});
