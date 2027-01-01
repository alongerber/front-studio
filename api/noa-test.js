import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { handle, json, httpError, sha256 } from '../lib/util.js';
import { cfg } from '../lib/config.js';
import { payWords } from '../lib/pay-words.js';
import { warmNoaReply, reviewWarmSalesReply } from '../lib/noa-agent.js';
import { pageNoaEnabled, pageNoaReply, approvalOpen } from '../lib/noa-page.js';
import { statusNote } from '../lib/noa-page-text.js';
import { noaEntry } from '../lib/noa-channel.js';
import { noaTestSet } from '../lib/noa-test-set.js';
import { roastPriceText, roastApprovedText } from '../lib/noa-roast-text.js';
import { isNoContact, isOptOut, handoffReason, isPlainYes, approvalKind, launchPriceText, approvedDraftCode, bareScript, scriptEnd } from '../lib/noa-warm.js';
import { exampleCaption } from '../lib/noa-film-page.js';
import { addressLine, customerIs, readScene, sceneAfterLink, sceneApproved, scenePrice } from '../lib/noa-scene.js';
import { closeEnabled, linkWords } from '../lib/noa-close.js';
import { drawFrames, frameBytes, saveFrames, quarters } from '../lib/noa-frames.js';
import { warmState } from '../lib/noa-warm-core.js';
import { pacingPlan } from '../lib/noa-delay.js';
import { linkIn, linkName, linkNoteText } from '../lib/noa-reading.js';
import { businessNamed, researchNoteText, researchMark, researchEnabled } from '../lib/noa-research.js';
import { cardEnabled, scriptBeats, scriptCard } from '../lib/noa-card.js';
import sharp from 'sharp';

// Preview-only sandbox for Alon to chat with the new Noa.
// No WhatsApp sends or payments. Disabled in production.
// The preview simulates approval without issuing a payable link.
export const config = { maxDuration: 300 };

// Reply + human pacing plan (bubbles with typing delays) for the test page.
// The delay is applied client-side on display; the API itself stays fast.
function paced(reply, script, extra = {}) {
  return json({ reply, script: Boolean(script), bubbles: pacingPlan(reply, { isScript: Boolean(script) }), ...extra });
}

