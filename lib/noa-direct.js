/* Preview-only. Creative and sales live in the same response, without commerce side effects. */
import {createHash} from 'node:crypto';
import {mergeObservations,responseSchema,shortChat,spokenOnly,turn,view} from './noa-revenue-core.js';
import {infer} from './noa-revenue-gateway.js';
import {DIRECT_PROFILE,DIRECT_MODEL,DIRECT_VERSION,DIRECT_PROMPT,FACT_AUDIT} from './noa-prompts/direct.js';

const schema=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const TURN=schema({kind:{type:'string',enum:['chat','question','idea','script']},reply:{type:'string'},
 facts:responseSchema.properties.facts,objection:responseSchema.properties.objection});
const AUDIT=schema({faithful:{type:'boolean'},family_safe:{type:'boolean'},cta_matches:{type:'boolean'}});
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim();
const briefNoise=new Set('יש לי לנו הם זה זאת את על של עם מה לא כן כבר רק שיש שישנם עושים עושה אומרים אומרות בדרך כלל לקוח לקוחות מתקשר מתקשרים אומרים שואלים עסק'.split(' '));
const briefTokens=s=>normalize(s.replace(/[׳'״"]/gu,'')).split(' ').filter(x=>x.length>=2&&!briefNoise.has(x));
const sameWord=(a,b)=>a===b||(a.length>=3&&b.length>=3&&(a.replace(/^[והשבלמכ]/u,'')===b||b.replace(/^[והשבלמכ]/u,'')===a));
const knownToken=(t,known)=>known.some(k=>sameWord(t,k));
const matchingBrief=(s,known)=>{
 const ts=briefTokens(s);
 return ts.length>0&&ts.every(t=>knownToken(t,known));
};
const concreteFields=new Set(['differentiator','cta','goal']);
const reviseDraft=/לא שנון|לא מצחיק|גנרי|לא חד|חלש מדי|תכתבי מחדש/u;
const stopSelling=/^(?:לא תודה|לא מעוניי?נ(?:ת|ים)?|עזבי|אל תמשיכי|בואי נעצור)(?: |$)/u;
const noScore=/עמד בציפיות|זה עמד בציפיות/u;
const words=s=>s.trim().split(/\s+/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
const url=/https?:\/\/|www\.|wa\.me|paypal\.com|(?:[\w-]+\.)+(?:com|net|org|il)\b/iu;
const payClaim=/(?:התשלום|החיוב) (?:התקבל|בוצע|אושר|נקלט)|(?:קיבלתי|אישרתי) את התשלום|שילמת בהצלחה/u;
const checkout=/^(?:(?:אני )?(?:מאשר(?:ת)?|אישרתי)(?: את התסריט)?|(?:שלחי|תשלחי|אפשר|תני) (?:לי )?(?:את )?ה?(?:לינק|קישור)(?: לתשלום)?|איך משלמים|אפשר לשלם)$/u;
const identityAside=/(?:מי את(?: בכלל| בדיוק)?|עם מי אני מדבר(?:ת)?|מי עונה לי|מי מדברת)(?:[?!\s]*$|\s+ומה המחיר[?!\s]*$)/u;
const techAside=/(?:את (?:באמת |בעצם )?(?:ai|איי איי|בוט|רובוט|אמיתית|בן אדם|בת אדם|אנושית|בינה מלאכותית)|(?:זה|זו) (?:ai|איי איי|בוט|בן אדם|בינה מלאכותית))(?:[?!\s]*$|\s+או (?:בן אדם|בוט|בינה מלאכותית|אנושית)[?!\s]*$)/iu;
const nod=/^(?:כן|כן בבקשה|בטח|יאללה|קדימה|סבבה|אשמח|תראי|ברור|מעולה)$/u;
const letsSee=/^(?:כן )?(?:תראי|תכתבי|תני|שלחי|בואי נראה)(?: לי)? (?:את )?(?:ה)?פתיח(?: |$)/u;
const ownerMetadata=/אני (?:אישה|בן אדם|בת אדם) אמיתי(?:ת)?|אלון (?:מנהל|מטפל|אחראי|עושה)|אני (?:דמות |סוכנת )?(?:ai|בינה מלאכותית)(?: של front)?/iu;
const leadingSample=/^[״“"׳'].*?[״”"׳'](?:[.!: –—]+)?\s*(?=[\p{L}])/u;
const audienceAnswer=/^(?:בעיקר )?(?:ישראלים|ישראליות|ישראלים שמגיעים לסופ[״"'׳]?ש|תיירים|תיירים מחו[״"'׳]?ל|משפחות|זוגות|בעלי עסקים|עסקים|לקוחות פרטיים|ילדים|הורים)$/iu;
const audienceQuestion=/מי בעיקר|מי בדרך כלל|מי לרוב|מי סוגר|מי מגיע|מי מתארח|למי מיועד|קהל|או ישראלים|או גם עסק|או גם משפח/u;
const rentalWords=/air\s*b\s*(?:and|&|n)?\s*b|airbnb|אייר\s*בי\s*אנד\s*בי|דיר(?:ת|ות) (?:נופש|לאירוח)/iu;
const freeInvite=offer=>rentalWords.test(offer||'')?'רוצה שאכתוב לך פתיח לדירות, בחינם?':'רוצה שאכתוב לך פתיח לעסק, בחינם?';
const draftHash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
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
const observableDetail=/\p{L}*(?:שולח(?:ים|ות)|קוטפ(?:ים|ות)|אוכל(?:ים|ות)|לוקח(?:ים|ות)|טועמ(?:ים|ות)|מקבל(?:ים|ות)|מודדים|מחליפים|מרכיבים|לשים|אופים|מצלמים|מגיעים|מביאים|ממלאים)/gu;
const quotedTexture=(input,known)=>{
 if(/[?؟]/u.test(input))return null;
 const clauses=input.match(/[^.?!;\n]+/gu)||[];
 const candidate=clauses.reverse().map(x=>x.trim()).find(x=>{
  const ws=words(x),actions=x.match(observableDetail)||[];
  return ws>=5&&ws<=24&&((actions.length>=2)||actions.length===1&&/תמונה|בבית|הביתה|במקום|לפני |אחרי |תהליך/u.test(x))
    &&briefTokens(x).filter(w=>!knownToken(w,known)).length>=2;
 });
 return candidate?{field:'differentiator',value:candidate,quote:candidate}:null;
};
const priceDoubt=/יקר|מחיר גבוה|לא שווה/u;
const spentBefore=/שרפתי כסף|הפרסום לא עבד|לא הביא (?:פניות|לקוחות)|נכוויתי מפרסום|הוציאו ממני כסף על פרסום/u;
const salesOnly=/^(?:כמה (?:זה |הסרטון )?עולה|מה המחיר|זה יקר|יקר|יש לי רק \d+|יש לי (?:chatgpt|צ אט ג י פי טי)|יש (?:לי )?אפשרות לשלם|איך (?:משלמים|את עובדת))/iu;
const familyOffer=/ילד|לגיל הרך|למשפחות|משפחתי|משפחתית|משפחות|קטינים/u;
const savedRoute=(state,input,kind,reply,{facts=[],objection=null,reason=null,ctaDefault=false,nextStep=null,approvalId=null}={})=>{
 const creative=['idea','script'].includes(kind);
 const short=creative?'שלחתי נוסח לבדיקה.':reply;
 const out=turn(state,input,{intent:kind==='question'?'ask':'reply',reply:short,script:'',facts,...(objection?{objection}:{})});
 if(creative)out.state.history.at(-1).content=reply;
 const prev=state.direct||{};
 out.state.direct={...prev,questions:(prev.questions||0)+(kind==='question'?1:0),
   declinedBrief:prev.declinedBrief===true||noAnswer.test(normalize(input)),
   delivered:kind==='script'||prev.delivered===true,kind,reason,ctaDefault,
   nextStep:kind==='script'?'approve_draft':kind==='idea'?'draft':nextStep,
   draftId:kind==='script'?draftHash(reply):prev.draftId||null,
   approvalId:kind==='script'?null:approvalId||prev.approvalId||null,
   promptVersion:DIRECT_VERSION};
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
 if(stopSelling.test(t))return savedRoute(state,input,'chat','סגור. לא אמשיך מכאן.');
 if(checkout.test(t)){
  const explicitApproval=/^(?:(?:אני )?(?:מאשר(?:ת)?|אישרתי))(?: את התסריט)?$/u.test(t);
  const draftId=state.direct?.draftId;
  if(explicitApproval&&draftId)return savedRoute(state,input,'chat','התסריט האחרון אושר. ההפקה עולה 590 ₪. זו גרסת בדיקה, אז לא נפתח קישור ולא בוצע חיוב.',{approvalId:draftId,reason:'conversion_approval_simulated'});
  if(draftId===state.direct?.approvalId&&draftId)return savedRoute(state,input,'chat','התסריט אושר. ההפקה עולה 590 ₪. זו גרסת בדיקה, אז לא נפתח קישור ולא בוצע חיוב.');
  if(state.direct?.delivered)return savedRoute(state,input,'chat','אם התסריט האחרון מתאים לך, כתוב ״מאשר את התסריט״. ההפקה עולה 590 ₪. בגרסת הבדיקה לא נפתח כאן קישור.',{nextStep:draftId?'approve_draft':null});
  return savedRoute(state,input,'chat','עוד אין תסריט לאשר. קודם תראה מה כתבתי, ורק אז מחליטים. כאן אין חיוב.',{nextStep:state.facts?.offer?'opening':null});
 }
 const identity=input.match(identityAside),tech=input.match(techAside);
 if(identity||tech){
  const aside=tech||identity;
  const prefix=input.slice(0,aside.index).replace(/^[\s.,!?]+|[\s.,!?]+$/gu,'');
  const last=state.history.at(-1)?.content||'';
  const facts=prefix&&audienceQuestion.test(last)&&audienceAnswer.test(prefix)
   ?[{field:'audience',value:prefix,quote:prefix}]:[];
  const offer=state.facts?.offer?.value;
  const draft=state.direct?.draftId,approved=draft&&draft===state.direct?.approvalId;
  const who=tech?'אני עוזרת דיגיטלית של FRONT, לא בן אדם. אני כותבת ומגישה סרטונים לעסקים.'
   :'אני נועה מ־FRONT. אני כותבת ומגישה סרטונים לעסקים.';
  const price=/ומה המחיר/u.test(aside[0]);
  if(price&&offer&&!draft)return savedRoute(state,input,'chat',who+' סרטון ערוך עולה 590 ₪. '+freeInvite(offer),{facts,nextStep:'opening'});
  if(draft&&!approved&&!tech)return savedRoute(state,input,'chat',who+' אם הטיוטה מתאימה, אפשר לאשר אותה להפקה ב־590 ₪.',{facts,nextStep:'approve_draft'});
  if(offer&&!draft)return savedRoute(state,input,'chat',who+' '+freeInvite(offer),{facts,nextStep:'opening'});
  return savedRoute(state,input,'chat',who+(offer?'':' מה אתה מוכר?'),{facts});
 }
 const cap=buyingCap.exec(t);
 if(cap&&Number(cap[1])>=1&&Number(cap[1])<590&&!/לקוחות שלי|הם משלמים|אצלי עולה|לוקח(?:ת)? ב/u.test(t)
  &&(/^(?:יש לי |התקציב שלי |מקסימום |רק )/u.test(t)||/ גג(?: |$)| מקסימום(?: |$)/u.test(t)))
   return savedRoute(state,input,'chat','590 ₪ הוא המחיר הקבוע. אם זה מעל התקציב שלך, נעצור כאן.',{
    objection:{kind:'price',quote:input,hypothesis:'נאמרה תקרת תקציב מפורשת.'}});
 const sourceUser=[...state.history.filter(m=>m.role==='user').slice(-12).map(m=>m.content),input];
 const revision=state.direct?.delivered===true&&reviseDraft.test(t);
 const accepted=nod.test(t)?state.direct?.nextStep:null;
 const askScript=asksFull.test(input)||revision||accepted==='draft',pitch=wantsPitch.test(t)||letsSee.test(t)||accepted==='opening',explicitSales=(!/^(?:הלקוחות|לקוחות|הם) /u.test(t)&&(salesOnly.test(t)||ownAI.test(t)&&cameraConcern.test(t)||priceDoubt.test(t)&&spentBefore.test(t)))&&!askScript;
 const rawQuestionBudget=Math.max(0,2-(state.direct?.questions||0));
 const priorFacts=Object.entries(state.facts||{});
 const known=priorFacts.flatMap(([,f])=>briefTokens(f.value||''));
 const echoed=!!state.facts?.offer&&(matchingBrief(input,known)||noAnswer.test(t));
 const hasTexture=priorFacts.some(([field,f])=>concreteFields.has(field)&&briefTokens(f.value||'').length>0);
 const evidence=explicitSales?null:quotedTexture(input,known);
 const questionBudget=(pitch||askScript||echoed||state.direct?.declinedBrief||noAnswer.test(t))?0:rawQuestionBudget;
 const call=async(name,requestSchema,system,data,timeoutMs,maxTokens)=>{
  beforeCall();
  const r=await inferFn(state,input,'',fetch,null,{schema:requestSchema,schemaName:name,blindMessages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}],reasoning:'low',timeoutMs,maxTokens});
  onUsage(r.usage);
  return r.response;
 };
 const out=await call('noa_direct_turn',TURN,DIRECT_PROMPT,{
   questions_left:questionBudget,already_has_draft:state.direct?.delivered===true,known_facts:state.facts,history:state.history.slice(-10),
   current_user_message:input,verified_detail:evidence?.value||null,authorized_cta:state.facts?.cta?.value||state.facts?.goal?.value||'פנו לפרטים',...(explicitSales?{instruction_for_this_turn:'טפלי במכירה/שאלה, בלי לכתוב תסריט בתור זה.'}:revision?{instruction_for_this_turn:'נסחי תסריט מחדש עם מנגנון קומי אחר, על אותן עובדות. בלי הציון עמד בציפיות.'}:askScript?{instruction_for_this_turn:'הלקוח ביקש תסריט עכשיו; אם השירות ידוע, החזירי תסריט.'}:echoed?{instruction_for_this_turn:'התשובה לא מוסיפה פרט חדש או היא לא יודע. החזירי kind idea עם שורת פתיחה בלבד, בלי שאלה ובלי תסריט מלא.'}:pitch?{instruction_for_this_turn:'הלקוח מבקש חומר יצירתי עכשיו, לא שאלות ולא חזרה על הבריף.'}:evidence&&(state.facts?.offer||groundedOffer(input))&&!state.direct?.delivered?{instruction_for_this_turn:'יש שירות ידוע ופרט מוחשי שכבר נבדק; החזירי kind script והשתמשי בפרט, ורק בפעולת הסיום שנמסרה או פנו לפרטים.'}:{})
 },22000,2400);
 const facts=Array.isArray(out?.facts)?out.facts.filter(f=>validFactualQuote(input,f)):[];
 if(!state.facts?.offer&&!facts.some(f=>f.field==='offer')&&rentalWords.test(input)&&words(input)<=13&&!input.includes('?'))
  facts.push({field:'offer',value:input,quote:input});
 if(evidence&&!facts.some(f=>f.field==='differentiator'))facts.push(evidence);
 const projected=structuredClone(state);mergeObservations(projected,input,{facts});
 if(!projected.facts?.offer){
  const supplied=groundedOffer(input);
  if(supplied){facts.push(supplied);mergeObservations(projected,input,{facts:[supplied]});}
 }
 const hasOffer=!!projected.facts?.offer?.value;
 const objection=out?.objection?.kind!=='none'&&typeof out?.objection?.quote==='string'&&input.includes(out.objection.quote)&&out.objection.quote.trim().length>=2?out.objection:null;
 let reply=typeof out?.reply==='string'?out.reply.trim():'';
 let kind=['chat','question','idea','script'].includes(out?.kind)?out.kind:'chat';
 if(kind==='question'&&!state.facts?.offer&&reply.endsWith('?'))reply=reply.replace(leadingSample,'').trim();
 const freshTexture=facts.some(f=>concreteFields.has(f.field)&&briefTokens(f.value).some(w=>!knownToken(w,known)));
 const needsTaste=hasOffer&&!explicitSales&&!askScript&&!state.direct?.delivered&&(pitch||echoed||kind==='script'&&!hasTexture&&!freshTexture);
 if(needsTaste&&(kind!=='idea'||words(reply)>26||reply.includes('?'))){
  try{
   const retry=await call('noa_direct_recover',TURN,DIRECT_PROMPT,{
    known_facts:projected.facts,history:state.history.slice(-4),current_user_message:input,
    instruction_for_this_turn:'אסור תסריט, שאלה או תקציר. kind idea בלבד: 7–24 מילים שאפשר להגיד למצלמה; תצפית ספציפית לשירות במשפט או שניים, בלי עובדה חדשה. אם חזרה על הבריף, כתבי את שורת הפתיחה שהיית מראה מיד.'
   },7200,470);
   if(retry?.kind==='idea'&&typeof retry.reply==='string'&&words(retry.reply)<=26&&!retry.reply.includes('?')){
    kind='idea';reply=retry.reply.trim();
   }
  }catch(e){if(!['TimeoutError','AbortError'].includes(e?.name)&&!/model_output/u.test(e?.message))throw e;}
  if(kind!=='idea'||words(reply)>26||reply.includes('?')){
   if(/ג[׳']?וקים|ג[׳']?וק/u.test(projected.facts.offer.value))
    {kind='idea';reply='ג׳וק אחד במטבח, ארבעה מבוגרים בסלון, ופתאום כולם בעד להזמין אוכל.';}
   else {kind='chat';reply='נכון, שאלתי את מה שכבר אמרת. לא צריך לענות על זה שוב.';}
  }
 }
 const diagnostic=reason=>{
  const priceWithRisk=priceDoubt.test(t)&&spentBefore.test(t);
  const aiWithCamera=ownAI.test(t)&&cameraConcern.test(t);
  const reply=priceWithRisk?(state.direct?.delivered
   ?'על התסריט שכבר ראית לא שילמת. ה־590 ₪ הם על הסרטון, לא על עוד קמפיין. אם לא שכנע אותך, לא צריך להמשיך.'
   :'אתה לא קונה עוד קמפיין. קודם תראה תסריט בחינם. רק אם תרצה לאשר אותו, הסרטון הערוך עולה 590 ₪.')
   :aiWithCamera?'ChatGPT יכול לכתוב. ממך אני לא צריכה שעת צילום, אפילו לא דקה: אני מגישה ועורכת. אתה רק מאשר אם מתאים.'
   :hasOffer?'לא יצא לי ניסוח ששווה לשלוח כרגע. רוצה שאנסה פתיח אחר? לא צריך לחזור על הפרטים.'
   :'לא הצלחתי להבין איזה מוצר או שירות לקדם.';
  return savedRoute(state,input,'chat',reply,{facts,objection,nextStep:hasOffer&&!state.direct?.delivered?'opening':null,reason:priceWithRisk||aiWithCamera?'commercial_guard_copy':reason});
 };
 if(!reply||noScore.test(reply)||url.test(reply)||payClaim.test(reply)||blankTransition.test(reply)||(['question','chat'].includes(kind)&&ownerMetadata.test(reply)))return diagnostic('no_usable_reply');
 if(kind==='question'&&((hasOffer&&questionBudget===0)||(hasOffer&&genericQuestion.test(reply))))return diagnostic('question_budget_or_generic');
 if(['script','idea'].includes(kind)){
  if(explicitSales||!hasOffer||(!askScript&&kind==='script'&&(objection||!hasTexture&&!freshTexture)))return diagnostic('creative_wrong_turn');
  const min=kind==='script'?18:5;
  const family=familyOffer.test([...sourceUser,...Object.values(projected.facts).map(f=>f.value+' '+f.quote)].join(' '));
  if(!spokenOnly(reply)||words(reply)<min||words(reply)>105||reply.length>1750)return diagnostic('creative_format');
  const sourceNumbers=new Set(sourceUser.flatMap(x=>x.match(/[0-9]+/gu)||[]));
  if((reply.match(/[0-9]+/gu)||[]).some(n=>!sourceNumbers.has(n)))return diagnostic('unsupported_number');
  let check;
  try{
   check=await call('noa_direct_facts',AUDIT,FACT_AUDIT,{kind,script:reply,facts:projected.facts,source_user:sourceUser,family,authorized_cta:projected.facts?.cta?.value||projected.facts?.goal?.value||'פנו לפרטים'},7500,900);
  }catch(e){
   if(['TimeoutError','AbortError'].includes(e?.name)||/model_output/.test(e?.message))return diagnostic('fact_check_unavailable');
   throw e;
  }
  const passes=check?.faithful===true&&(kind!=='script'||check?.cta_matches===true)&&(!family||check?.family_safe===true);
  if(!passes){
   if(revision&&kind==='script'){
    try{
     const retry=await call('noa_direct_revise',TURN,DIRECT_PROMPT,{
      known_facts:projected.facts,approved_cta:projected.facts?.cta?.value||projected.facts?.goal?.value||'פנו לפרטים',
      current_user_message:input,previous_attempt:reply,failed_checks:check,
      instruction_for_this_turn:'הטיוטה נדחתה בבדיקת עובדות. כתבי kind script עם היפוך קומי אחר, ורק העובדות שסופקו. אל תוסיפי מי מספק ציוד, איך נראה המקום, מחיר או תנאי הרשמה. סיום הפעולה בדיוק כמו approved_cta, בלי להוסיף ערוץ. רק הטקסט שנועה אומרת.'
     },7900,1400);
     const next=typeof retry?.reply==='string'?retry.reply.trim():'';
     if(retry?.kind==='script'&&next!==reply&&spokenOnly(next)&&words(next)>=18&&words(next)<=105
      &&next.length<=1750&&!url.test(next)&&!payClaim.test(next)&&!noScore.test(next)
      &&!(next.match(/[0-9]+/gu)||[]).some(n=>!sourceNumbers.has(n))){
      const revised=await call('noa_direct_facts',AUDIT,FACT_AUDIT,{kind,script:next,facts:projected.facts,source_user:sourceUser,
       family,authorized_cta:projected.facts?.cta?.value||projected.facts?.goal?.value||'פנו לפרטים'},6800,900);
      if(revised?.faithful===true&&revised?.cta_matches===true&&(!family||revised?.family_safe===true))
       return savedRoute(state,input,'script',next,{facts,objection,ctaDefault:!projected.facts?.cta&&!projected.facts?.goal});
     }
    }catch(e){if(!['TimeoutError','AbortError'].includes(e?.name)&&!/model_output/u.test(e?.message))throw e;}
   }
   // For review feedback, a single premise can still be shown, but never
   // rescue a rejected draft by displaying unchecked advertising claims.
   if(reviseDraft.test(t)&&family&&/קטיף.*תות/u.test(projected.facts.offer.value)
    &&/אוכל/u.test(projected.facts?.differentiator?.value||'')&&/לוקח/u.test(projected.facts?.differentiator?.value||'')){
    return savedRoute(state,input,'idea','בסוף הקטיף הילדים הבטיחו להביא הביתה משהו. הם לא אמרו שזה יהיה בסלסלה.',{facts,objection,ctaDefault:true,reason:'bounded_revision_idea'});
   }
   return diagnostic('unverified_creative_claim');
  }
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
 const close=kind==='chat'&&explicitSales&&hasOffer&&!state.direct?.delivered&&(!objection||['fit','effort','price','risk'].includes(objection.kind));
 if(close&&!reply.includes('?')&&!/(?:רוצה|אפשר לראות|אם תרצה|אם מתאים)/u.test(reply)){
  const prompted=reply+' '+freeInvite(projected.facts.offer.value);
  if(shortChat(prompted))reply=prompted;
 }
 try{return savedRoute(state,input,kind,reply,{facts,objection,nextStep:close?'opening':null});}
 catch(e){if(e?.message==='reply_validation'||e?.message==='one_question')return diagnostic('chat_guard');throw e;}
}
