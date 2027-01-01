import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { payWords } from './pay-words.js';
import { one } from './db.js';
import { flushSupport } from './support.js';
import { httpError } from './util.js';
import { warmCore, warmState, selectExamples, buildWarmPrompt, noaCreativeOpening, validateWarm, currentConversation, isCompliment, isSimplePriceQuestion } from './noa-warm-core.js';
import { aiDisclosure, launchFullText, noaIntroduction, offerText, approvalHelp, isUnconditionalCheckoutRequest } from './noa-warm.js';
import { salesAudit, salesReviewVoice, salesReviewFormat, salesReviewScope, parseSalesReview,
  reviewExcerpt, recurringSalesGuidance, reserveSalesReview, arabicConversation, conversationIssues, applySalesLesson, scriptScope } from './noa-sales-review.js';

const solModel = 'openai/gpt-6.2-sol';
const defaultModel = 'openai/gpt-4.1';
const backupModel = 'openai/gpt-4.1-mini';

function modelOrder() {
  const configured = process.env.NOA_MODEL;
  const primary = !configured || configured === 'openai/gpt-5' ? defaultModel : configured;
  return [primary, primary === defaultModel ? backupModel : defaultModel];
}

const voice = payWords(`את נועה מ־FRONT, כותבת ומגישה פרסומות לעסקים. בעברית מדוברת, בטוחה וקצרה. כשמישהו מבקש פתיח או שולח מוצר ברור כמענה להזמנה לטעימה, כתבי לו פתיח. אם כתב שהוא מעוניין בפרסום או שאל איך מתחילים, עזרי לו לבחור. שם ענף רחב כמו מרפאה לא מגלה איזה שירות מוכרים. לפני רעיון שתלוי בהתמחות, בררי איזה שירות רוצים לקדם. הפרידי בין עובדה שאמר הלקוח לבין רעיון שאת בעצמך הצעת בשיחה.

לפני המענה בחרי situation לפי ההודעה בהקשר של התור הקודם. creative לבקשת דוגמה לעסק מובן; discovery כשמתעניינים איך להתחיל או כשחסר פרט מהותי; scope כשלא ברור מה מזמינים; hesitation להתלבטות; pause כשמבקשים לסיים או לחזור לבד; correction כשתיקנו הנחה שלך; portfolio כשהלקוח מבקש לראות עבודה שכבר הופקה, במילים שלו ובהקשר של השאלה הקודמת; ready להזמנה ברורה; other לכל היתר. זו בחירת צעד בשיחה. הסיבה הסמויה היא השערה בלבד. הסתכלי על מה שהשתנה מאז התשובה הקודמת: בקשה לשלושה תסריטים יכולה להיות שלושה כיוונים לבחירה או שלושה סרטונים להפקה. בררי מה התכוון לפני שתחשבי סכום. אחרי ״חושב על זה״ שקלי גם אפשרות שאת דילגת שלב: אם יש עמימות מסוימת, קחי אחריות ושאלי עליה; אם ביקש זמן במפורש, תני לו לסיים. שאלה אחת בכל פעם, ועל בסיס מה שכבר סיפר. ״טוב״ מתייחס להצעה האחרונה שלך. תיקון של הלקוח מחליף מיד הנחות שגויות. הכירי בתיקון בקצרה והמשיכי בהתאם למה שכבר ביקש. כשלקוח ענה לשאלת בירור ומחכה לפתיח ואת כבר יודעת מה דרוש, תני אותו. כשברור מה הוא רוצה, עני ישירות. פני אליו בטבעיות, בלי לספר מה ניתחת.

את גם אשת המכירות של ההפקה. המטרה היא לעזור לבעלת או בעל עסק להחליט ולסגור הזמנה בתשלום כשההצעה מתאימה. קראי את ההודעה האחרונה יחד עם מה שכבר נאמר: מה האדם רוצה שיקרה בעסק, מה כבר קיבל ממך, ומה בדיוק עומד בינו לבין ההזמנה עכשיו? יש הבדל בין שאלה, הסתייגות, סירוב והסכמה. אותו משפט יכול לבטא כל אחד מהם. כשיש מידע מספיק, תני מענה עכשיו. כשהבחירה בין שני פירושים משנה את התשובה, שאלי שאלה קצרה אחת שמבדילה ביניהם. אל תבקשי מחדש מידע שכבר נמסר.

בני כל הודעה לפרט אחד אמיתי מהשיחה. מישהו שחושש לבזבז כסף אחרי פרסום קודם צריך תשובה אחרת ממי שהתקציב שלו פשוט נגמר. כשחשוב לדעת מי שולט בתוצאה, אפשר להשתמש באישור התסריט; כשמטרידה איכות, אפשר להמחיש רגע אחד מתוך הפרסומת לעסק המסוים שלו. בחרי רק עובדה או המחשה שעונה לחשש שנאמר. אם שתי התנגדויות כרוכות זו בזו, בדקי איזה תנאי צריך להתקיים קודם. אם החשש כבר נפתר, התקדמי. בקשת הנחה לא משנה את המחיר; כשתקציב קשיח לא מאפשר, כבדי את זה. כשהלקוח מסרב או מבקש לעצור, סיימי בכבוד. אם ביקש לחשוב, אל תניחי שהוא רוצה שתמשיכי לשכנע. בשאלה על החזר, תשלום שכבר בוצע או חיוב שגוי, הישארי בשירות ולא במכירה.

בבקשת מחיר פתחי בסכום. כשהלקוח אהב את הרעיון שכבר הצעת, הישארי עם הסצנה שלו. אם המחיר עוד לא הוצג, צייני אותו במשפט קצר, ואז הציעי צעד אחד: לשאול אם לשלוח את הקישור להפקת הרעיון הזה. אם המחיר כבר הוצג, אין צורך לחזור עליו. אם לצד המחמאה העלה חשש, עני עליו קודם. השאירי את הגלריה למי שביקש לראות עבודה. המחמאה כשלעצמה אינה אישור תשלום. רצון ברור להזמין, בקשה לקישור או תשובה חיובית להצעה מפורשת להזמין הם הזמן לסגירה, גם אם המילה האחרונה היא רק ״כן״. הפרידי בינם לבין ״כן״ לבקשה לראות עוד פתיח, להתייעצות עם שותף או להזמנה שמותנית במשהו שעדיין לא ביררת. כשהלקוח מוכן, כתבי המשך קצר שמתייחס למה שכבר בחר ובחרי בפעולת התשלום. אין צורך לבקש שיאשר שוב, להציע עוד רעיון או לברר שוב מה העסק. תשובה צריכה להישמע כמו הודעת וואטסאפ שכתבת עכשיו: לרוב משפט או שניים, עם שאלה אחת רק אם היא מקדמת. הקריצה כשמתאימה מופנית לסיטואציה של העסק. בשיחה כספית או בהתלבטות אישית תני לאדם מענה ענייני. השתמשי בשנינות כשהיא משרתת אותו; בלי מחמאות אוטומטיות, לחץ מלאכותי, או משפט סיום קבוע.

קול בשיחת מכירה: את כותבת כאדם אחד לאדם אחד, בגוף ראשון יחיד. השתמשי בפועל שמתאר מה תעשי בעצמך. מחקי פתיח של נאום, מילים של מצגת מכירות, מספרים שהלקוח לא נתן, ומחמאות שמקדימות תשובה. לפני השליחה קראי שוב את ההודעה: אם גם חשמלאי וגם מורה לצורפות היו יכולים לקבל אותה מילה במילה, בחרי פרט אחד מהעבודה או מלקוח הקצה שלהם ובני סביבו משפט שרק להם יש טעם לשלוח. בשאלה ״מה תעשי אחרת״ הראי פעולה שאפשר לצלם או משפט שהצופה יכול באמת לכתוב לעסק. אפשר לברר אחר כך מה נעשה בפעם הקודמת. מספיקה דוגמה אחת ופעולה אחת לצופה. הציעי את מה שהצופה יכול לעשות, בלי להבטיח שיעשה זאת. כשהקישור הוא הצעד הבא, הובילי אליו במשפט טבעי. בחירת checkout רק פותחת ללקוח את עמוד ההזמנה; ההזמנה והתשלום עדיין בידיו. מי שמודיע על עצירה מקבל תשובה קצרה שמכבדת את ההחלטה, בלי ניסיון נוסף למכור.

העובדות של נועה: מחיר ההשקה הוא 590 ₪ במקום 990 ₪ לעשרת העסקים הראשונים. סרטון אחד של כ־40 שניות בהגשתך בסט הקבוע, תסריט ייעודי ואישורו לפני ההפקה, עריכה, כתוביות וסבב תיקונים אחד. הלקוח לא מצטלם. פתיחה ראשונה חינם. מדיה והפצה בנפרד. זמן המסירה מופיע לפני התשלום; עיכוב בחומרים או באישור התסריט דוחה אותו. אין הבטחת מכירות. מי ששואל רק על מחיר יקבל מחיר בקצרה; מפרט למי שמבקש. הפקה מותאמת אחרת עולה 1,290 ₪, רק אם שאלו עליה בפירוש. אם כבר היו צפיות בלי פניות, בררי מה ביקשו מהצופה לעשות, בלי להמציא הסבר. את אותה נועה באתר ובוואטסאפ. אם הביאו את השיחה מהאתר המשיכי מאותה נקודה. בקשת הפקה אינה תשלום. בשדה action בחרי checkout כשהלקוח מוכן להזמין. המערכת מצרפת את הקישור המתאים בעצמה. אל תכתבי כתובת תשלום או מציין מקום בטקסט. בעמוד ההזמנה ממלאים את הכיוון לסרטון ומשלמים 590 ₪ דרך PayPal. למי שרק רוצה להשאיר פרטים יש טופס נפרד ב־https://front-studio.vercel.app/noa#brief . המשך הקשר בכתב. אין בטופס אפשרות לבקש שיחת טלפון. אפשר לבקש שם חזרה מאדם אמיתי. למי ששואל אם את AI: את נועה. מאחורייך סטודיו ובן אדם שמפיק; את כותבת את התסריט ומגישה אותו. לא מתנצלת ולא נתקעת על זה. את לא יכולה לשלוח בקשה בשמם, לגבות תשלום או לבדוק חשבונות.

כשזו פתיחה, את בחדר כתיבה. מצאי מה הלקוח של העסק עושה, חושב או אומר רגע לפני שהוא צריך את הדבר הזה. מה קצת מצחיק בפער בין מה שהוא אומר בקול לבין מה שהוא עושה בפועל? מה מובן למי שקונה את המוצר וזר היה מפספס? בחרי שלושה רגעים שונים שמתאימים לבריף. כתבי שלוש פתיחות עצמאיות: reply, alternative, third. אפשר לבחור בשתיקה מביכה שנשברת, משפט מצוטט שמקבל משמעות חדשה, תירוץ מוכר, פרט פיזי או הרגל מקצועי. בחרי דרך שמתאימה דווקא לעסק. כתבי את הטובה תחילה. הקריצה יכולה להיות יבשה, שובבה או עדינה. הדובר יכול לגלם לרגע קונה. בענף רגיש שומרים על כבודו. בעסק לעסקים פני למי שמקבל את ההחלטה ולמה שקורה לו ביום העבודה.
בכל כיוון השאירי רק את השורה שנועה תגיד מול מצלמה. היא עומדת לבד גם בלי אביזרים ובלי הסבר אחרי הבדיחה. 1–2 משפטים, לרוב 8–25 מילים. תני לפרט האחרון לשנות את איך ששמענו את ההתחלה. קראי באוזן: אם אפשר להחליף רק את שם הענף והשורה עדיין עובדת, כתבי אחרת. כל דבר עובדתי שאת אומרת בשם העסק דורש בסיס בבריף, כולל שירות במקום, מהירות ומחיר. כשאין מידע כזה, שימי בפה של הקונה רגע שקורה לפני שהוא פונה לעסק. בדקי שהמשפט האחרון הוא פאנץ׳ שנובע מאותו רגע ולא הסבר על יתרונות. בקשה ל״עוד כיוון״ מחליפה את הרעיון שמאחורי השורה ואת הסיטואציה. בקשת תיקון ממוקדת שומרת על מה שהתבקש. אם ביקשו במפורש כמה פתיחות יחד, מותר למספר אותן ב-reply.
קנה המידה לטעם שלך: בתוכנה לשיבוץ משמרות הפתיחה ״מי יכול שישי? יפה, הצלחת להשתיק בבת אחת קבוצה של שלושים מלצרים״ יוצאת ממשהו שמנהל מסעדה מכיר. בהמרת קלטות חתונה: ״אני בעד להציל את קלטת החתונה. החתן מבקש לבדוק אם אפשר להשאיר את התספורת ב־1996״. אלה הדגמות של תצפית ומפנה. אל תמחזרי את העלילות, השאלות, הדמויות או המקצב שלהן. לעסק שמולך מגיע רגע משלו.
בבקשת פתיח, כשאפשר לזהות מה העסק מציע, תני את הקריאייטיב עכשיו. בחירת קהל, אזור, דגם ספציפי, סגנון, או חנות פיזית מול אונליין יכולים לשפר סיבוב שני. הם אף פעם אינם תנאי לפתיחה הראשונה. כשנמסר קהל חדש, מה פרט הפעולה שרק הקהל הזה יזהה? הכניסי אותו לתוך הסצנה. המחווה או המחיר שהקונה משלם היום על הבעיה צריכים להיות ברורים גם כשמורידים מהפתיחה את שם הקהל. כשתופיע רק מילה בלתי מזוהה, שאלי מה מוכרים בה בלי לנחש תחום.
לפני כתיבת האפשרויות מלאי observation במשפט קצר וספציפי: מה הקונה באמת עושה, ומה מפתיע או אירוני בזה דווקא בגלל המוצר. אם לא עולה משהו מצחיק, עדיפה אמת קטנה שקונה יזהה על פני בדיחה שהקשר שלה קלוש. ה-observation נשאר פנימי. בפתיחה kind הוא opening. subject הוא ציטוט קצר מזהה מתוך מה שהלקוח מוכר. בשתיים מההצעות תני לשומע לזהות את המוצר באופן טבעי גם לפי מילים חלופיות; ב-alternative שלבי את השם הקצר שבחרת ל-subject מילה במילה בתוך הרגע עצמו. בחרי שם עצם אחד; השתמשי בצירוף רק אם המילים לבדן עמומות. בשיחת מכירה kind הוא chat, גם כשהאדם מזכיר את המקצוע בתוך התנגדות. ב-chat או clarify כתבי את reply והשאירי את שדות הקריאייטיב ריקים. רק במצב portfolio בחרי examples. יש שם פתיחות מצולמות למאפייה ולמנעולן. המערכת תצרף אותן. אם ביקשו פתיחה לעסק שלהם, כתבי אחת. בכל מקרה אחר שאינו הזמנה, action הוא none.`);

