// The customer's film, watched before it is made: full screen frames of their own business, the sounds and the words,
// their name on the closing card, and only then the price. The script itself stays readable underneath.
const node = (tag, cls, ...inside) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...inside.filter(Boolean)); return n; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const included = scene => scene.noa
  ? ['נועה אומרת את המילים האלה מול המצלמה, עם כתוביות ומוזיקה.', scene.business + ' והלוגו שלכם בסוף.', 'קובץ לאורך, שעולה ישר מהטלפון לרילס, לטיקטוק ולסטורי.', 'סבב תיקונים אחד.']
  : ['הסצנה הזאת בתנועה, עם הדמויות, הקולות, המוזיקה והכתוביות.', scene.business + ' והלוגו שלכם בסוף.', 'קובץ לאורך, שעולה ישר מהטלפון לרילס, לטיקטוק ולסטורי.', 'סבב תיקונים אחד.'];

export function play({scene, price, was, chat, pay = 'בכרטיס אשראי או בפייפאל'}, {act, onEnd = () => {}} = {}) {
  const {business, title, closing, shots, noa} = scene;
  const long = business.length > 14 || business.split(' ').some(word => word.length > 7);
  // Reading time counts too: nobody is hurried past a line.
  const time = shot => Math.max(noa ? 5 : shot.seconds - 1, 2 + [shot.see, shot.line, ...(shot.lines || [])].filter(Boolean).join(' ').split(' ').length / 3.4) * 1000;
  const bars = node('div', 'bars', ...shots.map(() => node('i', '', node('b'))), node('i', '', node('b')));
  const frames = shots.map((shot, i) => {
    const picture = Object.assign(new Image(), {src:shot.frame, alt:'', className:'pic move-' + i, decoding:'async'});
    const words = node('div', 'words');
    if (noa) words.append(...shot.lines.map(line => node('p', 'speak', line)));
    else {
      if (shot.line) words.append(node('p', 'speak', node('small', '', shot.who.replace(/[:：]+$/u, '')), '״' + shot.line + '״'));
      words.append(node('p', 'tell', shot.see));
      if (shot.hear) words.append(node('p', 'sound', '[ ' + shot.hear.replace(/\.$/u, '') + ' ]'));
    }
    return node('section', 'frame' + (noa ? ' noa' : ''), picture, words);
  });
  const name = node('p', 'end-name' + (long ? ' long' : ''), business);
  const again = Object.assign(node('button', 'again', 'לראות שוב'), {type:'button'});
  const end = node('section', 'frame end', node('div', 'end-in', name, closing && node('p', 'end-line', closing), node('p', 'end-logo', 'כאן נכנס הלוגו שלכם'), again));
  const opening = node('div', 'opening', node('p', 'opening-for', 'הסרטון של'), node('h1', long ? 'long' : '', business), title && node('p', 'opening-title', '״' + title + '״'));
  const stage = node('div', 'stage', ...frames, end, opening, bars);
  stage.setAttribute('aria-label', 'הסרטון של ' + business + ', בתמונות');

  const list = node('ul', 'gets', ...included(scene).map(line => node('li', '', line)));
  const deal = node('section', 'offer', node('h2', '', 'עכשיו עושים מזה סרטון.'), list,
    node('p', 'sum', was && node('s', '', was + ' ₪'), Object.assign(node('bdi', '', price + ' ₪'), {dir:'rtl'})),
    node('p', 'sum-note', was ? 'מחיר השקה לעשרת העסקים הראשונים. מחיר סופי.' : 'מחיר סופי.'),
    node('p', 'calm', 'עד עכשיו לא שילמתם כלום. ' + (noa ? 'כל מילה כבר קראתם, ואלה המילים שנועה תגיד.' : 'את הסיפור כבר ראיתם, וזה הסיפור שמופק.')),
    node('ol', 'steps', node('li', '', 'לוחצים ״מפיקים״.'), node('li', '', 'שם, מייל ותשלום ' + pay + '.'), node('li', '', 'הסרטון אצלכם עד 7 ימי עסקים. מכם לא צריך כלום.')),
    node('p', 'fix', 'משהו לא יושב? ', Object.assign(node('a', '', 'כתבו לי מה'), {href:chat || 'https://wa.me/'}), ', ואני מתקנת לפני שמשלמים. לא אהבתם? לא משלמים, והתסריט נשאר שלכם.'));
  let at = 0;
  const script = node('details', 'script', node('summary', '', 'התסריט המלא, במילים'), ...shots.map(shot => {
    const from = at; at += shot.seconds;
    return node('div', 'beat', noa ? null : node('b', '', 'שנייה ' + from), ...(noa ? shot.lines.map(line => node('p', '', line)) : [node('p', '', shot.see),
      shot.hear && node('p', 'dim', 'שומעים: ' + shot.hear), shot.line && node('p', '', shot.who + ': ״' + shot.line + '״')]));
  }), !noa && node('div', 'beat', node('b', '', 'סוף'), node('p', '', business + '. ' + closing)));
  const fine = node('p', 'fine', 'התמונות הן הדמיה. הפנים, המקום והפרטים בסרטון המוכן יכולים להיות שונים.');
  document.body.classList.add('watch');
  document.getElementById('film').replaceChildren(stage, node('div', 'below', deal, script, fine));

  let now = -1, timer = null, left = 0, since = 0, held = false;
  const all = [...frames, end];
  const go = next => {
    clearTimeout(timer);
    now = Math.max(0, Math.min(next, all.length - 1));
    all.forEach((frame, i) => frame.classList.toggle('on', i === now));
    [...bars.children].forEach((bar, i) => { bar.className = i < now ? 'done' : i === now ? 'run' : ''; bar.firstChild.style.animationDuration = i < shots.length ? time(shots[i]) + 'ms' : '1ms'; });
    stage.classList.toggle('finished', now === all.length - 1);
    if (now === all.length - 1) { act.classList.add('ready'); onEnd(); return; }
    left = time(shots[now]); run();
  };
  const run = () => { if (still || held || now === all.length - 1) return; since = Date.now(); clearTimeout(timer); timer = setTimeout(() => go(now + 1), left); };
  const hold = on => { if (on === held) return; held = on; stage.classList.toggle('held', on); if (on) { left -= Date.now() - since; clearTimeout(timer); } else run(); };
  again.onclick = event => { event.stopPropagation(); go(0); };
  // As in a story: a tap on the left goes on, on the right goes back, and a long press holds the picture.
  let pressed = 0;
  stage.addEventListener('pointerdown', () => { pressed = Date.now(); hold(true); });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(name, () => hold(false));
  stage.addEventListener('click', event => {
    if (event.target.closest('button') || now < 0 || Date.now() - pressed > 350) return;
    go(event.clientX < innerWidth * .68 ? now + 1 : now - 1);
  });
  addEventListener('keydown', event => { if (event.key === 'ArrowLeft') go(now + 1); else if (event.key === 'ArrowRight') go(now - 1); });
  addEventListener('scroll', () => { if (scrollY > innerHeight * .25) act.classList.add('ready'); hold(scrollY > innerHeight * .5); }, {passive:true});
  document.addEventListener('visibilitychange', () => hold(document.hidden));
  // The film opens on its first frame with the name over it, and starts once that frame has arrived.
  frames[0].classList.add('on');
  const begin = () => setTimeout(() => { stage.classList.add('started'); go(0); }, still ? 0 : 2300);
  frames[0].firstChild.decode().then(begin, begin);
  return {go, stage};
}
