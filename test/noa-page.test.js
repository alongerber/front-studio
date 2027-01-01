import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { freshDb, sql, call, pg } from './helpers.js';
import { POST as inbound } from '../api/whatsapp/inbound.js';
import { POST as redeem } from '../api/whatsapp/checkout.js';
import { scriptEnd, scriptOpen, scriptClose, dressScript, bareScript, handoffReason } from '../lib/noa-warm.js';
import { pageText, pageIssues, packPageReply, pageTurns, pageStatus, pageRepeats, siteLink, isLeadNote, leadNoteText, leadSubject, leadTranscript, ownerMark } from '../lib/noa-page.js';
import { remindQuietNoaChats } from '../lib/whatsapp.js';
import { cfg } from '../lib/config.js';

const site='היי נועה, הגעתי מהמודעה דרך האתר (ב). העסק שלי: מוסך האחים כהן';
const a='972500008101', b='972500008102';
const script=['חם לך?','זה לא אני. זה המזגן שלך.','ביולי כולם נזכרים בו ביחד: מזיעים, לחוצים, מתחננים שמישהו יטפל בהם כבר.',
  'אני מכירה שניים שעושים את זה גם בחורף. לאט. יסודי. כשאף אחד עוד לא עומד בתור.',
  'האחים כהן. לוקחים את המזגן שלך ביד, ולא עוזבים עד שהוא שוב מקרר כמו בפעם הראשונה.',
  'מוסך האחים כהן. מיזוג לרכב.','תבוא כשקר. תגמור את הקיץ יבש.'].join('\n');
const tail='ככה אני אומרת את זה למצלמה. עמד בציפיות? כתוב לי ״מאשר״ והקישור אצלך.';
const page=(fields={})=>({script:'',message:'',business:'',call_to_action:'',owner_note:'',...fields});
const scripted=()=>page({script,message:tail,business:'מיזוג לרכב',call_to_action:'תבוא כשקר. תגמור את הקיץ יבש.'});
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
const lastDraft=async()=>(await sql(`SELECT noa_draft_code,noa_brief_quote,noa_action_quote,noa_sales_review,body FROM wa_messages
  WHERE direction='out' AND noa_draft_code IS NOT NULL ORDER BY created_at DESC LIMIT 1`))[0];

