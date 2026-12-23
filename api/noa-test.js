import { handle, json, httpError } from '../lib/util.js';
import { warmNoaReply, reviewWarmSalesReply } from '../lib/noa-agent.js';
import { isNoContact, isOptOut, handoffReason, isPlainYes, launchPriceText } from '../lib/noa-warm.js';
import { warmState } from '../lib/noa-warm-core.js';
import { pacingPlan } from '../lib/noa-delay.js';

// Preview-only sandbox for Alon to chat with the new Noa.
// No WhatsApp sends or payments. Disabled in production.
// The preview simulates approval without issuing a payable link.
export const config = { maxDuration: 30 };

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
    .slice(-60)
    .map(t => ({ role: t.role, content: t.content.slice(0, 1250) }));
  const latest = history.at(-1);
  if (!latest || latest.role !== 'user') throw httpError(400, 'no_message');
  if (isOptOut(latest.content)) return paced('הדגמה בלבד. בוואטסאפ בקשת הסרה עוצרת את המענה.', false);
  if (handoffReason(latest.content)) return paced('הדגמה בלבד. בוואטסאפ הבקשה נשמרת לטיפול בכתב של אלון.', false);
  if (isNoContact(latest.content)) return paced('עוצרת כאן. אם תרצה לחזור לזה בהמשך, אני פה.', false);
  const state = warmState(history);
  if (isPlainYes(latest.content) && state.brief.lastDraft >= 0 && state.brief.lastDraft === state.history.length - 2)
    return paced(launchPriceText + '. בהדגמה השלב הבא הוא קישור לתשלום. התסריט שאישרת הוא זה שנפיק.', false);
  const result = await reviewWarmSalesReply(history,await warmNoaReply(history),{isTest:true});
  return paced(result.text, result.script, { review:result.review,
    ...(result.reason ? { fallback:true, reason:result.reason, checks:result.checks } : {}) });
});
