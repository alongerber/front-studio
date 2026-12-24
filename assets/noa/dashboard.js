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
        ['samples_section_seen','אזור הדוגמאות נראה','site'],
        ['package_section_seen','אזור מה מקבלים נראה','site'],
        ['scroll_25','גללו עד 25% מאורך העמוד','site'],
        ['scroll_50','גללו עד 50% מאורך העמוד','site'],
        ['scroll_75','גללו עד 75% מאורך העמוד','site'],
        ['scroll_90','גללו עד 90% מאורך העמוד','site'],
        ['sample_click','לחצו לנגן דוגמה','site'],
        ['sample_play','התחילו לנגן דוגמה','site'],
        ['sample_3s','נוגנו לפחות 3 שניות של דוגמה','site'],
        ['sample_25','נוגנו לפחות 25% מהדוגמה','site'],
        ['sample_50','נוגנו לפחות 50% מהדוגמה','site'],
        ['sample_75','נוגנו לפחות 75% מהדוגמה','site'],
        ['sample_slow','הדוגמה טרם ניגנה אחרי 5 שניות','site'],
        ['sample_error','הנגן דיווח על תקלה בדוגמה','site'],
        ['sample_complete','הגיעו לסוף דוגמה','site'],
        ['main_click','לחצו לנגן את הסרטון המלא','site'],
        ['main_play','ניגנו את הסרטון המלא','site'],
        ['main_3s','נוגנו לפחות 3 שניות בסרטון המלא','site'],
        ['main_25','נוגנו לפחות 25% מהסרטון המלא','site'],
        ['main_50','נוגנו לפחות 50% מהסרטון המלא','site'],
        ['main_75','נוגנו לפחות 75% מהסרטון המלא','site'],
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
function renderInsights(results, traffic) {
  const box = byId('insights');
  box.replaceChildren();
  function fact(title, explanation) {
    const item = element('article');
    item.append(element('h3',title),element('p',explanation));
    box.append(item);
  }
  for (const [i,label] of [[1,'וואטסאפ ישיר'],[0,'מסלול האתר']]) {
    const m=results[i]?.economics;
    if (!m) continue;
    fact(label+' · '+(m.cpl_ils == null ? 'עלות לפנייה אינה זמינה' : money(m.cpl_ils)+' לפנייה'),
      'עד '+when(m.cutoff)+' נרשמו '+count(m.leads)+' פונים ו־'+count(m.paid_orders)+' הזמנות ששולמו. '+
      (m.spend_ils == null ? 'חסר דוח הוצאה תואם.' : 'ההוצאה המדווחת היא '+money(m.spend_ils)+'.'));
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
      (seen.length ? seen.join('. ')+'.' : 'עדיין אין נתוני הפעלת דוגמה משויכים לשורה הזאת.'));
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
  fillSelect(byId('trafficAd'),matching.map(row => [row.ad,'מודעה '+row.ad]));
  renderJourney();
  if (!byId('market').hidden) renderMarket();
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
    ['עומק גלילה',[['25%','scroll_25'],['50%','scroll_50'],['75%','scroll_75'],['90%','scroll_90']]],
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
  const note=element('p','כל שורה סופרת פעולות. אדם אחד יכול להיספר כמה פעמים. הצגות דף בשורה הזו: '+count(row.funnel_visible)+'.');
  note.className='source';box.append(note);
}
byId('trafficDay').addEventListener('change',setTrafficAds);
byId('trafficAd').addEventListener('change',() => { renderJourney();renderMarket(); });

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
const videoMarket = {
  name: 'GoMarble · אוקטובר 2026',
  url: 'https://www.gomarble.ai/ai-tools/hook-rate-calculator/',
};
const retentionMarket = {
  name: 'Biddyco · 2026',
  url: 'https://www.biddyco.com/blog-posts/hook-rate-benchmarks-meta',
};
const trafficMarket = {
  name: 'WordStream · 2026',
  url: 'https://www.wordstream.com/blog/facebook-ads-benchmarks-2026',
};
const conversionMarket = {
  name: 'Unbounce · 2024',
  url: 'https://unbounce.com/conversion-benchmark-report/professional-services-conversion-rate/',
};
// Verified Ads Manager snapshot. Kept separate from counters refreshed by the campaign report.
const videoSnapshot = {
  'video-site': { campaign:'120253469086080391', impressions:2329, link:264, landing:241, spend:74.53, plays:1703, three:1158, thru:399, marks:[457,277,146,95,80] },
  'video-wa': { campaign:'120253469093610391', impressions:636, link:6, spend:74.74, plays:497, three:282, thru:96, marks:[111,69,45,32,30] },
};
let marketData;

