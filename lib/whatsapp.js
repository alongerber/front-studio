import { adOpening, chatOffer, noaEntry, paidWhatsAppArm, referralOffer, roastChannel, saysThief, statusChannel, storedNoaChannel, thiefChannel, thiefEnabled } from './noa-channel.js';
import { statusNote } from './noa-page-text.js';
import { generateNoaReply, warmNoaReply, reviewWarmSalesReply, reserveGeneration } from './noa-agent.js';
import { approvalOpen, pageNoaEnabled, pageNoaReply, pageVoice, ownerMark, isLeadNote, leadNoteText, leadSubject, leadTranscript } from './noa-page.js';
import { voiceEnabled, voiceMark, voiceNoteText } from './noa-voice.js';
import { imageEnabled, imageMark, imageNoteText, imagesPerDay } from './noa-image.js';
import { researchEnabled, researchMark, researchNoteText, researchLimit, businessNamed } from './noa-research.js';
import { cardEnabled, scriptCard } from './noa-card.js';
import { readingEnabled, fileMark, linkMark, linkClosed, filesPerDay, linksPerDay, fileNoteText, linkNoteText, linkIn, linkName } from './noa-reading.js';
import { salesAudit, auditVersion } from './noa-sales-review.js';
import { createHmac } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { closeEnabled, linkWords } from './noa-close.js';
import { drawFrames, framesEnabled, frameUrl, hasFrames, mayDraw, saveFrames, quarters } from './noa-frames.js';
import { q, one, transaction } from './db.js';
import { cfg } from './config.js';
import { payWords } from './pay-words.js';
import { httpError, safeEqual, sha256, uuid } from './util.js';
import { saveSupport, flushSupport } from './support.js';
import { rateLimit } from './store.js';
import { workshopState, workshopTurn } from './noa-workshop.js';
import { activeNoaWorkshop, createCheckoutLink, ensureCustomer, noaCheckoutUrl, salesToken, latestNoaDraft, createApprovedNoaLink, sendExample } from './wa-sales.js';
import { exampleCaption, exampleFilm, writtenName } from './noa-film-page.js';
import { noaLaunchAvailable, noaLaunchPlacesLeft } from './noa-checkout.js';
import { roastApprovedText, roastPriceText, roastStuckText, roastWordsPlease } from './noa-roast-text.js';
import { sceneAfterLink, sceneApproved, sceneArrived, scenePaid, scenePrice, sceneProduct, sceneStuck, sceneWordsPlease, addressIssues, addressLine, approvalWord, customerIs, readScene } from './noa-scene.js';
import { linkFor, sceneMessage, sceneMessageId, sceneOrder, scenePageEnabled, sceneQuote, sceneUrl, chatUrl } from './noa-scene-order.js';

import { warmNoaEnabled, noaLaunchPaused, approvedDraftCode, isUnconditionalCheckoutRequest,
  isNoContact, isOptOut, isPlainYes, approvalKind, handoffReason, approvalHelp, launchFullText, launchPriceText, noaIntroduction, scriptEnd, bareScript } from './noa-warm.js';
import { paceEnabled, paceBudgetMs, whatsappPlan, sleep } from './noa-delay.js';

const DAY = 86400000;
const deliveryProbe = 'בדיקת מסירה לנועה — מה מחיר הסרטון?';
const env = () => cfg.environment;
const setting = key => process.env['WA_' + key] || '';
const mode = () => ['qa', 'live'].includes(setting('MODE')) ? (env() === 'preview' ? 'qa' : setting('MODE')) : 'off';
const finiteText = (s, max = 300) => typeof s === 'string' && s.length > 0 && s.length <= max ? s : null;
const timestamp = value => {
  const n = Number(value) * 1000;
  return Number.isFinite(n) && n > 0 && n <= Date.now() + 300000 ? new Date(n).toISOString() : null;
};

export async function signedJson(request, secret, header, version, tolerance, limit) {
  if (!secret) throw httpError(503, 'channel_not_configured');
  const parts = Object.fromEntries((request.headers.get(header) || '').split(',').map(v => v.trim().split('=')));
  if (!/^\d+$/.test(parts.t || '') || !/^[a-f0-9]{64}$/.test(parts[version] || '') ||
      Math.abs(Date.now() / 1000 - Number(parts.t)) > tolerance) throw httpError(401, 'bad_signature');
  const reader = request.body?.getReader();
  if (!reader) throw httpError(400, 'empty_body');
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw httpError(413, 'payload_too_large'); }
    chunks.push(Buffer.from(value));
  }
  const raw = Buffer.concat(chunks);
  const mac = createHmac('sha256', secret).update(parts.t + '.').update(raw).digest('hex');
  if (!safeEqual(mac, parts[version])) throw httpError(401, 'bad_signature');
  try { return JSON.parse(raw.toString('utf8')); } catch { throw httpError(400, 'invalid_json'); }
}

function metaConfigured() {
  return setting('META_TOKEN') && /^\d+$/.test(setting('PHONE_ID'));
}

function configuredForSending() {
  const url = setting('ELEVENLABS_INBOUND_URL');
  return /^https:\/\/api(?:\.us|\.eu)?\.elevenlabs\.io\/v1\/convai\/api-integrations\/custom_channel\/triggers\/[A-Za-z0-9_-]+\/async_message$/.test(url) &&
    setting('ELEVENLABS_INBOUND_SECRET') && metaConfigured();
}

async function chat(contact) {
  return one('SELECT * FROM wa_chats WHERE environment = $1 AND contact_id = $2', [env(), contact]);
}
const connectedContact = c => c && !!(c.phone || c.bsuid) && (mode() === 'live' || (mode() === 'qa' && c.is_test));
function allowed(c) {
  return connectedContact(c) && !c.opted_out_at && !c.handoff_at &&
    (!c.paused_until || new Date(c.paused_until).getTime() <= Date.now()) &&
    c.last_inbound_at && Date.now() - new Date(c.last_inbound_at).getTime() < DAY;
}

async function alertOwner(c, id, message) {
  if (!c || c.is_test) return;
  // Existing owner-only support route: no customer email or fabricated order is created.
  const saved = await saveSupport({ clientRef: 'wa:' + sha256(id), email: '',
    message: 'פניית וואטסאפ שדורשת טיפול\nטלפון: ' + (c.phone || 'מזהה וואטסאפ') + '\n' + message,
    phone: c.phone, name: null, source: 'whatsapp', kind: 'support', isTest: false });
  if (saved && !saved.duplicate) await flushSupport({ id: saved.id });
}

// What Noa asks the studio to do. A lead she marks as worth a proposal of its own reaches the owner with the
// conversation, so the proposal can be prepared from the alert alone. One such alert per customer in an hour.
// What a chat is about, as the owner's alerts name it.
const productName = (channel, price) => chatOffer(channel) === 'scene' ? sceneProduct + ' ב־' + scenePrice(price) + ' ₪' : chatOffer(channel) === 'roast' ? 'רוסט לחתן ב־590 ₪' : 'נועה ב־590 ₪';
async function noaNote(c, key, reply, history) {
  if (!c || c.is_test || !reply?.ownerNote) return;
  const product = '\nמוצר: ' + productName(c.noa_channel, reply.review?.price) + '\n' + cfg.siteUrl + '/admin#whatsapp';
  if (!isLeadNote(reply.ownerNote)) return alertOwner(c, key + ':noa-note', 'נועה מבקשת טיפול: ' + reply.ownerNote + product);
  const told = c.phone && await one(`SELECT 1 FROM support_requests WHERE environment=$1 AND source='whatsapp' AND phone=$2
    AND position($3 in message)>0 AND created_at>now()-interval '1 hour' LIMIT 1`, [env(), c.phone, leadSubject]);
  if (told) return;
  return alertOwner(c, key + ':noa-lead', leadSubject + '\nנועה: ' + (leadNoteText(reply.ownerNote) || 'ליד שמצדיק הצעה מותאמת') +
    product + '\n\nהשיחה:\n' + leadTranscript(history, reply.text));
}

// Work that goes on after the answer to WhatsApp, or to the page, has been given. Tests wait for it.
const later = async work => { const running = work().catch(error => console.warn('[noa later]', error?.message || 'unavailable')); if (process.env.VERCEL) waitUntil(running); else await running; };

// The message that carries the payment link, in Noa's own words about this customer's own film. The price and the terms
// under them are the system's. Null when she could not write it in time, or while this is switched off.
async function linkMessage(c, route, link, {scene, key = null, said = null}) {
  if (!closeEnabled() || !link?.url) return null;
  const history = noaHistory(await noaRecent(c, route, key || undefined));
  if (said) history.push({role:'user', content:said});
  const who = customerIs(history);
  const words = await linkWords(history, {offer:scene ? 'scene' : 'business',
    address:scene ? addressLine(who).replace(/ מילת האישור:.*$/u, '') : 'בלשון שהלקוח כתב בה על עצמו. כשלא ברור, בלשון זכר.',
    check:text => [...pageVoice({message:text}, history), ...(scene ? addressIssues(text, who) : [])]});
  if (!words) return null;
  const price = scene ? scenePrice(link.amount) : String(Number(cfg.noa.amount));
  const terms = (scene ? price + ' ₪, מחיר סופי' : launchPriceText) + payWords(', בכרטיס אשראי או בפייפאל') + '.\nמוכן עד 7 ימי עסקים, כולל סבב תיקונים אחד.';
  return {text:words + '\n\n' + terms + '\n' + link.url, body:words + '\n\n' + terms, url:link.url, price, draft:(await latestNoaDraft(c.contact_id, route))?.id};
}

async function warnLaunchPlaces(c) {
  const left = await noaLaunchPlacesLeft(), all = cfg.noa.launchBusinessLimit;
  if (left > 2) return;
  const state = left === 0 ? `כל ${all} מקומות ההשקה תפוסים. פונים חדשים מקבלים עכשיו הודעה שהמקומות תפוסים.`
    : left === 1 ? `נשאר מקום השקה אחד מתוך ${all}.` : `נשארו ${left} מקומות השקה מתוך ${all}.`;
  // Once per customer and level, so a repeated approval does not alert twice.
  await alertOwner(c,'noa-launch-left:'+c.contact_id+':'+left,
    state+' הלקוח הזה אישר תסריט וקיבל קישור תשלום. זה הזמן לעצור את המודעות.');
}

// Owner tester allowlist (WA_TESTER_PHONES, comma separated, any Israeli format).
// A listed sender is a test chat from the first message: pilot-eligible, and the
// production checkout stays blocked for test chats, so no real money can move.
const normalizePhone = p => { const d = String(p || '').replace(/\D/g, '');
  return d.startsWith('972') ? d : d.startsWith('0') ? '972' + d.slice(1) : d; };
function isTesterPhone(phone) {
  return !!phone && setting('TESTER_PHONES').split(',').map(normalizePhone).filter(Boolean)
    .includes(normalizePhone(phone));
}
export const mediaReply = 'קיבלתי. אני לא רואה תמונות או סרטונים כאן, אז ספר לי במילים מה העסק מוכר.';
// What Noa answers to a message she cannot read: once, then once more in other words, then nothing.
// The owner is told every time, so a customer who keeps sending recordings is answered by a person.
export const wordsPlease = {
  media: [mediaReply, 'גם את זה אני לא רואה כאן. כתוב לי במילים ואני ממשיכה מיד.'],
  audio: ['ההקלטה לא נפתחת לי כאן. אפשר לכתוב לי את זה במילים?', 'גם ההקלטה הזאת לא נפתחת לי. כתוב לי במילים ואני ממשיכה מיד.'],
  long: ['ההקלטה ארוכה מדי בשבילי. אפשר לכתוב לי את העיקר במילים?', 'גם ההקלטה הזאת לא נפתחת לי. כתוב לי במילים ואני ממשיכה מיד.'],
  other: ['ההודעה הזאת לא נפתחת לי כאן. אפשר לכתוב לי את זה במילים?', 'גם זו לא נפתחת לי. כתוב לי במילים ואני ממשיכה מיד.'],
  // Where Noa reads pictures: one that could not be read, one more than she reads in a day, and a video or a file.
  image: ['התמונה לא נפתחת לי כאן. אפשר לכתוב לי במילים מה רואים בה?', 'גם התמונה הזאת לא נפתחת לי. כתוב לי במילים ואני ממשיכה מיד.'],
  many: ['יש לי מספיק תמונות בשביל התסריט. מה שחסר, כתוב לי במילים.', 'את מה שחסר כתוב לי במילים ואני ממשיכה מיד.'],
  file: ['סרטונים וקבצים לא נפתחים לי כאן. תמונה אני כן רואה, ואפשר גם לכתוב לי במילים.', 'גם את זה אני לא פותחת כאן. כתוב לי במילים ואני ממשיכה מיד.'],
  // Where Noa reads PDF files: one that could not be read, one too long, one more than she reads in a day,
  // and a video or a file of another kind.
  doc: ['הקובץ לא נפתח לי כאן. אפשר לכתוב לי במילים את העיקר ממנו?', 'גם הקובץ הזה לא נפתח לי. כתוב לי במילים ואני ממשיכה מיד.'],
  longDoc: ['הקובץ ארוך מדי בשבילי. אפשר לשלוח רק את העמודים החשובים, או לכתוב לי את העיקר במילים?', 'גם הקובץ הזה ארוך לי מדי. כתוב לי את העיקר במילים ואני ממשיכה מיד.'],
  manyDocs: ['יש לי מספיק קבצים בשביל התסריט. מה שחסר, כתוב לי במילים.', 'את מה שחסר כתוב לי במילים ואני ממשיכה מיד.'],
  otherFile: ['סרטונים וקבצים כאלה לא נפתחים לי כאן. תמונה וקובץ PDF אני כן רואה, ואפשר גם לכתוב לי במילים.', 'גם את זה אני לא פותחת כאן. כתוב לי במילים ואני ממשיכה מיד.'],
};

