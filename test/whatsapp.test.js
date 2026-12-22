import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg, basic } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as reply } from '../api/whatsapp/agent-reply.js';
import { GET as status } from '../api/admin/whatsapp.js';

const settings = { WA_MODE:'qa',WA_QA_START_CODE:'FRONT-QA',WA_FORWARD_SECRET:'forward-test',
  WA_ELEVENLABS_REPLY_SECRET:'reply-test',WA_ELEVENLABS_INBOUND_SECRET:'input-test',
  WA_ELEVENLABS_INBOUND_URL:'https://api.us.elevenlabs.io/v1/convai/api-integrations/custom_channel/triggers/trigger_test/async_message',
  WA_CONNECTION_ID:'connection-1',WA_PHONE_ID:'12345',WA_META_TOKEN:'send-test' };
const now = () => String(Math.floor(Date.now()/1000));
const incoming = (id='m1',text='FRONT-QA שלום',from='972500000001') => ({id,event:'messages',connection:{id:'connection-1'},
  value:{metadata:{phone_number_id:'12345'},messages:[{id,from,type:'text',timestamp:now(),text:{body:text}}]}});
const output = (ids=['m1'],text='שלום, איך אפשר לעזור?',conv='conv1') => ({version:'1',conversation_id:conv,user_message_ids:ids,status:'completed',
  data:[{type:'agent_response',event:{agent_response:text,response_id:'r1'}}],error:null});
const sign = (raw,secret,version='v1',t=now()) => `t=${t},${version}=` + createHmac('sha256',secret).update(t+'.'+raw).digest('hex');
const send = (handler,data,extra={}) => { const raw=JSON.stringify(data), isIn=handler===inbound;
  return call(handler,'POST','/api/whatsapp/' + (isIn?'inbound':'agent-reply'),{raw,headers:{[isIn?'x-ec-signature':'elevenlabs-signature']:
    sign(raw,isIn?'forward-test':'reply-test',isIn?'v1':'v0'),...extra}}); };
let calls, agentMode, metaMode, oldFetch;
beforeEach(async()=>{
  await freshDb(); Object.assign(process.env,settings); calls=[];agentMode=null;metaMode=null;oldFetch=globalThis.fetch;
  globalThis.fetch=async(url,opts={})=>{
    if(String(url).includes('hook.make.test'))return oldFetch(url,opts);
    const body=JSON.parse(opts.body);calls.push({url:String(url),body,headers:opts.headers});
    if(String(url).includes('elevenlabs.io')){
      if(agentMode==='throw')throw new Error('network');
      if(agentMode)await agentMode(body);
      return Response.json({conversation_id:'conv1',status:'queued'},{status:202});
    }
    if(metaMode==='throw')throw new Error('timeout');
    return metaMode==='fail' ? Response.json({error:{code:100}},{status:400}) : Response.json({messages:[{id:'wamid.sent1'}]});
  };
});
afterEach(async()=>{globalThis.fetch=oldFetch;await pg.close();});
const agentCalls=()=>calls.filter(c=>c.url.includes('elevenlabs.io'));
const metaCalls=()=>calls.filter(c=>c.url.includes('graph.facebook.com'));

test('full signed round trip, conversation continuity, duplicates and delivered/read evidence',async()=>{
  assert.equal((await send(inbound,incoming())).status,200);
  assert.equal(agentCalls().length,1);
  assert.equal(agentCalls()[0].body.user_message_id,'m1');
  assert.equal((await send(reply,output())).data.accepted,true);
  assert.equal(metaCalls()[0].body.to,'972500000001');
  assert.equal(metaCalls()[0].body.text.body,'שלום, איך אפשר לעזור?');
  assert.equal((await send(reply,output())).data.duplicate,true);
  await send(inbound,incoming());assert.equal(agentCalls().length,1);assert.equal(metaCalls().length,1);
  await send(inbound,incoming('m2','מה המחיר של הסרטון שדיברנו עליו?'));
  assert.equal(agentCalls()[1].body.conversation_id,'conv1');
  const d=incoming('status');delete d.value.messages;
  for(const state of ['read','sent','delivered']){d.value.statuses=[{id:'wamid.sent1',status:state}];await send(inbound,d);}
  assert.equal((await sql("SELECT delivery_status FROM wa_messages WHERE direction='out'"))[0].delivery_status,'read');
});

