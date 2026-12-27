// From the script to the payment (NOA_CLOSE) and the film in pictures (NOA_FRAMES): what the customer gets with each,
// what happens when the pictures or the words fail, and that nothing changes while both are off.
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
import { scriptEnd } from '../lib/noa-warm.js';
import sharp from 'sharp';
import { GET as frameGet } from '../api/noa/frame.js';
import { finishDrawings } from '../lib/whatsapp.js';
import { linkWordsIssue } from '../lib/noa-close.js';
import { quarters } from '../lib/noa-frames.js';
import { noaPage } from '../lib/noa-page-text.js';
let made = null;
const picture = async () => made ||= (await sharp({create:{width:380, height:672, channels:3, background:'#b34'}}).jpeg().toBuffer()).toString('base64');

const a = '972500009201', b = '972500009202';
const sample = JSON.parse(readFileSync(new URL('../assets/noa/scene/sample.json', import.meta.url), 'utf8')).scene;
const scene = {business_name:sample.business, title:sample.title, closing:sample.closing, shots:sample.shots.map(({seconds, see, hear, who, line}) => ({seconds, see, hear, who, line}))};
const film = (fields = {}) => ({scene:null, message:'', business:'', owner_note:'', ...fields});
const page = (fields = {}) => ({script:'', message:'', business:'', call_to_action:'', owner_note:'', ...fields});
const scripted = () => film({scene, message:'מי שיראה את זה בסלון כבר שוכב. מה יותר קורה אצלכם: זה שנרדם, או מי שמתבייש לשאול?', business:'מזרנים'});
const settings = ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN','WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET',
  'NOA_THIEF','NOA_SCENE_PAGE','NOA_SCENE_PRICE','NOA_SCENE_EXTRA','NOA_SCENE_AGAIN','NOA_SCENE_REFERRAL','WA_THIEF_AD_IDS','NOA_ASSUME_AD_ARM','NOA_FILM_PAGE','NOA_FILM_VIDEO','NOA_EXAMPLE_FILM','NOA_CLOSE','NOA_FRAMES','NOA_LAUNCH_PAUSED','MAKE_NOTIFY_URL','NOTIFY_TEST_RECIPIENTS'];
