import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg, basic } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as manage } from '../api/admin/wa-customers.js';
import { ownerMark } from '../lib/noa-page.js';
import { wordsPlease, handsBack } from '../lib/whatsapp.js';
import { voiceMark, voiceNoteText } from '../lib/noa-voice.js';
import { approvedDraftCode, isPlainYes, isOptOut } from '../lib/noa-warm.js';

const site='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: וילה למסיבות רווקים';
// Short on purpose: the fake model repeats it every turn, and a longer sentence of hers would be sent back for a rewrite.
const answer='מוסך בחיפה. על מה שיתקשרו יותר?';
const a='972500008001', b='972500008002';
const recordingBytes=Buffer.from('OggS-voice-note');
let sent, calls, heard, lookups, downloads, original, seq, transcript, media, fetched;
beforeEach(async t => {
  await freshDb();
  for (const key of ['NOA_MODEL','NOA_DAILY_MODEL_CALLS','NOA_VOICE','NOA_VOICE_MODEL','NOA_VOICE_BACKUP_MODEL']) {
    const previous=process.env[key];
    delete process.env[key];
    t.after(()=>{ if (previous===undefined) delete process.env[key]; else process.env[key]=previous; });
  }
  Object.assign(process.env,{NOA_WARM_FLOW:'true',NOA_BRAIN:'page',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',WA_CONNECTION_ID:'connection-1',
    WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret'});
  sent=[];calls=[];heard=[];lookups=[];downloads=[];fetched=[];seq=0;original=globalThis.fetch;
  transcript=()=>Response.json({text:'  יש לי\n מוסך  בחיפה ',segments:[],language:'he',durationInSeconds:4.2,warnings:[]});
  media=()=>Response.json({url:'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1',mime_type:'audio/ogg; codecs=opus',file_size:recordingBytes.length,id:'aud-1'});
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(String(url));fetched.push(u.hostname+u.pathname);
    if (u.hostname==='ai-gateway.vercel.sh' && u.pathname==='/v4/ai/transcription-model') {
      heard.push({headers:opts.headers,body:JSON.parse(opts.body)});
      return transcript(opts.headers['ai-model-id']);
    }
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);
      if (payload.response_format.json_schema.name!=='noa_page_reply') return Response.json({choices:[{message:{content:JSON.stringify({issues:[],replacement:''})},finish_reason:'stop'}]});
      calls.push(payload);
      return Response.json({choices:[{message:{content:JSON.stringify({script:'',message:answer,business:'',call_to_action:'',owner_note:''})},finish_reason:'stop'}]});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      const payload=JSON.parse(opts.body);sent.push(payload);
      return Response.json({messages:[{id:'mock-out-'+sent.length}]});
    }
    if (u.hostname==='graph.facebook.com') { lookups.push({path:u.pathname,headers:opts.headers}); return media(); }
    if (u.hostname==='lookaside.fbsbx.com') { downloads.push({headers:opts.headers}); return new Response(recordingBytes,{headers:{'content-type':'audio/ogg'}}); }
    return original(url,opts);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET','WA_TESTER_PHONES']) delete process.env[key];
  await pg.close();
});
async function forward(fields,id='voice-in-'+(++seq),expect=200) {
  const t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},...fields(id,t)}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  const res=await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
  assert.equal(res.status,expect,JSON.stringify(res.data));
}
const say=(text,from=a)=>forward((key,t)=>({messages:[{id:key,from,type:'text',timestamp:t,text:{body:text}}]}));
const voice=(from=a,id,audio={id:'aud-1',voice:true,mime_type:'audio/ogg; codecs=opus'},expect=200)=>
  forward((key,t)=>({messages:[{id:key,from,type:'audio',timestamp:t,audio}]}),id,expect);