test('rejects altered bytes, stale signatures, wrong number, missing signature and oversized input',async()=>{
  assert.equal((await send(inbound,incoming(),{'x-ec-signature':'t=1,v1='+'0'.repeat(64)})).status,401);
  let d=incoming();d.value.metadata.phone_number_id='wrong';assert.equal((await send(inbound,d)).status,403);
  const raw=JSON.stringify(incoming());
  const r=await call(inbound,'POST','/api/whatsapp/inbound',{raw:raw+' ',headers:{'x-ec-signature':sign(raw,'forward-test')}});
  assert.equal(r.status,401);
  assert.equal((await call(inbound,'POST','/api/whatsapp/inbound',{raw})).status,401);
  const huge=JSON.stringify({x:'א'.repeat(2200000)});
  assert.equal((await call(inbound,'POST','/api/whatsapp/inbound',{raw:huge,headers:{'x-ec-signature':sign(huge,'forward-test')}})).status,413);
  assert.equal(calls.length,0);
});

test('published sales revision starts a fresh provider conversation while preserving the customer card',async()=>{
  await send(inbound,incoming());
  await send(reply,output());
  await sql("UPDATE wa_chats SET sales_version='sales-v1' WHERE contact_id='972500000001'");
  await sql("UPDATE wa_customers SET analysis='{\"summary\":\"Existing customer context\"}'::jsonb WHERE contact_id='972500000001'");
  await send(inbound,incoming('m2','חזרתי, נמשיך'));
  assert.equal(agentCalls()[1].body.conversation_id,undefined);
  assert.equal((await sql("SELECT sales_version FROM wa_chats WHERE contact_id='972500000001'"))[0].sales_version,'sales-v2-20261201');
  assert.equal((await sql("SELECT analysis FROM wa_customers WHERE contact_id='972500000001'"))[0].analysis.summary,'Existing customer context');
});

test('QA mode answers only a marked chat; kill switch holds an in-flight reply',async()=>{
  await send(inbound,incoming('ordinary','שלום','972500000002'));assert.equal(agentCalls().length,0);
  await send(inbound,incoming());process.env.WA_MODE='off';
  assert.equal((await send(reply,output())).data.held,'paused_or_expired');assert.equal(metaCalls().length,0);
});

test('owner app echo stops an in-flight reply and subsequent messages for 24 hours',async()=>{
  const d=incoming();d.value.messages[0].from_user_id='IL.bsuid';await send(inbound,d);
  const echo=incoming();echo.event='smb_message_echoes';delete echo.value.messages;
  echo.value.message_echoes=[{id:'owner1',to:'972500000001',timestamp:now(),type:'text',text:{body:'אלון כאן'}}];
  await send(inbound,echo);
  assert.equal((await send(reply,output())).data.held,'paused_or_expired');
  d.value.messages[0].id='m2';await send(inbound,d);assert.equal(agentCalls().length,1);assert.equal(metaCalls().length,0);
});

test('original customer timestamp controls 24h window, not delivery or replay time',async()=>{
  const d=incoming();d.value.messages[0].timestamp=String(Number(now())-86410);
  await send(inbound,d);assert.equal(agentCalls().length,0);
  await send(inbound,incoming('m2'));await sql("UPDATE wa_chats SET last_inbound_at=now()-interval '25 hours'");
  assert.equal((await send(reply,output(['m2']))).data.held,'paused_or_expired');assert.equal(metaCalls().length,0);
});

test('rejects unknown ids, cross-chat response and mismatched conversation',async()=>{
  await send(inbound,incoming());await send(inbound,incoming('m2','FRONT-QA שלום','972500000002'));
  assert.equal((await send(reply,output(['unknown']))).status,409);
  assert.equal((await send(reply,output(['m1','m2']))).status,409);
  assert.equal((await send(reply,output(['m1'],'x','wrongconv'))).status,409);assert.equal(metaCalls().length,0);
});

test('overlapping coalesced callbacks cannot send twice',async()=>{
  await send(inbound,incoming());await send(inbound,incoming('m2','מה מקבלים?'));
  const r=await Promise.all([send(reply,output(['m1','m2'])),send(reply,output(['m2']))]);
  assert.equal(r.every(x=>x.status===200),true);assert.equal(metaCalls().length,1);
});

test('callback can arrive before the queued acknowledgement',async()=>{
  agentMode=async()=>{assert.equal((await send(reply,output())).data.accepted,true);};
  await send(inbound,incoming());
  assert.equal((await sql("SELECT status FROM wa_messages WHERE id='m1'"))[0].status,'replied');assert.equal(metaCalls().length,1);
});

