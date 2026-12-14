import { showWorkshop } from './workshop.js';
const F = window.FRONT;
const el = id => document.getElementById(id);
const form = el('details');
const status = el('status');
const detailsHint = 'כאן כותבים מה לקדם. בשלב הבא עוברים לתשלום ב־PayPal.';
const params = new URLSearchParams(location.hash.slice(1));
const supplied = params.has('o') || params.has('t');
const waLink = params.get('w');
const test = new URLSearchParams(location.search).get('test') === '1';
let processing = false;
function resumeLocation(credentials) {
  history.replaceState(null, '', F.resumeUrl(credentials));
}
function showOrder(data,own) {
  if (data.product !== 'noa_590' || Number(data.amount) !== 590 || data.currency !== 'ILS') throw Error('wrong_offer');
  form.elements.direction.readOnly=!!data.approved_script;
  el('approved-script').hidden=!data.approved_script;
  el('approved-script-text').textContent=data.approved_script?data.brief.liked_direction:'';
  const locked = data.paid || data.refunded || data.status === 'pending';
  el('after').hidden = !locked;
  el('pay').hidden = true;
  form.hidden = locked;
  if (locked) {
    el('heading').textContent = data.refunded ? 'ההזמנה הוחזרה' : data.paid ? 'התשלום התקבל' : 'ממתינים לאישור PayPal';
    status.textContent = data.refunded ? 'ההחזר נרשם להזמנה שלך.' : data.paid ?
      (data.approved_script ? 'התסריט שאישרת עבר להפקה.' : data.brief_done ? 'הפרטים אצלי. אשלח לך את התסריט לאישור.' : 'התשלום התקבל. אפשר לפתח איתי רעיונות או לאשר את הכיוון שכבר בחרת.') :
      'אחרי שיגיע אישור התשלום אפשר יהיה להתקדם. אין צורך לשלם שוב.';
    if (data.paid && !data.refunded && !data.approved_script) showWorkshop(own,data);
    el('order-ref').textContent = 'מספר ההזמנה שלך: ' + data.order_id;
    el('another').hidden = !data.paid && !data.refunded;
    return;
  }
  const c = data.contact || {}, b = data.brief || {};
  for (const [k,v] of Object.entries({name:c.name, phone:c.phone, email:c.email, business:b.business_name, direction:b.promote?.slice(0,900)})) {
    if (v) form.elements[k].value = v;
  }
  status.textContent = detailsHint;
}
async function load() {
  if (test) { status.textContent = 'זו תצוגת בדיקה. התשלום חסום כאן.'; return; }
  try {
    const c = await F.config();
    if (c.product !== 'noa_590' || Number(c.amount)!==590 || c.currency !== 'ILS') throw Error('closed');
    el('delivery').textContent = 'זמן המסירה: ' + c.delivery_time + '. עיכוב בחומרים או באישור התסריט דוחה את המסירה בהתאם. מדיה והפצה בנפרד.';
    if (waLink) {
      const r = await F.api('/api/whatsapp/checkout',{token:waLink,product:'noa_590'});
      if (r.test_mode && !r.order) { status.textContent='זה קישור של שיחת בדיקה. התשלום חסום כאן.'; return; }
      const own = {order_id:r.order_id,token:r.token};
      showOrder(r.order,own);
      F.saveOrder(own); resumeLocation(own); return;
    }
    let credentials = F.order;
    if (supplied) credentials = {order_id:params.get('o'),token:params.get('t')};
    if (credentials) {
      let data;
      try { data = (await F.api('/api/order?order_id='+encodeURIComponent(credentials.order_id), null, {token:credentials.token})).order; }
      catch(e) { if (e.status !== 404 || supplied) throw e; F.saveOrder(null); }
      if (data) { showOrder(data,credentials); F.saveOrder(credentials); return; }
    }
    if (!c.checkout_open) throw Error('closed');
    try {
      const last = JSON.parse(sessionStorage.getItem('front-noa-speaker-v2'))?.turns?.filter(t => t.kind === 'opening').at(-1);
      if (last) form.elements.direction.value = last.reply.slice(0,900);
    } catch {}
    status.textContent = detailsHint;
    form.hidden = false;
  } catch(e) {
    F.diagnostic?.('order_error');
    form.hidden = true;
    status.textContent = (supplied || waLink) ? 'הקישור להזמנה לא זמין. אפשר לפתוח שוב את הקישור מהאישור במייל או לכתוב לי.' : 'כרגע אי אפשר לפתוח את ההזמנה. אפשר לרענן או לכתוב לי.';
  }
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (processing || test) return;
  F.diagnostic?.('order_submit');
  processing = true;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const own = await F.ensureOrder(false);
    const fields = Object.fromEntries(new FormData(form));
    await F.api('/api/noa/prepare',{...own,...fields,accepted:form.elements.accepted.checked});
    resumeLocation(own);
    // This payment must stay bound to the order whose details the customer just approved.
    F.diagnostic?.('order_ready');
    form.hidden = true; el('pay').hidden = false;
    el('purchase-direction').textContent = fields.business + ' · ' + fields.direction;
    status.textContent = 'הפרטים נשמרו. האישור הסופי לתשלום ניתן בחלון PayPal.';
    F.renderCheckout({buttons:el('ppButtons'),msg:el('payMsg'),where:()=>'noa_checkout',order:own,
      onComplete:() => location.reload()});
    el('paytitle').scrollIntoView({block:'nearest'});
  } catch(e) {
    F.diagnostic?.('order_error');
    status.textContent = e.status === 400 ? 'צריך שם, טלפון תקין, מייל וכיוון לסרטון. כדאי לבדוק את הפרטים.' : 'שמירת ההזמנה לא הושלמה. הפרטים נשארו כאן ואפשר לנסות שוב.';
  } finally { processing = false; button.disabled = false; }
});
el('edit').onclick = () => { el('pay').hidden=true; form.hidden=false; status.textContent = detailsHint; form.elements.business.focus(); };
el('refresh').onclick = () => location.reload();
el('another').onclick = () => { F.saveOrder(null); location.assign('/noa-order'); };
load();

