(function(){'use strict';
  var $=function(id){return document.getElementById(id);}, selected=null, serial=0;
  var labels={name:'שם',business_name:'שם העסק',business_type:'תחום',promote:'מה מפרסמים',goal:'מטרה',audience:'קהל',advantage:'בידול',past_experience:'ניסיון קודם',concern:'חשש',avoid:'מה להימנע',liked_direction:'כיוון מועדף',timing:'מועד',decision_maker:'מי מחליט',budget:'תקציב שנמסר'};
  var stages={discovery:'היכרות',considering:'בוחן התאמה',ready:'עניין בהתקדמות — לא מכירה',not_now:'לא עכשיו',human_requested:'ביקש את אלון'};
  var reviewStates={rule:'נבדק לפי כללי השלב',passed:'עבר בדיקת שיחה',corrected:'תוקן לפני השליחה',flagged:'סומן לבדיקה',unavailable:'בדיקת שיחה לא זמינה',historical_pass:'עבר בדיקה בדיעבד',historical_flag:'נמצא ליקוי בדיעבד'};
  var reviewIssues={missed_intent:'בקשת הלקוח',redundant_question:'שאלה מיותרת',missed_objection:'מענה להתנגדות',abstract_value:'תועלת קונקרטית',unclear_step:'הצעד הבא',premature_close:'סגירה מוקדמת',pressure:'לחץ מיותר',unverified_claim:'טענה שלא אומתה'};
  function el(tag,text,parent){var x=document.createElement(tag);if(text!=null)x.textContent=text;if(parent)parent.appendChild(x);return x;}
  function api(query,body){return fetch('/api/admin/wa-customers'+query,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json().then(function(j){if(!r.ok)throw Error(r.status===401?'נדרשת כניסה מחדש.':'הבקשה לא הושלמה.');return j;});});}
  function date(x){return x?new Date(x).toLocaleString('he-IL'):'לא ידוע';}
  function paid(c){return c.payment_status==='refunded'?'הוחזר':c.paid_at?'תשלום אומת'+(c.payment_status==='partially_refunded'?' — החזר חלקי':''):c.payment_status==='pending'?'תשלום ממתין לאישור':c.order_id?'הזמנה נפתחה — לא שולם':'לא נפתחה הזמנה';}
  function title(c){return (c.facts&&c.facts.name&&c.facts.name.value)||(c.facts&&c.facts.business_name&&c.facts.business_name.value)||c.phone||c.contact_id;}
  function draw(c,messages){
    var box=$('waDetail');box.replaceChildren();box.hidden=false;box.style.cssText='margin-top:20px;border-top:1px solid #ddd;padding-top:16px';
    el('h3',title(c)+(c.is_test?' · בדיקה':''),box);el('p',(c.product==='noa_590'?'נועה · 590 ₪ · ':'')+paid(c)+(c.order_id?' · '+c.order_id:''),box);
    var timedPause=c.paused_until&&new Date(c.paused_until)>new Date(), paused=c.handoff_at||timedPause;
    var reasons={payment_or_complaint:'תשלום או תלונה',requested_human:'בקשה לדבר עם אדם',unsupported_media:'הודעת מדיה לבדיקה'};
    el('p',c.opted_out_at?'התקבלה בקשת הסרה ב־'+date(c.opted_out_at):c.handoff_at?'בטיפול ידני · '+(reasons[c.handoff_reason]||'שירות'):timedPause?'המענה האוטומטי מושהה עד '+date(c.paused_until):'המענה האוטומטי זמין בחלון שיחה פתוח.',box);
    if(!c.opted_out_at){
      // A chat taken by hand goes back to Noa, who reads what was written meanwhile. The older studio chat keeps its own button.
      var toggle=el('button',paused?'החזרה לנועה':'לקחת את השיחה ל־7 ימים',box);
      toggle.onclick=function(){toggle.disabled=true;if(paused)$('waStatus').textContent='מחזיר את השיחה לנועה…';api('',{contact_id:c.contact_id,action:paused?'noa':'pause'}).then(function(r){
        if(r.noa)$('waStatus').textContent='השיחה חזרה לנועה. '+(r.noa.answered?'היא ענתה עכשיו להודעה האחרונה של הלקוח.':r.noa.wrote?'היא כתבה עכשיו ללקוח והמשיכה מהמקום שבו השיחה נמצאת.':r.noa.waiting?'ההודעה האחרונה של הלקוח ממתינה לה, והיא תענה בהודעה הבאה שלו.':'היא תענה כשהלקוח יכתוב שוב.');
        return detail(c.contact_id);}).catch(function(e){$('waStatus').textContent=e.message;toggle.disabled=false;});};
      if(paused&&c.product==='ad_1290'){
        var old=el('button','החזרת המענה האוטומטי',box);old.style.marginInlineStart='8px';
        old.onclick=function(){old.disabled=true;api('',{contact_id:c.contact_id,action:'resume'}).then(function(){return detail(c.contact_id);}).catch(function(e){$('waStatus').textContent=e.message;old.disabled=false;});};
      }
    }
    el('h4','סיכום מכירתי — ניתוח מערכת לבדיקה',box);
    var a=c.analysis||{};el('p',(stages[a.stage]||'טרם סוכם')+' · עודכן '+date(c.analyzed_at),box);
    if(a.checkout_link_created)el('p','נוצר קישור אישי להזמנה. זה אינו אישור תשלום; המצב המאומת מוצג למעלה.',box);
    [['תמונת מצב',a.summary],['ההתנגדות המרכזית',a.objection],['הצעד הבא',a.next_step]].forEach(function(p){el('p',p[0]+': '+(p[1]||'לא ידוע'),box);});
    var facts=el('details',null,box);el('summary','פרטים שנמסרו והציטוטים התומכים',facts);
    Object.entries(c.facts||{}).forEach(function(p){el('p',(labels[p[0]]||p[0])+': '+p[1].value,facts);var quote=el('blockquote','״'+p[1].quote+'״ · '+date(p[1].source_at),facts);quote.style.whiteSpace='pre-wrap';});
    var transcript=el('details',null,box);el('summary','השיחה — עד 300 הודעות אחרונות',transcript);
    messages.forEach(function(m){
      var row=el('div',null,transcript);row.style.cssText='padding:12px 0;border-bottom:1px solid #ddd';
      var speaker={in:'לקוח',out:m.is_noa?'נועה':'מיטל',owner:'אלון'}[m.direction]||m.direction;
      el('strong',speaker+' · '+date(m.message_at),row);
      var text=el('p',m.body||'['+(m.message_type||'מדיה')+']',row);text.style.whiteSpace='pre-wrap';
      if(m.direction!=='out')return;
      var delivery={accepted:'התקבל במטא',held:'לא נשלח — מושהה',failed:'נכשל',uncertain:'שליחה לא ודאית',sending:'בשליחה'}[m.status]||m.status;
      if(m.delivery_status)delivery+=' · '+({delivered:'נמסר',read:'נקרא',sent:'נשלח',failed:'מסירה נכשלה'}[m.delivery_status]||m.delivery_status);
      var review=m.noa_sales_review;
      if(review&&reviewStates[review.outcome]){
        delivery+=' · '+reviewStates[review.outcome];
        var issues=(review.issues||[]).map(function(issue){return reviewIssues[issue];}).filter(Boolean);
        if(issues.length)delivery+=' ('+issues.join(', ')+')';
      }else if(m.is_noa&&m.status==='accepted')delivery+=' · ממתין לבדיקה';
      el('small','מצב: '+delivery,row);
    });
  }
  function detail(contact){selected=contact;return api('?contact='+encodeURIComponent(contact)+'&tests='+($('waTests').checked?'1':'0')).then(function(r){if(selected!==contact)return;if(r.cards[0])draw(r.cards[0],r.messages);});}
  window.loadWaCustomers=function(){var n=++serial;$('waStatus').textContent='טוען כרטיסים…';return api('?tests='+($('waTests').checked?'1':'0')).then(function(r){if(n!==serial)return;var box=$('waCards');box.replaceChildren();$('waStatus').textContent=r.cards.length?r.cards.length+' שיחות מוצגות (עד 100 האחרונות).':'אין עדיין שיחות בטווח התצוגה.';
      r.cards.forEach(function(c){var b=el('button',title(c)+' · '+(stages[c.analysis&&c.analysis.stage]||'טרם סוכם')+' · '+(c.product==='noa_590'?'נועה · 590 ₪ · ':'')+paid(c)+(c.is_test?' · בדיקה':''),box);b.style.cssText='display:block;width:100%;text-align:right;margin:8px 0;white-space:normal';b.onclick=function(){detail(c.contact_id).catch(function(e){$('waStatus').textContent=e.message;});};});
      if(selected&&r.cards.some(function(c){return c.contact_id===selected;}))return detail(selected);$('waDetail').hidden=true;
    }).catch(function(e){$('waStatus').textContent=e.message;});};
  $('waTests').onchange=window.loadWaCustomers;
})();
