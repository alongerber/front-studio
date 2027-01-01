// Noa's page brain: one instruction page and one model run the conversation.
// Code keeps the business limits. The model never approves a script, never creates a
// payment link and never confirms a payment; a narrow facts-only check guards what it wrote.
import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { noaPage } from './noa-page-text.js';
import { roastPage, roastPrice } from './noa-roast-text.js';
import { currentConversation } from './noa-warm-core.js';
import { arabicConversation, salesAudit } from './noa-sales-review.js';
import { scriptEnd, dressScript, bareScript } from './noa-warm.js';
import { scenePage } from './noa-scene-text.js';
import { exampleFilm, filmIssues, filmPageEnabled, filmPageUrl, filmStatus, plainFilmUrl, ownPage } from './noa-film-page.js';
import { addressIssues, addressLine, customerIs, packScene, parseScene, sceneDue, sceneFormat, sceneIssues, scenePrice } from './noa-scene.js';
import { sha256 } from './util.js';
import { closeEnabled, closePage, closeQuestions, closeScene } from './noa-close.js';
import { framesEnabled } from './noa-frames.js';
import { cardEnabled, scriptBeats, scriptParts } from './noa-card.js';
import { researchMark } from './noa-research.js';

export const pageNoaEnabled = () => process.env.NOA_BRAIN === 'page';
const primaryModel = () => process.env.NOA_PAGE_MODEL || 'anthropic/claude-opus-5.6';
const backupModel = () => process.env.NOA_PAGE_BACKUP_MODEL || 'anthropic/claude-sonnet-5.6';
// The turn that stands for a customer who has not answered. The status note explains it to the model.
const silence = '(שתיקה)';
// What a person from the studio wrote to the customer by hand, from the phone, reaches Noa with this mark in front.
// The customer never saw the mark, and she never writes it.
export const ownerMark = '[נכתב ידנית מהסטודיו] ';
// The turn that stands for the owner giving the chat back to her. Like the silence, the status note explains it.
const handedBack = '(הסטודיו החזיר אלייך את השיחה)';

// Noa opens owner_note with these words when a lead is worth a proposal the studio prepares for it. The alert
// for such a lead is headed by leadSubject and carries the conversation, so the proposal can be prepared from it.
export const leadMark = 'ליד רציני', leadSubject = 'ליד רציני להצעת תסריטים';
export const isLeadNote = note => typeof note === 'string' && note.trim().startsWith(leadMark);
export const leadNoteText = note => String(note || '').trim().slice(leadMark.length).replace(/^[\s:־–-]+/u, '').trim();

// The page about the offer, for a customer who asks for a site. The marker tells the page they came from a chat.
export const siteLink = () => filmPageEnabled() ? filmPageUrl() : cfg.siteUrl + '/noa?from=chat';
// Her terms link opens the terms page on her offer alone, and its links lead back to her page and this chat.
const termsPath = '/terms?from=chat';
// The page names the production site for terms and contact, whatever host serves this deployment.
const fixedUrls = ['https://front-studio.vercel.app' + termsPath, 'https://front-studio.vercel.app/?help=contact'];
// No link to work samples for now: the samples sit on the home page, beside another offer and another price.
// A customer of the scene is never sent to the site, where other films stand at other prices: only the page of the offer.
const allowedUrls = (offer = 'business') => offer === 'scene' ? (filmPageEnabled() ? [filmPageUrl()] : []) : [...fixedUrls, siteLink(), cfg.siteUrl + termsPath, cfg.siteUrl + '/?help=contact'];
// What changes between the offers whose words are free text: the prices she may name and the length of what is approved.
// A scene is checked by its own rules.
const offers = {
  business: {prices:['590', '990'], words:[45, 150], length:'כתבי תסריט מלא של 70 עד 100 מילים'},
  roast: {prices:[roastPrice], words:[30, 110], length:'כתבי טעימה של 45 עד 85 מילים', shared:Number(roastPrice)},
};
export const pageText = (offer = 'business', price = null) => offer === 'scene' ? scenePage(scenePrice(price), {site:filmPageEnabled(), example:!!exampleFilm()})
  : (offer === 'roast' ? roastPage : closeEnabled() ? closePage(noaPage) : noaPage).replaceAll('{{SITE}}', siteLink());

const pageFormat = (pictures = false) => ({type:'json_schema',json_schema:{name:'noa_page_reply',strict:true,schema:{
  type:'object',additionalProperties:false,
  properties:{script:{type:'string'},screen:{type:'array',items:{type:'string'}},message:{type:'string'},name:{type:'string'},business:{type:'string'},
    call_to_action:{type:'string'},owner_note:{type:'string'},lookup:{type:'string'},...(pictures ? {look:{type:'array',items:{type:'string'}}} : {})},
  required:['script','screen','message','name','business','call_to_action','owner_note','lookup',...(pictures ? ['look'] : [])],
}}});
// With pictures, a script comes with what is seen behind her in each quarter of it. The customer never reads these.
const lookNote = '\n• כשאת מגישה תסריט, מלאי גם look: ארבעה תיאורים קצרים, אחד לכל רבע של התסריט לפי הסדר. ' +
  'בכל אחד: איפה את עומדת בתוך העסק שלו ומה קורה מאחורייך ברגע הזה, עם פרט אחד אמיתי של עסק כזה ולקוח אחד שמגיב. מקום אחר וזווית אחרת בכל תיאור, צנוע ובלי טקסט בתמונה. בכל הודעה אחרת: look רשימה ריקה.';

