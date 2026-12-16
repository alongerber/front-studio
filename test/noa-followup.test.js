import test from 'node:test';
import assert from 'node:assert/strict';
import {freshDb,pg} from './helpers.js';
import {q,one,setDb} from '../lib/db.js';
import {scheduleNoaFollowup,runNoaFollowups,cancelNoaFollowup,followupConsentCandidate} from '../lib/noa-followup-store.js';
import {generateNoaFollowup,followupSignal,followupPlan,FOLLOWUP_CONSENT_TEXT} from '../lib/noa-followup-rules.js';
import {GET} from '../api/cron/noa-followup.js';

const ENV='test';
const st={stage:'brief',facts:{offer:{value:'ניקוי ספות',quote:'ניקוי ספות'}},
 history:[{role:'user',content:'ניקוי ספות, הלקוחות מצלמים את הכתם'}]};
async function dbAtBusinessHour(hour=12){
 await freshDb();
 // Fixed test-only local hour; all intervals and locks still use actual database time.
 const fixed=t=>t.replaceAll("now() AT TIME ZONE 'Asia/Jerusalem'",`TIMESTAMPTZ '2026-12-16 ${String(hour).padStart(2,'0')}:00+02' AT TIME ZONE 'Asia/Jerusalem'`);
 const run=async(db,text,params)=>(await db.query(fixed(text),params)).rows;
 setDb((text,params)=>run(pg,text,params),stmts=>pg.transaction(async tx=>{
  const all=[];for(const x of stmts)all.push(await run(tx,x.text,x.params));return all;
 }));
}
async function seed(n,{state=st,consent=FOLLOWUP_CONSENT_TEXT,testMode=false}={}){
 const route='route-'+n,c={contact_id:'contact-'+n,is_test:testMode},m={id:'consent-'+n,body:consent};
 await q(`INSERT INTO wa_chats(environment,contact_id,phone,last_inbound_at,noa_route_id,is_test) VALUES($1,$2,'12025550100',now(),$3,$4)`,[ENV,c.contact_id,route,testMode]);
 await q(`INSERT INTO noa_revenue_leads(environment,route_id,lead_id,contact_key,channel,qa,state) VALUES($1,$2,$3,$4,'wa_direct',$5,$6)`,[ENV,route,'lead-'+n,'hash-'+n,testMode,JSON.stringify(state)]);
 await q(`INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,conversation_id,is_test)
  SELECT $1,$2,$3,'in',$4,last_inbound_at,'replied',$5,$6 FROM wa_chats WHERE environment=$1 AND contact_id=$3`,[ENV,m.id,c.contact_id,consent,route,testMode]);
 await q(`INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,conversation_id,is_test)
  VALUES($1,$2,$3,'out','פתיח לדוגמה',now()-interval '3 minutes','accepted',$4,$5),
        ($1,$6,$3,'out','אישור זמני',now(),'accepted',$4,$5)`,[ENV,'earlier-'+n,c.contact_id,route,testMode,'ack-'+n]);
 await q('INSERT INTO wa_reply_claims(environment,user_message_id,reply_id) VALUES($1,$2,$3)',[ENV,m.id,'ack-'+n]);
 return {route,c,m};
}
const schedule=x=>scheduleNoaFollowup(ENV,x.c,x.route,x.m);
const draft=async()=> 'לצילום של הכתם כבר יש פתיח. אם תרצה, אפשר להפוך את זה לתסריט שלם.';
const send=async()=>({status:'sent',providerId:'provider-verified'});
async function makeDue(x){
 await q("UPDATE noa_followups SET due_at=now()-interval '1 minute' WHERE environment=$1 AND route_id=$2",[ENV,x.route]);
}
test('only explicit scope-specific reminder permission counts; no implicit or opt-out grant',()=>{
 for(const text of ['כן','מחר','יקר','ממש תודה','שלחי מחיר','תמיד תזכירי לי לגבי הסרטון'])assert.equal(followupSignal(text),null);
 assert.equal(followupSignal('תזכירי לי לגבי הסרטון!'),'consent');
 assert.equal(followupSignal('בלי תזכורת'),'stop');assert.equal(followupSignal('לא עכשיו'),'stop');
 assert.equal(followupPlan({...st,stage:'approved'},{deliveredDraft:true}),null);
 assert.equal(followupPlan({...st,stage:'draft',script:'טיוטה'},{deliveredDraft:false}),null);
});

test('consent is a stored inbound, after an accepted acknowledgment; one send across job retries',async()=>{
 await dbAtBusinessHour(); const x=await seed('accepted');
 assert.equal(await followupConsentCandidate(ENV,x.c.contact_id,x.route),true);
 const first=await schedule(x);assert.equal(first.route_id,x.route);assert.equal(await schedule(x),null);
 assert.equal((await runNoaFollowups(ENV,{draft,send})).attempted,0);
 await makeDue(x);let sent=0;
 const deliver=async(recipient,body)=>{sent++;assert.equal(recipient.phone,'12025550100');assert.match(body,/כתם/);return send();};
 assert.deepEqual((await runNoaFollowups(ENV,{draft,send:deliver})).counts,{sent:1});
 assert.deepEqual((await runNoaFollowups(ENV,{draft,send:deliver})).counts,{});
 assert.equal(sent,1);
 const m=await one("SELECT status,provider_id,entry_offer FROM wa_messages WHERE entry_offer='noa_followup'");
 assert.deepEqual(m,{status:'accepted',provider_id:'provider-verified',entry_offer:'noa_followup'});
});