// A chat nobody has claimed belongs to Noa: her ads and her page are how customers reach this number now. The older
// studio chat keeps what is already its own, which is a conversation it is in the middle of or a customer with an
// order of its product. NOA_NEW_CHATS=studio restores the earlier rule.
const noaTakesNewChats = () => warmNoaEnabled() && pageNoaEnabled() && !noaLaunchPaused() && process.env.NOA_NEW_CHATS !== 'studio';
async function olderStudioChat(c) {
  if (c.conversation_id && c.conversation_started_at && Date.now() - new Date(c.conversation_started_at).getTime() < 12*3600000) return true;
  return !!await one(`SELECT 1 FROM wa_checkout_links WHERE environment=$1 AND contact_id=$2 AND product=$3 LIMIT 1`, [env(),c.contact_id,cfg.product.id]);
}

async function registeredWhatsAppAd(referral) {
  const id = referral?.source_id;
  if (referral?.source_type !== 'ad' || typeof id !== 'string' || !/^\d{5,22}$/u.test(id)) return null;
  return one(`SELECT a.arm, (a.qa OR f.is_test) AS qa FROM noa_campaign_ads a
    JOIN noa_media_flights f USING(environment,campaign)
    WHERE a.environment=$1 AND a.ad=$2 AND f.channel='wa_ad'`, [env(),id]);
}