function metricRatio(numerator, denominator, scale = 100) {
  return numerator != null && denominator != null && Number(denominator) > 0
    ? Number(numerator) * scale / Number(denominator) : null;
}
function percent(value) {
  return value == null ? 'טרם דווח' : count(value) + '%';
}
function countedRate(numerator, denominator) {
  const rate = metricRatio(numerator,denominator);
  return rate == null ? 'טרם דווח' : percent(rate) + ' · ' + count(numerator) + ' מתוך ' + count(denominator);
}
function marketCard(label, observed, reference, explanation, source) {
  const card=element('article');
  card.append(element('h3',label));
  const details=element('dl');
  for (const [key,value] of [['אצל נועה',observed],['נקודת ייחוס',reference || 'אין מדד שוק תואם שאומת']]) {
    const row=element('div');row.append(element('dt',key),element('dd',value));details.append(row);
  }
  card.append(details);
  if (explanation) card.append(element('p',explanation));
  if (source) {
    const link=element('a',source.name);link.href=source.url;
    link.target='_blank';link.rel='noopener noreferrer';card.append(link);
  }
  return card;
}
const amount = value => value == null ? '—' : money(value);

byId('acquisitionInputs').addEventListener('input', () => {
  const value = id => {
    const field = byId(id);
    return field.validity.valid && Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : null;
  };
  const customers = value('acqCustomers');
  const revenue = value('acqRevenue');
  const costs = value('acqCosts');
  const spend = value('acqSpend');
  const result = byId('acquisitionResult');
  if ([customers,revenue,costs].includes(null)) {
    result.textContent = 'אין תקרה עד שיש מספר לקוחות, תקבולים ועלויות בפועל.';
    return;
  }
  const contribution = Math.round(revenue * 100) - Math.round(costs * 100);
  const ceiling = Math.max(0, Math.floor(contribution / customers)) / 100;
  const basis = 'תקרת עלות רכישה ללקוח חדש ' + money(ceiling) + '.';
  if (spend === null) {
    result.textContent = basis + ' הזן הוצאות מדיה כדי לבדוק כיסוי בפועל.';
    return;
  }
  const balance = contribution - Math.round(spend * 100);
  result.textContent = basis + ' עלות גיוס בפועל ' + money(spend / customers) + '. ' +
    (balance < 0 ? 'חסר לאיזון ' + money(-balance / 100) : 'יתרה אחרי רכישה והפקה ' + money(balance / 100)) + '.';
});

// A sub-agora difference may change the verdict even when the displayed average rounds to 60.
function showCAC(m) {
  if (m.cac_ils == null) return '—';
  return m.within_target === false && money(m.cac_ils) === money(m.target_ils)
    ? 'מעל '+money(m.target_ils) : money(m.cac_ils);
}
function verdict(m) {
  if (!m) return 'אין קמפיין';
  if (m.unmatched) return 'שיוך חסר';
  if (m.spend_ils == null) return 'חסרה הוצאה';
  if (m.within_target == null) return 'אין לקוח חדש';
  return m.within_target ? 'ביעד' : 'מעל היעד';
}