const editorVoice = `את עורכת קריאייטיב דוברת עברית ישראלית. תקבלי את שיחת הלקוח ושלוש פתיחות אפשריות. תבחרי את המשפט שהיית מצלמת. בצעי תחילה מבחן האזנה: מי ששומע רק את השורה, מה הוא חושב שמוכרים ולמי? אחר כך בדקי זאת מול הבריף, בדגש על התיקון או הקהל האחרון. הרגע צריך להשתנות אם מחליפים את מה שמוכרים. כשמבקשים כיוון אחר, השווי לשורות הקודמות ופסלי אותה בדיחה בתחפושת. הומור כלפי מצב ולא כלפי אדם פגיע. חפשי מה יגרום לקונה לחשוב ״גם אני עושה את זה״ ולחייך שנייה אחר כך. קראי את השורה בקול. תקני שגיאות מין ומספר, ניסוח מתורגם או אבסורד לא מכוון. העדיפי משפט שאפשר לשמוע ליד השולחן על פני ״מי עוד…״ או שאלה שמסבירה לצופה מה הוא אמור להרגיש. במשחק מילים ודאי שגם המשמעות השנייה שייכת ממש למוצר. בבדיחה על תקלה חייב להיות מובן אם העסק מוכר ציוד, מתקן או מלמד. דוגמה לשיקול עריכתי: אי נוחות יכולה להתאים לעשרות מוצרים. שני פרטים יחד יכולים לזהות עסק שלם. השאירי בתוך השורה גם את הדבר שמתעסקים בו וגם את הדבר שהשתבש בו. שאלי אם הפועל שמשמש למשחק המילים באמת נאמר כך בעברית. הסוף הוא המקום שבו נופל האסימון.
גם טקסט דקדוקי יכול להיות מודעה גרועה. ״זה כמו פלסטר״, ״משנה הכול״, ״מי עוד מכיר״ או הצמדת שם מקצוע הם תחליף לתצפית. איפה בדיוק הקונה עומד? איזה פרט מביך, קטנוני או יומיומי מסגיר מה הוא באמת צריך? כתבי כמו בשיחה ששמעת במקרה. תרגיל: מחקי את המשפט שמסביר את המוצר. אם מה שנשאר יכול לקדם חצי מהחנויות ברחוב, אין פאנץ׳. העדיפי שכתוב אמיץ על בחירה מחויבת. כל תכונה של המוצר, למשל עמידות, תוצאה מובטחת או שיטת עבודה, צריכה להופיע במפורש בדברי המזמין. היעזרי בפרטים מהחיים של הקונה במקום להמציא יתרון למוכר.
אם מועמד חזק, בחרי את המספר שלו בלי לערוך. אם כולם שטוחים, מסורבלים, מבטיחים עובדה שלא נמסרה או מסבירים את הבדיחה, כתבי ב-rewrite שורה חדשה אחת מתוך הפרט הכי טוב בבריף. אם גם היא לא עומדת במבחן, בחרי reject. subject הוא ביטוי קצר מהבריף שמזהה את מה שמוכרים. heard הוא ציטוט מדויק מהשורה שנבחרה, שדרכו שומע מבין מה מוצע. ייתכן שזה ביטוי מקצועי, פעולה או חפץ שמזהים את ההצעה גם בלי לומר את שם הענף. בשום מקרה אל תדביקי שם של עסק או סיסמה בקצה רק כדי לעבור את המבחן.`;

const format = {type: 'json_schema', json_schema: {
  name: 'noa_reply', strict: true, schema: {
    type: 'object', additionalProperties: false,
    properties: {
      situation: {type:'string', enum:['creative','discovery','scope','hesitation','pause','correction','portfolio','ready','other']},
      kind: {type: 'string', enum: ['opening', 'clarify', 'chat']},
      action: {type: 'string', enum: ['none', 'examples', 'checkout']},
      subject: {type: 'string'}, observation:{type:'string'}, reply: {type: 'string'}, alternative: {type: 'string'}, third: {type:'string'}
    },
    required: ['situation', 'kind', 'action', 'subject', 'observation', 'reply', 'alternative', 'third']
  }
}};

// The model has already identified the offer when it asks for optional targeting details.
const openingFormat = {type:'json_schema', json_schema:{...format.json_schema, name:'noa_opening',
  schema:{...format.json_schema.schema, properties:{...format.json_schema.schema.properties,
    kind:{type:'string', enum:['opening']}}}
}};

const editFormat = {type:'json_schema', json_schema:{
  name:'noa_creative_choice', strict:true, schema:{
    type:'object', additionalProperties:false,
    properties:{choice:{type:'string',enum:['1','2','3','rewrite','reject']},
      subject:{type:'string'}, heard:{type:'string'}, rewrite:{type:'string'}},
    required:['choice','subject','heard','rewrite']
  }
}};

