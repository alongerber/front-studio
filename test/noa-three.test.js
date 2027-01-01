// Three films: the full price for a new customer, the rest of it after a first film, and nobody pays another sum or twice.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, mock, call, uuid4 } from './helpers.js';
import { GET as config } from '../api/config.js';
import { GET as open, POST as save } from '../api/noa/three.js';
import { POST as newOrder } from '../api/order.js';
import { POST as create } from '../api/paypal/create.js';
import { POST as capture } from '../api/paypal/capture.js';
import { issueLink, effectiveStage } from '../lib/production.js';
import { orderLink } from '../lib/config.js';
import { sha256 } from '../lib/util.js';
import { q } from '../lib/db.js';
import { recover } from '../lib/recovery.js';

beforeEach(async () => { await freshDb(); await q('SELECT 1'); });   // the first statement applies the migrations
const info = {name:'בדיקה', phone:'050-000-0000', email:'noa@example.test', business:'עסק לדוגמה', accepted:true};
const post = (handler, path, body) => call(handler, 'POST', path, {body});
const start = body => post(save, '/api/noa/three', {...info, client_ref:uuid4(), ...body});
const look = own => call(open, 'GET', '/api/noa/three?order_id=' + own.order_id, {headers:{'x-order-token':own.token}});
const paypal = own => post(create, '/api/paypal/create', {order_id:own.order_id, token:own.token});
const charge = async (own, id) => { mock.approve(id); return post(capture, '/api/paypal/capture', {order_id:own.order_id, token:own.token, paypal_order_id:id}); };
const units = id => mock.pp.get(id).purchase_units[0];
// A customer of one film, as the ordinary route leaves him.
async function first({id = 'FR-ABCD-2345', amount = 590, status = 'paid', channel = null} = {}) {
  const token = 'first-film-token-' + id;
  await sql(`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,status,paid_at,noa_channel,noa_draft_approved_at,brief_done_at,brief,contact)
    VALUES($1,$2,'test',$3,'ILS','noa_590',$4,now(),$5,now(),now(),'{"business_name":"עסק לדוגמה"}',$6::jsonb)`, [id, sha256(token), amount, status, channel, JSON.stringify({name:'בדיקה', phone:'972500000000', email:'noa@example.test'})]);
  return {order_id:id, token};
}

