// The script as a picture, and the search she asks for herself.
import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { scriptEnd } from '../lib/noa-warm.js';
import { scriptBeats, scriptCard, scriptParts } from '../lib/noa-card.js';
import { researchQueries, researchMark, researchNone, researchLimit } from '../lib/noa-research.js';
import { pageText } from '../lib/noa-page.js';

const a='972500008601';
const opening='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן';
const parts=['חם לך?\nזה לא אני. זה המזגן שלך.',
  'ביולי כולם נזכרים בו ביחד: מזיעים, לחוצים, מתחננים שמישהו יטפל בהם כבר.',
  'אני מכירה שניים שעושים את זה גם בחורף. לאט. יסודי. כשאף אחד עוד לא עומד בתור.',
  'האחים כהן. לוקחים את המזגן שלך ביד, ולא עוזבים עד שהוא שוב מקרר כמו בפעם הראשונה.',
  'מוסך האחים כהן. מיזוג לרכב.\nתבוא כשקר. תגמור את הקיץ יבש.'];
const script=parts.join('\n\n');
const screen=['נועה קרוב למצלמה. על המסך: ״חם לך?״','נועה מנפנפת ביד מול הפנים.','על המסך: ״גם בחורף.״','נועה מתקרבת, חצי חיוך.','מסך הסיום: מוסך האחים כהן והלוגו.'];
const page=(fields={})=>({script:'',screen:[],message:'',name:'',business:'',call_to_action:'',owner_note:'',lookup:'',...fields});
const tail='השורה על החורף היא האהובה עליי. אם זה אתם, כתוב לי ״מאשר״ ואני שולחת מחיר וקישור.';
const scripted=(more={})=>page({script,screen,message:tail,name:'מוסך האחים כהן',business:'מיזוג לרכב',call_to_action:'תבוא כשקר. תגמור את הקיץ יבש.',...more});
let graph, media, pageCalls, searches, model, found, original, seq, mediaStatus;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env,{NOA_WARM_FLOW:'true',NOA_BRAIN:'page',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1',WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret',
    NOA_SCRIPT_IMAGE:'on'});
  graph=[];media=[];pageCalls=[];searches=[];seq=0;mediaStatus=200;original=globalThis.fetch;
  model=()=>page({message:'מוסך האחים כהן, קיבלתי.'});
  found={match:'found',facts:'מוסך למיזוג רכב בחיפה, באזור התעשייה. מתמחה במילוי גז ובתיקון מדחסים.',sources:2};
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(String(url));
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);
      if (payload.tools?.[0]?.type==='vercel:perplexity_search') {
        searches.push(payload);
        if (found===null) return Response.json({error:'down'},{status:503});
        return Response.json({choices:[{message:{content:JSON.stringify(found)},finish_reason:'stop'}],usage:{cost:0.05}});
      }
      if (payload.response_format?.json_schema?.name!=='noa_page_reply')
        return Response.json({choices:[{message:{content:JSON.stringify({issues:[],replacement:''})},finish_reason:'stop'}]});
      pageCalls.push(payload);
      return Response.json({choices:[{message:{content:JSON.stringify(model(payload))},finish_reason:'stop'}],usage:{prompt_tokens:1}});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/media')) {
      const file=opts.body.get('file');
      media.push({type:opts.body.get('type'),product:opts.body.get('messaging_product'),bytes:Buffer.from(await file.arrayBuffer())});
      return mediaStatus===200 ? Response.json({id:'media-'+media.length}) : Response.json({error:{message:'no'}},{status:mediaStatus});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      const body=JSON.parse(opts.body);
      graph.push(body);
      return Response.json(body.status==='read' ? {success:true} : {messages:[{id:'mock-out-'+graph.length}]});
    }
    if (u.hostname==='hook.make.test') return Response.json({ok:true});
    throw new Error('unexpected request to '+u.hostname+u.pathname);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET']) delete process.env[key];
  Object.assign(process.env,{NOA_SCRIPT_IMAGE:'off',NOA_RESEARCH:'off',NOA_PACING:'off'});
  await pg.close();
});
async function say(text,from=a,id='card-in-'+(++seq)) {
  const t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    messages:[{id,from,type:'text',timestamp:t,text:{body:text}}]}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  const res=await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
  assert.equal(res.status,200,JSON.stringify(res.data));
}
const sentOut=()=>graph.filter(body=>body.type);
const out=()=>sql("SELECT body,status,error,noa_draft_code,noa_sales_review FROM wa_messages WHERE contact_id=$1 AND direction='out' ORDER BY created_at,id",[a]);
const lastUser=payload=>payload.messages.filter(m=>m.role==='user').at(-1).content;
const isPng=bytes=>bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));

