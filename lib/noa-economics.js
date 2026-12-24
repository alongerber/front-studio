export const targetIls = 60;
export const experimentArms = {site_ad:['site_ad_a','site_ad_b'],wa_ad:['wa_ad_a','wa_ad_b']};

// Legacy environment mappings identify ads for traffic only. They carry no cost or arm.
export function campaignIds(campaign, ads, raw = process.env.NOA_SITE_ADS_BY_CAMPAIGN) {
  if (!campaign) return [];
  const ids = new Set(ads.filter(a => a.campaign === campaign && !a.qa).map(a => a.ad));
  const reserved = new Set(ads.map(a => a.ad));
  let map;
  try { map = JSON.parse(raw || '{}'); } catch { return [...ids]; }
  if (!map || Array.isArray(map) || !Object.hasOwn(map, campaign) || !Array.isArray(map[campaign])) return [...ids];
  const other = new Set(Object.entries(map).filter(([key]) => key !== campaign)
    .flatMap(([, values]) => Array.isArray(values) ? values : []));
  for (const id of map[campaign]) {
    if (typeof id === 'string' && /^\d{5,22}$/.test(id) && !reserved.has(id) && !other.has(id)) ids.add(id);
  }
  return [...ids];
}

function cents(value) {
  if (value == null || !/^\d{1,10}(?:\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

// A flight's budget, visits and paid order counts are never allocation keys.
export function mediaCosts(flights, ads, ids) {
  const costs = {};
  for (const f of flights) {
    const rows = ads.filter(a => a.campaign === f.campaign);
    const total = cents(f.spend_ils);
    const valid = total != null && f.valid_snapshot && !rows.some(a => a.qa);
    costs[f.channel] = valid ? total : null;
    const arms = experimentArms[f.channel];
    const expected = f.channel === 'site_ad' ? ids : campaignIds(f.campaign, ads, f.experiment ? '{}' : undefined);
    if (!arms || !valid || !rows.length || rows.length !== expected.length) continue;
    if (rows.some(a => !arms.includes(a.arm) || !a.same_snapshot || cents(a.spend_ils) == null)) continue;
    if (rows.reduce((sum, a) => sum + cents(a.spend_ils), 0) !== total) continue;
    for (const arm of arms) {
      const assigned = rows.filter(a => a.arm === arm);
      if (assigned.length) costs[arm] = assigned.reduce((sum, a) => sum + cents(a.spend_ils), 0);
    }
  }
  return costs;
}

export function economics(row, spendCents) {
  const { leads, buyers, new_buyers, unmatched, checkouts, completed, paid_orders } = row;
  const cost = n => spendCents != null && n > 0 ? spendCents / (100 * n) : null;
  const rate = (n, d) => d > 0 ? 100 * n / d : null;
  const cac = unmatched ? null : cost(new_buyers);
  return {
    ...row, spend_ils: spendCents == null ? null : spendCents / 100,
    cpl_ils: cost(leads), cost_per_approval_ils: cost(row.approvals),
    cost_per_order_ils: cost(paid_orders), cac_ils: cac,
    lead_to_paid_pct: unmatched ? null : rate(buyers, leads),
    checkout_to_paid_pct: rate(completed, checkouts),
    target_ils: targetIls,
    within_target: cac == null ? null : spendCents <= targetIls * 100 * new_buyers
  };
}
