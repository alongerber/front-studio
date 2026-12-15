/* Preview-only audition. No commerce transitions and no dependency on a production adapter. */
import { MODEL, PRICE, mergeObservations, responseSchema, shortChat, spokenOnly, turn, view } from './noa-revenue-core.js';
import { infer } from './noa-revenue-gateway.js';
import { RECAST_PROFILE, RECAST_VERSION, RECAST_CHAT, RECAST_WRITER, RECAST_AUDITOR } from './noa-prompts/recast.js';

export {RECAST_PROFILE};
const string={type:'string'};
const bool={type:'boolean'};
const schema=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const WRITER=schema({script:string,pivot:string});
const AUDITOR=schema({faithful:bool,offer_matches:bool,cta_matches:bool});
const norm=t=>String(t??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim();
const words=t=>String(t??'').trim().split(/\s+/u).filter(Boolean).length;
const msg=(system,data)=>[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}];
const uncertainty=/^(?:אני )?(?:לא יודע(?:ת)?|אין לי מושג|לא בטוח(?:ה)?|אין לי דוגמה|אין לי שמץ|אין לי רעיון|לא סגור(?:ה)?)(?: (?:תעשי מה ש(?:נראה לך|אפשר)|לענות|תבחרי את|תכתבי לפי מה שיש))?$/u;
const writeRequest=/^(?:(?:נו|יאללה|כן|סבבה|פשוט) )?(?:תכתבי|כתבי|תכיני|תנסי שוב)(?: (?:לי )?(?:תסריט|טיוטה|לפי מה שיש|לפי מה שנתתי|מה שיש|לנסח)){0,2}$/u;
const ctaAnswer=/^(?:ש?יפנו(?: אליי| אלינו| אלי)? (?:לפרטים(?: והצעת מחיר)?|להצעת מחיר|לפרטים ולהצעת מחיר)|ש?ישלחו (?:לי |לנו )?(?:הודעה|הקלטה)(?: בוואטסאפ)?|ש?יתקשרו(?: אליי| אלינו)?|ש?יזמינו(?: אותי| אותנו)?(?: לאירוע)?|ש?יזמין אותי לאירוע)$/u;
const reportedByClients=/^(?:(?:בדרך כלל|לרוב|תמיד) (?:שואלים|שואלות)|(?:לקוחות|הלקוחות|אנשים|הורים) (?:בדרך כלל )?(?:שואלים|שואלות|שאלו))/u;
const budgetText=/(?:מקסימום|גג|רק|עד|תקציב(?: שלי)?(?: הוא| של)?)\s*(\d{2,5})(?!\d)|\b(\d{2,5})\s*(?:שקל(?:ים)?\s*)?(?:גג|מקסימום)\b/u;
const directPrice=/^(?:מה המחיר|כמה(?: זה| הסרטון)? עולה|כמה את לוקחת|מחיר|כמה עולה סרטון)(?: |$)/u;
const linkRequest=/^(?:שלחי|תשלחי|אפשר|תני|יש) (?:לי )?(?:את )?ה?(?:לינק|קישור)(?: |$)|^איך משלמים$|^אפשר לשלם$|^לינק לתשלום$|^קישור לתשלום$/u;
const approval=/^(?:אני )?(?:מאשר(?:ת)?|אישרתי)(?: את התסריט)?$/u;
const noLinks=/(?:https?:\/\/|www\.|wa\.me|paypal\.com|(?:[\w-]+\.)+(?:com|net|org|il)\b)/iu;
const promises=/(?:מבטיח[הים]*|מתחייב[תהים]*|מובטח[הת]*)\s+(?:לך\s+)?(?:תוצאות|לקוחות|לידים|מכירות|הכנסה)|(?:התשלום|החיוב) (?:התקבל|בוצע|אושר|נקלט)|(?:קיבלתי|אישרתי) את התשלום|שילמת בהצלחה/u;
// An owned category is source, not a brand name or an invented service.
const explicitCategory=/^(?:יש לי|יש לנו|אנחנו מפעילים|אני (?:מנהל(?:ת)?|מפעיל(?:ה)?|בעל(?:ת)?))\s+(מוסך|מאפייה|מספרה|מכבסה|מסעדה|בית קפה|חנות (?:בגדים|פרחים|נעליים|צעצועים|אופניים)|סטודיו (?:לצילום|ליוגה|לפילאטיס)|סדנת [^.!?;,\n]{3,45})(?=[.!?;,\s]|$)/u;
const explicitService=/^אני (?:עושה|מציע(?:ה)?|מוכר(?:ת)?)\s+([^.!?;,\n]{4,75})(?=[.!?;,\n]|$)/u;
function sourcedOffer(input){
 const claim=explicitCategory.exec(input)||explicitService.exec(input);
 const value=claim?.[1]?.trim();
 return value&&words(value)<=12&&!noLinks.test(value)&&!/(?:לא |אבל |ו?אולי |לאיזה|את זה|פרטים להתקדם)/u.test(value)
  ?{field:'offer',value,quote:claim[0].trim()}:null;
}
const genericDetail=/^(?:שירות|יחס|טיפול|יחס ושירות) (?:טוב|איכותי|מהיר|אישי|מקצועי|אמין)(?: ו\p{L}+)?$/u;
const PAY_REPLY='עוד אין אישור לתסריט. בחדר הזה לא שולחים קישור ולא מחייבים.';
const MIN_PRICE_REPLY='590 ₪ לסרטון עם חשבונית. התסריט בחינם; רק אם אישרת אותו, עוברים לתשלום.';
const FALLBACK='ההודעה נשמרה. אפשר להמשיך לפי מה שנתת, בלי להתחיל מחדש.';
const CONCRETE='כשפונים אליך, מה אתם עושים בפועל בשביל הלקוח?';
const CHOOSE='מה יותר מתאים לפתיח: הרגע שבו פונים אליך, או מה שעושים אצלך בפועל?';
const noteUnknown='לא צריך לנחש. אפשר לכתוב מהפרטים שיש, בלי להמציא עובדה.';

