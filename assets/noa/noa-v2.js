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
let editedBrief = false;
lead.elements.message.addEventListener('input', () => { editedBrief = true; });
const continueOffer = byId('continue-offer');
continueOffer?.addEventListener('click', () => { byId('handoff').open = true; });
function bubble(text,mine=false) {
  const p=document.createElement('p');
  p.className='bubble'+(mine?' mine':''); p.textContent=text; log.append(p);
}
function render() {
  log.replaceChildren();
  if (!state.turns.length && !state.pending) bubble('מה מוכרים אצלך? אפשר לענות כמו שמסבירים לחבר. את הניסוח לפרסומת תשאירו לי.');
  for (const turn of state.turns) {bubble(turn.message,true);bubble(turn.reply);}
  if(state.pending) bubble(state.pending.message,true);
  byId('reset').hidden=!state.turns.length&&!state.pending;
  if (continueOffer) continueOffer.hidden = !state.turns.length || lead.hidden;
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
    if (!editedBrief && !lead.elements.message.matches(':focus')) lead.elements.message.value = briefFor(data.reply);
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
byId('reset').addEventListener('click',()=>{if(busy)return;state=fresh();editedBrief=false;msg.value='';notice.textContent='';lead.elements.message.value='מסלול נועה ב־590 ₪';save();render();msg.focus();});
const scenes = [
  { stock: byId('stock').textContent, line: byId('line').textContent },
  { stock: '״שירותי מנעולנות ופתיחת דלתות.״', line: '״יש מפתח רזרבי אצל האקס שלי. לפני שאני כותבת לו ׳ער?׳, כמה עולה לפתוח דלת?״' },
  { stock: '״מאפים טריים היישר מהתנור.״', line: '״קניתי שישה קרואסונים לאורחים. עכשיו אני צריכה לקנות שישה קרואסונים לאורחים.״' }
];
const choices = [...document.querySelectorAll('[data-scene]')];
for (const button of choices) {
  button.addEventListener('click', () => {
    const scene = scenes[Number(button.dataset.scene)];
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
    byId('stock').textContent = scene.stock;
    byId('line').textContent = scene.line;
  });
}
for (const link of document.querySelectorAll('[data-compose]')) {
  link.addEventListener('click', () => msg.focus({ preventScroll: true }));
}
const film = byId('film');
const cinema = byId('cinema');
const play = byId('play');
play.addEventListener('click', () => {
  cinema.showModal();
  film.play().catch(() => {});
});
byId('closefilm').addEventListener('click', () => cinema.close());
cinema.addEventListener('click', event => {
  if (event.target === cinema) cinema.close();
});
cinema.addEventListener('close', () => {
  film.pause();
  play.focus({ preventScroll: true });
});
function showHandoff(){if(location.hash==='#handoff')byId('handoff').open=true;}
window.addEventListener('hashchange',showHandoff);showHandoff();
if(location.hash==='#meital'){history.replaceState(null,'',location.pathname+location.search+'#chat-room');byId('chat-room').scrollIntoView();}
const briefFor = reply => ('הכיוון לסרטון עם נועה ב־590 ₪:\n' + reply).slice(0, lead.elements.message.maxLength);
const latest=state.turns.at(-1);
lead.elements.message.value=latest?briefFor(latest.reply):'אשמח לשמוע מאלון על סרטון עם נועה ב־590 ₪.';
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
    status.textContent='הבקשה התקבלה בסטודיו. אלון יחזור אליך בכתב.';lead.hidden=true;if (continueOffer) continueOffer.hidden=true;
  }catch{status.textContent='הבקשה לא אושרה. אפשר לנסות לשלוח שוב.';button.disabled=false;}
});
if(test) byId('leadstatus').textContent='במצב הבדיקה לא נשלחת פנייה לאלון.';
if(state.pending){msg.value=state.pending.message;notice.textContent='אפשר ללחוץ על שליחה כדי להמשיך.';}
render();

window.FRONT?.diagnostic?.('app_ready');