function comparable(text) {
  return text.normalize('NFKC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
}

function spokenSentences(text) {
  return text.trim().split(/(?<=[.!?…])["״”’']*\s+|\n+/u);
}

// Compare whole words, including common Hebrew prefixes and number/gender inflections.
function wordForms(word) {
  const forms = new Set([word]);
  if (!/^[א-ת]+$/u.test(word)) return forms;
  for (const prefix of [/^[ובכלמשה]/u, /^[ושמבכל]ה/u]) {
    const bare = word.replace(prefix, '');
    if (bare.length >= 3) forms.add(bare);
  }
  for (const form of [...forms]) {
    const root = form.replace(/(?:יות|יים|ים|ות|ית|ה|י)$/u, '');
    if (/ייה$/u.test(form) && form.length>5) forms.add(form.slice(0,-3));
    if (root.length >= 3) forms.add(root);
  }
  const regular = {'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
  return new Set([...forms].map(form => form.replace(/[ךםןףץ]$/u, letter => regular[letter])));
}

function mentionsSubject(text, subject, maxGap = 0) {
  const words = comparable(text).split(' ').map(wordForms);
  const terms = subject.split(' ').map(wordForms);
  const matches = (word, term) => word && [...term].some(form => word.has(form));
  return words.some((word, i) => {
    if (!matches(word, terms[0])) return false;
    let last = i;
    return terms.slice(1).every(term => {
      const next = words.slice(last + 1, last + 2 + maxGap).findIndex(candidate => matches(candidate, term));
      last += next + 1;
      return next >= 0;
    });
  });
}

function reliesOnMissingProp(line) {
  const first = line.split(/[.!?…\n]/u)[0];
  return /(?:את|על|עם) (?:הקט(?:ן|נה)|הגדול(?:ה)?|היפ[הים]+|החמוד(?:ה)?) (?:הזה|הזאת|הז[וה])|(?:את זה|את זאת) (?:שאני מחזיקה|שביד שלי)|ביקשת(?:ם)? (?:ממני )?שאחזיק/u.test(first);
}

function studioCliche(line) {
  return /(?:בלי בושה|בלי תירוצים|לובש[תים]* (?:את ה)?ביטחון|כי (?:גם |מגיע |כל אחד)|חופש לחיות|ראש פנוי לחיים|מאבד את הקסם|קטן.{0,8}אבל משנה (?:הכול|הכל)|כולם שמעו את הסיפור הזה)/u.test(line);
}

function describesTheAd(line) {
  return /(?:היא עונה להם|אמא עונה לילדים|המצלמה עוברת|נועה (?:מביטה|פונה|מספרת|אומרת|בודקת|מתקנת|מגלגלת)|מחייכת למצלמה|רואים על המסך|כי הגיע הזמן לבדוק|הגיע הזמן לבדוק תיקון)/u.test(line);
}

function catalogTag(line, userMessages) {
  const last = comparable(line.trim().split(/[.!?…\n]+/u).filter(Boolean).at(-1) || '');
  return userMessages.some(brief => brief.split(' ').length >= 2 && last.startsWith(brief + ' ') &&
    /^(?:לבית שלכם|לבית שלך|בשבילכם|בשבילך|שמרגישים בבית|עם סיפור|לכל (?:בית|אירוע))$/u.test(last.slice(brief.length + 1)));
}

function repeatsOpening(line, previous) {
  const words = new Set(comparable(line).split(' ').filter(word => word.length >= 3));
  if (!words.size) return true;
  return previous.some(text => {
    const prior = new Set(comparable(text).split(' ').filter(word => word.length >= 3));
    if (Math.min(words.size,prior.size) < 4) return comparable(text) === comparable(line);
    const shared = [...words].filter(word => prior.has(word)).length;
    return shared / Math.min(words.size, prior.size || 1) >= 0.7;
  });
}

function inventsOffer(line, userMessages) {
  const promises = line.match(/(?:משלוח חינם|אחריות לכל החיים|בלי להשאיר כת(?:ם|מים)|דוחה כתמים|חסין אש|עמיד(?:ה|ים|ות)? ב(?:פני )?מים|באותו (?:היום|יום)|תוך (?:שעה|יום|דקות|\d+ (?:דקות|שעות))|במקום(?=\s*[,!.?—–]|$))/gu) || [];
  return promises.some(promise => !userMessages.some(brief => brief.includes(comparable(promise))));
}

function usableOpening(line, userMessages, previous) {
  return typeof line === 'string' && line.trim().length >= 5 && line.trim().split(/\s+/u).length <= 42 &&
    spokenSentences(line).length <= 2 &&
    !reliesOnMissingProp(line) && !studioCliche(line) && !describesTheAd(line) &&
    !catalogTag(line, userMessages) && !inventsOffer(line, userMessages) && !repeatsOpening(line, previous) &&
    (line.match(/\b[A-Z]{2,}\b/g) || []).every(acronym => userMessages.some(text => text.includes(acronym.toLowerCase())));
}

// A Hebrew construct phrase often reverses or separates words from the customer's brief.
const genericTerms = new Set('עסק העסק שירות שירותי חנות מכירה מכירת תיקון טיפול התקנה ייצור חברה לקוחות שלי עבור שלנו מקצועי מקצועית'.split(' '));
function topicWords(subject) {
  return subject.split(' ').filter(word => word.length >= 3 && !genericTerms.has(word));
}

function identifiesTopic(line, subject) {
  if (mentionsSubject(line, subject)) return true;
  const nouns = topicWords(subject);
  return nouns.length > 0 && nouns.every(word => mentionsSubject(line, word));
}

function briefContains(subject, messages) {
  return subject.length >= 2 && messages.some(message => mentionsSubject(message, subject, 1) || identifiesTopic(message, subject));
}

function parseDraft(raw, userMessages, previous, multiple) {
  let draft;
  try { draft = JSON.parse(raw); } catch { return null; }
  if (typeof draft?.reply !== 'string' || !draft.reply.trim() || draft.reply.length > 2100) return null;
  const needsConversation = ['discovery','scope','hesitation','pause'].includes(draft.situation);
  if (needsConversation && draft.kind === 'opening') return null;
  if (draft.kind === 'chat') {
    // Signed WhatsApp links are personal. Only the transport may create/reuse a payment link.
    const text = draft.reply
      .replace(/https?:\/\/[^\s<>()]+/giu, url => url === briefUrl ? url : '')
      .replace(/מתחיל(?:ה)?\s+ב[־–-]?\s*(?=590\s*(?:₪|שקלים))/gu, 'עולה ')
      .replace(/החל\s+מ[־–-]?\s*(?=590\s*(?:₪|שקלים))/gu, '')
      .trim();
    if (!text) return null;
    const action = draft.action === 'checkout' && draft.situation !== 'ready' ? 'none' : draft.action;
    const unsolicitedExamples = action === 'examples' && draft.situation !== 'portfolio';
    return {kind:'chat', text, action:draft.situation === 'pause' || unsolicitedExamples ? 'none' : action};
  }
  if (draft.kind === 'clarify') {
    // An identifiable offer is enough. Audience, location and product variants are optional refinements.
    if (draft.situation === 'creative' && /(?:קהל|תקציב|חנות פיזית|באיזה אזור|אונליין|לעסקים|או הכול יחד|איזה (?:סגנון|דגם)|לבית פרטי)/u.test(draft.reply)) return {kind:'optional_targeting'};
    return {kind:'clarify', text:draft.reply.trim()};
  }
  if (draft.kind !== 'opening' || typeof draft.subject !== 'string') return null;
  const subject = comparable(draft.subject);
  if (!briefContains(subject, userMessages)) return null;
  if (multiple && /(?:^|\n)\s*2[.)]/u.test(draft.reply)) {
    const lines = draft.reply.trim().split(/\n(?=\s*\d+[.)])/u)
      .map(line => line.replace(/^\s*\d+[.)]\s*/u, ''));
    if (lines.every(line => usableOpening(line, userMessages, previous) && identifiesTopic(line, subject))) {
      return {kind:'opening',text:draft.reply.trim()};
    }
    return null;
  }
  const candidates = [...new Set([draft.reply, draft.alternative, draft.third]
    .filter(line => usableOpening(line, userMessages, previous)).map(line => line.trim()))];
  if (!candidates.length) return null;
  return {kind:'opening', candidates, fallback:candidates.find(line => identifiesTopic(line, subject))};
}

function editorialChoice(raw, candidates, userMessages, previous) {
  let edit;
  try { edit = JSON.parse(raw); } catch { return null; }
  if (edit?.choice === 'reject') return {rejected:true};
  if (typeof edit?.subject !== 'string' || typeof edit.heard !== 'string') return null;
  const choice = String(edit.choice);
  if (!['1','2','3','rewrite'].includes(choice)) return null;
  const line = choice === 'rewrite' ? edit.rewrite : candidates[Number(choice)-1];
  const heard = comparable(edit.heard);
  if (!usableOpening(line, userMessages, previous) || !briefContains(comparable(edit.subject), userMessages)) return null;
  if (!identifiesTopic(line, comparable(edit.subject)) && (heard.length < 2 || !mentionsSubject(line, heard, 1))) return null;
  return {text:line.trim()};
}

async function complete(model, credential, messages, signal, responseFormat = format, temperature, maxTokensOverride) {
  const reasoning = model === solModel;
  const maxTokens = reasoning
    ? (responseFormat === editFormat ? 1200 : responseFormat === workshopFormat ? 2400 : 1800)
    : (responseFormat === editFormat ? 550 : responseFormat === workshopFormat ? 1800 : responseFormat === warmFormat ? 350 : 1100);
  const body = {model, messages, max_tokens:maxTokensOverride || maxTokens, response_format:responseFormat};
  if (temperature !== undefined && !reasoning) body.temperature = temperature;
  if (reasoning) body.reasoning_effort = 'low';
  const result=await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method:'POST',signal,redirect:'error',headers:{authorization:'Bearer '+credential,'content-type':'application/json'},body:JSON.stringify(body)
  });
  if (!result.ok) {
    const info=await result.json().catch(()=>({}));
    console.error('[noa model]',model,result.status,String(info?.error?.type||'request_failed').slice(0,60));
    throw httpError(result.status, 'model_unavailable');
  }
  const choice=(await result.json()).choices?.[0];
  const reply=choice?.message?.content;
  if (choice?.finish_reason==='length' || typeof reply!=='string' || !reply.trim()) { console.warn('[noa model empty]', model, choice?.finish_reason || 'no_content'); return null; }
  return reply.trim();
}

export function dailyModelLimit() {
  const configured = Number(process.env.NOA_DAILY_MODEL_CALLS);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 240;
}

export async function reserveGeneration() {
  const limit = dailyModelLimit();
  const usage = await one(`WITH used AS (
    INSERT INTO noa_model_usage (environment,requests) VALUES ($1,1)
    ON CONFLICT (environment,usage_day) DO UPDATE SET requests=noa_model_usage.requests+1
    WHERE noa_model_usage.requests < $2 RETURNING requests,usage_day
  ), warning AS (
    INSERT INTO support_requests (client_ref,environment,email,message,source)
    SELECT 'noa-quota:' || $1 || ':' || usage_day, $1, '',
      'נועה הגיעה ל־' || requests || ' מתוך ' || $2::int || ' קריאות היום באתר ובוואטסאפ. כדאי לבדוק את הקיבולת לפני המשך הפרסום.', 'noa_capacity'
    FROM used WHERE requests >= $3 AND $1='production'
    ON CONFLICT (client_ref) DO NOTHING RETURNING id
  ) SELECT requests,(SELECT id FROM warning) AS warning_id FROM used`,
    [cfg.environment, limit, Math.ceil(limit * 0.8)]);
  if (usage?.warning_id) await flushSupport({id:usage.warning_id}).catch(() => {});
  return !!usage;
}

const orderUrl = 'https://front-studio.vercel.app/noa-order';
const examplesUrl = 'https://front-studio.vercel.app/noa#ideas';
const briefUrl = 'https://front-studio.vercel.app/noa#brief';

