import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPurchase, buildInitiateCheckout, sendInitiateCheckout } from '../lib/meta.js';

const order = {
  order_id: 'order-1', product: 'noa_590', amount: '590.00', currency: 'ILS',
  paid_at: '2026-12-23T10:00:00Z', anonymous_id: 'anon-1',
  contact: { email: ' A@Example.com ', phone: '050-1234567' },
  meta_user: { fbc: 'fb.1.1.click', fbp: 'fb.1.1.browser' },
  consent: { analytics: 'granted', ads: 'granted' },
};

test('Purchase keeps order_id as event_id for dedup, Noa source url and hashed contact', () => {
  const ev = buildPurchase(order).data[0];
  assert.equal(ev.event_name, 'Purchase');
  assert.equal(ev.event_id, 'order-1');
  assert.match(ev.event_source_url, /\/noa$/);
  assert.equal(ev.custom_data.value, 590);
  assert.deepEqual(ev.custom_data.content_ids, ['noa_590']);
  assert.match(ev.user_data.em[0], /^[0-9a-f]{64}$/);
  assert.match(ev.user_data.ph[0], /^[0-9a-f]{64}$/);
  assert.equal(ev.user_data.fbc, 'fb.1.1.click');
  assert.equal(ev.user_data.fbp, 'fb.1.1.browser');
});

test('InitiateCheckout has a stable dedup event_id distinct from Purchase', () => {
  const a = buildInitiateCheckout(order).data[0];
  const b = buildInitiateCheckout(order).data[0];
  assert.equal(a.event_name, 'InitiateCheckout');
  assert.equal(a.event_id, 'ic:order-1');
  assert.equal(a.event_id, b.event_id);
  assert.notEqual(a.event_id, buildPurchase(order).data[0].event_id);
  assert.equal(a.custom_data.value, 590);
  assert.equal(a.custom_data.currency, 'ILS');
  assert.deepEqual(a.custom_data.content_ids, ['noa_590']);
  assert.equal(a.user_data.fbc, 'fb.1.1.click');
  assert.equal(a.user_data.fbp, 'fb.1.1.browser');
});

test('InitiateCheckout is not sent without ads consent on the order', async () => {
  const denied = { ...order, consent: { analytics: 'granted', ads: 'denied' } };
  assert.deepEqual(await sendInitiateCheckout(denied), { ok: false, error: 'no_consent' });
  const missing = { ...order, consent: null };
  assert.deepEqual(await sendInitiateCheckout(missing), { ok: false, error: 'no_consent' });
});