const other=(type,extra={},from=a)=>forward((key,t)=>({messages:[{id:key,from,type,timestamp:t,...extra}]}));
// What the owner typed to a customer from the phone, as WhatsApp reports it back.
const byHand=async(text,to=a)=>{
  const t=String(Math.floor(Date.now()/1000)), id='owner-'+(++seq);
  const raw=JSON.stringify({id,event:'smb_message_echoes',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    message_echoes:[{id,to,timestamp:t,type:'text',text:{body:text}}]}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  assert.equal((await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}})).status,200);
};
const backToNoa=contact=>call(manage,'POST','/api/admin/wa-customers',{headers:basic(),body:{contact_id:contact,action:'noa'}});
const lastIn=async(from=a)=>(await sql("SELECT body,status FROM wa_messages WHERE contact_id=$1 AND direction='in' ORDER BY created_at DESC, id DESC LIMIT 1",[from]))[0];

test('a voice note in a chat Noa is answering is transcribed and answered like a written message',async()=>{
  await say(site);
  const before={sent:sent.length,calls:calls.length};
  await voice();
  assert.equal(lookups.length,1);assert.equal(lookups[0].path,'/v25.0/aud-1');assert.equal(lookups[0].headers.authorization,'Bearer fake-meta');
  assert.equal(downloads.length,1);assert.equal(downloads[0].headers.authorization,'Bearer fake-meta');
  assert.equal(heard.length,1);
  assert.equal(heard[0].headers['ai-model-id'],'elevenlabs/scribe-v2');
  assert.equal(heard[0].headers['ai-gateway-protocol-version'],'0.0.1');
  assert.equal(heard[0].headers['ai-transcription-model-specification-version'],'4');
  assert.equal(heard[0].headers.authorization,'Bearer mock-only');
  assert.deepEqual(heard[0].body,{audio:recordingBytes.toString('base64'),mediaType:'audio/ogg'});
  const row=await lastIn();
  assert.equal(row.body,voiceMark+'יש לי מוסך בחיפה');
  assert.notEqual(row.status,'unsupported');
  // Noa's model read the words, and her answer went out: not a canned "write it please".
  assert.equal(calls.length,before.calls+1);
  assert.ok(JSON.stringify(calls.at(-1).messages).includes('[הודעה קולית] יש לי מוסך בחיפה'));
  assert.equal(sent.length,before.sent+1);
  assert.equal(sent.at(-1).text.body,answer);
});

test('the same voice note delivered twice is transcribed once',async()=>{
  await say(site);
  await voice(a,'same-note');
  const n=sent.length;
  await voice(a,'same-note');
  assert.equal(heard.length,1);assert.equal(sent.length,n);
  assert.equal((await lastIn()).body,voiceMark+'יש לי מוסך בחיפה');
});

test('a voice note that arrived while the chat was busy is answered when it is delivered again',async()=>{
  await say(site);
  // Noa is still answering an earlier message: the note is transcribed and stored, and the sender is asked to deliver it again.
  await sql("UPDATE wa_chats SET dispatch_token='held-by-another-request',dispatch_until=now()+interval '45 seconds' WHERE contact_id=$1",[a]);
  const before={sent:sent.length,calls:calls.length};
  await voice(a,'busy-note',undefined,503);
  assert.equal(heard.length,1);assert.equal(sent.length,before.sent);
  assert.deepEqual(await lastIn(),{body:voiceMark+'יש לי מוסך בחיפה',status:'received'});
  await sql("UPDATE wa_chats SET dispatch_token=NULL,dispatch_until=NULL WHERE contact_id=$1",[a]);
  await voice(a,'busy-note');
  assert.equal(heard.length,1);
  assert.equal(calls.length,before.calls+1);assert.equal(sent.length,before.sent+1);
  assert.equal(sent.at(-1).text.body,answer);
});

