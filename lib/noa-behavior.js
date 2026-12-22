import {cfg} from './config.js';
import {q} from './db.js';
import {adKey} from './noa-measure.js';
import {behaviorKeys,isCounter} from '../assets/noa/behavior-core.js';
const channels=new Set(['site_ad','site_direct','site_other']);
const contexts=new Set(['facebook','instagram','mobile','desktop']);
export function validBehavior(b){
 return !!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['channel','ad','context','qa','counts'].includes(k))&&
 channels.has(b.channel)&&contexts.has(b.context)&&typeof b.qa==='boolean'&&
 (b.ad===null||typeof b.ad==='string'&&/^\d{5,22}$/.test(b.ad))&&b.counts&&typeof b.counts==='object'&&!Array.isArray(b.counts)&&
 Object.keys(b.counts).length>0&&Object.keys(b.counts).length<=behaviorKeys.size&&Object.entries(b.counts).every(([k,n])=>behaviorKeys.has(k)&&Number.isInteger(n)&&n>=1&&n<=(isCounter(k)?120:1));
}
export async function storeBehavior(b){
 const entries=Object.entries(b.counts);
 const qa=cfg.environment!=='production'||b.qa;
 await q(`INSERT INTO noa_behavior_counts(environment,day,channel,ad,browser_context,qa,event,total)
 SELECT $1,(now() AT TIME ZONE 'Asia/Jerusalem')::date,$2,$3,$4,$5,e.key,e.value::bigint
 FROM jsonb_each_text($6::jsonb) AS e
 ON CONFLICT(environment,day,channel,ad,browser_context,qa,event) DO UPDATE SET total=noa_behavior_counts.total+EXCLUDED.total,updated_at=now()`,
 [cfg.environment,b.channel,b.channel==='site_ad'?adKey(b.ad):'unassigned',b.context,qa,JSON.stringify(Object.fromEntries(entries))]);
}
export async function behaviorReport(days,{qaOnly=false}={}){
 return q(`SELECT to_char(day,'YYYY-MM-DD') AS day,channel,ad,browser_context,qa,event,total,updated_at
 FROM noa_behavior_counts WHERE environment=$1 AND day >= (now() AT TIME ZONE 'Asia/Jerusalem')::date-($2::int-1)
 AND ($3::boolean=false OR qa=true) ORDER BY day DESC,channel,ad,browser_context,event`,[cfg.environment,days,qaOnly]);
}
