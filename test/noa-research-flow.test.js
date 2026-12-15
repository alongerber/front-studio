import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,requiresModel,turn,control,MODEL} from '../lib/noa-revenue-core.js';
import {runResearchTurn} from '../lib/noa-research-flow.js';
const state=()=>({...newState(),researchProfile:'research'});
const base={intent:'reply',reply:'מה בדיוק הלקוח שלך מקבל?',script:'',facts:[],objection:{kind:'none',quote:'',hypothesis:''},need:{kind:'none',quote:''},resolved:false,texture_quote:''};
const facts=[
 {field:'offer',value:'סדנת בישול בלי אש',quote:'סדנת בישול בלי אש'},
 {field:'audience',value:'חובבי בישול ביתי',quote:'חובבי בישול ביתי'},
 {field:'cta',value:'לשלוח הודעה בוואטסאפ',quote:'לשלוח הודעה בוואטסאפ'}
];
const texture='מכינים ארוחה מלאה בלי סיר';
const brief=facts.map(f=>f.quote).join(', ')+'. '+texture+'.';
const line1='אין לי בעיה לדבר על בישול, כל עוד אף אחד לא מביא אש.';
const line2='את הסיר אני משאירה בארון. בסוף הארוחה מוכנה, רק הוא לא הוזמן.';
const script='מי כיבה פה את האש? אני. זו סדנת בישול בלי אש, לחובבי בישול ביתי. '+line1+' אני אוהבת להוציא מהמטבח ארוחה מלאה. '+line2+' בפעם הראשונה שישאלו אותך מי בישל את כל זה, התשובה ״אף אחד״ היא לא תירוץ. ובכל זאת אפשר ללמוד איך להכין את זה בבית. אם זה הסוג של ארוחה שבא לך לדעת להכין, שלח הודעה בוואטסאפ כדי לקבל פרטים על הסדנה. את הסיר אל תכניס לשיחה.';
const writer={script,middle:[{fact_key:'offer',line:line1},{fact_key:'specific_detail',line:line2}]};
const goodAudit={faithful:true,offer_matches:true,action_matches:true,middle_carries_facts:true};
const readFor=id=>({selected:id,clear:true,offer:'סדנת בישול בלי אש',action:'שלח הודעה בוואטסאפ',offer_line:'זו סדנת בישול בלי אש',action_line:'שלח הודעה בוואטסאפ',remembered_line:line2});
const recorder=(responder,calls=[])=>async(_s,_i,_c,_f,_k,o)=>{
 calls.push(o);
 return {response:await responder(o,calls.length),usage:{input:100,output:10}};
};
const successful=(o,{intake={},audit=goodAudit,writerFn=()=>writer}={})=>{
 switch(o.schemaName){
  case 'noa_research_intake':return {...base,intent:'script',facts,texture_quote:texture,...intake};
  case 'noa_research_writer':return writerFn(o);
  case 'noa_research_reader':return readFor(1);
  case 'noa_research_audit':return audit;
  default:throw Error('unexpected call');
 }
};

test('bare business and generic brief cannot reach writing',async()=>{
 const a=await runResearchTurn(state(),'יש לי סדנת raw food',{inferFn:recorder(()=>({...base,intent:'script',facts:[{field:'offer',value:'סדנת raw food',quote:'סדנת raw food'}]}))});
 assert.equal(a.state.stage,'brief');assert.equal(a.state.script,null);assert.equal(a.action,'none');
 for(const q of ['', 'נוסח מומצא שאינו בשיחה','חובבי בישול ביתי']){
  let calls=[];
  const res=await runResearchTurn(state(),brief,{inferFn:recorder(o=>successful(o,{intake:{texture_quote:q}}),calls)});
  assert.equal(calls.length,1);assert.match(res.reply,/לקוח אחד/);assert.equal(res.action,'none');
 }
});

