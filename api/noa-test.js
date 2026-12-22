import { handle, json, httpError } from '../lib/util.js';
import { warmNoaReply } from '../lib/noa-agent.js';
import { isSimplePriceQuestion, offerText, isNoContact, isOptOut, asksIfAI, aiDisclosure, handoffReason } from '../lib/noa-warm.js';
import { pacingPlan } from '../lib/noa-delay.js';

// Preview-only sandbox for Alon to chat with the new Noa.
// No WhatsApp send, no payment, no DB writes. Disabled in production.
// Each test turn is written to the Vercel runtime log as one structured
// "[noa test chat]" JSON line (history + reply), so Alon can review his
// test conversations afterwards. Preview only: production returns 404.
export const config = { maxDuration: 30 };

function logTestChat(history, reply, script) {
  try {
    console.info('[noa test chat]', JSON.stringify({
      at: new Date().toISOString(),
      history,
      reply,
      script: Boolean(script),
    }));
  } catch { /* logging must never break the reply */ }
}

// Reply + human pacing plan (bubbles with typing delays) for the test page.
// The delay is applied client-side on display; the API itself stays fast.
function paced(reply, script, extra = {}) {
  return json({ reply, script: Boolean(script), bubbles: pacingPlan(reply, { isScript: Boolean(script) }), ...extra });
}

export const POST = handle(async request => {
  if (process.env.VERCEL_ENV === 'production') throw httpError(404, 'not_found');
  const body = await request.json().catch(() => ({}));
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter(t => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
    .slice(-12)
    .map(t => ({ role: t.role, content: t.content.slice(0, 1250) }));
  const latest = history.at(-1);
  if (!latest || latest.role !== 'user') throw httpError(400, 'no_message');
  if (isOptOut(latest.content)) return paced('הדגמה בלבד. בוואטסאפ בקשת הסרה עוצרת את המענה.', false);
  if (handoffReason(latest.content)) return paced('הדגמה בלבד. בוואטסאפ הבקשה נשמרת לטיפול בכתב של אלון.', false);
  if (asksIfAI(latest.content)) return paced(aiDisclosure, false);
  if (isNoContact(latest.content)) {
    const reply = 'בסדר גמור, עוצרת כאן. אם יום אחד תרצה תסריט חינם לעסק, אתה יודע איפה אני.';
    logTestChat(history, reply, false);
    return paced(reply, false);
  }
  if (isSimplePriceQuestion(latest.content)) {
    const reply = offerText + ' מה העסק מוכר?';
    logTestChat(history, reply, false);
    return paced(reply, false);
  }
  const result = await warmNoaReply(history);
  if (!result) {
    const reply = 'שמעתי אותך, אבל כרגע אין לי חיבור למודל. זה לא אתה ולא העסק — נסה שוב בעוד רגע ואענה בדיוק מהנקודה הזו.';
    logTestChat(history, reply, false);
    return paced(reply, false, { fallback: true });
  }
  logTestChat(history, result.text, result.script);
  return paced(result.text, result.script);
});
