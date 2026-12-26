// The page Noa sends to a customer of the thief ad who asks for a site or for something to read, and only then.
// Everything it promises is written in her own page (noa-scene-text.js, section 2); the price is the setting she sells at.
// The offer is one object: to change what is offered, change `offer` and nothing else on the page moves.
import { cfg } from './config.js';
import { scenePrice } from './noa-scene.js';
import { thiefEnabled, thiefOpening } from './noa-channel.js';

export const filmPageEnabled = () => thiefEnabled() && process.env.NOA_FILM_PAGE === 'on';
export const filmPageUrl = () => cfg.siteUrl + '/film';

/* ── What she may send in the chat, and only to who has just asked for it ── */

// The film sent as an example, by the address of its file. WhatsApp takes an mp4 of up to 16 MB. No address, no example.
export const exampleFilm = () => thiefEnabled() ? video(process.env.NOA_EXAMPLE_FILM) : null;
export const exampleCaption = 'סרטון של FRONT לפיצה בלה בנשר.';
const he = '[\\u05d0-\\u05ea]';
const siteWords = new RegExp('(?<!' + he + ')[הלבמשוכ]{0,3}(?:אתר|דף|עמוד|קישור|לינק|פייסבוק|אינסטגרם)(?!' + he + ')|לקרוא|איפה (?:אפשר )?(?:רואים|לראות)|מידע|פרטים|website|site|link', 'iu');
const exampleWords = /דוגמ|עבודות|עבודה קודמת|תיק עבודות|פורטפוליו|לראות|תרא[הוי]|תשלח[יו]? (?:לי )?(?:סרטון|משהו)|סרטונים (?:אחרים|נוספים|שעשית)|עוד סרטון|מה עשית[םן]?|example|portfolio/iu;
const lately = history => history.filter(turn => turn.role === 'user').slice(-2).map(turn => String(turn.content || '')).join('\n');
export const asksSite = history => siteWords.test(lately(history));
export const asksExample = history => exampleWords.test(lately(history));
export const exampleSent = history => history.some(turn => turn.role === 'assistant' && String(turn.content || '').includes(exampleCaption));

// What she is told about them in the state of the conversation. Nothing at all while both are switched off.
export function filmStatus(history) {
  const lines = [];
  if (filmPageEnabled()) lines.push('דף עם כל הפרטים: ' + filmPageUrl() + ' . הקישור הזה, ורק הוא, נשלח רק למי שביקש עכשיו אתר, דף, קישור או משהו לקרוא, גם כדי להראות לשותף: משפט קצר שאומר מה יש שם, הקישור, וממשיכים מהמקום שבו השיחה נמצאת. מיוזמתך את לא מציעה אותו ולא מזכירה אותו.');
  if (exampleFilm()) lines.push(exampleSent(history) ? 'הסרטון לדוגמה כבר נשלח בשיחה הזאת. דוגמה נוספת אין לך, ואת אומרת את זה בפשטות.'
    : 'סרטון לדוגמה: המערכת יכולה לשלוח כאן קובץ של סרטון אחד, 36 שניות, לפיצה בלה בנשר. רק למי שביקש עכשיו לראות דוגמה או עבודה אחרת: send_example הוא true, וב־message משפט אחד שמקדים אותו ואומר ביושר שהסגנון אחר, כי שם את מדברת למצלמה, ואצלם זו סצנה כמו של הגנב. את לא אומרת מה הסרטון הביא, ולא שבעל המקום הזמין אותו או שילם עליו. מיוזמתך את לא מציעה אותו.');
  return lines.map(line => '\n• ' + line).join('');
}
export function filmIssues(reply, history) {
  const issues = [], text = String(reply.message || '');
  if (filmPageEnabled() && text.includes(filmPageUrl()) && !asksSite(history)) issues.push('הקישור לדף נשלח רק למי שביקש אתר, קישור או משהו לקרוא. עני בלי הקישור');
  if (reply.example && (!exampleFilm() || !asksExample(history) || exampleSent(history))) issues.push('את הסרטון לדוגמה שולחים פעם אחת, ורק למי שביקש דוגמה. עני בלי להבטיח אותו, ו־send_example הוא false');
  if (exampleFilm() && !reply.example && !exampleSent(history) && /(?:מצרפת|שולחת) (?:לך |לכם |כאן |עכשיו )*(?:את )?ה?(?:סרטון|דוגמה)/u.test(text)) issues.push('כתבת שהסרטון לדוגמה נשלח, אבל send_example הוא false');
  return issues;
}

export const filmChat = 'https://wa.me/972559501280?text=' + encodeURIComponent(thiefOpening + ' ');