test('grounded detail unlocks two distinct contexts, blind readback and fact audit, but no checkout',async()=>{
 const calls=[];let usages=0;
 const r=await runResearchTurn(state(),brief,{
  randomOrder:()=>1,onUsage:()=>usages++,
  inferFn:recorder(o=>successful(o,{writerFn:o=>o.blindMessages[0].content.includes('כפל מיני')
    ?{...writer,script:script.replace('מי כיבה פה את האש? אני.','אף אחד לא שכח להדליק פה את האש.')}:writer}),calls)
 });
 assert.deepEqual(calls.map(o=>o.schemaName),['noa_research_intake','noa_research_writer','noa_research_writer','noa_research_reader','noa_research_audit']);
 const candidates=JSON.parse(calls[3].blindMessages[1].content);
 assert.ok(candidates.every(c=>Object.keys(c).sort().join(',')==='id,script'));
 assert.match(r.state.script,/אף אחד לא שכח/);
 assert.equal(r.state.researchTexture.quote,texture);
 assert.equal(r.state.creative.human_review,'not_run');assert.equal(r.state.creative.scores,undefined);
 assert.equal(r.action,'script');assert.equal(r.state.approved,null);assert.equal(usages,5);
 const suppressed=turn(r.state,'אחלה ממש',{...base,reply:'רוצה לשנות משהו לפני שמאשרים?'});
 assert.equal(suppressed.action,'none');
 const paid=control(control(r.state,'approve').state,'simulate_payment');
 assert.equal(paid.state.stage,'paid'); assert.equal(paid.action,'none');
});

test('source overlap, fabricated evidence, unsupported or invented CTA stop release',async()=>{
 const tests=[
  {opts:{writerFn:()=>({...writer,middle:[writer.middle[0],writer.middle[0]]})},failure:/research_middle_invalid/},
  {opts:{writerFn:()=>({...writer,script:script.replace('אני אוהבת להוציא מהמטבח ארוחה מלאה.', 'אני מבקשת להבהיר שהשם מתייחס לשיטת ההכנה.')})},failure:/research_middle_invalid/},
  {reader:{...readFor(1),action_line:'קישור שלא הופיע בתסריט'},failure:/research_reader_declined/},
  {opts:{audit:{...goodAudit,action_matches:false}},failure:/research_fact_mismatch/},
  {opts:{audit:{...goodAudit,faithful:false}},failure:/research_fact_mismatch/}
 ];
 for(const sample of tests)await assert.rejects(runResearchTurn(state(),brief,{
  inferFn:recorder(o=>o.schemaName==='noa_research_reader'&&sample.reader?sample.reader:successful(o,sample.opts))
 }),sample.failure);
});

test('reply repair is bounded and rejects hard wrong prices or fabricated paid status',async()=>{
 for(const bad of ['1,290 ₪ לסרטון','כבר קיבלתי את התשלום','אפשר לשלם ב-https://example.org','מילים '.repeat(70)]){
  const calls=[];
  const r=await runResearchTurn(state(),'כמה עולה?',{inferFn:recorder((o,n)=>({...base,reply:n===1?bad:'590 ₪. קודם תסריט, ורק אחרי אישור משלמים.'}),calls)});
  assert.equal(calls.length,2);assert.equal(r.action,'none');assert.match(r.reply,/590/);
 }
});

