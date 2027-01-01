// What production needs before it takes real orders. Shown in the dashboard; names only, never values.
import { cfg, TEST_AGENT_ID as TEST_AGENT } from './config.js';
const has = (k) => !!(process.env[k] || '').trim();

export function readiness() {
  const prod = cfg.environment === 'production';
  const checks = [
    ['checkout_enabled', !prod || process.env.CHECKOUT_ENABLED === 'true', 'CHECKOUT_ENABLED=true — פתיחת הזמנות אחרי בדיקות ואישור השקה'],
    ['database', has('DATABASE_URL'), 'DATABASE_URL — מסד נתונים נפרד לייצור'],
    ...(cfg.sumit.chosen ? [['sumit_keys', cfg.sumit.ready, (prod ? 'SUMIT_' : 'SUMIT_TEST_') + 'COMPANY_ID, PUBLIC_KEY, PRIVATE_KEY — מפתחות SUMIT']] : []),
    ...(cfg.sumit.chosen ? [] : [
    ['paypal_live', !prod || (process.env.PAYPAL_ENV === 'live'), 'PAYPAL_ENV=live'],
    ['paypal_keys', has('PAYPAL_CLIENT_ID') && has('PAYPAL_CLIENT_SECRET'), 'PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET (Live)'],
    ['paypal_webhook', has('PAYPAL_WEBHOOK_ID'), 'PAYPAL_WEBHOOK_ID — webhook Live אל ' + cfg.siteUrl + '/api/paypal/webhook'],
    ['paypal_payee', has('PAYPAL_MERCHANT_ID'), 'PAYPAL_MERCHANT_ID — חשבון המוכר Live'],
    ]),
    ['agent', has('ELEVENLABS_AGENT_ID') && (!prod || process.env.ELEVENLABS_AGENT_ID !== TEST_AGENT), 'ELEVENLABS_AGENT_ID — סוכנת ייצור (לא סוכנת הבדיקה)'],
    ['agent_webhook', has('ELEVENLABS_WEBHOOK_SECRET'), 'ELEVENLABS_WEBHOOK_SECRET — webhook שיחות אל ' + cfg.siteUrl + '/api/elevenlabs/webhook'],
    ['emails', has('MAKE_NOTIFY_URL'), 'MAKE_NOTIFY_URL — מיילים'],
    ['emails_key', has('MAKE_NOTIFY_KEY'), 'MAKE_NOTIFY_KEY — מפתח שתרחיש Make בודק לפני כל מייל'],
    ['admin', has('ADMIN_EMAIL'), 'ADMIN_EMAIL — כניסה לדשבורד'],
    ['no_test_recipients', !prod || !has('NOTIFY_TEST_RECIPIENTS'), 'NOTIFY_TEST_RECIPIENTS לא מוגדר בייצור'],
    ['meta_pixel', has('META_PIXEL_ID'), 'META_PIXEL_ID'],
    ['meta_capi', has('META_CAPI_TOKEN'), 'META_CAPI_TOKEN — רכישות לשרת של Meta'],
    ['meta_no_test_code', !prod || !has('META_TEST_EVENT_CODE'), 'META_TEST_EVENT_CODE לא מוגדר בייצור'],
    ['site_url', has('SITE_URL') && /^https:\/\//.test(cfg.siteUrl), 'SITE_URL — כתובת האתר הסופית (בקישורים במיילים)'],
    ['cron', has('CRON_SECRET'), 'CRON_SECRET — ריצת שחזור יומית'],
  ];
  return { environment: cfg.environment, site_url: cfg.siteUrl, ok: checks.every(c => c[1]),
           checks: checks.map(([key, ok, what]) => ({ key, ok, what })) };
}

// Configuration checks cannot prove that providers work. Real checkout also requires an explicit release switch.
// Measurement and the optional agent do not block manual briefing; payment, email and recovery settings do.
export function checkoutStatus() {
  if (cfg.environment !== 'production') {
    const ready = cfg.sumit.chosen ? cfg.sumit.ready : !!(cfg.paypal.clientId && cfg.paypal.secret);
    return { open:ready, reason:ready ? null : 'sandbox_not_configured' };
  }
  if (!cfg.deliveryTime.trim()) return { open: false, reason: 'checkout_closed_delivery_time' };
  const required = new Set(['checkout_enabled', 'database', 'sumit_keys', 'paypal_live', 'paypal_keys', 'paypal_webhook',
    'paypal_payee', 'emails', 'emails_key', 'admin', 'no_test_recipients', 'site_url', 'cron']);
  const blocked = readiness().checks.some(c => required.has(c.key) && !c.ok);
  return { open: !blocked, reason: blocked ? 'checkout_unavailable' : null };
}
