// The film of the thief ad on Noa's number: who is taken into it, what it costs them, how the script is read and
// approved, and that everybody else's conversation and price stay what they were.
import { pageIssues, pageStatus as statusOf, pageVoice as voiceOf } from '../lib/noa-page.js';
import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { freshDb, sql, call, pg, mock } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as redeem } from '../api/whatsapp/checkout.js';
import { POST as prepare } from '../api/noa/prepare.js';
import { POST as create } from '../api/paypal/create.js';
import { POST as capture } from '../api/paypal/capture.js';
import { GET as orderGet } from '../api/order.js';
import { flushNotify } from '../lib/notify.js';
import { POST as portalPost } from '../api/noa/portal.js';
import { POST as scenePage } from '../api/noa/scene.js';
import { adOpening, againOpening, friendOpening, noaEntry, referralOffer, saysThief, thiefChannel, thiefOpening } from '../lib/noa-channel.js';
import { addressIssues, cleanScene, customerIs, packScene, readScene, sceneIssues, sceneStuck, sceneText } from '../lib/noa-scene.js';
import { friendCode } from '../lib/noa-scene-order.js';
import { GET as filmGet } from '../api/noa/film.js';
import { codeName, codeOffer, exampleCaption, filmPageUrl, nameCode, offerCode, ownPage, plainFilmUrl, writtenName } from '../lib/noa-film-page.js';
import { filmPage } from '../lib/film-page.js';
import { backLine } from '../lib/film-offer.js';
import { scenePage as instructions } from '../lib/noa-scene-text.js';
import { pageText } from '../lib/noa-page.js';
import { noaLaunchPlacesLeft } from '../lib/noa-checkout.js';
import { remindQuietNoaChats } from '../lib/whatsapp.js';
import { checkAdEvents, sendAdEvents } from '../lib/noa-ad-events.js';
import { funnelNumbers, funnelText } from '../lib/noa-daily.js';
import { cfg } from '../lib/config.js';
import { scriptEnd } from '../lib/noa-warm.js';

const a = '972500009201', b = '972500009202';
const sample = JSON.parse(readFileSync(new URL('../assets/noa/scene/sample.json', import.meta.url), 'utf8')).scene;
const scene = {business_name:sample.business, title:sample.title, closing:sample.closing, shots:sample.shots.map(({seconds, see, hear, who, line}) => ({seconds, see, hear, who, line}))};
const film = (fields = {}) => ({scene:null, message:'', business:'', owner_note:'', ...fields});
const page = (fields = {}) => ({script:'', message:'', business:'', call_to_action:'', owner_note:'', ...fields});
const scripted = () => film({scene, message:'מי שיראה את זה בסלון כבר שוכב. זה זה? תכתבו לי ״מאשרים״ והקישור אצלכם.', business:'מזרנים'});
const settings = ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN','WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET',
  'NOA_THIEF','NOA_SCENE_PAGE','NOA_SCENE_PRICE','NOA_SCENE_EXTRA','NOA_SCENE_AGAIN','NOA_SCENE_REFERRAL','WA_THIEF_AD_IDS','NOA_ASSUME_AD_ARM','WA_AD_EVENTS','WA_BUSINESS_ACCOUNT_ID','WA_AD_DATASET_ID','NOA_FILM_PAGE','NOA_FILM_VIDEO','NOA_EXAMPLE_FILM','MAKE_NOTIFY_URL','NOTIFY_TEST_RECIPIENTS'];
