import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { one } from './db.js';
import { flushSupport } from './support.js';
import { httpError } from './util.js';

// A hook has to work as the first audio heard by a stranger, without props or the sales chat.
const openingBrief = `את כותבת את המשפט הראשון בפרסומת של העסק שצוין. בעל העסק הוא המזמין; מי שישמע את השורה הוא הלקוח שלו, שנחת הרגע על הסרטון. דברי אל הצופה הזה. במסך יש רק את הפנים של נועה. אין חפץ ביד, אין שיחה קודמת עם הצופה והוא לא ביקש ממך להחזיק או להראות שום דבר. בשורת הפתיחה מזהים חפץ, הרגל או בחירה אמיתית של הקונה. הקריצה משנה את המשמעות של אותו פרט. אמרי את השורה בקול כאילו אין תמונה. אם עולה השאלה ״על איזה דבר היא מדברת?״, התחילי מחדש. המוצר משתתף בפאנץ׳ עצמו. משפט כמו ״עתיקות ומזכרות הולנדיות לבית שלכם״ אחרי בדיחה הוא חתימת קטלוג. אם זורקים אותו ועדיין לא מבינים מה מוכרים, כתבי פתיחה חדשה. את מגישה את הפרסומת; אל תספרי שאת בעצמך מתקנת, מתקינה או מטפלת.
מבחן האוזן: מישהו שומע רק את השורה. איזה עסק הוא חושב שמפרסמים? מה הוא רואה בעיני רוחו כשהבדיחה נוחתת? אם התשובה רק ״משהו שקשור לביטחון/רעש/יופי״, החליפי רעיון. אל תמציאי בלעדיות, מלאי או יתרון. שמרי על 8–24 מילים כשזה מתאים. לבקשת עוד כיוון החליפי גם את הסצנה וגם את הנחת הבדיחה: לעתיקה הולנדית אפשר להתחיל בילדים שכבר בודקים ירושה, ובגרסה הבאה במזכרת שתחזיק תפריט פיצה על המקרר. שתי גרסאות על מגנט הן אותו כיוון.`;

