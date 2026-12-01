// Explicit owner-authorized QA only. Secrets arrive on stdin, never command args or disk.
// Creates synthetic is_test chats with no phone/BSUID: tools cannot deliver to customers.
import {neon} from '@neondatabase/serverless';
import {createHmac} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
const line=await new Promise(resolve=>{const r=createInterface({input:process.stdin});r.once('line',s=>{r.close();resolve(s);});});
const cfg=JSON.parse(line);
const sql=neon(cfg.databaseUrl);
const scenarios=JSON.parse(await readFile(new URL('../docs/whatsapp/qa-scenarios.json',import.meta.url),'utf8'));
const results=[];
const out=cfg.output;
await mkdir(out,{recursive:true});
const cap=contact=>{const p=Buffer.from(JSON.stringify({e:'production',c:contact,x:Date.now()+86400000})).toString('base64url');return p+'.'+createHmac('sha256',cfg.replySecret).update('sales-v1:'+p).digest('hex');};

async function connect(contact){
  const ws=new WebSocket('wss://api.elevenlabs.io/v1/convai/conversation?agent_id='+encodeURIComponent(cfg.agentId)+'&branch_id='+encodeURIComponent(cfg.branchId));
  const log=[];let conv=null, active=null, greeting=false;
  const ready=new Promise((resolve,reject)=>{
    const t=setTimeout(()=>reject(Error('initialization_timeout')),30000);
    ws.onopen=()=>ws.send(JSON.stringify({type:'conversation_initiation_client_data',branch_id:cfg.branchId,user_id:contact,
      dynamic_variables:{front_qa:'true',secret__front_sales_context:cap(contact)}}));
    ws.onerror=e=>{clearTimeout(t);reject(Error('websocket_error'));active?.reject(Error('websocket_error'));};
    ws.onclose=e=>{clearTimeout(t);reject(Error('closed_'+e.code+': '+e.reason));if(active)active.reject(Error('closed_'+e.code+': '+e.reason));};
    ws.onmessage=({data})=>{
      const e=JSON.parse(data);
      if(e.type==='ping'){ws.send(JSON.stringify({type:'pong',event_id:e.ping_event.event_id}));return;}
      if(e.type==='conversation_initiation_metadata'){
        conv=e.conversation_initiation_metadata_event.conversation_id;
        log.push({type:e.type,metadata:e.conversation_initiation_metadata_event});
      }
      if(e.type==='agent_response'){
        const text=e.agent_response_event.agent_response;
        // agent_response is the full text-only response, not a token delta.
        if(active){const a=active;active=null;clearTimeout(a.timer);a.resolve(text);}
        else {log.push({role:'greeting',text});greeting=true;}
      }
      if(e.type==='agent_response_complete'){
        if(active){const a=active;active=null;clearTimeout(a.timer);a.resolve(a.parts.join('\n\n'));}
        else if(conv){clearTimeout(t);resolve();}
      }
      if(e.type==='error'){log.push({type:e.type,error:e.error||e.message});}
    };
    // Some provider versions omit a completion signal for the fixed first message.
    const watch=setInterval(()=>{if(greeting&&conv){clearInterval(watch);clearTimeout(t);resolve();}},100);
    setTimeout(()=>clearInterval(watch),31000).unref();
  });
  await ready;
  return {conv,log,close:()=>ws.close(),send:text=>new Promise((resolve,reject)=>{
    active={parts:[],resolve,reject,timer:setTimeout(()=>{active=null;reject(Error('turn_timeout'));},120000)};
    ws.send(JSON.stringify({type:'user_message',text}));
  })};
}
async function run(s,i){
  const contact='internal-qa-v2-'+cfg.run+'-'+s.id;
  const result={qa:true,run:cfg.run,scenario:s.title,scenario_id:s.id,contact_id:contact,branch_id:cfg.branchId,conversations:[],transcript:[],started_at:new Date().toISOString()};
  let client;
  try{
    console.log(JSON.stringify({run:cfg.run,scenario:s.id,stage:'prepare_qa_record'}));
    await sql`INSERT INTO wa_chats(environment,contact_id,last_inbound_at,is_test) VALUES ('production',${contact},now(),true) ON CONFLICT DO NOTHING`;
    const check=await sql`SELECT phone,bsuid,is_test FROM wa_chats WHERE environment='production' AND contact_id=${contact}`;
    if(!check[0]?.is_test||check[0].phone||check[0].bsuid)throw Error('unsafe_qa_recipient');
    console.log(JSON.stringify({run:cfg.run,scenario:s.id,stage:'connect'}));
    client=await connect(contact);result.conversations.push(client.conv);
    console.log(JSON.stringify({run:cfg.run,scenario:s.id,stage:'connected',conversation:client.conv}));
    for(let turn=0;turn<s.messages.length;turn++){
      if(s.reconnect_before===turn){client.close();client=await connect(contact);result.conversations.push(client.conv);result.transcript.push({role:'note',text:'QA: new provider conversation; same saved customer card, returning-customer memory test.'});}
      const text=s.messages[turn],id=contact+'-'+turn;
      await sql`UPDATE wa_chats SET last_inbound_at=now(),updated_at=now() WHERE environment='production' AND contact_id=${contact} AND is_test=true`;
      await sql`INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,is_test,conversation_id) VALUES ('production',${id},${contact},'in',${text},now(),'qa_websocket',true,${client.conv})`;
      result.transcript.push({role:'customer',text});
      const start=Date.now();const reply=await client.send(text);
      if(!reply)throw Error('empty_agent_reply');
      result.transcript.push({role:'agent',text:reply,latency_ms:Date.now()-start});
      await sql`INSERT INTO wa_messages(environment,id,contact_id,direction,body,message_at,status,is_test,conversation_id) VALUES ('production',${id+'-out'},${contact},'out',${reply},now(),'held_qa_websocket',true,${client.conv})`;
      await writeFile(out+'/'+s.id+'.json',JSON.stringify(result,null,2));
      console.log(JSON.stringify({run:cfg.run,scenario:s.id,turn:turn+1,reply,latency_ms:Date.now()-start}));
    }
    const cards=await sql`SELECT facts,analysis FROM wa_customers WHERE environment='production' AND contact_id=${contact}`;
    result.customer_card=cards[0];result.completed=true;
  }catch(e){result.error=String(e.message);console.log(JSON.stringify({scenario:s.id,error:result.error}));}
  finally{client?.close();result.finished_at=new Date().toISOString();await writeFile(out+'/'+s.id+'.json',JSON.stringify(result,null,2));results.push(result);}
}
const selected=cfg.only?scenarios.filter(s=>cfg.only.includes(s.id)):scenarios;
for(let n=0;n<selected.length;n+=3)await Promise.all(selected.slice(n,n+3).map(run));
await writeFile(out+'/all.json',JSON.stringify(results,null,2));
console.log(JSON.stringify({done:true,run:cfg.run,completed:results.filter(r=>r.completed).length,total:results.length}));
process.exitCode=results.every(r=>r.completed)?0:1;
