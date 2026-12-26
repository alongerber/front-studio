// The page about the offer, for a customer who asked Noa for one. Switched off, the
// address leads back to the chat: these customers have no business on the site, which sells other films at other prices.
import { handle } from '../../lib/util.js';
import { chatHome } from '../../lib/film-offer.js';
import { codeName, codeOffer, filmPageEnabled } from '../../lib/noa-film-page.js';
import { filmPage } from '../../lib/film-page.js';

export const GET = handle(async request => {
  if (!filmPageEnabled()) return new Response(null, {status:302, headers:{location:chatHome, 'cache-control':'no-store'}});
  const query = new URL(request.url).searchParams;
  return new Response(filmPage({name:codeName(query.get('n')), ...codeOffer(query.get('o'))}), {headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=300','x-robots-tag':'noindex, nofollow',
    'referrer-policy':'no-referrer',
    'content-security-policy':"default-src 'self'; media-src 'self' https:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"}});
});