test('an opening line the customer tapped in the ad is read as words, not as a picture',async()=>{
  const opener='היי נועה, ראיתי את הסרטון מהסטודיו. העסק שלי:';
  await other('button',{button:{text:opener,payload:'x'}},b);
  assert.equal((await lastIn(b)).body,opener);
  assert.equal(sent.at(-1).text.body,answer);
  const c='972500008003';
  await other('interactive',{interactive:{type:'button_reply',button_reply:{id:'1',title:opener}}},c);
  assert.equal((await lastIn(c)).body,opener);
  assert.equal(sent.at(-1).text.body,answer);
  assert.ok(!sent.some(s=>Object.values(wordsPlease).flat().includes(s.text.body)));
});

test('a message from one of Noa\'s ads that arrives without its words is answered as the ad\'s opening line',async()=>{
  await say(site);
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','native-wa','wa_ad',now()-interval '1 hour',now()+interval '2 days',60,'ACTIVE',now())`);
  await sql(`INSERT INTO noa_campaign_ads(environment,campaign,ad,arm) VALUES ('test','native-wa','120099990001','wa_ad_a')`);
  const referral={source_type:'ad',source_id:'120099990001'};
  const first={calls:calls.length,sent:sent.length};
  await other('unsupported',{errors:[{code:131051}],referral},b);
  assert.equal((await lastIn(b)).body,'היי נועה, ראיתי את הסרטון מהסטודיו. העסק שלי:');
  assert.equal(calls.length,first.calls+1);assert.equal(sent.length,first.sent+1);assert.equal(sent.at(-1).text.body,answer);
  const [chat]=await sql('SELECT noa_channel FROM wa_chats WHERE contact_id=$1',[b]);
  assert.equal(chat.noa_channel,'wa_ad_a');
  // Without one of Noa's ads behind it, or when it is a picture (here one that cannot be read), nothing is assumed.
  const c='972500008004', n=calls.length;
  await other('unsupported',{errors:[{code:131051}]},c);
  assert.equal((await lastIn(c)).body,null);assert.equal(sent.at(-1).text.body,wordsPlease.other[0]);
  const d='972500008005';
  await other('image',{image:{id:'img-9'},referral},d);
  assert.equal((await lastIn(d)).body,null);assert.equal(sent.at(-1).text.body,wordsPlease.image[0]);
  assert.equal(calls.length,n);
});

test('a new customer\'s first message that Meta withholds is answered by Noa as an ad opening, not with a request for words',async()=>{
  const general='היי, ראיתי את הסרטון של נועה. העסק שלי:';
  const c='972500008006', first={calls:calls.length,sent:sent.length};
  // What arrives is the notice only: no words, and nothing about the ad the customer came from.
  await other('unsupported',{errors:[{code:131060}],unsupported:{type:'unknown'}},c);
  assert.deepEqual(await lastIn(c),{body:general,status:'replied'});
  assert.equal(calls.length,first.calls+1);assert.equal(sent.length,first.sent+1);assert.equal(sent.at(-1).text.body,answer);
  assert.ok(!JSON.stringify(calls.at(-1).messages).includes(general));
  let [chat]=await sql('SELECT noa_channel,noa_route_id FROM wa_chats WHERE contact_id=$1',[c]);
  assert.equal(chat.noa_channel,'wa_ad');assert.ok(chat.noa_route_id);
  // The same notice later in the chat is not a first message: Noa asks for words, as before.
  await other('unsupported',{errors:[{code:131060}]},c);
  assert.equal((await lastIn(c)).body,null);assert.equal(sent.at(-1).text.body,wordsPlease.other[0]);
  // A new customer whose first message could not be read for another reason is asked for words,
  // and when the words come it is Noa who answers them.
  const d='972500008007';
  await other('unsupported',{errors:[{code:131051}]},d);
  assert.equal(sent.at(-1).text.body,wordsPlease.other[0]);
  const n=calls.length;
  await say('מה זה בדיוק?',d);
  assert.equal(calls.length,n+1);assert.equal(sent.at(-1).text.body,answer);
  assert.ok(JSON.stringify(calls.at(-1).messages).includes('מה זה בדיוק?'));
  [chat]=await sql('SELECT noa_channel,noa_route_id FROM wa_chats WHERE contact_id=$1',[d]);
  assert.equal(chat.noa_channel,'wa_ad');assert.ok(chat.noa_route_id);
  // A recording sent instead of the words is heard by Noa too.
  const e='972500008008';
  await other('unsupported',{errors:[{code:131051}]},e);
  const heardBefore=heard.length, m=calls.length;
  await voice(e);
  assert.equal(heard.length,heardBefore+1);assert.equal(calls.length,m+1);assert.equal(sent.at(-1).text.body,answer);
});

