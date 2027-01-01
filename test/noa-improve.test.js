import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { freshDb, sql, call, pg } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { GET as daily } from '../api/cron/noa-daily.js';
import { approvalKind, approvalHelp } from '../lib/noa-warm.js';
import { pageText, pageStatus, pageVoice, scriptPlan, scriptShapes, scriptClosings } from '../lib/noa-page.js';
import { scriptEnd } from '../lib/noa-warm.js';
import { businessNamed, researchNote, researchMark, researchUnsure, researchNone, researchBrief } from '../lib/noa-research.js';
import { readFileSync } from 'node:fs';
import { noaEntry, statusChannel, statusOpening } from '../lib/noa-channel.js';
import { statusNote } from '../lib/noa-page-text.js';
import { funnelNumbers, funnelText, sendDailyFunnel } from '../lib/noa-daily.js';

const site='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן';
const a='972500008301', b='972500008302';
const script=['חם לך?','זה לא אני. זה המזגן שלך.','ביולי כולם נזכרים בו ביחד: מזיעים, לחוצים, מתחננים שמישהו יטפל בהם כבר.',
  'אני מכירה שניים שעושים את זה גם בחורף. לאט. יסודי. כשאף אחד עוד לא עומד בתור.',
  'האחים כהן. לוקחים את המזגן שלך ביד, ולא עוזבים עד שהוא שוב מקרר כמו בפעם הראשונה.',
  'מוסך האחים כהן. מיזוג לרכב.','תבוא כשקר. תגמור את הקיץ יבש.'].join('\n');
const page=(fields={})=>({script:'',message:'',business:'',call_to_action:'',owner_note:'',...fields});
const scripted=()=>page({script,message:'ככה אני אומרת את זה למצלמה. עמד בציפיות? כתוב לי ״מאשר״ והקישור אצלך.',business:'מיזוג לרכב',call_to_action:'תבוא כשקר. תגמור את הקיץ יבש.'});
let sent, pageCalls, searches, made, model, found, original, seq;

