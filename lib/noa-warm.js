import { cfg } from './config.js';
export { asksIfAI, isSimplePriceQuestion } from './noa-warm-core.js';

// Approval is independent of language-model output. The model cannot name a draft, approve it or create a link.
export function warmNoaEnabled() {
  return process.env.VERCEL_ENV === 'preview' || process.env.NOA_WARM_FLOW === 'true';
}
export function noaLaunchPaused() { return process.env.NOA_LAUNCH_PAUSED === 'true'; }
const normalize = text => text.trim().normalize('NFKC').replace(/[\u200e\u200f]/gu,'');
export function approvedDraftCode(text) {
  return normalize(text).match(/^מאשר(?:ת)? את התסריט\s+([A-Fa-f0-9]{10})[.!]?$/u)?.[1].toUpperCase() || null;
}
export const noaPriceText = Number(cfg.noa.amount) + ' ₪';
export const launchPriceText = noaPriceText + ' במקום ' + Number(cfg.noa.regularAmount) + ' ₪ לעשרת העסקים הראשונים';
export const offerText = launchPriceText + '. קוראים תסריט בחינם ומשלמים רק אם מאשרים להפיק.';
export const launchFullText = 'כל מקומות ההשקה תפוסים כרגע. אפשר לברר עם הסטודיו בכתב ולקבל תשובה לפני שמתחייבים.';
export const aiDisclosure = 'AI, וגם אני. הסטודיו מנהל את ההפקה.';
export const previewNote = 'זו טיוטה לתסריט, לא הזמנה.';
// Invisible separator (U+2063). In a draft message, the approved script is only the text before it.
export const scriptEnd = '\u2063';
// How a script looks to the customer: a line that says where it starts, every line of it in WhatsApp bold,
// and a line that says where it ends. What is produced and stored with the order is the script alone.
export const scriptOpen = '— התסריט —', scriptClose = '— סוף התסריט —';
const frameLine = line => line === scriptOpen || line === scriptClose;
export function dressScript(script) {
  const lines = bareScript(script).split('\n').map(line => /[\p{L}\p{N}]/u.test(line) ? '*' + line + '*' : line);
  return [scriptOpen, '', ...lines, '', scriptClose].join('\n');
}
// The script as it was written, from a message that may or may not have been dressed.
export function bareScript(text) {
  return String(text || '').split('\n').map(line => line.trim()).filter(line => !frameLine(line))
    .map(line => line.replace(/\*/gu, '').trim()).join('\n').trim();
}
export const noaIntroduction = 'היי, אני נועה מ־FRONT. אני כותבת ומגישה פרסומות קצרות. את התסריט לעסק שלך קוראים בחינם.';
export function isPlainYes(text) {
  return /^(כן|מאשר|מאשרת|עמד בציפיות)[.! ]*$/u.test(normalize(text));
}
// What counts as approving the script, from a whole short message and nothing longer.
// "explicit" names the approval itself (מאשר, מאשרת) and stands for the latest script wherever it comes in the chat.
// "yes" (כן, סגור, יאללה…) answers whatever was said last, so it approves only when the script was the last thing said.
// A word outside these lists, a question mark or a long message is not an approval: Noa answers it.
// The verb and what people write in its place: ״מאושר״, ״אישרתי״, ״אושר״, ״יש אישור״.
const approveWord = /^(?:מאשר(?:ת|ים)?|מאושרת?|אישרתי|אישרנו|אושר|אישור|approved?)$/u;
const goPhrases = ['עמד בציפיות','לכי על זה','לך על זה','הולכים על זה','נלך על זה','אפשר להתקדם','מקובל עליי','מקובל עלי','בואי נתקדם','בוא נתקדם'];
const goWords = new Set(['כן','סגור','סגרנו','יאללה','קדימה','מתקדמים','מקובל','מסכים','מסכימה','מתאים','נתקדם','תתקדמי']);
const fillers = new Set(['אהבתי','מעולה','מושלם','מצוין','מצויין','נהדר','סבבה','אחלה','וואלה','תודה','רבה','נועה','טוב','אוקיי','אוקי','יפה',
  'בטח','ברור','לגמרי','ממש','אני','את','התסריט','אותו','זה','חזק','אש','ok','okay','לי','מצידי','מבחינתי','אחי','גבר','נשמה','בהחלט','הטקסט',
  'הסרטון','הכל','הכול','יש']);
