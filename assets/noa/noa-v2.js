const byId = id => document.getElementById(id);
const test = new URLSearchParams(location.search).get('test') === '1';
const storeKey = test ? 'front-noa-speaker-trial-v2' : 'front-noa-speaker-v2';
let state;
try { state = JSON.parse(sessionStorage.getItem(storeKey)); } catch {}
const fresh = () => ({session:crypto.randomUUID(), turns:[], pending:null, leadRef:crypto.randomUUID()});
if (!state || !Array.isArray(state.turns)) state = fresh();
const save = () => { try { sessionStorage.setItem(storeKey, JSON.stringify(state)); } catch {} };
const log = byId('log'), notice = byId('notice'), msg = byId('msg'), lead = byId('lead');
let busy = false;
function bubble(text,mine=false) {
  const p=document.createElement('p');
  p.className='bubble'+(mine?' mine':''); p.textContent=text; log.append(p);
}
function render() {
  log.replaceChildren();
  if (!state.turns.length && !state.pending) bubble('ביקשתי שם של עסק. אני עדיין סקרנית. מה שלך?');
  for (const turn of state.turns) {bubble(turn.message,true);bubble(turn.reply);}
  if(state.pending) bubble(state.pending.message,true);
  byId('reset').hidden=!state.turns.length&&!state.pending;
  log.scrollTop=log.scrollHeight;
}
async function talk(raw) {
  const message=raw.trim();
  if (busy || !message) return;
  window.FRONT?.diagnostic?.('agent_requested');
  if (!state.pending || state.pending.message!==message) state.pending={id:crypto.randomUUID(),message};
  save(); render(); busy=true; byId('send').disabled=true; byId('reset').disabled=true;
  notice.textContent='נועה כותבת…'; msg.value='';
  try {
    const res=await fetch('/api/noa/chat',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({session:state.session,...state.pending}),signal:AbortSignal.timeout(37000)});
    if(!res.ok) throw new Error(String(res.status));
    const data=await res.json();
    if(data.engine!=='model' || typeof data.reply!=='string'||!data.reply) throw new Error('empty');
    window.FRONT?.diagnostic?.('agent_ui_ready');
    state.turns.push({message,reply:data.reply,engine:data.engine}); state.turns=state.turns.slice(-12);
    state.pending=null; notice.textContent='';
    if(!lead.elements.message.matches(':focus')) lead.elements.message.value='הכיוון לסרטון עם נועה ב־590 ₪:\n'+data.reply;
  } catch(e) {
    window.FRONT?.diagnostic?.('agent_load_failed');
    msg.value=message;
    notice.textContent=e.message==='429'?'יש כרגע הרבה הודעות. אפשר לנסות שוב בעוד דקה.':'ההודעה נשמרה כאן. החיבור לנועה נקטע, אפשר ללחוץ שוב על שליחה.';
  } finally {
    busy=false;byId('send').disabled=false;byId('reset').disabled=false;save();render();
  }
}
byId('chat').addEventListener('submit', e=>{e.preventDefault();talk(msg.value);});
msg.addEventListener('keydown',event=>{
  if(event.key==='Enter' && !event.shiftKey && !event.isComposing) {event.preventDefault();byId('chat').requestSubmit();}
});
byId('reset').addEventListener('click',()=>{if(busy)return;state=fresh();msg.value='';notice.textContent='';lead.elements.message.value='מסלול נועה ב־590 ₪';save();render();msg.focus();});
const scenes = [
  '״מה קרה אתמול על הספה זה בינינו. הכתם של היין קצת פחות דיסקרטי.״',
  '״אני בפיג׳מה. אתה עם ארגז כלים. לפני שהשכנים יסיקו מסקנות, אתה יכול לפתוח לי את הדלת?״',
  '״הוא הבטיח להביא לי משהו חם למיטה. זה קרואסון שקדים. בדיעבד, בחירה נכונה.״'
];
document.querySelectorAll('[data-scene]').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  byId('line').textContent=scenes[Number(button.dataset.scene)];
}));
const loop=byId('loop'), film=byId('film'), cinema=byId('cinema'), pause=byId('pause');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let wantMotion=!motion.matches && !navigator.connection?.saveData, inView=true;
function syncMotion(){
  if(!wantMotion||!inView||document.hidden||cinema.open){loop.pause();return;}
  if(!loop.getAttribute('src'))loop.src='/assets/noa/media-v2/hero-loop.mp4';
  loop.play().catch(()=>{});
}
function labelMotion(){
  pause.textContent=loop.paused?'▷':'Ⅱ';
  pause.setAttribute('aria-label',loop.paused?'הפעלת התנועה':'עצירת התנועה');
  pause.setAttribute('aria-pressed',String(loop.paused));
}
pause.hidden=false;
pause.addEventListener('click',()=>{wantMotion=loop.paused;syncMotion();labelMotion();});
loop.addEventListener('play',labelMotion);loop.addEventListener('pause',labelMotion);
new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;syncMotion();}).observe(loop);
document.addEventListener('visibilitychange',syncMotion);
motion.addEventListener('change',e=>{wantMotion=!e.matches;syncMotion();});
byId('play').addEventListener('click',()=>{cinema.showModal();syncMotion();film.play().catch(()=>{});});
byId('closefilm').addEventListener('click',()=>cinema.close());
cinema.addEventListener('click',e=>{if(e.target===cinema)cinema.close();});
cinema.addEventListener('close',()=>{film.pause();syncMotion();byId('play').focus({preventScroll:true});});
const header=document.querySelector('.top');
const updateHeader=()=>header.classList.toggle('on',window.scrollY>24);
window.addEventListener('scroll',updateHeader,{passive:true});updateHeader();labelMotion();
function showHandoff(){if(location.hash==='#handoff')byId('handoff').open=true;}
window.addEventListener('hashchange',showHandoff);showHandoff();
if(location.hash==='#meital'){history.replaceState(null,'',location.pathname+location.search+'#chat-room');byId('chat-room').scrollIntoView();}
const latest=state.turns.at(-1);
lead.elements.message.value=latest?'הכיוון לסרטון עם נועה ב־590 ₪:\n'+latest.reply:'אשמח לשמוע מאלון על סרטון עם נועה ב־590 ₪.';
lead.addEventListener('submit',async e=>{
  e.preventDefault();const button=lead.querySelector('button'), status=byId('leadstatus');
  if(test){status.textContent='זאת שיחת בדיקה. הפרטים נשארו אצלך ולא נשלחו.';return;}
  button.disabled=true;status.textContent='שולחים…';
  try {
    const d=new FormData(lead);
    const res=await fetch('/api/support',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
      kind:'contact',source:'noa',client_ref:state.leadRef,name:d.get('name'),phone:d.get('phone'),contact_consent:true,
      message:'מסלול נועה · 590 ₪\n'+d.get('message')})});
    if(!res.ok)throw new Error();
    status.textContent='הבקשה התקבלה בסטודיו. אלון יחזור אליך בכתב.';lead.hidden=true;
  }catch{status.textContent='הבקשה לא אושרה. אפשר לנסות לשלוח שוב.';button.disabled=false;}
});
if(test) byId('leadstatus').textContent='במצב הבדיקה לא נשלחת פנייה לאלון.';
if(state.pending){msg.value=state.pending.message;notice.textContent='אפשר ללחוץ על שליחה כדי להמשיך.';}
render();

window.FRONT?.diagnostic?.('app_ready');