function renderEconomics(data) {
  const site = data.flights.some(f => f.channel === 'site_ad');
  const route = key => data.routes.find(r => r.channel === key)?.economics;
  const siteArms = [route('site_ad_a'),route('site_ad_b')];
  const waArms = [route('wa_ad_a'),route('wa_ad_b')];
  const matrix = data.flights.some(f => f.channel==='wa_ad' && f.has_arms)
    || waArms.some(m => m && (m.leads || m.paid_orders));
  const arms = matrix ? [waArms[0],siteArms[0],waArms[1],siteArms[1]] : siteArms;
  const target = route('site_ad')?.target_ils ?? route('wa_ad')?.target_ils;
  byId('goal').textContent = 'יעד לגיוס לקוח משלם חדש · ' + amount(target);
  byId('armDetail').hidden = !site && !matrix;
  byId('armSummary').textContent = matrix ? 'סרטון מול מסלול · ארבעת תאי הניסוי' : 'השוואת A/B בתוך האתר';
  byId('armTableScroll').classList.toggle('campaign-matrix',matrix);
  byId('armHead').replaceChildren(...(matrix
    ? ['מדד','סטודיו · וואטסאפ','סטודיו · אתר','שטיפת רכב · וואטסאפ','שטיפת רכב · אתר']
    : ['גרסת אתר','גרסה א׳','גרסה ב׳']).map(label => {
    const th=document.createElement('th');
    th.scope='col';
    th.textContent=label;
    return th;
  }));
  function fill(id, pair) {
    const body = byId(id);
    body.replaceChildren();
    const row = (label, format) => addRow(body,label,pair.map(m => m ? format(m) : '—'));
    row('עלות ללקוח חדש (CAC)',showCAC);
    addRow(body,'מול היעד',pair.map(verdict));
    row('הוצאה מדווחת',m => amount(m.spend_ils));
    row('פונים בוואטסאפ',m => count(m.leads));
    row('עלות לפונה',m => amount(m.cpl_ils));
    row('לקוחות משלמים מזוהים',m => count(m.buyers));
    row('מתוכם חדשים לנועה',m => count(m.new_buyers));
    row('מפנייה לתשלום',m => m.lead_to_paid_pct == null ? '—' : percent(m.lead_to_paid_pct));
    row('הזמנות ששולמו',m => count(m.paid_orders));
    row('עלות להזמנה ששולמה',m => amount(m.cost_per_order_ils));
    row('הזמנות שנפתח להן תשלום',m => count(m.checkouts));
    row('מפתיחת תשלום לתשלום בפועל',m => m.checkout_to_paid_pct == null ? '—' : percent(m.checkout_to_paid_pct));
    if (pair.some(m => m?.unmatched)) row('תשלומים ללא התאמה לפונה',m => count(m.unmatched));
    row('נתונים עד',m => when(m.cutoff));
  }
  const routes = [route('wa_ad'),route('site_ad')];
  fill('routeCosts',routes);
  fill('armCosts',arms);
  const notes = [];
  if (new Set(data.flights.map(f=>Date.parse(f.starts_at))).size > 1)
    notes.push('הקמפיינים הופעלו בזמנים שונים. לכל מסלול חלון משלו.');
  if (routes.every(Boolean) && Date.parse(routes[0].cutoff) !== Date.parse(routes[1].cutoff))
    notes.push('מועדי הדיווח שונים. יש להשוות רק אחרי עדכון לאותו מועד.');
  if (routes.some(m => m && m.spend_ils == null))
    notes.push('חסר סכום הוצאה מאומת או מועד דיווח תקין למסלול.');
  if ((site || matrix) && arms.some(m => m?.spend_ils == null))
    notes.push('עלות לגרסה מוצגת אחרי קליטת הוצאה לכל מודעה, באותו מועד ובסכום שתואם לדוח הקמפיין.');
  const groups = matrix ? [[routes[0],waArms,'בוואטסאפ'],[routes[1],siteArms,'באתר']] : [[routes[1],siteArms,'באתר']];
  for (const [total,parts,label] of groups) {
    if (!total || !parts.every(Boolean)) continue;
    const leads = total.leads - parts[0].leads - parts[1].leads;
    const orders = total.paid_orders - parts[0].paid_orders - parts[1].paid_orders;
    if (leads || orders) notes.push(label+' ללא שיוך לגרסה · '+count(leads)+' פונים, '+count(orders)+' הזמנות ששולמו.');
  }
  if ([...routes,...arms].some(m => m?.unmatched))
    notes.push('כשאין התאמה מלאה בין תשלומים לפונים, עלות הגיוס ושיעור ההמרה מפנייה מוסתרים באותה עמודה.');
  byId('costNote').textContent = notes.join(' ');
}