test('nothing is assumed about a first message when the business already answered by hand, or when it is switched off',async()=>{
  // The owner wrote to this customer from the phone: the chat is theirs, and Noa stays out of it.
  const c='972500008009';
  await other('unsupported',{errors:[{code:131051}]},c);
  await byHand('היי',c);
  const n=calls.length;
  await say('מה זה בדיוק?',c);
  assert.equal(calls.length,n);assert.equal((await lastIn(c)).status,'ignored');
  process.env.NOA_ASSUME_AD_ENTRY='off';
  try {
    const d='972500008010', sentBefore=sent.length;
    await other('unsupported',{errors:[{code:131060}]},d);
    assert.equal((await lastIn(d)).body,null);assert.equal(sent.length,sentBefore+1);assert.equal(sent.at(-1).text.body,wordsPlease.other[0]);
    assert.equal(calls.length,n);
  } finally { delete process.env.NOA_ASSUME_AD_ENTRY; }
});

test('a chat the owner answered by hand goes back to Noa, who reads what was written meanwhile and answers what is waiting',async()=>{
  await say(site);
  await byHand('כאן הסטודיו. נדבר ביום ראשון בעשר.');
  const before={sent:sent.length,calls:calls.length};
  // Her answers are held while the owner has the chat: the customer's next message waits.
  await say('מעולה. ומה לגבי המחיר?');
  assert.equal((await lastIn()).status,'ignored');assert.equal(sent.length,before.sent);assert.equal(calls.length,before.calls);
  const r=await backToNoa(a);
  assert.equal(r.status,200);assert.deepEqual(r.data.noa,{waiting:true,answered:true,wrote:false});
  assert.equal(calls.length,before.calls+1);assert.equal(sent.length,before.sent+1);assert.equal(sent.at(-1).text.body,answer);
  // She was shown the owner's words, marked as his, and the customer's waiting message, and told how to continue.
  const read=JSON.stringify(calls.at(-1).messages);
  assert.ok(read.includes(ownerMark+'כאן הסטודיו. נדבר ביום ראשון בעשר.'));
  assert.ok(read.includes('מעולה. ומה לגבי המחיר?'));
  assert.ok(calls.at(-1).messages.some(m=>m.role==='system' && m.content.includes('כתב ללקוח ידנית')));
  assert.equal((await lastIn()).status,'replied');
  const [chat]=await sql('SELECT paused_until,handoff_at,noa_route_id FROM wa_chats WHERE contact_id=$1',[a]);
  assert.equal(chat.paused_until,null);assert.equal(chat.handoff_at,null);assert.ok(chat.noa_route_id);
  assert.equal((await sql("SELECT count(*)::int n FROM admin_audit WHERE action='wa_noa'"))[0].n,1);
  // From here the chat is an ordinary one of hers, and the owner's words stay in what she reads.
  await say('אז מתי מתחילים?');
  assert.equal(calls.length,before.calls+2);assert.ok(JSON.stringify(calls.at(-1).messages).includes(ownerMark));
  // A chat she was never shown the owner's hand in gets no such note.
  await say(site,b);
  assert.ok(!calls.at(-1).messages.some(m=>m.role==='system' && m.content.includes('כתב ללקוח ידנית')));
});