async function recordIncoming(m) {
  const id = finiteText(m.id), phone = finiteText(m.from, 30), bsuid = finiteText(m.from_user_id, 100);
  const contact = bsuid || phone, at = timestamp(m.timestamp);
  if (!id || !contact || !at || (phone && !/^\d+$/.test(phone))) return null;
  const caption = finiteText(m.image?.caption || m.video?.caption || m.document?.caption, 4096);
  // A reply the customer tapped instead of typing (a button, a suggested opening line) is still their words.
  const tapped = m.type === 'button' ? finiteText(m.button?.text, 4096) :
    m.type === 'interactive' ? finiteText(m.interactive?.button_reply?.title || m.interactive?.list_reply?.title, 4096) : null;
  const raw = m.type === 'text' ? finiteText(m.text?.body, 4096) : tapped || caption;
  // Which kinds of message arrive that are not plain text, or arrive without words. The kind only: never the sender or the content.
  if (m.type !== 'text' || !raw) console.info('[wa in]', JSON.stringify({type:finiteText(m.type, 40) || typeof m.type,
    words:!!raw, voice:m.audio?.voice === true || undefined, ad:m.referral?.source_type === 'ad' || undefined,
    inner:finiteText(m.interactive?.type || m.unsupported?.type, 40) || undefined, code:Number(m.errors?.[0]?.code) || undefined,
    // The names of the fields that arrived, never their values: enough to learn a kind this code does not know yet.
    fields:raw ? undefined : Object.keys(m).filter(key => /^[a-z_]{1,30}$/u.test(key)).sort().slice(0, 20)}));
  const qaCode = setting('QA_START_CODE');
  const tester = isTesterPhone(phone);
  const qaTest = !!(qaCode && raw && (raw === qaCode || raw.startsWith(qaCode+' ') || raw.startsWith(qaCode+'\n')));
  const isTest = tester || qaTest;
  let body = qaTest ? raw.slice(qaCode.length).trim() || 'בדיקת נועה' : raw;
  await q(`INSERT INTO wa_chats (environment, contact_id, phone, bsuid, last_inbound_at, is_test, noa_pilot_eligible)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (environment,contact_id) DO UPDATE SET
    phone = COALESCE(EXCLUDED.phone,wa_chats.phone), bsuid = COALESCE(EXCLUDED.bsuid,wa_chats.bsuid),
    last_inbound_at = GREATEST(wa_chats.last_inbound_at,EXCLUDED.last_inbound_at),
    is_test = wa_chats.is_test OR EXCLUDED.is_test,
    noa_pilot_eligible = wa_chats.noa_pilot_eligible OR EXCLUDED.noa_pilot_eligible, updated_at = now()`,
    [env(), contact, phone, bsuid, at, isTest, tester]);
  const c = await chat(contact);
  await ensureCustomer(contact);
  const probe=body === deliveryProbe;
  const referral = referralOffer(m.referral);
  // An ad test must not grant tester access or change a customer's checkout permissions.
  const registered = probe || referral==='perfume' ? null : await registeredWhatsAppAd(m.referral);
  const registeredArm = registered?.qa ? null : paidWhatsAppArm(registered?.arm);
  // A customer who came from one of Noa's own ads and whose message arrived without its words (a kind Meta
  // does not pass on) is answered as that ad's opening line, which is what the ad puts in the message box.
  if (!body && registeredArm && ['unsupported','unknown','button','interactive'].includes(m.type) && adOpening(registeredArm)) {
    body = adOpening(registeredArm);
    console.info('[wa in]', JSON.stringify({type:finiteText(m.type, 40), assumed:'ad_opening'}));
  }
  // Meta now and then withholds a new customer's first message from this API (code 131060): it shows on the
  // phone, and arrives here without its words and without the ad it came from. While Noa answers this number,
  // such a first message is taken as the general opening line of her ads. A new customer who was asked for
  // words because nothing of theirs could be read is taken the same way when the words (or a recording, or
  // a picture) arrive, so the answer comes from Noa and not from the older studio chat.
  let assumedAd = false, assumedThief = false;
  const unplaced = !probe && !registeredArm && !referral && !c.noa_route_id && !c.noa_pilot_active && !c.conversation_id &&
    warmNoaEnabled() && process.env.NOA_ASSUME_AD_ENTRY !== 'off';
  const withheld = !body && m.type === 'unsupported' && Number(m.errors?.[0]?.code) === 131060;
  const follows = body ? m.type === 'text' && !noaEntry(body) && !body.startsWith(perfumeSource) : ['audio','image'].includes(m.type);
  if (unplaced && (withheld || follows)) {
    // Everything this customer and the business said before this message. The message itself is left out, so
    // one that is delivered twice is read the same way both times.
    const earlier = await one(`SELECT count(*) FILTER (WHERE id<>$3)::int AS every,
      count(*) FILTER (WHERE id<>$3 AND direction='in' AND body IS NULL AND created_at>now()-interval '1 day')::int AS wordless,
      count(*) FILTER (WHERE id<>$3 AND (direction='owner' OR (direction='in' AND body IS NOT NULL)))::int AS spoken,
      max(body) FILTER (WHERE id=$3) AS known
      FROM wa_messages WHERE environment=$1 AND contact_id=$2`, [env(),contact,id]);
    if (withheld && (earlier.known || !earlier.every)) body = earlier.known || adOpening('wa_ad');
    assumedAd = withheld ? !!body : earlier.wordless > 0 && !earlier.spoken;
    // While the thief film is the ad that is running, a first message Meta withheld is taken as that ad's.
    if (assumedAd && thiefEnabled() && process.env.NOA_ASSUME_AD_ARM === thiefChannel) {
      assumedThief = true;
      if (withheld && !earlier.known) body = adOpening(thiefChannel);
    }
    if (assumedAd) console.info('[wa in]', JSON.stringify({type:finiteText(m.type, 40), assumed:withheld ? 'ad_first_message' : 'ad_after_unread'}));
  }
  const opener=noaEntry(body || '');
  const directArm = registeredArm || paidWhatsAppArm(opener?.channel);
  // The thief film's own line, its ad, or a new customer who names it: one offer, whichever of them arrived.
  const thief = !probe && !registeredArm && referral !== 'perfume' && opener?.channel !== roastChannel && (opener?.channel === thiefChannel || referral === 'scene' || assumedThief ||
    (!opener && (!referral || referral === 'unidentified') && !c.noa_route_id && !c.noa_pilot_active && !c.conversation_id && saysThief(body)));
  const offer = probe ? 'noa_test' : thief ? 'scene' : registeredArm || assumedAd ? 'noa' : referral;
  let source = c.noa_channel;
  if (probe) source = 'site_ad';
  else if (offer==='scene') source = thiefChannel;
  // The roast's own opening line decides, also when the ad it came with is one of Noa's.
  else if (referral !== 'perfume' && (opener?.channel === roastChannel || (referral === 'roast' && !registeredArm))) source = roastChannel;
  else if (offer==='noa') source = directArm || 'wa_ad';
  else if (offer==='noa_post') source = 'wa_direct';
  else if (offer || body?.startsWith(perfumeSource)) source = null;
  else if (opener) source = storedNoaChannel(opener,c.noa_channel);
  // A new customer's recording or picture is read by Noa from the first message, as her own chats are.
  const unclaimed = !c.noa_route_id && !c.noa_pilot_active && !opener && !offer && !probe && !body?.startsWith(perfumeSource) &&
    noaTakesNewChats() && !await olderStudioChat(c);
  const noaChat = c.noa_route_id || c.noa_pilot_active || opener || offer === 'scene' || offer === 'roast' || offer === 'noa' || offer === 'noa_post' || unclaimed;
  const attached=['image','video','document','audio'].includes(m.type);
  const service=attached && !offer && await one(`SELECT 1 FROM wa_checkout_links l JOIN orders o USING(order_id,environment)
    WHERE l.environment=$1 AND l.contact_id=$2 AND o.product='noa_590' AND o.paid_at IS NOT NULL
      AND o.status IN ('paid','partially_refunded') AND o.production_stage IS DISTINCT FROM 'completed' LIMIT 1`,[env(),contact]);
  // A voice note in a chat Noa is answering becomes the words that were said, and is then handled as a written message.
  let voice = null;
  if (m.type === 'audio' && !body && !service && noaChat && voiceEnabled() && metaConfigured() && allowed(c)) {
    // Delivered again (the chat was busy the first time): the words it already has are used, not a second transcription.
    const known = await one('SELECT body FROM wa_messages WHERE environment=$1 AND id=$2', [env(),id]);
    if (!known) voice = await voiceNoteText(m.audio, setting('META_TOKEN'));
    else if (known.body?.startsWith(voiceMark)) voice = {text:known.body.slice(voiceMark.length)};
    if (voice?.text) body = voiceMark + voice.text;
  }
  // A picture in a chat Noa is answering becomes a short description of what is in it, on a line of its own under
  // whatever the customer wrote with it: their own words stay first, so an opening line is still recognised.
  // A caption that is by itself an approval stays exactly that: the picture is not read.
  const typed = body, reads = !!noaChat && !service && imageEnabled();
  let seen = null;
  if (m.type === 'image' && reads && metaConfigured() && allowed(c) && !(typed && (isPlainYes(typed) || approvedDraftCode(typed)))) {
    // Delivered again (the chat was busy the first time): the description it already has is used, not a second look.
    const known = await one('SELECT body FROM wa_messages WHERE environment=$1 AND id=$2', [env(),id]);
    if (known) { if (known.body?.includes(imageMark)) { seen = {kept:true}; body = known.body; } }
    else {
      const today = await one(`SELECT count(*)::int AS n FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND direction='in'
        AND created_at > now()-interval '1 day' AND position($3 in body)>0`, [env(),contact,imageMark]);
      seen = Number(today?.n) >= imagesPerDay ? {error:'too_many'} : await imageNoteText(m.image, setting('META_TOKEN'));
      if (seen.text) body = (typed ? typed + '\n' : '') + imageMark + seen.text;
    }
  }
  // A PDF file becomes a summary of what is in it, the same way, and so does the page behind a link the customer
  // wrote. A file or a page that could not be read is named as such under the customer's words, so that Noa asks
  // for the gist instead of answering as if nothing had been sent.
  const readsMore = !!noaChat && !service && readingEnabled() && allowed(c) && !(typed && (isPlainYes(typed) || approvedDraftCode(typed)));
  const link = readsMore && m.type === 'text' && typed ? linkIn(typed) : null;
  if (readsMore && ((m.type === 'document' && metaConfigured()) || link)) {
    const mark = link ? linkMark : fileMark, most = link ? linksPerDay : filesPerDay;
    // Delivered again (the chat was busy the first time): the summary it already has is used, not a second reading.
    const known = await one('SELECT body FROM wa_messages WHERE environment=$1 AND id=$2', [env(),id]);
    if (known) { if (known.body?.includes(mark)) { seen = {kept:true}; body = known.body; } }
    else {
      const today = await one(`SELECT count(*)::int AS n FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND direction='in'
        AND created_at > now()-interval '1 day' AND position($3 in body)>0`, [env(),contact,mark]);
      const read = Number(today?.n) >= most ? {error:'too_many'} : link ? await linkNoteText(link) : await fileNoteText(m.document, setting('META_TOKEN'));
      const line = mark + (link ? linkName(link) + ': ' : '') + (read.text || linkClosed);
      // A link past the day's count is left as the customer wrote it. A file with nothing written beside it and
      // nothing read from it stays a message without words, and is answered as one.
      if (read.text || (typed && !(link && read.error === 'too_many'))) { seen = {text:line}; body = (typed ? typed + '\n' : '') + line; }
      else seen = read;
    }
  }
  // The business named in an opening line is looked up on the web once, and what was found goes on a line of its
  // own under the customer's words. Noa opens with it and asks; the script comes after the customer answers.
  // A groom is a private person: his name is never searched.
  const named = !!noaChat && !service && opener?.channel !== roastChannel && researchEnabled() && allowed(c) && m.type === 'text' && opener && typed && !link
    ? businessNamed(typed, opener.prefix) : null;
  if (named) {
    const known = await one('SELECT body FROM wa_messages WHERE environment=$1 AND id=$2', [env(),id]);
    if (known) { if (known.body?.includes(researchMark)) { seen = {kept:true}; body = known.body; } }
    else {
      const before = await one(`SELECT count(*)::int AS n FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND direction='in'
        AND created_at > now()-interval '1 day' AND position($3 in body)>0`, [env(),contact,researchMark]);
      const found = Number(before?.n) ? {} : await researchNoteText(named);
      if (found.text) { seen = {text:found.text}; body = typed + '\n' + researchMark + found.text; }
    }
  }
  // What the customer said or wrote themselves. A description of a picture is not their words: it cannot
  // stop the conversation or call a person in, and only what they wrote with the picture can.
  const described = !!(seen?.text || seen?.kept);
  const said = voice?.text || (described ? typed || '' : body);
  // A spoken request to stop is honoured like a written one; nothing else spoken acts without Noa reading it.
  const optOut = (env()==='production' || mode()==='live' || c.is_test) && body && isOptOut(said);
  const handoff = warmNoaEnabled() && noaChat && connectedContact(c) && !c.opted_out_at && !c.handoff_at &&
    body && !service ? handoffReason(described ? said : body) : null;
  const status = optOut || handoff ? 'held' : !body || service ? 'unsupported' : allowed(c) ? 'received' : 'ignored';
  const [inserted, moved] = await transaction([
    {text:`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test,entry_offer,noa_channel,error)
      VALUES ($1,$2,$3,'in',$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
    params:[env(),id,contact,body,at,status,c.is_test || probe || registered?.qa === true,offer,source,optOut ? 'opt_out' : handoff || null]},
    {text:`UPDATE wa_chats SET
      opted_out_at=CASE WHEN $4 THEN COALESCE(opted_out_at,now()) ELSE opted_out_at END,
      handoff_at=CASE WHEN $5::text IS NOT NULL THEN COALESCE(handoff_at,now()) ELSE handoff_at END,
      handoff_reason=COALESCE(handoff_reason,$5::text),updated_at=now()
      WHERE environment=$1 AND contact_id=$2 AND opted_out_at IS NULL
        AND ($4 OR ($5::text IS NOT NULL AND handoff_at IS NULL))
        AND EXISTS (SELECT 1 FROM wa_messages WHERE environment=$1 AND id=$3 AND created_at=now()) RETURNING contact_id`,
    params:[env(),contact,id,!!optOut,handoff || null]}
  ]);
  if (moved.length && handoff && !optOut) {
    const context = c.noa_route_id && await latestNoaDraft(contact,c.noa_route_id);
    const request = handoff === 'unsupported_media' ? 'נשלחה הודעת מדיה וצריך לפתוח אותה במכשיר.' :
      (handoff === 'payment_or_complaint' ? 'התקבלה תלונה או בקשת שירות.' : 'הלקוח ביקש מענה אנושי.')+'\nהודעה: '+body.slice(0,350);
    await alertOwner(c,id,request+'\nמוצר: '+productName(source || c.noa_channel)+' · מקור: '+(source || c.noa_channel || 'לא משויך')+
      (context?.noa_draft_code ? '\nטיוטה אחרונה: '+context.noa_draft_code : '')+'\n'+cfg.siteUrl+'/admin#whatsapp');
  } else if (inserted.length && status === 'unsupported' && allowed(c)) {
    // A reaction to one of Noa's messages, or Meta's notice that a chat was opened, is not a message to answer.
    if (m.type === 'reaction' || m.type === 'request_welcome') return null;
    const kind = m.type === 'audio' ? (voice?.error === 'too_long' ? 'long' : 'audio') :
      m.type === 'image' && reads ? (seen?.error === 'too_many' ? 'many' : 'image') :
      m.type === 'document' && readsMore ? (seen?.error === 'too_many' ? 'manyDocs' : ['too_long','too_large'].includes(seen?.error) ? 'longDoc' :
        seen?.error === 'media_type' ? 'otherFile' : 'doc') :
      attached ? (reads && readsMore ? 'otherFile' : reads ? 'file' : 'media') : 'other';
    // How many unreadable messages in a row, this one included, since the customer last wrote something readable.
    // An unreadable message is stored without words, whatever happens to its status afterwards.
    const streak = service ? 1 : Number((await one(`SELECT count(*)::int AS n FROM wa_messages m
      WHERE m.environment=$1 AND m.contact_id=$2 AND m.direction='in' AND m.body IS NULL
        AND m.created_at > now()-interval '1 day' AND m.created_at > COALESCE((SELECT max(r.created_at) FROM wa_messages r
          WHERE r.environment=$1 AND r.contact_id=$2 AND r.direction='in' AND r.body IS NOT NULL), now()-interval '1 day')`,
      [env(),contact]))?.n) || 1;
    const what = kind === 'audio' || kind === 'long' ? 'התקבלה הודעה קולית שנועה לא הצליחה לקרוא.' :
      kind === 'image' ? 'התקבלה תמונה שנועה לא הצליחה לקרוא.' : kind === 'many' ? 'התקבלו יותר תמונות ממה שנועה קוראת ביום.' :
      kind === 'doc' ? 'התקבל קובץ שנועה לא הצליחה לקרוא.' : kind === 'longDoc' ? 'התקבל קובץ ארוך מדי לקריאה.' :
      kind === 'manyDocs' ? 'התקבלו יותר קבצים ממה שנועה קוראת ביום.' :
      kind === 'media' || kind === 'file' || kind === 'otherFile' ? 'התקבלה הודעת מדיה.' : 'התקבלה הודעה מסוג שנועה לא קוראת.';
    await alertOwner(c,id,service?'התקבל קובץ מלקוח עם הזמנה פעילה. יש לבדוק אותו במכשיר ולשייך להזמנה.':
      what+(streak > 2 ? ' נועה כבר ביקשה פעמיים שיכתוב במילים ולא שלחה הודעה נוספת. כדאי לענות לו ידנית.' : ' נועה ענתה בכנות וביקשה מילים.'));
    const answer=service?'הקובץ לא צורף אוטומטית להזמנה. אפשר להעלות חומרים בקישור האישי מהאימייל לפני ההפקה, או לבקש כאן את הסטודיו.':
      chatOffer(source) === 'roast' && kind === 'media' && streak === 1 ? roastWordsPlease : (chatOffer(source) === 'scene' ? sceneWordsPlease : wordsPlease)[kind][streak - 1];
    if (answer) await deliverText(c,[id],c.noa_route_id || 'noa-media-' + contact,answer,true,false,null,
      noaChat && warmNoaEnabled() ? salesAudit('media') : null)
      .catch(error => console.warn('[noa media reply failed]', error?.name || 'unavailable'));
  }
  return status === 'received' ? contact : null;
}

const perfumeSource='היי, ראיתי את פרסומת הטונה. העסק שלי:';

function noaMessageText(body, entry, fallback) {
  // The roast's opening line says who is writing and why, so it is read whole.
  if (!entry || entry.channel === roastChannel) return body;
  // Someone who came back for a second film, or through a friend, says so in the line itself.
  if (entry.channel === thiefChannel) return entry.prefix.endsWith(adOpening(thiefChannel))
    ? body.slice(entry.prefix.length).trim() || sceneArrived : body;
  return body.slice(entry.prefix.length).trim() || (entry.channel === 'wa_direct' ? body : entry.channel === statusChannel ? 'הגעתי מהסטטוס' : fallback);
}

function noaHistory(rows) {
  return rows.reverse().map(r=>{
    const inbound = r.direction === 'in';
    const content = inbound ? noaMessageText(r.body,noaEntry(r.body),'הגעתי מהעמוד של נועה') : (r.direction === 'owner' ? ownerMark : '') + r.body;
    return {role:inbound?'user':'assistant',content};
  });
}
// What Noa reads before she answers: her own conversation, and with it what a person from the studio wrote by hand
// and what the customer wrote while she was kept out of the chat. Without these she would pick the chat up where
// she left it, not where it is, and could contradict what the customer was just told.
const noaHistoryRows = `body IS NOT NULL AND (
  (conversation_id=$3 AND ((direction='in' AND status='replied') OR (direction='out' AND status='accepted')))
  OR (created_at>now()-interval '7 days' AND ((direction='owner' AND btrim(body)<>'.')
    OR (direction='in' AND ((status='ignored' AND COALESCE(error,'')<>'rate_limit')
      OR (status='held' AND error IN ('requested_human','payment_or_complaint')))))))`;
// The owner's words reach the server filed under the customer's phone number; a chat can be filed under WhatsApp's
// own id for the customer. Both are read, so nothing he wrote is missed.
const noaRecent = (c, route, except = '') => q(`SELECT direction,body FROM wa_messages WHERE environment=$1
  AND (contact_id=$2 OR (direction='owner' AND contact_id=$5)) AND id<>$4 AND ${noaHistoryRows}
  ORDER BY date_trunc('second',message_at) DESC,created_at DESC LIMIT 60`, [env(),c.contact_id,route,except,c.phone || c.contact_id]);
// A single full stop, sent by the owner in the chat, gives it back to Noa. It is his signal and not part of the
// conversation: she does not read it.
export const handsBack = text => typeof text === 'string' && text.trim() === '.';

// Re-evaluate legacy audits once. A failed provider call gets at most three attempts.
const idleNoaChat = `sent.created_at <= now()-interval '60 minutes'
  AND NOT EXISTS (SELECT 1 FROM wa_messages later
    WHERE later.environment=sent.environment AND later.contact_id=sent.contact_id
      AND later.created_at>sent.created_at AND later.direction IN ('in','out','owner'))`;
const needsNoaAudit = `sent.noa_sales_review IS NULL OR (
  sent.noa_sales_review->>'source'='history' AND (
    sent.noa_sales_review->>'version' IS DISTINCT FROM '${auditVersion}'
    OR (sent.noa_sales_review->>'outcome'='unavailable'
      AND COALESCE((sent.noa_sales_review->>'attempts')::int,0)<3
      AND (sent.noa_sales_review->>'checked_at')::timestamptz<now()-interval '50 minutes')
    OR ((sent.noa_sales_review->>'idle')='false' AND sent.created_at>now()-interval '72 hours' AND ${idleNoaChat})
  )
) OR (
  sent.noa_sales_review->>'source' IS DISTINCT FROM 'history'
  AND sent.noa_sales_review->>'stage' NOT IN ('flow','workshop')
  AND (sent.noa_sales_review->>'outcome' IN ('unavailable','flagged')
    OR sent.created_at<=now()-interval '15 minutes')
)`;

// What a chat sells and what it costs this customer. Empty for Noa's own offer, whose terms are on her page.
async function offerOf(c, route, channel = c.noa_channel) {
  if (channel === statusChannel) return {offer:'business', note:statusNote};
  if (chatOffer(channel) !== 'scene') return {offer:chatOffer(channel)};
  const quote = await sceneQuote(c.contact_id, route);
  const note = quote.deal === 'again' ? 'הלקוח חזר לסרטון שני עם אותן דמויות ואותו מקום, אחרי סרטון ראשון שקיבל. זה המחיר לסרטון כזה. כתבי סיפור חדש לאותן דמויות.'
    : quote.deal === 'friend' ? 'במחיר הזה כבר יש הטבה, כי חבר שהלקוח שלח הזמין סרטון. אפשר להזכיר את זה במשפט, פעם אחת.' : '';
  const page = scenePageEnabled() ? 'התסריט מגיע ללקוח כעמוד מעוצב שנפתח מכפתור בהודעה שלך. מאשרים שם או כאן בכתב. מה שכתבת ב־message מופיע מעל הכפתור.' : '';
  return {offer:'scene', price:quote.price, deal:quote.deal, note:[note,page].filter(Boolean).join('\n• ')};
}
// A customer in the middle of one offer who clicks the ad of the other keeps the offer and the price they are talking
// about. "In the middle" is a day since the last message in the chat, or a payment link that is still open.
async function midOffer(c, id) {
  return !!await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND id<>$3 AND conversation_id=$4
      AND created_at>now()-interval '1 day'
    UNION ALL SELECT 1 FROM wa_checkout_links l LEFT JOIN orders o ON o.order_id=l.order_id WHERE l.environment=$1 AND l.contact_id=$2 AND l.product=$5
      AND l.revoked_at IS NULL AND l.expires_at>now() AND o.paid_at IS NULL LIMIT 1`, [env(),c.contact_id,id,c.noa_route_id,cfg.noa.id]);
}

// The script went out as a card with a button, and the customer writes that it does not open: the same script, in
// words, in the chat. It is the one waiting for approval, so nothing about the approval changes.
const wontOpen = /(?:לא|אין)\s+(?:\S+\s+){0,2}?(?:נפתח|נפתחת|עובד|עובדת|נטען|נטענת|מצליח|מצליחה|פותח|רואה|רואים|כלום)|שגיאה|קישור שבור/u;
async function unopenedScript(c, route, m, body) {
  if (body.length > 80 || !wontOpen.test(body)) return null;
  const sent = await one(`SELECT body,noa_draft_code,noa_sales_review->>'card' AS card FROM wa_messages WHERE environment=$1 AND contact_id=$2
    AND conversation_id=$3 AND direction='out' AND status='accepted' ORDER BY created_at DESC,id DESC LIMIT 1`, [env(),c.contact_id,route]);
  if (!sent?.noa_draft_code || !sent.card || !readScene(sent.body)) return null;
  const who = customerIs(noaHistory(await noaRecent(c,route)));
  return sent.body.split(scriptEnd,1)[0].trim() + '\n\nהנה הוא כאן, במילים. המילה ״' + approvalWord(who) + '״, והקישור לתשלום מגיע.';
}

// The day after, once, for a customer of the thief film who has read a script and did not pay. It goes out inside the day
// that WhatsApp allows a business to answer in, in waking hours, and not on Shabbat. Noa's own offer has no such message.
export const nextDayHours = (now = new Date()) => {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Jerusalem', weekday:'short', hour:'2-digit', hourCycle:'h23'}).formatToParts(now).map(p => [p.type, p.value]));
  const hour = Number(part.hour);
  return hour >= 9 && hour < 21 && !(part.weekday === 'Fri' && hour >= 15) && !(part.weekday === 'Sat' && hour < 19);
};
async function nextDayChats() {
  if (process.env.NOA_NEXT_DAY === 'off' || !nextDayHours()) return [];
  return q(`SELECT c.contact_id,last.id AS last_id,true AS next_day FROM wa_chats c
    JOIN LATERAL (SELECT m.id,m.direction,m.body,m.noa_sales_review FROM wa_messages m
      WHERE m.environment=c.environment AND m.contact_id=c.contact_id
        AND (m.direction IN ('in','owner') OR (m.direction='out' AND m.status='accepted' AND m.conversation_id=c.noa_route_id))
      ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last ON true
    WHERE c.environment=$1 AND c.noa_channel=$3 AND c.noa_route_id IS NOT NULL AND c.opted_out_at IS NULL AND c.handoff_at IS NULL
      AND (c.paused_until IS NULL OR c.paused_until<=now())
      AND c.last_inbound_at<=now()-interval '14 hours' AND c.last_inbound_at>now()-interval '23 hours 30 minutes'
      AND last.direction='out' AND last.body IS DISTINCT FROM 'לא אשלח עוד הודעה.'
      AND EXISTS (SELECT 1 FROM wa_messages d WHERE d.environment=c.environment AND d.contact_id=c.contact_id
        AND d.conversation_id=c.noa_route_id AND d.direction='out' AND d.status='accepted' AND d.noa_draft_code IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM wa_messages r WHERE r.environment=c.environment AND r.contact_id=c.contact_id
        AND r.conversation_id=c.noa_route_id AND r.noa_sales_review->>'kind'='next_day')
      AND NOT EXISTS (SELECT 1 FROM wa_checkout_links l JOIN orders o ON o.order_id=l.order_id AND o.environment=l.environment
        WHERE l.environment=c.environment AND l.contact_id=c.contact_id AND l.product=$2
          AND (o.paid_at IS NOT NULL OR o.status IN ('approved','pending')))
    ORDER BY c.last_inbound_at LIMIT 2`,[env(),cfg.noa.id,thiefChannel]);
}

// One follow-up for a customer who went quiet ten minutes after Noa's last message. Never two in a row,
// at most two in a day, and none for a customer who paid, is paying, left, or is waiting for a person.
export async function remindQuietNoaChats() {
  if (!warmNoaEnabled() || !pageNoaEnabled() || noaLaunchPaused() || process.env.NOA_REMINDERS === 'off' || !metaConfigured())
    return {checked:0,sent:0};
  const rows = await q(`SELECT c.contact_id,last.id AS last_id FROM wa_chats c
    JOIN LATERAL (SELECT m.id,m.direction,m.body,m.created_at,m.noa_sales_review FROM wa_messages m
      WHERE m.environment=c.environment AND m.contact_id=c.contact_id
        AND (m.direction IN ('in','owner') OR (m.direction='out' AND m.status='accepted' AND m.conversation_id=c.noa_route_id))
      ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last ON true
    WHERE c.environment=$1 AND c.noa_route_id IS NOT NULL AND c.opted_out_at IS NULL AND c.handoff_at IS NULL
      AND (c.paused_until IS NULL OR c.paused_until<=now())
      AND last.direction='out' AND last.body IS DISTINCT FROM 'לא אשלח עוד הודעה.'
      AND last.created_at<=now()-interval '10 minutes' AND last.created_at>now()-interval '45 minutes'
      AND COALESCE(last.noa_sales_review->>'kind','') NOT IN ('reminder','next_day')
      AND (SELECT count(*) FROM wa_messages r WHERE r.environment=c.environment AND r.contact_id=c.contact_id
        AND r.direction='out' AND r.noa_sales_review->>'kind'='reminder' AND r.created_at>now()-interval '24 hours')<2
      AND NOT EXISTS (SELECT 1 FROM wa_checkout_links l JOIN orders o ON o.order_id=l.order_id AND o.environment=l.environment
        WHERE l.environment=c.environment AND l.contact_id=c.contact_id AND l.product=$2
          AND (o.paid_at IS NOT NULL OR o.status IN ('approved','pending')))
    ORDER BY last.created_at LIMIT 3`,[env(),cfg.noa.id]);
  const nextDay = await nextDayChats();
  const began = Date.now();
  let sent = 0;
  for (const row of [...rows, ...nextDay]) {
    if (Date.now() - began > 15000) break;
    const c = await chat(row.contact_id);
    if (!allowed(c) || !c.noa_route_id) continue;
    const key = (row.next_day ? 'next-day:' : 'reminder:') + row.last_id;
    // Two tries for one silence. A reply that she chose not to write stays unwritten, instead of being asked for again every two minutes.
    const tries = await one(`SELECT count(*)::int AS n FROM rate_limits WHERE bucket=$1`,['noa-remind:' + sha256(env()+':'+key)]);
    if (tries.n >= 2) continue;
    // Two runs in the same minute must not both write to the same customer.
    const first = await rateLimit('noa-remind:' + sha256(env()+':'+key), 1).then(() => true, error => { if (error.status === 429) return false; throw error; });
    if (!first) continue;
    const route = c.noa_route_id;
    const recent = await noaRecent(c,route);
    const standing = await latestNoaDraft(c.contact_id,route);
    const code = standing?.status==='accepted' && standing.delivery_status!=='failed' ? standing.noa_draft_code : null;
    // Read once: noaHistory turns the rows round in place.
    const history = noaHistory(recent);
    const reply = await pageNoaReply(history, {nudge:true, nextDay:!!row.next_day, offerAvailable: () => noaLaunchAvailable(c),
      reserve: reserveGeneration, draftCode: code, ...await offerOf(c,route)})
      .catch(error => { console.warn('[noa reminder failed]', error?.status || error?.name || 'unavailable'); return null; });
    if (!reply || reply.skip) continue;
    // The customer may have answered while the follow-up was being written.
    const answered = await one(`SELECT 1 FROM wa_messages m WHERE m.environment=$1 AND m.contact_id=$2 AND m.direction IN ('in','owner')
      AND m.created_at>(SELECT created_at FROM wa_messages WHERE environment=$1 AND id=$3) LIMIT 1`,[env(),c.contact_id,row.last_id]);
    if (answered) continue;
    await noaNote(c,key,reply,history)
      .catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
    const draft = reply.script ? { code:sha256(route+':'+key).slice(0,10).toUpperCase(), quote:reply.briefQuote, action:reply.actionQuote } : null;
    const result = await deliverText(c,[key],route,reply.text,true,false,draft,reply.review,{since:Date.now()-30000,split:true,scene:reply.scene,picture:reply.script && !reply.scene && reply.picture?.beats?.length ? reply.picture : null});
    if (result.accepted) sent++;
  }
  return {checked:rows.length + nextDay.length,sent};
}

// Review earlier replies without dispatching any messages or changing the orders.
export async function auditOlderNoaReplies() {
  const rows = await q(`SELECT sent.id,sent.contact_id,sent.conversation_id,sent.created_at,
    sent.body,sent.noa_draft_code,sent.noa_sales_review AS prior,(${idleNoaChat}) AS idle,
    incoming.id AS inbound_id,incoming.body AS inbound_body
    FROM wa_messages sent JOIN wa_messages incoming
      ON incoming.environment=sent.environment AND incoming.id=sent.related_ids->>0
        AND incoming.contact_id=sent.contact_id AND incoming.direction='in'
    WHERE sent.environment=$1 AND sent.direction='out' AND sent.status='accepted'
      AND sent.delivery_status IS DISTINCT FROM 'failed' AND NOT sent.is_test AND NOT incoming.is_test
      AND sent.conversation_id LIKE 'noa-v2-%' AND sent.body IS NOT NULL AND incoming.body IS NOT NULL
      AND (${needsNoaAudit})
    ORDER BY (sent.created_at>=now()-interval '72 hours') DESC,
      COALESCE((sent.noa_sales_review->>'checked_at')::timestamptz,sent.created_at),sent.id LIMIT 12`,[env()]);
  const results = await Promise.allSettled(rows.map(async row=>{
    let review = salesAudit('flow');
    if (row.noa_draft_code) review = salesAudit('script');
    else if (!approvedDraftCode(row.inbound_body) && !(isNoContact(row.inbound_body) && row.body === 'לא אשלח עוד הודעה.') &&
      !isUnconditionalCheckoutRequest(row.inbound_body) && !/#[ow]=|התשלום להזמנה|התסריט שאישרת הוא זה שנפיק/u.test(row.body)) {
      const previous = await q(`SELECT direction,body FROM wa_messages
        WHERE environment=$1 AND contact_id=$2 AND conversation_id=$3 AND id<>$4 AND created_at<$5
        AND body IS NOT NULL AND ((direction='in' AND status='replied') OR (direction='out' AND status='accepted'))
        ORDER BY date_trunc('second',message_at) DESC,created_at DESC LIMIT 14`,
        [env(),row.contact_id,row.conversation_id,row.inbound_id,row.created_at]);
      const content = noaMessageText(row.inbound_body,noaEntry(row.inbound_body),'הגעתי מהעמוד של נועה');
      const result = await reviewWarmSalesReply([...noaHistory(previous),{role:'user',content}],
        {text:row.body,script:false},{historical:true,idle:row.idle});
      review = result.review;
    }
    const prior = row.prior || {};
    const previouslyLearned = prior.version===auditVersion ? prior.lessons || [] :
      prior.outcome==='corrected' ? prior.issues : [];
    const lessons = [...new Set([...(previouslyLearned || []), ...review.issues])];
    const attempts = (prior.version===auditVersion ? prior.attempts || 0 : 0) + 1;
    const changed = await one(`UPDATE wa_messages sent SET noa_sales_review=$3::jsonb
      WHERE environment=$1 AND id=$2 AND delivery_status IS DISTINCT FROM 'failed'
        AND NOT sent.is_test AND sent.noa_sales_review IS NOT DISTINCT FROM $4::jsonb
        AND (${needsNoaAudit}) RETURNING id`,
      [env(),row.id,JSON.stringify({...review,source:'history',version:auditVersion,attempts,
        idle:row.idle,lessons,checked_at:new Date().toISOString()}),row.prior ? JSON.stringify(row.prior) : null]);
    return changed && {outcome:review.outcome,learned:lessons.length, idle:row.idle};
  }));
  const errors = results.filter(result => result.status==='rejected').length;
  if (errors) console.warn('[noa sales review] some hourly audits could not be recorded');
  const recorded = results.flatMap(result => result.status==='fulfilled' && result.value ? [result.value] : []);
  const outcomes = recorded.map(row=>row.outcome);
  return {version:auditVersion,scanned:rows.length,idle:recorded.filter(row=>row.idle).length,
    lessons:recorded.reduce((sum,row)=>sum+row.learned,0),reviewed:outcomes.filter(outcome => outcome!=='unavailable').length,
    flagged:outcomes.filter(outcome => ['flagged','historical_flag'].includes(outcome)).length,
    unavailable:outcomes.filter(outcome => outcome==='unavailable').length, errors};
}

async function routeNoa(c, m) {
  const body=m.body.trim();
  const pilot=c.is_test && c.noa_pilot_eligible;
  const start=pilot && /^בדיק[תה] נועה[.! ]*$/u.test(body);
  const stop=pilot && c.noa_pilot_active && body==='סיימתי בדיקה';
  const entry = noaEntry(body);
  const chooseNoa = /^(?:(?:עם |של |את )?נועה|590(?: *₪)?)[.! ]*$/u.test(body);
  const choosePerfume = /^(?:הבושם|הטונה|פרסומת הבושם|1,?290(?: *₪)?)[.! ]*$/u.test(body);
  const fromNoa = !choosePerfume && m.entry_offer !== 'perfume' && (entry || chooseNoa || ['noa','noa_post','scene','roast'].includes(m.entry_offer));
  const fromPerfume = choosePerfume || m.entry_offer === 'perfume' || (!fromNoa && body.startsWith(perfumeSource));
  const priceOnly = /^(?:היי[, ]+)?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר)[?!. ]*$/u.test(body);
  if (!start && !fromNoa && !fromPerfume && !c.noa_route_id && !c.noa_pilot_active) {
    // A normal wa.me link carries no referral after someone deletes the suggested message.
    // A generic price question cannot safely pick a product on a shared business number.
    let recentPerfume;
    if (priceOnly && !m.entry_offer && c.conversation_id) {
      recentPerfume = await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2
        AND direction='in' AND conversation_id=$3 AND status='replied'
        AND message_at BETWEEN $4::timestamptz - interval '30 minutes' AND $4::timestamptz
        AND (entry_offer='perfume' OR body LIKE $5 OR body IN ('הבושם','הטונה')) LIMIT 1`,
        [env(),c.contact_id,c.conversation_id,m.message_at,perfumeSource+'%']);
    }
    // Whatever is not the older studio chat's own is Noa's, also when the customer changed or deleted her opening
    // line. Only an ad that cannot be told apart still gets the question.
    const hers = m.entry_offer !== 'unidentified' && !recentPerfume && noaTakesNewChats() && !await olderStudioChat(c);
    if (!hers) {
      if (m.entry_offer === 'unidentified' || (priceOnly && !recentPerfume)) {
        const conv = 'offer-choice-' + m.id;
        await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3 WHERE environment=$1 AND id=$2",[env(),m.id,conv]);
        await deliverText(c,[m.id],conv,'איזה סרטון ראית? אפשר לכתוב ״נועה״ לסרטון ב־590 ₪ או ״הבושם״ להפקה ב־1,290 ₪.',true);
        return true;
      }
      return false;
    }
  }
  if (fromPerfume && !c.noa_route_id && !c.noa_pilot_active) return false;
  if (noaLaunchPaused() && !fromPerfume && !stop) {
    await q(`UPDATE wa_messages SET status='held',error='noa_paused' WHERE environment=$1 AND id=$2`,[env(),m.id]);
    return true;
  }
  let channel = entry?.channel === roastChannel || m.entry_offer === 'roast' ? roastChannel
    : m.entry_offer === 'scene' ? thiefChannel : m.entry_offer === 'noa' ? paidWhatsAppArm(m.noa_channel) || 'wa_ad'
    : m.entry_offer === 'noa_post' ? 'wa_direct' : storedNoaChannel(entry,c.noa_channel);
  const returnToStudio=stop || fromPerfume;
  // A roast is another thing altogether, not another price for the same one: whoever asks for it, or leaves it, starts over.
  if (c.noa_route_id && !returnToStudio && !start && chatOffer(channel) !== chatOffer(c.noa_channel) &&
      ![channel,c.noa_channel].includes(roastChannel) && await midOffer(c,m.id)) {
    await alertOwner(c,'offer-kept:'+c.contact_id+':'+c.noa_route_id,'לקוח באמצע שיחה על '+productName(c.noa_channel)+' לחץ על המודעה של '+productName(channel)+
      '. נועה ממשיכה איתו בהצעה ובמחיר שכבר קיבל.').catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
    channel = c.noa_channel;
  }
  let route=c.noa_route_id;
  if (!route || returnToStudio || (fromNoa && c.noa_channel && c.noa_channel !== channel) || start) {
    route='noa-v2-'+uuid();
    const next=returnToStudio?null:route;
    await transaction([
      {text:`UPDATE wa_chats SET noa_route_id=$3,noa_pilot_active=$4,noa_channel=$5,noa_route_changed_at=now(),
        conversation_id=NULL,conversation_started_at=NULL WHERE environment=$1 AND contact_id=$2`,
      params:[env(),c.contact_id,next,!returnToStudio && (start || !!c.noa_pilot_active),returnToStudio ? null : channel]},
      {text:`UPDATE wa_messages SET status='held',error='offer_changed' WHERE environment=$1 AND contact_id=$2
        AND direction='in' AND status IN ('dispatching','queued','uncertain') AND id<>$3`,params:[env(),c.contact_id,m.id]}
    ]);
  }
  if(fromPerfume) return false;
  let text;
  let opening = false, draft = null, drawn = null, example = false, spoken = null, picture = null;
  const scene = chatOffer(channel) === 'scene', roast = chatOffer(channel) === 'roast';
  // What Noa writes herself is paced like a person's messages; what the system writes for her goes out whole.
  let typing = null, written = false;
  const warm = warmNoaEnabled();
  let review = warm ? salesAudit('flow') : null;
  // The answer “Noa” chooses a product; recover what the customer originally asked about it.
  const choice = chooseNoa && !c.noa_route_id ? await one(`SELECT body FROM wa_messages
    WHERE environment=$1 AND contact_id=$2 AND direction='in' AND status='replied'
    AND conversation_id LIKE 'offer-choice-%' AND message_at BETWEEN $3::timestamptz - interval '1 day' AND $3
    ORDER BY message_at DESC,created_at DESC LIMIT 1`, [env(),c.contact_id,m.message_at]) : null;
  const customerMessage = chooseNoa ? choice?.body || 'אשמח לשמוע על הסרטון של נועה.'
    : noaMessageText(body,entry,'הגעתי לנועה כדי לקבל פתיחה לעסק שלי.');
  const unopened = scene && scenePageEnabled() ? await unopenedScript(c,route,m,body) : null;
  const draftCode = warm && approvedDraftCode(body);
  // A roast is paid for only after she asked for the approval: until then the word reaches her as any other.
  const approves = warm && !stop && !start && (draftCode || approvalKind(body)) &&
    (!roast || approvalOpen(noaHistory(await noaRecent(c,route,m.id)),'roast'));
  const link = approves ? await createApprovedNoaLink(c,route,m.id) : null;
  if(stop) text='סיימנו את הבדיקה. חזרנו לשיחה הרגילה של FRONT.';
  else if(start) text=noaIntroduction + ' מה העסק שלך מוכר?';
  else if (warm && isNoContact(body)) text = 'לא אשלח עוד הודעה.';
  else if (unopened) text = unopened;
  else if (link || (draftCode && !roast)) {
    if (link?.status === 'launch_full') text = launchFullText;
    else if (link?.status === 'refunded') text = 'ההזמנה הזאת כבר הוחזרה. אפשר להמשיך עם הסטודיו בכתב.';
    else if (link?.paid && roast) text = 'התשלום להזמנה הזאת כבר נקלט. הטעימה שאישרת שמורה אצלנו.';
    else if (link?.url && roast) text = roastPriceText + '.\n' + link.url + '\n' + roastApprovedText;
    else if (link?.paid && scene) text = scenePaid;
    else if (link?.url && !link.paid && (spoken = await linkMessage(c, route, link, {scene, key:m.id, said:customerMessage}))) text = spoken.text;
    else if (link?.url && scene) text = sceneApproved(scenePrice(link.amount)) + '.\n' + link.url + '\n' + sceneAfterLink;
    else if (link?.paid) text = 'התשלום להזמנה הזאת כבר נקלט. התסריט שאישרת שמור אצלנו להפקה.';
    else if (link?.url) text = launchPriceText + '.\n' + link.url + '\nהתסריט שאישרת הוא זה שנפיק.';
    else text = 'הקוד הזה לא שייך לתסריט האחרון ששלחתי. כדי לאשר את התסריט האחרון כותבים לי ״מאשר״.';
  } else {
    const workshop=await activeNoaWorkshop(c);
    if (workshop) {
      review = warm ? salesAudit('workshop') : null;
      try {
        const current=await workshopState(workshop.order);
        const next=await workshopTurn(workshop.order,{id:'wa:'+sha256(m.id),message:customerMessage.slice(0,1000),revision:current.revision});
        text=next.turns.find(t=>t.id==='wa:'+sha256(m.id)).reply;
      } catch (error) {
        if (![409,429,503].includes(error.status)) throw error;
        text='הטיוטה השמורה מחכה בעמוד ההזמנה. אפשר להמשיך שם או לנסות שוב כאן.';
      }
      text+='\nלקריאה ולאישור של הבריף: '+workshop.url;
    } else {
      // WhatsApp supplies inbound timestamps in whole seconds. Within a
      // second, use insert order to place each reply after its message.
      const recent=await noaRecent(c,route,m.id);
      const turns = [...noaHistory(recent),{role:'user',content:customerMessage}];
      const checkoutDraft = warm && !roast && isUnconditionalCheckoutRequest(customerMessage) ? await latestNoaDraft(c.contact_id,route) : null;
      if (checkoutDraft?.status==='accepted' && checkoutDraft.delivery_status!=='failed' && checkoutDraft.noa_draft_code) {
        text=approvalHelp(checkoutDraft.noa_draft_code);
      } else if (warm) {
        const began = Date.now();
        // Blue ticks and "typing…" from the moment she starts on the answer.
        typing = showTyping(m.id);
        written = true;
        const within = (bucket,limit) => rateLimit(bucket + sha256(env()+':'+c.contact_id), limit)
          .then(() => true, error => { if (error.status === 429) return false; throw error; });
        let reply = null;
        if (pageNoaEnabled() || scene || roast) {
          // The page brain writes the conversation. Approval, the link and the launch places stay in code.
          const standing = await latestNoaDraft(c.contact_id,route);
          const code = standing?.status==='accepted' && standing.delivery_status!=='failed' ? standing.noa_draft_code : null;
          // She may ask for a search of the business once she has a name with a town or a field: a few a day for
          // one customer, and none on a message that already carries what a search found.
          const searched = !scene && !roast && researchEnabled() && !customerMessage.includes(researchMark) ? await one(`SELECT count(*)::int AS n FROM wa_messages
            WHERE environment=$1 AND contact_id=$2 AND direction='in' AND created_at > now()-interval '1 day' AND position($3 in body)>0`, [env(),c.contact_id,researchMark]) : null;
          const lookUp = searched && Number(searched.n) < researchLimit ? async asked => {
            const found = await researchNoteText(asked);
            if (!found.text) return null;
            // Under the customer's own words, where every later answer of hers will read it.
            await q(`UPDATE wa_messages SET body = body || $3 WHERE environment=$1 AND id=$2 AND position($4 in body)=0`, [env(),m.id,'\n' + researchMark + found.text,researchMark]);
            return found.text;
          } : null;
          reply = await pageNoaReply(turns, {
            offerAvailable: roast ? async () => true : () => noaLaunchAvailable(c), reserve: reserveGeneration, allow: () => within('noa-page:',6), lookUp,
            draftCode: code, named: writtenName([...recent.filter(r=>r.direction==='in').map(r=>r.body),m.text?.body || '']), ...await offerOf(c,route,channel),
          }).catch(error => { console.warn('[noa page failed]', error?.status || error?.name || 'unavailable'); return null; });
          await noaNote({...c,noa_channel:channel},m.id,reply,turns)
            .catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
        }
        // The older engine knows only the business offer, so it never answers about a groom.
        if (!reply && roast) {
          await alertOwner(c,m.id+':roast-stuck','נועה לא הצליחה לענות בשיחת רוסט, וביקשה מהלקוח לכתוב שוב.')
            .catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
          reply = {text:roastStuckText, script:false, review};
        }
        // The older engine knows only Noa's own offer, so it never answers here: a short honest line, and the owner is told.
        if (!reply && scene) {
          await alertOwner(c,m.id+':scene-stuck','נועה לא הצליחה לענות ללקוח שהגיע ממודעת הגנב, וביקשה ממנו לכתוב שוב. כדאי לענות לו.')
            .catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
          reply = {text:sceneStuck, script:false, review};
        }
        if (!reply) {
          // After a slow page attempt there is no time left for a second script; the existing flow answers briefly.
          const hurried = Date.now() - began > 15000;
          const candidate = await warmNoaReply(turns, {
            offerAvailable: () => noaLaunchAvailable(c),
            beforeDraft: () => hurried ? false : within('noa-warm:',5),
          });
          reply = await reviewWarmSalesReply(turns,candidate,{isTest:c.is_test});
        }
        review = reply.review;
        if (reply.script) {
          draft = { code:sha256(route+':'+m.id).slice(0,10).toUpperCase(), quote:reply.briefQuote, action:reply.actionQuote };
        }
        text = reply.text;
        // Her own script goes out as a picture: what is seen beside what is heard. The words stay what is stored and approved.
        if (reply.script && !scene && reply.picture?.beats?.length && cardEnabled()) {
          picture = {...reply.picture, business:reply.picture.business || writtenName([...recent.filter(r=>r.direction==='in').map(r=>r.body),m.text?.body || ''])};
          if (reply.screen?.length) review = {...review, screen:reply.screen};
        }
        drawn = reply.scene || null;
        example = !!reply.example;
      } else try {
        const reply = await generateNoaReply(turns,'WhatsApp');
        text = reply.reply;
        opening = reply.kind === 'opening';
      } catch (e) {
        if(![429,503].includes(e.status)) throw e;
        text='יש כרגע תקלה בשיחה שלי כאן. אפשר לכתוב לי שוב מאוחר יותר או להשאיר בקשה להמשך בכתב: https://front-studio.vercel.app/noa#brief';
      }
    }
  }
  if (!warm && text.includes('https://front-studio.vercel.app/noa-order') && !text.includes('/noa-order#w=')) {
    // No payment before an approved script, in any engine: strip the bare
    // order URL instead of minting a checkout link.
    text = text.replaceAll('https://front-studio.vercel.app/noa-order', 'הקישור לתשלום מגיע רק אחרי אישור תסריט בוואטסאפ');
  }
  await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3,noa_channel=$4,noa_opening=$5 WHERE environment=$1 AND id=$2",[env(),m.id,route,channel,opening]);
  await typing;
  const arrived = new Date(m.message_at).getTime();
  const delivered = await deliverText(c,[m.id],route,text,true,false,draft,review,
    {since:Number.isFinite(arrived) ? arrived : Date.now(), inbound:true, split:written, merge:written, scene:drawn, pay:spoken, picture});
  // The example film goes out as a file of its own, right after the words that introduce it.
  if (example && delivered.accepted) {
    const film = await sendExample(await chat(c.contact_id),'pizza-bella','video',{link:exampleFilm(),caption:exampleCaption},route)
      .catch(error => ({sent:false,reason:error?.message || 'unavailable'}));
    if (!film.sent && !film.duplicate) await alertOwner(c,m.id+':example','הלקוח ביקש דוגמה, ונועה לא הצליחה לשלוח את הסרטון. כדאי לשלוח לו אותו ידנית.')
      .catch(error => console.warn('[noa example failed]', error?.name || 'unavailable'));
  }
  // The owner stops the ads himself: tell him when a customer has just taken one of the last launch places.
  if (link?.url && !link.paid && link.status !== 'refunded' && !c.is_test && !scene && !roast) await warnLaunchPlaces(c).catch(error =>
    console.warn('[noa launch alert failed]', error?.status || error?.name || 'unavailable'));
  return true;
}

async function dispatch(contact) {
  if (!metaConfigured() || mode() === 'off') return;
  const token = uuid();
  const c = await one(`UPDATE wa_chats SET dispatch_token = $3, dispatch_until = now() + interval '80 seconds'
    WHERE environment = $1 AND contact_id = $2 AND (dispatch_until IS NULL OR dispatch_until < now()) RETURNING *`, [env(), contact, token]);
  if (!c) throw httpError(503, 'chat_busy_retry');
  try {
    // With pacing, a customer can write again while she is still answering. That message is answered in the same
    // turn, as long as there is time for it; otherwise it waits for its own delivery to be tried again.
    const started = Date.now();
    // The card of a scene that is being drawn goes out first, and then this same function answers what came meanwhile.
    if (framesEnabled() && await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND status='drawing'
      AND created_at>now()-interval '6 minutes' LIMIT 1`, [env(), contact])) return;
    for (let round = 0; round < (paceEnabled() ? 3 : 1) && Date.now() - started < 25000; round++) {
    const pending = await q(`SELECT * FROM wa_messages WHERE environment = $1 AND contact_id = $2
      AND direction = 'in' AND status = 'received' ORDER BY message_at,created_at LIMIT 5`, [env(), contact]);
    if (!pending.length) break;
    for (const m of pending) {
      let current = await chat(contact);
      const count = await one(`SELECT count(*)::int AS total FROM wa_messages WHERE environment = $1 AND contact_id = $2
        AND direction = 'in' AND status IN ('dispatching','queued','replied') AND created_at > now() - interval '1 hour'`, [env(), contact]);
      // The old ten-reply cap can strand an already interested buyer. Deterministic approval/payment
      // does not consume a model call; the warm composer has its own quota on top of this abuse ceiling.
      const maxReplies = warmNoaEnabled() && current?.noa_route_id && m.entry_offer !== 'perfume' ? 24 : 10;
      if (!allowed(current) || count.total >= maxReplies || Date.now() - new Date(m.message_at).getTime() >= DAY) {
        await q(`UPDATE wa_messages SET status = 'ignored',error = $3 WHERE environment = $1 AND id = $2`, [env(), m.id, count.total >= maxReplies ? 'rate_limit' : 'paused_or_expired']);
        if (count.total === maxReplies) await alertOwner(current, m.id, 'הסוכנת עצרה בעקבות מספר גדול של הודעות בשעה.');
        continue;
      }
      if (m.entry_offer==='noa_test' && m.is_test) {
        const answer=await generateNoaReply([{role:'user',content:'מה המחיר?'}],'WhatsApp');
        await deliverText({...current,is_test:true},[m.id],'qa-noa-'+m.id,'בדיקת נועה התקבלה. '+answer.reply,true,true);
        continue;
      }
      if (await routeNoa(current,m)) continue;
      if (!configuredForSending()) return;
      current=await chat(contact);
      const salesVersion = process.env.WA_SALES_VERSION || 'sales-v2-20261201';
      if (current.sales_version !== salesVersion || !current.conversation_started_at ||
          Date.now()-new Date(current.conversation_started_at).getTime()>12*3600000) {
        const restarted = await one(`UPDATE wa_chats SET conversation_id=NULL,conversation_started_at=now(),sales_version=$3
          WHERE environment=$1 AND contact_id=$2 AND NOT EXISTS (SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2
          AND direction='in' AND status IN ('dispatching','queued','uncertain')) RETURNING *`,[env(),contact,salesVersion]);
        if (restarted) current = restarted;
      }
      if (!current.conversation_id) {
        const unresolved = await one(`SELECT id FROM wa_messages WHERE environment = $1 AND contact_id = $2
          AND direction = 'in' AND status IN ('dispatching','uncertain') AND conversation_id IS NULL LIMIT 1`,[env(),contact]);
        if (unresolved) throw httpError(503,'previous_agent_delivery_unresolved');
      }
      // Persist the claim before the external request. A timeout is ambiguous, so never create a second conversation automatically.
      await q(`UPDATE wa_messages SET status = 'dispatching',conversation_id = $3 WHERE environment = $1 AND id = $2`, [env(), m.id, current.conversation_id]);
      let response, data;
      try {
        response = await fetch(setting('ELEVENLABS_INBOUND_URL'), { method: 'POST', redirect: 'error',
          headers: { 'content-type': 'application/json', 'X-Webhook-Secret': setting('ELEVENLABS_INBOUND_SECRET') },
          body: JSON.stringify({ data: { type: 'user_message', text: m.body, user_identifier: 'front-wa-' + sha256(contact) },
            dynamic_variables: { secret__front_sales_context: salesToken(contact,undefined,current.noa_route_changed_at) },
            user_message_id: m.id, ...(current.conversation_id ? { conversation_id: current.conversation_id } : {}) }),
          signal: AbortSignal.timeout(6000) });
        data = await response.json();
      } catch {
        await q(`UPDATE wa_messages SET status = CASE WHEN status = 'replied' THEN status ELSE 'uncertain' END,
          error = 'agent_delivery_uncertain' WHERE environment = $1 AND id = $2`, [env(), m.id]);
        await alertOwner(current, m.id, 'לא התקבל אישור מהסוכנת; יש לבדוק את השיחה.');
        continue;
      }
      const conv = finiteText(data.conversation_id);
      if (response.status !== 202 || data.status !== 'queued' || !conv || (current.conversation_id && conv !== current.conversation_id)) {
        await q(`UPDATE wa_messages SET status = 'failed',error = $3 WHERE environment = $1 AND id = $2 AND status <> 'replied'`, [env(), m.id, 'agent_http_' + response.status]);
        await alertOwner(current, m.id, 'הסוכנת לא אישרה את קבלת ההודעה.');
        continue;
      }
      await q(`UPDATE wa_chats SET conversation_id = COALESCE(conversation_id,$3) WHERE environment = $1 AND contact_id = $2`, [env(), contact, conv]);
      await q(`UPDATE wa_messages SET conversation_id = $3,status = CASE WHEN status IN ('replied','failed') THEN status ELSE 'queued' END
        WHERE environment = $1 AND id = $2`, [env(), m.id, conv]);
    }
    }
  } finally {
    await q(`UPDATE wa_chats SET dispatch_token = NULL,dispatch_until = NULL WHERE environment = $1 AND contact_id = $2 AND dispatch_token = $3`, [env(), contact, token]);
  }
}

