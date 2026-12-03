import { cfg } from './config.js';
import { one, q } from './db.js';
import { isPaid, rateLimit } from './store.js';
import { httpError } from './util.js';
import { flushNotify } from './notify.js';
import { writeWorkshopTurn } from './noa-agent.js';

function verify(o) {
  if (o.product !== cfg.noa.id || !isPaid(o)) throw httpError(409,'paid_noa_required');
}
function initial(o) {
  return {turns:[],revision:0,draft:o.brief?.liked_direction || o.brief?.promote || '',approved:!!o.brief_done_at};
}
export async function workshopState(o) {
  verify(o);
  const row = await one('SELECT turns,draft,revision,approved_at FROM noa_workshops WHERE order_id=$1',[o.order_id]);
  if (!row) return initial(o);
  return {turns:row.turns,draft:row.draft,revision:row.revision,approved:!!(row.approved_at || o.brief_done_at)};
}
export async function workshopTurn(o,{id,message,revision,draft}) {
  verify(o);
  const old = await workshopState(o);
  if (old.turns.some(turn => turn.id === id)) return old;
  if (old.approved) throw httpError(409,'brief_final');
  if (revision !== old.revision) throw httpError(409,'revision_changed');
  await rateLimit('noa-workshop:'+o.order_id,8);
  const answer = await writeWorkshopTurn(o.brief,{...old,draft:draft || old.draft},message);
  // The paid state and displayed revision must still hold after inference.
  const row = await one(`INSERT INTO noa_workshops AS w(order_id,turns,draft,revision)
    SELECT order_id,$2::jsonb,$3,1 FROM orders WHERE order_id=$1
      AND status IN ('paid','partially_refunded') AND brief_done_at IS NULL AND paid_at IS NOT NULL
    ON CONFLICT (order_id) DO UPDATE SET turns=w.turns || EXCLUDED.turns,draft=EXCLUDED.draft,revision=w.revision+1
      WHERE w.revision=$4 AND w.approved_at IS NULL RETURNING revision`,
    [o.order_id,JSON.stringify([{id,message,reply:answer.reply}]),answer.draft,revision]);
  if (!row) throw httpError(409,'revision_changed');
  return {...old,revision:row.revision,draft:answer.draft,turns:[...old.turns,{id,message,reply:answer.reply}]};
}
export async function approveWorkshop(o,revision,draft) {
  verify(o);
  if (o.brief_done_at) return workshopState(o);
  const old = await workshopState(o);
  if (revision !== old.revision || !old.draft.trim()) throw httpError(409,'review_draft');
  await q(`INSERT INTO noa_workshops(order_id,draft) VALUES ($1,$2) ON CONFLICT DO NOTHING`,[o.order_id,old.draft]);
  const row = await one(`WITH reviewed AS (
    UPDATE noa_workshops w SET approved_at=now(),draft=$4 FROM orders o WHERE o.order_id=w.order_id
      AND w.order_id=$1 AND w.revision=$2 AND w.approved_at IS NULL AND o.paid_at IS NOT NULL
      AND o.status IN ('paid','partially_refunded') AND o.brief_done_at IS NULL RETURNING w.order_id,w.draft
    ), done AS (UPDATE orders o SET brief=brief || jsonb_build_object('liked_direction',r.draft),
      brief_done_at=now(),updated_at=now() FROM reviewed r WHERE r.order_id=o.order_id
      AND o.status IN ('paid','partially_refunded') AND o.brief_done_at IS NULL RETURNING o.*),
    event AS (INSERT INTO events(event_id,event_name,occurred_at,session_id,lead_id,order_id,channel,site_version,environment,props)
      SELECT 'brief_completed:'||order_id,'brief_completed',brief_done_at,session_id,order_id,order_id,'server',$3,environment,'{"paid":true}'::jsonb FROM done ON CONFLICT DO NOTHING),
    mail AS (INSERT INTO notify_outbox(id,action,order_id) SELECT 'finish:'||order_id,'finish',order_id FROM done ON CONFLICT DO NOTHING)
    SELECT order_id FROM done`,[o.order_id,revision,cfg.siteVersion,draft || old.draft]);
  if (!row && !(await workshopState(o)).approved) throw httpError(409,'revision_changed');
  if (row) await flushNotify({orderId:o.order_id}).catch(()=>{});
  return workshopState(o);
}
