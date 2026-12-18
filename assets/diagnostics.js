/* Coarse operational counts only, independent from consent-based analytics.
   No identifiers, cookies, URL/referrer, text, IP or raw UA in the payload. One signal per load stage; each WhatsApp activation counts.
   A blocked request may be lost. Counts are not unique people or a linked conversion funnel. */
(function () {
  'use strict';
  var F = window.FRONT = window.FRONT || {}, sent = {}, ready = false;
  var allowed = ['page_shell', 'app_ready', 'page_visible', 'whatsapp_click', 'agent_requested', 'agent_ui_ready', 'agent_load_failed', 'agent_config_failed', 'agent_render_timeout'];
  var behavioral = ['sample_seen', 'sample_play', 'sample_complete', 'main_play', 'chat_focus', 'opening_click', 'order_view', 'measured_visit',
    'funnel_visible', 'offer_seen', 'sample_click', 'sample_3s', 'sample_slow', 'main_slow', 'sample_error', 'main_click', 'main_3s', 'main_complete', 'main_error', 'order_click', 'order_submit', 'order_ready', 'order_error', 'wa_seen', 'samples_section_seen', 'package_section_seen', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_90', 'sample_25', 'sample_50', 'sample_75', 'main_25', 'main_50', 'main_75'];
  allowed = allowed.concat(behavioral);
  var params = new URLSearchParams(location.search);
  var noa = document.body && document.body.dataset.offer === 'noa';
  var orderPage = document.body && document.body.dataset.offer === 'noa-order';
  var qa = params.get('utm_source') === 'qa' || ((noa || orderPage) && params.get('test') === '1');
  // Only fixed campaign labels leave the browser, never a click ID or arbitrary URL value.
  var campaigns = ['front_perfume_20261129', 'front_perfume_website_20261130'];
  var tag = params.get('utm_campaign');
  var siteChannel = 'site_direct';
  if (tag === 'front_noa_website' || location.pathname === '/n/noa') siteChannel = 'site_ad';
  else if (tag || params.has('utm_source') || params.has('fbclid') || params.has('utm_medium') ||
      (document.referrer && new URL(document.referrer).origin !== location.origin)) siteChannel = 'site_other';
  if (orderPage) {
    var via = params.get('via');
    siteChannel = ['site_ad','site_ad_a','site_ad_b'].includes(via) ? 'site_ad' : ['site_other','site_direct'].includes(via) ? via : 'site_other';
  }
  if (noa) F.noaChannel = siteChannel;
  var campaign = (noa || orderPage) ? 'noa_' + siteChannel : campaigns.indexOf(tag) >= 0 ? tag : 'other';
  var ua = navigator.userAgent || '';
  var context = /instagram/i.test(ua) ? 'instagram' : /fban|fbav/i.test(ua) ? 'facebook' : /mobi|iphone|android/i.test(ua) ? 'mobile' : 'desktop';
  F.diagnostic = function (event) {
    if (behavioral.includes(event) && !noa && !orderPage) return;
    if (event === 'measured_visit' && F.consent?.().analytics !== 'granted') return;
    if (allowed.indexOf(event) < 0 || (event !== 'whatsapp_click' && sent[event])) return;
    if (event !== 'whatsapp_click') sent[event] = true;
    try {
      fetch('/api/diagnostics', { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: event, ...(event === 'measured_visit' ? { analytics: true } : {}), context: context, qa: qa, campaign: campaign, ...((noa || orderPage) && siteChannel === 'site_ad' && /^\d{5,22}$/.test(params.get('ad_id') || '') ? { ad:params.get('ad_id') } : {}) }) }).catch(function () {});
    } catch (e) {}
    if (noa && !qa && window.clarity && F.consent?.().analytics !== 'denied' && behavioral.includes(event)) {
      try { window.clarity('event', 'noa_' + event); } catch (e) {}
    }
    if (event === 'app_ready') { ready = true; visible(); }
  };
  function visible() {
    if (ready && document.visibilityState === 'visible') requestAnimationFrame(function () {
      if (document.visibilityState === 'visible') {
        F.diagnostic('page_visible');
        if (noa) F.diagnostic('funnel_visible');
      }
    });
  }
  document.addEventListener('visibilitychange', visible);
  // Native HTTPS links navigate immediately, including without front.js or a consent choice.
  // This does not wait for analytics, intercept navigation or try to force a custom URL scheme.
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[data-wa]');
    if (link && link.hasAttribute('href') && link.getAttribute('aria-disabled') !== 'true') {
      F.diagnostic('whatsapp_click');
      if (['noa_hero','noa_offer','noa_sample','noa_demo','noa_footer'].includes(link.dataset?.cta)) F.diagnostic('opening_click');
    }
  }, true);
  if (orderPage) {
    function orderVisible() { if (document.visibilityState === 'visible') F.diagnostic('order_view'); }
    document.addEventListener('visibilitychange', orderVisible);
    document.addEventListener('front:consent', orderVisible);
    orderVisible();
    return;
  }
  if (noa) {
    function measuredVisit() { if (document.visibilityState === 'visible') F.diagnostic('measured_visit'); }
    document.addEventListener('visibilitychange', measuredVisit);
    document.addEventListener('front:consent', measuredVisit);
    document.addEventListener('DOMContentLoaded', measuredVisit);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { F.diagnostic('page_shell'); }, { once: true });
  else F.diagnostic('page_shell');
})();

