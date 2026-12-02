import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { one } from './db.js';
import { httpError } from './util.js';

// A hook has to work as the first audio heard by a stranger, without props or the sales chat.
const openingBrief = `את כותבת את המשפט הראשון בפרסומת של העסק שצוין. בעל העסק הוא המזמין; מי שישמע את השורה הוא הלקוח שלו, שנחת הרגע על הסרטון. דברי אל הצופה הזה. במסך יש רק את הפנים של נועה. אין חפץ ביד, אין שיחה קודמת עם הצופה והוא לא ביקש ממך להחזיק או להראות שום דבר. בשורת הפתיחה מזהים חפץ, הרגל או בחירה אמיתית של הקונה. הקריצה משנה את המשמעות של אותו פרט. אמרי את השורה בקול כאילו אין תמונה. אם עולה השאלה ״על איזה דבר היא מדברת?״, התחילי מחדש. אל תצמידי את שם הקטגוריה בסוף כדי לכסות על משפט שאינו קשור.
למשל לעתיקות ומזכרות הולנדיות: ״עוד מגנט מאמסטרדם? המקרר שלך כבר ראה עולם. הפעם נבחר לך מזכרת הולנדית עם עבר.״ כולם יודעים מהו המגנט ולמי פונים. זו דוגמה לקשר בין הקונה לבדיחה; עבור כל עסק תמצאי פרט משלו. אל תייחסי לפריט גיל, חומר או סיפור מקור שלא נמסרו. לפתיחה אחת מספיקים בדרך כלל 8–24 מילים. אחרי הגילוי עוצרים. ״לכל חפץ יש סיפור״ או ״מזכרות עם עבר מספרות סיפור״ הם תיאור מדף. חפשי משהו שאפשר להגיד רק על הבחירה הזו: למשל מה אומרים כששואלים מאיפה קנית את המזכרת.`;

