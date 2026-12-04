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
      section.append(element('small','מודעת אתר · מסתיימת ב־'+entry.ad.slice(-6)));
      const list = element('dl'); list.className = 'signals';
      const unknown = element('details');
      const missingRows = [];
      const stages = [
        ['outbound','לחיצות שיצאו מפייסבוק או מאינסטגרם','meta'],
        ['landing','טעינות דף שמטא ספרה','meta'],
        ['visible','פעמים שהדף הופיע על המסך לפי האתר','site'],
        ['funnel_visible','הצגות עם המונים החדשים','site'],
        ['offer_seen','ההצעה והמחיר הופיעו על המסך','site'],
        ['measured_visit','הצגות עם אישור מדידה','site'],
        ['sample_seen','הדוגמה הופיעה במסך','site'],
        ['sample_click','לחצו לנגן דוגמה','site'],
        ['sample_play','התחילו לנגן דוגמה','site'],
        ['sample_3s','נוגנו לפחות 3 שניות של דוגמה','site'],
        ['sample_slow','הדוגמה טרם ניגנה אחרי 5 שניות','site'],
        ['sample_error','הנגן דיווח על תקלה בדוגמה','site'],
        ['sample_complete','הגיעו לסוף דוגמה','site'],
        ['main_click','לחצו לנגן את הסרטון המלא','site'],
        ['main_play','ניגנו את הסרטון המלא','site'],
        ['main_3s','נוגנו לפחות 3 שניות בסרטון המלא','site'],
        ['main_complete','הגיעו לסוף הסרטון המלא','site'],
        ['main_slow','הסרטון המלא טרם ניגן אחרי 5 שניות','site'],
        ['main_error','הנגן דיווח על תקלה בסרטון המלא','site'],
        ['wa_seen','כפתור וואטסאפ הופיע על המסך','site'],
        ['chat_focus','נכנסו לשדה הכתיבה בצ׳אט','site'],
        ['opening_click','ביקשו פתיח בוואטסאפ (לחיצה)','site'],
        ['agent_requested','שלחו הודעה בצ׳אט','site'],
        ['order_click','לחצו לעבור להזמנה','site'],
        ['order_view','פתחו את דף ההזמנה','site'],
        ['order_submit','ניסו לשלוח פרטי הזמנה','site'],
        ['order_ready','פרטי ההזמנה נשמרו ושלב התשלום נפתח','site'],
        ['order_error','אירעה שגיאה בפתיחה או בשמירת ההזמנה','site'],
        ['wa_clicks','לחיצות על כפתור הוואטסאפ באתר','site']
      ];
      for (const [key,label,source] of stages) {
        if (entry[key] == null) {
          missingRows.push(label + (source === 'meta' ? ' · מטא לא מסרה נתון' : ' · אין ספירה משויכת'));
          continue;
        }
        const row = element('div');
        row.append(element('dt',label),element('dd',count(entry[key])));
        list.append(row);
      }
      section.append(list);
      if (missingRows.length) {
        unknown.className = 'missing';
        unknown.append(element('summary','מדדים שחסר להם נתון (' + missingRows.length + ')'));
        const labels = element('ul');
        for (const label of missingRows) labels.append(element('li',label));
        unknown.append(labels);
        section.append(unknown);
      }
    }
    box.append(section);
  }
  const note=element('p','המונים החדשים סופרים פעולות גם לפני בחירת מדידה. בדקו את מספר ההצגות עם המונים החדשים לפני השוואה בין שלבים. לפני העדכון ניגונים ופעולות נוספות נספרו רק לאחר אישור. כל שלב נספר פעם אחת לכל טעינת דף, מלבד לחיצות וואטסאפ שנספרות בכל לחיצה. שורה חסרה אינה אפס.');
  note.className='source';box.append(note);
}
function renderInsights(flights, results, traffic) {
  const box = byId('insights');
  box.replaceChildren();
  function fact(title, explanation) {
    const item = element('article');
    item.append(element('h3',title),element('p',explanation));
    box.append(item);
  }
  const direct = results[1], spend = flights[1]?.spend_ils;
  if (direct?.contacts != null && Number(direct.contacts) > 0 && spend != null) {
    fact(money(Number(spend) / Number(direct.contacts)) + ' לפנייה בוואטסאפ ישיר',
      'החישוב מבוסס על הוצאה של ' + money(spend) + ' ועל ' + count(direct.contacts) +
      (Number(direct.contacts) === 1 ? ' אדם שפנה במסלול הזה.' : ' אנשים שפנו במסלול הזה.') + (Number(direct.contacts) === 1 ? ' עד כה פנה אדם אחד. העלות יכולה להשתנות משמעותית עם הפנייה הבאה.' : ' כל אדם נספר פעם אחת, גם אם שלח כמה הודעות.'));
  } else if (direct?.contacts != null && Number(direct.contacts) === 0) {
    fact('וואטסאפ ישיר: עדיין אין פנייה משויכת', spend == null ? 'ממתינים גם לדיווח ההוצאה ממטא.' : 'מטא דיווחה על הוצאה של ' + money(spend) + ' במסלול הזה. עלות לפנייה תהיה זמינה כשאדם יפנה.');
  }
  const site = results[0], siteSpend = flights[0]?.spend_ils;
  if (site?.contacts != null && site?.paid != null && siteSpend != null) {
    fact('מה קרה לכסף במסלול האתר?',
      'מתוך הוצאה של '+money(siteSpend)+' שויכו למסלול '+count(site.contacts)+' פונים בוואטסאפ ו־'+count(site.paid)+' הזמנות ששולמו.'+
      (Number(site.contacts) === 0 && Number(site.paid) === 0 ? ' כדי לבדוק היכן נעצרו הפעולות, פתחו למטה את הפירוט לפי יום ומודעה.' : ' הפניות והתשלומים נספרים בנפרד.'));
  }
  // Use the latest row with matched Meta observations. Never combine partial ad rows.
  const row = traffic.find(r => r.outbound != null && r.landing != null);
  if (row) {
    const label = new Date(row.day+'T12:00:00Z').toLocaleDateString('he-IL',{...il,day:'numeric',month:'long'});
    fact('מהמודעה לאתר: '+count(row.outbound)+' לחיצות ו־'+count(row.landing)+' טעינות',
      'לפי מטא, '+label+', מודעה שמסתיימת ב־'+row.ad.slice(-6)+(row.meta_at?' · עדכון '+when(row.meta_at):'')+
      '. אלה פעולות. אדם אחד יכול להיספר יותר מפעם אחת.');
  }
  const latest = traffic.filter(r=>r.funnel_visible != null).sort((a,b)=>b.day.localeCompare(a.day) || Number(b.funnel_visible)-Number(a.funnel_visible))[0];
  if (latest) {
    const signals = [['sample_click','לחיצות על דוגמה'],['sample_play','התחלות ניגון'],['sample_slow','המתנות של יותר מ־5 שניות'],['sample_error','שגיאות נגן']];
    const seen = signals.filter(([key])=>latest[key]!=null).map(([key,label])=>label+' · '+count(latest[key]));
    const day = new Date(latest.day+'T12:00:00Z').toLocaleDateString('he-IL',{...il,day:'numeric',month:'long'});
    fact('כיסוי המדידה בתוך הדף',day+', מודעה שמסתיימת ב־'+latest.ad.slice(-6)+': '+count(latest.funnel_visible)+' הצגות דף עם המדידה החדשה. '+
      (seen.length ? seen.join('. ')+'.' : 'עדיין אין נתוני הפעלת דוגמה משויכים לשורה הזאת.')+
      ' המדידה הורחבה ב־4.12; חלק מנתוני הניגון באותו יום נאספו לפני העדכון.');
  }
  if (!box.children.length) fact('ממתינים לדיווח ראשון','כשהנתונים יגיעו יופיעו כאן ההוצאה, הפניות והפעילות בדף.');
}
let trafficRows = [];
function showView(name) {
  document.querySelectorAll('[data-view]').forEach(button => {
    const selected = button.dataset.view === name;
    button.setAttribute('aria-pressed',String(selected));
    byId(button.dataset.view).hidden = !selected;
  });
}
document.querySelectorAll('[data-view]').forEach(button =>
  button.addEventListener('click',() => showView(button.dataset.view)));

