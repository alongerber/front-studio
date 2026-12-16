import { FOLLOWUP_CONSENT_NOTICE, FOLLOWUP_NOTICE_SCOPE, followupSignal, generateNoaFollowup } from './noa-followup-rules.js';
import { cancelNoaFollowup, followupConsentCandidate, reanchorNoaFollowup, runNoaFollowups, scheduleNoaFollowup } from './noa-followup-store.js';
import { sendNoaTypingIndicator } from './noa-typing.js';
import { revenueRoute } from './noa-revenue-policy.js';
import { revenueTurn, reserveRevenueModelCall } from './noa-revenue-live.js';
import { noaEntry, referralOffer } from './noa-channel.js';
import { generateNoaReply } from './noa-agent.js';
import { createHmac } from 'node:crypto';
import { q, one, transaction } from './db.js';
import { cfg } from './config.js';
import { httpError, safeEqual, sha256, uuid } from './util.js';
import { saveSupport, flushSupport } from './support.js';
import { workshopState, workshopTurn } from './noa-workshop.js';
import { activeNoaWorkshop, createCheckoutLink, ensureCustomer, salesToken } from './wa-sales.js';

const DAY = 86400000;
const deliveryProbe = 'בדיקת מסירה לנועה — מה מחיר הסרטון?';
const env = () => cfg.environment;
const setting = key => process.env['WA_' + key] || '';
const mode = () => ['qa', 'live'].includes(setting('MODE')) ? setting('MODE') : 'off';
const finiteText = (s, max = 300) => typeof s === 'string' && s.length > 0 && s.length <= max ? s : null;
const timestamp = value => {
  const n = Number(value) * 1000;
  return Number.isFinite(n) && n > 0 && n <= Date.now() + 300000 ? new Date(n).toISOString() : null;
};

export async function signedJson(request, secret, header, version, tolerance, limit) {
  if (!secret) throw httpError(503, 'channel_not_configured');
  const parts = Object.fromEntries((request.headers.get(header) || '').split(',').map(v => v.trim().split('=')));
  if (!/^\d+$/.test(parts.t || '') || !/^[a-f0-9]{64}$/.test(parts[version] || '') ||
      Math.abs(Date.now() / 1000 - Number(parts.t)) > tolerance) throw httpError(401, 'bad_signature');
  const reader = request.body?.getReader();
  if (!reader) throw httpError(400, 'empty_body');
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw httpError(413, 'payload_too_large'); }
    chunks.push(Buffer.from(value));
  }
  const raw = Buffer.concat(chunks);
  const mac = createHmac('sha256', secret).update(parts.t + '.').update(raw).digest('hex');
  if (!safeEqual(mac, parts[version])) throw httpError(401, 'bad_signature');
  try { return JSON.parse(raw.toString('utf8')); } catch { throw httpError(400, 'invalid_json'); }
}

function metaConfigured() {
  return setting('META_TOKEN') && /^\d+$/.test(setting('PHONE_ID'));
}

function configuredForSending() {
  const url = setting('ELEVENLABS_INBOUND_URL');
  return /^https:\/\/api(?:\.us|\.eu)?\.elevenlabs\.io\/v1\/convai\/api-integrations\/custom_channel\/triggers\/[A-Za-z0-9_-]+\/async_message$/.test(url) &&
    setting('ELEVENLABS_INBOUND_SECRET') && metaConfigured();
}

async function chat(contact) {
  return one('SELECT * FROM wa_chats WHERE environment = $1 AND contact_id = $2', [env(), contact]);
}
function allowed(c) {
  return c && !!(c.phone || c.bsuid) && mode() !== 'off' && (mode() === 'live' || c.is_test) &&
    (!c.paused_until || new Date(c.paused_until).getTime() <= Date.now()) &&
    c.last_inbound_at && Date.now() - new Date(c.last_inbound_at).getTime() < DAY;
}

async function alertOwner(c, id, message) {
  if (!c || c.is_test) return;
  // Existing owner-only support route: no customer email or fabricated order is created.
  const saved = await saveSupport({ clientRef: 'wa:' + sha256(id), email: '',
    message: 'פניית וואטסאפ שדורשת טיפול\nטלפון: ' + (c.phone || 'מזהה וואטסאפ') + '\n' + message,
    phone: c.phone, name: null, source: 'whatsapp', kind: 'support', isTest: false });
  if (saved && !saved.duplicate) await flushSupport({ id: saved.id });
}

