import { NOA_PERSONA } from './persona.js';
import { TASTE_SCRIPT } from './taste.js';

export const NOA_EXAMPLES_VERSION='noa-fictional-examples-v1';
// Mock examples for C only. None are designated approved production references.
const BANK=[
 {id:'gear',sector:/מנעול|צילינדר|דלת/u,kind:'process',mechanism:'חפץ בתפקיד מפתיע',fact:'מנעולן מאבחן לפני החלפה',line:'המפתח לא מסתובב? הוא לא הגיש מכתב התפטרות. קודם בודקים מה תקוע.',flat:'בודקים לפני שמחליפים.'},
 {id:'passport',sector:/מזווד|טרולי|כבודה/u,kind:'constraint',mechanism:'מילה בשני הקשרים',fact:'מתקנים גלגלי מזוודה בלי לקנות חדשה',line:'הגלגל פרש. לא צריך לפטר את כל המזוודה.',flat:'מחליפים רק את הגלגל.'},
 {id:'curtain',sector:/וילונ|וילון|הצללה|תריס/u,kind:'material',mechanism:'תוצאה מוחשית בתור עקיצה',fact:'בד האפלה בחדר שפונה מזרחה',line:'בשש בבוקר השמש תגיע כרגיל. מהיום היא מחכה בחוץ.',flat:'הווילון מיועד לחדר שפונה מזרחה.'},
 {id:'keynote',sector:/פסנתר|כלי נגינה|כוונון/u,kind:'process',mechanism:'היפוך של תווית',fact:'מכוונים פסנתר קיים בבית',line:'הדו שלכם יצא מהבית. אין צורך להוציא גם את הפסנתר.',flat:'מכוונים את הפסנתר אצלכם בבית.'},
 {id:'invite',sector:/דפוס|הזמנ.{0,7}חתונ|הדפסה/u,kind:'constraint',mechanism:'ניגוד יבש בין עולמות',fact:'אפשר להדפיס יחידה אחת לפני הזמנת כמות',line:'עוד לא הזמנתם אולם? דווקא את ההזמנה אפשר לנסות בלי להתחייב למאתיים איש.',flat:'אפשר לראות דוגמה מודפסת לפני ההזמנה.'},
 {id:'sofa',sector:/רפד|ספה|כורסת|כורסה/u,kind:'material',mechanism:'חפץ בתפקיד מפתיע',fact:'מרפדים מחדש כורסה שהלקוח מביא',line:'היא שמעה הכול בסלון. מגיע לה שתחליפו לה את הכיסוי, לא את המשפחה.',flat:'אפשר לרפד מחדש את הכורסה הקיימת.'},
];
const norm=s=>String(s??'').normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim().toLowerCase();
export function personaExamples(ledger){
 const text=Object.values(ledger).map(v=>v.value).join(' ');
 if(!ledger.specific_detail&&!ledger.differentiator)return [];
 const detail=ledger.specific_detail?.value||ledger.differentiator?.value||'';
 const kind=/בלי|ללא|רק |במקום/u.test(detail)?'constraint':/לפני|אחרי|שלב|מחבר|בודק/u.test(detail)?'process':'material';
 const ranked=BANK.filter(item=>!item.sector.test(text)).sort((a,b)=>Number(b.kind===kind)-Number(a.kind===kind));
 const chosen=[];
 for(const item of ranked){
  if(!chosen.some(x=>x.mechanism===item.mechanism))chosen.push(item);
  if(chosen.length===2)break;
 }
 return chosen.map(({id,mechanism,fact,line,flat})=>({id,mechanism,fact,line,flat}));
}
const grams=(s,n)=>{const w=norm(s).split(' ');return new Set(w.slice(0,Math.max(0,w.length-n+1)).map((_,i)=>w.slice(i,i+n).join(' ')));};
export function copiesPersonaExample(script,examples){
 const seen=grams(script,5);
 return examples.some(x=>[...grams(x.line,5)].some(g=>seen.has(g)));
}
const SCRIPT=`משימה: טקסט מדובר אחד לנועה, 70–100 מילים, בלי כותרת, סוגריים, סצנה, כתוביות או הוראות בימוי. עובר במלואו ברדיו.
התחילי לא מפאנץ׳ אלא בעובדה אחת מסחרית מה-ledger. בחרי דבר שאיש לא ישים לב אליו עד שללקוח יש בעיה: פעולה, מגבלה, חפץ או ציפייה. מפה כתבי שורת אמצע שסוגרת את הפער בין מה שנדמה שקורה למה שבאמת מוצע. כתבי שורה שנייה רק אם יש לה מקור עצמאי והיא מוסיפה מעשה אחר, לא כדי למלא מכסה. ב-middle החזירי שורה אחת או שתיים, עם fact_key מדויק וציטוט line שיופיע כלשונו ורק באמצע. עובדה בלי תפנית יכולה להיאמר ישירות; פאנץ׳ בלי עובדה לא שווה מקום.
בחרי פתיח קצר שנשמע כמו התחלה של משהו אחר, ואז הפעולה או המוצר האמיתיים משנים את הפירוש מוקדם. בלי להצהיר שהייתה בדיחה, בלי לספר למה היא עובדת. דברי לקהל ולא על קהל, בלי לפרט רשימת תכונות. אם אפשר להעביר את הפאנץ׳ לעסק זר בלי שינוי, נסי שוב. טיפת חוצפה כשזה טבעי, לא רמיזה בכוח; בתחום רגיש או אם הלקוח ביקש — נקי.
סגרי בפעולה אחת מן הבריף. אם אין ערוץ מאושר, התייחסי לפנייה לפרטים בלי להמציא ערוץ; בלי מחיר, תוצאה, מיקום, גורם שלישי, הבטחה או עדות שלא נמסרו. אם הוצעו דוגמאות, הן מדגימות את המרחק בין שורה שטוחה לתפנית בלבד; אין להעתיק מילים, חפצים, ענף או מהלך אם אינו מתאים. החזירי JSON לפי הסכימה.`;
export const personaScriptMessages=(strategy,data,examples,{taste=false}={})=>[
 {role:'system',content:[NOA_PERSONA,SCRIPT,...(taste?[TASTE_SCRIPT]:[]),'נקודת מוצא לקריאה זו: '+strategy,
   ...(examples.length?['דוגמאות בדיוניות להמחשת מנגנון בלבד:\n'+JSON.stringify(examples)]:[])].join('\n\n')},
 {role:'user',content:JSON.stringify(data)}
];
