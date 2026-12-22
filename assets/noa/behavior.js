import {createBehavior} from './behavior-core.js';
import {browserContext,noaSiteContext,sendOperational} from './browser-compat.js';
const tracking=document.body.dataset.noaBehavior;
if(tracking==='live'||tracking==='preview'){
 const p=new URLSearchParams(location.search);
 const channel=window.FRONT?.noaChannel||noaSiteContext(location.href,document.referrer);
 const ad=channel==='site_ad'&&/^\d{5,22}$/.test(p.get('ad_id')||'')?p.get('ad_id'):null;
 const context=browserContext(navigator.userAgent);
 const qa=tracking==='preview'||p.get('test')==='1'||p.get('utm_source')==='qa';
 const b=createBehavior(),all=[...document.querySelectorAll('[data-noa-section]')],controls=[...document.querySelectorAll('[data-noa-action]')],examples=[...document.querySelectorAll('[data-noa-example]')],v=document.querySelector('video.js-loop');
 let prevTime=null,watched=new Set(),lastTick=performance.now(),ticks=0,maxDepth=0,finished=false,ctaAt=null,videoVisibleTicks=0,videoEverPlayed=false;
 const viewport=()=>({top:window.visualViewport?.offsetTop||0,left:window.visualViewport?.offsetLeft||0,width:window.visualViewport?.width||window.innerWidth,height:window.visualViewport?.height||window.innerHeight||document.documentElement.clientHeight});
 const vh=()=>viewport().height;
 const visiblePx=el=>{const r=el.getBoundingClientRect(),vp=viewport();return Math.max(0,Math.min(r.bottom,vp.top+vp.height)-Math.max(r.top,vp.top));};
 const significant=el=>{const r=el.getBoundingClientRect(),parent=el.closest('.strip')?.getBoundingClientRect(),vp=viewport(),left=Math.max(r.left,vp.left,parent?.left??vp.left),right=Math.min(r.right,vp.left+vp.width,parent?.right??vp.left+vp.width);return r.width>0&&right-left>=Math.min(r.width,vp.width)*.5&&visiblePx(el)>=Math.min(r.height,vh())*.5&&visiblePx(el)>0;};
 const flush=(urgent=false)=>{const counts=b.drain();if(!Object.keys(counts).length)return;
  // Do not retry an uncertain write and do not delay navigation; a failed request stays a measurement gap.
  sendOperational('/api/noa/behavior',{channel,ad,context,qa,counts},{urgent});
 };
 const sample=(seconds=1)=>{
  if(document.visibilityState!=='visible'||finished){prevTime=null;return;}
  const now=performance.now();if(now-lastTick<700){return;}lastTick=now;
  const visible=all.filter(significant);const main=[...visible].sort((a,z)=>visiblePx(z)-visiblePx(a))[0];
  // Depth is scroll offset divided by scrollable range; a non-scrollable page is already fully displayed.
  const height=document.documentElement.scrollHeight,range=Math.max(0,height-(document.documentElement.clientHeight||window.innerHeight));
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
  if(watching||v?.currentTime>0.1)videoEverPlayed=true;
  if(vv&&seconds)videoVisibleTicks++;else if(!vv)videoVisibleTicks=0;
  const playButton=document.querySelector('[data-noa-play]');
  if(playButton&&vv&&videoVisibleTicks>=3&&v.paused){
   playButton.hidden=false;
   if(!videoEverPlayed&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)b.flag('video_autoplay_blocked');
  }
  prevTime=playing?current:null;
  b.sample({section:main?.dataset.noaSection,seen:visible.map(e=>e.dataset.noaSection),controls:controls.filter(significant).map(e=>e.dataset.noaAction),exampleSeen:examples.filter(significant).map(e=>e.dataset.noaExample),depth:maxDepth,videoVisible:vv,watching,seconds,videoElapsed,coverage:v?.duration?Math.min(100,watched.size/Math.ceil(v.duration*2)*100):0});
  if(++ticks%5===0)flush();
 };
 // A page counted only when visible; start immediately without waiting for first interval.
 lastTick=performance.now()-1000;sample(0);flush();
 const interval=setInterval(sample,1000);
 document.addEventListener('click',e=>{const action=e.target.closest?.('[data-noa-action]');if(action&&!action.dataset.noaAction.endsWith('_input')){b.action(action.dataset.noaAction);if(action.dataset.noaAction.endsWith('_cta'))ctaAt=performance.now();flush(true);}},true);
 document.addEventListener('focusin',e=>{const action=e.target.dataset?.noaAction;if(action?.endsWith('_input')){b.action(action);flush();}},true);
 document.addEventListener('input',e=>{if(e.target.hasAttribute?.('data-biz')&&e.target.value.trim()){b.flag('name_entered');flush();}},true);
 v?.addEventListener('error',()=>{b.flag('video_error');flush();});
 v?.addEventListener('waiting',()=>{if(document.visibilityState==='visible'&&significant(v)){b.flag('video_wait');flush();}});
 v?.addEventListener('seeking',()=>{prevTime=null;});
 const play=document.querySelector('[data-noa-play]');
 if(v&&play){
  v.addEventListener('playing',()=>{videoEverPlayed=true;play.hidden=true;});
  play.addEventListener('click',()=>{b.flag('video_manual_play');flush(true);try{Promise.resolve(v.play()).catch(()=>{play.hidden=false;});}catch{play.hidden=false;}});
 }

 document.addEventListener('visibilitychange',()=>{prevTime=null;if(document.visibilityState==='hidden'){if(ctaAt!==null&&performance.now()-ctaAt<=8000)b.flag('cta_backgrounded');flush(true);}else{lastTick=performance.now()-1000;sample(0);}});
 window.addEventListener('pagehide',e=>{b.exit();if(!e.persisted){finished=true;clearInterval(interval);}if(ctaAt!==null&&performance.now()-ctaAt<=8000)b.flag('cta_backgrounded');flush(true);});
}
