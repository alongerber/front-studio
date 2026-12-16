import test from 'node:test';
import assert from 'node:assert/strict';
import {newState} from '../lib/noa-revenue-core.js';
import {runDirectTurn} from '../lib/noa-direct.js';
import {DIRECT_MODEL,DIRECT_PROFILE} from '../lib/noa-prompts/direct.js';
import {infer} from '../lib/noa-revenue-gateway.js';

const qa=()=>({...newState({model:DIRECT_MODEL}),history:[],researchProfile:DIRECT_PROFILE});
const none={kind:'none',quote:'',hypothesis:''};
const answer=(kind,reply,{facts=[],next_step='none',objection=none,sales_move='none',proof_line=''}={})=>({kind,reply,facts,next_step,objection,sales_move,proof_line});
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

test('a known offer and observable detail show work instead of repeating intake',async()=>{
 const s={...qa(),facts:{offer},direct:{questions:1}};
 const idea='לקטוף ולאכול בדרך לסל. סוף סוף משהו שכל המשפחה עושה בלי שמבקשים פעמיים.';
 const calls=[];
 const x=await runDirectTurn(s,detail,{inferFn:runner([answer('question','מי בעיקר מגיע לקטיף?'),answer('idea',idea),yes],calls)});
 assert.equal(calls[0].request.show_work_now,true);
 assert.equal(calls[0].request.questions_left,0);
 assert.deepEqual(calls[0].request.allowed_kinds,['idea','script']);
 assert.equal(calls[1].request.rejected_for,'mode');
 assert.ok(calls[1].request.preview_repair);
 assert.equal(x.reply,idea);
 assert.equal(x.action,'qa_idea');
 assert.equal(x.analysis.mayPay,false);
 assert.equal(x.state.direct.questions,1);
});

test('an explicit DIY writing question accepts a direct answer without forcing a diagnostic question',async()=>{
 const s={...qa(),facts:{offer}};const calls=[];
 const x=await runDirectTurn(s,'יש לי ChatGPT, למה שלא אכתוב לבד?',{inferFn:runner([
  answer('chat','אם חסרות לך רק מילים, תכתוב. אצלי העבודה מתחילה כשהטקסט צריך לצאת מהמסך: אני מגישה, אתה מקבל סרטון ערוך.')
 ],calls)});
 assert.equal(calls[0].request.state_mode,'diy_direct_answer');
 assert.equal(calls[0].request.commercial_move,'none');
 assert.doesNotMatch(x.reply,/\?/u);
 const y=await runDirectTurn(x.state,'לכתוב זה קל, אין לי זמן להצטלם',{inferFn:runner([
  answer('chat','אתה לא צריך לפנות זמן למצלמה. אני מול העדשה. רוצה שאכתוב תסריט בחינם?')
 ])});
 assert.equal(y.state.direct.nextStep,'draft');
 assert.equal(y.analysis.mayPay,false);
});

