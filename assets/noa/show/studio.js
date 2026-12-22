const id = value => document.getElementById(value);
const query = new URLSearchParams(location.search);
const test = query.get('test') === '1' || query.get('utm_source') === 'qa';
const channel = window.FRONT?.noaChannel || 'site_other';
const taggedArm = query.get('utm_content') === 'noa_hook_a' ? 'site_ad_a' : query.get('utm_content') === 'noa_hook_b' ? 'site_ad_b' : null;
const sourceChannel = channel === 'site_ad' && query.get('utm_campaign') === 'front_noa_website' && /^\d{5,22}$/.test(query.get('ad_id') || '') && taggedArm ? taggedArm : channel;
const orderQuery = new URLSearchParams({via: sourceChannel});
if (test) orderQuery.set('test','1');
if (channel === 'site_ad' && /^\d{5,22}$/.test(query.get('ad_id') || '')) orderQuery.set('ad_id',query.get('ad_id'));
const orderPath = '/noa-order?' + orderQuery;
const storeKey = test ? 'front-noa-speaker-trial-v2' : 'front-noa-speaker-v2';
const fresh = () => ({ session: crypto.randomUUID(), turns: [], pending: null, leadRef: crypto.randomUUID() });
let state;
try { state = JSON.parse(sessionStorage.getItem(storeKey)); } catch {}
if (!state || !Array.isArray(state.turns)) state = fresh();
function save() {
  try { sessionStorage.setItem(storeKey, JSON.stringify(state)); } catch {}
}
document.querySelectorAll('[data-order]').forEach(link => { link.href = orderPath; });
const messagePrefix = {site_ad:'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי: ',site_ad_a:'היי נועה, הגעתי מהמודעה דרך האתר (א). העסק שלי: ',site_ad_b:'היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: ',site_direct:'היי נועה, הגעתי לאתר שלך. העסק שלי: '};
for (const link of document.querySelectorAll('a[data-wa]')) {
  if (test || messagePrefix[sourceChannel]) {
    const url = new URL(link.href);
    url.searchParams.set('text', test ? 'בדיקת מסירה לנועה — מה מחיר הסרטון?' : messagePrefix[sourceChannel]);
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
  const links = /(?:\[[^\]\n]{1,100}\]\()?https:\/\/front-studio\.vercel\.app\/(noa-order|noa#(?:brief|handoff|ideas))(?=$|[\s.,!?;)״])\)?/gu;
  let cursor = 0;
  for (const match of mine ? [] : text.matchAll(links)) {
    const checkout = match[1] === 'noa-order';
    const link = document.createElement('a');
    const examples = match[1] === 'noa#ideas';
    link.href = checkout ? orderPath : examples ? '#ideas' : '#brief';
    link.textContent = checkout ? 'להזמנת הסרטון שלי · 590 ₪' : examples ? 'לפתיחות המצולמות שלי' : 'לבקשת המשך בכתב';
    if (link.hash === '#brief') link.addEventListener('click', () => { id('brief').open = true; });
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
  const prefix = {site_ad:'היי נועה, דיברנו באתר שהגעתי אליו מהמודעה.',site_ad_a:'היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (א).',site_ad_b:'היי נועה, דיברנו באתר שהגעתי אליו מהמודעה (ב).',site_direct:'היי נועה, דיברנו באתר שלך.',site_other:'היי נועה, דיברנו באתר.'}[sourceChannel];
  const url = new URL(event.currentTarget.href);
  url.searchParams.set('text', prefix + '\nכתבתי לך: ' + last.message.slice(0,220) +
    '\nענית לי: ' + last.reply.slice(0,400) + '\nאפשר להמשיך מכאן?');
  location.assign(url.href);
});
document.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link && link.origin === location.origin && link.pathname === '/noa-order') window.FRONT?.diagnostic?.('order_click');
}, true);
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
      body: JSON.stringify({ session: state.session, ...state.pending, channel:sourceChannel, qa:test }), signal: AbortSignal.timeout(37000)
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
const choices = document.querySelector('.cut-choices');
const tabs = [...choices.querySelectorAll('a')];
const panels = tabs.map(tab => id(tab.hash.slice(1)));
choices.setAttribute('role', 'tablist');
const sampleInvite = document.querySelector('[data-cta="noa_sample"]');
const demoInvite = document.querySelector('[data-cta="noa_demo"]');
function openingLink(link, business) {
  const url = new URL(link.href);
  if (!test) {
    const prefix = messagePrefix[sourceChannel] || 'היי נועה, אשמח לשורת פתיחה. העסק שלי: ';
    url.searchParams.set('text', prefix + (business || '') + '\nהשבוע אני רוצה לקדם: ');
    link.href = url.href;
  }
  link.textContent = business ? 'רוצה פתיח כזה לעסק שלי · ' + business : 'רוצה פתיח לעסק שלי';
}
function selectCut(index) {
  openingLink(sampleInvite, tabs[index].textContent.trim());
  tabs.forEach((tab, n) => {
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[n].id);
    tab.setAttribute('aria-selected', String(n === index));
    tab.tabIndex = n === index ? 0 : -1;
    panels[n].setAttribute('role', 'tabpanel');
    panels[n].hidden = n !== index;
  });
}
function selectLinkedCut() {
  const linked = tabs.findIndex(tab => tab.hash === location.hash);
  if (linked >= 0) selectCut(linked);
  return linked;
}
if (selectLinkedCut() < 0) selectCut(0);
window.addEventListener('hashchange', selectLinkedCut);
tabs.forEach((tab, index) => {
  tab.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectCut(index);
    history.replaceState(null, '', tab.hash);
  });
  tab.addEventListener('keydown', event => {
    const next = { ArrowLeft: (index + 1) % tabs.length, ArrowRight: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });
});