test('new inbound during generation invalidates the reminder just before sending',async()=>{
 await dbAtBusinessHour();const x=await seed('racing');await schedule(x);await makeDue(x);
 const next=async()=>{
  await q("INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status) VALUES($1,'new',$2,'in','חזרתי',now()+interval '1 second','received')",[ENV,x.c.contact_id]);
  await q("UPDATE wa_chats SET last_inbound_at=now()+interval '1 second' WHERE environment=$1 AND contact_id=$2",[ENV,x.c.contact_id]);
  return draft();
 };
 assert.deepEqual((await runNoaFollowups(ENV,{draft:next,send:async()=>assert.fail('new reply must win')})).counts,{cancelled:1});
 assert.equal((await one("SELECT count(*)::int AS n FROM wa_messages WHERE entry_offer='noa_followup'")).n,0);
});

test('stopped, opted-out, moved, paused, test and expired conversations never send',async()=>{
 await dbAtBusinessHour();
 const stopped=await seed('stopped'), moved=await seed('moved'), paused=await seed('paused'), expired=await seed('expired');
 const sandbox=await seed('qa',{testMode:true}), implicit=await seed('implicit',{consent:'כן'});
 for(const x of [stopped,moved,paused,expired]){assert.ok(await schedule(x));await makeDue(x);}
 assert.equal(await schedule(sandbox),null); assert.equal(await schedule(implicit),null);
 await cancelNoaFollowup(ENV,stopped.c.contact_id);
 await q("UPDATE wa_chats SET noa_route_id='other' WHERE contact_id=$1",[moved.c.contact_id]);
 await q("UPDATE wa_chats SET paused_until=now()+interval '1 hour' WHERE contact_id=$1",[paused.c.contact_id]);
 await q("UPDATE noa_followups SET due_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE route_id=$1",[expired.route]);
 const r=await runNoaFollowups(ENV,{draft:async()=>assert.fail('do not draft'),send:async()=>assert.fail('do not send')});
 assert.deepEqual(r.counts,{cancelled:2});
 assert.deepEqual((await q("SELECT status FROM noa_followups ORDER BY route_id")).map(x=>x.status),['expired','cancelled','cancelled','cancelled']);
});

test('nighttime is skipped and an uncertain Meta send is never retried',async()=>{
 await dbAtBusinessHour(3);const x=await seed('night');await schedule(x);await makeDue(x);
 assert.equal((await runNoaFollowups(ENV,{draft,send:async()=>assert.fail('no night ping')})).attempted,0);
 await dbAtBusinessHour();const y=await seed('uncertain');await schedule(y);await makeDue(y);let attempts=0;
 const fail=async()=>{attempts++;throw Error('transport timed out');};
 assert.deepEqual((await runNoaFollowups(ENV,{draft,send:fail})).counts,{uncertain:1});
 assert.equal((await runNoaFollowups(ENV,{draft,send:fail})).attempted,0);assert.equal(attempts,1);
});

test('generated copy uses only the existing dialog and rejects a payment link, pressure or stock copy',async()=>{
 let passed;
 const valid=await generateNoaFollowup(st,'continue_preview',{inferFn:async(...a)=>{passed=JSON.parse(a.at(-1).blindMessages[1].content);return {response:{body:await draft()}};}});
 assert.match(valid,/כתם/);assert.equal(passed.offer,'ניקוי ספות');
 for(const body of ['רק בודקת אם זה מתאים.','אפשר לשלם ב־https://example.com','מבצע אחרון לפני חצות'])assert.equal(await generateNoaFollowup(st,'continue_preview',{inferFn:async()=>({response:{body}})}),null);
});
test('cron requires auth and does nothing when not explicitly enabled in production',async()=>{
 assert.equal((await GET(new Request('https://front.test/api/cron/noa-followup'))).status,401);
 const res=await GET(new Request('https://front.test/api/cron/noa-followup',{headers:{authorization:'Bearer cron-secret'}}));
 assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true,enabled:false,attempted:0,counts:{}});
});

test('a draft needs delivery/read evidence before it can be the subject of a reminder',async()=>{
 await dbAtBusinessHour();
 const s={...st,stage:'draft',script:'טיוטה על כתם בספה'};
 const a=await seed('draft-no-receipt',{state:s});
 const b=await seed('draft-delivered',{state:s});
 for(const [x,n] of [[a,'draft-no-receipt'],[b,'draft-delivered']]){
  await q("INSERT INTO noa_revenue_turns(environment,message_id,lead_id,kind,reply) VALUES($1,$2,$3,'script',$4)",[ENV,'input-'+n,'lead-'+n,s.script]);
  await q('INSERT INTO wa_reply_claims(environment,user_message_id,reply_id) VALUES($1,$2,$3)',[ENV,'input-'+n,'earlier-'+n]);
  await schedule(x);await makeDue(x);
 }
 await q("UPDATE wa_messages SET delivery_status='read' WHERE environment=$1 AND id='earlier-draft-delivered'",[ENV]);
 const calls=[];
 const r=await runNoaFollowups(ENV,{draft:async(s,mode)=>{calls.push(mode);return draft();},send});
 assert.deepEqual(r.counts,{cancelled:1,sent:1});
 assert.deepEqual(calls,['draft_review']);
});
