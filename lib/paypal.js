
// PayPal REST: OAuth, Orders v2 (create/capture/get), webhook signature postback.
import { cfg } from './config.js';

let tokenCache = { value: null, exp: 0, appId: null };

async function accessToken() {
  if (tokenCache.value && Date.now() < tokenCache.exp) return tokenCache.value;
  if (!cfg.paypal.clientId || !cfg.paypal.secret) throw new Error('PayPal credentials are not configured');
  const r = await fetch(cfg.paypal.base + '/v1/oauth2/token', {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(cfg.paypal.clientId + ':' + cfg.paypal.secret).toString('base64'),
               'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!r.ok) throw new Error('PayPal auth failed: ' + r.status);
  const j = await r.json();
  tokenCache = { value: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 300) - 60) * 1000, appId: j.app_id || null };
  return tokenCache.value;
}
export function resetPaypalToken() { tokenCache = { value: null, exp: 0, appId: null }; }
// Which PayPal app the server's keys belong to (the app id PayPal returns with the token; not a secret).
export async function paypalApp() { await accessToken(); return { app_id: tokenCache.appId }; }

async function call(method, path, body, requestId) {
  const headers = { authorization: 'Bearer ' + await accessToken(), 'content-type': 'application/json', prefer: 'return=representation' };
  if (requestId) headers['paypal-request-id'] = requestId;
  const r = await fetch(cfg.paypal.base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { ok: r.ok, status: r.status, data };
}

export async function createPaypalOrder(orderId, p) {
  const res = await call('POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{
      reference_id: orderId, custom_id: orderId, invoice_id: orderId,
      description: p.name,
      amount: { currency_code: p.currency, value: p.amount },
    }],
    application_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', brand_name: 'FRONT' },
  }, 'create-' + orderId);
  if (!res.ok) throw Object.assign(new Error('PayPal create failed: ' + res.status), { status: 502 });
  const result = res.data?.purchase_units ? res.data : await getPaypalOrder(res.data.id);
  const units = result.purchase_units || [];
  const unit = units[0];
  if (units.length !== 1 || unit.custom_id !== orderId || unit.amount?.value !== p.amount || unit.amount?.currency_code !== p.currency) {
    throw Object.assign(new Error('PayPal quote does not match the order'), {status:502});
  }
  return result;
}

export async function capturePaypalOrder(paypalOrderId) {
  return call('POST', `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {}, 'capture-' + paypalOrderId);
}

export async function getPaypalOrder(paypalOrderId) {
  const res = await call('GET', `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`);
  if (!res.ok) throw new Error('PayPal get order failed: ' + res.status);
  return res.data;
}

// One capture as PayPal holds it now (read only).
export async function getPaypalCapture(captureId) {
  const res = await call('GET', `/v2/payments/captures/${encodeURIComponent(captureId)}`);
  return { ok: res.ok, status: res.status, data: res.data };
}

// Ask PayPal whether this delivery is authentic. Needs the exact raw body.
export async function verifyWebhook(headers, rawBody) {
  if (!cfg.paypal.webhookId) throw new Error('PAYPAL_WEBHOOK_ID is not configured');
  const h = (k) => headers.get(k);
  const certUrl = h('paypal-cert-url') || '';
  try { if (!/(^|\.)paypal\.com$/.test(new URL(certUrl).hostname)) return false; } catch { return false; }
  const res = await call('POST', '/v1/notifications/verify-webhook-signature', {
    auth_algo: h('paypal-auth-algo'), cert_url: certUrl,
    transmission_id: h('paypal-transmission-id'), transmission_sig: h('paypal-transmission-sig'),
    transmission_time: h('paypal-transmission-time'), webhook_id: cfg.paypal.webhookId,
    webhook_event: JSON.parse(rawBody),
  });
  return res.ok && res.data && res.data.verification_status === 'SUCCESS';
}

// Webhook setup of the app the server's keys belong to (read only).
export async function listPaypalWebhooks() { return call('GET', '/v1/notifications/webhooks'); }
// Webhook event notifications of this app (GET only). `query` holds only documented filters
// (page_size, start_time, end_time, transaction_id, event_type); `next` is a pagination link PayPal returned.
export async function listPaypalWebhookEvents(query, next) {
  if (next) {
    const u = new URL(next);
    if (u.origin !== cfg.paypal.base || u.pathname !== '/v1/notifications/webhooks-events') throw new Error('unexpected next link');
    return call('GET', u.pathname + u.search);
  }
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== ''));
  return call('GET', '/v1/notifications/webhooks-events' + (qs.toString() ? '?' + qs : ''));
}
// One event notification as PayPal holds it (GET only).
export async function getPaypalWebhookEvent(eventId) {
  return call('GET', '/v1/notifications/webhooks-events/' + encodeURIComponent(eventId));
}
// PayPal's error body, reduced to what is safe to show: never headers, tokens or request bodies.
export function paypalError(res) {
  const d = (res && res.data) || {};
  return { http: res && res.status, name: d.name || d.error || null, message: d.message || d.error_description || (d.raw ? String(d.raw).slice(0, 200) : null),
    debug_id: d.debug_id || null,
    details: (d.details || []).slice(0, 5).map(x => ({ field: x.field || null, value: x.value != null ? String(x.value).slice(0, 80) : null, location: x.location || null, issue: x.issue || null, description: x.description || null })) };
}

// Pull the captures out of an order representation.
export function capturesOf(order) {
  const out = [];
  for (const pu of (order && order.purchase_units) || []) {
    for (const c of (pu.payments && pu.payments.captures) || []) out.push({ ...c, custom_id: c.custom_id || pu.custom_id, payee: pu.payee });
  }
  return out;
}

// Preview Sandbox only: create an order paid by a PayPal test card, so acceptance can run
// without a buyer browser login. Refuses outside Sandbox; production config forces live there.
export async function createSandboxCardOrder(orderId, p) {
  if (cfg.paypal.env !== 'sandbox' || cfg.environment === 'production') throw new Error('sandbox_only');
  const res = await call('POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{ reference_id: orderId, custom_id: orderId, invoice_id: orderId,
      description: p.name, amount: { currency_code: p.currency, value: p.amount } }],
    payment_source: { card: { number: '4005519200000004', expiry: '2030-12', security_code: '123', name: 'Sandbox Buyer',
      billing_address: { address_line_1: '1 Main St', admin_area_2: 'San Jose', admin_area_1: 'CA', postal_code: '95131', country_code: 'US' } } },
  }, 'sandbox-card-' + orderId);
  if (!res.ok) throw Object.assign(new Error('PayPal sandbox card create failed: ' + res.status), { status: 502, paypal: paypalError(res) });
  return res.data;
}