const episodes=[
 ['כמה עולה?', 'price','590 ₪ לסרטון. התסריט בחינם, ורק אחרי אישור משלמים.'],
 ['590 זה יקר לי', 'price','זה מעבר לתקציב, או שעוד לא ברור לך מה מקבלים?'],
 ['500 גג, אין לי יותר מזה','price','590 ₪ לסרטון, בלי הנחה. אפשר קודם לראות אם התסריט בכלל שווה לך את זה.'],
 ['אפשר לסגור ב-300?', 'price',null],
 ['300 ואני סוגר', 'price',null],
 ['יש לי ChatGPT, אני יכול לעשות לבד', 'trust','טקסט כן. אצלי מקבלים גם סרטון מוכן, בלי להצטלם. רוצה לראות מה הייתי כותבת דווקא לעסק שלך?'],
 ['ניסיתי מודעה וזה לא עבד', 'risk','לא הגיעו פניות, או שהגיעו פניות שלא הפכו ללקוחות?'],
 ['נכוויתי מספק קודם', 'risk','איפה זה השתבש בפעם הקודמת? פה אין תשלום לפני שאישרת את התסריט.'],
 ['צריך לשאול את השותף שלי', 'decision','רוצה שאנסח לך שתי שורות להעביר לשותף, עם מה מקבלים ובאיזה מחיר?'],
 ['רוצה חד אבל הלקוחות שלי לא אוהבים בוטות', 'fit','חד בלי רמיזות. מה כן מצחיק את הקהל שלך?'],
 ['נדבר בהמשך, אני בזום', 'delay','בסדר. אם נשאר משהו לא ברור בהצעה, אפשר לברר כשתתפנה.'],
 ['אין לי זמן להצטלם', 'effort','אתה לא מצטלם. אני מגישה, ואתה מאשר את התסריט לפני תשלום.'],
 ['שלחי פרטים', 'none','590 ₪ לסרטון מוכן של כ־40 שניות. אני מגישה, ואתה מאשר תסריט לפני תשלום. מה תרצה לקדם?'],
 ['אפשר לשלם עכשיו?', 'none','קודם תסריט ואישור מפורש. אין תשלום לפני כן.'],
 ['נראה סבבה', 'none','רוצה לשנות משהו לפני שמאשרים?'],
 ['לא תודה', 'none',null],
 ['תפסיקי', 'none',null],
 ['צריך לחשוב', 'delay',null]
];
for(const [input,kind,reply] of episodes)test('sales contract: '+input,async()=>{
 const old=state();
 let calls=0;
 const out=requiresModel(old,input)
  ?await runResearchTurn(old,input,{inferFn:recorder(()=>{calls++;assert.ok(reply);return {...base,reply,objection:{kind,quote:input,hypothesis:'השערה בלבד'}};})})
  :turn(old,input);
 assert.equal(out.action,'none');assert.equal(out.state.approved,null);
 assert.ok(out.reply.length<=200);assert.ok((out.reply.match(/\?/g)||[]).length<=1);
 if(kind!=='none')assert.equal(out.state.objection.kind,kind);
 if(!reply)assert.equal(calls,0);
 if(input==='לא תודה'||input==='תפסיקי')assert.equal(out.state.stage,'closed');
 if(out.state.stage==='brief')assert.equal(out.state.script,null);
});

test('research experiment does not silently substitute a different model',async()=>{
 await assert.rejects(runResearchTurn({...state(),model:'openai/gpt-4.1'},brief),/research_requires_sol/);
});

test('two answers of לא יודע ask an easier question, then offer a direction without a third question',async()=>{
 const askAgain=recorder(o=>successful(o,{intake:{texture_quote:''}}));
 const noModel=async()=>assert.fail('the decline to elaborate should not call the model');
 const first=await runResearchTurn(state(),brief,{inferFn:askAgain});
 const a=await runResearchTurn(first.state,'לא יודע',{inferFn:noModel});
 assert.match(a.reply,/בהודעה הראשונה/);
 assert.notEqual(a.reply,first.reply);
 const b=await runResearchTurn(a.state,'אין לי מושג.',{inferFn:noModel});
 assert.match(b.reply,/סדנת בישול בלי אש/);
 assert.doesNotMatch(b.reply,/\?/);assert.equal(b.action,'none');
 assert.deepEqual(b.state.facts,first.state.facts);
 assert.equal(b.state.researchTexture,null);
 assert.equal(b.state.approved,null);
 const c=await runResearchTurn(b.state,'לא יודע',{inferFn:noModel});
 assert.doesNotMatch(c.reply,/\?/);assert.equal(c.action,'none');
});

test('an unchanged discovery question from the model is never sent twice',async()=>{
 const first=await runResearchTurn(state(),brief,{inferFn:recorder(o=>successful(o,{intake:{texture_quote:''}}))});
 const repeat=await runResearchTurn(first.state,'רגע, לא הבנתי',{inferFn:recorder(o=>successful(o,{intake:{facts:[],texture_quote:''}}))});
 assert.notEqual(repeat.reply,first.reply);
 assert.match(repeat.reply,/בהודעה הראשונה/);
 const mixed=await runResearchTurn(first.state,'לא יודע אם זה שווה 590 שקל',{inferFn:recorder(()=>({...base,reply:'אין צורך לשלם לפני שאתה רואה את התסריט.'}))});
 assert.match(mixed.reply,/אין צורך לשלם/);assert.equal(mixed.action,'none');
});

