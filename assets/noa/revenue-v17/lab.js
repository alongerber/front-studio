'use strict';
const el=id=>document.getElementById(id);
const modelLabel=id=>({'openai/gpt-6.3-astra':'GPT-6.3 Astra','openai/gpt-6.2-sol':'GPT-6.2 Sol','openai/gpt-4.1':'GPT-4.1 · זמני'}[id]||id);
const keyParam=new URLSearchParams(location.hash.slice(1)).get('k');
if(keyParam){sessionStorage.setItem('noa-revenue-key',keyParam);history.replaceState(null,'',location.pathname);}
const key=sessionStorage.getItem('noa-revenue-key')||'';
let token=null,busy=false,latest=null,business=sessionStorage.getItem('noa-lab-business')||'';
sessionStorage.removeItem('noa-lab-business');
const stages={brief:'אפיון',draft:'תסריט ממתין לאישור',approved:'התסריט אושר',paid:'תשלום מדומה',delivered:'מסירה מדומה',permission:'ממתינה לרשות',demo:'הדגמת המשך',completed:'סיום',closed:'הלקוח ביקש לעצור'};
const factLabels={business:'שם העסק',offer:'מה מקדמים',audience:'קהל היעד',goal:'יעד הסרטון',cta:'מה הצופה עושה',differentiator:'סיבה לבחור בעסק',tone:'סגנון'};
const objectionLabels={price:'מחיר / ערך',trust:'אמון / הוכחה',effort:'מאמץ / זמן',fit:'התאמה / סגנון',delay:'דחייה',decision:'החלטה / שותף',risk:'חשש מתוצאה או סיכון'};
const needLabels={missed_leads:'קליטת פניות',appointments:'תורים ותיאומים',quotes:'מעקב הצעות מחיר',repeated_questions:'מענה לשאלות חוזרות',empty_slots:'מילוי תורים פנויים'};
const errors={gateway_credits_required:'יתרת קרדיטי המודל ב־Vercel אזלה.',lab_model_timeout:'לא התקבלה תשובה בזמן. ההודעה עדיין בשדה; אפשר לנסות שוב.',sol_requires_credits:'GPT-6.2 Sol עדיין חסום בחשבון Vercel. לא הוחלף מודל. ניתן לטעון קרדיטים, או לבחור במפורש GPT-4.1 לבדיקה זמנית בלבד.',access_required:'זהו חדר בדיקה פרטי. פתח את הקישור האישי שנשלח לך.',lab_unavailable:'חדר הבדיקה אינו זמין או שתוקף הגישה הסתיים.',preview_only:'חדר הניסוי זמין רק בסביבת בדיקה.',followup_draft_unavailable:'לא נוצר פולואפ מתאים. לא נשלחה הודעה.',quality_retry_required:'הטיוטה לא עמדה בכללי האיכות. שלח שוב או נסח את הבקשה אחרת.',session_expired:'תוקף השיחה פג. פתח שיחה חדשה.',model_unavailable:'המודל לא החזיר תשובה. אנא נסה שוב.',model_output_invalid:'המודל החזיר מענה לא תקין. נסה שוב.',turn_limit:'הגעת למגבלת השיחה. פתח שיחה חדשה.'};
function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
function msg(role,text){const b=node('div',null,'bubble '+role);if(role!=='note')b.append(node('span',role==='noa'?'נועה':'אתה','who'));b.append(document.createTextNode(text));el('messages').append(b);el('messages').scrollTop=el('messages').scrollHeight;return b;}
function notice(text,error=false){el('notice').textContent=text;el('notice').className=error?'error':'';}
function setBusy(v){busy=v;el('composer').setAttribute('aria-busy',String(v));el('send').disabled=v||!token;el('send').textContent=v?'שולח…':'שלח';el('reset').disabled=v;el('pilot').disabled=v;el('model').disabled=v;el('researchProfile').disabled=v||el('model').value==='qa';document.querySelectorAll('#actions button').forEach(b=>b.disabled=v);}
async function api(action,payload={}){
 const abort=new AbortController();
 const profile=el('researchProfile').value;
 const timer=setTimeout(()=>abort.abort(),profile==='recast'||profile==='direct_front'?45000:profile==='taste'?75000:125000);
 let r,d;
 try{
  r=await fetch('/api/noa/revenue-lab',{method:'POST',signal:abort.signal,headers:{'content-type':'application/json','x-noa-lab-key':key},body:JSON.stringify({action,token,...payload})});
  try{d=await r.json();}catch{throw Error('lab_unavailable');}
 }catch(e){if(abort.signal.aborted)throw Error('lab_model_timeout');throw e;}
 finally{clearTimeout(timer);}
 if(!r.ok||!d.ok){if(d.token)token=d.token;const e=Error(d.error||'lab_unavailable');e.detail=d.detail;e.usage=d.usage;throw e;}token=d.token;latest=d.analysis;return d;
}
const row=(label,value,quote)=>{const e=node('div',null,'fact'); e.append(node('strong',label+': '+value));if(quote)e.append(node('span','מתוך השיחה: ״'+quote+'״','quote'));return e;};
function render(a){
 const research=['research','persona','persona_examples','taste'].includes(a.researchProfile);
 const profileLabel={direct_front:'F6 · נועה השובבה',recast:'E · אפיון של קלוד',taste:'D · לפי מבחן הטעם',research:'A · השיטה הקודמת במעבדה',persona:'B · בלי דוגמאות',persona_examples:'C · עם דוגמאות לתסריט'}[a.researchProfile]||'גרסה מקורית';
 el('briefReady').textContent=a.stage==='brief'?({offer:'חסר: מה בדיוק מקדמים.',angle:'חסר: למי או למה שיבחרו בעסק.',action:'חסר: מה הצופה אמור לעשות.'}[a.briefReadiness]||(research&&a.researchProfile!=='taste'&&!a.researchTexture?'חסר פרט אחד שמבדיל את העסק.':'יש מספיק מידע לכתיבה.')):'התסריט עבר לשלב הבא.';
 const recast=a.recast;
 if(recast)el('briefReady').textContent=recast.mayWrite
   ?(recast.readiness.ctaDefault?'אפשר לכתוב. אם לא נמסרה פעולה: ״פנו לפרטים״ כברירת מחדל.':'אפשר לכתוב לפי הפרטים שהתקבלו.')
   :a.stage==='brief'?(recast.readiness.offer?'חסר פרט מוחשי אחד על השירות.':'חסר שם המוצר או השירות.'):'השיחה הסתיימה.';
 const c=a.creative;
 el('creative').textContent=c?.quality_profile==='research'
  ?c.directions+' כיוונים נבדקו · המסר הובן בבדיקה עיוורת · העובדות נבדקו מול הבריף · מבחן אנושי טרם נערך · '+Math.round(c.elapsed_ms/1000)+' שנ׳'+(c.prompt_version?' · '+c.prompt_version+(c.example_ids?.length?' · '+c.example_ids.length+' דוגמאות לתסריט':''):'')
  :c?'הגרסה הקודמת: '+c.directions+' כיוונים נבדקו'+(c.fact_bank_rows?' · '+c.fact_bank_rows+' עובדות · '+c.alternatives+' ניסוחים פנימיים':'')+(c.elapsed_ms?' · '+Math.round(c.elapsed_ms/1000)+' שנ׳':''):'עדיין לא נכתב תסריט.';
 if(recast)el('creative').textContent=recast.candidate
  ?(recast.candidate.status==='review'?'טיוטה לבדיקה אנושית, לא מאושרת':'לא הוצגה טיוטה · '+(recast.candidate.reason==='facts'?'לא נאמנה לבריף':recast.candidate.reason==='format'?'פורמט לא מתאים':'הכתיבה לא הושלמה'))+' · '+(recast.candidate.elapsedMs/1000).toFixed(1)+' שנ׳'
  :'עדיין לא נוצרה טיוטה.';
 if(a.researchProfile==='direct_front'){
  const demo=a.direct?.demo;
  el('briefReady').textContent=a.facts?.offer?'ההצעה נקלטה. אין צורך בכפתור כתיבה.':demo?'דוגמה בלבד — לא נפתח בריף לעסק.':'עוד לא זוהה מה העסק מוכר.';
  el('creative').textContent=a.direct?.reason?'לא הוצגה טיוטה בתור הזה: '+({unverified_creative_claim:'טענה לא אומתה',fact_check_unavailable:'בדיקת העובדות לא הושלמה',creative_format:'פורמט לא תקין',retryable_draft:'הפרטים נשמרו, אפשר לנסות שוב'}[a.direct.reason]||'מענה לא עבר את בדיקת התור')
   :a.direct?.kind==='sample'?'דוגמת כתיבה בלבד · לא סרטון שצולם, ללא אישור או תשלום':a.direct?.kind==='script'?'טיוטה לבדיקה בלבד':a.direct?.kind==='idea'?'נוסח ראשוני, לא תסריט מאושר':'אפשר להתכתב כרגיל.';
 }
 el('status').textContent=(stages[a.stage]||a.stage)+' · '+(a.pilot==='observe'?'מדידה בלבד':'בדיקת המשך')+' · '+modelLabel(a.model)+' · '+profileLabel;
 el('facts').replaceChildren();const fs=Object.entries(a.facts||{});if(!fs.length)el('facts').textContent='עוד אין מידע.';fs.forEach(([f,v])=>el('facts').append(row(factLabels[f]||f,v.value,v.quote)));if(research&&a.researchTexture)el('facts').append(row('פרט ייחודי',a.researchTexture.value,a.researchTexture.quote));
 el('objection').replaceChildren();if(a.objection){el('objection').append(row('חשש',objectionLabels[a.objection.kind]||a.objection.kind,a.objection.quote),node('p','השערה לבדיקה: '+a.objection.hypothesis,'small'));}else el('objection').textContent='עוד לא זוהה חשש ממשי.';
 el('need').replaceChildren();if(a.need){el('need').append(row('צורך אפשרי',needLabels[a.need.kind]||a.need.kind,a.need.quote),node('p',a.pilot==='observe'?'מדידה בלבד: לא תוצע מערכת.':'הצעה רק אחרי מסירה, שביעות רצון ורשות.','small'));}else el('need').textContent='לא זוהה צורך נוסף.';
 const us=a.usage;el('usage').textContent=us?us.calls+' קריאות · '+us.input+' קלט · '+us.output+' פלט'+(!a.model.endsWith('4.1')?' · אומדן $'+us.estimatedUsd.toFixed(4):' · בדיקת 4.1'):'טרם בוצעה קריאת מודל.';
 const milestones=[['started','תחילת שיחה'],['script_delivered','תסריט מלא בחינם'],['script_approved','אישור מפורש'],['payment_simulated','תשלום 590 ₪ (מדומה)'],['delivery_simulated','מסירה (מדומה)'],['satisfaction_confirmed','שביעות רצון'],['permission_requested','בקשת רשות להצעת המשך'],['demo_permission','הסכמה להדגמה']];
 const directSteps={script_delivered:!!a.direct?.draftId,script_approved:!!a.direct?.draftId&&a.direct?.approvalId===a.direct.draftId};
 el('progress').replaceChildren(...milestones.map(([ev,lab])=>node('li',lab,a.events.includes(ev)||directSteps[ev]?'done':'')));
 el('actions').replaceChildren();const acts=[];
 if(a.direct?.mayPreviewFollowup)acts.push(['direct_followup_preview','דמה תזכורת אחרי הסכמה',false]);
 const wasDeferred=a.events.at(-1)==='deferred';
 const directAction=a.researchProfile==='direct_front'&&a.stage==='brief'&&!wasDeferred&&!a.direct?.retryDraft
   ?{opening:['direct_opening','תראי לי פתיח בחינם',true],draft:['direct_draft','תכתבי לי תסריט מלא',true],approve_draft:['direct_approve','מאשר את התסריט',true]}[a.direct?.nextStep]:null;
 if(directAction)acts.push(directAction);
 if(a.researchProfile==='direct_front'&&a.direct?.retryDraft)acts.push(['direct_retry','נסי שוב',true]);
 if(recast?.mayWrite)acts.push(['recast_write',recast.candidate?'כתוב מועמד נוסף':'כתוב טיוטה לבדיקה',true]);
 if(a.mayRetryDraft)acts.push(['retry_draft','נסי שוב',true]);
 if(a.mayApprove)acts.push(['approve','מאשר את התסריט',true]);if(a.mayPay)acts.push(['simulate_payment','השלם תשלום מדומה של 590 ₪',true]);
 if(a.mayDeliver)acts.push(['simulate_delivery','דמה מסירת סרטון',true]);if(a.maySatisfy)acts.push(['satisfied','אני מרוצה מהסרטון',true]);
 if(a.mayDemo){acts.push(['demo_yes','כן, ארצה לראות הדגמה',true],['demo_no','לא תודה',false]);}
 if(a.mayFollowup)acts.push(['followup_preview','תצוגת פולואפ בלבד',false]);
 for(const [action,label,primary] of acts){const b=node('button',label,primary?'primary':'');b.type='button';b.addEventListener('click',()=>action==='retry_draft'?sendMessage('נסי שוב, תכתבי לפי מה שיש',true):action==='recast_write'?writeCandidate():action==='direct_followup_preview'?runControl(action,label):action.startsWith('direct_')?sendMessage(label):runControl(action,label));el('actions').append(b);}
 if(['completed','closed'].includes(a.stage))el('message').placeholder='השיחה הסתיימה. אפשר להתחיל שיחה חדשה.';
 else el('message').placeholder=a.researchProfile==='direct_front'&&!a.turns?'מה העסק שלך מציע?':'כתוב לנועה…';
}
async function runControl(action,label){if(busy)return;setBusy(true);try{const d=await api(action,action==='direct_followup_preview'?{simulateConsent:true}:{});msg('note',['followup_preview','direct_followup_preview'].includes(action)?'הדמיית פולואפ לאחר הסכמה · לא נשלח ללקוח':label);msg('noa',d.reply);render(d.analysis);notice('חדר בדיקה בלבד — אין שליחה או חיוב.');}catch(e){notice(errors[e.message]||'לא בוצעה הפעולה. נסה שוב.',true);}finally{setBusy(false);}}
async function start(){if(busy)return;setBusy(true);token=null;el('messages').replaceChildren();el('actions').replaceChildren();try{const d=await api('start',{business,pilot:el('pilot').value,qaModel:el('model').value==='qa',researchProfile:el('researchProfile').value});business='';if(d.reply)msg('noa',d.reply);render(d.analysis);notice(el('model').value==='qa'?'בדיקת 4.1 זמנית; לא מדובר במודל Sol.':modelLabel(d.analysis.model)+' · ללא חיוב לקוח וללא שליחה לוואטסאפ.');}catch(e){notice(errors[e.message]||'לא ניתן לפתוח את חדר הבדיקה.',true);}finally{setBusy(false);}}
el('reset').addEventListener('click',start);
el('pilot').addEventListener('change',start);
el('model').addEventListener('change',start);
el('researchProfile').addEventListener('change',start);
async function sendMessage(value,fromDraftRetry=false){
 if(busy||!token||!value)return;
 setBusy(true);const pending=msg('user',fromDraftRetry?'נסי שוב':value);
 notice('');
 try{
  const d=await api('message',{text:value});
  if(!fromDraftRetry&&el('message').value.trim()===value)el('message').value='';
  if(d.action==='qa_sample')msg('note','דוגמת כתיבה · לא סרטון שצולם');
  if(d.reply)msg('noa',d.reply);render(d.analysis);notice(!d.reply&&d.analysis.stage==='closed'?'השיחה הסתיימה.':'');
  if(d.analysis.recast?.autoWrite)await writeCandidate(true);
 }catch(e){
  pending.remove();
  if(e.message==='gateway_credits_required'){
   notice('יתרת קרדיטי המודל ב־Vercel אזלה. פרטי השיחה וההודעה שכתבת נשמרו.',true);
   el('creative').textContent='קריאת המודל נעצרה לפני קבלת תשובה. זו בעיית יתרה, לא בדיקת טיוטה.';
   return;
  }
  if(latest?.researchProfile==='direct_front'&&(e.detail==='direct_rules_rejected:price'||/^direct_rules_rejected:draft_[a-z_]+$/.test(e.detail||'')||e.message==='quality_retry_required')){
   el('creative').textContent='לא התקבלה תשובה בתור הזה. פרטי העסק נשמרו.'+(e.detail?' · '+e.detail:'')+(e.usage?.calls?' · '+e.usage.calls+' קריאות מודל':'');
   notice(latest.direct?.nextStep==='draft'?'לא התקבלה תשובה. אפשר ללחוץ על ״תכתבי לי תסריט מלא״ בלי לשנות את הפרטים.':'לא התקבלה תשובה. אפשר לשלוח שוב את אותה הודעה בלי לנסח אותה מחדש.',true);
   return;
  }
  if(/^direct_rules_rejected:draft_[a-z_]+$/.test(e.detail||'')||
    /^direct_rules_rejected:(?:creative_facts|creative_format|unsupported_number|unearned_draft|mode|unsafe_or_empty)$/.test(e.detail||'')&&/תסריט|סקריפט|פרסומת מלאה|\bscript\b/i.test(value)){
   notice('נועה לא הצליחה לאמת את הטיוטה. הבקשה נשארה בשדה — אין צורך לנסח אותה מחדש.',true);
   el('creative').textContent='טיוטת התסריט לא הוצגה. הפרטים הקודמים של העסק נשמרו.';
   return;
  }
  if(e.detail)el('creative').textContent='בקרת האיכות עצרה את הניסיון: '+e.detail+' · '+(e.usage?.calls||0)+' קריאות מודל';
  notice(errors[e.message]||'לא התקבלה תשובה. ההודעה לא נרשמה; אפשר לנסות שוב.',true);
 }finally{setBusy(false);}
}
async function writeCandidate(inMessage=false){
 if((busy&&!inMessage)||!token||!latest?.recast?.mayWrite)return;
 setBusy(true);
 try{
  const d=await api('recast_write');
  if(d.action==='qa_candidate')msg('note',d.analysis.recast.candidate.ctaDefault?'טיוטה לא מאושרת · הפעולה ״פנו לפרטים״ היא ברירת מחדל':'טיוטה לא מאושרת · לבדיקה בלבד');
  msg('noa',d.reply);render(d.analysis);notice('');
 }catch(e){notice(errors[e.message]||'לא נוצרה טיוטה; הפרטים שנקלטו עדיין בשיחה.',true);}
 finally{if(!inMessage)setBusy(false);}
}
el('composer').addEventListener('submit',e=>{
 e.preventDefault();
 sendMessage(el('message').value.trim());
});
start();
