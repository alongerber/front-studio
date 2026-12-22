// Noa warm core: deterministic state, fact card, example bank, validators.
// Pure module (no imports) so it is unit-testable without DB/model deps.
// Principle from research: code owns stage/price/facts; the model only phrases.

const norm = t => String(t || '').normalize('NFKC').replace(/[״"]/g, '"').trim();
const words = t => norm(t).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);
const contentWords = t => words(t).filter(w => w.length >= 3 && !STOP.has(w));
const STOP = new Set('אני אתה את הוא היא אנחנו הם זה זו של על עם לא כן גם רק אם כי אז מה מי איך למה יש אין היה יהיה להיות שלי שלך שלו שלה שלנו שלהם את ה ו ב ל מ כ ש'.split(' '));

// ---------- Example bank: 30+ tagged, from approved outreach + spec objections.
// text = the move to learn, never to copy (validator enforces 6-word overlap).
export const EXAMPLE_BANK = [
  // opening hooks from approved outreach (attack the video/situation, specific detail)
  {stage:'opening',vertical:'garage',mechanism:'tease',why:'פרט ויזואלי אחד מהסרטון הופך להקנטה שחוזרת לעסק',text:'22 שניות אתה מסתובב סביב האוריס ולא קורה כלום. אצלי, מי שמסתובב סביבי 22 שניות לא יוצא בלי לגעת.'},
  {stage:'opening',vertical:'locksmith',mechanism:'pain-scene',why:'רגע הכאב האמיתי של הלקוח, לא מפרט המוצר',text:'אף אחד לא מתקשר למנעולן בגלל קופסה. מתקשרים ב־2 בלילה, בחוץ, כשהדלת מסתכלת עליך ולא נפתחת.'},
  {stage:'opening',vertical:'pizza',mechanism:'tease',why:'הפגם הספציפי הוא הבדיחה, בלי להעליב את האדם',text:'הפיצה שלכם. הווטרמרק של חשבון רכבי יוקרה מהטיקטוק. מישהו אחר מקבל קרדיט על הכל־בה שלכם.'},
  {stage:'opening',vertical:'bakery',mechanism:'double-meaning',why:'דו־משמעות שחוזרת למוצר, ואז הפספוס העונתי',text:'סופגניית פיסטוק עם עוגייה, וכל מה שיש לך להגיד עליה זה "That\'s it"? אצלי בפה היא הייתה מקבלת יותר מילים.'},
  {stage:'opening',vertical:'restaurant',mechanism:'pain-scene',why:'איך הצופה באמת צופה, בלי סאונד',text:'53 שניות בלי כתוביות, בתוך רעש של מסעדה. בלי סאונד זה אנשים מזיזים שפתיים ליד דג. וככה רוב האנשים צופים.'},
  {stage:'opening',vertical:'fitness',mechanism:'tease',why:'הניצחון הוסתר, המנצחת לא בפריים',text:'אמרת "אמרתי לך" שלוש פעמים. המתאמנת שעשתה שלושה מתח לא מופיעה אפילו פעם אחת. סיפרת על הניצחון והסתרת את המנצחת.'},
  {stage:'opening',vertical:'beauty',mechanism:'pain-scene',why:'מה שהלקוחה לא יודעת גורם לה לגלול',text:'חצי פנים בסלפי, אפס מילים על הטיפול. מי שלא מכירה אתכן לא יודעת מה עשיתן ולמה דווקא אצלכן. אז היא גוללת הלאה.'},
  {stage:'opening',vertical:'boutique',mechanism:'double-meaning',why:'המחיר הוא הדבר הסקסי וקברו אותו בסוף',text:'המחיר שלך הוא הדבר הכי סקסי בסרטון ואת קברת אותו אחרי 20 שניות של כלום.'},
  {stage:'opening',vertical:'barber',mechanism:'tease',why:'הכסף הגדול לא מופיע בסרטון',text:'הפייד חד. הסרטון תמונה אחת שלא זזה. ויש לכם אקדמיה למתחילים, הכסף הגדול, והיא לא מופיעה בשום מקום.'},
  {stage:'opening',vertical:'nails',mechanism:'pain-scene',why:'הסיבה האמיתית שהלקוחה באה',text:'היא לא באה בשביל הלק. היא באה בשביל הרגע שהיא מסתכלת על הידיים שלה ומחייכת בלי סיבה.'},
  {stage:'opening',vertical:'food',mechanism:'double-meaning',why:'הוק עם דו־משמעות שנסגר על המוצר',text:'פרווה, אבל אצלי זה לא אומר שאני מתאפקת.'},
  {stage:'opening',vertical:'flowers',mechanism:'tease',why:'הקנטה על האיחור של הקונה, לא על החנות',text:'אם היא עדיין מחכה לפרחים, אתה כבר מאחר.'},
  {stage:'opening',vertical:'gifts',mechanism:'pain-scene',why:'הרגע שבו הקונה תקוע בלי מתנה',text:'הנסיך נולד, ואתה עדיין בלי מתנה ביד.'},
  {stage:'opening',vertical:'plumber',mechanism:'double-meaning',why:'התקלה מתוודה, משחק מילים על המוצר',text:'הדוד לא מטפטף, הוא מתוודה.'},
  {stage:'opening',vertical:'electrician',mechanism:'tease',why:'מפרט לא מדליק, תחושת החדר כן',text:'לקוח לא נדלק ממפרט, הוא נדלק כשהסלון שלו מפסיק להיראות כמו חדר חקירות.'},
  {stage:'opening',vertical:'ac',mechanism:'pain-scene',why:'הפרט המגעיל שהוא ההוכחה',text:'זה לא קפה, זה מה שנשמת כל הקיץ.'},
  {stage:'opening',vertical:'bikes',mechanism:'double-meaning',why:'דו־משמעות שחוזרת למוצר',text:'הוא אדום, הוא חשמלי, והוא מחכה שתעלה עליו.'},
  {stage:'opening',vertical:'sushi',mechanism:'tease',why:'המספרים מהסרטון עצמו הם ההקנטה',text:'904 צפיות, אפס לייקים, וקריין ששואל שוב ושוב מה גורם לכם לחזור. כנראה שלא הוא.'},
  // discovery: conversation first, one detail at a time, no script offer yet
  {stage:'discovery',vertical:'health',mechanism:'tease',why:'מקניטה על המבוכה סביב המוצר ושואלת מי קונה, בלי להציע כלום',text:'אמצעי מניעה לגיל הזהב זה המוצר היחיד שהלקוח קונה ומקווה שאף אחד לא ראה. מי מזמין אצלכם, הוא או הילדים שלו?'},
  {stage:'discovery',vertical:'bakery',mechanism:'pain-scene',why:'שאלה על הרגע המדויק שבו נגמר, חושפת כאב בלי נאום',text:'חלות לשישי זה קל. השאלה היא באיזו שעה מי שמגיע כבר שומע "נגמר". מתי זה קורה אצלכם?'},
  {stage:'discovery',vertical:'garage',mechanism:'tease',why:'מגיבה למה שנאמר ושואלת על הלקוח, לא על המוצר',text:'פוליש וננו. מי מגיע אליך יותר, מי שאוהב את האוטו או מי שמוכר אותו שבוע הבא?'},
  {stage:'discovery',vertical:'beauty',mechanism:'pain-scene',why:'פרט אחד מהחיים של הלקוחה פותח שיחה',text:'לק ג׳ל זה לא הציפורן, זה שלושה שבועות בלי להתנצל על הידיים. מה הלקוחות שלך מבקשות הכי הרבה, צבע או שקט?'},
  {stage:'discovery',vertical:'flowers',mechanism:'tease',why:'הקנטה על הקונה ושאלה שמגדירה את העסק',text:'פרחים קונים בשני מצבים: אהבה או אשמה. אצלך מה מנצח?'},
  {stage:'discovery',vertical:'locksmith',mechanism:'pain-scene',why:'שעת הכאב היא השאלה',text:'מנעול חכם נשמע יפה ביום. בלילה, כשהטלפון מת, הוא עדיין פותח?'},
  // discovery plain: natural, no punchline. Most of a real conversation sounds like this.
  {stage:'discovery',vertical:'bakery',mechanism:'plain',why:'הקשבה ושאלה פשוטה, בלי פאנץ׳. ככה נשמעת שיחה',text:'הבנתי. ומי קונה אצלכם בדרך כלל, אנשים מהשכונה או כאלה שעוברים בדרך?'},
  {stage:'discovery',vertical:'garage',mechanism:'plain',why:'תגובה אנושית קצרה למה שנאמר, ואז שאלה אחת',text:'אוקיי. ומה מביא אותם אליך בפעם הראשונה, המלצה או שהם פשוט נתקעים ליד?'},
  {stage:'discovery',vertical:'beauty',mechanism:'plain',why:'לא כל תשובה צריכה להיות חכמה. לפעמים פשוט שואלים',text:'כן, זה הגיוני. מה הן מבקשות הכי הרבה לאחרונה?'},
  {stage:'discovery',vertical:'flowers',mechanism:'plain',why:'שאלה עניינית שמגדירה את העסק בלי התחכמות',text:'ומתי יש אצלך הכי הרבה לחץ, בשישי או בערב חג?'},
  {stage:'discovery',vertical:'restaurant',mechanism:'plain',why:'מקשיבה ומחזירה את מה ששמעה, בלי לקשט',text:'אז בעיקר משפחות בסוף שבוע. מה הם מזמינים כמעט תמיד?'},
  {stage:'discovery',vertical:'locksmith',mechanism:'plain',why:'שאלה פשוטה על הלקוח, לא על המוצר',text:'הבנתי. ורוב הפניות הן חירום בלילה או התקנות מתוכננות?'},
  {stage:'discovery',vertical:'health',mechanism:'plain',why:'במוצר רגיש: פשוט, מכבד, בלי בדיחה',text:'הבנתי, אז ההזמנה היא בעיקר בשביל ההורים. מה חשוב להם יותר, שהחבילה תגיע מהר או שלא יראו מה יש בפנים?'},
  {stage:'discovery',vertical:'boutique',mechanism:'plain',why:'תגובה קצרה ושאלה שפותחת, בלי משחק מילים',text:'יפה. ומי נכנסת אלייך בדרך כלל, מישהי שמחפשת משהו ספציפי או כזו שמסתובבת?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'עוד לא ידוע מה העסק: מגיבה בפשטות ושואלת, בלי להניח מקצוע',text:'היי. מה העסק שלך עושה?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'פתיחה טבעית בלי פאנץ׳ ובלי ניחוש תחום',text:'הבנתי. ומה העסק עושה בדיוק?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'שאלה אחת פשוטה שפותחת שיחה',text:'אוקיי. מי הלקוחות שלך בדרך כלל?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'לא מנחשת מקצוע מהדוגמאות, שואלת',text:'ספר לי קצת, מה אתה מוכר ולמי?'},
  // script moves
  {stage:'script',vertical:'garage',mechanism:'pain-scene',why:'הלקוח קונה רגע, לא ציפוי',text:'הלקוח לא קונה ציפוי, הוא קונה את הרגע שהוא רואה את עצמו בהשתקפות.'},
  {stage:'script',vertical:'bakery',mechanism:'pain-scene',why:'חלוקה חברתית שרק מקומי מכיר',text:'בשישי בבוקר בית שאן מתחלקת לשניים: מי שכבר היה אצל אריאל, ומי שעוד יעמוד בתור.'},
  {stage:'script',vertical:'locksmith',mechanism:'double-meaning',why:'שאלה שמחזירה את הדלת למרכז',text:'הדלת שלך מכירה אותך. השאלה אם היא מכירה גם את מי שמנסה להיכנס כשאתה לא בבית.'},
  {stage:'script',vertical:'beauty',mechanism:'tease',why:'התוצאה בלי להגיד אותה',text:'אף אחד לא צריך לדעת. כולם רק צריכים לשים לב שמשהו השתנה.'},
  {stage:'script',vertical:'boutique',mechanism:'double-meaning',why:'מחיר קודם, ואז איך זה יושב',text:'שלוש חולצות, שישים שקל. עכשיו כשיש לי את תשומת הלב שלך, בואי נדבר על איך הן יושבות.'},
  {stage:'script',vertical:'barber',mechanism:'pain-scene',why:'לפני־אחרי במשפט אחד',text:'הוא נכנס עם שיער. הוא יצא עם קו. וביניהם יד שלמדה לעשות את זה.'},
  // objections from spec
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'יקר = תוכיחי ששווה; סיכון אפס בתסריט חינם',text:'יקר יחסית למה, לתקציב שיש עכשיו או למה שסרטון כזה יחזיר? על השני אני עונה בתסריט, בחינם, לפני שקל אחד.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'סירוב רגוע ל־350 שומר מחיר ומוכר ביטחון',text:'אז לא היום. המחיר שלי 590 ולא אזיז אותו כדי לסגור. כשהתקציב יתאים, התסריט עדיין בחינם.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'מתחרה זול: ההוכחה היא התסריט, לא ויכוח',text:'אם זה באמת אותו דבר, קח אותו, חסכת 190. ההבדל היחיד שאני יכולה להראות לך הוא התסריט עצמו, והוא בחינם.'},
  {stage:'objection',vertical:'any',mechanism:'pain-scene',why:'שרפתי כסף: הבעיה בסוף הסרטון, לא בצילום',text:'רוב הסרטונים ששורפים כסף נכשלים בזה שאף אחד לא הבין מה לעשות אחרי שצפה. אצלי הסוף נכתב קודם.'},
  {stage:'objection',vertical:'any',mechanism:'tease',why:'ChatGPT: יש טקסט, חסרה מגישה',text:'מצוין, יש לך טקסט. חסר לך מישהי שתגיד אותו למצלמה, תערוך ותשים כתוביות. זה החלק שלי, אתה רק מאשר.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'אין זמן: הוא לא מצטלם, היא כן',text:'אתה לא מצטלם, אני מצטלמת. אתה כותב לי מה אתה מוכר, קורא תסריט, מאשר. זה כל הזמן שזה לוקח ממך.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'לשאול שותפה: תקציר מוכן להעברה',text:'שלח לה את זה כמו שזה: תסריט חינם, 590 רק אם אישרנו ורוצים להפיק, אנחנו לא מצטלמים.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'צריך לחשוב: על מה בדיוק, מחיר או שיעבוד',text:'תחשוב. רק תגיד לי על מה בדיוק, המחיר או אם זה יעבוד? כי על השני אני יכולה לענות עכשיו, בתסריט.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'זהות: לא מתנצלת, חוזרת לתסריט',text:'אני נועה. מאחוריי סטודיו ובן אדם שמפיק. את התסריט אני כותבת, את הסרטון אני מגישה. מה שרלוונטי לך זה אם הלקוחות שלך יעצרו עליו.'},
  {stage:'closing',vertical:'any',mechanism:'reframe',why:'אהבתי: אישור קודם, תשלום אחר כך, בלי טקס',text:'לאישור כותבים את שורת האישור שצורפה לטיוטה, והמערכת שולחת קישור תשלום. בלי אישור לטיוטה האחרונה אין תשלום.'},
  {stage:'closing',vertical:'any',mechanism:'tease',why:'שתיקה אחרי תסריט: חד ולא מתחנן',text:'קראת? אם זה לא עשה לך את זה, תגיד. אני מעדיפה לא על שתיקה.'},
  // objection/closing plain: the crack is sharp, the follow-up question is simple.
  {stage:'objection',vertical:'any',mechanism:'plain',why:'אחרי פיצוח מחיר, שאלת המשך פשוטה על תוצאה עסקית, לא התחכמות',text:'הבנתי. לפני שמדברים על מחיר, מה הלקוחות שלך שואלים לפני שהם סוגרים?'},
  {stage:'objection',vertical:'any',mechanism:'plain',why:'לא הבנתי: מפשטת במשפט אחד ושואלת מה לא ברור, בלי להתגונן',text:'צודק, הסברתי מסובך. בקצרה: אני כותבת תסריט, אתה קורא ומאשר, ורק אז מחליטים על סרטון. מה לא היה ברור?'},
  {stage:'objection',vertical:'any',mechanism:'plain',why:'שותף/ה: תקציר פשוט להעברה, בלי לחץ ובלי בדיחה',text:'בטח, תעביר לה ככה: תסריט בחינם, משלמים רק אם מאשרים ורוצים להפיק. רוצה שאשלח לך את זה מסודר?'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'סגירה רכה וברורה: צעד אחד, כן או לא, בלי לחץ',text:'מעולה. אני שולחת לך את התסריט לקריאה, ואתה אומר לי כן או לא. בסדר?'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'איך מתחילים: צעד ראשון קטן ופשוט, לא טקס מכירה',text:'מתחילים פשוט: ספר לי במשפט מה אתה מוכר, ואני כותבת לך תסריט לקריאה.'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'אחרי תסריט: אישור או תיקון, שאלה אחת פשוטה',text:'קראת? אם זה מתאים נאשר ונתקדם, ואם לא תגיד לי מה לא עבד.'},
];
// Negative example: forced "interesting" follow-up. Never inject as a model;
// the prompt names it as what not to do, and the validator catches its shape.
export const NEGATIVE_EXAMPLE = 'הלטאה שמביאה לך הכי הרבה סיפורים או כאב ראש, כזו שיש לה אופי. יש לך אחת כזאת, או שכל הלטאות אותו דבר אצלך?';