export function recastReadiness(state){
 const f=state.facts||{};
 const offer=f.offer?.value||null;
 const d=f.differentiator?.value;
 const detail=!!(d&&(!offer||!norm(offer).includes(norm(d)))&&words(d)>=2&&!genericDetail.test(norm(d))&&!reportedByClients.test(norm(d)));
 const fallback=state.recast?.sparse===true;
 const hasTarget=!!(f.cta?.value||f.goal?.value);
 const hasEvidence=detail||hasTarget;
 return {offer,detail,hasTarget,ctaDefault:!hasTarget,ready:!!offer&&(hasEvidence||fallback)};
}
function observed(state,input,reply,{facts=[],objection=null,ask=false,meta={}}={}){
 const result=turn(state,input,{intent:ask?'ask':'reply',reply,script:'',facts,...(objection?{objection}: {})});
 const next={...(state.recast||{}),autoWrite:false,...meta};
 // A new fact makes an old candidate stale; no old candidate can be approved.
 if(JSON.stringify(result.state.facts)!==JSON.stringify(state.facts))delete next.candidate;
 result.state.recast=next;
 result.analysis=view(result.state);
 return result;
}
function literal(state,input,t){
 if(reportedByClients.test(t))return null;
 const p=budgetText.exec(t), ceiling=p?Number(p[1]||p[2]):null;
 const ai=/(?:chatgpt|צ אט ג י פי טי|ג י פי טי|בבינה מלאכותית)/u.test(t);
 const filming=/(?:לא רוצה|לא יכול(?:ה)?|אין לי זמן|אין לי איך|בלי) (?:ש?אצטלם|להצטלם|לצלם|צילום)/u.test(t);
 const pricey=/\b590\b|יקר|מחיר גבוה/u.test(t)&&/יקר|מחיר גבוה/u.test(t);
 const risk=/שרפתי כסף|נכוויתי|פרסום לא עבד|הפרסום לא עבד|לא יצא מזה כלום|לא הביא פניות|לא קיבלתי פניות/u.test(t);
 const budget=ceiling!==null&&ceiling<PRICE;
 const decisive=(kind,reply)=>({reply,objection:{kind,quote:input,hypothesis:'התייחסות לחשש שהלקוח ניסח; לא נקבע חסם נוסף.'}});
 const concern=ai||filming||pricey||risk||budget;
 if(linkRequest.test(t)||approval.test(t)){
  const draft=state.recast?.candidate?.status==='review';
  return {reply:draft?'הטיוטה למעלה לבדיקה בלבד. כאן לא שולחים קישורים ולא מחייבים.':PAY_REPLY};
 }
 if(concern){
  const hits=[ai&&'ai',filming&&'film',(pricey||budget)&&'price',risk&&'risk'].filter(Boolean);
  const lead=hits.length>2?[]:hits;
  // Deterministic copy is used for unambiguous objections. Let the model handle
  // richer mixed input, including new brief facts in the same turn.
  if(!lead.length||/[\n;]/.test(input)||/\b\w{1,3}\s*[:：]/u.test(input)||/יש לי (?:עסק|מוסך|חנות|סדנה)|אני (?:מוכר|מציע|מתקן)/u.test(t))return null;
  if(budget)return decisive('price',risk?'590 ₪ הוא מחיר הסרטון, לא קמפיין. אם התקציב הזה לא מתאים, נעצור כאן.':'המחיר קבוע: 590 ₪. אם זה מעל התקציב שלך, נעצור כאן.');
  if(risk&&pricey)return decisive('risk','הפצה בנפרד. קודם תראה תסריט בחינם. 590 ₪ הם על הסרטון המוכן, ורק אם אישרת את התסריט.');
  if(ai&&filming)return decisive('effort','ChatGPT יכול לתת לך טקסט. אצלי לא צריך אפילו להדליק מצלמה: אני מגישה ועורכת. אתה רק מאשר תסריט.');
  if(ai&&pricey)return decisive('fit','אם חסר לך רק טקסט, ChatGPT יכול להספיק. 590 ₪ אצלי הם על הסרטון הערוך, אחרי שאישרת תסריט בחינם.');
  if(ai&&risk)return decisive('risk','ChatGPT יכול לעזור בטקסט. אצלי קודם תראה תסריט בחינם, בלי לקנות קמפיין ובלי הבטחת פניות.');
  if(filming&&pricey)return decisive('effort','אתה לא צריך להצטלם. 590 ₪ הם על סרטון שאני מגישה ועורכת, ורק אם אישרת את התסריט החינמי.');
  if(filming&&risk)return decisive('risk','אתה לא מצטלם ולא קונה קמפיין. אני מגישה ועורכת, וקודם תראה תסריט בחינם.');
  if(ai)return decisive('fit','אם צריך רק טקסט, ChatGPT יכול להספיק. אצלי מקבלים סרטון מוכן שאני מגישה ועורכת, בלי שתצטלם.');
  if(filming)return decisive('effort','אין יום צילום בשבילך. אני מגישה ועורכת; אתה רק מאשר את התסריט.');
  if(risk)return decisive('risk','אני מפיקה סרטון, לא מוכרת לך פניות. קודם נראה אם התסריט בכלל תופס את העסק שלך. זה בחינם.');
  if(pricey)return decisive('price','590 ₪ לסרטון מוכן. לפני שמחליטים אם זה שווה לך, אפשר לראות תסריט לעסק שלך בחינם.');
 }
 if(directPrice.test(t))return {reply:MIN_PRICE_REPLY};
 return null;
}

