import { campaigns, experiment } from '../assets/noa/experiment.js';
import { cfg } from './config.js';
import { one, q } from './db.js';
import { record } from './noa-snapshot.js';

const account = '2099510930803463';
const business = '168711907428027';
const hour = 3600000;
const breakdown = 'hourly_stats_aggregated_by_advertiser_time_zone';
const ids = Object.keys(campaigns);
class SyncError extends Error {}
function check(valid, reason='invalid_report') {
  if (!valid) throw new SyncError(reason);
}

// Only GETs to fixed Graph nodes. Never follow paging.next (may include credentials).
function reader(token, signal) {
  const get = async (path, params) => {
    check(/^v\d+\.\d+$/.test(cfg.meta.version));
    const url = new URL('https://graph.facebook.com/'+cfg.meta.version+'/'+path);
    url.search = new URLSearchParams(params);
    const response = await fetch(url,{method:'GET',redirect:'error',cache:'no-store',
      headers:{Authorization:'Bearer '+token},signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
    const data = await response.json();
    if (!response.ok || data.error) {
      const code = data.error?.code;
      // Never log request URLs, headers, response bodies or Meta error messages.
      console.warn('[noa spend] Meta read failed',path.split('/')[1] ||
        (path.startsWith('act_')?'account':'campaign'), response.status,
        Number(code)||null,Number(data.error?.error_subcode)||null);
      throw new SyncError([10,190,200,294].includes(code) || [401,403].includes(response.status)
        || (code===100 && data.error?.error_subcode===33) ? 'access_required' : 'meta_error');
    }
    return data;
  };
  async function list(path,params) {
    const rows = [], seen = new Set();
    let after;
    for (let page=0;page<15;page++) {
      const result = await get(path,{...params,limit:'500',...(after ? {after} : {})});
      check(Array.isArray(result.data));
      rows.push(...result.data);
      if (!result.paging?.next) return rows;
      after=result.paging.cursors?.after;
      check(typeof after==='string' && after && !seen.has(after),'pagination');
      seen.add(after);
    }
    throw new SyncError('pagination');
  }
  return {get,list};
}

export function activation(events, campaign, created, now) {
  const changes=[], first=[];
  for (const e of events) {
    const at=Date.parse(e.event_time);
    if (e.event_type==='first_delivery_event' &&
        (e.object_id===campaign || Object.hasOwn(campaigns[campaign].ads,e.object_id))) {
      check(at>=created && at<=now,'invalid_event');
      first.push(at);
    }
    if (e.object_id!==campaign || e.event_type!=='update_campaign_run_status') continue;
    let info=e.extra_data;
    if (typeof info==='string') {
      try {info=JSON.parse(info);} catch {throw new SyncError('invalid_event');}
    }
    const status=info?.run_status ?? info;
    if (['1','ACTIVE'].includes(String(status?.new_value).toUpperCase()) &&
        ['2','PAUSED'].includes(String(status?.old_value).toUpperCase())) {
      check(at>=created && at<=now,'invalid_event');
      changes.push(at);
    }
  }
  // A resume must never move the clock forward. Explicit first delivery can prove
  // earlier activation. Creation, approval, planned start and poll times cannot.
  return changes.length || first.length ? Math.min(...changes,...first) : null;
}

function clock(timeZone) {
  const format=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  return ms=>format.format(ms);
}

function money(cents) {
  return Math.floor(cents/100)+'.'+String(cents%100).padStart(2,'0');
}

async function report(api,f,zone,cutoff) {
  const {campaign,start}=f;
  const end=Math.min(cutoff,start+72*hour);
  const local=clock(zone);
  const from=local(start), to=local(end);
  const config={time_range:JSON.stringify({since:from.slice(0,10),until:to.slice(0,10)}),
    time_increment:'1',breakdowns:breakdown};
  const fields='account_id,account_currency,campaign_id,spend,impressions';
  const [totals,details]=await Promise.all(['campaign','ad'].map(level=>
    api.list(campaign+'/insights',{...config,level,fields:level==='ad'?fields+',ad_id':fields})));
  const expected=Object.keys(campaigns[campaign].ads);
  const costs=new Map(), views=new Map(), seen=new Set();
  let boundary=false;
  for (const [level,rows] of [['campaign',totals],['ad',details]]) {
    for (const row of rows) {
      const id=level==='ad'?row.ad_id:campaign;
      check(row.account_id===account && row.account_currency==='ILS' && row.campaign_id===campaign &&
        (level==='campaign'||expected.includes(id)),'mapping');
      check(/^\d{4}-\d\d-\d\d$/.test(row.date_start) && row.date_start===row.date_stop &&
        /^(?:[01]\d|2[0-3]):00:00 - (?:[01]\d|2[0-3]):59:59$/.test(row[breakdown]) &&
        row[breakdown].slice(0,2)===row[breakdown].slice(11,13));
      const bucket=row.date_start+' '+row[breakdown].slice(0,2);
      const key=id+'/'+bucket;
      check(!seen.has(key),'duplicate_hour');
      seen.add(key);
      check(typeof row.spend==='string' && /^\d{1,10}(?:\.\d{1,2})?$/.test(row.spend));
      const amount=Math.round(Number(row.spend)*100);
      const activity=amount>0 || Number(row.impressions)>0;
      if (bucket<from.slice(0,13)) {
        check(!activity,'earlier_delivery');
        continue;
      }
      if (bucket>to.slice(0,13) || (bucket===to.slice(0,13) && to.endsWith(':00:00') && end%1000===0)) continue;
      // A report pulled after the experiment can include later delivery in the
      // last partial hour. Never prorate it or silently include it.
      if (bucket===to.slice(0,13) && end<cutoff && activity) boundary=true;
      costs.set(id,(costs.get(id)??0)+amount);
      const count=/^\d+$/.test(String(row.impressions)) ? Number(row.impressions) : NaN;
      views.set(id,(views.get(id)??0)+count);
    }
  }
  if (boundary) return {boundary:true};
  if (![campaign,...expected].every(id=>costs.has(id))) return null;
  check(costs.get(campaign)===expected.reduce((sum,id)=>sum+costs.get(id),0),'mismatch');
  // Preserve spend when Meta reports only partial impression counts.
  const verifiedViews=Number.isSafeInteger(views.get(campaign)) &&
    views.get(campaign)===expected.reduce((sum,id)=>sum+views.get(id),0);
  const period={from:new Date(start).toISOString(),until:new Date(end).toISOString()};
  return {campaign,activated_at:period.from,delivery:f.delivery,is_test:false,...period,
    impressions:verifiedViews?views.get(campaign):null,spend_ils:money(costs.get(campaign)),
    ads:expected.map(ad=>({ad,qa:false,...period,spend_ils:money(costs.get(ad)),
      impressions:verifiedViews?views.get(ad):null}))};
}

// Verify Insights access before launch too. A response with no rows is not a zero.
// These independent, account-local calendar reports are never inputs to CAC.
async function checkPending(api,flights,zone,now) {
  const local=clock(zone);
  const until=local(now).slice(0,10);
  const requests=flights.filter(f=>f.start==null).flatMap(({campaign,created})=>
    Object.keys(campaigns[campaign].ads).map(async ad=>{
      const since=local(created).slice(0,10);
      const rows=await api.list(ad+'/insights',{
        level:'ad',fields:'account_id,account_currency,campaign_id,ad_id,spend,impressions',
        time_range:JSON.stringify({since,until})
      });
      check(rows.length<=1);
      const [row]=rows;
      if (row) {
        check(row.account_id===account && row.account_currency==='ILS' &&
          row.campaign_id===campaign && row.ad_id===ad,'mapping');
        check(row.date_start===since && row.date_stop===until);
        check(row.spend==null || (typeof row.spend==='string' && /^\d{1,10}(?:\.\d{1,2})?$/.test(row.spend)));
      }
      return [ad,{campaign,since,until,spend_ils:row?.spend??null,
        activity:Number(row?.spend)>0 || Number(row?.impressions)>0}];
    }));
  const entries=await Promise.all(requests);
  return {checked_at:new Date(now).toISOString(),ads:Object.fromEntries(entries)};
}

async function inspect(api,stored,now) {
  const info=await api.get('act_'+account,{fields:'account_id,currency,timezone_name'});
  check(info.account_id===account && info.currency==='ILS' && info.timezone_name,'account');
  const flights=await Promise.all(ids.map(async campaign=>{
    const [meta,ads]=await Promise.all([
      api.get(campaign,{fields:'id,account_id,effective_status,created_time'}),
      api.list(campaign+'/ads',{fields:'id,campaign_id,account_id'})
    ]);
    const expected=Object.keys(campaigns[campaign].ads);
    check(meta.id===campaign && meta.account_id===account && ads.length===expected.length &&
      expected.every(id=>ads.some(a=>a.id===id && a.campaign_id===campaign && a.account_id===account)),'mapping');
    let start=stored.find(f=>f.campaign===campaign)?.starts_at;
    let historyMissing=false;
    const created=Date.parse(meta.created_time);
    if (start) start=new Date(start).getTime();
    else {
      check(Number.isFinite(created) && created<=now,'invalid_event');
      try {
        const events=await api.list(campaign+'/activities',{business_id:business,
          fields:'event_type,event_time,object_id,extra_data',since:String(Math.floor(created/1000)),
          until:String(Math.floor(now/1000))});
        start=activation(events,campaign,created,now);
      } catch (error) {
        // A missing activity log need not prevent a separate Insights read.
        if (!['access_required','meta_error'].includes(error.message)) throw error;
        historyMissing=true;
        start=null;
      }
    }
    const delivery=meta.effective_status;
    check(['PAUSED','CAMPAIGN_PAUSED','ACTIVE','COMPLETED'].includes(delivery),'status');
    return {campaign,start,delivery,created,historyMissing};
  }));
  return {flights,zone:info.timezone_name};
}

async function collect() {
  const env=cfg.environment;
  const stored=await q(`SELECT f.campaign,f.channel,f.starts_at,f.metrics_at,a.ad,a.arm,a.qa,f.is_test
    FROM noa_media_flights f JOIN noa_campaign_ads a USING(environment,campaign)
    WHERE f.environment=$1 AND f.experiment=$2`,[env,experiment]);
  check(stored.length===4 && stored.every(r=>!r.qa && !r.is_test && campaigns[r.campaign]?.channel===r.channel
    && campaigns[r.campaign]?.ads[r.ad]===r.arm),'mapping');
  const now=Date.now(), signal=AbortSignal.timeout(43000);
  const tokens=process.env.META_ADS_READ_TOKEN ? [process.env.META_ADS_READ_TOKEN] :
    [...new Set([cfg.meta.token,process.env.WA_META_TOKEN].filter(Boolean))];
  let api, source;
  for (const token of tokens) {
    api=reader(token,signal);
    try {source=await inspect(api,stored,now);break;}
    catch(e) {if (e.message!=='access_required') throw e;}
  }
  check(source,'access_required');
  const {flights,zone}=source;
  for (const {campaign,start,delivery} of flights) {
    const iso=start==null ? null : new Date(start).toISOString();
    const saved=await one(`UPDATE noa_media_flights f SET delivery=$4, checked_at=$5,
      starts_at=$6::timestamptz,ends_at=$6::timestamptz+interval '72 hours'
      WHERE environment=$1 AND experiment=$2 AND campaign=$3 AND NOT is_test
      AND (starts_at IS NULL OR starts_at=$6) AND (checked_at IS NULL OR checked_at<=$5)
      AND NOT EXISTS (SELECT 1 FROM noa_campaign_ads a WHERE a.environment=f.environment AND a.campaign=f.campaign AND a.qa)
      RETURNING campaign`,[env,experiment,campaign,delivery,new Date(now).toISOString(),iso]);
    check(saved,'conflict');
  }
  // Keep verified per-campaign reports independently. Only the reconciled four-ad
  // snapshot below is eligible for conversion economics or target comparisons.
  const [probe,...results]=await Promise.allSettled([checkPending(api,flights,zone,now),...flights.map(async f=>{
    if (f.start==null || f.start>=now) return null;
    const result=await report(api,f,zone,now);
    if (result?.ads) {
      await q(`UPDATE noa_meta_sync SET reports=reports || jsonb_build_object($3::text,$4::jsonb)
        WHERE environment=$1 AND experiment=$2 AND state='running'
          AND COALESCE((reports->$3::text->>'until')::timestamptz,'-infinity') <= $5::timestamptz`,
        [env,experiment,f.campaign,JSON.stringify(result),result.until]);
    }
    return result;
  })]);
  if (probe.status==='rejected') throw probe.reason;
  const pending=probe.value;
  await q(`UPDATE noa_meta_sync SET reports=jsonb_set(reports,'{pending}',$3::jsonb)
    WHERE environment=$1 AND experiment=$2 AND state='running'`,[env,experiment,JSON.stringify(pending)]);
  const failed=results.find(r=>r.status==='rejected');
  if (failed) throw failed.reason;
  if (flights.some(f=>f.historyMissing)) return 'history_unavailable';
  const payload=results.map(r=>r.value);
  if (flights.some(f=>f.start==null || f.start>=now))
    return flights.some(f=>f.delivery==='ACTIVE' && !f.start) || Object.values(pending.ads).some(a=>a.activity)
      ? 'awaiting_evidence':'waiting';
  if (payload.some(r=>r?.boundary)) return 'boundary';
  if (payload.some(r=>!r)) return 'incomplete';
  await record({account_id:account,currency:'ILS',source:'meta_delivery',is_test:false,
    checked_at:new Date(now).toISOString(),metrics_at:new Date(now).toISOString(),campaigns:payload});
  return flights.every(f=>f.start+72*hour<=now)?'complete':'synced';
}

export async function syncNoaSpend() {
  const params=[cfg.environment,experiment];
  const lease=await one(`INSERT INTO noa_meta_sync(environment,experiment,state)
    VALUES ($1,$2,'running') ON CONFLICT(environment,experiment) DO UPDATE
    SET state='running',started_at=now(),finished_at=NULL
    WHERE noa_meta_sync.started_at<now()-interval '2 minutes'
    RETURNING started_at::text AS stamp`,params);
  if (!lease) return {ok:true,state:'duplicate'};
  let state;
  try {state=await collect();}
  catch(e) {state=e instanceof SyncError ? e.message : 'sync_error';}
  const ok=['synced','waiting','complete','awaiting_evidence','incomplete','boundary'].includes(state);
  await q(`UPDATE noa_meta_sync SET state=$3,finished_at=now(),
    last_success_at=CASE WHEN $3 IN ('synced','complete') THEN now() ELSE last_success_at END
    WHERE environment=$1 AND experiment=$2 AND started_at=$4::timestamptz`,[...params,state,lease.stamp]);
  return {ok,state};
}