// Noa writes first after a hand-back when nothing of the customer's is waiting: she picks the chat up where the
// owner left it and moves it one step on, without waiting for the customer to write again.
async function continueNoaChat(contact, key) {
  if (!warmNoaEnabled() || !pageNoaEnabled() || noaLaunchPaused() || !metaConfigured()) return false;
  const c = await chat(contact);
  if (!allowed(c) || !c.noa_route_id) return false;
  const route = c.noa_route_id, recent = await noaRecent(c,route);
  const standing = await latestNoaDraft(c.contact_id,route);
  const code = standing?.status==='accepted' && standing.delivery_status!=='failed' ? standing.noa_draft_code : null;
  const history = noaHistory(recent);
  const reply = await pageNoaReply(history, {takeover:true, offerAvailable: () => noaLaunchAvailable(c),
    reserve: reserveGeneration, draftCode: code, ...await offerOf(c,route)})
    .catch(error => { console.warn('[noa return failed]', error?.status || error?.name || 'unavailable'); return null; });
  if (!reply || reply.skip) return false;
  await noaNote(c,key,reply,history)
    .catch(error => console.warn('[noa note failed]', error?.name || 'unavailable'));
  const draft = reply.script ? { code:sha256(route+':'+key).slice(0,10).toUpperCase(), quote:reply.briefQuote, action:reply.actionQuote } : null;
  const result = await deliverText(c,[key],route,reply.text,true,false,draft,reply.review,{since:Date.now()-30000,split:true,scene:reply.scene,picture:reply.script && !reply.scene && reply.picture?.beats?.length ? reply.picture : null});
  return !!result.accepted;
}