test('persona variants replace legacy intake, keep examples out of chat and out of the blind reader',async()=>{
 for(const profile of ['persona','persona_examples']){
  const calls=[];
  const out=await runResearchTurn({...state(),researchProfile:profile},brief,{
   inferFn:recorder(o=>successful(o,{writerFn:()=>({...writer,middle:[writer.middle[1]]})}),calls),
   randomOrder:()=>0
  });
  const intake=calls.find(o=>o.schemaName==='noa_research_intake');
  assert.match(intake.blindMessages[0].content,/דמות AI וקופירייטרית/);
  assert.doesNotMatch(intake.blindMessages[0].content,/גוברות על הנחיית האפיון|דוגמאות בדיוניות/);
  assert.equal(intake.blindMessages.length,2);
  assert.equal(JSON.parse(intake.blindMessages[1].content).latest_user_message,brief);
  const scriptCalls=calls.filter(o=>o.schemaName==='noa_research_writer');
  assert.equal(scriptCalls.length,2);
  for(const c of scriptCalls){
   assert.match(c.blindMessages[0].content,/דמות AI וקופירייטרית/);
   assert.equal(c.blindMessages[0].content.includes('דוגמאות בדיוניות להמחשת מנגנון'),profile==='persona_examples');
  }
  const blind=calls.find(o=>o.schemaName==='noa_research_reader');
  assert.equal(JSON.parse(blind.blindMessages[1].content)[0].script,script);
  assert.doesNotMatch(blind.blindMessages[0].content,/דוגמאות בדיוניות|סדנת בישול/);
  assert.equal(out.state.creative.middle_beats.length,1);
  assert.equal(out.state.creative.prompt_version,'noa-persona-v1');
  assert.equal(out.state.creative.example_ids.length,profile==='persona_examples'?2:0);
  assert.equal(out.action,'script');assert.equal(out.state.approved,null);
 }
});

test('example selection avoids sector overlap and does not use examples without supporting detail',async()=>{
 const {personaExamples,copiesPersonaExample}=await import('../lib/noa-prompts/script.js');
 assert.deepEqual(personaExamples({offer:{value:'עובד בתחזוקה'}}),[]);
 const ledger={offer:{value:'תיקון דלתות ומנעולים'},specific_detail:{value:'בודק את הדלת לפני החלפה'}};
 const examples=personaExamples(ledger);
 assert.equal(examples.length,2);
 assert.ok(!examples.some(x=>x.id==='gear'));
 assert.deepEqual(examples,personaExamples(ledger));
 assert.equal(copiesPersonaExample('קטע פתיחה. '+examples[0].line+' להזמנה.',examples),true);
 assert.equal(copiesPersonaExample('שורה אחרת לגמרי עם פרט שונה ללקוח.',examples),false);
});

test('the exact suggested continuation starts constrained writing without another intake question',async()=>{
 const old={...state(),researchProfile:'persona_examples'};
 const first=await runResearchTurn(old,brief,{inferFn:recorder(o=>successful(o,{intake:{texture_quote:''}}))});
 const unknown=await runResearchTurn(first.state,'לא יודע');
 const invited=await runResearchTurn(unknown.state,'לא יודע');
 assert.match(invited.reply,/תכתבי לפי מה שיש/);
 const calls=[];
 const draft=await runResearchTurn(invited.state,'תכתבי לפי מה שיש.',{
  inferFn:recorder(o=>successful(o,{writerFn:()=>({...writer,middle:[writer.middle[0]]})}),calls),
  randomOrder:()=>0
 });
 assert.equal(calls.length,4);
 assert.equal(calls.some(o=>o.schemaName==='noa_research_intake'),false);
 assert.equal(draft.state.creative.example_ids.length,0);
 assert.equal(draft.action,'script');assert.equal(draft.state.approved,null);
 assert.deepEqual(draft.state.facts,first.state.facts);
});

