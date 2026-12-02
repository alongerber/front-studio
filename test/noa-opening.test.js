import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, pg } from './helpers.js';
import { generateNoaReply } from '../lib/noa-agent.js';

let originalFetch, oldKey, oldModel;
beforeEach(async () => {
  await freshDb();
  originalFetch = globalThis.fetch;
  oldKey = process.env.AI_GATEWAY_API_KEY;
  oldModel = process.env.NOA_MODEL;
  process.env.AI_GATEWAY_API_KEY = 'local-test';
  process.env.NOA_MODEL = 'openai/gpt-5';
});
afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of [['AI_GATEWAY_API_KEY', oldKey], ['NOA_MODEL', oldModel]]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await pg.close();
});
function modelReturns(...drafts) {
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    const draft = drafts.shift();
    return Response.json({choices:[{finish_reason:'stop', message:{content:JSON.stringify(draft ?? null)}}]});
  };
  return requests;
}
const user = content => ({role:'user', content});
test('a bare product gets the grounded version when the suggested teaser misses the product', async () => {
  const alternative = 'מה יש לך בתיק? גם חיתולים למבוגרים הם עניין פרטי.';
  const calls = modelReturns({kind:'opening',subject:'חיתולים למבוגרים',reply:'תעשי את הרעש, לא את החשבון.',alternative});
  assert.equal((await generateNoaReply([user('חיתולים למבוגרים')])).reply, alternative);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].response_format.type, 'json_schema');
});
test('a subject absent from the customer brief is discarded and a grounded retry is used', async () => {
  const calls = modelReturns(
    {kind:'opening',subject:'ספה',reply:'מי ישן על הספה?',alternative:'ספה אחת.'},
    {kind:'opening',subject:'מנעולן',reply:'המפתח אצל האקס. יש פה מנעולן?',alternative:'צריך מנעולן?'}
  );
  const result = await generateNoaReply([user('מנעולן')], 'WhatsApp');
  assert.match(result.reply,/מנעולן/);
  assert.equal(calls.length, 3);
});
test('revisions can use the customer’s previous product; ambiguous brand names and pricing stay conversational', async () => {
  modelReturns({kind:'opening',subject:'מנעולן',reply:'יש מפתח אצל האקס. כמה עולה מנעולן?',alternative:'מנעולן עד הדלת?'}, null,
    {kind:'clarify',subject:'',reply:'מה מוכרים באורקה?',alternative:''},
    {kind:'chat',subject:'',reply:'590 ₪ לסרטון.',alternative:''});
  const context = [user('מנעולן'), {role:'assistant',content:'כיוון קודם'}, user('זה לא קשור. תנסי שוב')];
  assert.match((await generateNoaReply(context)).reply,/מנעולן/);
  assert.equal((await generateNoaReply([user('אורקה')])).reply,'מה מוכרים באורקה?');
  assert.equal((await generateNoaReply([user('כמה עולה הסרטון?')])).reply,'590 ₪ לסרטון.');
});
test('only the grounded editorial revision is exposed to the customer', async () => {
  const subject = 'קרואסון';
  const better = 'הבטחתי להביא משהו חם למיטה. מישהו אמר שקרואסון לא נחשב?';
  const calls = modelReturns(
    {kind:'opening',subject,reply:'קרואסון של אושר.',alternative:'קרואסון לכל אחד.'},
    {subject,first:{setup:'הבטחתי להביא משהו חם למיטה.',payoff:'מישהו אמר שקרואסון לא נחשב?'},second:{setup:'יש פירורים במיטה.',payoff:'איפה הקרואסון?'}}
  );
  const result = await generateNoaReply([user('קרואסון')]);
  assert.equal(result.reply, better);
  assert.equal(calls.length, 2);
});
test('a repeated category cannot rescue a hook about a prop the viewer has never seen', async () => {
  const subject = 'עתיקות';
  const vague = 'ביקשת שאחזיק את הקטן הזה. עתיקות ומזכרות הולנדיות לא עוברות דירה לבד.';
  const clear = 'עוד מגנט מאמסטרדם? המקרר כבר ראה עולם. הפעם נחפש בשבילך עתיקות מהולנד.';
  modelReturns({kind:'opening',subject,reply:vague,alternative:clear},
    {subject, first:{setup:'תראה את הקטן הזה.',payoff:'יש כאן עתיקות.'}, second:{setup:'',payoff:''}});
  const result = await generateNoaReply([user('עתיקות ומזכרות הולנדיות')]);
  assert.equal(result.kind, 'opening');
  assert.equal(result.reply, clear);
});

test('an explicit Noa payment request gets the 590 checkout even when the model cannot run', async () => {
  const calls = modelReturns();
  const result = await generateNoaReply([user('אני רוצה לשלם על הסרטון שלך ב־590 ₪')], 'WhatsApp');
  assert.equal(result.kind,'chat');assert.equal(calls.length,0);
  assert.match(result.reply,/590 ₪/);assert.match(result.reply,/https:\/\/front-studio\.vercel\.app\/noa-order$/);
});
