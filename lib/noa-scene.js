// The offer for customers who came from the thief film: a cinema scene about their business instead of Noa on camera.
// It shares her number, her chat and the order pipeline, and is told apart by the channel the customer came from.
// This file holds what is only its own: how a scene is written down, read back and checked, and how she addresses
// a customer whose own words have not yet said "he" or "she".
import { cfg } from './config.js';
import { payWords } from './pay-words.js';
import { scriptEnd, scriptOpen, scriptClose, bareScript } from './noa-warm.js';
import { currentConversation } from './noa-warm-core.js';
import { closeEnabled } from './noa-close.js';

export const scenePrice = value => String(Number(value ?? cfg.scene.amount));
export const sceneProduct = 'סרטון קולנועי (מודעת הגנב)';

/* ── The scene as text ── */

const flat = value => typeof value === 'string' ? value.replace(/[*\u2063]/gu, '').replace(/\s+/gu, ' ').trim() : '';
const unquoted = value => flat(value).replace(/^[״"“”']+|[״"“”']+$/gu, '').trim();
export function cleanScene(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.shots)) return null;
  const shots = raw.shots.slice(0, 6).map(shot => ({seconds:Math.round(Number(shot?.seconds) || 0), see:flat(shot?.see), hear:flat(shot?.hear),
    who:flat(shot?.who).replace(/[:：]+$/u, '').trim(), line:unquoted(shot?.line)}));
  return {business:unquoted(raw.business_name ?? raw.business), title:unquoted(raw.title), closing:flat(raw.closing), shots};
}

// The scene the customer reads on WhatsApp. The same words are what the order keeps and what the page draws, so
// there is one text and no second copy that could differ from what was approved.
export function sceneText(scene) {
  let at = 0;
  const blocks = scene.shots.map(shot => {
    const lines = ['*שנייה ' + at + '*', 'רואים: ' + shot.see];
    if (shot.hear) lines.push('שומעים: ' + shot.hear);
    if (shot.line) lines.push((shot.who || 'אומרים') + ': *״' + shot.line + '״*');
    at += shot.seconds;
    return lines.join('\n');
  });
  return [scriptOpen, '*' + scene.business + '*\n*״' + scene.title + '״*', ...blocks, '*שנייה ' + at + '*\nסוף: ' + scene.business + '. ' + scene.closing, scriptClose].join('\n\n');
}

// The scene read back from a stored message. Null for anything that is not one of ours.
export function readScene(body) {
  const lines = bareScript(String(body || '').split(scriptEnd, 1)[0]).split('\n').map(line => line.trim()).filter(Boolean);
  const business = lines.shift(), title = lines.shift();
  if (!business || !/^״.+״$/u.test(title || '')) return null;
  const shots = [], starts = [];
  let closing = null;
  for (const line of lines) {
    const second = line.match(/^שנייה (\d{1,3})$/u);
    if (second) { starts.push(Number(second[1])); shots.push({see:'', hear:'', who:'', line:''}); continue; }
    const shot = shots.at(-1);
    if (!shot) return null;
    if (line.startsWith('רואים: ')) shot.see = line.slice(7);
    else if (line.startsWith('שומעים: ')) shot.hear = line.slice(8);
    else if (line.startsWith('סוף: ')) closing = line.slice(5);
    else {
      const said = line.match(/^(.+?): ״(.+)״$/u);
      if (!said) return null;
      shot.who = said[1]; shot.line = said[2];
    }
  }
  if (closing === null || shots.length < 2) return null;
  shots.pop();
  shots.forEach((shot, i) => { shot.seconds = starts[i + 1] - starts[i]; });
  if (shots.some(shot => !shot.see || !(shot.seconds > 0))) return null;
  return {business, title:title.slice(1, -1), closing:closing.startsWith(business + '. ') ? closing.slice(business.length + 2) : closing, shots};
}

