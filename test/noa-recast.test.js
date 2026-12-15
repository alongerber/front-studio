import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,turn} from '../lib/noa-revenue-core.js';
import {recastReadiness,runRecastChat,runRecastDraft} from '../lib/noa-recast.js';

const init=()=>({...newState(),researchProfile:'recast'});
const nothing=()=>{throw Error('unnecessary_model_call');};
const brief='אני מפעיל מאפייה. הבצק תופח יומיים. אני רוצה שיפנו לפרטים.';
const facts=[
 {field:'offer',value:'מאפייה',quote:'מאפייה'},
 {field:'differentiator',value:'הבצק תופח יומיים',quote:'הבצק תופח יומיים'},
 {field:'cta',value:'שיפנו לפרטים',quote:'שיפנו לפרטים'}
];
const chat=(additional={})=>({intent:'reply',reply:'הבנתי מה רוצים לקדם.',script:'',facts:[],...additional});
const answer=response=>({response,usage:{input:20,output:10,estimatedUsd:.001}});
const script='לפעמים כשמישהו אומר שלקח לו יומיים, הוא כבר פותח במשפט התנצלות. במאפייה הזאת זה כתוב על הבצק: הוא תופח יומיים. זה לא מייל ששכחנו לענות עליו. זה לחם. אם רציתם לדעת מה עושים כאן עם יומיים פנויים, פנו לפרטים.';
const build=async()=>await runRecastChat(init(),brief,{inferFn:async()=>answer(chat({facts}))});

test('recast treats compound objections as conversation, not drafting, maintains explicit budget and exposes no checkout',async()=>{
 let s=init();
 for(const [input,match] of [
  ['יש לי ChatGPT אבל אין לי זמן להצטלם',/ChatGPT.*מגישה ועורכת/],
  ['יקר. כבר שרפתי כסף על פרסום',/הפצה בנפרד.*590/],
  ['יש לי רק 400',/המחיר קבוע: 590/],
  ['תשלחי לינק',/לא שולחים קישור/],
  ['מאשר',/לא מחייבים/],
 ]){
   const r=await runRecastChat(s,input,{inferFn:nothing});s=r.state;
   assert.match(r.reply,match);assert.equal(r.action,'none');
   assert.equal(s.script,null);assert.equal(s.approved,null);
  }
 const end=turn(s,'לא תודה');
 assert.equal(end.state.stage,'closed');
 await assert.rejects(()=>runRecastDraft(end.state),/invalid_transition/);
});
test('recast CTA counts as evidence; default CTA is transparent and not stored as a fact',async()=>{
 const base=await runRecastChat(init(),'מאפייה. הבצק תופח יומיים',{inferFn:async()=>answer(chat({facts:facts.slice(0,2)}))});
 assert.equal(recastReadiness(base.state).ready,true);
 assert.equal(recastReadiness(base.state).ctaDefault,true);
 const cta=await runRecastChat(base.state,'שיפנו לפרטים והצעת מחיר',{inferFn:nothing});
 assert.equal(cta.state.recast.autoWrite,true);
 assert.equal(cta.state.facts.cta.value,'שיפנו לפרטים והצעת מחיר');
 assert.equal(recastReadiness(cta.state).ctaDefault,false);
});
test('uncertainty stops repeated questions and enables a sparse script without inventing facts',async()=>{
 const base=await runRecastChat(init(),'מאפייה',{inferFn:async()=>answer(chat({facts:[facts[0]]}))});
 assert.equal(recastReadiness(base.state).ready,false);
 const one=await runRecastChat(base.state,'לא יודע',{inferFn:nothing});
 const two=await runRecastChat(one.state,'אין לי מושג',{inferFn:nothing});
 assert.match(one.reply,/\?/);assert.doesNotMatch(two.reply,/\?/);
 assert.equal(recastReadiness(two.state).ready,true);
 assert.deepEqual(two.state.facts,base.state.facts);
});
test('candidate uses one writer and one separate fact audit, never mutates payment state',async()=>{
 const {state}=await build(), calls=[];
 const r=await runRecastDraft(state,{inferFn:async(_1,_2,_3,_4,_5,o)=>{
  calls.push(o.schemaName);
  if(calls.length===1)return answer({script,pivot:'זה לא מייל ששכחנו לענות עליו. זה לחם.'});
  return answer({faithful:true,offer_matches:true,cta_matches:true});
 }});
 assert.deepEqual(calls,['noa_recast_writer','noa_recast_audit']);
 assert.equal(r.action,'qa_candidate');assert.equal(r.reply,script);
 assert.equal(r.state.script,null);assert.equal(r.state.approved,null);
 assert.equal(r.state.recast.candidate.status,'review');
 assert.equal(r.state.recast.candidate.ctaDefault,false);
 const questioned=await runRecastChat(r.state,'תשלחי את הלינק',{inferFn:nothing});
 assert.match(questioned.reply,/לא שולחים/);
});
test('bad price, audit failure and timeout are not shipped or retried',async()=>{
 const {state}=await build();
 for(const scenario of ['price','audit','timeout']){
  let calls=0;
  const r=await runRecastDraft(state,{inferFn:async()=>{
    calls++;
    if(scenario==='timeout')throw Object.assign(new Error('elapsed'),{name:'TimeoutError'});
    if(calls===1)return answer({script:scenario==='price'?script+' ב-300 ₪.':script,pivot:'זה לחם'});
    return answer({faithful:false,offer_matches:true,cta_matches:true});
  }});
  assert.equal(r.action,'none');assert.equal(r.state.recast.candidate.status,'blocked');
  assert.equal(r.state.approved,null);assert.equal(calls,scenario==='audit'?2:1);
 }
});
test('reported customer questions and invented sources are not booked as objections or facts',async()=>{
 const r=await runRecastChat(init(),'הלקוחות שואלים כמה זמן',{inferFn:async()=>answer(chat({
   facts:[{field:'differentiator',value:'הלקוחות שואלים כמה זמן',quote:'הלקוחות שואלים כמה זמן'},{field:'offer',value:'בגד',quote:'בגד'}],
   objection:{kind:'price',quote:'אחר',hypothesis:'לא שייך'}
 }))});
 assert.deepEqual(r.state.facts,{});assert.equal(r.state.objection,null);
});

test('a source-grounded business category cannot be lost merely because the model called it a name',async()=>{
 const input='אני מנהל מוסך. ההקלטה רק עוזרת לדעת מאיפה להתחיל לבדוק.';
 const r=await runRecastChat(init(),input,{inferFn:async()=>answer(chat({facts:[
   {field:'business',value:'מוסך',quote:'אני מנהל מוסך.'},
   {field:'differentiator',value:'ההקלטה רק עוזרת לדעת מאיפה להתחיל לבדוק',quote:'ההקלטה רק עוזרת לדעת מאיפה להתחיל לבדוק'}
 ]}))});
 assert.equal(r.state.facts.offer.value,'מוסך');
 assert.equal(recastReadiness(r.state).ready,true);
 const label=await runRecastChat(init(),'אני מנהל עסק בשם אדום',{inferFn:async()=>answer(chat({
  facts:[{field:'business',value:'אדום',quote:'אדום'}]
 }))});
 assert.equal(label.state.facts.offer,undefined);
});
