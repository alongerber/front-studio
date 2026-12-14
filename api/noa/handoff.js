import { cfg } from '../../lib/config.js';
import { q } from '../../lib/db.js';
import { adKey } from '../../lib/noa-measure.js';
import { readJson,json,handle } from '../../lib/util.js';
import { rateLimit } from '../../lib/store.js';
const channels=new Set(['site_ad','site_ad_a','site_ad_b','site_direct','site_other']);
export const POST=handle(async request=>{
 const origin=request.headers.get('origin');
 if(!origin||origin!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')return json({ok:false},403);
 const b=await readJson(request,512);
 if(typeof b.code!=='string'||!/^[a-f0-9]{20}$/.test(b.code)||!channels.has(b.channel)||typeof b.qa!=='boolean')return json({ok:false},400);
 await rateLimit('noa-handoff:'+cfg.environment,1500);
 await q(`INSERT INTO noa_revenue_handoffs(environment,code,ad,channel,qa)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(environment,code) DO NOTHING`,[cfg.environment,b.code,adKey(b.ad),b.channel,b.qa||cfg.environment!=='production']);
 return json({ok:true});
});
