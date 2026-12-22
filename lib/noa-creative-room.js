import {turn,MODEL,spokenOnly,prematureScript,shortChat,briefReadiness} from './noa-revenue-core.js';
import {infer} from './noa-revenue-gateway.js';
const str={type:'string'};
const obj=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const requiredMechanisms=['moment','confession','objection'];
const directionSchema=obj({hook:str,literal_anchor:str,second_turn:str,script:str});
export const ROOM_SCHEMA=obj({moment:directionSchema,confession:directionSchema,objection:directionSchema});
export const FACT_ROOM_SCHEMA=obj({...ROOM_SCHEMA.properties,fact_bank:{type:'array',items:obj({field:str,source_quote:str,alternatives:{type:'array',items:str}})}});

export const JUDGE_SCHEMA=obj({chosen_index:{type:'integer'},final_script:str,heard_offer:str,heard_action:str,offer_line:str,action_line:str,memorable_line:str,why_memorable:str,first_turn:str,second_turn:str,
 scores:obj({specificity:{type:'integer'},surprise:{type:'integer'},clarity:{type:'integer'},voice:{type:'integer'},sell:{type:'integer'}}),ready:{type:'boolean'}});
export const FACT_JUDGE_SCHEMA=obj({...JUDGE_SCHEMA.properties,middle_beats:{type:'array',items:obj({line:str,commercial_fact:str,why_sharp:str})},middle_generic:{type:'boolean'}});
// The persona is a single speaker, never a sketch: based on the joint copywriting brief with Claude.
export const ROOM_RULE=`את חדר הקופירייטינג של FRONT. כתבי שלושה תסריטים שונים ומלאים לנועה בלבד; לא תסריטי סצנות, לא דיאלוג, לא קאטים, לא אביזרים, לא הוראות צילום או טקסט על המסך. נועה מדברת ישירות למצלמה בשוט אחד. כל טקסט חייב לעבוד כרדיו. לכל טקסט כווני ל-75–85 מילים (השרת סופר מילים לפי רווחים; 70–100 הן גבולות קשיחים). אל תתני כותרת או הערת סוגריים.
לפני שלושת הטקסטים, התחילי מהמידע העסקי שבאמצע ולא מההוק: לכל פרט משמעותי מצאי עשר אפשרויות קצרות מניסוחי אמת, דו משמעות טבעית או ניגוד יבש; פסלי את המיידיות והגנריות. בחרי שלושה שילובים שונים באמת, לא שכתוב של אותו רעיון. אל תציגי את הרשימה ללקוח.
1. לפני בדיחה: מה הצופה באמת מרגיש ברגע שהוא צריך את המוצר? למה אכפת לו? בחרי תובנה אחת, לא רשימת יתרונות.
2. רגע הצורך, הווידוי, ההתנגדות: moment מתחיל בפרט מוכר ברגע שבו קונים; confession נשמע כאילו נועה מספרת משהו פרטי ומתברר באופן מבריק שזה על השירות; objection אומר בקול חשש אמיתי או מחשבה מוכרת ומהפך אותה. אל תמציאי חשש שהלקוח סיפר; מותר מצב היפותטי ברור. שלושת הכיוונים צריכים להשתמש במנגנונים שונים, לא החלפת מילים.
3. איכות לפני פרובוקציה. אם ההוק נשמע כמו בדיחת אבא, שיעור, תיאור מתכון, טריק לשוני מאולץ או בדיחה מובנת רק אחרי הסבר — לפח. שורת הפתיחה חייבת לגרום לצופה לשאול למה היא מתכוונת, ושורת ההמשך להפוך את זה מיד להצעה שהצופה מבין. אל תמציאי דוגמה למוצר של העסק (כגון מתכון, תהליך, רכיב, תוצאה או כלי) כשהלקוח לא אמר שזה מה שמציעים. האסוציאציה נעשית בדיבור: מצאי ביטוי טבעי, מילה מקצועית או עובדה אמיתית שיש לה קריאה אחרת כשהיא נאמרת הביתה. הרמיזה אינה מטרה; העובדה המסחרית עצמה היא הפאנץ׳. אין חובה למטאפורה אחת. שמרי קול אחד והצעה אחת; כל עובדה חדשה מזמינה משמעות נוספת שונה. המחיר, זמינות, מה נכלל, בידול ופעולה רצויה אינם פסקת עלון אלא חומר גלם. אם משפט ישיר הוא הכרחי, הצמידי לו תפנית יבשה שבה העובדה עצמה גורמת לצחוק. אל תכתבי משפטים על נועה שאינם מקדמים את העסק.
4. הוק 3–10 מילים, לא מוכר לפני שהפתיע. המוצר המדויק מתברר בתוך שלוש שורות. אם שם העסק נמסר, מצאי מקום טבעי לומר אותו ולא להמציא שם.
5. נועה רוצה משהו: היא מתרשמת, נדהמת, מתגרה במצב או מודה בפער בין ציפייה למציאות. מדברת לאדם אחד בגוף שני; לא מרצה, לא נותנת רשימת שירותים, לא מעליבה את הלקוח. משפטים שנאמרים בנשימה. בלי ״תראו את זה״, ״כמו שאתם רואים״, ״הנה״, ״תמונה״ או תלות במה שמתרחש בפריים.
6. הצעת הורמוזי: אמור מה הלקוח מקבל ומה העסק עושה בפועל; תני ביטוי אנושי לתועלת ולהקטנת מאמץ/חיכוך אם נמסרו עובדות, בלי לטעון לתוצאות או ודאות שלא נמסרו. טענה ספציפית על עסק חייבת להישען על משהו שהלקוח אמר, אחרת השאירי אמת כללית או היפותזה בלבד.
7. הקריאייטיב חייב ליפול אם מחליפים את המקצוע במקצוע אחר. אם קריינית אקראית יכולה לקרוא אותו בלי שינוי, הוא לא נועה. פסלי מונולוג שמתחיל ״אתם מכירים את הרגע״, ״הגיע הזמן״, ״מגיע לך״, ״גבר שיודע״ בלי עוגן, פנייה בסגנון מוקד או פתיחה שמתחנפת לשירות.
8. סיום מקדם פעולה ומרוויח עוד הפתעה; לא חייב לחזור לאותה מטאפורה, ושם העסק אם נמסר + פעולה אחת בלבד ברורה לפי היעד.
9. רמיזות לא מפורשות. בענפי ילדים, בריאות, דת, אבל או מצוקה—שנינות נקייה ללא רמיזות מיניות או ניצול מצוקה. עסק שביקש נקי: נקי. אל תטעני שהמוצר מרפא/מבטיח הכנסה או מציל ללא בסיס.
דוגמאות לרמת הוק, לא למחזור: רואת חשבון — ״אני יודעת מה עשית בשנה שעברה. וזה לא מסתדר.״ מתקין מזגנים — ״חם לך? זה לא אני. הפעם.״ מספרת כלבים — ״יש אצלך בבית מישהו שלא התקלח חודש. ואתה ישן איתו.״ בכל דוגמה המשפט הוא גם סיטואציה ממשית וגם היפוך על השירות. המציאי משפט חדש לענף הנוכחי, אל תשתמשי באף אחת מהדוגמאות.
10. פנקס פנימי: עוגן מילולי שהלקוח נתן, ושתי תפניות נפרדות שמתפקדות מילולית, בלי להמציא עובדות. literal_anchor מיועד לעורך בלבד; script הוא רק הטקסט המדובר, בלי תוויות, סוגריים ותגיות. השיבי בדיוק שלושה תסריטים שלמים לפי שלושת שדות הסכימה moment, confession, objection, עם הפרטים הפנימיים בכל שדה. ההודעה הראשונה היא סיווג בלבד; אין צורך בטיוטה מוקדמת. השתמשי בעובדות המאומתות בלבד.`;
export const BLIND_RULE=`את עורכת פרסומות עברית עצמאית. את מקבלת רק תסריטים ממוספרים, ללא בריף, ללא שם המנגנון וללא תיאור חזותי. דמייני שאת שומעת כל אחד פעם אחת ברדיו. בחרי את החזק ביותר. קראי אותו תחילה בלי לשנות מילה והביני מה הוא מציע. אם הוא מספיק חד, שמרי אותו בדיוק ב-final_script. אם סעיף כלשהו מתחת ל-8, עשי מעבר קופירייטינג נוסף לפני החזרה: חדדי את ההוק והמשמעות, הוציאי מילוי, הפכי את העובדה מסחרית לפאנץ', הפכי גם את האמצע לשנון והסיום לפעולה עם תפנית. אין להוסיף שירות, מחיר, עובדה, התחייבות או תוצאה שאינם בטקסט שנבחר. כל שינוי נשאר מונולוג של נועה בלבד 70–100 מילים. קראי את הנוסח הסופי מחדש ודרגי אותו; לא לנפח ציון כדי לעבור. האם הבנת מה מוכרים, למה זה שונה, מה הצופה אמור לעשות? איזו שורה נשארת בראש ונושאת מידע מסחרי, ולא רק רמיזה? האם יש שתי תפניות שונות שבהן הדבר שנשמע בהתחלה בהקשר אחר מתברר כמילולי על העסק? האם זו נועה, אישיות שחצופה בחן, בלי גסות מפורשת או עלבון? גם עבור ענף רגיש חפשי שנינות נקייה. פסלי אפילו אם ההוק והסיום מצוינים כאשר האמצע הופך לפלייר או רצף יתרונות גנרי. מצאי לפחות שתי שורות שונות באמצע שבהן מידע מסחרי הוא עצמו שנון, בלי להסביר או להמציא. אם יש יותר משורת מילוי אחת, הרצאה, הסבר לבדיחה, מתכון או הצעה שאינה חד-משמעית — פסלי. אם פאנץ׳ תלוי בתמונה, סצנה, עריכה, תנועת אביזר, קול נוסף או כתובית — פסלי. דרגי רק את final_script (0–10) ספציפיות, הפתעה, בהירות, קול דמות, הנעה מסחרית, בלי לנפח ציונים. ready=false אם אין תסריט ראוי. chosen_index הוא המספר שסופק. heard_offer ו-heard_action מה הבנת, offer_line/action_line/memorable_line/first_turn/second_turn ציטוטים מדויקים מתוך final_script. why_memorable מסביר את הקשר בין השורה למוצר. השיבי JSON בלבד. אם לא צריך תיקון, final_script חייב להיות זהה לנבחר; אם כן, הוא הטקסט שהלקוח ישמע.`;
// Preview experiment: explicit fact-by-fact work product, not an instruction to claim it happened.
export const FACT_BANK_RULE=`\nבגרסת המעבדה החדשה החזירי fact_bank לפני הקונספטים מבחינה רעיונית: לפחות 3 שורות, offer, אחת מתוך differentiator/audience, ואחת מתוך cta/goal. בכל שורה field הוא המפתח המדויק, source_quote הציטוט המדויק מהנתונים המאומתים, alternatives בדיוק 10 ניסוחים שונים קצרים. כל ניסוח חייב להעביר את העובדה האמיתית, או להוביל אליה בטבעיות באותו משפט; לא עשרה הוקים חסרי מידע. חפשי פועל/מושג שנכון בשני עולמות, ניגוד בין טון חצוף לעובדה יבשה, או דימוי מדויק. אחרי הבנק כתבי שלושה מונולוגים שונים. לפחות שתי עובדות מסחריות באמצע מוגשות בשנינות שונה, ולא במטאפורה אחת מתישה. אל תכפי דו-משמעות במקום שבו היא אינה טבעית. מקור סגנוני (לא למחזור): ״אתה מאשר כל מילה לפני שאני פותחת את הפה״ הוא עובדה על אישור תסריט, לא בדיחה על החיים; ״חמש מאות ותשעים שקל, עם חשבונית״ הוא ניגוד יבש. אין להעתיק או להשתמש במחיר של FRONT בפרסומת של הלקוח. הכל פנימי, רק script מוצג.`;
export const FACT_MIDDLE_RULE=`\nבגרסת האימות הזו: middle_beats לפחות שתי שורות נפרדות מתוך האמצע של final_script; line הוא ציטוט מדויק, commercial_fact מה הצופה הבין, why_sharp מדוע זו שנינות ולא פירוט מוצר. middle_generic=true אם יש פסקת מידע יבשה או אם הבדיחות מנותקות מהשירות. פסלי אותה גם אם ההוק והסיום חזקים. אם אי אפשר לצטט שתי שורות שונות שנושאות עובדה ממשית בהתבטאות חדה, ready=false. אין להמציא ציטוטים. אם שכתוב הופך את הטקסט לחזק באמת, בדקי את הנוסח החדש, לא הטיוטה.`;
export function validFactBank(bank,facts){
 if(!Array.isArray(bank)||bank.length<3||bank.length>7)return false;
 const fields=bank.map(x=>x.field);
 if(new Set(fields).size!==fields.length||!fields.includes('offer')||!fields.some(x=>['audience','differentiator'].includes(x))||!fields.some(x=>['cta','goal'].includes(x)))return false;
 return bank.every(x=>facts[x.field]?.quote===x.source_quote&&Array.isArray(x.alternatives)&&x.alternatives.length===10&&x.alternatives.every(v=>typeof v==='string'&&v.trim().length>=4&&v.length<=300)&&new Set(x.alternatives.map(v=>v.trim().replace(/\s+/g,' '))).size===10);
}
function middleReason(j,text){
 if(j.middle_generic!==false||!Array.isArray(j.middle_beats)||j.middle_beats.length<2||j.middle_beats.length>6)return 'judge_middle_generic';
 const quotes=j.middle_beats.map(x=>clean(x.line)),fs=j.middle_beats.map(x=>clean(x.commercial_fact));
 if(new Set(quotes).size<2||new Set(fs).size<2||!j.middle_beats.every(x=>quoteIn(text,x.line)&&nonempty(x.commercial_fact)&&nonempty(x.why_sharp)))return 'judge_middle_evidence';
 const whole=clean(text);if(quotes.every(q=>whole.startsWith(q)||whole.endsWith(q)))return 'judge_middle_evidence';
 return null;
}
const nonempty=v=>typeof v==='string'&&v.trim().length>=2;
const noGenericHook=/^(?:ברוכים הבאים|אתם מכירים את הרגע|נמאס לך מ|מחפשים|מחפש|הגיע הזמן|רוצה לשדרג|מגיע לך|תכירו את|בואו נדבר על|כולנו מכירים)/u;
const clean=s=>String(s||'').replace(/\s+/gu,' ').trim();
const quoteIn=(text,q)=>nonempty(q)&&clean(text).includes(clean(q));
const roomDirections=room=>Array.isArray(room?.directions)?room.directions:requiredMechanisms.map(mechanism=>({...room?.[mechanism],mechanism}));
export function validRoom(room){
 const ds=roomDirections(room);
 return ds.length===3&&new Set(ds.map(d=>d.mechanism)).size===3&&ds.every(d=>requiredMechanisms.includes(d.mechanism)&&['hook','literal_anchor','second_turn','script'].every(k=>nonempty(d[k])))&&new Set(ds.map(d=>clean(d.hook))).size===3;
}
const wordMatch=(fact,heard)=>{
 const words=String(fact||'').match(/[\p{L}\p{N}]{3,}/gu)||[],text=String(heard||'');
 return words.some(w=>text.includes(w)||w.length>=5&&text.includes(w.slice(0,-1)));
};
export function judgeReason(j,room,brief={},factMode=false){
 if(!j?.ready)return 'judge_declined';
 const chosen=room.find(d=>d.index===j.chosen_index);
 if(!chosen)return 'judge_selection';
 const text=nonempty(j.final_script)?j.final_script.trim():chosen.script;
 if([...text.matchAll(/\d+/gu)].some(m=>!chosen.script.includes(m[0])))return 'judge_new_number';
 if(!spokenOnly(text)||noGenericHook.test(text.trim()))return 'judge_generic_hook';
 if(!['specificity','surprise','clarity','voice','sell'].every(k=>Number.isInteger(j.scores?.[k])&&j.scores[k]>=8&&j.scores[k]<=10))return 'judge_scores';
 if(![j.heard_offer,j.heard_action,j.why_memorable].every(nonempty))return 'judge_comprehension';
 if(![j.offer_line,j.action_line,j.memorable_line,j.first_turn,j.second_turn].every(q=>quoteIn(text,q)))return 'judge_quotes';
 const a=clean(j.first_turn),b=clean(j.second_turn);if(a===b||a.includes(b)||b.includes(a))return 'judge_turns';
 // Conservative lexical corroboration; semantic truth is not proven by string matching.
 if(brief.offer&&!wordMatch(brief.offer,j.heard_offer+' '+j.offer_line))return 'judge_offer_mismatch';
 const actionKind=(x)=>/וואטסאפ|ווטסאפ|whatsapp|הודעה|לכתוב|כתבו|שלחו/iu.test(x)?'message':/להתקשר|תתקשר|חיוג|טלפון|חייג/u.test(x)?'call':/הזמ|לקנות|רכיש/u.test(x)?'order':null;
 const expected=actionKind(brief.cta||''),actual=actionKind(j.heard_action+' '+j.action_line);
 if(brief.cta&&expected!==null&&actual!==null&&expected!==actual&&!wordMatch(brief.cta,j.heard_action+' '+j.action_line))return 'judge_action_mismatch';
 if(factMode){const why=middleReason(j,text);if(why)return why;}
 return null;
}
export function validJudge(j,room,brief={}){return judgeReason(j,room,brief)===null;}
export async function generateRevenueTurn(state,input,{inferFn=infer,beforeCall=async()=>{},onUsage=()=>{},budgetMs=46000,initialTimeout=14000,qualityProfile='bounded',onPhase=async()=>{}}={}){
 const start=Date.now(),deep=qualityProfile==='deep';
 const call=async(rule='',options={})=>{
  const remaining=budgetMs-(Date.now()-start);
  if(remaining<1500)throw Error('creative_deadline');
  await beforeCall();await onPhase(options.schemaName||'intake');let r;
  try{r=await inferFn(state,input,rule,fetch,null,{...options,timeoutMs:Math.min(remaining,options.timeoutMs||initialTimeout)});}
  catch(e){if(e?.name==='TimeoutError'||e?.name==='AbortError')throw Error('creative_timeout_'+(options.schemaName||'intake'));throw e;}
  onUsage(r.usage);return r.response;
 };
 const nuanced=deep&&/אבל|יקר|לא בטוח|לא יודע|צריך לחשוב|לא עובד|נכוו|מאוכזב|לא משתלם/u.test(input);
 let first=await call('',{reasoning:nuanced?'medium':'low',maxTokens:nuanced?3500:1800,timeoutMs:nuanced?26000:initialTimeout});
 first=prematureScript(state,input,first);
 if(first?.intent!=='script'){
  if(first?.intent!=='stop'&&!shortChat(first?.reply)){
   first=await call('המענה הקודם לא עמד במגבלת שיחת וואטסאפ. עני מחדש, עד 25 מילים ו-200 תווים, ורק שאלה אחת אם נחוצה. אל תכתבי תסריט במענה.',{reasoning:'low',maxTokens:1800});
   first=prematureScript(state,input,first);
  }
  if(first?.intent!=='script')return turn(state,input,first);
 }
 const customerFacts=briefReadiness(state,input,first).state.facts;
 const factMode=deep&&['offer'].every(k=>customerFacts[k])&&[customerFacts.audience,customerFacts.differentiator].some(Boolean)&&[customerFacts.cta,customerFacts.goal].some(Boolean);
 const room=await call(ROOM_RULE+(factMode?FACT_BANK_RULE:''),{schema:factMode?FACT_ROOM_SCHEMA:ROOM_SCHEMA,schemaName:'noa_creative_directions',reasoning:deep?'medium':'low',maxTokens:factMode?10000:deep?6000:4000,timeoutMs:factMode?57000:deep?44000:22000,creativeData:{customer_facts:customerFacts}});
 if(factMode&&!validFactBank(room.fact_bank,customerFacts))throw Error('creative_room_invalid:fact_bank');
 if(!validRoom(room))throw Error('creative_room_invalid:structure');
 const candidates=[],rejected={format:0,length:0,guard:0};
 for(const [i,d] of roomDirections(room).entries()){
  const script=d.script.trim();
  if(!spokenOnly(script)||noGenericHook.test(script)){rejected.format++;continue;}
  const words=script.split(/\s+/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
  if(words<70||words>100){rejected.length++;continue;}
  // Do not reject a strong script just because the writer punctuated the internal hook
  // differently. The independent reader must still cite exact actual text.
  try{const outcome=turn(state,input,{...first,script,reply:''});candidates.push({index:i+1,script,mechanism:d.mechanism,outcome});}catch{rejected.guard++;}
 }
 if(!candidates.length)throw Error('creative_room_invalid:format_'+rejected.format+'_length_'+rejected.length+'_guard_'+rejected.guard);
 // A fresh model context only receives the spoken words. Never include the customer brief, model history or intended mechanism.
 const blindMessages=[{role:'system',content:BLIND_RULE+(factMode?FACT_MIDDLE_RULE:'')},{role:'user',content:JSON.stringify(candidates.map(({index,script})=>({index,script})))}];
 let judge=await call('',{schema:factMode?FACT_JUDGE_SCHEMA:JUDGE_SCHEMA,schemaName:'noa_creative_final',reasoning:deep?'medium':'low',maxTokens:deep?5200:3200,timeoutMs:deep?40000:22000,blindMessages});
 const facts=candidates[0].outcome.state.facts;
 let reason=judgeReason(judge,candidates,{offer:facts.offer?.value,cta:facts.cta?.value},factMode);
 // In deep mode only, if there is genuine time left, make one more actual editorial attempt.
 // Keep the same blind context and the same quality threshold. No indefinite retries.
 if(deep&&reason&&['judge_scores','judge_declined','judge_turns','judge_quotes','judge_middle_generic','judge_middle_evidence'].includes(reason)&&budgetMs-(Date.now()-start)>18000){
  const again=[...blindMessages,{role:'user',content:JSON.stringify({review_feedback:{reason,previous_scores:judge?.scores||null},instruction:'בחרי מחדש או חזקי את הקופי. אל תוותרי על הרף או על התוכן העסקי. בדקי מחדש את הטקסט הסופי, בלי להמציא עובדות.'})}];
  judge=await call('',{schema:factMode?FACT_JUDGE_SCHEMA:JUDGE_SCHEMA,schemaName:'noa_creative_final',reasoning:'medium',maxTokens:5200,timeoutMs:24000,blindMessages:again});
  reason=judgeReason(judge,candidates,{offer:facts.offer?.value,cta:facts.cta?.value},factMode);
 }
 if(reason)throw Error('creative_quality_gate:'+reason);
 const chosen=candidates.find(c=>c.index===judge.chosen_index),selected=nonempty(judge.final_script)?judge.final_script.trim():chosen.script;
 const output=selected===chosen.script?chosen.outcome:turn(state,input,{...first,script:selected,reply:''});
 output.state.creative={version:output.state.version,mechanism:chosen.mechanism,scores:judge.scores,review:selected===chosen.script?'blind_model_review':'blind_selection_then_rewrite',directions:candidates.length,attempted_directions:roomDirections(room).length,format:'spoken_single_take',quality_profile:deep?'deep':'bounded',fact_bank_rows:factMode?room.fact_bank.length:null,alternatives:factMode?room.fact_bank.reduce((n,x)=>n+x.alternatives.length,0):null,middle_beats:factMode?judge.middle_beats:null,elapsed_ms:Date.now()-start};
 output.analysis.creative=output.state.creative;
 return output;
}