test('after a hand-back Noa writes first when the owner wrote last, and a chat is hers even if it never was',async()=>{
  await say(site);
  await byHand('שלחתי לך דוגמה במייל.');
  let before={sent:sent.length,calls:calls.length};
  let r=await backToNoa(a);
  // Nothing of the customer's is waiting: she continues the chat herself, at once.
  assert.deepEqual(r.data.noa,{waiting:false,answered:false,wrote:true});
  assert.equal(calls.length,before.calls+1);assert.equal(sent.length,before.sent+1);assert.equal(sent.at(-1).text.body,answer);
  const asked=calls.at(-1).messages;
  assert.equal(asked.at(-1).role,'user');assert.equal(asked.at(-1).content,'(הסטודיו החזיר אלייך את השיחה)');
  assert.ok(JSON.stringify(asked).includes(ownerMark+'שלחתי לך דוגמה במייל.'));
  const status=asked.filter(m=>m.role==='system').map(m=>m.content).join('\n');
  assert.ok(status.includes('החזיר אלייך את השיחה ברגע זה'));assert.ok(status.includes('נועה כאן'));
  assert.equal((await sql("SELECT noa_sales_review->>'kind' AS kind FROM wa_messages WHERE direction='out' ORDER BY created_at DESC LIMIT 1"))[0].kind,'return');
  // A customer whose first message could not be read, and whom the owner then answered himself.
  const c='972500008011';
  await other('unsupported',{errors:[{code:131051}]},c);
  await byHand('היי, עכשיו נפתח. באיזה אזור אתה עובד?',c);
  await say('חיפה והקריות, בעיקר אמבטיות',c);
  assert.equal((await lastIn(c)).status,'ignored');
  before={sent:sent.length,calls:calls.length};
  r=await backToNoa(c);
  assert.deepEqual(r.data.noa,{waiting:true,answered:true,wrote:false});
  assert.equal(calls.length,before.calls+1);assert.equal(sent.at(-1).text.body,answer);
  const read=JSON.stringify(calls.at(-1).messages);
  assert.ok(read.includes(ownerMark+'היי, עכשיו נפתח. באיזה אזור אתה עובד?'));assert.ok(read.includes('חיפה והקריות, בעיקר אמבטיות'));
  const [chat]=await sql('SELECT noa_route_id,noa_channel FROM wa_chats WHERE contact_id=$1',[c]);
  assert.ok(chat.noa_route_id);assert.equal(chat.noa_channel,'wa_direct');
  // His next message is answered by Noa, not by the older studio chat.
  await say('כמה זה עולה?',c);
  assert.equal(calls.length,before.calls+2);assert.equal(sent.at(-1).text.body,answer);
  // Outside WhatsApp's day nothing can be sent, and nothing is.
  const d='972500008012';
  await say(site,d);await byHand('נדבר מחר.',d);
  await sql("UPDATE wa_chats SET last_inbound_at=now()-interval '25 hours' WHERE contact_id=$1",[d]);
  before={sent:sent.length,calls:calls.length};
  r=await backToNoa(d);
  assert.deepEqual(r.data.noa,{waiting:false,answered:false,wrote:false});assert.equal(sent.length,before.sent);
  // Only the owner can hand a chat back.
  assert.equal((await call(manage,'POST','/api/admin/wa-customers',{body:{contact_id:c,action:'noa'}})).status,401);
});

