// Three films with Noa: the payment page of one film, with the sum of three. The same page takes the rest of the price
// from whoever already paid for one. Every sum shown here comes from the server.
const F = window.FRONT;
const el = id => document.getElementById(id);
const form = el('details'), cta = el('pay-now'), root = document.documentElement;
const params = new URLSearchParams(location.hash.slice(1));
const linked = params.has('o') ? {order_id:params.get('o'), token:params.get('t')} : null;
const refused = {
  already_completed:'ההשלמה לשלושה סרטונים כבר שולמה. אין צורך לשלם שוב.',
  first_order_unavailable:'אי אפשר להשלים את ההזמנה הזאת בעמוד הזה. אפשר לכתוב לי ונסדר את זה.',
  first_order_changed:'ההזמנה הראשונה השתנתה. אפשר לכתוב לי ונסדר את זה.',
  noa_paused:'התשלום כרגע בהשהיה. אפשר לכתוב לי כדי להמשיך.'
};
// ?test=1 shows the page with payment shut, as on the page of one film; #view=rest shows the rest after a first film.
const test = new URLSearchParams(location.search).get('test') === '1';
let first = null, own = null, ready = false, tapped = false, busy = false;
const ref = crypto.randomUUID?.();
const shekels = amount => Number(amount).toLocaleString('en-US') + '\u00a0₪';