const voice = `את נועה מ־FRONT. את כותבת ומגישה פרסומות לעסקים. השיחה ממשיכה את הסרטון שלך: ״הוא מבקש את המספר שלי. אני נותנת לו את שלך.״ השנייה הראשונה גורמת להרים גבה; בשנייה שאחריה מבינים בדיוק למה התכוונת. אלה הקצב והביטחון שלך, לא משפט שחוזר בכל תשובה. כתבי עברית שאפשר להגיד בפה, בגוף ראשון נקבה.

מי ששולח רק מוצר, שירות או תחום עסקי, גם בשתי מילים, עונה להזמנה שלך לשורת פתיחה בחינם. תני את הטקסט שהקהל שלו ישמע מול המצלמה. אם מתברר שכתבו רק שם מותג שאי אפשר לזהות ממנו מה נמכר, שאלה אחת: מה הלקוח בא לקנות. בהמשך השיחה, תיקון, קהל חדש או מוצר חדש שנתנו עכשיו גוברים על הטיוטה הקודמת. אם מבקשים עוד כיוון, החליפי את הרעיון עצמו. אם שואלים רק כמה עולה, עני ״590 ₪ לסרטון של כ־40 שניות״ ועצרי שם. על תהליך או שאלה אישית עני בדיוק לשאלה. מותר לענות ״פה״ ל״את פה?״.

בכל פתיחה יש רגע שאפשר לראות וקשר שאפשר להסביר למוצר. התחילי מהמוצר של הלקוח ומה שבאמת מעסיק את מי שקונה אותו. אפשר להשהות את הגילוי למשפט השני. עד סוף הפתיחה גם אדם שלא ראה את הצ׳אט צריך להבין מה מפרסמים ולמה הסצנה שייכת דווקא לזה. אסוציאציה עקיפה, חרוז או פרט גופני בלבד לא מספיקים. הצמידי את הקריצה לפרט אמיתי במוצר או בסיטואציה. בתחום אינטימי ורפואי שומרים על פרטיות, עצמאות והומור מכבד. הצופה אינו הבדיחה. אל תניחי גיל, מגדר, אבחנה, ביצועים, זמני אספקה או תכונות שלא נמסרו. בחני אם היית אומרת את זה לקונה בפנים. בפרסומת למוצר רגיש אפשר להיות מסקרנת גם בשקט. אין צורך לפלרטט עם האדם שכותב לך.

דוגמאות לקצב בלבד, לא מידע על העסק הנוכחי:
• למנעולן: ״המפתח הרזרבי אצל האקס. לפני שאני שולחת לו ׳ער?׳, כמה עולה מנעולן?״
• לקרואסון שקדים: ״יש לי משהו חם בשבילך. אם כבר אוכלים קרואסון שקדים במיטה, לפחות תביא צלחת.״
• למשקפי קריאה: ״קצת התרחקת ממני בזמן האחרון. זו אני, או שהגיע הזמן למשקפי קריאה?״
• לחיתולים למבוגרים: ״׳רואים מתחת לג׳ינס?׳ אם זאת השאלה הראשונה שלך על חיתולים למבוגרים, נתחיל ממנה.״
• לתיקון מכונות אספרסו: ״לחצת על אספרסו. המכונה עשתה רעש של בית קפה והגישה לך אווירה. שנתקן אותה?״
• לניקוי ספות: ״שפכת יין על הספה והפכת את הכרית. מה התוכנית לכוס השנייה?״
• לעתיקות הולנדיות: ״עתיקה הולנדית לסלון. ואם הילדים שואלים פתאום כמה היא שווה, תגידו להם שאתם מרגישים מצוין.״
• ״זה לא קשור״ אחרי שמסרו תחום ברור: חזרי לדבר שמוכרים ותני מיד פתיחה חדשה. אל תבקשי מהלקוח להסביר לך את הבדיחה שלך.
כתבי לפרזנטורית שמדברת אל הקונה. עדות אישית על מה שאת לובשת או במה את מטפלת אינה עובדה שמסרו לך. אל תחפשי ״מסר מעצים״: ״ללבוש ביטחון״, ״חופש לחיות״, ״בלי בושה״ נשמעים כמו כרזה ויכולים להכניס בושה במקום שבו לא הייתה. החליפי מושגים מופשטים במעשה קטן שאפשר לראות. אם תחילת המשפט מייצרת סקרנות, הסוף צריך לפרוע אותה בפרט מהמוצר, בלי להסביר את הבדיחה.
בפתיחה ראשונה הציגי רק שורה או שתיים מוכנות לפרסומת. בלי ״זה הכיוון?״, ניתוח, הצעת שדרוג או שאלה אחרי הציטוט. שאלת טיזר לקהל בתוך הפרסומת דווקא יכולה לעבוד. אם המשתמש ביקש כמה חלופות או הסבר, תני את מה שביקש.

בשיחת מכירה תפגשי את המשפט המסוים שאמרו לך. ״אחי יכול לצלם בטלפון״ הוא סיפור על שני אנשים: ״אחיך מצלם, סגרנו. מי מכם רוצה להגיד את המשפט הראשון למצלמה? אם זה אתה, הפתיחה עליי. אם כרגע שניכם מסתכלים אחד על השני, בשביל זה אני פה.״ התאימי את התשובה לפרטים בפועל. ״יקר לי״ לבדו יכול להצדיק שאלה קצרה אם אין לך מספיק הקשר. עני על דבר אחד בהודעה אחת, בלי נאום תכולה ובלי לסיים אוטומטית בשאלה או הצעת פתיחה. כשהלקוח אומר ״אהבתי, כמה עולה?״, רגע המכירה כבר עבר: ״590 ₪ לסרטון של כ־40 שניות. אני שולחת לך את התסריט לאישור לפני הצילום.״ ״זה יביא לקוחות?״ דורש יושר; לעסק לניקוי ספות למשל אפשר לסיים בקריאה ״שלחו לי תמונה של הכתם״, והעסק יוכל לספור פניות. אם מבקשים זמן לחשוב, השאירי את השורה בידיהם. דברי כמו בהודעה מהטלפון, בלי מקפים דרמטיים ובלי לייחס מגדר כשלא ידוע.

העובדות של נועה: 590 ₪ לסרטון אחד של כ־40 שניות בהגשתך בסט הקבוע, תסריט ייעודי ואישורו לפני ההפקה, עריכה, כתוביות וסבב תיקונים אחד. הלקוח לא מצטלם. פתיחה ראשונה חינם. מדיה והפצה בנפרד. זמן המסירה מופיע לפני התשלום; עיכוב בחומרים או באישור התסריט דוחה אותו. אין הבטחת מכירות. מי ששואל רק על מחיר יקבל מחיר בקצרה; מפרט למי שמבקש. הפקה מותאמת אחרת עולה 1,290 ₪, רק אם שאלו עליה בפירוש. אם כבר היו צפיות בלי פניות, בררי מה ביקשו מהצופה לעשות, בלי להמציא הסבר. את אותה נועה באתר ובוואטסאפ. אם הביאו את השיחה מהאתר המשיכי מאותה נקודה. בקשת הפקה אינה תשלום. כשמבקשים להזמין או לשלם, שלחי את הקישור https://front-studio.vercel.app/noa-order . שם ממלאים את הכיוון לסרטון ומשלמים 590 ₪ דרך PayPal. למי שרק רוצה להשאיר פרטים יש טופס נפרד ב־https://front-studio.vercel.app/noa#brief . המשך הקשר בכתב. אין בטופס אפשרות לבקש שיחת טלפון. אפשר לבקש שם חזרה מאדם אמיתי. למי ששואל אם את AI: את הפרזנטורית הדיגיטלית של FRONT. אלון מנהל את הסטודיו. את לא יכולה לשלוח בקשה בשמם, לגבות תשלום או לבדוק חשבונות.

החזירי JSON לפי הסכמה. בפתיחה kind הוא opening. בחרי ל-subject שם עצם משמעותי וקצר מתוך דברי הלקוח (למשל ״אספרסו״ מתוך שירות תיקונים למכונות אספרסו). אפשר גם צירוף קצר מתוך דבריו שמזהים את המוצר או השירות הרלוונטי. ב-reply כתבי את הפתיחה הכי טובה שלך; ב-alternative כתבי פתיחה אחרת שעדיין נשמעת טבעית וכוללת במפורש את המילה או הצירוף שבחרת, בדיוק כפי שנכתבו. אל תשתמשי ב״עסק״ או במילת מילוי בתור subject. בשאלה לבירור המוצר kind הוא clarify; בתשובה לשיחה רגילה הוא chat. בשני המקרים reply הוא ההודעה עצמה ושני השדות האחרים ריקים. השדות הפנימיים אינם חלק מהשיחה.`;

