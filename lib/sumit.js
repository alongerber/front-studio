// SUMIT (clearing through Upay): the server side of a card payment.
// The card itself never comes here. The page hands it straight to SUMIT, which answers with a one-time token, and only
// that token reaches this server. SUMIT charges it and issues the tax invoice/receipt in the same call.
import { cfg } from './config.js';
import { clip } from './util.js';
import { roastChannel } from './noa-channel.js';

const BASE = 'https://api.sumit.co.il';

// One POST. `answered:false` means that nobody knows what SUMIT did with the request.
async function call(path, body, timeout) {
  const credentials = { CompanyID: Number(cfg.sumit.companyId), APIKey: cfg.sumit.secret };
  try {
    const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'content-language': 'he' },
      body: JSON.stringify({ ...body, Credentials: credentials }), signal: AbortSignal.timeout(timeout) });
    const j = JSON.parse(await r.text());
    return r.ok && j && typeof j === 'object' && Number.isInteger(j.Status) ? { answered: true, status: j.Status, data: j.Data || null, technical: clip(j.TechnicalErrorDetails, 200) } : { answered: false, reason: 'http_' + r.status };
  } catch (e) { return { answered: false, reason: e.name === 'TimeoutError' ? 'timeout' : 'no_answer' }; }
}

// What may be kept of a payment: never the card, its token, its last digits or the holder's id.
export function keepable(p) {
  return { id: p.ID, status: p.Status ?? null, description: clip(p.StatusDescription, 200), amount: p.Amount, currency: p.Currency, date: p.Date || null, auth: p.AuthNumber || null };
}

/* The charge has three ends, and "unknown" is never treated as one of the other two:
   paid     SUMIT says that the payment is valid
   refused  SUMIT answered and took nothing
   unknown  no clear answer: the order waits and lib/sumit-check.js asks SUMIT what happened */
export async function chargeSumit(order, product, token) {
  const c = order.contact || {}, business = order.noa_channel === roastChannel ? '' : String(order.brief?.business_name || '').trim();
  const res = await call('/billing/payments/charge/', {
    SingleUseToken: token,
    // The document is made out to the business; the person's name stands in when there is none.
    // In a roast that field holds the groom, who must not find out from a receipt: it is made out to whoever orders.
    Customer: { ExternalIdentifier: order.order_id, SearchMode: 0, Name: clip(business || c.name, 120), Phone: c.phone || null, EmailAddress: c.email || null },
    Items: [{ Item: { Name: product.name, ExternalIdentifier: product.id }, Quantity: 1, UnitPrice: Number(product.amount), Description: 'הזמנה ' + order.order_id }],
    VATIncluded: true,                    // the page shows the final price; the VAT rate itself is SUMIT's own setting
    SendDocumentByEmail: !!c.email,
    CardTokenNotNeeded: true,             // the card is not saved for another time
  }, 28000);
  if (!res.answered) return { end: 'unknown', reason: res.reason };
  const payment = res.data?.Payment;
  if (res.status === 0 && payment?.ValidPayment === true && payment.ID) return { end: 'paid', payment, document: { id: res.data.DocumentID ?? payment.DocumentID ?? null, number: res.data.DocumentNumber ?? null } };
  if (res.status === 0 && payment?.ValidPayment === false) return { end: 'refused', payment, reason: 'declined' };
  if (res.status === 1 && !payment?.ValidPayment) return { end: 'refused', payment: payment || null, reason: 'refused' };
  return { end: 'unknown', reason: 'status_' + res.status + (res.technical ? ':' + res.technical : '') };
}

// Valid payments SUMIT holds between two moments, or null when it could not say.
export async function sumitPayments(from, to) {
  const all = [];
  for (let start = 0; start < 5000; start += 1000) {
    const res = await call('/billing/payments/list/', { Date_From: from.toISOString(), Date_To: to.toISOString(), Valid: true, StartIndex: start }, 12000);
    if (!res.answered || res.status !== 0) return null;
    all.push(...(res.data?.Payments || []));
    if (!res.data?.HasNextPage) return all;
  }
  return null;
}

// Israeli shekels only: 0 is ILS in SUMIT's currency list.
export const isShekel = currency => currency === 0 || currency === 'ILS' || currency === 'NIS';

// Do the keys of a test business work? Reads only: no card, no charge, no document. It says what SUMIT answered, never a
// key or an id. SUMIT issues every document of a test business under one made-up dealer number, which is how it is known.
const TEST_DEALER = '999999998';
export async function sumitKeysCheck(ask = fetch) {
  const { companyId, publicKey, secret } = cfg.sumit;
  const clean = t => [secret, publicKey, companyId].filter(Boolean).reduce((s, k) => s.split(k).join('***'), String(t || '')).slice(0, 200) || null;
  const post = async (path, body) => {
    // The page's own script sends a form, everything else is JSON.
    const form = body instanceof URLSearchParams;
    try {
      const r = await ask(BASE + path, { method: 'POST', headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', accept: 'application/json', 'content-language': 'he' }, body: form ? body.toString() : JSON.stringify(body), signal: AbortSignal.timeout(12000) });
      const j = JSON.parse(await r.text());
      return { http: r.status, status: j.Status ?? null, says: clean([j.UserErrorMessage, j.TechnicalErrorDetails].filter(Boolean).join(' | ')), data: j.Data ?? null };
    } catch (e) { return { http: null, status: null, says: e.name === 'TimeoutError' ? 'timeout' : 'no_answer', data: null }; }
  };
  const Credentials = { CompanyID: Number(companyId), APIKey: secret }, now = Date.now();
  const [business, payments, page] = await Promise.all([
    post('/website/companies/getdetails/', { Credentials }),
    post('/billing/payments/list/', { Credentials, Date_From: new Date(now - 2 * 864e5).toISOString(), Date_To: new Date(now + 864e5).toISOString(), StartIndex: 0 }),
    post('/creditguy/vault/tokenizesingleuse/', new URLSearchParams({ 'Credentials[CompanyID]': companyId, 'Credentials[APIPublicKey]': publicKey })),      // no card at all, so there is nothing to keep
  ]);
  const text = business.status === 0 && business.data ? JSON.stringify(business.data) : null;
  const short = r => ({ http: r.http, status: r.status, says: r.says });
  return { business: { ...short(business), test_business: text ? text.includes(TEST_DEALER) : null }, payments: { ...short(payments), count: payments.data?.Payments?.length ?? null }, page_key: short(page) };
}