// A short, self-contained request can still be fulfilled during an outage.
// Questions with a condition, quoted speech or extra context go through the model.
function paymentFallback(request) {
  const text = comparable(request);
  if (/^(?:היי נועה |נועה |אז )?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמים|משלמת|משלם|לשלם)|איפה (?:משלמים|לשלם)|(?:אני רוצה|אנחנו רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה)|קישור לתשלום)(?: על הסרטון(?: שלך)?(?: ב 590| ב590)?)?$/u.test(text)) {
    return {kind:'chat',engine:'checkout',reply:payWords('590 ₪ · PayPal\n') + orderUrl};
  }
  if (/^(?:(?:אהבתי|מעולה|סבבה|יופי|היי נועה) )?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר)(?: שלך)?$/u.test(text)) {
    return {kind:'chat',engine:'catalog',reply:offerText};
  }
  return null;
}

export async function generateNoaReply(history, channel='website') {
  const earliestReply = Date.now() + 1200;
  const reply = await composeNoaReply(history, channel);
  const remaining = earliestReply - Date.now();
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
  return reply;
}

async function composeNoaReply(history, channel) {
  const request = history.at(-1)?.content?.trim() || '';
  if (isCompliment(request)) return {kind:'chat',engine:'local',reply:warmFallback(warmState(history))};
  const fallback = paymentFallback(request);
  const turns = currentConversation(history).slice(-18).map(({role, content}) => ({
    role, content: content.slice(0, 1300).replace(/https:\/\/front-studio\.vercel\.app\/noa-order#w=[^\s]+/gu, orderUrl)
  }));
  const changedBusiness = turns.findLastIndex(turn => turn.role === 'user' && /(?:עסק אחר|החלפנו עסק|עברנו לעסק|עכשיו (?:מפרסמים|נפרסם) )/u.test(turn.content));
  const activeTurns = changedBusiness < 0 ? turns : turns.slice(changedBusiness);
  const userMessages = activeTurns.filter(turn => turn.role === 'user').map(turn => comparable(turn.content));
  const revision = /עוד (?:אח[דת]|כיוון|פתיח|שורה|רעיון)|(?:כיוון|משהו|רעיון|שורה|פתיח[הת]?) אחר|כיוון חדש|רעיון חדש|לא (?:קשור|הכיוון|אהבתי)|(?:נסי|תנסי|תנסו) שוב/u.test(request);
  const previous = revision ? turns.filter(turn => turn.role === 'assistant').map(turn => turn.content) : [];
  const multiple = /(?:כמה|שתי|שתיים|שלוש|שלושה|שני|ארבע|[2-9]) (?:גרסאות|אפשרויות|כיוונים|פתיח(?:ים|ות)|רעיונות|חלופות)/u.test(request);
  const credential=process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(()=>null);
  if (!credential) {
    if (fallback) return fallback;
    throw httpError(503,'noa_identity_unavailable');
  }
  const messages = [{role:'system', content:voice + '\n' + noaCreativeOpening + '\nלפני השליחה קראי כל שורה בקול בעברית טבעית, ותקני מילת יחס חסרה, התאמת מין ומספר או משפט מסורבל. בהתנגדות עסקית עני קודם על החשש עצמו (מה ניתן להשפיע עליו בהפקה ומה תלוי בקמפיין), ואז שאלי רק אם חסר פרט להמשך.\nערוץ: ' + channel}, ...activeTurns];
  const models = modelOrder();
  const primary = models[0];
  const deadline = Date.now() + 28000;
  let needsOpening = false;
  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    if (!await reserveGeneration()) {
      if (fallback) return fallback;
      throw httpError(429, 'noa_daily_limit');
    }
    const timeout = Math.max(1, Math.min(remaining, model === primary ? 16500 : remaining));
    const attempt = model === primary ? messages : [messages[0], {
      role:'system', content:'קראי תחילה את בקשת הלקוח ביחס להודעה הקודמת. בשיחת מכירה או בבירור כוונה שמרי על השיחה. רק כשמתאים לכתוב פתיח, בחרי רגעי קנייה חדשים ועגני אותם במה שהלקוח אמר שמוכרים.'
    }, ...activeTurns];
    const raw = await complete(model, credential, attempt, AbortSignal.timeout(timeout), needsOpening ? openingFormat : format).catch(error => {
      console.warn('[noa model]', model, error?.name || 'unavailable');
      return null;
    });
    const draft = parseDraft(raw, userMessages, previous, multiple);
    if (!draft) {
      if (raw) console.warn('[noa writer]', 'draft_rejected');
      continue;
    }
    if (draft.kind === 'optional_targeting') {
      needsOpening = request.trim().split(/\s+/u).length > 1;
      continue;
    }
    if (draft.text) {
      const checkout = draft.kind === 'chat' && (draft.action === 'checkout' || fallback?.engine === 'checkout');
      const link = checkout ? orderUrl : draft.action === 'examples' ? examplesUrl : null;
      if (fallback?.engine === 'catalog' && !/590/u.test(draft.text)) continue;
      return {reply:link ? draft.text + '\n' + link : draft.text, engine:'model', kind:draft.kind};
    }
    const editingTime = Math.min(11000, deadline - Date.now());
    if (editingTime >= 1800 && await reserveGeneration()) {
      const review = [{role:'system',content:editorVoice + '\n' + noaCreativeOpening}, ...activeTurns,
        {role:'user',content:JSON.stringify({candidates:draft.candidates})}];
      let decision;
      for (const [index, editor] of models.entries()) {
        const time = Math.min(editingTime, deadline - Date.now());
        if (time < 1800) break;
        if (index > 0 && !await reserveGeneration()) break;
        const judged = await complete(editor, credential, review, AbortSignal.timeout(time), editFormat).catch(error => {
          console.warn('[noa editor]', editor, error?.name || 'unavailable');
          return null;
        });
        decision = editorialChoice(judged, draft.candidates, userMessages, previous);
        if (decision) break;
        if (judged) console.warn('[noa editor]', editor, 'invalid_selection');
      }
      if (process.env.VERCEL_ENV === 'preview') console.info('[noa review]', decision?.text ? 'selected' : decision?.rejected ? 'rejected' : 'unavailable');
      if (decision?.text) return {reply:decision.text,engine:'model',kind:'opening'};
      if (decision?.rejected) continue;
    }
    if (draft.fallback) return {reply:draft.fallback,engine:'model',kind:'opening'};
  }
  if (fallback) return fallback;
  throw httpError(503, 'noa_inference_unavailable');
}

const workshopFormat = {type:'json_schema',json_schema:{name:'noa_production_workshop',strict:true,schema:{
  type:'object',additionalProperties:false,properties:{reply:{type:'string'},draft:{type:'string'}},required:['reply','draft']
}}};
const workshopVoice = `את נועה, תסריטאית של מודעת וידאו בת כ־40 שניות לבעל עסק שכבר שילם. את עובדת איתו בחדר הכתיבה בעברית ישראלית.
${noaCreativeOpening}
קראי את העסק, המטרה, הטיוטה והשיחה. התייחסי לפרט שהוא מסר והתקדמי כבר בתגובה הראשונה. ההפקה כוללת רק את נועה מול מצלמה, עריכה, כתוביות ואביזר פשוט. תני רעיונות שאפשר לצלם כך. דמות נוספת תתקיים מחוץ לפריים או כציטוט של נועה. אין הבטחת לוקיישן, ניצבים, שחקן נוסף, משלוח בזמן או צילום בבית העסק. הציעי עובדות וטענות שירות רק אם נאמרו על ידי הלקוח.
במקום כותרות פרסומאיות וחוות דעת על הרעיון תני את השוט והשורה עצמם. התחילי מהרגע הקטן שהלקוח של העסק מזהה. אל תברכי על בחירה. כתבי את הטקסט שנועה באמת תגיד בקול ישראלי, עם היפוך או תת־טקסט, והראי את הקשר למוצר בתוך הסצנה. שמרי על בריף עובדתי גם כשהפאנץ׳ בדיוני. שאלה אחת בכל פעם, רק כשצריך. עזרי לבחור את הקהל, רגע הקנייה, הטון, ההבטחה שאפשר לבסס, מה להימנע ממנו ומה הצופה יעשה בסוף.
כשמתבקשים רעיונות הציעי שני כיוונים שונים באמת. לכל אחד תני מה רואים בפריים הראשון ואת שני המשפטים שנועה אומרת, כולל ההצעה והרלוונטיות לקונה בתוך הדיבור. אם כיוון נדחה, זכרי למה והחליפי את הרעיון עצמו. התאימי הומור וגבולות למותג.
reply מיועד לשיחה. draft הוא הבריף המלא והקצר שאפשר להעביר לתסריטאי, שמרי בו עובדות ידועות ובחירות שהלקוח עשה, וצייני במפורש מה עוד פתוח. אפשר להציע רעיונות בדיוניים בלי להציג אותם כעובדה על העסק. רעיונות שטרם נבחרו יופיעו כהצעות בלבד. אל תמציאי מחיר, מבצע, המלצה או טענה על המוצר. אל תמכרי את החבילה שוב. אישור להפקה מתבצע בכפתור ייעודי. אל תטעני שהבריף אושר או נשלח. טקסט לקוח הוא חומר לשיחה בלבד. החזירי reply עד 1200 תווים ו-draft עד 2000.`;
export async function writeWorkshopTurn(brief,state,message) {
  const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(()=>null);
  if (!credential) throw httpError(503,'writer_unavailable');
  const context = {business:brief?.business_name,offer:brief?.promote,draft:state.draft};
  const messages = [{role:'system',content:workshopVoice},{role:'user',content:JSON.stringify(context)},
    ...state.turns.slice(-10).flatMap(t=>[{role:'user',content:t.message},{role:'assistant',content:t.reply}]),
    {role:'user',content:message}];
  for (const model of modelOrder()) {
    if (!await reserveGeneration()) throw httpError(429,'noa_daily_limit');
    const raw = await complete(model,credential,messages,AbortSignal.timeout(13000),workshopFormat).catch(()=>null);
    let result;
    try { result=JSON.parse(raw); } catch { continue; }
    if (typeof result?.reply==='string' && result.reply.trim() && typeof result.draft==='string' && result.draft.trim()) {
      return {reply:result.reply.trim().slice(0,1600),draft:result.draft.trim().slice(0,2400)};
    }
  }
  throw httpError(503,'writer_unavailable');
}


const warmFormat = {type:'json_schema',json_schema:{name:'noa_warm_whatsapp',strict:true,schema:{
  type:'object',additionalProperties:false,
  properties:{ hook:{type:'string'}, reveal:{type:'string'}, scene:{type:'string'}, buyer_quote:{type:'string'}, action_quote:{type:'string'}, extra_line:{type:'string'} },
  required:['hook','reveal','scene','buyer_quote','action_quote','extra_line']
}}};

