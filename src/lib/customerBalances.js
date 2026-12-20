import { isCancelled } from '@/lib/ledger';
import { parseDate } from '@/lib/customerAccount';

const r2 = (v) => Math.round(v * 100) / 100;
const ts = (raw) => parseDate(raw)?.getTime() || 0;

/**
 * What every customer owes, the desktop's sum: Σ(active invoice − write-off) − Σ payments
 * − Σ(returns − cash refunded) + open custom bills. The Customers page and New sale share it,
 * so both always show the same figure.
 */
export function customerBalances({ customers, sales, payments, returns, khatas, khataPayments, accountTxns, historyLoaded }) {
  const agg = new Map(customers.map((c) => [String(c.id), { purchased: 0, paid: 0, net: 0, khata: 0, last: 0 }]));
  const get = (id) => agg.get(String(id));
  const owner = new Map();
  for (const s of sales) {
    const a = s.customer_id != null && get(s.customer_id); if (!a) continue;
    a.last = Math.max(a.last, ts(s.date_created));
    if (isCancelled(s)) continue;
    owner.set(String(s.id), a);
    const v = (Number(s.total) || 0) - (Number(s.write_off_amount) || 0); a.purchased += v; a.net += v;
  }
  for (const p of payments) { const a = p.customer_id != null && get(p.customer_id); if (!a) continue; a.paid += Number(p.amount) || 0; a.net -= Number(p.amount) || 0; a.last = Math.max(a.last, ts(p.date_added || p.date_created)); }
  // Returns lower the debt; cash handed back raises it again (the larger of the return's record and the till refund, desktop rule)
  const refundTx = new Map();
  for (const t of accountTxns) { const m = t?.type === 'out' && t?.category === 'sale_return' && /^Return for Sale #(\d+)/.exec(String(t.note || '')); if (m) refundTx.set(m[1], (refundTx.get(m[1]) || 0) + (Number(t.amount) || 0)); }
  const retBySale = new Map();
  for (const r of returns) { const k = String(r.sale_id); if (!owner.has(k)) continue; const e = retBySale.get(k) || { ret: 0, cr: 0 }; e.ret += Number(r.total_returned) || 0; e.cr += Number(r.cash_refunded) || 0; retBySale.set(k, e); }
  for (const [k, e] of retBySale) owner.get(k).net -= e.ret - Math.max(e.cr, refundTx.get(k) || 0);
  const kPaid = new Map(); for (const p of khataPayments) kPaid.set(String(p.khata_id), (kPaid.get(String(p.khata_id)) || 0) + (Number(p.amount) || 0));
  for (const k of khatas) { if (String(k.status || '').toLowerCase() === 'closed') continue; const a = get(k.customer_id); if (a) a.khata += Math.max(0, (Number(k.total_amount) || 0) - (kPaid.get(String(k.id)) || 0)); }
  // Balance = bill balance + open custom bills, the desktop's sum. With the full history loaded it is worked
  // out from the bills — the same sum the customer's page shows — so the list can't read "settled" off a stored
  // figure another device left behind. With only recent bills loaded, the stored balance is used instead
  // (old bills are missing). Money paid ahead on normal bills reduces what custom bills owe (full history only).
  return customers.map((c) => {
    const a = get(c.id); const stored = Number(c.outstanding_balance);
    const credit = historyLoaded ? Math.max(0, -a.net) : 0;
    const khataNet = Math.max(0, a.khata - credit);
    const billBalance = historyLoaded ? Math.max(0, a.net) : (Number.isFinite(stored) ? stored : Math.max(0, a.net));
    return { ...c, outstanding_balance: historyLoaded ? r2(billBalance) : c.outstanding_balance, purchased: a.purchased, paid: a.paid, balance: r2(billBalance + khataNet), last: a.last };
  });
}
