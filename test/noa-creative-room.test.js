import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,spokenOnly} from '../lib/noa-revenue-core.js';
import {generateRevenueTurn,validRoom,validJudge,validFactBank,judgeReason} from '../lib/noa-creative-room.js';
const script='אני מעדיפה כשהמפתח נשאר אצלך.\nאבל לפעמים הוא מחליט להישאר בצד השני של הדלת.\nזה הרגע שבו אתה עומד בחוץ ומגלה שהכיס שלך הרבה יותר ריק משחשבת.\nאני מכירה דרך להיכנס בלי ללחוץ בכוח.\nרמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר, וזה בדיוק השירות שאתה מחפש כשננעלת בחוץ. לא צריך להתחיל להתווכח עם הידית או לנסות לפרק את הדלת בעצמך. אם נתקעת בחוץ, תתקשר לרמי מנעולים ותספר לו מה קרה. את הדלת, תשאיר לו.';
const hooks=['אני מעדיפה כשהמפתח נשאר אצלך.','אני מכירה דלתות שלא מקשיבות.','אין לי סבלנות למפתחות עקשנים.'];
const room={directions:['moment','confession','objection'].map((mechanism,i)=>({mechanism,hook:hooks[i],literal_anchor:'פתיחת דלתות בלי לשבור צילינדר',second_turn:'אני מכירה דרך להיכנס בלי ללחוץ בכוח.',script:script.replace(hooks[0],hooks[i])}))};
const candidates=room.directions.map((d,i)=>({index:i+1,script:d.script,mechanism:d.mechanism}));
const judge={chosen_index:1,heard_offer:'פתיחת דלתות',heard_action:'תתקשר לרמי',offer_line:'רמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר',action_line:'תתקשר לרמי מנעולים',memorable_line:'אני מכירה דרך להיכנס בלי ללחוץ בכוח.',why_memorable:'הפעולה היא פתיחת דלת',first_turn:hooks[0],second_turn:'אני מכירה דרך להיכנס בלי ללחוץ בכוח.',scores:{specificity:9,surprise:8,clarity:9,voice:9,sell:8},ready:true};
const input='רמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר. לאנשים שננעלו בחוץ. שיתקשרו לרמי.';
const first={intent:'script',script:'טיוטה ראשונה שלא מועברת',reply:'',facts:[{field:'offer',value:'פותח דלתות בלי לשבור צילינדר',quote:'פותח דלתות בלי לשבור צילינדר'},{field:'audience',value:'לאנשים שננעלו בחוץ',quote:'לאנשים שננעלו בחוץ'},{field:'cta',value:'שיתקשרו לרמי',quote:'שיתקשרו לרמי'}],objection:{kind:'none',quote:'',hypothesis:''},need:{kind:'none',quote:''},resolved:false};
const bank=first.facts.map(f=>({field:f.field,source_quote:f.quote,alternatives:Array.from({length:10},(_,i)=>'חלופה בדויה '+i+' '+f.value)}));
const mid=[{line:'אני מכירה דרך להיכנס בלי ללחוץ בכוח.',commercial_fact:'פתיחה',why_sharp:'כפל'},{line:'רמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר',commercial_fact:'ללא שבירת צילינדר',why_sharp:'שירות'}];
const fake=(bad=false)=>async(s,t,r,f,k,o)=>{
 if(o.schemaName==='noa_creative_final'){
  assert.equal(o.blindMessages.length,2);const sent=JSON.parse(o.blindMessages[1].content);
  assert.ok(sent.every(row=>Object.keys(row).sort().join(',')==='index,script'));
  assert.notEqual(o.blindMessages[1].content,JSON.stringify({input}));
  return {response:{...judge,ready:!bad,middle_beats:mid,middle_generic:false},usage:{input:100,output:100}};
 }
 return {response:o.schemaName==='noa_creative_directions'?{...room,fact_bank:bank}:first,usage:{input:100,output:100}};
};
test('blind reader receives only three spoken candidates; selected exact script goes through commercial state transition',async()=>{
 let calls=0;
 const out=await generateRevenueTurn(newState({business:'רמי מנעולים'}),input,{inferFn:fake(),beforeCall:()=>{calls++;}});
 assert.equal(calls,3);assert.equal(out.state.script,script);assert.equal(out.state.creative.directions,3);assert.equal(out.state.creative.format,'spoken_single_take');assert.equal(out.state.stage,'draft');
 assert.ok(!out.reply.includes('טיוטה ראשונה'));
});
test('rejects scene and direction text, low grades, non-distinct rooms, unsupported offer and rejected final',async()=>{
 for(const s of ['[שוט ראשון] שלום','נועה: שלום','(מסתכלת למצלמה) שלום','סצנה: מוסך'])assert.equal(spokenOnly(s),false);
 assert.equal(spokenOnly('אני אוהבת משפטים קצרים. ומה העסק שלך?'),true);
 assert.equal(validRoom({...room,directions:[room.directions[0],room.directions[0],room.directions[0]]}),false);
 assert.equal(validJudge({...judge,scores:{...judge.scores,surprise:5}},candidates),false);
 assert.equal(validJudge({...judge,first_turn:'לא מתוך התסריט'},candidates),false);
 assert.equal(validJudge(judge,candidates,{offer:'תספורות'}),false);
 await assert.rejects(generateRevenueTurn(newState(),input,{inferFn:fake(true)}),/creative_quality_gate/);
});
test('blind selection may refine wording without adding a new numeric claim; exact final goes through script guard',async()=>{
 const revised=script.replace('זה בדיוק השירות שאתה מחפש כשננעלת בחוץ','זה בדיוק הרגע שבו כדאי להרים טלפון');
 const j={...judge,final_script:revised};
 assert.equal(validJudge(j,candidates),true);
 assert.equal(validJudge({...j,final_script:revised+' מגיע תוך 10 דקות.'},candidates),false);
 const inference=async(s,t,r,f,k,o)=>o.schemaName==='noa_creative_final'?{response:j}:fake()(s,t,r,f,k,o);
 const out=await generateRevenueTurn(newState(),input,{inferFn:inference});
 assert.equal(out.state.script,revised);assert.equal(out.state.creative.review,'blind_selection_then_rewrite');
});
test('deep profile gives a real larger thinking budget only to creative turns; phase hook fires on real work',async()=>{
 const calls=[];
 const fn=async(s,t,r,f,k,o)=>{calls.push(o);return fake()(s,t,r,f,k,o);};
 const phases=[];
 const out=await generateRevenueTurn(newState(),input,{inferFn:fn,qualityProfile:'deep',budgetMs:100000,onPhase:p=>phases.push(p)});
 assert.equal(out.state.creative.quality_profile,'deep');assert.equal(out.state.creative.alternatives,30);assert.equal(out.state.creative.middle_beats.length,2);assert.equal(calls.length,3);
 assert.equal(calls[0].reasoning,'low');assert.equal(calls[1].reasoning,'medium');assert.equal(calls[2].reasoning,'medium');
 assert.ok(calls[1].timeoutMs>22000);assert.deepEqual(phases,['intake','noa_creative_directions','noa_creative_final']);
 const quick=[];
 const q=await generateRevenueTurn(newState(),'מה המחיר?',{qualityProfile:'deep',inferFn:async(s,t,r,f,k,o)=>{quick.push(o);return {response:{...first,intent:'reply',reply:'590 ₪ אחרי אישור התסריט.',facts:[]}}}});
 assert.equal(quick.length,1);assert.equal(quick[0].reasoning,'low');assert.equal(q.action,'none');
});

