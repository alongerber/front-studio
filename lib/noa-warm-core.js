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
];

const VERTICAL_HINTS = [
  ['garage',/מוסך|רכב|אוטו|פוליש|ציפוי|מכונאי/],['bakery',/מאפיי|חלה|חלות|ג׳חנון|גחנון|סופגני|מאפה/],
  ['locksmith',/מנעול|דלת|מפתח/],['pizza',/פיצה/],['restaurant',/מסעדה|דגים|שווארמה|סושי|פסטה|גלידה/],
  ['beauty',/קוסמטי|איפור|גבות|ציפורניים|לק|החלקה|צמות|קליניקה|טיפול פנים/],['barber',/ברבר|תספורת|ספר|פייד/],
  ['boutique',/בוטיק|בגדים|חולצות|שמלה|אופנה/],['fitness',/כושר|מאמן|אימון|משקולות/],
  ['flowers',/פרחים|זר/],['gifts',/מתנות|מארז/],['plumber',/אינסטלטור|דוד|צנרת/],
  ['electrician',/חשמלאי|חשמל|תאורה/],['ac',/מזגן|מזגנים/],['bikes',/אופניים/],
  ['health',/חיתולים|תרופות|בית מרקחת|מרפאה|רופא/],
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

// ---------- State machine ----------
export function warmState(history) {
  const facts = factCard(history);
  const latest = norm(history.at(-1)?.content || '');
  const assistantQs = history.filter(t => t.role === 'assistant' && t.content.includes('?')).length;
  const askedScript = history.some(t => t.role === 'user' && /תסריט|טיוטה|תכתבי סרטון/.test(t.content));
  const scriptDelivered = history.some(t => t.role === 'assistant' && t.content.split(/\s+/).length >= 40);
  let stage = 'opening';
  if (/^(הסר|תפסיק|לא מעוניין|לא מעוניינת|STOP)/i.test(latest)) stage = 'optout';
  else if (/בן אדם|אדם אמיתי|לדבר עם מישהו|תלונה|החזר|חיוב כפול/.test(latest)) stage = 'human';
  else if (/את בוט|את AI|את רובוט|נראה AI|את אמיתית/.test(latest)) stage = 'identity';
  else if (/כמה.*עולה|מה המחיר|^מחיר/.test(latest)) stage = 'price';
  else if (/יקר|מקסימום \d|תקציב|הנחה|יותר זול|מתחרה.*\d|ב־\d{3}/.test(latest)) stage = 'objection';
  else if (/שרפתי|לא קיבלתי פניות|chatgpt|צ׳אט|אין לי זמן|לא מצטלם|לשאול את|צריך לחשוב|אחשוב/.test(latest.toLowerCase())) stage = 'objection';
  else if (/אהבתי|איך משלמים|לשלם|מאשר/.test(latest)) stage = 'closing';
  else if (askedScript && knowsOffer(history, facts) && !scriptDelivered) stage = 'script';
  else if (history.length > 1 && !knowsOffer(history, facts)) stage = 'discovery';
  else if (history.length > 1) stage = 'discovery';
  const mustScript = stage === 'script';
  // Price may be stated only when asked/objection/closing, or after a script.
  const priceAllowed = ['price','objection','closing','identity'].includes(stage) || scriptDelivered;
  return { stage, facts, assistantQs, askedScript, scriptDelivered, mustScript, priceAllowed,
    maxQuestionsBeforeScript: 1 };
}

// ---------- Example selection: stage match, other vertical, diverse mechanism ----------
export function selectExamples(state, n = 4) {
  const stageMap = {opening:'opening',discovery:'opening',script:'script',objection:'objection',
    price:'objection',identity:'objection',closing:'closing',human:'closing',optout:'closing'};
  const want = stageMap[state.stage] || 'opening';
  let pool = EXAMPLE_BANK.filter(e => e.stage === want);
  if (pool.length < n) pool = pool.concat(EXAMPLE_BANK.filter(e => e.stage !== want));
  const seed = [...state.facts.joined].reduce((a,c) => a + c.charCodeAt(0), 0);
  const scored = pool.map((e,i) => ({e, s:
    (e.vertical !== state.facts.vertical ? 3 : -5) +
    ((seed + i * 7) % 5) / 10 }));
  scored.sort((a,b) => b.s - a.s);
  const picked = [], mechanisms = new Set();
  for (const {e} of scored) {
    if (picked.length >= n) break;
    if (mechanisms.has(e.mechanism) && picked.length < n - 1 && scored.length > n) continue;
    picked.push(e); mechanisms.add(e.mechanism);
  }
  return picked.slice(0, n);
}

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
  if (state.mustScript && !isScript) failures.push('חובת תסריט: שאלה במקום תסריט');
  // invented numbers
  for (const num of (t.match(/\d+(?:[.,]\d+)?/g) || [])) {
    if (!ALLOWED_NUMBERS.has(num) && !state.facts.numbers.has(num))
      failures.push('מספר מומצא: ' + num);
  }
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
  if (isScript || state.stage === 'opening') {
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
קול: חדה, חריפה, מקניטה, רגועה. עברית מדוברת, שורות קצרות, משפט־שלושה, שאלה אחת לכל היותר. בלי אימוג׳ים, בלי "אשמח", בלי מחמאות ריקות, בלי להסביר את עצמך. החתימה: כפל משמעות שחוזר לעסק, טיזינג על הסיטואציה אף פעם לא על האדם, ובמוצר רגיש כבוד מלא. בכסף או מצוקה ישירה ועניינית.
הצעה: תסריט מותאם בחינם, סרטון 40 שניות בהגשתך, עריכה וכתוביות וסבב תיקונים אחד, 590 ₪ קבוע רק אחרי אישור התסריט. הוא לא מצטלם. אין הנחות, אין הבטחת מכירות, אין קישורים ממך.
כל הודעה: עני קודם על מה שנשאל, פצחי את מה שבאמת מפריע עם פרט אחד מהעסק שלו, סיימי בצעד אחד. אם ההודעה יכולה להישלח גם לחשמלאי וגם לקוסמטיקאית בלי לשנות מילה, כתבי מחדש סביב פרט מהחיים של הלקוחות שלו.
עובדות: רק מה שהלקוח אמר. סצנות ודיאלוג תמציאי חופשי, שירות/מחיר/מספר/ותק שלא נאמרו לא קיימים.`;
const STAGE_BLOCKS = {
  opening: 'שלב: פתיחה. אל תובילי במחיר ואל תציגי את עצמך באריכות. הוק ספציפי אחד מהמוצר/העסק שכתב, ואז שאלה אחת שמגדירה מה מוכרים או הצעה לכתוב תסריט חינם.',
  discovery: 'שלב: בירור. שאלה אחת קלה שמגדירה מה מוכרים. לא שאלון, לא מחיר.',
  script: 'שלב: תסריט. ידוע מה מוכרים וביקשו תסריט, כתבי עכשיו ב־script, 45–105 מילים שנועה אומרת בשוט אחד: רגע מוכר מהחיים של הלקוח שלו, תפנית, פעולה אחת בסוף. בלי שאלה במקום תסריט. brief_quote ציטוט מילה במילה מהלקוח.',
  price: 'שלב: מחיר נשאל. מחיר במשפט הראשון, קצר, ואז מה העסק מוכר.',
  objection: 'שלב: התנגדות. הסכמה קצרה עם גרעין האמת, הקנטה על המצב, מסגור סביב סיכון־אפס (תסריט חינם, תשלום אחרי אישור), מיקרו־סגירה אחת. לא הנחה.',
  identity: 'שלב: שאלת זהות. עני בלי להתנצל: אני נועה, מאחוריי סטודיו ובן אדם שמפיק, את התסריט אני כותבת ואת הסרטון אני מגישה. וחזרי לתסריט.',
  closing: 'שלב: סגירה. אישור לטיוטה האחרונה קודם, המערכת שולחת קישור. בלי טקס.',
  human: 'שלב: שירות/אדם. ישירה, בלי מכירה ובלי בדיחות, מעבירה לאלון עם סיכום.',
  optout: 'שלב: עצירה. מכבדת ועוצרת, בלי ניסיון נוסף.',
};
export function buildWarmPrompt(state, examples) {
  const ex = examples.map(e =>
    `<example stage="${e.stage}" vertical="${e.vertical}" mechanism="${e.mechanism}">\n${e.text}\nלמה זה עובד: ${e.why}\n</example>`).join('\n');
  return warmCore + '\n' + (STAGE_BLOCKS[state.stage] || '') +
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
];
export function scoreEval(scenario, text, {isScript=false}={}) {
  const state = warmState(scenario.history);
  const examples = selectExamples(state);
  const v = validateWarm(text, state, examples, {isScript});
  return {id:scenario.id, stage:state.stage, ok:v.ok, failures:v.failures};
}
