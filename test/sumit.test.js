// Card payment through SUMIT: off until it is chosen and has keys, one charge per order, and no card ever kept here.
import { afterEach, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { freshDb, sql, mock, call, uuid4 } from './helpers.js';
import { GET as config } from '../api/config.js';
import { POST as three } from '../api/noa/three.js';
import { POST as create } from '../api/paypal/create.js';
import { POST as chargeCard } from '../api/sumit/charge.js';
import { cfg } from '../lib/config.js';
import { GET as checkKeys } from '../api/sumit/check.js';
import { sumitKeysCheck } from '../lib/sumit.js';
import { payWords } from '../lib/pay-words.js';
import { checkoutStatus } from '../lib/readiness.js';
import { settleSumit } from '../lib/sumit-check.js';
import { sceneApproved } from '../lib/noa-scene.js';
import { sha256 } from '../lib/util.js';
import { q } from '../lib/db.js';

const KEYS = {PAYMENT_PROVIDER:'sumit', SUMIT_TEST_COMPANY_ID:'123456', SUMIT_TEST_PUBLIC_KEY:'public-key', SUMIT_TEST_PRIVATE_KEY:'private-key'};
beforeEach(async () => { await freshDb(); await q('SELECT 1'); Object.assign(process.env, KEYS); });
afterEach(() => { for (const k of [...Object.keys(KEYS), 'SUMIT_COMPANY_ID', 'SUMIT_PUBLIC_KEY', 'SUMIT_PRIVATE_KEY']) delete process.env[k]; });

const card = () => 'tok-' + uuid4();
const pay = (own, extra = {}) => call(chargeCard, 'POST', '/api/sumit/charge', {body:{order_id:own.order_id, token:own.token, card_token:card(), accepted:true, ...extra}});
const row = async id => (await sql('SELECT * FROM orders WHERE order_id=$1', [id]))[0];
const tries = id => sql('SELECT capture_id,status,amount,raw FROM payments WHERE order_id=$1 ORDER BY id', [id]);
async function order({id = 'FR-ABCD-2345', product = 'noa_590', amount = 590, channel = null, contact = {name:'דנה', phone:'0500000000', email:'dana@example.test'}} = {}) {
  const token = 'a-long-enough-token-' + id;
  await sql(`INSERT INTO orders(order_id,token_hash,environment,amount,currency,product,status,noa_channel,noa_draft_approved_at,brief_done_at,brief,contact)
    VALUES($1,$2,'test',$3,'ILS',$4,'created',$5,CASE WHEN $4='noa_590' THEN now() END,now(),$6::jsonb,$7::jsonb)`,
    [id, sha256(token), amount, product, channel, JSON.stringify({business_name:'עסק לדוגמה', promote:'מבצע'}), JSON.stringify(contact)]);
  // Noa's own order is payable only behind a script the customer approved in the chat.
  if (product === 'noa_590') {
    await sql(`INSERT INTO wa_chats(environment,contact_id,phone,conversation_id,noa_route_id) VALUES('test',$1,$1,$1,$1)`, [id]);
    await sql(`INSERT INTO wa_messages(environment,id,contact_id,conversation_id,direction,body,noa_draft_code,message_at,status,created_at)
      VALUES('test',$1||'-draft',$1,$1,'out','תסריט','AB12',now(),'accepted',now()-interval '1 minute'),('test',$1||'-yes',$1,$1,'in','מאשר',NULL,now(),'accepted',now())`, [id]);
    await sql(`INSERT INTO wa_checkout_links(id,environment,contact_id,order_id,product,noa_channel,noa_draft_id,noa_approval_id,expires_at)
      VALUES(gen_random_uuid(),'test',$1,$1,'noa_590',$2,$1||'-draft',$1||'-yes',now()+interval '1 day')`, [id, channel]);
  }
  return {order_id:id, token};
}

test('nothing changes until SUMIT is chosen, and choosing it without keys sells nothing', async () => {
  for (const k of Object.keys(KEYS)) delete process.env[k];
  const own = await order();
  let c = (await call(config, 'GET', '/api/config')).data;
  assert.equal(c.payment_provider, 'paypal');
  assert.equal(c.sumit, undefined);
  assert.equal((await pay(own)).data.error, 'other_provider');
  assert.equal(sceneApproved('390'), '390 ₪, מחיר סופי, בכרטיס אשראי או בפייפאל');
  process.env.PAYMENT_PROVIDER = 'sumit';
  assert.equal(checkoutStatus().open, false);
  assert.equal((await pay(own)).status, 409);
  assert.equal(mock.sumit.charges.length, 0);
});

test('a preview never uses the live keys, and the private key never reaches a page', async () => {
  for (const k of ['COMPANY_ID', 'PUBLIC_KEY', 'PRIVATE_KEY']) { process.env['SUMIT_' + k] = k === 'COMPANY_ID' ? '999' : 'live-' + k; delete process.env['SUMIT_TEST_' + k]; }
  assert.equal(cfg.sumit.on, false);
  Object.assign(process.env, KEYS);
  const c = await call(config, 'GET', '/api/config');
  assert.equal(c.data.payment_provider, 'sumit');
  assert.deepEqual(c.data.sumit, {company_id:123456, public_key:'public-key'});
  assert.doesNotMatch(JSON.stringify(c.data), /private-key|live-/);
});

test('the words follow whoever clears the payment', () => {
  assert.equal(sceneApproved('390'), '390 ₪, מחיר סופי, בכרטיס אשראי');
  assert.doesNotMatch(payWords('בכרטיס אשראי או בחשבון פייפאל, בעמוד המאובטח של פייפאל'), /פייפאל/);
});

test('the receipt of a roast is made out to whoever orders it, never to the groom', async () => {
  const own = await order({id:'FR-ABCD-2348', channel:'wa_roast'});
  assert.equal((await pay(own)).data.paid, true);
  assert.equal(mock.sumit.charges.at(-1).Customer.Name, 'דנה');
});

test('every product is charged its own sum, whatever the browser says, and gets a document', async () => {
  const list = [[{}, 590], [{id:'FR-ABCD-2346', amount:390, channel:'wa_thief'}, 390], [{id:'FR-ABCD-2347', product:cfg.product.id, amount:1290}, 1290]];
  for (const [given, sum] of list) {
    const own = await order(given), r = await pay(own, {amount:1});
    assert.equal(r.data.paid, true, JSON.stringify(r.data));
    const sent = mock.sumit.charges.at(-1);
    assert.equal(sent.Items[0].UnitPrice, sum);
    assert.equal(sent.VATIncluded, true);
    assert.equal(sent.SendDocumentByEmail, true);
    assert.equal(sent.Customer.Name, 'עסק לדוגמה');
    assert.equal(sent.Credentials.APIKey, 'private-key');
    const o = await row(own.order_id);
    assert.deepEqual([o.status, o.paid_via], ['paid', 'sumit']);
  }
  const own = (await call(three, 'POST', '/api/noa/three', {body:{name:'בדיקה', phone:'050-000-0000', email:'noa@example.test', business:'עסק לדוגמה', accepted:true, client_ref:uuid4()}})).data;
  assert.equal((await pay(own)).data.paid, true);
  assert.equal(mock.sumit.charges.at(-1).Items[0].UnitPrice, 1490);
});

test('no card detail and no token is kept: not in the database and not in what we log', async () => {
  const said = [], keep = console.error; console.error = (...a) => said.push(a.join(' '));
  const own = await order(), t = card();
  try { mock.sumit.mode = 'declined'; assert.equal((await pay(own, {card_token:t})).data.declined, true); mock.sumit.mode = 'ok'; assert.equal((await pay(own)).data.paid, true); } finally { console.error = keep; }
  const all = JSON.stringify([await sql('SELECT * FROM payments'), await sql('SELECT * FROM events'), await row(own.order_id), said]);
  assert.doesNotMatch(all, /4242|123456782|secret-token/);
  assert.ok(!all.includes(t));
  // A card number is never taken for a token.
  const other = await order({id:'FR-ABCD-2346'});
  assert.equal((await pay(other, {card_token:'4580458045804580'})).data.error, 'card_token_required');
  assert.equal((await pay(other, {card_token:'4580-4580-4580-4580'})).data.error, 'card_token_required');
});

test('a refused card takes nothing and can be tried again, up to a limit', async () => {
  const own = await order();
  for (const mode of ['declined', 'error']) {
    mock.sumit.mode = mode;
    const r = await pay(own);
    assert.deepEqual([r.data.paid, r.data.declined], [false, true]);
    assert.equal((await row(own.order_id)).paid_at, null);
  }
  mock.sumit.mode = 'ok';
  assert.equal((await pay(own)).data.paid, true);
  assert.equal((await pay(own)).data.error, 'already_paid');
  const second = await order({id:'FR-ABCD-2346'});
  for (let i = 0; i < 6; i++) await sql(`INSERT INTO payments(order_id,provider,capture_id,status,amount,currency) VALUES($1,'sumit',$2,'REFUSED',590,'ILS')`, [second.order_id, 'sumit-try:' + i]);
  assert.equal((await pay(second)).data.error, 'too_many_tries');
});

test('two presses at the same moment charge once', async () => {
  const own = await order();
  const both = await Promise.all([pay(own), pay(own)]);
  assert.equal(mock.sumit.charges.length, 1);
  assert.ok(both.every(r => r.status === 200 || r.data.error === 'already_paid'));
  assert.equal((await row(own.order_id)).status, 'paid');
});

test('an answer lost on the way back: the order is found paid, without a second charge', async () => {
  const own = await order();
  mock.sumit.mode = 'cut'; mock.sumit.listFail = true;
  const r = await pay(own);
  assert.deepEqual([r.data.paid, r.data.pending], [false, true]);
  mock.sumit.mode = 'ok';
  assert.equal((await pay(own)).data.pending, true);
  assert.equal(mock.sumit.charges.length, 1);
  mock.sumit.listFail = false;
  assert.equal((await settleSumit())[0].end, 'paid');
  assert.equal((await row(own.order_id)).status, 'paid');
  assert.deepEqual(await settleSumit(), []);
});

test('a charge that never reached SUMIT opens the order again, only after it is certain', async () => {
  const own = await order();
  mock.sumit.mode = 'lost';
  assert.equal((await pay(own)).data.pending, true);
  assert.equal((await settleSumit())[0].end, 'waiting');
  await sql(`UPDATE payments SET created_at=now()-interval '5 minutes' WHERE order_id=$1`, [own.order_id]);
  assert.equal((await settleSumit())[0].end, 'not_charged');
  mock.sumit.mode = 'ok';
  assert.equal((await pay(own)).data.paid, true);
});

test('two waiting orders of one sum are left to a person', async () => {
  const a = await order(), b = await order({id:'FR-ABCD-2346'});
  mock.sumit.listFail = true; mock.sumit.mode = 'cut'; await pay(a); mock.sumit.mode = 'lost'; await pay(b);
  mock.sumit.listFail = false;
  assert.deepEqual((await settleSumit()).map(x => x.end), ['needs_a_person', 'needs_a_person']);
  assert.equal((await row(a.order_id)).paid_at, null);
});

test('a payment of another sum does not mark the order as paid', async () => {
  const own = await order();
  mock.sumit.amount = 59;
  const keep = console.error; console.error = () => {};
  try { assert.equal((await pay(own)).data.paid, false); } finally { console.error = keep; }
  assert.equal((await row(own.order_id)).paid_at, null);
  assert.ok((await tries(own.order_id)).some(p => p.status === 'REJECTED_amount_mismatch'));
});

test('someone else\'s order is not payable, and PayPal opens nothing once SUMIT is chosen', async () => {
  const own = await order();
  assert.equal((await pay({...own, token:'someone-elses-token-000'})).status, 404);
  assert.equal((await call(create, 'POST', '/api/paypal/create', {body:own})).data.error, 'other_provider');
  assert.equal(mock.sumit.charges.length, 0);
});

test('nothing is charged before the customer ticks the terms, and the tick is kept with its version', async () => {
  const own = await order();
  for (const accepted of [undefined, false, 'true']) assert.equal((await pay(own, {accepted})).data.error, 'terms_required');
  assert.equal(mock.sumit.charges.length, 0);
  assert.equal((await pay(own)).data.paid, true);
  const [kept] = await sql(`SELECT props FROM events WHERE event_name='terms_accepted' AND order_id=$1`, [own.order_id]);
  assert.match(kept.props.version, /^\d{4}-\d\d-\d\d$/);
});

test('the payment pages carry what the card companies ask for', () => {
  const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const terms = file('terms.html'), form = file('assets/pay-card.js');
  for (const head of ['אספקה', 'האחריות שלנו ושלכם', 'ביטול והחזר', 'פרטיות', 'צור קשר']) assert.ok(terms.includes('<h3>' + head + '</h3>'), head);
  assert.match(terms, /<section id="general" hidden>/);                    // joins the terms only when payment is by card
  assert.match(form, /id="fc-terms"[^>]*type="checkbox"/);
  assert.doesNotMatch(form, /fc-terms"[^>]* checked/);
  for (const name of ['noa-3.html', 'noa-order.html']) assert.match(file(name), /name="accepted" required>/);
  for (const link of ['/about', '/contact', '/terms']) assert.ok(form.includes('href="' + link + '"'), link);
  assert.match(file('contact.html'), /wa\.me\/972559501280[^]*mailto:/);
});

test('the 1,290 page asks for a name and an address before it charges', async () => {
  const own = await order({product:cfg.product.id, amount:1290, contact:{}});
  assert.equal((await pay(own)).data.error, 'buyer_required');
  assert.equal(mock.sumit.charges.length, 0);
  assert.equal((await pay(own, {buyer:{name:'דנה', email:'dana@example.test'}})).data.paid, true);
  assert.equal(mock.sumit.charges[0].Customer.EmailAddress, 'dana@example.test');
});

test('a preview with test keys uses them without a switch, and production does not', async () => {
  delete process.env.PAYMENT_PROVIDER;
  const was = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = 'preview';
    assert.equal(cfg.sumit.on, true);
    process.env.PAYMENT_PROVIDER = 'paypal';
    assert.equal(cfg.sumit.on, false);
    delete process.env.PAYMENT_PROVIDER;
    process.env.VERCEL_ENV = 'production';
    for (const k of ['COMPANY_ID', 'PUBLIC_KEY', 'PRIVATE_KEY']) process.env['SUMIT_' + k] = k === 'COMPANY_ID' ? '999' : 'live-' + k;
    assert.equal(cfg.sumit.on, false);
    assert.equal((await call(checkKeys, 'GET', '/api/sumit/check')).status, 404);
  } finally { if (was === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = was; }
});

test('the check of the keys charges nothing and repeats no key', async () => {
  const asked = [];
  const answer = {'/website/companies/getdetails/':{Status:0, Data:{Company:{Name:'x', CorporateNumber:'999999998'}}}, '/billing/payments/list/':{Status:0, Data:{Payments:[]}},
    '/creditguy/vault/tokenizesingleuse/':{Status:1, UserErrorMessage:'bad public-key for 123456'}};
  const out = await sumitKeysCheck(async (url, init) => { const path = new URL(url).pathname; asked.push([path, init.body]); return new Response(JSON.stringify(answer[path])); });
  assert.deepEqual(asked.map(a => a[0]).sort(), Object.keys(answer).sort());
  assert.ok(asked.every(a => !/CardNumber|SingleUseToken|Items/.test(a[1])));
  assert.equal(out.business.test_business, true);
  assert.equal(out.payments.count, 0);
  assert.equal(out.page_key.says, 'bad *** for ***');
  assert.doesNotMatch(JSON.stringify(out), /private-key|public-key|123456/);
});
