import {requireAdmin} from '../../lib/admin.js';
import {cfg} from '../../lib/config.js';
import {one} from '../../lib/db.js';
import {handle,httpError,isUuid} from '../../lib/util.js';

export const GET=handle(async request=>{
  await requireAdmin(request);
  const params=new URL(request.url).searchParams;
  const id=params.get('id'), part=Number(params.get('part'));
  if (!isUuid(id)||!Number.isInteger(part)||part<0||part>24) throw httpError(400,'bad_part');
  const row=await one(`SELECT encode(p.bytes,'base64') AS data FROM noa_parts p JOIN noa_files f ON f.id=p.file_id
    JOIN orders o ON f.order_id=o.order_id WHERE f.id=$1 AND p.part=$2 AND f.order_id=$3 AND o.environment=$4
    AND f.received=f.size_bytes AND o.product='noa_590' AND o.status IN ('paid','partially_refunded')`,
    [id,part,params.get('order_id'),cfg.environment]);
  if(!row) throw httpError(404,'not_found');
  return new Response(Buffer.from(row.data,'base64'),{headers:{'content-type':'application/octet-stream','content-disposition':'attachment',
    'x-content-type-options':'nosniff','cache-control':'private, no-store'}});
});