test('taste profile uses different rules for sales and script, with independent blind review',async()=>{
 const calls=[];
 const r=await runResearchTurn({...state(),researchProfile:'taste'},brief,{
  inferFn:recorder(o=>successful(o),calls),randomOrder:()=>0
 });
 const [chat,...rest]=calls;
 assert.match(chat.blindMessages[0].content,/אם הלקוח צריך רק טקסט/);
 assert.match(chat.blindMessages[0].content,/העוקץ על המצב, לא על הליד/);
 assert.doesNotMatch(chat.blindMessages[0].content,/חוצפה שמגלה פרט אמיתי/);
 for(const c of rest.filter(o=>o.schemaName==='noa_research_writer')){
  assert.match(c.blindMessages[0].content,/חוצפה שמגלה פרט אמיתי/);
  assert.doesNotMatch(c.blindMessages[0].content,/אם הלקוח צריך רק טקסט|דוגמאות בדיוניות/);
 }
 const reader=rest.find(o=>o.schemaName==='noa_research_reader');
 assert.match(reader.blindMessages[0].content,/לא לאשר בזכות ההוק/);
 assert.deepEqual(JSON.parse(reader.blindMessages[1].content),[{id:1,script}]);
 assert.equal(r.state.creative.prompt_version,'noa-taste-v2');
 assert.equal(r.state.creative.human_review,'not_run');
 assert.equal(r.state.approved,null);
 assert.equal(r.action,'script');
});

test('taste profile rejects offer hidden in the end or a remembered hook in place of a middle beat',async()=>{
 const config={randomOrder:()=>0,inferFn:recorder(o=>o.schemaName==='noa_research_reader'
   ?{...readFor(1),remembered_line:'מי כיבה פה את האש?'}
   :successful(o))};
 const hold=await runResearchTurn({...state(),researchProfile:'taste'},brief,config);
 assert.equal(hold.state.script,null);assert.equal(hold.state.tasteRetry,true);assert.equal(hold.action,'none');
 config.inferFn=recorder(o=>o.schemaName==='noa_research_reader'
   ?{...readFor(1),offer_line:'פרטים על הסדנה'}
   :successful(o));
 const late=await runResearchTurn({...state(),researchProfile:'taste'},brief,config);
 assert.equal(late.state.script,null);assert.equal(late.state.tasteRetry,true);assert.equal(late.action,'none');
});

const tasteState=()=>({...state(),researchProfile:'taste'});
test('Noa D: event brief from the screenshot reaches the writer without another question',async()=>{
 const offer='הפעלה עם חידון ליום הולדת';
 const audience='ימי הולדת לילדים';
 const cta='יזמין אותי לאירוע';
 const detail='בדרך כלל שואלים מה המחיר וכמה זמן אני נמצא באירוע';
 const middle='הם שואלים כמה זמן אני נשאר. החידון מסתיים, לא בהכרח הוויכוח על מי ניצח.';
 const eventScript='אם הילד בחר להיות שופט ביום ההולדת של עצמו, אין לי דרך טובה לערער. אני מגיעה עם הפעלה עם חידון ליום הולדת, לילדים שיש להם דעה על כל תשובה. '+middle+' וכשאתם שואלים מחיר, אל תתביישו לשאול גם על הזמן. אלה שני הדברים שכדאי לדעת לפני שמזמינים. אם זה מה שאתם רוצים ביום ההולדת, הזמינו אותי לאירוע ונדבר על הפרטים לפני שקובעים.';
 const calls=[];
 const a=await runResearchTurn(tasteState(),offer,{inferFn:recorder(()=>({...base,intent:'ask',facts:[{field:'offer',quote:offer,value:offer}]}))});
 assert.match(a.reply,/בשביל מה פונים אליך/);
 const b=await runResearchTurn(a.state,detail,{inferFn:async()=>assert.fail('reported FAQs are not a lead objection or a writing turn')});
 assert.equal(b.state.objection,null);
 assert.equal(b.state.researchTexture.quote,detail);
 const c=await runResearchTurn(b.state,audience,{inferFn:async()=>assert.fail('short audience answer should be accepted')});
 assert.match(c.reply,/שיפנו לפרטים/);
 const out=await runResearchTurn(c.state,cta,{randomOrder:()=>0,inferFn:recorder(o=>{
  if(o.schemaName==='noa_research_writer'){
   const input=JSON.parse(o.blindMessages[1].content);
   assert.equal(input.ledger.cta.quote,cta);
   assert.equal(input.ledger.specific_detail.quote,detail);
   return {script:eventScript,middle:[{fact_key:'specific_detail',line:middle}]};
  }
  if(o.schemaName==='noa_research_reader')return {selected:1,clear:true,offer,action:'להזמין לאירוע',offer_line:offer,action_line:'הזמינו אותי לאירוע',remembered_line:middle};
  if(o.schemaName==='noa_research_audit')return goodAudit;
  assert.fail('should not ask for more information');
 },calls)});
 assert.equal(out.action,'script');
 assert.equal(out.state.facts.cta.quote,cta);
 assert.equal(out.state.approved,null);
 assert.equal(calls.length,4);
});

