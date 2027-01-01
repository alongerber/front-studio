/* FRONT · the home page together with front.js: measurement, the forms that other pages link to, an open order. */
(function () {
  'use strict';
  var F = window.FRONT; if (!F || !F.observeSections) return;
  F.observeSections();
  document.querySelectorAll('video[data-video]').forEach(function (v) { F.observeVideo(v, v.getAttribute('data-video')); });
  var help = new URLSearchParams(location.search).get('help');
  if (help === 'terms' || help === 'accessibility') F.openSupport(help);
  if (help === 'contact') F.openSupport('home', 'contact');
  /* someone who already paid in this browser and has not sent the details yet */
  if (F.order) F.orderStatus().then(function (o) {
    if (!o || !o.paid || o.brief_done) return;
    var d = document.createElement('div'); d.className = 'order';
    d.innerHTML = '<span>יש לכם הזמנה פתוחה.</span><a href="' + F.esc(F.resumeUrl()) + '">להמשיך באפיון</a>';
    document.body.appendChild(d);
  }).catch(function () {});
})();