function fillSelect(select, options) {
  const previous = select.value;
  select.replaceChildren();
  for (const [value,label] of options) select.add(new Option(label,value));
  if (options.some(([value]) => value === previous)) select.value = previous;
  select.disabled = options.length < 2;
}
function setTrafficDays(rows) {
  trafficRows = rows;
  const days = [...new Set(rows.map(row => row.day))].sort().reverse();
  fillSelect(byId('trafficDay'),days.map(day => [day,new Date(day+'T12:00:00Z')
    .toLocaleDateString('he-IL',{...il,day:'numeric',month:'long'})]));
  setTrafficAds();
}
function setTrafficAds() {
  const matching = trafficRows.filter(row => row.day === byId('trafficDay').value);
  const labels = {'120253469089810391':'יממת הפרסום הראשונה','120253469091030391':'יממת הפרסום השנייה'};
  fillSelect(byId('trafficAd'),matching.map(row => [row.ad,labels[row.ad] || 'מודעה '+row.ad.slice(-6)]));
  renderJourney();
}
function renderJourney() {
  const row = trafficRows.find(item => item.day === byId('trafficDay').value && item.ad === byId('trafficAd').value);
  const box = byId('journeyFacts');
  box.replaceChildren();
  renderTraffic(row ? [row] : []);
  if (!row) { box.append(element('p','אין עדיין שורת דיווח למודעת אתר.')); return; }
  for (const [title,stages] of [
    ['הגעה לדף',[['לחצו לצאת מהמודעה','outbound'],['טעינות לפי מטא','landing'],['הדף הופיע על המסך','visible']]],
    ['ההצעה והדוגמה',[['ההצעה הופיעה על המסך','offer_seen'],['הדוגמה הופיעה','sample_seen'],['לחצו לנגן','sample_click'],['הניגון התחיל','sample_play'],['נוגנו 3 שניות','sample_3s'],['הגיעו לסוף','sample_complete']]],
    ['יצירת קשר והזמנה',[['כפתור וואטסאפ הופיע','wa_seen'],['לחצו על וואטסאפ','wa_clicks'],['לחצו להזמנה','order_click'],['דף ההזמנה נפתח','order_view']]]
  ]) {
    const group = element('section'); group.className='stage-group';
    group.append(element('h3',title));
    const list=element('dl');
    for (const [label,key] of stages) {
      const line=element('div'), value=element('dd',row[key]==null?'אין דיווח':count(row[key]));
      if(row[key]==null) value.className='unknown';
      line.append(element('dt',label),value);list.append(line);
    }
    group.append(list);box.append(group);
  }
  const note=element('p','כל שורה סופרת פעולות. אדם אחד יכול להיספר כמה פעמים. המדידה הורחבה ב־4.12 בצהריים. הצגות עם המדידה החדשה בשורה הזו: '+count(row.funnel_visible)+'.');
  note.className='source';box.append(note);
}
byId('trafficDay').addEventListener('change',setTrafficAds);
byId('trafficAd').addEventListener('change',renderJourney);