test('a full stop from the owner in the chat gives it back to Noa at once, and his words are filed with the right chat',async()=>{
  // A chat filed under WhatsApp's own id for the customer, as live chats are; the owner's words arrive by phone number.
  const phone='972500008020', id='IL.8020';
  const from=(text,p=phone,u=id)=>forward((key,t)=>({messages:[{id:key,from:p,from_user_id:u,type:'text',timestamp:t,text:{body:text}}]}));
  await from(site);
  await byHand('רגע, אני בודק לך משהו.',phone);
  assert.deepEqual(await sql("SELECT contact_id FROM wa_messages WHERE direction='owner'"),[{contact_id:id}]);
  assert.equal((await sql('SELECT count(*)::int n FROM wa_chats WHERE contact_id=$1',[phone]))[0].n,0);
  let before={sent:sent.length,calls:calls.length};
  await from('ומה המחיר בסוף?');
  assert.equal(sent.length,before.sent);assert.equal(calls.length,before.calls);
  // The full stop is all it takes: she answers what was waiting, having read what he wrote. The stop itself she never sees.
  await byHand('.',phone);
  assert.equal(calls.length,before.calls+1);assert.equal(sent.length,before.sent+1);assert.equal(sent.at(-1).text.body,answer);
  let read=JSON.stringify(calls.at(-1).messages);
  assert.ok(read.includes(ownerMark+'רגע, אני בודק לך משהו.'));assert.ok(read.includes('ומה המחיר בסוף?'));
  assert.ok(!read.includes(ownerMark+'.'));
  assert.equal((await sql('SELECT paused_until FROM wa_chats WHERE contact_id=$1',[id]))[0].paused_until,null);
  // Any other message of his still takes the chat for a day.
  await byHand('תודה, נדבר על זה.',phone);
  assert.ok((await sql('SELECT paused_until FROM wa_chats WHERE contact_id=$1',[id]))[0].paused_until);
  // He wrote last and sends the stop: she does not wait for the customer, she writes.
  before={sent:sent.length,calls:calls.length};
  await byHand(' . ',phone);
  assert.equal(calls.length,before.calls+1);assert.equal(sent.length,before.sent+1);
  assert.equal(calls.at(-1).messages.at(-1).content,'(הסטודיו החזיר אלייך את השיחה)');
  read=JSON.stringify(calls.at(-1).messages);
  assert.ok(read.includes(ownerMark+'תודה, נדבר על זה.'));assert.ok(!read.includes(ownerMark+'.'));
  assert.equal((await sql('SELECT paused_until FROM wa_chats WHERE contact_id=$1',[id]))[0].paused_until,null);
  assert.equal(handsBack('.'),true);assert.equal(handsBack(' .\n'),true);
  assert.equal(handsBack('..'),false);assert.equal(handsBack('טוב.'),false);assert.equal(handsBack(''),false);assert.equal(handsBack(null),false);
  // What he wrote before this change is filed under the phone number. She reads that as well.
  const oldPhone='972500008021', oldId='IL.8021';
  await from(site,oldPhone,oldId);
  await sql("INSERT INTO wa_chats(environment,contact_id,phone,paused_until) VALUES ('test',$1,$1,now()+interval '1 day')",[oldPhone]);
  await sql("INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,is_test) VALUES ('test','old-owner',$1,'owner','היי, כאן הסטודיו.',now(),'recorded',false)",[oldPhone]);
  await sql("UPDATE wa_chats SET paused_until=now()+interval '1 day' WHERE contact_id=$1",[oldId]);
  await from('אז מה עכשיו?',oldPhone,oldId);
  const r=await backToNoa(oldId);
  assert.deepEqual(r.data.noa,{waiting:true,answered:true,wrote:false});
  assert.ok(JSON.stringify(calls.at(-1).messages).includes(ownerMark+'היי, כאן הסטודיו.'));
});