// The owner hands a chat back to Noa, from the admin page or with a full stop in the chat itself. The pause and the
// hand-off end, the chat is hers even if it never was, and she continues at once: she answers the customer's last
// message when nobody answered it, and otherwise writes the next message herself.
export async function returnChatToNoa(contact, handBackId = null) {
  const before = await chat(contact);
  if (!before) return null;
  const route = before.noa_route_id || 'noa-v2-' + uuid();
  await q(`UPDATE wa_chats SET paused_until=NULL,handoff_at=NULL,handoff_reason=NULL,conversation_id=NULL,conversation_started_at=NULL,
    noa_route_id=$3,noa_channel=COALESCE(noa_channel,'wa_direct'),
    noa_route_changed_at=CASE WHEN noa_route_id IS NULL THEN now() ELSE noa_route_changed_at END,updated_at=now()
    WHERE environment=$1 AND contact_id=$2`, [env(),contact,route]);
  // Only the last thing the customer wrote, and only if nothing from the business came after it (the owner's own
  // "Noa continues" sentence aside). Older than
  // WhatsApp's day it cannot be answered, and the sender is not asked again.
  const waiting = before.opted_out_at ? null : await one(`UPDATE wa_messages SET status='received',error=NULL
    WHERE environment=$1 AND id=(SELECT m.id FROM wa_messages m WHERE m.environment=$1 AND m.contact_id=$2 AND m.direction='in'
      AND m.body IS NOT NULL AND ((m.status='ignored' AND COALESCE(m.error,'')<>'rate_limit')
        OR (m.status='held' AND m.error IN ('requested_human','payment_or_complaint')))
      AND m.message_at>now()-interval '23 hours'
      AND NOT EXISTS (SELECT 1 FROM wa_messages later WHERE later.environment=m.environment
        AND (later.contact_id=m.contact_id OR (later.direction='owner' AND later.contact_id=$4)) AND later.id IS DISTINCT FROM $3
        AND later.created_at>m.created_at AND (later.direction IN ('in','owner') OR (later.direction='out' AND later.status='accepted')))
      ORDER BY m.created_at DESC LIMIT 1) RETURNING id`, [env(),contact,handBackId,before.phone || contact]);
  let answered = false, wrote = false;
  if (waiting) {
    await dispatch(contact);
    answered = !!await one("SELECT 1 FROM wa_messages WHERE environment=$1 AND id=$2 AND status='replied'", [env(),waiting.id]);
  } else if (!before.opted_out_at) wrote = await continueNoaChat(contact,'return:'+(handBackId || uuid()));
  return {route, isNew:!before.noa_route_id, waiting:!!waiting, answered, wrote};
}

