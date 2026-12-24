// The A/B in the Meta name describes the destination. Our arm suffix describes the creative.
export const experiment = 'noa-20261224';
export const campaigns = {
  '120253770359450391': { channel: 'wa_ad', ads: {
    '120253770359440391': 'wa_ad_a', '120253770446600391': 'wa_ad_b'
  }},
  '120253770514270391': { channel: 'site_ad', ads: {
    '120253770514260391': 'site_ad_a', '120253770540820391': 'site_ad_b'
  }}
};

export function websiteArm(params, channel) {
  if (channel !== 'site_ad' || params.get('test') === '1' || params.get('utm_source') === 'qa') return null;
  const id = params.get('ad_id');
  if (!/^\d{5,22}$/.test(id || '') || params.getAll('ad_id').length !== 1) return null;
  const known = Object.values(campaigns).find(c => Object.hasOwn(c.ads, id));
  if (known) return known.channel === 'site_ad' ? known.ads[id] : null;
  if (params.get('utm_campaign') !== 'front_noa_website') return null;
  const tag = params.get('utm_content');
  return tag === 'noa_hook_a' ? 'site_ad_a' : tag === 'noa_hook_b' ? 'site_ad_b' : null;
}