function say(text) { el('status').textContent = text; root.classList.toggle('pay-says', !!text); }
function sum(amount, rest) {
  const words = shekels(amount);
  document.querySelectorAll('[data-sum]').forEach(node => { node.textContent = words; });
  cta.textContent = 'לשלם ' + words;
  form.querySelector('button').textContent = 'המשך לתשלום · ' + words;
  const parts = rest ? ['הסרטון הראשון כבר שלך.', words + ', ויש לך שלושה.'] : ['שלושה סרטונים.', words + ', ואני מתחילה הפקה.'];
  el('sub').replaceChildren(...parts.flatMap(part => [Object.assign(document.createElement('span'), {textContent:part}), ' ']));
  if (rest) el('what').textContent = 'שני סרטונים נוספים, שמשלימים לשלושה';
}
function fill(contact, business) {
  for (const [name, value] of Object.entries({...contact, business})) if (value && form.elements[name]) form.elements[name].value = value;
}
function stop(message) {
  root.classList.add('pay-off');
  cta.hidden = true; form.hidden = true; el('slip').hidden = true; el('return-to-noa').hidden = false;
  say(message);
}
function toOpenStep() {
  const paying = !el('pay').hidden;
  (paying ? el('pay') : form).scrollIntoView({block:'start'});
  if (!paying) [...form.elements].find(field => field.willValidate && !field.checkValidity())?.focus({preventScroll:true});
}
function open() {
  form.hidden = false; el('slip').hidden = false;
  say(''); ready = true;
  if (tapped) toOpenStep();
}
function showOrder(order) {
  if (order.product !== 'noa_three' || order.currency !== 'ILS' || !(Number(order.amount) > 0)) throw Error('wrong_offer');
  sum(order.amount, order.completes);
  if (!order.paid && !order.refunded && order.status !== 'pending') { fill(order.contact, order.business); open(); return; }
  root.classList.remove('pay', 'pay-says');
  document.querySelector('meta[name=theme-color]').content = '#261d1b';
  form.hidden = el('pay').hidden = el('slip').hidden = true;
  el('after').hidden = false;
  el('heading').textContent = order.refunded ? 'ההזמנה הוחזרה' : order.paid ? 'התשלום התקבל' : F.byCard ? 'ממתינים לאישור התשלום' : 'ממתינים לאישור PayPal';
  el('status').textContent = order.refunded ? 'ההחזר נרשם להזמנה שלך.' : order.paid ? 'התשלום אומת. ממשיכים בוואטסאפ עם התסריטים, וכל סרטון יוצא להפקה אחרי שאישרת את התסריט שלו.' :
    'אחרי שיגיע אישור התשלום אפשר יהיה להתקדם. אין צורך לשלם שוב.';
  el('order-ref').textContent = 'מספר ההזמנה שלך: ' + order.order_id;
  el('go-on').href = 'https://wa.me/972559501280?text=' + encodeURIComponent('אשמח לדבר עם הסטודיו לגבי הזמנה ' + order.order_id);
  el('go-on').parentElement.hidden = !order.paid;
  el('another').hidden = !order.paid && !order.refunded;
}
const read = credentials => F.api('/api/noa/three?order_id=' + encodeURIComponent(credentials.order_id), null, {token:credentials.token});
// The test view with #pay=card: the card form as a customer meets it, with nothing behind it. Nothing typed there leaves the page.
function cardSample(amount) {
  form.hidden = true; el('pay').hidden = false;
  el('purchase-direction').textContent = 'עסק לדוגמה · ' + el('what').textContent;
  el('pay-note').textContent = 'הפרטים נשמרו. נשאר רק התשלום.';
  F.showCard({buttons:el('ppButtons'), order:{order_id:'sample'}, amount, holder:'ישראל ישראלי', accepted:true, test:true}, {}, () => '');
}
async function load() {
  try {
    const c = await F.config();
    F.payWords(c);
    if (c.product !== 'noa_three' || c.currency !== 'ILS') throw Error('closed');
    el('delivery').textContent = [c.delivery_time, 'כלול סבב תיקונים אחד לכל סרטון. מדיה והפצה בנפרד.'].filter(Boolean).join(' ');
    if (test) {
      const rest = params.get('view') === 'rest';
      sum(rest ? Number(c.amount) - 590 : c.amount, rest);
      cta.disabled = true; form.hidden = false; el('slip').hidden = false; form.querySelector('button').disabled = true;
      if (params.get('pay') === 'card') cardSample(rest ? Number(c.amount) - 590 : c.amount);
      say('זו תצוגת בדיקה. התשלום חסום כאן.'); return;
    }
    let known = F.order, saved = null;
    if (linked) {
      const opened = await read(linked);
      if (opened.order) { own = linked; F.saveOrder(own); showOrder(opened.order); return; }
      first = {...linked, ...opened.rest};
    }
    // An order this browser already began is continued only when it is for the same thing as this link.
    if (known) {
      try { saved = (await read(known)).order; } catch (e) { if (e.status !== 404) throw e; F.saveOrder(null); }
      if (saved && !saved.refunded && (saved.completes || null) === (first ? first.completes : null)) { own = known; showOrder(saved); return; }
    }
    sum(first ? first.amount : c.amount, first);
    if (first) fill(first.contact, first.business);
    open();
  } catch (e) {
    stop(refused[e.message] || (linked ? 'הקישור לא זמין. אפשר לכתוב לי ולבקש קישור חדש.' : 'אפשר לרענן או לכתוב לי לפתיחת ההזמנה.'));
  }
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || test) return;
  busy = true;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const fields = Object.fromEntries(new FormData(form));
    const saved = await F.api('/api/noa/three', {...fields, accepted:form.elements.accepted.checked,
      ...(own ? {order:{order_id:own.order_id, token:own.token}} : {client_ref:ref, ...(first ? {first:{order_id:first.order_id, token:first.token}} : {})})});
    own = {order_id:saved.order_id, token:saved.token};
    F.saveOrder(own);
    history.replaceState(null, '', F.resumeUrl(own));
    sum(saved.amount, first);
    form.hidden = true; el('pay').hidden = false; el('form-msg').textContent = '';
    el('purchase-direction').textContent = fields.business + ' · ' + el('what').textContent;
    el('pay-note').textContent = F.byCard ? 'הפרטים נשמרו. נשאר רק התשלום.' : 'הפרטים נשמרו. האישור הסופי לתשלום ניתן בחלון PayPal.';
    F.renderCheckout({buttons:el('ppButtons'), msg:el('payMsg'), where:() => 'noa_three', order:own, amount:saved.amount, holder:fields.name, accepted:true, onComplete:() => location.reload()});
    el('paytitle').scrollIntoView({block:'nearest'});
  } catch (e) {
    if (refused[e.message]) { stop(refused[e.message]); el('status').scrollIntoView({block:'center'}); }
    else el('form-msg').textContent = e.status === 400 ? 'יש לבדוק את פרטי ההזמנה שמופיעים כאן.' : 'הפרטים נשארו כאן ואפשר לנסות לשמור שוב.';
  } finally { busy = false; button.disabled = false; }
});
el('edit').onclick = () => { el('pay').hidden = true; form.hidden = false; form.elements.business.focus(); };
cta.onclick = () => { if (ready) toOpenStep(); else tapped = true; };
el('refresh').onclick = () => location.reload();
el('another').onclick = () => { F.saveOrder(null); location.assign('/noa-3'); };
load();
