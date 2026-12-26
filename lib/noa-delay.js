// Human pacing for Noa: she should not answer like a robot.
// Delay = reading the customer's message + typing the reply, with jitter.
// Applied on the send/display side only — never block webhook processing
// (Meta expects a fast 200; queue the send, then pace it).
//
// WhatsApp Cloud API typing presence (for the future live sender, NOT wired
// to production here): POST /{phone-id}/messages with
//   { messaging_product:'whatsapp', status:'read', message_id,
//     typing_indicator:{ type:'text' } }
// shows "typing…" for up to ~25s or until the message is sent. Send that
// right after claiming the inbound message, sleep humanDelayMs(reply),
// then send the reply (split into bubbles with a short pause between).

export const DELAY = {
  baseMinMs: 1500,      // reading + thinking, minimum
  baseMaxMs: 3000,      // reading + thinking, maximum
  perCharMinMs: 25,     // typing speed range
  perCharMaxMs: 40,
  capMs: 8000,          // never make the customer wait longer than this
  bubblePauseMinMs: 700,
  bubblePauseMaxMs: 1400,
};

const randIn = (rand, min, max) => min + rand() * (max - min);

// Milliseconds Noa "types" before this reply appears.
// Short reply -> ~2-3s. Long script -> up to the 8s cap. Random every time.
export function humanDelayMs(text, rand = Math.random) {
  const chars = String(text || '').length;
  const base = randIn(rand, DELAY.baseMinMs, DELAY.baseMaxMs);
  const perChar = randIn(rand, DELAY.perCharMinMs, DELAY.perCharMaxMs);
  return Math.round(Math.min(DELAY.capMs, base + chars * perChar));
}

// Pause between two bubbles of one reply.
export function bubblePauseMs(rand = Math.random) {
  return Math.round(randIn(rand, DELAY.bubblePauseMinMs, DELAY.bubblePauseMaxMs));
}

// Split a long reply into 2 WhatsApp-style bubbles at a sentence boundary
// near the middle. Short replies stay one bubble. Scripts stay whole —
// a script is one piece of writing, not chat bursts.
export function splitBubbles(text, { isScript = false, minChars = 180 } = {}) {
  const t = String(text || '').trim();
  if (isScript || t.length < minChars) return [t];
  const sentences = t.match(/[^.!?…]+[.!?…]+["')\]]*\s*/g);
  if (!sentences || sentences.length < 2) return [t];
  let first = '';
  for (const s of sentences) {
    if (first.length >= t.length / 2) break;
    first += s;
  }
  const rest = t.slice(first.length).trim();
  first = first.trim();
  if (!first || !rest) return [t];
  return [first, rest];
}

// Full pacing plan for one reply: bubbles + delay before each.
export function pacingPlan(text, { isScript = false, rand = Math.random } = {}) {
  const bubbles = splitBubbles(text, { isScript });
  return bubbles.map((bubble, i) => ({
    text: bubble,
    delayMs: i === 0 ? humanDelayMs(bubble, rand) : bubblePauseMs(rand) + humanDelayMs(bubble, rand) / 2,
  })).map(b => ({ ...b, delayMs: Math.round(Math.min(DELAY.capMs, b.delayMs)) }));
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// --- WhatsApp ---
// On WhatsApp the pacing is real: blue ticks and "typing…" when her turn starts, a wait that fits what she is about
// to send, and a reply that arrives in the bubbles a person would send it in.
export const paceEnabled = () => process.env.NOA_PACING !== 'off';
// Tests run the same plan with no waiting.
const paceScale = () => { const n = Number(process.env.NOA_PACING_SCALE); return Number.isFinite(n) && n >= 0 ? Math.min(n, 2) : 1; };
// From the moment the customer's message arrived, the whole turn stays inside this, whatever the plan says.
export const paceBudgetMs = 60000;

// The bubbles of one WhatsApp reply. A script is one bubble and what she says after it another. A chat reply breaks
// where she left an empty line, into two bubbles at most. What the system writes (a price, a link) stays whole.
export function whatsappBubbles(text, mark, { split = false } = {}) {
  const whole = String(text || '');
  const cut = mark ? whole.indexOf(mark) : -1;
  if (cut >= 0) {
    const script = whole.slice(0, cut).trim(), tail = whole.slice(cut).replaceAll(mark, '').trim();
    return [{ text: script, script: true }, ...(tail ? [{ text: tail }] : [])].filter(b => b.text);
  }
  const parts = split ? whole.split(/\n[ \t]*\n/u).map(part => part.trim()).filter(Boolean) : [];
  if (parts.length < 2) return [{ text: whole.trim() }];
  return [{ text: parts[0] }, { text: parts.slice(1).join('\n\n') }];
}

// How long to wait before each bubble. The first wait is counted from the customer's message, so the time the
// answer took to write is not added on top: a short line lands a few seconds after it, a script after a writer's pause.
export function whatsappPlan(text, mark, { split = false, waited = 0, rand = Math.random } = {}) {
  const bubbles = whatsappBubbles(text, mark, { split });
  return bubbles.map((bubble, i) => {
    let wait;
    if (i === 0) {
      const target = bubble.script ? randIn(rand, 16000, 22000)
        : Math.min(9000, randIn(rand, 1800, 3200) + bubble.text.length * randIn(rand, 28, 42));
      wait = Math.max(bubble.script ? 2500 : 900, target - Math.max(0, waited));
    } else {
      wait = bubbles[i - 1].script ? randIn(rand, 2500, 4000)
        : Math.min(5000, randIn(rand, 900, 1600) + bubble.text.length * randIn(rand, 14, 22));
    }
    return { ...bubble, waitMs: Math.round(wait * paceScale()) };
  });
}
