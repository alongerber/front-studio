import { showProduction } from './portal.js';
import { showWorkshop } from './workshop.js';
const F = window.FRONT;
const el = id => document.getElementById(id);
const form = el('details');
const status = el('status');
const detailsHint = 'ממלאים פרטים לאישור ההזמנה, ואז משלמים ב־PayPal.';
const newerDraft = 'בוואטסאפ מחכה טיוטה עדכנית. אפשר לאשר אותה שם ולקבל קישור חדש.';
const params = new URLSearchParams(location.hash.slice(1));
const supplied = params.has('o') || params.has('t');
const waLink = params.get('w');
const test = new URLSearchParams(location.search).get('test') === '1';
let processing = false;
function resumeLocation(credentials) {
  history.replaceState(null, '', F.resumeUrl(credentials));
}
function goToWhatsApp() {
  form.hidden = true;
  status.textContent = 'מתחילים בוואטסאפ. רק אחרי אישור התסריט נפתח קישור אישי לתשלום.';
  el('return-to-noa').hidden = false;
}
function showOrder(data,own) {
  if (data.product !== 'noa_590' || Number(data.amount) !== 590 || data.currency !== 'ILS') throw Error('wrong_offer');
  const locked = data.paid || data.refunded || data.status === 'pending';
  if (!locked && !data.noa_draft_approved && data.status === 'created') { goToWhatsApp(); return; }
  const approved = data.noa_draft_approved && !!data.brief?.approved_script;
  el('approved-script').hidden = !approved;
  el('approved-copy').textContent = approved ? data.brief.approved_script : '';
  el('order-direction').hidden = el('order-phone').hidden = approved;
  form.elements.direction.disabled = form.elements.phone.disabled = approved;
  el('after').hidden = !locked;
  el('pay').hidden = true;
  form.hidden = locked;
  if (locked) {
    el('delivery-file').hidden = !data.paid || !data.delivery_url;
    if (data.paid && data.delivery_url) el('video-link').href = data.delivery_url;
    el('heading').textContent = data.refunded ? 'ההזמנה הוחזרה' : data.paid ? 'התשלום התקבל' : 'ממתינים לאישור PayPal';
    status.textContent = data.refunded ? 'ההחזר נרשם להזמנה שלך.' : data.paid ?
      (approved ? 'התשלום אומת. הסרטון יופק לפי התסריט שאישרת.' : data.brief_done ? 'הבריף המאושר שמור אצלנו.' : 'התשלום התקבל. אפשר לפתח איתי רעיונות או לאשר את הכיוון שכבר בחרת.') :
      'אחרי שיגיע אישור התשלום אפשר יהיה להתקדם. אין צורך לשלם שוב.';
    if (data.paid && !data.refunded && !approved) showWorkshop(own,data);
    el('order-ref').textContent = 'מספר ההזמנה שלך: ' + data.order_id;
    if (data.paid && approved && data.portal) {
      el('delivery-file').hidden=true;
      showProduction(data,own);
    }
    el('another').hidden = !data.paid && !data.refunded;
    return;
  }
  const c = data.contact || {}, b = data.brief || {};
  for (const [k,v] of Object.entries({name:c.name, phone:c.phone, email:c.email, business:b.business_name, direction:b.promote})) {
    if (v) form.elements[k].value = v;
  }
  status.textContent = detailsHint;
}
async function load() {
  if (test) { status.textContent = 'זו תצוגת בדיקה. התשלום חסום כאן.'; return; }
  try {
    const c = await F.config();
    if (c.product !== 'noa_590' || Number(c.amount)!==590 || c.currency !== 'ILS') throw Error('closed');
    el('service-choice').hidden=!c.service_updates;
    el('delivery').textContent = [c.delivery_time, 'כלול סבב תיקונים אחד. מדיה והפצה בנפרד.'].filter(Boolean).join(' ');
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
    goToWhatsApp();
  } catch(e) {
    F.diagnostic?.('order_error');
    form.hidden = true;
    el('return-to-noa').hidden = false;
    status.textContent = e.message === 'draft_superseded' ? newerDraft : (supplied || waLink) ? 'הקישור להזמנה לא זמין. אפשר לפתוח את הקישור מהאימייל או לכתוב לנועה ולבקש קישור להמשך.' : 'אפשר לרענן או לכתוב לנועה לפתיחת ההזמנה.';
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
    const own = F.order;
    if (!own) { goToWhatsApp(); return; }
    const fields = Object.fromEntries(new FormData(form));
    await F.api('/api/noa/prepare',{...own,...fields,service_updates:form.elements.service_updates.checked,accepted:form.elements.accepted.checked});
    resumeLocation(own);
    // This payment must stay bound to the order whose details the customer just approved.
    F.diagnostic?.('order_ready');
    form.hidden = true; el('pay').hidden = false;
    el('purchase-direction').textContent = fields.direction ? fields.business + ' · ' + fields.direction : fields.business;
    status.textContent = 'הפרטים נשמרו. האישור הסופי לתשלום ניתן בחלון PayPal.';
    F.renderCheckout({buttons:el('ppButtons'),msg:el('payMsg'),where:()=>'noa_checkout',order:own,
      onComplete:() => location.reload()});
    el('paytitle').scrollIntoView({block:'nearest'});
  } catch(e) {
    F.diagnostic?.('order_error');
    status.textContent = e.message === 'draft_superseded' ? newerDraft : e.status === 400 ? 'יש לבדוק את פרטי ההזמנה שמופיעים כאן.' : 'הפרטים נשארו כאן ואפשר לנסות לשמור שוב.';
    if (e.message === 'draft_superseded') { form.hidden = true; el('return-to-noa').hidden = false; }
  } finally { processing = false; button.disabled = false; }
});
el('edit').onclick = () => { el('pay').hidden=true; form.hidden=false; status.textContent = detailsHint; form.elements.business.focus(); };
el('refresh').onclick = () => location.reload();
el('another').onclick = () => { F.saveOrder(null); location.assign('/noa#cta'); };
load();
