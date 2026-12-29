// A SUMIT charge whose answer never arrived. The order waits as "pending", so nobody pays twice, and SUMIT is asked
// what became of it: found means paid, a clear "nothing there" opens the order for another try.
import { q } from './db.js';
import { cfg } from './config.js';
import { isShekel, sumitPayments } from './sumit.js';
import { applySumit, releaseSumit } from './payment.js';

const SETTLED_AFTER = 4 * 60e3;          // a charge cannot still be on its way after this long
// A whole day each way: a clock or time zone read differently at SUMIT must never look like "nothing was charged".
const DAY = 24 * 3600e3;

export async function settleSumit({ orderId = null, limit = 10 } = {}) {
  if (!cfg.sumit.on) return [];
  // STARTED is a charge whose server stopped before it wrote the end.
  const open = await q(`SELECT p.id, p.order_id, p.capture_id, p.amount, p.created_at, now() AS now FROM payments p JOIN orders o USING (order_id)
    WHERE p.provider='sumit' AND (p.status='UNKNOWN' OR (p.status='STARTED' AND p.created_at < now() - interval '90 seconds'))
      AND o.environment=$1 AND o.paid_at IS NULL AND ($2::text IS NULL OR p.order_id=$2) ORDER BY p.created_at LIMIT $3`, [cfg.environment, orderId, limit]);
  const out = [];
  for (const row of open) {
    const at = new Date(row.created_at).getTime(), now = new Date(row.now).getTime();
    const payments = await sumitPayments(new Date(at - DAY), new Date(at + DAY));
    if (!payments) { out.push({ order_id: row.order_id, end: 'no_answer' }); continue; }
    const same = payments.filter(p => p.ValidPayment === true && Number(p.Amount) === Number(row.amount) && isShekel(p.Currency));
    const known = new Set((await q(`SELECT capture_id FROM payments WHERE capture_id = ANY($1)`, [same.map(p => 'sumit:' + p.ID)])).map(r => r.capture_id));
    const free = same.filter(p => !known.has('sumit:' + p.ID));
    // Two waiting orders of one sum, or two payments that fit: a person decides, not a guess.
    const rivals = open.filter(x => x.id !== row.id && Number(x.amount) === Number(row.amount) && Math.abs(new Date(x.created_at) - at) < 2 * SETTLED_AFTER);
    if (free.length === 1 && !rivals.length) { await applySumit(row.order_id, row.capture_id, { payment: free[0], document: null }, 'check'); out.push({ order_id: row.order_id, end: 'paid' }); }
    else if (!free.length && now - at > SETTLED_AFTER) { await releaseSumit(row.order_id, row.capture_id, 'NOT_CHARGED'); out.push({ order_id: row.order_id, end: 'not_charged' }); }
    else out.push({ order_id: row.order_id, end: free.length ? 'needs_a_person' : 'waiting' });
  }
  return out;
}
