// Films play silently while they are on the screen and load only then; a tap gives them sound. The bar with the one
// button shows between the first screen and the last. Without this file the page still reads and leads back to the chat.
{
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const videos = [...document.querySelectorAll('video[data-src]')];
  const start = video => { if (!video.src) video.src = video.dataset.src; video.play().catch(() => {}); };
  const seen = new IntersectionObserver(entries => entries.forEach(({target, intersectionRatio:part}) => {
    if (part >= .6 && !calm) start(target); else if (part < .3) { target.pause(); hush(target); }
  }), {threshold:[0,.3,.6]});
  const hush = video => { const b = video.nextElementSibling; video.muted = true; if (b?.matches('.sound')) { b.textContent = 'להפעיל קול'; b.setAttribute('aria-pressed', 'false'); } };
  videos.forEach(video => {
    seen.observe(video);
    const button = video.nextElementSibling;
    video.addEventListener('click', () => { if (button?.matches('.sound')) button.click(); else if (video.paused) start(video); else video.pause(); });
    if (!button?.matches('.sound')) return;
    button.addEventListener('click', () => {
      const on = video.muted;
      videos.forEach(hush);
      if (on) { video.muted = false; video.currentTime = 0; start(video); button.textContent = 'להשתיק'; button.setAttribute('aria-pressed', 'true'); }
    });
  });
  const bar = document.getElementById('bar'), ends = new Set();
  const edges = new IntersectionObserver(entries => {
    entries.forEach(({target, isIntersecting}) => ends[isIntersecting ? 'add' : 'delete'](target));
    bar.classList.toggle('on', !ends.size);
  });
  document.querySelectorAll('.go:not(.slim)').forEach(link => edges.observe(link));
  const rise = new IntersectionObserver(entries => entries.forEach(({target, isIntersecting}) => { if (isIntersecting) { target.classList.add('up'); rise.unobserve(target); } }), {rootMargin:'0px 0px -12% 0px'});
  if (!calm) { document.documentElement.classList.add('moves'); document.querySelectorAll('.gap p,.critics figure,.credits dl>div,.said,.voice,.numbers p,.lightbox').forEach(el => rise.observe(el)); }
}
