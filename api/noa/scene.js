// The page of one script: what the customer reads there, and the approval they give there.
import { handle, readJson, json, httpError, clientIp } from '../../lib/util.js';
import { rateLimit } from '../../lib/store.js';
import { approveScenePage, viewScenePage } from '../../lib/whatsapp.js';

export const config = { maxDuration: 30 };

export const POST = handle(async request => {
  await rateLimit('noa-scene:' + (clientIp(request) || 'none'), 40);
  const b = await readJson(request, 1024);
  if (typeof b?.token !== 'string' || b.token.length > 120) throw httpError(404, 'script_not_found');
  if (b.action === undefined) return json({ok:true, ...await viewScenePage(b.token)});
  if (b.action !== 'approve') throw httpError(400, 'bad_action');
  return json({ok:true, ...await approveScenePage(b.token)});
});