const VERTICAL_HINTS = [
  ['garage',/מוסך|רכב|אוטו|פוליש|ציפוי|מכונאי/],['bakery',/מאפיי|חלה|חלות|ג׳חנון|גחנון|סופגני|מאפה/],
  ['locksmith',/מנעול|דלת|מפתח/],['pizza',/פיצה/],['restaurant',/מסעדה|דגים|שווארמה|סושי|פסטה|גלידה/],
  ['beauty',/קוסמטי|איפור|גבות|ציפורניים|לק|החלקה|צמות|קליניקה|טיפול פנים/],['barber',/ברבר|תספורת|ספר|פייד/],
  ['boutique',/בוטיק|בגדים|חולצות|שמלה|אופנה/],['fitness',/כושר|מאמן|אימון|משקולות/],
  ['flowers',/פרחים|זר/],['gifts',/מתנות|מארז/],['plumber',/אינסטלטור|דוד|צנרת/],
  ['electrician',/חשמלאי|חשמל|תאורה/],['ac',/מזגן|מזגנים/],['bikes',/אופניים/],
  ['health',/חיתולים|תרופות|בית מרקחת|מרפאה|רופא|אמצעי מניעה|קונדום|גיל הזהב/],
];
export function detectVertical(text) {
  for (const [v, re] of VERTICAL_HINTS) if (re.test(text)) return v;
  return 'unknown';
}