function renderClarity(data) {
  const cards=byId('clarityMetrics');
  cards.replaceChildren();
  byId('clarityStatus').textContent = data?.state === 'pending' ?
    'Clarity עדיין מכינה את הדוח הראשון לעמוד של נועה.' :
    data?.state === 'ready' ? 'הנתונים האחרונים שדווחו לפרויקט נועה.' :
    'אין כרגע דוח חדש מ־Clarity.';
  byId('clarityTime').textContent = [
    data?.checked_at && 'בדיקה אחרונה '+when(data.checked_at),
    data?.measured_at && 'הנתונים נבדקו ב־'+when(data.measured_at),
    data?.period_start && data?.period_end && 'תקופת המדידה '+when(data.period_start)+' עד '+when(data.period_end)
  ].filter(Boolean).join(' · ');
  for (const [key,title,description,unit] of [
    ['sessions','ביקורים','כמה ביקורים Clarity רשמה בתקופה. אותו אדם יכול לבקר שוב.',''],
    ['scroll_percent','עומק הגלילה הממוצע','עד איזה אחוז מאורך העמוד הגיעו בממוצע.','%'],
    ['dead_click_percent','לחיצות ללא תגובה','אחוז הביקורים שבהם לחיצה לא יצרה שינוי ש־Clarity זיהתה.','%'],
    ['quick_back_percent','חזרה מהירה','אחוז הביקורים שבהם עברו לעמוד אחר וחזרו במהירות.','%']
  ]) {
    const card=element('article');
    const value=data?.[key];
    card.append(element('h3',title),element('strong',value==null?'ממתין לנתון':count(value)+unit),element('p',description));
    if(value==null) card.className='pending';
    cards.append(card);
  }
}

