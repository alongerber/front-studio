import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, pg } from './helpers.js';
import { generateNoaReply, writeWorkshopTurn } from '../lib/noa-agent.js';

let originalFetch, oldKey, oldModel;
beforeEach(async () => {
  await freshDb();
  originalFetch = globalThis.fetch;
  oldKey = process.env.AI_GATEWAY_API_KEY;
  oldModel = process.env.NOA_MODEL;
  process.env.AI_GATEWAY_API_KEY = 'local-test';
  delete process.env.NOA_MODEL;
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
    const request = JSON.parse(options.body);
    requests.push(request);
    const reviewing = request.response_format.json_schema.name === 'noa_creative_choice';
    const draft = reviewing && drafts[0]?.kind ? null : drafts.shift();
    return Response.json({choices:[{finish_reason:'stop', message:{content:JSON.stringify(draft ?? null)}}]});
  };
  return requests;
}
const user = content => ({role:'user', content});
test('the available default and an existing GPT-5 override both use GPT-4.1', async () => {
  for (const previousModel of [undefined, 'openai/gpt-5']) {
    if (previousModel) process.env.NOA_MODEL = previousModel;
    else delete process.env.NOA_MODEL;
    const calls = modelReturns({kind:'chat',reply:'590 ₪ לסרטון.'});
    assert.equal((await generateNoaReply([user('מה המחיר?')])).reply,'590 ₪ לסרטון.');
    assert.equal(calls[0].model,'openai/gpt-4.1');
    assert.equal(calls[0].reasoning_effort,undefined);
  }
});
test('an explicitly enabled Sol workshop can fall back to the available default', async () => {
  process.env.NOA_MODEL = 'openai/gpt-6.2-sol';
  const answer = {reply:'נפתח במזוודה.',draft:'מכירת מזכרות; שוט עם מזוודה.'};
  const calls = modelReturns(null,answer);
  const actual = await writeWorkshopTurn({business_name:'חנות מזכרות'}, {draft:'',turns:[]}, 'תציעי כיוון לסרטון');
  assert.deepEqual(actual,answer);
  assert.deepEqual(calls.map(call=>call.model),['openai/gpt-6.2-sol','openai/gpt-4.1']);
  assert.equal(calls[0].reasoning_effort,'low');
  assert.equal(calls[1].reasoning_effort,undefined);
  assert.match(calls[1].messages[0].content,/במשפט הבא נקבי במוצר או בשירות/u);
});
test('a bare product gets the grounded version when the suggested teaser misses the product', async () => {
  const alternative = 'מה יש לך בתיק? גם חיתולים למבוגרים הם עניין פרטי.';
  const calls = modelReturns({kind:'opening',subject:'חיתולים למבוגרים',reply:'תעשי את הרעש, לא את החשבון.',alternative});
  assert.equal((await generateNoaReply([user('חיתולים למבוגרים לנסיעות')])).reply, alternative);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].response_format.type, 'json_schema');
  assert.match(calls[0].messages[0].content,/במשפט הבא נקבי במוצר או בשירות/u);
  assert.match(calls[1].messages[0].content,/במשפט הבא נקבי במוצר או בשירות/u);
});
test('a subject absent from the customer brief is discarded and a grounded retry is used', async () => {
  const calls = modelReturns(
    {kind:'opening',subject:'ספה',reply:'מי ישן על הספה?',alternative:'ספה אחת.'},
    {kind:'opening',subject:'מנעולן',reply:'המפתח אצל האקס. יש פה מנעולן?',alternative:'צריך מנעולן?'}
  );
  const result = await generateNoaReply([user('מנעולן')], 'WhatsApp');
  assert.match(result.reply,/מנעולן/);
  assert.equal(calls.length, 4);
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
    {subject,choice:'rewrite',heard:'שקרואסון',rewrite:better}
  );
  const result = await generateNoaReply([user('קרואסון')]);
  assert.equal(result.reply, better);
  assert.equal(calls.length, 2);
});
test('a repeated category cannot rescue a hook about a prop the viewer has never seen', async () => {
  const subject = 'עתיקות';
  const vague = 'ביקשת שאחזיק את הקטן הזה. עתיקות ומזכרות הולנדיות לא עוברות דירה לבד.';
  const clear = 'עוד מגנט מאמסטרדם? הפעם קחו הביתה עתיקות מהולנד שהמקרר כבר לא מסוגל לסחוב.';
  modelReturns({kind:'opening',subject,reply:vague,alternative:clear},
    {subject,choice:'rewrite',heard:'עתיקות',rewrite:'ביקשת שאחזיק את הקטן הזה. יש כאן עתיקות.'});
  const result = await generateNoaReply([user('עתיקות ומזכרות הולנדיות. עבור אנשים שאוהבים לעצב את הבית')]);
  assert.equal(result.kind, 'opening');
  assert.equal(result.reply, clear);
});

