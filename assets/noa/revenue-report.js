import {showBehavior} from './behavior-report.js';
const el=id=>document.getElementById(id), fmt=n=>n===null||n===undefined?'לא דווח':Number(n).toLocaleString('he-IL');
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const add=(target,...children)=>target.append(...children);
const total=(rows,key)=>rows.length&&rows.every(r=>r[key]!==null&&r[key]!==undefined)?rows.reduce((s,r)=>s+Number(r[key]),0):null;
const leadTotal=(rows,key)=>rows.length?total(rows,key):null;
const eventCount=(rows,key)=>{const matches=rows.filter(r=>r.event===key);return matches.length?total(matches,'total'):null};
const stages=[['leads','פניות שנכנסו'],['qualified','פניות שזוהה בהן שירות עסקי'],['reply_delivered','קיבלו תשובה (מסירה מאומתת)'],['script_generated','נכתב תסריט'],['script_delivered','תסריט נמסר בפועל'],['approved','תסריט אושר'],['link_issued','נוצר קישור תשלום'],['link_sent','קישור התקבל אצל WhatsApp'],['link_opened','נפתח דף תשלום'],['paypal_started','נוצרה הזמנת PayPal'],['paid','תשלום אומת'],['film_delivered','סרטון נמסר']];
function journey(id,values){const host=el(id);host.replaceChildren();const max=Math.max(1,...values.map(([_,v])=>v||0));for(const [label,v] of values){const row=node('div',undefined,'stage'),bar=node('div',undefined,'bar'),fill=node('i');fill.style.width=(Math.max(0,v||0)/max*100)+'%';bar.append(fill);row.append(node('span',label),node('strong',fmt(v)),bar);host.append(row)}}
function table(id,rows){const host=el(id);host.replaceChildren();if(!rows.length){host.textContent='אין תצפיות זמינות';return}const t=node('table'),head=node('tr');Object.keys(rows[0]).forEach(k=>head.append(node('th',k)));t.append(head);for(const r of rows){const tr=node('tr');Object.values(r).forEach(v=>tr.append(node('td',v===null?'לא דווח':String(v))));t.append(tr)}host.append(t)}
function render(d){showBehavior(d.behavior||[]);const meta=d.meta,leads=d.leads.filter(r=>!r.qa),web=d.web.filter(r=>!r.qa),website=leads.filter(r=>r.channel.startsWith('site_ad')),wa=leads.filter(r=>r.channel==='wa_ad'),sm=meta.filter(r=>r.channel==='site_ad'),wm=meta.filter(r=>r.channel==='wa_ad');
 el('status').textContent='נבדק '+new Date(d.checked_at).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'})+' · '+(d.environment==='production'?'ייצור':'סביבת בדיקה – לא לקוחות אמיתיים');
 el('content').hidden=false;el('cards').replaceChildren();
 const paid=leadTotal(leads,'paid'), spend=total(meta,'spend');for(const [label,value] of [['הוצאה מדווחת',spend===null?null:spend.toFixed(2)],['פניות עסקיות',leadTotal(leads,'qualified')],['תסריטים שאושרו',leadTotal(leads,'approved')],['תשלומים שאומתו',paid]]){const card=node('div',undefined,'metric');add(card,node('span',label,'small'),node('strong',fmt(value)+(label==='הוצאה מדווחת'&&value!==null?' ₪':'')));el('cards').append(card)}
 journey('site',[['לחיצות יציאה מהמודעה',total(sm,'outbound')],['טעינות שמטא ספרה',total(sm,'landing')],['הצגות מסך באתר',eventCount(web,'revenue_visible')],['הצעה נראתה',eventCount(web,'revenue_offer_seen')],['לחצו לוואטסאפ',eventCount(web,'revenue_wa_click')],...stages.map(([k,l])=>[l,leadTotal(website,k)])]);
 journey('wa',[['חשיפות',total(wm,'impressions')],['שיחות לפי Meta',total(wm,'conversations')],...stages.map(([k,l])=>[l,leadTotal(wa,k)])]);
 const labels={price:'מחיר או ערך',trust:'אמון והוכחה',effort:'זמן ומאמץ',fit:'התאמת הקריאייטיב',delay:'דחיית החלטה',decision:'גורם מחליט נוסף',risk:'ספק בתוצאה'};
 const obj=d.objections.filter(o=>!o.qa);el('objections').replaceChildren();if(!obj.length)el('objections').textContent='אין דיווח על התנגדויות מסווגות';else for(const [k,v] of Object.entries(labels)){const rows=obj.filter(r=>r.objection===k);if(rows.length)el('objections').append(node('p',v+': '+fmt(total(rows,'leads'))+' פניות'))}
 const visible=eventCount(web,'revenue_visible'),clicks=eventCount(web,'revenue_wa_click'),price=obj.some(r=>r.objection==='price');
 let insight=!meta.length?'לא התקבל דיווח ממטא בטווח הזה. אי אפשר לאבחן את יעילות המודעה.' : visible>=100&&clicks!==null&&clicks/visible<.03?'מעט פעולות וואטסאפ ביחס להצגות; בדוק את ההצעה, ההבנה והקהל. לא הוכחה לבעיית אתר.':'אין עדיין מדגם שמבודד את השלב הבעייתי.';
 insight+=' '+(price?'יש לפחות התנגדות מחיר מפורשת; עדיין לא הוכחה שהמחיר הוא החסם של כלל הקהל.':'אין כרגע התנגדות מחיר מדווחת; זה לא מוכיח שהמחיר מתאים.');el('insight').textContent=insight;
 el('checks').replaceChildren();for(const x of ['Meta: '+(meta.length?'קיימים דיווחים. האימות האחרון '+new Date(Math.max(...meta.map(r=>new Date(r.checked_at).getTime()))).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}):'אין נתונים בטווח – לא אפס'),'קליקים עם קוד מעבר: '+fmt(total(d.handoffs.filter(r=>!r.qa),'handoffs')),'פניות ללא שיוך: '+fmt(leadTotal(leads.filter(r=>r.ad==='unassigned'),'leads')),'כשלים במענה: '+fmt(leadTotal(leads,'errors')),'לפני הסקת מסקנות: בדוק ששני המסלולים מדווחים, שמודעה אכן סומנה, ושהתקופה תואמת. רוויה דורשת תצפיות תדירות ולא קמפיין יחיד.'])el('checks').append(node('p',x));
 table('meta',meta);table('web',d.web);table('leads',d.leads);
}
const fragment=new URLSearchParams(location.hash.slice(1));const previewKey=fragment.get('k');if(previewKey){sessionStorage.setItem('noa-revenue-key',previewKey);history.replaceState(null,'',location.pathname+location.search);}
async function load(){el('status').textContent='טוען…';try{
const key=previewKey||sessionStorage.getItem('noa-revenue-key');
if(key&&location.hostname!=='front-studio.vercel.app'&&location.hostname.endsWith('.vercel.app')){
 const res=await fetch('/api/noa/revenue-lab',{method:'POST',headers:{'content-type':'application/json','x-noa-lab-key':key},body:JSON.stringify({action:'behavior_report',days:Number(el('days').value)})});
 if(res.ok){const d=await res.json();el('status').textContent='תצוגת QA מאובטחת · לא תנועת לקוחות';showBehavior(d.behavior,{qa:true});return;}
}
const r=await fetch('/api/admin/summary?view=noa_revenue&days='+el('days').value,{cache:'no-store'});if(!r.ok)throw Error(r.status===401||r.status===403?'נדרשת כניסת מנהל. פתח את לוח הקמפיינים הקודם והתחבר.':'מקור הנתונים אינו זמין כרגע.');render(await r.json())}catch(e){el('content').hidden=true;el('behavior-panel').hidden=true;el('status').textContent=e.message}}
el('refresh').onclick=load;el('days').onchange=load;load();
