import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, mock, call, uuid4, basic } from './helpers.js';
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