test('an explicit Noa payment request gets the 590 checkout even when the model cannot run', async () => {
  const calls = modelReturns();
  const result = await generateNoaReply([user('אני רוצה לשלם על הסרטון שלך ב־590 ₪')], 'WhatsApp');
  assert.equal(result.kind,'chat');assert.equal(calls.length,2);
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

test('the editor compares audible product details with the actual brief, even without a verbatim category in the line',async()=>{
  const brief='תיקון מכונות כתיבה ישנות';
  const implied='הקשת על א וקיבלת ב? אני מתקנת גם מקלדת בת חמישים עם מקש שהתרגל לחיים משלו.';
  const literal='מכונות כתיבה ישנות יודעות לשמור סוד. לפעמים גם את האות א.';
  const calls=modelReturns({kind:'opening',subject:'מכונות כתיבה',reply:literal,alternative:implied,third:'איך היה היום?'},
    {choice:'2',subject:'מכונות כתיבה',heard:'למקלדת בת חמישים',rewrite:''});
  const result=await generateNoaReply([user(brief)]);
  assert.equal(result.reply,implied);
  assert.ok(calls[1].messages.some(turn=>turn.content===brief));
  assert.deepEqual(JSON.parse(calls[1].messages.at(-1).content).candidates,[literal,implied,'איך היה היום?']);
});

test('an editor cannot certify a different product or evidence missing from the selected line',async()=>{
  const brief='כובעי שמש', literal='כובעי שמש לים. מי תופס לך צל?', alt='הוא כותב בעצמו.';
  const draft={kind:'opening',subject:'כובעי שמש',reply:alt,alternative:literal};
  modelReturns(draft,{choice:'1',subject:'מכונת כתיבה',heard:'כותב',rewrite:''},
    draft,{choice:'1',subject:'כובעי שמש',heard:'מצחייה',rewrite:''});
  for (let i=0;i<2;i++) assert.equal((await generateNoaReply([user(brief)])).reply,literal);
});

test('a singular Hebrew hook can identify a plural brief without a category tagline',async()=>{
  const line='עתיקה הולנדית לסלון. ואם הילדים שואלים כמה היא שווה, תגידו להם שאתם מרגישים מצוין.';
  modelReturns({kind:'opening',subject:'עתיקה הולנדית',reply:line,alternative:''},null);
  const result=await generateNoaReply([user('עתיקות ומזכרות הולנדיות. עבור אנשים שאוהבים לעצב את הבית')]);
  assert.equal(result.reply,line);
  assert.equal(result.engine,'model');
});

test('both former example lookups use the writer and editor, including when asked to improvise again',async()=>{
  for (const brief of ['עתיקות ומזכרות הולנדיות','חיתולים למבוגרים']) {
    const subject=brief.split(' ')[0], first='גם אצלכם מנהלים דיון משפחתי על '+subject+'?', second='שאלתי רק איפה קונים '+subject+'. מי הזמין ישיבת ועד?';
    const calls=modelReturns({kind:'opening',subject,reply:first},null,{kind:'opening',subject,reply:second},null);
    const one=await generateNoaReply([user(brief)]);
    const two=await generateNoaReply([user(brief),{role:'assistant',content:one.reply},user('עוד כיוון')],'WhatsApp');
    assert.equal(one.reply,first);
    assert.equal(two.reply,second);
    assert.equal(two.engine,'model');
    assert.equal(calls.length,6);
  }
});

test('a second editor may select the strongest candidate after the first editor is unavailable',async()=>{
  const brief='סדנת שענות', first='איפה לומדים שענות?', other='השעון של סבא נדם. בא לך להיות מי שיגרום לו לתקתק שוב?';
  const calls=modelReturns({kind:'opening',subject:'שענות',reply:first,alternative:other},null,
    {choice:'2',subject:'שענות',heard:'השעון של סבא',rewrite:''});
  assert.equal((await generateNoaReply([user(brief)])).reply,other);
  assert.deepEqual(calls.slice(1).map(call=>call.model),['openai/gpt-4.1','openai/gpt-4.1-mini']);
  assert.equal(calls[1].reasoning_effort, undefined);
  assert.equal(calls[2].reasoning_effort, undefined);
});

test('an editorial rejection retries instead of serving the rejected draft; a new business must ground itself independently',async()=>{
  const brief='עסק אחר, מכירת בקבוקי שתייה';
  const history=[user('הובלה באוניות'),{role:'assistant',content:'הנמל מלא אוניות.'},user(brief)];
  const product='בקבוקי שתייה';
  const weak={kind:'opening',subject:product,reply:'בקבוקי שתייה לכל אירוע.'};
  const strong='כמה בקבוקי שתייה יש לך במגירה וכמה מהם עדיין נשואים למכסה שלהם?';
  modelReturns(weak,{choice:'reject',subject:'',heard:'',rewrite:''},{...weak,reply:strong},null);
  assert.equal((await generateNoaReply(history)).reply,strong);
  const old={kind:'opening',subject:'אוניות',reply:'מי יצא למסע על אוניות?'};
  modelReturns(old,old);
  await assert.rejects(generateNoaReply(history),/noa_inference_unavailable/);
});

test('a production direction cannot replace the actual words of the ad',async()=>{
  const subject='מזכרות';
  const spoken='המקרר ראה יותר מזכרות מאמסטרדם ממני. אולי הפעם משהו לסלון?';
  modelReturns({kind:'opening',subject,reply:'אמא עונה לילדים ששואלים כמה שוות המזכרות.',alternative:spoken},
    {subject,choice:'rewrite',heard:'המזכרות',rewrite:'נועה מביטה על המזכרות. היא עונה להם בשקט.'});
  assert.equal((await generateNoaReply([user('עתיקות ומזכרות הולנדיות. עבור אנשים שאוהבים לעצב את הבית')])).reply,spoken);
});


test('the writer and editor cannot add an on-the-spot service promise to a bare brief',async()=>{
  const subject='מראות', advertised='תיקון מראות במקום!', plain='שתי מראות נשברו השבוע. את שבע השנים סופרים במקביל?';
  modelReturns({kind:'opening',subject,reply:advertised,alternative:plain},
    {choice:'rewrite',subject,heard:'מראות',rewrite:advertised},
    {choice:'2',subject,heard:'מראות',rewrite:''},
    {kind:'opening',subject,reply:advertised,alternative:plain},
    {choice:'1',subject,heard:'מראות',rewrite:''});
  const result=await generateNoaReply([user('תיקון מראות')]);
  assert.equal(result.reply,plain);
  assert.equal((await generateNoaReply([user('תיקון מראות במקום')])).reply,advertised);
});


test('an optional audience question triggers a fresh ad for an identifiable service',async()=>{
  const line='זאת נזילה מהמזגן או שהסלון שלי התחיל להזיע?';
  modelReturns({situation:'creative',kind:'clarify',reply:'מה קהל היעד שלך?',subject:'',alternative:''},
    {kind:'opening',subject:'מזגנים',reply:line},{choice:'1',subject:'מזגנים',heard:'נזילה מהמזגן',rewrite:''});
  const answer=await generateNoaReply([user('טכנאי מזגנים')]);
  assert.equal(answer.kind,'opening');
  assert.equal(answer.reply,line);
});


test('a Hebrew final letter and a double prefix still ground a revised opening in the original product',async()=>{
  const prior='שוב רבים על השלט.';
  const line='המלצר כבר מכיר את השולחן שהמזגן מטפטף עליו. גם הטכנאי מכיר?';
  modelReturns({kind:'opening',subject:'מזגן',reply:line},null,null);
  const result=await generateNoaReply([user('טכנאי מזגנים'),{role:'assistant',content:prior},user('עוד כיוון הפעם למסעדות')]);
  assert.equal(result.reply,line);
});

test('checkout follows an affirmative in context and never echoes a signed link from history',async()=>{
  const url='https://front-studio.vercel.app/noa-order';
  for (const channel of ['website','WhatsApp']) {
    const calls=modelReturns({situation:'ready',kind:'chat',action:'checkout',reply:'נלך על הכיוון של המוט שנשבר. אפשר להזמין כאן.'});
    const history=[user('אני מתקן חכות'),{role:'assistant',content:'להפיק את הכיוון הזה? '+url+'#w=privateToken'},user('כן')];
    const result=await generateNoaReply(history,channel);
    assert.equal(result.reply,'נלך על הכיוון של המוט שנשבר. אפשר להזמין כאן.\n'+url);
    assert.ok(!JSON.stringify(calls[0]).includes('privateToken'));
  }
});

test('a conditional payment question and a yes to another opening do not trigger checkout',async()=>{
  const url='https://front-studio.vercel.app/noa-order';
  for (const latest of ['איך משלמים אם השותף שלי עוד לא אישר?', 'כן']) {
    modelReturns({kind:'chat',action:'none',reply:'מה השותף צריך לראות כדי להחליט? '+url+'#w=old'});
    const result=await generateNoaReply([user('אני מוכר כינורות'),{role:'assistant',content:'תרצה עוד כיוון?'},user(latest)]);
    assert.equal(result.reply,'מה השותף צריך לראות כדי להחליט?');
    assert.equal(result.engine,'model');
  }
});

test('liking an idea does not attach portfolio or payment links', async()=>{
  for (const action of ['examples','checkout']) {
    modelReturns({situation:'other',kind:'chat',action,reply:'נלך על הטלפון שקוטע את הסולו. לשלוח לך קישור להזמנה?'});
    const result=await generateNoaReply([user('ייצוג אמנים'),{role:'assistant',content:'הטלפון קוטע את הסולו. איך הרעיון?'},user('אחלה ממש')],'WhatsApp');
    assert.equal(result.engine,'model');
    assert.doesNotMatch(result.reply,/https?:/);
  }
});

test('a request for filmed proof receives the samples link without initiating checkout',async()=>{
  modelReturns({situation:'portfolio',kind:'chat',action:'examples',reply:'אפשר לראות איך הפתיח למאפייה נשמע מול מצלמה.'});
  const result=await generateNoaReply([user('לפני שמחליטים יש סרטון אמיתי שאפשר לראות?')],'WhatsApp');
  assert.match(result.reply,/מצלמה\.\nhttps:\/\/front-studio\.vercel\.app\/noa#ideas$/);
  assert.doesNotMatch(result.reply,/noa-order/);
});

test('Noa presents her fixed price without implying an entry price or rewriting the rest of the sale',async()=>{
  modelReturns({kind:'chat',action:'none',reply:'הסרטון שלי מתחיל ב־590 ₪. אפשר לאשר את התסריט לפני הצילום.'});
  assert.equal((await generateNoaReply([user('מה העלות אם אני לא מצטלמת?')])).reply,'הסרטון שלי עולה 590 ₪. אפשר לאשר את התסריט לפני הצילום.');
});


test('a sales discovery question survives the creative audience filter', async () => {
  process.env.NOA_MODEL = 'openai/gpt-6.2-sol';
  const question = 'איזה קהל תרצו להביא לטיפול הזה?';
  const calls = modelReturns({situation:'discovery',kind:'clarify',reply:question});
  const start = Date.now();
  const result = await generateNoaReply([user('אני רוצה לפרסם מרפאה. איך מתחילים?')], 'WhatsApp');
  assert.equal(result.reply, question);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].reasoning_effort, 'low');
  assert.ok(Date.now() - start >= 1190);
});

test('an unclear scope cannot attach a checkout despite a conflicting action', async () => {
  const question = 'שלושה רעיונות לבחירה או שלושה סרטונים להפקה?';
  modelReturns({situation:'scope',kind:'chat',reply:question,action:'checkout'});
  const result = await generateNoaReply([user('מרפאת שיניים'), user('3 תסריטים')]);
  assert.equal(result.reply, question);
});

test('hesitation misrouted to a creative opening retries as a conversation', async () => {
  const question = 'מה היית רוצה לדעת לפני שתחליט?';
  modelReturns({situation:'hesitation',kind:'opening',subject:'מרפאה',reply:'במרפאה שלי מחכים רק לתור.'},
    {situation:'hesitation',kind:'chat',reply:question,action:'none'});
  const result = await generateNoaReply([user('מרפאה'), {role:'assistant',content:'סרטון ב־590 ₪.'}, user('חושב על זה')]);
  assert.equal(result.reply, question);
});