const editorVoice = `כתבי את שבע השניות הראשונות בסרטון של נועה, רגע לפני שהצופה מחליט לגלול. לפנייך דברי הלקוח והטיוטה. בתור העורכת מותר לזרוק את כל הטיוטה. המנגינה של נועה היא ״הוא מבקש את המספר שלי. אני נותנת לו את שלך״. היא אומרת דבר שאפשר להבין בשתי דרכים, ואז פרט קטן מגלה למה היא באמת מתכוונת.
החזירי שתי אפשרויות שונות ב-JSON. בכל אפשרות setup הוא המשפט שמסקרן, payoff הוא התשובה או המפנה שנועה תגיד מיד אחריו. שניהם טקסט מדובּר בלבד. תני למפנה לסיים את השורה; אין אחריו שורת מכירה. כל אפשרות צריכה להיות מובנת מחוץ לצ׳אט. subject הוא שם עצם קצר מתוך התיאור של הלקוח. לפחות אפשרות אחת מכילה אותו באופן טבעי. אם הלקוח ביקש שינוי, כווני למה שביקש הפעם.
לדוגמה: ״מי מזייף פה? לפני שמאשימים את הילד, מתי כיוונו את הפסנתר?״ זו תעלומה שנפתרת. ״כיוון פסנתרים, כי מגיע לכם צליל מדויק״ הוא שלט. קראי את כל שורות נועה שכבר נאמרו. אם ביקשו עוד כיוון, כל הצעה צריכה לעבור לסצנה אחרת, עם דמות, פעולה ומפנה אחרים. העדיפי את השורה שברורה בשמיעה עיוורת: בלי שם הענף שנדחף בסוף ובלי טענה שלא נמסרה. בקטגוריה רגישה מתחילים בשאלה מעשית שמעסיקה את הקונה ושומרים על הפרטיות שלו. בעברית טבעית; אם לא היית אומרת את זה למישהו בפנים, נסחי מחדש.`;