test('a new customer pays 1,490, whatever sum the browser names', async () => {
  const offer = (await call(config, 'GET', '/api/config?product=noa_three')).data;
  assert.deepEqual([offer.product, offer.amount, offer.currency], ['noa_three', '1490.00', 'ILS']);
  assert.match(offer.delivery_time, /למסירה ראשונה/u);
  const own = (await start({amount:'1.00', three:{credit:'1400'}})).data;
  assert.equal(Number(own.amount), 1490);
  const id = (await paypal(own)).data.id;
  assert.equal(units(id).amount.value, '1490.00');
  mock.amount = '1490.00';
  assert.equal((await charge(own, id)).data.paid, true);
  const [row] = await sql('SELECT * FROM orders WHERE order_id=$1', [own.order_id]);
  assert.equal(row.status, 'paid');
  assert.equal(effectiveStage(row).stage, 'script_writing');
  assert.equal((await look(own)).data.order.paid, true);
  // The studio hears of the payment and gets the details; no mail written for one film goes to the customer.
  const outbox = await sql('SELECT action FROM notify_outbox ORDER BY action');
  assert.deepEqual(outbox.map(r => r.action), ['finish', 'paid']);
  assert.match(orderLink(row, 'tok'), /\/noa-3#o=/u);
});

test('whoever paid for one film pays 900, once', async () => {
  const one = await first();
  const {rest} = (await look(one)).data;
  assert.deepEqual([rest.amount, rest.credit, rest.completes, rest.business], ['900.00', '590.00', one.order_id, 'עסק לדוגמה']);
  const own = (await start({first:one})).data, twin = (await start({first:one})).data;
  assert.equal(Number(own.amount), 900);
  assert.notEqual(own.order_id, one.order_id);
  const id = (await paypal(own)).data.id, twinId = (await paypal(twin)).data.id;
  assert.equal(units(id).amount.value, '900.00');
  mock.amount = '900.00';
  assert.equal((await charge(own, id)).data.paid, true);
  // The second one was opened before the first was paid: it is refused before any money is taken.
  assert.equal((await charge(twin, twinId)).data.error, 'already_completed');
  assert.equal((await look(one)).data.error, 'already_completed');
  assert.equal((await start({first:one})).data.error, 'already_completed');
  assert.equal((await sql('SELECT amount,status FROM orders WHERE order_id=$1', [one.order_id]))[0].status, 'paid');
});

test('the rest is offered only after a standing payment for one film of Noa at her price', async () => {
  for (const [i, given] of [{status:'refunded'}, {status:'partially_refunded'}, {status:'created'}, {amount:390, channel:'wa_thief'}, {channel:'wa_roast'}].entries()) {
    const own = await first({id:'FR-ABCD-234' + '6789A'[i], ...given});
    assert.equal((await look(own)).data.error, 'first_order_unavailable');
    assert.equal((await start({first:own})).data.error, 'first_order_unavailable');
  }
  const one = await first();
  assert.equal((await start({first:{...one, token:'someone-elses-token-000'}})).status, 404);
  const own = (await start({first:one})).data;
  await sql(`UPDATE orders SET status='refunded' WHERE order_id=$1`, [one.order_id]);
  assert.equal((await paypal(own)).data.error, 'first_order_changed');
  assert.equal(mock.pp.size, 0);
});

test('a changed sum, missing details or a paused launch never open a payment', async () => {
  assert.equal((await start({accepted:false})).data.error, 'details_required');
  assert.equal((await start({phone:'12'})).data.error, 'details_required');
  const bare = (await post(newOrder, '/api/order', {product:'noa_three', client_ref:uuid4()})).data;
  assert.equal((await paypal(bare)).data.error, 'brief_required');
  const own = (await start({})).data;
  process.env.NOA_LAUNCH_PAUSED = 'true';
  assert.equal((await paypal(own)).data.error, 'noa_paused');
  delete process.env.NOA_LAUNCH_PAUSED;
  await sql('UPDATE orders SET amount=900 WHERE order_id=$1', [own.order_id]);
  assert.equal((await paypal(own)).data.error, 'order_product_mismatch');
  assert.equal(mock.pp.size, 0);
});

test('details can be corrected on the same order, and an unpaid order is never reported as finished', async () => {
  const own = (await start({})).data;
  const again = (await post(save, '/api/noa/three', {...info, business:'שם אחר', order:own})).data;
  assert.equal(again.order_id, own.order_id);
  assert.equal((await look(own)).data.order.business, 'שם אחר');
  await recover();
  assert.equal((await sql('SELECT 1 FROM notify_outbox')).length, 0);
});

test('the dashboard link of a paid film also opens the rest of the price; other orders get no such link', async () => {
  const one = await first(), thief = await first({id:'FR-ABCD-2399', amount:390, channel:'wa_thief'}), roast = await first({id:'FR-ABCD-2398', channel:'wa_roast'});
  const made = await issueLink(one.order_id, uuid4(), 'admin');
  assert.match(made.link, /\/noa-order#o=/u);
  assert.equal(made.three.amount, '900.00');
  const token = made.three.link.match(/\/noa-3#o=FR-ABCD-2345&t=(.+)$/u)[1];
  assert.equal((await look({order_id:one.order_id, token})).data.rest.amount, '900.00');
  assert.equal((await issueLink(thief.order_id, uuid4(), 'admin')).three, undefined);
  assert.equal((await issueLink(roast.order_id, uuid4(), 'admin')).three, undefined);
});
