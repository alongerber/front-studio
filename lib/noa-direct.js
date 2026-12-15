/* Preview-only. Creative and sales live in the same response, without commerce side effects. */
import {mergeObservations,responseSchema,shortChat,spokenOnly,turn,view} from './noa-revenue-core.js';
import {infer} from './noa-revenue-gateway.js';
import {DIRECT_PROFILE,DIRECT_MODEL,DIRECT_VERSION,DIRECT_PROMPT,FACT_AUDIT} from './noa-prompts/direct.js';

const schema=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const TURN=schema({kind:{type:'string',enum:['chat','question','idea','script']},reply:{type:'string'},
 facts:responseSchema.properties.facts,objection:responseSchema.properties.objection});
const AUDIT=schema({faithful:{type:'boolean'},family_safe:{type:'boolean'},cta_matches:{type:'boolean'}});
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim();
const words=s=>s.trim().split(/\s+/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
const url=/https?:\/\/|www\.|wa\.me|paypal\.com|(?:[\w-]+\.)+(?:com|net|org|il)\b/iu;
const payClaim=/(?:התשלום|החיוב) (?:התקבל|בוצע|אושר|נקלט)|(?:קיבלתי|אישרתי) את התשלום|שילמת בהצלחה/u;
const checkout=/^(?:(?:אני )?(?:מאשר(?:ת)?|אישרתי)(?: את התסריט)?|(?:שלחי|תשלחי|אפשר|תני) (?:לי )?(?:את )?ה?(?:לינק|קישור)(?: לתשלום)?|איך משלמים|אפשר לשלם)$/u;
const noAnswer=/^(?:אני )?(?:לא יודע(?:ת)?|אין לי מושג|אין לי רעיון|לא בטוח(?:ה)?|תעשי מה שנראה לך)(?: |$)/u;
const blankTransition=/^(?:זה מספיק(?: כדי| לי| לך)|יש מספיק|הפרטים נשמרו|יש לי מספיק|אני חושבת|תני לי רגע|כיוון טוב|אפשר כבר לכתוב|סגרתי:? זה מה)/u;
const genericQuestion=/מה אתם עושים בפועל בשביל הלקוח|מה העסק שלך עושה|למי בדיוק מיועד השירות|מה מייחד את העסק|מה תרצה שהצופה יעשה|מי קהל היעד/u;
const asksFull=/\b(?:script)\b|(?:תכתבי|כתבי|תכיני|שלחי|תני|רוצה) (?:לי |את |לקבל )?(?:ה?תסריט|פרסומת מלאה)/iu;
const wantsPitch=/תני לי פרטים|שתתני לי פרטים|תני(?: לי)? (?:כיוון|רעיון|פתיח)|תגידי משהו|מה היית אומרת|איך זה יישמע/u;
const buyingCap=/^(?:יש לי (?:רק |מקסימום )?|התקציב שלי (?:הוא |זה )?|מקסימום |רק )?(\d{2,5})(?: (?:₪|שקל(?:ים)?))?(?: גג| מקסימום)?(?= |$)/u;
const ownAI=/chatgpt|צ אט ג י פי טי|צאט גיפיטי/iu;
const cameraConcern=/לא מוצא(?:ת)? (?:שעה|זמן) להצטלם|אין לי זמן להצטלם|לא (?:רוצה|יכול(?:ה)?) להצטלם|אין לי איך לצלם/u;
const explicitTrade=/^(?:(?:יש (?:לי|לנו) עסק ל)|(?:אני (?:מוכר(?:ת)?|מספק(?:ת)?|מציע(?:ה)?|עושה)\s+))([^.!?;,\n]{4,64})(?=[.!?;,\n]|$)/u;
const groundedOffer=input=>{
 const m=explicitTrade.exec(input),value=m?.[1]?.trim();
 return value&&words(value)<=11&&!/https?:|אבל |אולי |לא |את זה/u.test(value)?{field:'offer',value,quote:m[0].trim()}:null;
};
const priceDoubt=/יקר|מחיר גבוה|לא שווה/u;
const spentBefore=/שרפתי כסף|הפרסום לא עבד|לא הביא (?:פניות|לקוחות)|נכוויתי מפרסום|הוציאו ממני כסף על פרסום/u;
const salesOnly=/^(?:כמה (?:זה |הסרטון )?עולה|מה המחיר|זה יקר|יקר|יש לי רק \d+|יש לי (?:chatgpt|צ אט ג י פי טי)|יש (?:לי )?אפשרות לשלם|איך (?:משלמים|את עובדת))/iu;
const familyOffer=/ילד|לגיל הרך|למשפחות|משפחתי|משפחתית|משפחות|קטינים/u;
const savedRoute=(state,input,kind,reply,{facts=[],objection=null,reason=null,ctaDefault=false}={})=>{
 const creative=['idea','script'].includes(kind);
 const short=creative?'שלחתי נוסח לבדיקה.':reply;
 const out=turn(state,input,{intent:kind==='question'?'ask':'reply',reply:short,script:'',facts,...(objection?{objection}:{})});
 if(creative)out.state.history.at(-1).content=reply;
 const prev=state.direct||{};
 out.state.direct={...prev,questions:(prev.questions||0)+(kind==='question'?1:0),
   declinedBrief:prev.declinedBrief===true||noAnswer.test(normalize(input)),
   delivered:kind==='script'||prev.delivered===true,kind,reason,ctaDefault,promptVersion:DIRECT_VERSION};
 out.reply=reply;
 out.action=creative?(kind==='script'?'qa_candidate':'qa_idea'):'none';
 out.analysis=view(out.state);
 return out;
};
function validFactualQuote(input,f){
 return typeof f?.quote==='string'&&f.quote.trim().length>=2&&input.includes(f.quote)&&typeof f.value==='string'&&f.quote.includes(f.value.trim())&&f.value.trim().length>0;
}
export async function runDirectTurn(state,input,{inferFn=infer,beforeCall=()=>{},onUsage=()=>{}}={}){
 if(state.model!==DIRECT_MODEL||state.researchProfile!==DIRECT_PROFILE||state.stage!=='brief')throw Error('invalid_transition');
 const t=normalize(input);
 if(checkout.test(t))return savedRoute(state,input,'chat',state.direct?.delivered
  ?'ראיתי. זאת סביבת בדיקה; לא נפתח כאן קישור או חיוב.'
  :'עוד אין תסריט לאשר. קודם תראה מה כתבתי, ורק אז מחליטים. כאן אין חיוב.');
 const cap=buyingCap.exec(t);
 if(cap&&Number(cap[1])>=1&&Number(cap[1])<590&&!/לקוחות שלי|הם משלמים|אצלי עולה|לוקח(?:ת)? ב/u.test(t)
  &&(/^(?:יש לי |התקציב שלי |מקסימום |רק )/u.test(t)||/ גג(?: |$)| מקסימום(?: |$)/u.test(t)))
   return savedRoute(state,input,'chat','590 ₪ הוא המחיר הקבוע. אם זה מעל התקציב שלך, נעצור כאן.',{
    objection:{kind:'price',quote:input,hypothesis:'נאמרה תקרת תקציב מפורשת.'}});
 const sourceUser=[...state.history.filter(m=>m.role==='user').slice(-12).map(m=>m.content),input];
 const askScript=asksFull.test(input),pitch=wantsPitch.test(t),explicitSales=(!/^(?:הלקוחות|לקוחות|הם) /u.test(t)&&(salesOnly.test(t)||ownAI.test(t)&&cameraConcern.test(t)||priceDoubt.test(t)&&spentBefore.test(t)))&&!askScript;
 const rawQuestionBudget=Math.max(0,2-(state.direct?.questions||0));
 const questionBudget=(pitch||askScript||state.direct?.declinedBrief||noAnswer.test(t))?0:rawQuestionBudget;
 const call=async(name,requestSchema,system,data,timeoutMs,maxTokens)=>{
  beforeCall();
  const r=await inferFn(state,input,'',fetch,null,{schema:requestSchema,schemaName:name,blindMessages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}],reasoning:'low',timeoutMs,maxTokens});
  onUsage(r.usage);
  return r.response;
 };
 const out=await call('noa_direct_turn',TURN,DIRECT_PROMPT,{
   questions_left:questionBudget,already_has_draft:state.direct?.delivered===true,known_facts:state.facts,history:state.history.slice(-10),
   current_user_message:input,...(explicitSales?{instruction_for_this_turn:'טפלי במכירה/שאלה, בלי לכתוב תסריט בתור זה.'}:askScript?{instruction_for_this_turn:'הלקוח ביקש תסריט עכשיו; אם השירות ידוע, החזירי תסריט.'}:pitch?{instruction_for_this_turn:'הלקוח מבקש חומר יצירתי עכשיו, לא שאלות ולא חזרה על הבריף.'}:{})
 },22000,2400);
 const facts=Array.isArray(out?.facts)?out.facts.filter(f=>validFactualQuote(input,f)):[];
 const projected=structuredClone(state);mergeObservations(projected,input,{facts});
 if(!projected.facts?.offer){
  const supplied=groundedOffer(input);
  if(supplied){facts.push(supplied);mergeObservations(projected,input,{facts:[supplied]});}
 }
 const hasOffer=!!projected.facts?.offer?.value;
 const objection=out?.objection?.kind!=='none'&&typeof out?.objection?.quote==='string'&&input.includes(out.objection.quote)&&out.objection.quote.trim().length>=2?out.objection:null;
 const reply=typeof out?.reply==='string'?out.reply.trim():'';
 let kind=['chat','question','idea','script'].includes(out?.kind)?out.kind:'chat';
 const diagnostic=reason=>{
  const priceWithRisk=priceDoubt.test(t)&&spentBefore.test(t);
  const aiWithCamera=ownAI.test(t)&&cameraConcern.test(t);
  const reply=priceWithRisk?(state.direct?.delivered
   ?'על התסריט שכבר ראית לא שילמת. ה־590 ₪ הם על הסרטון, לא על עוד קמפיין. אם לא שכנע אותך, לא צריך להמשיך.'
   :'אתה לא קונה עוד קמפיין. קודם תראה תסריט בחינם. רק אם תרצה לאשר אותו, הסרטון הערוך עולה 590 ₪.')
   :aiWithCamera?'ChatGPT יכול לכתוב. ממך אני לא צריכה שעת צילום, אפילו לא דקה: אני מגישה ועורכת. אתה רק מאשר אם מתאים.'
   :hasOffer?'לא יצא נוסח שאפשר להראות עכשיו. הפרטים שלך כבר כאן; לא צריך לחזור עליהם.'
   :'לא הצלחתי להבין איזה מוצר או שירות לקדם.';
  return savedRoute(state,input,'chat',reply,{facts,objection,reason:priceWithRisk||aiWithCamera?'commercial_guard_copy':reason});
 };
 if(!reply||url.test(reply)||payClaim.test(reply)||blankTransition.test(reply))return diagnostic('no_usable_reply');
 if(kind==='question'&&((hasOffer&&questionBudget===0)||(hasOffer&&genericQuestion.test(reply))))return diagnostic('question_budget_or_generic');
 if(['script','idea'].includes(kind)){
  if(explicitSales||!hasOffer||(!askScript&&kind==='script'&&objection))return diagnostic('creative_wrong_turn');
  const min=kind==='script'?18:5;
  const family=familyOffer.test([...sourceUser,...Object.values(projected.facts).map(f=>f.value+' '+f.quote)].join(' '));
  if(!spokenOnly(reply)||words(reply)<min||words(reply)>105||reply.length>1750)return diagnostic('creative_format');
  const sourceNumbers=new Set(sourceUser.flatMap(x=>x.match(/[0-9]+/gu)||[]));
  if((reply.match(/[0-9]+/gu)||[]).some(n=>!sourceNumbers.has(n)))return diagnostic('unsupported_number');
  let check;
  try{
   check=await call('noa_direct_facts',AUDIT,FACT_AUDIT,{kind,script:reply,facts:projected.facts,source_user:sourceUser,family,authorized_cta:projected.facts?.cta?.value||projected.facts?.goal?.value||'פנו לפרטים'},8500,1200);
  }catch(e){
   if(['TimeoutError','AbortError'].includes(e?.name)||/model_output/.test(e?.message))return diagnostic('fact_check_unavailable');
   throw e;
  }
  if(check?.faithful!==true||(kind==='script'&&check?.cta_matches!==true)||(family&&check?.family_safe!==true))return diagnostic('unverified_creative_claim');
  return savedRoute(state,input,kind,reply,{facts,objection,ctaDefault:!projected.facts?.cta&&!projected.facts?.goal});
 }
 if(kind==='question'&&!reply.includes('?'))kind='chat';
 if(!shortChat(reply)){
  // Allow only one grounded discovery question through; never clip answers about
  // price, risks, or terms, where removing a qualification changes the offer.
  if(!explicitSales&&!objection&&hasOffer&&!projected.facts?.differentiator&&questionBudget){
   const lastQuestion=reply.match(/[^.!?\n]+\?\s*$/u)?.[0]?.trim();
   const q=lastQuestion&&shortChat(lastQuestion)&&words(lastQuestion)>=4&&!genericQuestion.test(lastQuestion)
    ?lastQuestion
    :/קטיף/u.test(projected.facts.offer.value)?'אצלכם אוכלים במקום את מה שקוטפים, או לוקחים הביתה?':'מה הדבר הראשון שקורה אחרי שלקוח פונה אליך?';
   return savedRoute(state,input,'question',q,{facts});
  }
  return diagnostic('chat_format');
 }
 try{return savedRoute(state,input,kind,reply,{facts,objection});}
 catch(e){if(e?.message==='reply_validation'||e?.message==='one_question')return diagnostic('chat_guard');throw e;}
}
