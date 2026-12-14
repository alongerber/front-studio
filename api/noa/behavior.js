import {json,handle,readJson} from '../../lib/util.js';
import {rateLimit} from '../../lib/store.js';
import {cfg} from '../../lib/config.js';
import {revenueLive} from '../../lib/noa-revenue-policy.js';
import {validBehavior,storeBehavior} from '../../lib/noa-behavior.js';
export const POST=handle(async request=>{
 if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')return json({ok:false},403);
 const b=await readJson(request,4096);
 if(!validBehavior(b))return json({ok:false},400);
 if(cfg.environment==='production'&&!revenueLive()&&!b.qa)return json({ok:false},404);
 await rateLimit('noa-behavior:'+cfg.environment,3000);await storeBehavior(b);return json({ok:true});
});