export async function receiveForward(request) {
  const d = await signedJson(request, setting('FORWARD_SECRET'), 'x-ec-signature', 'v1', 300, 4 * 1024 * 1024);
  if (!setting('CONNECTION_ID') || d.connection?.id !== setting('CONNECTION_ID') ||
      d.value?.metadata?.phone_number_id !== setting('PHONE_ID')) throw httpError(403, 'wrong_number');
  const value = d.value;
  if (d.event === 'smb_message_echoes') {
    for (const m of value.message_echoes || []) {
      // An echo names the customer by phone, and the chat may be filed under WhatsApp's own id for them. What the
      // owner wrote belongs with that chat, so Noa and the admin page read one conversation.
      const filed = !m.to_user_id && finiteText(m.to,30) ? await one(`SELECT contact_id FROM wa_chats WHERE environment=$1 AND phone=$2
        AND contact_id<>$2 ORDER BY last_inbound_at DESC NULLS LAST LIMIT 1`, [env(),finiteText(m.to,30)]) : null;
      const contact = finiteText(m.to_user_id,100) || filed?.contact_id || finiteText(m.to,30), at = timestamp(m.timestamp), id = finiteText(m.id);
      if (!contact || !at || !id) continue;
      const until = new Date(new Date(at).getTime() + DAY).toISOString();
      await q(`INSERT INTO wa_chats (environment,contact_id,phone,bsuid,paused_until) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (environment,contact_id) DO UPDATE SET paused_until = GREATEST(wa_chats.paused_until,EXCLUDED.paused_until), updated_at = now()`,
      [env(), contact, m.to || null, m.to_user_id || null, until]);
      if (m.to) await q(`UPDATE wa_chats SET paused_until = GREATEST(paused_until,$3::timestamptz)
        WHERE environment = $1 AND phone = $2`, [env(),m.to,until]);
      await q(`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test)
        SELECT $1,$2,$3,'owner',$4,$5,'recorded',is_test FROM wa_chats WHERE environment = $1 AND contact_id = $3 ON CONFLICT DO NOTHING`,
      [env(), id, contact, finiteText(m.text?.body,4096), at]);
      // A full stop from the owner gives the chat back to her, with no visit to the admin page.
      if (warmNoaEnabled() && pageNoaEnabled() && handsBack(m.text?.body)) await returnChatToNoa(contact,id)
        .catch(error => console.warn('[noa return]', error?.status || error?.name || 'unavailable'));
    }
    return { ok: true };
  }
  if (d.event !== 'messages') return { ok: true, ignored: true };
  for (const s of value.statuses || []) {
    if (!['sent','delivered','read','failed'].includes(s.status) || !finiteText(s.id)) continue;
    await q(`INSERT INTO wa_delivery_receipts(environment,provider_id,status) VALUES ($1,$2,$3)
      ON CONFLICT(environment,provider_id) DO UPDATE SET status=CASE
        WHEN wa_delivery_receipts.status='read' OR EXCLUDED.status='read' THEN 'read'
        WHEN wa_delivery_receipts.status='delivered' OR EXCLUDED.status='delivered' THEN 'delivered'
        WHEN wa_delivery_receipts.status='failed' THEN 'failed' ELSE EXCLUDED.status END, received_at=now()`,[env(),s.id,s.status]);
    // Delivery/read evidence survives a late lower-rank status event.
    await q(`UPDATE wa_messages SET delivery_status = CASE
      WHEN delivery_status = 'read' THEN delivery_status
      WHEN delivery_status = 'delivered' AND $3 <> 'read' THEN delivery_status ELSE $3 END
      WHERE environment = $1 AND provider_id = $2`, [env(), s.id, s.status]);
    if (s.status === 'failed' && scenePageEnabled()) await resendSceneText(s.id).catch(error => console.warn('[noa card]', error?.name || 'unavailable'));
  }
  const contacts = new Set();
  for (const m of (value.messages || []).slice(0,20)) { const c = await recordIncoming(m); if (c) contacts.add(c); }
  for (const c of contacts) await dispatch(c);
  return { ok: true };
}

