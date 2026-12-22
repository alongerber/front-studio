import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, pg, sql, mock, call, uuid4 } from './helpers.js';
import { GET as config } from '../api/config.js';
import { POST as create } from '../api/order.js';
import { POST as workshop,GET as savedWorkshop } from '../api/noa/workshop.js';
import { POST as prepare } from '../api/noa/prepare.js';
import { POST as checkout } from '../api/paypal/create.js';
import { POST as capture } from '../api/paypal/capture.js';
import { checkCapture } from '../lib/payment.js';
import { GET as getOrder } from '../api/order.js';
const email='noa@example.test';
let previous;
beforeEach(async () => {previous=process.env.NOTIFY_TEST_RECIPIENTS;process.env.NOTIFY_TEST_RECIPIENTS=email;await freshDb();});
afterEach(async () => {if(previous===undefined)delete process.env.NOTIFY_TEST_RECIPIENTS;else process.env.NOTIFY_TEST_RECIPIENTS=previous;await pg.close();});
const post=(handler, path, body)=>call(handler,'POST',path,{body});
const info={name:'בדיקה',phone:'0500000000',email,business:'עתיקות הולנדיות',direction:'מזכרות מאמסטרדם',accepted:true};
async function order(product,ref=uuid4()){
 const res=await post(create,'/api/order',{product,client_ref:ref, amount:'0.01',currency:'USD'});
 assert.equal(res.status,201);return {order_id:res.data.order_id,token:res.data.token};
}
test('Noa direct order cannot prepare or pay before an approved WhatsApp script; legacy product unaffected',async()=>{
 const ref=uuid4(), first=await order('noa_590',ref), legacy=await order(undefined,ref), own=await order('noa_590',ref);
 assert.equal(first.order_id,own.order_id);assert.notEqual(legacy.order_id,own.order_id);
 const cfg=(await call(config,'GET','/api/config?product=noa_590')).data;
 assert.deepEqual([cfg.product,cfg.amount,cfg.currency],['noa_590','590.00','ILS']);
 assert.equal((await post(prepare,'/api/noa/prepare',{...info,...own})).data.error,'draft_approval_required');
 assert.equal((await post(checkout,'/api/paypal/create',own)).data.error,'draft_approval_required');
 assert.equal(mock.pp.size,0);
 const regular=(await post(checkout,'/api/paypal/create',legacy)).data.id;
 assert.equal(mock.pp.get(regular).purchase_units[0].amount.value,'1290.00');
});

test('website checkout records a fixed Noa route only with analytics consent',async()=>{
  const orders=[];
  for(const consent of ['granted','denied']) {
    const r=await post(create,'/api/order',{product:'noa_590',consent:{analytics:consent},client_ref:uuid4(),noa_channel:'site_ad'});
    orders.push(r.data.order_id);
  }
  const rows=await sql('SELECT noa_channel FROM orders WHERE order_id=ANY($1::text[]) ORDER BY created_at',[orders]);
  assert.deepEqual(rows.map(r=>r.noa_channel),['site_ad',null]);
});

test('experiment arm on website orders respects the same analytics consent gate',async()=>{
  for (const arm of ['site_ad_a','site_ad_b']) {
    for (const consent of ['granted','denied']) {
      const response=await post(create,'/api/order',{product:'noa_590',consent:{analytics:consent},client_ref:uuid4(),noa_channel:arm});
      const [saved]=await sql('SELECT noa_channel FROM orders WHERE order_id=$1',[response.data.order_id]);
      assert.equal(saved.noa_channel,consent==='granted' ? arm : null);
    }
  }
});