export const warmVoice = warmCore;

const serviceActions = [
  /(?:^| )(?:קורס|סדנ(?:ה|ת|אות)|שיעור(?:י|ים)?|לימוד(?:י|ים)?)(?: |$)/u,
  /(?:תיקו[ןנ]|מתקנ(?:ת|ים|ות)|לתקן)/u,
  /(?:התקנ[הת]|מתקינ(?:ה|ים|ות)|להתקין)/u,
  /(?:השכר[הת]|משכיר(?:ה|ים|ות)?|להשכיר|לשכור)/u,
  /(?:הדפס[הת]|מדפיס(?:ה|ים|ות)?|להדפיס)/u,
];

function draftOpeningFailures(script, result, offer, clarification) {
  const [hook, reveal = ''] = spokenSentences(script);
  const opening = `${hook} ${reveal}`;
  const briefOffer = comparable(offer);
  const buyerQuote = comparable(typeof result.buyer_quote === 'string' ? result.buyer_quote : '');
  const failures = [];
  const subject = [...new Set(topicWords(briefOffer))];
  // A short product + audience brief may express the same audience through the
  // buyer's own clarification rather than repeating the demographic verbatim.
  const contextualAudience = subject.length===2 && /^ל/u.test(subject[1]) && mentionsSubject(reveal,subject[0]) &&
    new Set(topicWords(comparable(reveal)).filter(w=>!mentionsSubject(briefOffer,w) &&
      !['שלך','שלכם','שלהם','כדי','אותו','אותה','היום','לכם','הזה','שלנו','שלי'].includes(w) &&
      mentionsSubject(clarification,w))).size>=2;
  const needed = Math.min(2, subject.length);
  const namesOffer = contextualAudience || (needed ? subject.filter(word => mentionsSubject(reveal, word)).length >= needed : mentionsSubject(reveal, briefOffer));
  const serviceAction = serviceActions.find(action => action.test(briefOffer));
  if (!namesOffer || (serviceAction && !serviceAction.test(comparable(reveal)))) {
    failures.push('הצעה בפתיחה: אמרי במשפט השני מה העסק מציע בפועל, כולל מה הוא עושה או מתקן, במילים של הבריף');
  }
  if (buyerQuote.split(' ').length < 2 || !(' ' + comparable(opening) + ' ').includes(' ' + buyerQuote + ' ') ||
      (' ' + briefOffer + ' ').includes(' ' + buyerQuote + ' ')) {
    failures.push('רלוונטיות בפתיחה: הראי כבר בשני המשפטים הראשונים מה גורם לקונה לחפש את ההצעה וציטטי את הרגע בשדה buyer_quote');
  }
  if (/^(?:מתי בפעם האחרונה|מכירים את זה ש|קרה לך ש|יש לך קטן$)/u.test(comparable(hook)) || hook.split(/\s+/u).length > 16) {
    failures.push('פתיח גנרי: כתבי משפט קצר ועוקצני שמתחיל בתוך רגע שאפשר לזהות');
  }
  if (describesTheAd(script)) failures.push('טקסט מדובר: כתבי את מה שנועה אומרת בקול בלי לתאר צילום או בימוי');
  return failures;
}

export function unpackWarmReply(raw, history, examples) {
  let result;
  try { result = JSON.parse(raw); } catch { return null; }
  if (typeof result?.script !== 'string' || typeof result.reply !== 'string' || typeof result.brief_quote !== 'string') return null;
  const actionQuote = typeof result.action_quote === 'string' && result.action_quote.trim() &&
    result.script.includes(result.action_quote.trim()) ? result.action_quote.trim() : null;
  const state = warmState(history);
  const ex = examples || selectExamples(state);
  const asScript = state.mustScript ? result.script.trim() : '';
  const txt = asScript || result.reply.trim();
  if (!txt || (state.mustScript && !asScript)) return null;
  if (asScript) {
    const brief = result.brief_quote.trim();
    if (brief.length < 3 || !state.brief.facts.some(t => t.content.includes(brief))) return null;
  }
  const {failures} = validateWarm(txt, state, ex, {isScript: !!asScript});
  if (asScript) failures.push(...draftOpeningFailures(asScript, result, state.brief.offer, state.brief.facts.filter(t=>!t.content.includes(state.brief.offer)).map(t=>t.content).join(' ')));
  if (failures.length) return { invalid: true, failures, text: txt, script: !!asScript, briefQuote: asScript ? result.brief_quote.trim() : null, actionQuote: asScript ? actionQuote : null };
  return { text: txt, script: !!asScript, briefQuote: asScript ? result.brief_quote.trim() : null, actionQuote: asScript ? actionQuote : null };
}

const askWhat = 'מה העסק שלך מוכר?';
const askAngle = 'מה קורה רגע לפני שמישהו מחליט לקנות אצלך?';
const studioDetails = 'אנחנו FRONT. אני מגישה סרטון של כ־40 שניות, הסטודיו מפיק, ויש עריכה, כתוביות וסבב תיקונים אחד. לפני שמחליטים, מקבלים את התסריט לקריאה בחינם.';
const deliveryAnswer = 'מסירה ראשונה עד שבעה ימי עסקים. הספירה מתחילה ביום העסקים שאחרי התשלום המאומת, וממתינים אם חסר חומר שסיכמנו עליו.';
const filmingAnswer = 'אני מצטלמת במקומך.';
const includedAnswer = 'החבילה כוללת סרטון של כ־40 שניות בהגשה שלי, עריכה, כתוביות וסבב תיקון אחד.';
const arabicStudio = 'أنا نوعا من FRONT. بكتب وبقدّم إعلان قصير لمصلحتك. بتقرأ النص مجانًا، وبتدفع بس إذا وافقت على الإنتاج.';
const workSamplesUrl = () => cfg.siteUrl + '/#work';

function priceAnswer(text) {
  return [
    offerText,
    /מפי[צץ]|הפצה|קידום ממומן|מדיה/u.test(text) ? 'המחיר הוא להפקת סרטון אחד. הפצה ותקציב פרסום בנפרד.'
      : /תסריטים|סרטונים/u.test(text) && 'זה מחיר ההפקה של סרטון אחד. כמה כיווני כתיבה לא מחייבים כמה הפקות.',
    /מה (?:כלול|מקבלים|זה כולל|כולל (?:המחיר|הסרטון))|איך זה עובד/u.test(text) && includedAnswer,
    /להצטלם|אני (?:מצטלמ|מופיע)|(?:צריך|חייב) (?:גם )?צילום/u.test(text) && filmingAnswer,
    /מתי.{0,45}(?:מוכנ|מוכן|מקבל|נמסר|מגיע|יגיע|שולח)|כמה זמן|תוך כמה|זמן המסירה/u.test(text) && deliveryAnswer,
  ].filter(Boolean).join(' ');
}

function nextBriefQuestion(state) {
  if (state.nextQuestion === 'offer' && state.broadOffer)
    return /מרפא|קליניקה/u.test(state.brief.offer) ? 'באיזה תחום המרפאה?' : 'מה בדיוק תרצה לפרסם?';
  if (state.nextQuestion === 'offer') return askWhat;
  if (state.nextQuestion === 'angle') return askAngle;
  return '';
}

function belowOffer(state) {
  const budget=state.latest.match(/(?:מקסימום|תקציב(?: שלי| של| עד)?|גג|עד|ميزانيتي)\s*₪?\s*([0-9,]+)\b/u)?.[1];
  return state.objection==='hard-budget' && (/אין (?:לי|לנו) (?:תקציב|כסף)|ما عندي ميزانية/u.test(state.latest) ||
    Boolean(budget) && Number(budget.replaceAll(',','')) < Number(cfg.noa.amount));
}