const cinema = id('cinema');
const heroReel = id('hero-reel');
const heroToggle = id('hero-reel-toggle');
const masthead = heroReel.closest('.masthead');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const connection = navigator.connection;
let heroVisible = true;
let heroOptedIn = false;
let heroPaused = false;

function updateHeroToggle() {
  heroToggle.setAttribute('aria-label', heroReel.paused ? 'ניגון סרטון הפתיחה' : 'השהיית סרטון הפתיחה');
  heroToggle.firstElementChild.textContent = heroReel.paused ? '▶' : 'Ⅱ';
}

function syncHeroReel() {
  const autoplay = !reducedMotion.matches && !connection?.saveData &&
    !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
  if (!heroVisible || heroPaused || cinema.open || document.visibilityState !== 'visible' || (!heroOptedIn && !autoplay)) {
    heroReel.pause();
    return;
  }
  if (!heroReel.hasAttribute('src')) heroReel.src = heroReel.dataset.src;
  heroReel.muted = true;
  heroReel.play().catch(updateHeroToggle);
}

heroToggle.hidden = false;
heroToggle.addEventListener('click', () => {
  heroOptedIn = heroReel.paused;
  heroPaused = !heroOptedIn;
  syncHeroReel();
});
heroReel.addEventListener('playing', () => { masthead.dataset.reelReady = ''; });
heroReel.addEventListener('play', updateHeroToggle);
heroReel.addEventListener('pause', updateHeroToggle);
heroReel.addEventListener('error', () => {
  heroPaused = true;
  heroToggle.hidden = true;
  delete masthead.dataset.reelReady;
  heroReel.removeAttribute('src');
  heroReel.load();
}, { once: true });
reducedMotion.addEventListener?.('change', () => {
  heroOptedIn = false;
  syncHeroReel();
});
document.addEventListener('visibilitychange', syncHeroReel);
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting;
    syncHeroReel();
  }, { threshold: .05 }).observe(heroReel);
} else {
  syncHeroReel();
}

const videos = [...cinema.querySelectorAll('video')];
let opener, startTimer;
const demo = id('hero-demo');
if ('IntersectionObserver' in window) {
  const targets = new Map([[demo, 'sample_seen'], [document.querySelector('.mast-kicker'), 'offer_seen']]);
  for (const link of document.querySelectorAll('a[data-wa]')) targets.set(link, 'wa_seen');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (document.visibilityState !== 'visible' || entry.intersectionRatio < .5) continue;
      window.FRONT?.diagnostic?.(targets.get(entry.target));
      observer.unobserve(entry.target);
    }
  }, {threshold:.5});
  function observeVisibleTargets() {
    if (document.visibilityState !== 'visible') return;
    for (const node of targets.keys()) {
      observer.unobserve(node);
      observer.observe(node);
    }
  }
  observeVisibleTargets();
  document.addEventListener('visibilitychange', observeVisibleTargets);
}
msg.addEventListener('focus', () => window.FRONT?.diagnostic?.('chat_focus'));
id('other-demo').addEventListener('click', () => cinema.close());
for (const video of videos) {
  const kind = video.id === 'film' ? 'main' : 'sample';
  video.addEventListener('timeupdate', () => {
    if (video.dataset.threeSeconds) return;
    let seconds = 0;
    for (let i = 0; i < video.played.length; i++) seconds += video.played.end(i) - video.played.start(i);
    if (seconds >= 3) {
      video.dataset.threeSeconds = '1';
      window.FRONT?.diagnostic?.(kind + '_3s');
    }
  });
  video.addEventListener('error', () => window.FRONT?.diagnostic?.(kind + '_error'));
  video.addEventListener('playing', () => {
    if (video.dataset.started) return;
    video.dataset.started = '1';
    window.FRONT?.diagnostic?.(video.id === 'film' ? 'main_play' : 'sample_play');
    window.FRONT?.track?.('video_start', {video: video.dataset.video});
  });
  video.addEventListener('ended', () => {
    window.FRONT?.diagnostic?.(kind + '_complete');
    window.FRONT?.track?.('video_complete', {video: video.dataset.video});
  });
}
for (const trigger of document.querySelectorAll('[data-player]')) {
  trigger.addEventListener('click', event => {
    const kind = trigger.dataset.player === 'film' ? 'main' : 'sample';
    window.FRONT?.diagnostic?.(kind + '_click');
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !cinema.showModal) return;
    event.preventDefault();
    const player = id(trigger.dataset.player);
    opener = trigger;
    const panel = trigger.closest('.cut');
    openingLink(demoInvite, panel?.querySelector('h3')?.textContent || '');
    for (const video of videos) video.hidden = video !== player;
    cinema.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    delete player.dataset.started;
    player.currentTime = 0;
    cinema.showModal();
    syncHeroReel();
    clearTimeout(startTimer);
    startTimer = setTimeout(() => {
      if (cinema.open && !player.dataset.started && document.visibilityState === 'visible') window.FRONT?.diagnostic?.(kind + '_slow');
    }, 5000);
    player.play().catch(error => {
      if (error.name !== 'AbortError') window.FRONT?.diagnostic?.(kind + '_error');
    });
  });
}
id('closefilm').addEventListener('click', () => cinema.close());
cinema.addEventListener('click', event => { if (event.target === cinema) cinema.close(); });
cinema.addEventListener('close', () => {
  clearTimeout(startTimer);
  for (const video of videos) video.pause();
  syncHeroReel();
  opener?.focus({preventScroll: true});
});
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
      body: JSON.stringify({ kind: 'contact', source: sourceChannel === 'site_ad_a' ? 'noa_a' : sourceChannel === 'site_ad_b' ? 'noa_b' : 'noa', client_ref: state.leadRef, name: form.get('name'),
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