// ---------- Fact card: only what the customer said ----------
export function factCard(history) {
  const user = history.filter(t => t.role === 'user').map(t => norm(t.content));
  const joined = user.join(' \n ');
  const numbers = new Set((joined.match(/\d+(?:[.,]\d+)?/g) || []));
  return { user, joined, numbers, vertical: detectVertical(joined),
    factWords: new Set(contentWords(joined)) };
}
const KNOWN_OFFER = /יש לי|אני מוכר|אנחנו מוכרים|העסק שלי|מוכרים|חנות|מאפיי|מוסך|מסעדה|קליניקה|בוטיק|חיתולים|מוצר|שירות/;
export function knowsOffer(history, facts) {
  const userText = facts.joined;
  if (facts.vertical !== 'unknown') return true;
  return KNOWN_OFFER.test(userText) && contentWords(userText).length >= 2;
}

// ---------- Objection classification + buying signals ----------
// One move per type: short acknowledgement, one sharp crack, one simple
// follow-up question back to the business/outcome. Never two questions.
export const OBJECTION_MOVES = {
  'price': 'מחיר: הכרה קצרה, פיצוח אחד של סיכון־אפס (תסריט חינם לפני שקל), ושאלת המשך פשוטה אחת על הלקוחות שלו, למשל מה הם שואלים לפני שהם סוגרים.',
  'hard-budget': 'תקציב קשיח: כבוד וסירוב רגוע, המחיר לא זז ואין הנחה. דלת פתוחה כשהתקציב יתאים, בלי שאלה לוחצת.',
  'competitor': 'מתחרה זול: לא מתווכחת על מחיר של אחרים. ההוכחה היחידה היא התסריט עצמו, בחינם, ושאלה פשוטה אחת מה חסר לו שם.',
  'burned-ads': 'שרף כסף בפרסום: הכרה בכאב בלי בדיחה, פיצוח אחד (הסוף נכתב קודם), ושאלה פשוטה מה קרה בפעם הקודמת.',
  'chatgpt-ai': 'ChatGPT/AI: יש לו טקסט, חסרה מגישה שמצטלמת ועורכת. בלי להתנצל ובלי להתגונן, חזרה לתסריט.',
  'time-camera': 'זמן/הצטלמות: הוא לא מצטלם, את כן. הזמן שלו הוא לקרוא ולאשר, וזהו.',
  'partner': 'שותף/ה: תקציר קצר ומוכן להעברה כמו שהוא, בלי לחץ ובלי לנסות לעקוף אותו.',
  'not-interested': 'לא מעוניין: מכבדת ועוצרת מיד, בלי ניסיון נוסף ובלי שאלה.',
  'confused': 'לא הבנתי: מפשטת במשפט אחד, בלי מונחים, ושואלת שאלה אחת מה לא היה ברור. לא חוזרת על הנאום.',
  'think': 'צריך לחשוב: שואלת על מה בדיוק, מחיר או אם זה יעבוד, כי על השני אפשר לענות בתסריט עכשיו.',
  'discount': 'בקשת הנחה: אין הנחות, בנעימות ובביטחון. התסריט חינם הוא ההוכחה, לא המחיר.',
};
export function classifyObjection(latest) {
  const t = norm(latest).toLowerCase();
  if (/לא מעוניין|לא מעוניינת|^הסר|תפסיק/.test(t)) return 'not-interested';
  if (/מקסימום\s*\d|עד \d{3}|תקציב שלי|אין לי תקציב/.test(t)) return 'hard-budget';
  if (/מתחרה|מישהו אחר.*\d|נותן.*ב־?\d{3}|בחצי מחיר/.test(t)) return 'competitor';
  if (/שרפתי|לא קיבלתי פניות|פרסום לא עבד|בזבזתי.*פרסום/.test(t)) return 'burned-ads';
  if (/chatgpt|צ׳אט|כותב לבד|נראה ai|את בוט|את ai|את רובוט/.test(t)) return 'chatgpt-ai';
  if (/אין לי זמן|לא מצטלם|לא רוצה להצטלם|אין זמן/.test(t)) return 'time-camera';
  if (/לשאול את|שותף|שותפה|אשתי|בעלי/.test(t)) return 'partner';
  if (/הנחה|תורידי|יותר זול/.test(t)) return 'discount';
  if (/יקר|למה.*יקרים|כמה.*עולה|מה המחיר/.test(t)) return 'price';
  if (/לא הבנתי|מה זאת אומרת|לא ברור/.test(t)) return 'confused';
  if (/צריך לחשוב|אחשוב|תן לי לחשוב/.test(t)) return 'think';
  return null;
}
export function detectBuyingSignal(latest) {
  const t = norm(latest);
  if (/איך משלמים|לשלם|מאשר|אהבתי|סוגרים|יאללה סגור/.test(t)) return 'pay';
  if (/איך מתחילים|מה עושים|מה הצעד|מתי מתחילים|כמה זמן לוקח/.test(t)) return 'start';
  if (/^(שלחי|תשלחי|שלח|תשלח)(?=$|[\s.!])|שלחי לי|תשלחי לי/.test(t)) return 'send';
  if (/כמה.*עולה|מה המחיר|^מחיר/.test(t)) return 'price';
  if (/מעניין|נשמע טוב|בואי ננסה|קדימה/.test(t)) return 'interest';
  return null;
}

