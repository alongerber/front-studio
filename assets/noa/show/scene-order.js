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
  document.querySelector('.pay-sub').textContent = shekels(amount) + ', מחיר סופי. שם, מייל ותשלום, ומכאן זה עלינו.';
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
    // What happens next, next to the button: the film itself is all that is left to wait for.
    const next = document.createElement('p');
    next.className = 'pay-next'; next.textContent = 'ההפקה מתחילה מיד, והסרטון מוכן עד 7 ימי עסקים, כולל סבב תיקונים אחד.';
    el('pay-now').after(next);
    document.querySelector('.order-extras').textContent = 'כולל סבב תיקונים אחד.';
    document.querySelector('#details .agree a').href = '/terms?offer=scene#scene';
    // Until the order is open its price is not known, and the other film's price is not this customer's.
    el('details').querySelector('button[type=submit]').textContent = 'המשך לתשלום';
    document.querySelector('#paytitle bdi').textContent = '';
  }
  if (data) sceneTotal(data.amount);
}
// The first thing on the payment page is the customer's own film: its name, their name, and its first frame.
export function ownFilm(film, scene) {
  const hero = document.querySelector('.pay-hero');
  if (!film || !hero || hero.querySelector('.pay-film')) return;
  const line = document.createElement('p');
  line.className = 'pay-film';
  line.textContent = [film.business, film.title && '״' + film.title + '״'].filter(Boolean).join(' · ');
  if (line.textContent) el('heading').before(line);
  if (!film.picture) return;
  const picture = Object.assign(new Image(), {alt:'', decoding:'async'});
  picture.onload = () => {
    document.documentElement.classList.add('own-film');
    if (scene) { picture.className = 'pay-frame'; hero.prepend(picture); }
    else document.querySelector('.pay-noa').replaceChildren(picture);
  };
  picture.src = film.picture;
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
// The slide that closes the film, on the customer's own page after payment. It arrives filled in from the approved
// script, is drawn as it is typed, and nothing in it has to be touched. Returns what to send with the materials.
export function sceneSlide(slide, open) {
  const node = (tag, props = {}, ...inside) => { const n = Object.assign(document.createElement(tag), props); n.append(...inside); return n; };
  const name = node('strong'), line = node('span'), details = node('small'), logo = node('img', {alt:'', hidden:true});
  const card = node('figure', {className:'slide'}, node('div', {className:'slide-card'}, logo, name, line, details),
    node('figcaption', {textContent:'הדמיה. העיצוב הסופי יתאים לסרטון.'}));
  const draw = now => {
    name.textContent = now.name || slide.name; line.textContent = now.line; details.textContent = now.details;
    name.classList.toggle('long', name.textContent.length > 12 || name.textContent.split(' ').some(word => word.length > 7));
  };
  if (!open) {
    draw(slide);
    el('material-summary').before(card);
    return null;
  }
  const field = (label, value, most, hint) => {
    const input = node('input', {type:'text', value, maxLength:most, placeholder:hint || ''});
    return [node('label', {}, label, input), input];
  };
  const [nameLabel, nameInput] = field('שם העסק, בדיוק כמו שכותבים אותו', slide.name, 40);
  const [lineLabel, lineInput] = field('השורה מתחת לשם', slide.line, 90);
  const [detailsLabel, detailsInput] = field('פרטים לשקופית: טלפון, כתובת או אתר', slide.details, 140, 'אפשר להשאיר ריק');
  const now = () => ({name:nameInput.value.trim(), line:lineInput.value.trim(), details:detailsInput.value.trim()});
  const inputs = [nameInput, lineInput, detailsInput];
  inputs.forEach(input => { input.oninput = () => draw(now()); });
  if (slide.phone) {
    const add = node('button', {type:'button', className:'text-button', textContent:'להוסיף את הטלפון ' + slide.phone});
    add.onclick = () => { if (!detailsInput.value.includes(slide.phone)) detailsInput.value = [detailsInput.value.trim(), slide.phone].filter(Boolean).join(' · ').slice(0, 140); add.hidden = true; draw(now()); };
    detailsLabel.append(add);
  }
  const panel = el('materials');
  panel.classList.add('with-slide');
  panel.querySelector('h2').textContent = 'השקופית שסוגרת את הסרטון';
  panel.querySelector('p').textContent = 'מילאנו לפי התסריט שאישרתם. נכון? אפשר להתקדם בלי לגעת בכלום.';
  panel.querySelector('p').after(card, nameLabel, lineLabel, detailsLabel);
  const pick = panel.querySelector('.pick');
  pick.firstChild.textContent = 'לוגו, תמונות או סרטונים, אם יש';
  // The logo is shown from the customer's own device; the first picture is taken for it unless one is called a logo.
  pick.addEventListener('change', event => {
    const pictures = [...event.target.files || []].filter(file => /^image\//.test(file.type));
    const chosen = pictures.find(file => /logo|לוגו/i.test(file.name)) || (logo.hidden && pictures[0]);
    if (chosen) { logo.src = URL.createObjectURL(chosen); logo.hidden = false; }
  }, true);
  panel.querySelector('label[for=material-note]').textContent = 'עוד משהו שחשוב לנו לדעת?';
  draw(now());
  return now;
}
