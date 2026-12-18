import { siteChannel } from '../../lib/noa-channel.js';
import { cfg } from '../../lib/config.js';
import { one, q } from '../../lib/db.js';
import { rateLimit } from '../../lib/store.js';
import { generateNoaReply } from '../../lib/noa-agent.js';
import { warmNoaEnabled } from '../../lib/noa-warm.js';
import { json, handle, readJson, clientIp, isUuid, sha256, httpError, uuid } from '../../lib/util.js';

export const POST = handle(async request => {
  if (warmNoaEnabled()) return json({ok:false,error:'whatsapp_only',next:'/noa#chat-room'},410);
  const origin=request.headers.get('origin');
  if (origin && origin!==new URL(request.url).origin) throw httpError(403,'origin');
  const b=await readJson(request, 6400);
  if (!isUuid(b.session) || !isUuid(b.id) || typeof b.message!=='string' || !b.message.trim() || b.message.length>900) throw httpError(400,'invalid_message');
  const key=sha256('noa-voice-v2:'+b.session), env=cfg.environment, lease=uuid();
  await rateLimit('noa:'+sha256(clientIp(request)||'unknown').slice(0,20),16);
  await q(`INSERT INTO noa_dialogs (environment,session_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING`,[env,key]);
  const dialog=await one(`UPDATE noa_dialogs SET claim=$3,claim_until=now()+interval '40 seconds'
    WHERE environment=$1 AND session_hash=$2 AND (claim_until IS NULL OR claim_until<now()) RETURNING turns,updated_at`,[env,key,lease]);
  if (!dialog) throw httpError(409,'busy');
  try {
    const turns=Date.now()-new Date(dialog.updated_at).valueOf()<7*86400000 ? dialog.turns : [];
    const previous=turns.find(t=>t.id===b.id);
    if (previous) return json({reply:previous.reply,engine:previous.engine || 'model',kind:previous.kind});
    const history=turns.flatMap(t=>[{role:'user',content:t.message},{role:'assistant',content:t.reply}]);
    const message=b.message.trim();
    const {reply,engine,kind}=await generateNoaReply([...history,{role:'user',content:message}]);
    const saved=await one(`UPDATE noa_dialogs SET turns=$4::jsonb,updated_at=now(),
      qualified_at=CASE WHEN $5 AND qualified_at IS NULL THEN now() ELSE qualified_at END,
      qualified_channel=CASE WHEN $5 AND qualified_at IS NULL THEN $6 ELSE qualified_channel END,
      is_test=is_test OR $7 WHERE environment=$1 AND session_hash=$2 AND claim=$3 RETURNING session_hash`,
      [env,key,lease,JSON.stringify([...turns,{id:b.id,message,reply,engine,kind}].slice(-12)),kind==='opening',siteChannel(b.channel) || 'site_other',b.qa === true]);
    if (!saved) throw httpError(409,'expired_claim');
    return json({reply,engine,kind});
  } finally {
    await q('UPDATE noa_dialogs SET claim=NULL,claim_until=NULL WHERE environment=$1 AND session_hash=$2 AND claim=$3',[env,key,lease]);
  }
});
