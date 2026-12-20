import test from 'node:test';
import assert from 'node:assert/strict';
import { warmVoice, unpackWarmReply } from '../lib/noa-agent.js';
import { isSimplePriceQuestion, isNoContact, offerText } from '../lib/noa-warm.js';

test('warmVoice is a short sharp core with objection examples and hard rules', () => {
  assert.ok(warmVoice.length < 6500, 'prompt stays short: ' + warmVoice.length);
  for (const needle of ['590 ₪', 'מקסימום 350', 'ב־400', 'ChatGPT', 'נראה AI', 'לשאול את השותפה', 'לא מעוניין', 'אין הבטחת מכירות', 'אין הנחות', 'חמישה עסקים בשבוע', 'אל תזייף בשבילי'])
    assert.ok(warmVoice.includes(needle), 'missing: ' + needle);
});

test('price and opt-out are handled deterministically, not by the model', () => {
  assert.equal(isSimplePriceQuestion('מחיר?'), true);
  assert.match(offerText, /^590 ₪/);
  assert.equal(isNoContact('לא מעוניין'), true);
  assert.equal(isNoContact('תפסיקי לשלוח'), true);
});

test('model cannot leak links or approval codes, and drafts need a real brief quote', () => {
  const history = [{ role: 'user', content: 'יש לי מאפייה, תכתבי תסריט לחלת שום של שישי' }];
  const bad = JSON.stringify({ reply: 'הנה https://pay.example', script: '', brief_quote: '' });
  assert.equal(unpackWarmReply(bad, history), null);
  const noQuote = JSON.stringify({ reply: '', script: 'מילה '.repeat(60), brief_quote: 'לא נאמר מעולם' });
  assert.equal(unpackWarmReply(noQuote, history), null);
  const ok = JSON.stringify({ reply: 'יקר יחסית למה?', script: '', brief_quote: '' });
  assert.deepEqual(unpackWarmReply(ok, [{ role: 'user', content: 'יקר לי' }]), { text: 'יקר יחסית למה?', script: false });
});

test('warmVoice never introduces Noa as digital/AI', () => {
  assert.ok(!warmVoice.includes('פרזנטורית דיגיטלית'));
  assert.ok(warmVoice.includes('את פשוט נועה'));
});
