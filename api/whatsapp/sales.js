import { handle,json,readJson } from '../../lib/util.js';
import { runSalesTool } from '../../lib/wa-sales.js';
export const config={maxDuration:30};
export const POST=handle(async request=>json({ok:true,...await runSalesTool(request.headers.get('x-front-sales-context'),await readJson(request,16000))}));
