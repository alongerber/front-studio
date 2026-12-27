// One picture of one customer's film. The address holds the same signed token as the script page and opens nothing else.
import { httpError, handle } from '../../lib/util.js';
import { sceneMessageId } from '../../lib/noa-scene-order.js';
import { frameBytes, framesEnabled } from '../../lib/noa-frames.js';

export const GET = handle(async request => {
  if (!framesEnabled()) throw httpError(404, 'not_found');
  const query = new URL(request.url).searchParams, part = Number(query.get('n'));
  if (!query.has('n') || !Number.isInteger(part) || part < 0 || part > 4) throw httpError(404, 'not_found');
  const bytes = await frameBytes(sceneMessageId(query.get('d')), part);
  if (!bytes) throw httpError(404, 'not_found');
  return new Response(bytes, {headers:{'content-type':part ? 'image/webp' : 'image/jpeg', 'cache-control':'private, max-age=604800, immutable', 'x-robots-tag':'noindex'}});
});