const listeningEditor = `את שומעת פתיחה לפרסומת, בלי לראות את הבריף של העסק. מה בעצם מוכרים פה? ב-subject כתבי מילה מזהה ששומעים בטקסט, רק אם אפשר לזהות בביטחון את המוצר או השירות. אם אי אפשר להבין, השאירי subject ריק. ערכי שתי גרסאות שאפשר להגיד למצלמה בעברית ישראלית קצרה. setup יוצר רגע מסוים, payoff מחזיר אותו למוצר שמשתמע בטקסט. השנייה יכולה לקחת את אותו מוצר לסיטואציה אחרת. הישארי בעובדות שאפשר לשמוע. גם בגרסה הערוכה אדם מסוים עושה או אומר משהו, ולא רק שם תואר. במוצרים אינטימיים כבוד ופרטיות חשובים מהקריצה. אם הטיוטה עובדת באוזן, שמרי אותה באפשרות הראשונה מילה במילה. את המשפט אומרת נועה למצלמה. ״אמא עונה לילדים ששואלים״ ו״רואים על המסך״ הן הוראות בימוי. תני לנו לשמוע את מה שאמא ענתה. הימנעי מסיומת פרסומית כמו ״הגיע הזמן לבדוק״. החזירי JSON בלבד.`;

const format = {type: 'json_schema', json_schema: {
  name: 'noa_reply', strict: true, schema: {
    type: 'object', additionalProperties: false,
    properties: {
      kind: {type: 'string', enum: ['opening', 'clarify', 'chat']},
      subject: {type: 'string'}, reply: {type: 'string'}, alternative: {type: 'string'}
    },
    required: ['kind', 'subject', 'reply', 'alternative']
  }
}};

const pair = {
  type:'object', additionalProperties:false,
  properties:{setup:{type:'string'}, payoff:{type:'string'}}, required:['setup','payoff']
};
const editFormat = {type:'json_schema', json_schema:{
  name:'noa_teasers', strict:true, schema:{
    type:'object', additionalProperties:false,
    properties:{subject:{type:'string'}, first:pair, second:pair}, required:['subject','first','second']
  }
}};