async function recordIncoming(m) {
  const id = finiteText(m.id), phone = finiteText(m.from, 30), bsuid = finiteText(m.from_user_id, 100);
  const contact = bsuid || phone, at = timestamp(m.timestamp);
  if (!id || !contact || !at || (phone && !/^\d+$/.test(phone))) return null;
  const body = m.type === 'text' ? finiteText(m.text?.body, 4096) : null;
  const isTest = !!(body && setting('QA_START_CODE') && body.startsWith(setting('QA_START_CODE')));
  await q(`INSERT INTO wa_chats (environment, contact_id, phone, bsuid, last_inbound_at, is_test)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (environment,contact_id) DO UPDATE SET
    phone = COALESCE(EXCLUDED.phone,wa_chats.phone), bsuid = COALESCE(EXCLUDED.bsuid,wa_chats.bsuid),
    last_inbound_at = GREATEST(wa_chats.last_inbound_at,EXCLUDED.last_inbound_at),
    is_test = wa_chats.is_test OR EXCLUDED.is_test, updated_at = now()`, [env(), contact, phone, bsuid, at, isTest]);
  const c = await chat(contact);
  await ensureCustomer(contact);
  const status = !body ? 'unsupported' : allowed(c) ? 'received' : 'ignored';
  const probe=body === deliveryProbe;
  const offer=probe ? 'noa_test' : referralOffer(m.referral);
  const source=probe ? 'site_ad' : offer==='noa' ? 'wa_ad' : offer==='noa_post' ? 'wa_direct' : offer || body?.startsWith(perfumeSource) ? null : noaEntry(body || '')?.channel || c.noa_channel;
  const handoff=noaEntry(body||'')?.handoff;
  const referralAd=offer==='noa' && m.referral?.source_type==='ad' && /^\d{5,22}$/.test(String(m.referral.source_id||'')) ? String(m.referral.source_id) : null;
  await q(`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test,entry_offer,noa_channel,noa_ad,noa_ad_source,noa_handoff_code)
    VALUES ($1,$2,$3,'in',$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`, [env(), id, contact, body, at, status, c.is_test || probe,offer,source,referralAd||handoff?.ad||null,referralAd?'meta_referral':handoff?.ad?'tagged':null,handoff?.code||null]);
  if (status === 'unsupported') await alertOwner(c, id, 'התקבלה הודעת מדיה. הסוכנת מחוברת כרגע לטקסט בלבד.');
  return contact;
}

const perfumeSource='היי, ראיתי את פרסומת הטונה. העסק שלי:';

const followupEnabled=()=>cfg.environment==='production'&&process.env.WA_NOA_FOLLOWUP_ENABLED==='true'
  &&process.env.NOA_REVENUE_ROUTING==='live'&&mode()==='live'&&metaConfigured();
export async function flushNoaReminders() {
  if(!followupEnabled())return {enabled:false,attempted:0,counts:{}};
  return {enabled:true,...await runNoaFollowups(env(),{draft:(state,plan,{exchange})=>generateNoaFollowup(state,plan,{beforeCall:reserveRevenueModelCall,exchange}),send:async (recipient,text)=>{
    let response,data;
    try{
      response=await fetch('https://graph.facebook.com/v25.0/'+setting('PHONE_ID')+'/messages',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(7800),
        headers:{authorization:'Bearer '+setting('META_TOKEN'),'content-type':'application/json'},
        body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',
         ...(recipient.phone?{to:recipient.phone}:{recipient:recipient.bsuid}),type:'text',text:{body:text,preview_url:false}})});
      data=await response.json();
    }catch{return {status:'uncertain'};}
    const providerId=finiteText(data?.messages?.[0]?.id);
    return response.ok&&providerId?{status:'sent',providerId}:{status:response.ok?'uncertain':'failed'};
  }})};
}