test('ambiguous agent timeout is retained and never resubmitted as a new conversation',async()=>{
  agentMode='throw';await send(inbound,incoming());await send(inbound,incoming());
  assert.equal((await send(inbound,incoming('m2','המשך'))).status,503);
  assert.equal(agentCalls().length,1);assert.equal((await sql("SELECT status FROM wa_messages WHERE id='m1'"))[0].status,'uncertain');
  assert.equal((await send(reply,output())).data.accepted,true);
});

test('ambiguous Meta send is not retried; API acceptance is distinct from delivery',async()=>{
  await send(inbound,incoming());metaMode='throw';
  assert.equal((await send(reply,output())).data.held,'send_delivery_uncertain');
  await send(reply,output());assert.equal(metaCalls().length,1);
  const row=(await sql("SELECT status,delivery_status FROM wa_messages WHERE direction='out'"))[0];
  assert.equal(row.status,'uncertain');assert.equal(row.delivery_status,null);
});

test('real unsupported media creates an owner follow-up, not a lead or fake email',async()=>{
  process.env.WA_MODE='live';const d=incoming();d.value.messages[0].type='audio';delete d.value.messages[0].text;
  await send(inbound,d);await send(inbound,d);assert.equal(agentCalls().length,0);
  const rows=await sql("SELECT email,request_kind,source FROM support_requests");
  assert.equal(rows.length,1);assert.equal(rows[0].email,'');assert.equal(rows[0].request_kind,'support');assert.equal(rows[0].source,'whatsapp');
});

test('BSUID-only recipient, missing configuration and protected diagnostics',async()=>{
  const d=incoming();delete d.value.messages[0].from;d.value.messages[0].from_user_id='IL.123';await send(inbound,d);
  await send(reply,output());assert.equal(metaCalls()[0].body.recipient,'IL.123');assert.equal(metaCalls()[0].body.to,undefined);
  assert.equal((await call(status,'GET','/api/admin/whatsapp')).status,401);
  assert.equal((await call(status,'GET','/api/admin/whatsapp',{headers:basic()})).data.mode,'qa');
  delete process.env.WA_META_TOKEN;await send(inbound,incoming('m2'));assert.equal(agentCalls().length,1);
});

test('a chat without a delivery recipient holds callbacks without sending to Meta',async()=>{
  await send(inbound,incoming());await sql('UPDATE wa_chats SET phone=NULL,bsuid=NULL');
  assert.equal((await send(reply,output())).data.held,'paused_or_expired');assert.equal(metaCalls().length,0);
});

test('only the enrolled owner can use the trial command, duplicate delivery and exit keep identities separate',async()=>{
  await send(inbound,incoming()); await send(reply,output());
  await sql("UPDATE wa_chats SET noa_pilot_eligible=true WHERE contact_id='972500000001'");
  const start=incoming('trial-start','בדיקת נועה');
  assert.equal((await send(inbound,start)).status,200);
  const n=metaCalls().length;
  assert.match(metaCalls().at(-1).body.text.body,/נועה/);
  assert.equal((await send(inbound,start)).status,200);
  assert.equal(metaCalls().length,n);
  const row=(await sql('SELECT noa_pilot_active,conversation_id FROM wa_chats'))[0];
  assert.equal(row.noa_pilot_active,true); assert.equal(row.conversation_id,null);
  const previous=globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY='only-a-local-test';
  try{
    globalThis.fetch=async(url,opts)=>{
      if(!String(url).includes('ai-gateway.vercel.sh')) return previous(url,opts);
      assert.match(JSON.parse(opts.body).messages.at(-1).content,/משאי(?:ת|ות)/);
      return Response.json({choices:[{message:{content:JSON.stringify({kind:'opening',subject:'משאיות',reply:'מי מתקן פנצ׳ר למשאית בשתיים בבוקר?',alternative:'תיקון משאיות בשתיים בבוקר?'})}}]});
    };
    assert.equal((await send(inbound,incoming('trial-idea','משאיות'))).status,200);
    assert.match(metaCalls().at(-1).body.text.body,/משאי(?:ת|ות)/);
    assert.equal(agentCalls().length,1);
    assert.equal((await send(inbound,incoming('trial-stop','סיימתי בדיקה'))).status,200);
    assert.equal((await sql('SELECT noa_pilot_active FROM wa_chats'))[0].noa_pilot_active,false);
    await send(inbound,incoming('normal','המשך'));
    assert.equal(agentCalls().at(-1).body.conversation_id,undefined);
    await send(inbound,incoming('other','FRONT-QA שלום','972500000002'));
    await send(inbound,incoming('their-test','בדיקת נועה','972500000002'));
    assert.equal(agentCalls().at(-1).body.user_message_id,'their-test');
  }finally{globalThis.fetch=previous;delete process.env.AI_GATEWAY_API_KEY;}
});