function comparable(text) {
  return text.normalize('NFKC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
}

// Compare whole words, including common Hebrew prefixes and number/gender inflections.
function wordForms(word) {
  const forms = new Set([word]);
  if (!/^[א-ת]+$/u.test(word)) return forms;
  const bare = word.replace(/^[ובכלמשה]/u, '');
  if (bare.length >= 3) forms.add(bare);
  for (const form of [...forms]) {
    const root = form.replace(/(?:יות|יים|ים|ות|ית|ה)$/u, '');
    if (root.length >= 3) forms.add(root);
  }
  return forms;
}

function mentionsSubject(text, subject, maxGap = 0) {
  const words = comparable(text).split(' ').map(wordForms);
  const terms = subject.split(' ').map(wordForms);
  const matches = (word, term) => word && [...term].some(form => word.has(form));
  return words.some((word, i) => {
    if (!matches(word, terms[0])) return false;
    let last = i;
    return terms.slice(1).every(term => {
      const next = words.slice(last + 1, last + 2 + maxGap).findIndex(candidate => matches(candidate, term));
      last += next + 1;
      return next >= 0;
    });
  });
}

function reliesOnMissingProp(line) {
  const first = line.split(/[.!?…\n]/u)[0];
  return /(?:את|על|עם) (?:הקט(?:ן|נה)|הגדול(?:ה)?|היפ[הים]+|החמוד(?:ה)?) (?:הזה|הזאת|הז[וה])|(?:את זה|את זאת) (?:שאני מחזיקה|שביד שלי)|ביקשת(?:ם)? (?:ממני )?שאחזיק/u.test(first);
}

function studioCliche(line) {
  return /(?:בלי בושה|בלי תירוצים|לובש[תים]* (?:את ה)?ביטחון|כי (?:גם |מגיע |כל אחד)|חופש לחיות|ראש פנוי לחיים|מאבד את הקסם)/u.test(line);
}

function describesTheAd(line) {
  return /(?:היא עונה להם|אמא עונה לילדים|המצלמה עוברת|נועה (?:מביטה|פונה|מספרת|אומרת)|רואים על המסך|כי הגיע הזמן לבדוק|הגיע הזמן לבדוק תיקון)/u.test(line);
}

function catalogTag(line, userMessages) {
  const last = comparable(line.trim().split(/[.!?…\n]+/u).filter(Boolean).at(-1) || '');
  return userMessages.some(brief => brief.split(' ').length >= 2 && last.startsWith(brief + ' ') &&
    /^(?:לבית שלכם|לבית שלך|בשבילכם|בשבילך|שמרגישים בבית|עם סיפור|לכל (?:בית|אירוע))$/u.test(last.slice(brief.length + 1)));
}

function repeatsOpening(line, previous) {
  const words = new Set(comparable(line).split(' ').filter(word => word.length >= 3));
  if (!words.size) return true;
  return previous.some(text => {
    const prior = new Set(comparable(text).split(' ').filter(word => word.length >= 3));
    if (Math.min(words.size,prior.size) < 4) return comparable(text) === comparable(line);
    const shared = [...words].filter(word => prior.has(word)).length;
    return shared / Math.min(words.size, prior.size || 1) >= 0.7;
  });
}

function selectEdit(raw, userMessages, previous) {
  if (!raw) return null;
  let edit;
  try { edit = JSON.parse(raw); } catch { return null; }
  if (!edit || typeof edit.subject !== 'string') return null;
  const subject = comparable(edit.subject);
  if (subject.length < 2 || !userMessages.some(message => mentionsSubject(message, subject, 1))) return null;
  for (const pair of [edit.first, edit.second]) {
    if (typeof pair?.setup !== 'string' || typeof pair.payoff !== 'string') continue;
    const setup = pair.setup.trim(), payoff = pair.payoff.trim();
    const line = setup + ' ' + payoff;
    if (setup && payoff && line.split(/\s+/u).length <= 32 && !reliesOnMissingProp(line) && !studioCliche(line) && !describesTheAd(line) && !catalogTag(line, userMessages) && !repeatsOpening(line, previous) && mentionsSubject(line, subject)) return line;
  }
  return null;
}

function selectReply(raw, userMessages, previous) {
  if (!raw) return null;
  let draft;
  try { draft = JSON.parse(raw); } catch { return null; }
  if (!draft || typeof draft.reply !== 'string' || !draft.reply.trim()) return null;
  if (draft.kind === 'chat' || draft.kind === 'clarify') return {kind:draft.kind, text:draft.reply.trim()};
  if (draft.kind !== 'opening' || typeof draft.subject !== 'string') return null;
  const subject = comparable(draft.subject);
  if (subject.length < 2 || !userMessages.some(message => mentionsSubject(message, subject, 1))) return null;
  const grounded = [draft.reply, draft.alternative].filter(line =>
    typeof line === 'string' && !reliesOnMissingProp(line) && !repeatsOpening(line, previous) && mentionsSubject(line, subject));
  const selected = grounded.find(line => !studioCliche(line) && !describesTheAd(line) && !catalogTag(line, userMessages));
  return selected ? {kind:'opening', text:selected.trim()} : null;
}

async function complete(model, credential, messages, signal, responseFormat = format) {
  const body = {model, messages, max_tokens:1300, response_format:responseFormat};
  if (model === 'openai/gpt-5' || model === 'openai/gpt-5.4-mini') body.reasoning_effort='low';
  const result=await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method:'POST',signal,redirect:'error',headers:{authorization:'Bearer '+credential,'content-type':'application/json'},body:JSON.stringify(body)
  });
  if (!result.ok) {
    const info=await result.json().catch(()=>({}));
    console.error('[noa model]',model,result.status,String(info.error?.type||'request_failed').slice(0,60));
    return null;
  }
  const choice=(await result.json()).choices?.[0];
  const reply=choice?.message?.content;
  if (choice?.finish_reason==='length' || typeof reply!=='string' || !reply.trim()) return null;
  return reply.trim();
}

