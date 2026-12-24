// Explicit projection: new fields in admin reports must not automatically reach link viewers.
function pick(row, fields) {
  const result = {};
  for (const key of fields.split(' ')) {
    const value = row[key];
    if (value === null || value instanceof Date || ['boolean','string','number'].includes(typeof value)) {
      result[key] = value;
    }
  }
  return result;
}

const traffic = 'day ad outbound landing meta_at visible wa_clicks requests loaded previews funnel_visible ' +
  'offer_seen samples_section_seen package_section_seen scroll_25 scroll_50 scroll_75 scroll_90 sample_click ' +
  'sample_3s sample_25 sample_50 sample_75 main_25 main_50 main_75 sample_slow main_slow sample_error ' +
  'main_click main_3s main_complete main_error order_click order_submit order_ready order_error wa_seen ' +
  'measured_visit sample_seen sample_play sample_complete main_play chat_focus opening_click agent_requested order_view';
const economics = 'cutoff leads approvals buyers new_buyers unmatched checkouts completed paid_orders spend_ils ' +
  'cpl_ils cost_per_approval_ils cost_per_order_ils cac_ils lead_to_paid_pct checkout_to_paid_pct target_ils within_target';

export function dashboardMetrics(data) {
  return {
    ...pick(data, 'issue generated_at currency target_ils'),
    flights: data.flights.map(row => pick(row,
      'experiment campaign channel starts_at ends_at budget_ils delivery spend_ils impressions metrics_at has_arms')),
    routes: data.routes.map(row => ({
      ...pick(row, 'channel contacts answered delivered wa_openings wa_drafts site_openings contact_forms paid checkout wa_approvals'),
      economics: row.economics ? pick(row.economics, economics) : null,
    })),
    traffic: data.traffic.map(row => pick(row, traffic)),
    clarity: data.clarity ? pick(data.clarity,
      'state checked_at measured_at period_start period_end sessions scroll_percent dead_click_percent quick_back_percent') : null,
    registered: (data.registered || []).map(row => ({
      ...pick(row, 'ad arm campaign starts_at spend_ils latest_ils latest_at impressions'),
      pending: row.pending ? pick(row.pending, 'since until spend_ils') : null,
    })),
    sync: data.sync ? pick(data.sync, 'state started_at last_success_at ads_manager_at') : null,
  };
}