export const offer = price => ({
  title:'הסרטון הבא הוא על העסק שלכם.',
  lead:'קודם מקבלים תסריט בחינם, שנכתב רק עליכם. אהבתם? <b>' + price + ' ₪</b> לסרטון מוכן. לא אהבתם? לא שילמתם.',
  button:'לקבל תסריט בחינם',
  under:'בוואטסאפ, עם נועה. בלי כרטיס אשראי.',
  steps:[
    {paid:0, what:'מספרים מה אתם מוכרים', how:'בוואטסאפ, בכתב או בהקלטה.'},
    {paid:0, what:'קוראים את הסרטון שלכם', how:'תסריט מלא: מה רואים, מה שומעים ומה אומרים בכל רגע.'},
    {paid:0, what:'מבקשים לשנות, או עוזבים', how:'לא אהבתם? נפרדים כידידים. התסריט נשאר אצלכם.'},
    {pay:true, what:'רק אם אישרתם', how:'תשלום אחד, בקישור אישי, דרך פייפאל.'},
    {what:'הסרטון הראשון מגיע', how:'עד 7 ימי עסקים מהתשלום. סבב תיקונים אחד כלול.'},
  ],
  name:'סרטון כמו של הגנב, על העסק שלכם.',
  get:[
    ['תסריט שנכתב רק עליכם', 'נשאר אצלכם גם אם לא הזמנתם.'],
    ['סרטון של כ־30 שניות', 'דמויות, סיפור קטן וטוויסט.'],
    ['קולות, מוזיקה ועריכה', 'אתם לא מחפשים קריין ולא יושבים על עריכה.'],
    ['כתוביות, הלוגו ושם העסק בסוף', 'שיבינו גם בלי קול, ושידעו של מי זה.'],
    ['סבב תיקונים אחד', 'טעות שלנו מתוקנת בלי להיספר.'],
    ['קובץ לאורך, מוכן לפרסום', 'לרילס, לטיקטוק, לסטורי ולקידום ממומן.'],
  ],
  terms:'מחיר סופי, תשלום אחד.',
  why:'למה זה המחיר? אין יום צילום, אין צוות ואין שחקנים.',
  promise:'לא אהבתם את התסריט, לא שילמתם.',
  fine:'אחרי התשלום ההפקה מתחילה מיד, ולכן אז כבר אין ביטול ואין החזר. בדיוק בגלל זה קוראים ומאשרים קודם. זכויותיכם לפי הדין נשמרות.',
});

const stops = [
  ['״אני לא מצטלם.״', 'ולא צריך. אף אחד מהעסק לא עומד מול מצלמה. את הדמויות ואת המקום אנחנו בונים ב־AI.'],
  ['״אין לי זמן לזה.״', 'מספרים מה אתם מוכרים, ומה הדבר הכי מוזר שלקוחות עושים אצלכם. את השאר כותבים אנחנו.'],
  ['״ואם ייצא גרוע?״', 'קוראים את הסרטון מההתחלה עד הסוף לפני שמשלמים. כל תמונה וכל משפט.'],
  ['״זה ייקח חודשים.״', 'הסרטון הראשון מגיע עד 7 ימי עסקים מהתשלום.'],
];
const fits = ['יש לכם עסק, ואנשים גוללים מעליו.', 'בא לכם סרטון שמספרים עליו, לא עוד ״מבצע לזמן מוגבל״.', 'חשוב לכם לראות לפני שמשלמים.'];
const misfits = ['אתם רוצים להופיע בסרטון בעצמכם.', 'צריך לראות בו בדיוק את החנות או את המוצר שלכם.', 'אתם מחפשים מי שינהל לכם גם את הפרסום.'];
const asks = [
  ['זה AI?', 'כן, הכול. גם הגנב, גם החייט וגם הקפה. הסיפור נכתב על העסק שלכם.'],
  ['זה יביא לקוחות?', 'אנחנו לא מבטיחים מספרים. אנחנו עושים את הסרטון, ואתם מפרסמים אותו איפה וכמה שתרצו.'],
  ['ואם אין לי רעיון?', 'לא צריך. נועה מנחשת מה קורה אצלכם, ואתם אומרים אם זה זה.'],
  ['אפשר לשנות את התסריט?', 'כן, לפני שמאשרים. אחרי האישור, סיפור אחר הוא סרטון חדש.'],
  ['מה קורה אחרי התשלום?', 'נפתח לכם עמוד אישי. שם מצרפים לוגו, צופים בסרטון, מבקשים תיקון ומורידים.'],
];
const shots = [
  ['sample-1.jpg', 'שליח גמור מעייפות נשכב ״רק לשנייה״ על מזרן התצוגה. הוא כבר ישן.', 'נעל נופלת. נחירה.'],
  ['sample-2.jpg', 'לילה. בעל החנות מכסה אותו כמו ילד ויוצא על קצות האצבעות.', 'דלת נסגרת לאט־לאט.'],
  ['sample-3.jpg', 'בוקר. החנות מלאה, וכולם הולכים סביב המיטה בשקט. מישהי באה לשאול כמה עולה.', '', 'ששש. הוא עוד מתלבט.'],
  ['sample-4.jpg', 'ערב. תור עד סוף הרחוב, כולם בפיג׳מה, כרית מתחת ליד.', 'פיהוק שעובר מאחד לשני.'],
];