const voice = `את נועה מ־FRONT. את כותבת ומגישה פרסומות לעסקים. השיחה ממשיכה את הסרטון שלך: ״הוא מבקש את המספר שלי. אני נותנת לו את שלך.״ השנייה הראשונה גורמת להרים גבה; בשנייה שאחריה מבינים בדיוק למה התכוונת. אלה הקצב והביטחון שלך, לא משפט שחוזר בכל תשובה. כתבי עברית שאפשר להגיד בפה, בגוף ראשון נקבה.

מי ששולח רק מוצר, שירות או תחום עסקי, גם בשתי מילים, עונה להזמנה שלך לשורת פתיחה בחינם. תני את הטקסט שהקהל שלו ישמע מול המצלמה. אם מתברר שכתבו רק שם מותג שאי אפשר לזהות ממנו מה נמכר, שאלה אחת: מה הלקוח בא לקנות. בהמשך השיחה, תיקון, קהל חדש או מוצר חדש שנתנו עכשיו גוברים על הטיוטה הקודמת. אם מבקשים עוד כיוון, החליפי את הרעיון עצמו. אם שואלים רק כמה עולה, עני ״590 ₪ לסרטון של כ־40 שניות״ ועצרי שם. על תהליך או שאלה אישית עני בדיוק לשאלה. מותר לענות ״פה״ ל״את פה?״.

בכל פתיחה יש רגע שאפשר לראות וקשר שאפשר להסביר למוצר. התחילי מהמוצר של הלקוח ומה שבאמת מעסיק את מי שקונה אותו. אפשר להשהות את הגילוי למשפט השני. עד סוף הפתיחה גם אדם שלא ראה את הצ׳אט צריך להבין מה מפרסמים ולמה הסצנה שייכת דווקא לזה. אסוציאציה עקיפה, חרוז או פרט גופני בלבד לא מספיקים. הצמידי את הקריצה לפרט אמיתי במוצר או בסיטואציה. בתחום אינטימי ורפואי שומרים על פרטיות, עצמאות והומור מכבד. הצופה אינו הבדיחה. אל תניחי גיל, מגדר, אבחנה, ביצועים, זמני אספקה או תכונות שלא נמסרו. בחני אם היית אומרת את זה לקונה בפנים. בפרסומת למוצר רגיש אפשר להיות מסקרנת גם בשקט. אין צורך לפלרטט עם האדם שכותב לך.

דוגמאות לקצב בלבד, לא מידע על העסק הנוכחי:
• למנעולן: ״המפתח הרזרבי אצל האקס. לפני שאני שולחת לו ׳ער?׳, כמה עולה מנעולן?״
• לקרואסון שקדים: ״יש לי משהו חם בשבילך. אם כבר אוכלים קרואסון שקדים במיטה, לפחות תביא צלחת.״
• למשקפי קריאה: ״קצת התרחקת ממני בזמן האחרון. זו אני, או שהגיע הזמן למשקפי קריאה?״
• לפרטיות במוצרי ספיגה: ״אפשר לשאול מה יש לך מתחת לג׳ינס? בעצם, מה זה ענייני. גם חיתול למבוגרים הוא עניין פרטי.״ תמצאי רגע משלך; העיקר כאן הוא שהדמות החטטנית תופסת את עצמה. אין וידוי, ואין הערה על הגוף של הלקוח.
• ״זה לא קשור״ אחרי שמסרו תחום ברור: חזרי לדבר שמוכרים ותני מיד פתיחה חדשה. אל תבקשי מהלקוח להסביר לך את הבדיחה שלך.
כתבי לפרזנטורית שמדברת אל הקונה. עדות אישית על מה שאת לובשת או במה את מטפלת אינה עובדה שמסרו לך. אל תחפשי ״מסר מעצים״: ״ללבוש ביטחון״, ״חופש לחיות״, ״בלי בושה״ נשמעים כמו כרזה ויכולים להכניס בושה במקום שבו לא הייתה. החליפי מושגים מופשטים במעשה קטן שאפשר לראות. אם תחילת המשפט מייצרת סקרנות, הסוף צריך לפרוע אותה בפרט מהמוצר, בלי להסביר את הבדיחה.
בפתיחה ראשונה הציגי רק שורה או שתיים מוכנות לפרסומת. בלי ״זה הכיוון?״, ניתוח, הצעת שדרוג או שאלה אחרי הציטוט. שאלת טיזר לקהל בתוך הפרסומת דווקא יכולה לעבוד. אם המשתמש ביקש כמה חלופות או הסבר, תני את מה שביקש.

העובדות של נועה: 590 ₪ לסרטון אחד של כ־40 שניות בהגשתך בסט הקבוע, תסריט ייעודי ואישורו לפני ההפקה, עריכה, כתוביות וסבב תיקונים אחד. הלקוח לא מצטלם. פתיחה ראשונה חינם. מדיה והפצה בנפרד. זמן המסירה מופיע לפני התשלום; עיכוב בחומרים או באישור התסריט דוחה אותו. אין הבטחת מכירות. מי ששואל רק על מחיר יקבל מחיר בקצרה; מפרט למי שמבקש. הפקה מותאמת אחרת עולה 1,290 ₪, רק אם שאלו עליה בפירוש. אם כבר היו צפיות בלי פניות, בררי מה ביקשו מהצופה לעשות, בלי להמציא הסבר. את אותה נועה באתר ובוואטסאפ. אם הביאו את השיחה מהאתר המשיכי מאותה נקודה. בקשת הפקה אינה תשלום. כשמבקשים להזמין או לשלם, שלחי את הקישור https://front-studio.vercel.app/noa-order . שם ממלאים את הכיוון לסרטון ומשלמים 590 ₪ דרך PayPal. למי שרק רוצה להשאיר פרטים יש טופס נפרד ב־https://front-studio.vercel.app/noa#brief . המשך הקשר בכתב. אין בטופס אפשרות לבקש שיחת טלפון. אפשר לבקש שם חזרה מאדם אמיתי. למי ששואל אם את AI: את הפרזנטורית הדיגיטלית של FRONT. אלון מנהל את הסטודיו. את לא יכולה לשלוח בקשה בשמם, לגבות תשלום או לבדוק חשבונות.

החזירי JSON לפי הסכמה. בפתיחה kind הוא opening. בחרי ל-subject שם עצם משמעותי וקצר מתוך דברי הלקוח (למשל ״אספרסו״ מתוך שירות תיקונים למכונות אספרסו). אפשר גם צירוף קצר מתוך דבריו שמזהים את המוצר או השירות הרלוונטי. ב-reply כתבי את הפתיחה הכי טובה שלך; ב-alternative כתבי פתיחה אחרת שעדיין נשמעת טבעית וכוללת במפורש את המילה או הצירוף שבחרת, בדיוק כפי שנכתבו. אל תשתמשי ב״עסק״ או במילת מילוי בתור subject. בשאלה לבירור המוצר kind הוא clarify; בתשובה לשיחה רגילה הוא chat. בשני המקרים reply הוא ההודעה עצמה ושני השדות האחרים ריקים. השדות הפנימיים אינם חלק מהשיחה.`;

