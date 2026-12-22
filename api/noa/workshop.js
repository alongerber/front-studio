import { ownedOrder } from '../../lib/store.js';
import { handle,json,readJson,isUuid,httpError } from '../../lib/util.js';
import { workshopState,workshopTurn,approveWorkshop } from '../../lib/noa-workshop.js';

export const GET = handle(async request => {
  const o=await ownedOrder(new URL(request.url).searchParams.get('order_id'),request.headers.get('x-order-token'));
  if(o.noa_revenue_lead_id)throw httpError(409,'approved_script_locked');
  return json(await workshopState(o));
});
export const POST = handle(async request => {
  const b=await readJson(request,6200), o=await ownedOrder(b.order_id,b.token);
  if(o.noa_revenue_lead_id)throw httpError(409,'approved_script_locked');
  if (!Number.isSafeInteger(b.revision) || b.revision<0) throw httpError(400,'revision_required');
  if (b.draft !== undefined && (typeof b.draft!=='string' || !b.draft.trim() || b.draft.length>2400)) throw httpError(400,'invalid_draft');
  if (b.action==='approve') return json(await approveWorkshop(o,b.revision,b.draft?.trim()));
  if (b.action!=='talk' || !isUuid(b.id) || typeof b.message!=='string' || !b.message.trim() || b.message.length>1000) throw httpError(400,'invalid_turn');
  return json(await workshopTurn(o,{id:b.id,message:b.message.trim(),revision:b.revision,draft:b.draft?.trim()}));
});