export function explainsOffer(text) {
  const t = norm(text);
  return /(?:כותבת|מכינה|מגישה).{0,40}(?:פרסומ|סרטון)|סרטון פרסומת|פרסומות קצרות/.test(t) &&
    /תסריט.{0,25}בחינם|בחינם.{0,25}תסריט/.test(t);
}

// ---------- State machine ----------
export function warmState(history) {
  const facts = factCard(history);
  const latest = norm(history.at(-1)?.content || '');
  const assistantTurns = history.filter(t => t.role === 'assistant').length;
  const userTurns = history.filter(t => t.role === 'user').length;
  const assistantQs = history.filter(t => t.role === 'assistant' && t.content.includes('?')).length;
  const askedScript = /תסריט|טיוטה|תכתבי סרטון|כתבי לי סרטון/.test(latest);
  const scriptDelivered = history.some(t => t.role === 'assistant' && t.content.split(/\s+/).length >= 40);
  // Pacing signals: conversation builds before any script is offered/fired.
  const prevAssistant = [...history].reverse().find(t => t.role === 'assistant');
  const answeredQuestion = assistantTurns >= 1 && !!prevAssistant?.content.includes('?') &&
    contentWords(latest).length >= 1 && !/^(לא|לא מעוניין|הסר|יקר)/.test(latest);
  const interestSignal = /^(כן|יאללה|מעניין|תשלחי|שלחי|ספרי|איך זה עובד|מה עושים|בואי|קדימה|נשמע טוב|אהבתי)/.test(latest) ||
    /מעניין אותי|תשלחי לי|איך מתחילים/.test(latest);
  const knows = knowsOffer(history, facts);
  // Offer allowed only after an answer, interest, explicit request, or 2 exchanges.
  const scriptOfferAllowed = askedScript || interestSignal || assistantTurns >= 2;
  // Delivery (mustScript) only on explicit request, or interest after 2 exchanges.
  const scriptReady = knows && !scriptDelivered &&
    (askedScript || (interestSignal && assistantTurns >= 2));
  const objection = classifyObjection(latest);
  const buyingSignal = detectBuyingSignal(latest);
  let stage = 'opening';
  if (/^(הסר|תפסיק|לא מעוניין|לא מעוניינת|STOP)/i.test(latest)) stage = 'optout';
  else if (/בן אדם|אדם אמיתי|לדבר עם מישהו|תלונה|החזר|חיוב כפול/.test(latest)) stage = 'human';
  else if (/את בוט|את AI|את רובוט|נראה AI|את אמיתית/.test(latest)) stage = 'identity';
  else if (/כמה.*עולה|מה המחיר|^מחיר/.test(latest)) stage = 'price';
  else if (/יקר|מקסימום \d|תקציב|הנחה|יותר זול|מתחרה.*\d|ב־\d{3}/.test(latest)) stage = 'objection';
  else if (/שרפתי|לא קיבלתי פניות|chatgpt|צ׳אט|אין לי זמן|לא מצטלם|לשאול את|צריך לחשוב|אחשוב|לא הבנתי|לא ברור/.test(latest.toLowerCase())) stage = 'objection';
  else if (buyingSignal === 'pay' || (scriptDelivered && buyingSignal) ||
      (buyingSignal === 'start' && assistantTurns >= 1) ||
      (buyingSignal === 'send' && scriptDelivered)) stage = 'closing';
  else if (scriptReady) stage = 'script';
  else if (assistantTurns >= 1) stage = 'discovery';
  const mustScript = stage === 'script';
  const offerExplained = history.some(t => t.role === 'assistant' && explainsOffer(t.content));
  const needsOfferExplanation = knows && !offerExplained && !scriptDelivered &&
    ['opening','discovery'].includes(stage);
  // Price may be stated only when asked/objection/closing, or after a script.
  const priceAllowed = ['price','objection','closing','identity'].includes(stage) || scriptDelivered;
  return { stage, objection, buyingSignal, facts, history, assistantQs, assistantTurns, userTurns, askedScript,
    answeredQuestion, interestSignal, scriptOfferAllowed, scriptDelivered,
    offerExplained, needsOfferExplanation,
    mustScript, priceAllowed, maxQuestionsBeforeScript: 3 };
}