let sent, calls, model, original, seq, refuse, words, sheet, drawings, painted;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env, {NOA_WARM_FLOW:'true', NOA_BRAIN:'page', AI_GATEWAY_API_KEY:'mock-only', WA_MODE:'live', WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1', WA_META_TOKEN:'fake-meta', WA_FORWARD_SECRET:'forward-test', WA_ELEVENLABS_REPLY_SECRET:'test-only-secret', NOA_THIEF:'on'});
  sent = []; drawings = []; painted = 'מזרני שנ״צ'; sheet = await picture(); words = 'מי שמתהפך עכשיו במיטה בפעם השלישית כבר רואה את עצמו נרדם אצלכם. ברגע שזה סגור, הסיפור יוצא מהדף, ואתם יכולים לחזור לישון.'; calls = []; seq = 0; refuse = null; original = globalThis.fetch;
  model = () => film({message:'מנחשת שיש כאלה שנרדמים שם. זה זה?'});
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url));
    if (u.hostname === 'ai-gateway.vercel.sh') {
      const payload = JSON.parse(opts.body), name = payload.response_format?.json_schema?.name;
      if (u.pathname.includes('/images/')) { drawings.push({path:u.pathname, ...payload}); return sheet ? Response.json({data:[{b64_json:sheet}], usage:{}}) : new Response('no', {status:500}); }
      if (!name && payload.messages[0].content?.[1]?.image_url) return Response.json({choices:[{message:{content:painted}}]});
      if (!name && String(payload.messages[0].content).includes('הכפתור לתשלום')) { calls.push({name:'words', ...payload}); return words ? Response.json({choices:[{message:{content:words}}]}) : new Response('no', {status:500}); }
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


const script = ['נשארת ער?', 'בשתיים בלילה כל אחד נהיה פילוסוף.', 'אני יודעת איך זה נגמר: אתה, התקרה, והמזרן שכבר ויתר עליך.', 'אני מכירה מקום ששוכבים בו רגע ומתעוררים אחרי שעה.',
  'אף אחד שם לא מעיר אותך. להפך, מכסים אותך.', 'אני אוהבת גברים שיודעים מתי להישכב.', 'מזרני שנ״צ. נשכבים לפני שקונים.', 'תבוא היום. את התקרה תשאיר בבית.', 'היא תסתדר בלעדיך, וגם אתה בלעדיה.'].join('\n');
const noaScript = () => page({script, message:'מי מהלקוחות שלך צריך לראות את זה ראשון: מי שמתהפך בלילה, או מי שקם עם גב תפוס?', business:'מזרנים', call_to_action:'תבוא היום.', name:'מזרני שנ״צ', look:['ליד מזרן בחלון', 'על קצה המיטה', 'בין השורות', 'ליד הדלת']});
const buttons = () => sent.filter(m => m.type === 'interactive').map(m => m.interactive);

test('the lines this changes are all still on both pages, and off means every word is as it was', () => {
  const off = [pageText('scene', 390), pageText('business')];
  process.env.NOA_CLOSE = 'on';
  const on = [pageText('scene', 390), pageText('business')];
  on.forEach((text, i) => { assert.notEqual(text, off[i]); assert.match(text, /הסגירה\. ההודעה שאחרי/u); assert.doesNotMatch(text, /\{\{/u); });
  assert.doesNotMatch(on[1], /שורה אחת שמזכירה שהתסריט שלו מחכה בקישור/u);
  assert.match(on[1], /590 ₪ במקום 990/u); assert.match(on[0], /מפיקים\? 390 ₪/u);
  assert.ok(noaPage.includes('שורה אחת שמזכירה שהתסריט שלו מחכה בקישור'));
});

test('after the script a question about it, and the payment comes on a card in her own words', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_SCENE_PAGE:'on'});
  await toScript();
  assert.doesNotMatch(sent.at(-1).interactive.body.text, /מאשרים|₪/u);
  await say('מאשרים');
  const pay = sent.at(-1).interactive;
  assert.ok(pay.body.text.startsWith(words + '\n\n390 ₪, מחיר סופי'));
  assert.equal(pay.action.parameters.display_text, 'מפיקים · 390 ₪');
  assert.match(pay.action.parameters.url, /\/noa-order#w=\S+&offer=scene$/u);
  assert.match(calls.findLast(c => c.name === 'words').messages[1].content, /אחד נחר[\s\S]*מאשרים/u);
  const kept = (await sql("SELECT body FROM wa_messages WHERE direction='out' ORDER BY created_at DESC LIMIT 1"))[0].body;
  assert.ok(kept.includes(pay.action.parameters.url), 'the chat she reads back says that the link was sent');
  assert.match(statusOf([{role:'assistant', content:kept}]), /כבר נשלח בשיחה הזאת/u);
});

test('no words, or a card that WhatsApp refuses: the link still arrives', async () => {
  process.env.NOA_CLOSE = 'on'; words = null;
  await toScript();
  assert.match(await say('מאשרים'), /^390 ₪, מחיר סופי[^\n]*\n\S+\/noa-order#w=/u);
  words = 'מי שמתהפך עכשיו במיטה כבר רואה את עצמו נרדם אצלכם. מכאן זה עלינו, ואתם חוזרים לישון.';
  await start(b); model = scripted; await say('חחח אחד נחר', b);
  refuse = body => body.type === 'interactive';
  assert.match(await say('מאשרים', b), new RegExp('^' + words.slice(0, 20) + '[\\s\\S]*/noa-order#w='));
});

test('the words over the payment button hold no price, no pressure and no promise', () => {
  assert.equal(linkWordsIssue(words), null);
  for (const bad of ['מעולה, הנה הקישור שלכם לתשלום ואפשר להתקדם מיד עם הכול', words + ' נשארו 3 מקומות', words + ' רק 390 ₪', words + '!', 'קצר מדי'])
    assert.ok(linkWordsIssue(bad), bad);
});

test('in pictures: a line, then the card with the film; the page and the payment show the same frames', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_FRAMES:'on', NOA_SCENE_PAGE:'on'});
  await toScript();
  assert.match(sent.at(-2).text.body, /אני מראה לכם/u);
  const card = sent.at(-1).interactive;
  assert.equal(card.action.parameters.display_text, 'לראות את הסרט');
  const cover = await frameGet(new Request(card.header.image.link));
  assert.equal(cover.status, 200); assert.equal(cover.headers.get('content-type'), 'image/jpeg');
  assert.equal((await frameGet(new Request(card.header.image.link.replace('n=0', 'n=5')))).status, 404);
  assert.equal((await frameGet(new Request(card.header.image.link.replace('d=', 'd=x')))).status, 404);
  assert.equal(drawings.length, 1); assert.match(drawings[0].prompt, /מזרני שנ״צ/u); assert.ok(drawings[0].path.endsWith('/generations'));
  const token = new URL(card.action.parameters.url).hash.slice(3);
  const view = (await call(scenePage, 'POST', '/api/noa/scene', {body:{token}})).data;
  assert.equal(view.scene.shots.length, 4);
  for (const shot of view.scene.shots) assert.equal((await frameGet(new Request(shot.frame))).status, 200);
  const approved = (await call(scenePage, 'POST', '/api/noa/scene', {body:{token, action:'approve'}})).data;
  assert.equal(sent.at(-1).interactive.header.image.link, card.header.image.link);
  const film = (await open(approved.url)).order.film;
  assert.equal(film.title, scene.title); assert.equal(film.picture, view.scene.shots[0].frame);
});