test('a chat nobody has claimed is answered by Noa, and the older studio chat keeps only what is its own',async()=>{
  // The customer hit a key before sending the line her page wrote for her: it is still that line, from that source.
  const c='972500008030', first={calls:calls.length,sent:sent.length};
  await say('פהיי נועה, הגעתי מהמודעה דרך האתר. העסק שלי:',c);
  assert.equal(calls.length,first.calls+1);assert.equal(sent.length,first.sent+1);assert.equal(sent.at(-1).text.body,answer);
  assert.equal((await sql('SELECT noa_channel FROM wa_chats WHERE contact_id=$1',[c]))[0].noa_channel,'site_ad');
  // No opening line at all, and no ad behind the message.
  const d='972500008031';
  await say('שלום, יש לי מספרה בחיפה ואני רוצה סרטון',d);
  assert.equal(calls.length,first.calls+2);assert.equal(sent.at(-1).text.body,answer);
  assert.ok(JSON.stringify(calls.at(-1).messages).includes('יש לי מספרה בחיפה'));
  let [chat]=await sql('SELECT noa_channel,noa_route_id FROM wa_chats WHERE contact_id=$1',[d]);
  assert.equal(chat.noa_channel,'wa_direct');assert.ok(chat.noa_route_id);
  // A bare price question is hers too: there is one price to give.
  const e='972500008032';
  await say('כמה עולה?',e);
  assert.equal(calls.length,first.calls+3);assert.equal(sent.at(-1).text.body,answer);
  // A new customer's first recording is heard.
  const f='972500008033', heardBefore=heard.length;
  await voice(f);
  assert.equal(heard.length,heardBefore+1);assert.equal(calls.length,first.calls+4);
  // The older studio chat keeps a conversation it is in the middle of, a customer with an order of its product,
  // and whoever asks for that product by name.
  const n=calls.length;
  const g='972500008034';
  await sql(`INSERT INTO wa_chats(environment,contact_id,phone,last_inbound_at,conversation_id,conversation_started_at)
    VALUES ('test',$1,$1,now(),'older-studio-conversation',now())`,[g]);
  await say('יש חדש?',g);
  const h='972500008035';
  await say('הבושם',h);
  assert.equal(calls.length,n);
  for (const contact of [g,h]) assert.equal((await sql('SELECT noa_route_id FROM wa_chats WHERE contact_id=$1',[contact]))[0].noa_route_id,null);
  // An ad that cannot be told apart still gets the question.
  const i='972500008036';
  await forward((key,t)=>({messages:[{id:key,from:i,type:'text',timestamp:t,text:{body:'שלום'},referral:{source_type:'ad',source_id:'999000111222'}}]}));
  assert.match(sent.at(-1).text.body,/איזה סרטון ראית/u);assert.equal(calls.length,n);
  // Switched back, an unclaimed chat is the older studio's again.
  process.env.NOA_NEW_CHATS='studio';
  try {
    const j='972500008037';
    await say('שלום, יש לי מוסך',j);
    assert.equal(calls.length,n);
    assert.equal((await sql('SELECT noa_route_id FROM wa_chats WHERE contact_id=$1',[j]))[0].noa_route_id,null);
  } finally { delete process.env.NOA_NEW_CHATS; }
});

test('words that were only spoken never approve, and a spoken stop is honoured',async()=>{
  assert.equal(isPlainYes(voiceMark+'כן'),false);
  assert.equal(isPlainYes(voiceMark+'מאשר'),false);
  assert.equal(approvedDraftCode(voiceMark+'מאשר את התסריט ABCDEF1234'),null);
  assert.equal(isOptOut(voiceMark+'הסר'),false);
  await say(site);
  transcript=()=>Response.json({text:'הסר אותי',durationInSeconds:1});
  const before=sent.length;
  await voice();
  const [chat]=await sql('SELECT opted_out_at FROM wa_chats WHERE contact_id=$1',[a]);
  assert.ok(chat.opted_out_at);
  assert.equal((await lastIn()).status,'held');
  assert.equal(sent.length,before);
});

test('when the first model cannot read the recording the second one is asked',async()=>{
  await say(site);
  transcript=model=>model==='elevenlabs/scribe-v2' ? Response.json({error:'unsupported'},{status:400}) : Response.json({text:'מספרה בעכו'});
  await voice();
  assert.deepEqual(heard.map(h=>h.headers['ai-model-id']),['elevenlabs/scribe-v2','google/gemini-3.5-transcribe']);
  assert.equal((await lastIn()).body,voiceMark+'מספרה בעכו');
});

