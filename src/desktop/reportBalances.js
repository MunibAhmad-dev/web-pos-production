import { isCancelled } from '@/lib/ledger';
import { all, at, by, num, one, sum } from './records';

/**
 * What each customer owes on normal bills up to `to` (the desktop balance sheet's sum): bills less write-offs,
 * less payments, less returned goods that weren't refunded in cash. Below zero means they paid ahead.
 */
export function salesOwed(to = Infinity) {
  // Cash handed back is on the return, in the cash book, or both: the larger one counts
  const refunds = new Map();
  for (const t of all('account_txn')) {
    const m = t.type === 'out' && t.category === 'sale_return' && /^Return for Sale #(\d+)/.exec(String(t.note || ''));
    if (m) refunds.set(m[1], (refunds.get(m[1]) || 0) + num(t.amount));
  }
  const owed = new Map(); const add = (id, v) => owed.set(String(id), (owed.get(String(id)) || 0) + v);
  for (const s of all('sale')) {
    if (s.customer_id == null || isCancelled(s) || at(s.date_created) > to || !one('customer', s.customer_id)) continue;
    const back = by('sale_return', 'sale_id', s.id);
    add(s.customer_id, num(s.total) - num(s.write_off_amount) - (sum(back, (r) => r.total_returned) - Math.max(sum(back, (r) => r.cash_refunded), refunds.get(String(s.id)) || 0)));
  }
  for (const p of all('customer_payment')) {
    if (p.customer_id == null || at(p.date_added || p.date_created) > to || !one('customer', p.customer_id)) continue;
    // A payment on a bill made after `to` belongs with that bill
    const bill = p.sale_id ? one('sale', p.sale_id) : null;
    if (bill && !isCancelled(bill) && at(bill.date_created) > to) continue;
    add(p.customer_id, -num(p.amount));
  }
  return owed;
}
