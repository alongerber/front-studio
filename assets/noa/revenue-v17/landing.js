import { websiteArm } from '../experiment.js';
const params = new URLSearchParams(location.search);
const test = params.get('test') === '1' || params.get('utm_source') === 'qa';
const inputs = [...document.querySelectorAll('[data-biz]')];
const labels = [...document.querySelectorAll('.js-name')];
const links = [...document.querySelectorAll('a[data-wa]')];
const channel = window.FRONT?.noaChannel || 'site_other';
const arm = websiteArm(params, channel);
const messages = {
  site_ad: 'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי: ',
  site_direct: 'היי נועה, הגעתי לאתר שלך. העסק שלי: ',
  site_other: 'היי נועה, אשמח לתסריט. העסק שלי: '
};
let message = messages[channel] || messages.site_other;
if (arm === 'site_ad_a') message = 'היי נועה, הגעתי מהמודעה דרך האתר (א). העסק שלי: ';
if (arm === 'site_ad_b') message = 'היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: ';
// Someone Noa sent here from a WhatsApp conversation goes back to that same conversation: a plain greeting,
// which is not read as a new source, and the business name they already gave her is not asked for again.
const fromChat = params.get('from') === 'chat';
const backToChat = 'היי נועה, חזרתי מהאתר.';

function updateBusiness(value) {
  const name = value.trim();
  for (const input of inputs) input.value = value;
  for (const label of labels) label.textContent = name || 'העסק שלך';
  if (test) return;
  for (const link of links) {
    const url = new URL(link.href);
    url.searchParams.set('text', fromChat ? backToChat + (name ? ' העסק שלי: ' + name : '') : message + name);
    link.href = url.href;
  }
}

if (test) {
  for (const link of links) {
    link.removeAttribute('href');
    link.setAttribute('role', 'link');
    link.setAttribute('aria-disabled', 'true');
  }
  const note = document.createElement('p');
  note.className = 'qa-note';
  note.setAttribute('role', 'status');
  note.textContent = 'תצוגת בדיקה. הכפתורים לוואטסאפ לא פותחים שיחה.';
  document.querySelector('.hero-controls').after(note);
}

// The business name is required. Without it a WhatsApp button leads to the name field instead of
// opening the chat, and the click is not counted as a WhatsApp contact.
const nameNote = document.createElement('p');
nameNote.className = 'qa-note';
nameNote.setAttribute('role', 'alert');
nameNote.textContent = 'כתוב את שם העסק, ואז ממשיכים לוואטסאפ.';
const named = () => inputs.some(input => input.value.trim().length >= 2);
// On the window, before the page-wide click counters on the document see the click.
window.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-wa]');
  if (!link || !links.includes(link) || test || fromChat || named()) return;
  event.preventDefault();
  event.stopPropagation();
  const field = link === links[2] ? inputs[1] : inputs[0];
  field.setAttribute('aria-invalid', 'true');
  (field.closest('.hero-controls') || field.parentElement).after(nameNote);
  field.scrollIntoView({block: 'center'});
  field.focus({preventScroll: true});
}, true);

for (const input of inputs) {
  input.addEventListener('input', () => {
    if (named()) { nameNote.remove(); for (const field of inputs) field.removeAttribute('aria-invalid'); }
  });
  input.addEventListener('input', () => updateBusiness(input.value));
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || test) return;
    event.preventDefault();
    (input === inputs[0] ? links[0] : links[2]).click();
  });
}
updateBusiness(inputs.find(input => input.value)?.value || '');

const reel = document.getElementById('hero-reel');
const toggle = document.getElementById('hero-reel-toggle');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const connection = navigator.connection;
let visible = true;
let optedIn = false;
let userPaused = false;

function updateToggle() {
  toggle.setAttribute('aria-label', reel.paused ? 'ניגון סרטון הפתיחה' : 'השהיית סרטון הפתיחה');
  toggle.firstElementChild.textContent = reel.paused ? '▶' : 'Ⅱ';
}

function syncVideo() {
  const autoPlay = !preference.matches && !connection?.saveData &&
    !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
  if (!visible || userPaused || document.visibilityState !== 'visible' || (!optedIn && !autoPlay)) {
    reel.pause();
    return;
  }
  if (!reel.getAttribute('src')) reel.src = reel.dataset.src;
  reel.muted = true;
  reel.play().catch(updateToggle);
}

toggle.hidden = false;
toggle.addEventListener('click', () => {
  optedIn = reel.paused;
  userPaused = !optedIn;
  syncVideo();
});
reel.addEventListener('play', updateToggle);
reel.addEventListener('pause', updateToggle);
reel.addEventListener('error', () => {
  userPaused = true;
  toggle.hidden = true;
  reel.removeAttribute('src');
  reel.load();
}, { once: true });
preference.addEventListener?.('change', () => {
  optedIn = false;
  syncVideo();
});
document.addEventListener('visibilitychange', syncVideo);

const diagnostic = event => window.FRONT?.diagnostic?.(event);
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVideo();
  }, { threshold: .05 }).observe(reel);

  const targets = new Map([
    [reel, ['sample_seen']],
    [document.querySelector('.hk'), ['offer_seen']],
    [document.querySelector('#ideas h2'), ['samples_section_seen']],
    [document.querySelector('#package h2'), ['offer_seen', 'package_section_seen']],
    ...links.map(link => [link, ['wa_seen']])
  ]);
  const observer = new IntersectionObserver(entries => {
    if (document.visibilityState !== 'visible') return;
    for (const entry of entries) {
      if (entry.intersectionRatio < .5) continue;
      for (const event of targets.get(entry.target)) diagnostic(event);
      targets.delete(entry.target);
      observer.unobserve(entry.target);
    }
  }, { threshold: .5 });
  function observeVisibleTargets() {
    if (document.visibilityState !== 'visible') return;
    for (const target of targets.keys()) {
      observer.unobserve(target);
      observer.observe(target);
    }
  }
  observeVisibleTargets();
  document.addEventListener('visibilitychange', observeVisibleTargets);
} else {
  syncVideo();
}

function restoreSectionLink() {
  const aliases = new Map([
    ['#handoff', 'cta'], ['#meital', 'cta'], ['#chat-room', 'cta'], ['#brief', 'cta'],
    ['#offer-title', 'package'], ['#play', 'ideas'], ['#samples-title', 'ideas']
  ]);
  const section = aliases.get(location.hash);
  if (!section) return;
  history.replaceState(null, '', '#' + section);
  document.getElementById(section).scrollIntoView();
}
window.addEventListener('hashchange', restoreSectionLink);
restoreSectionLink();

let scrollFrame;
const milestones = new Set([25, 50, 75, 90]);
window.addEventListener('scroll', () => {
  if (scrollFrame || !milestones.size) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = null;
    if (document.visibilityState !== 'visible' || window.scrollY < 48) return;
    const depth = 100 * (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;
    for (const mark of milestones) {
      if (depth < mark) continue;
      diagnostic('scroll_' + mark);
      milestones.delete(mark);
    }
  });
}, { passive: true });

diagnostic('app_ready');

