// The pictures of a customer's own film: drawn once when the script is written, kept with it, and shown on its page,
// on the WhatsApp card and on the payment page. Switched off unless NOA_FRAMES=on.
import { getVercelOidcToken } from '@vercel/oidc';
import { readFileSync } from 'node:fs';
import { q, one } from './db.js';
import { cfg } from './config.js';
import { scenePrompt, noaPrompt } from './noa-frames-text.js';
import { sceneToken } from './noa-scene-order.js';
import { readScene } from './noa-scene.js';

export const framesEnabled = () => process.env.NOA_FRAMES === 'on';
const env = () => cfg.environment;
// Noa's own film is drawn after her script has gone out, so nobody waits for it: it gets the model whose pictures
// look most like photographs, which takes about twice as long. On the thief route the customer waits for the
// pictures, and they stay with the quick model.
const model = kind => process.env.NOA_FRAMES_MODEL || (kind === 'noa' ? 'openai/gpt-image-2.6-sunburst' : 'openai/gpt-image-2.6-flare');
const reader = () => process.env.NOA_FRAMES_READER || 'anthropic/claude-opus-5.6';
const gateway = 'https://ai-gateway.vercel.sh/v1/';
// More scripts than this from one chat in a day go out in words; the day's total keeps a mistake from costing money.
export const framesPerDay = 4;
const dailyTotal = () => Number(process.env.NOA_FRAMES_DAILY) || 60;
const size = '1520x2688', width = 760, height = 1344;

async function ask(path, body, credential, ms) {
  const result = await fetch(gateway + path, {method:'POST', redirect:'error', signal:AbortSignal.timeout(ms),
    headers:{authorization:'Bearer ' + credential, 'content-type':'application/json'}, body:JSON.stringify(body)});
  if (!result.ok) throw Object.assign(new Error('frames_unavailable'), {status:result.status, detail:(await result.text().catch(() => '')).slice(0, 300)});
  return result.json();
}

