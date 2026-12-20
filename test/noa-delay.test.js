import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DELAY, humanDelayMs, bubblePauseMs, splitBubbles, pacingPlan } from '../lib/noa-delay.js';

test('delay: short reply is quick, long reply slower, cap respected', () => {
  const short = humanDelayMs('הבנתי. מי מזמין אצלכם?', () => 0.5);
  const long = humanDelayMs('א'.repeat(400), () => 0.5);
  assert.ok(short >= DELAY.baseMinMs && short < 4000, 'short: ' + short);
  assert.ok(long > short, `long ${long} > short ${short}`);
  assert.ok(long <= DELAY.capMs, 'cap: ' + long);
  assert.equal(humanDelayMs('א'.repeat(5000), () => 1), DELAY.capMs);
});

test('delay: jitter — not fixed, not predictable', () => {
  const text = 'ספר לי קצת יותר על העסק, מי הלקוח הטיפוסי שלך?';
  const samples = new Set(Array.from({ length: 30 }, () => humanDelayMs(text)));
  assert.ok(samples.size > 10, 'varied samples: ' + samples.size);
  for (const s of samples) assert.ok(s >= DELAY.baseMinMs && s <= DELAY.capMs);
});

test('delay: empty/short text still has reading time', () => {
  assert.ok(humanDelayMs('', () => 0) >= DELAY.baseMinMs);
  assert.ok(bubblePauseMs(() => 0) >= DELAY.bubblePauseMinMs);
  assert.ok(bubblePauseMs(() => 1) <= DELAY.bubblePauseMaxMs);
});

test('bubbles: short stays one, long splits at sentence, script stays whole', () => {
  assert.deepEqual(splitBubbles('יקר יחסית למה?'), ['יקר יחסית למה?']);
  const long = 'שמעתי אותך, וזה בדיוק מה שקורה להרבה בעלי עסקים שמנסים לבד. ' +
    'הלקוח רואה סרטון אחד, לא מבין מה אתה מוכר, וממשיך הלאה תוך שלוש שניות. ' +
    'בגלל זה הפתיחה היא כל המשחק, ושם אני נכנסת לתמונה.';
  const parts = splitBubbles(long);
  assert.equal(parts.length, 2, parts.join(' | '));
  assert.equal(parts.join(' '), long);
  assert.deepEqual(splitBubbles(long, { isScript: true }), [long]);
});

test('pacing plan: delays per bubble within bounds', () => {
  const plan = pacingPlan('הבנתי אותך לגמרי, זה קורה להרבה עסקים בתחום שלך. ' +
    'השאלה היא לא אם הלקוחות מגיעים, אלא מה הם רואים בשלוש השניות הראשונות. ' +
    'ספר לי מה קורה אצלך היום כשמישהו נכנס לעמוד.', { rand: () => 0.5 });
  assert.ok(plan.length >= 1);
  for (const b of plan) {
    assert.ok(b.text.length > 0);
    assert.ok(b.delayMs >= DELAY.bubblePauseMinMs && b.delayMs <= DELAY.capMs, 'delay ' + b.delayMs);
  }
});