const checkoutLink = /https?:\/\/\S*\/noa-order#w=\S+/gu;
const anyUrl = /https?:\/\/[^\s<>"״”]+/gu;
const trimUrl = url => url.replace(/[.,!?;:)\]]+$/u, '');
const compact = text => text.replace(/\s+/gu, ' ').trim();

// What the model reads of the chat: this conversation only, with every address it must not repeat removed.
export function pageTurns(history) {
  const allowed = allowedUrls();
  const turns = [];
  for (const {role, content} of currentConversation(history).slice(-40)) {
    // Her own earlier script is read back plain: the frame and the bold are for the customer's eyes only.
    const whole = String(content || ''), cut = role === 'assistant' ? whole.indexOf(scriptEnd) : -1;
    const text = (cut < 0 ? whole : bareScript(whole.slice(0, cut)) + '\n\n' + whole.slice(cut)).replaceAll(scriptEnd, '')
      .replace(checkoutLink, '[קישור התשלום שהמערכת שלחה]')
      .replace(anyUrl, url => allowed.includes(plainFilmUrl(trimUrl(url))) ? plainFilmUrl(url) : '[קישור]')
      .slice(0, role === 'assistant' ? 2500 : 2000).trim();
    if (!text) continue;
    const last = turns.at(-1);
    if (last?.role === role) last.content += '\n' + text;
    else turns.push({role, content: text});
  }
  if (turns[0]?.role === 'assistant') turns.unshift({role:'user', content:'(הלקוח פתח את השיחה)'});
  return turns;
}

// The conversation as the owner reads it in a lead alert: who wrote what, in order. The customer's own links stay,
// because the proposal is built on them; the payment link is personal to the customer and is left out.
export function leadTranscript(history, reply = '') {
  const lines = [];
  for (const {role, content} of [...currentConversation(history), ...(reply ? [{role:'assistant', content:reply}] : [])]) {
    const whole = String(content || ''), cut = role === 'assistant' ? whole.indexOf(scriptEnd) : -1;
    const byHand = role === 'assistant' && whole.includes(ownerMark);
    const text = (cut < 0 ? whole : 'תסריט:\n' + bareScript(whole.slice(0, cut)) + '\n' + whole.slice(cut)).replaceAll(scriptEnd, '')
      .replaceAll(ownerMark, '').replace(checkoutLink, '[קישור תשלום]').replace(/\n{2,}/gu, '\n').trim().slice(0, 2000);
    if (text) lines.push((role === 'user' ? 'לקוח: ' : byHand ? 'הסטודיו: ' : 'נועה: ') + text);
  }
  // The end of a conversation says more than its beginning: a long one loses its first turns.
  let cutShort = false;
  while (lines.length > 2 && lines.join('\n').length > 6500) { lines.shift(); cutShort = true; }
  return (cutShort ? '[תחילת השיחה קוצרה]\n' : '') + lines.join('\n');
}

// A roast is paid for only after she asked for the approval, because she asks once she knows the party is far enough away.
// Whatever the customer writes before that ("great, I approve") reaches her as an ordinary message.
export function approvalOpen(history, offer = 'business') {
  if (offer !== 'roast') return true;
  const sent = currentConversation(history).filter(t => t.role === 'assistant').map(t => String(t.content || ''));
  const taste = sent.findLastIndex(text => text.includes(scriptEnd));
  return taste >= 0 && sent.slice(taste).some(text => /[״"”“]מאשרת?[״"”“]/u.test(text.slice(text.lastIndexOf(scriptEnd) + 1)));
}