test('the rows of the picture: a line of the screen for every part, or the words alone',()=>{
  assert.equal(scriptParts(script).length,5);
  const rows=scriptBeats(script,screen);
  assert.equal(rows.length,5);
  assert.deepEqual(rows[0],{say:'חם לך?\nזה לא אני. זה המזגן שלך.',show:screen[0]});
  // A count that does not match is never drawn as rows that do not belong together.
  assert.ok(scriptBeats(script,screen.slice(0,3)).every(row=>!row.show));
  // No empty lines, and a line of the screen for every line: each line is a part.
  const lines=script.replace(/\n\n/gu,'\n'), each=lines.split('\n').map((_,i)=>'שורה '+(i+1));
  assert.equal(scriptBeats(lines,each).length,7);
  assert.ok(scriptBeats(lines,each).every(row=>row.show));
  // One block of words still comes in a few rows.
  const plain=scriptBeats(lines,[]);
  assert.ok(plain.length>=3 && plain.length<=5 && plain.every(row=>!row.show));
  assert.equal(plain.map(row=>row.say).join('\n'),lines);
  // Stars and her own marks never reach the picture.
  assert.equal(scriptBeats('*שלום*\n\n*להתראות*',['א','ב'])[0].say,'שלום');
});

test('the picture is a PNG, 1080 wide, with two columns when the screen is there and one when it is not',async()=>{
  const full=await scriptCard({business:'מוסך האחים כהן',beats:scriptBeats(script,screen)});
  assert.ok(isPng(full.data));
  assert.equal(full.width,1080);
  assert.equal(full.columns,true);
  assert.ok(full.height>1200 && full.height<3200,String(full.height));
  assert.ok(full.data.length<1_500_000);
  const words=await scriptCard({business:'',beats:scriptBeats(script,[])});
  assert.equal(words.columns,false);
  assert.ok(words.height<full.height);
  await assert.rejects(scriptCard({business:'x',beats:[]}));
});