function renderMarket() {
  if (!marketData) return;
  const scope=byId('marketScope').value;
  const target=byId('marketMetrics');target.replaceChildren();
  const context=byId('marketContext');
  const add=(...args)=>target.append(marketCard(...args));
  const ad=videoSnapshot[scope];
  if (ad) {
    if (!marketData.flights.some(f=>f.campaign===ad.campaign)) {
      context.textContent='אין תצפית וידאו מאומתת לתקופת הפרסום הזו.';return;
    }
    context.textContent='תצפית שמורה ממנהל המודעות. 3–4 בדצמבר 2026, נבדקה סביב 13:00 ישראל. מודעת החלון הראשון בלבד.';
    add('התחילו לנגן את המודעה',countedRate(ad.plays,ad.impressions),null,'כולל הפעלות אוטומטיות.');
    add('צפו לפחות 3 שניות',countedRate(ad.three,ad.impressions),'22.15% חציון · 15.81%–29.11% במחצית האמצעית','שיעור מתוך כלל החשיפות. המדגם כולל 680 חשבונות Meta.',videoMarket);
    add('נשארו לצפות אחרי הפתיחה',countedRate(ad.thru,ad.three),'22% חציון','צפיות של 15 שניות או עד הסוף בסרטון קצר, מתוך צפיות של 3 שניות.',retentionMarket);
    add('עומק צפייה במודעה',['25%','50%','75%','95%','100%'].map((label,i)=>label+' מהסרטון: '+count(ad.marks[i])).join(' · '),null,'ספירות מצטברות של הגעה לכל נקודה. המדד רגיש לאורך הסרטון ולמיקום המודעה.');
    add('הגיעו לסוף מתוך ההפעלות',countedRate(ad.marks[4],ad.plays),null,'השיעור מחושב מספירות מצטברות.');
    add('לחצו על קישור במודעה',countedRate(ad.link,ad.impressions),scope==='video-site'?'1.64% ממוצע בקמפייני תנועה לשירותים עסקיים':null,scope==='video-site'?'נקודת ייחוס חיצונית לקמפיין תנועה. היא מושפעת מהקהל, מהמדינה ומהמיקום.':'לחיצה לפתיחת וואטסאפ נמדדת בנפרד מהודעה שנשלחה.',scope==='video-site'?trafficMarket:null);
    add('עלות ללחיצה על הקישור',money(metricRatio(ad.spend,ad.link,1)),scope==='video-site'?'0.70 דולר בממוצע בקמפייני תנועה לשירותים עסקיים':null,'העלות אצל נועה מוצגת בשקלים. דוח השוק מוצג במטבע המקורי.',scope==='video-site'?trafficMarket:null);
    if (ad.landing != null) add('מקישור לטעינת דף',countedRate(ad.landing,ad.link),'84.5% חציון',
      'החישוב משתמש בלחיצות קישור ובטעינות של מטא. מדגם הייחוס כולל 60 מותגי מסחר ישיר לצרכן ולכן הוא נקודת הקשר טכנית.',
      {name:'MHI Media · 2026',url:'https://mhigrowthengine.com/blog/meta-ads-funnel-benchmarks-2026/'});
    return;
  }
  if (scope==='site') {
    const row=marketData.traffic.find(r=>r.day===byId('trafficDay').value && r.ad===byId('trafficAd').value);
    context.textContent=row?'לפי היום והמודעה שנבחרו בלשונית ״פעולות באתר״ · '+row.day+' · מודעה '+row.ad.slice(-6):'אין כרגע שורת דיווח למודעת אתר.';
    if (!row) return;
    add('טעינות לעומת לחיצות יוצאות',countedRate(row.landing,row.outbound),null,'שתי ספירות של מטא. יחס מעל 100% אפשרי בגלל ייחוס ועיתוי דיווח.');
    add('הצעת המחיר הופיעה',countedRate(row.offer_seen,row.funnel_visible),null,'מתוך הצגות דף עם המדידה החדשה.');
    for (const [label,value,base] of [
      ['הדוגמה הופיעה','sample_seen','funnel_visible'],['לחצו לנגן דוגמה','sample_click','sample_seen'],
      ['ניגון הדוגמה התחיל','sample_play','sample_click'],['נוגנו 3 שניות בדוגמה','sample_3s','sample_play'],
      ['הדוגמה נוגנה עד הסוף','sample_complete','sample_play'],['הנגן דיווח על שגיאה','sample_error','sample_click'],
      ['המתינו מעל 5 שניות לניגון','sample_slow','sample_click'],['לחצו לנגן את הסרטון המלא','main_click','funnel_visible'],
      ['נוגן הסרטון המלא','main_play','main_click'],['נוגנו 3 שניות בסרטון המלא','main_3s','main_play'],
      ['הסרטון המלא נוגן עד הסוף','main_complete','main_play'],['שגיאות בנגן הסרטון המלא','main_error','main_click'],
      ['המתנה מעל 5 שניות לסרטון המלא','main_slow','main_click']
    ]) add(label,countedRate(row[value],row[base]),null,'יחס בין מונים עצמאיים. ביום המעבר למדידה החדשה הכיסוי עשוי להשתנות בין שלבים.');
    for (const [label,key] of [
      ['לחיצות לוואטסאפ','wa_clicks'],['בקשות לפתיח בוואטסאפ','opening_click'],['התחילו לכתוב בצ׳אט','chat_focus'],
      ['שלחו הודעה בצ׳אט','agent_requested'],['לחצו להזמנה','order_click'],['פתחו את דף ההזמנה','order_view'],
      ['שלחו פרטי הזמנה','order_submit'],['הגיעו לשלב התשלום','order_ready'],['שגיאות בהזמנה','order_error']
    ]) add(label,count(row[key]),null,'ספירת פעולות בדף.');
    return;
  }
  if (scope==='orders') {
    context.textContent='ההשוואה הכלכלית לפי מועד דיווח ההוצאה. נתוני הצ׳אט והטפסים הם ספירות נפרדות לכל התקופה.';
    const labels=[['wa_ad','וואטסאפ ישיר'],['site_ad','כל האתר'],['site_ad_a','גרסת אתר א׳'],['site_ad_b','גרסת אתר ב׳']];
    if (marketData.flights.some(f=>f.channel==='wa_ad' && f.has_arms))
      labels.push(['wa_ad_a','סטודיו · וואטסאפ'],['wa_ad_b','שטיפת רכב · וואטסאפ']);
    for (const [key,label] of labels) {
      const route=marketData.routes.find(r=>r.channel===key);
      const flight=marketData.flights.find(f=>f.channel===key);
      const m=route?.economics;
      if (!m) continue;
      if (flight) add(label+' · עלות לאלף חשיפות',amount(metricRatio(flight.spend_ils,flight.impressions,1000)));
      add(label+' · עלות ללקוח משלם חדש',showCAC(m), 'יעד פנימי · '+money(m.target_ils),
        verdict(m)+' · '+count(m.new_buyers)+' לקוחות חדשים מזוהים עד '+when(m.cutoff));
      add(label+' · פניות בוואטסאפ',count(m.leads)+' · עלות לפונה '+amount(m.cpl_ils),
        'הוצאה מדווחת · '+amount(m.spend_ils),'מפנייה לתשלום · '+percent(m.lead_to_paid_pct));
      add(label+' · הזמנות ששולמו',count(m.paid_orders)+' · עלות להזמנה '+amount(m.cost_per_order_ils),
        'פתיחות תשלום · '+count(m.checkouts),'מפתיחת תשלום לתשלום בפועל · '+percent(m.checkout_to_paid_pct));
      if (!flight && key.startsWith('site_ad_')) {
        add(label+' · פתיחות בצ׳אט באתר',count(route.site_openings));
        add(label+' · בקשות קשר בטופס',count(route.contact_forms));
      }
    }
    add('המרות בדפי שירותים מקצועיים','אירועים שמוגדרים ב־FRONT מוצגים בכרטיסים למעלה','4.4% בדפי נחיתה מתנועה חברתית ממומנת','נתון הקשר בלבד. העסקים במדגם הגדירו המרות שונות, למשל מילוי טופס. שיעור זה אינו יעד לתשלומים אצל נועה.',conversionMarket);
    return;
  }
  const clarity=marketData.clarity;
  context.textContent=clarity?.measured_at?'נתוני Clarity לכלל מקורות התנועה · '+when(clarity.measured_at):'ממתינים לתצפית מספרית מ־Clarity.';
  add('ביקורים',count(clarity?.sessions));
  add('עומק גלילה',percent(clarity?.scroll_percent));
  add('לחיצות ללא תגובה',percent(clarity?.dead_click_percent));
  add('חזרה מהירה',percent(clarity?.quick_back_percent),null,'חזרה מהירה של Clarity היא מדד שונה מנטישת ביקור. שיעור הנטישה אינו זמין בלוח.');
}
byId('marketScope').addEventListener('change',renderMarket);