// Left to herself she writes every script in one shape and closes every script message with one sentence. So each
// conversation is dealt a shape for its script and a way to open the message after it: two customers rarely get
// the same, and a customer who gets a second script does not read the same closing twice.
export const scriptShapes = [
  ['שאלה ותשובה', 'את פותחת בשאלה לצופה, עונה עליה בעצמך, ומגלה שדיברת על העסק. רק בצורה הזאת מותר ״אני מכירה מקום ש...״ או ״אני מדברת על..., כן?״, ורק אחד מהם'],
  ['וידוי', 'את פותחת במשפט חיווי שבו את מתוודה על חולשה שלך, בלי שאלה בשורה הראשונה. העסק הוא מה שאת לא עומדת בפניו'],
  ['הוראות', 'כל התסריט בלשון ציווי: כמה פקודות קצרות לצופה, אחת אחרי השנייה, והעסק הוא הפקודה האחרונה'],
  ['סצנה', 'רגע אחד מהחיים של הצופה, מסופר בזמן הווה כמו סצנה בסרט, עם יום או שעה בשורה הראשונה. בלי שאלה עד השורה האחרונה'],
  ['אזהרה', 'את מזהירה למי לא כדאי לבוא לעסק הזה: ״אל תבוא אם...״ כמה פעמים, וכל אזהרה היא בעצם סיבה לבוא'],
  ['שני סוגים', 'יש שני סוגים של אנשים במצב שהצופה מכיר. את מתארת את שניהם, והצופה מבין לבד איזה מהם הוא רוצה להיות'],
  ['הודעה קולית', 'את מדברת כאילו את משאירה לצופה הודעה קולית: פתיחה של ״היי, זאת נועה״, טון אישי, וסיום כמו סוף של הודעה'],
  ['מה שלא אגיד', 'את מונה מה את לא מתכוונת להגיד לו על העסק, ואז אומרת את הדבר האחד שכן']
];
export const scriptClosings = [
  ['השורה האהובה', 'אמרי בכמה מילים איזו שורה בתסריט הכי אהובה עלייך, ואז בקשי את האישור'],
  ['הצופה', 'משפט אחד על מה שהלקוח שלו עושה כשהוא פוגש את זה בין שני סרטונים, ואז בקשת האישור'],
  ['ישר לעניין', 'בלי הקדמה: בקשת האישור בלבד, קצרה ובטוחה'],
  ['מה קורה עכשיו', 'משפט אחד על מה שקורה ברגע שהוא מאשר, לפי סעיף 2, ואז בקשת האישור'],
  ['עמד בציפיות', '״עמד בציפיות?״ ואחריה בקשת האישור']
];
const dealt = (list, seed) => list[parseInt(sha256(seed).slice(0, 8), 16) % list.length];
export function scriptPlan(history) {
  const turns = currentConversation(history);
  const firstScript = turns.findIndex(t => t.role === 'assistant' && String(t.content || '').includes(scriptEnd));
  const before = (firstScript < 0 ? turns : turns.slice(0, firstScript)).filter(t => t.role === 'user')
    .map(t => String(t.content || '').split('\n')[0]).join('|');
  const sent = turns.filter(t => t.role === 'assistant' && String(t.content || '').includes(scriptEnd)).length;
  return {sent, shape:dealt(scriptShapes, 'shape:' + before + ':' + sent), closing:dealt(closeEnabled() ? closeQuestions : scriptClosings, 'closing:' + before + ':' + sent)};
}