export async function receiveAgentReply(request) {
  const d = await signedJson(request, setting('ELEVENLABS_REPLY_SECRET'), 'elevenlabs-signature', 'v0', 1800, 256 * 1024);
  const conv = finiteText(d.conversation_id), ids = Array.isArray(d.user_message_ids) ? [...new Set(d.user_message_ids)] : [];
  if (d.version !== '1' || !conv || !ids.length || ids.length > 30 || ids.some(id => !finiteText(id))) throw httpError(400, 'invalid_reply');
  const incoming = await q(`SELECT * FROM wa_messages WHERE environment = $1 AND id = ANY($2::text[]) AND direction = 'in'`, [env(), ids]);
  if (incoming.length !== ids.length || new Set(incoming.map(m => m.contact_id)).size !== 1 ||
    incoming.some(m => !['dispatching','queued','uncertain','replied'].includes(m.status) || (m.conversation_id && m.conversation_id !== conv))) throw httpError(409, 'unmatched_reply');
  const contact = incoming[0].contact_id, c = await chat(contact);
  if(c.noa_route_id || (c.noa_route_changed_at && incoming.some(row=>new Date(row.created_at)<new Date(c.noa_route_changed_at)))) return {ok:true,held:'offer_changed'};
  if (c.conversation_id && c.conversation_id !== conv) throw httpError(409, 'wrong_conversation');
  const text = (Array.isArray(d.data) ? d.data : []).filter(e => e?.type === 'agent_response')
    .map(e => typeof e.event?.agent_response === 'string' ? e.event.agent_response.trim() : '').filter(Boolean).join('\n\n');
  if (d.status !== 'completed' || !text || text.length > 4096) {
    await alertOwner(c, ids.join(','), 'הסוכנת לא החזירה תשובה תקינה.');
    await q(`UPDATE wa_messages SET status = 'failed',error = 'invalid_agent_reply' WHERE environment = $1 AND id = ANY($2::text[]) AND status <> 'replied'`, [env(), ids]);
    return { ok: true, held: 'invalid_agent_reply' };
  }
  return deliverText(c,ids,conv,text,false);
}

// Marks the customer's message as read and shows "typing…" for up to 25 seconds or until the next message goes out.
// Best effort: when it fails, the answer is sent all the same.
async function showTyping(messageId) {
  if (!paceEnabled() || !metaConfigured() || !messageId) return false;
  try {
    const response = await fetch('https://graph.facebook.com/v25.0/' + setting('PHONE_ID') + '/messages', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(4000),
      headers:{authorization:'Bearer ' + setting('META_TOKEN'),'content-type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',status:'read',message_id:messageId,typing_indicator:{type:'text'}})
    });
    if (!response.ok) console.warn('[noa typing]', response.status);
    return response.ok;
  } catch (error) {
    console.warn('[noa typing]', error?.name || 'unavailable');
    return false;
  }
}

// The picture of a script, drawn and stored with WhatsApp; the id is what an image message carries. Null whenever
// anything fails, and the script then goes out in words.
async function scriptPicture(picture) {
  const started = Date.now();
  try {
    const card = await scriptCard(picture);
    const form = new FormData();
    form.append('messaging_product','whatsapp');
    form.append('type','image/png');
    form.append('file', new Blob([card.data], {type:'image/png'}), 'script.png');
    const response = await fetch('https://graph.facebook.com/v25.0/' + setting('PHONE_ID') + '/media', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(9000), headers:{authorization:'Bearer ' + setting('META_TOKEN')}, body:form});
    const id = response.ok ? finiteText((await response.json()).id) : null;
    console.info('[noa picture]', JSON.stringify({ok:!!id, status:response.status, bytes:card.data.length, height:card.height, columns:card.columns, ms:Date.now() - started}));
    return id || null;
  } catch (error) {
    console.warn('[noa picture]', error?.name || 'unavailable', Date.now() - started);
    return null;
  }
}

const sendWhatsApp = (to, content) => fetch('https://graph.facebook.com/v25.0/' + setting('PHONE_ID') + '/messages', {
  method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
  headers:{authorization:'Bearer ' + setting('META_TOKEN'),'content-type':'application/json'},
  body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',...(to.phone ? {to:to.phone} : {recipient:to.bsuid}),...content})
});
const cardOf = (body, button, url, picture) => ({type:'interactive',interactive:{type:'cta_url',...(picture ? {header:{type:'image',image:{link:picture}}} : {}),
  body:{text:body.slice(0,1024)},action:{name:'cta_url',parameters:{display_text:button,url}}}});
// With pictures of the customer's own film, the first of them is the first thing they see in the chat.
function sceneCard(replyId, scene, text, pictures = false) {
  const said = text.slice(text.indexOf(scriptEnd) + 1).trim();
  return cardOf('*' + scene.business + '*\n״' + scene.title + '״\n\n' + said, pictures ? 'לראות את הסרט' : 'לפתוח את התסריט', sceneUrl(replyId),
    pictures ? frameUrl(replyId, 0) : cfg.siteUrl + '/assets/noa/scene/card.jpg');
}
// WhatsApp can take a card and report later that it never arrived. The script then goes out in words, once.
async function resendSceneText(providerId) {
  const m = await one(`UPDATE wa_messages SET error='card_not_delivered' WHERE environment=$1 AND provider_id=$2 AND delivery_status='failed'
    AND error IS NULL AND noa_sales_review->>'card'='true' RETURNING *`, [env(),providerId]);
  const c = m && await chat(m.contact_id);
  if (!m || !allowed(c) || c.noa_route_id !== m.conversation_id) return;
  const response = await sendWhatsApp(c, {type:'text',text:{body:m.body.replaceAll(scriptEnd,''),preview_url:false}});
  const id = response.ok && finiteText((await response.json()).messages?.[0]?.id);
  if (id) await q(`UPDATE wa_messages SET provider_id=$3,delivery_status=NULL,noa_sales_review=noa_sales_review - 'card' WHERE environment=$1 AND id=$2`, [env(),m.id,id]);
  else await alertOwner(c,m.id+':card','התסריט לא הגיע ללקוח בוואטסאפ, לא ככרטיס ולא במילים. כדאי לשלוח לו ידנית.');
}

