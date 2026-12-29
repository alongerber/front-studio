// SUMIT (clearing through Upay): the server side of a card payment.
// The card itself never comes here. The page hands it straight to SUMIT, which answers with a one-time token, and only
// that token reaches this server. SUMIT charges it and issues the tax invoice/receipt in the same call.
import { cfg } from './config.js';
import { clip } from './util.js';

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
  const c = order.contact || {}, business = String(order.brief?.business_name || '').trim();
  const res = await call('/billing/payments/charge/', {
    SingleUseToken: token,
    // The document is made out to the business; the person's name stands in when there is none.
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
