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
test('Noa order owns its price, PayPal capture, brief, receipt link and three independent Make events across retries',async()=>{
 const ref=uuid4(), first=await order('noa_590',ref), legacy=await order(undefined,ref), own=await order('noa_590',ref);
 assert.equal(first.order_id,own.order_id);assert.notEqual(legacy.order_id,own.order_id);
 const cfg=(await call(config,'GET','/api/config?product=noa_590')).data;
 assert.deepEqual([cfg.product,cfg.amount,cfg.currency],['noa_590','590.00','ILS']);
 assert.equal((await post(checkout,'/api/paypal/create',own)).status,409);
 assert.equal((await post(prepare,'/api/noa/prepare',{...info,...legacy})).status,409);
 assert.equal((await post(prepare,'/api/noa/prepare',{...info,...own})).data.saved,true);
 assert.equal((await post(workshop,'/api/noa/workshop',{...own,action:'approve',revision:0})).status,409);
 const p=(await post(checkout,'/api/paypal/create',own)).data.id;
 const pp=mock.pp.get(p);assert.deepEqual(pp.purchase_units[0].amount,{value:'590.00',currency_code:'ILS'});
 const saved=(await sql('SELECT * FROM orders WHERE order_id=$1',[own.order_id]))[0];
 assert.equal(checkCapture(saved,{amount:{value:'1290.00',currency_code:'ILS'}}).ok,false);
 assert.equal(checkCapture({...saved,amount:1290},{amount:{value:'1290.00',currency_code:'ILS'}}).ok,false);
 assert.equal(mock.calls.filter(c=>c.url.includes('hook.make.test')).length,0);
 mock.approve(p);mock.amount='590.00';
 const body={...own,paypal_order_id:p};
 assert.equal((await post(capture,'/api/paypal/capture',body)).data.paid,true);
 assert.equal((await post(capture,'/api/paypal/capture',body)).data.paid,true);
 const current=(await call(getOrder,'GET','/api/order?order_id='+own.order_id,{headers:{'x-order-token':own.token}})).data.order;
 assert.deepEqual([current.paid,current.product,current.brief_done],[true,'noa_590',false]);
 assert.equal(mock.calls.filter(c=>c.url.includes('hook.make.test') && new URLSearchParams(c.body).get('a')==='finish').length,0);
 const original=global.fetch, previousKey=process.env.AI_GATEWAY_API_KEY;
 process.env.AI_GATEWAY_API_KEY='unit-test';
 global.fetch=async(url,opts)=>String(url).includes('ai-gateway.vercel.sh')?Response.json({choices:[{message:{content:JSON.stringify({reply:'שני כיוונים למצלמה',draft:'מזכרות מאמסטרדם, נפתח במזוודה'})}}]}):original(url,opts);
 const turn={...own,id:uuid4(),action:'talk',message:'תציעי שני כיוונים',revision:0};
 try {
   const a=await post(workshop,'/api/noa/workshop',turn);
   assert.equal(a.status,200);
   assert.equal(a.data.turns.length,1);
   assert.equal((await post(workshop,'/api/noa/workshop',turn)).data.turns.length,1);
   assert.equal((await post(workshop,'/api/noa/workshop',{...turn,id:uuid4()})).status,409);
 } finally { global.fetch=original;if(previousKey===undefined) delete process.env.AI_GATEWAY_API_KEY; else process.env.AI_GATEWAY_API_KEY=previousKey; }
 assert.equal((await call(savedWorkshop,'GET','/api/noa/workshop?order_id='+own.order_id,{headers:{'x-order-token':legacy.token}})).status,404);
 assert.equal((await post(workshop,'/api/noa/workshop',{...own,action:'approve',revision:0})).status,409);
 for(let i=0;i<2;i++) assert.equal((await post(workshop,'/api/noa/workshop',{...own,action:'approve',revision:1})).data.approved,true);
 const messages=mock.calls.filter(c=>c.url.includes('hook.make.test')).map(c=>new URLSearchParams(c.body));
 assert.deepEqual(messages.map(m=>m.get('a')).sort(),['finish','paid','receipt']);
 for(const m of messages){assert.equal(m.get('product'),'noa_590');assert.equal(m.get('source'),'noa');assert.equal(Number(m.get('amount')),590);}
 assert.match(messages.find(m=>m.get('a')==='receipt').get('link'),/\/noa-order#o=/);
 assert.match(messages.find(m=>m.get('a')==='finish').get('summary'),/מזכרות מאמסטרדם/);
 assert.equal((await post(prepare,'/api/noa/prepare',{...info,...own})).status,409);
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

