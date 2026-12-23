import {test,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {freshDb,pg,sql,call,req,basic} from './helpers.js';
import {migrate} from '../lib/db.js';
import {sha256,newToken} from '../lib/util.js';
import {POST} from '../api/noa/portal.js';
import {GET} from '../api/order.js';
import {GET as part} from '../api/admin/noa-part.js';
import {POST as admin} from '../api/admin/manage.js';
import {GET as detail} from '../api/admin/order.js';
import {serviceUpdate,updatesEnabled} from '../lib/noa-service.js';

const id='FR-TEST-1234', token=newToken();
const headers={'x-order-token':token};
const read=async()=> (await call(GET,'GET','/api/order?order_id='+id,{headers})).data.order;
const send=(action,p={},h=headers)=>call(POST,'POST','/api/noa/portal',{body:{order_id:id,action,...p},headers:h});
const act=(action,p={})=>call(admin,'POST','/api/admin/manage',{headers:basic(),body:{order_id:id,action,...p}});
const stage=(from,to)=>act('set_stage',{from,to});
const deliver=(from,n)=>act('noa_deliver',{url:'https://front.test/'+n+'.mp4',from,checked:true});
beforeEach(async()=>{
  await freshDb(); await migrate();
  await sql(`INSERT INTO orders(order_id,token_hash,environment,product,status,paid_at,amount,currency,noa_draft_approved_at,brief_done_at,brief)
    VALUES($1,$2,'test','noa_590','paid',now(),590,'ILS',now(),now(),'{"approved_script":"דוגמה"}')`,[id,sha256(token)]);
});
afterEach(async()=>{await pg.close();});

test('private multi-part upload, no public files, authenticated byte-for-byte admin download', async()=>{
  const binary=Buffer.alloc(1048580,128);
  Buffer.from('89504e470d0a1a0a','hex').copy(binary);
  const open=await send('start',{name:'לוגו.png',size:binary.length});
  assert.equal(open.status,200);
  const file=open.data.id;
  const chunk=i=>send('part',{id:file,part:i,data:binary.subarray(i*1048576,(i+1)*1048576).toString('base64')});
  assert.equal((await chunk(1)).status,409);
  assert.equal((await chunk(0)).status,200);
  assert.equal((await chunk(0)).status,409);
  assert.equal((await read()).portal.files.length,0);
  assert.equal((await send('materials',{note:''})).status,409);
  assert.equal((await chunk(1)).status,200);
  assert.equal((await send('materials',{note:'את הלוגו בסוף'})).status,200);
  assert.equal((await send('remove',{id:file})).status,409);
  const info=await read();
  assert.equal(info.portal.files.length,1);
  assert.equal(info.portal.note,'את הלוגו בסוף');
  assert.equal(info.portal.canUpload,false);
  const path='/api/admin/noa-part?order_id='+id+'&id='+file+'&part=';
  assert.equal((await part(req('GET',path+0,{headers}))).status,401);
  const buffers=[];
  for(const i of [0,1]){
    const r=await part(req('GET',path+i,{headers:basic()}));
    assert.equal(r.status,200);
    buffers.push(Buffer.from(await r.arrayBuffer()));
  }
  assert.ok(Buffer.concat(buffers).equals(binary));
  const view=await call(detail,'GET','/api/admin/order?order_id='+id,{headers:basic()});
  assert.equal(view.data.materials[0].name,'לוגו.png');
});
test('bad token, format, size, bad signature, removal, refunded, unpaid and other offers',async()=>{
  assert.equal((await send('materials',{note:''},{'x-order-token':newToken()})).status,404);
  assert.equal((await send('start',{name:'x.svg',size:30})).status,400);
  assert.equal((await send('start',{name:'x.jpg',size:30e6})).status,400);
  const f=(await send('start',{name:'photo.jpg',size:16})).data.id;
  assert.equal((await send('part',{id:f,part:0,data:Buffer.alloc(16).toString('base64')})).status,400);
  assert.deepEqual((await read()).portal.unfinished,[{id:f,name:'photo.jpg'}]);
  assert.equal((await send('remove',{id:f})).status,200);
  for (const status of ['pending','refunded','created']) {
    await sql('UPDATE orders SET status=$1',[status]);
    assert.equal((await read()).portal,undefined);
    assert.equal((await send('materials',{note:''})).status,409);
  }
  await sql("UPDATE orders SET status='paid',product='ad_1290'");
  assert.equal((await send('materials',{note:''})).status,409);
});
test('estimated date, no uploads path, QA, versioned revision, approval, invoice link and refund',async()=>{
  const p=(await read()).portal;
  assert.ok(p.due && p.canUpload);
  assert.equal((await send('materials',{note:''})).status,200);
  assert.equal((await send('approve',{version:0})).status,409);
  assert.equal((await stage('ready_for_production','in_production')).status,200);
  assert.equal((await stage('in_production','quality_check')).status,200);
  assert.equal((await read()).portal.stage,'quality_check');
  assert.equal((await deliver('quality_check',1)).status,200);
  const r=await read();
  assert.equal(r.portal.version,1);
  assert.equal(r.delivery_url,'https://front.test/1.mp4');
  const feedback=()=>send('revision',{notes:'[00:17] להגדיל לוגו',version:1});
  assert.deepEqual((await Promise.all([feedback(),feedback()])).map(x=>x.status).sort(),[200,409]);
  assert.equal((await read()).portal.stage,'revisions');
  assert.equal((await deliver('revisions',2)).status,200);
  assert.equal((await send('approve',{version:1})).status,409);
  assert.equal((await send('revision',{notes:'שוב',version:2})).status,409);
  assert.equal((await send('approve',{version:2})).status,200);
  assert.equal((await read()).portal.approved,true);
  assert.equal((await act('noa_document',{reference:'ref',url:'javascript:invalid'})).status,400);
  assert.equal((await act('noa_document',{reference:'ref',url:'https://front.test/example.pdf'})).status,200);
  assert.equal((await read()).portal.documentUrl,'https://front.test/example.pdf');
  await sql("UPDATE orders SET status='refunded'");
  const refunded=await read();
  assert.equal(refunded.portal,undefined);assert.equal(refunded.delivery_url,undefined);
});
test('simulated live service notices require consent and a current window or template, deduplicate and use protected links',async t=>{
  const prev=process.env, original=globalThis.fetch, calls=[];
  t.after(()=>{process.env=prev;globalThis.fetch=original;});
  process.env={...prev,WA_MODE:'live',WA_PHONE_ID:'123',WA_META_TOKEN:'fake',NOA_SERVICE_UPDATES:'true',VERCEL_ENV:'preview'};
  delete process.env.NOA_DELIVERY_TEMPLATE;
  globalThis.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return Response.json({messages:[{id:'mock'}]});};
  assert.equal(updatesEnabled(),false);process.env.VERCEL_ENV='production';
  await sql("UPDATE orders SET environment='production'");
  await sql("INSERT INTO wa_chats(environment,contact_id,phone,last_inbound_at) VALUES ('production','buyer','123',now())");
  await sql("INSERT INTO wa_checkout_links(id,environment,contact_id,order_id,product,noa_approval_id) VALUES(gen_random_uuid(),'production','buyer',$1,'noa_590','ok')",[id]);
  await serviceUpdate(id,'paid');assert.equal(calls.length,0);
  await sql('UPDATE orders SET noa_updates_consent=true');
  await Promise.all([serviceUpdate(id,'paid'),serviceUpdate(id,'paid')]);
  assert.equal(calls.length,1);assert.match(calls[0].text.body,/noa-order#o=FR-TEST-1234&t=/);
  const key=calls[0].text.body.split('&t=')[1];
  assert.equal((await call(GET,'GET','/api/order?order_id='+id,{headers:{'x-order-token':key}})).status,200);
  await sql("UPDATE orders SET production_stage='delivered',noa_delivery_version=1");
  await serviceUpdate(id,'delivery-1');assert.equal(calls.length,2);
  await sql("UPDATE orders SET noa_delivery_version=2");
  await serviceUpdate(id,'delivery-2');assert.equal(calls.length,2);
  await sql("UPDATE wa_chats SET last_inbound_at=now()-interval '2 days'");
  await sql("DELETE FROM noa_service_updates WHERE event='delivery-1'");
  await sql("UPDATE orders SET noa_delivery_version=1");
  await serviceUpdate(id,'delivery-1');assert.equal(calls.length,2);
  assert.equal((await sql("SELECT state FROM noa_service_updates WHERE event='delivery-1'"))[0].state,'manual');
  await sql('UPDATE orders SET noa_delivery_version=2');
  await serviceUpdate(id,'delivery-2');assert.equal(calls.length,2);
  assert.equal((await sql("SELECT state FROM noa_service_updates WHERE event='delivery-2'"))[0].state,'manual');
});
