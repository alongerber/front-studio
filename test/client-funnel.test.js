import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../assets/front.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('Meta Lead requires a saved callback and ads consent; QA, failed saves and repeated responses are excluded',()=>{
  const calls=[];
  const ctx=vm.createContext({allowed:false, window:{fbq(){}}, F:{pixel:(...args)=>calls.push(args)}, AD:()=>ctx.allowed});
  vm.runInContext(source.slice(source.indexOf('  var measuredCallbacks ='),source.indexOf('  /* ── consent banner')),ctx);
  const saved={saved:true,lead_event_id:'callback:test'};
  ctx.measureCallback(saved,false); assert.equal(calls.length,0);
  ctx.allowed=true;
  ctx.measureCallback(saved,true);
  ctx.measureCallback({saved:false,lead_event_id:'callback:test'},false);
  ctx.measureCallback({saved:true},false); assert.equal(calls.length,0);
  ctx.measureCallback(saved,false);ctx.measureCallback(saved,false);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'Lead');assert.equal(calls[0][2],'callback:test');
});

test('analytics retries original event ids and drops a failed in-flight batch after revocation',async()=>{
  let failed=true; const bodies=[],timers=[];
  const ctx=vm.createContext({noaTest:false,F:{ids:()=>({}),order:null,consentForServer:()=>({analytics:'granted'})},CFG:{version:'test'},location:{pathname:'/'},
    uuid:()=>crypto.randomUUID(),Date,JSON,Math,Blob,window:{},navigator:{},allowed:true,
    A:()=>ctx.allowed,touches:()=>({}),consent:{analytics:'granted'},
    setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},
    fetch:async(_,init)=>{bodies.push(JSON.parse(init.body));if(failed)throw new Error('offline');return {status:200};}});
  vm.runInContext(source.slice(source.indexOf('  var queue ='),source.indexOf('  var errCount =')),ctx);
  ctx.F.track('agent_ui_ready',{}); ctx.F.flush(false); await tick();
  failed=false; ctx.F.flush(false); await tick();
  assert.equal(bodies.length,2); assert.deepEqual(bodies[0].events,bodies[1].events);
  assert.equal(vm.runInContext('queue.length',ctx),0);
  failed=true; ctx.F.track('agent_opened',{}); ctx.F.flush(false);
  ctx.allowed=false; vm.runInContext('consentEpoch++; queue=[];',ctx); await tick();
  ctx.allowed=true; ctx.F.flush(false); await tick();
  assert.equal(bodies.length,3); assert.equal(vm.runInContext('queue.length',ctx),0);
});

test('failed widget download is retryable and concurrent callers share a load',async()=>{
  const scripts=[],timers=[];let defined=false;
  const registry={get:()=>defined,whenDefined:async()=>{defined=true;}};
  const ctx=vm.createContext({F:{},window:{customElements:registry},customElements:registry,Promise,Error,
    setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},
    document:{createElement:()=>({remove(){this.removed=true;}}),head:{appendChild:s=>scripts.push(s)}}});
  vm.runInContext('var widgetLoad=null;'+source.slice(source.indexOf('  F.loadAgent ='),source.indexOf('  function diagnostic(')),ctx);
  const first=ctx.F.loadAgent();assert.equal(first,ctx.F.loadAgent());
  const rejected=assert.rejects(first,/script_load_failed/); scripts[0].onerror(); await rejected;
  assert.equal(scripts[0].removed,true);
  const second=ctx.F.loadAgent();scripts[1].onload(); await second;
  await ctx.F.loadAgent();assert.equal(scripts.length,2);
});
test('widget deadline rejects rather than leaving a permanent loading state',async()=>{
  let timer;const scripts=[];const registry={get:()=>false,whenDefined:()=>new Promise(()=>{})};
  const ctx=vm.createContext({F:{},window:{customElements:registry},customElements:registry,Promise,Error,
    setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{},document:{createElement:()=>({remove(){}}),head:{appendChild:s=>scripts.push(s)}}});
  vm.runInContext('var widgetLoad=null;'+source.slice(source.indexOf('  F.loadAgent ='),source.indexOf('  function diagnostic(')),ctx);
  const p=ctx.F.loadAgent();const rejected=assert.rejects(p,/script_timeout/);timer();await rejected;
  assert.equal(scripts.length,1);
});
test('anonymous browser signals omit credentials, referrer, identifiers and duplicate stages',async()=>{
  const calls=[]; const ctx=vm.createContext({window:{},location:{search:'?utm_source=qa&fbclid=private-click-id'},URLSearchParams,
    navigator:{userAgent:'Android FBAV/400'},document:{readyState:'complete',visibilityState:'hidden',addEventListener(){}},fetch:async(url,init)=>{calls.push({url,...init});}});
  vm.runInContext(readFileSync(new URL('../assets/diagnostics.js',import.meta.url),'utf8'),ctx);
  ctx.window.FRONT.diagnostic('page_shell');ctx.window.FRONT.diagnostic('app_ready');await tick();
  assert.equal(calls.length,2);assert.equal(calls[0].credentials,'omit');assert.equal(calls[0].referrerPolicy,'no-referrer');
  assert.deepEqual(JSON.parse(calls[0].body),{event:'page_shell',context:'facebook',qa:true,campaign:'other'});
});

test('Meta measurement: ViewContent on pixel load, ad_id alias, WhatsApp order consent sync',()=>{
  assert.match(source,/fbq\('track', 'ViewContent', \{ value: CFG\.price, currency: 'ILS', content_ids: \[CFG\.product\]/);
  assert.match(source,/\['ad_id', 'ad_id'\]/);
  assert.match(source,/F\.saveOrder = function \(o\) \{ F\.order = o; wr\(L, OK, o\); if \(o\) syncConsent\(\); \};/);
  assert.match(source,/first_touch: A\(\) \? touches\(\)\.first : null/);
});
