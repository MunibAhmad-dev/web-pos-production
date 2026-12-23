// The desktop's customer handlers (src/main/main.ts), answered from this app's synced records.
// Same checks, same records written, same wording in the cash book, so the counter PC reads them the same way.
// Payments, bills, sales and locations are changed in place; cash-book entries and custom-bill payments
// are never changed on the counter PCs once they have them, so a change there is a delete and a new entry.
import { invoiceRemaining, buildCustomerAccount, localStamp, newPaymentGroupId } from '@/lib/customerAccount';
import { customerBalances } from '@/lib/customerBalances';
import { isCancelled } from '@/lib/ledger';
import { whoAmI } from '@/lib/activity';
import { formatInvoiceId } from './lib/utils';
import { registerInvoiceNumber } from '@/utils/receipt';
import { all, at, by, daysAgo, db, ev, named, num, one, r2, r6, raw, sum, write, billTotal, returned, returnsOf, cashBacks, netOwed } from './records';
import { stockMoves } from './moves';

const fail = (message) => { throw new Error(message); };
const id = () => db().nextId();
const rs = (v) => Math.round(v).toLocaleString('en-PK');
const lower = (v) => String(v ?? '').toLowerCase();
const today = () => daysAgo(0);
const defaultAccount = () => all('account').find((a) => num(a.is_default) === 1)?.id ?? null;
export const invRef = (saleId) => { const s = one('sale', saleId); if (s?.invoice_no != null) registerInvoiceNumber(s.id, s.invoice_no); return formatInvoiceId(saleId, s?.date_created); };
const byDate = (field) => (a, b) => at(a[field]) - at(b[field]) || num(a.id) - num(b.id);

// ── What a customer owes ─────────────────────────────────────────────────────
const salesOf = (cid) => by('sale', 'customer_id', cid);
const returnsOfSale = (saleId) => by('sale_return', 'sale_id', saleId);
const returnsOfCustomer = (cid) => salesOf(cid).flatMap((s) => returnsOfSale(s.id));

/** The customer's account worked out from every record (desktop recomputeCustomerBalance + computeCreditSplit). */
function account(cid) {
  const customer = one('customer', cid) || { id: cid };
  return buildCustomerAccount({
    customer, sales: salesOf(cid), payments: by('customer_payment', 'customer_id', cid), returns: returnsOfCustomer(cid),
    khatas: by('customer_khata', 'customer_id', cid), khataPayments: all('customer_khata_payment'), accountTxns: all('account_txn'),
  });
}
/** Per bill: what is left, the money linked to it and the loose credit covering it, plus custom-bill credit. */
function split(cid) {
  return invoiceRemaining({
    sales: salesOf(cid), payments: by('customer_payment', 'customer_id', cid), returns: returnsOfCustomer(cid), accountTxns: all('account_txn'),
    khatas: by('customer_khata', 'customer_id', cid), khataPayments: all('customer_khata_payment'),
  });
}
/** What is left on the customer's bills, custom bills aside. Below zero when they have paid ahead. */
export const invoiceBalance = (cid) => r2(account(cid).totals.invoiceBalance);
/** What a customer owes; below zero when they have paid ahead. */
export const owesNet = (cid) => { const t = account(cid).totals; return t.invoiceBalance + t.khataDue; };
const owedNow = (cid) => Math.max(0, owesNet(cid));
function guardAdvance(amount, cid, allow) {
  if (allow) return; const owed = owedNow(cid);
  if (amount > owed + 1) fail(`This is Rs ${rs(amount - owed)} more than the Rs ${rs(owed)} the customer owes. To keep the extra as an advance, confirm it on the payment screen.`);
}
/** Saves the customer's bill balance the way the desktop keeps it (never below 0), so other devices read it too. */
export async function settle(...ids) {
  for (const cid of new Set(ids.filter((x) => x != null && x !== '').map(String))) {
    const c = raw('customer', cid); if (!c) continue;
    const bal = r2(Math.max(0, account(cid).totals.invoiceBalance));
    if (Math.abs(num(c.outstanding_balance) - bal) > 0.005) await write([ev('customer', 'update', { ...c, outstanding_balance: bal, updated_at: localStamp() })]);
  }
}
const hist = (cid, type, amount, relId, relType, notes, status = 'COMPLETED') => ev('entity_history', 'create', {
  id: id(), entity_type: 'customer', entity_id: Number(cid), history_type: type, amount: num(amount), related_record_id: relId ?? null,
  related_record_type: relType ?? null, notes: notes || '', action_status: status, created_at: localStamp(),
});
const khataPaid = (k) => sum(by('customer_khata_payment', 'khata_id', k.id), (p) => p.amount);
const khataOpen = (cid) => by('customer_khata', 'customer_id', cid).filter((k) => lower(k.status) !== 'closed');
const khataLeft = (cid) => khataOpen(cid).reduce((t, k) => t + Math.max(0, num(k.total_amount) - khataPaid(k)), 0);

// ── Cash book ────────────────────────────────────────────────────────────────
const cashIn = (accountId, amount, note, date = localStamp()) => ev('account_txn', 'create', { id: id(), account_id: Number(accountId), type: 'in', amount: r2(amount), category: 'sale', note, date_created: date });
const payNote = (notes, saleId) => `Customer payment received — ${notes || (saleId ? `INV #${saleId}` : 'General payment')}`;
const ins = () => all('account_txn').filter((t) => t.type === 'in');
/** The cash entry behind a customer payment (desktop: by its group mark, else the newest with the same amount and note). */
function cashOfPayment(p) {
  if (p.payment_group) return ins().find((t) => String(t.note || '').endsWith(`[SPG:${p.payment_group}]`)) || null;
  return ins().filter((t) => Math.abs(num(t.amount) - num(p.amount)) < 0.005 && t.note === payNote(p.notes, p.sale_id)).sort((a, b) => num(b.id) - num(a.id))[0] || null;
}
/** The cash entry behind a custom-bill payment: same amount, note starting with the bill's title. */
function cashOfKhataPayment(amount, title, skip = new Set()) {
  const prefix = `Custom Bill Payment Received — ${title || ''}`;
  return ins().filter((t) => !skip.has(String(t.id)) && Math.abs(num(t.amount) - num(amount)) < 0.005 && String(t.note || '').startsWith(prefix)).sort((a, b) => num(a.id) - num(b.id))[0] || null;
}

