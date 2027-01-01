import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const html = read('index.html'), script = read('assets/home.js'), channels = read('lib/noa-channel.js');
const direct = 'היי נועה, הגעתי לאתר שלך. העסק שלי: ', other = 'היי נועה, אשמח לתסריט. העסק שלי: ';

test('every WhatsApp button opens a chat with the approved number and the direct opening line', () => {
  const links = [...html.matchAll(/<a\b([^>]*\bdata-wa\b[^>]*)>/g)].map(x => x[1]);
  assert.equal(links.length, 5);
  for (const attrs of links) {
    const url = new URL(attrs.match(/href="([^"]+)"/)[1]);
    assert.equal(url.origin + url.pathname, 'https://wa.me/972559501280');
    assert.equal(url.searchParams.get('text'), direct);
    assert.doesNotMatch(attrs, /\s(?:onclick|target)=/);
  }
  assert.equal(new Set(links.map(a => a.match(/data-cta="([^"]+)"/)[1])).size, 5);
});

test('both opening lines are ones that Noa recognises, and neither is an ad', () => {
  assert.ok(channels.includes(`['${direct.trim()}', 'site_direct']`));
  assert.ok(channels.includes(`['${other.trim()}', 'site_other']`));
  assert.ok(script.includes(`'${other}'`));
});

test('the price stands in one place', () => {
  const price = html.match(/<meta name="front-price" content="(\d+)">/)[1];
  const shown = [...html.matchAll(/<(?:span|i) data-price>([^<]+)</g)].map(x => x[1].replace(',', ''));
  assert.equal(shown.length, 3);
  assert.ok(shown.every(x => x === price), 'the text that shows without scripts follows the price');
  assert.doesNotMatch(html.replace(/<(span|i) data-price>[^<]+<\/\1>/g, ''), /\d[\d,]*\s*(?:&nbsp;)?₪|1,290|990/);
});

test('nothing on the page belongs to an ad, to a person or to a customer', () => {
  assert.doesNotMatch(html + script, /כמו במודעה|הרגע ראיתם|חזרה לוואטסאפ|אלון|גרבר|WENTOUR|פיצה בלה|tel:|055-?950/);
  assert.doesNotMatch(html, /data-checkout|אוטומטית/);
});

test('every file the page shows is in the site', () => {
  const files = [...(html + script).matchAll(/\/assets\/[\w./-]+\.(?:jpg|webp|mp4|js)/g)].map(x => x[0]);
  // Five films are too big to keep here: the Vercel project front-films holds them and vercel.json passes them through.
  const films = JSON.parse(read('vercel.json')).rewrites.find(x => x.destination === 'https://front-films.vercel.app/:film.mp4').source.match(/\((.+)\)/)[1].split('|').map(f => `/assets/home/${f}.mp4`);
  const missing = [...new Set(files)].filter(f => !films.includes(f) && !existsSync(new URL('..' + f, import.meta.url)));
  assert.deepEqual(missing, []);
  const clips = [...script.matchAll(/\bw: '([a-z]+)'/g)].map(x => x[1]);
  assert.equal(clips.length, 8);
  assert.equal(new Set(clips).size, 8);
  assert.ok(JSON.parse(read('vercel.json')).rewrites.some(x => x.source === '/assets/home/w/:clip'), 'the short clips of the wall come from front-films too');
});

test('films wait for a press, and the film with an old price stops before it', () => {
  assert.doesNotMatch(html, /\sautoplay/);
  assert.match(html, /<video class="reel" id="loop" muted[^>]*preload="none"/);
  assert.match(script, /thief\.mp4'[^}]*end: 27\.2/);
});

test('the name that a visitor types is not saved or sent by the page', () => {
  assert.doesNotMatch(script, /localStorage|sessionStorage|cookie|fetch\(|sendBeacon|XMLHttpRequest/);
  assert.equal([...html.matchAll(/<form[^>]* data-clarity-mask="true">/g)].length, 2);
  assert.doesNotMatch(html, /<input id="n\d"[^>]*\sname=/);
});

test('the addresses that other pages link to still work', () => {
  const shared = read('assets/home-shared.js');
  for (const x of ['contact', 'terms', 'accessibility']) assert.ok(shared.includes(`'${x}'`));
  for (const x of ['/terms', '/privacy', '/accessibility']) assert.ok(html.includes(`href="${x}"`));
  assert.match(read('privacy.html'), /לחיצות על קישור וואטסאפ גם ללא אישור הבאנר/);
});

test('the opening names styles, never trades, and says whose films these are', () => {
  const words = JSON.parse(script.match(/var STYLE = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.equal(words.length, JSON.parse(script.match(/var AT = (\[[^\]]+\])/)[1]).length);
  assert.ok(words.every(w => /^[א-ת]+$/.test(w)));
  assert.match(html, /דוגמאות שלנו, לא עבודות של לקוחות/);
});
