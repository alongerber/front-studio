import { handle, json, httpError } from '../lib/util.js';
import { warmNoaReply } from '../lib/noa-agent.js';
import { isSimplePriceQuestion, offerText, isNoContact, isOptOut, asksIfAI, aiDisclosure, handoffReason } from '../lib/noa-warm.js';

// Preview-only sandbox for Alon to chat with the new Noa.
// No WhatsApp send, no payment, no DB writes. Disabled in production.
export const config = { maxDuration: 30 };
export const POST = handle(async request => {
  if (process.env.VERCEL_ENV === 'production') throw httpError(404, 'not_found');
  const body = await request.json().catch(() => ({}));
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter(t => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
    .slice(-12)
    .map(t => ({ role: t.role, content: t.content.slice(0, 1250) }));
  const latest = history.at(-1);
  if (!latest || latest.role !== 'user') throw httpError(400, 'no_message');
  if (isOptOut(latest.content)) return json({ reply: 'הדגמה בלבד. בוואטסאפ בקשת הסרה עוצרת את המענה.', script: false });
  if (handoffReason(latest.content)) return json({ reply: 'הדגמה בלבד. בוואטסאפ הבקשה נשמרת לטיפול בכתב של אלון.', script: false });
  if (isNoContact(latest.content)) return json({ reply: 'הבנתי. אני עוצרת כאן.', script: false });
  if (isSimplePriceQuestion(latest.content)) return json({ reply: offerText + ' מה העסק מוכר?', script: false });
  if (asksIfAI(latest.content)) return json({ reply: aiDisclosure, script: false });
  const result = await warmNoaReply(history);
  if (!result) return json({ reply: 'מנוע השיחה כרגע לא זמין בהדגמה. אפשר לנסות שוב בהמשך.', script: false, fallback: true });
  return json({ reply: result.text, script: result.script });
});