let sent, calls, model, original, seq, refuse;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env, {NOA_WARM_FLOW:'true', NOA_BRAIN:'page', AI_GATEWAY_API_KEY:'mock-only', WA_MODE:'live', WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1', WA_META_TOKEN:'fake-meta', WA_FORWARD_SECRET:'forward-test', WA_ELEVENLABS_REPLY_SECRET:'test-only-secret', NOA_THIEF:'on'});
  sent = []; calls = []; seq = 0; refuse = null; original = globalThis.fetch;
  model = () => film({message:'מנחשת שיש כאלה שנרדמים שם. זה זה?'});
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url));
    if (u.hostname === 'ai-gateway.vercel.sh') {
      const payload = JSON.parse(opts.body), name = payload.response_format?.json_schema?.name;
      calls.push({name, ...payload});
      if (!['noa_scene_reply','noa_page_reply'].includes(name)) return Response.json({choices:[{message:{content:JSON.stringify({issues:[], replacement:''})}, finish_reason:'stop'}]});
      const answer = model(payload, name);
      return answer instanceof Response ? answer : Response.json({choices:[{message:{content:JSON.stringify(answer)}, finish_reason:'stop'}], usage:{prompt_tokens:1}});
    }
    if (u.hostname === 'graph.facebook.com' && u.pathname.endsWith('/messages')) {
      const body = JSON.parse(opts.body);
      if (refuse?.(body)) return Response.json({error:{message:'no'}}, {status:400});
      sent.push(body);
      return Response.json({messages:[{id:'mock-out-' + sent.length}]});
    }
    return original(url, opts);
  };
});
afterEach(async () => {
  globalThis.fetch = original;
  for (const key of settings) delete process.env[key];
  await pg.close();
});
async function deliver(value) {
  const t = String(Math.floor(Date.now() / 1000));
  const raw = JSON.stringify({id:'forward-' + (++seq), event:'messages', connection:{id:'connection-1'}, value:{metadata:{phone_number_id:'12345'}, ...value(t)}});
  const signature = createHmac('sha256', 'forward-test').update(t + '.' + raw).digest('hex');
  const res = await call(inbound, 'POST', '/api/whatsapp/inbound', {raw, headers:{'x-ec-signature':'t=' + t + ',v1=' + signature}});
  assert.equal(res.status, 200, JSON.stringify(res.data));
}
async function say(text, from = a, extra = {}) {
  await deliver(t => ({messages:[{id:'scene-in-' + (++seq), from, type:'text', timestamp:t, text:{body:text}, ...extra}]}));
  return sent.at(-1)?.text?.body;
}
const chat = async (from = a) => (await sql('SELECT * FROM wa_chats WHERE contact_id=$1', [from]))[0];
const start = (from = a) => say(thiefOpening + ' מזרני שנ״צ', from);
async function toScript(from = a) { await start(from); model = scripted; return say('חחח אחד נחר', from); }
const tokenOf = text => text.match(/#w=([^\s&]+)/u)[1];
const open = async text => (await call(redeem, 'POST', '/api/whatsapp/checkout', {body:{token:tokenOf(text), product:'noa_590'}})).data;
const details = {name:'דנה כהן', email:'dana@example.com', business:'מזרני שנ״צ', accepted:true};
async function pay(opened, extra) {
  const own = {order_id:opened.order_id, token:opened.token};
  const saved = await call(prepare, 'POST', '/api/noa/prepare', {body:{...own, ...details, ...(extra === undefined ? {} : {extra})}});
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const made = await call(create, 'POST', '/api/paypal/create', {body:own});
  assert.equal(made.status, 200, JSON.stringify(made.data));
  return {own, saved:saved.data, made:made.data, finish:async () => {
    mock.approve(made.data.id); mock.amount = made.data.amount;
    return (await call(capture, 'POST', '/api/paypal/capture', {body:{...own, paypal_order_id:made.data.id}})).data;
  }};
}

test('off by default: the thief line and its ad change nothing for anyone', async () => {
  delete process.env.NOA_THIEF;
  assert.equal(noaEntry(thiefOpening + ' מוסך'), null);
  assert.equal(referralOffer({source_type:'ad', source_id:'1', body:'הגנב'}), 'unidentified');
  assert.equal(saysThief('ראיתי את הסרטון של הגנב'), false);
  model = (_, name) => name === 'noa_page_reply' ? page({message:'מה העסק מוכר?'}) : assert.fail('the scene page answered');
  await say('היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן');
  assert.equal((await chat()).noa_channel, 'site_ad_b');
});

test('who came from the thief film: the opening line, the ad itself, its text, and the customer’s own words', () => {
  process.env.WA_THIEF_AD_IDS = '120253700000000001, 120253700000000002';
  assert.deepEqual(noaEntry(thiefOpening + ' מוסך'), {prefix:thiefOpening, channel:thiefChannel});
  assert.equal(adOpening(thiefChannel), thiefOpening);
  assert.equal(referralOffer({source_type:'ad', source_id:'120253700000000002'}), 'scene');
  assert.equal(referralOffer({source_type:'ad', source_id:'9', headline:'אם רק פורצים נכנסים אליך'}), 'scene');
  assert.equal(referralOffer({source_type:'ad', source_id:'120253469095480391'}), 'noa');
  assert.equal(referralOffer({source_type:'ad', source_id:'9', body:'פרסומת הטונה'}), 'perfume');
  for (const text of ['ראיתי את הסרטון של הגנב', 'היי ראיתי מודעה עם גנב בחנות חליפות', 'הסרטון עם החייט, כמה עולה']) assert.ok(saysThief(text), text);
  for (const text of ['אני פורץ מנעולים וצריך סרטון', 'יש לי חנות חליפות', 'גנבו לי את הרכב']) assert.ok(!saysThief(text), text);
});

test('a customer from the thief film gets her other page, the scene, 390 and a payment link of their own', async () => {
  await start();
  assert.equal((await chat()).noa_channel, thiefChannel);
  assert.equal(calls[0].name, 'noa_scene_reply');
  assert.match(calls[0].messages[0].content, /פעם ראשונה אצלנו/u);
  assert.match(calls[0].messages[1].content, /פנייה: עוד לא ידוע[\s\S]*המחיר ללקוח הזה: 390 ₪/u);
  assert.equal(calls[0].messages.at(-1).content, 'מזרני שנ״צ');
  model = scripted;
  const text = await say('חחח אחד נחר');
  assert.match(text, /— התסריט —[\s\S]*\*מזרני שנ״צ\*\n\*״הוא עוד מתלבט״\*[\s\S]*שנייה 14[\s\S]*״מאשרים״/u);
  const places = await noaLaunchPlacesLeft();
  const approved = await say('מאשרים');
  assert.match(approved, /^390 ₪, מחיר סופי, בכרטיס אשראי או בפייפאל\.\n\S+\/noa-order#w=[^\s&]+&offer=scene\nשם, מייל ותשלום, וזה כל מה שנשאר\. התסריט שאושר נכנס מיד להפקה, והסרטון מוכן עד 7 ימי עסקים, כולל סבב תיקונים אחד\.$/u);
  assert.equal(await noaLaunchPlacesLeft(), places);
  const opened = await open(approved);
  assert.equal(opened.order.offer, 'scene');
  assert.equal(Number(opened.order.amount), 390);
  assert.equal(opened.order.extra, undefined);
  assert.deepEqual(readScene(opened.order.brief.approved_script).shots.map(s => s.see), scene.shots.map(s => s.see));
  assert.match(opened.resume_url, /&offer=scene$/u);
  const paying = await pay(opened, true);
  // No setting, no extra: a tick that was never offered adds nothing.
  assert.equal(paying.saved.amount, '390.00');
  assert.equal(paying.made.amount, '390.00');
  assert.equal((await paying.finish()).paid, true);
  assert.ok(calls.every(call => call.name === 'noa_scene_reply'));
});

test('a price change reaches new chats only: whoever was told a price keeps it through payment', async () => {
  await toScript();
  process.env.NOA_SCENE_PRICE = '490';
  model = () => film({message:'390 ₪, סופי. מה מטריד?'});
  await say('יקר לי');
  assert.match(calls.at(-1).messages[1].content, /המחיר ללקוח הזה: 390 ₪/u);
  const approved = await say('מאשרת');
  assert.match(approved, /^390 ₪/u);
  assert.equal(Number((await open(approved)).order.amount), 390);
  model = () => film({message:'490 ₪, סופי. מה העסק?'});
  await say(thiefOpening + ' כמה עולה', b);
  assert.match(calls.at(-1).messages[1].content, /המחיר ללקוח הזה: 490 ₪/u);
});

test('she never names a price that is not this customer’s', async () => {
  let tries = 0;
  model = () => film({message:tries++ ? '390 ₪. מה העסק?' : '590 ₪. מה העסק?'});
  assert.equal(await start(), '390 ₪. מה העסק?');
  assert.match(calls.at(-1).messages.at(-1).content, /סכום שלא מופיע בעמוד/u);
});

test('in the middle of one offer, the other ad changes neither the page nor the price, and the owner is told', async () => {
  const opening = 'היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן';
  model = (_, name) => name === 'noa_page_reply' ? page({message:'מה מגיע אליכם הכי הרבה?'}) : film({message:'מה הרגע הכי מוזר אצלכם?'});
  await say(opening);
  await start();
  assert.equal((await chat()).noa_channel, 'site_ad_b');
  assert.equal(calls.at(-1).name, 'noa_page_reply');
  assert.equal((await sql(`SELECT count(*)::int AS n FROM support_requests WHERE message LIKE '%לחץ על המודעה%'`))[0].n, 1);
  // The other way round, and then after a quiet day the ad they clicked decides.
  await start(b);
  await say(opening, b);
  assert.equal((await chat(b)).noa_channel, thiefChannel);
  await sql(`UPDATE wa_messages SET created_at=created_at-interval '2 days' WHERE contact_id=$1`, [a]);
  await start();
  assert.equal((await chat()).noa_channel, thiefChannel);
  assert.equal(calls.at(-1).name, 'noa_scene_reply');
});

test('switched off again, a chat that began here is finished here', async () => {
  await toScript();
  delete process.env.NOA_THIEF;
  model = () => film({message:'על הסיפור או על המחיר?'});
  assert.equal(await say('צריך לחשוב'), 'על הסיפור או על המחיר?');
  assert.match(await say('מאשר'), /^390 ₪/u);
});

test('a first message Meta withheld is taken as the running ad’s, and a new customer who names the film is recognised', async () => {
  process.env.NOA_ASSUME_AD_ARM = thiefChannel;
  await deliver(t => ({messages:[{id:'withheld', from:a, type:'unsupported', timestamp:t, errors:[{code:131060}]}]}));
  assert.equal((await chat()).noa_channel, thiefChannel);
  delete process.env.NOA_ASSUME_AD_ARM;
  await say('היי ראיתי את הסרטון עם הגנב, כמה עולה?', b);
  assert.equal((await chat(b)).noa_channel, thiefChannel);
  assert.equal(calls.at(-1).messages.at(-1).content, 'היי ראיתי את הסרטון עם הגנב, כמה עולה?');
});

test('when she cannot answer, the older engine never answers with the other offer', async () => {
  model = () => new Response('busy', {status:503});
  assert.equal(await start(), sceneStuck);
  assert.ok(calls.every(call => call.name === 'noa_scene_reply'));
  assert.equal((await sql(`SELECT count(*)::int AS n FROM support_requests WHERE message LIKE '%ממודעת הגנב%'`))[0].n, 1);
});

test('a reminder continues the same offer', async () => {
  await start();
  await sql(`UPDATE wa_messages SET created_at=created_at-interval '12 minutes'`);
  model = scripted;
  assert.equal((await remindQuietNoaChats()).sent, 1);
  assert.equal(calls.at(-1).name, 'noa_scene_reply');
  assert.match(await say('מאשרים'), /^390 ₪/u);
});

test('the day after a script she writes once more, once, in waking hours, and only to who did not pay', async t => {
  await toScript();
  const quiet = "UPDATE wa_messages SET created_at=created_at-interval '20 hours'", away = "UPDATE wa_chats SET last_inbound_at=last_inbound_at-interval '20 hours'";
  await sql(quiet); await sql(away);
  model = () => film({message:'השליח עוד ישן על המזרן. ממשיכים, משנים משהו, או עוזבים?'});
  const { nextDayHours } = await import('../lib/whatsapp.js');
  assert.equal(nextDayHours(new Date('2026-12-28T07:00:00Z')), true);
  for (const closed of ['2026-12-28T06:30:00Z','2026-12-28T19:00:00Z','2027-01-01T14:00:00Z','2027-01-02T10:00:00Z']) assert.equal(nextDayHours(new Date(closed)), false);
  assert.equal(nextDayHours(new Date('2027-01-02T17:30:00Z')), true);
  // The database keeps its own clock; only the hour of the day is moved.
  const noon = new Date(); noon.setUTCHours(10, 0, 0, 0); while ([5, 6].includes(noon.getUTCDay())) noon.setUTCDate(noon.getUTCDate() + 1);
  const hours = Intl.DateTimeFormat.prototype.formatToParts;
  t.mock.method(Intl.DateTimeFormat.prototype, 'formatToParts', function () { return hours.call(this, noon); });
  assert.deepEqual(await remindQuietNoaChats(), {checked:1, sent:1});
  assert.match(calls.at(-1).messages.map(x => typeof x.content === 'string' ? x.content : JSON.stringify(x.content)).join('\n'), /עבר יום מאז שהלקוח כתב/u);
  await sql("UPDATE wa_messages SET created_at=created_at-interval '20 minutes'");
  assert.deepEqual(await remindQuietNoaChats(), {checked:0, sent:0});
});

test('the extra is one tick, off until ticked, and what is charged is the total that was shown', async () => {
  process.env.NOA_SCENE_EXTRA = '90';
  await toScript();
  const opened = await open(await say('מאשרים'));
  assert.deepEqual(opened.order.extra, {name:'סיום נוסף וגרסה קצרה לסטורי', amount:'90.00', base:'390.00', chosen:false});
  const without = await pay(opened);
  assert.equal(without.made.amount, '390.00');
  // The customer comes back and ticks it: the PayPal order of the old total can no longer be paid.
  const withIt = await pay(opened, true);
  assert.equal(withIt.saved.amount, '480.00');
  assert.equal(withIt.made.amount, '480.00');
  assert.notEqual(withIt.made.id, without.made.id);
  mock.approve(without.made.id);
  assert.equal((await call(capture, 'POST', '/api/paypal/capture', {body:{...without.own, paypal_order_id:without.made.id}})).status, 409);
  assert.equal((await withIt.finish()).paid, true);
  const paid = (await sql('SELECT amount,status,brief FROM orders'))[0];
  assert.equal(Number(paid.amount), 480);
  assert.equal(paid.brief.extras, 'סיום נוסף וגרסה קצרה לסטורי');
});

test('after delivery: a second film for two weeks, a friend’s credit once the friend has paid, and never both together', async () => {
  await toScript();
  const first = await open(await say('מאשרים'));
  await (await pay(first)).finish();
  const view = async () => (await call(orderGet, 'GET', '/api/order?order_id=' + first.order_id, {headers:{'x-order-token':first.token}})).data.order.portal;
  await sql(`UPDATE orders SET production_stage='delivered',noa_delivery_url='https://files.test/film.mp4'`);
  await sql(`INSERT INTO order_stage_log(order_id,from_stage,to_stage,changed_by) SELECT order_id,'quality_check','delivered','admin' FROM orders`);
  // Nothing is offered while there is no price for it.
  assert.equal((await view()).again, undefined); assert.equal((await view()).friend, undefined);
  Object.assign(process.env, {NOA_SCENE_AGAIN:'290', NOA_SCENE_REFERRAL:'100'});
  const portal = await view();
  assert.equal(portal.again.amount, '290.00');
  assert.equal(portal.friend.amount, '100.00');
  assert.ok(decodeURIComponent(portal.friend.link).includes(friendOpening + ' קוד ' + friendCode(a)));

  // The friend pays the full price; only then is there a credit, and the second film's price is not lowered further.
  model = scripted;
  await say(friendOpening + ' קוד ' + friendCode(a) + '. העסק שלי: הפרחים של נורית, פרחים', b);
  const friend = await open(await say('מאשרת', b));
  assert.equal(Number(friend.order.amount), 390);
  assert.equal((await sql('SELECT brief FROM orders WHERE order_id=$1', [friend.order_id]))[0].brief.scene.friend_of, friendCode(a));
  await (await pay(friend)).finish();
  await sql(`UPDATE wa_messages SET created_at=created_at-interval '8 days' WHERE contact_id=$1 AND direction='out'`, [a]);
  await say(againOpening);
  assert.match(calls.at(-1).messages[1].content, /המחיר ללקוח הזה: 290 ₪[\s\S]*סרטון שני/u);
  const second = await open(await say('מאשר'));
  assert.equal(Number(second.order.amount), 290);
  assert.equal((await sql('SELECT brief FROM orders WHERE order_id=$1', [second.order_id]))[0].brief.scene.deal, 'again');
});

test('after payment: the closing slide comes filled in, is the customer’s to change, and reaches the studio in words', async () => {
  Object.assign(process.env, {MAKE_NOTIFY_URL:'https://hook.example/mail', NOTIFY_TEST_RECIPIENTS:details.email});
  await toScript();
  const opened = await open(await say('מאשרים'));
  // The name is in the approved scene, so the payment form does not ask for it again.
  assert.equal(opened.order.brief.business_name, 'מזרני שנ״צ');
  await (await pay(opened)).finish();
  const view = async () => (await call(orderGet, 'GET', '/api/order?order_id=' + opened.order_id, {headers:{'x-order-token':opened.token}})).data.order.portal;
  const first = await view();
  assert.equal(first.canUpload, true);
  assert.equal(first.slide.name, 'מזרני שנ״צ');
  assert.equal(first.slide.line, scene.closing);
  assert.equal(first.slide.details, '');
  assert.match(first.slide.phone, /^05\d-\d{7}$/u);
  const send = body => call(portalPost, 'POST', '/api/noa/portal', {body:{order_id:opened.order_id, action:'materials', note:'לבטא שנץ', ...body}, headers:{'x-order-token':opened.token}});
  assert.equal((await send({slide:{name:'  ', line:'באים\nלנסות.', details:'הרצל 12 ' + 'א'.repeat(300)}})).status, 200);
  const [order] = await sql('SELECT noa_materials_note,brief FROM orders');
  assert.match(order.noa_materials_note, /^השקופית בסוף: מזרני שנ״צ\nשורה: באים לנסות\.\nפרטים: הרצל 12 א+\nלבטא שנץ$/u);
  assert.ok(order.brief.slide.details.length <= 140);
  assert.ok(order.brief.approved_script.includes(scene.closing));
  const after = await view();
  assert.equal(after.slide.saved, true); assert.equal(after.note, 'לבטא שנץ'); assert.equal(after.canUpload, false);
  // The mails: one to the customer, in the words of this film, and the studio's copy to the studio alone.
  await flushNotify();
  const mails = Object.fromEntries(mock.calls.filter(call => call.url === process.env.MAKE_NOTIFY_URL).map(call => new URLSearchParams(call.body)).map(mail => [mail.get('a'), Object.fromEntries(mail)]));
  assert.equal(mails.receipt.source, 'scene'); assert.equal(mails.receipt.email, details.email); assert.match(mails.receipt.link, /&offer=scene$/u);
  assert.equal(mails.finish.source, 'scene'); assert.equal(mails.finish.email, ''); assert.equal(mails.finish.business, 'מזרני שנ״צ');
});

test('the script page: a card in the chat, the scene on the page, one approval, and the link in both places', async () => {
  process.env.NOA_SCENE_PAGE = 'on';
  await toScript();
  const card = sent.at(-1).interactive;
  assert.equal(card.type, 'cta_url');
  assert.ok([...card.action.parameters.display_text].length <= 20);
  assert.match(card.body.text, /^\*מזרני שנ״צ\*\n״הוא עוד מתלבט״\n\n/u);
  assert.ok(!card.body.text.includes('רואים:'));
  const token = new URL(card.action.parameters.url).hash.slice(3);
  const ask = body => call(scenePage, 'POST', '/api/noa/scene', {body});
  const view = (await ask({token})).data;
  assert.equal(view.state, 'open'); assert.equal(view.price, '390');
  assert.deepEqual(view.scene.shots[2], {seconds:7, see:scene.shots[2].see, hear:scene.shots[2].hear, who:'בעל החנות, בלחש', line:'ששש. הוא עוד מתלבט.'});
  assert.equal((await ask({token:token.slice(0, -2) + 'xx'})).status, 404);
  const approved = (await ask({token, action:'approve'})).data;
  assert.match(approved.url, /\/noa-order#w=\S+&offer=scene$/u);
  assert.ok(sent.at(-1).text.body.includes(approved.url));
  assert.equal((await ask({token, action:'approve'})).data.url, approved.url);
  assert.equal((await ask({token})).data.state, 'approved');
  assert.equal(Number((await open(approved.url)).order.amount), 390);
  // An approval on the page says nothing about who the customer is.
  assert.match((model = () => film({message:'מתחילים.'}), await say('תודה'), calls.at(-1).messages[1].content), /עוד לא ידוע/u);
  // A newer script closes the older page.
  model = scripted;
  await say('תשנו את הסוף');
  assert.equal((await ask({token})).data.state, 'superseded');
  assert.equal((await ask({token, action:'approve'})).status, 409);
});

test('the script reaches the customer in words when the card is refused, not delivered, or does not open', async () => {
  process.env.NOA_SCENE_PAGE = 'on';
  refuse = body => body.type === 'interactive';
  assert.match(await toScript(), /— התסריט —[\s\S]*רואים:/u);
  assert.match(await say('מאשרים'), /^390 ₪/u);

  refuse = null; model = () => film({message:'מה הרגע?'});
  await toScript(b);
  assert.equal(sent.at(-1).type, 'interactive');
  const before = sent.length;
  assert.match(await say('הקישור לא נפתח לי', b), /— התסריט —[\s\S]*הנה הוא כאן, במילים/u);
  assert.equal(sent.length, before + 1);
  assert.match(await say('מאשרת', b), /^390 ₪/u);

  model = scripted;
  await say('אפשר גרסה אחרת?', b);
  const failed = 'mock-out-' + sent.length;
  await deliver(() => ({statuses:[{id:failed, status:'failed'}]}));
  assert.match(sent.at(-1).text.body, /— התסריט —[\s\S]*רואים:/u);
  await deliver(() => ({statuses:[{id:failed, status:'failed'}]}));
  assert.equal(sent.filter(m => m.text?.body.includes('רואים:')).length, 3);
  assert.match(await say('מאשרת', b), /^390 ₪/u);
});

test('the scene is written down and read back without losing a word, and checked against what can be made', () => {
  const clean = cleanScene(scene);
  assert.deepEqual(sceneIssues(clean), []);
  const back = readScene(sceneText(clean) + '\n\n' + scriptEnd + 'זה זה?');
  assert.deepEqual(back.shots, clean.shots.map(({seconds, see, hear, who, line}) => ({see, hear, who, line, seconds})));
  assert.equal(back.closing, clean.closing);
  assert.equal(readScene('סתם הודעה\nשורה שנייה'), null);
  assert.ok(sceneIssues({...clean, shots:clean.shots.slice(0, 2)}).length);
  assert.ok(sceneIssues({...clean, shots:clean.shots.map(s => ({...s, line:'מילה', who:'מישהו'}))}).length);
});

test('man, woman or not known yet: from their own words only', () => {
  const is = (...lines) => customerIs(lines.map(content => ({role:'user', content})));
  assert.equal(is('היי', 'אני מוכרת עוגות מהבית'), 'she');
  assert.equal(is('אני לא בטוח שזה בשבילי'), 'he');
  assert.equal(is('מעוניינת בפרטים'), 'she');
  assert.equal(is('[הודעה קולית] אני בעלת מספרה'), 'she');
  assert.equal(is('אנחנו מוכרים מזרנים'), 'they');
  for (const text of ['העסק שלי: רותי עוגות', 'קוסמטיקאית בחיפה', 'אני רוצה סרטון', 'לקוחה אמרה לי ״אני מתה״', '[מחקר] ודאי: אני מוכרת', '[תמונה] אני צריכה', 'כמה עולה']) assert.equal(is(text), null, text);
  assert.ok(addressIssues('כתוב לי ״מאשר״', null).length);
  assert.ok(addressIssues('אתם רוצים?', 'she').length);
  assert.deepEqual(addressIssues('זה זה? כתבי לי ״מאשרת״ והקישור אצלך.', 'she'), []);
  assert.deepEqual(addressIssues('תכתבו לי ״מאשרים״ והקישור אצלכם.', null), []);
  // About herself she writes in the feminine, also in the middle of a sentence; a question to him is not about her.
  assert.ok(addressIssues('זה כסף שכואב לשרוף, מבין למה אין לך אמון.', 'he').length);
  assert.deepEqual(addressIssues('זה כסף שכואב לשרוף, מבינה למה אין לך אמון.', 'he'), []);
  assert.deepEqual(addressIssues('אפשר לעצור עכשיו, מבין?', 'he'), []);
});

test('her two pages stay apart: neither says the other’s price, and reading files, links, voice and pictures is in both', () => {
  const thief = instructions(390), hers = pageText();
  assert.doesNotMatch(thief, /590|990|\{\{|לעשרת העסקים|יש לך קטן/u);
  assert.doesNotMatch(hers, /390|הגנב/u);
  for (const mark of ['[הודעה קולית]','[תמונה]','[קובץ]','[תוכן הקישור]','[מחקר]']) assert.ok(thief.includes(mark) && hers.includes(mark), mark);
});

test('how to approve comes with the scene that carries the name, and never while the name is still asked for', () => {
  const scene = {business:'המספרה', title:'רק לסדר', closing:'יש לנו זמן.', shots:[{seconds:7, see:'ספר משקה ראש של לקוח.', hear:'טפטוף.', who:'', line:''}]};
  const said = message => packScene({scene, message, business:'', ownerNote:''}, null).text;
  assert.doesNotMatch(said('איך קוראים למספרה? אכניס את השם לסוף, ואז נשאר רק לאשר.'), /מאשרים/u);
  assert.doesNotMatch(said('אם הסוף הזה יושב לכם טוב, חסר רק השם של בית הקפה. תכתבו לי אותו, ואחריו נשאר רק לאשר.'), /מאשרים/u);
  assert.match(said('השם בפנים. זה הסיפור שלכם?'), /המילה ״מאשרים״, והקישור לתשלום מגיע\./u);
  assert.equal(said('זה זה? תכתבו לי ״מאשרים״.').match(/מאשרים/gu).length, 1);
});

test('the shapes of an ordinary script never reach the thief film\'s customers', () => {
  const history = [{role:'user', content:'היי, ראיתי את הסרטון של הגנב. העסק שלי: גן ילדים'}];
  assert.match(statusOf(history), /צורת התסריט בשיחה הזאת/u);
  assert.doesNotMatch(statusOf(history, {scene:true}), /צורת התסריט|ההודעה שאחרי התסריט/u);
  // Asking only for the name after a scene is right here; after an ordinary script the word that approves is missing.
  const message = 'איך קוראים לגן?';
  assert.deepEqual(voiceOf({script:'שנייה 0', scene:{}, message}, history), []);
  assert.equal(voiceOf({script:'שורה', message}, history).length, 1);
});

const texts = () => sent.filter(body => body.type === 'text').map(body => body.text.body);
const filmFile = 'https://films.example/pizza.mp4';
test('the page of the offer: off until switched on, one price, and the promises she makes herself', async () => {
  const off = await filmGet(new Request('https://front.test/film'));
  assert.equal(off.status, 302);
  assert.doesNotMatch(pageText('scene'), /מקבל את הדף שבמצב השיחה|הסרטון לדוגמה/u);
  process.env.NOA_FILM_PAGE = 'on';
  const query = (offer, price) => '?o=' + offerCode(offer, price);
  const amounts = html => [...new Set([...html.replace(/<[^>]+>/gu, ' ').matchAll(/(\d[\d,]*)\s*₪/gu)].map(found => found[1]))].sort();
  const open = async query => (await filmGet(new Request('https://front.test/film' + query))).text();
  const on = await filmGet(new Request('https://front.test/film' + query('scene', '420.00'))), html = await on.text();
  assert.equal(on.status, 200);
  assert.match(on.headers.get('x-robots-tag'), /noindex/u);
  assert.deepEqual(amounts(html), ['0', '420']);
  assert.match(html, /אין ביטול ואין החזר/u);
  assert.match(html.replace(/<[^>]+>/gu, ' '), /7\s+ימי עסקים לכל\s+היותר/u);
  // Every button goes back to the same chat, with a line that opens nothing and changes no route.
  const lines = [...html.matchAll(/wa\.me\/\d+\?text=([^"]+)/gu)].map(found => decodeURIComponent(found[1]));
  assert.ok(lines.length > 2);
  assert.deepEqual([...new Set(lines)], [backLine]);
  assert.equal(noaEntry(backLine), null);
  // A customer of Noa's own film sees that film and its price, and nothing of the other one.
  const hers = await open(query('business'));
  assert.deepEqual(amounts(hers), ['0', '590', '990']);
  assert.match(hers, /נועה, במקומכם/u);
  assert.doesNotMatch(hers, /גנב/u);
  assert.doesNotMatch(html, /590|990|1,?290/u);
  // Without the code, or with one that was changed, there is no sum at all: the page points to the one in the chat.
  for (const changed of ['', '?o=s100', query('scene', 390).replace('s390', 's100'), query('business').replace('b590', 's590')]) {
    const plain = await open(changed);
    assert.deepEqual(amounts(plain), ['0'], changed);
    assert.match(plain, /המחיר שנועה כתבה לכם בשיחה/u);
    assert.doesNotMatch(plain, /בונוס/u);
  }
});

test('nothing on the way of the thief film leads to the site or shows its prices', async () => {
  // Switched off, a link sent earlier leads back to the chat.
  assert.equal((await filmGet(new Request('https://front.test/film'))).headers.get('location'), 'https://wa.me/972559501280');
  process.env.NOA_FILM_PAGE = 'on';
  const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  for (const offer of ['scene', 'business']) {
    const html = await (await filmGet(new Request('https://front.test/film?o=' + offerCode(offer)))).text();
    const ways = [...new Set([...html.matchAll(/<a [^>]*href="([^"]+)"/gu)].map(found => found[1].replaceAll('&amp;', '&')))];
    for (const way of ways) assert.match(way, /^(?:https:\/\/wa\.me\/|\/(?:terms|privacy|accessibility)\?from=film&offer=(?:scene#scene|noa#noa)$)/u);
  }
  // The legal pages, run as the browser runs them, for whoever came from the page.
  const run = (name, search) => {
    const html = file(name), links = [...html.matchAll(/<a([^>]*)href="([^"#][^"]*)"[^>]*>([^<]*)/gu)].map(([, attributes, href, textContent]) => ({href, textContent, classList:{contains:c => attributes.includes(c)}}));
    const node = {hidden:false, textContent:''};
    const matches = (link, part) => { const [, sign, value] = part.match(/href(\^?=)"([^"]+)"/u); return sign === '=' ? link.href === value : link.href.startsWith(value); };
    const document = {querySelectorAll:list => links.filter(link => list.split(',').some(part => matches(link, part))), querySelector:() => node, getElementById:() => node};
    new Function('document', 'location', html.match(/<script>([^]*?)<\/script>/u)[1])(document, {search});
    return links.map(link => link.href).filter(href => !href.startsWith('mailto:'));
  };
  const away = {'terms.html':'/?help=terms'};   // stays inside the part of the terms that is hidden from these customers
  for (const name of ['terms.html', 'privacy.html', 'accessibility.html']) for (const offer of ['scene', 'noa']) {
    const left = run(name, '?from=film&offer=' + offer).filter(href => !/^https:\/\/wa\.me\/|^\/(terms|privacy)\?from=film&offer=/u.test(href) && href !== away[name] && !(offer === 'scene' && href === '/noa#cta'));
    assert.deepEqual(left, [], name + ' ' + offer);
  }
  // Whoever is on the site itself finds the pages as they were.
  assert.ok(run('privacy.html', '').includes('/'));
  assert.ok(run('accessibility.html', '').includes('/?help=accessibility'));
  // She cannot send them there either.
  for (const url of ['https://front-studio.vercel.app/?help=contact', 'https://front-studio.vercel.app/terms?from=chat', 'https://front-studio.vercel.app/noa?from=chat'])
    assert.ok(pageIssues({message:'הנה: ' + url, script:''}, {offer:'scene'}).some(issue => /כתובת/u.test(issue)), url);
});

test('the sign of the page carries the name the customer wrote, and nothing else a link can carry', async () => {
  process.env.NOA_FILM_PAGE = 'on';
  const page = async query => (await filmGet(new Request('https://front.test/film' + query))).text();
  const letters = html => html.match(/id="sign"[^]*?<\/div>/u)[0].replace(/<[^>]+>/gu, '');
  assert.match(letters(await page('?n=' + nameCode('המוסך של דוד'))), /המוסך של דוד/u);
  assert.match(letters(await page('')), /העסק שלכם/u);
  const bad = await page('?n=' + nameCode('<img src=x onerror=alert(1)>'));
  assert.doesNotMatch(bad, /<img src=x|onerror=/u);
  assert.equal(codeName('%%%'), '');
  assert.equal(writtenName(['היי', thiefOpening + ' המוסך של דוד']), 'המוסך של דוד');
  for (const said of ['', ' כמה זה עולה?', ' מה זה', ' יש לי מוסך קטן בחיפה ואני מחפש משהו שיביא לקוחות']) assert.equal(writtenName([thiefOpening + said]), '');
  const own = ownPage('הכול כאן: ' + filmPageUrl(), {named:'המוסך של דוד', offer:'scene', price:'290.00'}).split(' ').at(-1);
  assert.equal(codeName(new URL(own).searchParams.get('n')), 'המוסך של דוד');
  assert.deepEqual(codeOffer(new URL(own).searchParams.get('o')), {offer:'scene', price:'290'});
  assert.equal(plainFilmUrl(own), filmPageUrl());
});

test('the link to the page goes only to who asked for something to read', async () => {
  process.env.NOA_FILM_PAGE = 'on';
  let first = true;
  model = () => first ? (first = false, film({message:'הכול כאן: ' + filmPageUrl()})) : film({message:'מה אתם מוכרים שם?'});
  await say(thiefOpening + ' מוסך');
  assert.doesNotMatch(texts().join(' '), /\/film/u);
  model = () => film({message:'הכול כתוב כאן: ' + filmPageUrl()});
  await say('יש לכם אתר?');
  assert.ok(texts().at(-1).includes(filmPageUrl()));
  assert.equal(codeName(new URL(texts().at(-1).match(/https?:\/\/\S+/u)[0]).searchParams.get('n')), 'מוסך');
  assert.deepEqual(codeOffer(new URL(texts().at(-1).match(/https?:\/\/\S+/u)[0]).searchParams.get('o')), {offer:'scene', price:'390'});
  // The same question from a customer of Noa's own film gets the same page at that film's price.
  model = () => page({message:'הכול כתוב כאן: ' + filmPageUrl()});
  await say('היי, ראיתי את הסרטון של נועה. העסק שלי: מאפייה', b);
  await say('יש לכם אתר?', b);
  assert.deepEqual(codeOffer(new URL(texts().at(-1).match(/https?:\/\/\S+/u)[0]).searchParams.get('o')), {offer:'business', price:'590'});
});

test('who asks for an example gets the film as a file, once, and it is kept in the chat', async () => {
  await say(thiefOpening + ' מוסך');
  assert.doesNotMatch(JSON.stringify(calls.at(-1).response_format), /send_example/u);
  process.env.NOA_EXAMPLE_FILM = filmFile;
  model = () => film({message:'יש אחד בסגנון אחר, שם אני מדברת למצלמה.', send_example:true});
  await say('אפשר לראות דוגמה?');
  const videos = () => sent.filter(body => body.type === 'video');
  assert.deepEqual(videos().map(body => body.video), [{link:filmFile, caption:exampleCaption}]);
  assert.equal(sent.at(-1).type, 'video');
  model = payload => /הסרטון לדוגמה כבר נשלח/u.test(JSON.stringify(payload.messages)) ? film({message:'עוד אחד אין לי כאן.', send_example:false}) : film({message:'לא ידעתי', send_example:false});
  await say('יש עוד דוגמאות?');
  assert.equal(videos().length, 1);
  assert.equal(texts().at(-1), 'עוד אחד אין לי כאן.');
});

test('an example nobody asked for is not sent, and one that cannot be sent is told to the owner', async () => {
  process.env.NOA_EXAMPLE_FILM = filmFile;
  let first = true;
  model = () => first ? (first = false, film({message:'הנה סרטון.', send_example:true})) : film({message:'מה הכי מוזר שקרה שם?', send_example:false});
  await say(thiefOpening + ' מוסך');
  assert.equal(sent.filter(body => body.type === 'video').length, 0);
  refuse = body => body.type === 'video';
  model = () => film({message:'יש אחד בסגנון אחר.', send_example:true});
  await say('תראו לי דוגמה');
  assert.match(texts().at(-1), /סגנון אחר/u);
  assert.equal((await sql(`SELECT status FROM wa_messages WHERE asset_id='pizza-bella'`))[0].status, 'failed');
});

const fromAd = click => ({referral:{source_type:'ad', source_id:'120253700000000001', ctwa_clid:click}});
const clickOf = name => 'ARAkLkA8rmlFeiCktEJQ-' + name;

test('Meta is told nothing, and no click is kept, until it is switched on', async () => {
  await say(thiefOpening + ' מזרני שנ״צ', a, fromAd(clickOf('off')));
  model = scripted; await say('חחח אחד נחר');
  assert.deepEqual(await sql('SELECT * FROM wa_ad_clicks'), []);
  assert.deepEqual(await sendAdEvents(), {state:'off'});
  process.env.WA_AD_EVENTS = 'keep';
  await say(thiefOpening + ' מאפייה', b, fromAd(clickOf('keep')));
  assert.deepEqual((await sql('SELECT contact_id,click_id FROM wa_ad_clicks')), [{contact_id:b, click_id:clickOf('keep')}]);
  assert.deepEqual(await sendAdEvents(), {state:'keep'});
  assert.deepEqual(await sql('SELECT * FROM wa_ad_events'), []);
});

test('once it is on: a real business, its payment link and its payment, each once, with no words and no number', async () => {
  Object.assign(process.env, {WA_AD_EVENTS:'on', WA_BUSINESS_ACCOUNT_ID:'1111111111', WA_AD_DATASET_ID:'2222222222'});
  const told = [], before = globalThis.fetch;
  let refuseEvents = false;
  globalThis.fetch = async (url, opts) => {
    if (!String(url).endsWith('/2222222222/events')) return before(url, opts);
    if (refuseEvents) return Response.json({error:{code:200}}, {status:403});
    assert.equal(opts.headers.authorization, 'Bearer fake-meta'); assert.ok(!String(url).includes('fake-meta'));
    told.push(...JSON.parse(opts.body).data);
    return Response.json({events_received:1});
  };
  assert.deepEqual(await sendAdEvents(), {state:'not_configured'});
  process.env.VERCEL_ENV = 'production';
  try {
    assert.equal(cfg.environment, 'production');
    await say(thiefOpening + ' מזרני שנ״צ', a, fromAd(clickOf('buyer')));
    await say(thiefOpening, b, fromAd(clickOf('looker')));
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:0, failed:0});
    model = scripted; await say('חחח אחד נחר');
    refuseEvents = true;
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:0, failed:1});
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:0, failed:0});
    refuseEvents = false; await sql(`UPDATE wa_ad_events SET next_attempt_at=now()`);
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:1, failed:0});
    const link = await say('מאשרים');
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:1, failed:0});
    assert.deepEqual(told.map(e => e.event_name), ['LeadSubmitted', 'InitiateCheckout']);
    const order = await open(link);
    await sql(`UPDATE orders SET status='paid', paid_at=now() WHERE order_id=$1`, [order.order_id]);
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:1, failed:0});
    assert.deepEqual(await sendAdEvents(), {state:'on', sent:0, failed:0});
    assert.deepEqual(told[2].custom_data, {currency:'ILS', value:390});
    for (const event of told) {
      assert.deepEqual(event.user_data, {whatsapp_business_account_id:'1111111111', ctwa_clid:clickOf('buyer')});
      assert.deepEqual([event.action_source, event.messaging_channel], ['business_messaging', 'whatsapp']);
      assert.ok(!JSON.stringify(event).includes(a.slice(3)) && !/[\u0590-\u05FF]/u.test(JSON.stringify(event)));
    }
    const text = funnelText(await funnelNumbers(), 'היום');
    assert.match(text, /מודעת הגנב: כתבו 2, תסריט 1, אישרו 1, שילמו 1 \(פתחו את דף התסריט 0, את עמוד התשלום 1\)/u);
  } finally { delete process.env.VERCEL_ENV; globalThis.fetch = before; }
});

test('who must not be reported: a test chat, whoever asked to stop, an old click, and a buyer who allowed only what is necessary', async () => {
  Object.assign(process.env, {WA_AD_EVENTS:'on', WA_BUSINESS_ACCOUNT_ID:'1111111111', WA_AD_DATASET_ID:'2222222222', VERCEL_ENV:'production'});
  const told = [], before = globalThis.fetch;
  globalThis.fetch = async (url, opts) => String(url).endsWith('/events') ? (told.push(...JSON.parse(opts.body).data), Response.json({events_received:1})) : before(url, opts);
  try {
    await say(thiefOpening + ' מזרני שנ״צ', a, fromAd(clickOf('quiet')));
    model = scripted; await say('חחח אחד נחר');
    const order = await open(await say('מאשרים'));
    await sql(`UPDATE orders SET status='paid', paid_at=now() WHERE order_id=$1`, [order.order_id]);
    await sql(`UPDATE wa_chats SET is_test=true`); await sendAdEvents();
    await sql(`UPDATE wa_chats SET is_test=false, opted_out_at=now()`); await sendAdEvents();
    await sql(`UPDATE wa_chats SET opted_out_at=NULL`);
    await sql(`UPDATE wa_ad_clicks SET clicked_at=now()-interval '8 days'`); await sendAdEvents();
    assert.deepEqual(told, []);
    await sql(`UPDATE wa_ad_clicks SET clicked_at=now()-interval '1 hour'`);
    await sql(`INSERT INTO events(event_id,event_name,occurred_at,order_id,channel,environment) VALUES('c1','consent_changed',now(),$1,'server','production')`, [order.order_id]);
    await sendAdEvents();
    assert.deepEqual(told.map(e => e.event_name), ['LeadSubmitted', 'InitiateCheckout']);
  } finally { delete process.env.VERCEL_ENV; globalThis.fetch = before; }
});

test('the check only reads, and says what is missing without the key', async () => {
  const before = globalThis.fetch, asked = [];
  let scopes = ['whatsapp_business_messaging'];
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url)); asked.push([opts.method || 'GET', u.pathname]);
    if (u.pathname.endsWith('/debug_token')) return Response.json({data:{scopes, granular_scopes:[{scope:'whatsapp_business_management', target_ids:['1111111111']}]}});
    return Response.json({id:'2222222222'});
  };
  try {
    assert.deepEqual(await checkAdEvents(), {key:true, read:true, permission:false, account:'1111111111', dataset:'2222222222'});
    scopes = ['whatsapp_business_manage_events'];
    const result = await checkAdEvents();
    assert.equal(result.permission, true); assert.ok(!JSON.stringify(result).includes('fake-meta'));
    assert.ok(asked.every(([method]) => method === 'GET'));
  } finally { globalThis.fetch = before; }
});

test('opening a script as a page is counted once, by where the customer came from', async () => {
  process.env.NOA_SCENE_PAGE = 'on';
  await toScript();
  const url = sent.map(m => m.interactive?.action?.parameters?.url).filter(Boolean).at(-1);
  const token = new URL(url).hash.slice(3);
  for (let i = 0; i < 2; i++) assert.equal((await call(scenePage, 'POST', '/api/noa/scene', {body:{token}})).status, 200);
  assert.deepEqual(await sql(`SELECT props->>'source' AS source FROM events WHERE event_name='noa_script_opened'`), [{source:thiefChannel}]);
});
