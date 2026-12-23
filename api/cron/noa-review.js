import { cfg } from '../../lib/config.js';
import { one, q } from '../../lib/db.js';
import { warmNoaEnabled } from '../../lib/noa-warm.js';
import { auditOlderNoaReplies } from '../../lib/whatsapp.js';
import { json, handle, safeEqual, httpError } from '../../lib/util.js';

export const config = { maxDuration: 60 };

export const GET = handle(async request => {
  if (!cfg.cronSecret || !safeEqual(request.headers.get('authorization') || '', `Bearer ${cfg.cronSecret}`))
    throw httpError(401, 'unauthorized');
  if (cfg.environment !== 'production' || !warmNoaEnabled()) return json({ok:true,ran:false});

  // Separate the audit from daily payment recovery. Allow retry after a timed-out invocation.
  const run = await one(`INSERT INTO noa_sales_review_runs(environment,review_hour)
    VALUES ($1,date_trunc('hour',now())) ON CONFLICT (environment,review_hour) DO UPDATE SET started_at=now()
    WHERE noa_sales_review_runs.finished_at IS NULL AND noa_sales_review_runs.started_at<now()-interval '2 minutes'
    RETURNING review_hour`,[cfg.environment]);
  if (!run) return json({ok:true,ran:false});

  const result = await auditOlderNoaReplies();
  await q(`UPDATE noa_sales_review_runs SET finished_at=now(),result=$3::jsonb
    WHERE environment=$1 AND review_hour=$2`,[cfg.environment,run.review_hour,JSON.stringify(result)]);
  return json({ok:true,ran:true,...result});
});
