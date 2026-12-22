// Retain only the service route and, when explicitly tagged, the A/B arm. No ad or click identifiers are stored.
const siteChannels = new Set(['site_ad', 'site_ad_a', 'site_ad_b', 'site_direct', 'site_other']);
export const siteChannel = value => siteChannels.has(value) ? value : null;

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
  if (/פרסומת הטונה|שמן טונה|בושם.{0,22}טונה|1,?290\s*₪/u.test(creative)) return 'perfume';
  if (/נועה/.test(creative) && /590|פרסומת|שורת פתיחה|המספר שלי/u.test(creative)) return noa;
  return 'unidentified';
}

const entries = [
  ['היי נועה, הגעתי מהמודעה דרך האתר (א). העסק שלי:', 'site_ad_a'],
  ['היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי:', 'site_ad_b'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (א).', 'site_ad_a'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (ב).', 'site_ad_b'],
  ['היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי:', 'site_ad'],
  ['היי נועה, הגעתי לאתר שלך. העסק שלי:', 'site_direct'],
  ['היי נועה, אשמח לשורת פתיחה. העסק שלי:', 'site_other'],
  ['היי נועה, דיברנו באתר שהגעתי אליו מהמודעה.', 'site_ad'],
  ['היי נועה, דיברנו באתר שלך.', 'site_direct'],
  ['היי נועה, דיברנו באתר.', 'site_other'],
  ['היי, ראיתי את הסרטון של נועה. העסק שלי:', 'wa_ad']
];
// A user-visible handoff code is operational continuity, not an anonymous browser tracking ID.
export function noaHandoff(body) {
  const m=typeof body==='string'&&body.match(/\nקוד פנייה: ([a-f0-9]{20})(?: · מודעה: (\d{5,22}))?\s*$/u);
  return m ? {code:m[1],ad:m[2]||null,body:body.slice(0,m.index).trim()} : null;
}
export function noaEntry(body) {
  const handoff=noaHandoff(body);
  if(handoff)body=handoff.body;
  const match = entries.find(([prefix]) => body.startsWith(prefix));
  const prefix = match?.[0] || body.match(/^היי? נועה(?=$|[\s,.!?…])[,!.?…]?/u)?.[0];
  return prefix ? {prefix, channel:match?.[1] || 'wa_direct', ...(handoff ? {handoff} : {})} : null;
}


