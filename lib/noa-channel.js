import { roastOpening } from './noa-roast-text.js';

// Retain only the service route and, when explicitly tagged, the A/B arm. No ad or click identifiers are stored.
const siteChannels = new Set(['site_ad', 'site_ad_a', 'site_ad_b', 'site_direct', 'site_other']);
export const siteChannel = value => siteChannels.has(value) ? value : null;
export const paidWhatsAppArm = value => value === 'wa_ad_a' || value === 'wa_ad_b' ? value : null;

// The groom roast runs beside the business offer on the same number, told apart by where the customer came from.
// It is off in production until it is switched on there, and switching it off sends its customers to Noa as usual.
export const roastChannel = 'wa_roast';
export const roastEnabled = () => process.env.VERCEL_ENV !== 'production' || process.env.NOA_ROAST === 'on';
export const chatOffer = channel => channel === roastChannel ? 'roast' : 'business';

// Meta can omit the ad text in a referral or send the linked post ID.
const noaLaunchIds = new Set(['120253469095480391','122161343049348053','120253469096370391','122161343109348053']);
const perfumeIds = new Set(['120253427719820391', '122160672615348053']);
export function referralOffer(referral) {
  if (!referral || !['ad','post'].includes(referral.source_type)) return null;
  const noa = referral.source_type === 'ad' ? 'noa' : 'noa_post';
  const id = String(referral.source_id || '');
  const ids = (process.env.WA_NOA_AD_IDS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (perfumeIds.has(id)) return 'perfume';
  if (noaLaunchIds.has(id) || (id && ids.includes(id))) return noa;
  const creative = [referral.headline, referral.body].filter(value => typeof value === 'string').join(' ');
  if (roastEnabled() && /רוסט|מסיבת ה?רווקים/u.test(creative)) return 'roast';
  if (/פרסומת הטונה|שמן טונה|בושם.{0,22}טונה|1,?290\s*₪/u.test(creative)) return 'perfume';
  if (/נועה/.test(creative) && /590|פרסומת|שורת פתיחה|המספר שלי/u.test(creative)) return noa;
  return 'unidentified';
}

const entries = [
  [roastOpening, roastChannel],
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
  const match = entries.map(([line, channel]) => [body.indexOf(line), line, channel]).find(([at, , channel]) => at >= 0 && at <= 3 && (channel !== roastChannel || roastEnabled()));
  const prefix = match ? body.slice(0, match[0] + match[1].length)
    : body.match(/^\S{0,3}?(?:היי?|שלום) נועה(?=$|[\s,.!?…])[,!.?…]?/u)?.[0];
  return prefix ? {prefix, channel:match?.[2] || 'wa_direct'} : null;
}

