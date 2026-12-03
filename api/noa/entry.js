import { readFileSync } from 'node:fs';
import { waitUntil } from '@vercel/functions';
import { q } from '../../lib/db.js';
import { adSignal } from '../../lib/noa-measure.js';

// Serve the same HTML on the first request. Telemetry must never hold up the hero.
const page = readFileSync(new URL('../../noa.html', import.meta.url), 'utf8');
export function GET(request) {
  const params = new URL(request.url).searchParams;
  const ua = request.headers.get('user-agent') || '';
  const purpose = ['purpose','sec-purpose','x-purpose'].map(h => request.headers.get(h) || '').join(' ');
  const preview = /prefetch|prerender|preview/i.test(purpose) || /facebookexternalhit|facebot|meta-external|crawler|bot\b|spider|whatsapp\//i.test(ua);
  const signal = adSignal(preview ? 'prefetch' : 'server_request',params.get('ad_id'),params.get('test')==='1'||params.get('utm_source')==='qa');
  waitUntil(q(signal.text,signal.params).catch(() => console.error('[noa entry] counter unavailable')));
  return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store'}});
}
export function HEAD() { return new Response(null,{headers:{'cache-control':'no-store'}}); }