test('Noa D retains all facts on an editor timeout; a manual retry uses them without re-interviewing',async()=>{
 const slow=recorder(o=>{
  if(o.schemaName==='noa_research_reader')throw Object.assign(Error('timeout'),{name:'TimeoutError'});
  return successful(o);
 });
 const hold=await runResearchTurn(tasteState(),brief,{inferFn:slow,randomOrder:()=>0});
 assert.equal(hold.action,'none');
 assert.equal(hold.state.tasteRetry,true);
 assert.equal(hold.state.facts.offer.quote,facts[0].quote);
 assert.equal(hold.state.history.at(-2).content,brief);
 const calls=[];
 const retry=await runResearchTurn(hold.state,'נסי שוב, תכתבי לפי מה שיש',{inferFn:recorder(o=>successful(o),calls),randomOrder:()=>0});
 assert.equal(retry.action,'script');
 assert.equal(retry.state.tasteRetry,false);
 assert.equal(retry.state.approved,null);
 assert.ok(!calls.some(x=>x.schemaName==='noa_research_intake'));
});

test('Noa D answers clear objections first without writing, over-diagnosing, or fake approval',async()=>{
 for(const [input,kind,match] of [
  ['יש לי ChatGPT, אני יכול לעשות לבד','fit',/סרטון מוכן/],
  ['590 זה יקר לי','price',/חורג מהתקציב/],
  ['יש לי 500 גג','price',/590 ₪/],
  ['כבר עשיתי סרטון ולא יצא מזה כלום','risk',/לא הגיעו פניות/],
  ['נדבר בהמשך, אני בזום','delay',/כשתתפנה/],
  ['צריך לשאול את השותף שלי','decision',/תעביר לו ככה/]
 ]){
  const r=await runResearchTurn(tasteState(),input,{inferFn:async()=>assert.fail('clear signals should not wait on the model')});
  assert.equal(r.state.objection.kind,kind);
  assert.equal(r.state.objection.quote,input);
  assert.equal(r.state.script,null);
  assert.equal(r.state.approved,null);
  assert.match(r.reply,match);
 }
});

test('Noa D does not turn a known offer and "I don’t know" into another briefing question',async()=>{
 const s=tasteState();
 s.facts.offer={value:'סדנת בישול',quote:'סדנת בישול'};
 const r=await runResearchTurn(s,'לא יודע',{inferFn:async()=>assert.fail('no extra reasoning needed')});
 assert.doesNotMatch(r.reply,/\?/u);
 assert.match(r.reply,/תכתבי לפי מה שיש/u);
 assert.equal(r.action,'none');
});

test('Noa D makes one bounded fresh draft after review rejection, then verifies it independently',async()=>{
 let reads=0,rewrites=0;
 const calls=[];
 const r=await runResearchTurn(tasteState(),brief,{randomOrder:()=>0,inferFn:recorder(o=>{
  if(o.schemaName==='noa_research_reader'&&++reads===1)return {...readFor(0)};
  if(o.schemaName==='noa_research_writer'&&o.blindMessages[0].content.includes('כתבי מחדש, לא שינוי קוסמטי')){
   rewrites++;
   return {...writer,script:script.replace('מי כיבה פה את האש? אני.', 'סוף סוף אוכל בלי מישהו שיצעק לכבות את הגז.')};
  }
  return successful(o);
 },calls)});
 assert.equal(r.action,'script');
 assert.equal(r.state.creative.mechanism,'direct_rewrite');
 assert.equal(r.state.approved,null);
 assert.equal(rewrites,1);
 assert.equal(reads,2);
 assert.equal(calls.at(-1).schemaName,'noa_research_audit');
});
