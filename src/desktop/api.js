// What the desktop screens ask for (window.api there), answered from this app's synced records.
// Each function follows the handler of the same name in the desktop's src/main/main.ts: the same checks,
// the same records written, the same wording in the cash book.
import { isCancelled } from '@/lib/ledger';
import { localStamp } from '@/lib/customerAccount';
import { buildVendorPaymentEvents } from '@/lib/vendorAccount';
import { buildCustomBillPayment, buildDeleteCustomBill, buildDeleteCustomBillPayment } from '@/lib/vendorCustomBills';
import { whoAmI } from '@/lib/activity';
import { getReceiptSettings } from '@/utils/receipt';
import { openPaper, print, savePaper, savePicture } from './lib/paper';
import {
  accountOf, all, at, balances, billTotal, by, cashBack, day, daysAgo, db, ev, isOpen, khataOwed, khataRows, linesOf, named, netOwed, newest, num, one, paidOn, r2, r6, raw, ready, returned, returnsOf, sentBack, sum, vendorDetails, write,
} from './records';
import { customerActions, customerLookups, saleActions } from './customers';
import { employeeActions } from './employees';
import { accountActions } from './accounts';
import { reportActions } from './reports';
import { distributionActions } from './distribution';
import { firstBatch } from './pharmacy';
import { cash, cashOf, guardAdvance, isMedicine, lotFor, lotsOf, payCheque, payFrom, paymentNote, stockMoves, undoCheque } from './moves';

const answer = (fn) => async (...args) => {
  try { await ready(); return { success: true, ...(await fn(...args)) }; } catch (e) { return { success: false, error: e?.message || 'That didn’t work. Try again.' }; }
};
const fail = (message) => { throw new Error(message); };
const id = () => db().nextId();
const matches = (text, ...fields) => fields.some((f) => String(f ?? '').toLowerCase().includes(text));
const words = (search) => (search || '').trim().toLowerCase();
const page = (rows, p, limit) => { const from = (Math.max(1, num(p) || 1) - 1) * limit; return { total: rows.length, page: p || 1, limit, hasMore: from + limit < rows.length, rows: rows.slice(from, from + limit) }; };
const signedInShop = () => { try { return JSON.parse(localStorage.getItem('shop_session') || 'null')?.store_name; } catch { return ''; } };

/** A changed purchase to send, keeping both names of its total in step. */
function savePurchase(p, change) {
  const next = { ...raw('purchase', p.id), ...change, updated_at: localStamp() };
  if ('total' in change && next.grand_total != null) next.grand_total = change.total;
  return ev('purchase', 'update', next);
}

function returnsPage(rows, { dateFilter = 'weekly', startDate, endDate, purchaseId, limit = 5000, offset = 0 }, shape) {
  const spans = { today: 0, weekly: 6, monthly: 29 }; let from = ''; let to = '';
  if (!purchaseId) { if (dateFilter in spans) from = daysAgo(spans[dateFilter]); else if (dateFilter === 'custom') { from = startDate || ''; to = endDate || ''; } }
  const got = rows.filter((r) => { const d = day(r.date_created); return (!from || d >= from) && (!to || d <= to); }).sort(newest).map(shape).filter(Boolean);
  return { data: got.slice(offset, offset + limit), total: got.length };
}