function renderRegistration(data) {
  const panel = byId('registration'), body = byId('registeredAds');
  panel.hidden = true;
  body.replaceChildren();
  if (data.registered?.length !== 4 || data.currency !== 'ILS') return;
  const labels = {
    wa_ad_a: 'סטודיו · וואטסאפ', site_ad_a: 'סטודיו · אתר',
    wa_ad_b: 'שטיפת רכב · וואטסאפ', site_ad_b: 'שטיפת רכב · אתר'
  };
  for (const [arm, label] of Object.entries(labels)) {
    const ad = data.registered.find(row => row.arm === arm);
    if (!ad) return;
    const row = element('tr'), name = element('th',label), id = element('td');
    name.scope = 'row';
    const campaign = element('bdi',ad.campaign);
    campaign.dir = 'ltr';
    name.append(element('small','קמפיין '));
    name.lastChild.append(campaign);
    if (ad.starts_at) name.append(element('small','הפעלה בפועל · '+when(ad.starts_at)));
    const code = element('bdi',ad.ad);
    code.dir = 'ltr';
    id.append(code);
    const spend=ad.latest_ils ?? ad.spend_ils;
    const cost=element('td',spend == null ? 'טרם דווח' : money(spend));
    if (!ad.latest_at && !ad.pending && ad.impressions!=null) {
      cost.append(element('small',count(ad.impressions)+' חשיפות'));
    }
    if (ad.latest_at) cost.append(element('small','עד '+when(ad.latest_at)));
    if (ad.pending) {
      const raw=ad.pending.spend_ils;
      if (raw==null) cost.textContent='אין סכום בדוח מטא';
      else {
        cost.textContent=money(Number(raw));
        cost.append(element('small',ad.pending.since+' – '+ad.pending.until+' · מחוץ לחישוב הניסוי'));
      }
    }
    row.append(name,id,cost);
    body.append(row);
  }
  byId('registrationGoal').textContent = 'יעד גיוס לקוח משלם חדש · ' + money(data.target_ils);
  byId('registrationNote').textContent = data.registered.some(a=>a.latest_at)
    ? 'הוצאה עם שעת חיתוך אומתה לקמפיין בנפרד. ההשוואה ועלות הגיוס מתעדכנות רק כשיש דוח תואם לכל ארבע המודעות.'
    : data.registered.some(a=>a.spend_ils == null)
    ? 'טרם התקבל דוח הוצאות מלא ומאומת ממטא. הוצאה חסרה נשארת ריקה בחישוב עלות הגיוס.'
    : 'ההוצאות בשקלים לפי דוח מטא, עד מועד החיתוך המוצג בהשוואה.';
  const sync = data.sync;
  const fromManager = sync?.ads_manager_at && data.registered.every(a =>
    a.spend_ils!=null && !a.latest_at && !a.pending);
  if (fromManager) {
    const views=data.registered.reduce((sum,a)=>sum+a.impressions,0);
    const age=Date.now()-Date.parse(sync.ads_manager_at);
    const active=data.flights.some(f=>Date.parse(f.ends_at)>Date.now());
    byId('registrationNote').textContent='המקור הוא דוח מנהל המודעות של מטא · נבדק ב־'+when(sync.ads_manager_at)+
      ' שעון ישראל · '+count(views)+' חשיפות.'+
      (age>90*60000 && active ? ' חלפו יותר מ־90 דקות מאז עדכון ההוצאות.' : '');
  }
  const statuses = {
    history_unavailable:'הוצאות נבדקו, היסטוריית ההפעלה אינה זמינה',
    running:'הבדיקה מתבצעת', waiting:'ממתינים להפעלה', awaiting_evidence:'חסר תיעוד לשעת ההפעלה בפועל',
    incomplete:'חסרים נתוני הוצאה במטא', mismatch:'סכומי המודעות והקמפיין אינם תואמים',
    access_required:'חסרה הרשאת קריאה לחשבון הפרסום במטא', mapping:'שיוך המודעות לא אומת',
    account:'חשבון המודעות או המטבע לא אומתו', synced:'ההוצאות עודכנו', complete:'חלונות המדידה הסתיימו',
    boundary:'אי אפשר להפריד את ההוצאה בשעה האחרונה לפי שעת הסיום המדויקת'
  };
  const pending=data.registered.filter(a=>a.pending);
  const stale = sync && Date.now()-Date.parse(sync.started_at)>90*60000;
  byId('syncState').textContent = ['סנכרון שעתי ישיר מול מטא',
    sync ? (statuses[sync.state] || 'בדיקת הנתונים נכשלה') : 'ממתינים לבדיקה ראשונה',
    pending.length>0 && 'דוחות שנבדקו לפני אימות הפעלה במטא · '+pending.length+' מתוך 4',
    sync && 'ניסיון אחרון '+when(sync.started_at), stale && 'העדכון מתעכב',
    sync?.last_success_at && 'סנכרון ישיר אחרון שהצליח '+when(sync.last_success_at)].filter(Boolean).join(' · ');
  if (data.issue === 'activation') byId('flightDates').textContent = 'הרישום נבדק ב־' + when(data.generated_at) + ' · שעון ישראל';
  panel.hidden = false;
}

