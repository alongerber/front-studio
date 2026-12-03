export async function showWorkshop(own,order) {
  const get=id=>document.getElementById(id);
  const panel=get('workshop'),form=get('work-form'),message=get('work-message');
  const approve=get('work-approve'),status=get('work-status'),log=get('work-log');
  let state=null, pending=null, busy=false;
  panel.hidden=false;
  function render() {
    log.replaceChildren();
    for (const turn of state.turns) {
      for (const [who,body] of [['אתם',turn.message],['נועה',turn.reply]]) {
        const p=document.createElement('p'),name=document.createElement('strong');
        name.textContent=who+' · ';p.append(name,document.createTextNode(body));log.append(p);
      }
    }
    log.scrollTop=log.scrollHeight;
    get('work-draft').value=state.draft;
    get('work-draft').readOnly=state.approved||busy;
    form.hidden=approve.hidden=state.approved;
    approve.disabled=busy||state.approved;
    if(state.approved) status.textContent='הבריף אושר ונשמר להפקה. התסריט יישלח אליך לאישור.';
  }
  async function refresh() {
    state=await window.FRONT.api('/api/noa/workshop?order_id='+encodeURIComponent(own.order_id),null,{token:own.token});
    render();
  }
  async function send(action) {
    if(busy||!state||state.approved) return;
    const value=message.value.trim(), edited=get('work-draft').value.trim();
    if (!edited) {status.textContent='צריך לכתוב כיוון לסרטון לפני ההמשך.';return;}
    if(action==='talk' && !value) return;
    if(action==='talk' && (pending?.message!==value || pending?.draft!==edited)) pending={id:crypto.randomUUID(),message:value,draft:edited};
    busy=true;approve.disabled=true;form.querySelector('button').disabled=true;message.readOnly=true;get('work-draft').readOnly=true;
    status.textContent=action==='talk'?'נועה כותבת…':'שומרת את הבריף…';
    let preserveEdit=true;
    try {
      state=await window.FRONT.api('/api/noa/workshop',{...own,action,revision:state.revision,draft:edited,...(action==='talk'?pending:{})},{timeout:36000});
      preserveEdit=false;
      if(action==='talk') {message.value='';pending=null;}
      status.textContent='';
    } catch(e) {
      if(e.status===409) {
        await refresh().then(()=>{preserveEdit=false;}).catch(()=>{});
        status.textContent='הבריף התעדכן. אפשר לקרוא את הגרסה האחרונה ולהמשיך.';
      } else status.textContent='השמירה לא אושרה. אפשר לנסות שוב עם אותו הטקסט.';
    } finally {
      busy=false;message.readOnly=false;form.querySelector('button').disabled=false;render();if(preserveEdit && !state.approved) get('work-draft').value=edited;
    }
  }
  form.onsubmit=e=>{e.preventDefault();send('talk');};
  approve.onclick=()=>send('approve');
  if(order.brief_done) {state={turns:[],draft:order.brief?.liked_direction||order.brief?.promote||'',approved:true};render();}
  try {await refresh();} catch {status.textContent='טעינת הבריף התעכבה. אפשר לרענן את עמוד ההזמנה.';}
}