async function routeNoa(c, m) {
  const body=m.body.trim();
  const pilot=c.is_test && c.noa_pilot_eligible;
  const start=pilot && body==='בדיקת נועה';
  const stop=pilot && c.noa_pilot_active && body==='סיימתי בדיקה';
  const entry = noaEntry(body);
  const chooseNoa = /^(?:(?:עם |של |את )?נועה|590(?: *₪)?)[.! ]*$/u.test(body);
  const choosePerfume = /^(?:הבושם|הטונה|פרסומת הבושם|1,?290(?: *₪)?)[.! ]*$/u.test(body);
  const fromNoa = !choosePerfume && m.entry_offer !== 'perfume' && (entry || chooseNoa || ['noa','noa_post'].includes(m.entry_offer));
  const fromPerfume = choosePerfume || m.entry_offer === 'perfume' || (!fromNoa && body.startsWith(perfumeSource));
  const priceOnly = /^(?:היי[, ]+)?(?:כמה (?:זה )?עולה(?: הסרטון| סרטון)?|מה המחיר)[?!. ]*$/u.test(body);
  if (!start && !fromNoa && !fromPerfume && !c.noa_route_id && !c.noa_pilot_active) {
    // A normal wa.me link carries no referral after someone deletes the suggested message.
    // A generic price question cannot safely pick a product on a shared business number.
    let recentPerfume;
    if (priceOnly && !m.entry_offer && c.conversation_id) {
      recentPerfume = await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2
        AND direction='in' AND conversation_id=$3 AND status='replied'
        AND message_at BETWEEN $4::timestamptz - interval '30 minutes' AND $4::timestamptz
        AND (entry_offer='perfume' OR body LIKE $5 OR body IN ('הבושם','הטונה')) LIMIT 1`,
        [env(),c.contact_id,c.conversation_id,m.message_at,perfumeSource+'%']);
    }
    if (m.entry_offer === 'unidentified' || (priceOnly && !recentPerfume)) {
      const conv = 'offer-choice-' + m.id;
      await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3 WHERE environment=$1 AND id=$2",[env(),m.id,conv]);
      await deliverText(c,[m.id],conv,'איזה סרטון ראית? אפשר לכתוב ״נועה״ לסרטון ב־590 ₪ או ״הבושם״ להפקה ב־1,290 ₪.',true);
      return true;
    }
    return false;
  }
  if (fromPerfume && !c.noa_route_id && !c.noa_pilot_active) return false;
  const channel = m.entry_offer === 'noa' ? 'wa_ad' : m.entry_offer === 'noa_post' ? 'wa_direct' : entry?.channel || c.noa_channel || 'wa_direct';
  const returnToStudio=stop || fromPerfume;
  let route=c.noa_route_id;
  if (!route || returnToStudio || (fromNoa && c.noa_channel && c.noa_channel !== channel) || (start && !c.noa_pilot_active)) {
    route='noa-v2-'+uuid();
    const next=returnToStudio?null:route;
    await transaction([
      {text:`UPDATE wa_chats SET noa_route_id=$3,noa_pilot_active=$4,noa_channel=$5,noa_route_changed_at=now(),
        conversation_id=NULL,conversation_started_at=NULL WHERE environment=$1 AND contact_id=$2`,
      params:[env(),c.contact_id,next,!returnToStudio && (start || !!c.noa_pilot_active),returnToStudio ? null : channel]},
      {text:`UPDATE wa_messages SET status='held',error='offer_changed' WHERE environment=$1 AND contact_id=$2
        AND direction='in' AND status IN ('dispatching','queued','uncertain') AND id<>$3`,params:[env(),c.contact_id,m.id]}
    ]);
  }
  if(fromPerfume) return false;
  const reminderSignal=followupSignal(body);
  const canFollowup=followupEnabled()&&!c.is_test&&revenueRoute(c);
  if(canFollowup&&reminderSignal==='stop')await cancelNoaFollowup(env(),c.contact_id);
  if(canFollowup&&reminderSignal==='consent'){
    const eligible=await followupConsentCandidate(env(),c.contact_id,route);
    const text=eligible?'קיבלתי אישור לתזכורת אחת לגבי הסרטון אם נעצור כאן. אם תכתוב עוד, אבטל את התזכורת על ההודעה הישנה. אפשר גם לכתוב ״בלי תזכורת״.'
      :'אין כרגע תזכורת חדשה שאפשר לתזמן לשיחה הזו.';
    await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3,noa_channel=$4 WHERE environment=$1 AND id=$2",[env(),m.id,route,channel]);
    const delivered=await deliverText(c,[m.id],route,text,true);
    if(eligible&&(delivered.accepted||delivered.duplicate))await scheduleNoaFollowup(env(),c,route,m);
    return true;
  }
  if(canFollowup&&/^(?:בלי תזכורת|בטל(?:י)? תזכורת|לא להזכיר|אל תזכירי)[.!? ]*$/u.test(body)){
    await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3,noa_channel=$4 WHERE environment=$1 AND id=$2",[env(),m.id,route,channel]);
    await deliverText(c,[m.id],route,'לא תישלח תזכורת לגבי הסרטון.',true);
    return true;
  }
  let text;
  let opening = false, followupReplyKind=null;
  // The answer “Noa” chooses a product; recover what the customer originally asked about it.
  const choice = chooseNoa && !c.noa_route_id ? await one(`SELECT body FROM wa_messages
    WHERE environment=$1 AND contact_id=$2 AND direction='in' AND status='replied'
    AND conversation_id LIKE 'offer-choice-%' AND message_at BETWEEN $3::timestamptz - interval '1 day' AND $3
    ORDER BY message_at DESC,created_at DESC LIMIT 1`, [env(),c.contact_id,m.message_at]) : null;
  const customerMessage = chooseNoa ? choice?.body || 'אשמח לשמוע על הסרטון של נועה.'
    : entry ? (entry.handoff?.body||body).slice(entry.prefix.length).trim() || 'הגעתי לנועה כדי לקבל פתיחה לעסק שלי.' : body;
  if(stop) text='סיימנו את הבדיקה. חזרנו לשיחה הרגילה של FRONT.';
  else if(start) text='נועה כאן. מה העסק שלך מוכר?';
  else if(revenueRoute(c)) {
    const result=await revenueTurn({contact:c,route,channel,message:m,input:customerMessage,business:'',onModelStart:async()=>{
      // Optional, new Noa route only. Do not emit a signal for deterministic responses,
      // repeated deliveries, paused conversations, or before actual model processing.
      if(process.env.WA_NOA_TYPING!=='true')return;
      const current=await chat(c.contact_id);
      if(!allowed(current)||current.noa_route_id!==route)return;
      const result=await sendNoaTypingIndicator({phoneId:setting('PHONE_ID'),token:setting('META_TOKEN'),messageId:m.id});
      if(result.attempted&&!result.accepted)console.info('[noa] typing signal unavailable');
    }});
    text=result.text; opening=result.kind==='script';
    if(canFollowup&&!result.error&&!reminderSignal&&['reply','script'].includes(result.kind))followupReplyKind=result.kind;
    // Offer permission at a meaningful step, not at a greeting. This notice is not a template for sales replies.
    const meaningful=opening||result.kind==='reply'&&/פתיח|תסריט|הטיוטה/u.test(text)&&
      /רוצה|בחינם|כתבתי|בוא|בחירה|[?]/u.test(text);
    if(followupReplyKind&&meaningful&&await followupConsentCandidate(env(),c.contact_id,route)){
      const prev=await one(`SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND conversation_id=$3
       AND direction='out' AND status='accepted' AND (strpos(body,$4)>0 OR body LIKE $5) LIMIT 1`,
       [env(),c.contact_id,route,FOLLOWUP_NOTICE_SCOPE,'%תזכורת אחת בוואטסאפ%']);
      if(!prev)text+='\n\n'+FOLLOWUP_CONSENT_NOTICE;
    }
    if(result.error)await alertOwner(c,m.id,'נועה: '+result.error);
  }
  else {
    const workshop=await activeNoaWorkshop(c);
    if (workshop) {
      try {
        const current=await workshopState(workshop.order);
        const next=await workshopTurn(workshop.order,{id:'wa:'+sha256(m.id),message:customerMessage.slice(0,1000),revision:current.revision});
        text=next.turns.find(t=>t.id==='wa:'+sha256(m.id)).reply;
      } catch (error) {
        if (![409,429,503].includes(error.status)) throw error;
        text='הטיוטה השמורה מחכה בעמוד ההזמנה. אפשר להמשיך שם או לנסות שוב כאן.';
      }
      text+='\nלקריאה ולאישור של הבריף: '+workshop.url;
    } else {
      const recent=await q(`SELECT direction,body FROM wa_messages WHERE environment=$1 AND contact_id=$2 AND conversation_id=$3
        AND id<>$4 AND body IS NOT NULL AND ((direction='in' AND status='replied') OR (direction='out' AND status='accepted'))
        ORDER BY message_at DESC,created_at DESC LIMIT 14`,[env(),c.contact_id,route,m.id]);
      const history=recent.reverse().filter(r=>r.body!=='בדיקת נועה').map(r=>{
        const prefix = r.direction==='in' && noaEntry(r.body)?.prefix;
        return {role:r.direction==='in'?'user':'assistant',content:prefix?r.body.slice(prefix.length).trim()||'הגעתי מהעמוד של נועה':r.body};
      });
      try {
        const reply = await generateNoaReply([...history,{role:'user',content:customerMessage}],'WhatsApp');
        text = reply.reply;
        opening = reply.kind === 'opening';
      } catch (e) {
        if(![429,503].includes(e.status)) throw e;
        text='יש כרגע תקלה בשיחה שלי כאן. אפשר לכתוב לי שוב מאוחר יותר או להשאיר בקשה להמשך בכתב: https://front-studio.vercel.app/noa#brief';
      }
    }
  }
  if (text.includes('https://front-studio.vercel.app/noa-order') && !text.includes('/noa-order#w=')) {
    const link = await createCheckoutLink({...c, noa_channel:channel}, cfg.noa);
    text = text.replaceAll('https://front-studio.vercel.app/noa-order', link.url);
  }
  await q("UPDATE wa_messages SET status='dispatching',conversation_id=$3,noa_channel=$4,noa_opening=$5 WHERE environment=$1 AND id=$2",[env(),m.id,route,channel,opening]);
  const delivered=await deliverText(c,[m.id],route,text,true);
  if(followupReplyKind&&(delivered.accepted||delivered.duplicate)){
    await reanchorNoaFollowup(env(),c,route,m,followupReplyKind);
  }
  return true;
}

async function dispatch(contact) {
  if (!metaConfigured() || mode() === 'off') return;
  const token = uuid();
  const c = await one(`UPDATE wa_chats SET dispatch_token = $3, dispatch_until = now() + interval '60 seconds'
    WHERE environment = $1 AND contact_id = $2 AND (dispatch_until IS NULL OR dispatch_until < now()) RETURNING *`, [env(), contact, token]);
  if (!c) throw httpError(503, 'chat_busy_retry');
  try {
    const pending = await q(`SELECT * FROM wa_messages WHERE environment = $1 AND contact_id = $2
      AND direction = 'in' AND status = 'received' ORDER BY message_at,created_at LIMIT 5`, [env(), contact]);
    for (const m of pending) {
      let current = await chat(contact);
      const count = await one(`SELECT count(*)::int AS total FROM wa_messages WHERE environment = $1 AND contact_id = $2
        AND direction = 'in' AND status IN ('dispatching','queued','replied') AND created_at > now() - interval '1 hour'`, [env(), contact]);
      if (!allowed(current) || count.total >= 10 || Date.now() - new Date(m.message_at).getTime() >= DAY) {
        await q(`UPDATE wa_messages SET status = 'ignored',error = $3 WHERE environment = $1 AND id = $2`, [env(), m.id, count.total >= 10 ? 'rate_limit' : 'paused_or_expired']);
        if (count.total >= 10) await alertOwner(current, m.id, 'הסוכנת עצרה אחרי 10 הודעות בשעה.');
        continue;
      }
      if (m.entry_offer==='noa_test' && m.is_test) {
        const answer=await generateNoaReply([{role:'user',content:'מה המחיר?'}],'WhatsApp');
        await deliverText({...current,is_test:true},[m.id],'qa-noa-'+m.id,'בדיקת נועה התקבלה. '+answer.reply,true,true);
        continue;
      }
      if (await routeNoa(current,m)) continue;
      if (!configuredForSending()) return;
      current=await chat(contact);
      const salesVersion = process.env.WA_SALES_VERSION || 'sales-v2-20261201';
      if (current.sales_version !== salesVersion || !current.conversation_started_at ||
          Date.now()-new Date(current.conversation_started_at).getTime()>12*3600000) {
        const restarted = await one(`UPDATE wa_chats SET conversation_id=NULL,conversation_started_at=now(),sales_version=$3
          WHERE environment=$1 AND contact_id=$2 AND NOT EXISTS (SELECT 1 FROM wa_messages WHERE environment=$1 AND contact_id=$2
          AND direction='in' AND status IN ('dispatching','queued','uncertain')) RETURNING *`,[env(),contact,salesVersion]);
        if (restarted) current = restarted;
      }
      if (!current.conversation_id) {
        const unresolved = await one(`SELECT id FROM wa_messages WHERE environment = $1 AND contact_id = $2
          AND direction = 'in' AND status IN ('dispatching','uncertain') AND conversation_id IS NULL LIMIT 1`,[env(),contact]);
        if (unresolved) throw httpError(503,'previous_agent_delivery_unresolved');
      }
      // Persist the claim before the external request. A timeout is ambiguous, so never create a second conversation automatically.
      await q(`UPDATE wa_messages SET status = 'dispatching',conversation_id = $3 WHERE environment = $1 AND id = $2`, [env(), m.id, current.conversation_id]);
      let response, data;
      try {
        response = await fetch(setting('ELEVENLABS_INBOUND_URL'), { method: 'POST', redirect: 'error',
          headers: { 'content-type': 'application/json', 'X-Webhook-Secret': setting('ELEVENLABS_INBOUND_SECRET') },
          body: JSON.stringify({ data: { type: 'user_message', text: m.body, user_identifier: 'front-wa-' + sha256(contact) },
            dynamic_variables: { secret__front_sales_context: salesToken(contact,undefined,current.noa_route_changed_at) },
            user_message_id: m.id, ...(current.conversation_id ? { conversation_id: current.conversation_id } : {}) }),
          signal: AbortSignal.timeout(6000) });
        data = await response.json();
      } catch {
        await q(`UPDATE wa_messages SET status = CASE WHEN status = 'replied' THEN status ELSE 'uncertain' END,
          error = 'agent_delivery_uncertain' WHERE environment = $1 AND id = $2`, [env(), m.id]);
        await alertOwner(current, m.id, 'לא התקבל אישור מהסוכנת; יש לבדוק את השיחה.');
        continue;
      }
      const conv = finiteText(data.conversation_id);
      if (response.status !== 202 || data.status !== 'queued' || !conv || (current.conversation_id && conv !== current.conversation_id)) {
        await q(`UPDATE wa_messages SET status = 'failed',error = $3 WHERE environment = $1 AND id = $2 AND status <> 'replied'`, [env(), m.id, 'agent_http_' + response.status]);
        await alertOwner(current, m.id, 'הסוכנת לא אישרה את קבלת ההודעה.');
        continue;
      }
      await q(`UPDATE wa_chats SET conversation_id = COALESCE(conversation_id,$3) WHERE environment = $1 AND contact_id = $2`, [env(), contact, conv]);
      await q(`UPDATE wa_messages SET conversation_id = $3,status = CASE WHEN status IN ('replied','failed') THEN status ELSE 'queued' END
        WHERE environment = $1 AND id = $2`, [env(), m.id, conv]);
    }
  } finally {
    await q(`UPDATE wa_chats SET dispatch_token = NULL,dispatch_until = NULL WHERE environment = $1 AND contact_id = $2 AND dispatch_token = $3`, [env(), contact, token]);
  }
}

export async function receiveForward(request) {
  const d = await signedJson(request, setting('FORWARD_SECRET'), 'x-ec-signature', 'v1', 300, 4 * 1024 * 1024);
  if (!setting('CONNECTION_ID') || d.connection?.id !== setting('CONNECTION_ID') ||
      d.value?.metadata?.phone_number_id !== setting('PHONE_ID')) throw httpError(403, 'wrong_number');
  const value = d.value;
  if (d.event === 'smb_message_echoes') {
    for (const m of value.message_echoes || []) {
      const contact = finiteText(m.to_user_id,100) || finiteText(m.to,30), at = timestamp(m.timestamp), id = finiteText(m.id);
      if (!contact || !at || !id) continue;
      const until = new Date(new Date(at).getTime() + DAY).toISOString();
      await q(`INSERT INTO wa_chats (environment,contact_id,phone,bsuid,paused_until) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (environment,contact_id) DO UPDATE SET paused_until = GREATEST(wa_chats.paused_until,EXCLUDED.paused_until), updated_at = now()`,
      [env(), contact, m.to || null, m.to_user_id || null, until]);
      if (m.to) await q(`UPDATE wa_chats SET paused_until = GREATEST(paused_until,$3::timestamptz)
        WHERE environment = $1 AND phone = $2`, [env(),m.to,until]);
      await q(`INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,is_test)
        SELECT $1,$2,$3,'owner',$4,$5,'recorded',is_test FROM wa_chats WHERE environment = $1 AND contact_id = $3 ON CONFLICT DO NOTHING`,
      [env(), id, contact, finiteText(m.text?.body,4096), at]);
    }
    return { ok: true };
  }
  if (d.event !== 'messages') return { ok: true, ignored: true };
  for (const s of value.statuses || []) {
    if (!['sent','delivered','read','failed'].includes(s.status) || !finiteText(s.id)) continue;
    await q(`INSERT INTO wa_delivery_receipts(environment,provider_id,status) VALUES ($1,$2,$3)
      ON CONFLICT(environment,provider_id) DO UPDATE SET status=CASE
        WHEN wa_delivery_receipts.status='read' OR EXCLUDED.status='read' THEN 'read'
        WHEN wa_delivery_receipts.status='delivered' OR EXCLUDED.status='delivered' THEN 'delivered'
        WHEN wa_delivery_receipts.status='failed' THEN 'failed' ELSE EXCLUDED.status END, received_at=now()`,[env(),s.id,s.status]);
    // Delivery/read evidence survives a late lower-rank status event.
    await q(`UPDATE wa_messages SET delivery_status = CASE
      WHEN delivery_status = 'read' THEN delivery_status
      WHEN delivery_status = 'delivered' AND $3 <> 'read' THEN delivery_status ELSE $3 END
      WHERE environment = $1 AND provider_id = $2`, [env(), s.id, s.status]);
  }
  const contacts = new Set();
  for (const m of (value.messages || []).slice(0,20)) { const c = await recordIncoming(m); if (c) contacts.add(c); }
  for (const c of contacts) await dispatch(c);
  return { ok: true };
}

export async function receiveAgentReply(request) {
  const d = await signedJson(request, setting('ELEVENLABS_REPLY_SECRET'), 'elevenlabs-signature', 'v0', 1800, 256 * 1024);
  const conv = finiteText(d.conversation_id), ids = Array.isArray(d.user_message_ids) ? [...new Set(d.user_message_ids)] : [];
  if (d.version !== '1' || !conv || !ids.length || ids.length > 30 || ids.some(id => !finiteText(id))) throw httpError(400, 'invalid_reply');
  const incoming = await q(`SELECT * FROM wa_messages WHERE environment = $1 AND id = ANY($2::text[]) AND direction = 'in'`, [env(), ids]);
  if (incoming.length !== ids.length || new Set(incoming.map(m => m.contact_id)).size !== 1 ||
    incoming.some(m => !['dispatching','queued','uncertain','replied'].includes(m.status) || (m.conversation_id && m.conversation_id !== conv))) throw httpError(409, 'unmatched_reply');
  const contact = incoming[0].contact_id, c = await chat(contact);
  if(c.noa_route_id || (c.noa_route_changed_at && incoming.some(row=>new Date(row.created_at)<new Date(c.noa_route_changed_at)))) return {ok:true,held:'offer_changed'};
  if (c.conversation_id && c.conversation_id !== conv) throw httpError(409, 'wrong_conversation');
  const text = (Array.isArray(d.data) ? d.data : []).filter(e => e?.type === 'agent_response')
    .map(e => typeof e.event?.agent_response === 'string' ? e.event.agent_response.trim() : '').filter(Boolean).join('\n\n');
  if (d.status !== 'completed' || !text || text.length > 4096) {
    await alertOwner(c, ids.join(','), 'הסוכנת לא החזירה תשובה תקינה.');
    await q(`UPDATE wa_messages SET status = 'failed',error = 'invalid_agent_reply' WHERE environment = $1 AND id = ANY($2::text[]) AND status <> 'replied'`, [env(), ids]);
    return { ok: true, held: 'invalid_agent_reply' };
  }
  return deliverText(c,ids,conv,text,false);
}

async function deliverText(c, ids, conv, text, pilot, probe=false) {
  const contact=c.contact_id;
  if (!metaConfigured()) throw httpError(503, 'sending_not_configured');
  const replyId = 'reply:' + sha256(conv + ':' + [...ids].sort().join(','));
  // Lock the chat while claiming all input ids; concurrent overlapping/coalesced callbacks cannot both send.
  const results = await transaction([
    { text: `SELECT contact_id FROM wa_chats WHERE environment = $1 AND contact_id = $2 FOR UPDATE`, params: [env(),contact] },
    { text: `INSERT INTO wa_messages (environment,id,contact_id,direction,body,message_at,status,conversation_id,related_ids,is_test)
      SELECT $1,$2,$3,'out',$4,now(),'claimed',$5,$6::jsonb,$7 WHERE NOT EXISTS
      (SELECT 1 FROM wa_reply_claims WHERE environment = $1 AND user_message_id = ANY($8::text[]))
      ON CONFLICT DO NOTHING RETURNING id`, params:[env(),replyId,contact,text,conv,JSON.stringify(ids),c.is_test,ids] },
    { text: `INSERT INTO wa_reply_claims (environment,user_message_id,reply_id)
      SELECT $1,unnest($3::text[]),$2 WHERE EXISTS (SELECT 1 FROM wa_messages WHERE environment = $1 AND id = $2)
      ON CONFLICT DO NOTHING`, params:[env(),replyId,ids] },
    { text: `UPDATE wa_chats SET conversation_id = COALESCE(conversation_id,$3) WHERE environment = $1 AND contact_id = $2 AND $4 IS FALSE`, params:[env(),contact,conv,pilot] }
  ]);
  if (!results[1].length) return { ok: true, duplicate: true };
  // Recheck after the asynchronous model response; a human may have replied meanwhile.
  const current = await chat(contact);
  if (!allowed(current) || (!pilot && current.noa_route_id) || (pilot && !probe && current.noa_route_id && current.noa_route_id!==conv)) {
    await q(`UPDATE wa_messages SET status = 'held',error = 'paused_or_expired' WHERE environment = $1 AND id = $2`,[env(),replyId]);
    return { ok:true,held:'paused_or_expired' };
  }
  await q(`UPDATE wa_messages SET status = 'sending' WHERE environment = $1 AND id = $2`, [env(),replyId]);
  let response, sent;
  try {
    response = await fetch('https://graph.facebook.com/v25.0/' + setting('PHONE_ID') + '/messages', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{authorization:'Bearer ' + setting('META_TOKEN'),'content-type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',
        ...(current.phone ? {to:current.phone} : {recipient:current.bsuid}),type:'text',text:{body:text,preview_url:false}})
    });
    sent = await response.json();
  } catch {
    await q(`UPDATE wa_messages SET status = 'uncertain',error = 'send_delivery_uncertain' WHERE environment = $1 AND id = $2`,[env(),replyId]);
    await alertOwner(current,replyId,'שליחת תשובת הסוכנת לא אושרה. יש לבדוק לפני שליחה נוספת.');
    return {ok:true,held:'send_delivery_uncertain'};
  }
  const providerId = finiteText(sent.messages?.[0]?.id);
  if (!response.ok || !providerId) {
    await q(`UPDATE wa_messages SET status = 'failed',error = $3 WHERE environment = $1 AND id = $2`,[env(),replyId,'meta_http_' + response.status]);
    await alertOwner(current,replyId,'Meta דחתה את שליחת תשובת הסוכנת.');
    return {ok:true,held:'send_failed'};
  }
  await q(`UPDATE wa_messages SET status = 'accepted',provider_id = $3 WHERE environment = $1 AND id = $2`,[env(),replyId,providerId]);
  await q(`UPDATE wa_messages SET status = 'replied',conversation_id = $3 WHERE environment = $1 AND id = ANY($2::text[])`,[env(),ids,conv]);
  return {ok:true,accepted:true};
}

export async function whatsappStatus() {
  const [counts,recent] = await Promise.all([
    q(`SELECT direction,status,delivery_status,is_test,count(*)::int AS total FROM wa_messages WHERE environment = $1
      AND created_at >= now() - interval '7 days' GROUP BY direction,status,delivery_status,is_test`,[env()]),
    q(`SELECT id,contact_id,direction,body,status,delivery_status,error,is_test,message_at,conversation_id
      FROM wa_messages WHERE environment = $1 ORDER BY created_at DESC LIMIT 60`,[env()])
  ]);
  return {mode:mode(),sending_configured:!!configuredForSending(),forward_configured:!!setting('FORWARD_SECRET'),counts,recent};
}

