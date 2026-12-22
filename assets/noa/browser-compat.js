// Browser categories are coarse operational labels, not identifiers.
export function browserContext(ua=''){
 const s=String(ua);
 if(/instagram/i.test(s))return 'instagram';
 if(/FBAN|FBAV|FB_IAB|FB4A|FBIOS|FBSS/i.test(s))return 'facebook';
 return /mobi|android|iphone|ipad/i.test(s)?'mobile':'desktop';
}
export function noaSiteContext(url,referrer=''){
 const u=new URL(url),p=u.searchParams;
 if(p.get('utm_campaign')==='front_noa_website'||u.pathname==='/n/noa')return 'site_ad';
 if(p.has('utm_campaign')||p.has('utm_source')||p.has('utm_medium')||p.has('fbclid'))return 'site_other';
 if(referrer){try{if(new URL(referrer).origin!==u.origin)return 'site_other';}catch{}}
 return 'site_direct';
}
export function nativeNoaUrl(channel,name=''){
 const prefix={site_ad:'היי נועה, הגעתי מהמודעה דרך האתר. העסק שלי:',site_direct:'היי נועה, הגעתי לאתר שלך. העסק שלי:',site_other:'היי נועה, אשמח לשורת פתיחה. העסק שלי:'}[channel]||'היי נועה, אשמח לשורת פתיחה. העסק שלי:';
 return 'https://wa.me/972559501280?text='+encodeURIComponent(prefix+(name?' '+String(name).slice(0,40):''));
}
// Use Beacon for a page departure or a contact click. A true result means queued,
// not delivered. If Beacon refuses synchronously, one fetch is safe; never retry
// a counter after an ambiguous asynchronous result. Navigation is never blocked.
export function sendOperational(path,data,{urgent=false,nav=globalThis.navigator,fetcher=globalThis.fetch}={}){
 const body=JSON.stringify(data);
 const beacon=()=>{try{return typeof nav?.sendBeacon==='function'&&nav.sendBeacon(path,new Blob([body],{type:'application/json'}))===true;}catch{return false;}};
 if(urgent&&beacon())return 'queued_beacon';
 try{
  if(typeof fetcher==='function'){
   const result=fetcher(path,{method:'POST',headers:{'content-type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,body});
   Promise.resolve(result).catch(()=>{});return 'fetch_attempted';
  }
 }catch{}
 if(!urgent&&beacon())return 'queued_beacon';
 return 'unavailable';
}
