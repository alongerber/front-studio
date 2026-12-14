/* No visitor identifier. A random handoff code is created only by an explicit contact action. */
(function(){
 const d=event=>window.FRONT?.diagnostic?.(event), p=new URLSearchParams(location.search);
 const inputs=[...document.querySelectorAll('[data-biz]')];
 const links=[...document.querySelectorAll('a[data-wa]')];
 const channel=window.FRONT?.noaChannel||'site_other';
 const prefix={site_ad:'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי:',site_direct:'היי נועה, הגעתי לאתר שלך. העסק שלי:',site_other:'היי נועה, אשמח לשורת פתיחה. העסק שלי:'}[channel];
 const ad=channel==='site_ad'&&/^\d{5,22}$/.test(p.get('ad_id')||'')?p.get('ad_id'):null;
 const qa=p.get('test')==='1'||p.get('utm_source')==='qa';
 const wa=text=>'https://wa.me/972559501280?text='+encodeURIComponent(text);
 function render(name){document.querySelectorAll('.js-name').forEach(e=>e.textContent=name||'העסק שלך');links.forEach(a=>a.href=wa(prefix+' '+name));}
 inputs.forEach(inp=>inp.addEventListener('input',()=>{inputs.forEach(o=>{if(o!==inp)o.value=inp.value});render(inp.value.trim());if(inp.value.trim())d('name_entered');}));
 render('');
 links.forEach(a=>a.addEventListener('click',()=>{
  d('revenue_wa_click');
  try{
   const code=Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>b.toString(16).padStart(2,'0')).join('');
   a.href=wa(prefix+' '+(inputs[0]?.value.trim()||'')+'\nקוד פנייה: '+code+(ad?' · מודעה: '+ad:''));
   const payload=JSON.stringify({code,ad,channel,qa});
   // A handoff is idempotent and the native link must never wait for it.
   let queued=false;try{queued=typeof navigator.sendBeacon==='function'&&navigator.sendBeacon('/api/noa/handoff',new Blob([payload],{type:'application/json'}));}catch{}
   if(!queued)fetch('/api/noa/handoff',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,headers:{'content-type':'application/json'},body:payload}).catch(()=>{});
  }catch{}
 }));
 const v=document.querySelector('.js-loop');
 if(v){
  v.addEventListener('playing',()=>d('hero_play'));if(!v.paused&&v.readyState>=2)d('hero_play');
  v.addEventListener('timeupdate',()=>{if(v.currentTime>=3)d('hero_3s')});
  v.addEventListener('error',()=>d('hero_error'));
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){v.removeAttribute('autoplay');v.pause();}
  else setTimeout(()=>{if(v.currentTime===0)d('hero_slow')},5000);
 }
 if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>entries.filter(e=>e.isIntersecting).forEach(e=>{d(e.target.matches('a[data-wa]')?'wa_seen':'revenue_offer_seen');observer.unobserve(e.target);}),{threshold:.35});
  links.forEach(a=>observer.observe(a));const offer=document.querySelector('.hb');if(offer)observer.observe(offer);
 }
 d('app_ready');
 const visible=()=>{if(document.visibilityState==='visible')requestAnimationFrame(()=>{if(document.visibilityState==='visible')d('revenue_visible')})};
 document.addEventListener('visibilitychange',visible);visible();
})();
