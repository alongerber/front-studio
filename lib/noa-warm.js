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
export function approvalHelp(code, question = 'מה העסק שלך מוכר?') {
  return code
    ? 'אפשר לאשר את התסריט האחרון בהודעה ״מאשר את התסריט ' + code + '״. הקישור לתשלום יגיע מיד אחר כך.'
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