const esc = value => String(value).replace(/[&<>"]/gu, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const video = value => /^(?:https:\/\/|\/assets\/)[\w./%-]+\.mp4$/u.test(value || '') ? value : null;

// `base` and `note` are for looking at the page away from the site.
export function filmPage({price = scenePrice(), film = video(process.env.NOA_FILM_VIDEO), base = '/assets/noa/', site = '', note = ''} = {}) {
  const o = offer(price), go = '<a class="go" href="' + filmChat + '">' + o.button + '</a>';
  const pairs = list => '<dl>' + list.map(([q, a]) => '<div><dt>' + q + '</dt><dd>' + a + '</dd></div>').join('') + '</dl>';
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<title>סרטון לעסק שלכם, ${price} ₪</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="description" content="קודם תסריט בחינם, שנכתב רק על העסק שלכם. משלמים רק אם אהבתם.">
<meta property="og:title" content="סרטון לעסק שלכם, ${price} ₪">
<meta property="og:description" content="קודם תסריט בחינם. משלמים רק אם אהבתם.">
<meta property="og:image" content="${cfg.siteUrl}/assets/noa/scene/card.jpg">
<link rel="stylesheet" href="${base}film/film.css">
</head>
<body>
${note ? '<p class="sample">' + esc(note) + '</p>' : ''}
<main>
<section class="open">
<div class="film" id="film"${film ? ' data-film="' + esc(film) + '"' : ''}><img src="${base}film/queue.jpg" alt="הסרטון של הגנב: תור של גנבים עומד בלילה מחוץ לחנות החליפות, והחייט מגיש להם קפה" width="720" height="1273">${film ? '<button type="button" id="play"><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1l12 7-12 7z" fill="currentColor"/></svg>לצפות שוב בגנב</span></button>' : ''}</div>
<div class="offer"><h1>${o.title}</h1><p class="lead">${o.lead}</p>${go}<p class="under">${o.under}</p></div>
</section>

<section class="stops"><h2>ארבע סיבות לא להזמין סרטון. טיפלנו בכולן.</h2>${pairs(stops)}</section>

<section><div class="tape-in"><div><h2>עד שאהבתם, שילמתם אפס.</h2><p class="lead">הסיכון עלינו: אנחנו כותבים קודם, ואתם מחליטים אחר כך.</p></div>
<ol class="tape">${o.steps.map(s => '<li' + (s.pay ? ' class="pay"' : '') + '>' + (s.pay ? '<i>' + price + ' ₪</i>' : s.paid === 0 ? '<i>0 ₪</i>' : '') + '<b>' + s.what + '</b><span>' + s.how + '</span></li>').join('')}</ol></div></section>

<section class="script"><h2>ככה נראה תסריט שמקבלים בחינם.</h2><p class="who">דוגמה שכתבנו לחנות מזרנים שהמצאנו: ״הוא עוד מתלבט״</p>
<ol class="shots" tabindex="0" aria-label="התסריט לדוגמה, תמונה אחר תמונה">${shots.map(([img, see, hear, line]) => '<li><img src="' + base + 'scene/' + img + '" alt="" loading="lazy" width="720" height="900"><p>' + see + '</p>' +
    (hear ? '<p><b>שומעים</b>' + hear + '</p>' : '') + (line ? '<p><b>בעל החנות, בלחש</b><q>״' + line + '״</q></p>' : '') + '</li>').join('')}<li class="end"><strong>מזרני שנ״צ</strong><em>באים לנסות. נשארים לישון.</em></li></ol></section>

<section class="deal"><div class="deal-in"><div><h2>${o.name}</h2><ul style="margin-top:30px">${o.get.map(([a, b]) => '<li><b>' + a + '</b>' + b + '</li>').join('')}</ul></div>
<div><p class="price">${price}<span style="font-size:.45em"> ₪</span></p><p>${o.terms}</p><p class="why">${o.why}</p>
<div class="promise"><h3>${o.promise}</h3><p>${o.fine}</p></div>${go}</div></div></section>

<section class="fit"><div><h2>זה בשבילכם אם</h2><ul>${fits.map(x => '<li>' + x + '</li>').join('')}</ul></div><div><h2>זה לא בשבילכם אם</h2><ul>${misfits.map(x => '<li>' + x + '</li>').join('')}</ul></div></section>

<section class="ask"><h2>מה עוד שואלים</h2>${pairs(asks)}</section>

<section class="last"><img src="${base}film/tape.jpg" alt="" loading="lazy" width="720" height="1273"><h2>מה הדבר הכי מוזר שלקוח עשה אצלכם?</h2><p class="lead">ספרו לנועה. זאת כבר חצי מהתסריט.</p>${go}</section>
</main>
<footer><span>FRONT, סרטונים לעסקים</span><a href="${site}/terms">תנאים</a><a href="${site}/privacy">פרטיות</a><a href="${site}/accessibility">נגישות</a><a href="${site}/?help=contact">יצירת קשר</a></footer>
${film ? '<script src="' + base + 'film/film.js" defer></script>' : ''}
</body>
</html>`;
}
