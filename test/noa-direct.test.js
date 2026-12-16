import test from 'node:test';
import assert from 'node:assert/strict';
import {newState} from '../lib/noa-revenue-core.js';
import {runDirectTurn} from '../lib/noa-direct.js';
import {DIRECT_MODEL,DIRECT_PROFILE} from '../lib/noa-prompts/direct.js';
import {infer} from '../lib/noa-revenue-gateway.js';

const newQA=()=>({...newState({model:DIRECT_MODEL}),researchProfile:DIRECT_PROFILE});
const neg={kind:'none',quote:'',hypothesis:''};
const result=(kind,reply,facts=[],objection=neg)=>({kind,reply,facts,objection});
const ok={faithful:true,family_safe:true,cta_matches:true};
const simulate=(value,calls=[])=>async(_1,_2,_3,_4,_5,opts)=>{
  calls.push(opts);
  return {response:opts.schemaName==='noa_direct_facts'?ok:value,usage:null};
};
const intro='קטיף תותים למשפחות';
const description='הם באים קוטפים תותים אוכלים וגם לוקחים הביתה';
const offer={field:'offer',value:'קטיף תותים',quote:intro};
const detail={field:'differentiator',value:description,quote:description};
const copy='בסופר שואלים מי נגע בתותים. פה כל המשפחה מודה. באתם לקטיף, אז הילדים קוטפים, אתם טועמים, ובסוף מה שנשאר הולך הביתה. אין חשודים, יש רק מי שלא הספיק לנגב את הפה. פנו לפרטים.';
test('same strawberry conversation receives a draft on the detail turn, with one bounded audit and no second action',async()=>{
 const first=await runDirectTurn(newQA(),intro,{inferFn:simulate(result('question','אוכלים מה שקוטפים, או שומרים את הכול לדרך הביתה?',[offer]))});
 const calls=[];
 const x=await runDirectTurn(first.state,description,{inferFn:simulate(result('script',copy,[detail]),calls)});
 assert.equal(x.action,'qa_candidate');assert.equal(x.reply,copy);
 assert.equal(x.state.script,null);assert.equal(x.state.approved,null);
 assert.equal(x.state.history.at(-1).content,copy);
 assert.equal(x.state.direct.ctaDefault,true);
 assert.deepEqual(calls.map(c=>c.schemaName),['noa_direct_turn','noa_direct_facts']);
});
test('request for creative detail sets zero questions and delivers a usable idea, not a brief recap',async()=>{
 const x=await runDirectTurn({...newQA(),facts:{offer}},'רוצה שאת תתני לי פרטים',{inferFn:simulate(result('idea','בסופר שואלים מי נגע בתותים. פה התשובה היא הילדים שלך — הם גם אכלו את הראיות.'))});
 assert.equal(x.action,'qa_idea');
 assert.doesNotMatch(x.reply,/זה מספיק|יש לי מספיק/);
 assert.equal(x.state.direct.questions,0);
});
test('a third discovery question and sales-to-script hijack cannot enter the chat',async()=>{
 const s={...newQA(),facts:{offer},direct:{questions:2}};
 const x=await runDirectTurn(s,'לא יודע',{inferFn:simulate(result('question','מה מייחד את העסק?'))});
 assert.doesNotMatch(x.reply,/\?/);assert.equal(x.state.direct.questions,2);
 const y=await runDirectTurn(s,'יקר לי, שרפתי כסף על פרסום',{inferFn:simulate(result('script',copy))});
 assert.equal(y.action,'none');assert.equal(y.state.direct.reason,'commercial_guard_copy');
});
test('no unsupported facts for families, no payment link even after a candidate',async()=>{
 const s={...newQA(),facts:{offer},direct:{delivered:true}};
 const linked=await runDirectTurn(s,'תשלחי לי את הקישור לתשלום',{inferFn:()=>assert.fail('checkout is intercepted')});
 assert.match(linked.reply,/לא נפתח כאן קישור/);
 const unsafe=await runDirectTurn(s,'תכתבי תסריט',{inferFn:async(_1,_2,_3,_4,_5,o)=>({response:o.schemaName==='noa_direct_facts'?{faithful:true,family_safe:false,cta_matches:true}:result('script',copy)})});
 assert.equal(unsafe.action,'none');assert.equal(unsafe.state.direct.reason,'unverified_creative_claim');
});
test('GPT-6.3 Astra is pinned to the direct audition, no silent fallback',async()=>{
 const fixture=async(_url,opts)=>{
  const d=JSON.parse(opts.body);
  assert.equal(d.model,'openai/gpt-6.3-astra');
  assert.equal(d.reasoning_effort,'low');
  return Response.json({choices:[{finish_reason:'stop',message:{content:'{"reply":"בדיקה"}'}}],usage:{prompt_tokens:100,completion_tokens:20}});
 };
 await assert.rejects(()=>infer({...newQA(),researchProfile:'taste'},'', '',fixture,'test',{blindMessages:[]}),/invalid_model/);
 const r=await infer(newQA(),'','',fixture,'test',{blindMessages:[]});
 assert.equal(r.usage.estimatedUsd,.0016);
});

