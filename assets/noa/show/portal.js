import { sceneSlide } from './scene-order.js';
const el=id=>document.getElementById(id);
const show=(id,condition)=>{el(id).hidden=!condition;};
const text=(id,value)=>{el(id).textContent=value;};
const tell=message=>text('portal-msg',message);
const stateCopy={
  ready_for_production:['התשלום התקבל','התסריט שמור. ההזמנה ממתינה להפקה.'],
  in_production:['הסרטון בהפקה','אנחנו עובדים על הסרטון לפי התסריט שאישרת.'],
  quality_check:['הסרטון בבקרת איכות','אנחנו בודקים את הקול, הכתוביות, התמונה והפרטים של העסק.'],
  delivered:['הסרטון שלך מוכן','אפשר לצפות כאן, להוריד ולתת אישור סופי.'],
  revisions:['ההערות התקבלו','אנחנו עובדים על התיקונים. הגרסה הקודמת עדיין זמינה לצפייה.'],
  completed:['ההפקה הושלמה','אפשר לחזור לכאן לצפייה ולהורדה.']
};
const formatDay=day=>new Date(day+'T12:00:00Z').toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jerusalem'});
const wa=text=>'https://wa.me/972559501280?text='+encodeURIComponent(text);
function timeline(p) {
  const steps=['תסריט','תשלום','חומרים','הפקה','בדיקה','מסירה'];
  let current=p.stage==='ready_for_production'?(p.materialsDone?3:2):
    ({in_production:3,quality_check:4,delivered:5,revisions:3,completed:6})[p.stage]??2;
  if(p.stage==='revisions') steps[3]='תיקונים';
  el('timeline').replaceChildren(...steps.map((label,i)=>{
    const li=document.createElement('li');
    li.textContent=label;
    if(i<current)li.className='done';
    if(i===current)li.setAttribute('aria-current','step');
    return li;
  }));
}
function data64(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=reject;
    reader.readAsDataURL(blob);
  });
}
export function showProduction(data,own) {
  const p=data.portal;
  document.body.classList.add('customer');
  show('production',true);
  el('production').prepend(el('order-ref'));
  const copy=[...(stateCopy[p.stage]||[p.label,'התשלום התקבל. אפשר לפנות אלינו בכל שאלה.'])];
  text('heading',p.approved?'הסרטון אושר':copy[0]);
  const roast=data.offer==='roast';
  if(roast&&p.stage==='quality_check')copy[1]='אנחנו בודקים את הקול, הכתוביות והתמונה.';
  if(roast&&['ready_for_production','in_production'].includes(p.stage))copy[1]='הרוסט המלא נבנה על הטעימה שאישרת.';
  text('status',p.delayed?'ממתינים לחומרים או לאישור ממך. אפשר לברר מה חסר עם הסטודיו.':copy[1]);
  text('eta',p.delayed?'יעד המסירה יעודכן בסיום ההמתנה':p.due?'מסירה ראשונה משוערת · '+formatDay(p.due):'');
  show('eta',!data.delivery_url && !!p.due);
  timeline(p);
  el('contact-owner').href=wa('אשמח לדבר עם הסטודיו לגבי הזמנה '+data.order_id);
  document.querySelector('.order-help').href=el('contact-owner').href;
  if(roast)el('another').remove();
  else {
  el('another').textContent='בקשת סרטון נוסף לאותו עסק';
  el('another').onclick=()=>location.assign(wa('אשמח לדבר עם הסטודיו על סרטון נוסף לעסק '+(data.brief.business_name||'')+' לפי הזמנה '+data.order_id+'. הרעיון החדש שלי הוא '));
  }
  show('document',!!p.document);
  if(p.document) text('document-ref','מסמך חשבונאי מס׳ '+p.document);
  if(p.documentUrl){el('document-link').href=p.documentUrl;show('document-link',true);}
  // After delivery: a second film with the same characters while it is open, and a line to pass on to a friend.
  const offerLink=(id,words,label,href)=>{const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label;el(id).replaceChildren(words+' ',a);show(id,true);};
  if(p.again) offerLink('next-again','סרטון שני עם אותן דמויות: '+Number(p.again.amount)+' ₪, עד '+formatDay(p.again.until.slice(0,10))+'.','לבקש תסריט בחינם',p.again.link);
  if(p.friend) offerLink('next-friend','חבר עם עסק? כשההזמנה שלו משולמת, יורדים '+Number(p.friend.amount)+' ₪ מהסרטון הבא שלכם.','הקישור להעברה',p.friend.link);
  show('next',!!(p.again||p.friend));
  const post=body=>window.FRONT.api('/api/noa/portal',{order_id:own.order_id,...body},{token:own.token,timeout:40000});
  let busy=false;
  async function run(fn) {
    if(busy)return;
    busy=true;
    const controls=document.querySelectorAll('#production button,#production input,#production textarea,#refresh,#another');
    controls.forEach(node=>node.disabled=true);
    tell('שומר…');
    try { await fn(); }
    catch(e) {
      const errors={format:'סוג הקובץ לא נתמך. יש לבחור תמונה או סרטון מהרשימה.',
        upload_limit:'חריגה מהמכסה או ששלב החומרים נסגר. בדקו את מצב ההזמנה.',
        changed:'מצב ההזמנה השתנה או שהעלאה טרם הושלמה. יש לרענן לפני פעולה נוספת.',
        size:'בחרו קובץ תקין עד 25 מ״ב.',not_found:'הקישור אינו בתוקף. אפשר לבקש קישור חדש מהסטודיו.'};
      tell(errors[e.message]||'השמירה לא אומתה. בדקו את מצב ההזמנה לפני ניסיון נוסף.');
      el('portal-msg').scrollIntoView({block:'nearest'});
    } finally { controls.forEach(node=>node.disabled=false);busy=false; }
  }
  const files=p.files;
  const unfinished=p.unfinished||[];
  function list(){
    el('file-list').replaceChildren(...files.concat(unfinished).map(file=>{
      const li=document.createElement('li');
      const remove=document.createElement('button');
      remove.type='button'; remove.className='text-button'; remove.textContent='הסרה';
      remove.onclick=()=>run(async()=>{
        await post({action:'remove',id:file.id});
        const group=unfinished.includes(file)?unfinished:files;
        group.splice(group.indexOf(file),1);list();tell('הקובץ הוסר.');
      });
      li.append(file.name,unfinished.includes(file)?' · העלאה לא הושלמה. להסיר ולנסות שוב. ':' ',remove);return li;
    }));
    text('materials-done',slide?'הכול נכון, אפשר להתחיל':files.length?'סיימתי לצרף חומרים':'אין לי חומרים, אפשר להתקדם');
  }
  show('materials',p.canUpload);
  // Only the film of the thief ad has a slide to fill in; Noa's own film keeps this page as it was.
  const slide=p.slide&&(p.canUpload||p.materialsDone)?sceneSlide(p.slide,p.canUpload):null;
  if(p.canUpload) {
    list();
    el('files').onchange=()=>{
      const selected=[...el('files').files];
      el('files').value='';
      if(!selected.length)return;
      run(async()=>{
        for(const file of selected) {
          const {id,chunk}=await post({action:'start',name:file.name,size:file.size});
          try {
            for(let pos=0;pos<file.size;pos+=chunk){
              tell('העלאת '+file.name+' · '+Math.round(100*pos/file.size)+'%');
              await post({action:'part',id,part:pos/chunk,data:await data64(file.slice(pos,pos+chunk))});
            }
          } catch(e) {
            await post({action:'remove',id}).catch(()=>{});throw e;
          }
          files.push({id,name:file.name,size_bytes:file.size});list();
        }
        tell('הקבצים נשמרו. לסיום יש ללחוץ על ״'+el('materials-done').textContent+'״.');
      });
    };
    el('materials-done').onclick=()=>run(async()=>{
      await post({action:'materials',note:el('material-note').value,...(slide?{slide:slide()}:{})});location.reload();
    });
  } else if(p.materialsDone || files.length) {
    text('material-summary',[files.length?'חומרים שנשמרו · '+files.map(f=>f.name).join(', '):p.slide?'לא צורפו קבצים':'בחרת להתקדם ללא קבצים',p.note].filter(Boolean).join('\n'));
    show('material-summary',true);
  }
  if(!data.delivery_url)return;
  show('film',true);
  const player=el('player'),link=el('download');
  player.onerror=()=>text('video-hint','הנגן לא הצליח לפתוח את הסרטון. נסו פתיחה בחלון חדש או פנו לסטודיו.');
  player.src=link.href=el('open-film').href=data.delivery_url;
  link.onclick=async e=>{
    e.preventDefault();
    text('video-hint','מכין הורדה…');
    try{
      const res=await fetch(link.href,{referrerPolicy:'no-referrer',credentials:'omit'});
      if(!res.ok||/^(text\/|application\/json)/i.test(res.headers.get('content-type')||''))throw Error();
      const a=document.createElement('a');
      a.href=URL.createObjectURL(await res.blob());a.download='FRONT-'+data.order_id+'.mp4';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);text('video-hint','');
    }catch{text('video-hint','להורדה מהמקור, בחרו בפתיחה בחלון חדש ואז בהורדה מתפריט הנגן.');}
  };
  show('review',p.stage==='delivered');
  show('notes-panel',!p.revision);show('used-round',!!p.revision);
  show('submitted',!!p.revision);text('submitted-copy',p.revision);
  const notes=el('notes');
  el('stamp').onclick=()=>{
    player.pause();
    const t=Math.floor(player.currentTime);
    const stamp='['+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+'] ';
    if(notes.value.length+stamp.length+1>1600)return tell('אין מקום לחותמת נוספת.');
    notes.value+=(notes.value?'\n':'')+stamp;
    notes.focus();notes.setSelectionRange(notes.value.length,notes.value.length);
  };
  el('submit-notes').onclick=()=>{
    if(!notes.value.replace(/\[\d+:\d+\]/g,'').trim())return tell('כתבו מה לשנות לפני השליחה.');
    if(confirm('לשלוח את כל ההערות יחד? זו בקשת התיקונים הכלולה בהזמנה.'))
      run(async()=>{await post({action:'revision',version:p.version,notes:notes.value});location.reload();});
  };
  el('approve-film').onclick=()=>{
    if(confirm('לאשר את הגרסה הסופית ולסיים את ההפקה?'))
      run(async()=>{await post({action:'approve',version:p.version});location.reload();});
  };
}