test('the page carries no tool flow, no owner name and no samples link, and names her terms and site links',()=>{
  const text=pageText();
  assert.doesNotMatch(text,/front_sales|action=|save_customer|\{\{|אלון/u);
  assert.match(text,/חשבונית את לא מזכירה/u);
  // No package until it has a payment link.
  assert.match(text,/חבילה של כמה פרסומות את לא מציעה/u);
  assert.doesNotMatch(text,/1,490|שלוש פרסומות/u);
  assert.equal((text.match(/^• חושש/gmu)||[]).length,9);
  // No samples link for now, and the terms link is the one that shows her offer alone.
  assert.doesNotMatch(text,/#work|SAMPLES/u);
  assert.match(text,/אין לך קישור לדוגמאות/u);
  assert.ok(text.includes('תנאי ההזמנה המלאים: https://front-studio.vercel.app/terms?from=chat.'));
  assert.match(text,/יש לך קטן\?/u);
  // The link to the site is for a customer who asks for one, and it is the only new address she may write.
  assert.equal(siteLink(),'https://front.test/noa?from=chat');
  assert.ok(text.includes('שלחי את הקישור הזה כמו שהוא: https://front.test/noa?from=chat.'));
  assert.match(text,/את לא מציעה אותו מיוזמתך/u);
  // Cancellation is hers to answer: none after payment, and the reason is that the script is read before paying.
  assert.match(text,/אחרי התשלום אין ביטול ואין החזר בגלל שינוי דעה/u);
  assert.match(text,/הוא לא משלם שקל לפני שקרא את התסריט/u);
  assert.doesNotMatch(text,/על החזר או על ביטול/u);
  // Delivery is what the terms say, and the facts behind the questions customers repeat are hers to answer.
  assert.match(text,/מסירה ראשונה עד 7 ימי עסקים מהתשלום/u);
  assert.doesNotMatch(text,/תוך שבוע/u);
  for (const fact of ['590 ₪ הוא המחיר הסופי','אין ביט, אין העברה ואין מזומן','הקישור לתשלום בתוקף שבוע','בעברית בלבד',
    'בלעדיות אין','שלו, מתנה','עסקים שאת לא מפרסמת','את לא מבטיחה תוך כמה זמן']) assert.ok(text.includes(fact),fact);
  assert.match(text,/אלה עובדות ולא ניסוחים/u);
  assert.match(text,/את לא חוזרת על עצמך/u);
  // The terms page she links to says the same.
  const terms=readFileSync(new URL('../terms.html',import.meta.url),'utf8');
  assert.match(terms,/אחרי התשלום אין ביטול ואין החזר בגלל שינוי דעה/u);
  assert.doesNotMatch(terms,/מזכה בהחזר מלא/u);
});

test('the facts check passes an ordinary reply and names each invented fact',()=>{
  const ok=reply=>assert.deepEqual(pageIssues(page(reply) && {...page(reply),action:'',ownerNote:''},{customerText:'מוכר פיצה ב־35 ₪',draftCode:'AB12CD34EF'}),[]);
  ok({message:'590 ₪ במקום 990, מחיר לעשרת העסקים הראשונים. איך קוראים לעסק?'});
  ok({message:'פיצה ב־35 ₪? כתוב לי: מאשר את התסריט AB12CD34EF'});
  ok({message:'התנאים כאן: https://front-studio.vercel.app/terms?from=chat. ומה שחסר שם, שאל אותי כאן.'});
  ok({message:'התנאים כאן: https://front.test/terms?from=chat'});
  ok({message:'בטח, הנה האתר: https://front.test/noa?from=chat. אני כאן כשתחזור.'});
  // The payment service is a word she may say; an address of it is still refused.
  ok({message:'משלמים בקישור האישי שתקבל, דרך PayPal. ביט ומזומן אין.'});
  const bad=(reply,pattern,context={})=>assert.match(pageIssues({...page(reply),action:'',ownerNote:''},context).join(' | '),pattern);
  bad({message:'הנה הקישור: https://front-studio.vercel.app/noa-order#w=abc'},/קישור/u);
  // Only the exact link from the page: another page of the site, or the same page on another host, is still refused.
  bad({message:'האתר: https://front.test/noa-test'},/כתובת שאסור לכתוב/u);
  bad({message:'האתר: https://evil.example/noa?from=chat'},/כתובת שאסור לכתוב/u);
  bad({message:'אפשר לשלם לי כאן: paypal.me/front'},/כתובת תשלום/u);
  // The home page's samples and the terms page with the other offer are no longer hers to send.
  bad({message:'דוגמאות: https://front.test/#work'},/כתובת שאסור לכתוב/u);
  bad({message:'התנאים כאן: https://front-studio.vercel.app/terms.'},/כתובת שאסור לכתוב/u);
  bad({message:'בשבילך 490 ₪'},/סכום/u);
  bad({message:'שלוש פרסומות יוצאות 1,490 ₪.'},/סכום שלא מופיע בעמוד/u);
  bad({message:'נשארו רק 3 מקומות במחיר הזה'},/מקומות/u);
  bad({message:'התשלום התקבל, מתחילים'},/לאשר תשלום/u);
  bad({message:'אלון יחזור אליך'},/שם/u);
  bad({message:'590 ₪, עם חשבונית.'},/חשבונית/u);
  assert.deepEqual(pageIssues({...page({message:'לגבי חשבונית, אבדוק ואחזור אליך כאן.'}),action:'',ownerNote:''},{customerText:'אפשר חשבונית?'}),[]);
  bad({message:'כתוב לי: מאשר את התסריט AB12CD34EF'},/אין עדיין תסריט/u);
  bad({message:'כתוב לי: מאשר את התסריט 1111AAAA22'},/בדיוק AB12CD34EF/u,{draftCode:'AB12CD34EF'});
  bad({script,message:'כתוב לי: מאשר את התסריט AB12CD34EF'},/בלי קוד/u,{draftCode:'AB12CD34EF'});
  bad({message:'כתוב לי [קוד הטיוטה]'},/סוגריים/u);
  bad({script:'קצר מדי.',message:tail},/אורך התסריט/u);
  bad({},/ריקה/u);
  assert.deepEqual(pageIssues({...page({script:script+'\nחייגו 0501234567',message:tail}),action:'',ownerNote:''},{}),[]);
});

test('a script message keeps the approved text apart from the conversation around it',()=>{
  const packed=packPageReply({script,message:'זה מה שהלקוח שלך רואה בין שני סרטונים.',business:'מיזוג לרכב',action:'תבוא כשקר.   תגמור את הקיץ יבש.',ownerNote:''});
  // The customer sees where the script starts and ends, and every line of it in bold; her own words come after it, plain.
  const [shown,after]=packed.text.split(scriptEnd);
  const lines=shown.trim().split('\n');
  assert.equal(lines[0],scriptOpen);assert.equal(lines.at(-1),scriptClose);
  const body=lines.slice(1,-1).filter(Boolean);
  assert.equal(body.length,script.split('\n').filter(Boolean).length);
  assert.ok(body.every(line=>/^\*\S(?:.*\S)?\*$/u.test(line) && !line.slice(1,-1).includes('*')));
  assert.equal(bareScript(shown),script);
  assert.match(after,/מאשר/u);assert.ok(!after.includes('*') && !after.includes(scriptOpen) && !after.includes(scriptClose));
  // Dressing twice changes nothing, a script that arrives already starred or framed is not starred again, and a line of dashes stays plain.
  assert.equal(dressScript(dressScript(script)),dressScript(script));
  assert.equal(dressScript('*שורה אחת*\n---\nשורה *שתיים*'),[scriptOpen,'','*שורה אחת*','---','*שורה שתיים*','',scriptClose].join('\n'));
  assert.equal(bareScript('  שורה אחת \n\nשורה שתיים'),'שורה אחת\n\nשורה שתיים');
  assert.equal(packed.script,true);
  assert.equal(packed.actionQuote,'תבוא כשקר.   תגמור את הקיץ יבש.');
  assert.equal(packPageReply({script,message:tail,business:'',action:'שורה שלא בתסריט',ownerNote:''}).actionQuote,null);
  assert.deepEqual(packPageReply({script:'',message:'איך קוראים לעסק?',business:'',action:'',ownerNote:''}),
    {text:'איך קוראים לעסק?',script:false,briefQuote:null,actionQuote:null,ownerNote:null});
});

test('the model reads this conversation without payment links, and learns the draft state from code',()=>{
  const history=[{role:'assistant',content:'פתיחה'},{role:'user',content:'מוסך https://evil.example/x'},
    {role:'assistant',content:dressScript(script)+'\n\n'+scriptEnd+tail},{role:'assistant',content:'590 ₪.\nhttps://front.test/noa-order#w=tok.sig\nהתסריט שאישרת הוא זה שנפיק.'},
    {role:'user',content:'שילמתי'}];
  const turns=pageTurns(history);
  assert.equal(turns[0].role,'user');
  assert.deepEqual(turns.map(t=>t.role),['user','assistant','user','assistant','user']);
  const read=turns.map(t=>t.content).join('\n');
  assert.doesNotMatch(read,/evil\.example|noa-order|\u2063/u);
  // Her own earlier script comes back to her as plain words: no frame and no stars to imitate.
  assert.ok(turns[3].content.startsWith(script+'\n\n'+tail));
  assert.ok(!read.includes('*') && !read.includes(scriptOpen) && !read.includes(scriptClose));
  // A script sent before the frame existed reads exactly the same.
  assert.equal(pageTurns([{role:'user',content:'מוסך'},{role:'assistant',content:script+'\n\n'+scriptEnd+tail}])[1].content,script+'\n\n'+tail);
  assert.match(pageStatus(history,{draftCode:'AB12CD34EF'}),/תסריט לאישור: נשלח[^\n]+כותב ״מאשר״[^\n]+קוד הטיוטה AB12CD34EF נשאר בתוקף[\s\S]+כבר נשלח/u);
  assert.match(pageStatus([{role:'user',content:'היי'}]),/עוד לא נשלח, ולכן אין עדיין מה לאשר\.[\s\S]+קישור תשלום: עוד לא נשלח\.\n• צורת התסריט בשיחה הזאת: ״[^״]+״\. [^\n]+\n• ההודעה שאחרי התסריט הפעם, ״[^״]+״: [^\n]+\.$/u);
});

test('end-to-end: the page brain talks, code stores the draft, a plain approval gets the link and the order holds only the script',async()=>{
  assert.equal(await say(site),'מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?');
  assert.equal(pageCalls[0].model,'anthropic/claude-opus-5.6');
  assert.deepEqual(pageCalls[0].messages.slice(0,2).map(m=>m.role),['system','system']);
  assert.match(pageCalls[0].messages[0].content,/^את נועה\./u);
  assert.match(pageCalls[0].messages[1].content,/תסריט לאישור: עוד לא נשלח/u);
  assert.equal(pageCalls[0].messages.at(-1).content,'מוסך האחים כהן');

  model=scripted;
  const draftMessage=await say('מיזוג לרכב. כולם נזכרים רק ביולי');
  assert.equal(draftMessage,dressScript(script)+'\n\n'+scriptEnd+tail);
  const draft=await lastDraft();
  assert.match(draft.noa_draft_code,/^[0-9A-F]{10}$/u);
  assert.equal(draft.noa_brief_quote,'מיזוג לרכב');
  assert.equal(draft.noa_action_quote,'תבוא כשקר. תגמור את הקיץ יבש.');
  assert.deepEqual([draft.noa_sales_review.stage,draft.noa_sales_review.engine],['flow','page']);

  // An objection is answered by the model, which is told that the word itself approves and that the old code still holds.
  model=payload=>{
    assert.match(payload.messages[1].content,new RegExp('כותב ״מאשר״[^\\n]+קוד הטיוטה '+draft.noa_draft_code+' נשאר בתוקף','u'));
    return page({message:'590 זה כסף. עד עכשיו עליתי לך אפס, והתסריט כבר אצלך. כתוב לי ״מאשר״, והקישור אצלך מיד.'});
  };
  assert.match(await say('יקר לי'),/כתוב לי ״מאשר״/u);
  // After she has answered, a bare yes is hers to read and sends no link.
  model=()=>page({message:'כתוב לי ״מאשר״, והקישור אצלך מיד.'});
  assert.doesNotMatch(await say('כן'),/https?:/u);
  assert.equal((await sql('SELECT count(*)::int AS n FROM wa_checkout_links'))[0].n,0);

  const approved=await say('מאשר את התסריט '+draft.noa_draft_code);
  assert.match(approved,/^590 ₪ במקום 990 ₪ לעשרת העסקים הראשונים/u);
  const token=approved.match(/#w=([^\s]+)/u)?.[1];
  assert.ok(token);
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  assert.equal(opened.order.brief.approved_script,script);
  assert.equal(opened.order.brief.business_type,'מיזוג לרכב');
  assert.equal(opened.order.brief.call_to_action,'תבוא כשקר. תגמור את הקיץ יבש.');
  assert.equal(legacyCalls.length,0);

  // A second customer approves with the plain word, right after the script.
  model=scripted;
  await say(site,b);
  assert.match(await say('מאשר',b),/#w=[^\s]+\nהתסריט שאישרת הוא זה שנפיק\.$/u);
});

test('a customer Noa sent to the site comes back into the same conversation, and the link she sent stays readable to her',async()=>{
  model=()=>page({message:'בטח: '+siteLink()+'. אני כאן כשתחזור.'});
  await say(site);
  assert.equal(await say('יש לכם אתר?'),'בטח: https://front.test/noa?from=chat. אני כאן כשתחזור.');
  const before=(await sql('SELECT noa_route_id,noa_channel FROM wa_chats WHERE contact_id=$1',[a]))[0];
  assert.ok(before.noa_route_id);
  // The landing page gives such a visitor this greeting to send; it is not a new source and opens no new conversation.
  model=payload=>{
    const read=JSON.stringify(payload.messages);
    assert.ok(read.includes('https://front.test/noa?from=chat') && read.includes('יש לכם אתר?') && read.includes('חזרתי מהאתר.'));
    return page({message:'ברוך השב. ממשיכים מאיפה שעצרנו.'});
  };
  assert.equal(await say('היי נועה, חזרתי מהאתר.'),'ברוך השב. ממשיכים מאיפה שעצרנו.');
  assert.deepEqual((await sql('SELECT noa_route_id,noa_channel FROM wa_chats WHERE contact_id=$1',[a]))[0],before);
  assert.equal(await say('היי נועה, חזרתי מהאתר. העסק שלי: מוסך האחים כהן'),'ברוך השב. ממשיכים מאיפה שעצרנו.');
  assert.deepEqual((await sql('SELECT noa_route_id,noa_channel FROM wa_chats WHERE contact_id=$1',[a]))[0],before);
});

test('a sentence the customer already read from her is rewritten once, and never sends the chat to the old flow',async()=>{
  const said='אחרי התשלום אין ביטול, כי ברגע שאישרת אני כבר בהפקה';
  const history=[{role:'user',content:'מוסך'},{role:'assistant',content:dressScript(script)+'\n\n'+scriptEnd+tail},
    {role:'user',content:'אפשר לבטל?'},{role:'assistant',content:said+'. בגלל זה קוראים קודם.'}];
  assert.match(pageRepeats({message:said+'! מה עוד?'},history)[0],/כבר כתבת ללקוח[\s\S]+במילים אחרות/u);
  // Short lines, the question after a script, the approval line and a line of her own script are not repeats.
  for (const message of ['בגלל זה קוראים קודם.','עמד בציפיות? כתוב לי ״מאשר״ והקישור אצלך.','כתוב לי: מאשר את התסריט AB12CD34EF',
    'מוסך האחים כהן. מיזוג לרכב. '+script.split('\n')[2]]) assert.deepEqual(pageRepeats({message},history),[],message);
  assert.deepEqual(pageRepeats({message:said},[{role:'user',content:'היי'}]),[]);

  // End to end: the same question in other words gets the same fact in other words.
  model=()=>page({message:said+'. לא אהבת? לא שילמת.'});
  await say(site);
  const calls=pageCalls.length;
  model=payload=>payload.messages.at(-1).role==='system' && /כבר כתבת ללקוח/u.test(payload.messages.at(-1).content)
    ? page({message:'אין החזר אחרי תשלום. את ההחלטה אתה מקבל עם התסריט מול העיניים.'})
    : page({message:said+'. לא אהבת? לא שילמת.'});
  assert.equal(await say('רגע, ואם אתחרט, מחזירים לי את הכסף?'),'אין החזר אחרי תשלום. את ההחלטה אתה מקבל עם התסריט מול העיניים.');
  assert.equal(pageCalls.length,calls+2);
  // A model that repeats itself again is still her answer: the reply goes out and the chat stays with the page brain.
  model=()=>page({message:'אין החזר אחרי תשלום. את ההחלטה אתה מקבל עם התסריט מול העיניים.'});
  assert.equal(await say('אז אין שום החזר?'),'אין החזר אחרי תשלום. את ההחלטה אתה מקבל עם התסריט מול העיניים.');
  const [row]=await sql(`SELECT noa_sales_review FROM wa_messages WHERE direction='out' ORDER BY created_at DESC LIMIT 1`);
  assert.equal(row.noa_sales_review?.engine,'page');
});

test('an invented payment link never leaves: one correction, then the existing flow answers',async()=>{
  model=()=>page({message:'הנה הקישור לתשלום: https://pay.example/590'});
  const reply=await say(site);
  assert.equal(pageCalls.length,2);
  assert.match(pageCalls[1].messages.at(-1).content,/לא נשלחה ללקוח/u);
  assert.doesNotMatch(reply,/pay\.example/u);
  assert.ok(reply.length>0);
  const [row]=await sql(`SELECT noa_sales_review FROM wa_messages WHERE direction='out' ORDER BY created_at DESC LIMIT 1`);
  assert.notEqual(row.noa_sales_review?.engine,'page');
});

test('a model outage falls back to the backup model and then to the existing flow',async()=>{
  model=()=>Response.json({error:'down'},{status:503});
  const reply=await say(site);
  assert.deepEqual(pageCalls.map(c=>c.model),['anthropic/claude-opus-5.6','anthropic/claude-sonnet-5.6']);
  assert.ok(reply.length>0);
});

test('a request the studio must handle reaches the owner, and the switch turns the page brain off',async()=>{
  model=()=>page({message:'על יותר מפרסומת אחת אבדוק ואחזור אליך לכאן.',owner_note:'הלקוח רוצה יותר מפרסומת אחת וצריך לשלוח לו קישור'});
  await say(site);
  const notes=await sql(`SELECT message FROM support_requests WHERE source='whatsapp'`);
  assert.equal(notes.length,1);
  assert.match(notes[0].message,/נועה מבקשת טיפול: הלקוח רוצה יותר מפרסומת אחת/u);
  delete process.env.NOA_BRAIN;
  const before=pageCalls.length;
  await say(site,b);
  assert.equal(pageCalls.length,before);
});

test('a lead Noa marks as serious reaches the owner with the whole conversation, once in an hour',async()=>{
  const made=[];
  const before=globalThis.fetch;
  globalThis.fetch=async(url,opts)=>{
    if (String(url).startsWith('https://hook.make.test/')) { made.push(Object.fromEntries(new URLSearchParams(opts.body))); return Response.json({ok:true}); }
    return before(url,opts);
  };
  await say(site);
  model=()=>page({message:'על שלושה סרטונים אבדוק ואחזור אליך לכאן.',
    owner_note:'ליד רציני: מוסך, רוצה שלושה סרטונים שמתבססים על האתר שלו'});
  await say('יש לי אתר https://www.example-garage.co.il ואני רוצה שלושה סרטונים שמתבססים עליו');
  const leads=await sql(`SELECT message FROM support_requests WHERE source='whatsapp'`);
  assert.equal(leads.length,1);
  const text=leads[0].message;
  assert.ok(text.startsWith('פניית וואטסאפ שדורשת טיפול\nטלפון: '+a+'\n'+leadSubject+'\nנועה: מוסך, רוצה שלושה סרטונים שמתבססים על האתר שלו\n'),text);
  assert.ok(!text.includes('נועה מבקשת טיפול'));
  const chat=text.slice(text.indexOf('השיחה:\n'));
  assert.match(chat,/^השיחה:\nלקוח: [^\n]*מוסך האחים כהן/u);
  assert.ok(chat.includes('נועה: מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'));
  assert.ok(chat.includes('לקוח: יש לי אתר https://www.example-garage.co.il ואני רוצה שלושה סרטונים'));
  assert.ok(chat.trimEnd().endsWith('נועה: על שלושה סרטונים אבדוק ואחזור אליך לכאן.'));
  // The email the owner gets holds all of it, though other requests are cut at 2,400 characters.
  assert.equal(made.length,1);
  assert.equal(made[0].message,text);
  // She marks the same lead again a minute later: the owner is not written to twice.
  await say('ומתי תחזרו אליי?');
  assert.equal((await sql(`SELECT 1 FROM support_requests WHERE source='whatsapp'`)).length,1);
  // An hour on, a new alert carries the conversation as it stands then.
  await sql(`UPDATE support_requests SET created_at=now()-interval '61 minutes'`);
  await say('שלחתי לכם גם את התוכנית המלאה');
  const again=await sql(`SELECT message FROM support_requests WHERE source='whatsapp' ORDER BY id`);
  assert.equal(again.length,2);
  assert.ok(again[1].message.includes('לקוח: שלחתי לכם גם את התוכנית המלאה'));
});

test('the lead mark is read only at the start of the note, and the conversation is written out for the owner',()=>{
  assert.equal(isLeadNote('ליד רציני: רוצה שיחה'),true);
  assert.equal(isLeadNote('  ליד רציני - רוצה שיחה'),true);
  assert.equal(isLeadNote('הלקוח רוצה יותר מפרסומת אחת'),false);
  assert.equal(isLeadNote('לא ליד רציני'),false);
  assert.equal(isLeadNote(''),false);
  assert.equal(leadNoteText('ליד רציני: רוצה שיחה'),'רוצה שיחה');
  assert.equal(leadNoteText('ליד רציני'),'');
  // The page teaches her the mark, in the field the customer never sees.
  assert.match(pageText(),/owner_note: [^\n]*פתחי את המשפט במילים ״ליד רציני:״/u);
  const told=leadTranscript([
    {role:'user',content:'העסק שלי: טיולי מרפא. האתר: https://www.example-tours.co.il/plan?id=7'},
    {role:'assistant',content:dressScript('שורה ראשונה\nשורה שנייה')+'\n\n'+scriptEnd+'עמד בציפיות?'},
    {role:'assistant',content:'590 ₪.\n'+cfg.siteUrl+'/noa-order#w=secret-token\nהתסריט שאישרת הוא זה שנפיק.'},
    {role:'assistant',content:ownerMark+'כאן הסטודיו, ראיתי את האתר'},
  ],'אבדוק ואחזור אליך לכאן.');
  assert.equal(told,['לקוח: העסק שלי: טיולי מרפא. האתר: https://www.example-tours.co.il/plan?id=7',
    'נועה: תסריט:\nשורה ראשונה\nשורה שנייה\nעמד בציפיות?','נועה: 590 ₪.\n[קישור תשלום]\nהתסריט שאישרת הוא זה שנפיק.',
    'הסטודיו: כאן הסטודיו, ראיתי את האתר','נועה: אבדוק ואחזור אליך לכאן.'].join('\n'));
  assert.ok(!told.includes('secret-token') && !told.includes('*') && !told.includes(scriptOpen) && !told.includes(scriptEnd));
  // A very long conversation keeps its end and says that its beginning was cut.
  const long=leadTranscript(Array.from({length:30},(_, i)=>({role:i%2?'assistant':'user',content:'הודעה '+i+' '+'מילה '.repeat(120)})));
  assert.ok(long.length<6600 && long.startsWith('[תחילת השיחה קוצרה]\n') && long.includes('הודעה 29 ') && !long.includes('הודעה 0 '));
});

test('customer pages name the studio and never the owner, and asking for the studio still reaches a person',async()=>{
  const {readFileSync}=await import('node:fs');
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
  for (const file of ['noa-order.html','noa.html','assets/front.js','assets/noa/show/order.js','assets/noa/show/portal.js',
    'assets/noa/show/workshop.js','noa-3.html','assets/noa/show/three.js','assets/noa/revenue-v17/landing.js','assets/noa/noa-v2.js','terms.html','privacy.html','index.html'])
    assert.doesNotMatch(read(file).replaceAll('שאלון',''),/אלון|גרבר/u,file);
  // The portal's ready-made WhatsApp lines hand the chat to a person, as the lines with the name did.
  assert.equal(handoffReason('אשמח לדבר עם הסטודיו לגבי הזמנה FR-AB12-CD34'),'requested_human');
  assert.equal(handoffReason('תעבירי אותי לסטודיו'),'requested_human');
  assert.equal(handoffReason('אני רוצה לדבר עם אלון בבקשה'),'requested_human');
  // A customer whose own business is a studio is not asking for a person.
  assert.equal(handoffReason('יש לי סטודיו ליוגה ואני רוצה פרסומת'),null);
  assert.equal(handoffReason('הסטודיו שלי בנשר, מה המחיר?'),null);
});

test('the owner hears when a customer takes one of the last two launch places, once per customer',async()=>{
  const limit=cfg.noa.launchBusinessLimit, third='972500008103', fourth='972500008104';
  const alerts=async()=>(await sql(`SELECT message FROM support_requests WHERE source='whatsapp' ORDER BY id`)).map(r=>r.message);
  const approve=async from=>{ model=scripted; await say(site,from); return say('מאשר',from); };
  cfg.noa.launchBusinessLimit=4;
  try {
    assert.match(await approve(a),/#w=/u);
    assert.deepEqual(await alerts(),[]);
    assert.match(await approve(b),/#w=/u);
    assert.equal((await alerts()).length,1);
    assert.match((await alerts())[0],/נשארו 2 מקומות השקה מתוך 4\. הלקוח הזה אישר תסריט וקיבל קישור תשלום\. זה הזמן לעצור את המודעות\./u);
    // The same customer approving again is not a new place.
    const code=(await lastDraft()).noa_draft_code;
    assert.match(await say('מאשר את התסריט '+code,b),/#w=/u);
    assert.equal((await alerts()).length,1);
    assert.match(await approve(third),/#w=/u);
    assert.match((await alerts())[1],/נשאר מקום השקה אחד מתוך 4\./u);
    assert.match(await approve(fourth),/#w=/u);
    assert.match((await alerts())[2],/כל 4 מקומות ההשקה תפוסים\. פונים חדשים מקבלים עכשיו הודעה שהמקומות תפוסים\./u);
    assert.equal((await alerts()).length,3);
  } finally { cfg.noa.launchBusinessLimit=limit; }
});

test('a quiet customer gets one follow-up after ten minutes: never two in a row, none when the chat is closed, two a day at most',async()=>{
  const tenMinutesPass=()=>sql(`UPDATE wa_messages SET created_at=created_at-interval '11 minutes',message_at=message_at-interval '11 minutes'`);
  const lastOut=async()=>(await sql(`SELECT body,noa_sales_review FROM wa_messages WHERE direction='out' ORDER BY created_at DESC LIMIT 1`))[0];
  await say(site);
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});
  await tenMinutesPass();
  let seen;
  model=payload=>{ seen=payload; return page({message:'בשורה אחת: מה הכי משתלם לך שיזמינו?'}); };
  assert.deepEqual(await remindQuietNoaChats(),{checked:1,sent:1});
  assert.match(seen.messages[1].content,/לא ענה כבר עשר דקות/u);
  assert.deepEqual(seen.messages.slice(-2).map(m=>[m.role,m.content]),
    [['assistant','מוסך האחים כהן. על מה הכי בא לך שיתקשרו יותר?'],['user','(שתיקה)']]);
  assert.equal(sent.at(-1).text.body,'בשורה אחת: מה הכי משתלם לך שיזמינו?');
  assert.equal((await lastOut()).noa_sales_review.kind,'reminder');

  // A follow-up that got no answer is the last word.
  await tenMinutesPass();
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});

  // The customer answers, goes quiet again, and the model judges the chat closed: nothing is sent.
  model=()=>page({message:'מיזוג. כותבת.'});
  await say('מיזוג לרכב');
  await tenMinutesPass();
  model=()=>page({});
  const before=sent.length;
  assert.deepEqual(await remindQuietNoaChats(),{checked:1,sent:0});
  assert.equal(sent.length,before);

  // A second follow-up the same day is the last one.
  model=()=>page({message:'כותבת.'});
  await say('אז מה עם התסריט');
  await tenMinutesPass();
  model=()=>page({script,message:tail,business:'מיזוג לרכב',call_to_action:'תבוא כשקר. תגמור את הקיץ יבש.'});
  assert.deepEqual(await remindQuietNoaChats(),{checked:1,sent:1});
  const follow=await lastOut();
  assert.equal(follow.body,dressScript(script)+'\n\n'+scriptEnd+tail);
  assert.equal(follow.noa_sales_review.kind,'reminder');
  assert.match((await lastDraft()).noa_draft_code,/^[0-9A-F]{10}$/u);
  model=()=>page({message:'כותבת.'});
  await say('רגע');
  await tenMinutesPass();
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});
});

test('no follow-up for a customer who answered, paid, or asked to stop, or when follow-ups are switched off',async()=>{
  const tenMinutesPass=()=>sql(`UPDATE wa_messages SET created_at=created_at-interval '11 minutes',message_at=message_at-interval '11 minutes'`);
  model=scripted;
  await say(site);
  const approved=await say('מאשר');
  const token=approved.match(/#w=([^\s]+)/u)?.[1];
  const opened=(await req(redeem,'/api/whatsapp/checkout',{token,product:'noa_590'})).data;
  await tenMinutesPass();
  process.env.NOA_REMINDERS='off';
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});
  delete process.env.NOA_REMINDERS;
  await sql(`UPDATE orders SET status='pending' WHERE order_id=$1`,[opened.order_id]);
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});
  await sql(`UPDATE orders SET status='created' WHERE order_id=$1`,[opened.order_id]);
  await sql(`UPDATE wa_chats SET opted_out_at=now()`);
  assert.deepEqual(await remindQuietNoaChats(),{checked:0,sent:0});
  await sql(`UPDATE wa_chats SET opted_out_at=NULL`);
  model=()=>page({message:'התסריט שלך מחכה בקישור.'});
  assert.deepEqual(await remindQuietNoaChats(),{checked:1,sent:1});
});