let compareFlights = [], compareResults = [];
function renderRouteChart() {
  const metric = byId('metricChoice').value;
  const media = metric === 'spend_ils' || metric === 'impressions';
  const values = (media ? compareFlights : compareResults).map(row => row?.[metric]);
  const max = Math.max(0,...values.filter(v => v != null).map(Number));
  const chart = byId('routeChart');chart.replaceChildren();
  values.forEach((value,i) => {
    const item=element('div'), heading=element('div'), track=element('div'), bar=element('span');
    item.className='chart-row';heading.className='chart-label';track.className='chart-track';
    heading.append(element('span',i===0?'דרך האתר':'ישירות לוואטסאפ'),
      element('strong',value==null?'טרם דווח':metric==='spend_ils'?money(value):count(value)));
    bar.style.width=(max && value!=null ? 100*Number(value)/max : 0)+'%';
    track.setAttribute('aria-hidden','true');track.append(bar);item.append(heading,track);chart.append(item);
  });
}
byId('metricChoice').addEventListener('change',renderRouteChart);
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
  const spend=sum(flights,'spend_ils'), budget=sum(flights,'budget_ils');
  const people=sum(results,'contacts'), paid=sum(results,'paid');
  byId('flightDates').textContent=(Date.now() < end ? 'דוח ביניים · ' : 'תקופת הפרסום · ')+when(begin)+' עד '+when(end)+' · שעון ישראל';
  byId('spend').textContent=spend==null?'—':money(spend);
  byId('budget').textContent=spend==null?'ממתינים לדיווח הוצאה מלא':budget==null?'הוצאה מצטברת לפי מטא':('מתוך '+money(budget)+' שהוקצו');
  byId('people').textContent=count(people);byId('orders').textContent=count(paid);
  compareFlights=flights;compareResults=results;renderRouteChart();
  renderInsights(flights,results,data.traffic);
  const table=byId('comparison');table.replaceChildren();
  addRow(table,'מצב המודעה',flights.map(state),true);
  addRow(table,'הוצאה',flights.map(f=>f?.spend_ils==null?'טרם דווח':money(f.spend_ils)));
  addRow(table,'פעמים שהמודעה הוצגה',flights.map(f=>count(f?.impressions)));
  addRow(table,'אנשים שפנו בוואטסאפ',results.map(r=>count(r?.contacts)));
  addRow(table,'הזמנות ששולמו',results.map(r=>count(r?.paid)));
  addRow(table,'עלות ממוצעת לאדם שפנה',flights.map((f,i)=>f?.spend_ils == null || results[i]?.contacts == null ? 'חסר נתון' : Number(results[i].contacts) > 0 ? money(Number(f.spend_ils)/Number(results[i].contacts)) : 'אין פניות לחישוב'));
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
  setTrafficDays(data.traffic);
  renderClarity(data.clarity);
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
