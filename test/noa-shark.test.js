import test from 'node:test';
import assert from 'node:assert/strict';
import { warmVoice, unpackWarmReply, warmNoaReply } from '../lib/noa-agent.js';
import { aiDisclosure, isSimplePriceQuestion, isNoContact, offerText } from '../lib/noa-warm.js';

test('warm voice guides short native language, accurate production and the approved offer', () => {
  assert.ok(warmVoice.length < 3200);
  for (const line of ['ערך לפני מחיר','590 ₪ במקום 990 ₪ לעשרת העסקים הראשונים','כפל משמעות','ציטוט אמיתי ומאושר'])
    assert.ok(warmVoice.includes(line), line);
  assert.doesNotMatch(warmVoice,/חמישה עסקים בשבוע|אני מצלמת בעצמי/u);
});

test('direct price, compliments and identity do not require a model', async () => {
  assert.equal(isSimplePriceQuestion('מחיר?'),true);
  assert.equal(isSimplePriceQuestion('את אלופה, מה המחיר?'),true);
  assert.equal((await warmNoaReply([{role:'user',content:'את אלופה, מה המחיר?'}])).text,offerText);
  assert.equal((await warmNoaReply([{role:'user',content:'את אמיתית?'}])).text,aiDisclosure);
  assert.equal(isNoContact('לא מעוניין'),true);
  assert.equal(isNoContact('תפסיקי לשלוח'),true);
});

test('model output cannot bypass script shape, exact brief or payment gates', () => {
  const history = [{role:'user',content:'יש לי מאפייה, תכתבי תסריט לחלת שום של שישי'}];
  assert.equal(unpackWarmReply(JSON.stringify({reply:'https://pay.example',script:'',brief_quote:''}),history),null);
  assert.equal(unpackWarmReply(JSON.stringify({reply:'',script:'מילה '.repeat(60),brief_quote:'לא נאמר מעולם'}),history),null);
  const invalid = unpackWarmReply(JSON.stringify({reply:'',script:'יש לנו חלת שום. עמד בציפיות?',brief_quote:'חלת שום'}),history);
  assert.equal(invalid.invalid,true);
  assert.match(invalid.failures.join(' '),/אורך תסריט/u);
});