// One sandbox turn. `brain` picks the engine: 'page', 'legacy', or the deployment's own setting.
// `offer` picks what she sells: her own film, 'scene', the film of the thief ad, or 'roast', the groom roast.
// `from` = status: a customer of the short link in a WhatsApp status, as lib/whatsapp.js tells her.
const arrived = value => value === 'status' ? statusNote : '';
const offerName = value => ['scene','roast'].includes(value) ? value : 'business';
async function turn(history, brain, model, offer = 'business', from = null) {
  const latest = history.at(-1);
  if (!latest || latest.role !== 'user') throw httpError(400, 'no_message');
  if (isOptOut(latest.content)) return {reply:'הדגמה בלבד. בוואטסאפ בקשת הסרה עוצרת את המענה.', script:false};
  if (handoffReason(latest.content)) return {reply:'הדגמה בלבד. בוואטסאפ הבקשה נשמרת לטיפול בכתב.', script:false};
  if (isNoContact(latest.content)) return {reply:'עוצרת כאן. אם תרצה לחזור לזה בהמשך, אני פה.', script:false};
  if (offer !== 'business' || brain === 'page' || (brain !== 'legacy' && pageNoaEnabled())) {
    // The sandbox has no stored drafts: a page draft is the message that carries the script marker.
    const sent = history.filter(t => t.role === 'assistant');
    const draft = sent.findLast(t => t.content.includes(scriptEnd));
    const code = draft ? sha256(draft.content).slice(0, 10).toUpperCase() : null;
    const lastIsDraft = !!draft && draft === sent.at(-1);
    if (code && approvalOpen(history, offer) && (approvedDraftCode(latest.content) === code || approvalKind(latest.content) === 'explicit' || (lastIsDraft && approvalKind(latest.content)))) {
      if (offer === 'roast') return {reply:roastPriceText + '.\n' + cfg.siteUrl + '/noa-order#w=sandbox&offer=roast\n' + roastApprovedText, script:false, engine:'code'};
      if (closeEnabled()) {
        const words = await linkWords(history, {offer, address:offer === 'scene' ? addressLine(customerIs(history)).replace(/ מילת האישור:.*$/u, '') : 'בלשון שהלקוח כתב בה על עצמו. כשלא ברור, בלשון זכר.'});
        if (words) return {reply:words + '\n\n' + (offer === 'scene' ? scenePrice() + ' ₪, מחיר סופי' : launchPriceText) + payWords(', בכרטיס אשראי או בפייפאל') + '.\nמוכן עד 7 ימי עסקים, כולל סבב תיקונים אחד.\n' + cfg.siteUrl + '/noa-order#w=sandbox' + (offer === 'scene' ? '&offer=scene' : ''), script:false, engine:'link words'};
      }
      return offer === 'scene' ? {reply:sceneApproved(scenePrice()) + '.\n' + cfg.siteUrl + '/noa-order#w=sandbox&offer=scene\n' + sceneAfterLink, script:false, engine:'code'} : {reply:launchPriceText + '.\n' + cfg.siteUrl + '/noa-order#w=sandbox\nהתסריט שאישרת הוא זה שנפיק.', script:false, engine:'code'};
    }
    const started = Date.now();
    // As on WhatsApp: when she asks for a search it runs, and its line goes under the customer's last words.
    let looked = null;
    const lookUp = offer === 'business' && researchEnabled() && !latest.content.includes(researchMark) ? async asked => {
      const found = await researchNoteText(asked);
      looked = {asked, ...(found.text ? {match:found.match, note:found.text} : {error:found.error})};
      if (found.text) latest.content += '\n' + researchMark + found.text;
      return found.text || null;
    } : null;
    const result = await pageNoaReply(history, {draftCode:code, model, offer, lookUp, note:arrived(from)});
    // The picture she would send, drawn here only to be measured.
    let card = null;
    if (result?.script && result.picture?.beats?.length && cardEnabled()) {
      const began = Date.now();
      card = await scriptCard(result.picture).then(c => ({name:result.picture.business, rows:result.picture.beats.length, columns:c.columns, height:c.height, bytes:c.data.length, ms:Date.now() - began}),
        error => ({error:error?.message || 'failed'}));
    }
    if (result) return {reply:result.text, script:result.script, engine:'page', model:result.model, usage:result.usage,
      ...(looked ? {looked} : {}), ...(result.screen?.length ? {screen:result.screen} : {}), ...(card ? {card} : {}), ...(result.review.film ? {film:result.review.film} : {}),
      ms:Date.now() - started, ...(code ? {draft_code:code} : {}), ...(result.scene ? {scene:result.scene} : {}), ...(result.example ? {example_film:true} : {}), ...(result.ownerNote ? {owner_note:result.ownerNote} : {})};
    // The older engine knows only her own film: no answer is better than an answer about another offer.
    if (offer !== 'business') return {reply:'', script:false, engine:'none'};
  }
  const state = warmState(history);
  if (isPlainYes(latest.content) && state.brief.lastDraft >= 0 && state.brief.lastDraft === state.history.length - 2)
    return {reply:launchPriceText + '. בהדגמה השלב הבא הוא קישור לתשלום. התסריט שאישרת הוא זה שנפיק.', script:false};
  const result = await reviewWarmSalesReply(history,await warmNoaReply(history),{isTest:true});
  return {reply:result.text, script:result.script, engine:'legacy', review:result.review,
    ...(result.reason ? { fallback:true, reason:result.reason, checks:result.checks } : {}) };
}

