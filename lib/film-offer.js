// What the page offers, in one place. The page has no price of its own: with none set here it says that the price is
// the one Noa wrote in the chat, which is true for every customer, whichever ad they came from.
// To change the offer, the price or the bonus, change this file (or the two settings) and nothing else.

// The line that takes the customer back into the chat they left. It continues the chat; it does not open one.
export const backLine = 'נועה, ראיתי את הדף. ממשיכים.';
export const backLink = 'https://wa.me/972559501280?text=' + encodeURIComponent(backLine);

export const filmPrice = () => /^\d{2,5}$/u.test(process.env.NOA_FILM_PRICE || '') ? process.env.NOA_FILM_PRICE : null;

// The address of a film's file, or nothing when the setting holds anything else.
export const video = value => /^(?:https:\/\/|\/assets\/)[\w./%-]+\.mp4$/u.test(value || '') ? value : null;

// The bonus has not been chosen. {name, what} puts it among the credits and beside the price.
export const bonus = null;

export const included = [
  ['תסריט שנכתב רק עליכם', 'בחינם. נשאר אצלכם.'],
  ['סרטון מוכן לפרסום', '30 עד 40 שניות'],
  ['שחקנים', 'אנחנו מביאים'],
  ['קולות ומוזיקה', 'בפנים'],
  ['עריכה וכתוביות', 'בפנים'],
  ['הלוגו שלכם בסוף', 'בפנים'],
  ['סבב תיקונים', 'אחד, מרוכז'],
  ['לרילס, לטיקטוק ולסטורי', 'קובץ לאורך'],
];
export const absent = [['יום צילום', 'לא היה'], ['מבוכה מול מצלמה', 'לא הייתה']];

// A name for the sign: letters, digits and the marks that names of businesses carry, and no more than fits on it.
export const cleanName = value => String(value || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} '"׳״&.,+־–-]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 32).trim();

// The name as the letters of a cinema sign: one line, or two when it is longer than `oneLine`, and as large as the sign allows.
export function sign(name, oneLine = 13) {
  const words = name.split(' ');
  let rows = [name];
  if (name.length > oneLine && words.length > 1) {
    const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    rows = cuts.sort((a, b) => Math.max(...a.map(r => r.length)) - Math.max(...b.map(r => r.length)))[0];
  }
  const longest = Math.max(...rows.map(row => row.length));
  let at = 0;
  const esc = c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c] || c;
  return '<span class="name" style="--w:' + longest + ';--rows:' + rows.length + '">' + rows.map(row => '<span class="row"' + (/[\u0590-\u05ff]/u.test(row) ? '' : ' dir="ltr"') + '>' +
    row.split(' ').map(word => '<span class="word"' + (/^[\p{Script=Latin}\d&'.+-]+$/u.test(word) ? ' dir="ltr"' : '') + '>' + [...word].map(c => '<i style="--i:' + at++ + '">' + esc(c) + '</i>').join('') + '</span>').join(' ') + '</span>').join('') + '</span>';
}