test('an overlong first discovery response recovers one focused question, without clipping an offer',async()=>{
 const long='מילה '.repeat(100)+'. אוכלים גם בזמן הקטיף או רק לוקחים הביתה?';
 const x=await runDirectTurn(newQA(),intro,{inferFn:simulate(result('chat',long,[offer]))});
 assert.equal(x.state.direct.kind,'question');
 assert.equal(x.reply,'אוכלים גם בזמן הקטיף או רק לוקחים הביתה?');
 const y=await runDirectTurn({...newQA(),facts:{offer}},'כמה זה עולה',{inferFn:simulate(result('chat',long))});
 assert.equal(y.state.direct.reason,'chat_format');
});

test('compound price and lost advertising spend never get the generic creative failure reply',async()=>{
 const s={...newQA(),facts:{offer},direct:{delivered:true}};
 const a=await runDirectTurn(s,'זה יקר לי. בפעם הקודמת כבר שרפתי כסף על פרסום',{inferFn:simulate(result('chat','מילה '.repeat(90)))});
 assert.match(a.reply,/590.*לא על עוד קמפיין/);
 assert.equal(a.state.direct.reason,'commercial_guard_copy');
 assert.equal(a.action,'none');
 const b=await runDirectTurn(s,'מקסימום 400. יותר מזה אין לי כרגע.',{inferFn:()=>assert.fail('hard ceiling handled in code')});
 assert.match(b.reply,/590.*נעצור כאן/);
 assert.equal(b.state.objection.kind,'price');
});

test('explicit trade survives business-vs-offer ambiguity and dual objection can recover a short answer',async()=>{
 const intro='יש לי עסק לניקוי ספות. הלקוחות שולחים תמונה של הכתם לפני שמזמינים.';
 const parsed=await runDirectTurn(newQA(),intro,{inferFn:simulate(result('chat','יש לנו רעיון לכיוון.',[{field:'business',value:'עסק לניקוי ספות',quote:'יש לי עסק לניקוי ספות.'}]))});
 assert.equal(parsed.state.facts.offer.value,'ניקוי ספות');
 const bad=await runDirectTurn(parsed.state,'תכלס יש לי ChatGPT, ואני גם לא מוצא שעה להצטלם',{inferFn:simulate(result('chat','מילה '.repeat(90)))});
 assert.match(bad.reply,/ChatGPT.*שעת צילום.*מגישה ועורכת/);
 assert.equal(bad.state.direct.reason,'commercial_guard_copy');
});

