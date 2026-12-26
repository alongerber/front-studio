import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { scriptOpen, scriptClose, scriptEnd } from '../lib/noa-warm.js';
import { whatsappBubbles, whatsappPlan } from '../lib/noa-delay.js';
import { funnelNumbers } from '../lib/noa-daily.js';

const opening='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן';
const a='972500008401';
const script=['חם לך?','זה לא אני. זה המזגן שלך.','ביולי כולם נזכרים בו ביחד: מזיעים, לחוצים, מתחננים שמישהו יטפל בהם כבר.',
  'אני מכירה שניים שעושים את זה גם בחורף. לאט. יסודי. כשאף אחד עוד לא עומד בתור.',
  'האחים כהן. לוקחים את המזגן שלך ביד, ולא עוזבים עד שהוא שוב מקרר כמו בפעם הראשונה.',
  'מוסך האחים כהן. מיזוג לרכב.','תבוא כשקר. תגמור את הקיץ יבש.'].join('\n');
const page=(fields={})=>({script:'',message:'',business:'',call_to_action:'',owner_note:'',...fields});
const tail='ככה אני אומרת את זה למצלמה. עמד בציפיות? כתוב לי ״מאשר״ והקישור אצלך.';
const scripted=()=>page({script,message:tail,business:'מיזוג לרכב',call_to_action:'תבוא כשקר. תגמור את הקיץ יבש.'});
let graph, pageCalls, model, original, seq, refuse, during;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env,{NOA_WARM_FLOW:'true',NOA_BRAIN:'page',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1',WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret',
    NOA_PACING:'on',NOA_PACING_SCALE:'0'});
  graph=[];pageCalls=[];seq=0;refuse=null;during=null;original=globalThis.fetch;
  model=()=>page({message:'מוסך האחים כהן, קיבלתי.'});
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(String(url));
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);
      if (payload.response_format?.json_schema?.name!=='noa_page_reply')
        return Response.json({choices:[{message:{content:JSON.stringify({issues:[],replacement:''})},finish_reason:'stop'}]});
      pageCalls.push(payload);
      if (during) { const run=during; during=null; await run(); }
      return Response.json({choices:[{message:{content:JSON.stringify(model(payload))},finish_reason:'stop'}],usage:{prompt_tokens:1}});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      const body=JSON.parse(opts.body);
      graph.push(body);
      if (refuse?.(body)) return Response.json({error:{message:'no'}},{status:400});
      return Response.json(body.status==='read' ? {success:true} : {messages:[{id:'mock-out-'+graph.length}]});
    }
    if (u.hostname==='hook.make.test') return Response.json({ok:true});
    throw new Error('unexpected request to '+u.hostname);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET','NOA_PACING_SCALE']) delete process.env[key];
  process.env.NOA_PACING='off';
  await pg.close();
});
async function deliver(text,from=a,id='pace-in-'+(++seq)) {
  const t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    messages:[{id,from,type:'text',timestamp:t,text:{body:text}}]}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  return call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
}
async function say(text,from=a,id) {
  const res=await deliver(text,from,id);
  assert.equal(res.status,200,JSON.stringify(res.data));
}
const texts=()=>graph.filter(body=>body.type==='text').map(body=>body.text.body);
const out=()=>sql("SELECT body,status,error,noa_draft_code FROM wa_messages WHERE contact_id=$1 AND direction='out' ORDER BY created_at,id",[a]);

test('her turn starts with blue ticks and typing, and a reply she broke in two arrives as two messages',async()=>{
  model=()=>page({message:'אהה, מוסך.\n\nנראה לי שבאים אליך כשהמזגן כבר מת. איך לכתוב לך: חצוף כמו בפרסומת, או נקי?'});
  await say(opening,a,'wamid.first');
  // The customer's message is marked as read, with "typing…", before anything is sent.
  assert.deepEqual(graph[0],{messaging_product:'whatsapp',status:'read',message_id:'wamid.first',typing_indicator:{type:'text'}});
  assert.deepEqual(texts(),['אהה, מוסך.','נראה לי שבאים אליך כשהמזגן כבר מת. איך לכתוב לך: חצוף כמו בפרסומת, או נקי?']);
  // One message in the record, as she wrote it.
  const rows=await out();
  assert.equal(rows.length,1);
  assert.equal(rows[0].status,'accepted');
  assert.match(rows[0].body,/^אהה, מוסך\.\n\nנראה לי/u);
});

