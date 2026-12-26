// The page Noa sends to a customer who asks for a site or for something to read, and only then, whichever ad they came
// from; and the film she sends as an example. How the page looks is in film-page.js, what it offers is in film-offer.js.
import { createHmac } from 'node:crypto';
import { cfg } from './config.js';
import { noaEntry, thiefEnabled } from './noa-channel.js';
import { businessNamed } from './noa-research.js';
import { backLine, cleanName, video } from './film-offer.js';

export const filmPageEnabled = () => process.env.NOA_FILM_PAGE === 'on';
export const filmPageUrl = () => cfg.siteUrl + '/film';
// Her link opens the page with the customer's business up in lights. The name travels as a short code, because a
// Hebrew name spelled out in an address is unreadable in a chat.
export const nameCode = name => Buffer.from(cleanName(name)).toString('base64url');
export const codeName = code => /^[\w-]{2,120}$/u.test(code || '') ? cleanName(Buffer.from(code, 'base64url').toString('utf8')) : '';
// Which of the two offers this customer has and at what price, signed: whoever edits it, or drops it, sees no price.
const mark = body => {
  const secret = process.env.WA_ELEVENLABS_REPLY_SECRET;
  return secret ? createHmac('sha256', secret).update('film-page-v1:' + cfg.environment + ':' + body).digest('hex').slice(0, 12) : null;
};
export function offerCode(offer, price) {
  const body = (offer === 'scene' ? 's' : 'b') + Number(offer === 'scene' ? price ?? cfg.scene.amount : cfg.noa.amount), seal = mark(body);
  return seal && body + '-' + seal;
}
export function codeOffer(code) {
  const [, body, kind, price, seal] = /^((s|b)(\d{2,5}))-([0-9a-f]{12})$/u.exec(code || '') || [];
  return seal && seal === mark(body) ? {offer:kind === 's' ? 'scene' : 'business', price} : {offer:'open', price:null};
}
// The address in her words becomes this customer's own: their name on the sign, their offer and their price.
export function ownPage(text, {named = '', offer = 'business', price = null} = {}) {
  const query = [cleanName(named) && 'n=' + nameCode(named), offerCode(offer, price) && 'o=' + offerCode(offer, price)].filter(Boolean).join('&');
  return query ? text.replaceAll(filmPageUrl(), filmPageUrl() + '?' + query) : text;
}
export const plainFilmUrl = url => /^\?(?:n|o)=/u.test(url.slice(filmPageUrl().length)) && url.startsWith(filmPageUrl()) ? filmPageUrl() : url;
// The name as the customer wrote it after the opening line of an ad or of the site, from the messages as they arrived.
// Anything else, a question included, opens the page without a name.
export function writtenName(bodies) {
  for (const body of bodies) {
    const entry = noaEntry(body), named = entry && businessNamed(body, entry.prefix), name = cleanName(named);
    if (name && !/^(?:מה|כמה|איך|למה|היי|שלום|אני|יש|רוצה)(?= |$)/u.test(name) && named.length <= 28 && name.split(' ').length <= 4) return name;
  }
  return '';
}
export const cameBack = history => String(history.filter(turn => turn.role === 'user').at(-1)?.content || '').includes(backLine);
const returned = 'הלקוח חזר עכשיו מהדף, והשורה ״' + backLine + '״ נכתבה בשבילו. את ממשיכה מהמקום המדויק שבו השיחה עצרה: בלי לפתוח מחדש, בלי להציג את עצמך, בלי לשאול מה חשב על הדף ובלי לחזור על מה שכתוב בו. יש תסריט שמחכה לאישור? לשם. חסר לך משהו כדי לכתוב? שאלי רק אותו. השיחה רק מתחילה? שאלי על העסק.';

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
export function filmStatus(history, {scene = true} = {}) {
  const lines = [];
  if (filmPageEnabled() && cameBack(history)) lines.push(returned);
  if (!scene) return lines.map(line => '\n• ' + line).join('');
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
