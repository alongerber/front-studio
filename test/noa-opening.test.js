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
  assert.match((await generateNoaReply([user('כמה עולה הסרטון?')])).reply,/^590 ₪ לסרטון של כ־40 שניות/);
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

test('a request for another approach cannot return the same opening',async()=>{
  const original='המפתח הרזרבי אצל האקס. כמה עולה מנעולן?';
  const fresh='בפנים הקפה על האש ובחוץ את בפיג׳מה. יש מנעולן בסביבה?';
  modelReturns({kind:'opening',subject:'מנעולן',reply:original,alternative:fresh},null);
  const result=await generateNoaReply([user('מנעולן'),{role:'assistant',content:original},user('עוד כיוון')]);
  assert.equal(result.reply,fresh);
});
test('the pilot quota queues one owner warning and still quotes the price when exhausted',async()=>{
  const oldEnv=process.env.FRONT_ENV, oldLimit=process.env.NOA_DAILY_MODEL_CALLS;
  try {
    process.env.FRONT_ENV='production';process.env.NOA_DAILY_MODEL_CALLS='5';
    modelReturns(...Array(5).fill({kind:'chat',subject:'',reply:'פה.',alternative:''}));
    // Use the normal mock for owner notification. Only model calls consume fixture drafts.
    const gateway=globalThis.fetch;
    globalThis.fetch=(url,opts)=>String(url).includes('ai-gateway') ? gateway(url,opts) : originalFetch(url,opts);
    for (let i=0;i<5;i++) await generateNoaReply([user('את כאן?')]);
    await assert.rejects(generateNoaReply([user('את כאן?')]),/noa_daily_limit/);
    const data=await pg.query("SELECT notify_status FROM support_requests WHERE source='noa_capacity'");
    assert.deepEqual(data.rows,[{notify_status:'sent'}]);
    assert.equal((await generateNoaReply([user('כמה עולה?')])).engine,'catalog');
  } finally {
    process.env.FRONT_ENV=oldEnv;
    if(oldLimit===undefined) delete process.env.NOA_DAILY_MODEL_CALLS; else process.env.NOA_DAILY_MODEL_CALLS=oldLimit;
  }
});

test('the first editorial pass hears only the opening and cannot invent a different product',async()=>{
  const body='חנות מנעולן בכפר סבא, עובד רק במרכז המסחרי';
  const clear='המפתח בפנים והדלת נעולה. כמה עולה מנעולן?';
  const calls=modelReturns({kind:'opening',subject:'מנעולן',reply:clear,alternative:clear},
    {subject:'צמיגים',first:{setup:'פנצ׳ר?',payoff:'צריך צמיגים.'},second:{setup:'',payoff:''}});
  const result=await generateNoaReply([user(body)]);
  assert.equal(result.reply,clear);
  assert.deepEqual(calls[1].messages.filter(t=>t.role==='user').map(t=>t.content),[clear]);
  assert.ok(calls[1].messages.every(t=>!t.content.includes('כפר סבא')));
});

test('a singular Hebrew hook can identify a plural brief without a category tagline',async()=>{
  const line='עתיקה הולנדית לסלון. ואם הילדים שואלים כמה היא שווה, תגידו להם שאתם מרגישים מצוין.';
  modelReturns({kind:'opening',subject:'עתיקה הולנדית',reply:line,alternative:''},null);
  const result=await generateNoaReply([user('עתיקות ומזכרות הולנדיות')]);
  assert.equal(result.reply,line);
  assert.equal(result.engine,'model');
});

test('catalogue sign-offs and outages leave two publishable, different house hooks for an exact brief',async()=>{
  const subject='עתיקות';
  const vague='את הצלחת רואים מרחוק. עתיקות ומזכרות הולנדיות לבית שלכם.';
  modelReturns({kind:'opening',subject,reply:vague,alternative:vague},null,null,null,null,null);
  const history=[user('עתיקות ומזכרות הולנדיות')];
  const first=await generateNoaReply(history);
  assert.equal(first.engine,'catalog');
  assert.match(first.reply,/הילדים/);
  const second=await generateNoaReply([...history,{role:'assistant',content:first.reply},user('לא הכיוון. תני לי פתיחה אחרת לאותו עסק.')]);
  assert.equal(second.engine,'catalog');
  assert.match(second.reply,/מגנט מהולנד/);
  await assert.rejects(generateNoaReply([...history,{role:'assistant',content:first.reply},user('עכשיו עסק אחר. אוכל לכלבים')]),/noa_inference_unavailable/);
});

test('a production direction cannot replace the actual words of the ad',async()=>{
  const subject='מזכרות';
  const spoken='המקרר ראה יותר מזכרות מאמסטרדם ממני. אולי הפעם משהו לסלון?';
  modelReturns({kind:'opening',subject,reply:'אמא עונה לילדים ששואלים כמה שוות המזכרות.',alternative:spoken},
    {subject,first:{setup:'נועה מביטה על המזכרות.',payoff:'היא עונה להם בשקט.'},second:{setup:'',payoff:''}});
  assert.equal((await generateNoaReply([user('עתיקות ומזכרות הולנדיות')])).reply,spoken);
});