// NOA_CLEAR_YES: a yes in another language, or a thumbs up alone, answers the script the way ״כן״ does.
// Still only a "yes": it approves right after the script and nowhere else. Anything but "true" keeps today's rule.
export const clearYesEnabled = () => process.env.NOA_CLEAR_YES === 'true';
const otherYes = /^(?:oui|d['’]accord|yes|yep|yeah|да|согласен|согласна|نعم|موافق|موافقة)(?: (?:merci|thanks|thank you|спасибо|شكرا))?$/u;
const thumbsUp = /^(?:(?:👍|👌|✅)[\u{1F3FB}-\u{1F3FF}\ufe0f]* *)+$/u;
export function approvalKind(text) {
  const plain = normalize(String(text || '')).toLowerCase();
  if (!plain || plain.length > 60 || /[?？]/u.test(plain)) return null;
  if (clearYesEnabled() && (thumbsUp.test(plain) || otherYes.test(plain.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\ufe0f.!,،]+/gu,' ').replace(/ +/gu,' ').trim()))) return 'yes';
  let rest = ' ' + plain.replace(/\p{Extended_Pictographic}|\ufe0f|\u200d/gu,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim() + ' ';
  let go = false, explicit = false;
  for (const phrase of goPhrases) while (rest.includes(' ' + phrase + ' ')) { rest = rest.replace(' ' + phrase + ' ', ' '); go = true; }
  const words = rest.trim().split(' ').filter(Boolean);
  if (words.length > 6) return null;
  for (const word of words) {
    if (approveWord.test(word)) explicit = true;
    else if (goWords.has(word)) go = true;
    else if (!fillers.has(word)) return null;
  }
  return explicit ? 'explicit' : go ? 'yes' : null;
}
export function approvalHelp(code, question = 'מה העסק שלך מוכר?') {
  return code
    ? 'כדי להתקדם מאשרים את התסריט האחרון: כותבים לי ״מאשר״, והקישור לתשלום מגיע מיד.'
    : ['אפשר להתקדם. קודם קוראים את התסריט בחינם, ורק אחרי אישור שלו מקבלים קישור לתשלום.',question].filter(Boolean).join(' ');
}
export function isUnconditionalCheckoutRequest(text) {
  const message = normalize(text);
  if (/(?:^|\s)(?:לא|אולי|אם|לפני|אבל|חושש|עדיין|כמה|האם|אחרי|למה|מחר)(?:\s|[,?!]|$)|הנחה|יקר|שילמתי|בלי לשלם|לאשראי|חייב לשלם/u.test(message)) return false;
  if (/(?:^|[ ,.!])(?:(?:אני רוצה|אנחנו רוצים|באתי|מוכ[נן]ה?) (?:כבר )?לשלם|(?:אני רוצה|אנחנו רוצים) להזמין את הסרטון|(?:תני|שלחי|תשלחי|אפשר לקבל) (?:לי )?(?:את ה)?(?:קישור|לינק) לתשלום|איך (?:אני )?משל[מם]ת?)(?:$|[ ,.!?])/u.test(message)) return true;
  return /^(?:(?:אהבתי|סבבה|מעולה)[,!. ]+)?(?:אז |נועה[, ]+)?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמים|משלמת|משלם|לשלם)|איפה (?:משלמים|לשלם)|(?:אני רוצה|אנחנו רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה)|קישור לתשלום)[.?! ]*$/u.test(normalize(text));
}
export function isNoContact(text) {
  return isOptOut(text) || /^(?:(?:לא|אין לי) תודה|לא מעוניי(?:ן|נת)(?: כרגע)?)[.! ]*$/iu.test(normalize(text));
}
export function isOptOut(text) {
  const body = normalize(text).replace(/^(?:נועה[ ,]+|בבקשה[ ,]+)/u,'');
  return /^(?:توقف|احذف رقمي|بلاش تبعثي(?:لي)?|لا ترسلي لي رسائل)[.! ]*$/u.test(body) || /^(?:STOP|UNSUBSCRIBE|הסר(?:ה|י)?(?: אותי(?: מהרשימה)?| מהרשימה)?|תסיר(?:י|ו)? אותי(?: מהרשימה)?|תפסיק(?:י|ו)?(?: לשלוח(?: לי)?(?: הודעות)?)?|אל תשלח(?:י|ו)? לי(?: יותר)? הודעות|אל תפנ(?:י|ו) אליי)(?: בבקשה)?[.! ]*$/iu.test(body);
}
export function handoffReason(text) {
  const body = normalize(text);
  if (/(?:חיוב כפול|נ[קכ]לטו שני חיובים|חויבתי פעמיים|שילמתי פעמיים|תקלה בתשלום|בעיה בתשלום|התשלום נכשל|תלונה|מבקש(?:ת)? (?:לבטל|החזר)|(?:רוצה|צריך|צריכה|אפשר לקבל) החזר|החזיר(?:י|ו) לי את הכסף)/u.test(body)) return 'payment_or_complaint';
  if (/(?:נציג(?:ה)? אנושי(?:ת)?|(?:לדבר|להתכתב) עם (?:בן אדם|אדם|נציג(?:ה)?|אלון|ה?סטודיו)|(?:תעביר(?:י|ו)|חבר(?:י|ו)) אותי ל(?:אלון|סטודיו|נציג(?:ה)?|אדם|בן אדם)|^(?:אלון|נציג(?:ה)?|בן אדם|אדם אמיתי)[?!. ]*$)/u.test(body)) return 'requested_human';
  return null;
}
