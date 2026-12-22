const id = value => document.getElementById(value);
const query = new URLSearchParams(location.search);
const test = query.get('test') === '1' || query.get('utm_source') === 'qa';
const channel = window.FRONT?.noaChannel || 'site_other';
const taggedArm = query.get('utm_content') === 'noa_hook_a' ? 'site_ad_a' : query.get('utm_content') === 'noa_hook_b' ? 'site_ad_b' : null;
const sourceChannel = channel === 'site_ad' && query.get('utm_campaign') === 'front_noa_website' && /^\d{5,22}$/.test(query.get('ad_id') || '') && taggedArm ? taggedArm : channel;
const entryMessages = {
  site_ad: 'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי: ',
  site_ad_a: 'היי נועה, הגעתי מהמודעה דרך האתר (א). העסק שלי: ',
  site_ad_b: 'היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: ',
  site_direct: 'היי נועה, הגעתי לאתר שלך. העסק שלי: ',
  site_other: 'היי נועה, אשמח לתסריט. העסק שלי: '
};
for (const link of document.querySelectorAll('a[data-wa]')) {
  if (test) {
    link.removeAttribute('href');
    link.setAttribute('role', 'link');
    link.setAttribute('aria-disabled', 'true');
    continue;
  }
  const url = new URL(link.href);
  url.searchParams.set('text', entryMessages[sourceChannel] || entryMessages.site_other);
  link.href = url.href;
}
if (test) {
  const label = document.createElement('p');
  label.className = 'qa-note';
  label.setAttribute('role', 'status');
  label.textContent = 'תצוגת בדיקה. הקישורים לוואטסאפ לא פותחים שיחה.';
  document.querySelector('.mast-actions').after(label);
}

const reel = id('hero-reel'), reelButton = id('hero-reel-toggle');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let replayRequested = false, canPlayReel = false;
function updateReelButton() {
  reelButton.setAttribute('aria-label', reel.paused ? 'ניגון לולאת הפתיחה' : 'השהיית לולאת הפתיחה');
  reelButton.firstElementChild.textContent = reel.paused ? '▶' : 'Ⅱ';
}
function startReel() {
  if (!reel.getAttribute('src')) reel.src = reel.dataset.src;
  reel.muted = true;
  reel.play().catch(updateReelButton);
}
if (typeof reel.play === 'function') {
  reelButton.hidden = false;
  reel.addEventListener('play', updateReelButton);
  reel.addEventListener('pause', updateReelButton);
  reel.addEventListener('error', () => {
    reelButton.hidden = true;
    reel.removeAttribute('src');
    reel.load();
  }, {once:true});
  reelButton.addEventListener('click', () => {
    replayRequested = reel.paused;
    if (replayRequested) startReel(); else reel.pause();
  });
  reduceMotion.addEventListener?.('change', () => {
    if (reduceMotion.matches) { replayRequested = false; reel.pause(); }
  });
  let visible = true;
  function syncReel() {
    if (!visible || document.visibilityState !== 'visible' || document.querySelector('#cinema').open) {
      reel.pause();
    } else if (replayRequested || (canPlayReel && !reduceMotion.matches && !navigator.connection?.saveData)) {
      startReel();
    }
  }
  // Keep the static poster on poor connections and until the critical layout has painted.
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncReel(); }, {threshold:.05}).observe(reel);
  }
  document.addEventListener('visibilitychange', syncReel);
  window.addEventListener('load', () => {
    if (!reduceMotion.matches && !navigator.connection?.saveData && !['slow-2g','2g','3g'].includes(navigator.connection?.effectiveType)) {
      canPlayReel = true; syncReel();
    }
  }, {once:true});
  reelButton.addEventListener('click', () => { canPlayReel = false; });
  id('cinema').addEventListener('close', syncReel);
}

const choices = document.querySelector('.cut-choices');
const tabs = [...choices.querySelectorAll('a')];
const panels = tabs.map(tab => id(tab.hash.slice(1)));
choices.setAttribute('role', 'tablist');
function selectCut(index) {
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
const videos = [...cinema.querySelectorAll('video')];
let opener, startTimer;
const demo = id('hero-demo');
if ('IntersectionObserver' in window) {
  const targets = new Map([[demo, 'sample_seen'], [document.querySelector('.mast-kicker'), 'offer_seen'],
    [id('samples-title'), 'samples_section_seen'], [id('offer-title'), 'package_section_seen']]);
  for (const link of document.querySelectorAll('a[data-wa]')) targets.set(link, 'wa_seen');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (document.visibilityState !== 'visible' || entry.intersectionRatio < .5) continue;
      window.FRONT?.diagnostic?.(targets.get(entry.target));
      targets.delete(entry.target); observer.unobserve(entry.target);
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
id('other-demo').addEventListener('click', () => cinema.close());
for (const video of videos) {
  const kind = video.id === 'film' ? 'main' : 'sample';
  video.addEventListener('timeupdate', () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    let seconds = 0;
    for (let i = 0; i < video.played.length; i++) seconds += video.played.end(i) - video.played.start(i);
    // Diagnostic signals dedupe by type and page load, not visitor; seeking alone does not count.
    if (seconds >= 3) window.FRONT?.diagnostic?.(kind + '_3s');
    for (const mark of [25,50,75]) if (seconds >= (mark / 100) * video.duration) window.FRONT?.diagnostic?.(kind + '_' + mark);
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
    for (const video of videos) video.hidden = video !== player;
    cinema.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    delete player.dataset.started;
    player.currentTime = 0;
    cinema.showModal();
    reel.pause();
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
  opener?.focus({preventScroll: true});
});
function openLinkedSection() {
  const old = { '#handoff':'brief', '#meital':'chat-room', '#offer-title':'package' };
  const target = old[location.hash];
  if (target) {
    history.replaceState(null, '', location.pathname + location.search + '#' + target);
    id(target).scrollIntoView();
  }
}
window.addEventListener('hashchange', openLinkedSection);
openLinkedSection();

// Scroll is content depth reached, not a person or proof of reading. The first screen alone isn't a scroll.
let scrollFrame;
const milestones = new Set([25,50,75,90]);
window.addEventListener('scroll', () => {
  if (scrollFrame || !milestones.size) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = null;
    if (document.visibilityState !== 'visible' || window.scrollY < 48) return;
    const depth = 100 * (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;
    for (const mark of milestones) if (depth >= mark) {
      window.FRONT?.diagnostic?.('scroll_' + mark);
      milestones.delete(mark);
    }
  });
}, {passive:true});
window.FRONT?.diagnostic?.('app_ready');
