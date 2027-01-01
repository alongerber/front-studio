// Public, non-secret configuration for the browser.
import {updatesEnabled} from '../lib/noa-service.js';
import { cfg, catalogProduct } from '../lib/config.js';
import { json, handle } from '../lib/util.js';
import { CLIENT_TOOLS, PAGE_PROTOCOL } from '../lib/agent-tools.js';
import { checkoutStatus } from '../lib/readiness.js';

export const GET = handle(async request => {
  const id = new URL(request.url).searchParams.get('product');
  const product = id === null ? cfg.product : catalogProduct(id);
  if (!product) return json({error:'unknown_product'}, 400);
  const agentId = cfg.elevenlabs.agentId || null;
  if (!agentId) console.error('[config] CONFIGURATION ERROR: ELEVENLABS_AGENT_ID is not set in ' + cfg.environment + '; the conversation is disabled (no fallback to the test agent)');
  return json({
  environment: cfg.environment,
  site_version: cfg.siteVersion,
  paypal_client_id: cfg.paypal.clientId || null,      // client id is public by design; the secret never leaves the server
  paypal_env: cfg.paypal.env,
  // Who clears the card. With SUMIT the page needs its public key; the private one never leaves the server.
  payment_provider: cfg.sumit.chosen ? 'sumit' : 'paypal',
  ...(cfg.sumit.on ? {sumit:{company_id:Number(cfg.sumit.companyId), public_key:cfg.sumit.publicKey}} : {}),
  test_mode: cfg.environment !== 'production',        // preview/test: no real money (no Bit, PayPal sandbox only)
  delivery_time: product.deliveryTime || cfg.deliveryTime || null,
  checkout_open: checkoutStatus().open,
  bit_enabled: cfg.environment === 'production' && process.env.BIT_ENABLED === 'true' && /^972[0-9]{8,9}$/.test(process.env.BIT_WHATSAPP || ''),
  bit_phone: cfg.environment === 'production' && process.env.BIT_ENABLED === 'true' && /^972[0-9]{8,9}$/.test(process.env.BIT_WHATSAPP || '') ? process.env.BIT_WHATSAPP : null,
  product: product.id,
    ...(product.id===cfg.noa.id?{service_updates:updatesEnabled()}:{}),
    currency: product.currency,
  amount: product.amount,
  consent_mode: cfg.consentMode,
  pixel_id: cfg.meta.browserPixelId || null,          // null = no browser pixel here (preview without a separate test pixel)
  agent_id: agentId,                                  // null = no conversation in this environment
  agent_error: agentId ? null : 'agent_not_configured',
  agent_client_tools: CLIENT_TOOLS,                   // the page checks it has all of these before a conversation starts
  page_protocol: PAGE_PROTOCOL,
  site_build: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null,
}, 200, { 'cache-control': 'public, max-age=60' });
});
