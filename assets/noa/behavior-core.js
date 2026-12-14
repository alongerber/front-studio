export const sections=['hero','process','value','industries','benefits','price','fit','final','footer'];
export const examples=['mechanic','bakery','salon','boutique','lock'];
export const actions=['nav','hero_cta','price_cta','final_cta','hero_input','final_input','privacy','accessibility'];
export const scrollLevels=[25,50,75,90,100];
export const timeLevels=[5,10,20,30,60,120];
export const filmLevels=[3,5,10,20,30,60];
export const coverLevels=[25,50,75,95];
const flags=['visible','exit_reported','exit_without_cta','exit_after_cta','video_seen','video_play','video_error','video_wait','name_entered','video_full_pass','video_manual_play','video_autoplay_blocked','cta_backgrounded'];
export const behaviorKeys=new Set([...flags,...scrollLevels.map(n=>'scroll_'+n),...timeLevels.map(n=>'time_'+n),...filmLevels.map(n=>'video_time_'+n),...coverLevels.map(n=>'video_cover_'+n),...sections.flatMap(k=>['seen_'+k,'seconds_'+k,'last_'+k,'last_no_cta_'+k]),...examples.map(k=>'example_seen_'+k),...actions.flatMap(k=>['action_seen_'+k,'action_'+k,'action_clicks_'+k]),'page_seconds','video_seconds']);
export const isCounter=k=>k==='page_seconds'||k==='video_seconds'||k.startsWith('seconds_')||k.startsWith('action_clicks_');
// A single in-memory page instance; nothing is persisted in storage or transmitted to identify it.
export function createBehavior(){
 let pending={},once=new Set(),last=null,cta=false,elapsed=0,videoSeconds=0,videoCoverage=0;
 const flag=k=>{if(behaviorKeys.has(k)&&!once.has(k)){once.add(k);pending[k]=(pending[k]||0)+1;}};
 const inc=(k,n=1)=>{if(isCounter(k)&&Number.isInteger(n)&&n>0)pending[k]=(pending[k]||0)+n;};
 const levels=(prefix,values,v)=>values.forEach(n=>{if(v>=n)flag(prefix+n)});
 return {
  sample({section,seen=[],controls=[],exampleSeen=[],depth=0,videoVisible=false,watching=false,coverage=0,seconds=1,videoElapsed=1}){
   flag('visible');if(seconds){inc('page_seconds',seconds);elapsed+=seconds;}levels('time_',timeLevels,elapsed);levels('scroll_',scrollLevels,depth);
   seen.filter(k=>sections.includes(k)).forEach(k=>flag('seen_'+k));controls.filter(k=>actions.includes(k)).forEach(k=>flag('action_seen_'+k));
   if(sections.includes(section)){last=section;flag('seen_'+section);inc('seconds_'+section,seconds);}
   exampleSeen.filter(k=>examples.includes(k)).forEach(k=>flag('example_seen_'+k));
   if(videoVisible)flag('video_seen');
   if(watching&&seconds){flag('video_play');const old=Math.floor(videoSeconds);videoSeconds+=videoElapsed;inc('video_seconds',Math.floor(videoSeconds)-old);levels('video_time_',filmLevels,videoSeconds);videoCoverage=Math.max(videoCoverage,coverage);levels('video_cover_',coverLevels,videoCoverage);if(videoCoverage>=95)flag('video_full_pass');}
  },
  action(k){if(actions.includes(k)){flag('action_seen_'+k);flag('action_'+k);inc('action_clicks_'+k);if(k.endsWith('_cta'))cta=true;}},
  flag,
  exit(){if(once.has('visible')){flag('exit_reported');flag(cta?'exit_after_cta':'exit_without_cta');if(last){flag('last_'+last);if(!cta)flag('last_no_cta_'+last);}}},
  drain(){const batch=pending;pending={};return batch;}
 };
}
