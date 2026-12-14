import {turn,MODEL} from './noa-revenue-core.js';
import {infer} from './noa-revenue-gateway.js';
const str={type:'string'};
const obj=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
export const ROOM_SCHEMA=obj({directions:{type:'array',items:obj({mechanism:str,hook:str,literal_anchor:str,second_turn:str,visual_payoff:str})}});
export const JUDGE_SCHEMA=obj({chosen_mechanism:str,script:str,first_turn:str,second_turn:str,literal_first:str,literal_second:str,
 scores:obj({specificity:{type:'integer'},surprise:{type:'integer'},clarity:{type:'integer'},voice:{type:'integer'},sell:{type:'integer'}}),ready:{type:'boolean'}});
export const ROOM_RULE=`עכשיו את חדר כותבי קריאייטיב של משרד פרסום ישראלי. הטיוטה הראשונית היא חומר גלם בלבד; אל תשפרי אותה מילולית. המציאי שלושה קונספטים שאינם אותו משפט בניסוחים שונים, לפי מה שהעסק באמת מוכר: (1) ביטוי ששומעים בהקשר אחד ורק בסוף מבינים את הפעולה המסחרית המדויקת; (2) אנלוגיה בלתי צפויה בין מבוכה או מצב אנושי יומיומי לבין פעולה פיזית של השירות; (3) סיטואציה ויזואלית אחת עם היפוך שתופס את הצופה. לפני הכיוונים הגדירי פנימית דבר אחד שהצופה צריך לזכור, ושמרי עליו בכל הכיוונים. הראי פעולה ממשית שהצופה יכול לזהות גם בלי קול, חפץ שיש לו תפקיד, רגע שבו נועה יודעת משהו שהצופה עוד לא קלט, והיפוך שנובע מהשירות ולא רק מגוף או טון. חשבי על מילים בעלות שתי משמעויות בעברית מדוברת, פריט אמיתי מהמקצוע, מה הלקוח צריך ומה גורם לו לקנות. לא רק ״אני אוהבת...״, לא אישה שמכינה מצגת עם קריצה, לא ״הגיע הזמן לפנק את עצמך״, לא בדיחת אבא, לא הבטחת תוצאות, לא בדיחה שמסבירה את עצמה. להוציא מכל כיוון הוק חד שאפשר להגיד בנשימה, עוגן מילולי אמיתי, פאנץ' נוסף שאינו חזרה על הראשון, ותמונה או פעולה שנועה יכולה לבצע מול מצלמה. הרמיזה נשארת מרומזת, לא מינית מפורשת, העסק ברור. בתחום רגיש (ילדים, דת, אבל, בריאות) ההיפוך נקי ולא מנצל מצוקה או מבטיח טיפול. אם העסק ביקש סגנון נקי שמרי על החריפות בלי רמיזה מינית. בדיוק שלושה כיוונים, JSON לפי הסכימה החדשה; לא לענות ללקוח.`;
export const JUDGE_RULE=`את עורכת קריאייטיב ראשית, שופטת את שלושת הקונספטים ואת הטיוטה המקורית לפני שליחה ללקוח. תפקידך לייצר טקסט שבעל עסק לא יכול לקבל בקלות בבקשה כללית מצ'אט. תבחרי את המנגנון הכי ספציפי ומפתיע. כתבי תסריט נועה אמיתי 70–100 מילים: פתיחה של 3–9 מילים, בלי ״אתם מכירים את הרגע״, בלי פתיח נציגת שירות. מהמשפט הראשון נבנית אי-הבנה חכמה, לא סתם גסות; בתוך ארבע שורות מתברר בפירוש מה העסק מוכר. בכל שורה יש מידע, אופי או פאנץ' ולא מילוי. לפחות שני היפוכים שונים: דבר שנשמע בתחילה בעל משמעות אחרת ואז עובד מילולית על המוצר. פאנץ' שני מחזק את הסיפור, לא עוד חזרה על ״כן?״. נועה צינית בביטחון, מדברת בגוף ראשון לפחות פעם אחת, לא איש מכירות, לא שיר חרוזים, לא מונולוג פרסומי גנרי. הסיום נותן לעסק ופעולה אחת ברורה, בלי הבטחת תוצאה, מחיר שהומצא, סיפור לקוח מומצא או קישור. אם שינוי התסריט התבקש, כבד את השינוי. לפני דירוג, קראי את הטקסט בלבד כמו צופה שלא קיבל בריף: מה הוא יכול לראות? מה הוא חושב שמציעים? מה הוא הבין ואז השתנה? איפה צחק, ולא רק חייך? אם הבין רק מהלוגו או היה צריך הסבר לבדיחה, פסלי. דרגי באמת (0–10): ספציפיות, הפתעה, בהירות מוצר, קול דמות, הנעה מסחרית. אל תתני שמונה אוטומטית. אם פחות משמונה באחד מהם, כתבי מחדש לפני החזרה; אם עדיין לא ראוי לספק, ready=false. first_turn ו-second_turn חייבים להיות שתי שורות שונות ומלאות המופיעות בתסריט בדיוק, literal_first ו-literal_second מסבירים פנימית למה כל אחת נכונה על השירות. אלה נתוני QA בלבד ולא תוכן ללקוח. לא לנצל נושא רגיש או להתעלם מהגבולות. JSON לפי הסכימה החדשה בלבד.`;
const nonempty=v=>typeof v==='string'&&v.trim().length>=2;
const noGenericHook=/^(?:ברוכים הבאים|אתם מכירים את הרגע|נמאס לך מ|מחפשים|מחפש|הגיע הזמן|רוצה לשדרג|מגיע לך|תכירו את|בואו נדבר על|כולנו מכירים)/u;
export function validRoom(room){
 return Array.isArray(room?.directions)&&room.directions.length===3&&new Set(room.directions.map(d=>d.mechanism)).size===3&&room.directions.every(d=>['mechanism','hook','literal_anchor','second_turn','visual_payoff'].every(k=>nonempty(d[k])))&&new Set(room.directions.map(d=>d.hook.trim())).size===3;
}
export function judgeReason(j,room){
 if(!j?.ready)return 'judge_declined';
 if(!nonempty(j.script)||!room.directions.some(d=>d.mechanism===j.chosen_mechanism))return 'judge_selection';
 if(noGenericHook.test(j.script.trim()))return 'judge_generic_hook';
 if(!['specificity','surprise','clarity','voice','sell'].every(k=>Number.isInteger(j.scores?.[k])&&j.scores[k]>=8&&j.scores[k]<=10))return 'judge_scores';
 if(![j.first_turn,j.second_turn,j.literal_first,j.literal_second].every(nonempty)||j.first_turn.trim()===j.second_turn.trim())return 'judge_turns';
 const cleaned=s=>s.replace(/\s+/gu,' ').trim();
 const text=cleaned(j.script),a=cleaned(j.first_turn),b=cleaned(j.second_turn);
 if(!text.includes(a)||!text.includes(b)||a.includes(b)||b.includes(a))return 'judge_quotes';
 const first=j.script.trim().split(/\n+/u)[0].split(/[.!?]/u)[0].trim();
 if(first.split(/\s+/u).length>12)return 'judge_hook_length';
 return null;
}
export function validJudge(j,room){return judgeReason(j,room)===null;}
// Only the selected final script goes through the existing commercial safety and factual guards.
// Model grades are not proof of originality or effectiveness.
export async function generateRevenueTurn(state,input,{inferFn=infer,beforeCall=async()=>{},onUsage=()=>{},budgetMs=46000,initialTimeout=14000}={}){
 const start=Date.now();const call=async(rule='',options={})=>{
  const remaining=budgetMs-(Date.now()-start);
  if(remaining<1500)throw Error('creative_deadline');
  await beforeCall();let r;
  try{r=await inferFn(state,input,rule,fetch,null,{...options,timeoutMs:Math.min(remaining,options.timeoutMs||initialTimeout)});}
  catch(e){if(e?.name==='TimeoutError'||e?.name==='AbortError')throw Error('creative_timeout_'+(options.schemaName||'intake'));throw e;}
  onUsage(r.usage);return r.response;
 };
 const first=await call();
 if(first?.intent!=='script'||state.model!==MODEL)return turn(state,input,first);
 const room=await call(ROOM_RULE,{schema:ROOM_SCHEMA,schemaName:'noa_creative_directions',reasoning:'low',maxTokens:2800,timeoutMs:16000,creativeData:{initial_draft:first.script,customer_facts:first.facts}});
 if(!validRoom(room))throw Error('creative_room_invalid');
 const judge=await call(JUDGE_RULE,{schema:JUDGE_SCHEMA,schemaName:'noa_creative_final',reasoning:'low',maxTokens:3000,timeoutMs:22000,creativeData:{initial_draft:first.script,customer_facts:first.facts,directions:room.directions}});
 const reason=judgeReason(judge,room);if(reason)throw Error('creative_quality_gate:'+reason);
 const output=turn(state,input,{...first,script:judge.script,reply:''});
 output.state.creative={version:output.state.version,mechanism:judge.chosen_mechanism,scores:judge.scores,review:'model_review',directions:room.directions.length};
 output.analysis.creative=output.state.creative;
 return output;
}