test('a misspelled name is drawn again without lettering, and no picture at all still brings the script', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_FRAMES:'on', NOA_SCENE_PAGE:'on'});
  painted = 'מזרני שננ״ץ';
  await toScript();
  assert.equal(drawings.length, 2); assert.match(drawings[1].prompt, /There is no text anywhere/u);
  sheet = null;
  await start(b); model = scripted; await say('חחח אחד נחר', b);
  assert.match(sent.at(-1).interactive.header.image.link, /card\.jpg$/u);
  model = () => film({message:'זה שנרדם, ברור.'});
  assert.match(await say('זה שנרדם', b), /זה שנרדם, ברור/u);
});

test('what is written while the film is drawn waits for it, and a drawing left behind is sent without pictures', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_FRAMES:'on', NOA_SCENE_PAGE:'on'});
  await toScript();
  await sql("UPDATE wa_messages SET status='drawing',provider_id=NULL WHERE noa_draft_code IS NOT NULL");
  const before = sent.length, asked = calls.length;
  model = () => film({message:'הנה, זה שנרדם.'});
  await say('נו?');
  assert.equal(sent.length, before); assert.equal(calls.length, asked);
  await sql("UPDATE wa_messages SET created_at=now()-interval '7 minutes' WHERE status='drawing'");
  assert.equal(await finishDrawings(), 1);
  assert.equal(sent.at(-2).type, 'interactive'); assert.equal(sent.at(-1).text.body, 'הנה, זה שנרדם.');
});

test('her own film: the script in words as always, then its pictures, her price on the page, and the link on a card', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_FRAMES:'on', NOA_SCENE_PAGE:'on'});
  model = () => page({message:'חצוף, או נקי?', name:'', look:[]});
  await say('היי נועה, שם העסק שלי: מזרני שנ״צ');
  model = noaScript;
  await say('חצוף');
  assert.match(sent.at(-2).text.body, /— התסריט —[\s\S]*מי מהלקוחות שלך/u);
  assert.doesNotMatch(sent.at(-2).text.body, /מאשר/u);
  assert.ok(drawings[0].path.endsWith('/edits')); assert.match(drawings[0].images[0].image_url, /^data:image\/jpeg/u);
  const card = sent.at(-1).interactive, token = new URL(card.action.parameters.url).hash.slice(3);
  const view = (await call(scenePage, 'POST', '/api/noa/scene', {body:{token}})).data;
  assert.equal(view.price, '590'); assert.equal(view.was, '990'); assert.equal(view.scene.noa, true);
  assert.equal(view.scene.shots.flatMap(shot => shot.lines).join('\n'), script);
  await say('מאשר');
  assert.equal(sent.at(-1).interactive.action.parameters.display_text, 'מפיקים · 590 ₪');
  assert.match(sent.at(-1).interactive.body.text, /590 ₪ במקום 990 ₪/u);
  assert.equal((await open(sent.at(-1).interactive.action.parameters.url)).order.film.business, 'מזרני שנ״צ');
});

test('her script as a drawn table first, then the pictures of the film; one approval, one price', async () => {
  Object.assign(process.env, {NOA_CLOSE:'on', NOA_FRAMES:'on', NOA_SCENE_PAGE:'on', NOA_SCRIPT_IMAGE:'on'});
  const inner = globalThis.fetch;
  globalThis.fetch = async (url, opts) => String(url).endsWith('/media') ? Response.json({id:'media-1'}) : inner(url, opts);
  model = () => page({message:'חצוף, או נקי?', name:'', look:[]});
  await say('היי נועה, שם העסק שלי: מזרני שנ״צ');
  const lines = script.split('\n'), parted = [lines.slice(0, 3), lines.slice(3, 6), lines.slice(6)].map(part => part.join('\n')).join('\n\n');
  model = () => ({...noaScript(), script:parted, screen:['נועה קרוב למצלמה.', 'נועה בחצי חיוך.', 'מסך הסיום: מזרני שנ״צ.']});
  await say('חצוף');
  process.env.NOA_SCRIPT_IMAGE = 'off';
  assert.deepEqual(sent.filter(body => body.type).slice(-3).map(body => body.type), ['image', 'text', 'interactive']);
  assert.match(sent.at(-2).text.body, /^מי מהלקוחות שלך/u);
  const token = new URL(sent.at(-1).interactive.action.parameters.url).hash.slice(3);
  const view = (await call(scenePage, 'POST', '/api/noa/scene', {body:{token}})).data;
  assert.equal(view.scene.shots.flatMap(shot => shot.lines).join('\n'), script);
  await say('מאשר');
  assert.equal(sent.at(-1).interactive.action.parameters.display_text, 'מפיקים · 590 ₪');
});

test('four parts of a speech, in order and none empty', () => {
  const beats = quarters(script);
  assert.equal(beats.length, 4); assert.ok(beats.every(lines => lines.length)); assert.equal(beats.flat().join('\n'), script);
});
