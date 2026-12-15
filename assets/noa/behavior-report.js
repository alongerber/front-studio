import {sections,actions,examples,scrollLevels,timeLevels,filmLevels,coverLevels} from './behavior-core.js';
const names={hero:'פתיח וסרטון',process:'איך זה עובד',value:'התועלת',industries:'דוגמאות עסקים',benefits:'הסרת התנגדויות',price:'ההצעה והמחיר',fit:'למי מתאים',final:'הנעה לפעולה בסוף',footer:'תחתית הדף',nav:'תסריט חינם (תפריט עליון)',hero_cta:'תסריט חינם (פתיח)',price_cta:'תסריט חינם (מחיר)',final_cta:'תסריט חינם (סוף)',hero_input:'שדה שם עסק (פתיח)',final_input:'שדה שם עסק (סוף)',mechanic:'מוסך',bakery:'מאפייה',salon:'מספרה',boutique:'בוטיק',lock:'מנעולן',privacy:'מדיניות פרטיות',accessibility:'נגישות'};
const el=id=>document.getElementById(id);
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const f=v=>v===null?'לא נרשם':Number(v).toLocaleString('he-IL',{maximumFractionDigits:1});
const ratio=(a,b)=>a===null||!b?null:a/b*100;
const percent=(a,b)=>{const p=ratio(a,b);return p===null?'—':f(p)+'%';};
const seconds=v=>v===null?'לא נרשם':f(v)+' שנ׳';
let data=[],qaOnly=false;
function fillSelect(id,values,label){const e=el(id),prev=e.value;e.replaceChildren(new Option(label,'all'),...values.map(([k,name])=>new Option(name,k)));if([...e.options].some(o=>o.value===prev))e.value=prev;}
function drawProgress(host,list,denom){host.replaceChildren();for(const [label,value] of list){const row=n('div',undefined,'behavior-row'),bar=n('div',undefined,'behavior-bar'),fill=n('i');fill.style.width=Math.min(100,Math.max(0,ratio(value,denom)||0))+'%';bar.append(fill);row.append(n('span',label),n('strong',f(value)),n('small',percent(value,denom)),bar);host.append(row);}}
function render(){
 const rows=data.filter(r=>(qaOnly||!r.qa)&&['channel','ad','browser_context'].every((k,i)=>{const v=el(['b-channel','b-ad','b-device'][i]).value;return v==='all'||r[k]===v;}));
 const count=k=>{const found=rows.filter(r=>r.event===k);return found.length?found.reduce((s,r)=>s+Number(r.total),0):null;};
 const visible=count('visible'),exits=count('exit_reported'),watch=count('video_play'),time=count('page_seconds');
 const avg=(a,b)=>a===null||!b?null:a/b;
 el('behavior-status').textContent=qaOnly?'בדיקות בלבד · אינן חלק מהקמפיין':!visible?'אין עדיין נתוני שימוש מהגרסה החדשה.':'נספרו הצגות דף (לא אנשים ייחודיים).';
 el('behavior-cards').replaceChildren(...[['בקשות דף (שרת)',f(count('server_request'))],['טעינות מקדימות (לא קהל)',f(count('prefetch'))],['עמודים שנראו',f(visible)],['זמן גלוי ממוצע שנמדד',seconds(avg(time,visible))],['עמודים עם ניגון וידאו גלוי',f(watch)],['זמן וידאו ממוצע שנמדד',seconds(avg(count('video_seconds'),watch))],['עזיבות דף שדווחו',f(exits)],['עזיבה ראשונה ללא לחיצה לפנייה',f(count('exit_without_cta'))],['הוסתר אחרי לחיצה לפנייה',f(count('cta_backgrounded'))]].map(([label,val])=>{const c=n('div',undefined,'metric');c.append(n('span',label,'small'),n('strong',val));return c;}));
 drawProgress(el('b-scroll'),scrollLevels.map(x=>['גללו לפחות '+x+'%',count('scroll_'+x)]),visible);
 drawProgress(el('b-time'),timeLevels.map(x=>['לפחות '+x+' שניות',count('time_'+x)]),visible);
 drawProgress(el('b-video'),filmLevels.map(x=>['לפחות '+x+' שניות ניגון גלוי',count('video_time_'+x)]),watch);
 drawProgress(el('b-coverage'),coverLevels.map(x=>['לפחות '+x+'% מקטעי הווידאו',count('video_cover_'+x)]),watch);
 const sectionTable=el('b-sections');sectionTable.replaceChildren();const t=n('table'),h=n('tr');['אזור','נראה בדף','מתוך ההצגות','זמן גלוי ממוצע*','אזור אחרון בעזיבה ללא פנייה'].forEach(x=>h.append(n('th',x)));t.append(h);
 for(const key of sections){const seen=count('seen_'+key),tr=n('tr');[names[key],f(seen),percent(seen,visible),seconds(avg(count('seconds_'+key),seen)),f(count('last_no_cta_'+key))].forEach(x=>tr.append(n('td',x)));t.append(tr);}sectionTable.append(t);
 const clickTable=el('b-actions');clickTable.replaceChildren();const c=n('table'),ch=n('tr');['פעולה','נראתה','עמודים עם פעולה','פער ללא פעולה*','שיעור פעולה מתוך חשיפה','סה״כ פעולות'].forEach(x=>ch.append(n('th',x)));c.append(ch);
 for(const key of actions){const seen=count('action_seen_'+key),clicked=count('action_'+key),tr=n('tr');[names[key],f(seen),f(clicked),f(seen===null||clicked===null||clicked>seen?null:seen-clicked),percent(clicked,seen),f(count('action_clicks_'+key))].forEach(x=>tr.append(n('td',x)));c.append(tr);}clickTable.append(c);
 drawProgress(el('b-examples'),examples.map(k=>[names[k],count('example_seen_'+k)]),visible);
 el('b-video-health').textContent='שגיאת וידאו: '+f(count('video_error'))+' · המתנה לניגון: '+f(count('video_wait'))+' · ניגון אוטומטי לא החל: '+f(count('video_autoplay_blocked'))+' · ניגון ידני: '+f(count('video_manual_play'))+' · הסרטון היחיד בגרסה זו הוא לולאת הפתיח; דוגמאות העסקים הן תמונות.';
 const latest=rows.length?Math.max(...rows.map(r=>new Date(r.updated_at).getTime())):null;
 el('b-freshness').textContent=latest?'דיווח אחרון: '+new Date(latest).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}):'אין דיווח בטווח הנבחר.';
}
export function showBehavior(rows,{qa=false}={}){data=Array.isArray(rows)?rows:[];qaOnly=qa;const eligible=data.filter(r=>qaOnly||!r.qa);el('behavior-panel').hidden=false;
 const distinct=k=>[...new Set(eligible.map(r=>r[k]))];
 const channelNames={site_ad:'מודעה לאתר',site_direct:'ישיר',site_other:'מקור אחר'};
 fillSelect('b-channel',distinct('channel').map(k=>[k,channelNames[k]||k]),'כל המקורות');fillSelect('b-ad',distinct('ad').map(k=>[k,k==='unassigned'?'ללא שיוך':k]),'כל המודעות');fillSelect('b-device',distinct('browser_context').map(k=>[k,({facebook:'Facebook',instagram:'Instagram',mobile:'מובייל',desktop:'מחשב'})[k]||k]),'כל הדפדפנים');
 ['b-channel','b-ad','b-device'].forEach(id=>el(id).onchange=render);render();
}
