import {cfg} from './config.js';
import {one,q,transaction} from './db.js';
import {isPaid} from './store.js';
import {workState} from './production.js';
import {sceneNext,sceneSlide,slideGiven} from './noa-scene-order.js';
import {httpError,isUuid,uuid} from './util.js';

const chunk = 1024 * 1024;
const maxBytes = 25 * chunk;
const fileLimit = 8;
export const activeNoa = o => o.product===cfg.noa.id && isPaid(o) && !!o.noa_draft_approved_at;
export function requirePaid(o) {
  if (!activeNoa(o)) throw httpError(409,'not_active');
}
export function filesFor(orderId) {
  return q('SELECT id,name,size_bytes FROM noa_files WHERE order_id=$1 AND received=size_bytes ORDER BY created_at',[orderId]);
}
export async function portal(o) {
  requirePaid(o);
  const [delays, files, unfinished]=await Promise.all([
    q('SELECT started_on,ended_on,cancelled_at FROM order_delays WHERE order_id=$1',[o.order_id]),filesFor(o.order_id),
    q('SELECT id,name FROM noa_files WHERE order_id=$1 AND received<size_bytes',[o.order_id])
  ]);
  const w=workState(o,delays),slide=sceneSlide(o);
  return {...(slide?{slide}:{}),stage:w.stage, label:w.stage_label, due:w.due_current, delayed:w.delay_open, files, unfinished,
    materialsDone:!!o.noa_materials_done_at, note:(slide?.saved ? o.brief.slide.note : o.noa_materials_note) || '',
    approved:!!o.noa_client_approved_at, version:o.noa_delivery_version, revision:o.noa_revision_notes || '',
    document:o.noa_accounting_ref || null, documentUrl:o.noa_document_url || null,
    canUpload:!o.noa_materials_done_at && w.stage==='ready_for_production', ...await sceneNext(o)};
}

