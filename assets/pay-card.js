/* FRONT · card payment inside our own page, cleared by SUMIT.
   The card fields have no `name`, sit in a form that is never submitted, and are read only to hand them to SUMIT's own
   script (payments.js), which sends them straight to SUMIT and gives back a one-time token. Only that token goes to our
   server. The fields are cleared as soon as a token exists, and nothing typed here is stored, tracked or reported. */
(function () {
  'use strict';
  var F = window.FRONT, ready = null;
  var JQ = '/assets/vendor/jquery-3.7.1.min.js', SUMIT = 'https://app.sumit.co.il/scripts/payments.js';

  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); no(new Error('card_script_failed')); }; document.head.appendChild(s); }); }
  function load() {
    if (!ready) {
      ready = (window.jQuery ? Promise.resolve() : script(JQ)).then(function () { return script(SUMIT); }).then(function () {
        if (!window.OfficeGuy || !OfficeGuy.Payments || !OfficeGuy.Payments.CreateToken) throw new Error('card_script_failed');
      });
      ready.catch(function () { ready = null; });
    }
    return ready;
  }

  /* ── checks before anything is sent ── */
  var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
  function luhn(n) { for (var sum = 0, i = 0; i < n.length; i++) { var d = +n[n.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9; } sum += d; } return sum % 10 === 0; }
  // Isracard's own numbers have 8 or 9 digits and another check digit, so they are passed on as typed.
  function numberOk(n) { return n.length === 8 || n.length === 9 || (n.length >= 13 && n.length <= 19 && luhn(n)); }
  function idOk(v) { if (v.length < 5 || v.length > 9) return false; v = ('00000000' + v).slice(-9); for (var s = 0, i = 0; i < 9; i++) { var d = +v[i] * (i % 2 + 1); s += d > 9 ? d - 9 : d; } return s % 10 === 0 && +v > 0; }
  function expiry(v, now) {
    var d = digits(v), m = +d.slice(0, 2), y = d.length === 4 ? 2000 + +d.slice(2) : d.length === 6 ? +d.slice(2) : 0;
    if (m < 1 || m > 12 || !y) return null;
    now = now || new Date();
    return y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth() + 1) || y > now.getFullYear() + 20 ? null : { month: m, year: y };
  }
  F.cardChecks = { number: numberOk, id: idOk, expiry: expiry };

  var LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var PAGE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg>';
  var field = function (label, attrs, key) { return '<label>' + label + '<input id="fc-' + key + '" data-key="' + key + '" aria-describedby="fc-bad-' + key + '" ' + attrs + '><span class="fc-bad" id="fc-bad-' + key + '"></span></label>'; };

  // ui: what renderCheckout got, and: price (text), look, brand, buyer (ask for a name and an address),
  // accepted (the page before this step already took the customer's tick on the terms; without it the tick is asked here), test (nothing leaves the page),
  // order() → {order_id, token}, say(text, cls), done(order), track(name, props), clicked()
  F.renderCard = function (ui, c) {
    var box = document.createElement('div');
    box.className = 'fc'; box.setAttribute('data-look', ui.look); box.setAttribute('data-clarity-mask', 'true');
    box.innerHTML =
      '<div class="fc-scene" aria-hidden="true"><div class="fc-card">' +
        '<div class="fc-side"><span class="fc-brand" dir="ltr">' + ui.brand + '<i>.</i></span><bdi class="fc-sum" dir="rtl">' + F.esc(ui.price) + '</bdi><span class="fc-chip"></span>' +
          '<div class="fc-number"><span>••••</span><span>••••</span><span>••••</span><span>••••</span></div>' +
          '<div class="fc-foot"><bdi class="fc-who"></bdi><bdi class="fc-until">MM/YY</bdi></div></div>' +
        '<div class="fc-side fc-back"><span class="fc-stripe"></span><span class="fc-sign">•••</span></div>' +
      '</div></div>' +
      '<form class="fc-form" data-og="form" novalidate autocomplete="on">' +
        (ui.buyer ? field('שם לחשבונית', 'autocomplete="name" maxlength="80"', 'name') + field('אימייל לקבלת החשבונית', 'type="email" dir="ltr" autocomplete="email" maxlength="120"', 'email') : '') +
        field('מספר כרטיס', 'inputmode="numeric" dir="ltr" autocomplete="cc-number" maxlength="23" placeholder="0000 0000 0000 0000"', 'number') +
        '<div class="fc-pair">' +
          field('תוקף', 'inputmode="numeric" dir="ltr" autocomplete="cc-exp" maxlength="7" placeholder="MM/YY"', 'exp') +
          field('3 ספרות בגב הכרטיס', 'data-og="cvv" inputmode="numeric" dir="ltr" autocomplete="cc-csc" maxlength="4" placeholder="000"', 'cvv') +
        '</div>' +
        field('תעודת זהות של בעל הכרטיס', 'data-og="citizenid" inputmode="numeric" dir="ltr" autocomplete="off" maxlength="9"', 'id') +
        '<input type="hidden" data-og="cardnumber"><input type="hidden" data-og="expirationmonth"><input type="hidden" data-og="expirationyear">' +
        (ui.accepted ? '' : '<label class="fc-tick"><input id="fc-terms" data-key="terms" type="checkbox" aria-describedby="fc-bad-terms"><span>קראתי ואישרתי את <a href="/terms" target="_blank" rel="noopener">התקנון ותנאי ההזמנה</a>.</span></label><span class="fc-bad" id="fc-bad-terms"></span>') +
        '<p class="fc-say og-errors" role="alert"></p>' +
        '<button class="fc-go" type="submit">לשלם ' + F.esc(ui.price) + '</button>' +
        '<ul class="fc-notes"><li>' + LOCK + '<span>פרטי הכרטיס עוברים ישירות לחברת הסליקה SUMIT. הם לא עוברים דרכנו ולא נשמרים אצלנו.</span></li>' +
        '<li>' + PAGE + '<span>המחיר כולל מע״מ. חשבונית מס/קבלה נשלחת לאימייל אחרי התשלום.</span></li></ul>' +
        '<p class="fc-links"><a href="/about" target="_blank" rel="noopener">אודות פרונט</a><a href="/contact" target="_blank" rel="noopener">צור קשר</a></p>' +
      '</form>';
    ui.buttons.replaceChildren(box);
    var form = box.querySelector('form'), go = box.querySelector('.fc-go'), says = box.querySelector('.fc-say'), card = box.querySelector('.fc-card'), busy = false;
    var at = function (k) { return form.querySelector('[data-key="' + k + '"]'); };
    var val = function (k) { var e = at(k); return e ? e.value.trim() : ''; };
    var groups = box.querySelectorAll('.fc-number span');
    box.querySelector('.fc-who').textContent = ui.holder || '';

    function paint() {
      var n = digits(val('number'));
      groups.forEach(function (g, i) { var part = n.slice(i * 4, i * 4 + 4); g.textContent = (part + '••••').slice(0, 4); g.classList.toggle('on', !!part); });
      box.querySelector('.fc-until').textContent = val('exp') || 'MM/YY';
      box.querySelector('.fc-sign').textContent = (digits(val('cvv')) + '•••').slice(0, Math.max(3, digits(val('cvv')).length));
      if (ui.buyer) box.querySelector('.fc-who').textContent = val('name');
      card.style.setProperty('--fc-shine', (-34 + Math.min(n.length, 16) * 4.2) + '%');
    }
    // Keeps the caret where the customer is typing while spaces and the slash come and go around it.
    function dress(e, text) {
      var before = digits(e.value.slice(0, e.selectionStart)).length;
      if (text === e.value) return;
      e.value = text;
      for (var i = 0, seen = 0; i < text.length && seen < before; i++) if (/\d/.test(text[i])) seen++;
      if (seen === before && text[i] === '/') i++;
      try { e.setSelectionRange(i, i); } catch (x) {}
    }
    var lastExp = '';
    form.addEventListener('input', function (ev) {
      var k = ev.target.getAttribute('data-key');
      if (k === 'number') dress(ev.target, digits(ev.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '));
      if (k === 'exp') {
        var d = digits(ev.target.value).slice(0, 6), deleting = ev.target.value.length < lastExp.length;
        if (d.length === 1 && +d > 1) d = '0' + d;
        dress(ev.target, d.length > 2 || (d.length === 2 && !deleting) ? d.slice(0, 2) + '/' + d.slice(2) : d);
        lastExp = ev.target.value;
      }
      if (k === 'cvv' || k === 'id') { var plain = digits(ev.target.value); if (plain !== ev.target.value) ev.target.value = plain; }
      if (ev.target.getAttribute('aria-invalid')) mark(k, '');
      says.textContent = ''; paint();
    });
    form.addEventListener('focusin', function (ev) { card.classList.toggle('turned', ev.target.getAttribute('data-key') === 'cvv'); });
    form.addEventListener('focusout', function (ev) { if (ev.target.getAttribute('data-key') === 'cvv') card.classList.remove('turned'); });

    function mark(k, text) { var e = at(k); if (!e) return; if (text) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); form.querySelector('#fc-bad-' + k).textContent = text; }
    function check() {
      var wrong = [];
      var need = function (k, ok, text) { mark(k, ok ? '' : text); if (!ok) wrong.push(k); };
      if (ui.buyer) { need('name', val('name').length > 1, 'על איזה שם להוציא את החשבונית?'); need('email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email')), 'לאן לשלוח את החשבונית?'); }
      need('number', numberOk(digits(val('number'))), 'מספר הכרטיס לא שלם או לא נכון.');
      need('exp', !!expiry(val('exp')), 'התוקף לא נכון או שעבר.');
      need('cvv', /^\d{3,4}$/.test(val('cvv')), 'חסרות הספרות שבגב הכרטיס.');
      need('id', idOk(val('id')), 'מספר תעודת הזהות לא נכון.');
      if (!ui.accepted) need('terms', at('terms').checked, 'כדי לשלם צריך לסמן שקראתם ואישרתם את התקנון.');
      if (wrong.length) at(wrong[0]).focus();
      return !wrong.length;
    }
    function work(on, text) { busy = on; go.disabled = on; if (on) go.setAttribute('data-busy', ''); else go.removeAttribute('data-busy'); go.textContent = on ? text : 'לשלם ' + ui.price; }
    function forget() { ['number', 'exp', 'cvv', 'id'].forEach(function (k) { at(k).value = ''; }); form.querySelectorAll('input[type=hidden]').forEach(function (e) { e.value = ''; }); lastExp = ''; paint(); }

    // The card goes from this page to SUMIT and comes back as a token. SUMIT's script reports no network failure, so there is a clock.
    function token() {
      return load().then(function () { return new Promise(function (ok, no) {
        var until = expiry(val('exp')), $ = window.jQuery;
        form.querySelector('[data-og=cardnumber]').value = digits(val('number'));           // as SUMIT takes it: digits only
        form.querySelector('[data-og=expirationmonth]').value = until.month; form.querySelector('[data-og=expirationyear]').value = until.year;
        // A token of an earlier try is spent, and a try cut off by the network leaves its mark on the form.
        $(form).find('[name=og-token]').remove(); $(form).data('og-ignoreevents', '0');
        var clock = setTimeout(function () { no(new Error('card_no_answer')); }, 25000);
        OfficeGuy.Payments.CreateToken({ CompanyID: c.sumit.company_id, APIPublicKey: c.sumit.public_key, Environment: 'api', FormSelector: '.fc-form', ErrorsClass: '.og-errors', ResponseLanguage: 'he',
          ResponseCallback: function (r) {
            clearTimeout(clock); $(form).find('[name=og-token]').remove();
            var t = r && r.Status === 0 && r.Data && r.Data.SingleUseToken;
            if (t) return ok(t);
            var e = new Error('card_refused'); e.text = r && r.UserErrorMessage; no(e);
          } });
      }); });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (busy || !check()) return;
      says.textContent = '';
      if (ui.test) { says.textContent = 'זו תצוגת בדיקה. שום דבר לא נשלח ולא חויב.'; return; }
      ui.clicked();
      var buyer = ui.buyer ? { name: val('name'), email: val('email') } : null, own = null, sent = false;
      work(true, 'בודקים את הכרטיס');
      ui.order().then(function (o) { own = o; return token(); }).then(function (t) {
        forget(); work(true, 'מבצעים את התשלום');
        sent = true;
        return F.api('/api/sumit/charge', { order_id: own.order_id, token: own.token, card_token: t, buyer: buyer, accepted: true }, { timeout: 65000 });
      }).then(function (r) {
        if (r.paid || r.pending) return ui.done(own);
        work(false);
        says.textContent = r.last ? 'הכרטיס לא אושר כמה פעמים. לא חויבתם. אפשר לכתוב לנו ונסדר את זה יחד.' : r.declined ? 'הכרטיס לא אושר ולא חויבתם. אפשר לנסות שוב או כרטיס אחר.' : 'התשלום לא בוצע. אפשר לנסות שוב.';
        at('number').focus();
      }).catch(function (e) {
        // Once the token was sent nobody here knows the end: the order page asks the server, and no second press is offered.
        if (sent && (!e.status || e.status >= 500 || e.message === 'already_paid')) return ui.done(own);
        work(false);
        F.report('card', new Error(e.message));
        says.textContent = ui.blocked(e) || (e.message === 'card_refused' ? (e.text || 'חברת הסליקה לא קיבלה את פרטי הכרטיס. בדקו אותם ונסו שוב.') :
          e.message === 'too_many_tries' ? 'הכרטיס לא אושר כמה פעמים. לא חויבתם. אפשר לכתוב לנו ונסדר את זה יחד.' :
          e.message === 'rate_limited' ? 'יותר מדי ניסיונות ברצף. חכו דקה ונסו שוב. לא חויבתם.' :
          e.message === 'card_no_answer' || e.message === 'card_script_failed' ? 'חברת הסליקה לא עונה כרגע. לא חויבתם. בדקו את החיבור ונסו שוב.' : 'התשלום לא נפתח. לא חויבתם. אפשר לנסות שוב.');
      });
    });
    paint();
    if (!ui.test) load().catch(function () {});          // ready before the button is pressed; a failure is told only then
    return box;
  };
})();
