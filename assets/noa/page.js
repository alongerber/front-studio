const byId = id => document.getElementById(id);
const test = new URLSearchParams(location.search).get('test') === '1';
const storeKey = test ? 'front-noa-private-trial' : 'front-noa-dialog';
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
  const rehearsal=state.turns.at(-1)?.engine==='rehearsal';
  byId('modeinfo').hidden=!rehearsal;
  if (!state.turns.length && !state.pending) bubble('אני מיטל. מה העסק שלך? נראה מה נועה יכולה להגיד עליו.');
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
  notice.textContent='מיטל כותבת…'; msg.value='';
  try {
    const res=await fetch('/api/noa/chat',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({session:state.session,...state.pending}),signal:AbortSignal.timeout(37000)});
    if(!res.ok) throw new Error(String(res.status));
    const data=await res.json();
    if(typeof data.reply!=='string'||!data.reply) throw new Error('empty');
    window.FRONT?.diagnostic?.('agent_ui_ready');
    state.turns.push({message,reply:data.reply,engine:data.engine}); state.turns=state.turns.slice(-12);
    state.pending=null; notice.textContent='';
    if(!lead.elements.message.matches(':focus')) lead.elements.message.value='הכיוון לסרטון עם נועה ב־590 ₪:\n'+data.reply;
  } catch(e) {
    window.FRONT?.diagnostic?.('agent_load_failed');
    msg.value=message;
    notice.textContent=e.message==='429'?'יש כרגע הרבה הודעות. אפשר לנסות שוב בעוד דקה.':'ההודעה נשמרה כאן. החיבור למיטל נקטע, אפשר ללחוץ שוב על שליחה.';
  } finally {
    busy=false;byId('send').disabled=false;byId('reset').disabled=false;save();render();
  }
}
byId('chat').addEventListener('submit', e=>{e.preventDefault();talk(msg.value);});
byId('start').addEventListener('submit', e=>{
  e.preventDefault(); if(busy)return;
  const business=byId('business').value.trim(); if(!business)return;
  location.hash='meital'; talk('העסק שלי: '+business+'. איזו פתיחה נועה יכולה לתת לו?');
});
byId('reset').addEventListener('click',()=>{if(busy)return;state=fresh();msg.value='';notice.textContent='';lead.elements.message.value='מסלול נועה ב־590 ₪';save();render();msg.focus();});
byId('play').addEventListener('click',async()=>{
  const film=byId('film'), frame=film.closest('figure');
  film.controls=true;frame.classList.add('playing');byId('play').hidden=true;
  try {await film.play();} catch {byId('play').hidden=false;film.controls=false;frame.classList.remove('playing');}
});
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
