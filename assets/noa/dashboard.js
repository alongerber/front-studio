'use strict';
const byId = id => document.getElementById(id);
const number = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
const money = n => number.format(n) + ' ₪';
const il = { timeZone: 'Asia/Jerusalem' };
function when(value) {
  return new Date(value).toLocaleString('he-IL', { ...il, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function element(tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
}
function count(n) { return n == null ? 'טרם דווח' : number.format(n); }
function state(f) {
  if (!f) return 'אין קמפיין';
  if (Date.now() >= Date.parse(f.ends_at)) return 'הסתיים';
  const labels = {ACTIVE:'פעיל',PENDING_REVIEW:'בבדיקת מטא',IN_REVIEW:'בבדיקת מטא',SCHEDULED:'מתוזמן',IN_PROCESS:'בהכנה',PAUSED:'מושהה',CAMPAIGN_PAUSED:'מושהה',ADSET_PAUSED:'מושהה',DISAPPROVED:'נדחה',WITH_ISSUES:'דורש בדיקה',COMPLETED:'הסתיים'};
  return labels[f.delivery] || 'ממתין לעדכון';
}
function addRow(body, label, values, isState = false) {
  const row = element('tr'), heading = element('th', label);
  heading.scope = 'row';
  row.append(heading);
  for (const value of values) {
    const cell = element('td');
    if (isState) {
      const badge = element('span', value);
      badge.className = value === 'פעיל' ? 'state active' : 'state';
      cell.append(badge);
    } else cell.textContent = value;
    row.append(cell);
  }
  body.append(row);
}
function renderTraffic(rows) {
  const box = byId('traffic');
  box.replaceChildren();
  if (!rows.length) { box.append(element('p','עדיין אין נתונים למודעות האתר.')); return; }
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.day)) groups.set(r.day, []);
    groups.get(r.day).push(r);
  }
  for (const [day, entries] of groups) {
    const section = element('section'); section.className = 'day';
    section.append(element('h4',new Date(day+'T12:00:00Z').toLocaleDateString('he-IL',{...il,day:'numeric',month:'long'})));
    for (const entry of entries) {
      if (entries.length>1) section.append(element('small','מודעת אתר · '+entry.ad.slice(-6)));
      const list = element('ol');
      for (const [key,label] of [['outbound','לחיצות על המודעה שיצאו מפייסבוק או מאינסטגרם'],['landing','טעינות דף שמטא ספרה'],['visible','פעמים שהדף הופיע על המסך לפי האתר'],['measured_visit','הצגות עם אישור מדידה'],['sample_seen','הדוגמה הופיעה במסך'],['sample_play','התחילו לנגן דוגמה'],['sample_complete','הגיעו לסוף דוגמה'],['main_play','ניגנו את הסרטון המלא'],['chat_focus','נכנסו לשדה הכתיבה בצ׳אט'],['opening_click','ביקשו פתיח בוואטסאפ (לחיצה)'],['agent_requested','שלחו הודעה בצ׳אט'],['order_view','פתחו את דף ההזמנה'],['wa_clicks','לחיצות על כפתור הוואטסאפ באתר']]) {
        const local = key === 'visible' || key === 'wa_clicks';
        list.append(element('li',label+' · '+(local && entry[key]==null ? 'לא נרשם' : count(entry[key]))));
      }
      section.append(list);
    }
    box.append(section);
  }
  const note=element('p','הצגת הדוגמה, ניגונים, כניסה לשדה הצ׳אט, בקשת פתיח ופתיחת דף ההזמנה נמדדים מהגרסה החדשה ורק לאחר אישור מדידה. ספירות אלה הן לכל טעינת דף, לא אנשים ייחודיים. הודעה שנשלחה בצ׳אט ולחיצה על וואטסאפ נספרות בנפרד. רענונים ותצוגות מקדימות יכולים ליצור פער. ״טרם דווח״ מציין שעדיין אין נתון זמין.');
  note.className='source';box.append(note);
}
function render(data) {
  if (!data.flights.length) {
    byId('report').hidden=true;byId('flightDates').textContent='';
    byId('notice').textContent='עדיין אין קמפיין של נועה להצגה.';return;
  }
  const routes=['site_ad','wa_ad'];
  const flights=routes.map(k=>data.flights.find(f=>f.channel===k));
  const results=routes.map(k=>data.routes.find(r=>r.channel===k));
  const begin=Math.min(...data.flights.map(f=>Date.parse(f.starts_at)));
  const end=Math.max(...data.flights.map(f=>Date.parse(f.ends_at)));
  const observed=flights.filter(Boolean);
  const sum = (rows,key) => rows.every(r=>r && r[key]!=null) ? rows.reduce((a,r)=>a+Number(r[key]),0) : null;
  const spend=sum(observed,'spend_ils'), budget=sum(observed,'budget_ils');
  const people=sum(results,'contacts'), paid=sum(results,'paid');
  byId('flightDates').textContent='תקופת הפרסום · '+when(begin)+' עד '+when(end)+' · שעון ישראל';
  byId('spend').textContent=spend==null?'—':money(spend);
  byId('budget').textContent=spend==null?'ממתינים לדיווח הוצאה מלא':('מתוך '+money(budget)+' שהוקצו');
  byId('people').textContent=count(people);byId('orders').textContent=count(paid);
  byId('takeaway').textContent=paid>0?'נרשם תשלום. בטבלה אפשר לראות מאיזה מסלול הגיעה ההזמנה.':
    people>0?'כבר פנו בוואטסאפ. עדיין אין הזמנה ששולמה דרך המודעות.':
    results.some(r=>Number(r?.site_openings)>0)?'נועה כבר הציעה רעיון לעסק בצ׳אט באתר. עדיין אין פנייה בוואטסאפ.':
    spend===0?'מטא מדווחת על הוצאה של 0 ₪. מוקדם להשוות בין שני המסלולים.':
    'עדיין לא נרשמה פנייה בוואטסאפ שמשויכת למודעות.';
  const table=byId('comparison');table.replaceChildren();
  addRow(table,'מצב המודעה',flights.map(state),true);
  addRow(table,'הוצאה',flights.map(f=>f?.spend_ils==null?'טרם דווח':money(f.spend_ils)));
  addRow(table,'פעמים שהמודעה הוצגה',flights.map(f=>count(f?.impressions)));
  addRow(table,'אנשים שפנו בוואטסאפ',results.map(r=>count(r?.contacts)));
  addRow(table,'הזמנות ששולמו',results.map(r=>count(r?.paid)));
  const times=observed.map(f=>f.metrics_at?when(f.metrics_at):'טרם דווח');
  const common=times.every(t=>t===times[0]);
  const updated=common ? 'נתוני מטא · '+times[0] : observed.map((f,i)=>(f.channel==='wa_ad'?'וואטסאפ':'אתר')+' · '+times[i]).join('  /  ');
  byId('asOf').textContent=updated+'  |  שיחות ותשלומים נבדקו ב־'+when(data.generated_at);
  const steps=byId('steps');steps.replaceChildren();
  addRow(steps,'אנשים שנועה ענתה להם',results.map(r=>count(r?.answered)));
  addRow(steps,'קיבלו את התשובה בוואטסאפ',results.map(r=>count(r?.delivered)));
  addRow(steps,'קיבלו פתיח לעסק בוואטסאפ',results.map(r=>count(r?.wa_openings)));
  addRow(steps,'קיבלו פתיח בצ׳אט באתר',[count(results[0]?.site_openings),'לא עובר באתר']);
  addRow(steps,'הזמנות שהגיעו לתשלום',results.map(r=>count(r?.checkout)));
  renderTraffic(data.traffic);
  byId('viewAd').hidden=!data.flights.some(f=>f.campaign==='120253469086080391');
  byId('report').hidden=false;byId('notice').textContent='';
}
async function refresh() {
  const button=byId('refresh');button.disabled=true;button.textContent='מרענן…';
  try {
    const response=await fetch('/api/admin/summary?view=noa',{credentials:'same-origin',cache:'no-store'});
    if(response.status===401){location.replace('/admin?next=noa');return;}
    if(!response.ok) throw new Error('report_unavailable');
    render(await response.json());
  } catch {
    byId('notice').textContent=byId('report').hidden?'הנתונים לא נטענו. אפשר לנסות שוב בלחיצה על ״רענון נתונים״.':'הרענון לא הצליח. מוצגים הנתונים מהבדיקה הקודמת.';
  } finally {button.disabled=false;button.textContent='רענון נתונים';}
}
byId('refresh').addEventListener('click',refresh);
refresh();