function validChat(reply){
 return shortChat(reply)&&words(reply)<=25&&reply.split(/\r?\n/u).length<=2&&!noLinks.test(reply)&&!promises.test(reply)&&!/(?:קישור|לינק) (?:שלחתי|מצורף)|(?:אשלח|שולחת) (?:לך )?(?:לינק|קישור)|תשלם עכשיו|מחיר במקום/u.test(reply);
}
const boundedCall=async (state,input,call,name,contract,messages,settings)=>{
 const {inferFn,beforeCall,onUsage}=call;
 beforeCall();
 const {response,usage}=await inferFn(state,input,'',fetch,null,{schema:contract,schemaName:name,blindMessages:messages,...settings});
 onUsage(usage);
 return response;
};
const callOptions=opts=>({inferFn:infer,beforeCall:()=>{},onUsage:()=>{},...opts});

export async function runRecastChat(state,input,opts={}){
 if(state.model!==MODEL||state.researchProfile!==RECAST_PROFILE)throw Error('invalid_transition');
 const t=norm(input), r=recastReadiness(state);
 if(uncertainty.test(t)){
  const n=(state.recast?.unknown||0)+1;
  const meta={unknown:n,...(n>=2&&r.offer?{sparse:true}:{})};
  const reply=n>=2?(r.offer?noteUnknown:'מספיק לכתוב מה אתם מוכרים. בלי למלא בריף.'):r.ready?noteUnknown:r.offer?CHOOSE:'מה אתם מוכרים? מספיק שם של מוצר או שירות.';
  return observed(state,input,reply,{ask:reply.includes('?'),meta});
 }
 if(writeRequest.test(t)){
  const reply=r.offer?'יש לי את השירות. אכתוב לפי מה שאמרת, בלי להמציא פרטים.':'לפני שאכתוב: מה העסק מוכר? מספיק שם של שירות או מוצר.';
  return observed(state,input,reply,{ask:!r.offer,meta:{sparse:!!r.offer,autoWrite:!!r.offer}});
 }
 if(ctaAnswer.test(t)){
  const facts=[{field:'cta',value:input,quote:input}];
  return observed(state,input,'סגרתי: זה מה שהצופה יצטרך לעשות בסוף.',{facts,meta:{unknown:0,autoWrite:!!r.offer}});
 }
 const quick=literal(state,input,t);
 if(quick)return observed(state,input,quick.reply,{objection:quick.objection,meta:{autoWrite:false}});
 const call=callOptions(opts);
 let first;
 try {
  first=await boundedCall(state,input,call,'noa_recast_chat',responseSchema,msg(RECAST_CHAT,{
   facts:state.facts,history:state.history.slice(-8),is_ready:r.ready,question_last:state.recast?.question||null,latest_user_message:input
  }),{reasoning:'low',maxTokens:950,timeoutMs:9500});
 } catch(e){
  if(['TimeoutError','AbortError'].includes(e?.name))return observed(state,input,FALLBACK,{meta:{autoWrite:false,chatState:'timeout'}});
  throw e;
 }
 const facts=Array.isArray(first?.facts)?first.facts.filter(f=>f?.field!=='differentiator'||!reportedByClients.test(t)):[];
 const projected=structuredClone(state);
 mergeObservations(projected,input,{facts});
 if(!projected.facts?.offer){
  const fallbackOffer=sourcedOffer(input);
  if(fallbackOffer){facts.push(fallbackOffer);mergeObservations(projected,input,{facts:[fallbackOffer]});}
 }
 const after=recastReadiness(projected);
 const objection=first?.objection?.kind!=='none'&&first?.objection?.quote&&input.includes(first.objection.quote)?first.objection:null;
 const direct=/\?\s*$|^(?:כמה|איך|למה|האם|מה (?:כלול|מקבלים|המחיר)|אפשר) /u.test(input);
 let reply=typeof first?.reply==='string'?first.reply.trim():'';
 const previously=state.recast?.question;
 if(!validChat(reply))reply='';
 if(!after.offer&&(!reply||!objection&&!direct&&!previously&&!reply.includes('?')))reply='מה תרצה לקדם בסרטון? מספיק שם של שירות.';
 if(after.ready&&facts.length&&!objection&&!direct)reply='זה מספיק כדי לבנות כיוון, בלי עוד שאלות.';
 if(after.offer&&!after.ready&&!objection&&!direct&&facts.length)reply=previously?noteUnknown:CONCRETE;
 if(reply.includes('?')&&(after.ready&&!!objection||previously&&norm(reply)===norm(previously)))reply=after.ready?'אפשר כבר לכתוב לפי הפרטים שנתת.':noteUnknown;
 if(!reply)reply=objection?'אין התחייבות לפני שרואים ומאשרים את התסריט.':FALLBACK;
 return observed(state,input,reply,{facts,objection,ask:reply.includes('?'),meta:{
  autoWrite:false,unknown:0,chatState:'ready',question:reply.includes('?')?reply:previously,
  ...(after.offer&&reply===noteUnknown?{sparse:true}:{})
 }});
}

