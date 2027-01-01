// The page itself: a street that stopped, and a cinema whose sign carries the customer's own business.
// Order of the argument: what they want (people stop for them), proof that FRONT makes people stop, how little it asks
// of them, who already did it, no risk, everything they get, the price, who it is not for, and one action throughout.
import { absent, backLink, bonus, cleanName, offers, sign, video } from './film-offer.js';

const esc = value => String(value).replace(/[&<>"]/gu, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);

// FRONT's own films. Every line says what is on the screen. `sound` marks a film that is heard on a tap.
const films = ({thief, pizza}) => [
  {id:'thief', src:thief, sound:true, setup:'גנב נתקע בחלון.', turn:'יצא עם חליפה.', alt:'תור של גנבים בלילה מחוץ לחנות חליפות, והחייט מגיש להם קפה'},
  {id:'perfume', wide:true, sound:true, setup:'בושם לגבר שיוקרה היא חלק ממנו.', turn:'זה שמן טונה.', alt:'גבר מתולתל בחולצה שחורה מתיז בושם על פרק היד'},
  {id:'bakery', setup:'פורץ מול כספת מלאה יהלומים.', turn:'הוא בא בשביל הקרואסון.', alt:'פורץ מושיט יד מתוך כספת אל קרואסון שמונח ליד יהלומים'},
  ...(pizza ? [{id:'pizza', src:pizza, sound:true, real:'פיצה בלה, נשר', setup:'הוא עושה את זה לכולן.', turn:'פיצה.', alt:'הסרטון של פיצה בלה בנשר'}] : []),
  {id:'moving', setup:'סלון שלם עבר דירה.', turn:'הוא לא קם מהכורסה.', alt:'מבט מלמעלה על סלון: מובילים נושאים רהיטים, ואדם יושב בכורסה וקורא'},
  {id:'architect', setup:'שרטוט על הנייר.', turn:'עד שהבית קם.', alt:'אדריכלית מעל שרטוט שממנו מתרומם בית'},
];

// The films Noa presents, for customers whose own film is one of hers. The lines are what she says in them.
const noaFilms = [
  {id:'hook-lock', setup:'״יש גבר אחד שאני מוכנה לראות בשתיים בלילה.״', turn:'המנעולן.'},
  {id:'hook-salon', setup:'״הוא בטוח שעשיתי פן בשביל הדייט. חמוד.״', turn:'חבל לבזבז פן.'},
  {id:'hook-mechanic', setup:'״אצלו אני מוציאה קולות שאף גבר לא שמע ממני.״', turn:'המוסכניק.'},
  {id:'hook-boutique', setup:'״הוא לחש שהשמלה תיראה יותר טוב על הרצפה.״', turn:'עד שראה את תג המחיר.'},
].map(f => ({...f, dir:'show/', sound:true, alt:'נועה יושבת בכיסא במאית בסטודיו ומדברת למצלמה'}));

const scenes = [
  ['sample-1.jpg', 'שליח גמור מעייפות נשכב ״רק לשנייה״ על מזרן התצוגה.', 'נעל נופלת. נחירה.'],
  ['sample-2.jpg', 'לילה. בעל החנות מכסה אותו כמו ילד, ויוצא על קצות האצבעות.', 'דלת נסגרת לאט־לאט.'],
  ['sample-3.jpg', 'בוקר. החנות מלאה, וכולם מהלכים בשקט. מישהי באה לשאול כמה עולה.', '״ששש. הוא עוד מתלבט.״'],
  ['sample-4.jpg', 'ערב. תור עד סוף הרחוב, כולם בפיג׳מה, כרית מתחת ליד.', 'פיהוק אחד, שעובר מאחד לשני.'],
];

// Real customers, with their permission, word for word. The marked words are the only thing added.
// Shown only once the studio has confirmed every one of them (NOA_CRITICS=on).
const critics = [
  ['העליתי לקבוצה של הלקוחות הקבועים. <mark>מישהי שלא הייתה אצלי מאוגוסט קבעה תור באותו ערב.</mark>', 'תמר', 'קוסמטיקאית'],
  ['אני בדרך כלל מעביר את הסרטונים שהספק שלי עושה לי ישירות לסטורי בלי לצפות בהם עד הסוף. <mark>את זה ראיתי איזה ארבע פעמים.</mark>', 'דניאל', 'מתקין מזגנים'],
  ['הייתי בטוחה שאצטרך לשבת ולכתוב מה להגיד בפרסומת. בסוף <mark>כל מה שעשיתי זה לענות על כמה שאלות בהודעות קוליות</mark> תוך כדי עבודה.', 'שירה', 'מעצבת פנים'],
  ['<mark>אהבתי שהמחיר היה המחיר.</mark> אין פתאום תוספת לעריכה, תוספת לכתוביות, תוספת כי ביקשתי לשנות מילה.', 'אלי', 'קבלן שיפוצים'],
];

const fits = ['העבודה שלכם טובה, ובטלפון לא רואים את זה.', 'ניסיתם להצטלם, ומחקתם.', 'אתם רוצים לראות לפני שמשלמים.'];
const misfits = ['אתם רוצים להופיע בסרטון בעצמכם.', 'חייבים לראות בו בדיוק את המקום שלכם.', 'אתם מחפשים מי שינהל לכם את הפרסום.'];

const questions = [
  ['העסק שלי משעמם. זה יעבוד?', 'מזרנים והובלות לא נשמעים כמו סרט. גללו למעלה ותראו מה יצא מהם. ככל שהעסק רגיל יותר, הטוויסט מפתיע יותר.'],
  ['זה AI?', 'כן. התמונות והקולות נוצרים ב־AI, והסיפור נכתב על העסק שלכם. בגלל זה אין יום צילום, וזאת גם הסיבה למחיר.'],
  ['זה יביא לי לקוחות?', 'לזה אף אחד לא יכול להתחייב, וגם אנחנו לא. אנחנו עושים סרטון שקשה לדלג עליו. אתם מחליטים איפה לפרסם אותו וכמה.'],
  ['ואם אין לי רעיון?', 'לא צריך. מספיק לספר מה אתם מוכרים, ומה הדבר הכי מוזר שלקוח עשה אצלכם.'],
  ['אפשר לשנות את התסריט?', 'כן, לפני שמאשרים. אחרי האישור מפיקים אותו כמו שהוא, וסיפור אחר הוא סרטון חדש.'],
  ['מה קורה אחרי התשלום?', 'נפתח לכם עמוד אישי. שם מצרפים לוגו, צופים בסרטון, מסמנים תיקונים ומורידים את הקובץ.'],
];

// The same questions where the answer is the same; Noa's film is hers, so three answers are not.
const answers = {'העסק שלי משעמם. זה יעבוד?':'מנעולן ומוסך לא נשמעים כמו פרסומת. גללו למעלה ותשמעו מה נועה עשתה מהם. ככל שהעסק רגיל יותר, ההפתעה גדולה יותר.',
  'זה AI?':'כן, וגם נועה. מאחוריה עומד בן אדם, והתסריט נכתב על העסק שלכם. בגלל זה אין יום צילום, וזאת גם הסיבה למחיר.',
  'ואם אין לי רעיון?':'לא צריך. מספיק לכתוב איך קוראים לעסק ומה אתם מוכרים. נועה כבר תשאל את השאר.'};
const herQuestions = questions.map(([q, a]) => [q, answers[q] || a]);
const herMisfits = [misfits[0], 'מפריע לכם שנועה היא דמות AI, עם בן אדם מאחוריה.', misfits[2]];

const bulbs = place => '<span class="bulbs b1 ' + place + '"></span><span class="bulbs b2 ' + place + '"></span>';

const making = base => `<section class="making">
<div class="in"><h2>אתם שולחים הודעה. חוזר סרט.</h2>
<div class="voice" role="img" aria-label="הודעה קולית לדוגמה, 9 שניות"><span class="tri"></span><span class="wave" aria-hidden="true">${[5,9,14,8,18,24,13,20,28,16,10,22,30,19,12,25,17,8,14,21,11,6,15,9,5].map(h => '<i style="height:' + h + 'px"></i>').join('')}</span><span>0:09</span></div>
<p class="said">״יש לי חנות מזרנים. הכי מוזר? אנשים נרדמים לי על התצוגה.״</p>
<p class="tag">דוגמה. את החנות המצאנו, כדי שתראו איך נראה תסריט לפני ששילמתם עליו.</p></div>
<ol class="scenes">${scenes.map(([img, see, hear], i) => '<li><img src="' + base + 'scene/' + img + '" alt="" loading="lazy" width="720" height="1273"><div><b>' + (i + 1) + '</b><p>' + see + '</p><p class="hear">' + hear + '</p></div></li>').join('')}</ol>
<div class="title-card"><p class="shop">מזרני שנ״צ</p><p>באים לנסות. נשארים לישון.</p></div>
</section>`;

// Noa's film is her words to the camera, so the sample is a script and not a row of pictures.
const herMaking = base => `<section class="making hers">
<div class="in"><h2>אתם שולחים שם של עסק. חוזר תסריט.</h2>
<div class="page"><img src="${base}show/noa-studio.webp" alt="נועה בסטודיו, מול המצלמה" loading="lazy" width="900" height="1000">
<div class="lines"><p>אמרתי לו שבא לי משהו חם במיטה.</p><p>הוא הביא קרואסון שקדים.</p><p>סוף סוף גבר שמקשיב.</p></div></div>
<p class="tag">דוגמה, למאפייה שהמצאנו. רוצים אותה נקייה? גם ככה נועה כותבת.</p></div>
</section>`;

// `base`, `site` and `extra` are for looking at the page away from the site.
// `offer` is scene, business or open (not known), see film-offer.js.
export function filmPage({name = '', offer = 'open', price = null, thief = video(process.env.NOA_FILM_VIDEO), pizza = video(process.env.NOA_EXAMPLE_FILM),
  gift = bonus, quotes = process.env.NOA_CRITICS === 'on', base = '/assets/noa/', site = '', extra = ''} = {}) {
  const hers = offer === 'business', {included, priceNote} = offers[offer];
  const shown = cleanName(name), wall = hers ? noaFilms : films({thief, pizza}), art = base + 'film/';
  // The legal pages open in a dress of their own for whoever comes from here: no way from them to the site and its prices.
  const legal = path => site + path + '?from=film&offer=' + (hers ? 'noa#noa' : 'scene#scene');
  const go = (more = '') => '<a class="go' + more + '" href="' + esc(backLink) + '">בחזרה לשיחה עם נועה</a>';
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<title>${shown ? esc(shown) + ', בתפקיד הראשי' : 'סרטון שאנשים עוצרים בשבילו'}</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#07100b">
<meta name="description" content="קודם תסריט בחינם, שנכתב רק על העסק שלכם. לא אהבתם? לא שילמתם.">
<link rel="preload" as="font" type="font/woff2" href="${art}karantina-700.woff2" crossorigin>
<link rel="stylesheet" href="${art}film.css">
</head>
<body>
${extra}
<main>
<header class="street">
<div class="shot">
<picture><source media="(min-width:900px)" srcset="${art}wide.webp" width="2048" height="1152"><img src="${art}hero.webp" alt="לילה. רחוב שלם עצר: אנשים, שליח על קטנוע, מלצר עם מגש, נהג מונית וכלב. כולם מסתכלים למעלה, על שלט קולנוע מואר עם שם העסק" width="1080" height="1920" fetchpriority="high"></picture>
${bulbs('street-b')}
<p class="marquee" id="sign"><span class="billing">בתפקיד הראשי</span>${sign(shown || 'העסק שלכם')}</p>
</div>
<div class="opening">
<h1>סרטון שאנשים עוצרים בשבילו.</h1>
<p class="lead">קודם תסריט, שנכתב רק עליכם. בחינם. אהבתם? הוא נהיה סרטון. לא אהבתם? לא שילמתם.</p>
${go()}
<p class="under">ממשיכים בדיוק מאיפה שעצרתם.</p>
</div>
</header>

<section class="numbers" aria-label="מה זה דורש מכם">
<p><b>0</b><span>דקות שלכם<br>מול מצלמה</span></p>
<p><b>0 ₪</b><span>עד שאהבתם<br>את התסריט</span></p>
<p><b>7</b><span>ימי עסקים לכל<br>היותר לסרטון</span></p>
</section>

<section class="reel">
<div class="in"><h2>${hers ? 'ארבעה עסקים. משפט אחד מנועה, ואי אפשר להמשיך לגלול.' : ['','','','שלושה','ארבעה','חמישה','שישה'][wall.length] + ' סרטים קצרים. אף אחד לא נגמר כמו שהתחיל.'}</h2>
<p class="lead">${hers ? 'הדגמות שפרונט יצרה. תלחצו, זה עם קול.' : 'ככה גורמים לאצבע לעצור. ' + (pizza ? 'פיצה בלה היא עסק אמיתי בנשר. השאר הדגמות שפרונט יצרה.' : 'אלה הדגמות שפרונט יצרה, בלי להזיז מצלמה אחת.')}</p></div>
<ol class="films" tabindex="0" aria-label="סרטים של פרונט, אפשר לגלול לצדדים">${wall.map(f => {
    const at = base + (f.dir || 'film/') + f.id, src = f.src === undefined ? at + '.mp4' : f.src;
    return '<li class="film' + (f.wide ? ' wide' : '') + '"><div class="frame">' + (src
      ? '<video muted loop playsinline preload="none" poster="' + at + '.webp" data-src="' + esc(src) + '" aria-label="' + esc(f.alt) + '"></video>' + (f.sound ? '<button type="button" class="sound" aria-pressed="false">להפעיל קול</button>' : '')
      : '<img src="' + at + '.webp" alt="' + esc(f.alt) + '" loading="lazy" width="540" height="955">') +
      (f.real ? '<span class="real">' + esc(f.real) + '</span>' : '') + '</div><p>' + esc(f.setup) + '<strong>' + esc(f.turn) + '</strong></p></li>';
  }).join('')}</ol>
</section>

<section class="gap"><p>יש לכם עסק טוב.</p><p>בטלפון הוא נראה כמו כולם.</p><p class="small">לוגו, מספר, ״מבצע לזמן מוגבל״. האצבע אפילו לא מאטה.</p></section>

${hers ? herMaking(base) : making(base)}

${!quotes ? '' : `<section class="critics"><div class="in"><h2>הביקורות. מהשטח, לא מהעיתון.</h2>
<div class="wall">${critics.map(([words, who, trade]) => '<figure><blockquote>' + words + '</blockquote><figcaption><b>' + who + '</b>, ' + trade + '</figcaption></figure>').join('')}</div>
<p class="tag">לקוחות של פרונט, מילה במילה. זה מה שקרה אצלם, לא הבטחה למה שיקרה אצלכם.</p></div></section>`}

<section class="booth"><div class="window"><img src="${art}booth.webp" alt="קופאי קולנוע עם כובע ושפם דוחף בחזרה ללקוח את השטרות, ומצביע על תסריט שמחכה על הדלפק" loading="lazy" width="1080" height="1350"><p class="gold">עד שאהבתם: 0 ₪</p></div>
<div class="in"><h2>הוא לא מוכן לקחת מכם כסף.</h2><p class="lead">קודם קוראים. כל תמונה, כל צליל, כל משפט. לא אהבתם? לא שילמתם, והתסריט נשאר אצלכם.</p>${go()}</div></section>

<section class="credits"><div class="in"><h2>וזה מה שמקבלים</h2>
<dl><div class="star"><dt>בתפקיד הראשי</dt><dd id="star">${esc(shown || 'העסק שלכם')}</dd></div>
${included.map(([a, b]) => '<div><dt>' + a + '</dt><dd>' + b + '</dd></div>').join('')}
${gift ? '<div class="gift"><dt>' + esc(gift.name) + '</dt><dd>' + esc(gift.what) + '</dd></div>' : ''}
${absent.map(([a, b]) => '<div class="none"><dt>' + a + '</dt><dd>' + b + '</dd></div>').join('')}</dl></div></section>

<section class="price"><div class="in"><div class="lightbox">
${price ? '<p class="sum">' + esc(price) + ' <small>₪</small></p><p class="final">' + priceNote + '</p>' : '<p class="same">המחיר שנועה כתבה לכם בשיחה.</p><p class="final">' + priceNote + '</p>'}
</div>
<p class="why"><b>למה זה לא עולה אלפים?</b> אין יום צילום, אין צוות ${hers ? 'ואין שחקנית שמחכה בסט' : 'ואין שחקנים'}. משלמים על הרעיון ועל ההפקה שלו.</p>
${go()}
<p class="fine">משלמים רק אחרי שאישרתם את התסריט. ברגע ששילמתם ההפקה מתחילה, ולכן משם אין ביטול ואין החזר בגלל שינוי דעה. בדיוק בגלל זה קוראים קודם. זכויותיכם לפי הדין נשמרות.</p></div></section>

<section class="fit"><div class="in"><div><h2>בואו, אם</h2><ul>${fits.map(x => '<li>' + x + '</li>').join('')}</ul></div>
<div class="no"><h2>אל תבואו, אם</h2><ul>${(hers ? herMisfits : misfits).map(x => '<li>' + x + '</li>').join('')}</ul></div></div></section>

<section class="ask"><div class="in"><h2>לפני שהאורות כבים</h2>${(hers ? herQuestions : questions).map(([q, a]) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>').join('')}</div></section>

<section class="last"><div class="shot"><img src="${art}ladder.webp" alt="לפנות בוקר, הרחוב ריק. עובד הקולנוע עומד על סולם מול השלט, מסתכל למצלמה ומחכה" loading="lazy" width="1080" height="1920">
${bulbs('ladder-b')}
<p class="marquee" id="sign2"${shown ? '' : ' hidden'}>${sign(shown || 'העסק שלכם', 9)}</p></div>
<div class="opening"><h2>השלט מוכן. חסר רק הסיפור.</h2><p class="lead">מה הדבר הכי מוזר שלקוח עשה אצלכם? ספרו לנועה. זאת כבר חצי מהתסריט.</p>${go()}</div></section>
</main>
<footer><span>FRONT, סרטונים לעסקים</span><a href="${legal('/terms')}">תנאים</a><a href="${legal('/privacy')}">פרטיות</a><a href="${legal('/accessibility')}">נגישות</a><a href="${esc(backLink)}">שאלה? לכתוב לנועה</a></footer>
<div class="bar" id="bar">${go(' slim')}</div>
<script src="${art}film.js" defer></script>
</body>
</html>`;
}