test('raw-food screenshot cannot trigger a script or checkout just from the profession even if model wants to',async()=>{
 const input='אני בעל עסק לסדנת raw food';
 const fakeDraft={...first,facts:[{field:'offer',value:'סדנת raw food',quote:'סדנת raw food'}]};
 let calls=0;
 const out=await generateRevenueTurn(newState(),input,{inferFn:async()=>{calls++;return {response:fakeDraft};}});
 assert.equal(calls,1);assert.equal(out.state.stage,'brief');assert.equal(out.state.script,null);assert.equal(out.analysis.mayApprove,false);assert.equal(out.action,'none');assert.ok(out.reply.length<100);assert.equal((out.reply.match(/\?/g)||[]).length,1);
});
test('a long sales reply receives one repair, not a truncated or delivered monologue',async()=>{
 let calls=0;
 const out=await generateRevenueTurn(newState(),'כמה עולה?',{inferFn:async()=>{calls++;return {response:{...first,intent:'reply',facts:[],reply:calls===1?'מילים '.repeat(80):'590 ₪. קודם תסריט בחינם. רק אם תאשר עוברים לתשלום.'}};}});
 assert.equal(calls,2);assert.equal(out.reply,'590 ₪. קודם תסריט בחינם. רק אם תאשר עוברים לתשלום.');
});

test('fact ledger rejects fabricated or duplicate source rows and proofless middle review',()=>{
 const facts=Object.fromEntries(first.facts.map(f=>[f.field,{quote:f.quote,value:f.value}]));
 assert.equal(validFactBank(bank,facts),true);
 assert.equal(validFactBank(bank.map((f,i)=>i?f:{...f,source_quote:'מומצא'}),facts),false);
 assert.equal(validFactBank(bank.map((f,i)=>i?f:{...f,alternatives:Array(10).fill('זהה לחלוטין')}),facts),false);
 assert.equal(judgeReason({...judge,middle_generic:true,middle_beats:mid},candidates,{},true),'judge_middle_generic');
 assert.equal(judgeReason({...judge,middle_generic:false,middle_beats:[mid[0],mid[0]]},candidates,{},true),'judge_middle_evidence');
 assert.equal(judgeReason({...judge,middle_generic:false,middle_beats:mid},candidates,{},true),null);
});