test('allowlisted tester phone starts the Noa trial without the QA code; others do not',async()=>{
  process.env.WA_MODE='live';
  process.env.WA_TESTER_PHONES='050-0000001';
  try{
    assert.equal((await send(inbound,incoming('tester-start','בדיקת נועה'))).status,200);
    assert.match(metaCalls().at(-1).body.text.body,/נועה/);
    const row=(await sql("SELECT is_test,noa_pilot_eligible,noa_pilot_active FROM wa_chats WHERE contact_id='972500000001'"))[0];
    assert.deepEqual([row.is_test,row.noa_pilot_eligible,row.noa_pilot_active],[true,true,true]);
    await send(inbound,incoming('stranger-start','בדיקת נועה','972500000002'));
    const other=(await sql("SELECT is_test,noa_pilot_eligible,noa_pilot_active FROM wa_chats WHERE contact_id='972500000002'"))[0];
    assert.deepEqual([other.is_test,other.noa_pilot_eligible,other.noa_pilot_active],[false,false,false]);
  }finally{delete process.env.WA_TESTER_PHONES;}
});

test('public Noa source uses a new history, blocks old sales tools and gives perfume back its own route',async()=>{
  process.env.WA_MODE='live';
  const {salesChat,salesToken}=await import('../lib/wa-sales.js');
  const who='972500000009';
  await send(inbound,incoming('perfume-a','פרטים',who));
  const old=salesToken(who);
  const base=globalThis.fetch, conversations=[];
  process.env.AI_GATEWAY_API_KEY='test-only';
  try{
    globalThis.fetch=async(url,opts)=>{
      if(!String(url).includes('ai-gateway.vercel.sh'))return base(url,opts);
      const messages = JSON.parse(opts.body).messages;
      if (JSON.parse(opts.body).response_format.json_schema.name === 'noa_reply') conversations.push(messages);
      return Response.json({choices:[{message:{content:JSON.stringify({kind:'opening',subject:'מצלמות ישנות',reply:'מצלמות ישנות. מה נשאר בפילם?',alternative:'כמה סודות יש בתוך מצלמות ישנות?'})},finish_reason:'stop'}]});
    };
    const first=incoming('noa-a','היי, ראיתי את הסרטון של נועה. העסק שלי: מצלמות ישנות',who);
    await send(inbound,first);
    assert.equal(conversations[0].at(-1).content,'מצלמות ישנות');
    assert.equal(conversations[0].length,2);
    assert.equal(agentCalls().length,1);
    await assert.rejects(salesChat(old),/offer_changed/);
    assert.ok((await send(reply,output(['perfume-a']))).status!==200 || metaCalls().length===1);
    await send(inbound,first);
    assert.equal(conversations.length,1);
    await send(inbound,incoming('noa-b','תנסי כיוון חדש',who));
    assert.ok(conversations[1].some(m=>m.content==='מצלמות ישנות'));
    await send(inbound,incoming('back','היי, ראיתי את פרסומת הטונה. העסק שלי: מצלמות',who));
    assert.equal(agentCalls().length,2);
    await assert.rejects(salesChat(old),/offer_changed/);
  }finally{globalThis.fetch=base;delete process.env.AI_GATEWAY_API_KEY;}
});

test('Noa accepts the website button, a website draft and a direct greeting on the shared number', async () => {
  process.env.WA_MODE = 'live';
  const first = 'היי נועה, אשמח לשורת פתיחה. העסק שלי: ';
  const base = globalThis.fetch, requests = [];
  process.env.AI_GATEWAY_API_KEY = 'test-only';
  try {
    globalThis.fetch = async (url, opts) => {
      if (!String(url).includes('ai-gateway.vercel.sh')) return base(url, opts);
      requests.push(JSON.parse(opts.body).messages);
      return Response.json({choices:[{message:{content:JSON.stringify({kind:'chat',subject:'',reply:'נמשיך מכאן.',alternative:''})},finish_reason:'stop'}]});
    };
    const context = 'כתבתי לך: מאפייה\nענית לי: הכיוון הוא קרואסון שקדים\nאפשר להמשיך מכאן?';
    await send(inbound, incoming('noa-web', first, '972500001111'));
    assert.match(requests.at(-1).at(-1).content,/פתיחה לעסק שלי/);
    assert.match(metaCalls().at(-1).body.text.body,/נמשיך/);
    await send(inbound, incoming('noa-web-draft', 'היי נועה, דיברנו באתר.\n' + context, '972500001112'));
    assert.equal(requests.at(-1).at(-1).content, context);
    await send(inbound, incoming('noa-web-hello', 'היי נועה, את כאן?', '972500001113'));
    assert.equal(requests.at(-1).at(-1).content, 'את כאן?');
    assert.equal(agentCalls().length, 0);
  } finally {
    globalThis.fetch = base;
    delete process.env.AI_GATEWAY_API_KEY;
  }
});

