/* Noa D's fast paths: act only on clear wording, not guesses about the lead. */
export const TASTE_RETRY='נסי שוב, תכתבי לפי מה שיש';
const norm=s=>s.normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim().toLowerCase();
const reported=/^(?:(?:בדרך כלל|לרוב|תמיד) (?:שואלים|שואלות|שואלים אותי)|(?:הלקוחות|לקוחות|הורים|אנשים) (?:בדרך כלל )?(?:שואלים|שואלות|שאלו))/u;
export const reportedCustomerQuestion=s=>reported.test(norm(s))
  &&/מחיר|כמה (?:עולה|זה עולה|זמן)|משך|שעות|זמינות|מה כלול/u.test(s);
const actionAnswer=/^(?:(?:ש?יזמינ(?:ו|י)|ש?יזמין|להזמין)(?: אותי| אותנו)?(?: (?:ל|ב)אירוע(?:ים)?| (?:ל|ב)יום הולדת)?|בקשת הזמנה|הזמנה ישירה|ש?יפנו (?:אליי|אלי|אלינו|לפרטים)|פנייה לפרטים|ש?ישלחו (?:לי )?הודעה(?: בוואטסאפ)?|ש?יתקשרו(?: אליי| אלי)?)$/u;
const recentQuestionForAction=/מה היית רוצה שמי שצופה יעשה|שיפנו לפרטים, או שכבר יבקשו להזמין|מה הצופה יעשה|מה תרצה שיעשו אחרי/u;
const recentQuestionForAngle=/למי בדיוק מיועד|בשביל מה פונים אליך בדרך כלל|באיזה סוג אירוע|זה לילדים או למבוגרים/u;
export function tasteBriefReply(input,previous){
 const t=norm(input);
 if(recentQuestionForAction.test(previous)&&actionAnswer.test(t))return {field:'cta',quote:input,value:input};
 if(recentQuestionForAngle.test(previous)&&/^ימי הולדת לילדים$/u.test(t))return {field:'audience',quote:input,value:input};
 return null;
}
export function tasteQuestion(missing,facts){
 if(missing==='offer')return facts?.audience
  ? 'מה אתה מציע להם בפועל? מספיק שם השירות.'
  : 'מה תרצה לפרסם? מספיק שם של שירות אחד.';
 if(missing==='angle')return 'בשביל מה פונים אליך בדרך כלל? מספיק משפט אחד.';
 return 'שיפנו לפרטים, או שכבר יבקשו להזמין?';
}
export function tasteObjection(input){
 const t=norm(input);
 if(t.length>130||t.includes(' אבל ')||reportedCustomerQuestion(input))return null;
 const make=(kind,reply,hypothesis)=>({intent:'reply',reply,facts:[],objection:{kind,quote:input,hypothesis}});
 const take=(reply)=>({intent:'reply',reply,facts:[]});
 if(/^(?:כמה (?:זה )?עולה|מה המחיר|כמה עולה סרטון|כמה את לוקחת)$/u.test(t))
  return take('590 ₪ לסרטון מוכן. קודם אני כותבת לך תסריט בחינם. רק אם הוא מתאים לך ואתה מאשר, עוברים לתשלום.');
 if(/^(?:יש לי (?:chatgpt|צ אט ג י פי טי|צ אט ג י פ י טי|צ׳אטג׳יפיטי)(?: (?:בשביל התסריט|אני יכול(?:ה)? (?:לעשות )?לבד|למה שאשלם לך 590 שקל|למה לשלם לך|למה לי לשלם))?|אני יכול(?:ה)? (?:לכתוב|לעשות) (?:את זה )?לבד (?:ב|עם )chatgpt)$/u.test(t))
  return make('fit','אם חסר לך רק תסריט, ChatGPT יכול להספיק. אצלי אתה מקבל סרטון מוכן שאני מגישה ועורכת, בלי להצטלם בעצמך.','יש לו דרך לכתוב טקסט; לא ברור אם הוא צריך גם הפקה.');
 if(/^(?:יקר לי(?: מדי)?|זה יקר(?: לי| מדי)?|(?:590|590 שקל|590 ₪)(?: זה)? יקר(?: לי| מדי)?|לא שווה 590)$/u.test(t))
  return make('price','זה חורג מהתקציב, או שפשוט לא ברור עדיין מה מקבלים ב־590 ₪?','נאמר שיקר; לא ברור אם מדובר בתקציב או בערך.');
 if(/^(?:יש לי \d{2,4}(?: שקל(?:ים)?)? (?:גג|מקסימום|אין לי יותר(?: מזה)?)|(?:התקציב שלי|מקסימום) \d{2,4}(?: שקל(?:ים)?)?)$/u.test(t))
  return make('price','המחיר קבוע: 590 ₪ לסרטון. אם התקציב נמוך מזה, לא נלחץ.','הלקוח ציין תקרת תקציב.');
 if(/^(?:כבר עשיתי סרטון ולא יצא מזה כלום|ניסיתי (?:פרסום|מודעה)(?: בעבר)? ו(?:זה )?לא עבד|שרפתי כסף על פרסום)$/u.test(t))
  return make('risk','לא הגיעו פניות, או שהגיעו ולא הפכו להזמנות? אלה שתי בעיות שונות.','הוא מציין אכזבה מפרסום קודם; שלב הכשל אינו ידוע.');
 if(/^(?:צריך לשאול את השותף שלי|אני צריך לדבר עם השותף|אני צריך לשאול את השותף)/u.test(t))
  return make('decision','תעביר לו ככה: תסריט בחינם. רק אם מאשרים אותו, סרטון מוכן ב־590 ₪. אתה לא צריך להצטלם.','יש החלטה משותפת; לא ידוע מה עמדת השותף.');
 if(/^(?:אני בזום(?: עכשיו)?(?: נדבר(?: בהמשך| אחר כך)?)?|נדבר(?: בהמשך| אחר כך) אני בזום|אין לי זמן עכשיו)$/u.test(t))
  return make('delay','בכיף. נמשיך כשתתפנה.','כרגע לא פנוי; אין להסיק למה או האם יחזור.');
 return null;
}
