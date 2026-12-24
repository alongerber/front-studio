// This capability can only read Noa's campaign metrics. It is not an admin session.
import { campaignOverview } from '../../lib/noa-overview.js';
import { handle, json, safeEqual, sha256 } from '../../lib/util.js';
import { dashboardMetrics } from '../../lib/noa-dashboard-view.js';

const cookieName = '__Secure-front_noa_view';
const cookiePattern = new RegExp('(?:^|;\\s*)' + cookieName + '=([A-Za-z0-9_-]{43})(?:;|$)');

export const GET = handle(async request => {
  if (request.method !== 'GET') return json({ok:false}, 405, {allow:'GET'});
  const expected = process.env.NOA_DASHBOARD_VIEW_SHA256 || '';
  const header = request.headers.get('authorization');
  const key = header === null
    ? cookiePattern.exec(request.headers.get('cookie') || '')?.[1]
    : /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header)?.[1];
  // Recheck the same production-only digest on every read. Rotation also revokes cookies.
  if (!key || !/^[a-f0-9]{64}$/.test(expected) || !safeEqual(sha256(key), expected)) {
    return json({ok:false, error:'view_link_required'}, 401);
  }
  const headers = {'cache-control':'private, no-store', 'vary':'Authorization, Cookie'};
  if (header) {
    headers['set-cookie'] = cookieName + '=' + key +
      '; Path=/api/noa/dashboard; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict';
  }
  return json(dashboardMetrics(await campaignOverview()), 200, headers);
});
