// Custom bills with a vendor (vendor_khata): the same records the desktop writes, so the cash book,
// the linked purchase and the bill always move together (main.ts add / delete-vendor-khata-payment).
import { localStamp, parseDate } from './customerAccount';
import { isCancelled } from './ledger';

const same = (a, b) => String(a) === String(b);
const num = (v) => Number(v) || 0;
const time = (raw) => +(parseDate(raw) || 0) || 0;
const cashNote = (bill) => `Custom Bill Payment — ${bill.title || ''}`;
export const customBillPayments = (bill, khataPayments) => khataPayments.filter((p) => same(p.khata_id, bill.id));

/** Pay (part of) one custom bill. The money leaves the chosen account; a linked purchase is paid too. */
export function buildCustomBillPayment({ bill, amount, note, accountId, purchases = [], nextId }) {
  const now = localStamp(); const memo = (note || '').trim(); const events = []; let mirrored = null;
  const linked = bill.purchase_id ? purchases.find((p) => same(p.id, bill.purchase_id)) : null;
  if (linked && !isCancelled(linked)) {
    mirrored = nextId();
    events.push({ entityType: 'vendor_payment', operation: 'create', payload: { id: mirrored, vendor_id: bill.vendor_id, amount, notes: `Custom Bill: ${bill.title}${memo ? ` — ${memo}` : ''}`, purchase_id: bill.purchase_id, date_created: now } });
  }
  events.push({ entityType: 'vendor_khata_payment', operation: 'create', payload: { id: nextId(), khata_id: bill.id, amount, note: memo || null, date_created: now, vendor_payment_id: mirrored } });
  if (accountId) events.push({ entityType: 'account_txn', operation: 'create', payload: { id: nextId(), account_id: Number(accountId), type: 'out', amount, category: 'purchase', note: `${cashNote(bill)}${memo ? ` — ${memo}` : ''}`, date_created: now } });
  return events;
}

/**
 * The cash entry that belongs to a payment on a custom bill, or null. Older web payments never wrote
 * one, so when two payments of the same size share a title, only a clear match is taken.
 */
export function customBillTxn({ payment, bill, payments = [], accountTxns = [], used = new Set() }) {
  const at = time(payment.date_created);
  const found = accountTxns.filter((t) => !used.has(String(t.id)) && t.type === 'out' && Math.abs(num(t.amount) - num(payment.amount)) < 0.01 && String(t.note || '').startsWith(cashNote(bill)));
  if (!found.length) return null;
  const exact = found.find((t) => at && Math.abs(time(t.date_created) - at) <= 5000);
  if (exact) return exact;
  const alike = customBillPayments(bill, payments).filter((p) => Math.abs(num(p.amount) - num(payment.amount)) < 0.01).length;
  return found.length >= alike ? found[0] : null;
}

/** Take one payment off a custom bill, with its copy on the linked purchase and its cash entry. */
export function buildDeleteCustomBillPayment({ payment, bill, payments, accountTxns }) {
  const events = [{ entityType: 'vendor_khata_payment', operation: 'delete', payload: { id: payment.id } }];
  const mirrored = payment.vendor_payment_id ?? payment.mirrored_vendor_payment_id;
  if (mirrored) events.push({ entityType: 'vendor_payment', operation: 'delete', payload: { id: mirrored } });
  const txn = customBillTxn({ payment, bill, payments, accountTxns });
  if (txn) events.push({ entityType: 'account_txn', operation: 'delete', payload: { id: txn.id } });
  return events;
}

/** Delete a custom bill with its payments. Payments that also paid a purchase stay on that purchase, with their cash. */
export function buildDeleteCustomBill({ bill, payments, vendorPayments = [], accountTxns }) {
  const events = []; const used = new Set();
  for (const p of customBillPayments(bill, payments)) {
    events.push({ entityType: 'vendor_khata_payment', operation: 'delete', payload: { id: p.id } });
    if (p.vendor_payment_id && vendorPayments.some((v) => same(v.id, p.vendor_payment_id))) continue;
    const txn = customBillTxn({ payment: p, bill, payments, accountTxns, used });
    if (txn) { used.add(String(txn.id)); events.push({ entityType: 'account_txn', operation: 'delete', payload: { id: txn.id } }); }
  }
  events.push({ entityType: 'vendor_khata', operation: 'delete', payload: { id: bill.id } });
  return events;
}