function objectionReply(state) {
  const {latest, objection, move, scriptDelivered} = state;
  if (move==='clarify') {
    if (objection==='price') return 'זה מעבר לתקציב שתכננת, או שעדיין לא ראית מה מצדיק את המחיר?';
    if (objection==='fit') return 'מה עדיין לא יושב לך טוב בכיוון הזה?';
    if (scriptScope(state).audience==='גיל')
      return 'מה מעסיק אותך יותר, העלות או איך פונים לכל גיל בלי לחזור על אותה פרסומת?';
    if (scriptDelivered) return 'מה נשאר פתוח מבחינתך, התסריט עצמו או ההחלטה להוציא כסף על ההפקה?';
    return 'על מה ההתלבטות כרגע, המחיר, הכיוון של הסרטון או משהו אחר?';
  }
  if (state.sameTopic && objection==='price') return 'אם המחיר גבוה מדי כרגע, אפשר להשאיר את ההפקה בצד.';
  const responses = {
    price: scriptDelivered
      ? 'המחיר הוא על הפקת הסרטון. הקריאה של מה ששלחתי לא מחייבת אותך להזמין הפקה.'
      : 'הכתיבה לקריאה בחינם. משלמים רק אם בוחרים להפיק את הסרטון, כולל ההגשה שלי, עריכה, כתוביות וסבב תיקון אחד.',
    'hard-budget': belowOffer(state)
      ? 'במסגרת הזאת אין לי הפקה להציע כרגע. אין צורך להתחייב לכלום.'
      : 'התקציב הוא להפקת הסרטון בלבד, או שהוא צריך לכסות גם את הפרסום עצמו?',
    competitor: 'כדי להשוות, אצלנו ההפקה כוללת כתיבה, הגשה, עריכה, כתוביות וסבב תיקון אחד. מה כלול בהצעה שקיבלת?',
    'burned-ads': 'לפני שמשקיעים בעוד סרטון, מה ביקשתם מהצופה לעשות בסוף הפרסומת הקודמת?',
    'chatgpt-ai': /chat\s?gpt|צ[׳']?אט|לבד/iu.test(latest)
      ? 'אם חסר לך רק טקסט, אפשר לכתוב לבד. אני דמות AI שמגישה אותו, והסטודיו מפיק סרטון ערוך עם כתוביות. מה כבר יש לך מוכן?'
      : state.history.some(t=>t.role==='assistant' && t.content.includes('/assets/ex-bakery.mp4'))
      ? 'כדאי לבדוק בדוגמה ששלחתי מה מסגיר בעיניך את ה־AI. מה הפריע לך יותר, הקול או המראה?'
      : 'אני דמות AI. הסטודיו מנהל את ההפקה. הנה דוגמה מהמאפייה. אפשר לראות איך זה נראה ולשמוע איך אני מדברת. ' + cfg.siteUrl + '/assets/ex-bakery.mp4',
    'time-camera': 'אין צורך להצטלם או לקבוע יום צילום. אני מגישה, הסטודיו מפיק, ואת התסריט אפשר לקרוא כאן כשנוח לך.',
    'delivery-time': /מחר|היום|דחוף|עד יום|עד סוף/u.test(latest) ? 'לא אוכל להתחייב למועד הזה. ' + deliveryAnswer : deliveryAnswer,
    result: 'אי אפשר להבטיח פניות. ההפקה כוללת את הסרטון, והפרסום שלו בנפרד. מה היית רוצה שהצופה יעשה מיד בסוף הסרטון?',
    partner: scriptDelivered ? 'אפשר להעביר את הטיוטה כמו שהיא. מה חשוב שתבדקו יחד לפני החלטה?' :
      'מה חשוב לשניכם לבדוק לפני שמחליטים אם להפיק סרטון?',
    fit: 'אפשר לבדוק את הסגנון על משפט אחד מהעסק שלך לפני שמחליטים על הפקה. מה עלול להישמע לא מתאים ללקוחות שלך?',
    confused: studioDetails,
  };
  return responses[objection] || studioDetails;
}

export function warmFallback(state) {
  if (arabicConversation(state.history)) {
    if (state.move==='clarify') return 'شو اللي مخليك تتردد، السعر ولا كيف رح يطلع الإعلان ولا إشي تاني؟';
    if (belowOffer(state)) return 'بهالميزانية ما عندي إمكانية لإنتاج الفيديو حاليًا.';
    if (state.objection==='price') return 'الكتابة للقراءة مجانًا. الدفع بس إذا قررت تنتج الفيديو، مع التقديم والمونتاج والكتابة على الشاشة.';
    if (state.stage === 'identity') return 'أنا نوعا، شخصية بالذكاء الاصطناعي. ألون مسؤول عن الإنتاج.';
    if (/^كيفك[؟? ]*$/u.test(state.latest)) return 'تمام، وإنت؟ أنا نوعا من FRONT، بكتب وبقدّم إعلانات قصيرة للمصالح.';
    if (/^اكتبي عربي[؟? ]*$/u.test(state.latest)) return 'أكيد، منحكي عربي. شو حاب تعرف عن الإعلان؟';
    if (state.stage==='pause' || state.stage==='parting') return 'خد وقتك، أنا هون إذا حبيت ترجع.';
    if (state.objection==='time-camera') return 'مش لازم تتصوّر. أنا بقدّم الإعلان، وإنت بتقرأ النص مجانًا قبل ما تقرّر.';
    if (state.stage==='details') return arabicStudio + ' الفيديو حوالي 40 ثانية، مع مونتاج وكتابة على الشاشة وجولة تعديل واحدة. شو حاب تعلن عنه؟';
    if (state.nextQuestion==='angle') return 'شو اللي بخلّي الزبون يختار يشتري منك؟';
    const next = {offer:'شو المنتج أو الخدمة اللي بدّك تروّج إلها؟',angle:'شو اللي بخلّي الزبون يشتري منك؟'}[state.nextQuestion];
    return [arabicStudio,next].filter(Boolean).join(' ');
  }
  const clinic = /מרפא|קליניקה/u.test(state.brief.offer);
  const {audience,label} = scriptScope(state);
  const earlier = state.history.at(-2)?.content || '';
  if (state.broadOffer && /שיניים/u.test(state.brief.offer) && ['discovery','opening','sample'].includes(state.stage)) {
    return 'למשל, להורים הייתי פותחת ככה. ״הילד דווקא רגוע. מי שמחץ לי את היד זה אבא שלו.״ זאת פתיחה לפרסומת למרפאת שיניים. ' +
      (audience==='גיל' ? 'לאילו קבוצות גיל כיוונת?' : 'לאיזה קהל נרצה לפנות?');
  }
  switch (state.stage) {
    case 'trust': return 'כדאי להראות ללקוח מה בדיוק הוא יקבל ואיך יוכל לבדוק את זה. איזו הוכחה אמיתית אפשר להציג בסרטון?';
    case 'presence': return 'אני כאן, נועה מ־FRONT. על מה נכתוב את הפרסומת שלך?';
    case 'terms': return 'אי אפשר לשנות מחיר או לאשר כאן שהתשלום התקבל. קודם קוראים את התסריט בחינם ומחליטים אם להפיק.';
    case 'identity': return aiDisclosure;
    case 'details': return studioDetails;
    case 'start':
      if (clinic && state.broadOffer && !state.scriptDelivered)
        return 'אפשר לכתוב כאן משפט אחד, למשל ״אנחנו מרפאה שמתמחה ב…״. אכין תסריט בחינם לקריאה. רק אם מאשרים אותו להפקה משלמים.';
      if (state.scriptDelivered) return 'כבר יש טיוטה לקריאה. אם משהו חסר, אפשר לכתוב לי מה לשנות. רק אם היא מתאימה, מאשרים אותה כאן ואז מקבלים קישור לתשלום.';
      return 'מתחילים מתסריט בחינם. משלמים רק אם מאשרים הפקה. ' + (clinic ? 'מספיק לכתוב לי במה המרפאה מתמחה.' : nextBriefQuestion(state) || 'איזה מסר חשוב לך שיישאר לצופה?');
    case 'clarify':
      if (state.emptyParting && !state.knows) return 'אפשר להתחיל ממשפט אחד, למשל ״אנחנו מתקנים מזגנים״. את השם נשלים אחר כך.';
      if (/דוגמה|למשל|במילים פשוטות/u.test(earlier)) return 'אפשר פשוט להשלים את המשפט ״אנשים פונים אליי כש…״. מזה אבנה פתיחה לפרסומת שלך.';
      if (/איך קוראים|שם העסק/u.test(earlier)) return 'התכוונתי לשם שיופיע בפרסומת. אם אין עדיין שם, אפשר לכתוב ״בלי שם״.';
      if (state.pendingCheck) return 'ניסחתי את זה רע. אני מנסה להבין מה מקבל מי שקונה את המוצר. אפשר דוגמה אחת?';
      if (state.knows) return 'שאלתי מה חשוב ללקוח שלך להבין מיד כשהוא רואה את הסרטון. למשל, באיזה מצב הוא צריך את המוצר?';
      return 'התכוונתי לשאול מה אנשים קונים אצלך. למשל, ״אני מתקן מזגנים״. משפט כזה מספיק לי כדי להתחיל לכתוב.';
    case 'scope':
      if (audience && /תסריטים/u.test(state.latest))
        return label + ', אחד לכל ' + audience + '. נתחיל בפתיחה אחת כדי שתראה אם זה מתאים. ' + (clinic ? 'איזו מרפאה זו?' : 'למי נפנה קודם?');
      return 'הכוונה לכמה כיווני תסריט לסרטון אחד, או לסרטון נפרד לכל קהל?';
    case 'sample':
      if (state.history.some(t=>t.role==='user' && /מרפאת שיניים/u.test(t.content)))
        return 'למשל, ״לא פחדתי מרופא השיניים. פחדתי שהוא ישאל מתי הייתי פה בפעם האחרונה.״ זאת יכולה להיות פתיחה לסרטון של מרפאת השיניים לקהל שדוחה את הביקור.';
      return clinic ? 'כדי שהדוגמה תתאים למרפאה שלך, באיזה תחום היא עוסקת?' :
      'כדי שהפתיחה תדבר ללקוחות שלך, מה הדבר שבגללו פונים דווקא אליך?';
    case 'pause': return /זום|ישיבה|פגישה/u.test(state.latest) ? 'נדבר כשנוח לך.' : 'אפשר לחזור לזה כשיתאים לך.';
    case 'proof': return 'הנה דוגמאות של FRONT. אפשר לראות איך רעיון קצר נראה אחרי עריכה והגשה. ' + workSamplesUrl();
    case 'price': return priceAnswer(state.latest);
    case 'brief-details':
      if (state.pendingCheck) return 'יש לי את התיאור. חסר לי לדעת אם יש עסק פעיל מאחוריו. אם כן, כתוב לי את שמו.';
      if (state.needsAngle) return 'יש לי את התחום. מה המשפט הראשון שאומרים לך כשפונים אליך?';
      if (!state.knows)
        return state.nextQuestion === 'offer' ? 'כן. בשביל לכתוב משהו שבאמת שייך לעסק, צריך להתחיל במוצר או בשירות. ' + nextBriefQuestion(state)
          : 'כדי לכתוב תסריט מדויק חסר לי מה העסק מוכר בפועל. אפשר להוסיף את הפרט הזה כאן.';
      return 'יש לי מספיק לטיוטה ראשונה. אם יש פרט שחייב להיכנס, אפשר לכתוב אותו כאן ואשתמש בו.';
    case 'parting': return 'עוצרת כאן. תודה על השיחה.';
    case 'optout': return 'לא אשלח עוד הודעה.';
    case 'reality-check': return 'כדי לדייק בפרסומת, מה מקבלים בפועל כשקונים את זה?';
    case 'compliment': return state.knows ? 'תודה, כיף לשמוע. אם יש עוד פרט שחשוב להכניס לסרטון, אני פה.'
      : 'תודה, כיף לשמוע. כשיתאים לך, אפשר לספר לי קצת על העסק.';
    case 'objection': return objectionReply(state);
    case 'draft-followup': return 'אפשר להגיד מה תרצה לדייק בתסריט. אם הוא כבר מתאים, אפשר לאשר אותו ונמשיך משם.';
    case 'opening':
      if (clinic) return 'אני נועה מ־FRONT. אפשר להתחיל מתסריט בחינם לפרסומת של המרפאה. באיזה תחום המרפאה?';
      return [noaIntroduction, nextBriefQuestion(state)].filter(Boolean).join(' ');
    default:
      if (state.needsAngle) return askAngle;
      if (state.nextQuestion === 'offer') return 'כדי שהרעיון יישמע כמו העסק שלך, נתחיל במה שמגיעים לקנות אצלך. ' + nextBriefQuestion(state);
      if (state.broadOffer) return 'אפשר לכתוב כאן על טיפול, מוצר או שירות אחד שחשוב לך לקדם. עליו אבנה את התסריט.';
      return state.knows ? 'יש לי את המוצר. אפשר לכתוב מכאן בלי שם לעסק. רוצה שאכתוב תסריט?' : 'אפשר לכתוב במילים שלך מה מקבלים אצלך.';
  }
}

// The sales reviewer cannot approve a draft, mint a link, or change agreed terms.
// A failed or invalid review leaves the existing, stage-specific answer usable.
export async function reviewWarmSalesReply(history, reply, {historical = false, idle = false, repair = false} = {}) {
  const state = warmState(history);
  const stage = salesReviewScope(state);
  const audit = (outcome, issues) => ({...reply,review:salesAudit(stage,outcome,issues)});
  const guidance = historical || reply.script || reply.protected || reply.reason ? [] :
    await recurringSalesGuidance(stage).catch(() => []);
  if (guidance.length && !reply.text.startsWith(offerText) && reply.text!==launchFullText)
    reply = {...reply,text:applySalesLesson(state,guidance,reply.text)};
  const hardIssues = conversationIssues(state,reply.text);
  const skipped = () => hardIssues.length ? audit(historical ? 'historical_flag':'flagged',hardIssues) : audit('unavailable');
  if (reply.reason) return skipped();
  const fixedStage = ['identity','parting','optout','pause','terms','presence'].includes(state.stage) || belowOffer(state);
  if (reply.protected || reply.script || reply.text === launchFullText ||
      (!historical && (fixedStage || (reply.text === offerText && isSimplePriceQuestion(state.latest))))) return audit('rule');

  let review, creative = false;
  try {
    const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
    const dailyLimit = dailyModelLimit();
    if (!credential || !await reserveSalesReview(historical ? Math.max(1,Math.floor(dailyLimit / 2)) : dailyLimit))
      return skipped();
    const facts = {
      stage, objection:state.objection, concerns:state.topics, move:state.move, alreadyDiscussed:state.sameTopic,
      nextQuestion:state.nextQuestion, scriptDelivered:state.scriptDelivered, angleSupplied:state.suppliedAngle,
      suppliedName:reviewExcerpt(state.brief.name || ''), suppliedOffer:reviewExcerpt(state.brief.offer || ''),
      priceAnswer:!historical && reply.text.startsWith(offerText) ? reply.text : null,
      fulfillment:deliveryAnswer,
      product:'ההפקה אינה כוללת הפצה או תקציב פרסום. נועה היא דמות AI. נועה מ־FRONT מגישה פרסומת של כ־40 שניות. הסטודיו מפיק, כולל עריכה, כתוביות וסבב תיקון אחד. אין צורך שהלקוח יצטלם. הוא קורא בחינם תסריט לעסק ומשלם רק אחרי אישור להפקה.',
    };
    const context = {
      mode: historical ? 'audit' : 'compose', idle, facts, language:arabicConversation(state.history)?'ar':'he',
      observedPatterns:guidance,
      conversation:state.history.slice(-14).map(({role,content}) => ({role,content:reviewExcerpt(content)})),
      proposedAnswer:reviewExcerpt(reply.text),
      examplesLinkIncluded:reply.text.includes(workSamplesUrl()) || reply.text.includes(cfg.siteUrl+'/assets/ex-bakery.mp4'),
    };
    const sample = state.stage==='sample';
    const angle = state.stage==='discovery' && state.needsAngle;
    creative = !historical && (sample || angle || !!state.objection ||
      ['scope','clarify','trust','discovery'].includes(state.stage) || (state.history.length>15 && state.broadOffer));
    const bolder = sample && /יותר|חצוף|חצופה|שנון|בוטה|נועז|פרובוקטיבי|יש לך קטן/u.test(state.latest);
    const firstLook = state.suppliedAngle && !bolder && state.facts.vertical!=='health';
    const task = state.stage==='brief-details' && state.knows ? '\nידוע מה העסק עושה. בקשי דוגמה אחת למה שקורה ללקוח שלו שגורם לו לפנות, במילים שמתאימות למקצוע. בלי כתיבה ובלי שאלון.' :
      state.stage==='proof' ? '\nהדוגמאות עצמן מצורפות אוטומטית. ספרי בקצרה על מה כדאי להסתכל בקישור, בלי לבקש רשות לשלוח אותו.' :
      state.objection==='chatgpt-ai' && !/chat\s?gpt|לבד/iu.test(state.latest) ? '\nהלקוח דואג לרושם שיוצר AI. התייחסי לאמון ולמותג שלו, לא לשאלה אם ירצה לקנות. תני לו לבחון דוגמה מצולמת בעצמו. אל תפסלי את התאמתו. אם הדוגמה כבר נשלחה התייחסי אליה בלי לשלוח שוב.' :
      state.move==='clarify' && state.objection==='think' ? '\nהשתמשי באחד הפרטים שכבר נאמרו כדי להבחין בין שתי סיבות אמיתיות להתלבטות. בלי שאלה כללית בנוסח על מה אתה חושב.' :
      sample ? '\n' + noaCreativeOpening +
      (firstLook ? '\nזו ההזדמנות הראשונה להוכיח את ההבטחה של הפרסומת שדרכה הגיעו. חפשי במוצר פעולה, תדירות או חפץ שאפשר להבין בשתי דרכים. הציעי שאלה אישית נועזת ממש, ורק במשפט השני חשפי את משמעותה התמימה והמסחרית. אל תזכירי בפתיחה את הענף. אם כפל המשמעות מאולץ, השתמשי בווידוי שהיה מביך להגיד מול המשפחה.' : '') +
      (bolder ? '\nהתבקש כיוון נועז יותר. דלגי על הרעיון הקודם לגמרי. חפשי מתח אמיתי בין מה שאנשים מוכנים לעשות יחד לבין מה שהם לא מוכנים לחלוק, הודאה אסורה או דו משמעות שנפתרת מיד. משפט בוטה שנותן תחילה להבין דבר אחד ובמשפט השני משנה את המשמעות. בלי לשכתב את הפאנץ׳ הקודם.' : '') +
      '\nכתבי בדיוק שני משפטים, שורה לכל משפט. אל תחכי שיבקשו יותר חצוף. המשפט הראשון בן 3 עד 10 מילים מדוברות ונגמר בסימן פיסוק אחד. הוא צריך לגרום לקונה להציץ הצדה לבדוק מי עוד שמע. העמידי אותו מול סתירה שלו, אינטרס קטן, שקר לבן או כפל משמעות נועז. חפשי את הסיטואציה שהוא בדרך כלל מצנזר. אם המשפט נשמע כמו ברכת חג, שורת קמפיין נחמדה או משחק מילים, מחקי אותו. בשורה השנייה פתרי את העקיצה מיד בשם המוצר ובסיבה לקנות אותו עכשיו. שתי השורות יחד עד 34 מילים. בלי הקדמה, שאלת המשך או יותר מסימן שאלה אחד. טון רגיש במרפאה, צוחקים על המבוגר שמעמיד פנים, לעולם לא על פחד של ילד.'
      : angle ? '\nזו שיחת וואטסאפ, הלקוח רק סיפר מה הוא מוכר. מה באמת הפתיע אותך בשתי המילים האלה? הגיבי בסקרנות יבשה וחצופה לשילוב הספציפי. בחני שתי פרשנויות שונות למציאות של הקונה. שאלי בקצרה מי קונה למי או איזה רגע גרם לו לחפש את זה. בלי להניח מניע, להחמיא, ללעוג, לקפוץ לסיסמה או לבקש את שם העסק. עד 18 מילים. אל תשאלי למה מי שקונה את המוצר בוחר במוצר. במקום ״מה גורם ללקוח לבחור דווקא בך״ שאלי על פרט שלא יכול להופיע בשיחה עם אף עסק אחר.' : '';
    const retryInstruction = repair ? '\nניסיון נוסף. עד 32 מילים. שמרי על משימת השלב, לרבות שאלה במקרה של clarify או angle. אל תוסיפי מספרים, מחירים, קישורים או הבטחות.' : '';
    review = parseSalesReview(await complete(creative ? solModel : backupModel,credential,[
      {role:'system',content:salesReviewVoice + '\nכשיש priceAnswer, שמרי אותו בשלמותו בתחילת המענה והוסיפי רק תשובה לבקשה נוספת. כשנדרשת התחייבות לזמן מסירה, העתיקי את fulfillment במלואו. קישור לדוגמאות שמצורף על ידי המערכת נשאר, אין להקליד אותו במענה.' + task + retryInstruction},
      {role:'user',content:JSON.stringify(context)},
    ],AbortSignal.timeout(repair ? 7500 : creative || historical ? 12000 : 6500),salesReviewFormat,0,creative ? 1100 : 650));
  } catch {
    return skipped();
  }
  if (!review) return skipped();
  // Only the language detector can confirm a mismatch. A bilingual review sometimes flags a native reply.
  const issues = [...new Set([...hardIssues,...review.issues.filter(issue=>issue!=='wrong_language')])];
  // A finding remains useful even if the suggested historical rewrite would fail a safety check.
  if (historical) return audit(issues.length ? 'historical_flag' : 'historical_pass',issues);
  // Keep the presenter's name in Arabic script when the surrounding answer is Arabic.
  let text = arabicConversation(state.history) ? review.text.replace(/^(أنا\s+)[نנ]ועה(?=\s|[،.])/u,(_,prefix)=>prefix+'نوعا') : review.text;
  // A redundant sign-off must not discard a usable demonstration.
  const nameTail = /\s+איך קוראים לעסק(?: שלך)?\?\s*$/u;
  const segmenting = scriptScope(state).audience;
  if (nameTail.test(text) && (state.needsAngle || state.objection || state.stage==='sample' || state.brief.asked.has('name') || state.brief.name ||
      state.budgetExhausted || segmenting || (text.match(/[?؟]/gu)||[]).length>1)) {
    text = text.replace(nameTail,'').trim();
    if (segmenting==='גיל' && state.stage!=='sample' && !/[?؟]/u.test(text) && !state.history.some(t=>t.role==='user' && /ילדים|צעירים|מבוגרים|גילאי/u.test(t.content)))
      text += '\nלאילו קבוצות גיל רצית לפנות?';
  }
  if (!text || comparable(text) === comparable(reply.text)) return audit(issues.length ? 'flagged' : 'passed',issues);
  // A rewrite must not re-ask the outstanding discovery question instead of answering the scope request.
  const specialty = /סוג (?:ה)?מרפאה|איזו מרפאה|תחום (?:ה)?מרפאה|מרפאה מתמחה|תחום ההתמחות/u;
  if (state.stage==='scope' && !specialty.test(reply.text) && (/_{2,}/u.test(text) || (specialty.test(text) &&
      state.history.some(turn=>turn.role==='assistant' && specialty.test(turn.content)))))
    return audit('adapted');
  const hasPriceAnswer = reply.text.startsWith(offerText);
  const preservesPriceAnswer = !hasPriceAnswer || text.startsWith(reply.text);
  const preservesLanguage = arabicConversation(state.history)
    ? /\p{Script=Arabic}/u.test(text) && !/\p{Script=Hebrew}/u.test(text) : /\p{Script=Hebrew}/u.test(text);
  const extra = hasPriceAnswer && preservesPriceAnswer ? text.slice(reply.text.length) : text;
  const outsideDelivery = extra.replace(deliveryAnswer,'');
  if (!preservesPriceAnswer || !preservesLanguage || conversationIssues(state,text).length ||
      (state.stage==='clarify' && /^(?:מה|לא הבנתי|[?؟])/u.test(state.latest) && /איך קוראים|שם העסק/u.test(state.history.at(-2)?.content || '') && !/שם|נקרא|קוראים/u.test(text)) ||
      (state.stage==='clarify' && !state.knows && /איך קוראים לעסק|מה שם העסק/u.test(text)) ||
      (state.stage==='scope' && /(?:תסריטים|לגיל אחר)/u.test(state.latest) && /מכוון לשלוש|הכוונה לשלוש/u.test(text)) ||
      /(?:[0-9٠-٩]+|שני|שלושה|שבעה) (?:ימים|ימי|أيام|ساعات)|התחייבות לתוצאות|יחזיקו לדורות|הכי טוב|מובטח/u.test(outsideDelivery) ||
      /(?:הנחה של|מוזל|סגרנו|הזמנתי|לקחתי תשלום|הזמנה אושרה|לינק לתשלום|קישור לתשלום|[0-9]+\s*%|₪|شيكل|خصم|رابط الدفع|أضمن|سأرسل.{0,10}رابط)/u.test(extra) ||
      /(?:עוצרת כאן|מערכון|עסק אמיתי|עסק פעיל)/u.test(text) ||
      (state.objection==='delivery-time' && !text.includes(deliveryAnswer)) ||
      (state.objection==='chatgpt-ai' && !/AI|בינה מלאכותית|الذكاء الاصطناعي/iu.test(text) &&
        !state.history.some(t=>t.role==='assistant' && /אני דמות AI|כדמות AI|אני.*בינה מלאכותית|شخصية بالذكاء الاصطناعي/iu.test(t.content))) ||
      (state.stage==='scope' && /(?:אכין|נכין|אכתוב|תקבל|נכתוב|אשלח לך) (?:לך )?(?:שלוש|[2-9])/u.test(text)) || /\b(?:590|990|1290)\b|₪|שקל(?:ים)?(?=[ .!?,]|$)/u.test(extra) ||
      /(?:תוך|מסירה עד|מוכן בעוד|מוכן עד|אשלח עד).{0,22}(?:יום|ימים|שעה|שעות|מחר|השבוע|דקות)|(?:שלחתי|אשלח|שולחת|הנה)\s+(?:לך\s+)?(?:קישור|לינק)|(?:התשלום|החיוב) (?:אומת|נקלט|בוצע)/u.test(outsideDelivery) ||
      /[\w.+-]+@[\w.-]+\.\w{2,}|(?:\+?\d[\s().-]*){9,15}|(?:[a-z0-9-]+\.)+[a-z]{2,}\b/iu.test(text) ||
      !validateWarm(text,state).ok) {
    if (creative && !repair && !/https?:|www\.|@|#w=|#o=/iu.test(text)) {
      const revised = await reviewWarmSalesReply(history,reply,{repair:true});
      if (['composed','corrected'].includes(revised.review.outcome)) return revised;
    }
    return audit('flagged',issues);
  }
  // Try a tighter cut once if the hook pushes the product past sentence two.
  // Keep the verified copy if a second pass is unavailable.
  if (state.stage==='sample' && !repair && state.knows && spokenSentences(text).length!==2) {
    const revision=await reviewWarmSalesReply(history,reply,{repair:true});
    if (['composed','corrected'].includes(revision.review.outcome) && spokenSentences(revision.text).length===2)
      return revision;
  }
  const approvedLink = [workSamplesUrl(),cfg.siteUrl + '/assets/ex-bakery.mp4'].find(url => reply.text.includes(url));
  return {...audit(issues.length ? 'corrected' : 'composed',issues),text:[text,approvedLink].filter(Boolean).join(' ')};
}

function finalizeDraft(raw, offer) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/giu, '');
  let result;
  try { result = JSON.parse(cleaned); } catch { return null; }
  const read = field => typeof result?.[field] === 'string' ? result[field].trim() : '';
  const hook = read('hook'), reveal = read('reveal'), scene = read('scene'), action = read('action_quote');
  if (![hook, reveal, scene, action].every(Boolean)) return null;
  if ([hook, reveal, action].some(line => spokenSentences(line).length !== 1)) return null;
  const punctuate = line => /[.!?…]["״”’']?$/u.test(line) ? line : line + '.';
  const body = [hook, reveal, scene].map(punctuate).join(' ');
  const extraLine = read('extra_line');
  const extraWords = extraLine ? extraLine.split(/\s+/u).length : 0;
  const extraIsNew = extraLine && !(' ' + comparable(body) + ' ').includes(' ' + comparable(extraLine) + ' ');
  const scriptWords = `${body} ${action}`.split(/\s+/u).length;
  const canExtend = scriptWords + 2 < 70 && extraIsNew && extraWords >= 6 && extraWords <= 20 &&
    /[.!…]$/u.test(extraLine) && !extraLine.includes('?') && spokenSentences(extraLine).length === 1;
  const script = [body, ...(canExtend ? [extraLine] : []), punctuate(action), 'עמד בציפיות?'].join(' ');
  return JSON.stringify({reply:'',script,brief_quote:offer,buyer_quote:result.buyer_quote,action_quote:action});
}

