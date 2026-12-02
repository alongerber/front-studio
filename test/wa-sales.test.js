import {test,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {freshDb,sql,call,pg,basic,mock} from './helpers.js';
import {q} from '../lib/db.js';
import {salesToken} from '../lib/wa-sales.js';
import {POST as tool} from '../api/whatsapp/sales.js';
import {POST as checkout} from '../api/whatsapp/checkout.js';
import {GET as cards,POST as manage} from '../api/admin/wa-customers.js';
import {POST as ppCreate} from '../api/paypal/create.js';
import {POST as ppCapture} from '../api/paypal/capture.js';
let oldFetch,media,mode;
beforeEach(async()=>{await freshDb();Object.assign(process.env,{WA_MODE:'live',WA_ELEVENLABS_REPLY_SECRET:'test-sales',WA_PHONE_ID:'123',WA_META_TOKEN:'test'});oldFetch=globalThis.fetch;media=[];mode='ok';
  globalThis.fetch=async(u,o)=>{if(String(u).includes('/123/messages')){media.push(JSON.parse(o.body));if(mode==='timeout')throw Error('timeout');return mode==='fail'?Response.json({error:{}},{status:400}):Response.json({messages:[{id:'sent-'+media.length}]});}return oldFetch(u,o);};
  await chat('a');await chat('b');
});
afterEach(async()=>{delete process.env.VERCEL_ENV;process.env.FRONT_ENV='test';globalThis.fetch=oldFetch;await pg.close();});
async function chat(id,isTest=true){await q(`INSERT INTO wa_chats (environment,contact_id,bsuid,last_inbound_at,is_test) VALUES ($1,$2,$2,now(),$3) ON CONFLICT DO NOTHING`,[process.env.VERCEL_ENV||'test',id,isTest]);await q(`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test) VALUES ($1,$2,$3,'in','אני דני. יש לי מאפייה. חושש לבזבז כסף.',now(),'replied',$4) ON CONFLICT DO NOTHING`,[process.env.VERCEL_ENV||'test','in-'+id,id,isTest]);}
const act=(c,b,token=salesToken(c))=>call(tool,'POST','/api/whatsapp/sales',{body:b,headers:{'x-front-sales-context':token}});
const redeem=l=>call(checkout,'POST','/api/whatsapp/checkout',{body:{token:new URLSearchParams(new URL(l).hash.slice(1)).get('w')}});
test('capability is required, signed, expiring and environment-scoped; ignores recipient injection',async()=>{
  assert.equal((await call(tool,'POST','/api/whatsapp/sales',{body:{action:'context'}})).status,401);
  assert.equal((await act('a',{action:'context'},salesToken('a').slice(0,-4)+'abcd')).status,401);
  assert.equal((await act('a',{action:'context'},salesToken('a',Date.now()-1))).status,401);
  const tok=salesToken('a');process.env.VERCEL_ENV='production';assert.equal((await act('a',{action:'context'},tok)).status,401);delete process.env.VERCEL_ENV;
  const r=await act('a',{action:'context',contact_id:'b'});assert.equal(r.status,200);assert.equal(r.data.transcript[0].id,'in-a');assert.equal(r.data.payment,'no_order');
  await sql("UPDATE wa_chats SET last_inbound_at=now()-interval '25 hours' WHERE contact_id='a'");assert.equal((await act('a',{action:'context'})).status,403);
});
test('customer facts require quotes from this chat; concurrent saves merge; older evidence cannot overwrite a correction',async()=>{
  const f=(field,value,quote,message_id='in-a')=>({field,value,quote,message_id});
  const r=await act('a',{action:'save_customer',facts:[f('name','דני','אני דני'),f('business_name','בדוי','לא נאמר'),f('budget','1','מאפייה','in-b')],summary:'חושש מהוצאה',next_step:'להבין מה נכשל בעבר',stage:'considering'});
  assert.deepEqual(r.data.rejected_fields,['business_name','budget']);
  await Promise.all([act('a',{action:'save_customer',facts:[f('business_type','מאפייה','יש לי מאפייה')]}),act('a',{action:'save_customer',facts:[f('concern','בזבוז כסף','חושש לבזבז כסף')]})]);
  let c=(await act('a',{action:'context'})).data.customer;assert.equal(c.facts.name.value,'דני');assert.equal(c.facts.concern.value,'בזבוז כסף');assert.equal(c.facts.business_type.value,'מאפייה');
  assert.equal(c.analysis.summary,'חושש מהוצאה');assert.equal(c.analysis.stage,'considering');assert.equal(c.analysis.next_step,'להבין מה נכשל בעבר');
  await sql("INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,created_at) VALUES('test','correction','a','in','בעצם קוראים לי דניאל',now(),'replied',now()+interval '1 second')");
  await act('a',{action:'save_customer',facts:[f('name','דניאל','קוראים לי דניאל','correction')]});await act('a',{action:'save_customer',facts:[f('name','דני','אני דני')]});
  c=(await act('a',{action:'context'})).data.customer;assert.equal(c.facts.name.value,'דניאל');assert.equal((await sql('SELECT count(*)::int n FROM wa_customer_updates'))[0].n,5);
});
test('image/video use allowlisted actual assets, correct recipient, concurrent deduplication, and separate delivery evidence',async()=>{
  const r=await Promise.all([act('a',{action:'send_example',asset_id:'bakery',format:'image',to:'b'}),act('a',{action:'send_example',asset_id:'bakery',format:'image'})]);
  assert.equal(r.every(x=>x.status===200),true);assert.equal(media.length,1);assert.equal(media[0].recipient,'a');assert.equal(media[0].image.link,'https://front.test/assets/ex-bakery.webp');
  assert.equal((await act('a',{action:'send_example',asset_id:'bakery',format:'video'})).data.sent,true);assert.equal(media[1].video.link,'https://front.test/assets/ex-bakery.mp4');
  assert.equal((await act('a',{action:'send_example',asset_id:'https://evil.test',format:'image'})).status,400);
  const ctx=(await act('a',{action:'context'})).data;assert.equal(ctx.sent_examples.length,2);assert.equal(ctx.sent_examples[0].delivery_status,null);
});
test('takeover holds tools; ambiguous timeout cannot cause resend; failure is never represented as success',async()=>{
  await sql("UPDATE wa_chats SET paused_until=now()+interval '1 day' WHERE contact_id='a'");
  assert.equal((await act('a',{action:'send_example',asset_id:'perfume',format:'image'})).data.sent,false);assert.equal((await act('a',{action:'checkout'})).data.ok,false);assert.equal(media.length,0);
  mode='timeout';assert.equal((await act('b',{action:'send_example',asset_id:'perfume',format:'image'})).data.status,'uncertain');
  mode='ok';await act('b',{action:'send_example',asset_id:'perfume',format:'image'});assert.equal(media.length,1);
  mode='fail';assert.equal((await act('b',{action:'send_example',asset_id:'moving',format:'video'})).data.sent,false);
});
test('one private checkout, concurrent redemption creates one order, wrong/tampered/expired link denied',async()=>{
  const links=await Promise.all([act('a',{action:'checkout'}),act('a',{action:'checkout'})]);assert.equal(links[0].data.url,links[1].data.url);
  assert.equal((await act('a',{action:'context'})).data.customer.analysis.checkout_link_created,true);
  const r=await Promise.all([redeem(links[0].data.url),redeem(links[1].data.url)]);assert.equal(r[0].status,200);assert.equal(r[0].data.order_id,r[1].data.order_id);assert.equal(r[0].data.order.amount,'1290.00');assert.equal(r[0].data.order.currency,'ILS');
  assert.equal((await sql('SELECT count(*)::int n FROM orders'))[0].n,1);assert.equal((await sql('SELECT count(*)::int n FROM order_access'))[0].n,2);
  assert.equal((await redeem(links[0].data.url.slice(0,-4)+'abcd')).status,404);
  await sql("UPDATE wa_checkout_links SET expires_at=now()-interval '1 second'");assert.equal((await redeem(links[0].data.url)).status,404);
  const renewed=await act('a',{action:'checkout'});const next=await redeem(renewed.data.url);assert.equal(next.data.order_id,r[0].data.order_id);assert.equal((await sql('SELECT count(*)::int n FROM orders'))[0].n,1);
});
test('production test conversations cannot create live payable orders or notifications',async()=>{
  process.env.VERCEL_ENV='production';await chat('qa');const l=await act('qa',{action:'checkout'});const r=await redeem(l.data.url);
  assert.equal(r.status,200);assert.equal(r.data.test_mode,true);assert.equal(r.data.order,null);assert.equal((await sql('SELECT count(*)::int n FROM orders'))[0].n,0);assert.equal(mock.count(/make/),0);
});
test('real PayPal handlers in sandbox simulation bind the order; only verified capture changes the card',async()=>{
  const l=await act('a',{action:'checkout'}),r=await redeem(l.data.url),own={order_id:r.data.order_id,token:r.data.token};
  assert.equal((await act('a',{action:'payment_status'})).data.payment,'not_paid');
  const p=await call(ppCreate,'POST','/api/paypal/create',{body:own});assert.equal(p.status,200);mock.approve(p.data.id);
  const cap=await call(ppCapture,'POST','/api/paypal/capture',{body:{...own,paypal_order_id:p.data.id}});assert.equal(cap.status,200);
  assert.equal((await act('a',{action:'payment_status'})).data.payment,'verified');assert.equal((await act('b',{action:'payment_status'})).data.payment,'no_order');
  assert.equal((await redeem(l.data.url)).data.order.paid,true);assert.equal((await call(ppCreate,'POST','/api/paypal/create',{body:own})).status,409);
  await sql("UPDATE wa_checkout_links SET expires_at=now()-interval '1 second'");const newLink=await act('a',{action:'checkout'});assert.equal(newLink.data.payment,'verified');assert.equal((await redeem(newLink.data.url)).data.order_id,own.order_id);
  await sql("UPDATE orders SET status='refunded' WHERE order_id=$1",[own.order_id]);assert.equal((await act('a',{action:'payment_status'})).data.payment,'refunded');assert.equal((await redeem(newLink.data.url)).data.order.refunded,true);
});
test('owner summary notification is idempotent; admin access is protected and pause/resume audited',async()=>{
  await chat('real',false);await act('real',{action:'save_customer',summary:'מעוניין בדוגמה',next_step:'לשלוח דוגמה מתאימה'});
  await act('real',{action:'checkout'});await act('real',{action:'checkout'});assert.equal(mock.count(/make/),1);
  assert.equal((await call(cards,'GET','/api/admin/wa-customers')).status,401);
  const list=await call(cards,'GET','/api/admin/wa-customers',{headers:basic()});assert.equal(list.data.cards.length,1);assert.equal(list.data.cards[0].contact_id,'real');
  for(const action of ['pause','resume']){const r=await call(manage,'POST','/api/admin/wa-customers',{headers:basic(),body:{contact_id:'real',action}});assert.equal(r.status,200);}
  assert.equal((await sql("SELECT count(*)::int n FROM admin_audit WHERE action IN ('wa_pause','wa_resume')"))[0].n,2);
});

test('one WhatsApp contact gets distinct Noa and original checkouts; neither page redeems the other product',async()=>{
  const {createCheckoutLink,redeemCheckout} = await import('../lib/wa-sales.js');
  const {cfg}=await import('../lib/config.js');
  const c={contact_id:'a',is_test:true};
  const regular=await createCheckoutLink(c);
  const noa=await createCheckoutLink(c,cfg.noa);
  assert.match(noa.url,/\/noa-order#w=/);assert.equal(noa.amount,'590.00');
  const token=l=>new URL(l.url).hash.slice(3);
  await assert.rejects(redeemCheckout(token(noa)),/link_not_found/);
  await assert.rejects(redeemCheckout(token(regular),cfg.noa.id),/link_not_found/);
  const [a,b]=await Promise.all([redeemCheckout(token(noa),cfg.noa.id),redeemCheckout(token(noa),cfg.noa.id)]);
  assert.equal(a.order_id,b.order_id);assert.equal(a.order.product,'noa_590');assert.match(a.resume_url,/\/noa-order#o=/);
  const other=await redeemCheckout(token(regular));
  assert.notEqual(a.order_id,other.order_id);assert.equal(other.order.product,'ad_1290');
});