export function pageStatus(history, {draftCode = null, nudge = false, takeover = false, scene = false, nextDay = false, offer = scene ? 'scene' : 'business'} = {}) {
  // The shapes are for a business script she speaks to the camera; the thief film's scene and a roast follow their own rules.
  const plan = offer === 'business' ? scriptPlan(history) : null;
  const linkSent = currentConversation(history).some(t => t.role === 'assistant' && /\/noa-order#w=/u.test(t.content));
  const draft = !draftCode ? 'עוד לא נשלח, ולכן אין עדיין מה לאשר.'
    : !approvalOpen(history, offer) ? 'הטעימה נשלחה, ועוד לא ביקשת אישור. עד שתבקשי, המערכת לא שולחת קישור גם למי שכתב ״מאשר״. ' +
      'אם הוא כבר אישר: כשהתאריך ידוע ומתאים את מבקשת שיכתוב ״מאשר״, כשהוא לא ידוע את שואלת מתי המסיבה, וכשהוא קרוב מדי את אומרת שקודם בודקים ורק אחר כך משלמים.'
    // Any reply she writes now comes between the script and the approval, so only the full line still works.
    : 'נשלח, והוא התסריט שעומד לאישור. מי שרוצה לאשר כותב ״מאשר״ (לקוחה: ״מאשרת״), בכל שלב בשיחה, והמערכת שולחת מיד מחיר וקישור. ' +
      '״כן״ לבד נחשב אישור רק מיד אחרי תסריט. קוד הטיוטה ' + draftCode + ' נשאר בתוקף למי שכבר קיבל אותו, ואת לא מבקשת אותו.';
  // The date keeps seasonal lines honest: she should not promise "before December" on the 24th.
  const today = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', weekday:'long', day:'numeric', month:'long', year:'numeric'}).format(new Date());
  // The owner answered this customer by hand and then handed the chat back: she continues it, she does not restart it.
  const byHand = currentConversation(history).some(t => t.role === 'assistant' && String(t.content || '').includes(ownerMark));
  return 'מצב השיחה כרגע, מהמערכת:\n• היום: ' + today + '\n• תסריט לאישור: ' + draft +
    '\n• קישור תשלום: ' + (linkSent ? 'כבר נשלח בשיחה הזאת.' : 'עוד לא נשלח.') +
    (plan ? '\n• ' + (plan.sent ? 'תיקון של התסריט שנשלח שומר על הצורה שלו. אם הלקוח ביקש כיוון אחר לגמרי, הצורה של התסריט החדש: '
      : 'צורת התסריט בשיחה הזאת: ') + '״' + plan.shape[0] + '״. ' + plan.shape[1] + '.' +
    '\n• ההודעה שאחרי התסריט הפעם, ״' + plan.closing[0] + '״: ' + plan.closing[1] + '.' : '') +
    (byHand ? '\n• מישהו מהסטודיו כתב ללקוח ידנית בזמן שלא ענית, והשיחה חזרה אלייך. ההודעות שלו מסומנות ״' + ownerMark.trim() +
      '״, והלקוח ראה אותן בלי הסימון. את ממשיכה מהמקום שבו השיחה נמצאת עכשיו ומובילה אותה הלאה, לתסריט ולאישור, בלי לשאול שוב מה שכבר נענה שם. ' +
      'מה שנכתב שם ולא מתיישב עם סעיף 2 (מחיר אחר, תנאי אחר, בלבול) את מיישרת במשפט ענייני אחד, בלי להאשים ובלי להתנצל באריכות: מה שקובע הוא סעיף 2. ' +
      'שיחת טלפון או פגישה שהובטחה שם את לא מבטלת: כתבי שבינתיים את ממשיכה איתו כאן, ומלאי את owner_note. את הסימון עצמו את לא כותבת.' : '') +
    (takeover ? '\n• הסטודיו החזיר אלייך את השיחה ברגע זה, והלקוח עוד לא כתב מאז. ההודעה האחרונה בשיחה, ״' + handedBack +
      '״, היא סימון של המערכת ולא משהו שהלקוח כתב. כתבי עכשיו הודעה אחת, בלי לחכות לו: ' +
      (byHand ? 'פתחי בשתי מילים שמבהירות שזו את שכותבת עכשיו, למשל ״נועה כאן.״, ואז ' : '') +
      'קדמי את השיחה צעד אחד מהמקום שבו היא נמצאת. אם יש לך כבר את הפרטים, הגישי תסריט. אם חסר פרט אחד, שאלי רק אותו. ' +
      (closeEnabled() && offer !== 'roast' ? 'אם תסריט כבר נשלח, המשיכי משם לפי ״אחרי התסריט״ ו״הסגירה״.' : 'אם תסריט כבר נשלח, בקשי את האישור.') + ' החזירי שדות ריקים רק אם הלקוח ביקש שלא יכתבו לו.' : '') +
    (nextDay ? '\n• עבר יום מאז שהלקוח כתב. ההודעה האחרונה בשיחה, ״' + silence + '״, היא סימון של המערכת ולא משהו שהלקוח כתב. ' +
      'כתבי עכשיו את ההודעה האחרונה לפי ״יום אחרי״, או החזירי שדות ריקים אם הלקוח סירב, נפרד או ביקש שלא יכתבו לו.'
    : nudge ? '\n• הלקוח לא ענה כבר עשר דקות. ההודעה האחרונה בשיחה, ״' + silence + '״, היא סימון של המערכת ולא משהו שהלקוח כתב. ' +
      'כתבי עכשיו הודעת המשך אחת לפי ״כשהלקוח נעלם״, או החזירי שדות ריקים אם השיחה נסגרה.' : '');
}

function parse(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let result;
  try { result = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/giu, '')); } catch { return null; }
  const read = field => typeof result?.[field] === 'string' ? result[field].replaceAll(scriptEnd, '').replaceAll(ownerMark.trim(), '').trim() : null;
  // A script comes back as words only, even if the model framed or starred it itself.
  const fields = {script:read('script') === null ? null : bareScript(read('script')), message:read('message'), business:read('business'),
    action:read('call_to_action'), ownerNote:read('owner_note')};
  if (Object.values(fields).some(value => value === null)) return null;
  // The closing question belongs to the message; the script is only what will be produced.
  fields.script = fields.script.replace(/\s*עמד בציפיות\?\s*$/u, '').trim();
  // What is seen, a line for each part of the script; the name on the picture; and her ask for a search.
  const line = value => typeof value === 'string' ? value.replace(/[*\u2063]/gu, '').replaceAll(ownerMark.trim(), '').replace(/\s+/gu, ' ').trim() : '';
  fields.screen = fields.script && Array.isArray(result.screen) ? result.screen.map(line).filter(Boolean).slice(0, 8).map(text => text.slice(0, 160)) : [];
  fields.name = fields.script ? line(result.name).slice(0, 60) : '';
  fields.lookup = line(result.lookup).slice(0, 90);
  // Where she stands in each quarter of it, for the pictures of the film; only when they are asked for.
  if (fields.name && Array.isArray(result.look)) fields.film = {name:fields.name, look:result.look.filter(v => typeof v === 'string').map(v => compact(v).slice(0, 300)).slice(0, 4)};
  return fields;
}

