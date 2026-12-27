// The groom roast on the real WhatsApp route: its own opening line, its own page, approval only once she asked for it,
// and a payment link that takes no launch place from the businesses.
import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as redeem } from '../api/whatsapp/checkout.js';
import { roastOpening, roastStuckText } from '../lib/noa-roast-text.js';
import { noaEntry, referralOffer } from '../lib/noa-channel.js';
import { noaLaunchPlacesLeft } from '../lib/noa-checkout.js';
import { cfg } from '../lib/config.js';

const a='972500009101';
const taste=['עומרי. סיפרו לי שאיתך זה תמיד נגמר על השולחן.','אתה ישן. ליד העוגה. ביום ההולדת שלך.','אנשים עוצמים עיניים כדי להביע משאלה. אתה עצמת ונשארת שם.',
  'והם אומרים שכשאתה מבטיח שאתה כבר בא, אתה עוד במקלחת.','ויש אישה אחת שיודעת את כל זה, ועדיין מוכנה לחכות לך בחופה.'].join('\n');
const page=(fields={})=>({script:'',screen:[],message:'',name:'',business:'',call_to_action:'',owner_note:'',lookup:'',...fields});
const req=(handler,path,body)=>call(handler,'POST',path,{body});
let sent, pageCalls, legacyCalls, model, original, seq;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env,{NOA_WARM_FLOW:'true',NOA_BRAIN:'page',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1',WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret'});
  sent=[];pageCalls=[];legacyCalls=[];seq=0;original=globalThis.fetch;
  model=()=>page({message:'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'});
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(String(url));
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);
      if (payload.response_format.json_schema.name!=='noa_page_reply') {
        legacyCalls.push(payload);
        return Response.json({choices:[{message:{content:JSON.stringify({issues:[],replacement:''})},finish_reason:'stop'}]});
      }
      pageCalls.push(payload);
      const answer=model(payload);
      if (answer instanceof Response) return answer;
      return Response.json({choices:[{message:{content:JSON.stringify(answer)},finish_reason:'stop'}],usage:{prompt_tokens:1}});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      sent.push(JSON.parse(opts.body));
      return Response.json({messages:[{id:'mock-out-'+sent.length}]});
    }
    return original(url,opts);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET','NOA_PAGE_MODEL']) delete process.env[key];
  await pg.close();
});
async function say(text,from=a) {
  const id='page-in-'+(++seq), t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    messages:[{id,from,type:'text',timestamp:t,text:{body:text}}]}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  const res=await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
  assert.equal(res.status,200,JSON.stringify(res.data));
  return sent.at(-1)?.text.body;
}

const start=()=>say(roastOpening+' עומרי');

