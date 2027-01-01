/* FRONT · the home page: price, the name of the business, the WhatsApp line, the opening reel, the film stage, the end of the sample script. Works without front.js.
   Measurement, consent and forms live in front.js; what needs both is in home-shared.js. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var all = function (q, root) { return [].slice.call((root || document).querySelectorAll(q)); };
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var net = navigator.connection || {}, thrifty = RM || net.saveData || /2g/.test(net.effectiveType || '');
  var press = function (b, on, yes, no) { b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? yes : no); };

  /* one price, from <meta name="front-price"> */
  var price = document.querySelector('meta[name="front-price"]').content;
  all('[data-price]').forEach(function (el) { el.textContent = Number(price).toLocaleString('en-US'); });

  /* ── the WhatsApp line ── it tells Noa where the person came from (lib/noa-channel.js). In the HTML it is the direct
     line; whoever came through an ad or another site gets the other one, so that a direct visit never counts as an ad. */
  var q = new URLSearchParams(location.search), away = false;
  try { away = !!document.referrer && new URL(document.referrer).origin !== location.origin; } catch (e) {}
  if (!away) away = ['fbclid', 'utm_source', 'utm_medium', 'utm_campaign'].some(function (k) { return q.has(k); });
  var line = away ? 'היי נועה, אשמח לתסריט. העסק שלי: ' : 'היי נועה, הגעתי לאתר שלך. העסק שלי: ';

  /* ── the name of the business ── typed once, it takes the leading part on the whole page and goes into the message.
     It stays on this page: nothing is saved or sent until the person presses send in WhatsApp. */
  var fields = all('[data-field]'), slots = all('[data-name]'), links = all('a[data-wa]'), name = '', relay = function () {}, big = $('n1');
  slots.forEach(function (s) { s.dataset.d = s.textContent; });
  function fit(s) {                                                         // a long name gets smaller, never cut
    var h = s.closest('h1,h2'), t = s.textContent;
    var shrink = function (el) {
      el.style.fontSize = ''; var size = parseFloat(getComputedStyle(el).fontSize), n = 0;
      while (h.scrollWidth > h.clientWidth + 1 && n++ < 30) el.style.fontSize = (size *= .96) + 'px';
    };
    s.style.fontSize = ''; if (h.tagName === 'H1') { s.textContent = ''; shrink(h); s.textContent = t; }        // first the line itself
    shrink(s);
  }
  function fitBig() {                                                       // the name inside the headline
    big.style.fontSize = ''; if (!big.value) return;
    var size = parseFloat(getComputedStyle(big).fontSize);
    while (big.scrollWidth > big.clientWidth && size > 20) big.style.fontSize = (size -= 2) + 'px';
  }
  function setName(v, from) {
    name = v.replace(/\s+/g, ' ').trim();
    fields.forEach(function (f) { if (f !== from) f.value = v; });
    slots.forEach(function (s) {
      s.textContent = name || s.dataset.d; fit(s);
      if (from && !RM) { s.classList.remove('hit'); void s.offsetWidth; s.classList.add('hit'); }
    });
    fitBig();
    $('dockT').textContent = name ? 'תסריט ל' + (/^[\u0590-\u05ff]/.test(name) ? '' : '־') + name + ', בחינם' : 'שלחו את שם העסק';
    $('films').querySelector('.go').lastChild.textContent = name ? $('dockT').textContent : 'תסריט לעסק שלכם, בחינם';
    relay();
    links.forEach(function (a) { a.href = 'https://wa.me/972559501280?text=' + encodeURIComponent(line + name); });
  }
  fields.forEach(function (f) {
    f.addEventListener('input', function () { setName(f.value, f); });
    f.form.addEventListener('submit', function (e) { e.preventDefault(); f.form.querySelector('a').click(); });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { relay(); });

  /* ── a stage ── the film has no frame. Every frame, its outer pixels are pulled out to the ends of the screen, and
     further away they settle into one calm colour that the words stand on. */
  var playing = null;                                                        // one film at a time on the whole page
  function Stage(root, place) {
    var v = root.querySelector('video'), cv = root.querySelector('canvas'), c = cv.getContext('2d', { alpha: false, willReadFrequently: true });
    var pz = root.querySelector('.pz'), snd = root.querySelector('.snd'), me = { v: v, ratio: 9 / 16, still: null, stopped: thrifty, seen: false, end: 0, onend: null };
    var W = 0, H = 0, K = .5, r = { x: 0, y: 0, w: 1, h: 1 }, ground = null, tone = '', cut = -999, white = 0;
    var probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); probe.canvas.width = 2; probe.canvas.height = 24;
    var soft = document.createElement('canvas').getContext('2d'); soft.canvas.width = 64; soft.canvas.height = 9;

    me.lay = function () {
      W = root.clientWidth; H = root.clientHeight; if (!W) return;
      r = place(W, H, me.ratio, root); K = W > 1000 ? .5 : .75;
      cv.width = Math.round(W * K); cv.height = Math.round(H * K);
      v.style.cssText = 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w + 'px;height:' + r.h + 'px';
      paint(true);
    };
    function src() { return v.readyState >= 2 && v.videoWidth ? v : me.still && me.still.complete && me.still.naturalWidth ? me.still : null; }

    /* the colour of the page. Where the film's edges are one flat colour (white, black, FRONT's orange) the page takes that
       very colour, in one cut, and the words change ink with it; for a photographed scene it is a deep shade of the scene. */
    function read(s, sw, sh, now) {
      probe.drawImage(s, sw - 5, 0, 3, sh, 0, 0, 1, 24); probe.drawImage(s, 2, 0, 3, sh, 1, 0, 1, 24);
      var d = probe.getImageData(0, 0, 2, 13).data, n = d.length / 4, m = [0, 0, 0], dev = 0, i, k;        // the upper half: captions and props stand lower
      for (i = 0; i < d.length; i += 4) for (k = 0; k < 3; k++) m[k] += d[i + k] / n;
      for (i = 0; i < d.length; i += 4) dev += (Math.abs(d[i] - m[0]) + Math.abs(d[i + 1] - m[1]) + Math.abs(d[i + 2] - m[2])) / n;
      var l = (.2126 * m[0] + .7152 * m[1] + .0722 * m[2]) / 255, t = dev > 60 ? 'dark' : m[0] > 200 && m[2] < 90 && m[1] < 150 ? 'orange' : l > .72 ? 'light' : 'dark';
      var f = t !== 'dark' || (dev < 12 && l < .1) ? 1 : Math.min(.22, .085 / (l + .001)), T = performance.now();
      if (tone === 'light' && t === 'dark' && l > .55) return;                // things pass over a white screen: it stays white
      if (tone === 'orange' && t === 'dark' && m[0] > 170 && m[2] < 120) return;     // the same for orange
      if (t !== 'light') white = 0; else if (!white) white = T;
      if (t === 'light' && tone !== 'light' && !now && T - white < 450 && v.currentTime > .6) t = 'dark', f = Math.min(.22, .085 / (l + .001));      // one white blink is not a white screen
      if (t !== tone && !now && T - cut < 200) return;                       // calm enough for the eyes: well under three flashes a second
      var jump = now || !ground || t !== tone; if (t !== tone) cut = T;
      if (jump) ground = m.map(function (x) { return x * f; }); else for (k = 0; k < 3; k++) ground[k] += (m[k] * f - ground[k]) * .3;
      if (t !== tone) { root.classList.remove('orange', 'light', 'dark'); root.classList.add(tone = t); }
    }
    /* close to the film its edge goes on line by line; further out the lines melt into soft light */
    function melt(col, x, y, w, h, near) {
      soft.globalCompositeOperation = 'copy'; soft.drawImage(probe.canvas, col, 0, 1, 24, 0, 0, 64, 9);
      var g = soft.createLinearGradient(0, 0, 64 * near, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
      soft.globalCompositeOperation = 'destination-in'; soft.fillStyle = g; soft.fillRect(0, 0, 64, 9);
      c.save(); c.translate(x, y); if (w < 0) c.scale(-1, 1); c.drawImage(soft.canvas, 0, 0, Math.abs(w), h); c.restore();
    }
    function paint(now) {
      var s = src(); if (!s || !W) return;
      var sw = s.videoWidth || s.naturalWidth, sh = s.videoHeight || s.naturalHeight, w = cv.width, h = cv.height;
      var x = r.x * K, y = r.y * K, fw = r.w * K, fh = r.h * K, x2 = x + fw, y2 = y + fh;
      if (me.ratio > 1) { ground = [11, 11, 11]; if (tone !== 'dark') { root.classList.remove('orange', 'light'); root.classList.add(tone = 'dark'); } } else read(s, sw, sh, now);
      var a = 'rgb(' + ground.map(Math.round) + ')', shade = function (x) { return 'rgba(' + ground.map(Math.round) + ',' + x + ')'; };
      c.fillStyle = a; c.fillRect(0, 0, w, h);
      if (me.ratio > 1) { c.drawImage(s, 0, 0, sw, sh, x, y, fw, fh); return; }           // a wide film stands in a dark room
      if (x2 < w) { c.drawImage(s, sw - 4, 0, 2, sh, x2 - 1, y, w - x2 + 1, fh); melt(0, x2 - 1, y, w - x2 + 1, fh, Math.min(1, (wide() ? 150 : 60) * K / (w - x2))); }
      if (x > 0) { c.drawImage(s, 2, 0, 2, sh, 0, y, x + 1, fh); melt(1, x + 1, y, -x - 1, fh, 1); }
      c.drawImage(s, 0, 0, sw, sh, x, y, fw, fh);
      if (y2 < h - 1) c.drawImage(cv, 0, Math.floor(y2) - 3, w, 1, 0, Math.floor(y2) - 1, w, h - y2 + 2);
      if (y > 1) c.drawImage(cv, 0, Math.ceil(y) + 3, w, 1, 0, 0, w, Math.ceil(y) + 1);
      /* stops: how far out, how much of the calm colour */
      var veil = function (x0, y0, x1, y1, bx, by, bw, bh, stops) {
        var g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (p) { g.addColorStop(Math.min(1, p[0]), shade(p[1])); });
        c.fillStyle = g; c.fillRect(bx, by, bw, bh);
      };
      if (w - x2 > 60) veil(x2, 0, w, 0, x2, 0, w - x2, h, wide() ? [[0, 0], [.2, .34], [.42, .84], [.66, 1], [1, 1]] : [[0, 0], [.2, .42], [.45, .76], [1, .9]]);
      if (h - y2 > 40) { var d = 34 * K / (h - y2); veil(0, y2, 0, h, 0, y2, w, h - y2, [[0, 0], [d * .6, .75], [d, 1], [1, 1]]); }
      if (y > 30) veil(0, y, 0, 0, 0, 0, w, y, [[0, 0], [.5, 1], [1, 1]]);
    }
    me.paint = paint;
    var run = 0;                                                            // one painting loop, however often the film stalls
    function loop() {
      var turn = ++run;
      (function step() {
        if (turn !== run || v.paused || v.ended) return;
        paint(); if (me.end && v.currentTime >= me.end) return finish();
        v.requestVideoFrameCallback ? v.requestVideoFrameCallback(step) : requestAnimationFrame(step);
      })();
    }
    function finish() { v.pause(); if (me.onend) me.onend(); }
    me.play = function () {
      if (playing && playing !== me) playing.v.pause(); playing = me;
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      var p = v.play(); if (p) p.catch(function () {});
    };
    me.load = function (url, still, ratio, end) {
      me.ratio = ratio; me.end = end || 0; v.pause(); v.removeAttribute('src'); v.load(); v.dataset.src = url; v.poster = still;
      me.still = new Image(); me.still.onload = function () { me.lay(); }; me.still.src = still;
    };
    v.addEventListener('play', function () { press(pz, true, 'עצירת הסרט', 'הפעלת הסרט'); loop(); });
    v.addEventListener('playing', loop);
    v.addEventListener('pause', function () { press(pz, false, 'עצירת הסרט', 'הפעלת הסרט'); });
    v.addEventListener('seeked', function () { paint(); });
    v.addEventListener('ended', finish);
    v.addEventListener('error', function () { if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); me.stopped = true; paint(true); } });
    pz.onclick = v.onclick = function () { if (v.paused) { me.stopped = false; me.play(); } else { me.stopped = true; v.pause(); } };
    snd.onclick = function () {
      var on = v.muted; v.muted = !on; press(snd, on, 'השתקה', 'הפעלת קול');
      if (on) { try { v.currentTime = 0; } catch (e) {} me.stopped = false; me.play(); }     // worth hearing from its start
    };
    new IntersectionObserver(function (es) { es.forEach(function (e) {
      me.seen = e.isIntersecting; if (!me.seen) v.pause(); else if (!me.stopped) me.play();
    }); }, { threshold: .45 }).observe(root);
    new ResizeObserver(function () { me.lay(); }).observe(root);
    document.addEventListener('visibilitychange', function () { if (document.hidden) v.pause(); else if (me.seen && !me.stopped) me.play(); });
    return me;
  }
  var side = matchMedia('(min-width:560px) and (min-aspect-ratio:1/1)');            // the words stand beside the film, as in the CSS
  var wide = function () { return side.matches; };
  function ctlAt(root, css) { root.querySelector('.ctl').style.cssText = css; }

  /* the opening ── one reel of short moments from our films. The word in the sentence names the style of the moment on the
     screen, never a trade: whoever does not see their own trade is not left out. If a cut moves, change its time here. */
  (function () {
    var AT = [0, 2.25, 4, 5.75, 7.583, 9.333, 11.917, 13.75];
    var STYLE = ['מרשימה', 'יוקרתית', 'דרמטית', 'מתוקה', 'חצופה', 'מצחיקה', 'מפתיעה', 'מהפנטת'];
    var root = $('top'), v = $('loop'), w = $('sty'), pp = $('pp'), amb = root.querySelector('.amb').getContext('2d');
    var me = { v: v, stopped: thrifty, seen: false }, cur = 0, run = 0;
    function word(i) { if (i === cur) return; cur = i; w.textContent = STYLE[i]; if (RM) return; w.classList.remove('go1'); void w.offsetWidth; w.classList.add('go1'); }
    function glow(s) { try { amb.drawImage(s, 0, 0, 16, 20); } catch (e) {} }                    // the film lights the rest of the screen
    function tick() { var i = 0; while (i < AT.length - 1 && v.currentTime >= AT[i + 1] - .02) i++; word(i); glow(v); }
    function loop() {
      var turn = ++run;
      (function step() { if (turn !== run || v.paused) return; tick(); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(step) : requestAnimationFrame(step); })();
    }
    me.play = function () {
      if ($('player').open) return;                                          // a film that is open keeps the sound and the screen
      if (playing && playing !== me) playing.v.pause(); playing = me;
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      var p = v.play(); if (p) p.catch(function (e) { if (e.name === 'NotAllowedError') { v.removeAttribute('src'); v.load(); calm(); } });
    };
    var still = new Image(); still.onload = function () { if (v.paused) glow(still); }; still.src = v.poster;
    function calm() { still.src = v.poster = '/assets/home/ready.jpg'; }      // the phone doesn't let the film start by itself (battery, settings): a picture that stands on its own, not the film's first frame
    if (thrifty) { w.textContent = 'בכל סגנון'; cur = -1; calm(); }
    v.addEventListener('playing', loop); v.addEventListener('seeked', tick);
    v.addEventListener('play', function () { press(pp, true, 'עצירת הסרט', 'הפעלת הסרט'); });
    v.addEventListener('pause', function () { press(pp, false, 'עצירת הסרט', 'הפעלת הסרט'); });
    v.addEventListener('error', function () { if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); me.stopped = true; w.textContent = 'בכל סגנון'; cur = -1; press(pp, false, 'עצירת הסרט', 'הפעלת הסרט'); calm(); } });
    pp.onclick = function () { if (v.paused) { me.stopped = false; me.play(); } else { me.stopped = true; v.pause(); } };
    new IntersectionObserver(function (es) { es.forEach(function (e) {
      me.seen = e.isIntersecting; if (!me.seen) v.pause(); else if (!me.stopped) me.play();
    }); }, { threshold: .45 }).observe(root);
    document.addEventListener('visibilitychange', function () { if (document.hidden) v.pause(); else if (me.seen && !me.stopped) me.play(); });
    addEventListener('resize', fitBig);
  })();

  /* the arrow under the opening ── a press goes down to the films; the first scroll, by any means, takes it away */
  (function () {
    var more = $('more'); if (!more) return;                                // an older copy of the page, while a new version goes up
    var gone = function () { if (scrollY < 8) return; removeEventListener('scroll', gone); more.classList.add('off'); };
    more.onclick = function (e) { e.preventDefault(); $('films').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); };
    addEventListener('scroll', gone, { passive: true }); gone();
  })();

  relay = function () { show.lay(); slots.forEach(fit); fitBig(); };

  /* the films: `end` stops before a closing card that shows an old price. `w` is the short silent moment that plays on the wall. */
  var OWN = 'פרסומת שפרונט עשתה לעצמה', DEMO = 'הדגמה, לא עבודה של לקוח';
  var films = [
    { t: 'עוגת שוקולד', d: 'פרסומת שעושה חשק.', src: '/assets/home/cake.mp4', still: '/assets/home/cake.jpg', w: 'cake', by: OWN, sound: 1 },
    { t: 'A&S Global', d: 'סרט תדמית באנגלית, בהצעת מחיר נפרדת.', src: '/assets/home/pipe.mp4', still: '/assets/home/pipe.jpg', w: 'pipe', a: 16 / 9, by: '', sound: 1 },
    { t: 'חנות חליפות', d: 'פרסומת עם סיפור.', src: '/assets/home/thief.mp4', still: '/assets/home/thief.jpg', w: 'thief', by: OWN, sound: 1, end: 27.2 },
    { t: 'אדריכלית', d: 'התוכנית קמה לחיים.', src: '/assets/ex-architect.mp4', still: '/assets/ex-architect.webp', w: 'architect', by: DEMO },
    { t: 'פרונט', d: 'פרסומת שעוצרת את הגלילה.', src: '/assets/home/egg.mp4', still: '/assets/home/egg.jpg', w: 'egg', by: OWN, sound: 1 },
    { t: 'בושם', d: 'סרט יוקרה.', src: '/assets/noa/film/perfume.mp4', still: '/assets/noa/film/perfume.webp', w: 'perfume', a: 4 / 5, by: DEMO, sound: 1 },
    { t: 'חברת הובלות', d: 'סלון שלם עובר דירה.', src: '/assets/ex-moving.mp4', still: '/assets/ex-moving.webp', w: 'moving', by: DEMO },
    { t: 'מאפייה', d: 'סרט מתח קצר.', src: '/assets/ex-bakery.mp4', still: '/assets/ex-bakery.webp', w: 'bakery', by: DEMO }
  ];
  var player = $('player'), at = -1;
  var show = Stage(player, function (W, H, a, root) {
    var tell = root.querySelector('.tell'), h, w, x;
    player.classList.toggle('flat', a > 1);
    if (wide() && a <= 1) {
      h = H; w = h * a; if (w > W * .5) { w = W * .5; h = w / a; }
      ctlAt(root, 'left:' + (w + 22) + 'px;top:22px');
      return { x: 0, y: (H - h) / 2, w: w, h: h };
    }
    var room = H - tell.offsetHeight - 24;
    w = Math.min(room * a, W); h = w / a; x = (W - w) / 2;
    ctlAt(root, wide() ? 'left:10px;bottom:20px' : 'left:10px;top:12px');
    return { x: x, y: h < room * .9 ? (room - h) / 2 : 0, w: w, h: h };                 // a shorter film stands in the middle
  });
  function pick(i, go) {
    at = i; var f = films[i];
    show.v.classList.add('shut');
    setTimeout(function () {
      if (at !== i) return;
      $('plT').textContent = f.t; $('plD').textContent = f.d; $('plB').textContent = f.by;
      player.querySelector('.snd').hidden = !f.sound;
      show.v.dataset.video = 'home_' + f.w; show.load(f.src, f.still, f.a || 9 / 16, f.end);
      show.v.classList.remove('shut'); if (go) { show.stopped = false; show.play(); }
    }, RM || !go ? 0 : 160);
  }
  show.onend = function () { if (player.open) pick((at + 1) % films.length, true); };        // the next one follows by itself
  /* a sideways swipe or an arrow key moves on */
  var sx = null, step = function (d) { pick((at + d + films.length) % films.length, true); };
  player.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
  player.addEventListener('touchend', function (e) { var d = e.changedTouches[0].clientX - sx; if (Math.abs(d) > 50) step(d > 0 ? 1 : -1); }, { passive: true });
  player.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') step(1); else if (e.key === 'ArrowRight') step(-1); });
  $('px').onclick = function () { player.close(); };
  player.addEventListener('close', function () { show.stopped = true; show.v.pause(); light(at); });

  /* the wall ── one film moves at a time; its name and what it is stand under the wall */
  var wall = $('wall'), on = -1, shown = false, still = thrifty, held = false, wp = $('wallPz');
  var tiles = films.map(function (f, i) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tile t' + 'abcdefgh'[i]; b.style.gridArea = 'abcdefgh'[i];
    b.setAttribute('aria-label', f.t + '. ' + f.d + ' ' + (f.by && f.by + '. ') + 'פתיחת הסרט');
    b.innerHTML = '<img src="/assets/home/w/' + f.w + '.jpg" alt="" loading="lazy" decoding="async"><video muted playsinline preload="none" tabindex="-1" aria-hidden="true"></video><b aria-hidden="true">' + f.t.replace('&', '&amp;') + '</b>';
    var v = b.querySelector('video'); v.muted = true;
    v.addEventListener('playing', function () { if (on === i) b.classList.add('run'); });
    v.addEventListener('ended', function () { if (held) { v.currentTime = 0; v.play(); } else if (on === i) light((i + 1) % films.length); });
    v.addEventListener('error', function () { if (on === i && v.getAttribute('src')) setTimeout(function () { if (on === i && moves()) light((i + 1) % films.length); }, 2600); });
    b.onclick = function () {
      light(i); tiles[i].querySelector('video').pause(); show.stopped = false; player.showModal(); pick(i, false);
      var snd = player.querySelector('.snd'); show.v.muted = !f.sound; press(snd, !!f.sound, 'השתקה', 'הפעלת קול');      // a press asks for the film, with its sound
      setTimeout(function () { show.play(); }, 0);
    };
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { held = true; light(i); } });
    b.addEventListener('pointerleave', function () { held = false; });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) light(i); });
    wall.appendChild(b); return b;
  });
  function moves() { return shown && !still && !player.open && !document.hidden; }
  function light(i) {
    var f = films[i], v = tiles[i].querySelector('video');
    if (i !== on) {
      if (on >= 0) { var o = tiles[on]; o.querySelector('video').pause(); o.classList.remove('run'); }
      on = i; tiles.forEach(function (b, n) { b.setAttribute('aria-current', n === i); });
      $('capT').textContent = f.t; $('capD').textContent = f.d; $('capB').textContent = f.by;
      if (v.getAttribute('src')) v.currentTime = 0;
      var n = tiles[(i + 1) % films.length].querySelector('video'); if (moves() && !n.getAttribute('src')) { n.preload = 'auto'; n.src = '/assets/home/w/' + films[(i + 1) % films.length].w + '.mp4'; }
    }
    run();
  }
  function run() {
    var go = moves(), v = tiles[on].querySelector('video'); wall.classList.toggle('live', !still);
    press(wp, !still, 'עצירת הסרטים', 'הפעלת הסרטים');
    if (!go) return v.pause();
    if (!v.getAttribute('src')) v.src = '/assets/home/w/' + films[on].w + '.mp4';
    var p = v.play(); if (p) p.catch(function () {});
  }
  wp.onclick = function () { still = !still; run(); };
  new IntersectionObserver(function (es) { shown = es[es.length - 1].isIntersecting; run(); }, { threshold: .3 }).observe(wall);
  document.addEventListener('visibilitychange', run);
  light(0);
  setName(fields[0].value, null);

  /* the end of the sample script ── the word סוף is a hole in the dark. It grows with the scroll until the next part of the page fills the screen. */
  (function () {
    var end = $('end'), bar = $('two').querySelector('.hd'), W = 0, H = 0, ox, oy, base, hole, cap, white, phone, busy = false;
    var SOF = 'M443 9Q320 9 252 -62Q183 -133 183 -260V-268Q183 -338 208 -385Q233 -432 277 -445V-451H173L193 -609H459Q578 -609 644 -533Q711 -457 711 -320Q711 -165 640 -78Q570 9 443 9ZM386 -415Q372 -379 372 -314Q372 -234 390 -189Q409 -144 443 -144Q481 -144 502 -191Q522 -238 522 -322Q522 -383 508 -417Q495 -451 469 -451H423Q399 -451 386 -415ZM-95 0V-451H-160L-140 -609H97V0ZM-407 180V-367Q-407 -414 -427 -438Q-447 -461 -487 -461Q-512 -461 -525 -445Q-538 -429 -538 -398Q-538 -382 -530 -368Q-522 -355 -506 -347Q-498 -342 -488 -340Q-479 -337 -470 -337L-486 -201Q-499 -198 -522 -200Q-546 -202 -578 -209Q-648 -224 -684 -274Q-721 -323 -721 -404Q-721 -475 -694 -522Q-668 -570 -616 -594Q-564 -619 -487 -619Q-353 -619 -284 -556Q-215 -492 -215 -368V170Z';      // the word's outline (Noto Sans Hebrew, black, condensed), so that it needs no font
    var cl = function (x) { return Math.max(0, Math.min(1, x)); };
    function build() {
      if (innerWidth === W && Math.abs(innerHeight - H) < 160) return;          // a phone's address bar is no reason to rebuild
      W = innerWidth; H = innerHeight; phone = W < 760;
      var fs = phone ? Math.min(W * .61, H * .5) : H * .5, cy = phone ? H * .27 : H * .33; ox = W * (phone ? .7 : .583); oy = cy;
      end.style.height = H + 'px';
      base = 'translate(' + W / 2 + ' ' + (cy + fs * .27) + ') scale(' + fs / 1000 + ')';
      end.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '"><path fill="#0b0b0b" fill-rule="evenodd" d="M-90000 -90000H90000V90000H-90000Z' + SOF + '"/><text class="ec" x="' + W / 2 + '" y="' + (cy + fs * .67) + '" fill="#f7f3eb" text-anchor="middle" font-family="Noto Sans Hebrew" font-weight="800" font-size="' + (phone ? 21 : 32) + '">כאן נגמרת הדוגמה. עכשיו תורכם.</text></svg><div id="white"></div>';
      hole = end.querySelector('path'); cap = end.querySelector('.ec'); white = $('white'); move();
    }
    function move() {
      busy = false; if (!hole) return;
      var top = end.getBoundingClientRect().top; if (top > H * 1.1 || top < -H * 1.1) { document.body.classList.remove('ending'); return; }
      var e = 1 - top / H, z = cl((e - .68) / .32), k = RM ? 1 : 1 + z * z * z * (phone ? 34 : 44);
      bar.style.transform = 'translateY(' + -101 * cl((e - .12) / .14) + '%)';
      hole.setAttribute('transform', 'translate(' + ox + ' ' + oy + ') scale(' + k + ') translate(' + -ox + ' ' + -oy + ') ' + base);
      document.body.classList.toggle('ending', e > .3 && z < 1); cap.setAttribute('opacity', cl(1 - (z - .1) * 6)); white.style.opacity = cl((.62 - z) / .12); end.style.opacity = RM ? cl((1 - z) * 2.5) : ''; end.style.visibility = z >= 1 ? 'hidden' : '';
    }
    addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(move); } }, { passive: true });
    addEventListener('resize', build); build();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(move);
  })();

  /* the button at the bottom shows whenever no other WhatsApp button is on the screen, and not over the films */
  var seen = new Set(), dock = $('dock');
  var paintDock = function () { dock.classList.toggle('on', !seen.size && !document.querySelector('.cb:not(.cb--inline)')); };
  var io = new IntersectionObserver(function (es) { es.forEach(function (e) { e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); }); paintDock(); });
  all('main a[data-wa]').forEach(function (a) { io.observe(a); });
  new MutationObserver(paintDock).observe(document.body, { childList: true });
})();
