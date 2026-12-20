import { handle, json, httpError } from '../lib/util.js';
import { warmNoaReply } from '../lib/noa-agent.js';
import { isSimplePriceQuestion, offerText, isNoContact } from '../lib/noa-warm.js';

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

export const POST = handle(async request => {
  if (process.env.VERCEL_ENV === 'production') throw httpError(404, 'not_found');
  const body = await request.json().catch(() => ({}));
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter(t => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
    .slice(-12)
    .map(t => ({ role: t.role, content: t.content.slice(0, 1250) }));
  const latest = history.at(-1);
  if (!latest || latest.role !== 'user') throw httpError(400, 'no_message');
  if (isNoContact(latest.content)) {
    const reply = 'בסדר גמור, עוצרת כאן. אם יום אחד תרצה תסריט חינם לעסק, אתה יודע איפה אני.';
    logTestChat(history, reply, false);
    return json({ reply, script: false });
  }
  if (isSimplePriceQuestion(latest.content)) {
    const reply = offerText + ' מה העסק מוכר?';
    logTestChat(history, reply, false);
    return json({ reply, script: false });
  }
  const result = await warmNoaReply(history);
  if (!result) {
    const reply = 'שמעתי אותך, אבל כרגע אין לי חיבור למודל (יתרת AI Gateway). זה לא אתה ולא העסק — ברגע שהיתרה תתמלא אענה בדיוק מהנקודה הזו.';
    logTestChat(history, reply, false);
    return json({ reply, script: false, fallback: true });
  }
  logTestChat(history, result.text, result.script);
  return json({ reply: result.text, script: result.script });
});
