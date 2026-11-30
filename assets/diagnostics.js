/* Coarse operational counts only, independent from consent-based analytics.
   No identifiers, cookies, URL/referrer, text, IP or raw UA in the payload. One signal per stage per page load.
   A blocked request may be lost. Counts are not unique people or a linked conversion funnel. */
(function () {
  'use strict';
  var F = window.FRONT = window.FRONT || {}, sent = {}, ready = false;
  var allowed = ['page_shell', 'app_ready', 'page_visible', 'agent_requested', 'agent_ui_ready', 'agent_load_failed', 'agent_config_failed', 'agent_render_timeout'];
  var params = new URLSearchParams(location.search);
  var qa = params.get('utm_source') === 'qa';
  // Only fixed campaign labels leave the browser, never a click ID or arbitrary URL value.
  var campaigns = ['front_perfume_20261129', 'front_perfume_website_20261130'];
  var tag = params.get('utm_campaign');
  var campaign = campaigns.indexOf(tag) >= 0 ? tag : 'other';
  var ua = navigator.userAgent || '';
  var context = /instagram/i.test(ua) ? 'instagram' : /fban|fbav/i.test(ua) ? 'facebook' : /mobi|iphone|android/i.test(ua) ? 'mobile' : 'desktop';
  F.diagnostic = function (event) {
    if (allowed.indexOf(event) < 0 || sent[event]) return;
    sent[event] = true;
    try {
      fetch('/api/diagnostics', { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: event, context: context, qa: qa, campaign: campaign }) }).catch(function () {});
    } catch (e) {}
    if (event === 'app_ready') { ready = true; visible(); }
  };
  function visible() {
    if (ready && document.visibilityState === 'visible') requestAnimationFrame(function () {
      if (document.visibilityState === 'visible') F.diagnostic('page_visible');
    });
  }
  document.addEventListener('visibilitychange', visible);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { F.diagnostic('page_shell'); }, { once: true });
  else F.diagnostic('page_shell');
})();
