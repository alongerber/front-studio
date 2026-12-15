import test from 'node:test';
import assert from 'node:assert/strict';
import {browserContext,noaSiteContext,nativeNoaUrl,sendOperational} from '../assets/noa/browser-compat.js';
import {noaEntry} from '../lib/noa-channel.js';
import {freshDb} from './helpers.js';
import {storeBehavior,behaviorReport,validBehavior} from '../lib/noa-behavior.js';
test('recognizes common synthetic Facebook and Instagram in-app user agents separately from browsers',()=>{
 for(const ua of ['Mozilla/5.0 (Linux; Android 13) [FBAN/FB4A;FBAV/492.0]','Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/490.0]','FB_IAB/FB4A'])assert.equal(browserContext(ua),'facebook');
 assert.equal(browserContext('Mozilla/5.0 (iPhone) Instagram 360.0'),'instagram');assert.equal(browserContext('Mozilla/5.0 Android 13 Chrome Mobile'),'mobile');assert.equal(browserContext('Mozilla/5.0 Chrome'),'desktop');
});
test('native HTTPS fallback retains channel without JavaScript or redirect, with intact Hebrew',()=>{
 assert.equal(noaSiteContext('https://front.test/n/noa?ad_id=120253469089810391'),'site_ad');
 assert.equal(noaSiteContext('https://front.test/noa?utm_campaign=front_noa_website&fbclid=ignored'),'site_ad');
 assert.equal(noaSiteContext('https://front.test/noa?fbclid=x'),'site_other');
 assert.equal(noaSiteContext('https://front.test/noa','https://l.facebook.com/'),'site_other');
 assert.equal(noaSiteContext('https://front.test/noa'),'site_direct');
 const url=new URL(nativeNoaUrl('site_ad','מוסך דוד & בניו'));assert.equal(url.protocol,'https:');assert.equal(url.hostname,'wa.me');assert.equal(noaEntry(url.searchParams.get('text')).channel,'site_ad');assert.ok(url.searchParams.get('text').endsWith('מוסך דוד & בניו'));
});
test('during app-switch uses one Beacon or one fetch if Beacon refuses, never async retry',async()=>{
 let beacons=0,fetches=0;
 const fetcher=()=>{fetches++;return Promise.reject(Error('ambiguous'));};
 assert.equal(sendOperational('/api/noa/behavior',{counts:{visible:1}},{urgent:true,nav:{sendBeacon:()=>{beacons++;return true;}},fetcher}),'queued_beacon');
 assert.equal(fetches,0);
 assert.equal(sendOperational('/api/noa/behavior',{counts:{visible:1}},{urgent:true,nav:{sendBeacon:()=>{beacons++;return false;}},fetcher}),'fetch_attempted');
 await Promise.resolve();assert.equal(beacons,2);assert.equal(fetches,1);
});
test('server browser counts remain separate from in-app page events and cannot be submitted as public counters',async()=>{
 await freshDb(); await storeBehavior({channel:'site_ad',ad:'120253469089810391',context:'facebook',qa:true,counts:{server_request:1,prefetch:1}});
 let rows=await behaviorReport(1,{qaOnly:true});assert.equal(rows.length,2);assert.ok(rows.every(r=>r.browser_context==='facebook'&&r.qa===true));
 assert.equal(validBehavior({channel:'site_ad',ad:'120253469089810391',context:'facebook',qa:true,counts:{server_request:1}}),false);
});