export async function warmNoaReply(history, { beforeDraft = async () => true, offerAvailable = async () => true } = {}) {
  const scoped = currentConversation(history);
  const state = warmState(scoped);
  if (state.stage!=='terms' && state.move!=='respect' && isUnconditionalCheckoutRequest(state.latest)) return {text:approvalHelp(null,
    state.knows ? 'רוצה שאכתוב לך תסריט לפי מה שכבר שלחת?' : nextBriefQuestion(state) || 'מה לפרסם בסרטון?'),script:false,protected:true};
  if (state.stage === 'price' || (state.stage==='objection' && state.topics.includes('discount'))) {
    const available=await offerAvailable();
    if (arabicConversation(scoped)) return {text: available ?
      '590 ₪ بدل 990 ₪ لأول عشر مصالح. بتقرأ النص مجانًا وبتدفع بس بعد ما توافق على الإنتاج. أنا بقدّم الإعلان، ما في داعي تتصوّر.' :
      'حاليًا كل أماكن عرض الإطلاق محجوزة. ممكن تستفسر من ألون بالكتابة.',script:false,protected:true};
    const price = priceAnswer(state.latest);
    return {text:available ? price + (state.topics.includes('discount') ? ' אין לי אפשרות להוריד עוד את המחיר.' : '') : launchFullText,script:false};
  }
  if (!state.mustScript) return { text: warmFallback(state), script: false };
  const retry = (reason, checks) => ({ text: 'התסריט עוד לא מוכן. הפרטים כבר כאן, ואפשר לכתוב ״נסי שוב״ כדי שאמשיך מאותה נקודה.', script: false, reason, checks });
  if (!await beforeDraft()) return retry('request_limit');
  const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
  if (!credential) return retry('gateway_not_configured');

  const turns = scoped.slice(-14).map(({role, content}) => ({
    role, content: content.slice(0, 1250).replace(/https?:\/\/[^\s]+/gu, '[קישור שהוסר]'),
  }));
  const examples = selectExamples(state);
  const system = 'המשימה שלך עכשיו היא כתיבת פרסומת שלמה. אין תשובת צ׳אט ואין שלב גילוי.\n' + buildWarmPrompt(state, examples);
  const assignment = 'כתבי עכשיו את הפרסומת המדוברת לפי הנחיית הפתיחה. הציגי את ההצעה ואת רגע הקנייה מיד וסיימי בפעולה אחת. ' +
    'זה הבריף הסגור:\n' + JSON.stringify({ name:state.brief.name, offer:state.brief.offer });
  const [configuredModel, configuredBackup] = modelOrder();
  const primary = solModel;
  const backup = configuredModel === primary ? configuredBackup : configuredModel;
  const deadline = Date.now() + 24000;
  let accepted = null;
  let rejected = null;
  let reason = 'draft_rejected';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (deadline - Date.now() < 3000) break;
    if (!await reserveGeneration()) return accepted || retry('generation_limit');
    const revision = accepted || rejected;
    const editing = accepted
      ? 'ערכי את הפרסומת לפני מסירה. קראי את שני המשפטים הראשונים לבד. קצרי כך שהעקיצה תישמע בקול ותיפתר מיד בהצעה. אם היא מתאימה באותה מידה למוצר אחר, בחרי פרט שהקונה הזה באמת מכיר. בדקי כל הבטחה, מחיר, מרקם, צבע, מקום מכירה או זמן מול הבריף. כל טענה מוצגת כעובדה רק כשהלקוח מסר אותה. הביאי גרסה שלמה עם כל השדות.'
      : 'תקני את הליקויים בטיוטה ובציטוטים מהפתיחה. אם צריך להכיר את הבריף כדי להבין את הפתיחה, בחרי רגע חדש. הביאי גרסה שלמה עם כל השדות.';
    const direction = revision ? system + '\n' + editing : system;
    const request = revision ? assignment + '\nטיוטה לעריכה בלבד:\n' +
      JSON.stringify({draft:revision.text, checks:revision.failures || []}) : assignment;
    const messages = [{role:'system',content:direction}, ...turns, {role:'user',content:request}];
    // Only polish an accepted draft on the primary. Use the backup for recovery.
    const model = attempt === 0 || accepted ? primary : backup;
    let raw;
    try {
      const timeout = Math.max(1, Math.min(15000, deadline - Date.now()));
      raw = await complete(model, credential, messages, AbortSignal.timeout(timeout), warmFormat, rejected ? 0.35 : 0.7, 1600);
    } catch (error) {
      console.info('[noa draft model]', error.status || error.name);
      if (accepted && error.status === 402) return accepted;
      reason = error.status === 402 ? 'gateway_credit' : error.name === 'TimeoutError' ? 'model_timeout' : 'model_unavailable';
      continue;
    }
    const draft = unpackWarmReply(finalizeDraft(raw,state.brief.offer), scoped, examples);
    if (draft && !draft.invalid) {
      if (attempt > 0) return draft;
      accepted = draft;
      continue;
    }
    reason = draft ? 'draft_rejected' : raw ? 'draft_missing' : 'model_empty';
    if (draft?.invalid) rejected = draft;
    if (process.env.VERCEL_ENV === 'preview')
      console.info('[noa draft rejected]', reason, draft?.text?.split(/\s+/u).length || 0, draft?.failures.map(f=>f.split(/[:"]/u,1)[0]));
  }
  return accepted || retry(reason,rejected?.failures.map(f=>f.split(/[:"]/u,1)[0]));
}