const count = text => text ? text.split(/\s+/u).length : 0;
// What a scene has to be for the studio to be able to make it at this price.
export function sceneIssues(scene) {
  const issues = [];
  if (!scene.business || !scene.title || !scene.closing) issues.push('בסצנה חייבים להיות business_name, title ו־closing');
  if (count(scene.title) > 6) issues.push('title ארוך מדי: 1 עד 4 מילים');
  if (count(scene.closing) > 12) issues.push('closing ארוך מדי: עד 8 מילים');
  if (scene.shots.length < 3 || scene.shots.length > 4) issues.push('בסצנה 3 או 4 תמונות, לא ' + scene.shots.length);
  const total = scene.shots.reduce((sum, shot) => sum + shot.seconds, 0);
  if (scene.shots.some(shot => shot.seconds < 4 || shot.seconds > 10) || total < 16 || total > 28) issues.push('אורך: כל תמונה 5 עד 9 שניות, וכולן יחד 18 עד 27. עכשיו ' + total);
  scene.shots.forEach((shot, i) => {
    const words = count(shot.see);
    if (words < 6 || words > 36) issues.push('התיאור של תמונה ' + (i + 1) + ' הוא ' + words + ' מילים: כתבי 10 עד 28');
    if (count(shot.hear) > 18) issues.push('hear של תמונה ' + (i + 1) + ' ארוך מדי: עד 12 מילים');
    if (count(shot.line) > 9) issues.push('המשפט המדובר ארוך מדי: עד 7 מילים');
    if (/[\n״]/u.test(shot.who) || count(shot.who) > 8) issues.push('who הוא רק מי אומר ואיך, בכמה מילים');
  });
  if (scene.shots.filter(shot => shot.line).length > 1) issues.push('משפט מדובר אחד לכל היותר בכל הסצנה');
  return issues;
}

/* ── Who she is talking to ── */

const he = '[\\u05d0-\\u05ea]';
const pairs = [['צריך','צריכה'],['מחפש','מחפשת'],['מעוניין','מעוניינת'],['מוכר','מוכרת'],['עובד','עובדת'],['חושב','חושבת'],['יכול','יכולה'],
  ['מוכן','מוכנה'],['יודע','יודעת'],['מבין','מבינה'],['אוהב','אוהבת'],['בטוח','בטוחה'],['שוקל','שוקלת'],['מתלבט','מתלבטת'],['מנהל','מנהלת'],
  ['מאשר','מאשרת'],['מסכים','מסכימה'],['לא מבין','לא מבינה'],['גר','גרה'],['כותב','כותבת'],['שואל','שואלת'],['מדבר','מדברת'],['מפחד','מפחדת'],
  ['חושש','חוששת'],['נמצא','נמצאת'],['מעדיף','מעדיפה'],['מכין','מכינה'],['נותן','נותנת'],['מטפל','מטפלת'],['מתקין','מתקינה'],['סקרן','סקרנית'],
  ['עצמאי','עצמאית'],['פותח','פותחת'],['עסוק','עסוקה'],['הולך','הולכת'],['אומר','אומרת']];
const between = '(?:(?:לא|גם|ממש|כבר|עדיין|רק|פשוט|קצת|באמת|תמיד|כל כך|די|בדיוק|פה|כאן|היום)\\s+){0,2}';
const says = words => new RegExp('(?<!' + he + ')(?:ו|ש|כש)?אני\\s+' + between + '(?:' + words.join('|') + ')(?!' + he + ')', 'gu');
// "מעוניינת בפרטים", "צריך סרטון": the same words opening a message, where "אני" is understood.
const opens = words => new RegExp('^\\s*(?:(?:היי|הי|שלום|כן|לא|אהלן|בוקר טוב|ערב טוב)[\\s,.!]+){0,2}(?:' + words.join('|') + ')(?!' + he + ')', 'gmu');
const firm = [['מעוניין','מעוניינת'],['מחפש','מחפשת'],['מאשר','מאשרת'],['מתלבט','מתלבטת'],['חושב','חושבת'],['שוקל','שוקלת'],['בטוח שלא','בטוחה שלא'],
  ['לא יודע','לא יודעת'],['לא מבין','לא מבינה'],['לא מאמין','לא מאמינה']];
