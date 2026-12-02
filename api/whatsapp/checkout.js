import { handle,json,readJson,clientIp } from '../../lib/util.js';
import { rateLimit } from '../../lib/store.js';
import { redeemCheckout } from '../../lib/wa-sales.js';
export const POST=handle(async request=>{
  await rateLimit('wa-checkout:'+(clientIp(request)||'none'),20);
  const b=await readJson(request,2048);
  return json({ok:true,...await redeemCheckout(b.token,b.product)});
});
