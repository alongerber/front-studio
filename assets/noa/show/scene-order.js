// The order page in the words of the film from the thief ad. Noa is not in that film, so she is not on its page either.
const el = id => document.getElementById(id);
const chat = 'https://wa.me/972559501280';
const shekels = amount => Number(amount) + '\u00a0₪';
let started = false;
export function sceneTotal(amount) {
  if (!(Number(amount) > 0)) return;
  el('pay-now').textContent = 'לשלם ' + shekels(amount);
  el('details').querySelector('button[type=submit]').textContent = 'המשך לתשלום · ' + shekels(amount);
  document.querySelector('#paytitle bdi').textContent = shekels(amount);
  document.querySelector('.order-terms bdi').textContent = shekels(amount);
  document.querySelector('.pay-sub').textContent = shekels(amount) + ', מחיר סופי. מכאן זה עלינו.';
}
export function sceneWords(data) {
  document.documentElement.classList.add('scene', 'scene-words');
  if (!started) {
    started = true;
    document.title = 'הזמנת הסרטון · פרונט';
    const mark = document.querySelector('.mark');
    mark.href = chat; mark.setAttribute('aria-label', 'חזרה לוואטסאפ'); mark.replaceChildren('פרונט');
    document.querySelector('.order-help').href = el('return-to-noa').firstElementChild.href = chat;
    el('return-to-noa').firstElementChild.textContent = 'חזרה לוואטסאפ';
    el('heading').textContent = 'התסריט אושר. עכשיו עושים מזה סרט.';
    el('pay-now').textContent = 'לתשלום';
    document.querySelector('.pay-sub').textContent = '';
    document.querySelector('.order-product').textContent = 'סרטון קולנועי לעסק';
    document.querySelector('.order-terms bdi').textContent = '';
    document.querySelector('.order-terms span').textContent = 'כ־30 שניות';
    document.querySelector('.order-includes').textContent = 'לפי התסריט שאושר: דמויות, קולות, עריכה, מוזיקה וכתוביות.';
    document.querySelector('.order-extras').textContent = 'כולל סבב תיקונים אחד.';
    document.querySelector('#details .agree a').href = '/terms?offer=scene#scene';
    // Until the order is open its price is not known, and the other film's price is not this customer's.
    el('details').querySelector('button[type=submit]').textContent = 'המשך לתשלום';
    document.querySelector('#paytitle bdi').textContent = '';
  }
  if (data) sceneTotal(data.amount);
}
// One tick, never ticked in advance, with the new total in sight before anything is paid.
export function sceneExtra(data, form) {
  if (!data.extra || form.elements.extra) return;
  const {name, amount, base, chosen} = data.extra;
  const label = document.createElement('label'), box = document.createElement('input'), words = document.createElement('span'), total = document.createElement('p');
  label.className = 'agree extra'; box.type = 'checkbox'; box.name = 'extra'; box.checked = !!chosen;
  words.textContent = 'להוסיף ' + name + ' · ' + shekels(amount);
  total.id = 'extra-total'; total.setAttribute('role', 'status');
  label.append(box, words);
  const show = () => { const sum = Number(base) + (box.checked ? Number(amount) : 0); total.textContent = 'סך הכול ' + shekels(sum); sceneTotal(sum); };
  box.onchange = show;
  form.querySelector('#delivery').before(label, total);
  show();
}
