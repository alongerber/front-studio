import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, mock, call, uuid4, basic, failNext } from './helpers.js';
import { POST } from '../api/support.js';
import { GET as summary } from '../api/admin/summary.js';
import { POST as recover } from '../api/admin/recover.js';

beforeEach(freshDb);
const request = (extra = {}) => ({ client_ref: uuid4(), kind: 'contact', name: 'שם לבדיקה', phone: '+1 (202) 555-0123', contact_consent: true, source: 'agent', ...extra });
const send = body => call(POST, 'POST', '/api/support', { body });
const messages = () => mock.calls.filter(c => c.url.includes('hook.make.test') && c.body.includes('a=support'));

test('phone-only callback is saved without an order, and its owner notification contains usable contact details', async () => {
  const r = await send(request());
  assert.equal(r.status, 200); assert.equal(r.data.saved, true);
  const [row] = await sql('SELECT * FROM support_requests');
  assert.equal(row.phone, '+12025550123'); assert.equal(row.email, ''); assert.equal(row.request_kind, 'contact');
  assert.ok(row.contact_consent_at); assert.equal(row.notify_status, 'sent');
  assert.equal((await sql('SELECT * FROM orders')).length, 0);
  const msg = new URLSearchParams(messages()[0].body);
  assert.equal(msg.get('email'), ''); assert.match(msg.get('message'), /\+12025550123/); assert.match(msg.get('message'), /שם לבדיקה/);
  const dashboard = await call(summary, 'GET', '/api/admin/summary', { headers: basic() });
  assert.equal(dashboard.data.support[0].phone, '+12025550123');
  assert.equal(dashboard.data.support[0].contact_name, 'שם לבדיקה');
  const events = await sql('SELECT props FROM events');
  assert.equal(JSON.stringify(events).includes('+12025550123'), false);
  assert.equal(JSON.stringify(events).includes('שם לבדיקה'), false);
});

test('email-only callback, with a short optional note, is accepted without requiring a phone', async () => {
  const r = await send(request({ phone: '', email: 'visitor@example.test', message: 'היי' }));
  assert.equal(r.status, 200);
  assert.equal((await sql('SELECT email FROM support_requests'))[0].email, 'visitor@example.test');
});

test('an opted-in Noa experiment contact form retains its arm without a visitor identifier',async()=>{
  for (const source of ['noa_a','noa_b']) {
    const r=await send(request({source}));
    assert.equal(r.status,200);
  }
  const rows=await sql("SELECT source FROM support_requests ORDER BY id");
  assert.deepEqual(rows.map(row=>row.source),['noa_a','noa_b']);
});

test('invalid or missing details and missing contact permission never save a request or send mail', async () => {
  for (const [extra, error] of [
    [{ name: ' ' }, 'name_required'], [{ phone: '' }, 'contact_required'],
    [{ phone: 'abc123456789' }, 'invalid_phone'], [{ email: 'wrong' }, 'invalid_email'],
    [{ contact_consent: false }, 'contact_consent_required']
  ]) {
    const r = await send(request(extra));
    assert.equal(r.status, 400); assert.equal(r.data.error, error);
  }
  assert.equal((await sql('SELECT * FROM support_requests')).length, 0); assert.equal(messages().length, 0);
});

test('repeat submission saves once; mail failure is recoverable and does not lose the callback', async () => {
  mock.makeFail = true;
  const body = request();
  const first = await send(body); const duplicate = await send(body);
  assert.equal(first.data.saved, true); assert.equal(first.data.ref, duplicate.data.ref);
  assert.equal((await sql('SELECT * FROM support_requests')).length, 1);
  assert.equal(messages().length, 1);
  mock.makeFail = false;
  await sql('UPDATE support_requests SET notify_next_at = now()');
  await call(recover, 'POST', '/api/admin/recover', { headers: basic(), body: {} });
  assert.equal((await sql('SELECT notify_status FROM support_requests'))[0].notify_status, 'sent');
});

test('QA callbacks are clearly marked in the owner mail and never counted as a customer event', async () => {
  assert.equal((await send(request({ is_test: true }))).data.saved, true);
  assert.equal((await sql('SELECT is_test FROM support_requests'))[0].is_test, true);
  assert.match(new URLSearchParams(messages()[0].body).get('message'), /לא פנייה מלקוח/);
  assert.equal((await sql("SELECT * FROM events WHERE event_name = 'support_requested'")).length, 0);
});

test('a saved callback is measured once, retries keep its event id, and no personal data enters the event', async () => {
  const body = request();
  const first = await send(body), repeat = await send(body);
  assert.equal(first.data.lead_event_id, 'callback:' + body.client_ref);
  assert.equal(repeat.data.lead_event_id, first.data.lead_event_id);
  const events = await sql("SELECT * FROM events WHERE event_name = 'callback_captured'");
  assert.equal(events.length, 1);
  assert.equal(JSON.stringify(events).includes(body.name), false);
  assert.equal(JSON.stringify(events).includes(body.phone), false);
  const r = await call(summary, 'GET', '/api/admin/summary', { headers: basic() });
  assert.equal(r.data.contacts.callbacks, 1);
  assert.equal(r.data.contacts.open_callbacks, 1);
});

test('a retry cannot relabel a saved test or support request into a Meta lead', async () => {
  const qa = request({ is_test: true });
  assert.equal((await send(qa)).data.lead_event_id, undefined);
  assert.equal((await send({ ...qa, is_test: false })).data.lead_event_id, undefined);
  const support = { client_ref: uuid4(), email: 'visitor@example.test', message: 'בקשת עזרה לבדיקה' };
  await send(support);
  assert.equal((await send(request({ client_ref: support.client_ref }))).data.lead_event_id, undefined);
  assert.equal((await sql("SELECT * FROM events WHERE event_name = 'callback_captured'")).length, 0);
});

test('dashboard callback counts honor period, environment and test flags, beyond the 50-row list', async () => {
  await send(request());
  await sql(`INSERT INTO support_requests (client_ref,environment,email,message,request_kind,is_test,created_at)
    SELECT gen_random_uuid(), 'test', '', 'fixture', 'contact', false, now() FROM generate_series(1,60)`);
  await sql(`INSERT INTO support_requests (client_ref,environment,email,message,request_kind,is_test,created_at)
    VALUES (gen_random_uuid(),'test','','old','contact',false,now()-interval '10 days'),
    (gen_random_uuid(),'production','','other environment','contact',false,now()),
    (gen_random_uuid(),'test','','qa','contact',true,now()),
    (gen_random_uuid(),'test','','help','support',false,now())`);
  const r = await call(summary, 'GET', '/api/admin/summary?days=7', { headers: basic() });
  assert.equal(r.data.support.length, 50);
  assert.deepEqual(r.data.contacts, { callbacks: 61, open_callbacks: 61, support_requests: 1, test_requests: 1 });
});

test('a measurement error does not lose the saved callback, and retry repairs the event', async () => {
  // Fail the callback's event insert, after rate limiting and durable request save.
  failNext(/INSERT INTO events/);
  const body = request();
  assert.equal((await send(body)).status, 200);
  assert.equal((await sql('SELECT * FROM support_requests')).length, 1);
  assert.equal((await send(body)).status, 200);
  assert.equal((await sql("SELECT * FROM events WHERE event_name = 'callback_captured'")).length, 1);
});