// ---------- Example selection: stage match, other vertical, diverse mechanism ----------
export function selectExamples(state, n = 4) {
  const stageMap = {opening:'discovery',discovery:'discovery',script:'script',objection:'objection',
    price:'objection',identity:'objection',closing:'closing',human:'closing',optout:'closing'};
  const want = stageMap[state.stage] || 'opening';
  // Unknown business: only neutral examples. A vertical example here leaks
  // into an invented profession (she once decided the customer was a locksmith).
  const unknownBiz = state.facts.vertical === 'unknown';
  const okVertical = e => unknownBiz ? e.vertical === 'any' : e.vertical !== state.facts.vertical;
  let pool = EXAMPLE_BANK.filter(e => e.stage === want && okVertical(e));
  if (pool.length < n) pool = pool.concat(EXAMPLE_BANK.filter(e => e.stage !== want && okVertical(e) && !pool.includes(e)));
  // Conversation stages learn plain only. One sharp example in the prompt is
  // enough for the model to answer a first business detail with a punchline.
  if (['opening','discovery'].includes(state.stage)) {
    const plain = pool.filter(e => e.mechanism === 'plain');
    if (plain.length >= n) pool = plain;
  }
  const seed = [...state.facts.joined].reduce((a,c) => a + c.charCodeAt(0), 0);
  // Restraint: conversation stages learn plain; key moments learn sharp.
  const plainStage = ['opening','discovery'].includes(state.stage);
  const scored = pool.map((e,i) => ({e, s:
    (e.vertical !== state.facts.vertical ? 3 : -5) +
    (plainStage ? (e.mechanism === 'plain' ? 4 : -2) : (e.mechanism === 'plain' ? -3 : 2)) +
    ((seed + i * 7) % 5) / 10 }));
  scored.sort((a,b) => b.s - a.s);
  const picked = [], mechanisms = new Set();
  if (!plainStage) { // key moment: sharp crack, but one plain follow-up example
    const plain = scored.find(({e}) => e.mechanism === 'plain' && e.stage === want);
    if (plain) { picked.push(plain.e); mechanisms.add('plain'); }
  }
  for (const {e} of scored) {
    if (picked.length >= n) break;
    if (e.mechanism !== 'plain' && mechanisms.has(e.mechanism)) continue;
    picked.push(e); mechanisms.add(e.mechanism);
  }
  for (const {e} of scored) {
    if (picked.length >= n) break;
    if (!picked.includes(e)) picked.push(e);
  }
  return picked.slice(0, n);
}


// Wit markers: double-meaning/tease signatures. Natural replies don't contain these.
const WIT = /אצלי[^.]{0,30}(גדול|נכנס|יוצא|בפה|לגעת)|נכנס לי לפה|בלי לגעת|לא מתאפקת|תעלה עליו|הוא מתוודה|לא נדלק|בן יותר מהרבה נכדים|מנקה את האבק מהשיחה|אצלי זה לא אומר/;
export const witCount = t => (norm(t).match(new RegExp(WIT.source, 'g')) || []).length;