const letters = text => String(text || '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
// Whether every word painted in the picture is the name and is spelled as the customer spells it. One look, by a small model.
async function nameIsRight(jpeg, name, credential) {
  const answer = await ask('chat/completions', {model:reader(), max_tokens:1500, messages:[{role:'user', content:[
    {type:'text', text:'List every piece of text that is large enough to read in this picture, letter by letter exactly as painted, also when it is misspelled. One per line, nothing else. If there is none, answer: none'},
    {type:'image_url', image_url:{url:'data:image/jpeg;base64,' + jpeg.toString('base64')}}]}]}, credential, 20000);
  const seen = String(answer.choices?.[0]?.message?.content || '').split('\n').map(letters).filter(Boolean);
  const wanted = letters(name);
  return {right:seen.includes(wanted) && seen.every(text => wanted.includes(text) || text.includes(wanted)), seen, cost:Number(answer.usage?.cost) || 0};
}

async function sheetOf(film, lettered, credential) {
  const scene = film.kind === 'scene';
  const answer = await ask(scene ? 'images/generations' : 'images/edits', {model:model(film.kind), size, quality:process.env.NOA_FRAMES_QUALITY || 'high', output_format:'jpeg', n:1,
    prompt:scene ? scenePrompt(film, lettered) : noaPrompt(film, lettered),
    ...(scene ? {} : {images:[{image_url:'data:image/jpeg;base64,' + readFileSync(new URL('./noa-reference.jpg', import.meta.url)).toString('base64')}]})}, credential, scene ? 80000 : 170000);
  const image = answer.data?.[0]?.b64_json;
  if (!image) throw new Error('frames_empty');
  return {bytes:Buffer.from(image, 'base64'), usage:answer.usage || null};
}

// Four frames and a wide cover, from one drawing. A name that came out misspelled is worse than none, so it gets one
// second drawing without any lettering: the page writes the name itself.
export async function drawFrames(film) {
  const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
  if (!credential) throw new Error('frames_no_credential');
  const {default:sharp} = await import('sharp');
  const began = Date.now();
  let drawn = await sheetOf(film, true, credential), lettered = true;
  const usage = [drawn.usage];
  const small = await sharp(drawn.bytes).resize(1400).jpeg({quality:84}).toBuffer();
  const check = await nameIsRight(small, film.business, credential).catch(() => ({right:true, seen:['unchecked']}));
  // On the thief route the customer waits for these pictures, so there they get less time and then the card goes out without them.
  if (!check.right && Date.now() - began < (film.kind === 'scene' ? 45000 : 110000)) { drawn = await sheetOf(film, false, credential); usage.push(drawn.usage); lettered = false; }
  // What the model really handed back, before it is brought to the size the page cuts.
  const got = await sharp(drawn.bytes).metadata(), raw = [got.width, got.height, drawn.bytes.length];
  const whole = await sharp(drawn.bytes).resize(width * 2, height * 2, {fit:'fill'}).toBuffer();
  const cut = (left, top, w, h) => sharp(whole).extract({left, top, width:w, height:h});
  // A sliver off every inner edge: the dividing line is never exactly where it was asked for.
  const e = 8, at = [[width + e, 0], [0, 0], [width + e, height + e], [0, height + e]];
  const frames = await Promise.all(at.map(([left, top]) => cut(left, top, width - e, height - e).webp({quality:80}).toBuffer()));
  // WhatsApp shows the picture of a card wide. One tall frame cut wide loses the faces, so the first two stand side by
  // side as a strip, the first on the right, where a Hebrew reader begins.
  const half = ([left, top]) => cut(left, top + 24, width - e, Math.round((width - e) * 700 / 597)).resize(597, 700).toBuffer();
  const [first, second] = await Promise.all(at.slice(0, 2).map(half));
  const cover = await sharp({create:{width:1200, height:700, channels:3, background:'#0d0c0a'}})
    .composite([{input:second, left:0, top:0}, {input:first, left:603, top:0}]).jpeg({quality:84}).toBuffer();
  console.info('[noa frames]', JSON.stringify({ms:Date.now() - began, lettered, tries:usage.length, seen:check.seen, raw, usage}));
  return {parts:[cover, ...frames], lettered, usage, seen:check.seen, raw};
}

export async function mayDraw(contact) {
  const n = await one(`SELECT count(*) FILTER (WHERE contact_id=$2)::int AS chat, count(*)::int AS day FROM wa_messages
    WHERE environment=$1 AND direction='out' AND noa_sales_review ? 'frames' AND created_at>now()-interval '1 day'`, [env(), contact]);
  return n.chat < framesPerDay && n.day < dailyTotal();
}
export async function saveFrames(id, parts) {
  for (const [part, bytes] of parts.entries()) await q(`INSERT INTO noa_frames(environment,message_id,part,bytes) VALUES ($1,$2,$3,decode($4,'base64'))
    ON CONFLICT (environment,message_id,part) DO UPDATE SET bytes=EXCLUDED.bytes`, [env(), id, part, bytes.toString('base64')]);
}
// Part 0 is the cover, 1 to 4 the frames.
export async function frameBytes(id, part) {
  const row = await one(`SELECT encode(bytes,'base64') AS data FROM noa_frames WHERE environment=$1 AND message_id=$2 AND part=$3`, [env(), id, part]);
  return row ? Buffer.from(row.data, 'base64') : null;
}
export const frameUrl = (id, part) => { const token = sceneToken(id); return token && cfg.siteUrl + '/api/noa/frame?d=' + token + '&n=' + part; };
export const hasFrames = async id => !!await one('SELECT 1 FROM noa_frames WHERE environment=$1 AND message_id=$2 AND part=4', [env(), id]);

// Noa's script is one piece of speech. On screen it is four parts, cut between lines and close to equal in words.
export function quarters(script) {
  const lines = String(script || '').split('\n').map(line => line.trim()).filter(Boolean);
  const words = lines.map(line => line.split(/\s+/u).length), total = words.reduce((a, b) => a + b, 0);
  const beats = [[], [], [], []];
  let said = 0;
  lines.forEach((line, i) => { beats[Math.min(3, Math.floor((said + words[i] / 2) / total * 4))].push(line); said += words[i]; });
  return beats;
}
// The first lines of the payment page: whose film it is, its name, and its own first frame when there is one.
export async function orderFilm(order) {
  if (process.env.NOA_CLOSE !== 'on' || order.paid_at || !order.brief?.approved_script) return {};
  const draft = await one(`SELECT m.id,m.noa_sales_review->'film'->>'name' AS name FROM wa_checkout_links l JOIN wa_messages m ON m.environment=l.environment AND m.id=l.noa_draft_id
    WHERE l.environment=$1 AND l.order_id=$2 ORDER BY l.created_at DESC LIMIT 1`, [env(), order.order_id]);
  if (!draft) return {};
  const scene = readScene(order.brief.approved_script), business = scene?.business || draft.name || '';
  const picture = framesEnabled() && await hasFrames(draft.id) ? frameUrl(draft.id, 1) : null;
  return business || picture ? {film:{business, title:scene?.title || '', ...(picture ? {picture} : {})}} : {};
}
