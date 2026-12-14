import test from 'node:test';
import assert from 'node:assert/strict';
import {newState} from '../lib/noa-revenue-core.js';
import {generateRevenueTurn,validRoom,validJudge} from '../lib/noa-creative-room.js';
const script='אני מעדיפה כשהמפתח נשאר אצלך.\nאבל לפעמים הוא מחליט להישאר בצד השני של הדלת.\nזה הרגע שבו אתה עומד בחוץ ומגלה שהכיס שלך הרבה יותר ריק משחשבת.\nאני מכירה דרך להיכנס בלי ללחוץ בכוח.\nרמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר, וזה בדיוק השירות שאתה מחפש כשננעלת בחוץ. לא צריך להתחיל להתווכח עם הידית או לנסות לפרק את הדלת בעצמך. אם נתקעת בחוץ, תתקשר לרמי מנעולים ותספר לו מה קרה. את הדלת, תשאיר לו.';
const room={directions:['פתיחה דו משמעית','אנלוגיה','היפוך ויזואלי'].map((mechanism,i)=>({mechanism,hook:'כיוון '+i,literal_anchor:'פתיחת דלתות בלי לשבור צילינדר',second_turn:'תפנית '+i,visual_payoff:'מפתח'}))};
const judge={chosen_mechanism:room.directions[0].mechanism,script,first_turn:'אני מעדיפה כשהמפתח נשאר אצלך.',second_turn:'אני מכירה דרך להיכנס בלי ללחוץ בכוח.',literal_first:'המפתח',literal_second:'פתיחה בלי לשבור',scores:{specificity:9,surprise:8,clarity:9,voice:9,sell:8},ready:true};
const input='רמי מנעולים בקריות פותח דלתות בלי לשבור צילינדר';
const first={intent:'script',script:'טיוטה ראשונה שלא מועברת',reply:'',facts:[{field:'offer',value:'פותח דלתות בלי לשבור צילינדר',quote:input}],objection:{kind:'none',quote:'',hypothesis:''},need:{kind:'none',quote:''},resolved:false};
const fake=(bad=false)=>async(s,t,r,f,k,o)=>({response:o.schemaName==='noa_creative_directions'?room:o.schemaName==='noa_creative_final'?{...judge,ready:!bad}:first,usage:{input:100,output:100}});
test('three model calls, only selected script passes commercial state transition',async()=>{
 let calls=0;
 const out=await generateRevenueTurn(newState({business:'רמי מנעולים'}),input,{inferFn:fake(),beforeCall:()=>{calls++;}});
 assert.equal(calls,3);assert.equal(out.state.script,script);assert.equal(out.state.creative.directions,3);assert.equal(out.state.stage,'draft');
 assert.ok(!out.reply.includes('טיוטה ראשונה'));assert.ok(!out.reply.includes('היפוך ויזואלי'));
});
test('rejects low grades, generic hooks, invisible quote, non-distinct rooms and rejected final',async()=>{
 assert.equal(validRoom({...room,directions:[room.directions[0],room.directions[0],room.directions[0]]}),false);
 assert.equal(validJudge({...judge,scores:{...judge.scores,surprise:5}},room),false);
 assert.equal(validJudge({...judge,first_turn:'לא מתוך התסריט'},room),false);
 assert.equal(validJudge({...judge,script:'אתם מכירים את הרגע?\n'+script},room),false);
 await assert.rejects(generateRevenueTurn(newState(),input,{inferFn:fake(true)}),/creative_quality_gate/);
});