test('a category echo never becomes a full ad, even if the structured model asks for one',async()=>{
 const initial="הדברת ג'וקים";
 const facts={offer:{field:'offer',value:initial,quote:initial}};
 const calls=[];
 const value=result('script','יש לכם ג׳וקים בבית? יש פתרון. במקום להיתקע עם כפכף כל הלילה, פנו עכשיו לפרטים על הדברת ג׳וקים אצלנו.',[]);
 const x=await runDirectTurn({...newQA(),facts,direct:{questions:1}},"שיש ג'וקים",{inferFn:simulate(value,calls)});
 assert.equal(x.action,'qa_idea');
 assert.equal(x.state.direct.questions,1);
 assert.equal(x.state.direct.delivered,false);
 assert.match(x.reply,/להזמין אוכל/);
 assert.deepEqual(calls.map(c=>c.schemaName),['noa_direct_turn','noa_direct_recover','noa_direct_facts']);
});

test('a category-only first response can be cheeky without starting a lengthy auto-draft',async()=>{
 const initial="הדברת ג'וקים";
 const calls=[];
 const x=await runDirectTurn(newQA(),initial,{inferFn:simulate(result('question','אז הכפכף כבר בתפקיד. מטפלים בעיקר בדירות או גם בעסקים?',[{field:'offer',value:initial,quote:initial}]),calls)});
 assert.equal(x.action,'none');assert.equal(x.state.direct.kind,'question');
 assert.match(x.reply,/הכפכף/);assert.equal(calls.length,1);
});

test('no further questions or paid-model calls after a hard decline',async()=>{
 const x=await runDirectTurn({...newQA(),facts:{offer}},'לא תודה',{inferFn:()=>assert.fail('decline must not call the model')});
 assert.equal(x.action,'none');assert.match(x.reply,/לא אמשיך/);
});

test('a request for a funnier full draft may take the script route, but not tack on a feedback poll',async()=>{
 const x=await runDirectTurn({...newQA(),facts:{offer},direct:{delivered:true}},'זה לא שנון',{inferFn:simulate(result('script',copy))});
 assert.equal(x.action,'qa_candidate');
 const y=await runDirectTurn(x.state,'לא מצחיק',{inferFn:simulate(result('script',copy+' עמד בציפיות?'))});
 assert.equal(y.action,'none');assert.doesNotMatch(y.reply,/עמד בציפיות/);
});

test('the strawberry details are retained verbatim even when the model misses the extractor field',async()=>{
 const s={...newQA(),facts:{offer},direct:{questions:1}};
 const x=await runDirectTurn(s,description,{inferFn:simulate(result('script',copy))});
 assert.equal(x.state.facts.differentiator.value,description);
 assert.equal(x.action,'qa_candidate');
});

test('a rejected revision gets one rewrite and independent fact recheck, not an unchecked replacement',async()=>{
 const s={...newQA(),facts:{offer,differentiator:detail},direct:{delivered:true}};
 const calls=[];
 const alternative='אומרים לילדים לא לאכול בין הארוחות. לכו תסבירו להם את זה באמצע קטיף תותים. פה קוטפים, אוכלים במקום, ואם נשאר משהו גם לוקחים הביתה. פנו לפרטים.';
 const x=await runDirectTurn(s,'זה לא שנון',{inferFn:async(_1,_2,_3,_4,_5,o)=>{
  calls.push(o.schemaName);
  const response=o.schemaName==='noa_direct_turn'?result('script',copy):o.schemaName==='noa_direct_revise'?result('script',alternative):calls.length===2?{...ok,faithful:false}:ok;
  return {response,usage:null};
 }});
 assert.equal(x.action,'qa_candidate');assert.equal(x.reply,alternative);
 assert.deepEqual(calls,['noa_direct_turn','noa_direct_facts','noa_direct_revise','noa_direct_facts']);
});

