import test from 'node:test';
import assert from 'node:assert/strict';
import {createBehavior,behaviorKeys} from '../assets/noa/behavior-core.js';
import {validBehavior,behaviorReport} from '../lib/noa-behavior.js';
import {POST} from '../api/noa/behavior.js';
import {freshDb} from './helpers.js';
import {q} from '../lib/db.js';
test('page sample caps milestones, counts exposure, exact action counts and no-contact exits; no identifier',()=>{
 const b=createBehavior();
 b.sample({section:'hero',seen:['hero'],controls:['hero_cta'],depth:0,seconds:0,videoVisible:true});
 for(let i=1;i<=12;i++)b.sample({section:i<6?'hero':'price',seen:['price'],controls:['price_cta'],depth:i<6?25:75,watching:i<=7,videoVisible:i<=7,coverage:i*10});
 b.action('hero_input');b.action('hero_input');b.exit();b.exit();const c=b.drain();
 assert.equal(c.visible,1);assert.equal(c.page_seconds,12);assert.equal(c.seen_hero,1);assert.equal(c.seconds_hero,5);assert.equal(c.seconds_price,7);
 assert.equal(c.scroll_25,1);assert.equal(c.scroll_50,1);assert.equal(c.scroll_75,1);assert.equal(c.scroll_90,undefined);
 assert.equal(c.video_seconds,7);assert.equal(c.video_time_5,1);assert.equal(c.video_time_10,undefined);assert.equal(c.video_cover_50,1);assert.equal(c.video_cover_95,undefined);
 assert.equal(c.action_hero_input,1);assert.equal(c.action_clicks_hero_input,2);assert.equal(c.action_hero_cta,undefined);
 assert.equal(c.exit_reported,1);assert.equal(c.exit_without_cta,1);assert.equal(c.last_no_cta_price,1);
 assert.ok(Object.keys(c).every(k=>behaviorKeys.has(k)));assert.deepEqual(b.drain(),{});
});
test('click implies exposure even on immediate action; contact exit not marked abandonment',()=>{
 const b=createBehavior();b.sample({section:'hero',seconds:0});b.action('hero_cta');b.exit();const c=b.drain();
 assert.equal(c.action_seen_hero_cta,1);assert.equal(c.action_hero_cta,1);assert.equal(c.exit_after_cta,1);assert.equal(c.last_no_cta_hero,undefined);
});
const body={channel:'site_ad',ad:'123456789',context:'mobile',qa:false,counts:{visible:1,seen_hero:1,page_seconds:5}};
const req=(data,origin='https://qa.example')=>new Request('https://qa.example/api/noa/behavior',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
test('server rejects unlisted/private fields, bad counters and cross-origin; QA only in preview/test',async()=>{
 await freshDb();assert.equal(validBehavior({...body,visitor_id:'secret'}),false);
 assert.equal((await POST(req({...body,counts:{input_value:10}}))).status,400);
 assert.equal((await POST(req({...body,counts:{visible:2}}))).status,400);
 assert.equal((await POST(req(body,'https://evil.example'))).status,403);
 assert.equal((await POST(req(body))).status,200);
 assert.equal((await POST(req({...body,counts:{page_seconds:10,scroll_25:1}}))).status,200);
 const rows=await behaviorReport(7,{qaOnly:true});assert.equal(Number(rows.find(r=>r.event==='visible').total),1);assert.equal(Number(rows.find(r=>r.event==='page_seconds').total),15);assert.ok(rows.every(r=>r.qa===true));
 assert.equal(Number((await q('SELECT count(*) n FROM noa_behavior_counts WHERE qa=false'))[0].n),0);
});
