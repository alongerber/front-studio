import { showProduction } from './portal.js';
import { showWorkshop } from './workshop.js';
import { roastWords } from './roast.js';
import { sceneWords, sceneExtra, sceneTotal, ownFilm } from './scene-order.js?v=3';
const F = window.FRONT;
const el = id => document.getElementById(id);
const form = el('details');
const status = el('status');
const newerDraft = 'בוואטסאפ מחכה טיוטה עדכנית. אפשר לאשר אותה שם ולקבל קישור חדש.';
const params = new URLSearchParams(location.hash.slice(1));
const supplied = params.has('o') || params.has('t');
const waLink = params.get('w');
const test = new URLSearchParams(location.search).get('test') === '1';
const root = document.documentElement;
const cta = el('pay-now');
const slip = el('slip');
const formMsg = el('form-msg');
const lookKey = 'front_noa_pay_look';
// The film of the thief ad is ordered on this same page, in its own words and at the order's own price.
let scene = params.get('offer') === 'scene';
if (scene) sceneWords();
let roast = !scene && (params.get('offer') || new URLSearchParams(location.search).get('offer')) === 'roast';
if (roast) roastWords();
let processing = false;
let ready = false, tapped = false;
// The payment look belongs to an order that can be paid now. A paid order keeps the customer view.
function payLook(on, remember) {
  root.classList.toggle('pay', on);
  document.querySelector('meta[name=theme-color]').content = on ? '#0c2a1e' : '#261d1b';
  slip.hidden = on && form.hidden && el('pay').hidden;
  if (remember) try { on ? localStorage.setItem(lookKey, '1') : localStorage.removeItem(lookKey); } catch (e) {}
}
// A message on the first screen, under the button or in its place.
function say(text) {
  status.textContent = text;
  root.classList.toggle('pay-says', !!text);
}
// The first screen has no payment to offer: the link is missing, replaced or not ready.
function noPayment() {
  root.classList.add('pay-off');
  cta.hidden = true;
  payLook(root.classList.contains('pay'));
  try { localStorage.removeItem(lookKey); } catch (e) {}
}
// The big button leads to the step that is still open: the order details, then PayPal on this same page.
function toOpenStep() {
  const paying = !el('pay').hidden;
  (paying ? el('pay') : form).scrollIntoView({block:'start'});
  if (paying) return;
  const next = [...form.elements].find(field => field.willValidate && !field.checkValidity());
  next?.focus({preventScroll:true});
}
if (waLink || test) root.classList.add('pay');
payLook(root.classList.contains('pay'));
function resumeLocation(credentials) {
  // The address keeps saying which film this is, so a page opened again never starts with the other one's words and price.
  history.replaceState(null, '', F.resumeUrl(credentials) + (scene ? '&offer=scene' : roast ? '&offer=roast' : ''));
}
function goToWhatsApp() {
  form.hidden = true;
  say('מתחילים בוואטסאפ. רק אחרי אישור התסריט נפתח קישור אישי לתשלום.');
  el('return-to-noa').hidden = false;
  noPayment();
}
function showOrder(data,own) {
  if (data.offer === 'roast' && !roast) { roast = true; roastWords(); }
  if (data.offer === 'scene') { scene = true; sceneWords(data); }
  if (data.product !== 'noa_590' || (!scene && Number(data.amount) !== 590) || (scene && !(Number(data.amount) > 0)) || data.currency !== 'ILS') throw Error('wrong_offer');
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
  payLook(!locked, true);
  if (locked) {
    root.classList.remove('pay-says');
    el('delivery-file').hidden = !data.paid || !data.delivery_url;
    if (data.paid && data.delivery_url) el('video-link').href = data.delivery_url;
    el('heading').textContent = data.refunded ? 'ההזמנה הוחזרה' : data.paid ? 'התשלום התקבל' : F.byCard ? 'ממתינים לאישור התשלום' : 'ממתינים לאישור PayPal';
    status.textContent = data.refunded ? 'ההחזר נרשם להזמנה שלך.' : data.paid ?
      (approved ? roast ? 'התשלום אומת. הרוסט המלא נבנה על הטעימה שאישרת.' : 'התשלום אומת. הסרטון יופק לפי התסריט שאישרת.' : data.brief_done ? 'הבריף המאושר שמור אצלנו.' : 'התשלום התקבל. אפשר לפתח איתי רעיונות או לאשר את הכיוון שכבר בחרת.') :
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
  if (scene) sceneExtra(data, form);
  ownFilm(data.film, scene);
  say('');
  ready = true;
  if (tapped) toOpenStep();
}
async function load() {
  if (test) {
    if (scene) showOrder((await import('./scene-sample.js')).sceneSample(params.get('view')), {});
    cta.disabled = true;
    if (params.get('pay') === 'card') {
      // The card form as a customer meets it, with nothing behind it. Nothing typed there leaves the page.
      form.hidden = true; slip.hidden = false; el('pay').hidden = false;
      el('purchase-direction').textContent = 'עסק לדוגמה'; el('pay-note').textContent = 'הפרטים נשמרו. נשאר רק התשלום.';
      F.showCard({buttons:el('ppButtons'),order:{order_id:'sample'},amount:scene ? 390 : 590,holder:'ישראל ישראלי',accepted:true,test:true},{},()=>'');
    }
    say('זו תצוגת בדיקה. התשלום חסום כאן.'); return;
  }
  try {
    const c = await F.config();
    F.payWords(c);
    if (c.product !== 'noa_590' || Number(c.amount)!==590 || c.currency !== 'ILS') throw Error('closed');
    el('service-choice').hidden=!c.service_updates;
    if (!roast) el('delivery').textContent = [c.delivery_time, 'כלול סבב תיקונים אחד. מדיה והפצה בנפרד.'].filter(Boolean).join(' ');
    if (waLink) {
      const r = await F.api('/api/whatsapp/checkout',{token:waLink,product:'noa_590'});
      if (r.test_mode && !r.order) { cta.disabled = true; say('זה קישור של שיחת בדיקה. התשלום חסום כאן.'); return; }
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
    noPayment();
    say(e.message === 'draft_superseded' ? newerDraft : (supplied || waLink) ? 'הקישור להזמנה לא זמין. אפשר לפתוח את הקישור מהאימייל או לכתוב לנועה ולבקש קישור להמשך.' : 'אפשר לרענן או לכתוב לנועה לפתיחת ההזמנה.');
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
    const saved = await F.api('/api/noa/prepare',{...own,...fields,service_updates:form.elements.service_updates.checked,accepted:form.elements.accepted.checked,...(scene ? {extra:!!form.elements.extra?.checked} : {})});
    if (scene) sceneTotal(saved.amount);
    resumeLocation(own);
    // This payment must stay bound to the order whose details the customer just approved.
    F.diagnostic?.('order_ready');
    form.hidden = true; el('pay').hidden = false;
    formMsg.textContent = '';
    el('purchase-direction').textContent = fields.direction ? fields.business + ' · ' + fields.direction : fields.business;
    el('pay-note').textContent = F.byCard ? 'הפרטים נשמרו. נשאר רק התשלום.' : scene ? 'הפרטים נשמרו. אפשר לשלם בכרטיס אשראי או בחשבון PayPal.' : 'הפרטים נשמרו. האישור הסופי לתשלום ניתן בחלון PayPal.';
    F.renderCheckout({buttons:el('ppButtons'),msg:el('payMsg'),where:()=>'noa_checkout',order:own,amount:scene ? saved.amount : 590,holder:fields.name,accepted:true,
      onComplete:() => location.reload()});
    el('paytitle').scrollIntoView({block:'nearest'});
  } catch(e) {
    F.diagnostic?.('order_error');
    const text = e.message === 'draft_superseded' ? newerDraft : e.status === 400 ? 'יש לבדוק את פרטי ההזמנה שמופיעים כאן.' : 'הפרטים נשארו כאן ואפשר לנסות לשמור שוב.';
    if (e.message === 'draft_superseded') {
      form.hidden = true; el('return-to-noa').hidden = false; say(text); noPayment();
      status.scrollIntoView({block:'center'});
    } else formMsg.textContent = text;
  } finally { processing = false; button.disabled = false; }
});
el('edit').onclick = () => { el('pay').hidden=true; form.hidden=false; form.elements.business.focus(); };
// A tap before the order has opened is kept and acted on once it has.
cta.onclick = () => { if (ready) toOpenStep(); else tapped = true; };
el('refresh').onclick = () => location.reload();
el('another').onclick = () => { F.saveOrder(null); location.assign(scene ? el('return-to-noa').firstElementChild.href : '/noa#cta'); };
load();