const vendorActions = {
  getVendors: answer(({ search, page: p, limit = 50 } = {}) => {
    const text = words(search); const bal = balances(); const last = new Map();
    const seen = (vendorId, d) => { const k = String(vendorId); if (!last.has(k) || at(d) > at(last.get(k))) last.set(k, d); };
    for (const x of all('purchase')) { seen(x.vendor_id, x.date_created); for (const r of returnsOf(x.id)) seen(x.vendor_id, r.date_created); }
    for (const x of all('vendor_payment')) seen(x.vendor_id, x.date_created);
    const { rows: vendors, ...rest } = page(all('vendor').filter((v) => !text || matches(text, v.name, v.phone))
      .map((v) => ({ ...v, name: v.name || 'No name', balance: bal(v.id), khata_balance: khataOwed(v.id), last_activity: last.get(String(v.id)) || null }))
      .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)), p, limit);
    return { data: { vendors, ...rest } };
  }),
  getVendorDetails: answer((vendorId) => ({ data: vendorDetails(vendorId) })),
  getVendorOverview: answer(() => {
    const seen = new Set(); let units = 0; let cost = 0; let retail = 0;
    for (const b of all('inventory_batch')) {
      const p = one('product', b.product_id); if (!p) continue;
      const q = num(b.quantity_remaining); seen.add(b.product_id); units += q; cost += q * num(b.purchase_price); retail += q * num(p.price);
    }
    return { data: { total_products: seen.size, total_qty_remaining: units, total_cost_value: cost, total_retail_value: retail } };
  }),
  getVendorProducts: answer(({ vendor_id, search, page: p, limit = 50 }) => {
    const map = new Map(); const text = words(search); let cost = 0;
    const lines = by('purchase', 'vendor_id', vendor_id).filter((x) => !isCancelled(x)).flatMap((x) => linesOf(x).map((l) => ({ ...l, when: l.date_added || x.date_created })));
    const opening = by('inventory_batch', 'vendor_id', vendor_id).filter((b) => !b.purchase_id).map((b) => ({ ...b, when: b.date_added }));
    for (const l of [...lines, ...opening]) {
      const product = one('product', l.product_id); if (!product) continue;
      const e = map.get(l.product_id) || { product_id: l.product_id, product_name: product.name, total_qty_added: 0, total_qty_remaining: 0, latest_price: 0, when: '' };
      e.total_qty_added += num(l.quantity_added); e.total_qty_remaining += num(l.quantity_remaining); cost += num(l.quantity_remaining) * num(l.purchase_price);
      if (!e.when || at(l.when) >= at(e.when)) { e.when = l.when; e.latest_price = num(l.purchase_price); }
      map.set(l.product_id, e);
    }
    const every = [...map.values()];
    const { rows: products, ...rest } = page(every.filter((e) => !text || matches(text, e.product_name)).sort((a, b) => b.total_qty_remaining - a.total_qty_remaining), p, limit);
    return { data: { products, ...rest, stats: { total_products: every.length, total_qty_remaining: sum(every, (e) => e.total_qty_remaining), total_cost_value: cost } } };
  }),
  addVendor: answer(async (v) => {
    if (!v.name?.trim()) fail('Vendor name is required');
    const now = localStamp(); const vendor = { ...v, id: id(), name: v.name.trim(), created_at: now, updated_at: now };
    await write([ev('vendor', 'create', vendor)]); return { data: vendor };
  }),
  updateVendor: answer(async (vendorId, v) => {
    if (!v.name?.trim()) fail('Vendor name is required');
    const next = { ...raw('vendor', vendorId), name: v.name.trim(), phone: v.phone, email: v.email, address: v.address, updated_at: localStamp() };
    await write([ev('vendor', 'update', next)]); return { data: { ...v, ...next, id: vendorId } };
  }),
  deleteVendor: answer(async (vendorId) => {
    const v = one('vendor', vendorId); if (!v) fail('Vendor not found');
    const has = [['purchase', 'purchase'], ['vendor_payment', 'payment'], ['vendor_khata', 'custom bill']].map(([type, word]) => [by(type, 'vendor_id', vendorId).length, word]).filter(([n]) => n).map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`);
    if (has.length) fail(`${v.name} has ${has.join(', ')}. A vendor with history can’t be deleted — it would change your balances.`);
    await write([ev('vendor', 'delete', { id: v.id })]);
  }),

  addVendorPayment: answer(async (d) => {
    const amount = num(d.amount); if (amount <= 0) fail('Payment amount must be a positive number');
    if (d.purchase_id) { const p = one('purchase', d.purchase_id); if (!p) fail('Purchase not found'); if (isCancelled(p)) fail('Cannot add payment to a cancelled purchase'); } else guardAdvance(amount, d.vendor_id, d.allow_advance);
    const paymentId = id(); const now = localStamp(); const from = payFrom(d.account_id);
    await write([
      ev('vendor_payment', 'create', { id: paymentId, vendor_id: d.vendor_id, amount, notes: d.notes || '', purchase_id: d.purchase_id || null, date_created: now }),
      ...(from ? [cash(from, 'out', amount, 'purchase', `${paymentNote(d.notes, d.purchase_id)} [VPId:${paymentId}]`, now)] : []),
    ]);
  }),
  smartPayUnifiedVendor: answer(async (d) => {
    const amount = num(d.amount); if (amount <= 0) fail('Payment amount must be positive');
    guardAdvance(amount, d.vendor_id, d.allow_advance);
    const vendor = one('vendor', d.vendor_id);
    const { events, allocations } = buildVendorPaymentEvents({ account: accountOf(vendor), vendor, amount, note: d.notes, accountId: payFrom(d.account_id), nextId: id });
    await write(events);
    const share = (kind, key) => allocations.filter((a) => a.kind === kind).map((a) => ({ [key]: a.id, amount: a.amount }));
    return { purchaseAllocations: share('purchase', 'purchase_id'), khataAllocations: share('bill', 'khata_id') };
  }),
  editVendorPayment: answer(async ({ id: paymentId, amount, notes }) => {
    const p = one('vendor_payment', paymentId); if (!p) fail('Payment not found');
    if (!(num(amount) > 0)) fail('Payment amount must be a valid positive number');
    const same = Math.abs(num(amount) - num(p.amount)) < 0.005; const change = { notes: notes || null };
    if (p.payment_group) {
      const group = by('vendor_payment', 'payment_group', p.payment_group);
      if (!same && Math.abs(num(amount) - sum(group, (x) => x.amount)) > 0.005) fail('This Smart Pay payment is split across purchases — delete it and pay again to change the amount.');
      await write(group.map((x) => ev('vendor_payment', 'update', { ...raw('vendor_payment', x.id), ...change }))); return;
    }
    if (p.cheque_id && !same) fail('This payment comes from a cheque — edit the cheque amount instead.');
    if (!same && by('vendor_khata_payment', 'vendor_payment_id', paymentId).length) fail('This payment belongs to a custom bill — edit it from the custom bill instead.');
    const events = [ev('vendor_payment', 'update', { ...raw('vendor_payment', paymentId), ...change, amount: num(amount) })]; const t = p.cheque_id ? null : cashOf(p);
    // Counter PCs take new and deleted cash entries but not changed ones, so the entry is replaced.
    if (t) events.push(ev('account_txn', 'delete', { id: t.id }), cash(t.account_id, 'out', num(amount), t.category || 'purchase', `${paymentNote(notes, p.purchase_id)} [VPId:${paymentId}]`, t.date_created));
    await write(events);
  }),
  deleteVendorPayment: answer(async (paymentId) => {
    const p = one('vendor_payment', paymentId); if (!p) fail('Payment not found');
    if (p.cheque_id) fail('This payment comes from a cheque — mark the cheque as bounced or delete the cheque instead.');
    const khata = by('vendor_khata_payment', 'vendor_payment_id', paymentId)[0]; const bill = khata && one('vendor_khata', khata.khata_id);
    if (bill) { await write(buildDeleteCustomBillPayment({ payment: khata, bill, payments: all('vendor_khata_payment'), accountTxns: all('account_txn') })); return; }
    const t = cashOf(p); const gone = p.payment_group ? by('vendor_payment', 'payment_group', p.payment_group) : [p];
    await write([...gone.map((x) => ev('vendor_payment', 'delete', { id: x.id })), ...(khata ? [ev('vendor_khata_payment', 'delete', { id: khata.id })] : []), ...(t ? [ev('account_txn', 'delete', { id: t.id })] : [])]);
  }),
};

const customBills = {
  getVendorKhata: answer((vendorId) => { const v = one('vendor', vendorId); return { data: v ? khataRows(v) : [] }; }),
  getVendorKhataPayments: answer((khataId) => ({ data: [...by('vendor_khata_payment', 'khata_id', khataId)].sort(newest) })),
  getVendorKhataAllPayments: answer((vendorId) => ({ data: by('vendor_khata', 'vendor_id', vendorId).flatMap((k) => by('vendor_khata_payment', 'khata_id', k.id).map((p) => ({ ...p, bill_title: k.title }))).sort(newest) })),
  createVendorKhata: answer(async (d) => {
    if (!d.title?.trim()) fail('Title is required'); if (!(num(d.total_amount) > 0)) fail('Amount must be positive');
    const bill = { id: id(), vendor_id: d.vendor_id, title: d.title.trim(), total_amount: num(d.total_amount), notes: d.notes || '', status: 'open', purchase_id: d.purchase_id || null, date_created: localStamp() };
    await write([ev('vendor_khata', 'create', bill)]); return { data: { id: bill.id } };
  }),
  addVendorKhataPayment: answer(async (d) => {
    const amount = num(d.amount); if (amount <= 0) fail('Payment amount must be positive');
    const bill = one('vendor_khata', d.khata_id); if (!bill) fail('Custom bill not found');
    const due = Math.max(0, num(bill.total_amount) - paidOn(bill)); if (amount > due + 0.01) fail(`Cannot pay more than the remaining balance of PKR ${Math.round(due).toLocaleString('en-PK')}`);
    const events = buildCustomBillPayment({ bill, amount, note: d.note, accountId: payFrom(d.account_id), purchases: all('purchase'), nextId: id });
    await write(events); return { mirroredToPurchase: events.some((e) => e.entityType === 'vendor_payment') };
  }),
  deleteVendorKhataPayment: answer(async (paymentId) => {
    const payment = one('vendor_khata_payment', paymentId); if (!payment) fail('Payment not found');
    const bill = one('vendor_khata', payment.khata_id) || { id: payment.khata_id, title: '' };
    await write(buildDeleteCustomBillPayment({ payment, bill, payments: all('vendor_khata_payment'), accountTxns: all('account_txn') }));
  }),
  deleteVendorKhata: answer(async (khataId) => {
    const bill = one('vendor_khata', khataId); if (!bill) fail('Custom bill not found');
    await write(buildDeleteCustomBill({ bill, payments: all('vendor_khata_payment'), vendorPayments: all('vendor_payment'), accountTxns: all('account_txn') }));
  }),
  globalPayVendorKhata: answer(async ({ amount, note, vendor_id }) => {
    const total = num(amount); if (total <= 0) fail('Amount must be positive');
    const bills = by('vendor_khata', 'vendor_id', vendor_id).filter(isOpen).map((bill) => ({ bill, due: num(bill.total_amount) - paidOn(bill) })).filter((x) => x.due > 0).sort((x, y) => newest(y.bill, x.bill));
    if (!bills.length) fail('No active bills with remaining balance');
    let left = total; const events = []; const allocations = []; const accountId = payFrom();
    for (const { bill, due } of bills) {
      if (left <= 0.005) break;
      const pay = r2(Math.min(left, due)); left = r2(left - pay); allocations.push({ bill_id: bill.id, amount: pay });
      events.push(...buildCustomBillPayment({ bill, amount: pay, note: note?.trim() || 'Global payment', accountId, purchases: all('purchase'), nextId: id }));
    }
    await write(events); return { data: { bills_paid: allocations.length, total_applied: r2(total - left), leftover: left, allocations } };
  }),
};

const vendorReports = {
  getVendorReportOverview: answer(() => ({
    data: all('vendor').map((v) => {
      const mine = by('purchase', 'vendor_id', v.id).filter((p) => !isCancelled(p)); const khata = khataOwed(v.id); const billed = sum(by('vendor_khata', 'vendor_id', v.id), (k) => k.total_amount);
      const bought = sum(mine, billTotal); const paid = sum(by('vendor_payment', 'vendor_id', v.id), (p) => p.amount) - sum(mine, cashBack); const back = sum(mine.flatMap((p) => returnsOf(p.id)), returned); const owed = bought - paid - back;
      return { ...v, name: v.name || 'No name', total_purchased: bought, total_paid: paid, total_returned: back, purchase_balance: owed, khata_balance: khata, khata_total: billed, total_khata: billed, total_remaining: owed + khata };
    }).sort((a, b) => b.total_remaining - a.total_remaining || a.name.localeCompare(b.name)),
  })),
  getVendorAllPaymentsByDate: answer(({ start_date: from, end_date: to, vendor_id } = {}) => {
    const within = (d) => !from || (to ? day(d) >= from && day(d) <= to : day(d) === from);
    const pick = (rows, shape) => rows.filter((p) => within(p.date_created)).map((p) => {
      const x = shape(p); const v = x && one('vendor', x.vendor_id);
      return v && (!vendor_id || v.id === Number(vendor_id)) && { id: p.id, amount: num(p.amount), date_created: p.date_created, ...x, vendor_name: v.name, vendor_phone: v.phone };
    }).filter(Boolean).sort(newest);
    return { data: {
      transaction_payments: pick(all('vendor_payment'), (p) => ({ vendor_id: p.vendor_id, notes: p.notes })),
      khata_payments: pick(all('vendor_khata_payment'), (p) => { const k = one('vendor_khata', p.khata_id); return k && { vendor_id: k.vendor_id, notes: p.note, khata_title: k.title }; }),
    } };
  }),
};

// A cheque whose day has come counts as paid. The counter PC does that by itself when the vendor is opened there;
// here it only happens when someone adds or changes a cheque, so two devices never pay the same one.
const isDue = (c) => String(c.due_date).slice(0, 10) <= daysAgo(0);
const cheques = {
  getVendorCheques: answer((vendorId) => ({ data: [...by('vendor_cheque', 'vendor_id', vendorId)].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || num(b.id) - num(a.id)) })),
  addVendorCheque: answer(async (d) => {
    if (!(num(d.amount) > 0)) fail('Cheque amount must be greater than 0');
    if (!d.vendor_id || !d.due_date) fail('Vendor and due date are required');
    if (!d.account_id) fail('Choose the account this cheque is drawn on');
    const c = { id: id(), vendor_id: d.vendor_id, amount: num(d.amount), due_date: d.due_date, cheque_no: d.cheque_no || null, bank_name: d.bank_name || null, notes: d.notes || null, account_id: d.account_id, status: 'pending', payment_id: null, account_txn_id: null, created_at: localStamp() };
    const events = []; if (isDue(c)) payCheque(c, events);
    await write([...events, ev('vendor_cheque', 'create', c)]); return { id: c.id };
  }),
  updateVendorCheque: answer(async (d) => {
    const was = one('vendor_cheque', d.id); if (!was) fail('Cheque not found');
    const next = { ...was }; for (const k of ['amount', 'due_date', 'cheque_no', 'bank_name', 'notes', 'status', 'account_id']) if (d[k] !== undefined) next[k] = d[k] || null;
    if (!['pending', 'cleared', 'bounced'].includes(next.status)) fail('Invalid cheque status');
    if (!(num(next.amount) > 0)) fail('Cheque amount must be greater than 0');
    if (next.status === 'cleared' && was.status !== 'cleared' && !next.account_id) fail('Choose the account this cheque is drawn on (edit the cheque) before marking it cleared');
    const pay = next.status === 'cleared' || (next.status === 'pending' && isDue(next)); const events = [];
    const changed = num(next.amount) !== num(was.amount) || num(next.account_id) !== num(was.account_id);
    if (was.payment_id && (!pay || changed)) undoCheque(was, next, events);
    if (pay && !next.payment_id) payCheque(next, events);
    await write([...events, ev('vendor_cheque', 'update', { ...raw('vendor_cheque', d.id), ...next })]);
  }),
  deleteVendorCheque: answer(async (chequeId) => {
    const c = one('vendor_cheque', chequeId); if (!c) fail('Cheque not found');
    const events = []; undoCheque(c, {}, events); await write([...events, ev('vendor_cheque', 'delete', { id: c.id })]);
  }),
};

const purchaseActions = {
  getPurchases: answer(({ search, limit = 50, offset = 0, dateFrom, dateTo } = {}) => {
    const text = words(search);
    const rows = all('purchase').filter((p) => { const d = day(p.date_created); return !isCancelled(p) && (!dateFrom || d >= dateFrom) && (!dateTo || d < dateTo); }).map((p) => ({ ...p, vendor_name: one('vendor', p.vendor_id)?.name || null }))
      .filter((p) => !text || matches(text, p.vendor_name, p.id, p.bill_no)).sort(newest);
    const data = rows.slice(offset, offset + limit).map((p) => {
      const total = billTotal(p); const paid = sum(by('vendor_payment', 'purchase_id', p.id), (x) => x.amount); const back = sum(returnsOf(p.id), returned); const v = one('vendor', p.vendor_id);
      const bill = v && accountOf(v).bills.find((b) => String(b.id) === String(p.id)); const due = bill ? bill.remaining : total - paid - back;
      return { ...p, total, amount_paid: Math.max(paid, total - back - due), balance_due: due };
    });
    return { data, total: rows.length, offset: offset + data.length, hasMore: offset + data.length < rows.length };
  }),
  getPurchaseStats: answer(({ period } = {}) => {
    const today = daysAgo(0); const from = period === 'week' ? daysAgo(6) : `${today.slice(0, 7)}-01`; const live = all('purchase').filter((p) => !isCancelled(p));
    const now = live.filter((p) => { const d = day(p.date_created); return d >= from && d <= today; }); const owed = all('vendor').map((v) => netOwed(v.id)).filter((b) => b > 0.5);
    return { data: {
      period, totalPurchasesMonth: sum(now, billTotal), totalOrdersMonth: now.length, totalVendors: all('vendor').length, pendingAmount: sum(owed, (b) => b), pendingVendors: owed.length,
      pendingOrders: live.filter((p) => ['pending', 'partial'].includes(String(p.status || '').toLowerCase())).length,
    } };
  }),
  getPurchaseItems: answer((purchaseId) => {
    const p = one('purchase', purchaseId); if (!p) fail('Purchase not found'); const back = sentBack(purchaseId);
    return { data: linesOf(p).map((l) => { const product = one('product', l.product_id); return { ...named(l), carton_qty: num(product?.carton_qty), box_name: product?.unit || null, selling_price: num(product?.price) || num(l.purchase_price), quantity_returned: back.get(l.product_id) || 0 }; }) };
  }),
  getPurchaseBill: answer(() => fail('Photos of bills are kept on the counter PC where they were taken. Open this purchase there to see it.')),
  getPurchasePayments: answer((purchaseId) => ({ data: [...by('vendor_payment', 'purchase_id', purchaseId)].sort((a, b) => newest(b, a)) })),

  createPurchase: answer(async (d) => {
    if (!d.items?.length) fail('Purchase must have at least one item');
    if (!one('vendor', d.vendor_id)) fail('Vendor not found. Please choose the vendor again.');
    for (const i of d.items) {
      const p = one('product', i.product_id); if (!p) fail(`Product not found (ID: ${i.product_id}). Please remove it from the cart and try again.`);
      if (!(num(i.quantity) > 0)) fail(`Enter how many of "${p.name}" you received`);
      if (!(num(i.purchase_price) > 0)) fail(`Purchase price is required and must be greater than 0 for "${p.name}"`);
      if ((num(i.selling_price) || num(p.price)) <= num(i.purchase_price)) fail(`Selling price must be higher than purchase price for "${p.name}"`);
    }
    const subtotal = num(d.total); const [discount, transport, tax, paid] = [d.discount, d.transport_charges, d.tax_amount, d.amount_paid].map((v) => Math.max(0, num(v)));
    if (discount > subtotal) fail('Discount cannot exceed the subtotal');
    const total = subtotal - discount + transport + tax; const now = localStamp(); const purchaseId = id(); const stock = stockMoves(); const batches = []; const lots = [];
    for (const i of d.items) {
      const p = stock.get(i.product_id); const carton = num(i.ws_carton_qty) || num(p.carton_qty); const price = num(i.purchase_price);
      // Batches are costed per single unit: a carton price per piece, a kg price per gram.
      const batch = { id: id(), product_id: i.product_id, vendor_id: d.vendor_id, purchase_id: purchaseId, quantity_added: num(i.quantity), quantity_remaining: num(i.quantity), purchase_price: carton > 0 ? price / carton : p.unit_type === 'gram' ? price / 1000 : price, batch_number: i.batch_number || null, expiry_date: i.expiry_date || null, mfg_date: i.mfg_date || null, date_added: now, date_created: now };
      batches.push(batch); if (isMedicine(p)) lots.push(lotFor(batch, { no: i.batch_number, expiry: i.expiry_date, sale: num(i.selling_price) || p.price }));
      stock.move(i.product_id, num(i.quantity)); Object.assign(p, { purchase_price: price, purchase_status: 'available' }); if (num(i.selling_price) > 0) p.price = num(i.selling_price);
    }
    const from = paid > 0 ? payFrom(d.account_id) : null;
    await write([
      ev('purchase', 'create', { id: purchaseId, vendor_id: d.vendor_id, total, discount, transport_charges: transport, tax_amount: tax, tax_rate: num(d.tax_rate), bill_no: d.bill_no?.trim() || '', status: paid >= total ? 'Completed' : paid > 0 ? 'Partial' : 'Pending', date_created: now, created_by: whoAmI().name, items: batches }),
      ...batches.map((b) => ev('inventory_batch', 'create', b)), ...lots, ...stock.events(now, lots),
      ...(paid > 0 ? [ev('vendor_payment', 'create', { id: id(), vendor_id: d.vendor_id, amount: paid, notes: `Initial Payment for PO #${purchaseId}`, purchase_id: purchaseId, date_created: now })] : []),
      ...(from ? [cash(from, 'out', paid, 'purchase', `Purchase payment — PO #${purchaseId}`, now)] : []),
    ]);
    return { data: { purchaseId } };
  }),

  updatePurchase: answer(async (d) => {
    const p = one('purchase', d.purchaseId); if (!p) fail('Purchase not found'); if (isCancelled(p)) fail('Cannot edit a cancelled purchase');
    const change = {}; if (d.bill_no !== undefined) change.bill_no = (d.bill_no || '').trim(); if (d.date_created) change.date_created = d.date_created;
    if (d.discount !== undefined) {
      change.discount = Math.max(0, num(d.discount));
      change.total = Math.max(0, r2(sum(linesOf(p), (l) => num(l.quantity_added) * num(l.purchase_price)) - change.discount + num(p.transport_charges) + num(p.tax_amount)));
    }
    if (Object.keys(change).length) await write([savePurchase(p, change)]);
  }),

  editPurchaseItems: answer(async (d) => {
    const p = one('purchase', d.purchase_id); if (!p) fail('Purchase not found'); if (isCancelled(p)) fail('Cannot edit a cancelled purchase');
    if (returnsOf(p.id).length) fail('This purchase has returns against it — edit items is blocked.');
    if (!d.items?.length) fail('Purchase must have at least one item');
    for (const i of d.items) {
      if (!i.product_id) fail('Every purchase line needs a product'); if (!(num(i.quantity_added) > 0)) fail(`Invalid quantity for ${i.product_name}`);
      if (!(num(i.purchase_price) > 0)) fail(`Purchase price is required and must be greater than 0 for ${i.product_name}`);
    }
    const now = localStamp(); const stock = stockMoves(); const was = new Map(); const oldLot = new Map(); const events = [];
    for (const b of linesOf(p)) {
      const o = was.get(b.product_id) || { added: 0, left: 0, batch: b }; o.added += num(b.quantity_added); o.left += num(b.quantity_remaining); was.set(b.product_id, o);
      if (b.plain) { if (raw('purchase_item', b.id)) events.push(ev('purchase_item', 'delete', { id: b.id })); continue; }
      for (const l of lotsOf(b.id)) { if (!oldLot.has(l.product_id)) oldLot.set(l.product_id, l); events.push(ev('product_batch', 'delete', { id: l.id })); }
      events.push(ev('inventory_batch', 'delete', { id: b.id }));
    }
    // Units already sold from this purchase stay sold: the new batches only hold what is left.
    const sold = new Map([...was].map(([k, o]) => [k, Math.max(0, o.added - o.left)])); const added = new Map(); const batches = []; const lots = [];
    for (const i of d.items) {
      const pid = i.product_id; const q = num(i.quantity_added); const price = num(i.purchase_price); const product = stock.get(pid);
      if (!product) fail(`${i.product_name} isn’t in your products any more. Remove it from the purchase.`);
      const gone = Math.min(sold.get(pid) || 0, q); sold.set(pid, (sold.get(pid) || 0) - gone); added.set(pid, (added.get(pid) || 0) + q);
      const old = was.get(pid)?.batch; const lot = oldLot.get(pid);
      const batch = { id: id(), product_id: pid, vendor_id: p.vendor_id, purchase_id: p.id, quantity_added: q, quantity_remaining: r6(q - gone), purchase_price: price, batch_number: old?.batch_number ?? null, expiry_date: old?.expiry_date ?? null, mfg_date: old?.mfg_date ?? null, date_added: p.date_created, date_created: p.date_created };
      batches.push(batch);
      if (lot || isMedicine(product)) lots.push(lotFor(batch, { no: lot?.batch_no ?? old?.batch_number, expiry: lot?.expiry_date ?? old?.expiry_date, sale: num(i.selling_price) || num(lot?.sale_price) || product.price, barcode: lot?.barcode }));
      product.purchase_price = r2(price * (product.unit_type === 'gram' ? 1000 : num(product.carton_qty) || 1)); if (num(i.selling_price) > 0) product.price = num(i.selling_price);
    }
    for (const pid of new Set([...was.keys(), ...added.keys()])) stock.move(pid, (added.get(pid) || 0) - (was.get(pid)?.added || 0));
    const discount = Math.max(0, num(d.discount ?? p.discount)); const transport = Math.max(0, num(d.transport_charges ?? p.transport_charges));
    const total = Math.max(0, r2(sum(batches, (b) => b.quantity_added * b.purchase_price) - discount + transport + num(p.tax_amount)));
    await write([...events, ...batches.map((b) => ev('inventory_batch', 'create', b)), ...lots, ...stock.events(now, [...events, ...lots]), savePurchase(p, { total, discount, transport_charges: transport, edited_at: now, items: batches })]);
  }),

  cancelPurchase: answer(async (purchaseId) => {
    const p = one('purchase', purchaseId); if (!p) fail('Purchase not found'); if (isCancelled(p)) fail('Purchase is already cancelled');
    if (returnsOf(p.id).length) fail('This purchase has returns recorded — it cannot be cancelled. Return the remaining items instead.');
    const now = localStamp(); const stock = stockMoves(); const events = []; const entries = new Set();
    // Only what is still on the shelf goes back; units already sold left the stock when they were sold.
    for (const b of linesOf(p)) {
      stock.move(b.product_id, -num(b.quantity_remaining)); if (b.plain) continue;
      events.push(...lotsOf(b.id).map((l) => ev('product_batch', 'delete', { id: l.id })), ev('inventory_batch', 'delete', { id: b.id }));
    }
    for (const x of by('vendor_payment', 'purchase_id', p.id)) {
      // Part of a payment over several purchases: its cash is one entry for all of it, so it stays as credit.
      if (x.payment_group) { events.push(ev('vendor_payment', 'update', { ...raw('vendor_payment', x.id), purchase_id: null })); continue; }
      const t = cashOf(x); if (t) entries.add(t.id); events.push(ev('vendor_payment', 'delete', { id: x.id }));
    }
    for (const t of all('account_txn')) if (t.type === 'out' && t.note === `Purchase payment — PO #${p.id}`) entries.add(t.id);
    await write([...events, ...stock.events(now, events), ...[...entries].map((x) => ev('account_txn', 'delete', { id: x })), savePurchase(p, { status: 'Cancelled' })]);
  }),

  createPurchaseReturn: answer(async (d) => {
    const p = one('purchase', d.purchase_id); if (!p) fail('Purchase not found'); if (isCancelled(p)) fail('Cannot return items from a cancelled purchase');
    const amount = r2(num(d.total_returned)); if (!(amount > 0)) fail('Return amount must be greater than 0');
    const now = localStamp(); const returnId = id(); const stock = stockMoves(); const events = []; const lines = new Map(linesOf(p).map((l) => [String(l.id), l])); let units = 0;
    for (const i of d.items) {
      const q = num(i.quantity ?? i.quantity_returned); if (q <= 0) continue;
      const b = lines.get(String(i.id)); if (!b) fail(`${i.product_name || 'An item'} isn’t on this purchase any more. Open it again.`);
      const name = i.product_name || named(b).product_name; const left = num(b.quantity_remaining); if (q > left + 1e-9) fail(`Cannot return ${q} of ${name}. Only ${left} left from this purchase.`);
      units += q; events.push(ev('purchase_return_item', 'create', { id: id(), return_id: returnId, product_id: b.product_id, product_name: name, quantity: q, purchase_price: num(i.purchase_price) }));
      if (!b.plain) events.push(ev('inventory_batch', 'update', { ...raw('inventory_batch', b.id), quantity_remaining: r6(left - q) }), ...lotsOf(b.id).map((l) => ev('product_batch', 'update', { ...raw('product_batch', l.id), stock: Math.max(0, r6(num(l.stock) - q)) })));
      stock.move(b.product_id, -q);
    }
    if (!units) fail('Nothing to return — enter a quantity for at least one item.');
    // The vendor gives cash back only for what was paid beyond the new total; the rest lowers what you owe.
    const note = `Return for Purchase #${p.id}`; const entries = all('account_txn'); const paid = sum(by('vendor_payment', 'purchase_id', p.id), (x) => x.amount); const owedAfter = Math.max(0, billTotal(p) - sum(returnsOf(p.id), returned) - amount);
    const refunded = sum(entries.filter((t) => t.type === 'in' && t.category === 'purchase_return' && t.note === note), (t) => t.amount);
    const refund = r2(Math.max(0, paid - owedAfter - refunded));
    const to = refund > 0 ? entries.filter((t) => t.type === 'out' && t.category === 'purchase' && String(t.note || '').endsWith(`PO #${p.id}`)).sort((a, b) => num(b.id) - num(a.id))[0]?.account_id || payFrom() : null;
    await write([
      ev('purchase_return', 'create', { id: returnId, purchase_id: p.id, total_returned: amount, reason: d.reason || 'General Return', notes: d.notes || '', date_created: now, created_by: whoAmI().name, cash_received: refund, refund_account_id: to }),
      ...events, ...stock.events(now, events), ...(to ? [cash(to, 'in', refund, 'purchase_return', note, now)] : []),
    ]);
    return { data: { returnId } };
  }),

  getPurchaseReturns: answer((o = {}) => returnsPage(o.purchaseId ? returnsOf(o.purchaseId) : all('purchase_return'), o, (r) => {
    const p = one('purchase', r.purchase_id); return p && { ...r, total_returned: returned(r), original_total: billTotal(p), vendor_name: one('vendor', p.vendor_id)?.name || null, purchase_date_created: p.date_created };
  })),
  getPurchaseReturnItems: answer((returnId) => ({ data: by('purchase_return_item', 'return_id', returnId).map((i) => ({ ...named(i), purchase_price: num(i.purchase_price ?? i.unit_cost) })) })),
  getSaleReturns: answer((o = {}) => returnsPage(all('sale_return'), o, (r) => {
    const s = one('sale', r.sale_id); return { ...r, total_returned: returned(r), original_total: s ? num(s.total) : null, customer_name: one('customer', s?.customer_id ?? r.customer_id)?.name || null, sale_date_created: s?.date_created || null };
  })),
  getSaleReturnItems: answer((returnId) => ({ data: by('sale_return_item', 'return_id', returnId).map((i) => {
    const line = one('sale_item', i.sale_item_id); // older returns carry only the bill line's number
    return { ...named({ ...i, product_id: i.product_id ?? line?.product_id, product_name: i.product_name || line?.product_name }), price: num(i.price) || num(line?.price) };
  }) })),
};

