// Server-side configuration. Secrets come only from environment variables.
const env = (k, d = '') => (process.env[k] ?? d);
// A price from a setting. Anything that is not a plain positive amount counts as not set.
const money = (value, fallback) => /^\d{2,4}(?:\.\d{1,2})?$/.test(String(value).trim()) && Number(value) > 0 ? Number(value).toFixed(2) : fallback;
const sumitKey = name => env((cfg.environment === 'production' ? 'SUMIT_' : 'SUMIT_TEST_') + name).trim();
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

  // Three films with Noa, on a page of their own (/noa-3). Whoever already paid for one pays the rest (lib/noa-three.js).
  three: {
    id: 'noa_three', name: 'שלושה סרטונים בהגשת נועה', amount: '1490.00', currency: 'ILS',
    get deliveryTime() { return cfg.noa.deliveryTime + ' את התסריטים ואת מועדי הסרטונים הבאים קובעים יחד בוואטסאפ.'; },
  },

  // The film for customers who came from the thief ad. Every price is a setting, and what has no setting does not exist:
  // no extra on the order page, no second film, no referral. The product id stays noa_590, which every step of an order
  // already knows; the order's own channel says that it is this film, and the order's own amount says what it costs.
  scene: {
    channel: 'wa_thief', name: 'סרטון קולנועי לעסק', currency: 'ILS',
    get amount() { return money(env('NOA_SCENE_PRICE'), '390.00'); },
    get extra() { return money(env('NOA_SCENE_EXTRA'), null); },             // one more ending and a short cut for stories
    get again() { return money(env('NOA_SCENE_AGAIN'), null); },             // a second film with the same characters
    againDays: 14,
    get referral() { return money(env('NOA_SCENE_REFERRAL'), null); },       // off the next film, once a friend has paid
    get floor() { return money(env('NOA_SCENE_FLOOR'), '290.00'); },         // no discount goes below this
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
  // Card payments through SUMIT, in place of PayPal. Off until PAYMENT_PROVIDER=sumit AND all three keys are there.
  // Outside production only the keys of a separate test business count, so a preview can never charge a real card,
  // even if the live keys were set for every environment by mistake.
  sumit: {
    // Production needs the switch itself. A preview with its own test keys and no switch uses them, so it can be tried.
    get chosen() { return env('PAYMENT_PROVIDER') ? env('PAYMENT_PROVIDER') === 'sumit' : cfg.environment === 'preview' && cfg.sumit.ready; },
    get companyId() { return sumitKey('COMPANY_ID'); },
    get publicKey() { return sumitKey('PUBLIC_KEY'); },                  // public by design: the page needs it to hand the card to SUMIT
    get secret() { return sumitKey('PRIVATE_KEY'); },
    get ready() { return /^\d{3,15}$/.test(cfg.sumit.companyId) && !!cfg.sumit.publicKey && !!cfg.sumit.secret; },
    get on() { return cfg.sumit.chosen && cfg.sumit.ready; },
  },
  // Money that counts for measurement: production, with whoever clears the payments set to live.
  get realMoney() { return cfg.environment === 'production' && (cfg.sumit.chosen ? cfg.sumit.ready : cfg.paypal.env === 'live'); },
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
  return [cfg.product, cfg.noa, cfg.three].find(product => product.id === id);
}

export function orderProduct(order) {
  const product = catalogProduct(order.product);
  // The film of the thief ad: its amount was set by the server when the order was opened, and an order keeps it when
  // the price changes afterwards.
  if (product === cfg.noa && order.noa_channel === cfg.scene.channel) {
    const amount = Number(order.amount);
    return Number.isFinite(amount) && amount >= Number(cfg.scene.floor) && order.currency === cfg.scene.currency
      ? { ...product, name: cfg.scene.name, amount: amount.toFixed(2), scene: true } : null;
  }
  // The rest of the price after a first film: only the sum the server itself wrote beside what was already paid.
  const credit = product === cfg.three ? Number(order.brief?.three?.credit) : 0;
  if (credit > 0) return Number(order.amount) === Number(product.amount) - credit && order.currency === product.currency
    ? { ...product, name: 'השלמה ל' + product.name, amount: Number(order.amount).toFixed(2), credit } : null;
  return product && Number(order.amount) === Number(product.amount) && order.currency === product.currency ? product : null;
}

export function orderLink(order, token) {
  const path = order.product === cfg.noa.id ? '/noa-order' : order.product === cfg.three.id ? '/noa-3' : '/thanks';
  return cfg.siteUrl + path + '#o=' + encodeURIComponent(order.order_id) + '&t=' + encodeURIComponent(token) +
    (order.noa_channel === cfg.scene.channel ? '&offer=scene' : '');
}