test('Airbnb: strip the unsolicited quoted opener, retain הישראלים through who-are-you, and offer one free step',async()=>{
 const input='דירות AIR B AND B בדרום תל אביב';
 const start=await runDirectTurn(newQA(),input,{inferFn:simulate(result('question','״יש אנשים שבאים לתל אביב כדי לישון. גם להם מגיעה דירה.״ מי בעיקר מתארח אצלך, תיירים מחו״ל או ישראלים שבאים לסופ״ש?'))});
 assert.equal(start.reply,'מי בעיקר מתארח אצלך, תיירים מחו״ל או ישראלים שבאים לסופ״ש?');
 assert.equal(start.state.facts.offer.value,input);
 const about=await runDirectTurn(start.state,'ישראלים. מי את?',{inferFn:()=>assert.fail('identity should not require model or reveal internal details')});
 assert.doesNotMatch(about.reply,/אלון|AI/u);
 assert.match(about.reply,/כותבת ומגישה.*פתיח לדירות.*בחינם/u);
 assert.equal(about.state.facts.audience.value,'ישראלים');
 assert.equal(about.state.direct.nextStep,'opening');
 const style=await runDirectTurn(about.state,'כן',{inferFn:simulate(result('idea','כשחברים אומרים שהם קופצים לתל אביב לסופ״ש, מתברר שמישהו צריך לקפוץ ראשון ולמצוא איפה ישנים.'))});
 assert.equal(style.action,'qa_idea');
 assert.equal(style.state.direct.nextStep,'draft');
 assert.equal(style.state.direct.questions,1);
});

test('an explicit AI or human question is answered honestly without the producer name',async()=>{
 const s={...newQA(),facts:{offer}};
 const x=await runDirectTurn(s,'את בן אדם?',{inferFn:()=>assert.fail('no model needed')});
 assert.match(x.reply,/לא בן אדם/);assert.doesNotMatch(x.reply,/אלון/);
 assert.equal(x.state.direct.nextStep,'opening');
 const y=await runDirectTurn(s,'את AI?',{inferFn:()=>assert.fail('no model needed')});
 assert.match(y.reply,/עוזרת דיגיטלית/);
});

test('conversion requires the specific latest draft and stays test-only after explicit approval',async()=>{
 const s={...newQA(),facts:{offer,differentiator:detail}};
 const first=await runDirectTurn(s,'תכתבי תסריט',{inferFn:simulate(result('script',copy))});
 assert.equal(first.state.direct.nextStep,'approve_draft');
 assert.match(first.state.direct.draftId,/^[a-f0-9]+$/);
 const link=await runDirectTurn(first.state,'תשלחי לי את הקישור לתשלום',{inferFn:()=>assert.fail('no commerce integration')});
 assert.equal(link.state.direct.approvalId,null);
 assert.match(link.reply,/מאשר את התסריט/);
 const approved=await runDirectTurn(first.state,'מאשר את התסריט',{inferFn:()=>assert.fail('atomic QA approval')});
 assert.equal(approved.state.direct.approvalId,first.state.direct.draftId);
 assert.equal(approved.analysis.mayPay,false);
 assert.match(approved.reply,/590.*לא בוצע חיוב/);
 const latest=await runDirectTurn(approved.state,'זה לא שנון',{inferFn:simulate(result('script',copy.replace('בבית','בחוץ').replace('נגע','החביא')))});
 assert.equal(latest.state.direct.approvalId,null);
});

test('a first turn explicit price-only aside does not push another intake question',async()=>{
 const s={...newQA(),facts:{offer}};
 const x=await runDirectTurn(s,'כמה זה עולה',{inferFn:simulate(result('chat','590 ₪ לסרטון מוכן.'))});
 assert.match(x.reply,/590.*פתיח.*בחינם/);
 assert.equal(x.state.direct.nextStep,'opening');
});

test('an audience clarification outside the suggested options is retained after a live-style question',async()=>{
 const input='דירות AIR B AND B בדרום תל אביב';
 const start=await runDirectTurn(newQA(),input,{inferFn:simulate(result('question','מי בדרך כלל סוגר אצלך דירה בדרום תל אביב, זוגות שבאים לסופ״ש או חבר׳ה שבאים לבלות?'))});
 const answer=await runDirectTurn(start.state,'ישראלים. מי את?',{inferFn:()=>assert.fail('no model needed')});
 assert.equal(answer.state.facts.audience.value,'ישראלים');
 assert.equal(answer.state.direct.nextStep,'opening');
});