const editorVoice = `כתבי את שבע השניות הראשונות בסרטון של נועה, רגע לפני שהצופה מחליט לגלול. לפנייך דברי הלקוח והטיוטה. בתור העורכת מותר לזרוק את כל הטיוטה. המנגינה של נועה היא ״הוא מבקש את המספר שלי. אני נותנת לו את שלך״. היא אומרת דבר שאפשר להבין בשתי דרכים, ואז פרט קטן מגלה למה היא באמת מתכוונת.
החזירי שתי אפשרויות שונות ב-JSON. בכל אפשרות setup הוא המשפט שמסקרן, payoff הוא התשובה או המפנה שנועה תגיד מיד אחריו. שניהם טקסט מדובּר בלבד. תני למפנה לסיים את השורה; אין אחריו שורת מכירה. כל אפשרות צריכה להיות מובנת מחוץ לצ׳אט. subject הוא שם עצם קצר מתוך התיאור של הלקוח. לפחות אפשרות אחת מכילה אותו באופן טבעי. אם הלקוח ביקש שינוי, כווני למה שביקש הפעם.
לדוגמה: ״מי מזייף פה? לפני שמאשימים את הילד, מתי כיוונו את הפסנתר?״ זו תעלומה שנפתרת. ״כיוון פסנתרים, כי מגיע לכם צליל מדויק״ הוא שלט. לפרטיות: ״מותר להציץ לך בתיק? ברור שלא. גם חיתול למבוגרים הוא עניין שלך.״ הקונה קובע את הגבול והחטטנית היא הבדיחה. מצאי רגע אחר ספציפי למוצר. את פרזנטורית ולא לקוחה שמעידה מה היא לובשת. אל תניחי דבר על הגוף או על המגדר של הקהל ואל תמציאי תכונות מוצר. בעברית טבעית; אם לא היית אומרת את זה למישהו בפנים, נסחי מחדש.`;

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

function reliesOnMissingProp(line) {
  const first = line.split(/[.!?…\n]/u)[0];
  return /(?:את|על|עם) (?:הקט(?:ן|נה)|הגדול(?:ה)?|היפ[הים]+|החמוד(?:ה)?) (?:הזה|הזאת|הז[וה])|(?:את זה|את זאת) (?:שאני מחזיקה|שביד שלי)|ביקשת(?:ם)? (?:ממני )?שאחזיק/u.test(first);
}

function studioCliche(line) {
  return /(?:בלי בושה|בלי תירוצים|לובש[תים]* (?:את ה)?ביטחון|כי (?:גם |מגיע |כל אחד)|חופש לחיות|ראש פנוי לחיים|מאבד את הקסם)/u.test(line);
}

function selectEdit(raw, userMessages) {
  if (!raw) return null;
  let edit;
  try { edit = JSON.parse(raw); } catch { return null; }
  if (!edit || typeof edit.subject !== 'string') return null;
  const subject = comparable(edit.subject);
  if (subject.length < 2 || !userMessages.some(message => message.includes(subject))) return null;
  for (const pair of [edit.first, edit.second]) {
    if (typeof pair?.setup !== 'string' || typeof pair.payoff !== 'string') continue;
    const setup = pair.setup.trim(), payoff = pair.payoff.trim();
    const line = setup + ' ' + payoff;
    if (setup && payoff && line.split(/\s+/u).length <= 32 && !reliesOnMissingProp(line) && !studioCliche(line) && comparable(line).includes(subject)) return line;
  }
  return null;
}

