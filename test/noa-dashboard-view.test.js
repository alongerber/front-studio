import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, sql, call, mock } from './helpers.js';
import { migrate } from '../lib/db.js';
import { newToken, sha256 } from '../lib/util.js';
import { GET } from '../api/noa/dashboard.js';
import { dashboardMetrics } from '../lib/noa-dashboard-view.js';
import { GET as summary } from '../api/admin/summary.js';
import { GET as customers } from '../api/admin/wa-customers.js';
import { GET as order } from '../api/admin/order.js';
import { POST as manage } from '../api/admin/manage.js';

const path = '/api/noa/dashboard';
const key = newToken();
const bearer = { authorization: 'Bearer ' + key };
const view = headers => call(GET, 'GET', path, { headers });
function setDigest(t) {
  const old = process.env.NOA_DASHBOARD_VIEW_SHA256;
  t.after(() => {
    if (old === undefined) delete process.env.NOA_DASHBOARD_VIEW_SHA256;
    else process.env.NOA_DASHBOARD_VIEW_SHA256 = old;
  });
  process.env.NOA_DASHBOARD_VIEW_SHA256 = sha256(key);
}

test('unconfigured, anonymous, query-string and invalid requests are denied before any DB access', async t => {
  setDigest(t);
  assert.equal((await view({})).status, 401);
  assert.equal((await view({authorization: 'Bearer ' + newToken()})).status, 401);
  assert.equal((await view({cookie:'front_admin=' + key})).status, 401);
  assert.equal((await call(GET, 'GET', path + '?view=' + key)).status, 401);
  assert.equal((await call(GET, 'POST', path, {headers:bearer})).status, 405);
  delete process.env.NOA_DASHBOARD_VIEW_SHA256;
  assert.equal((await view(bearer)).status, 401);
});

test('link and scoped cookie read campaign totals, authorise no admin endpoint and expire on rotation', async t => {
  setDigest(t);
  await freshDb();
  await migrate();
  await sql(`INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at)
    VALUES ('test','fixture','wa_ad',now()-interval '1 hour',now()+interval '1 hour',150,'ACTIVE',now())`);
  await sql(`INSERT INTO wa_messages(environment,id,contact_id,body,direction,message_at,status,is_test,noa_channel)
    VALUES ('test','one','private-contact','private-content','in',now()-interval '5 minutes','received',false,'wa_ad'),
           ('test','two','private-qa','private-test','in',now()-interval '5 minutes','received',true,'wa_ad')`);
  const r = await view(bearer);
  assert.equal(r.status, 200);
  assert.equal(r.data.routes.find(row=>row.channel==='wa_ad').contacts, 1);
  assert.equal(r.data.flights[0].spend_ils, null);
  assert.doesNotMatch(JSON.stringify(r.data), /private-|contact_id|recent_orders|token|password|phone/);
  assert.ok(!JSON.stringify(r.data).includes(key));
  assert.match(r.headers.get('cache-control'), /no-store/);
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /^__Secure-front_noa_view=/);
  for (const attr of ['Path=/api/noa/dashboard','Max-Age=2592000','Secure','HttpOnly','SameSite=Strict'])
    assert.ok(cookie.split('; ').includes(attr), attr);
  const remembered = {cookie:'other=x; '+cookie.split(';')[0]+'; next=y'};
  const again = await view(remembered);
  assert.equal(again.status, 200);
  assert.equal(again.headers.get('set-cookie'), null);
  assert.equal((await view({...remembered,authorization:'Bearer '+newToken()})).status, 401);
  for (const headers of [bearer,remembered]) {
    for (const [handler,url] of [[summary,'summary'],[summary,'summary?view=noa'],[order,'order'],[customers,'wa-customers']]) {
      assert.equal((await call(handler,'GET','/api/admin/'+url,{headers})).status, 401);
    }
    assert.equal((await call(manage,'POST','/api/admin/manage',{headers,body:{action:'support_done'}})).status, 401);
  }
  assert.equal((await sql('SELECT count(*)::int AS n FROM admin_tokens'))[0].n, 0);
  assert.equal(mock.calls.length, 0);
  process.env.NOA_DASHBOARD_VIEW_SHA256 = sha256(newToken());
  assert.equal((await view(remembered)).status, 401);
  assert.equal((await view(bearer)).status, 401);
});

test('only explicit dashboard fields are exported, including in nested rows', () => {
  const privateData = {phone:'private-phone',details:'private-details',email:'private-mail'};
  const raw = {
    ...privateData, currency:'ILS', generated_at:new Date(), flights:[{...privateData,spend_ils:null}],
    registered:[{...privateData,arm:'wa_ad_b',pending:{...privateData,spend_ils:'0.00'}}],
    routes:[{...privateData,paid:0,economics:{...privateData,within_target:false,cac_ils:null}}],
    traffic:[{...privateData,visible:'0'}],sync:{...privateData,state:'synced',reports:privateData},
    clarity:{...privateData,sessions:2,checked_at:privateData},
  };
  const output = dashboardMetrics(raw);
  assert.doesNotMatch(JSON.stringify(output), /private-|reports|phone|details|email/);
  assert.equal(output.generated_at, raw.generated_at);
  assert.deepEqual(output.routes, [{paid:0,economics:{within_target:false,cac_ils:null}}]);
  assert.deepEqual(output.registered, [{arm:'wa_ad_b',pending:{spend_ils:'0.00'}}]);
  assert.deepEqual(output.traffic, [{visible:'0'}]);
  assert.deepEqual(output.clarity, {sessions:2});
});
