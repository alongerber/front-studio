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
export const launchFullText = 'כל מקומות ההשקה תפוסים כרגע. אפשר לברר עם אלון בכתב ולקבל תשובה לפני שמתחייבים.';
export const aiDisclosure = 'AI, וגם אני. אלון מנהל את ההפקה.';
export const previewNote = 'זו טיוטה לתסריט, לא הזמנה.';
export const noaIntroduction = 'היי, אני נועה מ־FRONT. אני כותבת ומגישה פרסומות קצרות. את התסריט לעסק שלך קוראים בחינם.';
export function isPlainYes(text) {
  return /^(כן|מאשר|מאשרת|עמד בציפיות)[.! ]*$/u.test(normalize(text));
}
export function approvalHelp(code) {
  return code
    ? 'אפשר לאשר את התסריט האחרון בהודעה ״מאשר את התסריט ' + code + '״. הקישור לתשלום יגיע מיד אחר כך.'
    : 'קודם תקבל את התסריט של העסק בחינם. ברגע שתאשר אותו, אשלח את הקישור לתשלום.';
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