const shop = {
  getProductsPage: answer(({ search, limit = 50, offset = 0 } = {}) => {
    const text = words(search);
    const rows = all('product').filter((p) => !text || matches(text, p.name, p.barcode, p.barcode2, p.category, p.urdu_name, p.generic_name)).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    const products = rows.slice(offset, offset + limit).map((p) => ({ ...p, price: num(p.price), purchase_price: num(p.purchase_price), stock: num(p.stock) }));
    return { data: { products, total: rows.length, offset: offset + products.length, hasMore: offset + products.length < rows.length } };
  }),
  addProduct: answer(async (d) => {
    const name = d.name?.trim(); const price = num(d.price); const cost = num(d.purchase_price); const stock = num(d.stock); const now = localStamp();
    if (!name) fail('Product name is required'); if (!(price > 0)) fail('Price must be a positive number'); if (!(cost > 0)) fail('Purchase price is required and must be greater than 0');
    if (price <= cost) fail('Selling price must be higher than purchase price'); if (all('product').some((x) => x.name === name)) fail(`Product "${name}" already exists`);
    const product = { ...d, id: id(), name, price, purchase_price: cost, stock, barcode: d.barcode || '', unit: d.unit || '', unit_type: d.unit_type || 'piece', product_type: d.product_type || 'general', metadata: d.metadata || '{}', purchase_status: 'available', created_at: now, updated_at: now };
    const batch = { id: id(), product_id: product.id, quantity_added: stock, quantity_remaining: stock, purchase_price: product.unit_type === 'gram' ? cost / 1000 : cost, date_added: now, date_created: now };
    await write([ev('product', 'create', product), ...(stock > 0 ? (isMedicine(product) ? firstBatch(product, { expiry: product.expiry_date }, now) : [ev('inventory_batch', 'create', batch)]) : [])]); return { data: product };
  }),
  getSettings: answer(() => {
    const s = all('settings')[0] || {}; const mine = getReceiptSettings(); const name = s.store_name || s.business_name || mine.store_name || signedInShop() || 'My Store';
    return { data: { ...mine, ...s, store_name: name, business_name: s.business_name || name } };
  }),
  updateSettings: answer(async (change) => {
    const flags = Object.fromEntries(Object.entries(change).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]));
    await write([ev('settings', 'update', { ...(db().list('settings')[0] || { id: 1 }), ...flags })]);
  }),
};