test('a recording that cannot be read is answered once, then once in other words, then left to the owner',async()=>{
  await say(site);
  transcript=()=>Response.json({error:'down'},{status:500});
  let n=sent.length;
  await voice();assert.equal(sent.length,n+1);assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
  assert.equal((await lastIn()).body,null);
  await voice();assert.equal(sent.length,n+2);assert.equal(sent.at(-1).text.body,wordsPlease.audio[1]);
  await voice();assert.equal(sent.length,n+2);
  // Once the customer writes, the count starts again.
  await say('יש לי מוסך');n=sent.length;
  await voice();assert.equal(sent.length,n+1);assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
  // An empty transcript is a failure too, never an empty message to Noa.
  await say('ועוד משהו');n=sent.length;
  transcript=()=>Response.json({text:'  '});
  await voice();assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
});

test('a recording that is too long is never downloaded, and one from a foreign address is never fetched',async()=>{
  await say(site);
  media=()=>Response.json({url:'https://lookaside.fbsbx.com/x',mime_type:'audio/ogg',file_size:3*1024*1024});
  await voice();
  assert.equal(downloads.length,0);assert.equal(heard.length,0);
  assert.equal(sent.at(-1).text.body,wordsPlease.long[0]);
  await say('רגע');
  media=()=>Response.json({url:'https://example.com/recording.ogg',mime_type:'audio/ogg',file_size:10});
  await voice();
  assert.ok(!fetched.some(f=>f.startsWith('example.com')));
  assert.equal(heard.length,0);
  assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
  await say('שוב');
  media=()=>Response.json({error:{code:100}},{status:400});
  await voice();
  assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
});

test('voice notes are not transcribed in a chat of the older studio, and can be switched off',async()=>{
  await say(site);
  await sql(`INSERT INTO wa_chats(environment,contact_id,phone,last_inbound_at,conversation_id,conversation_started_at)
    VALUES ('test',$1,$1,now(),'older-studio-conversation',now())`,[b]);
  await voice(b);
  assert.equal(lookups.length,0);assert.equal(heard.length,0);
  assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
  process.env.NOA_VOICE='off';
  await voice();
  assert.equal(heard.length,0);
  assert.equal(sent.at(-1).text.body,wordsPlease.audio[0]);
});

test('a picture that cannot be read and other kinds each get an honest reply, and a reaction gets none',async()=>{
  await say(site);
  let n=sent.length;
  await other('image',{image:{id:'img-1'}});assert.equal(sent.at(-1).text.body,wordsPlease.image[0]);
  await other('image',{image:{id:'img-2'}});assert.equal(sent.at(-1).text.body,wordsPlease.image[1]);
  await other('image',{image:{id:'img-3'}});assert.equal(sent.length,n+2);
  await say('הנה במילים');n=sent.length;
  await other('unsupported',{errors:[{code:131051}]});assert.equal(sent.at(-1).text.body,wordsPlease.other[0]);
  assert.ok(!/תמונות|סרטונים/u.test(sent.at(-1).text.body));
  await say('טוב');n=sent.length;
  const alerts=async()=>Number((await sql("SELECT count(*)::int AS n FROM support_requests"))[0].n);
  const alertsBefore=await alerts();
  await other('reaction',{reaction:{message_id:'x',emoji:'👍'}});
  assert.equal(sent.length,n);assert.equal(await alerts(),alertsBefore);
  await other('request_welcome');
  assert.equal(sent.length,n);assert.equal(await alerts(),alertsBefore);
});

test('without a way to reach the gateway or Meta a voice note is reported as unread, never thrown',async()=>{
  const key=process.env.AI_GATEWAY_API_KEY;delete process.env.AI_GATEWAY_API_KEY;
  try { assert.deepEqual(await voiceNoteText({id:'aud-1'},''),{error:'not_configured'}); }
  finally { process.env.AI_GATEWAY_API_KEY=key; }
  assert.deepEqual(await voiceNoteText({},'fake-meta'),{error:'no_media_id'});
  assert.deepEqual(await voiceNoteText({id:'../me'},'fake-meta'),{error:'no_media_id'});
});