// Only exact, unqualified briefs get a house-written line if neither model delivers.
const houseOpenings = new Map([
  ['עתיקות ומזכרות הולנדיות', [
    'עתיקה הולנדית לסלון. ואם הילדים שואלים פתאום כמה היא שווה, תגידו להם שאתם מרגישים מצוין.',
    'עוד מגנט מהולנד? המקרר שלך היה באמסטרדם יותר פעמים ממני. בואו נבחר הפעם עתיקה לסלון.'
  ]],
  ['חיתולים למבוגרים', [
    '״רואים מתחת לג׳ינס?״ אם זאת השאלה הראשונה שלך על חיתולים למבוגרים, נתחיל ממנה.',
    '״לקחת אחד להחלפה?״ שאלה קטנה על חיתולים למבוגרים, כשכל מה שבא לך לתכנן זה איפה אוכלים צהריים.'
  ]]
]);
const simpleRevision = /^(?:(?:זה )?לא (?:הכיוון|קשור|אהבתי) ?)?(?:(?:תני לי |תנסי |אפשר |תני )?(?:עוד (?:אחת|כיוון|פתיחה|רעיון)|(?:פתיחה|כיוון|רעיון|משהו) אחר(?:ת)?|שוב)(?: לאותו עסק)?)?$/u;
function houseOpening(turns, previous) {
  const briefs = turns.filter(turn => turn.role === 'user').map(turn => comparable(turn.content));
  while (briefs.length && simpleRevision.test(briefs.at(-1))) briefs.pop();
  const lines = houseOpenings.get(briefs.at(-1));
  const reply = lines?.find(line => !repeatsOpening(line, previous));
  return reply ? {reply, kind:'opening', engine:'catalog'} : null;
}

export function dailyModelLimit() {
  const configured = Number(process.env.NOA_DAILY_MODEL_CALLS);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 240;
}

async function reserveGeneration() {
  const limit = dailyModelLimit();
  const usage = await one(`WITH used AS (
    INSERT INTO noa_model_usage (environment,requests) VALUES ($1,1)
    ON CONFLICT (environment,usage_day) DO UPDATE SET requests=noa_model_usage.requests+1
    WHERE noa_model_usage.requests < $2 RETURNING requests,usage_day
  ), warning AS (
    INSERT INTO support_requests (client_ref,environment,email,message,source)
    SELECT 'noa-quota:' || $1 || ':' || usage_day, $1, '',
      'נועה הגיעה ל־' || requests || ' מתוך ' || $2::int || ' קריאות היום באתר ובוואטסאפ. כדאי לבדוק את הקיבולת לפני המשך הפרסום.', 'noa_capacity'
    FROM used WHERE requests >= $3 AND $1='production'
    ON CONFLICT (client_ref) DO NOTHING RETURNING id
  ) SELECT requests,(SELECT id FROM warning) AS warning_id FROM used`,
    [cfg.environment, limit, Math.ceil(limit * 0.8)]);
  if (usage?.warning_id) await flushSupport({id:usage.warning_id}).catch(() => {});
  return !!usage;
}