test('her script goes out as a picture, what she says after it as words, and the record keeps the words',async()=>{
  await say(opening);
  model=()=>scripted();
  await say('חצוף');
  assert.equal(media.length,1);
  assert.equal(media[0].type,'image/png');
  assert.equal(media[0].product,'whatsapp');
  assert.ok(isPng(media[0].bytes));
  const sent=sentOut();
  assert.deepEqual(sent.slice(-2).map(body=>body.type),['image','text']);
  assert.deepEqual(sent.at(-2).image,{id:'media-1'});
  assert.equal(sent.at(-1).text.body,tail);
  // Nothing of the script is sent twice.
  assert.ok(!sent.some(body=>body.type==='text' && body.text.body.includes('חם לך?')));
  const row=(await out()).at(-1);
  assert.equal(row.status,'accepted');
  assert.ok(row.body.includes('*חם לך?*') && row.body.includes(scriptEnd) && row.noa_draft_code);
  assert.equal(row.noa_sales_review.picture,true);
  assert.deepEqual(row.noa_sales_review.screen,screen);
  // "כן" right after the picture approves the script, as it does after the words.
  await say('כן');
  assert.match(sentOut().at(-1).text.body,/noa-order#w=/u);
});

test('when the picture cannot be stored with WhatsApp, the same script goes out in words',async()=>{
  await say(opening);
  model=()=>scripted();
  mediaStatus=500;
  await say('חצוף');
  assert.equal(media.length,1);
  const sent=sentOut();
  assert.ok(!sent.some(body=>body.type==='image'));
  assert.ok(sent.at(-1).text.body.includes('*חם לך?*') && sent.at(-1).text.body.includes(tail));
  const row=(await out()).at(-1);
  assert.equal(row.status,'accepted');
  assert.ok(!row.noa_sales_review.picture);
});

test('a screen that does not match the parts gets one rewrite; the customer never gets rows that do not belong together',async()=>{
  await say(opening);
  let n=0;
  model=()=>++n===1 ? scripted({screen:screen.slice(0,2)}) : scripted();
  await say('חצוף');
  assert.equal(n,2);
  assert.match(pageCalls.at(-1).messages.at(-1).content,/ב־screen יש 2 שורות ובתסריט 5 קטעים/u);
  assert.deepEqual((await out()).at(-1).noa_sales_review.screen,screen);
});

test('she asks for a search once there is a name with a town; the search runs and she answers with what it found',async()=>{
  process.env.NOA_RESEARCH='on';
  // The opening line carries a name only, and the first search finds nothing certain.
  found={match:'nothing',facts:'',sources:0};
  model=()=>page({message:'חיפשתי אתכם ברשת ולא מצאתי. באיזו עיר המוסך?'});
  await say(opening);
  assert.equal(searches.length,1);
  const first=await sql("SELECT body FROM wa_messages WHERE contact_id=$1 AND direction='in' ORDER BY created_at,id",[a]);
  assert.ok(first[0].body.includes(researchMark+researchNone));
  assert.match(pageCalls[0].messages.find(m=>m.role==='system' && m.content.startsWith('מצב השיחה')).content,/חיפוש ברשת: לא זמין/u);
  // The town arrives: she asks for a search instead of answering, and is asked again once it has run.
  found={match:'found',facts:'מוסך למיזוג רכב בחיפה, באזור התעשייה. מתמחה במילוי גז ובתיקון מדחסים.',sources:2};
  let n=0;
  model=payload=>++n===1 ? page({lookup:'מוסך האחים כהן | מיזוג לרכב | חיפה'})
    : page({message:'מצאתי אתכם: מיזוג רכב באזור התעשייה בחיפה, מילוי גז ומדחסים. איך לכתוב לכם: חצוף כמו בפרסומת, או נקי?'});
  await say('בחיפה, מיזוג לרכב');
  assert.equal(n,2);
  assert.equal(searches.length,2);
  // Three searches in one call: the exact name, the plain words, and the directories.
  assert.deepEqual(searches[1].tools[0].config.query,['"מוסך האחים כהן" מיזוג לרכב חיפה','מוסך האחים כהן מיזוג לרכב חיפה','מוסך האחים כהן חיפה טלפון כתובת']);
  assert.match(pageCalls.at(-2).messages.find(m=>m.role==='system' && m.content.startsWith('מצב השיחה')).content,/חיפוש ברשת: זמין/u);
  assert.match(lastUser(pageCalls.at(-1)),/בחיפה, מיזוג לרכב\n\[מחקר\] נמצא ב־2 מקורות: מוסך למיזוג רכב בחיפה/u);
  assert.match(pageCalls.at(-1).messages.at(-1).content,/החיפוש שביקשת נעשה/u);
  assert.equal(sentOut().at(-1).text.body.startsWith('מצאתי אתכם'),true);
  // The note stays under the customer's words, for every later answer.
  const rows=await sql("SELECT body FROM wa_messages WHERE contact_id=$1 AND direction='in' ORDER BY created_at,id",[a]);
  assert.match(rows[1].body,/^בחיפה, מיזוג לרכב\n\[מחקר\] נמצא ב־2 מקורות/u);
  // Only what she wrote reached the customer: never the search line itself.
  assert.ok(!sentOut().some(body=>body.type==='text' && body.text.body.includes('[מחקר]')));
});

test('a search that fails is not held against the customer: she answers without it and does not say she looked',async()=>{
  process.env.NOA_RESEARCH='on';
  found={match:'unsure',facts:'יש מוסך בשם הזה בחיפה ומוסך בשם הזה בנתניה.',sources:2};
  await say(opening);
  found=null;
  let n=0;
  model=()=>++n===1 ? page({lookup:'מוסך האחים כהן | | חיפה'}) : page({message:'בחיפה, מצוין. איך לכתוב לכם: חצוף כמו בפרסומת, או נקי?'});
  await say('בחיפה');
  assert.equal(n,2);
  assert.match(pageCalls.at(-1).messages.at(-1).content,/החיפוש שביקשת לא הצליח כרגע/u);
  assert.ok(!lastUser(pageCalls.at(-1)).includes('[מחקר]'));
  assert.equal(sentOut().at(-1).text.body.startsWith('בחיפה, מצוין'),true);
});

test('a customer gets a few searches a day and no more; after them she is told a search is not available',async()=>{
  process.env.NOA_RESEARCH='on';
  await say(opening);
  for (let i=0;i<researchLimit-1;i++) {
    let n=0;
    model=()=>++n===1 ? page({lookup:'מוסך האחים כהן | מיזוג | עיר '+i}) : page({message:'בדקתי שוב, פעם '+(i+1)+'. מה עוד כדאי שאדע?'});
    await say('עוד פרט '+i);
  }
  assert.equal(searches.length,researchLimit);
  let n=0;
  model=()=>++n===1 ? page({lookup:'מוסך האחים כהן | מיזוג | עכו'}) : page({message:'אוקיי, עכו. איך לכתוב לכם: חצוף כמו בפרסומת, או נקי?'});
  await say('בעצם אנחנו בעכו');
  assert.equal(searches.length,researchLimit);
  assert.match(pageCalls.at(-1).messages.find(m=>m.role==='system' && m.content.startsWith('מצב השיחה')).content,/חיפוש ברשת: לא זמין/u);
  // Her empty answer with an ask that cannot run is sent back to her once, and the customer gets a real reply.
  assert.equal(n,2);
  assert.equal(sentOut().at(-1).text.body.startsWith('אוקיי, עכו'),true);
});

test('where a list of searches is refused, the most exact one runs alone',async()=>{
  process.env.NOA_RESEARCH='on';
  const inner=globalThis.fetch;
  globalThis.fetch=async(url,opts={})=>{
    const payload=String(url).includes('ai-gateway') ? JSON.parse(opts.body) : null;
    if (Array.isArray(payload?.tools?.[0]?.config?.query)) { searches.push(payload); return Response.json({error:'bad query'},{status:400}); }
    return inner(url,opts);
  };
  await say(opening);
  assert.equal(searches.length,2);
  assert.deepEqual(searches[1].tools[0].config,{query:'"מוסך האחים כהן"',max_results:10});
  const rows=await sql("SELECT body FROM wa_messages WHERE contact_id=$1 AND direction='in'",[a]);
  assert.match(rows[0].body,/\[מחקר\] נמצא ב־2 מקורות/u);
});

test('what is searched: the exact name, the plain words, and the directories',()=>{
  assert.deepEqual(researchQueries('מספרת דני'),['"מספרת דני"','מספרת דני עסק','מספרת דני טלפון כתובת']);
  assert.deepEqual(researchQueries('שיפוצי הגליל | שיפוצים | כרמיאל'),['"שיפוצי הגליל" שיפוצים כרמיאל','שיפוצי הגליל שיפוצים כרמיאל','שיפוצי הגליל כרמיאל טלפון כתובת']);
  assert.deepEqual(researchQueries(' | | '),[]);
});

test('the page tells her about the picture and about asking for a search',()=>{
  const text=pageText();
  for (const words of ['שורה אחת לכל קטע','נועה קרוב למצלמה, מבט ישר','את זו שמבקשת את החיפוש','״לא נמצא״: אמרי במשפט אחד','שיפוצי הגליל | שיפוצים | כרמיאל','את מחזירה שמונה שדות'])
    assert.ok(text.includes(words),words);
});