// pace: {since, inbound, split, merge, scene}. since is when the customer's message arrived; inbound says the first id is a
// WhatsApp message that can be marked as read; split lets a reply she wrote go out in two bubbles; merge drops this
// reply when the customer has written again meanwhile, so that one answer covers everything they wrote.
async function deliverText(c, ids, conv, text, pilot, probe=false, draft=null, review=null, pace=null) {
  const contact=c.contact_id;
  if (!metaConfigured()) throw httpError(503, 'sending_not_configured');
  const replyId = 'reply:' + sha256(conv + ':' + [...ids].sort().join(','));
  // Lock the chat while claiming all input ids; concurrent overlapping/coalesced callbacks cannot both send.
  const results = await transaction([
    { text: `SELECT contact_id FROM wa_chats WHERE environment = $1 AND contact_id = $2 FOR UPDATE`, params: [env(),contact] },
    { text: `INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,conversation_id,related_ids,is_test,noa_draft_code,noa_brief_quote,noa_action_quote,noa_sales_review)
      SELECT $1,$2,$3,'out',$4,now(),'claimed',$5,$6::jsonb,$7,$9,$10,$11,$12::jsonb WHERE NOT EXISTS
      (SELECT 1 FROM wa_reply_claims WHERE environment = $1 AND user_message_id = ANY($8::text[]))
      ON CONFLICT DO NOTHING RETURNING id`, params:[env(),replyId,contact,text,conv,JSON.stringify(ids),c.is_test,ids,draft?.code || null,draft?.quote || null,draft?.action || null,review && JSON.stringify(review)] },
    { text: `INSERT INTO wa_reply_claims (environment,user_message_id,reply_id)
      SELECT $1,unnest($3::text[]),$2 WHERE EXISTS (SELECT 1 FROM wa_messages WHERE environment = $1 AND id = $2)
      ON CONFLICT DO NOTHING`, params:[env(),replyId,ids] },
    { text: `UPDATE wa_chats SET conversation_id = COALESCE(conversation_id,$3) WHERE environment = $1 AND contact_id = $2 AND $4 IS FALSE`, params:[env(),contact,conv,pilot] }
  ]);
  if (!results[1].length) return { ok: true, duplicate: true };
  // Drawn and handed to WhatsApp while she is still "typing", so the picture costs the customer no extra wait.
  const poster = draft && pace?.picture && cardEnabled() ? scriptPicture(pace.picture) : null;
  const paced = !!pace?.since && paceEnabled();
  const plan = paced ? whatsappPlan(text, scriptEnd, {split:!!pace.split, waited:Date.now() - pace.since}) : [{text, waitMs:0}];
  const pause = async (ms, typing) => {
    const wait = Math.min(ms, Math.max(0, paceBudgetMs - (Date.now() - pace.since)));
    if (wait <= 0) return;
    if (typing && pace.inbound && wait > 1200) await showTyping(ids[0]);
    await sleep(wait);
  };
  if (paced) {
    await pause(plan[0].waitMs, false);
    if (pace.merge) {
      // The customer wrote again while she was writing: answer everything at once, from the newest message.
      const newer = await one(`SELECT 1 FROM wa_messages WHERE environment = $1 AND contact_id = $2 AND direction = 'in'
        AND status = 'received' AND id <> ALL($3::text[]) LIMIT 1`, [env(),contact,ids]);
      if (newer) {
        await q(`UPDATE wa_messages SET status = 'held',error = 'superseded',noa_draft_code = NULL WHERE environment = $1 AND id = $2`,[env(),replyId]);
        await q(`UPDATE wa_messages SET status = 'replied',conversation_id = $3 WHERE environment = $1 AND id = ANY($2::text[])`,[env(),ids,conv]);
        return {ok:true,superseded:true};
      }
    }
  }
  // Recheck after the asynchronous model response; a human may have replied meanwhile.
  const current = await chat(contact);
  if (!allowed(current) || (pilot && !probe && current.noa_route_id && (current.noa_route_id!==conv || noaLaunchPaused())) || (!pilot && current.noa_route_id)) {
    await q(`UPDATE wa_messages SET status = 'held',error = 'paused_or_expired' WHERE environment = $1 AND id = $2`,[env(),replyId]);
    return { ok:true,held:'paused_or_expired' };
  }
  await q(`UPDATE wa_messages SET status = 'sending' WHERE environment = $1 AND id = $2`, [env(),replyId]);
  const post = body => sendWhatsApp(current, {type:'text',text:{body,preview_url:false}});
  // A scene has a page of its own, and the message that carries it is a card with one button. When WhatsApp does not
  // take the card, the same script goes out in words, exactly as it does where the page is off.
  const paged = draft && pace?.scene && scenePageEnabled();
  const drawing = draft && scenePageEnabled() && framesEnabled() && (pace?.scene || review?.film) && await mayDraw(contact);
  // The film of the thief ad is shown before it is read: a line now, and the card with its own pictures a minute later.
  // What the customer writes meanwhile waits for that card, so nobody is answered about a film they have not seen.
  if (drawing && paged) {
    await q(`UPDATE wa_messages SET status = 'drawing',noa_sales_review = COALESCE(noa_sales_review,'{}'::jsonb) || '{"frames":"drawing"}'::jsonb WHERE environment = $1 AND id = $2`, [env(),replyId]);
    await q(`UPDATE wa_messages SET status = 'replied',conversation_id = $3 WHERE environment = $1 AND id = ANY($2::text[])`,[env(),ids,conv]);
    await sendWhatsApp(current, {type:'text',text:{body:drawingLine,preview_url:false}}).catch(() => null);
    await later(() => showScene(replyId));
    return {ok:true,accepted:true,drawing:true};
  }
  const pay = pace?.pay;
  const card = paged ? sceneCard(replyId, pace.scene, text)
    : pay ? cardOf(pay.body, 'מפיקים · ' + pay.price + ' ₪', pay.url, pay.draft && await hasFrames(pay.draft) ? frameUrl(pay.draft, 0) : null) : null;
  // The stored message is whole. On WhatsApp it arrives as the bubbles of the plan, and the first one stands for it.
  let response, sent;
  try {
    if (card) {
      response = await sendWhatsApp(current, card);
      sent = await response.json();
      if (response.ok && finiteText(sent.messages?.[0]?.id)) {
        plan.splice(1);
        await q(`UPDATE wa_messages SET noa_sales_review = COALESCE(noa_sales_review,'{}'::jsonb) || '{"card":true}'::jsonb WHERE environment = $1 AND id = $2`, [env(),replyId]);
      } else { console.warn('[noa card]', response.status); response = null; }
    }
    // Her script as a picture, and what she says after it as words. When the picture cannot be made or WhatsApp
    // does not take it, the same script goes out in words, exactly as before.
    const media = !response && poster ? await poster : null;
    if (media) {
      response = await sendWhatsApp(current, {type:'image',image:{id:media}});
      sent = await response.json();
      if (response.ok && finiteText(sent.messages?.[0]?.id)) {
        const said = text.includes(scriptEnd) ? text.slice(text.indexOf(scriptEnd)).replaceAll(scriptEnd,'').trim() : '';
        if (!paced || plan.length < 2) plan.splice(0, plan.length, {text:'', waitMs:0}, ...(said ? [{text:said, waitMs:0}] : []));
        await q(`UPDATE wa_messages SET noa_sales_review = COALESCE(noa_sales_review,'{}'::jsonb) || '{"picture":true}'::jsonb WHERE environment = $1 AND id = $2`, [env(),replyId]);
      } else { console.warn('[noa picture]', 'send', response.status); response = null; }
    }
    if (!response) {
      response = await post(paced ? plan[0].text : text);
      sent = await response.json();
    }
  } catch {
    await q(`UPDATE wa_messages SET status = 'uncertain',error = 'send_delivery_uncertain' WHERE environment = $1 AND id = $2`,[env(),replyId]);
    await alertOwner(current,replyId,'שליחת תשובת הסוכנת לא אושרה. יש לבדוק לפני שליחה נוספת.');
    return {ok:true,held:'send_delivery_uncertain'};
  }
  const providerId = finiteText(sent.messages?.[0]?.id);
  if (!response.ok || !providerId) {
    await q(`UPDATE wa_messages SET status = 'failed',error = $3 WHERE environment = $1 AND id = $2`,[env(),replyId,'meta_http_' + response.status]);
    await alertOwner(current,replyId,'Meta דחתה את שליחת תשובת הסוכנת.');
    return {ok:true,held:'send_failed'};
  }
  await q(`UPDATE wa_messages SET status = 'accepted',provider_id = $3 WHERE environment = $1 AND id = $2`,[env(),replyId,providerId]);
  await q(`UPDATE wa_messages SET status = 'replied',conversation_id = $3 WHERE environment = $1 AND id = ANY($2::text[])`,[env(),ids,conv]);
  for (const bubble of plan.slice(1)) {
    await pause(bubble.waitMs, true);
    const rest = await post(bubble.text).then(async r => r.ok && finiteText((await r.json()).messages?.[0]?.id), () => null);
    if (!rest) {
      await q(`UPDATE wa_messages SET error = 'part_not_sent' WHERE environment = $1 AND id = $2`,[env(),replyId]);
      await alertOwner(current,replyId,'חלק מתשובת הסוכנת לא נשלח. הלקוח קיבל רק את תחילתה.');
      break;
    }
  }
  if (drawing) {
    await q(`UPDATE wa_messages SET noa_sales_review = noa_sales_review || '{"frames":"drawing"}'::jsonb WHERE environment = $1 AND id = $2`, [env(),replyId]);
    await later(() => showNoa(replyId));
  }
  return {ok:true,accepted:true};
}

/* ── The film in pictures ── */

const drawingLine = 'כתבתי. רגע, אני מראה לכם איך זה נראה';
const seen = (id, state) => q(`UPDATE wa_messages SET noa_sales_review = noa_sales_review || jsonb_build_object('frames',$3::text) WHERE environment = $1 AND id = $2`, [env(),id,state]);
// The scene of the thief film: draws it, then sends its card. Without pictures it is the card the customer would have had anyway.
async function showScene(id, {draw = true} = {}) {
  const m = await one(`SELECT * FROM wa_messages WHERE environment=$1 AND id=$2 AND status='drawing'`, [env(),id]), scene = m && readScene(m.body);
  if (!scene) return;
  let pictures = false;
  if (draw) try { await saveFrames(id, (await drawFrames({kind:'scene', ...scene})).parts); pictures = true; }
  catch (error) { console.warn('[noa frames]', error?.status || error?.name, error?.message, error?.detail || ''); }
  // Only one of the two that may get here, this and the job that looks for what was left behind, sends it.
  if (!await one(`UPDATE wa_messages SET status='sending' WHERE environment=$1 AND id=$2 AND status='drawing' RETURNING id`, [env(),id])) return;
  const c = await chat(m.contact_id);
  if (!allowed(c) || c.noa_route_id !== m.conversation_id || noaLaunchPaused()) {
    await q(`UPDATE wa_messages SET status='held',error='paused_or_expired' WHERE environment=$1 AND id=$2`, [env(),id]);
    return;
  }
  const deliver = content => sendWhatsApp(c, content).then(async r => r.ok ? finiteText((await r.json()).messages?.[0]?.id) : null, () => null);
  let provider = await deliver(sceneCard(id, scene, m.body, pictures));
  const carded = !!provider;
  provider ||= await deliver({type:'text',text:{body:m.body.replaceAll(scriptEnd,''),preview_url:false}});
  if (!provider) {
    await q(`UPDATE wa_messages SET status='failed',error='script_not_sent' WHERE environment=$1 AND id=$2`, [env(),id]);
    await alertOwner(c, id, 'התסריט לא נשלח ללקוח. כדאי לכתוב לו ידנית.');
  } else await q(`UPDATE wa_messages SET status='accepted',provider_id=$3,created_at=now(),noa_sales_review=noa_sales_review || $4::jsonb WHERE environment=$1 AND id=$2`,
    [env(),id,provider,JSON.stringify({frames:pictures ? 'shown' : 'none', ...(carded ? {card:true} : {})})]);
  await dispatch(m.contact_id).catch(error => console.warn('[noa frames] waiting message', error?.name || 'unavailable'));
}
// Noa's own film: the script is already in the chat in words, and its pictures follow it.
async function showNoa(id) {
  const m = await one(`SELECT * FROM wa_messages WHERE environment=$1 AND id=$2`, [env(),id]), film = m?.noa_sales_review?.film;
  if (!film) return;
  try {
    const beats = quarters(bareScript(m.body.split(scriptEnd,1)[0])).map(lines => lines.join(' '));
    await saveFrames(id, (await drawFrames({kind:'noa', business:film.name, look:film.look, beats})).parts);
  } catch (error) { console.warn('[noa frames]', error?.status || error?.name, error?.message, error?.detail || ''); return seen(id, 'none'); }
  const c = await chat(m.contact_id), newest = await latestNoaDraft(m.contact_id, m.conversation_id);
  if (!allowed(c) || c.noa_route_id !== m.conversation_id || newest?.id !== id || await linkFor(id)) return seen(id, 'late');
  const r = await sendWhatsApp(c, cardOf('ככה זה נראה אצלך.\nהמילים מהתסריט, על המסך. הדמיה, לפני צילום.', 'לראות את הסרט', sceneUrl(id), frameUrl(id, 0))).catch(() => null);
  await seen(id, r?.ok ? 'shown' : 'none');
}
// A drawing that never came back, because the server stopped in the middle, does not leave a customer waiting.
export async function finishDrawings() {
  const rows = await q(`SELECT id FROM wa_messages WHERE environment=$1 AND status='drawing' AND created_at<now()-interval '5 minutes' AND created_at>now()-interval '20 hours' LIMIT 3`, [env()]);
  for (const row of rows) await showScene(row.id, {draw:false});
  return rows.length;
}

/* ── The script's own page ── */

// What the page may show: the script exactly as it was sent, its price, and whether it can still be approved.
async function scenePage(token) {
  if (!scenePageEnabled()) throw httpError(404,'script_not_found');
  const id = sceneMessageId(token), m = await sceneMessage(id);
  const film = m?.noa_sales_review?.film;
  const scene = m && (readScene(m.body) || (film && {business:film.name, title:'', closing:'', noa:true, shots:quarters(bareScript(m.body.split(scriptEnd,1)[0])).map(lines => ({seconds:10, lines}))}));
  if (!scene) throw httpError(404,'script_not_found');
  if (framesEnabled() && await hasFrames(id)) scene.shots.forEach((shot, i) => { shot.frame = frameUrl(id, i + 1); });
  const c = await chat(m.contact_id), newest = await latestNoaDraft(m.contact_id,m.conversation_id), link = await linkFor(id);
  const state = m.noa_route_id !== m.conversation_id || newest?.id !== id ? 'superseded' : link ? 'approved'
    : noaLaunchPaused() || c.opted_out_at || c.handoff_at || (c.paused_until && new Date(c.paused_until) > new Date()) ? 'closed' : 'open';
  const price = scene.noa ? {price:String(Number(cfg.noa.amount)), was:String(Number(cfg.noa.regularAmount))}
    : {price:scenePrice((await sceneOrder({contact_id:m.contact_id,noa_draft_id:id})).amount)};
  return {m, c, link, view:{state, ...price, pay:payWords('בכרטיס אשראי או בפייפאל'), chat:chatUrl(), scene}};
}
export const viewScenePage = async token => (await scenePage(token)).view;

// The button on the page is the customer's own approval of this one script. It opens the same personal payment link the
// word in the chat opens, and leaves that link in the chat too, so that closing the page loses nothing.
export async function approveScenePage(token) {
  const {m, c, link, view} = await scenePage(token);
  if (view.state === 'superseded') throw httpError(409,'draft_superseded');
  if (link) return {url:noaCheckoutUrl(link.id,c.noa_channel)};
  if (view.state !== 'open') throw httpError(409,'approval_closed');
  const id = 'page-approval:' + sha256(m.id), route = m.conversation_id;
  await q(`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test,noa_channel)
    VALUES ($1,$2,$3,'in','אישרתי',now(),'received',$4,$5) ON CONFLICT (environment,id) DO UPDATE SET status='received' WHERE wa_messages.status<>'received'`,
    [env(),id,m.contact_id,c.is_test,c.noa_channel]);
  const done = () => q(`UPDATE wa_messages SET status='replied',conversation_id=$3 WHERE environment=$1 AND id=$2`, [env(),id,route]);
  const approved = await createApprovedNoaLink(c,route,id,{onPage:true}).finally(done);
  if (!approved?.url) throw httpError(409,'approval_closed');
  // The page goes on to the payment at once; the same link waits in the chat, in case it is closed on the way.
  const leave = async () => {
    const pay = await linkMessage(c, route, approved, {scene:!view.scene.noa});
    const plain = view.scene.noa ? launchPriceText + '.\n' + approved.url + '\nהתסריט שאישרת הוא זה שנפיק.' : sceneApproved(scenePrice(approved.amount)) + '.\n' + approved.url + '\n' + sceneAfterLink;
    await deliverText(c,[id],route,pay?.text || plain,true,false,null,salesAudit('flow'),pay ? {pay} : null);
  };
  if (!approved.paid && allowed(c)) await (closeEnabled() ? later(leave) : leave().catch(error => console.warn('[noa page approval]', error?.name || 'unavailable')));
  return {url:approved.url};
}

export async function whatsappStatus() {
  const [counts,recent] = await Promise.all([
    q(`SELECT direction,status,delivery_status,is_test,count(*)::int AS total FROM wa_messages WHERE environment = $1
      AND created_at >= now() - interval '7 days' GROUP BY direction,status,delivery_status,is_test`,[env()]),
    q(`SELECT id,contact_id,direction,body,status,delivery_status,error,is_test,message_at,conversation_id
      FROM wa_messages WHERE environment = $1 ORDER BY created_at DESC LIMIT 60`,[env()])
  ]);
  return {mode:mode(),sending_configured:!!configuredForSending(),forward_configured:!!setting('FORWARD_SECRET'),counts,recent};
}
