import test from 'node:test';
import assert from 'node:assert/strict';
import { warmVoice, unpackWarmReply, warmFallback, warmNoaReply } from '../lib/noa-agent.js';
import { isSimplePriceQuestion, isNoContact, offerText } from '../lib/noa-warm.js';

test('warmVoice is a short sharp core with objection examples and hard rules', () => {
  assert.ok(warmVoice.length < 3200, 'prompt stays short: ' + warmVoice.length);
  for (const needle of ['590 ₪', 'אין הנחות', 'אין הבטחת לקוחות', 'חמישה עסקים בשבוע', 'כפל משמעות'])
    assert.ok(warmVoice.includes(needle), 'missing: ' + needle);
});

test('price and opt-out are handled deterministically, not by the model', () => {
  assert.equal(isSimplePriceQuestion('מחיר?'), true);
  assert.equal(isSimplePriceQuestion('את אלופה, מה המחיר?'), true);
  assert.match(offerText, /^590 ₪/);
  assert.equal(warmFallback({stage:'price'}), offerText + ' מה העסק שלך מוכר?');
  assert.doesNotMatch(offerText, /990|הראשונים/);
  assert.equal(isNoContact('לא מעוניין'), true);
  assert.equal(isNoContact('תפסיקי לשלוח'), true);
});

test('model cannot leak links or approval codes, and drafts need a real brief quote', () => {
  const history = [{ role: 'user', content: 'יש לי מאפייה, תכתבי תסריט לחלת שום של שישי' }];
  const bad = JSON.stringify({ reply: 'הנה https://pay.example', script: '', brief_quote: '' });
  assert.equal(unpackWarmReply(bad, history)?.invalid, true);
  const noQuote = JSON.stringify({ reply: '', script: 'מילה '.repeat(60), brief_quote: 'לא נאמר מעולם' });
  assert.equal(unpackWarmReply(noQuote, history), null);
  const ok = JSON.stringify({ reply: 'עוד לא ראית תסריט, אז המחיר באוויר. קודם קוראים בחינם. זה הדבר היחיד שמפריע, או שיש עוד משהו?', script: '', brief_quote: '', action_quote: '' });
  assert.equal(unpackWarmReply(ok, [{ role: 'user', content: 'יקר לי' }]).script, false);
});

test('warmVoice never introduces Noa as digital/AI', () => {
  assert.ok(!warmVoice.includes('פרזנטורית דיגיטלית'));
  assert.ok(warmVoice.includes('את פשוט נועה'));
  assert.ok(!warmVoice.includes('אשמח לעזור'));
});

test('the demonstration acknowledges a personal compliment without asking the model', async () => {
  const result = await warmNoaReply([{role:'user',content:'את ממש אלופה'}]);
  assert.deepEqual(result, {text:'תודה. מה העסק שלך מוכר?',script:false});
  const withBusiness = await warmNoaReply([
    {role:'user',content:'יש לי מאפייה, חלות לשישי'}, {role:'user',content:'תודה, את אלופה'}
  ]);
  assert.deepEqual(withBusiness, {text:'תודה, כיף לשמוע.',script:false});
});