beforeEach(async () => {
  await freshDb();
  Object.assign(process.env,{NOA_WARM_FLOW:'true',NOA_BRAIN:'page',AI_GATEWAY_API_KEY:'mock-only',WA_MODE:'live',WA_PHONE_ID:'12345',
    WA_CONNECTION_ID:'connection-1',WA_META_TOKEN:'fake-meta',WA_FORWARD_SECRET:'forward-test',WA_ELEVENLABS_REPLY_SECRET:'test-only-secret',NOA_RESEARCH:'off'});
  sent=[];pageCalls=[];searches=[];made=[];seq=0;original=globalThis.fetch;
  model=()=>page({message:'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'});
  found=()=>({match:'found',facts:'מוסך בחיפה שמתמחה במיזוג לרכב, פעיל מאז 1998.',sources:3});
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(String(url));
    if (u.hostname==='ai-gateway.vercel.sh') {
      const payload=JSON.parse(opts.body);
      if (payload.tools) {
        searches.push(payload);
        const answer=found(payload);
        if (answer instanceof Response) return answer;
        return Response.json({choices:[{message:{content:'```json\n'+JSON.stringify(answer)+'\n```'},finish_reason:'stop'}],usage:{cost:0.02}});
      }
      if (payload.response_format?.json_schema?.name!=='noa_page_reply')
        return Response.json({choices:[{message:{content:JSON.stringify({issues:[],replacement:''})},finish_reason:'stop'}]});
      pageCalls.push(payload);
      return Response.json({choices:[{message:{content:JSON.stringify(model(payload))},finish_reason:'stop'}],usage:{prompt_tokens:1}});
    }
    if (u.hostname==='graph.facebook.com' && u.pathname.endsWith('/messages')) {
      sent.push(JSON.parse(opts.body));
      return Response.json({messages:[{id:'mock-out-'+sent.length}]});
    }
    if (u.hostname==='hook.make.test') { made.push(Object.fromEntries(new URLSearchParams(opts.body))); return Response.json({ok:true}); }
    throw new Error('unexpected request to '+u.hostname);
  };
});
afterEach(async()=>{
  globalThis.fetch=original;
  for(const key of ['NOA_WARM_FLOW','NOA_BRAIN','AI_GATEWAY_API_KEY','WA_MODE','WA_PHONE_ID','WA_FORWARD_SECRET','WA_META_TOKEN',
    'WA_CONNECTION_ID','WA_ELEVENLABS_REPLY_SECRET']) delete process.env[key];
  process.env.NOA_RESEARCH='off';
  await pg.close();
});
async function say(text,from=a,id='improve-in-'+(++seq)) {
  const t=String(Math.floor(Date.now()/1000));
  const raw=JSON.stringify({id,event:'messages',connection:{id:'connection-1'},value:{metadata:{phone_number_id:'12345'},
    messages:[{id,from,type:'text',timestamp:t,text:{body:text}}]}});
  const signature=createHmac('sha256','forward-test').update(t+'.'+raw).digest('hex');
  const res=await call(inbound,'POST','/api/whatsapp/inbound',{raw,headers:{'x-ec-signature':'t='+t+',v1='+signature}});
  assert.equal(res.status,200,JSON.stringify(res.data));
  return sent.at(-1)?.text.body;
}
const lastIn=async(from=a)=>(await sql("SELECT body FROM wa_messages WHERE contact_id=$1 AND direction='in' ORDER BY created_at DESC, id DESC LIMIT 1",[from]))[0].body;
const links=async()=>Number((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n);
const paymentLink=/\/noa-order#w=/u;

test('an approval is a short whole message of known words: the word itself anywhere, a yes only as an answer',()=>{
  for (const text of ['מאשר','מאשרת','כן מאשר','מאשרת את התסריט','אהבתי, מאשר!','יאללה מאשר תודה 🙏','אני מאשר','מעולה. מאשר אותו',
    // What people write in place of the verb.
    'מאושר','מאושר!','התסריט מאושר','מאושר מצידי','מאושרת','אישרתי','אושר','יש אישור','approved'])
    assert.equal(approvalKind(text),'explicit',text);
  for (const text of ['כן','כן!','אהבתי, כן','סגור','יאללה','לכי על זה','כן, עמד בציפיות','מעולה, קדימה','מקובל','מקובל עליי','מתאים לי','מסכים','בוא נתקדם','סגור מבחינתי'])
    assert.equal(approvalKind(text),'yes',text);
  for (const text of ['לא מאשר','עוד לא מאשר','מאשר?','מאשר אבל תשני את הסוף','אם אני מאשר מה קורה','אהבתי','טוב','אוקיי','וואלה אהבתי','כן אבל יקר',
    'כן, רק תורידי את השורה על החורף','מאשר את התסריט ואז מה','',
    'לא מאושר','מאושר?','מאושר אבל תשני את הסוף','מאושר רק אם זה 400','צריך אישור של השותף','אין אישור','לא מתאים לי','לא מקובל עליי','מתאים לי אבל יקר','מאשר '+'מאוד '.repeat(20)])
    assert.equal(approvalKind(text),null,text);
  // Noa is told the same thing the code does, and no longer asks anyone to copy a code.
  assert.match(pageText(),/״כן״ לבד כבר לא נחשב אישור[^\n]*את מבקשת שיכתוב לך ״מאשר״[^\n]*קוד את לא מבקשת\./u);
  assert.doesNotMatch(pageText(),/שורת האישור המלאה|״מאשר״ לבד כבר לא עובד|\[קוד הטיוטה\]/u);
  assert.match(pageStatus([{role:'user',content:'x'}],{draftCode:'A1B2C3D4E5'}),/מי שרוצה לאשר כותב ״מאשר״[^\n]*בכל שלב בשיחה/u);
  assert.equal(approvalHelp('A1B2C3D4E5'),'כדי להתקדם מאשרים את התסריט האחרון: כותבים לי ״מאשר״, והקישור לתשלום מגיע מיד.');
});

test('a natural yes right after the script sends the link, and so does the word itself after more talk',async()=>{
  await say(site);
  model=scripted;
  await say('בעיקר מיזוג לפני הקיץ');
  assert.equal(await links(),0);
  // "אהבתי, כן" answers "עמד בציפיות?": the link goes out, with the price, from the system and not from the model.
  const calls=pageCalls.length;
  assert.match(await say('אהבתי, כן'),paymentLink);
  assert.equal(await links(),1);
  assert.equal(pageCalls.length,calls);

  // Another customer hesitates first. After Noa has answered, a bare yes is hers to read; the word itself approves.
  await say(site,b);
  await say('בעיקר מיזוג לפני הקיץ',b);
  model=()=>page({message:'590 ₪ זה פחות מיום עבודה אחד במוסך. מה מפריע לך יותר, המחיר או שלא בטוח שזה יביא לקוחות?'});
  await say('יקר לי',b);
  assert.doesNotMatch(await say('כן',b),paymentLink);
  assert.equal(await links(),1);
  assert.match(await say('טוב, מאשר',b),paymentLink);
  assert.equal(await links(),2);
});

test('NOA_CLEAR_YES: a yes in another language or a thumbs up alone sends the link right after the script, and only then',async()=>{
  const clear=['Oui','oui!','OUI 👍','Oui merci',"D'accord",'Yes','yes, thanks','Да','نعم','👍','👍🏼','👍👍','👌','✅'];
  const never=['','?','Oui?','👍?','oui mais c est cher','yes but later','no','non','non merci','not yes','👎','😂','❤️','🙏','ok','thanks','merci','כן אבל יקר','👍 אבל תשני את הסוף','[הודעה קולית] yes','[תמונה] 👍','לא 👍'];
  // Off, the way it goes up: nothing changes.
  for (const text of [...clear,...never]) assert.equal(approvalKind(text),null,text);
  process.env.NOA_CLEAR_YES='true';
  try {
    for (const text of clear) assert.equal(approvalKind(text),'yes',text);
    for (const text of never) assert.equal(approvalKind(text),null,text);
    assert.equal(approvalKind('מאושר'),'explicit');
    // No script yet: nothing to approve.
    await say(site);
    assert.doesNotMatch(await say('Oui'),paymentLink);
    model=scripted;
    await say('בעיקר מיזוג לפני הקיץ');
    assert.match(await say('Oui'),paymentLink);
    assert.equal(await links(),1);
    model=()=>page({message:'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'});
    await say(site,b);
    model=scripted;
    await say('בעיקר מיזוג לפני הקיץ',b);
    // After another answer of hers, a thumbs up may be about that answer. The word itself still approves.
    model=()=>page({message:'590 ₪ זה פחות מיום עבודה אחד במוסך.'});
    await say('יקר לי',b);
    assert.doesNotMatch(await say('👍',b),paymentLink);
    assert.equal(await links(),1);
    model=scripted;
    await say('תראי לי עוד אחד',b);
    assert.match(await say('👍🏼',b),paymentLink);
    assert.equal(await links(),2);
  } finally { delete process.env.NOA_CLEAR_YES; }
});

test('the word approves nothing when there is no script, or when it comes with a condition',async()=>{
  await say(site);
  assert.doesNotMatch(await say('מאשר'),paymentLink);
  model=scripted;
  await say('בעיקר מיזוג לפני הקיץ');
  model=()=>page({message:'מה לשנות בסוף?'});
  assert.doesNotMatch(await say('מאשר אבל תשני את הסוף'),paymentLink);
  assert.doesNotMatch(await say('מאשר?'),paymentLink);
  assert.equal(await links(),0);
});

test('the business named in the opening line is looked up once, and Noa is told what two sites agree on',async()=>{
  process.env.NOA_RESEARCH='on';
  await say(site,a,'first-msg');
  const note=researchMark+'נמצא ב־3 מקורות: מוסך בחיפה שמתמחה במיזוג לרכב, פעיל מאז 1998.';
  assert.equal(await lastIn(),site+'\n'+note);
  // One call, run by the gateway, with three searches of the name: exact, plain, and aimed at the directories.
  // The model is told what counts as a finding.
  assert.equal(searches.length,1);
  assert.deepEqual(searches[0].tools,[{type:'vercel:perplexity_search',config:{query:['"מוסך האחים כהן"','מוסך האחים כהן עסק','מוסך האחים כהן טלפון כתובת'],max_results:6}}]);
  assert.equal(searches[0].tool_choice,'required');
  assert.equal(searches[0].messages[0].content,researchBrief);
  assert.ok(pageCalls.at(-1).messages.filter(m=>m.role==='user').at(-1).content.endsWith(note));
  assert.match(pageText(),/שורה שמתחילה ב־\[מחקר\][^\n]*התשובה שלך היא עדיין לא תסריט/u);
  // What she takes from it into a script is said aloud as an assumption, and a business name is not the owner's name.
  assert.match(pageText(),/מחקר\.[^\n]*נחשב הנחה: אחרי התסריט את אומרת אותו במשפט אחד[^\n]*שם העסק הוא לא שם הלקוח/u);
  // Delivered again, and later messages: nothing is searched a second time.
  await say(site,a,'first-msg');
  await say('בעיקר מיזוג לפני הקיץ');
  await say(site);
  assert.equal(searches.length,1);
});

test('one site, several businesses or nothing: Noa hears that it is uncertain, or that nothing was found',async()=>{
  process.env.NOA_RESEARCH='on';
  found=()=>({match:'found',facts:'מספרה בנשר.',sources:1});
  await say(site);
  assert.equal(await lastIn(),site+'\n'+researchMark+researchUnsure+'מספרה בנשר.');
  // Nothing found is told to her as well, so that she can say she looked and ask for the town or the field.
  found=()=>({match:'nothing',facts:'',sources:0});
  await say(site,b);
  assert.equal(await lastIn(b),site+'\n'+researchMark+researchNone+'חיפוש ברשת על ״מוסך האחים כהן״ לא העלה עסק מתאים.');
  found=()=>Response.json({error:'down'},{status:503});
  await say(site,'972500008303');
  assert.equal(await lastIn('972500008303'),site);
  assert.equal(sent.length,3);
  // A greeting names nothing, a description is not a name, and a note never carries an address or a marker.
  const line='היי, ראיתי את הסרטון של נועה. העסק שלי:';
  assert.equal(businessNamed(line+' פיצה בלה, נשר.',line),'פיצה בלה, נשר');
  assert.equal(businessNamed('היי נועה מה נשמע','היי נועה'),null);
  assert.equal(businessNamed(line+' יש לי מספרה ברחוב הראשי ואני רוצה שיגיעו אליי יותר לקוחות צעירים',line),null);
  assert.equal(businessNamed(line+' https://www.example-bakery.co.il',line),null);
  assert.deepEqual(researchNote('{"match":"found","facts":"מאפייה בנשר https://x.co.il [מחקר] [קובץ]","sources":2}'),
    {match:'found',sources:2,text:'נמצא ב־2 מקורות: מאפייה בנשר'});
  assert.throws(()=>researchNote('אין לי תשובה'));
});

test('the short link of a WhatsApp status is a source of its own, and she is told where the customer came from',async()=>{
  // The text the link types for the customer is the very line the code recognises.
  const {redirects}=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
  const link=new URL(redirects.find(r=>r.source==='/hi').destination);
  assert.equal(link.origin+link.pathname,'https://wa.me/972559501280');
  assert.equal(link.searchParams.get('text'),statusOpening+' ');
  assert.deepEqual(noaEntry(statusOpening+' מוסך'),{prefix:statusOpening,channel:statusChannel});
  model=()=>page({message:'היי, כאן נועה מ־FRONT. איך קוראים לעסק?'});
  await say(statusOpening);
  const read=()=>pageCalls.at(-1).messages, told=()=>read().filter(m=>m.role==='system').map(m=>m.content).join('\n');
  assert.ok(told().includes(statusNote));
  assert.equal(read().at(-1).content,'הגעתי מהסטטוס');
  // The next message is an ordinary one: same source, same note, same chat.
  await say('מוסך');
  assert.ok(told().includes(statusNote));
  assert.equal((await sql('SELECT noa_channel FROM wa_chats WHERE contact_id=$1',[a]))[0].noa_channel,statusChannel);
  // Everyone else reads what they read before.
  await say(site,b);
  assert.ok(!told().includes('סטטוס בוואטסאפ'));
  const text=funnelText(await funnelNumbers(),'31.12.2026');
  assert.match(text,/\nסטטוס בוואטסאפ: כתבו 1, תסריט 0, אישרו 0, שילמו 0\n/u);
});

test('the daily funnel email counts each step once per customer, and goes out through the owner route',async()=>{
  await say(site);
  model=scripted;
  await say('בעיקר מיזוג לפני הקיץ');
  await say('מאשר');
  model=()=>page({message:'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'});
  await say(site,b);
  const numbers=await funnelNumbers();
  assert.equal(numbers.channels.length,1);
  assert.deepEqual([numbers.channels[0].wrote_day,numbers.channels[0].scripts_day,numbers.channels[0].approved_day,numbers.paid_day],[2,1,1,0]);
  const text=funnelText(numbers,'25.12.2026');
  assert.ok(text.startsWith('דוח יומי של נועה, 25.12.2026\n\n24 השעות האחרונות\nכתבו: 2\nקיבלו תסריט: 1 (50%)\nאישרו תסריט: 1 (50%)\nשילמו: 0 (0%)\nלידים רציניים: 0'),text);
  assert.match(text,/לפי מקור, 7 ימים\n[^\n]+: כתבו 2, תסריט 1, אישרו 1, שילמו 0\n/u);
  assert.ok(!text.includes(a) && !text.includes('מוסך'));
  const before=made.length;
  assert.deepEqual(await sendDailyFunnel(new Date('2026-12-26T05:37:00Z')),{ok:true,state:'sent'});
  assert.equal(made.length,before+1);
  assert.equal(made.at(-1).a,'support');
  assert.equal(made.at(-1).ref,'דוח יומי 26.12.2026');
  assert.ok(made.at(-1).message.includes('קיבלו תסריט: 1 (50%)'));
  // The route is the cron's alone, and outside production it sends nothing.
  assert.equal((await call(daily,'GET','/api/cron/noa-daily',{})).status,401);
  const ran=await call(daily,'GET','/api/cron/noa-daily',{headers:{authorization:'Bearer cron-secret'}});
  assert.deepEqual(ran.data,{ok:true,ran:false});
  assert.equal(made.length,before+1);
});

test('she writes about herself in the feminine, and says she is an AI only when that is what was asked',async()=>{
  const asked=(...said)=>said.map(content=>({role:'user',content}));
  const voice=(message,history=asked('היי'))=>pageVoice({message},history);
  // Her own words in the masculine, with or without "I"; the customer may still be addressed in the masculine.
  for (const message of ['מבין, וזה לא מחייב. מה נשמע לך מחייב?','אני יודע שזה נשמע מוזר.','שמח לשמוע. מה העסק?','מבין שזה מפתיע. מה העסק?','מסכים איתך. מה העסק?','אני לא בטוח שהבנתי.','כשאני כותב תסריט חסר לי שם.'])
    assert.match(voice(message)[0],/כתבת על עצמך בלשון זכר/u,message);
  for (const message of ['מבינה, וזה לא מחייב.','אני יודעת שזה נשמע מוזר.','אתה מבין, זה פשוט.','מבין למה אני שואלת?','מבין? יופי. מה העסק?','חג שמח. מה העסק?','אני רוצה לדעת מה אתה מוכר.',
    'דניאל כתב לנו: ״אני בדרך כלל מעביר את הסרטונים״. מה העסק?','יודע מה? כתוב לי רק את השם.'])
    assert.deepEqual(voice(message),[],message);
  // Asked about the video, she answers about the video. Asked who is writing, she says so and never denies it.
  const video=asked('היי','זה רק תסריט','זה איי איי הסירטון\n[מחקר] לא ודאי: בוט');
  assert.match(voice('כן, AI. גם אני. את התסריט אתה קורא לפני שמשלמים.',video)[0],/לא שאלו אותך אם את AI/u);
  assert.match(voice('כן, אני AI. מה העסק?',asked('מה המחיר?'))[0],/לא שאלו אותך אם את AI/u);
  assert.deepEqual(voice('כן, הסרטון נעשה ב־AI. את התסריט אתה קורא לפני שמשלמים.',video),[]);
  for (const question of ['רגע, מי כותב לי, בן אדם או בוט?','זה AI?','אני מדבר עם איי איי?'])
    assert.deepEqual(voice('כן, אני AI. איפה היינו?',asked(question)),[],question);
  assert.deepEqual(voice('אוהב פיצה? גם אני. מה העסק?',asked('פיצה')),[]);
  for (const message of ['אני בן אדם, מה פתאום.','אני לא בוט.']) assert.match(voice(message,asked('את בוט?'))[0],/לא מכחישה שאת AI/u,message);
  assert.match(pageText(),/על עצמך את כותבת תמיד בלשון נקבה, גם כשאת פונה ללקוח בלשון זכר/u);
  assert.match(pageText(),/מי ששאל על הסרטון מקבל תשובה על הסרטון, בלי ״גם אני״\. על עצמך את עונה רק כשהשאלה היא עלייך\./u);
  // The yes comes with a line of her own wit, and the wit never blurs the yes.
  assert.match(pageText(),/שורה אחת שאומרת כן בבירור ומוסיפה לו טוויסט שנון משלך[^\n]+עקיצה קטנה על הרגע שביניכם, לא בדיחה על AI ולא משחק מילים על המקצוע שלו[^\n]+הכן בא ראשון והעקיצה לא מטשטשת אותו/u);
  for (const message of ['AI, כן. בחורה אמיתית לא עונה לך כל כך מהר. איפה היינו?','AI, כן. שים לב שהיית צריך לשאול כדי לדעת. איפה היינו?','AI, כן. בן אדם היה עונה לך ביום ראשון. מה העסק?','כן, AI. אמיתית מספיק כדי שעצרת עליי באמצע הגלילה. מה העסק?'])
    assert.deepEqual(voice(message,asked('רגע, מי כותב לי, בן אדם או בוט?')),[],message);
  for (const message of ['כן, AI. ובכל זאת צפית עד הסוף וכתבת לי. משהו שם עבד. במה העסק עוסק?','כן, AI. ראית כמה זמן לקח לך לשאול? במה העסק עוסק?'])
    assert.deepEqual(voice(message,video),[],message);
  assert.match(voice('AI, כן. אבל אני לא בוט של חברת כבלים.',asked('את בוט?'))[0],/לא מכחישה שאת AI/u);

  // On WhatsApp: the slip is sent back to her once with the reason, and the corrected message is what goes out.
  await say(site);
  const calls=pageCalls.length;
  model=payload=>pageCalls.length===calls+1
    ? page({message:'כן, AI. גם אני. מבין שזה מפתיע. על איזה עסק אני כותבת?'})
    : (assert.match(payload.messages.at(-1).content,/לא נשלחה ללקוח[\s\S]+בלשון זכר \(״מבין״\)[\s\S]+לא שאלו אותך אם את AI/u),
      page({message:'כן, הסרטון נעשה ב־AI. את התסריט קוראים לפני שמשלמים. מה המוסך הכי רוצה למכור?'}));
  assert.equal(await say('זה איי איי הסירטון'),'כן, הסרטון נעשה ב־AI. את התסריט קוראים לפני שמשלמים. מה המוסך הכי רוצה למכור?');
  assert.equal(pageCalls.length,calls+2);
  // A second slip is not a reason to hand the chat to the old flow: her message still goes out.
  model=()=>page({message:'מבין. מה המוסך הכי רוצה למכור עכשיו?'});
  assert.equal(await say('אני יחכה'),'מבין. מה המוסך הכי רוצה למכור עכשיו?');
});

test('״מאושר״ right after the script is an approval: the price and the link go out, and she is not asked',async()=>{
  await say(site);
  model=scripted;
  await say('בעיקר מיזוג לפני הקיץ');
  const calls=pageCalls.length;
  const reply=await say('מאושר');
  assert.match(reply,paymentLink);
  assert.match(reply,/590/u);
  assert.equal(await links(),1);
  assert.equal(pageCalls.length,calls);
  // Later in the chat too, in a customer's own words, and never when it is a question or comes with a condition.
  await say(site,b);
  await say('בעיקר מיזוג לפני הקיץ',b);
  model=()=>page({message:'590 ₪ זה פחות מיום עבודה אחד במוסך. מה מפריע לך יותר, המחיר או שלא בטוח שזה יביא לקוחות?'});
  await say('יקר לי',b);
  assert.doesNotMatch(await say('מאושר רק אם זה 400',b),paymentLink);
  assert.match(await say('טוב, התסריט מאושר מצידי',b),paymentLink);
  assert.equal(await links(),2);
});

test('she diagnoses before she writes: one message with her read of the business and a question of taste',()=>{
  const text=pageText();
  assert.match(text,/לאבחן, בלי לחקור\. תסריט לא נכתב לפני שאת יודעת מי מולך ומה הטעם שלו/u);
  assert.match(text,/הודעת אבחון אחת[^\n]+שאלת טעם אחת שעונים עליה במילה, בין שתי אפשרויות/u);
  assert.match(text,/לכל היותר שתי הודעות שלך לפני התסריט/u);
  assert.match(text,/מי שכותב ״פשוט תכתבי״[^\n]+מקבל תסריט מיד/u);
  assert.match(text,/״נקי״ הוא אותו מבנה ואותה חדות, בלי פלירטוט ובלי כפל משמעות/u);
  // The old rule that sent a script at once is gone, and a chat reply may be two short messages.
  assert.doesNotMatch(text,/כתבי את התסריט מיד\.|ולכל היותר שתי שאלות לפני התסריט/u);
  assert.match(text,/שורה ריקה בין שני חלקים היא שתי הודעות נפרדות אצל הלקוח/u);
});

test('each conversation is dealt a shape for its script and a way to close the message after it',()=>{
  const opened=name=>[{role:'user',content:'היי נועה, ראיתי את הסרטון. העסק שלי: '+name}];
  // The same conversation always gets the same deal; across businesses every shape and every closing comes up.
  assert.deepEqual(scriptPlan(opened('מוסך אבי')),scriptPlan(opened('מוסך אבי')));
  const shapes=new Set(), closings=new Set();
  for (let i=0;i<200;i++) { const plan=scriptPlan(opened('עסק '+i)); shapes.add(plan.shape[0]); closings.add(plan.closing[0]); }
  assert.equal(shapes.size,scriptShapes.length);
  assert.equal(closings.size,scriptClosings.length);
  // What the customer writes later does not change the shape, and she is told it in the status of every turn.
  const first=opened('מוסך אבי'), later=[...first,{role:'assistant',content:'נראה לי ש... חצוף, או נקי?'},{role:'user',content:'חצוף'}];
  const plan=scriptPlan(later);
  assert.match(pageStatus(later),new RegExp('צורת התסריט בשיחה הזאת: ״'+plan.shape[0]+'״\\. [^\\n]+\\n• ההודעה שאחרי התסריט הפעם, ״'+plan.closing[0]+'״','u'));
  // After a script: a fix keeps its shape, and the next script message is not closed the way the first was told to be.
  const sent=[...later,{role:'assistant',content:'— התסריט —\n*שורה*\n— סוף התסריט —\n\n'+scriptEnd+'זה התסריט. ״מאשר״, ואני שולחת מחיר וקישור.'},{role:'user',content:'תשני את הסוף'}];
  assert.match(pageStatus(sent,{draftCode:'AB12CD34EF'}),/תיקון של התסריט שנשלח שומר על הצורה שלו\. אם הלקוח ביקש כיוון אחר לגמרי, הצורה של התסריט החדש: ״/u);
  assert.equal(scriptPlan(sent).sent,1);
  const text=pageText();
  for (const [name] of scriptShapes) assert.ok(text.includes('  '+name+': '),name);
  assert.match(text,/הפרסומת שלמעלה היא קנה מידה לחוצפה, לא תבנית/u);
  // The shape serves the business: a forced one is swapped for another, and not for the old default.
  assert.match(text,/אם הצורה שכתובה לך יוצאת מאולצת על העסק הזה, עברי לצורה אחרת מהרשימה[^\n]+ולא ל״שאלה ותשובה״ כברירת מחדל/u);
  assert.match(text,/היא לא אותה הודעה אחרי כל תסריט: איך לפתוח אותה הפעם כתוב לך במצב השיחה/u);
  assert.match(text,/אם יש בהודעה שאלה, היא שאלת האישור ורק היא/u);
  assert.doesNotMatch(text,/את שואלת ״עמד בציפיות\?״|אחרי ״עמד בציפיות\?״ את מבקשת/u);
  // However she closes it, the message after a script says how to approve.
  const script='שורה אחת של תסריט שנכתב ללקוח הזה.';
  assert.match(pageVoice({script,message:'השורה האחרונה היא האהובה עליי. מה אתה אומר?'},first)[0],/חסרה הבקשה לכתוב ״מאשר״/u);
  assert.deepEqual(pageVoice({script,message:'זה התסריט. ״מאשר״, ואני שולחת מחיר וקישור.'},first),[]);
});
