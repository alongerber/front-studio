import {createBehavior} from './behavior-core.js';
const tracking=document.body.dataset.noaBehavior;
if(tracking==='live'||tracking==='preview'){
 const p=new URLSearchParams(location.search);
 const channel=window.FRONT?.noaChannel||(p.get('utm_campaign')==='front_noa_website'||location.pathname==='/n/noa'?'site_ad':p.has('utm_source')||document.referrer&&!document.referrer.startsWith(location.origin+'/')?'site_other':'site_direct');
 const ad=channel==='site_ad'&&/^\d{5,22}$/.test(p.get('ad_id')||'')?p.get('ad_id'):null;
 const ua=navigator.userAgent||'',context=/instagram/i.test(ua)?'instagram':/fban|fbav/i.test(ua)?'facebook':/mobi|android|iphone/i.test(ua)?'mobile':'desktop';
 const qa=tracking==='preview'||p.get('test')==='1'||p.get('utm_source')==='qa';
 const b=createBehavior(),all=[...document.querySelectorAll('[data-noa-section]')],controls=[...document.querySelectorAll('[data-noa-action]')],examples=[...document.querySelectorAll('[data-noa-example]')],v=document.querySelector('video.js-loop');
 let prevTime=null,watched=new Set(),lastTick=performance.now(),ticks=0,maxDepth=0,finished=false;
 const vh=()=>window.innerHeight||document.documentElement.clientHeight;
 const visiblePx=el=>{const r=el.getBoundingClientRect();return Math.max(0,Math.min(r.bottom,vh())-Math.max(r.top,0));};
 const significant=el=>{const r=el.getBoundingClientRect(),parent=el.closest('.strip')?.getBoundingClientRect(),left=Math.max(r.left,0,parent?.left??0),right=Math.min(r.right,window.innerWidth,parent?.right??window.innerWidth);return r.width>0&&right-left>=Math.min(r.width,window.innerWidth)*.5&&visiblePx(el)>=Math.min(r.height,vh())*.5&&visiblePx(el)>0;};
 const flush=()=>{const counts=b.drain();if(!Object.keys(counts).length)return;
  // Do not retry an uncertain write and do not delay navigation; a failed request stays a measurement gap.
  try{fetch('/api/noa/behavior',{method:'POST',headers:{'content-type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,body:JSON.stringify({channel,ad,context,qa,counts})}).catch(()=>{});}catch{}
 };
 const sample=(seconds=1)=>{
  if(document.visibilityState!=='visible'||finished){prevTime=null;return;}
  const now=performance.now();if(now-lastTick<700){return;}lastTick=now;
  const visible=all.filter(significant);const main=[...visible].sort((a,z)=>visiblePx(z)-visiblePx(a))[0];
  // Depth is scroll offset divided by scrollable range; a non-scrollable page is already fully displayed.
  const height=document.documentElement.scrollHeight,range=Math.max(0,height-vh());
  maxDepth=Math.max(maxDepth,range===0?100:Math.min(100,Math.floor(window.scrollY/range*100)));
  const vv=!!v&&significant(v), current=v?.currentTime,playing=vv&&!v.paused&&!v.ended&&!v.seeking&&v.readyState>=2&&Number.isFinite(v.duration)&&v.duration>0;
  let watching=false,videoElapsed=0;
  if(playing&&prevTime!==null&&current!==prevTime){
   let delta=current-prevTime;if(delta<0&&prevTime>v.duration-2)delta=v.duration-prevTime+current;
   if(delta>0&&delta<=2.5){
    watching=true;videoElapsed=delta;
    // Count covered half-second bins rather than pretending the latest position equals full watch.
    const from=prevTime,to=current>=from?current:v.duration;
    for(let pos=from;pos<to;pos+=.5)watched.add(Math.floor(pos*2));
    if(current<from)for(let pos=0;pos<current;pos+=.5)watched.add(Math.floor(pos*2));
   }
  }
  prevTime=playing?current:null;
  b.sample({section:main?.dataset.noaSection,seen:visible.map(e=>e.dataset.noaSection),controls:controls.filter(significant).map(e=>e.dataset.noaAction),exampleSeen:examples.filter(significant).map(e=>e.dataset.noaExample),depth:maxDepth,videoVisible:vv,watching,seconds,videoElapsed,coverage:v?.duration?Math.min(100,watched.size/Math.ceil(v.duration*2)*100):0});
  if(++ticks%5===0)flush();
 };
 // A page counted only when visible; start immediately without waiting for first interval.
 lastTick=performance.now()-1000;sample(0);flush();
 const interval=setInterval(sample,1000);
 document.addEventListener('click',e=>{const action=e.target.closest?.('[data-noa-action]');if(action&&!action.dataset.noaAction.endsWith('_input')){b.action(action.dataset.noaAction);flush();}},true);
 document.addEventListener('focusin',e=>{const action=e.target.dataset?.noaAction;if(action?.endsWith('_input')){b.action(action);flush();}},true);
 document.addEventListener('input',e=>{if(e.target.hasAttribute?.('data-biz')&&e.target.value.trim()){b.flag('name_entered');flush();}},true);
 v?.addEventListener('error',()=>{b.flag('video_error');flush();});
 v?.addEventListener('waiting',()=>{if(document.visibilityState==='visible'&&significant(v)){b.flag('video_wait');flush();}});
 v?.addEventListener('seeking',()=>{prevTime=null;});
 document.addEventListener('visibilitychange',()=>{prevTime=null;if(document.visibilityState==='hidden')flush();else{lastTick=performance.now()-1000;sample(0);}});
 window.addEventListener('pagehide',e=>{if(!e.persisted){b.exit();finished=true;clearInterval(interval);}flush();});
}