export async function runRecastDraft(old,opts={}){
 if(old.model!==MODEL||old.researchProfile!==RECAST_PROFILE||old.stage!=='brief')throw Error('invalid_transition');
 const state=structuredClone(old);
 const ready=recastReadiness(state);
 if(!ready.ready)throw Error('invalid_transition');
 const cta=state.facts?.cta?.value||state.facts?.goal?.value||'פנו לפרטים';
 const evidence=state.facts||{};
 const started=Date.now(), call=callOptions(opts);
 const finish=(status,reply,details={})=>{
  state.recast={...(state.recast||{}),autoWrite:false,candidate:{status,ctaDefault:ready.ctaDefault,elapsedMs:Date.now()-started,promptVersion:RECAST_VERSION,...details}};
  return {state,reply,action:status==='review'?'qa_candidate':'none',analysis:view(state)};
 };
 let proposal, phase='writer';
 try {
  const source={facts:evidence,authorized_cta:cta,default_cta:ready.ctaDefault,sparse:!ready.detail};
  proposal=await boundedCall(state,'',call,'noa_recast_writer',WRITER,msg(RECAST_WRITER,source),
   {reasoning:'medium',maxTokens:2600,timeoutMs:21000});
  const s=typeof proposal?.script==='string'?proposal.script.trim():'';
  const sourceNumbers=new Set(Object.values(evidence).flatMap(f=>f?.quote?.match(/[0-9]+/gu)||[]));
  const unsupportedNumbers=(s.match(/[0-9]+/gu)||[]).some(n=>!sourceNumbers.has(n));
  if(!spokenOnly(s)||unsupportedNumbers||words(s)<25||words(s)>105||s.length>1800||noLinks.test(s)||promises.test(s)){
   return finish('blocked','נוצר טקסט שלא עבר בדיקת פורמט. הפרטים נשמרו.',{reason:'format'});
  }
  phase='audit';
  const check=await boundedCall(state,'',call,'noa_recast_audit',AUDITOR,msg(RECAST_AUDITOR,{...source,script:s}),
   {reasoning:'low',maxTokens:900,timeoutMs:6500});
  if(!Object.keys(AUDITOR.properties).every(k=>check?.[k]===true)){
   // Neither the risky text nor a model verdict is treated as commercial approval.
   return finish('blocked','נכתבה טיוטה, אבל היא לא נשארה נאמנה לפרטים. היא לא מוצגת כמודעה.',{reason:'facts'});
  }
  const pivot=typeof proposal.pivot==='string'&&s.includes(proposal.pivot)&&proposal.pivot.length>=4?proposal.pivot:null;
  return finish('review',s,{pivot});
 } catch(e){
  if(['TimeoutError','AbortError'].includes(e?.name)||['model_output_incomplete','model_output_invalid'].includes(e?.message))
   return finish('blocked','לא יצאה טיוטה לבדיקה. הפרטים כאן; לא צריך לכתוב אותם שוב.',{reason:phase+'_'+(['TimeoutError','AbortError'].includes(e.name)?'timeout':'output')});
  throw e;
 }
}
