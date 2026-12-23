import {ownedOrder,rateLimit} from '../../lib/store.js';
import {handle,readJson,json,httpError} from '../../lib/util.js';
import {change} from '../../lib/noa-portal.js';

export const POST=handle(async request=>{
  const b=await readJson(request,1400000);
  if(!b || typeof b!=='object') throw httpError(400,'bad_request');
  const order=await ownedOrder(b.order_id,request.headers.get('x-order-token'));
  await rateLimit('noa-portal:'+order.order_id,120);
  return json(await change(order,b));
});
