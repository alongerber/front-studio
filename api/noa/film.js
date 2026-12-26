// The offer of the thief film as a page. Switched off, the address leads to the site and shows nothing.
import { handle } from '../../lib/util.js';
import { cfg } from '../../lib/config.js';
import { filmPage, filmPageEnabled } from '../../lib/noa-film-page.js';

export const GET = handle(async () => filmPageEnabled()
  ? new Response(filmPage(), {headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=300','x-robots-tag':'noindex, nofollow',
    'content-security-policy':"default-src 'self'; media-src 'self' https:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"}})
  : Response.redirect(cfg.siteUrl + '/', 302));