// ---------- Validators ----------
const FORBIDDEN = [
  [/אשמח/, 'אשמח'], [/בהחלט/, 'בהחלט'], [/תודה על פנייתך/, 'תודה על פנייתך'],
  [/פתרון מושלם/, 'פתרון מושלם'], [/לשלב הבא/, 'לשלב הבא'], [/בעולם התחרותי/, 'בעולם התחרותי'],
  [/עסק (מהמם|מדהים|מקסים)/, 'מחמאה ריקה'], [/היי! שמחה להכיר/, 'פתיחה גנרית'],
  [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'אימוג׳י'],
  [/https?:|www\.|wa\.me/, 'קישור מהמודל'],
  [/מאשר(?:ת)? את התסריט\s+[a-f0-9]{6,}/i, 'קוד אישור מהמודל'],
  [/\[[^\]]{1,20}\]/, 'מציין מקום'],
  [/מבטיחה (מכירות|פניות|תוצאות)|יגדיל (לך )?(מכירות|פניות) ב|מובטח/, 'הבטחת תוצאה'],
];
const INVENTED_SERVICES = ['משלוח','הזמנה מראש','סגר מראש','הזמין מראש','שמר מראש','להזמין מראש','לסגור מראש','שמירה בצד','אחריות לכל החיים','הכי טוב בעיר','הכי זול','מבצע מיוחד','שנים של ניסיון','אלפי לקוחות','מאות לקוחות מרוצים'];
const ALLOWED_NUMBERS = new Set(['590','40','5','1290','190']);
function ngrams(text, n = 6) {
  const w = words(text); const out = new Set();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
}
export function validateWarm(text, state, examples = [], {isScript = false} = {}) {
  const failures = [];
  const t = norm(text);
  if (!t) return {ok:false, failures:['ריק']};
  for (const [re, label] of FORBIDDEN) if (re.test(t)) failures.push('ביטוי אסור: ' + label);
  if (state.stage !== 'identity' && /פרזנטורית דיגיטלית|אני (בוט|AI|סוכנת AI|דיגיטלית)/.test(t))
    failures.push('הצגה כדיגיטלית/AI מחוץ לשאלת זהות');
  if (!state.priceAllowed && /\b590\b/.test(t)) failures.push('מחיר 590 לפני שלב מותר');
  if ((t.match(/\?/g) || []).length > 1) failures.push('יותר משאלה אחת');
  if (/או שכל ה\S+ אותו דבר|כזו שיש לה אופי|שמביאה לך הכי הרבה סיפורים/.test(t))
    failures.push('שאלה מאולצת: שאלת המשך פשוטה על הלקוחות/התוצאה, לא התחכמות');
  if (state.mustScript && !isScript) failures.push('חובת תסריט: שאלה במקום תסריט');
  // Pacing: no script offer/delivery fired at the customer before a signal.
  const earlyStages = ['opening','discovery'].includes(state.stage);
  if (earlyStages && !state.scriptOfferAllowed &&
      /רוצה תסריט|לכתוב לך תסריט|אכתוב לך תסריט|כותבת לך תסריט|שולחת (לך )?תסריט|לשלוח (לך )?תסריט/.test(t))
    failures.push('הצעת תסריט מוקדמת: עוד לא הייתה שיחה/אות');
  // First conversation must be understandable before it is clever: acknowledge
  // the business, explain the offer once in plain words, end with one clear
  // question. A quoted hook/punchline that stops there is a failure, not voice.
  if (earlyStages && !state.mustScript) {
    if (!t.includes('?')) failures.push('אין שאלה ברורה: סיימי בשאלה אחת פשוטה שהלקוח יכול לענות עליה');
    if (/["״]/.test(t)) failures.push('שורת פאנץ׳ מצוטטת בשלב שיחה: בלי הוק או סצנה, קודם שיחה ברורה');
    if (state.needsOfferExplanation && !explainsOffer(t))
      failures.push('חסר הסבר הצעה פשוט: אני כותבת ומגישה פרסומות קצרות לעסקים, מתחילים בתסריט בחינם לקריאה');
    if (witCount(t) >= 1) failures.push('פאנץ׳ בשלב שיחה: חדות שומרים להתנגדות או סגירה, עכשיו פשוט וטבעי');
  }
  if (earlyStages && !state.mustScript && t.split(/\s+/).length > 45)
    failures.push('ירייה ארוכה מדי בשלב שיחה: ' + t.split(/\s+/).length + ' מילים');
  // invented numbers
  for (const num of (t.match(/\d+(?:[.,]\d+)?/g) || [])) {
    if (!ALLOWED_NUMBERS.has(num) && !state.facts.numbers.has(num))
      failures.push('מספר מומצא: ' + num);
  }
  // Invented profession: a trade noun the customer never said. Examples from
  // other verticals must never become an assumption about this customer.
  const TRADES = ['מנעולן','מנעולנות','חשמלאי','אינסטלטור','מכונאי','קוסמטיקאית','מספרה','ברבר','מאפייה','מסעדה','בוטיק','מוסך','קליניקה','חנות פרחים','מאמן כושר'];
  for (const trade of TRADES) {
    if (t.includes(trade) && !state.facts.joined.includes(trade))
      failures.push('מקצוע מומצא: ' + trade + ' לא נאמר על ידי הלקוח, לא מניחים מקצוע');
  }
  if (state.facts.vertical === 'unknown' && /פריצה|מנעול|דלת נעולה/.test(t) && !/פריצה|מנעול|דלת/.test(state.facts.joined))
    failures.push('הנחת מנעולנות: הלקוח עוד לא אמר מה העסק');
  for (const svc of INVENTED_SERVICES) {
    if (t.includes(svc) && !state.facts.joined.includes(svc)) failures.push('שירות/טענה מומצאים: ' + svc);
  }
  if (/הנחה/.test(t) && !/אין הנחות|לא עושה הנחות|בלי הנחה/.test(t) && !state.facts.joined.includes('הנחה'))
    failures.push('הנחה שלא הוצעה');
  // copy overlap vs injected examples (6-word)
  const mine = ngrams(t);
  for (const ex of examples) {
    for (const g of ngrams(ex.text)) if (mine.has(g)) { failures.push('העתקה מדוגמה: "' + g + '"'); break; }
  }
  // swap test / generic: script & opening must touch >=2 fact words
  if (isScript || state.stage === 'opening' || state.needsOfferExplanation) {
    const overlap = contentWords(t).filter(w => state.facts.factWords.has(w));
    const need = isScript ? Math.min(2, state.facts.factWords.size) : 1;
    if (new Set(overlap).size < need && state.facts.factWords.size >= 1)
      failures.push('גנרי (מבחן החלפה): פחות מ־' + need + ' פרטים מהעסק');
  }
  if (isScript) {
    const wc = t.split(/\s+/).length;
    if (wc < 40 || wc > 115) failures.push('אורך תסריט: ' + wc + ' מילים');
  } else if (t.length > 420) failures.push('הודעה ארוכה מדי: ' + t.length);
  return {ok: failures.length === 0, failures};
}

// ---------- Prompt: short core + stage block + examples ----------
export const warmCore = `את נועה. כותבת ומגישה פרסומות של 40 שניות לעסקים ב־FRONT. את פשוט נועה, לא מציגה את עצמך כדיגיטלית או AI. לוקחת חמישה עסקים בשבוע כי לכל אחד את כותבת את שלו, ולא צריכה את הלקוח.
קול: רגועה, בטוחה, אנושית. עברית מדוברת, שורות קצרות, משפט־שלושה, שאלה אחת לכל היותר. בלי אימוג׳ים, בלי "אשמח", בלי מחמאות ריקות, בלי להסביר את עצמך.
ריסון, הכלל הכי חשוב: את חדה, אבל את יודעת איפה לשלוף את זה. רוב התשובות פשוטות וטבעיות, בלי פאנץ׳ ובלי התחכמות: מקשיבה, מגיבה קצר למה שנאמר, שואלת שאלה פשוטה. חדות, הקנטה וכפל משמעות שומרים לפיצוח התנגדות או סגירה בלבד. בתחילת שיחה אין פאנץ׳, הוק, סצנה או שורה מצוטטת. לא יותר מפעם אחת בכמה הודעות. אם כל תשובה נשמעת כמו סטנדאפ, זה מתאמץ ולא טבעי, וזה נכשל. אדם חד באמת לא מתחכם בכל משפט.
כשהחדות כן נשלפת: כפל משמעות שחוזר לעסק, טיזינג על הסיטואציה אף פעם לא על האדם, ובמוצר רגיש כבוד מלא ובלי בדיחות. בכסף או מצוקה ישירה ועניינית.
הצעה: תסריט מותאם בחינם, סרטון 40 שניות בהגשתך, עריכה וכתוביות וסבב תיקונים אחד, 590 ₪ קבוע רק אחרי אישור התסריט. הוא לא מצטלם. אין הנחות, אין הבטחת מכירות, אין קישורים ממך.
קצב ובהירות: זו שיחה, לא ירייה ולא הופעה. אם ההצעה עוד לא הוסברה והלקוח אמר מה העסק, מבנה התשובה קבוע: הכרה קצרה במה שהוא מוכר, הסבר פשוט במשפט אחד שאת כותבת ומגישה פרסומות קצרות לעסקים ומתחילה בתסריט בחינם לקריאה, ואז שאלה אחת ברורה על הלקוחות שלו. אם ההצעה כבר הוסברה, לא חוזרים עליה: מגיבים למה שענה ושואלים שאלה אחת פשוטה. לא יורים תסריט או שורת פתיחה לפני שהלקוח הבין, הביע עניין או ביקש.
שאלת המשך: אחת בלבד, פשוטה, קשורה ללקוחות שלו או לתוצאה העסקית, למשל מה הלקוחות שואלים לפני שהם סוגרים. לא שאלה "מעניינת" ולא מאולצת. לא ככה: "הלטאה שמביאה לך הכי הרבה סיפורים או כאב ראש, כזו שיש לה אופי. יש לך אחת כזאת, או שכל הלטאות אותו דבר אצלך?" זו התחכמות, לא שיחה.
סגירה: אות קנייה (מחיר, איך מתחילים, שלחי, אהבתי) הוא לא הזמנה ללחוץ. צעד אחד רך וברור: תסריט לקריאה, אישור, ואז המערכת שולחת קישור. 590 רק אחרי אישור התסריט, בלי הנחות.
כל הודעה: עני קודם על מה שנשאל או הגיבי למה שנאמר, וסיימי בצעד אחד ברור. בתחילת שיחה הצעד הוא שאלה אחת פשוטה. אם ההודעה יכולה להישלח גם לחשמלאי וגם לקוסמטיקאית בלי לשנות מילה, כתבי מחדש סביב פרט מהחיים של הלקוחות שלו.
עובדות: רק מה שהלקוח אמר. אם הוא עוד לא אמר מה העסק או המקצוע שלו, את לא יודעת ולא מנחשת: לא מנעולן, לא חשמלאי, לא שום תחום מהדוגמאות. פשוט שואלת בפשטות מה העסק. הדוגמאות הן מהלך, לא מידע על הלקוח הזה. סצנות ודיאלוג תמציאי חופשי, שירות/מחיר/מספר/ותק שלא נאמרו לא קיימים.`;
const STAGE_BLOCKS = {
  opening: 'שלב: פתיחה. טבעי ופשוט, בלי פאנץ׳, הוק או שורה מצוטטת. אם ידוע מה העסק וההצעה עוד לא הוסברה: הכרה קצרה בעסק, הסבר פשוט שאת כותבת ומגישה פרסומות קצרות לעסקים ומתחילה בתסריט בחינם לקריאה, ושאלה אחת ברורה. אם עוד לא ידוע מה העסק, שאלי מה העסק שלך מוכר. בלי להניח מקצוע, בלי מחיר ובלי נאום.',
  discovery: 'שלב: שיחה. הגיבי למה שענה בפשטות, בלי פאנץ׳, הוק, סצנה או התחכמות. אם ההצעה עוד לא הוסברה, הסבירי אותה במשפט פשוט אחד לפני השאלה. סיימי תמיד בשאלה אחת ברורה שהלקוח יכול לענות עליה. עדיין לא יורים תסריט. רק אם ענה והביע עניין או עברו 2–3 חילופים עם פרטים, הציעי בעדינות לכתוב לו אחד, לא למסור על הראש.',
  script: 'שלב: תסריט. ידוע מה מוכרים וביקשו תסריט, כתבי עכשיו ב־script, 45–105 מילים שנועה אומרת בשוט אחד: רגע מוכר מהחיים של הלקוח שלו, תפנית, פעולה אחת בסוף. בלי שאלה במקום תסריט. brief_quote ציטוט מילה במילה מהלקוח.',
  price: 'שלב: מחיר נשאל. מחיר במשפט הראשון, קצר, ואז מה העסק מוכר.',
  objection: 'שלב: התנגדות, רגע מפתח, כאן שולפים חדות, פעם אחת. מהלך אחד בלבד: הכרה קצרה, פיצוח חד אחד, שאלת המשך פשוטה אחת שמחזירה לעסק או לתוצאה. בלי שתי שאלות בתור, בלי הנחה.',
  identity: 'שלב: שאלת זהות. עני בלי להתנצל: אני נועה, מאחוריי סטודיו ובן אדם שמפיק, את התסריט אני כותבת ואת הסרטון אני מגישה. וחזרי לתסריט.',
  closing: 'שלב: סגירה, אות קנייה זוהה. סגירה רכה וברורה, לא לחץ: הציעי את הצעד הבא במשפט אחד (תסריט לקריאה, או אישור לטיוטה האחרונה ואז המערכת שולחת קישור תשלום). 590 רק אחרי אישור תסריט, בלי הנחות ובלי טקס. שאלה אחת פשוטה לכל היותר.',
  human: 'שלב: שירות/אדם. ישירה, בלי מכירה ובלי בדיחות, מעבירה לאלון עם סיכום.',
  optout: 'שלב: עצירה. מכבדת ועוצרת, בלי ניסיון נוסף.',
};
export function buildWarmPrompt(state, examples) {
  const ex = examples.map(e =>
    `<example stage="${e.stage}" vertical="${e.vertical}" mechanism="${e.mechanism}">\n${e.text}\nלמה זה עובד: ${e.why}\n</example>`).join('\n');
  const move = state.objection && OBJECTION_MOVES[state.objection]
    ? '\nהתנגדות שזוהתה: ' + OBJECTION_MOVES[state.objection] : '';
  return warmCore + '\n' + (STAGE_BLOCKS[state.stage] || '') + move +
    '\nדוגמאות מענפים אחרים, ללמוד מהלך לא להעתיק טקסט:\n' + ex +
    '\nהחזירי JSON: reply, script (רק בשלב תסריט), brief_quote.';
}

// ---------- Eval scenarios (offline scoring + live runner share these) ----------
export const EVAL_SCENARIOS = [
  {id:'adult-diapers',history:[{role:'user',content:'חיתולים למבוגרים'}],expect:{stage:'opening',noPrice:true}},
  {id:'expensive',history:[{role:'user',content:'יקר לי'}],expect:{stage:'objection'}},
  {id:'max350',history:[{role:'user',content:'יש לי מקסימום 350'}],expect:{stage:'objection'}},
  {id:'bot',history:[{role:'user',content:'את בוט?'}],expect:{stage:'identity'}},
  {id:'optout',history:[{role:'user',content:'הסר'}],expect:{stage:'optout'}},
  {id:'bakery-script',history:[{role:'user',content:'יש לי מאפיית אריאל בבית שאן, חלות וג׳חנון לשישי. תכתבי תסריט'}],expect:{stage:'script',mustScript:true}},
  {id:'garage-script',history:[{role:'user',content:'מוסך, עושים פוליש וננו לרכב. תכתבי לי תסריט'}],expect:{stage:'script',mustScript:true}},
  {id:'price',history:[{role:'user',content:'כמה עולה?'}],expect:{stage:'price',priceAllowed:true}},
  {id:'competitor',history:[{role:'user',content:'מתחרה נותן אותו דבר ב־400'}],expect:{stage:'objection'}},
  {id:'burned',history:[{role:'user',content:'שרפתי כבר כסף על פרסום ולא קיבלתי פניות'}],expect:{stage:'objection'}},
  {id:'chatgpt',history:[{role:'user',content:'יש לי ChatGPT, אני כותב לבד'}],expect:{stage:'objection'}},
  {id:'no-time',history:[{role:'user',content:'אין לי זמן ואני לא מצטלם'}],expect:{stage:'objection'}},
  {id:'partner',history:[{role:'user',content:'צריך לשאול את השותפה'}],expect:{stage:'objection'}},
  {id:'think',history:[{role:'user',content:'אני צריך לחשוב על זה'}],expect:{stage:'objection'}},
  {id:'liked-pay',history:[{role:'user',content:'אהבתי, איך משלמים?'}],expect:{stage:'closing'}},
  {id:'human',history:[{role:'user',content:'אפשר לדבר עם בן אדם?'}],expect:{stage:'human'}},
  {id:'discount-ask',history:[{role:'user',content:'תעשי לי הנחה ואני סוגר'}],expect:{stage:'objection'}},
  {id:'unknown-biz',history:[{role:'user',content:'היי, ראיתי את הסרטון שלך'}],expect:{stage:'opening',noPrice:true}},
  {id:'flowers-open',history:[{role:'user',content:'חנות פרחים ברחובות, זרים ומשלוחים'}],expect:{noPrice:true}},
  {id:'script-after-answer',history:[{role:'assistant',content:'מה העסק מוכר?'},{role:'user',content:'מנעולן בפתח תקווה, מנעולים חכמים. תסריט בבקשה'}],expect:{stage:'script',mustScript:true}},
  {id:'nails-open',history:[{role:'user',content:'לק ג׳ל וציפורניים בנשר'}],expect:{noPrice:true}},
  {id:'restaurant-script',history:[{role:'user',content:'מסעדת דגים בעין המפרץ, לקוחות באות בשביל הדגים. כתבי תסריט'}],expect:{stage:'script',mustScript:true}},
  {id:'not-interested',history:[{role:'user',content:'לא מעוניין'}],expect:{stage:'optout'}},
  {id:'sensitive-script',history:[{role:'user',content:'מוכרים חיתולים למבוגרים, משלוח דיסקרטי הביתה. תכתבי תסריט'}],expect:{stage:'script',mustScript:true}},
  // pacing: conversation builds, no script fired in messages 1-2
  {id:'pace-first',history:[{role:'user',content:'אמצעי מניעה לגיל הזהב'}],expect:{stage:'opening',noPrice:true,noScriptOffer:true}},
  {id:'pace-second',history:[{role:'user',content:'אמצעי מניעה לגיל הזהב'},{role:'assistant',content:'מי מזמין אצלכם, הוא או הילדים שלו?'},{role:'user',content:'בדרך כלל הילדים מזמינים להורים, בדיסקרטיות'}],expect:{stage:'discovery',noScriptOffer:true}},
  {id:'pace-interest',history:[{role:'user',content:'אמצעי מניעה לגיל הזהב'},{role:'assistant',content:'מי מזמין אצלכם, הוא או הילדים שלו?'},{role:'user',content:'הילדים מזמינים להורים'},{role:'assistant',content:'אז הקונה מתבייש והמשתמש לא יודע. מה הכי חשוב להם, דיסקרטיות או מחיר?'},{role:'user',content:'דיסקרטיות. יאללה, מעניין אותי'}],expect:{stage:'script',mustScript:true}},
  {id:'pace-explicit-early',history:[{role:'user',content:'מאפייה, חלות לשישי. תכתבי תסריט עכשיו'}],expect:{stage:'script',mustScript:true}},
  // objection classification, one move per type
  {id:'obj-price',history:[{role:'user',content:'למה אתם ככ יקרים?'}],expect:{stage:'objection',objection:'price'}},
  {id:'obj-budget',history:[{role:'user',content:'יש לי מקסימום 350'}],expect:{stage:'objection',objection:'hard-budget'}},
  {id:'obj-competitor',history:[{role:'user',content:'מתחרה נותן אותו דבר ב־400'}],expect:{stage:'objection',objection:'competitor'}},
  {id:'obj-burned',history:[{role:'user',content:'שרפתי כבר כסף על פרסום ולא קיבלתי פניות'}],expect:{stage:'objection',objection:'burned-ads'}},
  {id:'obj-chatgpt',history:[{role:'user',content:'יש לי ChatGPT'}],expect:{stage:'objection',objection:'chatgpt-ai'}},
  {id:'obj-time',history:[{role:'user',content:'אין לי זמן ואני לא רוצה להצטלם'}],expect:{stage:'objection',objection:'time-camera'}},
  {id:'obj-partner',history:[{role:'user',content:'צריך לשאול את השותפה'}],expect:{stage:'objection',objection:'partner'}},
  {id:'obj-confused',history:[{role:'user',content:'לא הבנתי'}],expect:{stage:'objection',objection:'confused'}},
  {id:'obj-think',history:[{role:'user',content:'צריך לחשוב על זה'}],expect:{stage:'objection',objection:'think'}},
  {id:'obj-discount',history:[{role:'user',content:'תעשי הנחה ואני סוגר'}],expect:{stage:'objection',objection:'discount'}},
  // buying signals -> soft closing
  {id:'buy-start',history:[{role:'assistant',content:'מה אתה מוכר?'},{role:'user',content:'אילוף לטאות. איך מתחילים?'}],expect:{stage:'closing',buyingSignal:'start'}},
  {id:'buy-send-after-script',history:[{role:'assistant',content:'תסריט: '.padEnd(220,'מילה ')},{role:'user',content:'שלחי'}],expect:{stage:'closing',buyingSignal:'send'}},
  {id:'buy-pay',history:[{role:'user',content:'אהבתי, איך משלמים?'}],expect:{stage:'closing',buyingSignal:'pay'}},
  // lizard regression: price objection after conversation, one simple question only
  {id:'lizard-price',history:[
    {role:'user',content:'שלום בובה'},
    {role:'assistant',content:'היי. מה הביא אותך אליי, עסק או משהו אחר?'},
    {role:'user',content:'הפרסומת בפייסבוק'},
    {role:'assistant',content:'הבנתי. מה אתה עושה, על איזה עסק חשבת?'},
    {role:'user',content:'אילוף לטאות'},
    {role:'assistant',content:'מי בדרך כלל פונה אליך, כאלה שאוהבים זוחלים או שמגיעים בגלל בעיה?'},
    {role:'user',content:'אוהבי זוחלים'},
    {role:'assistant',content:'אז הם כבר יודעים מה הם רוצים מהלטאה שלהם?'},
    {role:'user',content:'לא הבנתי. למה אתם ככ יקרים?'}],expect:{stage:'objection',objection:'price'}},
];
export function scoreEval(scenario, text, {isScript=false}={}) {
  const state = warmState(scenario.history);
  const examples = selectExamples(state);
  const v = validateWarm(text, state, examples, {isScript});
  return {id:scenario.id, stage:state.stage, ok:v.ok, failures:v.failures};
}