const amount = /(\d[\d,.]*\d|\d)\s*(?:₪|ש״ח|ש"ח|שקל(?:ים)?)|₪\s*(\d[\d,.]*\d|\d)/gu;
const placesLeft = /(?:נשאר|נותר)[וה]?\s+(?:\S+\s+){0,3}?מקו(?:ם|מות)|(?:\d+|שני|שלושה|ארבעה|חמישה|שישה|שבעה|שמונה|תשעה)\s+מקומות\s+(?:אחרונים|פנויים)|מקום (?:אחד )?אחרון|מקומות אחרונים/u;
const paidClaim = /(?:התשלום|הכסף)\s+(?:שלך\s+)?(?:התקבל|נקלט|אושר|עבר|נכנס)|קיבלתי את התשלום|שולם בהצלחה/u;
const notYet = /(?:^|\s)(?:לא|טרם|אם|עד ש\S*|ברגע ש\S*|כש\S*|אחרי ש\S*|לפני ש\S*)(?:\s|$)/u;
const sentLinkClaim = /(?:שלחתי|מצרפת|צירפתי)\s+(?:לך\s+)?(?:עכשיו\s+)?(?:את\s+)?ה?(?:קישור|לינק)|הנה ה(?:קישור|לינק)/u;
const internal = /owner_note|call_to_action|מצב השיחה|[[\]{}]/u;
const ownerName = /(?:^|[\s,.:־-])אלון(?:$|[\s,.:!?])/u;
// A draft code is ten hex characters; a phone number is not one.
const codeLike = /(?<![A-Za-z0-9])(?=\d*[A-Fa-f])[A-Fa-f0-9]{10}(?![A-Za-z0-9])/gu;

// Facts only: no style, no sales judgement. Each issue is a note the model can act on.
export function pageIssues(reply, {customerText = '', draftCode = null, offer = 'business', price = null} = {}) {
  const terms = offers[offer] || offers.business;
  const issues = [];
  const shown = [reply.script, reply.message, ...(reply.screen || [])].filter(Boolean).join('\n');
  const said = compact(customerText);
  if (!reply.script && !reply.message) issues.push('ההודעה ריקה: כתבי תשובה ללקוח בשדה message');
  if (!reply.script && reply.message.length > 1200) issues.push('ההודעה ארוכה מדי: קצרי אותה');
  const allowed = allowedUrls(offer);
  for (const url of shown.match(anyUrl) || []) {
    if (!allowed.includes(trimUrl(url))) issues.push('כתובת שאסור לכתוב: מחקי כל קישור שאינו מהעמוד. קישור תשלום נשלח רק מהמערכת');
  }
  // The name of the payment service is a word she may say; its addresses are not.
  if (/(?:wa\.me|bit\.ly|paypal\.(?:com|me)|noa-order)/iu.test(shown)) issues.push('אין לכתוב כתובת תשלום או קישור מקוצר');
  const prices = new Set(offer === 'scene' ? [scenePrice(price)] : terms.prices);
  // A price the friends split: each one's share is a price she may say, rounded either way.
  if (terms.shared) for (let friends = 2; friends <= 40; friends++)
    for (const share of [Math.floor(terms.shared / friends), Math.ceil(terms.shared / friends)]) prices.add(String(share));
  for (const match of shown.matchAll(amount)) {
    const value = (match[1] || match[2]).replace(/[,.](?=\d{3}\b)/gu, '');
    if (!prices.has(value) && !said.includes(match[1] || match[2])) issues.push('סכום שלא מופיע בעמוד ולא נמסר מהלקוח: ' + (match[1] || match[2]));
  }
  if (placesLeft.test(reply.message)) issues.push('אין לנקוב כמה מקומות נשארו');
  if (ownerName.test(shown) && !ownerName.test(said)) issues.push('אין להזכיר שם של מי שעומד מאחורי הסטודיו');
  if (/חשבונית/u.test(shown) && !/חשבונית/u.test(said)) issues.push('אין להזכיר חשבונית');
  for (const sentence of shown.split(/[.!?\n]+/u)) {
    if (paidClaim.test(sentence) && !notYet.test(sentence)) issues.push('אין לאשר תשלום: רק המערכת מאשרת תשלומים');
  }
  if (sentLinkClaim.test(reply.message) && !(reply.message.match(anyUrl) || []).length)
    issues.push('אין לומר ששלחת קישור תשלום: המערכת שולחת אותו אחרי שהלקוח כותב ״מאשר״');
  if (internal.test(shown)) issues.push('יש בהודעה סוגריים, שמות שדות או מילים מההוראות: כתבי רק את מה שהלקוח קורא');
  for (const code of shown.match(codeLike) || []) {
    // A new script gets a new code, so the script message asks only for the plain word.
    if (reply.script) issues.push('בהודעת תסריט מבקשים רק ״מאשר״, בלי קוד');
    else if (!draftCode) issues.push('אין עדיין תסריט לאישור: אל תבקשי אישור ואל תכתבי קוד');
    else if (code.toUpperCase() !== draftCode) issues.push('קוד הטיוטה בשורת האישור חייב להיות בדיוק ' + draftCode);
  }
  if (reply.scene) issues.push(...sceneIssues(reply.scene));
  else if (reply.script) {
    const words = reply.script.split(/\s+/u).length;
    if (words < terms.words[0] || words > terms.words[1]) issues.push('אורך התסריט ' + words + ' מילים: ' + terms.length);
  }
  return [...new Set(issues)];
}

// The WhatsApp message and the draft fields the checkout flow stores with it.
export function packPageReply(reply, offer = 'business') {
  const ownerNote = reply.ownerNote ? reply.ownerNote.slice(0, 300) : null;
  if (!reply.script) return {text: reply.message, script: false, briefQuote: null, actionQuote: null, ownerNote};
  let tail = reply.message;
  // A roast taste may end on the date of the party: approval is asked for only once the date is known.
  if (offer === 'business' && !closeEnabled() && !/מאשר/u.test(tail)) tail = [tail, 'כותבים לי ״מאשר״ והקישור נשלח.'].filter(Boolean).join(' ');
  const action = reply.action && compact(reply.script).includes(compact(reply.action)) ? reply.action : null;
  // Everything after the marker is conversation; only the text before it is the approved script.
  return {text: dressScript(reply.script) + '\n\n' + scriptEnd + tail, script: true,
    briefQuote: reply.business ? reply.business.slice(0, 120) : null, actionQuote: action, ownerNote,
    // The same script as rows, for the picture the customer gets: what is seen beside what is heard.
    ...(offer === 'business' ? {picture: {business: reply.name || '', beats: scriptBeats(reply.script, reply.screen)}, screen: reply.screen || []} : {})};
}

async function complete(model, credential, messages, signal, format) {
  const result = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method:'POST', signal, redirect:'error',
    headers:{authorization:'Bearer ' + credential, 'content-type':'application/json'},
    // The model thinks before it writes; the limit has to hold both, or a script arrives cut off.
    body:JSON.stringify({model, messages, max_tokens:4000, response_format:format}),
  });
  if (!result.ok) { const error = new Error('model_unavailable'); error.status = result.status; throw error; }
  const data = await result.json();
  const choice = data.choices?.[0];
  return {raw: choice?.finish_reason === 'length' ? null : choice?.message?.content, usage: data.usage || null};
}

