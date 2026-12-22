// Noa warm core: deterministic state, fact card, example bank, validators.
// Pure module (no imports) so it is unit-testable without DB/model deps.
// Principle from research: code owns stage/price/facts; the model only phrases.

const norm = t => String(t || '').normalize('NFKC').replace(/[״"]/g, '"').trim();
const words = t => norm(t).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);
const contentWords = t => words(t).filter(w => w.length >= 3 && !STOP.has(w));
const STOP = new Set('אני אתה את הוא היא אנחנו הם זה זו של על עם לא כן גם רק אם כי אז מה מי איך למה יש אין היה יהיה להיות שלי שלך שלו שלה שלנו שלהם את ה ו ב ל מ כ ש'.split(' '));

// A standalone greeting after an earlier thread starts a new conversation.
// Everything before it (an old test business, say) must not leak into facts,
// state, or the model prompt for the new conversation.
const FRESH_START = /^(?:(?:שלום|היי|הי|אהלן|בוקר טוב|ערב טוב)(?: נועה)?|בדיקת נועה)$/u;
const isFreshStart = text => FRESH_START.test(words(text).join(' '));
export function currentConversation(history) {
  let start = 0;
  history.forEach((t, i) => {
    if (t.role === 'user' && isFreshStart(t.content) &&
        history.slice(0, i).some(x => x.role === 'assistant')) start = i;
  });
  return history.slice(start);
}
// A compliment is not a business. "את מהממת" must never count as an offer
// signal or drag an old business back in; it gets thanks + the one question.
const COMPLIMENT = new RegExp(
  '^(?:(?:וואו|יואו|נועה|תודה(?: רבה)?) )*' +
  '(?:תודה(?: (?:רבה|לך|על התסריט)){0,2}|איזה כיף|אהבתי אותך|' +
  '(?:את (?:(?:ממש|פשוט|כל כך) )?)?' +
  '(?:מהממת|מדהימה|מקסימה|אלופה|מושלמת|נהדרת|חמודה|סקסית|יפה|יפיפייה|יפיפיה|יפהפייה|מצחיקה|תותחית|מספר אחת))' +
  '(?: (?:נועה|תודה(?: רבה)?))?$', 'u');
export const isCompliment = text => COMPLIMENT.test(words(text).join(' '));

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
  {stage:'discovery',vertical:'bakery',mechanism:'plain',why:'הקשבה ושאלה פשוטה, בלי פאנץ׳. ככה נשמעת שיחה',text:'ומי קונה אצלכם בדרך כלל, אנשים מהשכונה או כאלה שעוברים בדרך?'},
  {stage:'discovery',vertical:'garage',mechanism:'plain',why:'תגובה אנושית קצרה למה שנאמר, ואז שאלה אחת',text:'אוקיי. ומה מביא אותם אליך בפעם הראשונה, המלצה או שהם פשוט נתקעים ליד?'},
  {stage:'discovery',vertical:'beauty',mechanism:'plain',why:'לא כל תשובה צריכה להיות חכמה. לפעמים פשוט שואלים',text:'כן, זה הגיוני. מה הן מבקשות הכי הרבה לאחרונה?'},
  {stage:'discovery',vertical:'flowers',mechanism:'plain',why:'שאלה עניינית שמגדירה את העסק בלי התחכמות',text:'ומתי יש אצלך הכי הרבה לחץ, בשישי או בערב חג?'},
  {stage:'discovery',vertical:'restaurant',mechanism:'plain',why:'מקשיבה ומחזירה את מה ששמעה, בלי לקשט',text:'אז בעיקר משפחות בסוף שבוע. מה הם מזמינים כמעט תמיד?'},
  {stage:'discovery',vertical:'locksmith',mechanism:'plain',why:'שאלה פשוטה על הלקוח, לא על המוצר',text:'ורוב הפניות הן חירום בלילה או התקנות מתוכננות?'},
  {stage:'discovery',vertical:'health',mechanism:'plain',why:'במוצר רגיש: פשוט, מכבד, בלי בדיחה',text:'אז ההזמנה היא בעיקר בשביל ההורים. מה חשוב להם יותר, שהחבילה תגיע מהר או שלא יראו מה יש בפנים?'},
  {stage:'discovery',vertical:'boutique',mechanism:'plain',why:'תגובה קצרה ושאלה שפותחת, בלי משחק מילים',text:'יפה. ומי נכנסת אלייך בדרך כלל, מישהי שמחפשת משהו ספציפי או כזו שמסתובבת?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'עוד לא ידוע מה העסק: מגיבה בפשטות ושואלת, בלי להניח מקצוע',text:'היי. מה העסק שלך עושה?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'פתיחה טבעית בלי פאנץ׳ ובלי ניחוש תחום',text:'ומה העסק עושה בדיוק?'},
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
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'יקר = תוכיחי ששווה; סיכון אפס בתסריט חינם',text:'עוד לא ראית תסריט, אז המחיר באוויר. קודם קוראים בחינם, משלמים רק אם אישרת. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'סירוב רגוע ל־350 שומר מחיר ומוכר ביטחון',text:'אז לא היום. המחיר שלי 590 ולא אזיז אותו כדי לסגור. כשהתקציב יתאים, התסריט עדיין בחינם.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'מתחרה זול: ההוכחה היא התסריט, לא ויכוח',text:'יכול להיות. אני לא מתווכחת על מחיר של מישהו אחר. התסריט שלי בחינם, תקרא ותשווה בעצמך. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
  {stage:'objection',vertical:'any',mechanism:'pain-scene',why:'שרפתי כסף: הבעיה בסוף הסרטון, לא בצילום',text:'רוב הסרטונים ששורפים כסף נכשלים בזה שאף אחד לא הבין מה לעשות אחרי שצפה. אצלי הסוף נכתב קודם.'},
  {stage:'objection',vertical:'any',mechanism:'tease',why:'ChatGPT: יש טקסט, חסרה מגישה',text:'מצוין, יש לך טקסט. חסר לך מישהי שתגיד אותו למצלמה, תערוך ותשים כתוביות. זה החלק שלי, אתה רק מאשר.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'אין זמן: הוא לא מצטלם, היא כן',text:'אתה לא מצטלם, אני מצטלמת. אתה כותב לי מה אתה מוכר, קורא תסריט, מאשר. זה כל הזמן שזה לוקח ממך.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'לשאול שותפה: תקציר מוכן להעברה',text:'שלח לה את זה כמו שזה: תסריט חינם, 590 רק אם אישרנו ורוצים להפיק, אנחנו לא מצטלמים.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'צריך לחשוב: על מה בדיוק, מחיר או שיעבוד',text:'תחשוב. רק תגיד לי על מה בדיוק, המחיר או אם זה יעבוד? כי על השני אני יכולה לענות עכשיו, בתסריט.'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'זהות: לא מתנצלת, חוזרת לתסריט',text:'AI, וגם אני. אלון מנהל את ההפקה. התסריט בחינם, תקרא ותחליט.'},
  {stage:'closing',vertical:'any',mechanism:'reframe',why:'אהבתי: אישור קודם, תשלום אחר כך, בלי טקס',text:'לאישור כותבים את שורת האישור שצורפה לטיוטה, והמערכת שולחת קישור תשלום. בלי אישור לטיוטה האחרונה אין תשלום.'},
  {stage:'closing',vertical:'any',mechanism:'tease',why:'שתיקה אחרי תסריט: חד ולא מתחנן',text:'קראת? אם זה לא עשה לך את זה, תגיד. אני מעדיפה לא על שתיקה.'},
  // objection/closing plain: the crack is sharp, the follow-up question is simple.
  {stage:'objection',vertical:'any',mechanism:'plain',why:'אחרי פיצוח מחיר, שאלת המשך פשוטה על תוצאה עסקית, לא התחכמות',text:'עוד לא ראית תסריט, אז המחיר באוויר. קודם קוראים בחינם. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
  {stage:'objection',vertical:'any',mechanism:'plain',why:'לא הבנתי: מפשטת במשפט אחד ושואלת מה לא ברור, בלי להתגונן',text:'צודק, הסברתי מסובך. בקצרה: אני כותבת תסריט, אתה קורא ומאשר, ורק אז מחליטים על סרטון. מה לא היה ברור?'},
  {stage:'objection',vertical:'any',mechanism:'plain',why:'שותף/ה: תקציר פשוט להעברה, בלי לחץ ובלי בדיחה',text:'בטח, תעביר לה ככה: תסריט בחינם, משלמים רק אם מאשרים ורוצים להפיק. רוצה שאשלח לך את זה מסודר?'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'סגירה רכה וברורה: צעד אחד, כן או לא, בלי לחץ',text:'שולחת תסריט לקריאה. כן או לא, בלי לחץ.'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'איך מתחילים: צעד ראשון קטן ופשוט, לא טקס מכירה',text:'מתחילים פשוט: ספר לי במשפט מה אתה מוכר, ואני כותבת לך תסריט לקריאה.'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'אחרי תסריט: אישור או תיקון, שאלה אחת פשוטה',text:'קראת? אם זה מתאים נאשר ונתקדם, ואם לא תגיד לי מה לא עבד.'},
  // Short questions about the customer, then the result in front of him.
  // Value before price: the free script sells, Noa never justifies price.
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'תשובה מעורפלת: בחירה סגורה אחת, לא חקירה פתוחה',text:'לא בטוחה שהבנתי. זה מוצר שאנשים קונים, או שירות שמזמינים ממך?'},
  {stage:'discovery',vertical:'any',mechanism:'plain',why:'עדיין מעורפל: הנחה מוצהרת לתיקון וממשיכים להצעת תסריט, לא שואלים שוב',text:'אני מניחה שזה ללקוחות פרטיים, תקן אותי אם לא. לכתוב לך תסריט בחינם על הבסיס הזה?'},
  {stage:'objection',vertical:'any',mechanism:'reframe',why:'מחיר: הכרה, סיכון אפס, בידוד בשאלה אחת. בלי ROI מומצא',text:'מובן. רק שלא תשלם שקל לפני שקראת תסריט ואישרת אותו. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
  {stage:'closing',vertical:'any',mechanism:'plain',why:'חיזוק אחרי כן: ההחלטה נכונה כי אין סיכון, ואז הצעד הבא',text:'יפה, ככה זה עובד: קוראים תסריט, מאשרים רק אם זה מדויק, ורק אז משלמים. מה העסק שלך מוכר?'},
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
  const user = history.filter(t => t.role === 'user' && !isFreshStart(t.content) && !isCompliment(t.content)).map(t => norm(t.content));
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
// One move per type, never two questions, never a price argument.
// Five objection groups (time / money / fit / someone else / delay). Every
// objection is one value-equation factor: dream outcome, likelihood, time,
// effort. Answer only that factor: repeat his words in half a sentence, one
// real customer quote only if one exists (none is stored, so never invent
// one), one advancing question. Ask once after an objection; a second no
// means parting, not another attempt.
export const OBJECTION_GROUPS = {
  'time-camera':'time', 'price':'money', 'hard-budget':'money',
  'competitor':'money', 'discount':'money', 'chatgpt-ai':'fit',
  'burned-ads':'fit', 'confused':'fit', 'partner':'someone-else', 'think':'delay',
};
export const VALUE_FACTORS = {
  'price':'likelihood', 'discount':'likelihood', 'competitor':'likelihood',
  'hard-budget':'likelihood', 'burned-ads':'likelihood', 'chatgpt-ai':'likelihood',
  'confused':'likelihood', 'time-camera':'effort', 'partner':'effort', 'think':'time',
};
export const OBJECTION_MOVES = {
  'price': 'כסף/סבירות: עוד לא ראה תוצאה, לכן המחיר באוויר. חצי משפט במילים שלו, תסריט חינם לפני תשלום, שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו? לא מצדיקה מחיר ולא מתווכחת.',
  'hard-budget': 'כסף: כבוד ופרידה קצרה, המחיר לא זז. בלי שאלה נוספת.',
  'competitor': 'כסף/סבירות: לא מתווכחת על מחיר של אחרים. ההוכחה היא התסריט החינמי. שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו?',
  'burned-ads': 'התאמה/סבירות: שרף כסף ולא ראה תוצאה. קוראים תסריט לפני שקל. שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו?',
  'chatgpt-ai': 'התאמה/סבירות: AI, וגם אני. אלון מנהל את ההפקה. התסריט בחינם הוא ההוכחה. שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו?',
  'time-camera': 'זמן/מאמץ: אני עושה הכול, אתה רק מאשר. שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו?',
  'partner': 'מישהו אחר מחליט: תקציר קצר להעברה כמו שהוא, בלי לעקוף אותו ובלי לחץ.',
  'not-interested': 'לא מעוניין: פרידה קצרה ועוצרת, בלי שאלה.',
  'confused': 'התאמה/סבירות: מפשטת במשפט אחד, תסריט חינם לפני תשלום, ושאלה אחת מה לא היה מובן.',
  'think': 'דחייה/זמן: שאלה אחת על מה בדיוק, כי התסריט החינמי עונה עכשיו בלי התחייבות.',
  'discount': 'כסף/סבירות: המחיר להפקה קבוע, 590 ₪. ההוכחה היא התסריט החינמי. שאלה אחת: זה הדבר היחיד שמפריע, או שיש עוד משהו?',
};
export const ISOLATE_EXEMPT = new Set(['not-interested','hard-budget','confused','partner']);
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

// ---------- Vague answers: one closed choice, then a stated assumption ----------
// A vague answer must not start an interrogation. First time: one closed
// choice (X או Y). Still vague: state an assumption for correction and move
// to the script offer. Clear short answers to a closed choice are not vague.
const VAGUE_PHRASE = /לא יודע|לא יודעת|משהו כזה|כל מיני|כמו כולם|מה שצריך|תלוי|בערך|סתם ככה|שירות איכותי|מוצר איכותי/;
const GREETING = /היי|שלום|מה קורה|מה נשמע|בוקר טוב|ערב טוב|יפיפיה/;
function isVagueTurn(history) {
  const latest = norm(history.at(-1)?.content || '');
  if (!latest || history.at(-1)?.role !== 'user') return false;
  if (isCompliment(latest)) return false;
  if (classifyObjection(latest) || detectBuyingSignal(latest)) return false;
  if (/תסריט|כמה.*עולה|מה המחיר|הסר|לא מעוניין|בן אדם|את בוט|את AI|איך קוראים לך|מי את|מה שמך/.test(latest)) return false;
  if (VAGUE_PHRASE.test(latest) && contentWords(latest).length <= 5) return true;
  const facts = factCard(history);
  if (knowsOffer(history, facts)) return false;
  const assistantTurns = history.filter(t => t.role === 'assistant').length;
  if (assistantTurns < 1 || isFreshStart(latest) || GREETING.test(latest)) return false;
  const prevAssistant = [...history].reverse().find(t => t.role === 'assistant');
  if (prevAssistant?.content.includes('?') && prevAssistant.content.includes(' או ')) return false;
  const n = contentWords(latest).length;
  return n >= 1 && n <= 3;
}
export function vagueMoveFor(history) {
  if (!isVagueTurn(history)) return null;
  let prior = 0;
  history.forEach((t, i) => {
    if (t.role === 'user' && i < history.length - 1 && isVagueTurn(history.slice(0, i + 1))) prior++;
  });
  return prior >= 1 ? 'assume' : 'closed-choice';
}

// ---------- State machine ----------
export function warmState(history) {
  history = currentConversation(history);
  const facts = factCard(history);
  const latest = norm(history.at(-1)?.content || '');
  const compliment = isCompliment(latest);
  const assistantTurns = history.filter(t => t.role === 'assistant').length;
  const userTurns = history.filter(t => t.role === 'user').length;
  const assistantQs = history.filter(t => t.role === 'assistant' && t.content.includes('?')).length;
  const askedScript = !compliment && /תסריט|טיוטה|תכתבי סרטון|כתבי לי סרטון/.test(latest);
  const scriptDelivered = history.some(t => t.role === 'assistant' && t.content.split(/\s+/).length >= 40);
  // Pacing signals: conversation builds before any script is offered/fired.
  const prevAssistant = [...history].reverse().find(t => t.role === 'assistant');
  const answeredQuestion = !compliment && assistantTurns >= 1 && !!prevAssistant?.content.includes('?') &&
    contentWords(latest).length >= 1 && !/^(לא|לא מעוניין|הסר|יקר)/.test(latest);
  const interestSignal = !compliment && (/^(כן|יאללה|מעניין|תשלחי|שלחי|ספרי|איך זה עובד|מה עושים|בואי|קדימה|נשמע טוב|אהבתי)/.test(latest) ||
    /מעניין אותי|תשלחי לי|איך מתחילים/.test(latest));
  const knows = knowsOffer(history, facts);
  // Some business signal even when the vertical is unknown ("אילוף לטאות",
  // "מסורת יבוסית" + an answer): enough to offer/write once he signals.
  const hasBusinessSignal = history.some(t => t.role === 'user' &&
    contentWords(t.content).length >= 2 && !isFreshStart(t.content) && !GREETING.test(t.content) && !isCompliment(t.content) &&
    !classifyObjection(t.content) && !/כמה.*עולה|מה המחיר/.test(t.content));
  const vagueMove = vagueMoveFor(history);
  // Discovery budget: at most 2 discovery questions, then offer the script.
  // Script-offer, isolate and clarification questions do not spend the budget.
  const discoveryQs = history.filter(t => {
    if (t.role !== 'assistant' || !t.content.includes('?')) return false;
    // Sentence-level: the fixed opening mentions a free script and still asks
    // a discovery question; a script-offer/isolate question spends no budget.
    const q = t.content.split(/(?<=[.!])\s+/).find(x => x.includes('?')) || '';
    return !/תסריט|היחיד שמפריע|מה לא היה ברור/.test(q);
  }).length;
  const isolateConfirmed = !!prevAssistant?.content.includes('היחיד שמפריע') &&
    /^(כן|בדיוק|רק זה|זהו|נכון|רק המחיר)/.test(latest);
  const objection = classifyObjection(latest);
  const buyingSignal = compliment ? null : detectBuyingSignal(latest);
  // Edge cases (Alon, final): one word answers the last question; two empty
  // answers end it with the fixed line, never a third question; an absurd
  // business gets one witty check, then a short parting with no script; a
  // second no after an objection means parting, we ask only once.
  const oneWordAnswer = !compliment && assistantTurns >= 1 && words(latest).length === 1 && !!prevAssistant?.content.includes('?');
  const emptyTurn = t => VAGUE_PHRASE.test(t) || /^(לא יודע|לא יודעת|סתם|כלום|אין|לא)$/.test(norm(t));
  const emptyAnswers = history.filter(t => t.role === 'user' && emptyTurn(t.content)).length;
  const emptyParting = !knows && !hasBusinessSignal && emptyAnswers >= 2;
  const ABSURD = /חד[ -]?קרן|דרקון|חייזר|לירח|אוויר בבקבוק|עננים למכירה|כוכבים למכירה/;
  const absurdClaim = ABSURD.test(facts.joined);
  const absurdChecked = history.some(t => t.role === 'assistant' && /באמת|רציני|צוחק/.test(t.content));
  const absurdParting = absurdClaim && absurdChecked && !knows;
  const priorObjections = history.slice(0,-1).filter(t => t.role === 'user' && classifyObjection(t.content) &&
    !/כמה.*עולה|מה המחיר/.test(t.content) && !['confused','partner'].includes(classifyObjection(t.content))).length;
  const secondNo = priorObjections >= 1 && !!objection && assistantTurns >= 1;
  const parting = emptyParting || absurdParting || secondNo;
  // Offer allowed after an answer/interest/request, 2 exchanges, an exhausted
  // discovery budget, or a second vague answer (assume and move).
  const scriptOfferAllowed = !compliment && (askedScript || interestSignal || assistantTurns >= 2 ||
    discoveryQs >= 2 || vagueMove === 'assume');
  // Delivery (mustScript) only on explicit request, or interest after 2 exchanges.
  const offeredScript = !!prevAssistant && /תסריט/.test(prevAssistant.content) && prevAssistant.content.includes('?');
  const scriptReady = (knows || hasBusinessSignal) && !absurdClaim && !parting && (!scriptDelivered || askedScript) &&
    (askedScript || (interestSignal && (assistantTurns >= 2 || offeredScript)));
  let stage = 'opening';
  if (parting) stage = 'parting';
  else if (/^(הסר|תפסיק|לא מעוניין|לא מעוניינת|STOP)/i.test(latest)) stage = 'optout';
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
  const budgetExhausted = !scriptDelivered && discoveryQs >= 2 && !vagueMove &&
    (knows || hasBusinessSignal) && ['opening','discovery'].includes(stage);
  const needsOfferExplanation = !offerExplained && !scriptDelivered &&
    !vagueMove && !budgetExhausted && ['opening','discovery'].includes(stage);
  const needsIsolate = stage === 'objection' && !!objection && !ISOLATE_EXEMPT.has(objection) && !parting;
  // Price may be stated only when asked/objection/closing, or after a script.
  const priceAllowed = ['price','objection','closing','identity'].includes(stage) || scriptDelivered;
  // One move this turn: short question about the customer, then result.
  let moveStep = 'clarify', moveDirective = 'מהלך עכשיו: הבהרה, מה העסק מוכר או למה הוא בא. שאלה אחת פשוטה.';
  if (compliment && !knows && !hasBusinessSignal) { moveStep = 'compliment'; moveDirective = 'מהלך עכשיו: מחמאה, לא עסק. תודה קצרה ושאלה אחת בדיוק: מה העסק שלך מוכר? בלי עסק משיחה קודמת ובלי הצעת תסריט.'; }
  if (stage === 'objection') { moveStep = 'objection'; moveDirective = 'מהלך עכשיו: התנגדות אחת, גורם ערך אחד. בלי לשקף את מילותיו. תשובה רק לגורם הזה, שאלה אחת. לא מצדיקה מחיר.'; }
  else if (stage === 'closing' || isolateConfirmed) { moveStep = 'reinforce'; moveDirective = 'מהלך עכשיו: חיזוק קצר שההחלטה בטוחה (תסריט חינם, תשלום רק אחרי אישור) והצעד הבא, בלי לפתוח נושא חדש.'; }
  else if (mustScript) { moveStep = 'outcome'; moveDirective = 'מהלך עכשיו: תוצאה לא תהליך. כתבי את התסריט עצמו.'; }
  else if (vagueMove === 'closed-choice') { moveStep = 'clarify'; moveDirective = 'מהלך עכשיו: תשובה מעורפלת. בלי לשקף את מילותיו ובלי להתחיל ב"אז". שאלי בחירה סגורה אחת בלבד (X או Y), לא שאלה פתוחה ולא חקירה.'; }
  else if (vagueMove === 'assume') { moveStep = 'outcome'; moveDirective = emptyParting ? 'מהלך עכשיו: שתי תשובות ריקות. בדיוק: בלי עסק אין לי על מה לכתוב. כשיהיה שם ומה מוכרים, אני פה.' : 'מהלך עכשיו: עדיין מעורפל אבל יש עסק. הנחה מוצהרת אחת עם תקן אותי אם לא, ומיד הצעת תסריט בחינם.'; }
  else if (budgetExhausted) { moveStep = 'outcome'; moveDirective = 'מהלך עכשיו: נגמר תקציב הגילוי (2 שאלות). בלי לשקף את מילותיו. הציעי תסריט בחינם. אסור עוד שאלת גילוי.'; }
  else if (parting) { moveStep = 'parting'; moveDirective = emptyParting
      ? 'מהלך עכשיו: בדיוק: בלי עסק אין לי על מה לכתוב. כשיהיה שם ומה מוכרים, אני פה.'
      : 'מהלך עכשיו: פרידה קצרה בלי שאלה ובלי ניסיון נוסף.'; }
  else if (absurdClaim && !absurdChecked) { moveStep = 'absurd-check'; moveDirective = 'מהלך עכשיו: עסק מופרך. שורה שנונה אחת לבדיקה אם זה אמיתי, בלי תסריט.'; }
  else if (knows || hasBusinessSignal) { moveStep = 'label'; moveDirective = 'מהלך עכשיו: בלי לשקף את מה שאמר ובלי להתחיל ב"אז". שאלה אחת לכל היותר, ולהתקדם לתסריט מהר.'; }
  if (oneWordAnswer) moveDirective += ' המילה האחת שלו עונה לשאלה האחרונה שלך, אל תשאלי אותה שוב.';
  return { stage, objection, buyingSignal, facts, history, assistantQs, assistantTurns, userTurns, askedScript,
    answeredQuestion, interestSignal, scriptOfferAllowed, scriptDelivered,
    offerExplained, needsOfferExplanation, knows, hasBusinessSignal, vagueMove, compliment,
    discoveryQs, budgetExhausted, needsIsolate, isolateConfirmed, moveStep, moveDirective,
    oneWordAnswer, emptyAnswers, emptyParting, absurdClaim, parting, secondNo,
    objectionGroup: objection ? OBJECTION_GROUPS[objection] || null : null,
    valueFactor: objection ? VALUE_FACTORS[objection] || null : null,
    mustScript, priceAllowed, maxQuestionsBeforeScript: 2 };
}

// ---------- Example selection: stage match, other vertical, diverse mechanism ----------
export function selectExamples(state, n = 4) {
  const stageMap = {opening:'discovery',discovery:'discovery',script:'script',objection:'objection',
    price:'objection',identity:'objection',closing:'closing',human:'closing',optout:'closing',parting:'closing'};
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
  [/\b590\s*(?:₪|שקלים)?\s*במקום\s*990\b|לעשרת הראשונים|לעשרה הראשונים|\b10 הראשונים/u, 'מבצע שלא הוגדר'],
  [/יחזיר את עצמו|ישתלם לך|תוך \S+ לקוחות|יכפיל|החזר השקעה|\bROI\b|יביא לך (לקוחות|פניות)|מביא (לך )?(לקוחות|פניות)|חצי לקוח|לקוח אחד (מכסה|משלם|מחזיר)/, 'ROI/תוצאה מומצאים: ערך לפני מחיר, תסריט חינם, בלי הבטחת לקוחות/פניות/הכנסות'],
  [/(^|[.!?\s])(הבנתי|סבבה|מעולה|ברור)(?=[.!?,\s]|$)/, 'מילת מילוי אסורה: הבנתי/סבבה/מעולה/ברור'],
  [/כמה (עולה|שווה|מרוויח) (לך )?(לקוח|עסקה)|לקוח שווה|עסקה ממוצעת|מחיר ממוצע/, 'שאלת שווי לקוח אסורה תמיד'], 
];
const INVENTED_SERVICES = ['משלוח','הזמנה','מזמין','להזמין','הזמנה מראש','סגר מראש','הזמין מראש','שמר מראש','להזמין מראש','לסגור מראש','אחריות לכל החיים','הכי טוב בעיר','הכי זול','מבצע מיוחד','שנים של ניסיון','אלפי לקוחות','מאות לקוחות מרוצים'];
const RESERVATION_CLAIM = /(?:שמירה|שומר(?:ת|ים|ות)?|לשמור|אשמור|נשמור|משאיר(?:ה|ים|ות)?|להשאיר)(?:\s+\p{L}+){0,3}\s+בצד|(?:שמה|שמים|אשים|נשים)\s+ל(?:ך|כם|כן|נו|הם|הן)(?:\s+\p{L}+){0,2}\s+בצד|לשריין|שריון|משריינ(?:ת|ים|ות)/u;
const ALLOWED_NUMBERS = new Set(['590','40','5','1290','190']);
function ngrams(text, n = 6) {
  const w = words(text); const out = new Set();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
}
export function validateWarm(text, state, examples = [], {isScript = false, minScriptWords = 70} = {}) {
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
      /רוצה תסריט|לכתוב לך תסריט|אכתוב לך תסריט|כותבת לך תסריט|שולחת לך תסריט|לשלוח לך תסריט/.test(t))
    failures.push('הצעת תסריט מוקדמת: עוד לא הייתה שיחה/אות');
  // First conversation must be understandable before it is clever: acknowledge
  // the business, explain the offer once in plain words, end with one clear
  // question. A quoted hook/punchline that stops there is a failure, not voice.
  if (earlyStages && !state.mustScript) {
    if (!t.includes('?')) failures.push('אין שאלה ברורה: סיימי בשאלה אחת פשוטה שהלקוח יכול לענות עליה');
    if (/["״]/.test(t)) failures.push('שורת פאנץ׳ מצוטטת בשלב שיחה: בלי הוק או סצנה, קודם שיחה ברורה');
    if (state.needsOfferExplanation && !explainsOffer(t))
      failures.push('חסר הסבר הצעה פשוט: אני כותבת ומגישה פרסומות קצרות לעסקים, מתחילים בתסריט בחינם לקריאה');
    if (state.needsOfferExplanation && !/אני נועה/.test(t))
      failures.push('פתיחה: הציגי את עצמך, אני נועה, הסבר קצר מה את מציעה, ושאלה אחת מה העסק מוכר');
    if (state.needsOfferExplanation && !state.knows && !state.hasBusinessSignal && !/מה העסק שלך מוכר\?/.test(t))
      failures.push('פתיחה: סיימי בדיוק בשאלה מה העסק שלך מוכר?');
    if (/^אז\s/.test(t))
      failures.push('שיקוף אסור: לא מתחילים ב"אז" ולא חוזרים על מילות הלקוח');
    if (!state.knows && !state.hasBusinessSignal && /לכתוב לך תסריט|רוצה תסריט/.test(t))
      failures.push('אין עסק ידוע: לא מציעים תסריט, קודם פתיחה ברורה ושאלה מה העסק מוכר');
    if (witCount(t) >= 1) failures.push('פאנץ׳ בשלב שיחה: חדות שומרים להתנגדות או סגירה, עכשיו פשוט וטבעי');
    if (state.compliment && !state.knows && !state.hasBusinessSignal &&
        !(/^תודה/.test(t) && t.endsWith('מה העסק שלך מוכר?')))
      failures.push('מחמאה: תודה קצרה ושאלה אחת בדיוק, מה העסק שלך מוכר? בלי עסק משיחה קודמת');
  }
  if (earlyStages && !state.mustScript && t.split(/\s+/).length > 45)
    failures.push('ירייה ארוכה מדי בשלב שיחה: ' + t.split(/\s+/).length + ' מילים');
  if (state.stage === 'parting') {
    if (state.emptyParting && t !== 'בלי עסק אין לי על מה לכתוב. כשיהיה שם ומה מוכרים, אני פה.')
      failures.push('שתי תשובות ריקות: בדיוק השורה הקבועה, בלי שאלה שלישית');
    if (!state.emptyParting && t.includes('?')) failures.push('פרידה: בלי שאלה ובלי ניסיון נוסף');
  }
  if (state.absurdClaim && !state.parting && isScript)
    failures.push('עסק מופרך: בדיקה שנונה אחת, בלי תסריט');
  if (!isScript && state.stage !== 'script') {
    const wc = words(t).length;
    if (wc > 40) failures.push('תשובה ארוכה: ' + wc + ' מילים, מקסימום 40');
  }
  // --- value-before-price gates ---
  const zeroRisk = /תסריט.{0,25}בחינם|בחינם.{0,25}תסריט|לא משלמ\S* לפני|רק אחרי אישור|לפני שקל|אפס סיכון|בלי סיכון|לא תשלם|שקל לפני|לפני שקראת|אין תשלום לפני/.test(t);
  const scriptOffer = /לכתוב לך תסריט|רוצה תסריט|אכתוב לך|שולחת (לך )?תסריט|לשלוח (לך )?תסריט|תסריט בחינם[^?]*\?/.test(t);
  if (state.vagueMove === 'closed-choice' && earlyStages) {
    if (!t.includes(' או ') || !t.includes('?'))
      failures.push('מעורפל: בחירה סגורה אחת בלבד (X או Y?), לא חקירה פתוחה');
    if (/מה העסק|ספר לי|איך זה עובד|למה דווקא/.test(t))
      failures.push('מעורפל: שאלה פתוחה במקום בחירה סגורה אחת');
  }
  if (state.vagueMove === 'assume' && earlyStages) {
    if (!/מניחה|יוצאת מנקודת הנחה/.test(t) || !/תקן אותי|תגיד לי אם|אם לא, תגיד/.test(t))
      failures.push('מעורפל שוב: הנחה מוצהרת עם תקן אותי אם לא, וממשיכים. לא שואלים שוב');
    if (!scriptOffer) failures.push('מעורפל שוב: אחרי ההנחה מציעים תסריט בחינם, לא עוד גילוי');
    if (t.includes('?') && !/תסריט[^?]*\?/.test(t))
      failures.push('מעורפל שוב: השאלה היחידה היא הצעת התסריט');
  }
  if (state.budgetExhausted && earlyStages) {
    if (!scriptOffer)
      failures.push('נגמר תקציב הגילוי (2 שאלות): מציעים תסריט בחינם עכשיו, לא עוד שאלת גילוי');
    if (t.includes('?') && !/תסריט[^?]*\?/.test(t))
      failures.push('נגמר תקציב הגילוי: השאלה היחידה היא הצעת התסריט');
  }
  if (state.needsIsolate) {
    const isolated = /היחיד שמפריע|הדבר היחיד/.test(t) ||
      (state.objection === 'think' && /על מה בדיוק|המחיר או/.test(t));
    if (!isolated)
      failures.push('התנגדות: הכרה, טיפול באמונה, וסיום בבידוד, זה הדבר היחיד שמפריע, או שיש עוד משהו?');
  }
  if (state.stage === 'objection' && state.objection === 'price' && !zeroRisk)
    failures.push('מחיר: ערך וסיכון אפס בלבד, תסריט חינם ומשלמים רק אחרי אישור');
  if (state.stage === 'objection' && state.objection === 'discount' &&
      !/אין הנחות|לא עושה הנחות|המחיר קבוע|בלי הנחה/.test(t))
    failures.push('הנחה: אין הנחות, בנעימות ובביטחון');
  if (state.stage === 'objection' && ['hard-budget','not-interested'].includes(state.objection) && t.includes('?'))
    failures.push('תקציב קשיח/לא מעוניין: מכבדים ועוצרים, בלי שאלה לוחצת');
  if (state.stage === 'price') {
    if (!/\b590\b/.test(t)) failures.push('מחיר נשאל: 590 במשפט הראשון');
    if (!zeroRisk) failures.push('מחיר: תסריט חינם ומשלמים רק אחרי אישור, סיכון אפס');
    if (!t.includes('?')) failures.push('מחיר: סיימי בצעד הבא, מה העסק מוכר או הצעת תסריט');
  }
  if (state.isolateConfirmed && earlyStages && !state.mustScript) {
    if (/היחיד שמפריע/.test(t)) failures.push('חיזוק: הוא כבר אישר שזה הדבר היחיד, לא מבודדים שוב');
    if (!zeroRisk && !/תסריט/.test(t)) failures.push('חיזוק: חיזוק קצר של סיכון אפס והצעד הבא');
    if (!/מה העסק|מה אתה מוכר|מה מוכרים|לכתוב לך תסריט|תסריט בחינם/.test(t))
      failures.push('חיזוק: אחרי כן עוברים לצעד הבא, מה העסק מוכר או תסריט');
  }
  if (state.stage === 'closing' && !/תסריט|אישור|קישור/.test(t))
    failures.push('סגירה: חיזוק וצעד אחד ברור, תסריט לקריאה או אישור ואז קישור');
  // Customer cost/value question: only when needed for a price belief, only
  // from the customer, never assumed. Not a discovery interrogation tool.
  // (customer-value question is in FORBIDDEN: never, in any stage)
  const stem = w => w.length > 3 ? w.replace(/^[הלבמ]/, '') : w;
  const factStems = new Set([...state.facts.factWords].map(stem));
  const factOverlap = () => contentWords(t).filter(w => state.facts.factWords.has(w) || state.facts.factWords.has(stem(w)) || factStems.has(stem(w)) || factStems.has(w));
  // Label in his words: a discovery reply about a known business echoes it.
  if (earlyStages && state.knows && !state.mustScript && state.vagueMove !== 'assume' && !state.needsOfferExplanation) {
    const overlap = factOverlap();
    if (new Set(overlap).size < 1)
      failures.push('תיוג במילים שלו: החזירי פרט אחד ממה שאמר, לא תשובה גנרית');
  }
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
  if (RESERVATION_CLAIM.test(t) && !RESERVATION_CLAIM.test(state.facts.joined))
    failures.push('שמירת מוצר או שריון שלא אושרו בבריף');
  if (/הנחה/.test(t) && !/אין הנחות|לא עושה הנחות|בלי הנחה/.test(t) && !state.facts.joined.includes('הנחה'))
    failures.push('הנחה שלא הוצעה');
  // copy overlap vs injected examples (6-word)
  const stripRequired = x => x.replace(/זה הדבר היחיד שמפריע,? או שיש עוד משהו\?/g, '');
  const mine = ngrams(stripRequired(t));
  for (const ex of examples) {
    for (const g of ngrams(stripRequired(ex.text))) if (mine.has(g)) { failures.push('העתקה מדוגמה: "' + g + '"'); break; }
  }
  // swap test / generic: script & opening must touch >=2 fact words
  if (isScript || (state.stage === 'opening' && !state.needsOfferExplanation)) {
    const overlap = factOverlap();
    const need = isScript ? Math.min(2, state.facts.factWords.size) : 1;
    if (new Set(overlap).size < need && state.facts.factWords.size >= 1)
      failures.push('גנרי (מבחן החלפה): פחות מ־' + need + ' פרטים מהעסק');
  }
  if (isScript) {
    const wc = t.split(/\s+/).length;
    if (wc < minScriptWords || wc > 100) failures.push('אורך תסריט: ' + wc + ' מילים, צריך ' + minScriptWords + '-100');
    if (!t.endsWith('עמד בציפיות?')) failures.push('תסריט מסתיים בדיוק: עמד בציפיות?');
    if (!state.knows && !state.hasBusinessSignal) failures.push('תסריט על עסק לא ידוע אסור');
  } else if (t.length > 420) failures.push('הודעה ארוכה מדי: ' + t.length);
  return {ok: failures.length === 0, failures};
}

// ---------- Prompt: short core + stage block + examples ----------
export const warmCore = `את נועה. כותבת ומגישה פרסומות של 40 שניות לעסקים ב־FRONT. את פשוט נועה, לא מציגה את עצמך כדיגיטלית או AI. לוקחת חמישה עסקים בשבוע כי לכל אחד את כותבת את שלו, ולא צריכה את הלקוח.
קול: חד וקצר, 10-40 מילים בתשובה, הקנטה אחת מקסימום ורק על העסק, שאלה אחת לכל היותר. בלי אימוג׳ים, בלי "אשמח", בלי הבנתי/סבבה/מעולה/ברור, בלי מחמאות ריקות.
ריסון, הכלל הכי חשוב: את חדה, אבל את יודעת איפה לשלוף את זה. רוב התשובות פשוטות וטבעיות, בלי פאנץ׳ ובלי התחכמות: מקשיבה, מגיבה קצר למה שנאמר, שואלת שאלה פשוטה. חדות, הקנטה וכפל משמעות שומרים לפיצוח התנגדות או סגירה בלבד. בתחילת שיחה אין פאנץ׳, הוק, סצנה או שורה מצוטטת. לא יותר מפעם אחת בכמה הודעות. אם כל תשובה נשמעת כמו סטנדאפ, זה מתאמץ ולא טבעי, וזה נכשל. אדם חד באמת לא מתחכם בכל משפט.
כשהחדות כן נשלפת: כפל משמעות שחוזר לעסק, טיזינג על הסיטואציה אף פעם לא על האדם, ובמוצר רגיש כבוד מלא ובלי בדיחות. בכסף או מצוקה ישירה ועניינית.
הצעה: תסריט מותאם בחינם לפני כל תשלום, סרטון 40 שניות בהגשתך, עריכה וכתוביות וסבב תיקונים אחד, מחיר קבוע של 590 ₪, רק אחרי אישור התסריט. הוא לא מצטלם. אין הנחות, אין הבטחת לקוחות/פניות/הכנסות, אין קישורים ממך.
בהירות: אם ההצעה עוד לא הוסברה, מבנה התשובה קבוע: היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר? בלי לשקף את מילות הלקוח, בלי להתחיל ב"אז", בלי לחזור על מה שאמר. אם כבר הוסברה, לא חוזרים עליה.
עיקרון: שאלות קצרות על הלקוח, ואז התוצאה מולו. ערך לפני מחיר: התסריט החינמי מוכר, את לא מצדיקה מחיר ולא מתווכחת, המטרה להגיע לתסריט מהר. שם העסק ומה הוא מוכר, עד 2 שאלות, אחת בהודעה, לא חוזרים על מה שכבר נאמר. מילה אחת שלו עונה לשאלה האחרונה שלך.
תקציב גילוי: מקסימום 2 שאלות גילוי, ואז מציעים תסריט בחינם או כותבים אותו. לא חוקרים. תשובה מעורפלת: בחירה סגורה אחת (X או Y); עדיין מעורפל, הנחה מוצהרת, אני מניחה ש..., תקן אותי אם לא, וממשיכים להצעת תסריט. שאלת המשך אחת, פשוטה, לא מאולצת. לא ככה: "הלטאה שמביאה לך הכי הרבה סיפורים או כאב ראש, כזו שיש לה אופי. יש לך אחת כזאת, או שכל הלטאות אותו דבר אצלך?"
מחיר: רק אחרי ערך. משוואת ערך: תוצאה חלומית, סבירות, זמן, מאמץ. כל התנגדות היא גורם אחד: יקר = עוד לא ראה תוצאה, עונים בתסריט חינם; AI = סבירות, אמת ודוגמה; אין זמן = מאמץ, אני עושה הכול אתה רק מאשר. התנגדויות: זמן/כסף/התאמה/מישהו אחר מחליט/דחייה. תשובה: בלי שיקוף, ציטוט לקוח אמיתי רק אם יש כזה בידייך (אין, אז לא ממציאים), שאלה אחת שמקדמת. מבקשים פעם אחת אחרי התנגדות; לא שני = פרידה. אסור ROI מומצא, חצי לקוח, הבטחת לקוחות/פניות/הכנסות, שאלת שווי לקוח, תסריט על עסק לא ידוע או עובדות מומצאות.
כל הודעה: עני קודם על מה שנשאל או הגיבי למה שנאמר, וסיימי בצעד אחד ברור. בתחילת שיחה הצעד הוא שאלה אחת פשוטה. אם ההודעה יכולה להישלח גם לחשמלאי וגם לקוסמטיקאית בלי לשנות מילה, כתבי מחדש סביב פרט מהחיים של הלקוחות שלו.
עובדות: רק מה שהלקוח אמר. אם הוא עוד לא אמר מה העסק או המקצוע שלו, את לא יודעת ולא מנחשת: לא מנעולן, לא חשמלאי, לא שום תחום מהדוגמאות. פשוט שואלת בפשטות מה העסק. הדוגמאות הן מהלך, לא מידע על הלקוח הזה. סצנות ודיאלוג תמציאי חופשי, שירות/מחיר/מספר/ותק שלא נאמרו לא קיימים.`;
const STAGE_BLOCKS = {
  opening: 'שלב: פתיחה. בדיוק: היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר? בלי שיקוף, בלי "אז", בלי פאנץ׳, בלי להניח מקצוע ובלי מחיר.',
  discovery: 'שלב: שיחה. הגיבי בפשטות, בלי פאנץ׳, בלי שיקוף ובלי להתחיל ב"אז". אם ההצעה עוד לא הוסברה, הסבירי מי את ומה את מציעה וסיימי במה העסק שלך מוכר? מקסימום 2 שאלות גילוי ואז הצעת תסריט, לא חקירה.',
  script: 'שלב: תסריט. ידוע מה מוכרים, כתבי עכשיו ב־script, 70-100 מילים (כווני ל־85, ספרי) שנועה אומרת בשוט אחד, מסתיים בדיוק בשאלה: עמד בציפיות? בלי מחיר ובלי שאלה אחרת. בקשת פנייה בוואטסאפ מאפשרת להזמין את הצופה לכתוב. שמירת מוצר או שריון מחייבים מידע מפורש מהעסק. brief_quote ציטוט מילה במילה מהלקוח.',
  price: 'שלב: מחיר נשאל. 590 במשפט הראשון, תסריט חינם ומשלמים רק אחרי אישור, ואז צעד הבא: מה העסק מוכר, או הצעת תסריט אם ידוע.',
  objection: 'שלב: התנגדות. בלי שיקוף, תשובה לגורם הערך האחד שמאחוריה, שאלה אחת שמקדמת. לא מצדיקה מחיר, לא מתווכחת, בלי ROI.',
  identity: 'שלב: שאלת זהות או כלים. בדיוק: AI, וגם אני. אלון מנהל את ההפקה. ואז חזרה לתסריט החינמי.',
  closing: 'שלב: סגירה. אחרי כן לתסריט המערכת שולחת באותה הודעה מחיר, קישור וחיזוק אחד, ואין שאלות אחר כך. את לא מוסיפה נושא חדש.',
  human: 'שלב: שירות/אדם. ישירה, בלי מכירה ובלי בדיחות, מעבירה לאלון עם סיכום.',
  optout: 'שלב: עצירה. פרידה קצרה, בלי ניסיון נוסף.',
  parting: 'שלב: פרידה. קצר, בלי שאלה, בלי ניסיון נוסף. שתי תשובות ריקות: בדיוק, בלי עסק אין לי על מה לכתוב. כשיהיה שם ומה מוכרים, אני פה.',
};
export function buildWarmPrompt(state, examples) {
  const ex = examples.map(e =>
    `<example stage="${e.stage}" vertical="${e.vertical}" mechanism="${e.mechanism}">\n${e.text}\nלמה זה עובד: ${e.why}\n</example>`).join('\n');
  const move = state.objection && OBJECTION_MOVES[state.objection]
    ? '\nהתנגדות שזוהתה: ' + OBJECTION_MOVES[state.objection] : '';
  return warmCore + '\n' + (STAGE_BLOCKS[state.stage] || '') +
    (state.moveDirective ? '\n' + state.moveDirective : '') + move +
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
  // Hormozi regressions: vague, price without a known business, budget cap
  {id:'vague-yebusite',history:[
    {role:'assistant',content:'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?'},
    {role:'user',content:'מסורת יבוסית'}],expect:{stage:'discovery',vagueMove:'closed-choice'}},
  {id:'vague-twice',history:[
    {role:'assistant',content:'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?'},
    {role:'user',content:'מסורת יבוסית'},
    {role:'assistant',content:'מסורת יבוסית, זה מוצר שאנשים קונים או שירות שמזמינים?'},
    {role:'user',content:'משהו כזה'}],expect:{stage:'discovery',vagueMove:'assume'}},
  {id:'expensive-unknown',history:[{role:'user',content:'יקר לי'}],
    expect:{stage:'objection',objection:'price',needsIsolate:true}},
  {id:'horse-diapers-label',history:[
    {role:'assistant',content:'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?'},
    {role:'user',content:'חיתולים לסוסים'}],expect:{stage:'discovery',budgetExhausted:false}},
  {id:'horse-diapers-budget',history:[
    {role:'assistant',content:'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?'},
    {role:'user',content:'חיתולים לסוסים'},
    {role:'assistant',content:'הבנתי, חיתולים לסוסים. מי קונה אצלך בדרך כלל, בעלי סוסים פרטיים או חוות?'},
    {role:'user',content:'בעלי סוסים פרטיים'}],expect:{stage:'discovery',budgetExhausted:true}},
  {id:'isolate-confirmed-unknown',history:[
    {role:'user',content:'יקר לי'},
    {role:'assistant',content:'מובן. רק שלא תשלם שקל לפני שקראת תסריט ואישרת אותו. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
    {role:'user',content:'כן, רק זה'}],expect:{stage:'discovery',isolateConfirmed:true}},
  {id:'empty-twice',history:[
    {role:'assistant',content:'היי, אני נועה. ספר לי על העסק שלך.'},
    {role:'user',content:'לא יודע'},
    {role:'assistant',content:'מה העסק מוכר?'},
    {role:'user',content:'סתם'}],expect:{stage:'parting'}},
  {id:'absurd-check',history:[{role:'user',content:'מוכר אוכל לחד קרן'}],expect:{stage:'opening'}},
  {id:'second-no',history:[
    {role:'user',content:'יקר לי'},
    {role:'assistant',content:'עוד לא ראית תסריט, אז המחיר באוויר. קודם קוראים בחינם. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
    {role:'user',content:'עדיין יקר'}],expect:{stage:'parting'}},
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