const man = [says(pairs.map(p => p[0])), opens(firm.map(p => p[0])), /(?<![\u05d0-\u05ea])אני\s+(?:ה?בעל|ה?מנכ["״]ל)\s/gu];
const woman = [says(pairs.map(p => p[1])), opens([...firm.map(p => p[1]), 'צריכה (?:לחשוב|לשאול|לבדוק|להתייעץ|לדבר|סרטון|עזרה)']), /(?<![\u05d0-\u05ea])(?:אני\s+)?(?:ה?בעלת|ה?מנכ["״]לית)\s/gu];
const many = [/(?<![\u05d0-\u05ea])אנחנו(?![\u05d0-\u05ea])/gu];
const notTheirs = /^\[(?:תמונה|קובץ|תוכן הקישור|מחקר)\]/u;
const last = (text, patterns) => Math.max(-1, ...patterns.flatMap(pattern => [...text.matchAll(pattern)].map(found => found.index)));

// "he", "she", "they" or null. Only the customer's own first-person words count: never a name, a trade or a picture.
// The last thing they said about themselves decides, so a slip or a second person writing is followed and not argued with.
export function customerIs(history) {
  const own = currentConversation(history).filter(turn => turn.role === 'user').map(turn => String(turn.content || '').split('\n')
    .filter(line => !notTheirs.test(line)).join('\n').replace(/״[^״\n]*״|"[^"\n]*"/gu, ' ')).join('\n');
  const m = last(own, man), f = last(own, woman);
  if (m >= 0 || f >= 0) return f > m ? 'she' : 'he';
  return last(own, many) >= 0 ? 'they' : null;
}
export const approvalWord = who => who === 'he' ? 'מאשר' : who === 'she' ? 'מאשרת' : 'מאשרים';
export const addressLine = who => who === 'he' ? 'גבר, לפי מה שכתב. ״אתה״, ״כתוב לי״. מילת האישור: ״מאשר״.'
  : who === 'she' ? 'אישה, לפי מה שכתבה. ״את״, ״כתבי לי״. מילת האישור: ״מאשרת״.'
  : (who === 'they' ? 'כמה אנשים' : 'עוד לא ידוע אם גבר או אישה') + '. רק לשון רבים: ״אתם״, ״שלכם״, ״תכתבו לי״. מילת האישור: ״מאשרים״.';

const word = list => new RegExp('(?<!' + he + ')(?:ו|ש|כש)?(?:' + list + ')(?!' + he + ')', 'u');
const toMan = word('אתה|כתוב לי|תכתוב|ספר לי|תספר|תגיד|תשלח|שלח לי|תראה|רוצה ש?אתה');
const toWoman = word('כתבי|תכתבי|ספרי|תספרי|תגידי|שלחי|תשלחי|תראי|את (?:רוצה|מוכרת|צריכה|יכולה|מאשרת|אוהבת|יודעת|חושבת|לא|כבר|רק)');
const toMany = word('אתם|אתן|שלכם|לכם|תכתבו|כתבו לי|ספרו|תספרו|תגידו|תשלחו|רוצים');
// A slip in how she addresses the customer gets one rewrite, like a slip in how she speaks of herself.
export function addressIssues(message, who) {
  const text = String(message || '').replace(/״[^״\n]*״|"[^"\n]*"/gu, ' ');
  const asked = String(message || '').match(/[״"”“](מאשר(?:ת|ים)?)[״"”“]/u)?.[1];
  const issues = [];
  // About herself in the masculine in the middle of a sentence ("..., מבין למה"): the shared check sees only its opening.
  const slip = text.match(new RegExp('[,;:–-]\\s*(מבין|מסכים|מצטער|שמח)(?!' + he + ')[^?\\n]*?(?:[.!\\n]|$)', 'u'))?.[1];
  if (slip) issues.push('כתבת על עצמך בלשון זכר (״' + slip + '״). על עצמך את כותבת תמיד בלשון נקבה');
  if (who === 'he' && toWoman.test(text)) issues.push('הלקוח גבר, ופנית אליו בלשון נקבה');
  if (who === 'she' && toMan.test(text)) issues.push('הלקוחה אישה, ופנית אליה בלשון זכר');
  if ((who === 'he' || who === 'she') && toMany.test(text)) issues.push('כבר ידוע שזה ' + (who === 'he' ? 'גבר' : 'אישה') + ': פני בלשון יחיד, לא ברבים');
  if (who !== 'he' && who !== 'she' && (toMan.test(text) || toWoman.test(text))) issues.push('עוד לא ידוע אם זה גבר או אישה: פני רק ברבים, ״אתם״, ״שלכם״');
  if (asked && asked !== approvalWord(who)) issues.push('מילת האישור עכשיו היא ״' + approvalWord(who) + '״');
  return issues;
}

// Two of her messages without a scene are the most a customer should wait through; the time of day keeps a greeting honest.
export function sceneDue(turns, draftCode = null) {
  const now = new Date(), hour = new Intl.DateTimeFormat('he-IL', {timeZone:'Asia/Jerusalem', hour:'2-digit', minute:'2-digit'}).format(now);
  const written = turns.filter(turn => turn.role === 'assistant').length;
  return '\n• השעה עכשיו: ' + hour + '. שבת יוצאת עם ערב.' + (draftCode || written < 2 ? '' : '\n• כבר שלחת ' + written +
    ' הודעות בלי סצנה. אם ידוע מה העסק מוכר, התשובה הזאת היא הסצנה עצמה, על הרגע שסיפרו או על זה שניחשת, גם בלי שם העסק. היוצא מן הכלל: מי שאין לו עסק, מי שכועס ומי שביקש שלא.');
}

/* ── What the model returns ── */

const text = {type:'string'};
export const sceneFormat = (example = false) => ({type:'json_schema',json_schema:{name:'noa_scene_reply',strict:true,schema:{
  type:'object',additionalProperties:false,
  properties:{
    scene:{anyOf:[{type:'null'},{type:'object',additionalProperties:false,
      properties:{business_name:text,title:text,closing:text,shots:{type:'array',items:{type:'object',additionalProperties:false,
        properties:{seconds:{type:'integer'},see:text,hear:text,who:text,line:text},required:['seconds','see','hear','who','line']}}},
      required:['business_name','title','closing','shots']}]},
    message:text,business:text,owner_note:text,...(example ? {send_example:{type:'boolean'}} : {})},
  required:['scene','message','business','owner_note',...(example ? ['send_example'] : [])],
}}});

// The reply in the shape the shared checks read: `script` is the scene in words, `scene` is what it was made of.
export function parseScene(raw, unmarked = value => value) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let result;
  try { result = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/giu, '')); } catch { return null; }
  if (!result || ['message','business','owner_note'].some(field => typeof result[field] !== 'string')) return null;
  const scene = result.scene ? cleanScene(result.scene) : null;
  if (result.scene && !scene) return null;
  return {scene, script:scene ? bareScript(sceneText(scene)) : '', message:unmarked(result.message), business:unmarked(result.business), action:'', ownerNote:unmarked(result.owner_note), ...(result.send_example === true ? {example:true} : {})};
}

export function packScene(reply, who) {
  const ownerNote = reply.ownerNote ? reply.ownerNote.slice(0, 300) : null;
  if (!reply.scene) return {text:reply.message, script:false, briefQuote:null, actionQuote:null, ownerNote, ...(reply.example ? {example:true} : {})};
  const ask = approvalWord(who);
  // While the name is missing she asks for the name alone: how to approve comes with the scene that carries it.
  const tail = closeEnabled() || /מאשר|איך קוראים|מה (?:ה)?שם|על השלט|(?:חסר|תכתב|תשלח|רק את)[^.?!\n]{0,24} (?:את )?ה?שם(?= |$|[.,?!])/u.test(reply.message) ? reply.message : [reply.message, 'המילה ״' + ask + '״, והקישור לתשלום מגיע.'].filter(Boolean).join(' ');
  return {text:sceneText(reply.scene) + '\n\n' + scriptEnd + tail, script:true, scene:reply.scene,
    briefQuote:reply.business ? reply.business.slice(0, 120) : null, actionQuote:null, ownerNote};
}

/* ── What the system says for her here ── */

// The message that carries the payment link: the price, then the one thing to do, then everything that is no longer the customer's to do.
export const sceneApproved = price => payWords(price + ' ₪, מחיר סופי, בכרטיס אשראי או בפייפאל');
export const sceneAfterLink = 'שם, מייל ותשלום, וזה כל מה שנשאר. התסריט שאושר נכנס מיד להפקה, והסרטון מוכן עד 7 ימי עסקים, כולל סבב תיקונים אחד.';
export const scenePaid = 'התשלום להזמנה הזאת כבר נקלט. התסריט שאושר שמור אצלנו להפקה.';
export const sceneStuck = 'רגע, משהו נתקע לי כאן. אפשר לשלוח לי את זה שוב עוד כמה דקות?';
export const sceneArrived = 'ראיתי את הסרטון של הגנב ורוצה תסריט לעסק שלי.';
// The same honest "I can't open this" as in her own chats, without guessing who is on the other side.
export const sceneWordsPlease = {
  media:['קיבלתי, אבל תמונות וסרטונים אני לא רואה כאן. אפשר לכתוב לי במילים מה העסק?', 'גם את זה אני לא רואה כאן. במילים אני ממשיכה מיד.'],
  audio:['ההקלטה לא נפתחת לי כאן. אפשר לכתוב לי את זה במילים?', 'גם ההקלטה הזאת לא נפתחת לי. במילים אני ממשיכה מיד.'],
  long:['ההקלטה ארוכה מדי בשבילי. אפשר לכתוב לי את העיקר במילים?', 'גם ההקלטה הזאת לא נפתחת לי. במילים אני ממשיכה מיד.'],
  other:['ההודעה הזאת לא נפתחת לי כאן. אפשר לכתוב לי את זה במילים?', 'גם זו לא נפתחת לי. במילים אני ממשיכה מיד.'],
  image:['התמונה לא נפתחת לי כאן. אפשר לכתוב לי במילים מה רואים בה?', 'גם התמונה הזאת לא נפתחת לי. במילים אני ממשיכה מיד.'],
  many:['יש לי מספיק תמונות בשביל התסריט. מה שחסר, אפשר במילים.', 'את מה שחסר אפשר לכתוב לי במילים ואני ממשיכה מיד.'],
  file:['סרטונים וקבצים לא נפתחים לי כאן. תמונה אני כן רואה, ואפשר גם במילים.', 'גם את זה אני לא פותחת כאן. במילים אני ממשיכה מיד.'],
  doc:['הקובץ לא נפתח לי כאן. אפשר לכתוב לי במילים את העיקר ממנו?', 'גם הקובץ הזה לא נפתח לי. במילים אני ממשיכה מיד.'],
  longDoc:['הקובץ ארוך מדי בשבילי. אפשר לשלוח רק את העמודים החשובים, או לכתוב לי את העיקר?', 'גם הקובץ הזה ארוך לי מדי. את העיקר אפשר במילים ואני ממשיכה מיד.'],
  manyDocs:['יש לי מספיק קבצים בשביל התסריט. מה שחסר, אפשר במילים.', 'את מה שחסר אפשר לכתוב לי במילים ואני ממשיכה מיד.'],
  otherFile:['סרטונים וקבצים כאלה לא נפתחים לי כאן. תמונה וקובץ PDF אני כן רואה, ואפשר גם במילים.', 'גם את זה אני לא פותחת כאן. במילים אני ממשיכה מיד.'],
};