test('the roast opening line gets the roast page, and the payment link only after she asked for the approval',async()=>{
  model=()=>page({message:'עומרי, רשמתי. מה הסיפור שהוא מתפלל שלא יעלה?'});
  await start();
  assert.match(pageCalls[0].messages[0].content,/החתן/u);
  // The line is read whole, so she knows who writes and what the groom is called.
  assert.equal(pageCalls[0].messages.at(-1).content,roastOpening+' עומרי');
  assert.equal((await sql('SELECT noa_channel FROM wa_chats'))[0].noa_channel,'wa_roast');

  model=()=>page({script:taste,message:'עכשיו תדמיין את זה על המסך. מתי המסיבה?',business:'עומרי'});
  assert.match(await say('נרדם ביום ההולדת שלו ליד העוגה'),/מתי המסיבה\?$/u);
  // An approval before she asked for it is an ordinary message: the party may be too close.
  model=()=>page({message:'קודם בודקים שמספיקים לתאריך.'});
  assert.doesNotMatch(await say('מאשר'),/https?:/u);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n,0);

  model=()=>page({message:'יש זמן. 590 ₪ לכל החבורה. הצחיק? כתוב לי ״מאשר״ והקישור אצלך.'});
  await say('ב־12 לפברואר');
  const before=await noaLaunchPlacesLeft(), approved=await say('מאשר');
  assert.match(approved,/^590 ₪ לכל החבורה\.\n\S+\/noa-order#w=[^\s&]+&offer=roast\nהרוסט המלא נבנה על הטעימה שאישרת\.$/u);
  assert.doesNotMatch(approved,/עסק|990/u);
  assert.equal(await noaLaunchPlacesLeft(),before);
  assert.equal(before,cfg.noa.launchBusinessLimit);

  const token=approved.match(/#w=([^\s&]+)/u)[1];
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  assert.equal(opened.order.offer,'roast');
  assert.equal(opened.order.brief.approved_script,taste);
  assert.equal(Number(opened.order.amount),590);
  assert.equal(legacyCalls.length,0);
});

test('the business conversation is unchanged, and its order says nothing of a roast',async()=>{
  model=()=>page({message:'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'});
  await say('היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן');
  assert.doesNotMatch(pageCalls[0].messages[0].content,/מסיבת הרווקים/u);
  assert.equal((await sql('SELECT noa_channel FROM wa_chats'))[0].noa_channel,'site_ad_b');
  // The same person may come back for a friend: that is a new conversation with the other page.
  model=()=>page({message:'עומרי, רשמתי.'});
  await start();
  assert.match(pageCalls.at(-1).messages[0].content,/מסיבה/u);
  assert.equal(pageCalls.at(-1).messages.filter(m=>m.role!=='system').length,1);
});

test('a groom’s name is never searched on the web, and his taste goes out in words, not as a picture',async()=>{
  Object.assign(process.env,{NOA_RESEARCH:'on',NOA_SCRIPT_IMAGE:'on',NOA_CLOSE:'on',NOA_FRAMES:'on'});
  try {
    let searches=0; const answered=globalThis.fetch;
    globalThis.fetch=async(url,opts)=>{ if (String(opts?.body||'').includes('perplexity_search')) searches++; return answered(url,opts); };
    model=()=>page({message:'עומרי, רשמתי. מה הסיפור?',lookup:'עומרי | חתן | חיפה'});
    await start();
    model=()=>page({script:taste,screen:['נועה למצלמה'],message:'מתי המסיבה?',business:'עומרי'});
    const calls=pageCalls.length;
    assert.match(await say('נרדם ביום ההולדת שלו ליד העוגה'),/מתי המסיבה\?$/u);
    assert.equal(searches,0);
    // A taste may end on the date: she is not sent back to add a request for approval.
    assert.equal(pageCalls.length,calls+1);
    assert.ok(sent.every(message=>message.type==='text'));
    assert.match(pageCalls.at(-1).messages[1].content,/lookup לא בשימוש/u);
    assert.doesNotMatch(pageCalls.at(-1).messages[1].content,/look: ארבעה/u);
    assert.equal(pageCalls.at(-1).response_format.json_schema.schema.properties.look,undefined);
    model=()=>page({message:'יש זמן. 590 ₪ לכל החבורה. כתוב לי ״מאשר״ והקישור אצלך.'});
    await say('ב־12 לפברואר');
    // The words over the payment button are written for films of a business; a roast keeps its own line.
    assert.match(await say('מאשר'),/^590 ₪ לכל החבורה\.\n\S+&offer=roast\n/u);
  } finally { process.env.NOA_RESEARCH='off'; process.env.NOA_SCRIPT_IMAGE='off'; delete process.env.NOA_CLOSE; delete process.env.NOA_FRAMES; }
});

test('when she cannot answer, the older engine never speaks to a groom’s friend about a business',async()=>{
  model=()=>new Response('busy',{status:503});
  assert.equal(await start(),roastStuckText);
  assert.equal(legacyCalls.length,0);
});

test('in production the roast stays off until it is switched on',()=>{
  const was=process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV='production';
    assert.equal(noaEntry(roastOpening+' עומרי').channel,'wa_direct');
    assert.equal(referralOffer({source_type:'ad',source_id:'1',body:'נועה יורדת על חתנים. מסיבת רווקים'}),'unidentified');
    process.env.NOA_ROAST='on';
    assert.equal(noaEntry(roastOpening+' עומרי').channel,'wa_roast');
    assert.equal(referralOffer({source_type:'ad',source_id:'1',body:'נועה יורדת על חתנים. מסיבת רווקים'}),'roast');
  } finally {
    delete process.env.NOA_ROAST;
    if (was===undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=was;
  }
});
