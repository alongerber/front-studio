import { cfg } from './config.js';
import { isCompliment } from './noa-warm-core.js';

// Approval is independent of language-model output. The model cannot name a draft, approve it or create a link.
export function warmNoaEnabled() {
  return process.env.VERCEL_ENV === 'preview' || process.env.NOA_WARM_FLOW === 'true';
}
export function noaLaunchPaused() { return process.env.NOA_LAUNCH_PAUSED === 'true'; }
const normalize = text => text.trim().normalize('NFKC').replace(/[\u200e\u200f]/gu,'');
export function approvedDraftCode(text) {
  return normalize(text).match(/^מאשר(?:ת)? את התסריט\s+([A-Fa-f0-9]{10})[.!]?$/u)?.[1].toUpperCase() || null;
}
export function isSimplePriceQuestion(text) {
  const message = normalize(text);
  const parts = message.match(/^([^,.!]+)[,.!]\s*(.+)$/u);
  const question = parts && isCompliment(parts[1]) ? parts[2] : message;
  return /^(?:היי(?: נועה)?[, ]+)?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר|מחיר)[?!. ]*$/u.test(question);
}
export const noaPriceText = Number(cfg.noa.amount) + ' ₪';
export const offerText = noaPriceText + ' לסרטון ערוך של כ־40 שניות, כולל סבב תיקונים אחד. התסריט בחינם. עוברים לתשלום רק אחרי שאישרת אותו.';
export const aiDisclosure = 'AI, וגם אני. אלון מנהל את ההפקה.';
export const previewNote = 'זו טיוטה לתסריט, לא הזמנה.';
export function draftMessage(script, code) {
  return script + '\n\n' + previewNote + ' כן? כותבים כן, או: מאשר את התסריט ' + code + '\nרוצה שינוי? אפשר לכתוב מה צורם.';
}
export function isPlainYes(text) {
  return /^(כן|מאשר|מאשרת|עמד בציפיות)[.! ]*$/u.test(normalize(text));
}
export function approvalHelp(code) {
  return code
    ? 'עוד לא אישרנו את הטיוטה הזאת. אם רוצים להפיק אותה ב־590 ₪, כתבו כן, או: מאשר את התסריט ' + code
    : 'לתשלום מגיעים רק אחרי שהטיוטה לעסק שלך נשלחה ואישרת אותה. מה העסק מוכר?';
}
export function isUnconditionalCheckoutRequest(text) {
  return /^(?:(?:אהבתי|סבבה|מעולה)[,!. ]+)?(?:אז |נועה[, ]+)?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמים|משלמת|משלם|לשלם)|איפה (?:משלמים|לשלם)|(?:אני רוצה|אנחנו רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה)|קישור לתשלום)[.?! ]*$/u.test(normalize(text));
}
export function isNoContact(text) {
  return isOptOut(text) || /^(?:(?:לא|אין לי) תודה|לא מעוניי(?:ן|נת)(?: כרגע)?)[.! ]*$/iu.test(normalize(text));
}
export function isOptOut(text) {
  const body = normalize(text).replace(/^(?:נועה[ ,]+|בבקשה[ ,]+)/u,'');
  return /^(?:STOP|UNSUBSCRIBE|הסר(?:ה|י)?(?: אותי(?: מהרשימה)?| מהרשימה)?|תסיר(?:י|ו)? אותי(?: מהרשימה)?|תפסיק(?:י|ו)?(?: לשלוח(?: לי)?(?: הודעות)?)?|אל תשלח(?:י|ו)? לי(?: יותר)? הודעות|אל תפנ(?:י|ו) אליי)(?: בבקשה)?[.! ]*$/iu.test(body);
}
export function handoffReason(text) {
  const body = normalize(text);
  if (/(?:חיוב כפול|נ[קכ]לטו שני חיובים|חויבתי פעמיים|שילמתי פעמיים|תקלה בתשלום|בעיה בתשלום|התשלום נכשל|תלונה|מבקש(?:ת)? (?:לבטל|החזר)|(?:רוצה|צריך|צריכה|אפשר לקבל) החזר|החזיר(?:י|ו) לי את הכסף)/u.test(body)) return 'payment_or_complaint';
  if (/(?:נציג(?:ה)? אנושי(?:ת)?|(?:לדבר|להתכתב) עם (?:בן אדם|אדם|נציג(?:ה)?|אלון)|(?:תעביר(?:י|ו)|חבר(?:י|ו)) אותי ל(?:אלון|נציג(?:ה)?|אדם|בן אדם)|^(?:אלון|נציג(?:ה)?|בן אדם|אדם אמיתי)[?!. ]*$)/u.test(body)) return 'requested_human';
  return null;
}
export function asksIfAI(text) {
  return /^(?:נועה[, ]+)?(?:את (?:AI|בוט|אמיתית|סוכנת (?:AI|דיגיטלית)|בינה מלאכותית)|זה (?:הכל )?(?:AI|בינה מלאכותית)|האם את (?:AI|אמיתית|בוט))[?!. ]*$/iu.test(normalize(text));
}