// ── Bills ────────────────────────────────────────────────────────────────────
const linkedPaid = (saleId) => sum(by('customer_payment', 'sale_id', saleId), (p) => p.amount);
const returnedOn = (saleId) => sum(returnsOfSale(saleId), (r) => r.total_returned);
/** Cash handed back on a bill's returns: the larger of what the returns say and what the cash book shows. */
/** The cash-book entry made when a bill was paid at the counter, or when a booked order was delivered for cash. */
const isSaleCash = (note, saleId) => note === `Sale payment received — Sale #${saleId}` || (/^DMS Order #/.test(note || '') && note.endsWith(` sale payment received — Sale #${saleId}`));
/** The money side of cancelling a bill: its payments, and its entries in the cash book. */
export function cancelledMoney(saleId) {
  const events = []; const pays = by('customer_payment', 'sale_id', saleId);
  // Smart Pay rows stay as money paid in (they just leave this bill); other payments on it are taken back.
  for (const p of pays.filter((x) => x.payment_group)) events.push(ev('customer_payment', 'update', { ...raw('customer_payment', p.id), sale_id: null }));
  const direct = pays.filter((x) => !x.payment_group);
  for (const p of direct) events.push(ev('customer_payment', 'delete', { id: p.id, customer_id: p.customer_id }));
  // Cash book: the bill's own payment, payments taken on it, and any cash handed back on its returns.
  const gone = new Set();
  const drop = (t) => { if (!gone.has(String(t.id))) { gone.add(String(t.id)); events.push(ev('account_txn', 'delete', { id: t.id })); } };
  ins().filter((t) => t.category === 'sale' && isSaleCash(t.note, saleId)).forEach(drop);
  for (const p of direct) ins().filter((t) => Math.abs(num(t.amount) - num(p.amount)) < 0.005 && t.note === payNote(p.notes, p.sale_id)).forEach(drop);
  all('account_txn').filter((t) => t.type === 'out' && t.category === 'sale_return' && t.note === `Return for Sale #${saleId}`).forEach(drop);
  return events;
}
/** A walk-in bill paid in full at the counter: when the bill is edited, its cash entry follows the new total. */
export function editedMoney(sale, total) {
  if (sale.customer_id) return [];
  const t = ins().filter((x) => x.category === 'sale' && isSaleCash(x.note, sale.id)).sort((a, b) => num(b.id) - num(a.id))[0];
  const oldTotal = num(sale.total);
  if (!t || Math.abs(num(t.amount) - oldTotal) >= 0.5 || Math.abs(total - oldTotal) < 0.01) return [];
  return [ev('account_txn', 'delete', { id: t.id }), ev('account_txn', 'create', { ...raw('account_txn', t.id), id: id(), amount: r2(total) })];
}
const refundedOn = (saleId) => Math.max(sum(returnsOfSale(saleId), (r) => r.cash_refunded), sum(all('account_txn').filter((t) => t.type === 'out' && t.category === 'sale_return' && t.note === `Return for Sale #${saleId}`), (t) => t.amount));
const saleUpdate = (s, change) => ev('sale', 'update', { ...raw('sale', s.id), ...change });
/** Paid / Partial / Pending on a customer's bill, from what is really paid on it (desktop refreshSalePaymentLabel). */
function saleLabel(saleId, gone = new Set(), events = []) {
  const s = one('sale', saleId); if (!s || !s.customer_id || isCancelled(s)) return;
  const paid = sum(by('customer_payment', 'sale_id', saleId).filter((p) => !gone.has(String(p.id))), (p) => p.amount);
  const due = Math.max(0, num(s.total) - num(s.write_off_amount) - returnedOn(saleId) - paid);
  const label = due < 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Pending';
  const status = lower(s.status) === 'paid' && due >= 0.01 ? (paid > 0.01 ? 'partial' : 'Completed') : s.status;
  if (String(s.payment_status || '') !== label || status !== s.status) events.push(saleUpdate(s, { payment_status: label, status }));
}
const itemsOf = (saleId) => by('sale_item', 'sale_id', saleId).slice().sort((a, b) => num(a.id) - num(b.id));
const returnedQty = (saleItemId) => sum(by('sale_return_item', 'sale_item_id', saleItemId), (r) => r.quantity);

// ── Stock ────────────────────────────────────────────────────────────────────
export const costPerBaseUnit = (price, unitType, cartonQty) => { const p = num(price); if (unitType === 'gram') return p / 1000; const c = num(cartonQty); return c > 0 ? p / c : p; };
const fallbackCost = (pid) => { const p = one('product', pid); return p ? costPerBaseUnit(p.purchase_price, p.unit_type, p.carton_qty) : 0; };
/** Stock, stock batches and medicine lots changed in one go; each record is sent once with its final numbers. */
export function stockBook(now) {
  const products = stockMoves(); const batches = new Map(); const lots = new Map(); const added = [];
  const copy = (map, type, key) => { const k = String(key); if (!map.has(k)) { const r = raw(type, k); if (!r) return null; map.set(k, { ...r }); } return map.get(k); };
  const batch = (bid) => copy(batches, 'inventory_batch', bid);
  const lot = (lid) => copy(lots, 'product_batch', lid);
  return {
    batch, lot,
    product: (pid, qty) => products.move(pid, qty),
    /** desktop pharmaLotMove: the lot and the stock batch it mirrors move together. */
    lotMove(lid, delta) {
      const l = lot(lid); if (!l || !delta) return;
      l.stock = r6(num(l.stock) + delta);
      if (l.inventory_batch_id) { const b = batch(l.inventory_batch_id); if (b) b.quantity_remaining = Math.max(0, r6(num(b.quantity_remaining) + delta)); }
    },
    /** Medicine lots of a product to sell from: nearest expiry first, expired and empty ones left alone. */
    lotsFefo(pid) {
      const d = today();
      return by('product_batch', 'product_id', pid).map((l) => lot(l.id)).filter((l) => num(l.stock) > 0 && (!l.expiry_date || String(l.expiry_date).slice(0, 10) >= d))
        .sort((a, b) => (a.expiry_date ? 0 : 1) - (b.expiry_date ? 0 : 1) || String(a.expiry_date || '').localeCompare(String(b.expiry_date || '')) || at(a.date_created) - at(b.date_created) || num(a.id) - num(b.id));
    },
    /** Stock batches to sell from: oldest first (medicines: nearest expiry first, expired ones skipped). */
    batchesFifo(pid) {
      const p = one('product', pid); const d = today();
      const rows = by('inventory_batch', 'product_id', pid).map((b) => batch(b.id)).filter((b) => num(b.quantity_remaining) > 0);
      if (!num(p?.is_pharmacy)) return rows.sort((a, b) => at(a.date_added || a.date_created) - at(b.date_added || b.date_created) || num(a.id) - num(b.id));
      return rows.filter((b) => !b.expiry_date || String(b.expiry_date).slice(0, 10) >= d)
        .sort((a, b) => String(a.expiry_date || '9999-99-99').localeCompare(String(b.expiry_date || '9999-99-99')) || at(a.date_added || a.date_created) - at(b.date_added || b.date_created));
    },
    /**
     * Ordinary goods: the purchase batches add up to the stock (desktop healStockLots). Sales made here used to leave the
     * batches alone, so what was sold comes off the oldest ones; stock added without a batch goes to the newest.
     */
    alignBatches(pid) {
      const p = one('product', pid); if (!p || hasLots(pid)) return;
      const rows = by('inventory_batch', 'product_id', pid).map((b) => batch(b.id)).sort((a, b) => at(a.date_added || a.date_created) - at(b.date_added || b.date_created) || num(a.id) - num(b.id));
      if (!rows.length) return;
      for (const b of rows) if (num(b.quantity_remaining) < 0) b.quantity_remaining = 0;
      let extra = r6(sum(rows, (b) => b.quantity_remaining) - Math.max(0, num(p.stock)));
      if (extra < 0) { const last = rows.at(-1); last.quantity_remaining = r6(num(last.quantity_remaining) - extra); }
      else for (const b of rows) { if (extra <= 0) break; const q = Math.min(num(b.quantity_remaining), extra); b.quantity_remaining = r6(num(b.quantity_remaining) - q); extra = r6(extra - q); }
    },
    addBatch(pid, cost, qty) { added.push(ev('inventory_batch', 'create', { id: id(), product_id: pid, purchase_price: cost, quantity_added: qty, quantity_remaining: qty, date_added: now, date_created: now })); },
    events(others = []) {
      // Only batches and lots whose numbers moved are sent; the walk above copies every one it looks at.
      const movedBatches = [...batches.values()].filter((b) => num(b.quantity_remaining) !== num(raw('inventory_batch', b.id)?.quantity_remaining)).map((b) => ev('inventory_batch', 'update', b));
      const movedLots = [...lots.values()].filter((l) => num(l.stock) !== num(raw('product_batch', l.id)?.stock)).map((l) => ev('product_batch', 'update', l));
      return [...added, ...movedBatches, ...movedLots, ...products.events(now, [...others, ...movedLots])];
    },
  };
}
export const hasLots = (pid) => by('product_batch', 'product_id', pid).length > 0;
export const lotExists = (lid) => lid != null && !!raw('product_batch', lid);

// ── Lists ────────────────────────────────────────────────────────────────────
let balanceCache = { key: null, map: null };
/** Bill balance and custom-bill balance of every customer, worked out once per change of the records. */
function allBalances() {
  const parts = ['customer', 'sale', 'customer_payment', 'sale_return', 'customer_khata', 'customer_khata_payment', 'account_txn'].map((t) => db().list(t));
  if (balanceCache.key && parts.every((p, i) => p === balanceCache.key[i])) return balanceCache.map;
  const [customers, sales, payments, returns, khatas, khataPayments, accountTxns] = parts;
  const map = new Map(customerBalances({ customers, sales, payments, returns, khatas, khataPayments, accountTxns, historyLoaded: true })
    .map((c) => [String(c.id), { bill: num(c.outstanding_balance), khata: r2(num(c.balance) - num(c.outstanding_balance)) }]));
  balanceCache = { key: parts, map };
  return map;
}
const billBalance = (cid) => allBalances().get(String(cid))?.bill ?? 0;

/** A payment with its account, as the desktop lists it. */
const withAccount = (p) => { const a = one('account', p.account_id); return { ...p, account_name: a?.name ?? null, account_type: a?.type ?? null }; };
/** Smart Pay rows that share a group are one payment on screen (desktop collapsePaymentGroups). */
function collapseGroups(rows) {
  const out = []; const groups = new Map();
  for (const r of rows) {
    if (!r?.payment_group) { out.push(r); continue; }
    const g = groups.get(r.payment_group);
    if (g) { g.amount = r2(num(g.amount) + num(r.amount)); g.split_count += 1; continue; }
    const c = { ...r, sale_id: null, split_count: 1 }; groups.set(r.payment_group, c); out.push(c);
  }
  return out;
}
const newestPaid = (a, b) => at(b.date_added || b.date_created) - at(a.date_added || a.date_created) || num(b.id) - num(a.id);
const historyRows = (cid) => by('entity_history', 'entity_id', cid).filter((h) => h.entity_type === 'customer');

// ── Customers ────────────────────────────────────────────────────────────────
function checkCustomer(c) {
  const name = (c.name || '').trim();
  if (!name) fail('Customer name is required'); if (name.length > 80) fail('Customer name must be 80 characters or less');
  const phone = (c.phone || '').trim();
  if (phone) { const digits = phone.replace(/[\s\-()]/g, ''); if (digits.length < 7 || digits.length > 15 || !/^\d+$/.test(digits)) fail('Invalid phone number format'); }
  const email = (c.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Invalid email address format');
  return { name, phone, email, address: (c.address || '').trim() };
}

export const customerActions = {
  getCustomers: ({ page: p = 1, limit = 50, search = '' } = {}) => {
    const text = lower(search.trim()); const bal = allBalances();
    const page = Math.max(1, num(p) || 1); const size = Math.min(2000, Math.max(1, num(limit) || 50)); const from = (page - 1) * size;
    const rows = all('customer').filter((c) => !text || [c.name, c.phone, c.address].some((f) => lower(f).includes(text)))
      .map((c) => ({ c, b: bal.get(String(c.id)) || { bill: 0, khata: 0 } }))
      .sort((a, b) => b.b.bill - a.b.bill || String(a.c.name || '').localeCompare(String(b.c.name || '')));
    const customers = rows.slice(from, from + size).map(({ c, b }) => {
      const sales = salesOf(c.id); let last = 0; const seen = (d) => { const t = at(d); if (t > last) last = t; };
      sales.forEach((s) => { seen(s.date_created); returnsOfSale(s.id).forEach((r) => seen(r.date_created)); });
      by('customer_payment', 'customer_id', c.id).forEach((x) => seen(x.date_added));
      return { ...c, outstanding_balance: b.bill, balance: b.bill, khata_balance: b.khata, total_sales: sales.length, total_spent: sum(sales.filter((s) => !isCancelled(s)), (s) => s.total), last_activity: last ? localStamp(new Date(last)) : null };
    });
    return { data: { customers, total: rows.length, page, limit: size, hasMore: from + customers.length < rows.length } };
  },

  getCustomerDetails: (customerId) => {
    const cid = num(customerId);
    if (!cid) return { data: { customer: { name: 'Walk-in Customer' }, sales: [], payments: [], totalTaken: 0, totalPaid: 0, balance: 0 } };
    const customer = one('customer', cid); if (!customer) fail('Customer not found');
    const CAP = 100; const allSales = salesOf(cid);
    const live = allSales.filter((s) => !isCancelled(s));
    const allPays = by('customer_payment', 'customer_id', cid);
    const info = split(cid); const balance = billBalance(cid);
    const sales = allSales.slice().sort((a, b) => at(b.date_created) - at(a.date_created) || num(b.id) - num(a.id)).slice(0, CAP);
    const payments = allPays.slice().sort(newestPaid).slice(0, CAP).map(withAccount);
    const returns = sales.flatMap((s) => returnsOfSale(s.id).map((r) => ({ ...r, sale_date: s.date_created }))).sort((a, b) => at(b.date_created) - at(a.date_created));
    const enhanced = sales.map((s) => {
      const linkedPayments = payments.filter((p) => String(p.sale_id) === String(s.id));
      const linkedReturns = returns.filter((r) => String(r.sale_id) === String(s.id));
      const inv = info.get(String(s.id));
      return { ...s, amountPaid: inv ? inv.linked + inv.credit : sum(linkedPayments, (p) => p.amount), amountReturned: sum(linkedReturns, (r) => r.total_returned), writeOff: num(s.write_off_amount),
        remaining: inv ? inv.remaining : 0, linkedPayments, linkedReturns, items: itemsOf(s.id).map((i) => ({ ...i, customer_id: cid })) };
    });
    const history = historyRows(cid).slice().sort((a, b) => at(b.created_at) - at(a.created_at) || num(b.id) - num(a.id)).slice(0, CAP)
      .map((h) => ({ id: h.id, type: h.history_type, amount: num(h.amount), relatedId: h.related_record_id, relatedType: h.related_record_type, notes: h.notes || '', status: h.action_status || 'COMPLETED', date: h.created_at }));
    return { data: { customer: { ...customer, outstanding_balance: balance }, sales: enhanced, payments: collapseGroups(payments), returns, history,
      totalTaken: sum(live, (s) => s.total), totalPaid: sum(allPays, (p) => p.amount), totalReturned: sum(live.flatMap((s) => returnsOfSale(s.id)), (r) => r.total_returned), balance,
      // Extra for the web: what the desktop's on-screen sums leave out (see owedOn in lib/utils).
      totalWrittenOff: sum(live, (s) => s.write_off_amount), totalRefunded: live.reduce((t, s) => t + refundedOn(s.id), 0) } };
  },

  getSaleItems: (saleId) => {
    if (!num(saleId)) fail('Invalid sale ID');
    return { data: itemsOf(saleId).map((i) => { const p = one('product', i.product_id); return { ...named(i), category: p?.category ?? null, unit_type: p?.unit_type ?? null, unit: p?.unit ?? null, quantity_returned: returnedQty(i.id) }; }) };
  },

  addCustomer: async (c) => {
    const v = checkCustomer(c); const now = localStamp();
    const row = { id: id(), name: v.name, phone: v.phone || null, email: v.email || null, address: v.address || null, outstanding_balance: 0, created_at: now, updated_at: now };
    await write([ev('customer', 'create', row)]); return { data: row };
  },
  updateCustomer: async (customerId, c) => {
    const v = checkCustomer(c); const was = raw('customer', customerId); if (!was) fail('Customer not found');
    const row = { ...was, name: v.name, phone: v.phone || '', email: v.email || '', address: v.address, updated_at: localStamp() };
    await write([ev('customer', 'update', row)]); return { data: row };
  },
  getCustomerDeleteSummary: (customerId) => {
    const cid = num(customerId); const khatas = by('customer_khata', 'customer_id', cid);
    const live = salesOf(cid).filter((s) => !isCancelled(s));
    return { data: {
      salesCount: salesOf(cid).length, paymentsCount: by('customer_payment', 'customer_id', cid).length, khataCount: khatas.length,
      khataPaymentsCount: khatas.reduce((t, k) => t + by('customer_khata_payment', 'khata_id', k.id).length, 0),
      outstanding: sum(live, (s) => num(s.total) - num(s.write_off_amount)) - sum(by('customer_payment', 'customer_id', cid), (p) => p.amount) - sum(returnsOfCustomer(cid), (r) => r.total_returned),
    } };
  },
  deleteCustomer: async (customerId, force) => {
    const cid = num(customerId); const outstanding = billBalance(cid) + khataLeft(cid);
    if (outstanding > 0.5 && !force) fail(`Cannot delete customer with outstanding balance of PKR ${Math.round(outstanding).toLocaleString('en-PK')}. Clear the balance first or use Force Delete.`);
    const events = [];
    if (force) {
      for (const k of by('customer_khata', 'customer_id', cid)) {
        for (const p of by('customer_khata_payment', 'khata_id', k.id)) events.push(ev('customer_khata_payment', 'delete', { id: p.id }));
        events.push(ev('customer_khata', 'delete', { id: k.id }));
      }
      for (const p of by('customer_payment', 'customer_id', cid)) events.push(ev('customer_payment', 'delete', { id: p.id, customer_id: cid }));
      for (const r of by('payment_reminder', 'customer_id', cid)) events.push(ev('payment_reminder', 'delete', { id: r.id }));
      for (const s of salesOf(cid)) events.push(saleUpdate(s, { customer_id: null }));
      for (const h of historyRows(cid)) events.push(ev('entity_history', 'delete', { id: h.id }));
    }
    events.push(ev('customer', 'delete', { id: cid }));
    await write(events);
  },

  // ── Payments ──────────────────────────────────────────────────────────────
  addCustomerPayment: async (d) => {
    const amount = d.amount;
    if (typeof amount !== 'number' || Number.isNaN(amount) || amount <= 0) fail('Payment amount must be a valid positive number');
    if (!d.sale_id && d.customer_id) guardAdvance(amount, d.customer_id, d.allow_advance);
    if (d.sale_id) {
      const s = one('sale', d.sale_id); if (!s) fail('Sale not found');
      if (isCancelled(s)) fail('Cannot add payment to a cancelled sale');
      const remaining = Math.max(0, num(s.total) - linkedPaid(s.id) - returnedOn(s.id) - num(s.write_off_amount));
      if (amount > remaining + 0.01) fail(`Payment exceeds remaining balance. Remaining: ${Math.round(remaining)}`);
    }
    const acct = d.account_id || defaultAccount(); const now = localStamp(); const pid = id();
    await write([
      ev('customer_payment', 'create', { id: pid, customer_id: d.customer_id, amount, notes: d.notes || '', sale_id: d.sale_id || null, account_id: acct, date_added: now, created_by: whoAmI().name }),
      hist(d.customer_id, 'PAYMENT_ADDED', amount, pid, 'customer_payment', d.notes || (d.sale_id ? `Payment for sale #${d.sale_id}` : 'Manual payment recorded')),
      ...(acct ? [cashIn(acct, amount, payNote(d.notes, d.sale_id), now)] : []),
    ]);
    await settle(d.customer_id);
  },

  smartPayUnifiedCustomer: async (d) => {
    const total = num(d.amount); const cid = d.customer_id;
    if (!(total > 0)) fail('Payment amount must be positive'); if (!cid) fail('customer_id is required');
    guardAdvance(total, cid, d.allow_advance);
    const info = split(cid);
    const openSales = salesOf(cid).filter((s) => !['cancelled', 'returned'].includes(lower(s.status))).sort((a, b) => num(a.id) - num(b.id))
      .map((s) => ({ type: 'sale', id: s.id, date_created: s.date_created, remaining: info.get(String(s.id))?.remaining ?? Math.max(0, num(s.total) - linkedPaid(s.id) - returnedOn(s.id) - num(s.write_off_amount)) }))
      .filter((s) => s.remaining > 0.5);
    const khata = by('customer_khata', 'customer_id', cid).filter((k) => lower(k.status) !== 'closed').sort((a, b) => num(a.id) - num(b.id))
      .map((k) => ({ type: 'khata', id: k.id, title: String(k.title || ''), date_created: k.date_created, remaining: num(k.total_amount) - khataPaid(k) - (info.khataCredit.get(String(k.id)) || 0) }))
      .filter((k) => k.remaining > 0.5);
    const combined = [...openSales, ...khata].sort((a, b) => at(a.date_created) - at(b.date_created));
    let left = total; const saleAllocs = []; const khataAllocs = [];
    for (const bill of combined) {
      if (left <= 0.01) break;
      const take = r2(Math.min(left, bill.remaining));
      if (bill.type === 'sale') saleAllocs.push({ sale_id: bill.id, amount: take }); else khataAllocs.push({ khata_id: bill.id, title: bill.title, amount: take });
      left = r2(left - take);
    }
    if (left > 0.01) saleAllocs.push({ sale_id: null, amount: r2(left) });
    const note = d.notes || 'Smart Pay'; const acct = d.account_id || defaultAccount(); const group = newPaymentGroupId(); const now = localStamp();
    const linked = saleAllocs.filter((a) => a.sale_id !== null && a.amount > 0.005);
    const khataSum = r2(sum(khataAllocs, (a) => a.amount));
    const unlinked = r2(total - r2(sum(linked, (a) => a.amount)) - khataSum);
    const customerCash = r2(total - khataSum);
    const events = []; const paymentIds = [];
    const pay = (amount, saleId) => { const pid = id(); paymentIds.push(pid); events.push(ev('customer_payment', 'create', { id: pid, customer_id: cid, amount, notes: note, sale_id: saleId, account_id: acct, date_added: now, payment_group: group, created_by: whoAmI().name })); };
    for (const a of linked) pay(a.amount, a.sale_id);
    if (unlinked > 0.005) pay(unlinked, null);
    for (const k of khataAllocs) events.push(ev('customer_khata_payment', 'create', { id: id(), khata_id: k.khata_id, amount: k.amount, note, date_created: now }));
    if (acct) {
      if (customerCash > 0.005) events.push(cashIn(acct, customerCash, `Customer payment received — ${note} [SPG:${group}]`, now));
      for (const k of khataAllocs) events.push(cashIn(acct, k.amount, `Custom Bill Payment Received — ${k.title} — ${note}`, now));
    }
    events.push(hist(cid, 'PAYMENT_ADDED', total, paymentIds[0] ?? 0, 'customer_payment', note));
    const before = new Map(openSales.map((s) => [String(s.id), s.remaining]));
    for (const a of linked) { const s = one('sale', a.sale_id); if (s && !['cancelled', 'returned'].includes(lower(s.status))) events.push(saleUpdate(s, { status: Math.max(0, (before.get(String(a.sale_id)) ?? 0) - a.amount) <= 0.5 ? 'paid' : 'partial' })); }
    await write(events); await settle(cid);
    return { saleAllocations: saleAllocs, khataAllocations: khataAllocs };
  },

  smartPayKhata: async (d) => {
    const total = num(d.amount); if (!(total > 0)) fail('Amount must be positive'); if (!d.customer_id) fail('customer_id is required');
    const bills = khataOpen(d.customer_id).map((k) => ({ ...k, balance_due: num(k.total_amount) - khataPaid(k) })).filter((k) => k.balance_due > 0.1).sort((a, b) => a.balance_due - b.balance_due);
    const allocations = []; let left = total;
    for (const b of bills) { if (left <= 0.01) break; const take = Math.min(left, b.balance_due); allocations.push({ khata_id: b.id, title: b.title, amount: r2(take) }); left = r2(left - take); }
    const note = d.note?.trim() || 'Smart Pay'; const acct = defaultAccount(); const now = localStamp();
    await write([
      ...allocations.map((a) => ev('customer_khata_payment', 'create', { id: id(), khata_id: a.khata_id, amount: a.amount, note, date_created: now })),
      ...(acct ? allocations.map((a) => cashIn(acct, a.amount, `Custom Bill Payment Received — ${a.title || ''} — ${note}`, now)) : []),
    ]);
    return { allocations, leftover: left };
  },

  consolidateCustomerPayments: async () => {
    const rows = all('customer_payment').filter((p) => !p.payment_group).slice().sort((a, b) => num(a.customer_id) - num(b.customer_id) || at(a.date_added) - at(b.date_added) || num(a.id) - num(b.id));
    const groups = []; let cur = [];
    for (const r of rows) {
      if (!cur.length) { cur.push(r); continue; }
      const prev = cur[cur.length - 1];
      if (String(r.customer_id) === String(prev.customer_id) && (r.notes || '') === (prev.notes || '') && Math.abs(at(r.date_added) - at(prev.date_added)) <= 90000 && String(r.sale_id ?? '') !== String(prev.sale_id ?? '')) cur.push(r);
      else { if (cur.length > 1) groups.push(cur); cur = [r]; }
    }
    if (cur.length > 1) groups.push(cur);
    const events = [];
    for (const g of groups) {
      events.push(ev('customer_payment', 'update', { ...raw('customer_payment', g[0].id), amount: sum(g, (r) => r.amount), sale_id: null }));
      for (const r of g.slice(1)) events.push(ev('customer_payment', 'delete', { id: r.id, customer_id: r.customer_id }));
    }
    if (events.length) { await write(events); await settle(...groups.map((g) => g[0].customer_id)); }
    return { groupsConsolidated: groups.length };
  },

  deleteCustomerPayment: async (paymentId) => {
    const p = one('customer_payment', paymentId); if (!p) fail('Payment not found');
    const rows = p.payment_group ? all('customer_payment').filter((r) => r.payment_group === p.payment_group) : [p];
    const events = [hist(p.customer_id, 'PAYMENT_DELETED', r2(sum(rows, (r) => r.amount)), p.id, 'customer_payment', p.notes || 'Deleted by user', 'DELETED')];
    for (const r of rows) events.push(ev('customer_payment', 'delete', { id: r.id, customer_id: p.customer_id }));
    const gone = new Set(rows.map((r) => String(r.id)));
    for (const sid of new Set(rows.map((r) => r.sale_id).filter((x) => x != null))) saleLabel(sid, gone, events);
    const t = cashOfPayment(p); if (t) events.push(ev('account_txn', 'delete', { id: t.id }));
    await write(events); await settle(p.customer_id);
  },

  editCustomerPayment: async (d) => {
    const p = one('customer_payment', d.id); if (!p) fail('Payment not found');
    if (typeof d.amount !== 'number' || Number.isNaN(d.amount) || d.amount <= 0) fail('Payment amount must be a valid positive number');
    if (p.payment_group) {
      const rows = all('customer_payment').filter((r) => r.payment_group === p.payment_group); const groupTotal = sum(rows, (r) => r.amount);
      if (Math.abs(d.amount - groupTotal) > 0.005 && Math.abs(d.amount - num(p.amount)) > 0.005) fail('This Smart Pay payment is split across invoices — delete it and pay again to change the amount.');
      await write(rows.map((r) => ev('customer_payment', 'update', { ...raw('customer_payment', r.id), notes: d.notes || null })));
      return {};
    }
    const events = [ev('customer_payment', 'update', { ...raw('customer_payment', p.id), amount: d.amount, notes: d.notes || null })];
    const t = cashOfPayment(p);
    if (t) events.push(ev('account_txn', 'delete', { id: t.id }), ev('account_txn', 'create', { ...raw('account_txn', t.id), id: id(), amount: r2(d.amount), note: payNote(d.notes, p.sale_id) }));
    events.push(hist(p.customer_id, 'PAYMENT_EDITED', d.amount, p.id, 'customer_payment', d.notes || 'Edited by user', 'EDITED'));
    await write(events);
    if (p.sale_id) { const more = []; saleLabel(p.sale_id, new Set(), more); if (more.length) await write(more); }
    await settle(p.customer_id);
  },

  writeOffSaleBalance: async (saleId, amount) => {
    if (!num(saleId)) fail('Invalid sale ID');
    const w = Number(amount); if (Number.isNaN(w) || w <= 0) fail('Write-off amount must be positive');
    const s = one('sale', saleId); if (!s) fail('Sale not found');
    if (['cancelled', 'returned'].includes(lower(s.status))) fail('Cannot write off a cancelled or returned sale');
    const owed = Math.max(0, num(s.total) - linkedPaid(s.id) - returnedOn(s.id) - num(s.write_off_amount));
    if (w > owed + 0.01) fail(`Write-off exceeds the invoice's remaining balance (PKR ${Math.round(owed)})`);
    await write([saleUpdate(s, { write_off_amount: num(s.write_off_amount) + w, edited_at: localStamp() })]);
    await settle(s.customer_id);
  },

  // ── Custom bills (khata) ──────────────────────────────────────────────────
  getCustomerKhata: (customerId) => {
    const credit = split(customerId).khataCredit;
    const rows = by('customer_khata', 'customer_id', customerId).slice().sort((a, b) => at(b.date_created) - at(a.date_created)).map((k) => {
      const paid = khataPaid(k); const r = { ...k, amount_paid: paid, balance_due: num(k.total_amount) - paid, paid_on_bill: paid, credit_applied: 0 };
      if (lower(k.status) === 'closed') return r;
      const c = r2(credit.get(String(k.id)) || 0); if (!c) return r;
      return { ...r, credit_applied: c, amount_paid: paid + c, balance_due: num(k.total_amount) - paid - c };
    });
    return { data: rows };
  },
  createCustomerKhata: async (d) => {
    if (!d.title?.trim()) fail('Title is required'); if (num(d.total_amount) <= 0) fail('Amount must be positive');
    const kid = id();
    await write([ev('customer_khata', 'create', { id: kid, customer_id: d.customer_id, title: d.title.trim(), total_amount: num(d.total_amount), notes: d.notes || '', sale_id: d.sale_id || null, status: 'open', date_created: localStamp() })]);
    return { data: { id: kid } };
  },
  updateCustomerKhata: async ({ id: kid, title, total_amount, notes }) => {
    if (!title?.trim()) fail('Title is required');
    const amount = Number(total_amount); if (Number.isNaN(amount) || amount <= 0) fail('Amount must be positive');
    const k = raw('customer_khata', kid); if (!k) fail('Bill not found');
    const paid = khataPaid(k); if (amount < paid - 0.01) fail(`Cannot set amount below what's already been paid (PKR ${Math.round(paid).toLocaleString('en-US')})`);
    await write([ev('customer_khata', 'update', { ...k, title: title.trim(), total_amount: amount, notes: notes?.trim() || '' })]);
  },
  addCustomerKhataPayment: async (d) => {
    const amount = Number(d.amount); if (Number.isNaN(amount) || amount <= 0) fail('Payment amount must be positive');
    const k = one('customer_khata', d.khata_id); if (!k) fail('Khata entry not found');
    const due = Math.max(0, num(k.total_amount) - khataPaid(k));
    if (amount > due + 0.01) fail(`Cannot receive more than the remaining balance of PKR ${Math.round(due).toLocaleString('en-US')}`);
    const acct = d.account_id || defaultAccount(); const now = localStamp();
    await write([
      ev('customer_khata_payment', 'create', { id: id(), khata_id: k.id, amount, note: d.note || '', date_created: now }),
      ...(acct ? [cashIn(acct, amount, `Custom Bill Payment Received — ${k.title || ''}${d.note ? ` — ${d.note}` : ''}`, now)] : []),
    ]);
  },
  globalPayCustomerKhata: async (d) => {
    const total = Number(d.amount); if (Number.isNaN(total) || total <= 0) fail('Amount must be positive');
    const bills = all('customer_khata').filter((k) => lower(k.status) !== 'closed' && (!d.customer_id || String(k.customer_id) === String(d.customer_id)))
      .map((k) => ({ ...k, balance_due: num(k.total_amount) - khataPaid(k) })).filter((k) => k.balance_due > 0).sort(byDate('date_created'));
    if (!bills.length) fail('No active bills with remaining balance');
    let left = total; const allocations = [];
    for (const b of bills) { if (left <= 0) break; const take = Math.min(left, b.balance_due); allocations.push({ bill_id: b.id, amount: take }); left -= take; }
    const note = d.note?.trim() || 'Global payment'; const acct = defaultAccount(); const now = localStamp();
    await write([
      ...allocations.map((a) => ev('customer_khata_payment', 'create', { id: id(), khata_id: a.bill_id, amount: a.amount, note, date_created: now })),
      ...(acct ? allocations.map((a) => cashIn(acct, a.amount, `Custom Bill Payment Received — ${bills.find((b) => b.id === a.bill_id)?.title || ''} — ${note}`, now)) : []),
    ]);
    return { data: { bills_paid: allocations.length, total_applied: total - left, leftover: left, allocations } };
  },
  getCustomerKhataPayments: (khataId) => ({ data: by('customer_khata_payment', 'khata_id', khataId).slice().sort((a, b) => at(b.date_created) - at(a.date_created)) }),
  getCustomerKhataAllPayments: (customerId) => ({
    data: by('customer_khata', 'customer_id', customerId).flatMap((k) => by('customer_khata_payment', 'khata_id', k.id).map((p) => ({ id: p.id, amount: p.amount, note: p.note, date_created: p.date_created, khata_id: k.id, bill_title: k.title })))
      .sort((a, b) => at(b.date_created) - at(a.date_created)),
  }),
  deleteCustomerKhata: async (khataId) => {
    const k = one('customer_khata', khataId); const pays = by('customer_khata_payment', 'khata_id', khataId);
    const events = pays.map((p) => ev('customer_khata_payment', 'delete', { id: p.id }));
    events.push(ev('customer_khata', 'delete', { id: khataId }));
    const used = new Set();
    for (const p of pays) { const t = cashOfKhataPayment(p.amount, k?.title, used); if (t) { used.add(String(t.id)); events.push(ev('account_txn', 'delete', { id: t.id })); } }
    await write(events);
  },
  deleteCustomerKhataPayment: async (paymentId) => {
    const p = one('customer_khata_payment', paymentId); const k = p && one('customer_khata', p.khata_id);
    const events = [ev('customer_khata_payment', 'delete', { id: paymentId })];
    if (p?.amount) { const t = cashOfKhataPayment(p.amount, k?.title); if (t) events.push(ev('account_txn', 'delete', { id: t.id })); }
    await write(events);
  },

  // ── Route book (locations) ────────────────────────────────────────────────
  getCustomerLocations: () => {
    const bal = allBalances();
    const members = (locId) => by('customer_location_member', 'location_id', locId).slice().sort((a, b) => num(a.sort_order) - num(b.sort_order) || at(a.added_at) - at(b.added_at))
      .map((m) => { const c = one('customer', m.customer_id); return c && { customer_id: c.id, sort_order: m.sort_order, name: c.name, phone: c.phone, address: c.address, outstanding_balance: bal.get(String(c.id))?.bill ?? 0 }; }).filter(Boolean);
    const rawKhata = (cid) => khataOpen(cid).reduce((t, k) => t + num(k.total_amount) - khataPaid(k), 0);
    return { data: all('customer_location').slice().sort((a, b) => num(a.sort_order) - num(b.sort_order) || at(a.created_at) - at(b.created_at)).map((loc) => {
      const list = members(loc.id);
      return { ...loc, member_count: by('customer_location_member', 'location_id', loc.id).length, members: list, total_owed: list.reduce((t, m) => t + num(m.outstanding_balance) + Math.max(0, rawKhata(m.customer_id)), 0) };
    }) };
  },
  createCustomerLocation: async (d) => {
    if (!d.name?.trim()) fail('Location name is required');
    const lid = id();
    await write([ev('customer_location', 'create', { id: lid, name: d.name.trim(), visit_days: d.visit_days || '', notes: d.notes || '', sort_order: 0, created_at: localStamp() })]);
    return { data: { id: lid } };
  },
  updateCustomerLocation: async (d) => {
    if (!d.name?.trim()) fail('Location name is required');
    const was = raw('customer_location', d.id); if (!was) fail('Location not found');
    await write([ev('customer_location', 'update', { ...was, name: d.name.trim(), visit_days: d.visit_days || '', notes: d.notes || '' })]);
  },
  deleteCustomerLocation: async (locId) => {
    await write([...by('customer_location_member', 'location_id', locId).map((m) => ev('customer_location_member', 'delete', { id: m.id })), ev('customer_location', 'delete', { id: locId })]);
  },
  setLocationMembers: async ({ location_id, customer_ids }) => {
    const old = by('customer_location_member', 'location_id', location_id);
    const byCustomer = new Map(old.map((m) => [String(m.customer_id), m]));
    const wanted = [...new Set((customer_ids || []).map(Number).filter(Number.isFinite))]; const keep = new Set(wanted.map(String));
    const events = old.filter((m) => !keep.has(String(m.customer_id))).map((m) => ev('customer_location_member', 'delete', { id: m.id }));
    wanted.forEach((cid, idx) => {
      const ex = byCustomer.get(String(cid));
      if (ex) { if (num(ex.sort_order) !== idx) events.push(ev('customer_location_member', 'update', { ...raw('customer_location_member', ex.id), sort_order: idx })); }
      else events.push(ev('customer_location_member', 'create', { id: id(), location_id, customer_id: cid, sort_order: idx, added_at: localStamp() }));
    });
    if (events.length) await write(events);
  },
  getLocationKhata: (locId) => {
    const bal = allBalances();
    const members = by('customer_location_member', 'location_id', locId).slice().sort((a, b) => num(a.sort_order) - num(b.sort_order) || at(a.added_at) - at(b.added_at));
    return { data: members.map((m) => one('customer', m.customer_id) && m).filter(Boolean).map((m) => {
      const c = one('customer', m.customer_id);
      // Loose payments (general, Smart Pay extra) count against the oldest bills, as in the customer window.
      // The desktop counted only payments tied to a bill, so the printed slip asked for more than was owed.
      const info = split(c.id);
      const bills = salesOf(c.id).filter((s) => !isCancelled(s)).map((s) => {
        const inv = info.get(String(s.id)); const ret = returnedOn(s.id); const wo = num(s.write_off_amount);
        const paid = inv ? inv.linked + inv.credit : linkedPaid(s.id);
        return { id: s.id, date_created: s.date_created, total: s.total, amount_paid: paid, amount_returned: ret, write_off: wo, balance_due: inv ? inv.remaining : num(s.total) - paid - ret - wo };
      }).filter((b) => b.balance_due > 0.01).sort(byDate('date_created'));
      const payments = by('customer_payment', 'customer_id', c.id).map((p) => ({ id: p.id, amount: p.amount, date_created: p.date_added, notes: p.notes, sale_date: one('sale', p.sale_id)?.date_created ?? null })).sort(byDate('date_created'));
      const customBills = khataOpen(c.id).map((k) => { const paid = khataPaid(k) + (info.khataCredit.get(String(k.id)) || 0); return { id: k.id, title: k.title, date_created: k.date_created, total_amount: k.total_amount, amount_paid: paid, balance_due: num(k.total_amount) - paid }; })
        .filter((k) => k.balance_due > 0.01).sort(byDate('date_created'));
      return { customer_id: c.id, name: c.name, phone: c.phone, address: c.address, outstanding_balance: bal.get(String(c.id))?.bill ?? 0, bills, payments, custom_bills: customBills, custom_outstanding: customBills.reduce((t, k) => t + Math.max(0, k.balance_due), 0) };
    }) };
  },
  markLocationPrinted: async (locId) => {
    const was = raw('customer_location', locId); if (was) await write([ev('customer_location', 'update', { ...was, last_printed: localStamp() })]);
  },

  // ── Payment reminders (kept as the web app's own reminder records) ───────
  getReminders: (opts = {}) => {
    const bal = allBalances();
    const shape = (r) => { const c = one('customer', r.customer_id); return c && { ...r, note: r.note ?? r.notes ?? null, status: r.status || 'pending', customer_name: c.name, customer_phone: c.phone, customer_balance: bal.get(String(c.id))?.bill ?? 0 }; };
    const rows = all('payment_reminder').filter((r) => !opts?.customer_id || String(r.customer_id) === String(opts.customer_id)).map(shape).filter(Boolean);
    const open = rows.filter((r) => r.status === 'pending').sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')) || num(a.id) - num(b.id));
    const done = rows.filter((r) => r.status !== 'pending').sort((a, b) => String(b.due_date || '').localeCompare(String(a.due_date || '')) || num(b.id) - num(a.id)).slice(0, 40);
    return { data: { open, done, today: today() } };
  },
  createPaymentReminder: async (d) => {
    if (!d.customer_id || !d.due_date || !(d.amount > 0)) fail('customer_id, due_date and amount are required');
    const rid = id();
    await write([ev('payment_reminder', 'create', { id: rid, customer_id: d.customer_id, sale_id: d.sale_id || null, amount: d.amount, due_date: d.due_date, note: d.note || null, notes: d.note || null, title: one('customer', d.customer_id)?.name || 'Payment', status: 'pending', date_created: localStamp() })]);
    return { data: { id: rid } };
  },
  updateReminder: async (d) => {
    const r = raw('payment_reminder', d.id); if (!r) fail('Reminder not found');
    const due = d.due_date ?? r.due_date; if (!/^\d{4}-\d{2}-\d{2}$/.test(String(due))) fail('Pick a valid date');
    const amount = d.amount != null ? Number(d.amount) : num(r.amount); if (!(amount > 0)) fail('Amount must be more than zero');
    const status = d.status ?? r.status ?? 'pending';
    const snooze = (d.due_date && d.due_date !== r.due_date) || (status === 'pending' && r.status !== 'pending') ? null : r.snoozed_until ?? null;
    const note = d.note !== undefined ? (d.note || null) : (r.note ?? r.notes ?? null);
    await write([ev('payment_reminder', 'update', { ...r, due_date: due, amount, note, notes: note, status, snoozed_until: snooze })]);
  },
  settleReminder: async (rid) => { const r = raw('payment_reminder', rid); if (r) await write([ev('payment_reminder', 'update', { ...r, status: 'settled', settled_at: localStamp() })]); },
  snoozeReminder: async (rid) => { const r = raw('payment_reminder', rid); if (r) await write([ev('payment_reminder', 'update', { ...r, snoozed_until: today() })]); },
  deleteReminder: async (rid) => { await write([ev('payment_reminder', 'delete', { id: rid })]); },
};

// ── Bills: cost, edit, return, cancel ────────────────────────────────────────
export const saleActions = {
  /** What the goods on a bill cost, from the stock batches they would come out of (desktop estimate-sale-cost). */
  estimateSaleCost: (items = []) => {
    const book = stockBook(localStamp()); const used = new Map(); let cost = 0;
    for (const it of Array.isArray(items) ? items : []) {
      const qty = num(it?.quantity); if (qty <= 0) continue;
      const pid = num(it?.product_id); const p = pid && !it.is_custom ? one('product', pid) : null;
      if (!p) { cost += qty * Math.min(num(it?.purchase_price), 1000000); continue; }
      const own = Math.min(costPerBaseUnit(p.purchase_price, p.unit_type, p.carton_qty), 1000000);
      if (it.batch_id) { const bc = Math.min(num(one('product_batch', it.batch_id)?.purchase_price), 1000000); cost += qty * (bc > 0 ? bc : own); continue; }
      let skip = used.get(pid) || 0; let left = qty;
      for (const b of book.batchesFifo(pid)) {
        if (left <= 0) break;
        let avail = num(b.quantity_remaining);
        if (skip > 0) { const s2 = Math.min(skip, avail); skip -= s2; avail -= s2; }
        if (avail <= 0) continue;
        const take = Math.min(left, avail); const bc = Math.min(num(b.purchase_price), 1000000);
        cost += take * (bc > 0 ? bc : own); left -= take;
      }
      if (left > 0) cost += left * own;
      used.set(pid, (used.get(pid) || 0) + qty);
    }
    return { data: { cost: r2(cost) } };
  },

  editSaleItems: async (d) => {
    const saleId = num(d.sale_id); if (!saleId) fail('Invalid sale ID');
    if (!Array.isArray(d.items) || !d.items.length) fail('Sale must have at least one item');
    if (d.discount !== undefined && (typeof d.discount !== 'number' || Number.isNaN(d.discount) || d.discount < 0)) fail('Invalid discount');
    for (const it of d.items) {
      if (typeof it.quantity !== 'number' || Number.isNaN(it.quantity) || it.quantity <= 0) fail(`Invalid quantity for product: ${it.product_name}`);
      if (typeof it.price !== 'number' || Number.isNaN(it.price) || it.price < 0) fail(`Invalid price for product: ${it.product_name}`);
    }
    const sale = one('sale', saleId); if (!sale) fail('Sale not found');
    if (isCancelled(sale)) fail('Cannot edit a cancelled sale — restore it to Completed first.');
    if (returnsOfSale(saleId).length) fail('This sale already has a return recorded — use the Return flow for further changes instead.');
    const subtotal = d.items.reduce((t, it) => t + it.price * it.quantity, 0);
    const discount = d.discount ?? num(sale.discount);
    if (discount > subtotal) fail('Discount cannot exceed the new subtotal');
    const total = Math.max(0, subtotal - discount + num(sale.tax)); const now = localStamp(); const book = stockBook(now);

    // Where the bill's goods came from, per product, so taking some back returns them to the same batch.
    const oldItems = itemsOf(saleId); const lotsBy = new Map(); const metaBy = new Map(); const oldCustom = [];
    for (const r of oldItems) {
      if (r.product_id && !num(r.is_custom)) {
        const k = String(r.product_id); if (!lotsBy.has(k)) { lotsBy.set(k, []); metaBy.set(k, r); }
        lotsBy.get(k).push({ qty: num(r.quantity), cost: num(r.purchase_price), batch_id: r.batch_id ?? null, batch_no: r.batch_no || '' });
      } else oldCustom.push(r);
    }
    const newQty = new Map();
    for (const it of d.items) if (it.product_id && !it.is_custom) newQty.set(String(it.product_id), (newQty.get(String(it.product_id)) || 0) + it.quantity);
    for (const k of new Set([...lotsBy.keys(), ...newQty.keys()])) {
      const pid = Number(k); const lots = lotsBy.get(k) || []; lotsBy.set(k, lots); book.alignBatches(pid);
      const delta = (newQty.get(k) || 0) - lots.reduce((t, l) => t + l.qty, 0);
      if (Math.abs(delta) < 1e-9) continue;
      if (delta > 0) {
        const pharm = [...lots].reverse().find((l) => l.batch_id);
        if (pharm) { book.lotMove(pharm.batch_id, -delta); lots.push({ qty: delta, cost: pharm.cost, batch_id: pharm.batch_id, batch_no: pharm.batch_no }); }
        else if (hasLots(pid)) {
          let need = delta;
          for (const lot of book.lotsFefo(pid)) { if (need <= 0) break; const take = Math.min(need, num(lot.stock)); book.lotMove(lot.id, -take); lots.push({ qty: take, cost: num(lot.purchase_price) || fallbackCost(pid), batch_id: lot.id, batch_no: lot.batch_no || '' }); need -= take; }
          if (need > 0) lots.push({ qty: need, cost: fallbackCost(pid), batch_id: null, batch_no: '' });
        } else {
          let need = delta;
          if (one('product', pid)) for (const b of book.batchesFifo(pid)) { if (need <= 0) break; const take = Math.min(need, num(b.quantity_remaining)); b.quantity_remaining = r6(num(b.quantity_remaining) - take); lots.push({ qty: take, cost: num(b.purchase_price), batch_id: null, batch_no: '' }); need -= take; }
          if (need > 0) lots.push({ qty: need, cost: fallbackCost(pid), batch_id: null, batch_no: '' });
        }
        book.product(pid, -delta);
      } else {
        let back = -delta;
        for (let i = lots.length - 1; i >= 0 && back > 1e-9; i -= 1) {
          const lot = lots[i]; const q = Math.min(lot.qty, back); if (q <= 0) continue;
          if (lot.batch_id) book.lotMove(lot.batch_id, q); else book.addBatch(pid, lot.cost, q);
          lot.qty -= q; back -= q;
        }
        book.product(pid, -delta);
      }
      lotsBy.set(k, lots.filter((l) => l.qty > 1e-9));
    }
    const events = oldItems.map((r) => ev('sale_item', 'delete', { id: r.id }));
    const capCost = (c, price) => Math.min(c || 0, price > 0 ? price : 500000);
    const line = (it, qty, cost, custom, lot, ws) => ev('sale_item', 'create', {
      id: id(), sale_id: saleId, product_id: it.product_id ?? null, product_name: it.product_name, quantity: qty, price: it.price, purchase_price: capCost(cost, it.price), is_custom: custom,
      batch_id: lot?.batch_id ?? null, batch_no: lot?.batch_no || '', ...ws, created_at: now, date_created: sale.date_created,
    });
    const usedCustom = new Set();
    for (const it of d.items) {
      const wsCarton = it.ws_carton_qty ?? 0;
      if (it.product_id && !it.is_custom) {
        const meta = metaBy.get(String(it.product_id));
        const ws = it.ws_carton_qty === undefined
          ? { carton_qty: meta?.carton_qty ?? 0, box_qty: meta?.box_qty ?? 0, piece_name: meta?.piece_name ?? null, box_name: meta?.box_name ?? null, cartons: meta?.cartons ?? 0, boxes: meta?.boxes ?? 0, pcs: meta?.pcs ?? 0 }
          : { carton_qty: wsCarton, box_qty: meta?.box_qty ?? 0, piece_name: meta?.piece_name ?? null, box_name: it.ws_box_name || meta?.box_name || null, cartons: it.ws_cartons ?? 0, boxes: it.ws_boxes ?? 0, pcs: 0 };
        const lots = lotsBy.get(String(it.product_id)) || []; let q = it.quantity;
        while (q > 1e-9 && lots.length) { const lot = lots[0]; const take = Math.min(lot.qty, q); events.push(line(it, take, lot.cost, 0, lot, ws)); lot.qty -= take; if (lot.qty <= 1e-9) lots.shift(); q -= take; }
        if (q > 1e-9) events.push(line(it, q, fallbackCost(it.product_id), 0, null, ws));
      } else {
        const idx = oldCustom.findIndex((r, i) => !usedCustom.has(i) && r.product_name === it.product_name); if (idx >= 0) usedCustom.add(idx);
        const old = idx >= 0 ? oldCustom[idx] : null;
        const named1 = all('product').filter((p) => p.name === it.product_name);
        const guess = num(old?.purchase_price) || (named1.length === 1 ? costPerBaseUnit(named1[0].purchase_price, named1[0].unit_type, named1[0].carton_qty) : 0);
        events.push(line({ ...it, product_id: old?.product_id ?? it.product_id ?? null }, it.quantity, guess, it.is_custom ? 1 : (old?.is_custom ?? 0), null,
          { carton_qty: wsCarton, box_qty: 0, piece_name: null, box_name: it.ws_box_name || null, cartons: it.ws_cartons ?? 0, boxes: it.ws_boxes ?? 0, pcs: 0 }));
      }
    }
    const change = { subtotal, discount, total, edited_at: now };
    events.push(...editedMoney(sale, total));
    const paid = linkedPaid(saleId); const netDue = Math.max(0, total - paid - num(sale.write_off_amount)); const st = lower(sale.status);
    if (['completed', 'paid', 'partial', 'pending'].includes(st)) {
      let status = sale.status;
      if (netDue < 0.01) status = st === 'completed' ? 'completed' : 'paid';
      else if (paid > 0.01) status = 'partial';
      else if (st === 'paid' && total > num(sale.total) + 0.01) status = 'partial';
      change.status = status;
      if (sale.customer_id) change.payment_status = netDue < 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Pending';
    }
    events.push(saleUpdate(sale, change));
    if (sale.customer_id) events.push(hist(sale.customer_id, 'SALE_EDITED', total, saleId, 'sale', `Sale #${saleId} edited — total ${Math.round(num(sale.total))} → ${Math.round(total)}`));
    await write([...events, ...book.events(events)]);
    await settle(sale.customer_id);
  },

  createSaleReturn: async (d) => {
    if (typeof d.total_returned !== 'number' || d.total_returned <= 0) fail('Return total must be a positive number greater than zero');
    if (!Array.isArray(d.items) || !d.items.length) fail('At least one return item is required');
    const sale = one('sale', d.sale_id); if (!sale) fail('Sale not found');
    if (isCancelled(sale)) fail('Cannot return items from a cancelled sale');
    const before = returnedOn(sale.id);
    const total = Math.min(d.total_returned, r2(Math.max(0, num(sale.total) - num(sale.write_off_amount) - before)));
    const now = localStamp(); const book = stockBook(now); const returnId = id(); const events = []; const taken = new Map();
    for (const item of d.items) {
      const qty = parseFloat(String(item.quantity)) || 0; if (qty <= 0) continue;
      const line = one('sale_item', item.sale_item_id);
      const was = returnedQty(item.sale_item_id) + (taken.get(String(item.sale_item_id)) || 0);
      if (line && qty + was > num(line.quantity)) fail(`Cannot return ${qty} of ${item.product_name}. Total returned (${qty + was}) would exceed original quantity (${num(line.quantity)}).`);
      taken.set(String(item.sale_item_id), (taken.get(String(item.sale_item_id)) || 0) + qty);
      events.push(ev('sale_return_item', 'create', { id: id(), return_id: returnId, sale_item_id: item.sale_item_id, product_id: item.product_id ?? null, product_name: item.product_name || 'Unknown Product', quantity: qty, price: item.price }));
      if (item.product_id && !num(line?.is_custom)) {
        book.product(item.product_id, qty);
        if (lotExists(line?.batch_id)) book.lotMove(line.batch_id, qty); else book.addBatch(item.product_id, num(line?.purchase_price) > 0 ? num(line.purchase_price) : 0, qty);
      }
    }
    // Everything on the bill came back: the bill is marked Returned.
    const lines = itemsOf(sale.id);
    const allBack = lines.length && sum(lines, (l) => l.quantity) <= sum(lines, (l) => returnedQty(l.id) + (taken.get(String(l.id)) || 0));
    // Cash handed back: only what was paid beyond what the bill is now worth, less what was already handed back.
    const paid = sale.customer_id ? linkedPaid(sale.id) : num(sale.total);
    const owedAfter = Math.max(0, num(sale.total) - num(sale.write_off_amount) - before - total);
    const refundNote = `Return for Sale #${sale.id}`;
    const prevTx = sum(all('account_txn').filter((t) => t.type === 'out' && t.category === 'sale_return' && t.note === refundNote), (t) => t.amount);
    const prevRec = sum(returnsOfSale(sale.id), (r) => r.cash_refunded);
    const cashOut = r2(Math.max(0, Math.max(0, paid - owedAfter) - Math.max(prevTx, prevRec)));
    let refundAccount = null;
    if (cashOut > 0) {
      const newestIn = (test) => ins().filter(test).sort((a, b) => num(b.id) - num(a.id))[0];
      refundAccount = newestIn((t) => t.category === 'sale' && String(t.note || '').endsWith(`Sale #${sale.id}`))?.account_id
        ?? newestIn((t) => String(t.note || '').includes(`INV #${sale.id}`))?.account_id ?? defaultAccount();
      if (refundAccount) events.push(ev('account_txn', 'create', { id: id(), account_id: Number(refundAccount), type: 'out', amount: cashOut, category: 'sale_return', note: refundNote, date_created: now }));
    }
    events.unshift(ev('sale_return', 'create', { id: returnId, sale_id: sale.id, total_returned: total, reason: d.reason || 'General Return', notes: d.notes || '', date_created: now, cash_refunded: cashOut, refund_account_id: refundAccount ?? null, created_by: whoAmI().name }));
    events.push(ev('financial_transaction', 'create', { id: id(), type: 'Income', category: 'Sales Return', amount: -cashOut, description: `Return for Sale #${sale.id}${d.reason ? `: ${d.reason}` : ''}`, register_id: sale.register_id ?? null, date_created: now }));
    if (allBack) events.push(saleUpdate(sale, { status: 'Returned' }));
    if (sale.customer_id) events.push(hist(sale.customer_id, 'SALE_RETURN', total, returnId, 'sale_return', d.reason || d.notes || `Return for sale #${sale.id}`));
    await write([...events, ...book.events(events)]);
    await settle(sale.customer_id);
    return { data: { returnId } };
  },

  cancelSale: async (saleId) => {
    const sale = one('sale', saleId); if (!sale) fail('Sale not found');
    if (isCancelled(sale)) fail('Sale is already cancelled');
    const now = localStamp(); const book = stockBook(now); const events = [];
    const lines = itemsOf(saleId);
    // Goods not already returned go back on the shelf, into the lot or batch they came from.
    if (lower(sale.status) !== 'returned') for (const it of lines) {
      const qty = Math.max(0, num(it.quantity) - returnedQty(it.id)); if (!qty || num(it.is_custom)) continue;
      const cost = num(it.purchase_price) > 0 ? num(it.purchase_price) : 0;
      const pid = it.product_id ?? (() => { const named1 = all('product').filter((p) => p.name === it.product_name); return named1[0]?.id; })();
      if (!pid) continue;
      book.product(pid, qty);
      if (it.product_id && lotExists(it.batch_id)) book.lotMove(it.batch_id, qty); else book.addBatch(pid, cost, qty);
    }
    events.push(...cancelledMoney(saleId));
    if (sale.customer_id) events.push(hist(sale.customer_id, 'SALE_CANCELLED', sale.total || 0, sale.id, 'sale', `Sale #${sale.id} cancelled — stock restored for ${lines.length} item(s)`, 'CANCELLED'));
    events.unshift(saleUpdate(sale, { status: 'Cancelled' }));
    await write([...events, ...book.events(events)]);
    await settle(sale.customer_id);
    return { restored: true };
  },
};

// ── Checks and look-ups ──────────────────────────────────────────────────────
export const customerLookups = {
  /**
   * One statement for a customer or supplier (desktop get-party-statement), built from the same rules as the balance,
   * so it always ends on what they owe now. Suppliers also list cash they handed back on returns, which the web counts.
   */
  getPartyStatement: ({ kind, id: partyId } = {}) => {
    const pid = num(partyId); const isC = kind !== 'vendor';
    if (!pid) fail('Pick a customer or supplier');
    const p = one(isC ? 'customer' : 'vendor', pid); if (!p) fail(isC ? 'Customer not found' : 'Supplier not found');
    const party = { id: p.id, name: p.name, phone: p.phone, address: p.address };
    const s0 = all('settings')[0] || {};
    const shop = { store_name: s0.store_name, store_phone: s0.store_phone, store_address: s0.store_address, owner_full_name: s0.owner_full_name, owner_mobile: s0.owner_mobile };
    const out = []; const n = (v) => r2(num(v));
    if (isC) {
      const live = salesOf(pid).filter((x) => !isCancelled(x));
      for (const x of live) {
        out.push({ date: x.date_created, kind: 'bill', title: 'Bill', ref_id: x.id, ref_date: x.date_created, invoice_no: x.invoice_no ?? null, debit: n(x.total), credit: 0 });
        if (n(x.write_off_amount) > 0) out.push({ date: x.date_created, kind: 'writeoff', title: 'Discount / written off', ref_id: x.id, ref_date: x.date_created, invoice_no: x.invoice_no ?? null, debit: 0, credit: n(x.write_off_amount) });
      }
      for (const x of by('customer_payment', 'customer_id', pid)) {
        const sale = x.sale_id ? one('sale', x.sale_id) : null;
        out.push({ date: x.date_added, kind: 'payment', title: 'Payment received', ref_id: x.sale_id || null, ref_date: sale?.date_created || null, note: [x.notes, one('account', x.account_id)?.name].filter(Boolean).join(' · '), debit: 0, credit: n(x.amount) });
      }
      for (const x of live) {
        for (const r of returnsOfSale(x.id)) out.push({ date: r.date_created, kind: 'return', title: 'Items returned', ref_id: x.id, ref_date: x.date_created, note: r.reason || '', debit: 0, credit: n(r.total_returned) });
        const back = refundedOn(x.id);
        if (n(back) > 0) { const lastAt = returnsOfSale(x.id).map((r) => r.date_created).sort((a, b) => at(b) - at(a))[0]; out.push({ date: lastAt || x.date_created, kind: 'refund', title: 'Cash refunded', ref_id: x.id, ref_date: x.date_created, debit: n(back), credit: 0 }); }
      }
    } else {
      for (const x of by('purchase', 'vendor_id', pid).filter((x) => !isCancelled(x))) {
        out.push({ date: x.date_created, kind: 'bill', title: 'Purchase', ref_id: x.id, ref_date: x.date_created, note: x.bill_no ? `Bill ${x.bill_no}` : '', debit: n(billTotal(x)), credit: 0 });
        const backs = cashBacks(x);
        for (const r of returnsOf(x.id)) {
          out.push({ date: r.date_created, kind: 'return', title: 'Stock returned', ref_id: x.id, note: r.reason || '', debit: 0, credit: n(returned(r)) });
          if (backs.get(r.id) > 0) out.push({ date: r.date_created, kind: 'refund', title: 'Cash handed back to us', ref_id: x.id, debit: n(backs.get(r.id)), credit: 0 });
        }
      }
      for (const x of by('vendor_payment', 'vendor_id', pid)) out.push({ date: x.date_created, kind: 'payment', title: 'Payment made', ref_id: x.purchase_id || null, note: x.notes || '', debit: 0, credit: n(x.amount) });
    }
    // Custom bills and what was paid on them. Closed bills with money left show as cleared, because the balance counts open ones only.
    const K = isC ? ['customer_khata', 'customer_khata_payment', 'customer_id'] : ['vendor_khata', 'vendor_khata_payment', 'vendor_id'];
    for (const k of by(K[0], K[2], pid)) {
      const pays = by(K[1], 'khata_id', k.id); const paid = sum(pays, (x) => x.amount);
      const lastPaid = pays.map((x) => x.date_created).sort((a, b) => at(b) - at(a))[0];
      out.push({ date: k.date_created, kind: 'khata', title: 'Custom bill', note: k.title || '', debit: n(k.total_amount), credit: 0 });
      for (const x of pays) out.push({ date: x.date_created, kind: 'khata_payment', title: 'Paid on custom bill', note: [k.title, x.note].filter(Boolean).join(' · '), debit: 0, credit: n(x.amount) });
      const left = n(k.total_amount) - n(paid); const closed = lower(k.status) === 'closed';
      if (closed && Math.abs(left) > 0.005) out.push({ date: lastPaid || k.date_created, kind: 'khata_closed', title: 'Custom bill closed', note: k.title || '', debit: left < 0 ? -left : 0, credit: left > 0 ? left : 0 });
      else if (!closed && left < -0.005) out.push({ date: lastPaid || k.date_created, kind: 'khata_extra', title: 'Extra paid on custom bill (not counted)', note: k.title || '', debit: -left, credit: 0 });
    }
    const order = { bill: 0, khata: 0, writeoff: 1, return: 2, refund: 3, payment: 4, khata_payment: 4, khata_closed: 5, khata_extra: 5 };
    out.sort((a, b) => at(a.date) - at(b.date) || (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
    const total = n(out.reduce((t, e) => t + e.debit - e.credit, 0));
    const owed = n(isC ? owedNow(pid) : Math.max(0, netOwed(pid)));
    // Anything the rules count differently (very old data) is shown as one plain line, never hidden.
    if (total >= 0 && Math.abs(total - owed) > 1) out.push({ date: localStamp(new Date()), kind: 'adjust', title: 'Balance adjustment', note: 'Difference in older records', debit: owed > total ? n(owed - total) : 0, credit: total > owed ? n(total - owed) : 0 });
    const final = n(out.reduce((t, e) => t + e.debit - e.credit, 0));
    return { data: { kind: isC ? 'customer' : 'vendor', party, shop, entries: out, owed, advance: final < 0 ? -final : 0 } };
  },

  getRefDates: ({ sales = [], purchases = [] } = {}) => {
    const pick = (type, ids) => Object.fromEntries([...new Set(ids.map(Number).filter((n) => Number.isFinite(n) && n > 0))].slice(0, 500).map((x) => [String(x), one(type, x)?.date_created]).filter(([, v]) => v));
    return { data: { sales: pick('sale', sales), purchases: pick('purchase', purchases) } };
  },

  getActivityDetail: ({ entity_type, entity_id } = {}) => {
    const type = String(entity_type || ''); const eid = num(entity_id);
    const history = all('activity_log').filter((a) => a.entity_type === type && String(a.entity_id) === String(entity_id)).sort((a, b) => num(a.id) - num(b.id)).slice(0, 100);
    if (type === 'sale' && eid) {
      const sale = one('sale', eid); if (!sale) return { data: { type, missing: true, history } };
      const c = sale.customer_id ? one('customer', sale.customer_id) : null;
      return { data: { type, sale, history, returned: returnedOn(eid),
        items: itemsOf(eid).map((i) => ({ product_name: i.product_name, quantity: i.quantity, price: i.price, ws_cartons: i.ws_cartons ?? i.cartons, ws_boxes: i.ws_boxes ?? i.boxes, ws_box_name: i.ws_box_name ?? i.box_name, ws_piece_name: i.ws_piece_name ?? i.piece_name })),
        payments: by('customer_payment', 'sale_id', eid).map((p) => ({ id: p.id, amount: p.amount, date_added: p.date_added, notes: p.notes })).sort(byDate('date_added')),
        customer: c ? { id: c.id, name: c.name, phone: c.phone, owes: billBalance(c.id) + khataLeft(c.id) } : null } };
    }
    return { data: { type, history } };
  },

  /** The desktop's customer check: does the saved balance match the records, and what happened when. */
  getCustomerAudit: (customerId) => {
    const cid = num(customerId); const customer = one('customer', cid); if (!customer) fail('Customer not found');
    const payRef = (p) => { const dt = new Date(String(p.date_added || '').replace(' ', 'T')); const d = Number.isNaN(dt.getTime()) ? new Date() : dt; const doy = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000); const s = String(p.id ?? ''); return `CP-${d.getFullYear()}${doy}-${s.length > 6 ? s.slice(-6) : s}`; };
    const ref = (s) => invRef(s.id);
    const sales = salesOf(cid).slice().sort(byDate('date_created')).map((s) => {
      const lines = itemsOf(s.id);
      return { ...s, lines_value: sum(lines, (l) => num(l.quantity) * num(l.price)), lines_cost: sum(lines, (l) => num(l.quantity) * num(l.purchase_price)), lines_n: lines.length,
        zero_cost_rev: sum(lines.filter((l) => num(l.purchase_price) <= 0 && !num(l.is_custom)), (l) => num(l.quantity) * num(l.price)), paid_linked: linkedPaid(s.id), returned: returnedOn(s.id) };
    });
    const saleById = new Map(sales.map((s) => [String(s.id), s]));
    const payments = by('customer_payment', 'customer_id', cid).map(withAccount).sort(byDate('date_added'));
    const returns = returnsOfCustomer(cid).map((r) => ({ ...r, sale_status: one('sale', r.sale_id)?.status })).sort(byDate('date_created'));
    const khata = by('customer_khata', 'customer_id', cid).slice().sort(byDate('date_created'));
    const khataPays = khata.flatMap((k) => by('customer_khata_payment', 'khata_id', k.id).map((p) => ({ ...p, khata_title: k.title }))).sort(byDate('date_created'));
    const history = historyRows(cid).slice().sort(byDate('created_at'));
    const saleIds = new Set(sales.map((s) => String(s.id)));
    const staff = all('activity_log').filter((a) => (a.entity_type === 'customer' && String(a.entity_id) === String(cid)) || (a.entity_type === 'sale' && saleIds.has(String(a.entity_id)))).sort(byDate('at'));
    const billOf = (s) => (num(s.subtotal) > 0 ? num(s.subtotal) : num(s.total) + num(s.discount));
    const live = sales.filter((s) => !isCancelled(s));
    const invoices = sum(live, (s) => s.total); const writeOffs = sum(live, (s) => s.write_off_amount); const paid = sum(payments, (p) => p.amount);
    const returned = sum(returns.filter((r) => lower(r.sale_status) !== 'cancelled'), (r) => r.total_returned);
    const refundTx = new Map(); for (const t of all('account_txn')) { const m = t.type === 'out' && t.category === 'sale_return' && /^Return for Sale #(\d+)/.exec(String(t.note || '')); if (m) refundTx.set(m[1], (refundTx.get(m[1]) || 0) + num(t.amount)); }
    const refunded = live.reduce((t, s) => t + Math.max(sum(returnsOfSale(s.id), (r) => r.cash_refunded), refundTx.get(String(s.id)) || 0), 0);
    const rawBal = invoices - writeOffs - paid - (returned - refunded); const computed = Math.max(0, rawBal); const credit = Math.max(0, -rawBal);
    const stored = num(customer.outstanding_balance);
    const kOpen = khata.filter((k) => String(k.status || '') !== 'closed').reduce((t, k) => t + Math.max(0, num(k.total_amount) - sum(khataPays.filter((p) => String(p.khata_id) === String(k.id)), (p) => p.amount)), 0);
    const checks = [];
    const add = (key, bad, okTitle, badTitle, detail, items = [], level = 'warn') => checks.push({ key, level: bad ? level : 'ok', title: bad ? badTitle : okTitle, detail, items: bad ? items : [] });
    const diff = Math.round(stored - computed);
    add('balance', Math.abs(diff) > 1, credit > 1 ? `Balance matches the records — customer has Rs ${rs(credit)} credit` : 'Balance matches the records', `Saved balance is off by Rs ${rs(Math.abs(diff))}`,
      `Bills ${rs(invoices)} − write-offs ${rs(writeOffs)} − payments ${rs(paid)} − returns ${rs(returned)}${refunded ? ` + cash refunded ${rs(refunded)}` : ''} = ${rs(rawBal)}${credit > 1 ? ' (paid ahead — saved as 0, shown as credit)' : ''}. Saved balance: ${rs(stored)}.`);
    const lineBad = live.filter((s) => (s.lines_n > 0 && Math.abs(billOf(s) - s.lines_value) > 1) || (s.lines_n === 0 && num(s.total) > 0));
    add('lines', lineBad.length > 0, 'Every bill’s items add up to the bill', `${lineBad.length} bill(s) whose items don’t add up to the bill`,
      'Items missing from a bill hide their cost, so profit shows too high. Extra items add cost, so profit shows too low.',
      lineBad.map((s) => ({ ref: ref(s), date: s.date_created, sale_id: Number(s.id), amount: Math.round(billOf(s) - s.lines_value), note: `bill ${rs(billOf(s))} · items ${rs(s.lines_value)}` })));
    const orphan = payments.filter((p) => p.sale_id != null && !saleById.has(String(p.sale_id)));
    add('orphan', orphan.length > 0, 'No payments on missing bills', `${orphan.length} payment(s) linked to a bill that no longer exists`, 'The money still counts against the balance, but the bill it was taken for is gone.',
      orphan.map((p) => ({ ref: payRef(p), date: p.date_added, amount: Math.round(num(p.amount)), note: 'its bill was not found' })));
    const overpaid = live.filter((s) => s.paid_linked + s.returned + num(s.write_off_amount) > num(s.total) + 1);
    add('overpaid', overpaid.length > 0, 'No bill is paid more than its total', `${overpaid.length} bill(s) paid more than their total`,
      'Payments + returns + write-off on these bills are more than the bill. Usually a payment was recorded twice or on the wrong bill.',
      overpaid.map((s) => ({ ref: ref(s), date: s.date_created, sale_id: Number(s.id), amount: Math.round(s.paid_linked + s.returned + num(s.write_off_amount) - num(s.total)), note: `bill ${rs(num(s.total))} · paid ${rs(s.paid_linked)}${s.returned ? ` · returned ${rs(s.returned)}` : ''}` })));
    const dupes = [];
    for (let i = 1; i < payments.length; i += 1) {
      const a = payments[i - 1]; const b = payments[i]; const gap = Math.abs(at(b.date_added) - at(a.date_added));
      if (num(a.amount) > 0 && Math.abs(num(a.amount) - num(b.amount)) < 0.5 && gap <= 10 * 60000 && (a.payment_group == null || a.payment_group !== b.payment_group))
        dupes.push({ ref: `${payRef(a)} + ${payRef(b)}`, date: b.date_added, amount: Math.round(num(b.amount)), note: 'same amount within 10 minutes' });
    }
    add('dupes', dupes.length > 0, 'No look-alike duplicate payments', `${dupes.length} possible duplicate payment(s)`, 'Two payments of the same amount a few minutes apart. Check whether the money was really received twice.', dupes);
    const bigReturns = live.filter((s) => s.returned > num(s.total) + 1);
    add('returns', bigReturns.length > 0, 'No return is bigger than its bill', `${bigReturns.length} bill(s) with returns bigger than the bill`, 'More was refunded than the bill was worth.',
      bigReturns.map((s) => ({ ref: ref(s), date: s.date_created, sale_id: Number(s.id), amount: Math.round(s.returned - num(s.total)) })));
    const cancelledPaid = sales.filter((s) => isCancelled(s) && s.paid_linked > 0);
    add('cancelpaid', cancelledPaid.length > 0, 'No cancelled bill still holds money', `${cancelledPaid.length} cancelled bill(s) still have payments`, 'Money received on a bill that was later cancelled still counts as paid — the customer is credited for it. Was it refunded, or should it move to another bill?',
      cancelledPaid.map((s) => ({ ref: ref(s), date: s.date_created, sale_id: Number(s.id), amount: Math.round(s.paid_linked), note: payments.filter((p) => String(p.sale_id) === String(s.id)).map(payRef).join(', ') })));
    const kOver = khata.map((k) => ({ k, p: sum(khataPays.filter((x) => String(x.khata_id) === String(k.id)), (x) => x.amount) })).filter((x) => x.p > num(x.k.total_amount) + 1);
    add('khata', kOver.length > 0, 'No custom bill (khata) is overpaid', `${kOver.length} custom bill(s) paid more than their total`, 'Payments on these custom bills are more than the bill.',
      kOver.map((x) => ({ ref: x.k.title || `Khata ${x.k.id}`, date: x.k.date_created, amount: Math.round(x.p - num(x.k.total_amount)) })));
    const zeroCost = live.filter((s) => s.zero_cost_rev > 1);
    add('zerocost', zeroCost.length > 0, 'Every item has a purchase cost', `${zeroCost.length} bill(s) with items sold at no cost`, 'Items with no purchase cost count their full price as profit.',
      zeroCost.map((s) => ({ ref: ref(s), date: s.date_created, sale_id: Number(s.id), amount: Math.round(s.zero_cost_rev), note: 'value of items without a cost' })), 'info');
    const deleted = history.filter((h) => h.history_type === 'PAYMENT_DELETED');
    add('deleted', deleted.length > 0, 'No payments were deleted', `${deleted.length} payment(s) were deleted`, 'Deleted payments no longer reduce the balance. Make sure each one was meant to be removed.',
      deleted.map((h) => ({ ref: h.related_record_id ? payRef({ id: h.related_record_id, date_added: h.created_at }) : 'payment', date: h.created_at, amount: Math.round(num(h.amount)), note: h.notes || '' })), 'info');

    const evs = [];
    for (const s of sales) {
      evs.push({ at: s.date_created, kind: 'sale', group: 'money', title: `Bill ${ref(s)}`, detail: [`${s.lines_n} item line(s)`, String(s.payment_method || '').toUpperCase(), num(s.discount) ? `discount ${rs(num(s.discount))}` : '', isCancelled(s) ? 'later cancelled' : '', s.edited_at ? `edited ${String(s.edited_at).slice(0, 16)}` : ''].filter(Boolean).join(' · '), amount: num(s.total), effect: isCancelled(s) ? 0 : num(s.total), ref: ref(s), by: s.created_by, sale_id: Number(s.id) });
      if (!isCancelled(s) && num(s.write_off_amount) > 0) evs.push({ at: s.date_created, kind: 'writeoff', group: 'money', title: `Write-off on ${ref(s)}`, amount: num(s.write_off_amount), effect: -num(s.write_off_amount), ref: ref(s), sale_id: Number(s.id) });
    }
    for (const p of payments) evs.push({ at: p.date_added, kind: 'payment', group: 'money', title: `Payment ${payRef(p)}`, detail: [p.sale_id ? `for ${invRef(p.sale_id)}` : 'general payment', p.account_name, p.notes].filter(Boolean).join(' · '), amount: num(p.amount), effect: -num(p.amount), ref: payRef(p), by: p.created_by });
    for (const r of returns) evs.push({ at: r.date_created, kind: 'return', group: 'money', title: `Return on ${invRef(r.sale_id)}`, detail: [r.reason, r.notes, num(r.cash_refunded) ? `cash refunded ${rs(num(r.cash_refunded))}` : ''].filter(Boolean).join(' · '), amount: num(r.total_returned), effect: lower(r.sale_status) === 'cancelled' ? 0 : -num(r.total_returned), by: r.created_by, sale_id: Number(r.sale_id) });
    for (const k of khata) evs.push({ at: k.date_created, kind: 'khata', group: 'money', title: `Custom bill: ${k.title || 'khata'}`, detail: [`khata · ${k.status || 'open'}`, k.notes].filter(Boolean).join(' · '), amount: num(k.total_amount) });
    for (const p of khataPays) evs.push({ at: p.date_created, kind: 'khata_payment', group: 'money', title: 'Custom bill payment', detail: [p.khata_title, p.note].filter(Boolean).join(' · '), amount: num(p.amount) });
    const HT = { SALE_EDITED: ['Bill edited', 'change'], SALE_CANCELLED: ['Bill cancelled', 'removed'], PAYMENT_DELETED: ['Payment deleted', 'removed'], PAYMENT_EDITED: ['Payment edited', 'change'], CUSTOMER_CHANGED: ['Customer details changed', 'change'] };
    for (const h of history) {
      const t = HT[h.history_type]; if (!t) continue;
      evs.push({ at: h.created_at, kind: lower(h.history_type), group: t[1], title: t[0], detail: h.notes || '', amount: num(h.amount) || undefined, ref: h.related_record_type === 'sale' && h.related_record_id ? invRef(h.related_record_id) : undefined, sale_id: h.related_record_type === 'sale' ? Number(h.related_record_id) : undefined });
    }
    for (const a of staff) {
      if (a.action === 'payment.receive' || a.action === 'sale.create') continue;
      evs.push({ at: a.at, kind: 'staff', group: /delete|cancel|void|remove/i.test(a.action) ? 'removed' : 'change', title: a.summary || a.action, detail: a.action, amount: a.amount != null ? num(a.amount) : undefined, by: a.user_name });
    }
    evs.sort((a, b) => at(a.at) - at(b.at));
    let bal = 0; const trail = evs.map((e) => { if (e.effect) bal += e.effect; return { ...e, balance: e.effect ? Math.round(bal) : undefined }; });
    return { data: {
      customer: { id: customer.id, name: customer.name, phone: customer.phone, address: customer.address },
      summary: { invoices: Math.round(invoices), writeOffs: Math.round(writeOffs), paid: Math.round(paid), returned: Math.round(returned), refunded: Math.round(refunded), credit: Math.round(credit), computed: Math.round(computed), stored: Math.round(stored), khataOpen: Math.round(kOpen),
        bills: sales.length, cancelled: sales.filter(isCancelled).length, payments: payments.length, returns: returns.length },
      checks, trail: trail.reverse(),
    } };
  },
};
