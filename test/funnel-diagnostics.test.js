import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, call, uuid4 } from './helpers.js';
import { q } from '../lib/db.js';
import { POST as diagnostic } from '../api/diagnostics.js';
import { POST as track } from '../api/track.js';
import { processElevenEvent } from '../api/elevenlabs/webhook.js';
import { summary } from '../lib/report.js';

beforeEach(freshDb);
const headers = { origin: 'https://front.test' };
test('operational counts aggregate without visitor records, cookies or arbitrary fields', async () => {
  const body = { event: 'page_shell', context: 'facebook', qa: false };
  for (let i=0;i<2;i++) {
    const r=await call(diagnostic,'POST','/api/diagnostics',{body,headers});
    assert.equal(r.status,200); assert.equal(r.headers.get('set-cookie'),null);
  }
  const rows=await q('SELECT * FROM diagnostic_counts');
  assert.equal(rows.length,1); assert.equal(Number(rows[0].total),2);
  assert.deepEqual(Object.keys(rows[0]).sort(),['browser_context','environment','event_name','hour','is_test','total']);
  assert.equal((await q('SELECT * FROM sessions')).length,0);
  for (const extra of [{anonymous_id:uuid4()},{url:'https://private.test/?email=test@example.test'},{event:'arbitrary'}]) {
    assert.equal((await call(diagnostic,'POST','/api/diagnostics',{body:{...body,...extra},headers})).status,400);
  }
  assert.equal((await call(diagnostic,'POST','/api/diagnostics',{body,headers:{origin:'https://other.test'}})).status,403);
});
test('report excludes marked QA, retains unknown visits, and exposes readiness independently from opening', async () => {
  for (const source of ['qa','meta']) {
    const session=uuid4();
    const r=await call(track,'POST','/api/track',{body:{consent:{analytics:'granted'},anonymous_id:uuid4(),session_id:session,
      first_touch:{utm_source:source},events:['landing_view','agent_opened',...(source==='qa'?['agent_ui_ready']:[])].map(name=>({id:uuid4(),name,at:new Date().toISOString()}))}});
    assert.equal(r.status,200);
  }
  await processElevenEvent({type:'post_call_transcription',data:{conversation_id:'qa-conversation',agent_id:'test',status:'done',
    conversation_initiation_client_data:{dynamic_variables:{front_qa:'true'}},transcript:[{role:'user',message:'QA'},{role:'agent',message:'received'}]}});
  const report=await summary(1);
  assert.equal(report.consenting_sessions,1);
  assert.equal(report.funnel.find(x=>x.key==='agent_open').count,1);
  assert.equal(report.funnel.find(x=>x.key==='agent_ui_ready').count,0);
  assert.equal(report.conversations.with_user_message,0);
  assert.equal(report.excluded_tests.sessions,1); assert.equal(report.excluded_tests.conversations,1);
  assert.equal((await q('SELECT * FROM sessions')).length,2);
  assert.equal((await q('SELECT * FROM conversations')).length,1);
});
test('detailed failure analytics still require consent and preserve retry idempotency', async () => {
  const body={consent:{analytics:'denied'},anonymous_id:uuid4(),session_id:uuid4(),events:[{id:uuid4(),name:'agent_load_failed',at:new Date().toISOString(),props:{reason:'script_timeout',email:'not-allowed'}}]};
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,0);
  body.consent.analytics='granted';
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,1);
  assert.equal((await call(track,'POST','/api/track',{body})).data.stored,0);
  const rows=await q('SELECT props FROM events');
  assert.equal(rows.length,1); assert.equal(rows[0].props.reason,'script_timeout'); assert.equal(rows[0].props.email,undefined);
});