const papers = {
  printInvoice: answer((html) => print(html)),
  printViaBrowser: answer((html) => openPaper(html)),
  printViaElectronDialog: answer((html) => print(html)),
  saveInvoicePdf: answer((html) => savePaper(html)),
  saveVendorKhataPdf: answer((html, name) => savePaper(html, `custom-bill-${name || 'vendor'}`)),
  saveCustomerKhataPdf: answer((html, name) => savePaper(html, `khata-${name || 'customer'}`)),
  saveStatementWa: answer(({ html, name, type }) => (type === 'pdf' ? savePaper(html, `statement-${name}`) : savePicture(html, `statement-${name}`))),
  openExternalUrl: async (url) => { window.open(url, '_blank', 'noopener'); return { success: true }; },
};

/** Customer screens: each desktop handler, wrapped the same way as the vendor ones. */
const wrap = (fns) => Object.fromEntries(Object.entries(fns).map(([k, fn]) => [k, answer(fn)]));

export const api = { ...vendorActions, ...customBills, ...vendorReports, ...cheques, ...purchaseActions, ...shop, ...papers, ...wrap(customerActions), ...wrap(saleActions), ...wrap(customerLookups), ...wrap(employeeActions), ...wrap(accountActions), ...wrap(reportActions), ...wrap(distributionActions) };
