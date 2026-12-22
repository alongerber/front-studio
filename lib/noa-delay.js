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
