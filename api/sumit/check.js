// Preview only: are the test keys of SUMIT in place, and do they answer? Nothing is charged and no key is shown.
import { cfg } from '../../lib/config.js';
import { clientIp, handle, httpError, json } from '../../lib/util.js';
import { rateLimit } from '../../lib/store.js';
import { sumitKeysCheck } from '../../lib/sumit.js';

export const config = { maxDuration: 30 };

export const GET = handle(async request => {
  if (cfg.environment !== 'preview') throw httpError(404, 'not_found');
  await rateLimit('sumit-check:' + (clientIp(request) || 'noip'), 5);
  const { ready, chosen } = cfg.sumit;
  return json({ ready, chosen, ...(ready ? await sumitKeysCheck() : {}) }, 200, { 'cache-control': 'no-store' });
});