function render(data) {
  byId('flightDates').textContent='';
  renderRegistration(data);
  if (!data.flights.length) {
    byId('report').hidden=true;
    const issues = {
      overlap: 'יש קמפיינים חופפים באותו מסלול. אי אפשר לשייך את התוצאות לכל קמפיין בנפרד.',
      activation: 'ממתינים לאימות ההפעלה בפועל של שני הקמפיינים. חלון המדידה של כל מסלול מתחיל בהפעלה ונמשך 72 שעות.',
      mapping: 'חסר שיוך מאומת לאחת מארבע המודעות או שזוהתה בדיקה. ההשוואה מושהית.'
    };
    byId('notice').textContent=issues[data.issue] || 'עדיין אין קמפיין של נועה להצגה.';
    return;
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
  byId('flightDates').textContent=(Date.now() < end ? 'דוח ביניים · ' : 'תקופת הפרסום · ')+when(begin)+' עד '+when(end)+' · שעון ישראל';
  byId('spend').textContent=spend==null?'—':money(spend);
  byId('budget').textContent=spend==null?'ממתינים לדיווח הוצאה מלא':budget==null?'הוצאה מצטברת לפי מטא':('מתוך '+money(budget)+' שהוקצו');
  byId('people').textContent=count(people);byId('orders').textContent=count(paid);
  compareFlights=flights;compareResults=results;renderRouteChart();
  renderEconomics(data);
  renderInsights(results,data.traffic);
  const table=byId('comparison');table.replaceChildren();
  addRow(table,'מצב המודעה',flights.map(state),true);
  if (observed.some(f=>f.experiment)) {
    addRow(table,'הפעלה בפועל',flights.map(f=>f ? when(f.starts_at) : '—'));
    addRow(table,'סיום 72 שעות',flights.map(f=>f ? when(f.ends_at) : '—'));
  }
  addRow(table,'הוצאה',flights.map(f=>f?.spend_ils==null?'טרם דווח':money(f.spend_ils)));
  addRow(table,'פעמים שהמודעה הוצגה',flights.map(f=>count(f?.impressions)));
  addRow(table,'אנשים שפנו בוואטסאפ',results.map(r=>count(r?.contacts)));
  addRow(table,'הזמנות ששולמו',results.map(r=>count(r?.paid)));
  addRow(table,'עלות לפונה במועד הדוח',results.map(r=>amount(r?.economics?.cpl_ils)));
  if (results.some(r=>r?.wa_approvals!=null)) {
    addRow(table,'עלות לפונה שאישר תסריט במועד הדוח',results.map(r=>amount(r?.economics?.cost_per_approval_ils)));
  }
  const times=observed.map(f=>f.metrics_at?when(f.metrics_at):'טרם דווח');
  const common=times.every(t=>t===times[0]);
  const updated=common ? 'נתוני מטא · '+times[0] : observed.map((f,i)=>(f.channel==='wa_ad'?'וואטסאפ':'אתר')+' · '+times[i]).join('  /  ');
  byId('asOf').textContent=updated+'  |  שיחות ותשלומים נבדקו ב־'+when(data.generated_at);
  const steps=byId('steps');steps.replaceChildren();
  addRow(steps,'אנשים שנועה ענתה להם',results.map(r=>count(r?.answered)));
  addRow(steps,'קיבלו את התשובה בוואטסאפ',results.map(r=>count(r?.delivered)));
  addRow(steps,'קיבלו פתיח לעסק בוואטסאפ',results.map(r=>count(r?.wa_openings)));
  if (results.some(r=>r?.wa_drafts!=null)) {
    addRow(steps,'פונים שקיבלו טיוטה מוכנה (שליחה התקבלה)',results.map(r=>count(r?.wa_drafts)));
    addRow(steps,'פונים שאישרו תסריט',results.map(r=>count(r?.wa_approvals)));
  }
  if (Number(results[0]?.site_openings)>0) addRow(steps,'קיבלו פתיח בצ׳אט באתר (מסלול קודם)',[count(results[0]?.site_openings),'לא עובר באתר']);
  addRow(steps,'הזמנות שהגיעו לתשלום',results.map(r=>count(r?.checkout)));
  marketData=data;
  setTrafficDays(data.traffic);
  renderMarket();
  renderClarity(data.clarity);
  byId('viewAd').hidden=!data.flights.some(f=>f.campaign==='120253469086080391');
  byId('report').hidden=false;byId('notice').textContent='';
}
// The private link arrives in the fragment, never in a request URL. Exchange it
// only at the read-only endpoint. Never send it to the admin API or web storage.
let viewKey = null;
function readViewLink() {
  if (!location.hash.startsWith('#view=')) return;
  const match = /^#view=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  viewKey = match ? match[1] : '';
  history.replaceState(null, '', location.pathname + location.search);
}
function setViewerMode(viewOnly) {
  byId('adminLink').hidden = byId('adminDetail').hidden = viewOnly;
  byId('readOnly').hidden = !viewOnly;
}
function accessRequired() {
  byId('report').hidden = byId('registration').hidden = true;
  byId('flightDates').textContent = '';
  byId('notice').textContent = 'לצפייה ללא כניסה יש לפתוח את הקישור הפרטי ללוח של נועה.';
  byId('signIn').hidden = false;
  setViewerMode(false);
}
async function refresh() {
  const button=byId('refresh');button.disabled=true;button.textContent='מרענן…';
  try {
    if (viewKey === '') return accessRequired();
    const options = {credentials:'same-origin', cache:'no-store', redirect:'error'};
    const headers = viewKey ? {authorization:'Bearer ' + viewKey} : {};
    let response = await fetch('/api/noa/dashboard', {...options, headers});
    const viewOnly = response.ok;
    if (response.status === 401 && viewKey === null) {
      // Preserve access for an existing, separately authenticated admin.
      response = await fetch('/api/admin/summary?view=noa', options);
    }
    if (response.status === 401 || response.status === 403) return accessRequired();
    if(!response.ok) throw new Error('report_unavailable');
    render(await response.json());
    viewKey = null;
    byId('signIn').hidden = true;
    setViewerMode(viewOnly);
  } catch {
    byId('notice').textContent=byId('report').hidden && byId('registration').hidden?'הנתונים לא נטענו. אפשר לנסות שוב בלחיצה על ״רענון נתונים״.':'הרענון לא הצליח. מוצגים הנתונים מהבדיקה הקודמת.';
  } finally {button.disabled=false;button.textContent='רענון נתונים';}
}
readViewLink();
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#view=')) location.reload();
});
byId('refresh').addEventListener('click',refresh);
refresh();

