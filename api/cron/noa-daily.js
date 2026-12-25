import { cfg } from '../../lib/config.js';
import { handle, httpError, json, safeEqual } from '../../lib/util.js';
import { sendDailyFunnel } from '../../lib/noa-daily.js';

export const config = { maxDuration: 60 };

// Once a morning: the owner's funnel email. Runs in production only.
export const GET = handle(async request => {
  if (!cfg.cronSecret || !safeEqual(request.headers.get('authorization') || '', 'Bearer ' + cfg.cronSecret))
    throw httpError(401, 'unauthorized');
  if (cfg.environment !== 'production') return json({ok:true,ran:false});
  const result = await sendDailyFunnel();
  console.info('[noa daily]',result.state);
  return json(result,result.ok ? 200 : 503);
});