test('a click-to-WhatsApp referral selects Noa in an existing perfume conversation even if the suggested message is gone',async()=>{
  process.env.WA_MODE='live';
  const who='972500007777';
  await send(inbound,incoming('old-offer','היי, ראיתי את פרסומת הטונה. העסק שלי: נרות',who));
  await send(reply,output(['old-offer']));
  const event=incoming('new-ad','כמה עולה?',who);
  event.value.messages[0].referral={source_type:'ad',source_id:'123',headline:'פרסומת עם נועה ב־590 ₪'};
  await send(inbound,event);
  assert.match(metaCalls().at(-1).body.text.body,/^590 ₪/);
  assert.equal((await sql('SELECT noa_channel FROM wa_chats'))[0].noa_channel,'wa_ad');
  await send(inbound,incoming('pay-now','איך משלמים?',who));
  const link=metaCalls().at(-1).body.text.body;
  assert.match(link,/\/noa-order#w=/);
  assert.deepEqual((await sql('SELECT product,noa_channel FROM wa_checkout_links'))[0],{product:'noa_590',noa_channel:'wa_ad'});
  const perfume=incoming('back','כמה עולה?',who);
  perfume.value.messages[0].referral={source_type:'ad',source_id:'120253427719820391'};
  await send(inbound,perfume);
  assert.equal((await sql('SELECT noa_route_id FROM wa_chats'))[0].noa_route_id,null);
  assert.equal(agentCalls().at(-1).body.user_message_id,'back');
});

test('website experiment arm survives an explicitly tagged WhatsApp request and checkout',async()=>{
  process.env.WA_MODE='live';
  for (const [marker,channel,who] of [['א','site_ad_a','972500008001'],['ב','site_ad_b','972500008002']]) {
    const source='היי נועה, הגעתי מהמודעה דרך האתר ('+marker+'). העסק שלי: איך משלמים?';
    const res=await send(inbound,incoming('ab-'+marker,source,who));
    assert.equal(res.status,200);
    assert.match(metaCalls().at(-1).body.text.body,/\/noa-order#w=/);
    const [chat]=await sql('SELECT noa_channel FROM wa_chats WHERE contact_id=$1',[who]);
    const [link]=await sql('SELECT noa_channel FROM wa_checkout_links WHERE contact_id=$1',[who]);
    assert.equal(chat.noa_channel,channel);
    assert.equal(link.noa_channel,channel);
  }
});

test('without a source a price inquiry can explicitly select Noa',async()=>{
  process.env.WA_MODE='live';
  const who='972500007778';
  await send(inbound,incoming('ambiguous','כמה עולה?',who));
  assert.match(metaCalls().at(-1).body.text.body,/איזה סרטון ראית/);
  assert.equal(agentCalls().length,0);
  await send(inbound,incoming('selection','נועה',who));
  assert.match(metaCalls().at(-1).body.text.body,/590 ₪/);
  assert.ok((await sql('SELECT noa_route_id FROM wa_chats'))[0].noa_route_id);
});

test('a delivery probe remains separate from the customer history and counts',async()=>{
  process.env.WA_MODE='live';
  const result=await send(inbound,incoming('probe1','בדיקת מסירה לנועה — מה מחיר הסרטון?'));
  assert.equal(result.status,200);
  const rows=await sql("SELECT is_test,direction,status FROM wa_messages ORDER BY direction");
  assert.deepEqual(rows.map(r=>[r.is_test,r.direction,r.status]),[[true,'in','replied'],[true,'out','accepted']]);
  assert.match(metaCalls()[0].body.text.body,/590/);
  const chat=(await sql('SELECT is_test,noa_route_id,conversation_id FROM wa_chats'))[0];
  assert.equal(chat.is_test,false);assert.equal(chat.noa_route_id,null);assert.equal(chat.conversation_id,null);
});