const clean = history => (Array.isArray(history) ? history : [])
  .filter(t => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
  .slice(-60)
  .map(t => ({ role: t.role, content: t.content.slice(0, t.role === 'assistant' ? 3000 : 1250) }));
const modelName = value => typeof value === 'string' && /^[a-z0-9-]+\/[a-z0-9.-]+$/u.test(value) ? value : null;

export const POST = handle(async request => {
  if (process.env.VERCEL_ENV === 'production') throw httpError(404, 'not_found');
  const body = await request.json().catch(() => ({}));
  const {reply, script, ...extra} = await turn(clean(body.history), body.brain, modelName(body.model), offerName(body.offer), body.from);
  return paced(reply, script, extra);
});

// &film=on in a scripted check: her answers to who asks for a site or for an example, while both are still switched off
// everywhere. Nothing is sent, and the address of the film is made up.
const trial = {NOA_THIEF:'on', NOA_FILM_PAGE:'on', NOA_EXAMPLE_FILM:'https://example.com/example.mp4'};
const own = Object.fromEntries(Object.keys(trial).map(name => [name, process.env[name]]));
const filmTrial = on => Object.keys(trial).forEach(name => {
  const value = on ? trial[name] : own[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
});

// The same turns for scripted checks: ?set=<a conversation of the fixed test set>, or ?m=<customer message>
// repeated for several turns in a row ({silence} = ten minutes with no answer),
// &s=<state from the previous answer> to continue. {code} in a message stands for the standing draft code.
export const GET = handle(async request => {
  if (process.env.VERCEL_ENV === 'production') throw httpError(404, 'not_found');
  const query = new URL(request.url).searchParams;
  // ?read=<address>: what Noa would be told about the page or the PDF behind a link.
  if (query.get('read')) {
    const url = linkIn(query.get('read'));
    return json({link:url ? linkName(url) : null, ...(url ? await linkNoteText(url) : {error:'no_address'})});
  }
  // ?research=<name>, or <name | field | town>: what Noa would be told about a business a customer named.
  if (query.get('research')) return json({name:query.get('research').slice(0, 90), ...(await researchNoteText(query.get('research').slice(0, 90)))});
  // ?card=1: the picture of a script, drawn on this deployment from a fixed example. No model and no cost: it shows
  // that the fonts travelled with the function. The small copy is only for looking at.
  if (query.get('card')) {
    const began = Date.now();
    const script = 'נשארת בחוץ?\nבשתיים בלילה, בלי מפתח, כל אחד נהיה מנומס מאוד.\n\nאני מכירה מישהו שכולם מתקשרים אליו בשתיים בלילה.\n\nהמנעולן של חיפה. תתקשר היום, 04-5550123.';
    const card = await scriptCard({business:'המנעולן של חיפה', beats:scriptBeats(script, ['נועה קרוב למצלמה. על המסך: ״נשארת בחוץ?״', 'נועה נשענת לאחור, חצי חיוך.', 'מסך הסיום: המנעולן של חיפה והלוגו.'])});
    const small = await sharp(card.data).resize({width:300}).jpeg({quality:55}).toBuffer();
    return json({width:card.width, height:card.height, columns:card.columns, bytes:card.data.length, ms:Date.now() - began, sharp:sharp.versions.sharp, small:small.toString('base64')});
  }
  let history = [];
  if (query.get('s')) {
    try { history = JSON.parse(inflateRawSync(Buffer.from(query.get('s'), 'base64url')).toString('utf8')); }
    catch { throw httpError(400, 'bad_state'); }
  }
  if (query.get('show')) {
    const kept = 'sandbox:' + query.get('show');
    if (query.has('n')) return new Response(await frameBytes(kept, Number(query.get('n'))), {headers:{'content-type':query.get('n') === '0' ? 'image/jpeg' : 'image/webp'}});
    return new Response('<!doctype html><title>frames</title><body style="margin:0;background:#000">' + [1, 2, 3, 4].map(n => `<img src="?show=${encodeURIComponent(query.get('show'))}&n=${n}" style="height:985px">`).join(''), {headers:{'content-type':'text/html; charset=utf-8'}});
  }
  // ?draw=1&s=<state>: the pictures of the last script of that chat, as a thumbnail, with what they took.
  if (query.get('draw')) {
    const {default:sharp} = await import('sharp');
    const body = history.findLast(t => t.role === 'assistant' && t.content.includes(scriptEnd))?.content;
    const scene = readScene(body), film = scene ? {kind:'scene', ...scene} : {kind:'noa', business:query.get('name') || '', look:query.getAll('look'),
      beats:quarters(bareScript(body.split(scriptEnd, 1)[0])).map(lines => lines.join(' '))};
    if (modelName(query.get('pm'))) process.env.NOA_FRAMES_MODEL = query.get('pm');
    const drawing = Date.now(), {parts, lettered, usage, seen} = await drawFrames(film);
    // &keep=<name>: kept in the sandbox's own store, to be looked at in a browser with ?show=<name>.
    if (query.get('keep')) { await saveFrames('sandbox:' + query.get('keep'), parts); return json({ms:Date.now() - drawing, lettered, seen, usage}); }
    const tiles = await Promise.all(parts.slice(1).map(part => sharp(part).resize(110).toBuffer()));
    const high = (await sharp(tiles[0]).metadata()).height;
    const thumb = await sharp({create:{width:440, height:high, channels:3, background:'#000'}}).composite(tiles.map((input, i) => ({input, left:330 - i * 110, top:0}))).webp({quality:38}).toBuffer();
    return json({ms:Date.now() - drawing, lettered, usage, seen, bytes:parts.map(p => p.length), thumb:thumb.toString('base64')});
  }
  filmTrial(query.get('film') === 'on');
  const messages = (noaTestSet[query.get('set')] || query.getAll('m')).map(m => m.trim()).filter(Boolean);
  if (!messages.length) throw httpError(400, 'no_message');
  const began = Date.now(), turns = [];
  for (const message of messages) {
    if (Date.now() - began > 42000) { turns.push({customer:message, skipped:'out_of_time'}); continue; }
    const draft = history.filter(t => t.role === 'assistant').findLast(t => t.content.includes(scriptEnd));
    if (message === '{silence}') {
      const started = Date.now();
      const nudge = await pageNoaReply(history, {nudge:true, note:arrived(query.get('from')), model:modelName(query.get('model')), offer:offerName(query.get('offer')),
        draftCode:draft ? sha256(draft.content).slice(0, 10).toUpperCase() : null});
      if (nudge?.text) history.push({role:'assistant', content:nudge.text});
      turns.push({customer:'(עשר דקות בלי תשובה)', noa:nudge?.text || '', engine:nudge?.text ? 'page' : nudge?.skip ? 'closed' : 'none',
        ...(nudge?.text ? {script:nudge.script, ms:Date.now() - started, cost:nudge.usage?.cost} : {})});
      continue;
    }
    let said = message.replaceAll('{code}', draft ? sha256(draft.content).slice(0, 10).toUpperCase() : '');
    // As on WhatsApp: the business named in an opening line is looked up once, and the note goes under the customer's words.
    const opening = !history.length && researchEnabled() ? said.match(/^[^\n]*?העסק שלי:?/u)?.[0] : null;
    const named = opening ? businessNamed(said, opening) : null;
    let research;
    if (named) {
      research = await researchNoteText(named);
      if (research.text) said += '\n' + researchMark + research.text;
    }
    // On WhatsApp the opening line itself is not part of what she reads.
    const entry = query.get('from') === 'status' ? noaEntry(said) : null;
    if (entry) said = said.slice(entry.prefix.length).trim() || 'הגעתי מהסטטוס';
    history = clean([...history, {role:'user', content:said}]);
    const {reply, usage, ...rest} = await turn(history, query.get('brain'), modelName(query.get('model')), offerName(query.get('offer')), query.get('from'));
    history.push({role:'assistant', content:reply});
    if (rest.example_film) history.push({role:'assistant', content:exampleCaption});
    turns.push({customer:said, noa:reply, ...rest, ...(named ? {research:research.text ? research.match : research.error} : {}),
      ...(usage ? {cost:usage.cost, cached:usage.prompt_tokens_details?.cached_tokens} : {})});
  }
  return json({turns, state:deflateRawSync(Buffer.from(JSON.stringify(history))).toString('base64url')});
});
