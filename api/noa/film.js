// The page about the offer, for a customer who asked Noa for one. Switched off, the address leads to the site and shows nothing.
import { handle } from '../../lib/util.js';
import { cfg } from '../../lib/config.js';
import { codeName, filmPageEnabled } from '../../lib/noa-film-page.js';
import { filmPage } from '../../lib/film-page.js';

export const GET = handle(async request => filmPageEnabled()
  ? new Response(filmPage({name:codeName(new URL(request.url).searchParams.get('n'))}), {headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=300','x-robots-tag':'noindex, nofollow',
    'referrer-policy':'no-referrer',
    'content-security-policy':"default-src 'self'; media-src 'self' https:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"}})
  : Response.redirect(cfg.siteUrl + '/', 302));
