/* FRONT v5 · shared client: consent, ids, tracking, orders, checkout, Meital.
   Rules (see docs/ANALYTICS_CONTRACT.md):
   - Identified analytics require consent. Anonymous operational counters are separate (see contract).
   - The browser never sends Purchase and never decides an order id or a payment status.
   - Every failure here is swallowed: measurement must never break the page or the purchase. */
(function () {
  'use strict';
  var F = window.FRONT = window.FRONT || {};
  var meta = document.querySelector('meta[name="front-build"]');
  var noaThree = document.body && document.body.dataset.offer === 'noa-three';
  var noaOrder = noaThree || (document.body && document.body.dataset.offer === 'noa-order');
  var noaLanding = document.body && document.body.dataset.offer === 'noa';
  var noaOffer = noaOrder || noaLanding;
  // The home page states its price in <meta name="front-price"> and nowhere else.
  var homePrice = document.querySelector('meta[name="front-price"]'), home = homePrice ? Number(homePrice.content) : 0;
  var entryParams = new URLSearchParams(location.search);
  var noaTest = noaOffer && (entryParams.get('test') === '1' || entryParams.get('utm_source') === 'qa');
  var CFG = F.CFG = {
    pixel: '', clarity: noaLanding ? 'znr64nlhwh' : 'xdrn5fa9p1', agent: '',   // pixel and agent are set only by the server (/api/config)
    version: meta ? meta.content : 'v5', wa: '', price: noaThree ? 1490 : home ? home : noaOffer ? 590 : 1290, product: noaThree ? 'noa_three' : noaOffer || home ? 'noa_590' : 'ad_1290'
  };

  /* ── small utils ── */
  function rd(store, k) { try { var v = store.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function wr(store, k, v) { try { if (v == null) store.removeItem(k); else store.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var LS = (function () { try { return window.localStorage; } catch (e) { return null; } })();
  var SS = (function () { try { return window.sessionStorage; } catch (e) { return null; } })();
  var mem = {};
  var memStore = { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = v; }, removeItem: function (k) { delete mem[k]; } };
  var L = LS || memStore, S = SS || memStore;
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function randKey() { var b = new Uint8Array(24); crypto.getRandomValues(b); return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function cookie(name) { var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : null; }
  function setCookie(name, val, maxAge) { document.cookie = name + '=' + encodeURIComponent(val) + '; Max-Age=' + maxAge + '; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); }
  function esc(s) { var t = document.createElement('span'); t.textContent = s == null ? '' : String(s); return t.innerHTML; }
  F.esc = esc;
  function safe(fn) { return function () { try { return fn.apply(this, arguments); } catch (e) { report('safe', e); } }; }

  /* ── consent ── */
  var CK = 'front_consent_v1';
  var consent = rd(L, CK) || { analytics: 'unset', ads: 'unset' };
  F.consent = function () { return { analytics: consent.analytics, ads: consent.ads }; };
  F.consentForServer = function () { return { analytics: consent.analytics === 'granted' ? 'granted' : 'denied', ads: consent.ads === 'granted' ? 'granted' : 'denied' }; };
  var A = function () { return consent.analytics === 'granted'; };
  var AD = function () { return consent.ads === 'granted'; };

  function setConsent(analytics, ads) {
    var wasA = A(), wasAD = AD(); consentEpoch++;
    consent = { analytics: analytics ? 'granted' : 'denied', ads: ads ? 'granted' : 'denied', ts: Date.now() };
    wr(L, CK, consent);
    document.dispatchEvent(new Event('front:consent'));
    syncConsent();                                     // an existing order follows the latest choice (before any reload)
    if (!A()) { buffer.length = 0; queue.length = 0; setCookie('front_aid', '', 0); wr(L, 'front_ft', null); wr(L, 'front_lt', null); wr(L, 'front_sess', null); clearTimeout(flushT); flushT = 0; retryAttempt = 0; }
    if ((noaLanding && clarityOn && !A()) || (wasA && !A()) || (wasAD && !AD())) {        // tools that already loaded cannot be unloaded: revoke and reload
      if (noaLanding && clarityOn) syncNoaClarity();
      try { if (window.fbq && !AD()) fbq('consent', 'revoke'); } catch (e) {}
      location.reload(); return;
    }
    applyConsent();
    if (A() && !noaTest) { track('consent_updated', { analytics: consent.analytics, ads: consent.ads }); for (var i = 0; i < buffer.length; i++) queue.push(buffer[i]); buffer.length = 0; flushSoon(); }
    else buffer.length = 0;
    hideBanner();
  }
  F.setConsent = setConsent;
  function syncConsent() {
    var o = F.order; if (!o || consent.analytics === 'unset') return;
    var ids = F.ids ? F.ids() : {};
    try {
      fetch('/api/consent', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ order_id: o.order_id, token: o.token, consent: F.consentForServer(), fbc: fbc(), fbp: AD() ? cookie('_fbp') : null,
          anonymous_id: ids.anonymous_id || null, session_id: ids.session_id || null,
          first_touch: A() ? touches().first : null, last_touch: A() ? touches().last : null }) }).catch(function () {});
    } catch (e) {}
  }
  F.syncConsent = syncConsent;

  var clarityOn = false, pixelOn = false;
  function syncNoaClarity() {
    window.clarity('consentv2', { analytics_Storage: A() ? 'granted' : 'denied', ad_Storage: 'denied' });
  }
  function applyConsent() {
    // The dedicated Noa project has cookie storage disabled by default.
    var limitedClarity = noaLanding && consent.analytics === 'unset';

    if ((A() || limitedClarity) && !noaOrder && !noaTest && !clarityOn && CFG.clarity) {
      clarityOn = true;
      (function (c, l, a, r, i, t, y) { c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
        y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y); })(window, document, 'clarity', 'script', CFG.clarity);
    }
    if (noaLanding && clarityOn) syncNoaClarity();
    if (AD() && !noaOrder && !noaTest && !pixelOn && CFG.pixel) {
      pixelOn = true;
      !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0;
        t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', CFG.pixel); fbq('track', 'PageView');
      fbq('track', 'ViewContent', { value: CFG.price, currency: 'ILS', content_ids: [CFG.product], content_type: 'product' }, { eventID: uuid() });
    }
  }
  // Meta standard events: only with ads consent. Purchase is NOT here on purpose (server CAPI only).
  F.pixel = function (name, params, eventId) {
    if (!AD() || !window.fbq || name === 'Purchase') return;
    try { fbq('track', name, params || {}, eventId ? { eventID: eventId } : undefined); } catch (e) {}
  };

  // A callback is a Lead only after the server saved it. Opening the agent is never a Lead.
  var measuredCallbacks = {};
  function measureCallback(result, isTest) {
    if (isTest || !result || !result.saved || !result.lead_event_id || !AD() || !window.fbq) return;
    var id = result.lead_event_id;
    if (measuredCallbacks[id]) return;
    F.pixel('Lead', { content_name: 'callback_request', content_category: 'business_video' }, id);
    measuredCallbacks[id] = true;
  }

  /* ── consent banner (wording is a placeholder until the privacy policy text is decided) ── */
  var banner = null;
  function showBanner(withChoices, inline) {
    if (banner) banner.remove();
    var slot = inline && document.querySelector('[data-consent-slot]');
    banner = document.createElement('div'); banner.className = slot ? 'cb cb--inline' : 'cb'; banner.setAttribute('role', slot ? 'region' : 'dialog'); banner.setAttribute('aria-label', 'הגדרות פרטיות');
    banner.setAttribute('data-clarity-mask', 'true');
    banner.innerHTML =
      '<p class="cb__t">' + (noaLanding ? 'Clarity מודד פעולות בעמוד בלי עוגיות לפני הבחירה. לביטול בחרו ״רק מה שהכרחי״. עוגיות מדידה וכלי פרסום דורשים אישור.' : noaOrder ? 'האתר סופר פעולות במצטבר.' : 'מדידת שימוש ופרסום מופעלת רק באישורכם. אפשר להמשיך גם בלי לאשר.') + '</p>' +
      '<div class="cb__o"' + (withChoices ? '' : ' hidden') + '>' +
      '<label><input type="checkbox" id="cbA"' + (A() ? ' checked' : '') + '> מדידת שימוש באתר (כדי לשפר אותו)</label>' +
      '<label><input type="checkbox" id="cbD"' + (AD() ? ' checked' : '') + '> מדידת פרסום (Meta)</label></div>' +
      '<div class="cb__b">' +
      (withChoices ? '<button type="button" class="cb__p" id="cbSave">שמירה</button>' :
        '<button type="button" class="cb__p" id="cbAll">לאשר הכול</button><button type="button" id="cbNone">רק מה שהכרחי</button><button type="button" id="cbMore">לבחור</button>') +
      '</div>';
    (slot || document.body).appendChild(banner);
    var $ = function (id) { return banner.querySelector('#' + id); };
    if ($('cbAll')) $('cbAll').onclick = function () { setConsent(true, true); };
    if ($('cbNone')) $('cbNone').onclick = function () { setConsent(false, false); };
    if ($('cbMore')) $('cbMore').onclick = function () { showBanner(true, inline); };
    if ($('cbSave')) $('cbSave').onclick = function () { setConsent($('cbA').checked, $('cbD').checked); };
  }
  function hideBanner() { if (banner) { banner.remove(); banner = null; } }
  F.openConsent = function () { showBanner(true); };

  /* ── ids & attribution ── */
  var qs = new URLSearchParams(location.search);
  var touchNow = (function () {
    var t = {}, got = false;
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) { var v = qs.get(k); if (v) { t[k] = v.slice(0, 500); got = true; } });
    [['fb_campaign_id', 'campaign_id'], ['campaign_id', 'campaign_id'], ['fb_adset_id', 'adset_id'], ['adset_id', 'adset_id'], ['fb_ad_id', 'ad_id'], ['ad_id', 'ad_id']].forEach(function (p) { var v = qs.get(p[0]); if (v) { t[p[1]] = v.slice(0, 64); got = true; } });
    var fbclid = qs.get('fbclid'); if (fbclid) { t.fbclid = fbclid.slice(0, 1000); got = true; }          // never cut short
    try { var r = document.referrer && new URL(document.referrer); if (r && r.host !== location.host) { t.referrer_host = r.host; got = true; } } catch (e) {}
    if (!got) return null;
    t.landing_path = location.pathname; t.ts = Date.now(); return t;
  })();
  function anonId() {
    if (!A()) return null;
    var v = cookie('front_aid');
    if (!v || !/^[0-9a-f-]{36}$/i.test(v)) { v = uuid(); }
    setCookie('front_aid', v, 34186669);                                   // ~13 months, refreshed on use
    return v;
  }
  function sessionId() {
    if (!A()) return null;
    var s = rd(L, 'front_sess'), now = Date.now(), src = touchNow ? [touchNow.utm_source, touchNow.utm_campaign, touchNow.ad_id, touchNow.fbclid].join('|') : null;
    if (!s || now - s.last > 30 * 60 * 1000 || (src && src !== s.src)) s = { id: uuid(), src: src || (s && s.src) || '' };
    s.last = now; wr(L, 'front_sess', s); return s.id;
  }
  function touches() {
    if (!A()) return { first: null, last: null };
    var ft = rd(L, 'front_ft');
    if (!ft && touchNow) { ft = touchNow; wr(L, 'front_ft', ft); }
    var lt = touchNow || rd(L, 'front_lt');
    if (touchNow) wr(L, 'front_lt', touchNow);
    return { first: ft || { landing_path: location.pathname, ts: Date.now() }, last: lt };
  }
  F.ids = function () { return { anonymous_id: anonId(), session_id: sessionId() }; };
  function fbc() {
    if (!AD()) return null;
    var c = cookie('_fbc'); if (c) return c;
    var t = touchNow && touchNow.fbclid ? touchNow : rd(L, 'front_lt');
    return t && t.fbclid ? 'fb.1.' + (t.ts || Date.now()) + '.' + t.fbclid : null;
  }
  // One random key per tab session: links Meital's conversation to the order (see migration 002).
  var LINK = (rd(S, 'front_link') || randKey()); wr(S, 'front_link', LINK);
  F.agentLink = LINK;

  /* ── events ── */
  var queue = [], buffer = [], flushT = 0, flushing = false, retryAttempt = 0, consentEpoch = 0;
  // Sent at once: these often happen right before the page is left (PayPal, WhatsApp).
  var URGENT = { checkout_clicked: 1, payment_cancelled: 1, whatsapp_click: 1, agent_start_requested: 1, consent_updated: 1 };
  function track(name, props, opts) {
    if (noaTest) return null;
    var e = { id: uuid(), name: name, at: new Date().toISOString(), path: location.pathname, props: props || {}, cta: opts && opts.cta || null };
    try { if (A() && window.clarity && name !== 'time_summary') clarity('event', name); } catch (x) {}
    if (A()) { queue.push(e); if (URGENT[name]) flush(false); else flushSoon(); }
    else if (consent.analytics === 'unset' && buffer.length < 100) buffer.push(e);    // decided later
    return e.id;
  }
  F.track = track;
  function flushSoon() { if (!flushT) flushT = setTimeout(function () { flushT = 0; flush(false); }, 4000); }
  function flush(beacon) {
    if (!queue.length || !A() || flushing) return;
    var ids = F.ids(), t = touches(), o = F.order, batch = queue.splice(0, 50), epoch = consentEpoch;
    var body = JSON.stringify({ product: CFG.product, consent: F.consentForServer(), anonymous_id: ids.anonymous_id, session_id: ids.session_id, first_touch: t.first, last_touch: t.last,
      order_id: o && o.order_id || null, order_token: o && o.token || null, site_version: CFG.version, events: batch });
    function failed() {
      if (!A() || epoch !== consentEpoch) return;
      // Original ids are retained: a response lost after a successful write cannot duplicate events.
      queue = batch.concat(queue).slice(0, 250);
      retryAttempt = Math.min(retryAttempt + 1, 5);
      clearTimeout(flushT);
      flushT = setTimeout(function () { flushT = 0; flush(false); }, Math.min(30000, 1000 * Math.pow(2, retryAttempt)));
    }
    try {
      if (beacon && navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' }))) {
        if (queue.length) flushSoon(); return;
      }
      flushing = true;
      fetch('/api/track', { method: 'POST', body: body, headers: { 'content-type': 'text/plain' }, keepalive: true })
        .then(function (r) {
          if (r.status === 429 || r.status >= 500) throw new Error('temporary_tracking_failure');
          retryAttempt = 0;
        }).catch(failed).then(function () { flushing = false; if (queue.length && A()) flushSoon(); });
    } catch (e) { flushing = false; failed(); }
  }
  F.flush = flush;
  var errCount = 0;
  function report(where, e) { if (errCount++ < 5) track('client_error', { where: where, message: String(e && e.message || e).slice(0, 180) }); }
  F.report = report;
  window.addEventListener('error', function (e) { if (e && e.message) report('window', e.message); });

  /* ── active time (estimate: visible tab + interaction in the last 30s) ── */
  var tm = { open: 0, visible: 0, active: 0 }, lastInput = Date.now(), lastTick = Date.now();
  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel', 'mousemove'].forEach(function (n) { addEventListener(n, function () { lastInput = Date.now(); }, { passive: true, capture: true }); });
  function tick() {
    var now = Date.now(), d = Math.min(now - lastTick, 5000); lastTick = now;
    tm.open += d; if (!document.hidden) { tm.visible += d; if (now - lastInput < 30000) tm.active += d; }
  }
  function emitTime(final) {
    tick();
    if (tm.open < 1000) return;
    track('time_summary', { open_ms: tm.open, visible_ms: tm.visible, active_ms: tm.active, final: !!final });
    tm = { open: 0, visible: 0, active: 0 };
  }
  setInterval(tick, 1000);
  setInterval(function () { emitTime(false); }, 30000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { emitTime(true); flush(true); } else { lastTick = Date.now(); } });
  addEventListener('pagehide', function () { emitTime(true); flush(true); });

  /* ── API ── */
  F.PROTO = 2;                                            // must match lib/agent-tools.js PAGE_PROTOCOL
  function api(path, body, opts) {
    opts = opts || {};
    var init = { method: body ? 'POST' : 'GET', headers: {}, cache: 'no-store', credentials: 'same-origin' };
    if (body) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
    if (opts.token) init.headers['x-order-token'] = opts.token;
    init.headers['x-front-proto'] = String(F.PROTO);       // the API refuses notes from a page older than this release
    var controller = opts.timeout && window.AbortController ? new AbortController() : null;
    var timeout = controller ? setTimeout(function () { controller.abort(); }, opts.timeout) : null;
    if (controller) init.signal = controller.signal;
    return fetch(path, init).then(function (r) {
      if (timeout) clearTimeout(timeout);
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || ('http_' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    }, function (err) { if (timeout) clearTimeout(timeout); throw err; });
  }
  F.api = api;

  /* ── orders (created by the server; we only keep id + token) ── */
  var OK = noaThree ? 'front_noa_three_v1' : noaOffer ? 'front_noa_order_v1' : 'front_order_v5';
  F.order = rd(L, OK);
  // A WhatsApp order is created server-side with consent denied and no attribution.
  // Saving it here is the moment the browser's decided consent (and touches) can reach it;
  // without this, a granted choice made on the landing page never unblocks the CAPI Purchase.
  F.saveOrder = function (o) { F.order = o; wr(L, OK, o); if (o) syncConsent(); };
  F.orderStatus = function () {
    var o = F.order; if (!o) return Promise.resolve(null);
    return api('/api/order?order_id=' + encodeURIComponent(o.order_id), null, { token: o.token }).then(function (j) {
      var sc = j.order && j.order.consent, mine = F.consentForServer();
      if (sc && consent.analytics !== 'unset' && (sc.analytics !== mine.analytics || sc.ads !== mine.ads)) syncConsent();   // changed on another page
      return j.order; })
      .catch(function (e) { if (e.status === 404) { F.saveOrder(null); return null; } throw e; });
  };
  var creating = null, pendingRef = null;               // pendingRef: reused until a creation succeeds (no duplicate on retry)
  // fresh: for a new checkout, an order that is already paid is not reused.
  // fresh === 'new': the customer asked for another ad; the stored order is kept as it is and a new one is created.
  F.ensureOrder = function (fresh) {
    if (creating) return creating;
    creating = (function () {
      var check = fresh === 'new' ? Promise.resolve({ paid: true }) : F.order ? (fresh ? F.orderStatus() : Promise.resolve({ paid: false })) : Promise.resolve(null);
      return check.then(function (st) {
        if (F.order && st && !st.paid) return F.order;
        var ids = F.ids(), t = touches();
        pendingRef = pendingRef || uuid();
        return api('/api/order', { product: CFG.product, noa_channel: noaOrder && A() ? qs.get('via') : null, consent: F.consentForServer(), anonymous_id: ids.anonymous_id, session_id: ids.session_id, first_touch: t.first, last_touch: t.last,
          fbc: fbc(), fbp: AD() ? cookie('_fbp') : null, agent_link: callStarted ? LINK : null, client_ref: pendingRef }).then(function (j) {
          pendingRef = null; F.saveOrder({ order_id: j.order_id, token: j.token }); return F.order;
        });
      });
    })();
    creating.then(function () { creating = null; }, function () { creating = null; });
    return creating;
  };
  F.resumeUrl = function (o) { o = o || F.order; return location.origin + (noaThree ? '/noa-3#o=' : noaOrder ? '/noa-order#o=' : '/thanks#o=') + encodeURIComponent(o.order_id) + '&t=' + encodeURIComponent(o.token); };

  /* ── WhatsApp clicks (Contact = click only, never an optimisation goal) ── */
  document.addEventListener('click', safe(function (e) {
    var a = e.target.closest && e.target.closest('[data-wa]'); if (!a) return;
    var id = track('whatsapp_click', {}, { cta: a.getAttribute('data-cta') || null });
    F.pixel('Contact', {}, id);
  }), true);
  /* CTA clicks */
  document.addEventListener('click', safe(function (e) {
    var a = e.target.closest && e.target.closest('[data-cta]'); if (!a) return;
    track('cta_click', { cta_target: a.getAttribute('data-cta-target') || null }, { cta: a.getAttribute('data-cta') });
  }), true);

  /* ── section views: ≥50% visible for 1s, once per load ── */
  F.observeSections = function () {
    if (!('IntersectionObserver' in window)) return;
    var timers = {}, done = {};
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        var k = en.target.getAttribute('data-section');
        if (done[k]) return;
        if (en.isIntersecting) timers[k] = setTimeout(function () { done[k] = 1; io.unobserve(en.target); track('section_view', { section: k }); }, 1000);
        else clearTimeout(timers[k]);
      });
    }, { threshold: 0.5 });
    document.querySelectorAll('[data-section]').forEach(function (el) { io.observe(el); });
  };
  /* ── ad video (#adv only; the hero loop is not a view) ── */
  F.observeVideo = function (v, name) {
    if (!v) return;
    var seen = {};
    v.addEventListener('play', function () { if (!seen.s) { seen.s = 1; track('video_start', { video: name }); } });
    v.addEventListener('timeupdate', function () {
      if (!v.duration) return; var p = v.currentTime / v.duration * 100;
      [25, 50, 75].forEach(function (m) { if (p >= m && !seen[m]) { seen[m] = 1; track('video_progress', { video: name, pct: m }); } });
    });
    v.addEventListener('ended', function () { if (!seen.e) { seen.e = 1; track('video_complete', { video: name }); } });
  };

  /* ── Meital (ElevenLabs widget). Only `elevenlabs-convai:call` is exposed by the widget:
        we record it as agent_start_requested, never as "connected". ── */
  var widget = null, widgetLoad = null, widgetOpening = null, callStarted = false;
  // The link key is attached to an order only once a call was requested, so "waiting for call data" means a real call.
  var linkOrder = true;                                   // false: this conversation must not be tied to the stored (finished) order
  function attachLink() { if (F.order && linkOrder) api('/api/agent-link', { order_id: F.order.order_id, token: F.order.token, agent_link: LINK }).catch(function () {}); }
  F.loadAgent = function () {
    if (window.customElements && customElements.get('elevenlabs-convai')) return Promise.resolve();
    if (widgetLoad) return widgetLoad;
    widgetLoad = new Promise(function (resolve, reject) {
      var t = document.createElement('script'), settled = false;
      var timer = setTimeout(function () { finish(new Error('script_timeout')); }, 12000);
      function finish(err) {
        if (settled) return; settled = true; clearTimeout(timer); t.onerror = null; t.onload = null;
        if (err) { t.remove(); reject(err); } else resolve();
      }
      t.src = 'https://unpkg.com/@elevenlabs/convai-widget-embed@0.19.0'; t.async = true;
      t.onerror = function () { finish(new Error('script_load_failed')); };
      t.onload = function () {
        if (!window.customElements) return finish(new Error('custom_elements_unavailable'));
        customElements.whenDefined('elevenlabs-convai').then(function () { finish(); }, finish);
      };
      document.head.appendChild(t);
    }).catch(function (err) { widgetLoad = null; throw err; });
    return widgetLoad;
  };
  function diagnostic(name) { try { if (F.diagnostic) F.diagnostic(name); } catch (e) {} }
  function watchWidget(w, retry) {
    var started = Date.now();
    function check() {
      if (!w.isConnected || w !== widget) return;
      var sr = w.shadowRoot;
      var input = sr && sr.querySelector('textarea:not([disabled]),input[type="text"]:not([disabled]),[contenteditable="true"]');
      if (input && input.getClientRects().length && getComputedStyle(w).visibility === 'visible' && getComputedStyle(input).visibility === 'visible') {
        track('agent_ui_ready', { load_ms: Date.now() - started }); diagnostic('agent_ui_ready'); F.bar(null); return;
      }
      if (Date.now() - started >= 12000) {
        track('agent_render_timeout', {}); diagnostic('agent_render_timeout');
        F.bar('הצ׳אט מתעכב בטעינה. אפשר לנסות שוב או לפנות דרך טופס העזרה בתחתית האתר.', 'לנסות שוב', retry); return;
      }
      setTimeout(check, 200);
    }
    check();
  }
  function expand(w) {
    var sr = w.shadowRoot; if (!sr) return false;
    var b = sr.querySelector('button[aria-label="פתיחה"],button[aria-label="Expand widget"],button[aria-expanded="false"]');
    if (b) { b.click(); return true; } return false;
  }
  function wrapTools(tools) {
    var out = {};
    Object.keys(tools).forEach(function (name) {
      out[name] = function (params) {
        var res;
        try { res = tools[name](params); } catch (e) { track('agent_tool_result', { tool: name, ok: false, error: String(e.message || e).slice(0, 120) }); return 'error'; }
        return Promise.resolve(res).then(function (r) { track('agent_tool_result', { tool: name, ok: true }); return r; },
          function (e) { track('agent_tool_result', { tool: name, ok: false, error: String(e && e.message || e).slice(0, 120) }); return 'not saved: ' + (e && e.message || 'error'); });
      };
    });
    return out;
  }
  // A small bar at the top of the page (loading, retry, refresh). One at a time.
  F.bar = function (text, actionLabel, action) {
    var d = document.getElementById('fbar');
    if (!text) { if (d) d.remove(); return; }
    if (!d) { d = document.createElement('div'); d.id = 'fbar'; d.className = 'order'; d.setAttribute('role', 'status'); document.body.appendChild(d); }
    d.innerHTML = '<span></span>'; d.firstChild.textContent = text;
    if (actionLabel) { var b = document.createElement('button'); b.type = 'button'; b.className = 'lnk'; b.textContent = actionLabel; b.onclick = action; d.appendChild(b); }
  };
  // Before a conversation starts: the page must have every tool the agent may call. An old tab (code from before a
  // release) is stopped here and offered a refresh; the order and the chat link survive a reload (local/session storage).
  F.agentReady = function (tools) {
    return api('/api/config?fresh=' + Date.now(), null, { timeout: 10000 }).then(function (c) {
      CFG.agent = (c && c.agent_id) || '';                   // the server decides which agent this environment uses
      if (!CFG.agent) return agentUnavailable(c && c.agent_error || 'no_agent');
      var need = (c && c.agent_client_tools) || [], have = Object.keys(tools || {});
      var missing = need.filter(function (n) { return have.indexOf(n) < 0; });
      if (missing.length || (c.page_protocol && c.page_protocol > F.PROTO)) {
        track('agent_page_outdated', { missing: missing.join(',').slice(0, 120) });
        F.bar('יש גרסה חדשה של האתר. רענון ימשיך מאותה נקודה, בלי לאבד את מה שכבר נשמר.', 'לרענן עכשיו', function () { location.reload(); });
        return false;
      }
      return true;
    }, function () { return CFG.agent ? true : agentUnavailable('config_unreachable'); });   // never guess an agent
  };
  // No agent for this environment (missing configuration): say so plainly and offer WhatsApp. Never a test agent.
  function agentUnavailable(reason) {
    report('agent_unavailable', new Error(reason));
    track('agent_unavailable', { reason: String(reason).slice(0, 60) }); diagnostic('agent_config_failed');
    F.bar('השיחה עם מיטל לא זמינה כרגע. אפשר להזמין ישירות, ולשאלה או לבעיה יש טופס עזרה.', 'עזרה בהזמנה', function () {
      F.bar(null); F.openSupport('agent');
    });
    return false;
  }
  // vars: {phase, known_context, payment_status, opening_line}. Ids are added here.
  F.openAgent = function (vars, tools, where, opts) {
    if (widgetOpening) return widgetOpening;
    diagnostic('agent_requested');
    F.bar('טוענים את הצ׳אט…');
    var retry = function () { if (widget) { widget.remove(); widget = null; } return F.openAgent(vars, tools, where, opts); };
    widgetOpening = F.agentReady(tools).then(function (ok) {
      if (!ok) return null;
      return F.loadAgent().then(function () {
        var w = openWidget(vars, tools, where, opts); watchWidget(w, retry); return w;
      });
    }).catch(function (err) {
      track('agent_load_failed', { reason: String(err && err.message || 'unknown').slice(0, 60) }); diagnostic('agent_load_failed');
      F.bar('הצ׳אט לא נטען. אפשר לנסות שוב או לפנות דרך טופס העזרה בתחתית האתר.', 'לנסות שוב', retry);
      return null;
    }).then(function (w) { widgetOpening = null; return w; });
    return widgetOpening;
  };
  function openWidget(vars, tools, where, opts) {
    linkOrder = !(opts && opts.noOrder);
    track('agent_opened', {}, { cta: where || null });
    if (widget && expand(widget)) return widget;
    if (widget) widget.remove();
    var ids = F.ids();
    var dv = Object.assign({}, vars, {
      front_qa: qs.get('utm_source') === 'qa' ? 'true' : 'false', front_link: LINK, anonymous_id: ids.anonymous_id || '', session_id: ids.session_id || '', order_id: F.order && linkOrder ? F.order.order_id : '', site_version: CFG.version,
      // What the agent may offer. Until the server confirms production: PayPal sandbox only, never Bit.
      payment_methods: !F.checkoutOpen ? 'ההזמנה עוד לא פתוחה לתשלום. אל תפעילי open_payment; לשאלה או לבעיה הפעילי open_support (טופס עזרה).'
        : F.live ? (F.byCard ? 'כרטיס אשראי, בתוך האתר' : 'פייפאל (גם בכרטיס אשראי בלי חשבון)') + (F.bitEnabled ? ' או ביט' : '')
        : F.byCard ? 'סביבת בדיקה: רק תשלום בדיקה בכרטיס, בלי כסף אמיתי. אין ביט.' : 'סביבת בדיקה: רק תשלום בדיקה בפייפאל, בלי כסף אמיתי. אין ביט.'
    });
    var w = document.createElement('elevenlabs-convai');
    w.setAttribute('agent-id', CFG.agent); w.setAttribute('default-expanded', 'true');
    w.setAttribute('dynamic-variables', JSON.stringify(dv));
    w.setAttribute('data-clarity-mask', 'true');                         // chat text and contact details never reach Clarity
    w.addEventListener('elevenlabs-convai:call', function (e) {
      try { e.detail.config.clientTools = Object.assign(e.detail.config.clientTools || {}, wrapTools(tools || {})); } catch (x) { report('agent_tools', x); }
      track('agent_start_requested', {});
      if (!callStarted) { callStarted = true; attachLink(); }
    });
    document.body.appendChild(w); document.body.classList.add('chat-on');
    widget = w;
    return w;
  }
  // save_brief_note → server, before the call ends. Returns only after the server stored it.
  // switch_ad: 'new_ad' → one request creates the new order and moves this tab's link key to it (the previous order
  // stays untouched); 'change_direction' → same unpaid order, previous details archived on the server (never deleted).
  // Until a switch the agent asked for succeeds, business notes are refused here, whatever the agent does next.
  F.notesBlocked = null;
  F.switchAd = function (mode) {
    callStarted = true;
    var done = mode === 'new_ad'
      ? F.ensureOrder('new').then(function (o) { linkOrder = true; return o; })
      : F.order ? api('/api/brief/note', { order_id: F.order.order_id, token: F.order.token, action: 'change_direction', phase: 'sales' }).then(function () { return F.order; })
        : Promise.resolve(null);
    return done.then(function (o) { F.notesBlocked = null; return o; },
      function (e) { F.notesBlocked = 'switch_failed'; throw e; });
  };
  // Returns the real outcome to the agent (the tool waits for it): "SAVED: …" only after the server stored it.
  F.saveNote = function (field, value) {
    callStarted = true;                                   // a tool call proves the conversation is running
    if (F.notesBlocked) return Promise.resolve('NOT SAVED: the ad switch did not complete, so nothing is saved for the new business. Do not say it was saved. Tell the customer there is a technical problem and offer the help form (open_support).');
    var work = F.ensureOrder(!!F.agentSales).then(function (o) {
      return api('/api/brief/note', { order_id: o.order_id, token: o.token, field: String(field || 'other'), value: String(value || ''), phase: F.agentSales ? 'sales' : 'brief' });
    }).then(function (j) { return j.saved ? 'SAVED: ' + j.saved : 'NOT SAVED: empty value.'; },
      function (e) {
        var why = e && e.message === 'page_outdated' ? 'this page is out of date; the customer must refresh it before continuing'
          : e && e.message === 'paid_order' ? 'the order in this browser is already paid; this conversation cannot change it'
          : e && e.message === 'unsupported_field' ? 'this field type does not exist; use one of the listed fields'
          : 'the server did not confirm (' + String(e && e.message || 'error').slice(0, 40) + ')';
        return 'NOT SAVED: ' + why + '. Do not say it was saved.';
      });
    var timeout = new Promise(function (r) { setTimeout(function () { r('NOT SAVED: no answer from the server in time. Do not say it was saved.'); }, 9000); });
    return Promise.race([work, timeout]);
  };

  // Customer text placed into the agent's context: one line, no quote marks that could close the quotation, clipped.
  F.quoteData = function (v) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').replace(/[«»"]/g, "'").slice(0, 240); };
  F.shortName = function (v) { v = String(v || '').replace(/\s+/g, ' ').trim(); return v && v.length <= 40 && !/[{}<>\[\]:;!?]/.test(v) ? v : ''; };
  // send_summary → server, only after the customer asked or agreed (the prompt's rule). The server builds the email from
  // what is saved on this order, and the same order + address is one request: a repeated call retries, never duplicates.
  F.sendSummary = function (email) {
    callStarted = true;
    var ids = F.ids(), o0 = null;
    var work = F.ensureOrder(!!F.agentSales).then(function (o) {
      o0 = o;
      return api('/api/agent-link', { order_id: o.order_id, token: o.token, agent_link: LINK }).catch(function () {});
    }).then(function () {
      return api('/api/summary', { email: String(email || '').trim(), order_id: o0.order_id, token: o0.token, link: LINK, session_id: ids.session_id || null });
    }).then(function (j) {
      if (j.state === 'sent') return 'SENT: the email service accepted the summary for this address (' + j.ref + '). Say it was sent; do not say it arrived or was read.';
      if (j.state === 'queued') return 'QUEUED: the summary is saved and will be retried automatically; the email service has not confirmed yet. Say it is registered for sending, not that it was sent.';
      if (j.state === 'limited') return 'NOT SENT: the limit for summaries was reached. Say it cannot be sent right now; do not try another address.';
      if (j.state === 'not_allowed') return 'NOT SENT: this is a test environment and only the test address may receive emails. Say the summary cannot be sent to this address here. Do not ask for another address.';
      return 'NOT SENT: sending failed. Say so briefly and plainly; the customer may ask to try once more later. Do not say it was sent.';
    }, function (e) {
      var m = e && e.message;
      if (m === 'invalid_email') return 'NOT SENT: the address is not valid. Ask the customer to say it again, letter by letter if needed, and read it back before sending.';
      if (m === 'nothing_to_send') return 'NOT SENT: nothing is saved yet to summarise. Save the direction the customer liked (save_brief_note, liked_direction) and the business details first, then call again.';
      if (m === 'not_authorized') return 'NOT SENT: this page could not prove the conversation. Say it did not go out and suggest refreshing the page.';
      if (m === 'rate_limited') return 'NOT SENT: too many attempts right now. Say it did not go out; do not retry in this turn.';
      return 'NOT SENT: the server did not confirm (' + String(m || 'error').slice(0, 40) + '). Say it did not go out; do not say it was sent.';
    });
    var timeout = new Promise(function (r) { setTimeout(function () { r('NOT SENT: no answer from the server in time. Say it may not have gone out; do not say it was sent.'); }, 12000); });
    return Promise.race([work, timeout]);
  };

  /* ── environment: outside production no real money moves ── */
  // Until the server confirms production we behave as a test environment: Bit stays hidden and refused.
  var cfgReady = null;
  F.config = function () {
    if (!cfgReady) { cfgReady = api(noaOffer ? '/api/config?product=' + CFG.product : '/api/config'); cfgReady.catch(function () { cfgReady = null; }); }
    return cfgReady;
  };
  F.live = false; F.bitEnabled = false; F.checkoutOpen = false; F.deliveryTime = null;
  // Who clears the card. Words that name PayPal give way to the ones beside them once the server says it is SUMIT.
  F.byCard = false;
  F.payWords = function (c) {
    F.byCard = !!c && c.payment_provider === 'sumit';
    if (!F.byCard) return;
    document.documentElement.classList.add('pay-by-card');
    document.querySelectorAll('[data-by-card]').forEach(function (e) { e.textContent = e.getAttribute('data-by-card'); });
  };
  function markEnv() {
    F.config().then(function (c) {
      F.live = c.test_mode === false && c.environment === 'production';
      F.checkoutOpen = c.checkout_open === true;
      F.payWords(c);
      F.bitEnabled = F.live && c.bit_enabled === true && /^972[0-9]{8,9}$/.test(c.bit_phone || '');
      CFG.wa = F.bitEnabled ? c.bit_phone : '';
      document.documentElement.classList.toggle('env-bit', F.bitEnabled);
      F.deliveryTime = c.delivery_time || null;
      document.documentElement.classList.toggle('env-live', F.live);
      document.documentElement.classList.toggle('checkout-closed', !F.checkoutOpen);
      if (F.live || document.getElementById('testBar')) return;
      var bar = document.createElement('div');
      bar.id = 'testBar'; bar.setAttribute('role', 'status');
      bar.textContent = 'סביבת בדיקה — אין להעביר כסף';
      bar.style.cssText = 'position:sticky;top:0;z-index:9999;background:#ffd400;color:#111;font:800 15px/1.3 Heebo,system-ui,sans-serif;text-align:center;padding:8px 12px';
      document.body.insertBefore(bar, document.body.firstChild);
    }, function () {});
  }
  if (document.body) markEnv(); else document.addEventListener('DOMContentLoaded', markEnv);

  /* ── checkout (PayPal Orders API via our server; Bit = manual, verified by admin, production only) ── */
  var ppReady = null, ppConfig = null;
  function loadPaypal() {
    if (ppReady) return ppReady;
    ppReady = F.config().then(function (c) {
      ppConfig = c;
      if (!c.paypal_client_id) throw new Error('paypal_not_configured');
      return new Promise(function (res, rej) {
        var s = document.createElement('script');
        s.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(c.paypal_client_id) + '&currency=ILS&intent=capture&components=buttons&locale=he_IL';
        s.onload = function () { window.paypal ? res(window.paypal) : rej(new Error('paypal_sdk_missing')); };
        s.onerror = function () { rej(new Error('paypal_sdk_failed')); };
        document.head.appendChild(s);
      });
    });
    ppReady.catch(function () { ppReady = null; });
    return ppReady;
  }
  /* ── the same checkout by card, inside our own page (SUMIT). Everything about the card itself is in pay-card.js. ── */
  var cardReady = null, cardShown = null, PAY_CARD = '?v=3';
  function loadCard() {
    if (!cardReady) {
      cardReady = new Promise(function (res, rej) {
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/pay-card.css' + PAY_CARD;
        var s = document.createElement('script'); s.src = '/assets/pay-card.js' + PAY_CARD;
        s.onerror = css.onerror = function () { rej(new Error('card_form_failed')); };
        var left = 2; s.onload = css.onload = function () { if (!--left) res(); };
        document.head.appendChild(css); document.head.appendChild(s);
      });
      cardReady.catch(function () { cardReady = null; });
    }
    return cardReady;
  }
  function presented(box, method) {
    if (!('IntersectionObserver' in window)) return track('checkout_presented', { method: method });
    var t = 0, io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting) t = setTimeout(function () { io.disconnect(); track('checkout_presented', { method: method }); }, 1000);
        else clearTimeout(t);
      });
    }, { threshold: 0.5 });
    io.observe(box);
  }
  // The sum on the button is the order's own: a changed order draws the form again.
  F.showCard = function (ui, c, blocked) {
    var amount = Number(ui.amount || CFG.price), key = amount + (ui.order ? ui.order.order_id : '');
    if (cardShown === key && ui.buttons.querySelector('.fc')) return Promise.resolve();
    return loadCard().then(function () {
      var first = cardShown === null; cardShown = key;
      var box = F.renderCard({
        buttons: ui.buttons, price: amount.toLocaleString('en-US') + '\u00a0₪', look: ui.look || (noaOffer ? 'noa' : 'front'), brand: noaOffer ? 'Noa' : 'FRONT',
        holder: ui.holder || '', buyer: !!ui.buyer, accepted: !!ui.accepted, test: !!ui.test, blocked: blocked,
        order: function () { return ui.order ? Promise.resolve(ui.order) : F.ensureOrder(true); },
        clicked: function () {
          var id = track('checkout_clicked', { method: 'card' }, { cta: ui.where() });
          F.pixel('InitiateCheckout', { value: amount, currency: 'ILS', content_ids: [CFG.product], content_type: 'product' }, id);
        },
        done: function (o) { flush(true); if (ui.onComplete) ui.onComplete(o); else location.href = F.resumeUrl(o); }
      }, c);
      if (first && !ui.test) presented(box, 'card');
    });
  };
  var rendered = false;
  // ui: {box, buttons, msg, where}
  F.renderCheckout = function (ui) {
    var say = function (t, cls) { ui.msg.hidden = !t; ui.msg.className = 'paymsg' + (cls ? ' ' + cls : ''); ui.msg.textContent = t || ''; };
    var blockedMessage = function (e) {
      if (!noaOrder) return '';
      if (e && e.message === 'draft_superseded') return 'טיוטה חדשה מחכה בשיחה עם נועה. אשרו אותה כדי לקבל קישור תשלום עדכני.';
      if (e && e.message === 'already_completed') return 'ההשלמה לשלושה סרטונים כבר שולמה. אין צורך לשלם שוב.';
      if (e && e.message === 'first_order_changed') return 'ההזמנה הראשונה השתנתה. אפשר לכתוב לי ונסדר את זה.';
      if (e && e.message === 'noa_paused') return 'התשלום להזמנות של נועה כרגע בהשהיה. אפשר לכתוב לנועה כדי להמשיך עם הסטודיו.';
      return '';
    };
    if (rendered) return;
    say('טוענים את אפשרויות התשלום…');
    F.config().then(function (c) {
      // Delivery time is part of the offer and must be visible before paying.
      if (ui.delivery) ui.delivery.textContent = c.delivery_time ? 'זמן אספקה: ' + c.delivery_time
        : 'זמן אספקה: חסר בהגדרות' + (c.test_mode ? ' (בסביבת הבדיקה התשלום פתוח)' : '');
      if (noaOrder && (c.product !== CFG.product || Number(c.amount) !== CFG.price || c.currency !== 'ILS')) throw new Error('offer_mismatch');
      if (c.checkout_open === false) { var e = new Error(c.test_mode ? 'paypal_not_configured' : 'checkout_closed'); e.closed = !c.test_mode; throw e; }
      if (c.payment_provider === 'sumit') return F.showCard(ui, c, blockedMessage).then(function () { say(''); });
      return loadPaypal();
    }).then(function (paypal) {
      if (!paypal) return;                                   // the card form is already on the page
      say('');
      rendered = true;
      return paypal.Buttons({
        style: { layout: 'vertical', shape: 'rect', height: 48, label: 'pay' },
        onClick: function (data) {
          var id = track('checkout_clicked', { method: data && data.fundingSource || 'paypal' }, { cta: ui.where() });
          F.pixel('InitiateCheckout', { value: CFG.price, currency: 'ILS', content_ids: [CFG.product], content_type: 'product' }, id);
        },
        createOrder: function () {
          return (ui.order ? Promise.resolve(ui.order) : F.ensureOrder(true)).then(function (o) { return api('/api/paypal/create', { order_id: o.order_id, token: o.token }); }).then(function (j) { return j.id; });
        },
        onApprove: function (data, actions) {
          say('מאמתים את התשלום מול פייפאל…');
          var o = ui.order || F.order;
          return api('/api/paypal/capture', { order_id: o.order_id, token: o.token, paypal_order_id: data.orderID }).then(function (r) {
            if (r.paid || r.pending) { flush(true); if (ui.onComplete) ui.onComplete(o); else location.href = F.resumeUrl(o); return; }
            if (r.status === 'APPROVED' && actions && actions.restart) return actions.restart();   // e.g. card declined → choose another
            say('התשלום טרם אושר אצלנו. בדקו את מצב ההזמנה לפני ניסיון תשלום נוסף.', 'err');
          }, function (e) {
            var blocking = blockedMessage(e);
            if (blocking) { say(blocking,'err'); return; }
            report('capture', e);
            // The webhook still captures an approved payment even if this call failed.
            say('לא הצלחנו לאמת כרגע. אם אישרתם בפייפאל, התשלום ייקלט אצלנו גם בלי לעשות דבר. אפשר לבדוק בקישור ההזמנה.', 'err');
            setTimeout(function () { if (ui.onComplete) ui.onComplete(o); else location.href = F.resumeUrl(o); }, 2500);
          });
        },
        onCancel: function () { track('payment_cancelled', { method: 'paypal' }); say('החלון נסגר בלי תשלום. אפשר לנסות שוב.'); },
        onError: function (err) { report('paypal', err); say(blockedMessage(err) || 'לא הצלחנו לוודא את מצב התשלום. אם אישרתם בפייפאל, בדקו את קישור ההזמנה לפני ניסיון נוסף. אפשר לפנות דרך עזרה בהזמנה.', 'err'); }
      }).render(ui.buttons).then(function () { presented(ui.buttons, 'paypal'); });
    }).catch(function (e) {
      if (e && e.closed && noaOrder) return say('ההזמנה כרגע סגורה לתשלום. אפשר לכתוב לי בעמוד של נועה.', 'err');
      if (e && e.closed) return say('ההזמנה עוד לא פתוחה לתשלום. אפשר לדבר עם מיטל או לפנות דרך עזרה בהזמנה.', 'err');
      report(F.byCard ? 'card_load' : 'paypal_load', e);
      if (F.byCard) return say(!F.live && e && e.message === 'paypal_not_configured' ? 'סביבת בדיקה — אין להעביר כסף. מפתחות הבדיקה של SUMIT עדיין לא מחוברים.' : 'לא הצלחנו לטעון את טופס התשלום. אפשר לרענן ולנסות שוב, או לפנות דרך עזרה בהזמנה.', 'err');
      if (!F.live) return say(e && e.message === 'paypal_not_configured' ? 'סביבת בדיקה — אין להעביר כסף. תשלום הבדיקה (PayPal Sandbox) עדיין לא מחובר.' : 'סביבת בדיקה — אין להעביר כסף. לא הצלחנו לטעון את PayPal Sandbox.', 'err');
      say('לא הצלחנו לטעון את אפשרויות התשלום. אפשר לנסות שוב בדפדפן רגיל או לפנות דרך עזרה בהזמנה.', 'err');
    });
  };
  // Bit: we create the order first so the WhatsApp message carries its number for manual verification.
  F.payWithBit = function (where) {
    if (!F.live) return Promise.reject(new Error('bit_disabled_in_test'));
    if (!F.checkoutOpen) return Promise.reject(new Error('checkout_closed_delivery_time'));
    if (!F.bitEnabled || !CFG.wa) return Promise.reject(new Error('bit_not_enabled'));   // never route a test visitor to a real transfer
    return F.ensureOrder(true).then(function (o) {
      var text = 'היי, אני רוצה לשלם בביט על פרסומת ב-1,290 ₪. מספר הזמנה ' + o.order_id;
      var id = track('whatsapp_click', {}, { cta: where || 'bit' }); F.pixel('Contact', {}, id);
      flush(true);
      var inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(navigator.userAgent || '');
      location.href = (inApp ? 'whatsapp://send?phone=' + CFG.wa + '&text=' : 'https://wa.me/' + CFG.wa + '?text=') + encodeURIComponent(text);
      return o;
    }, function (e) { report('bit', e); throw e; });
  };

  /* ── "help with an order": a small form, saved on our server. Works without Meital and without a paid call. ──
     The order is attached only from a verified order page (F.supportOrder, set after the server confirmed it);
     a number typed by hand is sent as text and grants nothing. The draft stays until the server confirms saving. */
  var SUP = 'front_support_draft', supEl = null, supSending = false;
  F.supportOrder = null;
  function supDraft() { return rd(S, SUP) || { email: '', message: '', order_ref: '', client_ref: uuid() }; }
  function supStyle() {
    if (document.getElementById('supCss')) return;
    var st = document.createElement('style'); st.id = 'supCss';
    st.textContent = '.sup{position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.sup__c{background:#201d19;color:#F4EFE6;border-radius:14px;max-width:440px;width:100%;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.5);max-height:92vh;overflow:auto}' +
      '.sup__c h2{font-size:22px;margin:0 0 6px}.sup__c p{font-size:15px;color:rgba(244,239,230,.74);margin:0 0 12px}' +
      '.sup__c label{display:block;font-size:14px;margin:10px 0 4px}.sup__c input,.sup__c textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:10px;border-radius:8px;border:1px solid rgba(244,239,230,.25);background:#141210;color:#F4EFE6}' +
      '.sup__c textarea{min-height:110px;resize:vertical}.sup__b{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}' +
      '.sup__b button{font:inherit;font-size:16px;padding:10px 18px;border-radius:999px;border:0;cursor:pointer}.sup__go{background:#E3C68C;color:#141210;font-weight:700}' +
      '.sup__x{background:transparent;color:#F4EFE6;box-shadow:inset 0 0 0 1.5px rgba(244,239,230,.25)}.sup__m{margin-top:12px;font-size:15px}.sup__m.err{color:#ffb4a8}.sup__m.ok{color:#b9e6b0}';
    document.head.appendChild(st);
  }
  F.openSupport = function (source, kind) {
    var contact = kind === 'contact' || source === 'agent';
    supStyle();
    if (supEl) { supEl.querySelector('#supX').click(); }
    var previousFocus = document.activeElement, previousOverflow = document.body.style.overflow;
    var d = supDraft(), ord = F.supportOrder;
    if ((d.kind || 'support') !== (contact ? 'contact' : 'support')) d = { name: '', phone: '', email: '', message: '', client_ref: uuid() };
    d.kind = contact ? 'contact' : 'support';
    supEl = document.createElement('div'); supEl.className = 'sup'; supEl.id = 'support';
    supEl.setAttribute('data-clarity-mask', 'true');
    supEl.innerHTML = '<form class="sup__c" role="dialog" aria-modal="true" aria-labelledby="supH" novalidate>' +
      (contact ? '<h2 id="supH">נחזור אליכם לגבי הפרסומת</h2><p>השאירו שם וטלפון או אימייל. הפנייה תועבר לצוות FRONT — בלי צורך בהזמנה או בתשלום.</p>' +
        '<label for="supName">שם</label><input id="supName" autocomplete="name" required maxlength="100">' +
        '<label for="supPhone">טלפון</label><input id="supPhone" type="tel" autocomplete="tel" inputmode="tel" dir="ltr" maxlength="30">'
        : '<h2 id="supH">עזרה בהזמנה</h2><p>כתבו מה קרה. התשובה תגיע לאימייל שתכתבו כאן.</p>') +
      '<label for="supEmail">אימייל' + (contact ? ' (לא חובה אם מילאתם טלפון)' : '') + '</label><input id="supEmail" type="email" autocomplete="email" dir="ltr" maxlength="160"' + (contact ? '' : ' required') + '>' +
      '<label for="supMsg">' + (contact ? 'איזה עסק יש לכם ומה תרצו לפרסם? (לא חובה)' : 'מה קרה?') + '</label><textarea id="supMsg"' + (contact ? '' : ' required') + ' maxlength="3000"></textarea>' +
      (ord ? '<p id="supOrd" style="margin-top:10px">ההזמנה ' + esc(ord.order_id) + ' מצורפת לפנייה.</p>'
           : contact ? '' : '<label for="supRef">מספר הזמנה, אם יש</label><input id="supRef" dir="ltr" maxlength="40" placeholder="FR-XXXX-XXXX">') +
      (contact ? '<label style="display:flex;gap:8px;align-items:flex-start"><input id="supConsent" type="checkbox" style="width:20px;flex:0 0 20px;margin-top:2px">אפשר ליצור איתי קשר לגבי הפנייה הזאת.</label>' : '') +
      '<div class="sup__b"><button type="submit" class="sup__go" id="supSend">' + (contact ? 'שליחת בקשה לחזרה' : 'שליחה') + '</button><button type="button" class="sup__x" id="supX">סגירה</button></div>' +
      '<p class="sup__m" id="supMsgOut" role="status" aria-live="polite"></p></form>';
    document.body.appendChild(supEl);
    document.body.style.overflow = 'hidden';
    var current = supEl;
    var $s = function (id) { return current.querySelector('#' + id); };
    $s('supEmail').value = d.email || ''; $s('supMsg').value = d.message || ''; if ($s('supRef')) $s('supRef').value = d.order_ref || '';
    if (contact) { $s('supName').value = d.name || ''; $s('supPhone').value = d.phone || ''; }
    var save = function () { d.email = $s('supEmail').value; d.message = $s('supMsg').value; if ($s('supRef')) d.order_ref = $s('supRef').value;
      if (contact) { d.name = $s('supName').value; d.phone = $s('supPhone').value; } wr(S, SUP, d); };
    supEl.addEventListener('input', save);
    var close = function () { if (supEl === current) { current.remove(); supEl = null; document.body.style.overflow = previousOverflow;
      if (previousFocus && previousFocus.isConnected && previousFocus.focus) previousFocus.focus(); } };
    $s('supX').onclick = close;
    supEl.addEventListener('click', function (e) { if (e.target === supEl) close(); });
    supEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      e.stopPropagation();
      var fields = [].filter.call(current.querySelectorAll('input,textarea,button'), function (x) { return !x.disabled && x.getClientRects().length; });
      var first = fields[0], last = fields[fields.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    var out = $s('supMsgOut'), btn = $s('supSend');
    var say = function (t, cls) { out.className = 'sup__m' + (cls ? ' ' + cls : ''); out.textContent = t; };
    supEl.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (supSending) return;                              // a double click sends once (and the server dedupes by client_ref)
      save(); var x = Object.assign({}, d), email = String(x.email).trim(), phone = String(x.phone || '').replace(/[\s().-]/g, '');
      if (contact && String(x.name || '').trim().length < 2) { say('כתבו את השם שלכם.', 'err'); $s('supName').focus(); return; }
      if (contact && !phone && !email) { say('צריך טלפון או אימייל כדי שנוכל לחזור אליכם.', 'err'); $s('supPhone').focus(); return; }
      if (contact && phone && !/^\+?[0-9]{9,15}$/.test(phone)) { say('בדקו שמספר הטלפון מלא ותקין.', 'err'); $s('supPhone').focus(); return; }
      if ((!contact || email) && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { say('צריך אימייל תקין, כדי שתהיה כתובת לתשובה.', 'err'); $s('supEmail').focus(); return; }
      if (contact && !$s('supConsent').checked) { say('סמנו שאפשר ליצור איתכם קשר לגבי הפנייה.', 'err'); $s('supConsent').focus(); return; }
      if (!contact && String(x.message).trim().length < 5) { say('כתבו כמה מילים על מה שקרה.', 'err'); $s('supMsg').focus(); return; }
      supSending = true; btn.disabled = true; btn.textContent = 'שולחים…'; say('');
      var body = { client_ref: x.client_ref, email: email, message: String(x.message).trim(), source: source || 'home', is_test: qs.get('utm_source') === 'qa' };
      if (contact) Object.assign(body, { kind: 'contact', name: x.name, phone: phone, contact_consent: true });
      if (ord) { body.order_id = ord.order_id; body.token = ord.token; } else if (x.order_ref) body.order_ref = x.order_ref;
      api('/api/support', body, { timeout: 20000 }).then(function (r) {
        if (!r || !r.saved) throw new Error('not_saved');
        wr(S, SUP, null);                                  // saved on the server: only now the draft is cleared
        if (contact) measureCallback(r, body.is_test);
        track('support_requested', { order_attached: !!r.order_attached, source: body.source });
        current.querySelectorAll('input,textarea').forEach(function (el) { el.disabled = true; });
        btn.hidden = true; say((contact ? 'הבקשה נשמרה ונחזור אליכם בפרטים שמסרתם. ' : 'הפנייה התקבלה. ') + 'מספר הפנייה: ' + r.ref + '.', 'ok');
      }).catch(function (err) {
        var m = err && err.message;
        btn.disabled = false; btn.textContent = 'לנסות שוב';
        if (m === 'invalid_email') return say('צריך אימייל תקין, כדי שתהיה כתובת לתשובה.', 'err');
        if (m === 'message_required') return say('כתבו כמה מילים על מה שקרה.', 'err');
        if (m === 'rate_limited') return say('היו כמה שליחות ברצף. מה שכתבתם נשאר כאן; נסו שוב בעוד דקה.', 'err');
        report('support', err);
        say('הפנייה לא נשלחה. מה שכתבתם נשאר כאן; אפשר לנסות שוב.', 'err');
      }).then(function () { supSending = false; });
    });
    setTimeout(function () { if (current.isConnected) (contact ? $s('supName') : $s('supEmail').value ? $s('supMsg') : $s('supEmail')).focus(); }, 0);
    return supEl;
  };
  document.addEventListener('click', function (e) {
    var contact = e.target.closest && e.target.closest('[data-contact]');
    if (contact) { e.preventDefault(); F.openSupport(contact.getAttribute('data-contact') || 'home', 'contact'); return; }
    var b = e.target.closest && e.target.closest('[data-support]'); if (!b) return;
    e.preventDefault(); F.openSupport(b.getAttribute('data-support') || 'home');
  });

  /* ── boot ── */
  applyConsent();
  // The server decides which pixel this environment may load (none in preview unless a separate test pixel is set).
  F.config().then(function (c) { CFG.pixel = (c && c.pixel_id) || ''; applyConsent(); }, function () {});
  if (consent.analytics === 'unset' || consent.ads === 'unset') {
    if (document.body) showBanner(false, true); else document.addEventListener('DOMContentLoaded', function () { showBanner(false, true); });
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-consent-open]'); if (b) { e.preventDefault(); F.openConsent(); } });
  var landing = { };
  if (touchNow) ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'campaign_id', 'adset_id', 'ad_id', 'referrer_host'].forEach(function (k) { if (touchNow[k]) landing[k] = touchNow[k]; });
  landing.has_fbclid = !!(touchNow && touchNow.fbclid);
  landing.viewport = innerWidth + 'x' + innerHeight;
  track('landing_view', landing);
  if (!noaLanding) diagnostic('app_ready');
})();
