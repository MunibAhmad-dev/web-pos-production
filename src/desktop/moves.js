// Cash and stock moves shared by the purchase and vendor actions. The wording in the cash book matters:
// the desktop finds its own entries again by these notes when a payment is edited or deleted.
import { localStamp } from '@/lib/customerAccount';
import { all, by, daysAgo, db, ev, netOwed, num, r2, r6, raw } from './records';

// ── Cash book ────────────────────────────────────────────────────────────────
export function accountsNow() {
  const moved = new Map();
  for (const t of all('account_txn')) {
    const k = String(t.account_id); if (!moved.has(k)) moved.set(k, { in: 0, out: 0 });
    if (t.type === 'in' || t.type === 'out') moved.get(k)[t.type] += num(t.amount);
  }
  return all('account').map((a) => {
    const m = moved.get(String(a.id)) || { in: 0, out: 0 };
    return { ...a, is_default: num(a.is_default), total_in: r2(m.in), total_out: r2(m.out), current_balance: r2(num(a.opening_balance) + m.in - m.out) };
  }).sort((a, b) => b.is_default - a.is_default || String(a.type).localeCompare(String(b.type)) || String(a.name).localeCompare(String(b.name)));
}
/** The chosen account, or the shop's default one. */
export const payFrom = (id) => num(id) || all('account').find((a) => num(a.is_default) === 1)?.id || null;
export const cash = (accountId, type, amount, category, note, date = localStamp()) =>
  ev('account_txn', 'create', { id: db().nextId(), account_id: Number(accountId), type, amount: r2(amount), category, note, date_created: date });

export const paymentNote = (notes, purchaseId) => `Vendor payment — ${notes || (purchaseId ? `PO #${purchaseId}` : 'Manual payment')}`;
/** The cash entry behind a vendor payment: its own mark first, then the way older payments were written. */
export function cashOf(p) {
  const out = all('account_txn').filter((t) => t.type === 'out');
  if (p.payment_group) return out.find((t) => String(t.note || '').includes(`[SPG:${p.payment_group}]`)) || null;
  const marked = out.find((t) => String(t.note || '').includes(`[VPId:${p.id}]`)); if (marked) return marked;
  const same = out.filter((t) => Math.abs(num(t.amount) - num(p.amount)) < 0.005); const notes = String(p.notes || '');
  const noted = (note) => same.find((t) => t.note === note);
  return noted(paymentNote(p.notes, p.purchase_id))
    || (notes.startsWith('Custom Bill: ') && noted(`Custom Bill Payment — ${notes.slice(13)}`))
    || (notes === `Initial Payment for PO #${p.purchase_id}` && noted(`Purchase payment — PO #${p.purchase_id}`)) || null;
}

const rs = (n) => Math.round(n).toLocaleString('en-PK');
/** Paying more than is owed has to be confirmed as money paid ahead. */
export function guardAdvance(amount, vendorId, allowed) {
  const owed = Math.max(0, netOwed(vendorId));
  if (!allowed && amount > owed + 1) throw new Error(`This is Rs ${rs(amount - owed)} more than the Rs ${rs(owed)} you owe this vendor. To keep the extra as an advance, use Record Payment in the vendor’s quick view.`);
}

// ── Stock ────────────────────────────────────────────────────────────────────
export const isMedicine = (p) => num(p?.is_pharmacy) === 1;
export const lotsOf = (batchId) => by('product_batch', 'inventory_batch_id', batchId);

/** The sellable lot behind a medicine's stock batch. */
export const lotFor = (batch, { no, expiry, sale, barcode }) => ev('product_batch', 'create', {
  id: db().nextId(), product_id: batch.product_id, batch_no: String(no || '').trim() || (batch.purchase_id ? `PO-${batch.purchase_id}` : 'OPENING'), barcode: barcode || '',
  sale_price: num(sale), purchase_price: num(batch.purchase_price), stock: num(batch.quantity_remaining), expiry_date: expiry || '', purchase_id: batch.purchase_id ?? null, inventory_batch_id: batch.id, date_created: localStamp(),
});

/** Collects stock changes so each product is sent once, with its final numbers. */
export function stockMoves() {
  const changed = new Map();
  const get = (id) => {
    const k = String(id);
    if (!changed.has(k)) { const p = raw('product', k); if (!p) return null; changed.set(k, { ...p }); }
    return changed.get(k);
  };
  return {
    get,
    move: (id, quantity) => { const p = get(id); if (p) p.stock = r6(num(p.stock) + quantity); },
    /** A medicine's own expiry date is the nearest one among the lots it has left after `events`. */
    events: (now, events = []) => {
      for (const p of changed.values()) {
        if (!isMedicine(p)) continue;
        const lots = new Map(by('product_batch', 'product_id', p.id).map((l) => [String(l.id), l]));
        for (const e of events) {
          if (e.entityType !== 'product_batch') continue;
          if (e.operation === 'delete') lots.delete(String(e.payload.id)); else if (String(e.payload.product_id) === String(p.id)) lots.set(String(e.payload.id), e.payload);
        }
        const dates = [...lots.values()].filter((l) => num(l.stock) > 0 && l.expiry_date).map((l) => String(l.expiry_date).slice(0, 10)).sort(); const today = daysAgo(0);
        const next = dates.find((d) => d >= today) || dates[0]; if (next) p.expiry_date = next;
      }
      return [...changed.values()].map((p) => ev('product', 'update', { ...p, updated_at: now }));
    },
  };
}

// ── Cheques ──────────────────────────────────────────────────────────────────
/** The cheque has been paid: it becomes a vendor payment and leaves the account. */
export function payCheque(c, events) {
  const mark = `${c.cheque_no ? ` #${c.cheque_no}` : ''}${c.bank_name ? ` (${c.bank_name})` : ''}`; const now = localStamp();
  c.payment_id = db().nextId();
  events.push(ev('vendor_payment', 'create', { id: c.payment_id, vendor_id: c.vendor_id, amount: num(c.amount), notes: `Cheque payment${mark}`, purchase_id: null, cheque_id: c.id, date_created: now }));
  if (c.account_id) { const t = cash(c.account_id, 'out', num(c.amount), 'purchase', `Vendor cheque${mark} [ChqId:${c.id}]`, now); c.account_txn_id = t.payload.id; events.push(t); }
}
/** Takes a paid cheque back: its payment and its cash entry go. */
export function undoCheque(was, next, events) {
  for (const p of by('vendor_payment', 'cheque_id', was.id)) events.push(ev('vendor_payment', 'delete', { id: p.id }));
  if (was.account_txn_id && by('account_txn', 'id', was.account_txn_id).length) events.push(ev('account_txn', 'delete', { id: was.account_txn_id }));
  next.payment_id = null; next.account_txn_id = null;
}
