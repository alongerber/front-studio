// Server-side configuration. Secrets come only from environment variables.
const env = (k, d = '') => (process.env[k] ?? d);
export const TEST_AGENT_ID = 'agent_5801m4a74w3dfawt9hdjhbe1nrjc';   // the v5 test agent: never used in production

export const cfg = {
  // The hosting platform owns the environment. A local override must never turn a deployed preview into production.
  get environment() { return env('VERCEL_ENV') || env('FRONT_ENV') || 'development'; },
  get siteUrl() {
    const previewHost = cfg.environment === 'preview' && env('VERCEL_URL');
    const defaultUrl = previewHost ? `https://${previewHost}` : 'https://front-studio.vercel.app';
    return env('SITE_URL', defaultUrl).replace(/\/$/, '');
  },
  get siteVersion() { return env('SITE_VERSION') || ('v5.0.0' + (env('VERCEL_GIT_COMMIT_SHA') ? '+' + env('VERCEL_GIT_COMMIT_SHA').slice(0, 7) : '')); },

  // Default product for callers and orders predating the Noa offer.
  product: { id: 'ad_1290', name: 'פרסומת לעסק', amount: '1290.00', currency: 'ILS' },

  noa: {
    id: 'noa_590', name: 'סרטון בהגשת נועה', amount: '590.00', currency: 'ILS',
    regularAmount: '990.00', launchBusinessLimit: 10,
    deliveryTime: 'עד 7 ימי עסקים למסירה ראשונה. הספירה מתחילה ביום העסקים שאחרי התשלום המאומת. ימי המתנה לחומרים חיוניים שסוכמו עוצרים את הספירה.',
  },

  paypal: {
    // sandbox | live. Live money only in production: a preview or test deployment is sandbox whatever PAYPAL_ENV says.
    get env() { return cfg.environment === 'production' && env('PAYPAL_ENV') === 'live' ? 'live' : 'sandbox'; },
    get base() { return cfg.paypal.env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'; },
    get clientId() { return env('PAYPAL_CLIENT_ID'); },
    get secret() { return env('PAYPAL_CLIENT_SECRET'); },
    get webhookId() { return env('PAYPAL_WEBHOOK_ID'); },
    get merchantId() { return env('PAYPAL_MERCHANT_ID'); },             // payee check; if empty the check is reported as skipped
  },
  meta: {
    get pixelId() { return env('META_PIXEL_ID'); },
    get token() { return env('META_CAPI_TOKEN'); },
    get version() { return env('META_GRAPH_VERSION', 'v25.0'); },
    get testCode() { return env('META_TEST_EVENT_CODE'); },              // set only in preview/test
    // The browser pixel has no test mode: outside production it loads only a separate test pixel, if one is set,
    // so preview visits never reach the real dataset as real PageView / Contact / InitiateCheckout.
    get browserPixelId() { return cfg.environment === 'production' ? env('META_PIXEL_ID') : env('META_BROWSER_TEST_PIXEL_ID'); },
  },
  elevenlabs: {
    get webhookSecret() { return env('ELEVENLABS_WEBHOOK_SECRET'); },
    // Outside production the v5 test agent is the default. In production there is no fallback: a missing
    // ELEVENLABS_AGENT_ID means no conversation (and a logged configuration error), never the test agent.
    get agentId() { return env('ELEVENLABS_AGENT_ID').trim() || (cfg.environment === 'production' ? '' : TEST_AGENT_ID); },
  },
  make: {
    get notifyUrl() { return env('MAKE_NOTIFY_URL'); },                 // emails only
    // API key Make checks (header x-make-apikey) before any route runs. Sent whenever set; Make enforces it only once
    // its hook has API-key authentication turned on (see docs/MAKE_AUTH.md), so setting it first breaks nothing.
    get notifyKey() { return env('MAKE_NOTIFY_KEY'); },
    // Outside production, customer emails go only to these addresses (comma separated). Empty = none.
    get testRecipients() { return env('NOTIFY_TEST_RECIPIENTS', '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean); },
  },
  admin: {
    get user() { return env('ADMIN_USER'); },
    get passwordHash() { return env('ADMIN_PASSWORD_HASH'); },          // scrypt$<salt hex>$<hash hex>
    // The one address that may receive an admin sign-in link (no password anywhere). Empty = link sign-in off.
    get email() { return env('ADMIN_EMAIL', '').trim().toLowerCase(); },
  },
  // Delivery time shown before payment. Approved by Alon 10/10/2026; DELIVERY_TIME_TEXT may override it.
  // Production takes no orders if this is ever empty.
  approvedDeliveryTime: '7 ימי עסקים מרגע ההזמנה',
  get deliveryTime() { return env('DELIVERY_TIME_TEXT') || cfg.approvedDeliveryTime; },
  get cronSecret() { return env('CRON_SECRET'); },
  get consentMode() { return env('CONSENT_MODE', 'opt_in'); },          // opt_in until a policy is decided
};

export function catalogProduct(id) {
  return [cfg.product, cfg.noa].find(product => product.id === id);
}

export function orderProduct(order) {
  const product = catalogProduct(order.product);
  return product && Number(order.amount) === Number(product.amount) && order.currency === product.currency ? product : null;
}

export function orderLink(order, token) {
  const path = order.product === cfg.noa.id ? '/noa-order' : '/thanks';
  return cfg.siteUrl + path + '#o=' + encodeURIComponent(order.order_id) + '&t=' + encodeURIComponent(token);
}