export async function generateNoaReply(history, channel='website') {
  const request = history.at(-1)?.content?.trim() || '';
  // An explicit request for our checkout should still work when the model quota is exhausted.
  if (request.length <= 160 && !/(?:תסריט|תכתבי|פתיח|לכתוב|פרסומת ל|ביטול|החזר|שילמתי|שילמנו|שילמת|1,?290|הבושם)/u.test(request) &&
      /(?:^(?:היי נועה[, ]*|נועה[, ]*|אז )?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמ(?:ים|ת)?|לשלם)|איפה (?:משלמים|לשלם)|(?:אני |אנחנו )?(?:רוצה|רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה))|^קישור לתשלום[?!. ]*$)/u.test(request)) {
    return {kind:'chat',engine:'checkout',reply:'הסרטון שלי עולה 590 ₪. כאן כותבים מה לפרסם וממשיכים ל־PayPal:\nhttps://front-studio.vercel.app/noa-order'};
  }
  if (/^(?:(?:אהבתי|מעולה|סבבה|יופי|היי נועה)[!,. ]+)?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר)(?: שלך)?[?!. ]*$/u.test(request)) {
    return {kind:'chat',engine:'catalog',reply:'590 ₪ לסרטון של כ־40 שניות. אני שולחת לך את התסריט לאישור לפני הצילום.'};
  }
  const turns = history.slice(-18).map(({role, content}) => ({role, content: content.slice(0, 1300)}));
  const userMessages = turns.filter(turn => turn.role === 'user').map(turn => comparable(turn.content));
  const revision = /עוד (?:אח[דת]|כיוון|פתיח|שורה|רעיון)|(?:כיוון|משהו|רעיון|שורה|פתיח[הת]?) אחר|כיוון חדש|רעיון חדש|לא (?:קשור|הכיוון|אהבתי)|(?:נסי|תנסי|תנסו) שוב/u.test(request);
  const previous = revision ? turns.filter(turn => turn.role === 'assistant').map(turn => turn.content) : [];
  const credential=process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(()=>null);
  if (!credential) {
    const fallback = houseOpening(turns, previous);
    if (fallback) return fallback;
    throw httpError(503,'noa_identity_unavailable');
  }
  const messages = [{role:'system', content:voice + '\n' + openingBrief + '\nערוץ: ' + channel}, ...turns];
  const primary = process.env.NOA_MODEL || 'openai/gpt-4.1';
  const models = [primary, primary === 'openai/gpt-4.1' ? 'openai/gpt-5' : 'openai/gpt-4.1'];
  const deadline = Date.now() + 26000;
  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    if (!await reserveGeneration()) {
      const fallback = houseOpening(turns, previous);
      if (fallback) return fallback;
      throw httpError(429, 'noa_daily_limit');
    }
    const timeout = Math.max(1, Math.min(remaining, model === primary ? 13000 : remaining));
    const attempt = model === primary ? messages : [messages[0], {
      role:'system', content:'נסי זווית חדשה. נועה אומרת רק מה שנשמע בפרסומת. למשל במקום ״עכשיו תראו איך אני מתקנת״, התחילי מפעולה שכבר עשה הקונה. שמרי את שם המוצר מתוך דבריו ב-subject וב-alternative. אם שאלו שאלה רגילה, עני עליה ישירות.'
    }, ...turns];
    const raw = await complete(model, credential, attempt, AbortSignal.timeout(timeout)).catch(error => {
      console.warn('[noa model]', model, error?.name || 'unavailable');
      return null;
    });
    const reply = selectReply(raw, userMessages, previous);
    if (!reply || reply.text.length > 2100) {
      if (raw) console.warn('[noa model]', model, 'draft_rejected');
      continue;
    }
    const editingTime = Math.min(8500, deadline - Date.now());
    if (reply.kind === 'opening' && !/(?:^|\n)\s*2[.)]/.test(reply.text) && editingTime >= 1800 && await reserveGeneration()) {
      // First contact gets an independent listening pass. Revisions need the customer's corrections.
      const review = turns.length === 1 ? [{role:'system',content:listeningEditor},{role:'user',content:reply.text}] :
        [{role:'system', content:editorVoice + '\n' + openingBrief}, ...turns,
          {role:'assistant',content:reply.text}, {role:'user',content:'עריכה סופית לפתיחה לפי בקשת הלקוח האחרונה.'}];
      const revision = await complete('openai/gpt-4.1', credential, review, AbortSignal.timeout(editingTime), editFormat).catch(() => null);
      const edited = selectEdit(revision, userMessages, previous);
      if (edited) return {reply:edited, engine:'model', kind:'opening'};
    }
    return {reply:reply.text, engine:'model', kind:reply.kind};
  }
  const fallback = houseOpening(turns, previous);
  if (fallback) return fallback;
  throw httpError(503, 'noa_inference_unavailable');
}
