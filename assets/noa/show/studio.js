const id = value => document.getElementById(value);
const query = new URLSearchParams(location.search);
const test = query.get('test') === '1' || query.get('utm_source') === 'qa';
const channel = window.FRONT?.noaChannel || 'site_other';
const orderPath = '/noa-order?' + (test ? 'test=1' : 'via=' + channel);
const storeKey = test ? 'front-noa-speaker-trial-v2' : 'front-noa-speaker-v2';
const fresh = () => ({ session: crypto.randomUUID(), turns: [], pending: null, leadRef: crypto.randomUUID() });
let state;
try { state = JSON.parse(sessionStorage.getItem(storeKey)); } catch {}
if (!state || !Array.isArray(state.turns)) state = fresh();
function save() {
  try { sessionStorage.setItem(storeKey, JSON.stringify(state)); } catch {}
}
document.querySelectorAll('[data-order]').forEach(link => { link.href = orderPath; });
const messagePrefix = {site_ad:'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי: ',site_direct:'היי נועה, הגעתי לאתר שלך. העסק שלי: '};
for (const link of document.querySelectorAll('a[data-wa]')) {
  if (messagePrefix[channel]) {
    const url = new URL(link.href);
    url.searchParams.set('text', messagePrefix[channel]);
    link.href = url.href;
  }
}
const log = id('log'), msg = id('msg'), notice = id('notice'), lead = id('lead');
const testNote = 'זו בדיקה. הפרטים נשארים אצלך.';
const leadMessage = lead.elements.message;
let busy = false, savingBrief = false, editedBrief = false;
function showBubble(text, mine = false, kind) {
  const p = document.createElement('p');
  p.className = mine ? 'bubble mine' : 'bubble';
  const links = /(?:\[[^\]\n]{1,100}\]\()?https:\/\/front-studio\.vercel\.app\/(noa-order|noa#(?:brief|handoff))(?=$|[\s.,!?;)״])\)?/gu;
  let cursor = 0;
  for (const match of mine ? [] : text.matchAll(links)) {
    const checkout = match[1] === 'noa-order';
    const link = document.createElement('a');
    link.href = checkout ? orderPath : '#brief';
    link.textContent = checkout ? 'להזמנת הסרטון שלי · 590 ₪' : 'לבקשת המשך בכתב';
    if (!checkout) link.addEventListener('click', () => { id('brief').open = true; });
    p.append(text.slice(cursor, match.index), link);
    cursor = match.index + match[0].length;
  }
  p.append(text.slice(cursor));
  if (!mine && kind === 'opening') {
    const label = document.createElement('strong');
    label.className = 'opening-label';
    label.textContent = 'פתיחת הפרסומת שלך';
    p.prepend(label);
  }
  log.append(p);
}
function render() {
  log.replaceChildren();
  if (!state.turns.length && !state.pending) showBubble('אני צריכה ממך רק פרט אחד. מה המוצר או השירות שנפרסם?');
  for (const turn of state.turns) {
    showBubble(turn.message, true);
    showBubble(turn.reply, false, turn.kind);
  }
  if (state.pending) showBubble(state.pending.message, true);
  id('reset').hidden = !state.turns.length && !state.pending;
  const last = state.turns.at(-1);
  id('continuation').hidden = !last;
  log.scrollTop = log.scrollHeight;
}
id('continue-wa').addEventListener('click', event => {
  const last = state.turns.at(-1);
  if (!last) return;
  event.preventDefault();
  const prefix = {site_ad:'היי נועה, דיברנו באתר שהגעתי אליו מהמודעה.',site_direct:'היי נועה, דיברנו באתר שלך.',site_other:'היי נועה, דיברנו באתר.'}[channel];
  const url = new URL(event.currentTarget.href);
  url.searchParams.set('text', prefix + '\nכתבתי לך: ' + last.message.slice(0,220) +
    '\nענית לי: ' + last.reply.slice(0,400) + '\nאפשר להמשיך מכאן?');
  location.assign(url.href);
});
function fillBrief() {
  if (!editedBrief) leadMessage.value = (state.turns.at(-1)?.reply || '').slice(0, leadMessage.maxLength);
}
async function talk(raw) {
  const message = raw.trim();
  if (busy || !message) return;
  window.FRONT?.diagnostic?.('agent_requested');
  if (state.pending?.message !== message) state.pending = { id: crypto.randomUUID(), message };
  save();
  render();
  busy = true;
  id('send').disabled = id('reset').disabled = true;
  notice.textContent = 'נועה כותבת…';
  msg.value = '';
  try {
    const res = await fetch('/api/noa/chat', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session: state.session, ...state.pending, channel, qa:test }), signal: AbortSignal.timeout(37000)
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!['model','catalog','checkout'].includes(data.engine) || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('empty');
    state.turns.push({ message, reply: data.reply, engine: data.engine, kind: data.kind });
    state.turns = state.turns.slice(-12);
    state.pending = null;
    notice.textContent = '';
    fillBrief();
    window.FRONT?.diagnostic?.('agent_ui_ready');
  } catch (error) {
    window.FRONT?.diagnostic?.('agent_load_failed');
    msg.value = message;
    notice.textContent = error.message === '429' ? 'יש כרגע עומס. ההודעה נשמרה ואפשר לנסות שוב מאוחר יותר.' : 'ההודעה נשמרה כאן. אפשר ללחוץ שוב על שליחה.';
  } finally {
    busy = false;
    id('send').disabled = id('reset').disabled = false;
    save();
    render();
  }
}
id('chat').addEventListener('submit', event => { event.preventDefault(); talk(msg.value); });
msg.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    id('chat').requestSubmit();
  }
});
id('reset').addEventListener('click', () => {
  if (busy || savingBrief) return;
  state = fresh();
  editedBrief = false;
  lead.reset();
  lead.hidden = false;
  lead.querySelector('button').disabled = false;
  id('leadstatus').textContent = test ? testNote : '';
  msg.value = notice.textContent = '';
  save(); render(); msg.focus();
});
const scenes = [
  [id('scene-title').textContent, id('line').textContent],
  ['הפתיחה שלי למנעולן', '״יש מפתח רזרבי אצל האקס שלי. לפני שאני כותבת לו ׳ער?׳, כמה עולה לפתוח דלת?״'],
  ['הפתיחה שלי למאפייה', '״יש לי משהו חם בשבילך. אם כבר אוכלים קרואסון שקדים במיטה, לפחות תביא צלחת.״']
];
const choices = [...document.querySelectorAll('[data-scene]')];
for (const button of choices) {
  button.addEventListener('click', () => {
    const [title, line] = scenes[Number(button.dataset.scene)];
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
    id('scene-title').textContent = title;
    id('line').textContent = line;
  });
}
const film = id('film'), cinema = id('cinema');
film.addEventListener('playing', () => {
  if (!film.dataset.started) {
    window.FRONT?.track?.('video_start', {video:filmButton.id === 'demo-play' ? 'noa_sofa' : 'noa_main'});
    film.dataset.started = '1';
  }
});
film.addEventListener('ended', () => window.FRONT?.track?.('video_complete', {video:filmButton.id === 'demo-play' ? 'noa_sofa' : 'noa_main'}));
const originalPoster = film.poster;
const caption = film.querySelector('track');
const originalCaption = caption.src;
let mainCaptionMode = caption.track.mode;
let filmButton = id('play');
function watchFilm(button, sample) {
  if (filmButton.id === 'play') mainCaptionMode = caption.track.mode;
  filmButton = button;
  delete film.dataset.started;
  film.src = '/assets/noa/show/' + (sample ? 'sofa-opening.mp4' : 'noa-director.mp4');
  film.poster = sample ? '/assets/noa/show/sofa-opening.webp' : originalPoster;
  caption.src = sample ? '/assets/noa/show/sofa-opening.he.vtt' : originalCaption;
  caption.default = sample;
  caption.track.mode = sample ? 'showing' : mainCaptionMode;
  cinema.setAttribute('aria-label', sample ? 'פתיחת פרסומת לניקוי ספות' : 'הפרסומת של נועה');
  cinema.showModal();
  film.play().catch(() => {});
}
id('play').addEventListener('click', event => watchFilm(event.currentTarget, false));
id('demo-play').addEventListener('click', event => {
  event.preventDefault();
  watchFilm(event.currentTarget, true);
});
id('closefilm').addEventListener('click', () => cinema.close());
cinema.addEventListener('click', event => { if (event.target === cinema) cinema.close(); });
cinema.addEventListener('close', () => { film.pause(); filmButton.focus({ preventScroll: true }); });
function openLinkedSection() {
  const old = { '#handoff':'brief', '#meital':'chat-room', '#offer-title':'package' };
  const target = old[location.hash];
  if (target) {
    history.replaceState(null, '', location.pathname + location.search + '#' + target);
    id(target).scrollIntoView();
  }
  if (location.hash === '#brief') id('brief').open = true;
}
window.addEventListener('hashchange', openLinkedSection);
openLinkedSection();
leadMessage.addEventListener('input', () => { editedBrief = true; });
lead.addEventListener('submit', async event => {
  event.preventDefault();
  const status = id('leadstatus'), button = lead.querySelector('button');
  if (test) { status.textContent = testNote; return; }
  if (savingBrief) return;
  savingBrief = button.disabled = true;
  status.textContent = 'שולחת את הבקשה…';
  try {
    const form = new FormData(lead);
    const res = await fetch('/api/support', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'contact', source: 'noa', client_ref: state.leadRef, name: form.get('name'),
        phone: form.get('phone'), contact_consent: true, message: 'בקשת הפקה עם נועה · 590 ₪\n' + form.get('message') })
    });
    if (!res.ok || !(await res.json()).saved) throw new Error('unsaved');
    status.textContent = 'בקשת ההפקה התקבלה. המספר והכיוון שלך נשמרו להמשך בכתב.';
    lead.hidden = true;
  } catch {
    status.textContent = 'הבקשה לא אושרה. אפשר לנסות שוב.';
    button.disabled = false;
  } finally { savingBrief = false; }
});
fillBrief();
if (test) id('leadstatus').textContent = testNote;
if (state.pending) { msg.value = state.pending.message; notice.textContent = 'אפשר ללחוץ על שליחה כדי להמשיך.'; }
render();
window.FRONT?.diagnostic?.('app_ready');
