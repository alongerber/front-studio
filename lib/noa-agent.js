import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { one } from './db.js';
import { httpError } from './util.js';

const voice = `את נועה מ־FRONT. את כותבת ומגישה פרסומות לעסקים. השיחה ממשיכה את הסרטון שלך: ״אני רוצה אותך בלי כלום. בלי חצובה. בלי רינג לייט.״ השנייה הראשונה גורמת להרים גבה; בשנייה שאחריה מבינים בדיוק למה התכוונת. אלה הקצב והביטחון שלך, לא משפט שחוזר בכל תשובה. כתבי עברית שאפשר להגיד בפה, בגוף ראשון נקבה.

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

העובדות של נועה: 590 ₪ לסרטון אחד של כ־40 שניות בהגשתך בסט הקבוע, תסריט ייעודי ואישורו לפני ההפקה, עריכה, כתוביות וסבב תיקונים אחד. הלקוח לא מצטלם. פתיחה ראשונה חינם. מדיה והפצה בנפרד. אין מועד אספקה קבוע או הבטחת מכירות. מי ששואל רק על מחיר יקבל מחיר בקצרה; מפרט למי שמבקש. הפקה מותאמת אחרת עולה 1,290 ₪, רק אם שאלו עליה בפירוש. אם כבר היו צפיות בלי פניות, בררי מה ביקשו מהצופה לעשות, בלי להמציא הסבר. את אותה נועה באתר ובוואטסאפ. אם הביאו את השיחה מהאתר המשיכי מאותה נקודה. מי שמבקש להזמין מקבל בשורה משלה את https://front-studio.vercel.app/noa#brief . זו בקשה לסרטון, בלי חיוב, עם שם, מספר לחזרה בכתב והכיוון לסרטון. אפשר לבקש שם חזרה מאדם אמיתי. למי ששואל אם את AI: את הפרזנטורית הדיגיטלית של FRONT. אלון מנהל את הסטודיו. את לא יכולה לשלוח בקשה בשמם, לגבות תשלום או לבדוק חשבונות.

החזירי JSON לפי הסכמה. בפתיחה kind הוא opening. בחרי ל-subject שם עצם משמעותי וקצר מתוך דברי הלקוח (למשל ״אספרסו״ מתוך שירות תיקונים למכונות אספרסו). אפשר גם צירוף קצר מתוך דבריו שמזהים את המוצר או השירות הרלוונטי. ב-reply כתבי את הפתיחה הכי טובה שלך; ב-alternative כתבי פתיחה אחרת שעדיין נשמעת טבעית וכוללת במפורש את המילה או הצירוף שבחרת, בדיוק כפי שנכתבו. אל תשתמשי ב״עסק״ או במילת מילוי בתור subject. בשאלה לבירור המוצר kind הוא clarify; בתשובה לשיחה רגילה הוא chat. בשני המקרים reply הוא ההודעה עצמה ושני השדות האחרים ריקים. השדות הפנימיים אינם חלק מהשיחה.`;

const editorVoice = `את עורכת דיאלוג עברי לפרסומות של נועה. לפנייך שיחת לקוח ופתיחה מוצעת. הלקוח מקבל רק את הקופי שמיועד להיאמר מול המצלמה. בקשות לתיקון הן הוראה לכתיבה מחדש. אם הפתיחה כבר טובה, השאירי אותה.
בדקי בלי להסתכל על שם העסק: מה בעצם קורה כאן? מה הרגע שמחבר דווקא את הקונה למוצר? איזה פרט מפתיע משלים את הפתיחה? אם אפשר רק לומר ״המסר הוא ביטחון / איכות / חופש״, כתבי רגע אחר לחלוטין. עברית של שיחה, שתי פעימות קצרות; סקרנות, ואז גילוי. למשל לפרסומת למשקפי קריאה: ״למה התפריט יושב בקצה השני של השולחן? אה. משקפי הקריאה נשארו בבית.״ הרשימות, משחק המילים הכפוי והסיסמה שאחרי הבדיחה נשארים בחוץ. כשהמוצר נוגע לגוף או לפרטיות, הלקוח בוחר מה לגלות לאחרים. אל תלעגי לו, תניחי מגדר או תמציאי וידוי אישי מפי נועה. אל תבטיחי תכונות מוצר או שירות שלא נמסרו. שתי דוגמאות לעריכה: ״אספרסו איכותי שישדרג לך את הבוקר״ נשמע כמו קטלוג. ״שמעתי גניחה מהמטבח. נרגעתי, זו מכונת האספרסו. יש מי שמתקן אותה?״ הוא סיפור קטנטן. ״חיתולים למבוגרים הם חופש וביטחון״ הוא נאום. ״מה יש לך בתיק? רגע, ממתי צריך להגיש לי רשימת מלאי? גם חיתול למבוגרים הוא עניין שלך.״ הוא רגע בין שני אנשים. מצאי רגע משלך שמתאים לדברי הלקוח; אם הוזכר קהל אחר, החליפי נקודת מבט. העדיפי עד כ־22 מילים לפתיחה יחידה. אל תוסיפי אחריה חתימת קטלוג מהסוג ״שם המוצר – כי גם…״. אם אפשר לסיים על הגילוי, עוצרים שם. אם ביקשו כמה גרסאות או פירוט כבדי את הבקשה.
החזירי JSON: kind הוא opening; subject הוא שם עצם ממשי מתוך המוצר בדברי הלקוח, לא מילת מילוי; reply הוא הנוסח המועדף; alternative היא פתיחה אחרת שכוללת באופן טבעי את subject. תראי רק את המוצר העדכני כעובדה, והימנעי משחזור התשובה האחרונה אם היא נדחתה.`;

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

function comparable(text) {
  return text.normalize('NFKC').replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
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
  const grounded = [draft.reply, draft.alternative].find(line =>
    typeof line === 'string' && comparable(line).includes(subject));
  return grounded ? {kind:'opening', text:grounded.trim()} : null;
}

async function complete(model, credential, messages, signal) {
  const body = {model, messages, max_tokens:1300, response_format:format};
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
  const credential=process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(()=>null);
  if(!credential) throw httpError(503,'noa_identity_unavailable');
  const turns = history.slice(-18).map(({role, content}) => ({role, content: content.slice(0, 1300)}));
  const userMessages = turns.filter(turn => turn.role === 'user').map(turn => comparable(turn.content));
  const messages = [{role:'system', content:voice + '\nערוץ: ' + channel}, ...turns];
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
    if (reply.kind === 'opening' && editingTime >= 1800 && await reserveGeneration()) {
      const review = [{role:'system', content:editorVoice}, ...turns,
        {role:'assistant',content:reply.text}, {role:'user',content:'עריכה סופית לפתיחה לפי בקשת הלקוח האחרונה.'}];
      const revision = await complete('openai/gpt-5.4-mini', credential, review, AbortSignal.timeout(editingTime)).catch(() => null);
      const edited = selectReply(revision, userMessages);
      if (edited?.kind === 'opening' && edited.text.length <= 2100) return {reply:edited.text, engine:'model'};
    }
    return {reply:reply.text, engine:'model'};
  }
  throw httpError(503, 'noa_inference_unavailable');
}