const sentences = text => String(text || '').split(/[.!?\n]+/u)
  .map(line => compact(line).replace(/^[\s"״”“'׳,:;־–-]+|[\s"״”“'׳,:;־–-]+$/gu, '')).filter(Boolean);
// The lines she is told to write the same way every time: the question after a script, and how to approve.
const fixedLine = /עמד בציפיות|מאשרת? את התסריט|[״"”“]מאשר(?:ת|ים)?[״"”“]/u;
// A sentence of five words or more that this customer has already read from her, outside her scripts.
export function pageRepeats(reply, history) {
  if (!reply?.message) return [];
  const before = new Set();
  for (const {role, content} of currentConversation(history)) {
    if (role !== 'assistant') continue;
    const whole = String(content || ''), cut = whole.indexOf(scriptEnd);
    for (const line of sentences(cut < 0 ? whole : whole.slice(cut + scriptEnd.length))) before.add(line);
  }
  const again = sentences(reply.message).find(line => line.split(' ').length >= 5 && !fixedLine.test(line) && before.has(line));
  return again ? ['כבר כתבת ללקוח בשיחה הזאת את המשפט ״' + again + '״. אמרי את אותה עובדה במילים אחרות, קצר יותר ומזווית אחרת'] : [];
}

// How she speaks about herself: in the feminine, and as an AI only when that is what was asked. Like a repeated
// sentence, each gets one rewrite and is never a reason to leave the page brain.
const heb = '[\\u05d0-\\u05ea]';
const quotedWords = /״[^״\n]*״|"[^"\n]*"|[“”][^“”\n]*[“”]/gu;
const selfMale = new RegExp('(?<!' + heb + ')(?:ש|ו|כש)?אני\\s+(?:(?:לא|גם|ממש|כבר|עדיין|דווקא)\\s+)?(מבין|יודע|חושב|כותב|מסכים|שמח|מצטער|בטוח|מוכן|זמין|מכיר|אוהב|צריך|יכול|ממליץ|מציע|מבטיח|מדבר|שולח|מעביר|מתכוון|זוכר|שואל|מניח|מקשיב|סקרן|מאמין|שומע|מתחיל|ממשיך|עוזר|חוזר)(?!' + heb + ')', 'u');
// A bare form that opens a sentence is hers unless the sentence is a question: then it is asked of the customer.
const openMale = new RegExp('^(מבין|מסכים|מצטער|שמח)(?!' + heb + ')', 'u');
const selfAi = new RegExp('(?:AI|בינה מלאכותית)[.,!\\s]+ו?גם אני\\s*(?:[.,!]|$)|(?<!' + heb + ')(?:ש|ו|כש)?אני\\s+(?:(?:גם|בעצמי)\\s+)?(?:AI|בינה מלאכותית|בוט|רובוט)(?!' + heb + '|[A-Za-z])', 'iu');
const notAi = new RegExp('(?<!' + heb + ')(?:ש|ו|כש)?אני\\s+(?:לא\\s+(?:AI|בינה מלאכותית|בוט|רובוט)|בן אדם|בת אדם|בנאדם|אדם אמיתי|בחורה אמיתית|אנושית)(?!' + heb + '|[A-Za-z])', 'iu');
// Asked about her, or asked about AI with nothing that ties the question to the video alone.
const asksWho = /בוט|רובוט|בן[ ־-]?אדם|בנאדם|אדם אמיתי|אמיתית|אנושי|מי כותב|מי עונה|מי זה|מי זאת|מי את|עם מי|מכונה|צ['׳]?אט|ג['׳]יפיטי|gpt|bot|human/iu;
const aboutAi = /(?<![A-Za-z])AI(?![A-Za-z])|איי[ .־-]?איי|אי[ .־-]?איי|בינה מלאכותית/iu;
const aboutVideo = /סרטון|סירטון|וידאו|וידיאו|פרסומת|מודעה|דמות|סרט/u;

export function pageVoice(reply, history, offer = 'business') {
  const message = String(reply?.message || '').replace(quotedWords, ' ');
  if (!message.trim()) return [];
  const issues = [];
  // However she words it, the message after a script says how to approve it.
  // A roast asks for the date first, so none of this is asked of it.
  const asked = reply.script && offer !== 'roast';
  if (asked && closeEnabled()) {
    if (!/[?？]/u.test(String(reply.message))) issues.push('בהודעה שאחרי התסריט חסרה שאלה אחת קלה על התסריט');
    if (/₪|לתשלום/u.test(String(reply.message))) issues.push('בהודעה שאחרי התסריט עוד לא מדברים על מחיר או על תשלום: רק שאלה על התסריט');
  } else if (asked && !reply.scene && !/מאשר/u.test(String(reply.message))) issues.push('בהודעה שאחרי התסריט חסרה הבקשה לכתוב ״מאשר״');
  if (asked && !reply.scene && cardEnabled()) {
    const parts = scriptParts(reply.script).length, lines = (reply.screen || []).length;
    if (parts < 3) issues.push('התסריט צריך להיכתב בארבעה עד שישה קטעים, עם שורה ריקה בין קטע לקטע');
    else if (lines !== parts) issues.push('ב־screen יש ' + lines + ' שורות ובתסריט ' + parts + ' קטעים: שורה אחת ב־screen לכל קטע, באותו סדר');
  }
  const male = message.match(selfMale)?.[1]
    || (message.match(/[^.!?\n]+[.!?]*/gu) || []).map(line => line.trim()).find(line => !line.endsWith('?') && openMale.test(line))?.match(openMale)[1];
  if (male) issues.push('כתבת על עצמך בלשון זכר (״' + male + '״). על עצמך את כותבת תמיד בלשון נקבה, גם כשאת פונה ללקוח בלשון זכר');
  if (notAi.test(message)) issues.push('את לא מכחישה שאת AI ולא כותבת שאת בן אדם');
  else if (selfAi.test(message)) {
    const asked = currentConversation(history).filter(t => t.role === 'user').slice(-3).map(t => String(t.content || '').split('\n')[0]).join('\n');
    if (!asksWho.test(asked) && !(aboutAi.test(asked) && !aboutVideo.test(asked)))
      issues.push('לא שאלו אותך אם את AI: עני רק על מה שנשאל, למשל על הסרטון, בלי להוסיף שגם את AI. על עצמך עונים רק כששואלים עלייך, ואז לא מכחישים');
  }
  return issues;
}

// Returns null whenever the page brain should not or could not answer; the caller then uses the legacy flow.
export async function pageNoaReply(history, {offerAvailable = async () => true, reserve = async () => true,
  allow = async () => true, draftCode = null, model = null, nudge = false, nextDay = false, takeover = false, offer = 'business', price = null, deal = null, note = '', named = '',
  lookUp = null} = {}) {
  const scoped = currentConversation(history), scene = offer === 'scene';
  // The page is written for Hebrew and for an open launch offer; anything else keeps its existing handling.
  // The thief film's own page answers whoever wrote, and has no places that can run out.
  if ((!scene && arabicConversation(scoped)) || !await offerAvailable() || !await allow()) return null;
  const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
  if (!credential) return null;
  const turns = pageTurns(history);
  // A follow-up continues from Noa's own last message; every other turn answers the customer.
  // So does the message she writes when the owner gives her the chat back and the customer has not written since.
  if (turns.at(-1)?.role !== (nudge || takeover ? 'assistant' : 'user')) return null;
  if (nudge || takeover) turns.push({role:'user', content:nudge ? silence : handedBack});
  const customerText = scoped.filter(t => t.role === 'user').map(t => t.content).join('\n');
  const who = scene ? customerIs(history) : null;
  const system = [
    {role:'system', content:pageText(offer, price), cache_control:{type:'ephemeral'}},
    {role:'system', content:pageStatus(history, {draftCode, nudge, takeover, offer, nextDay}) +
      (offer === 'business' ? '\n• חיפוש ברשת: ' + (lookUp && !nudge && !takeover ? 'זמין.' : 'לא זמין עכשיו. השאירי את lookup ריק.')
        // A groom is a private person: nothing about him is searched, and a taste is sent in words only.
        : offer === 'roast' ? '\n• השדות screen, name ו־lookup לא בשימוש בשיחה הזאת. השאירי אותם ריקים.' : '') +
      (scene ? '\n• מילת האישור כאן היא זו שבשורת הפנייה, ולא תמיד ״מאשר״.\n• פנייה: ' + addressLine(who) + '\n• המחיר ללקוח הזה: ' + scenePrice(price) + ' ₪.' + (note ? '\n• ' + note : '') + sceneDue(scoped, draftCode) + filmStatus(scoped) : offer === 'business' ? (note ? '\n• ' + note : '') + filmStatus(scoped, {scene:false}) + (framesEnabled() ? lookNote : '') : '')},
  ];
  let deadline = Date.now() + (scene ? 48000 : 40000);
  let correction = null, used = model || primaryModel(), looked = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < 8000 || !await reserve()) return null;
    const messages = [...system, ...turns,
      ...(looked ? [{role:'system', content:looked.found ? 'החיפוש שביקשת נעשה, והתוצאה נוספה בשורת [מחקר] בסוף ההודעה האחרונה של הלקוח. עני לו עכשיו, והשאירי את lookup ריק.'
        : 'החיפוש שביקשת לא הצליח כרגע, ואין חיפוש נוסף. עני ללקוח לפי מה שיש בשיחה, בלי לכתוב שחיפשת, והשאירי את lookup ריק.'}] : []),
      ...(correction ? [{role:'system', content:'ההודעה שכתבת לא נשלחה ללקוח. כתבי אותה מחדש ותקני: ' + correction.join('; ')}] : [])];
    const started = Date.now();
    let answer;
    try {
      answer = await complete(used, credential, messages, AbortSignal.timeout(Math.min(scene ? 30000 : 23000, left - 1000)), scene ? sceneFormat(!!exampleFilm()) : pageFormat(framesEnabled() && offer === 'business'));
    } catch (error) {
      console.info('[noa page model]', used, error.status || error.name);
      if (model || used === backupModel()) return null;
      used = backupModel();
      continue;
    }
    const reply = scene ? parseScene(answer.raw, value => value.replaceAll(scriptEnd, '').replaceAll(ownerMark.trim(), '').trim()) : parse(answer.raw);
    // She asks for a search instead of answering: the search runs, its line goes under the customer's last words,
    // and she is asked again. Once in a reply; this pass is not counted as a rewrite.
    if (!scene && reply?.lookup && !reply.script && lookUp && !looked && !nudge && !takeover) {
      const began = Date.now(), line = await Promise.resolve().then(() => lookUp(reply.lookup)).catch(() => null);
      looked = {found:!!line};
      console.info('[noa page]', JSON.stringify({model:used, ms:began - started, attempt, lookup:true, found:!!line, search_ms:Date.now() - began, usage:answer.usage}));
      if (line) { const last = turns.at(-1); turns[turns.length - 1] = {...last, content:last.content + '\n' + researchMark + line}; }
      deadline = Math.max(deadline, Date.now() + 32000);
      attempt--;
      continue;
    }
    if (!scene && reply?.lookup) reply.lookup = '';
    if (offer === 'roast' && reply) Object.assign(reply, {screen:[], name:'', film:null});
    // Empty on purpose: the conversation is closed and nothing should be sent.
    if ((nudge || takeover) && reply && !reply.script && !reply.message) return {skip:true};
    const facts = reply ? [...pageIssues(reply, {customerText, draftCode, offer, price}), ...(scene ? filmIssues(reply, scoped) : [])] : ['התשובה לא הגיעה במבנה הנדרש'];
    // A sentence the customer already read from her, or a slip in how she speaks of herself, gets one rewrite; it is
    // never a reason to leave the page brain.
    const issues = facts.length || attempt ? facts : [...pageVoice(reply, history, offer), ...pageRepeats(reply, history),
      ...(scene && reply ? addressIssues(reply.message, who) : [])];
    console.info('[noa page]', JSON.stringify({model:used, ms:Date.now() - started, attempt, script:!!reply?.script,
      issues:issues.length, usage:answer.usage}));
    // Her own words are checked with the plain address; the customer's copy opens on the name of their business and on their own price.
    if (reply && !issues.length && filmPageEnabled()) reply.message = ownPage(reply.message, {named, offer, price});
    if (reply && !issues.length)
      return {...(scene ? packScene(reply, who) : packPageReply(reply, offer)), review:{...salesAudit('flow'), engine:'page', model:used, ...(scene ? {price:scenePrice(price), ...(deal ? {deal} : {})} : {}), ...(nextDay ? {kind:'next_day'} : nudge ? {kind:'reminder'} : takeover ? {kind:'return'} : {}), ...(reply.film ? {film:reply.film} : {})},
        model:used, usage:answer.usage};
    correction = issues;
  }
  return null;
}