// Serialize changes per order. Recheck payment and stage inside the transaction.
const active = "environment=$2 AND product='noa_590' AND paid_at IS NOT NULL AND status IN ('paid','partially_refunded') AND noa_draft_approved_at IS NOT NULL";
const collecting = active+" AND noa_materials_done_at IS NULL AND COALESCE(production_stage,'ready_for_production')='ready_for_production'";
const lock = o => ({text:'SELECT order_id FROM orders WHERE order_id=$1 AND environment=$2 FOR UPDATE',params:[o.order_id,cfg.environment]});
const changed = rows => {
  if (!rows.length) throw httpError(409,'changed');
  return rows[0];
};
const formats = {
  png:b=>b.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
  jpg:b=>b.subarray(0,3).toString('hex')==='ffd8ff',
  webp:b=>b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP',
  mp4:b=>b.toString('ascii',4,8)==='ftyp'
};
function fileName(s) {
  if(typeof s!=='string') throw httpError(400,'format');
  const name=s.replace(/[\x00-\x1f\x7f/\\:<>|?*"\u202a-\u202e\u2066-\u2069]/gu,'_').trim();
  if(!/^.{1,110}\.(png|jpe?g|webp|mp4|mov)$/iu.test(name)) throw httpError(400,'format');
  return name;
}
const ext=name=>name.split('.').pop().toLowerCase().replace('jpeg','jpg').replace('mov','mp4');
export async function change(o,b) {
  requirePaid(o);
  const scope=[o.order_id,cfg.environment];
  if (b.action==='start') {
    const id=uuid(),name=fileName(b.name);
    if(!Number.isInteger(b.size)||b.size<12||b.size>maxBytes) throw httpError(400,'size');
    const [,,rows]=await transaction([lock(o),{
      text:"DELETE FROM noa_files WHERE order_id=$1 AND received<size_bytes AND created_at<now()-interval '2 hours'",params:[o.order_id]
    },{
      text:`INSERT INTO noa_files(order_id,id,name,size_bytes)
        SELECT order_id,$3,$4,$5 FROM orders WHERE order_id=$1 AND ${collecting}
        AND (SELECT count(*) FROM noa_files WHERE order_id=$1)<$6
        AND (SELECT coalesce(sum(size_bytes),0) FROM noa_files WHERE order_id=$1)+$5::int<=$7 RETURNING id`,
      params:[...scope,id,name,b.size,fileLimit,2*maxBytes]
    }]);
    if(!rows.length) throw httpError(409,'upload_limit');
    return {id,chunk};
  }
  if (b.action==='part') {
    if(!isUuid(b.id)||!Number.isInteger(b.part)||b.part<0||b.part>24||typeof b.data!=='string'||b.data.length>1398104)
      throw httpError(400,'chunk');
    const bytes=Buffer.from(b.data,'base64');
    if(!bytes.length || bytes.length>chunk || bytes.toString('base64')!==b.data) throw httpError(400,'chunk');
    const file=await one('SELECT name FROM noa_files WHERE id=$1 AND order_id=$2',[b.id,o.order_id]);
    if(!file)throw httpError(404,'not_found');
    if(!b.part && !formats[ext(file.name)](bytes))throw httpError(400,'format');
    const [,rows]=await transaction([lock(o),{
      text:`WITH advanced AS (
        UPDATE noa_files SET received=received+$5::int
        WHERE id=$3 AND order_id=$1 AND received=$4::int*1048576
        AND $5::int=least(size_bytes-received,1048576)
        AND EXISTS (SELECT 1 FROM orders WHERE order_id=$1 AND ${collecting}) RETURNING id)
        INSERT INTO noa_parts(file_id,part,bytes) SELECT id,$4,decode($6,'base64') FROM advanced RETURNING part`,
      params:[...scope,b.id,b.part,bytes.length,b.data]
    }]);
    return changed(rows);
  }
  if (b.action==='remove' && isUuid(b.id)) {
    const [,rows]=await transaction([lock(o),{
      text:`DELETE FROM noa_files WHERE order_id=$1 AND id=$3
        AND EXISTS (SELECT 1 FROM orders WHERE order_id=$1 AND ${collecting}) RETURNING id`,
      params:[...scope,b.id]
    }]);
    return changed(rows);
  }
  if(b.action==='materials') {
    if(typeof b.note!=='string'||b.note.length>800)throw httpError(400,'notes');
    // The slide of the thief ad's film is kept with the brief, and in words with the note, where the studio reads it.
    const given=slideGiven(o,b.slide),note=[given?.words,b.note.trim()].filter(Boolean).join('\n');
    const [,rows]=await transaction([lock(o),{
      text:`UPDATE orders SET noa_materials_done_at=now(),noa_materials_note=$3,updated_at=now(),
          brief=CASE WHEN $4::jsonb IS NULL THEN brief ELSE COALESCE(brief,'{}'::jsonb) || jsonb_build_object('slide',$4::jsonb) END
        WHERE order_id=$1 AND ${collecting} AND NOT EXISTS (SELECT 1 FROM noa_files WHERE order_id=$1 AND received<size_bytes
          AND created_at>=now()-interval '2 hours') RETURNING order_id`,params:[...scope,note,given?JSON.stringify({...given.slide,note:b.note.trim()}):null]
    }]);
    return changed(rows);
  }
  if(!['approve','revision'].includes(b.action)||!Number.isInteger(b.version)) throw httpError(400,'bad_action');
  const approve=b.action==='approve';
  const notes=typeof b.notes==='string'?b.notes.trim():'';
  if(!approve&&(!notes||notes.length>1600))throw httpError(400,'notes');
  const stage=approve?'completed':'revisions';
  const rows=await q(`WITH revised AS (
    UPDATE orders SET production_stage=$4,production_stage_at=now(),updated_at=now(),
      noa_client_approved_at=CASE WHEN $4='completed' THEN now() END,
      noa_revision_notes=CASE WHEN $4='revisions' THEN $5 ELSE noa_revision_notes END
    WHERE order_id=$1 AND ${active} AND production_stage='delivered' AND noa_delivery_url IS NOT NULL
      AND noa_delivery_version=$3 AND noa_client_approved_at IS NULL
      AND ($4='completed' OR noa_revision_notes IS NULL) RETURNING order_id)
    INSERT INTO order_stage_log(order_id,from_stage,to_stage,changed_by)
    SELECT order_id,'delivered',$4,'customer' FROM revised RETURNING order_id`,
    [...scope,b.version,stage,notes]);
  return changed(rows);
}