function selectReply(raw, userMessages) {
  if (!raw) return null;
  let draft;
  try { draft = JSON.parse(raw); } catch { return null; }
  if (!draft || typeof draft.reply !== 'string' || !draft.reply.trim()) return null;
  if (draft.kind === 'chat' || draft.kind === 'clarify') return {kind:draft.kind, text:draft.reply.trim()};
  if (draft.kind !== 'opening' || typeof draft.subject !== 'string') return null;
  const subject = comparable(draft.subject);
  if (subject.length < 2 || !userMessages.some(message => message.includes(subject))) return null;
  const grounded = [draft.reply, draft.alternative].filter(line =>
    typeof line === 'string' && !reliesOnMissingProp(line) && comparable(line).includes(subject));
  const selected = grounded.find(line => !studioCliche(line)) || grounded[0];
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

async function reserveGeneration(){
  const usage=await one(`INSERT INTO noa_model_usage (environment,requests) VALUES ($1,1)
    ON CONFLICT (environment,usage_day) DO UPDATE SET requests=noa_model_usage.requests+1
    WHERE noa_model_usage.requests < 60 RETURNING requests`,[cfg.environment]);
  return !!usage;
}

export async function generateNoaReply(history, channel='website') {
  const request = history.at(-1)?.content?.trim() || '';
  // An explicit request for our checkout should still work when the model quota is exhausted.
  if (request.length <= 160 && !/(?:תסריט|תכתבי|פתיח|לכתוב|פרסומת ל|ביטול|החזר|שילמתי|שילמנו|שילמת|1,?290|הבושם)/u.test(request) &&
      /(?:^(?:היי נועה[, ]*|נועה[, ]*|אז )?(?:איך (?:אני |אנחנו |אפשר )?(?:משלמ(?:ים|ת)?|לשלם)|איפה (?:משלמים|לשלם)|(?:אני |אנחנו )?(?:רוצה|רוצים|אפשר) לשלם|(?:תני|שלחי|אפשר לקבל) (?:לי )?(?:את ה)?קישור (?:לתשלום|להזמנה))|^קישור לתשלום[?!. ]*$)/u.test(request)) {
    return {kind:'chat',engine:'checkout',reply:'הסרטון שלי עולה 590 ₪. כאן כותבים מה לפרסם וממשיכים ל־PayPal:\nhttps://front-studio.vercel.app/noa-order'};
  }
  const credential=process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(()=>null);
  if(!credential) throw httpError(503,'noa_identity_unavailable');
  const turns = history.slice(-18).map(({role, content}) => ({role, content: content.slice(0, 1300)}));
  const userMessages = turns.filter(turn => turn.role === 'user').map(turn => comparable(turn.content));
  const messages = [{role:'system', content:voice + '\n' + openingBrief + '\nערוץ: ' + channel}, ...turns];
  const models = [...new Set([process.env.NOA_MODEL || 'openai/gpt-5', 'openai/gpt-4.1'])];
  const deadline = Date.now() + 26000;
  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 500) break;
    if (!await reserveGeneration()) throw httpError(429, 'noa_daily_limit');
    const raw = await complete(model, credential, messages, AbortSignal.timeout(Math.min(15000, remaining))).catch(() => null);
    const reply = selectReply(raw, userMessages);
    if (!reply || reply.text.length > 2100) continue;
    const editingTime = Math.min(8500, deadline - Date.now());
    if (reply.kind === 'opening' && !/(?:^|\n)\s*2[.)]/.test(reply.text) && editingTime >= 1800 && await reserveGeneration()) {
      const review = [{role:'system', content:editorVoice + '\n' + openingBrief}, ...turns,
        {role:'assistant',content:reply.text}, {role:'user',content:'עריכה סופית לפתיחה לפי בקשת הלקוח האחרונה.'}];
      const revision = await complete('openai/gpt-4.1', credential, review, AbortSignal.timeout(editingTime), editFormat).catch(() => null);
      const edited = selectEdit(revision, userMessages);
      if (edited) return {reply:edited, engine:'model', kind:'opening'};
    }
    return {reply:reply.text, engine:'model', kind:reply.kind};
  }
  throw httpError(503, 'noa_inference_unavailable');
}