test('a script arrives as a message of its own, what she says about it follows, and a yes still approves it',async()=>{
  await say(opening);
  model=scripted;
  await say('חצוף');
  const sent=texts().slice(-2);
  assert.ok(sent[0].startsWith(scriptOpen) && sent[0].endsWith(scriptClose) && !sent[0].includes(scriptEnd),sent[0]);
  assert.equal(sent[1],tail);
  const rows=await out();
  assert.equal(rows.length,2);
  assert.ok(rows[1].noa_draft_code && rows[1].body.includes(scriptEnd) && rows[1].body.endsWith(tail));
  // What the system writes goes out whole: the price and the link in one message.
  const before=texts().length;
  await say('כן');
  assert.equal(texts().length,before+1);
  assert.match(texts().at(-1),/590[\s\S]+\/noa-order#w=/u);
  assert.equal((await funnelNumbers()).channels[0].scripts_day,1);
});

test('when the customer writes again while she is still writing, one answer covers both messages',async()=>{
  await say(opening);
  const sentBefore=texts().length, callsBefore=pageCalls.length;
  // The second message lands while the first is being answered: its own delivery finds the chat busy.
  let busy;
  during=async()=>{ busy=await deliver('תודה',a,'wamid.second'); };
  model=payload=>pageCalls.length===callsBefore+1 ? page({message:'סבבה, בלי לחץ. כשיתאים לך, כתוב לי.'})
    : (assert.match(payload.messages.at(-1).content,/לא כרגע\nתודה/u), page({message:'בשמחה. אני כאן כשתרצה.'}));
  await say('לא כרגע',a,'wamid.first');
  assert.equal(busy.status,503);
  assert.deepEqual(texts().slice(sentBefore),['בשמחה. אני כאן כשתרצה.']);
  const rows=await out();
  assert.deepEqual(rows.slice(-2).map(row=>[row.status,row.error]),[['held','superseded'],['accepted',null]]);
  const incoming=await sql("SELECT id,status FROM wa_messages WHERE contact_id=$1 AND direction='in' ORDER BY created_at,id",[a]);
  assert.deepEqual(incoming.slice(-2).map(row=>row.status),['replied','replied']);
  // The delivery that found the chat busy is tried again by WhatsApp and has nothing left to do.
  const again=await deliver('תודה',a,'wamid.second');
  assert.equal(again.status,200);
  assert.equal(texts().length,sentBefore+1);
});

test('a second part that fails is reported, and a failed typing mark changes nothing',async()=>{
  await say(opening);
  model=scripted;
  refuse=body=>body.status==='read' || body.text?.body===tail;
  await say('חצוף');
  const rows=await out();
  assert.deepEqual([rows.at(-1).status,rows.at(-1).error],['accepted','part_not_sent']);
  assert.ok(texts().at(-2).startsWith(scriptOpen));
  const alerts=await sql("SELECT message FROM support_requests ORDER BY created_at DESC LIMIT 1");
  assert.match(alerts[0].message,/חלק מתשובת הסוכנת לא נשלח/u);
});

test('the plan: a short line soon, a script after a writer\'s pause, and never more than two messages',()=>{
  const fixed=()=>0.5;
  assert.deepEqual(whatsappBubbles('א\n\nב\n\nג','\u2063',{split:true}).map(b=>b.text),['א','ב\n\nג']);
  assert.deepEqual(whatsappBubbles('590 ₪.\n\nhttps://example.test','\u2063').map(b=>b.text),['590 ₪.\n\nhttps://example.test']);
  delete process.env.NOA_PACING_SCALE;
  const chat=whatsappPlan('סבבה, מה שם העסק?','\u2063',{waited:1500,rand:fixed});
  assert.ok(chat[0].waitMs>=900 && chat[0].waitMs<=3000,String(chat[0].waitMs));
  const plan=whatsappPlan(scriptOpen+'\n\n*שורה*\n\n'+scriptClose+'\n\n\u2063'+tail,'\u2063',{waited:8000,rand:fixed});
  assert.deepEqual(plan.map(b=>!!b.script),[true,false]);
  assert.equal(plan[0].waitMs,11000);
  assert.equal(plan[1].waitMs,3250);
  // A slow answer is not kept waiting on top of the time it already took.
  assert.equal(whatsappPlan('סבבה','\u2063',{waited:20000,rand:fixed})[0].waitMs,900);
  process.env.NOA_PACING_SCALE='0';
});
