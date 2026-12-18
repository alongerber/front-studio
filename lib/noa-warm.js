// Approval is independent of language-model output. The model cannot name a draft, approve it or create a link.
export function warmNoaEnabled() {
  return process.env.VERCEL_ENV === 'preview' || process.env.NOA_WARM_FLOW === 'true';
}
const normalize = text => text.trim().normalize('NFKC').replace(/[\u200e\u200f]/gu,'');
export function approvedDraftCode(text) {
  return normalize(text).match(/^מאשר(?:ת)? את התסריט\s+([A-Fa-f0-9]{10})[.!]?$/u)?.[1].toUpperCase() || null;
}
export function isSimplePriceQuestion(text) {
  return /^(?:היי(?: נועה)?[, ]+)?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר|מחיר)[?!. ]*$/u.test(normalize(text));
}
export const offerText = '590 ₪ לסרטון ערוך של כ־40 שניות. התסריט בחינם, ורק אם אישרת אותו ומחליטים להפיק עוברים לתשלום.';
export const previewNote = 'זו טיוטה לתסריט, לא הזמנה.';
export function draftMessage(script, code) {
  return script + '\n\n' + previewNote + ' כדי להפיק אותה ב־590 ₪, כותבים: מאשר את התסריט ' + code + '\nרוצה שינוי? אפשר לכתוב מה צורם.';
}
export function approvalHelp(code) {
  return code
    ? 'עוד לא אישרנו את הטיוטה הזאת. אם רוצים להפיק אותה ב־590 ₪, כתבו: מאשר את התסריט ' + code
    : 'לתשלום מגיעים רק אחרי שהטיוטה לעסק שלך נשלחה ואישרת אותה. מה העסק מוכר?';
}
export function isUnconditionalCheckoutRequest(text) {
  return /^(?:(?:אז |נועה[, ]+)?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמים|משלמת|משלם|לשלם)|איפה (?:משלמים|לשלם)|(?:אני רוצה|אנחנו רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה)|קישור לתשלום)(?:[.?! ]*)?)$/u.test(normalize(text));
}
export function isNoContact(text) {
  return /^(?:(?:לא|אין לי) תודה|לא מעוניי(?:ן|נת)(?: כרגע)?|תפסיק(?:י|ו)?(?: לשלוח)?|הסר(?:ה|י)?|STOP)[.! ]*$/iu.test(normalize(text));
}