test('a failed factual check is never replaced by business-specific stock copy; one fresh retry is allowed',async()=>{
 const s={...qa(),facts:{offer}};
 const x=await runDirectTurn(s,'תכתבי תסריט',{inferFn:runner([answer('script',copy),no,answer('script',second),yes])});
 assert.equal(x.reply,second);
 const failed=await runDirectTurn(s,'תכתבי תסריט',{inferFn:runner([answer('script',copy),no,answer('script',second),{...yes,family_safe:false},answer('chat','אפשר לנסות שוב.')])});
 assert.equal(failed.action,'qa_retry_pending');assert.equal(failed.state.direct.draftId,null);assert.equal(failed.state.direct.retryDraft.request,'תכתבי תסריט');
 assert.doesNotMatch(failed.reply,/תות/u);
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
 const blocked=await runDirectTurn(s,'אפשר לשלם',{inferFn:runner(codes)});
 assert.doesNotMatch(blocked.reply,/https|התשלום התקבל/u);assert.equal(blocked.analysis.mayPay,false);assert.equal(blocked.state.direct.approvalId,null);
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

test('same sustained price objection changes the move instead of conceding or repeating',async()=>{
 const s={...qa(),facts:{offer:{value:'עורך דין נזיקין',quote:'עורך דין נזיקין'}}};
 const calls=[];
 const first=await runDirectTurn(s,'יקר',{inferFn:runner([answer('chat','יקר לך ביחס להצעה אחרת, או שעוד לא ברור מה הסרטון ייתן למשרד?',{sales_move:'probe_value'})],calls)});
 assert.equal(first.state.direct.lastSalesMove,'probe_value');
 const proof='את הקבלה מהמיון שמרתם. את מה שקרה לפני, אף אחד עוד לא שאל.';
 const second=await runDirectTurn(first.state,'יקר',{inferFn:runner([
  answer('chat','הבנתי אותך, לא אלחץ.',{sales_move:'show_proof'}),
  answer('chat',proof+' רוצה שאכתוב תסריט בכיוון הזה, בחינם?',{sales_move:'show_proof',proof_line:proof}),yes
 ],calls)});
 assert.equal(second.state.direct.salesTrace.priceTurns,2);
 assert.equal(second.state.direct.lastSalesMove,'show_proof');
 assert.equal(second.state.direct.nextStep,'draft');
 assert.ok(second.reply.includes(proof));
 assert.equal(calls.at(-1).request.regulated,true);
});

test('cheaper competitor calls for scope evidence, not concession; stated scope is not asked for again',async()=>{
 const s={...qa(),facts:{offer:{value:'דירות נופש',quote:'דירות נופש'}}};
 const q='בהצעה הזולה יש גם פרזנטורית ועריכה, או רק תסריט?';
 const first=await runDirectTurn(s,'כדאי? המתחרים יותר זלים',{inferFn:runner([
  answer('chat','אם זה אותו דבר בפחות, הגיוני לבחור בהם.',{sales_move:'probe_scope'}),
  answer('chat',q,{sales_move:'probe_scope'})
 ])});
 assert.equal(first.reply,q);assert.equal(first.state.direct.lastSalesMove,'probe_scope');
 const proof='קבעתם לשבת עד מאוחר, אז למה הדרך הביתה עדיין קובעת מתי הולכים?';
 const calls=[];
 const second=await runDirectTurn(first.state,'הם נותנים רק תסריט, בלי הגשה ובלי עריכה',{inferFn:runner([
  answer('chat',proof+' אפשר לראות תסריט שלם בחינם.',{sales_move:'show_proof',proof_line:proof}),yes
 ],calls)});
 assert.equal(calls[0].request.alternative_scope_already_stated,true);
 assert.equal(second.state.direct.lastSalesMove,'show_proof');
 assert.equal(second.state.direct.nextStep,'draft');
});

test('a combined identity and do-it-yourself objection addresses both and extracts one useful fact',async()=>{
 const s={...qa(),facts:{offer}};
 const good='אני נועה מ־FRONT. לבד אפשר בהחלט. מה אתה מעדיף להשאיר אצלך: את הכתיבה, או גם את ההגשה והעריכה?';
 const calls=[];
 const x=await runDirectTurn(s,'מי את ולמה שלא אעשה לבד?',{inferFn:runner([answer('chat',good,{sales_move:'probe_diy'})],calls)});
 assert.equal(x.reply,good);assert.equal(calls[0].request.identity_is_asked,true);
 assert.equal(calls[0].request.state_mode,'self_production');
 assert.equal(x.state.direct.lastSalesMove,'probe_diy');
});

test('a declared inability to pay overrides the objection play and asks nothing',async()=>{
 const s={...qa(),facts:{offer}};
 const calls=[];
 const x=await runDirectTurn(s,'זה יקר ואני לא יכול לשלם',{inferFn:runner([answer('chat','הסרטון עולה 590 ₪. אם זה לא בתקציב, נעצור כאן.')],calls)});
 assert.equal(calls[0].request.state_mode,'budget_limit');assert.equal(x.state.direct.nextStep,null);
});

test('the proof and closing may be separate fresh model fields, then sent together',async()=>{
 const s={...qa(),facts:{offer:{value:'נזיקין',quote:'נזיקין'}},direct:{salesTrace:{priceTurns:1}}};
 const proof='הטופס מבקש לתאר את התאונה בשורה אחת. הבעיה היא שכל מה שקרה אחריה לא נכנס לשורה.';
 const closing='רוצה שנפתח את זה לתסריט בחינם?';
 const x=await runDirectTurn(s,'יקר',{inferFn:runner([answer('chat',closing,{sales_move:'show_proof',proof_line:proof}),yes])});
 assert.equal(x.reply,proof+'\n'+closing);
 assert.equal(x.state.direct.nextStep,'draft');
});

test('a failed earlier campaign triggers an actual funnel question, then grounded proof using the answer',async()=>{
 const s={...qa(),facts:{offer:{value:'ניקוי ספות',quote:'ניקוי ספות'}}};
 const xs=[];
 const first=await runDirectTurn(s,'שרפתי כסף על פרסום ולא יצא כלום',{inferFn:runner([
  answer('chat','מעט אנשים ראו את הפרסום, או שראו ולא שלחו פניות?',{sales_move:'probe_trust'})
 ],xs)});
 assert.equal(xs[0].request.state_mode,'trust_objection');
 const second=await runDirectTurn(first.state,'היו צפיות אבל לא היו פניות',{inferFn:runner([
  answer('chat','רוצה שאבנה מזה תסריט בחינם?',{sales_move:'show_proof',proof_line:'את הכתם כבר צילמתם כדי להראות לחברים. עכשיו תצלמו אותו כדי להיפטר ממנו.'}),yes
 ],xs)});
 assert.equal(second.state.direct.lastSalesMove,'show_proof');assert.equal(second.state.direct.nextStep,'draft');
 assert.equal(xs[1].request.current_user_message,'היו צפיות אבל לא היו פניות');
});

test('a colloquial request for a full playful script takes priority over the preceding cost question',async()=>{
 const state={...qa(),facts:{offer:{value:'קיסמים',quote:'קיסמים'}},history:[
  {role:'user',content:'אני מוכר קיסמים'},
  {role:'assistant',content:'אצל המתחרים יש סרטון ערוך עם מגישה, או רק חלק מהעבודה?'},
  {role:'user',content:'כמה עולה לך להפיק את זה?'},
  {role:'assistant',content:'590 ₪ זה המחיר ללקוח, לא עלות הייצור.'}
 ]};
 const copy='הוא חייך אליי ואני התקרבתי. לא כי יש לי חולשה לגברים עם ביטחון, אלא כי היה לו משהו בין השיניים. דווקא על השן הקדמית. בפעם הבאה אל תחכו שמישהו יתקרב מספיק כדי לראות. קחו קיסם, ואז תחליטו אם אתם רוצים שמישהו יתקרב. לפרטים על קיסמים, מוזמנים לפנות.';
 const calls=[];
 const x=await runDirectTurn(state,'תרשמי לי תסריט סופר פלרטטני ושובב',{inferFn:runner([answer('script',copy),yes],calls)});
 assert.equal(x.action,'qa_candidate');
 assert.equal(x.state.facts.tone.value,'סופר פלרטטני ושובב');
 assert.equal(calls[0].request.state_mode,'write_draft');
 assert.equal(calls[0].request.requested_script_tone,'סופר פלרטטני ושובב');
 assert.deepEqual(calls[0].request.allowed_kinds,['script']);
});

test('a direct script request mentioning a competitor remains a script request and a failed fact audit gets precise repair',async()=>{
 const state={...qa(),facts:{offer}};
 const calls=[];
 const x=await runDirectTurn(state,'תרשמי לי עכשיו בבקשה תסריט שובב בלי להשמיץ את המתחרים',{inferFn:runner([answer('script',copy),no,answer('script',second),yes],calls)});
 assert.equal(x.action,'qa_candidate');assert.equal(calls[0].request.state_mode,'write_draft');
 assert.equal(calls[2].request.rejected_for,'creative_facts');assert.match(calls[2].request.repair_direction,/היפותטי/);
});

test('requesting an unknown business script asks only what the business is',async()=>{
 const calls=[];
 const x=await runDirectTurn(qa(),'תרשמי לי תסריט שובב',{inferFn:runner([answer('question','מה העסק שלך מוכר?')],calls)});
 assert.equal(x.action,'none');assert.equal(x.state.direct.kind,'question');
 assert.equal(x.state.facts.tone.value,'שובב');
 assert.equal(calls.length,0);assert.equal(x.reply,'מה העסק שלך מוכר?');
});

test('internal production cost is distinct from the customer price and never changes order state',async()=>{
 const calls=[];
 const x=await runDirectTurn({...qa(),facts:{offer}},'כמה עולה לך להפיק את זה?',{inferFn:runner([answer('chat','אין לי נתון על עלות הייצור שלנו. המחיר לסרטון ללקוח הוא 590 ₪.')],calls)});
 assert.equal(calls[0].request.state_mode,'internal_production_cost');assert.equal(calls[0].request.answer_price,false);
 assert.equal(x.analysis.mayPay,false);
});

test('a price objection retries service language without changing the objection move',async()=>{
 const calls=[];
 const s={...qa(),facts:{offer:{value:'מאפייה',quote:'מאפייה'}}};
 const x=await runDirectTurn(s,'יקר',{inferFn:runner([
  answer('chat','תודה על פנייתך. לצורך מתן מענה, האם המחיר גבוה מהתקציב שתכננת?',{sales_move:'probe_value'}),
  answer('chat','יקר מול הצעה אחרת, או שעוד לא ברור מה הסרטון יעשה למאפייה?',{sales_move:'probe_value'})
 ],calls)});
 assert.equal(calls[0].request.commercial_move,'probe_value');
 assert.equal(calls[1].request.commercial_move,'probe_value');
 assert.equal(calls[1].request.rejected_for,'voice_register');
 assert.equal(x.state.direct.lastSalesMove,'probe_value');
 assert.match(x.reply,/מאפייה/);
 assert.equal(x.analysis.mayPay,false);
});

test('confidence does not justify humiliating the lead or changing the next sales step',async()=>{
 const calls=[];
 const s={...qa(),facts:{offer:{value:'מאפייה',quote:'מאפייה'}}};
 const x=await runDirectTurn(s,'אצל המתחרים זה זול יותר',{inferFn:runner([
  answer('chat','רק פראייר קונה על עיוור. אצלם זה כולל תסריט והגשה?',{sales_move:'probe_scope'}),
  answer('chat','בוא נשווה סרטון לסרטון. אצלם כלולים גם תסריט, הגשה ועריכה?',{sales_move:'probe_scope'})
 ],calls)});
 assert.equal(calls[1].request.rejected_for,'voice_register');
 assert.match(x.reply,/תסריט, הגשה ועריכה/);
 assert.equal(x.state.direct.lastSalesMove,'probe_scope');
});

test('objection and clear stop have different voice beats but deterministic commercial moves',async()=>{
 const state={...qa(),facts:{offer:{value:'מאפייה',quote:'מאפייה'}}};
 const a=[],b=[];
 const x=await runDirectTurn(state,'יקר',{inferFn:runner([answer('chat','יקר מול הצעה אחרת, או שעוד לא ברור מה הסרטון יעשה למאפייה?',{sales_move:'probe_value'})],a)});
 const y=await runDirectTurn(x.state,'לא תודה',{inferFn:runner([answer('chat','הכול טוב, בהצלחה עם המאפייה.')],b)});
 assert.match(a[0].request.voice_beat,/פער בין טקסט לבין סרטון ערוך/);
 assert.match(b[0].request.voice_beat,/לא להצמיד בדיחה/);
 assert.notEqual(a[0].request.voice_beat,b[0].request.voice_beat);
 assert.equal(y.state.stage,'closed');
 assert.equal(y.state.direct.nextStep,null);
});

const chair={value:'כיסאות גלגלים',quote:'כיסאות גלגלים'};
const chairDraft='יש מקומות שבהם אומרים שהכול נגיש, ואז צריך למצוא את מי שמחזיק את המפתח. זאת לא סצנה לסרט. זאת רק עוד יציאה מהבית. אם אתם בוחרים כיסא גלגלים, בואו נדבר על היום שלכם, לא על הסיסמה של המקום הבא. על מה שחשוב לכם לשאול לפני הבחירה. לפרטים על כיסאות הגלגלים, דברו איתנו.';

test('the screenshot sequence preserves competitor parity and yes delivers the invited draft, not a charge',async()=>{
 const s={...qa(),facts:{offer:chair},history:[
  {role:'user',content:'אני מוכר כיסאות גלגלים'},
  {role:'user',content:'אצל המתחרים פחות'},
  {role:'assistant',content:'במחיר הזה מקבלים סרטון מלא או רק עריכה?'}
 ],direct:{lastSalesMove:'probe_scope',salesTrace:{askedScope:true}}};
 const a=[],b=[],c=[];
 const show1='בסרטים תמיד יש מישהו דרמטי שאומר שהדרך פתוחה. במציאות קודם בודקים מי נעל את הדלת.';
 const full=await runDirectTurn(s,'סרטון מלא',{inferFn:runner([
  answer('chat','נמשיך לתסריט מלא בחינם?',{sales_move:'show_proof',proof_line:show1}),yes
 ],a)});
 assert.equal(a[0].request.state_mode,'comparison_parity');
 assert.equal(a[1].request.accessibility,true);
 const show2='כתוב על הדלת ״נגישה״. עכשיו רק צריך למצוא את האיש עם המפתח.';
 const same=await runDirectTurn(full.state,'גם אצלם',{inferFn:runner([
  answer('chat','רוצה שאכתוב לך תסריט מלא לכיסאות בחינם?',{sales_move:'show_proof',proof_line:show2}),yes
 ],b)});
 assert.equal(b[0].request.state_mode,'comparison_parity');
 assert.match(same.reply,/המפתח/);
 assert.equal(same.state.direct.nextStep,'draft');
 const x=await runDirectTurn(same.state,'כן',{inferFn:runner([answer('script',chairDraft),yes],c)});
 assert.equal(c[0].request.state_mode,'write_draft');
 assert.equal(x.action,'qa_candidate');
 assert.ok(x.state.direct.draftId);
 assert.equal(x.state.direct.approvalId,null);
 assert.equal(x.analysis.mayPay,false);
});

test('a visible previous invitation repairs stale state for an existing browser session',async()=>{
 const s={...qa(),facts:{offer:chair},history:[
  {role:'user',content:'גם אצלם'},
  {role:'assistant',content:'אז יש לך דרך להשוות גם את הכתיבה, לא רק את המחיר. רוצה שאכתוב לך תסריט לכיסא הגלגלים ותראה מה יותר מדבר אליך?'}
 ],direct:{nextStep:null,salesTrace:{askedScope:true}}};
 const calls=[];
 const x=await runDirectTurn(s,'כן',{inferFn:runner([answer('script',chairDraft),yes],calls)});
 assert.equal(calls[0].request.state_mode,'write_draft');
 assert.equal(x.action,'qa_candidate');
 assert.equal(x.state.direct.approvalId,null);
});

test('metadata persists a visible full-script offer even when the model reports no next step',async()=>{
 const s={...qa(),facts:{offer:chair}};
 const x=await runDirectTurn(s,'מה ההבדל ביניכם?',{inferFn:runner([
  answer('chat','אצלי אפשר לקרוא לפני ששוקלים לשלם. רוצה שאכתוב לך תסריט לכיסא הגלגלים בחינם?')
 ])});
 assert.equal(x.state.direct.nextStep,'draft');
});

test('yes to a comparison question is not an invitation to draft or to approve',async()=>{
 const s={...qa(),facts:{offer:chair},history:[
  {role:'assistant',content:'במחיר הזה מקבלים תסריט והגשה?'}
 ],direct:{nextStep:null,salesTrace:{askedScope:true},lastSalesMove:'probe_scope'}};
 const calls=[];
 const x=await runDirectTurn(s,'כן',{inferFn:runner([
  answer('chat','על הנייר יש חבילה מלאה. רוצה שאכתוב לך תסריט בחינם כדי לראות את הכיוון?')
 ],calls)});
 assert.notEqual(calls[0].request.state_mode,'write_draft');
 assert.equal(x.action,'none');
 assert.equal(x.state.direct.approvalId,null);
});

test('an intervening informational question does not turn a bare yes into approval or erase a referenced pending draft',async()=>{
 const s={...qa(),facts:{offer:chair}};
 const suggested=await runDirectTurn(s,'מה אתם מציעים?',{inferFn:runner([
  answer('chat','אני כותבת ומגישה. רוצה שאכתוב לך תסריט בחינם?')
 ])});
 assert.equal(suggested.state.direct.draftOffer.topic,chair.value);
 const question=await runDirectTurn(suggested.state,'מי תופיע בסרטון?',{inferFn:runner([
  answer('chat','אני מופיעה. אתה לא צריך להצטלם.')
 ])});
 assert.equal(question.state.direct.nextStep,null);
 assert.equal(question.state.direct.draftOffer.topic,chair.value);
 const x=await runDirectTurn(question.state,'כן, לתסריט',{inferFn:runner([answer('script',chairDraft),yes])});
 assert.equal(x.action,'qa_candidate');
 assert.equal(x.state.direct.approvalId,null);
 assert.equal(x.state.direct.draftOffer,null);
});

test('the villa transcript recovers from both a missing-response nudge and an explicit request without carrying over competitor prices',async()=>{
 const offer={value:'וילה למסיבות רווקים',quote:'וילה למסיבות רווקים'};
 const proof='שלחתם לקבוצה תמונה של הווילה למסיבת הרווקים, ופתאום לכולם מסתדר התאריך.';
 const price='רגע, למה ככ יקר? מתחרים שלכם מציעים סרטון ערוך מלא ותסריט חינם ב 400 שקל';
 const s={...qa(),facts:{offer,differentiator:{value:'נראית טוב',quote:'נראית טוב'}}};
 const sale=await runDirectTurn(s,price,{inferFn:runner([
  {...answer('chat','גם ב־400 שקל לא צריך להתפשר. רוצה תסריט מלא בחינם?',{sales_move:'show_proof',proof_line:proof}),
   price_explanation:'400 שקל לסרטון. למה לשלם יותר?'},yes
 ])});
 assert.equal(sale.state.direct.nextStep,'draft');
 assert.match(sale.reply,/^590 ₪/u);assert.doesNotMatch(sale.reply,/400/u);
 const copy='שלחת תמונה אחת של הווילה ופתאום כולם חופשיים. אפילו ההוא שבשביל לקבוע איתו בירה צריך לשלוח זימון ליומן. את החתן תשאירו מחוץ לקבוצה. לפרטים על הווילה למסיבות רווקים, דברו איתנו.';
 for(const request of ['לא ענית לי','תכתבי לי תסריט מלא']){
  const calls=[];
  const x=await runDirectTurn(sale.state,request,{inferFn:runner([answer('script',copy),yes],calls)});
  assert.deepEqual(calls[0].request.allowed_kinds,['script']);
  assert.equal(calls[0].request.opening_already_shown,proof);
  assert.doesNotMatch(JSON.stringify(calls[0].request),/400/u);
  assert.deepEqual(calls[1].request.source_user,['וילה למסיבות רווקים','נראית טוב']);
  assert.equal(x.reply,copy);
  assert.equal(x.action,'qa_candidate');
  assert.equal(x.state.direct.approvalId,null);
  assert.equal(x.analysis.mayPay,false);
  assert.equal(x.state.direct.draftOffer,null);
 }
});

test('a compact invitation still works when the creative proof itself asks a rhetorical question',async()=>{
 const s={...qa(),facts:{offer:{value:'חוגי שוקולד לילדים',quote:'חוגי שוקולד לילדים'}}};
 const proof='בחוג שוקולד מי אמר שצריך להחביא את הקערה מהילדים? בסוף ההורה מוצא אותה אצלו.';
 const x=await runDirectTurn(s,'המתחרה הציע סרטון ערוך מלא ב־420 ש״ח, למה אצלכם יותר יקר?',{inferFn:runner([
  {...answer('chat','רוצה שאכתוב לך את המשך התסריט בחינם בשביל להשוות ממש בקלות בין שתי ההצעות שעמדו בפניך היום?',{sales_move:'show_proof',proof_line:proof}),
   price_explanation:'590 ₪ על סרטון ערוך בהגשה שלי. אם שתי ההצעות דומות, הכיוון עצמו הוא מה שיהיה לך ביד כדי לראות את ההבדל.'},yes
 ])});
 assert.match(x.reply,/^590 ₪/u);assert.doesNotMatch(x.reply,/420/u);assert.match(x.reply,/להמשיך לתסריט מלא בחינם\?$/u);
 assert.equal(x.state.direct.nextStep,'draft');assert.equal(x.state.direct.openingProof,proof);assert.equal(x.state.direct.approvalId,null);
});

test('a missing-response nudge never starts an unsolicited draft when nothing was pending',async()=>{
 const s={...qa(),facts:{offer:chair},history:[{role:'assistant',content:'מי משתמש בכיסא בדרך כלל?'}]};
 const calls=[];
 const x=await runDirectTurn(s,'לא ענית לי',{inferFn:runner([answer('chat','פספסתי. מה נשאר פתוח?')],calls)});
 assert.equal(x.action,'none');
 assert.notEqual(calls[0].request.state_mode,'write_draft');
});

test('a curious visitor gets a labelled sample without creating a lead or triggering approval',async()=>{
 const calls=[];
 const sample='הוא אמר שנכניס הביתה דג אחד. ״אחד״, מתברר, מתייחס לאקווריום. עד הערב כבר היה לנו אקווריום עם יותר דיירים מאשר בבניין. זה מה שקורה כשמתחילים להסתכל על דגי נוי.';
 const steps=[{reply:'ביום טוב אני מצליחה לא להגיד ״בשמחה״. זה יום טוב.'},{reply:'את החיים האישיים אני משאירה מחוץ לפריים.'},
  answer('chat','אני נועה מ־FRONT. כותבת ומגישה סרטונים שבעלי עסקים לא צריכים להגיש בעצמם.'),
  {reply:'אין כאן סרטון להראות לך. רוצה שאכתוב דוגמה קצרה?'},{reply:'איזה תחום להדגים?'},{first:'רק כותרת',second:sample,preferred:'second'}];
 let s=qa(),x;
 for(const input of ['מה שלומך?','בסדר. רווקה?','רק רוצה לדעת מי את','תראי לי סרטון דוגמא','כן אחי','דגי נןי']){
  x=await runDirectTurn(s,input,{inferFn:runner(steps,calls)});s=x.state;
 }
 assert.equal(steps.length,0);
 assert.deepEqual(calls.map(c=>c.name),['noa_visitor_reply','noa_visitor_reply','noa_direct_turn','noa_visitor_reply','noa_visitor_reply','noa_sample_copy']);
 assert.equal(calls[5].request.topic,'דגי נןי');
 assert.equal(x.reply,sample);assert.equal(x.action,'qa_sample');
 assert.deepEqual(s.facts,{});assert.equal(s.direct.nextStep,null);
 assert.equal(s.direct.draftId,null);assert.equal(s.direct.approvalId,null);assert.equal(x.analysis.mayPay,false);
});

test('temporary sample failure keeps the topic and never starts a commercial draft',async()=>{
 const s={...qa(),direct:{demo:{phase:'topic'}}};
 const x=await runDirectTurn(s,'דגי נוי',{inferFn:runner([{first:'בקרו עכשיו באתר https://example.test',second:'',preferred:'first'}])});
 assert.equal(x.action,'none');assert.match(x.reply,/התחום שמור/);
 assert.equal(x.state.direct.demo.topic,'דגי נוי');assert.deepEqual(x.state.facts,{});
 const sample='איש אחד עמד מול האקווריום וביקש את הדג הכי שקט בחנות. המוכרת הסתכלה עליו רגע. אלה דגי נוי, היא אמרה. אם אתה מחפש אחד שמקשיב, זאת כבר מחלקה אחרת.';
 const y=await runDirectTurn(x.state,'נסי שוב',{inferFn:runner([{first:sample,second:'',preferred:'first'}])});
 assert.equal(y.action,'qa_sample');assert.equal(y.state.direct.draftId,null);
});

test('a clear first-person offer during a demo moves to the seller track',async()=>{
 const s={...qa(),direct:{demo:{phase:'topic'}}};const calls=[];
 const x=await runDirectTurn(s,'אני מוכר דגי נוי',{inferFn:runner([answer('question','בא אליך מי שמקים אקווריום ראשון או גם מי שכבר מגדל דגים?')],calls)});
 assert.equal(calls[0].name,'noa_direct_turn');assert.equal(x.state.facts.offer.value,'דגי נוי');assert.equal(x.state.direct.demo,undefined);
});

test('a second written angle can rescue the same model turn; the rejected angle is never shown',async()=>{
 const calls=[];const invalid='150 ₪ לקערה, ויש עוד קערה במתנה. זאת עסקה שאין מה לחשוב עליה. תפסיקו לחשוב ובואו לקנות כבר עכשיו באינטרנט.';
 const s={...qa(),facts:{offer}};
 const x=await runDirectTurn(s,'תכתבי תסריט מלא',{inferFn:runner([{...answer('script',invalid),alternate:second},yes],calls)});
 assert.equal(x.reply,second);assert.equal(x.action,'qa_candidate');assert.deepEqual(calls.map(x=>x.name),['noa_direct_turn','noa_direct_facts']);
});

test('paired drafts are reviewed in a separate call and only the accepted text is delivered',async()=>{
 const calls=[];
 const x=await runDirectTurn({...qa(),facts:{offer}},'תכתבי תסריט מלא',{inferFn:runner([
  {...answer('script',copy),alternate:second},{a:yes,b:yes,preferred:'b'}
 ],calls)});
 assert.equal(x.reply,second);assert.deepEqual(calls.map(x=>x.name),['noa_direct_turn','noa_direct_draft_review']);
 assert.equal(calls[1].request.a,copy);assert.equal(calls[1].request.b,second);assert.equal(x.state.direct.approvalId,null);
});

test('a generation failure preserves the exact brief; checkout cannot bypass a pending rewrite',async()=>{
 const x=await draft();
 const approved=await runDirectTurn(x.state,'מאשר את התסריט',{inferFn:runner([answer('chat','הטיוטה אושרה לבדיקה. 590 ₪ לסרטון, ואין כאן חיוב.')])});
 const failed=await runDirectTurn(approved.state,'תכתבי מחדש, יותר שובב',{inferFn:async()=>{throw new DOMException('time','TimeoutError');}});
 assert.equal(failed.action,'qa_retry_pending');assert.equal(failed.state.direct.approvalId,null);
 assert.equal(failed.state.direct.retryDraft.request,'תכתבי מחדש, יותר שובב');assert.equal(failed.state.direct.retryDraft.revision,true);
 const checkout=await runDirectTurn(failed.state,'מאשר את התסריט',{inferFn:runner([answer('chat','עוד אין טיוטה חדשה לאשר. אפשר להמשיך כשאצליח לכתוב אותה.')])});
 assert.equal(checkout.state.direct.approvalId,null);assert.ok(checkout.state.direct.retryDraft);
 const calls=[];
 const retry=await runDirectTurn(checkout.state,'נסי שוב',{inferFn:runner([answer('script',second),yes],calls)});
 assert.equal(calls[0].request.state_mode,'rewrite_draft');assert.equal(calls[0].request.current_user_message,'תכתבי מחדש, יותר שובב');
 assert.equal(retry.state.direct.retryDraft,undefined);assert.equal(retry.state.direct.approvalId,null);assert.equal(retry.action,'qa_candidate');
});

test('opt-out remains closed with a bad or unreachable model',async()=>{
 const first=await draft();
 for(const opt of ['תורידי אותי','אל תשלחי לי יותר הודעות','תסירי אותי מהרשימה','לא מעוניינת']){
  const out=await runDirectTurn(first.state,opt,{inferFn:async()=>{throw new Error('model_unavailable');}});
  assert.equal(out.state.stage,'closed');assert.equal(out.state.direct.blockedFollowup,true);assert.equal(out.state.direct.nextStep,null);
 }
});

test('brief correction invalidates prior draft identifiers and isolates the new offer',async()=>{
 const first=await draft();const calls=[];
 const x=await runDirectTurn(first.state,'תיקון: העסק שלי הוא צביעת שערים',{inferFn:runner([answer('chat','קלטתי, עכשיו מדובר בצביעת שערים.')],calls)});
 assert.equal(x.state.facts.offer.value,'צביעת שערים');assert.equal(x.state.direct.draftId,null);assert.equal(x.state.direct.approvalId,null);
 assert.deepEqual(calls[0].request.history,[]);assert.equal(calls[0].request.state_mode,'brief_changed');
});

test('a visitor greeting or thanks has no sales question, even if the model offers one',async()=>{
 for(const msg of ['מה נשמע?','טוב תודה','סבבה, תודה']){
  const calls=[];
  const x=await runDirectTurn(qa(),msg,{inferFn:runner([{reply:'מה העסק שלך?'}],calls)});
  assert.equal(calls[0].name,'noa_visitor_reply');assert.doesNotMatch(x.reply,/\?/u);
  assert.deepEqual(x.state.facts,{});assert.equal(x.state.direct.draftId,null);
 }
});

test('an embedded demo request after an unknown brief does not turn its example into a lead',async()=>{
 const start=await runDirectTurn(qa(),'תכתבי לי תסריט נועז',{inferFn:async()=>{throw new Error('must not ask the model for this control turn');}});
 assert.equal(start.reply,'מה העסק שלך מוכר?');assert.equal(start.state.facts.tone.value,'נועז');
 const pastry='הבצק תופח, אני תולה פתק שכתוב עליו לא לגעת ומתרחקת. חוזרת כעבור רגע. הפתק עוד שם. העוגה לא מחכה לתור גם כשעוד אין מי שישים אותה על צלחת.';
 const x=await runDirectTurn(start.state,'לידיעתך זה רק לצורך דוגמה, תדגימי על עוגות שמרים',{inferFn:runner([{first:pastry,second:'',preferred:'first'}])});
 assert.equal(x.action,'qa_sample');assert.equal(x.state.facts.offer,undefined);assert.equal(x.state.direct.draftId,null);
});

test('price at the end of a non-approval answers the price and keeps the same draft',async()=>{
 const first=await draft();const calls=[];
 const x=await runDirectTurn(first.state,'נראה טוב. עוד לא מאשר. מה המחיר?',{inferFn:runner([answer('chat','590 ₪ לסרטון הערוך. הטיוטה עדיין לא אושרה.')],calls)});
 assert.equal(calls[0].request.answer_price,true);assert.equal(x.state.direct.approvalId,null);assert.equal(x.state.direct.draftId,first.state.direct.draftId);
});

test('hard budget and explicit price remain truthful and non-pushy if the model fails',async()=>{
 const s={...qa(),facts:{offer}};
 const inferFn=async()=>{throw Error('model_unavailable');};
 const stop=await runDirectTurn(s,'מקסימום 400',{inferFn});
 assert.match(stop.reply,/590 ₪/u);assert.doesNotMatch(stop.reply,/400|\?/u);assert.equal(stop.state.direct.blockedFollowup,true);
 assert.match((await runDirectTurn(s,'מה המחיר?',{inferFn})).reply,/590 ₪/u);
});

test('changing the offer with an explicit new-writing request uses only the new brief',async()=>{
 const start=await draft();const calls=[];
 const x=await runDirectTurn(start.state,'בעצם שיניתי כיוון, אני כבר לא מוכר קטיף תותים אלא סבונים טבעיים. תכין לי תסריט חדש',{
  inferFn:runner([answer('script','החלטתי להפסיק לקנות סבון רק כי הוא נראה טוב על המדף. לקחתי אחד, שמתי ליד הכיור והודעתי שהוא לשימוש. אורח ראשון מגיע, נוגע בו ושואל איפה הסבון. לפרטים על הסבונים הטבעיים, דברו איתנו.'),yes],calls)
 });
 assert.equal(calls[0].request.known_facts.offer.value,'סבונים טבעיים');assert.equal(calls[0].request.draft_to_revise,undefined);
 assert.equal(x.action,'qa_candidate');assert.notEqual(x.state.direct.draftId,start.state.direct.draftId);assert.equal(x.state.direct.approvalId,null);
});

test('an invisible draft hint does not suppress a useful answer or make yes authoritative',async()=>{
 const s={...qa(),facts:{offer}};
 const x=await runDirectTurn(s,'יש לי ChatGPT, למה שלא אכתוב לבד?',{inferFn:runner([answer('chat','אם חסר רק טקסט, אפשר לבד. אני מגישה ואתה מקבל סרטון ערוך בלי להצטלם.',{next_step:'draft'})])});
 assert.match(x.reply,/בלי להצטלם/u);assert.equal(x.state.direct.nextStep,null);assert.equal(x.state.direct.draftId,null);assert.equal(x.state.direct.approvalId,null);
});

test('a temporary unavailable model gets one bounded retry without a duplicated transcript turn',async()=>{
 const s={...qa(),facts:{offer}};
 let attempts=0;let reserves=0;
 const repaired=await runDirectTurn(s,'יש לי ChatGPT, למה שלא אכתוב לבד?',{beforeCall:()=>reserves++,inferFn:async()=>{
  if(++attempts===1)throw Error('model_unavailable');
  return {response:answer('chat','אם צריך רק טקסט אפשר לבד. אני מגישה, ואתה מקבל סרטון ערוך בלי להצטלם.'),usage:null};
 }});
 assert.equal(attempts,2);assert.equal(reserves,2);
 assert.equal(repaired.state.history.filter(x=>x.role==='user').length,1);assert.match(repaired.reply,/מצטלמ|להצטלם/u);
});

test('offer correction commits safely even during a model outage',async()=>{
 const old=await draft();
 const x=await runDirectTurn(old.state,'תיקון, העסק שלי הוא תיקון שעונים',{inferFn:async()=>{throw Error('model_unavailable');}});
 assert.equal(x.state.facts.offer.value,'תיקון שעונים');assert.equal(x.state.direct.draftId,null);assert.equal(x.state.direct.approvalId,null);
 assert.match(x.reply,/תיקון שעונים/u);
});
