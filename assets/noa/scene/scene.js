// The customer's script as a film: what is seen, what is heard, the price and one button.
// The words come from the server exactly as they were sent on WhatsApp. Nothing here changes the script.
const el = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const token = new URLSearchParams(location.hash.slice(1)).get('d');
const sample = query.has('sample');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
let chat = '';

function closed(text) {
  el('film').hidden = true; el('act').hidden = true;
  el('state').replaceChildren(text);
  if (chat) el('state').append(document.createElement('br'), Object.assign(node('a', '', 'חזרה לוואטסאפ'), {href:chat}));
}
async function api(body) {
  const r = await fetch('/api/noa/scene', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body)});
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(data.error || 'unavailable'), {status:r.status});
  return data;
}
async function draw(data) {
  const {business, title, shots, closing} = data.scene;
  const framed = shots.every(shot => shot.frame);
  document.title = business + ' · התסריט';
  // With pictures of their own film, the customer watches it. The older sample keeps its older page.
  if (framed && (!sample || query.has('watch'))) {
    const {play} = await import('/assets/noa/scene/play.js?v=2');
    el('approve').firstElementChild.textContent = 'מפיקים';
    el('act-price').textContent = data.price + ' ₪';
    el('state').replaceChildren();
    el('film').hidden = false; el('act').hidden = false;
    play({...data, chat}, {act:el('act')});
    return;
  }
  if (data.pay) el('pay-by').textContent = data.pay;
  el('business').textContent = business;
  el('business').classList.toggle('long', business.length > 14 || business.split(' ').some(word => word.length > 7));
  el('title').textContent = '״' + title + '״';
  document.title = business + ' · התסריט';
  // The first picture is the cover, so it isn't shown a second time under it.
  if (framed) { el('cover').src = shots[0].frame; el('cover').hidden = false; }
  let at = 0;
  el('shots').classList.toggle('bare', !framed);
  el('shots').replaceChildren(...shots.map((shot, index) => {
    const li = node('li', framed && !index ? 'shot first' : 'shot');
    const sec = node('span', 'sec', String(at));
    sec.setAttribute('aria-label', 'שנייה ' + at);
    li.append(sec);
    at += shot.seconds;
    if (framed && index) li.append(Object.assign(node('img', 'frame'), {src:shot.frame, alt:'', loading:'lazy', decoding:'async'}));
    const words = node('div', 'shot-words');
    words.append(node('p', 'see', shot.see));
    if (shot.hear) { const hear = node('p', 'hear'); hear.append(node('b', '', 'שומעים: '), shot.hear); words.append(hear); }
    li.append(words);
    if (shot.line) { const said = node('div', 'said'); said.append(node('span', '', shot.who), node('q', '', shot.line)); li.append(said); }
    return li;
  }));
  el('card-name').textContent = business;
  el('closing').textContent = closing;
  el('price').textContent = el('act-price').textContent = data.price + ' ₪';
  if (chat) el('change').href = chat;
  el('state').replaceChildren();
  el('film').hidden = false; el('act').hidden = false;
  unroll();
}
// The tape comes down with the reader. Without motion, or when the page is printed, it is simply there.
function unroll() {
  const list = el('shots');
  if (still) return;
  const move = () => {
    const box = list.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (innerHeight * .82 - box.top) / box.height));
    list.style.setProperty('--unrolled', (part * 100).toFixed(2) + '%');
  };
  addEventListener('scroll', move, {passive:true}); addEventListener('resize', move); move();
}
async function load() {
  if (sample) {
    const data = await (await fetch('/assets/noa/scene/' + (query.has('watch') ? 'sample-watch.json' : 'sample.json'))).json();
    if (query.get('frames') === '0') data.scene.shots.forEach(shot => { delete shot.frame; });
    el('sample-note').hidden = false;
    return draw(data);
  }
  // The sandbox shows a trial script on its page, from this browser only.
  if (query.has('trial')) {
    try { const trial = JSON.parse(localStorage.getItem('front_scene_trial')); el('sample-note').textContent = 'שיחת ניסיון. לא נשלח ללקוח.'; el('sample-note').hidden = false; return draw(trial); }
    catch { return closed('אין כאן תסריט ניסיון.'); }
  }
  if (!token) return closed('התסריט נפתח מהקישור שקיבלתם בוואטסאפ.');
  try {
    const data = await api({token});
    chat = data.chat || '';
    if (data.scene.noa && !data.scene.shots.every(shot => shot.frame)) return closed('התמונות עוד לא מוכנות. התסריט עצמו מחכה בוואטסאפ.');
    if (data.state === 'superseded') return closed('יש גרסה חדשה יותר של התסריט. היא מחכה בוואטסאפ.');
    await draw(data);
    if (data.state === 'approved') el('approve').firstElementChild.textContent = 'להמשיך לתשלום';
    if (data.state === 'closed') { el('approve').hidden = true; el('act-msg').textContent = 'כדי לאשר, כותבים לי בוואטסאפ.'; }
  } catch (e) {
    closed(e.status === 404 ? 'הקישור הזה כבר לא פעיל. התסריט עצמו נשאר בוואטסאפ.' : 'התסריט לא נפתח עכשיו. הוא מחכה גם בוואטסאפ, ואפשר לאשר אותו שם.');
  }
}
el('approve').onclick = async () => {
  const button = el('approve');
  if (sample || query.has('trial')) { el('act-msg').textContent = 'זו דוגמה. כאן נפתח התשלום.'; return; }
  button.disabled = true; el('act-msg').textContent = '';
  try {
    const {url} = await api({token, action:'approve'});
    location.assign(url);
  } catch (e) {
    button.disabled = false;
    if (e.message === 'draft_superseded') return closed('יש גרסה חדשה יותר של התסריט. היא מחכה בוואטסאפ.');
    el('act-msg').textContent = 'האישור לא נקלט. אפשר לכתוב לי בוואטסאפ, או ללחוץ שוב.';
  }
};
load();
