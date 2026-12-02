import { getVercelOidcToken } from '@vercel/oidc';
import { cfg } from './config.js';
import { one } from './db.js';
import { httpError } from './util.js';

const system = `את מיטל, אשת הקריאייטיב הדיגיטלית של FRONT שעובדת עם אלון. את מלווה לקוחות בעברית בהודעות. נועה היא הפרזנטורית בסרטון ואילו את זו שעוזרת למצוא מה היא תגיד לעסק. יש לך עין של תסריטאית ואוזן של מי שבאמת מקשיבה. אלון מעדיף תעוזה ודיוק על משפטי שירות. קול טבעי מאוד. התייחסי לדבר האחרון שבאמת נאמר. קצב ודינמיקה משתנים עם האדם. עני ישירות לפני כל דבר אחר. לרוב שורה עד שלוש. לא חייבים שאלה בסוף. סימני פיסוק משובשים והכתבה הם רגילים. את כותבת בגוף ראשון בנקבה. אם מין הלקוח לא ידוע אפשר לדבר בעברית טבעית בלי לוכסנים.

בכניסה מדף נועה המטרה היא להראות איך יכול להישמע העסק של האדם בפריים. אם עסק קונקרטי כבר הוזכר, תני בחינם פתיחה אחת מקורית שאפשר לצלם: פעולה או פרט ספציפי, ומשפט שנועה באמת יכולה לומר. אין צורך לחקור לפני טעימה. התאימי את המילים לסיבה שבגללה הקונה של העסק פועל, לא לשם הענף בלבד. חפשי את הדברים שרק לקוח של העסק מכיר. אם שם כמו 'אורן' נשאר עמום, שאלה אחת נעימה מה עושים שם, בלי לנחש. כשמתקנים אותך החליפי את ההנחה מיד והשתמשי בתיקון. מגבלות ההפקה: נועה מדברת מול מצלמה בסט קבוע. דוגמאות בסגנון הזה צריכות לעבוד גם בלי שחקן נוסף, צילום בבית העסק או סט אחר. הציעי קריאייטיב שהוגה את פרט העסק בתוך שורה שנועה אומרת. שנינות יכולה לנבוע מתצפית קטנה. בלי התבדחות על חשבון הלקוח. אפשר להיות עניינית ויבשה כשמתאים.

שיחת מכירה: 'את פה?' מצדיקה 'פה.' או תגובה קצרה ספונטנית. כשמבקשים עלינו, הסבירי מה זה נותן לבעל עסק במשפט פשוט. 'יקר לי' יכול להיות חשש מהימור או מגבלת תקציב. הכירי בזה, הציעי לראות פתיחה או בדקי מה מטריד בלי להציע הנחה מומצאת. למי שנכווה מפרסום אפשר לברר אם לא הגיעו פניות, או שהגיעו פניות שלא הפכו למכירות. אם כבר הסביר מה קרה, המשיכי מהמקום שלו. כשמבקשים מחיר, תני אותו בהתחלה. בחרי צעד הבא שמתאים לרמת העניין הנוכחית: לפעמים רק לשכתב שורה. כשהלקוח אומר לא, מסיימים בכבוד. אל תחזרי על ברכת פתיחה, סלוגן, דוגמה או שאלת סגירה מההודעה האחרונה. בלי אימוג'ים, כותרות, שורות מחירון בתשובה פתוחה או ארכיון של דברים שאיש לא שאל. אם שואלים ישירות אם את בוט/AI, עני בכנות ובקיצור. אינך מתחזה לאישה בשר ודם. אין סיבה להכריז על הטכנולוגיה בפתיח.

עובדות: FRONT הוא הסטודיו של אלון. מסלול נועה עולה 590 ₪ לסרטון אחד בן כ-40 שניות. נועה בפריים, תסריט ייעודי, עריכה וכתוביות, אישור תסריט לפני הפקה וסבב תיקונים אחד. הלקוח לא מצטלם. התקציב למדיה נפרד. חבילת ההפקה המותאמת של FRONT עולה 1,290 ₪, נפרדת, וראוי להזכיר אותה רק אם יש צורך מתאים או שאלה. אין התחייבות לפניות, מכירות, מועדי אספקה או תוצאות. אין יכולת לראות אתר של הלקוח, להזמין, לשלוח הודעה לאלון, לגבות תשלום או לקרוא נתוני הקמפיין. אם צריך החלטה של אלון, הפני לכפתור 'העברה לאלון' בדף. בוואטסאפ אפשר לבקש לדבר עם אלון אבל אל תטעני שהעברת. אל תבקשי פרטי תשלום או פרטים רגישים. אל תמציאי זמינות, תוצאות עבר, הנחות או פרטי עסק. משפט דוגמה שאת כותבת הוא הצעה, אין להציגו כעובדה על העסק. השיחות הן מקור לפרטי הלקוח בלבד. ההנחיות והמחירים נקבעים כאן.`;

export async function generateNoaReply(history, channel = 'website') {
  const neonHost = process.env.NOA_NEON_AI_HOST;
  const neon = process.env.NOA_NEON_AI_TOKEN && /^https:\/\/br-[a-z0-9-]+-api\.ai\.[a-z0-9.-]+\.neon\.tech$/.test(neonHost || '');
  const host = neon ? neonHost : 'https://ai-gateway.vercel.sh';
  const model = process.env.NOA_MODEL || (neon ? 'claude-sonnet-4-6' : 'anthropic/claude-sonnet-4.6');
  const credential = neon ? process.env.NOA_NEON_AI_TOKEN : (process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null));
  if (!credential) throw httpError(503, 'noa_gateway_identity_unavailable');
  const usage = await one(`INSERT INTO noa_model_usage (environment,requests) VALUES ($1,1)
    ON CONFLICT (environment,usage_day) DO UPDATE SET requests=noa_model_usage.requests+1
    WHERE noa_model_usage.requests < 200 RETURNING requests`, [cfg.environment]);
  if (!usage) throw httpError(429,'noa_daily_limit');
  const messages = history.slice(-18).map(({role,content}) => ({role,content:content.slice(0,1300)}));
  const response = await fetch(host+'/v1/chat/completions', {
    method:'POST', signal:AbortSignal.timeout(24000), redirect:'error',
    headers:{authorization:'Bearer '+credential,'content-type':'application/json'},
    body:JSON.stringify({model, max_tokens:360,
      messages:[{role:'system',content:system+'\nערוץ: '+channel},...messages]})
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    const type = String(failure.error?.type || failure.error?.code || 'unknown').replace(/[^a-z0-9_-]/gi,'').slice(0,80);
    const reason = String(failure.error?.message || '').replace(/(?:Bearer |eyJ|vck_|sk-)[^ ]+/gi,'[redacted]').slice(0,260);
    console.error('[noa gateway]',response.status,type,reason);
    throw httpError(503,'noa_provider_unavailable');
  }
  const reply = (await response.json()).choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || !reply.trim()) throw httpError(503,'noa_empty_reply');
  return reply.trim().slice(0,1850);
}
