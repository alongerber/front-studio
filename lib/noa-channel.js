import { roastOpening } from './noa-roast-text.js';
import { cfg } from './config.js';

// Retain only the service route and, when explicitly tagged, the A/B arm. No ad or click identifiers are stored.
const siteChannels = new Set(['site_ad', 'site_ad_a', 'site_ad_b', 'site_direct', 'site_other']);
export const siteChannel = value => siteChannels.has(value) ? value : null;
export const paidWhatsAppArm = value => value === 'wa_ad_a' || value === 'wa_ad_b' ? value : null;

// The groom roast runs beside the business offer on the same number, told apart by where the customer came from.
// It is off in production until it is switched on there, and switching it off sends its customers to Noa as usual.
export const roastChannel = 'wa_roast';
export const roastEnabled = () => process.env.VERCEL_ENV !== 'production' || process.env.NOA_ROAST === 'on';
// The film of the thief ad runs beside Noa's own offer on the same number, told apart by where the customer came from.
// It is off everywhere until it is switched on. Switched off, a chat that already began in it is finished in it.
export const thiefChannel = cfg.scene.channel;
export const thiefEnabled = () => process.env.NOA_THIEF === 'on';
export const chatOffer = channel => channel === thiefChannel ? 'scene' : channel === roastChannel ? 'roast' : 'business';
export const thiefOpening = 'היי, ראיתי את הסרטון של הגנב. העסק שלי:';
// The lines on a customer's own order page after delivery: one for a friend, one for a second film.
export const friendOpening = 'היי, חבר הראה לי סרטון שעשיתם לעסק שלו.';
export const againOpening = 'היי, בא לי סרטון שני עם אותן דמויות.';
// The short link /hi, posted in a WhatsApp status: people who know whoever posted it, and not an ad. vercel.json holds
// the same line as the text of the link; a test keeps the two alike.
export const statusChannel = 'wa_status';
export const statusOpening = 'היי נועה, הגעתי מהסטטוס. העסק שלי:';
const thiefAd = /הגנב|אם רק פורצים|פעם ראשונה אצלנו/u;
// A customer who erased the opening line and says in their own words which ad it was. "פורץ" alone is also a trade.
const film = '(?:סרטון|סירטון|סרט|פרסומת|מודעה)', cast = '(?:ה?גנב(?:ים)?|ה?חייט)';
const thiefWords = new RegExp(film + '[^.!?\\n]{0,30}' + cast + '|' + cast + '[^.!?\\n]{0,30}' + film, 'u');
export const saysThief = body => thiefEnabled() && typeof body === 'string' && thiefWords.test(body);

// Meta can omit the ad text in a referral or send the linked post ID.
const noaLaunchIds = new Set(['120253469095480391','122161343049348053','120253469096370391','122161343109348053']);
const perfumeIds = new Set(['120253427719820391', '122160672615348053']);
export function referralOffer(referral) {
  if (!referral || !['ad','post'].includes(referral.source_type)) return null;
  const noa = referral.source_type === 'ad' ? 'noa' : 'noa_post';
  const id = String(referral.source_id || '');
  const ids = (process.env.WA_NOA_AD_IDS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (perfumeIds.has(id)) return 'perfume';
  const thiefIds = (process.env.WA_THIEF_AD_IDS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (thiefEnabled() && id && thiefIds.includes(id)) return 'scene';
  if (noaLaunchIds.has(id) || (id && ids.includes(id))) return noa;
  const creative = [referral.headline, referral.body].filter(value => typeof value === 'string').join(' ');
  if (roastEnabled() && /רוסט|מסיבת ה?רווקים/u.test(creative)) return 'roast';
  if (thiefEnabled() && thiefAd.test(creative)) return 'scene';
  if (/פרסומת הטונה|שמן טונה|בושם.{0,22}טונה|1,?290\s*₪/u.test(creative)) return 'perfume';
  if (/נועה/.test(creative) && /590|פרסומת|שורת פתיחה|המספר שלי/u.test(creative)) return noa;
  return 'unidentified';
}

const entries = [
  [roastOpening, roastChannel],
  [thiefOpening, thiefChannel],
  [friendOpening, thiefChannel],
  [againOpening, thiefChannel],
  [statusOpening, statusChannel],
  ['היי נועה, הגעתי מהמודעה דרך האתר (א). העסק שלי:', 'site_ad_a'],
  ['היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי:', 'site_ad_b'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (א).', 'site_ad_a'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (ב).', 'site_ad_b'],
  ['היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי:', 'site_ad'],
  ['היי נועה, הגעתי לאתר שלך. העסק שלי:', 'site_direct'],
  ['היי נועה, אשמח לשורת פתיחה. העסק שלי:', 'site_other'],
  ['היי נועה, אשמח לתסריט. העסק שלי:', 'site_other'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה.', 'site_ad'],
  ['היי נועה, דיברנו באתר שלך.', 'site_direct'],
  ['היי נועה, דיברנו באתר.', 'site_other'],
  ['היי נועה, ראיתי את הסרטון מהסטודיו. העסק שלי:', 'wa_ad_a'],
  ['היי נועה, ראיתי את הסרטון עם שטיפת הרכב. העסק שלי:', 'wa_ad_b'],
  ['היי, ראיתי את הסרטון של נועה. העסק שלי:', 'wa_ad']
];
// The opening line an ad puts in the customer's message box, by the ad's arm.
export const adOpening = arm => entries.find(([, channel]) => channel === arm)?.[0] || null;
export function storedNoaChannel(entry, previous) {
  // An ordinary “hi Noa” during a conversation is not a new source.
  return entry && entry.channel !== 'wa_direct' ? entry.channel : previous || 'wa_direct';
}
// The opening line is typed for the customer, who sometimes hits a key before sending it. Up to three stray
// characters in front of it change nothing: it is still that line, from that source.
export function noaEntry(body) {
  const match = entries.map(([line, channel]) => [body.indexOf(line), line, channel])
    .find(([at, , channel]) => at >= 0 && at <= 3 && (channel !== thiefChannel || thiefEnabled()) && (channel !== roastChannel || roastEnabled()));
  const prefix = match ? body.slice(0, match[0] + match[1].length)
    : body.match(/^\S{0,3}?(?:היי?|שלום) נועה(?=$|[\s,.!?…])[,!.?…]?/u)?.[0];
  return prefix ? {prefix, channel:match?.[2] || 'wa_direct'} : null;
}

