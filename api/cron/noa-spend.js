import { cfg } from '../../lib/config.js';
import { handle, httpError, json, safeEqual } from '../../lib/util.js';
import { syncNoaSpend } from '../../lib/noa-meta-sync.js';

export const config = { maxDuration: 60 };

export const GET = handle(async request => {
  if (!cfg.cronSecret || !safeEqual(request.headers.get('authorization') || '', 'Bearer ' + cfg.cronSecret))
    throw httpError(401, 'unauthorized');
  if (cfg.environment !== 'production') return json({ok:true,ran:false});
  const result = await syncNoaSpend();
  console.info('[noa spend]',result.state);
  return json(result,result.ok ? 200 : 503);
});
