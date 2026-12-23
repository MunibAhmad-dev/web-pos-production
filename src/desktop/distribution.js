// Distribution: orders booked on the road, money collected on a route, special prices and the partners' profit.
// The desktop's dms handlers (src/main/main.ts), answered from this app's synced records: same checks, same
// records, same wording in the cash book, so the counter PC finds its own entries again.
import { invoiceRemaining, localStamp } from '@/lib/customerAccount';
import { whoAmI } from '@/lib/activity';
import { isActiveSale, saleStatus } from '@/lib/ledger';
import { buildSaleLookups, computeWindow } from '@/lib/salesMath';
import { isExpired } from '@/lib/pharmacy';
import { nextInvoiceNumber, registerInvoiceNumber } from '@/utils/receipt';
import { all, at, by, daysAgo, db, ev, num, one, r2, r6, raw, sum, write } from './records';
import { cash, payFrom } from './moves';
import { costPerBaseUnit, hasLots, invoiceBalance, invRef, settle, stockBook } from './customers';

const fail = (message) => { throw new Error(message); };
const id = () => db().nextId();
const text = (v) => String(v ?? '').trim();
const within = (d, { startDate, endDate } = {}) => (!startDate || d >= startDate) && (!endDate || d <= endDate);
const lastFirst = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || num(b.id) - num(a.id);
const change = (type, key, patch) => ev(type, 'update', { ...raw(type, key), ...patch });

// ── Orders ───────────────────────────────────────────────────────────────────
/**
 * How a product is ordered. Its price is for a carton (or a kilo) while its stock is counted in boxes (or grams), so
 * an order keeps the smaller unit, which is what leaves the shelf, and remembers how many of them one ordered pack is.
 */
function packOf(p) {
  if (p?.unit_type === 'gram') return { pack: 1000, pack_name: 'kg' };
  const cartons = num(p?.carton_qty); const wholesale = num(all('settings')[0]?.wholesale_module_enabled) === 1;
  return cartons > 0 && wholesale ? { pack: cartons, pack_name: 'carton' } : { pack: 1, pack_name: '' };
}
const amountOf = (i) => r2(num(i.bundles) * num(i.rate));
/** The lines of an order. One booked on an older counter PC arrives with its first line only. */
function orderLines(o) {
  const items = Array.isArray(o.items) && o.items.length ? o.items : [{ product_id: o.product_id, bundles: num(o.bundles) || 1, rate: num(o.rate) }];
  return items.map((i) => ({ ...i, product_id: i.product_id == null ? null : Number(i.product_id), product_name: i.product_name || one('product', i.product_id)?.name || text(o.remarks) || 'Goods', total_amount: amountOf(i) }));
}
const linesMissing = (o, lines) => Math.abs(num(o.total_amount) - sum(lines, (l) => l.total_amount)) > 1;
const orderRow = (o) => {
  const c = one('customer', o.customer_id); const lines = orderLines(o); const first = one('product', lines[0].product_id);
  return {
    ...o, customer_name: c?.name, customer_phone: c?.phone, customer_address: c?.address, company_name: one('dms_company', o.company_id)?.name,
    product_name: lines[0].product_name, product_unit: first?.unit, lines_missing: linesMissing(o, lines),
    items: lines.map((l) => { const pack = num(l.pack) || 1; return { ...l, bundles: r6(num(l.bundles) / pack), rate: r2(num(l.rate) * pack), unit: l.pack_name || '' }; }),
  };
};
const priceOf = (cid) => new Map(by('customer_product_price', 'customer_id', cid).map((x) => [String(x.product_id), num(x.price)]));

const orders = {
  getDmsOrders: () => ({ data: all('dms_order').slice().sort(lastFirst).map(orderRow) }),
  /** Products to order, priced and counted in the pack they are ordered in, at this customer's own price. */
  getOrderProducts: ({ search = '', limit = 10, customerId } = {}) => {
    const q = text(search).toLowerCase(); const own = priceOf(customerId);
    const rows = all('product').filter((p) => !q || [p.name, p.barcode, p.barcode2, p.category].some((f) => String(f ?? '').toLowerCase().includes(q)))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).slice(0, limit);
    return { data: { products: rows.map((p) => { const { pack, pack_name } = packOf(p); return { ...p, price: own.get(String(p.id)) ?? num(p.price), own_price: own.has(String(p.id)), stock: Math.floor((num(p.stock) / pack) * 100) / 100, unit: pack_name === 'carton' ? `carton of ${pack}` : pack_name || p.unit }; }) } };
  },
  createDmsOrder: async (d) => {
    if (!d.customer_id) fail('Customer is required');
    const day = d.date || daysAgo(0); const now = localStamp();
    const items = (d.items || []).filter((i) => num(i.bundles) > 0).map((i) => {
      const p = one('product', i.product_id); const { pack, pack_name } = packOf(p);
      const line = { product_id: p?.id ?? null, product_name: i.product_name || p?.name || 'General Goods', bundles: r6(num(i.bundles) * pack), rate: num(i.rate) / pack, ...(pack > 1 && { pack, pack_name }) };
      return { ...line, total_amount: amountOf(line) };
    });
    if (!items.length) fail('Add at least one item to the order');
    const total = r2(sum(items, (i) => i.total_amount)); const prefix = `ORD-${day.replace(/-/g, '')}-`;
    const last = Math.max(0, ...all('dms_order').filter((o) => String(o.order_no || '').startsWith(prefix)).map((o) => num(String(o.order_no).slice(prefix.length))));
    // Older counter PCs read one line only. For several items they get one line that adds up to the whole order.
    const head = items.length === 1 ? items[0] : { product_id: null, bundles: 1, rate: total };
    const order = {
      id: id(), order_no: prefix + String(last + 1).padStart(4, '0'), date: day, customer_id: Number(d.customer_id), company_id: d.company_id ? Number(d.company_id) : null,
      product_id: head.product_id, bundles: head.bundles, rate: head.rate, total_amount: total, items,
      expected_delivery_date: d.expected_delivery_date || null, remarks: d.remarks || '', status: 'pending', converted_sale_id: null,
      salesman_name: d.salesman_name || '', created_by: d.created_by || whoAmI().name, created_at: now, updated_at: now,
    };
    await write([ev('dms_order', 'create', order)]); return { data: { id: order.id, order_no: order.order_no, total_amount: total } };
  },
  updateDmsOrderStatus: async (oid, status) => {
    if (!['pending', 'confirmed', 'delivered', 'cancelled'].includes(status)) fail('Invalid order status');
    const o = one('dms_order', oid); if (!o) fail('Order not found');
    if (o.converted_sale_id && status !== 'delivered') fail(`This order is already billed as ${invRef(o.converted_sale_id)}. Cancel or return that bill instead.`);
    if (!o.converted_sale_id && status === 'delivered') fail('Use "Deliver & bill" for this order, so its stock and the customer’s balance are updated.');
    await write([change('dms_order', oid, { status, updated_at: localStamp() })]);
  },
  deleteDmsOrder: async (oid) => { await write([ev('dms_order', 'delete', { id: oid })]); },
  /** The order is delivered: it becomes a bill, its goods leave the shelf and its money is booked. */
  convertDmsOrderToSale: async (oid, { paymentType = 'credit', accountId } = {}) => {
    const o = one('dms_order', oid); if (!o) fail('Order not found');
    if (o.converted_sale_id) fail(`This order is already billed as ${invRef(o.converted_sale_id)}`);
    if (String(o.status || '').toLowerCase() === 'cancelled') fail('A cancelled order can’t be billed');
    const lines = orderLines(o);
    if (linesMissing(o, lines)) fail('This order has more items on the counter PC than have reached the web. Bill it on the counter PC.');
    const now = localStamp(); const saleId = id(); const billNo = nextInvoiceNumber(db().list('sale')); const total = r2(num(o.total_amount)); const paid = paymentType === 'cash' ? total : 0;
    const book = stockBook(now); const items = [];
    for (const l of lines) {
      const p = one('product', l.product_id); const qty = num(l.bundles) > 0 ? num(l.bundles) : 1; const cost = p ? costPerBaseUnit(p.purchase_price, p.unit_type, p.carton_qty) : 0; let left = qty;
      const add = (n, unitCost, lot) => items.push({
        id: id(), sale_id: saleId, product_id: p?.id ?? null, product_name: l.product_name, quantity: n, price: num(l.rate), purchase_price: unitCost, is_custom: p ? 0 : 1, date_created: now, created_at: now,
        ...(lot && { batch_id: Number(lot.id), batch_no: lot.batch_no || '' }),
        ...(l.pack_name === 'carton' && { carton_qty: num(l.pack), cartons: Math.floor(n / num(l.pack)), boxes: r6(n % num(l.pack)), box_name: p?.box_name || 'box', piece_name: p?.piece_name || 'piece', box_qty: num(p?.box_qty) }),
      });
      if (p && hasLots(p.id)) {
        for (const lot of book.lotsFefo(p.id)) { if (left <= 0) break; const n = Math.min(left, num(lot.stock)); book.lotMove(lot.id, -n); left = r6(left - n); add(n, num(lot.purchase_price) || cost, lot); }
        if (left > 0 && by('product_batch', 'product_id', p.id).some((x) => num(x.stock) > 0 && isExpired(x))) fail(`${p.name}: only ${r6(qty - left)} left that hasn’t expired. Change the order or add a new batch first.`);
      } else if (p) {
        book.alignBatches(p.id);
        for (const b of book.batchesFifo(p.id)) { if (left <= 0) break; const n = Math.min(left, num(b.quantity_remaining)); b.quantity_remaining = r6(num(b.quantity_remaining) - n); left = r6(left - n); add(n, num(b.purchase_price) || cost); }
      }
      if (left > 0) add(left, cost);
      if (p) book.product(p.id, -qty);
    }
    registerInvoiceNumber(saleId, billNo);
    const events = [
      ev('sale', 'create', {
        id: saleId, invoice_no: billNo, created_by: whoAmI().name, customer_id: o.customer_id || null, subtotal: total, discount: 0, tax: 0, total, date_created: now, payment_method: paymentType,
        payment_status: paid ? 'Paid' : 'Unpaid', status: paid ? 'Paid' : 'Partial', notes: `Converted from DMS Order ${o.order_no}${o.salesman_name ? ` (Salesman: ${o.salesman_name})` : ''}`,
      }),
      ...items.map((i) => ev('sale_item', 'create', i)), ...book.events(),
    ];
    if (paid > 0) {
      const acct = payFrom(accountId);
      if (o.customer_id) events.push(ev('customer_payment', 'create', { id: id(), customer_id: o.customer_id, amount: paid, notes: `Cash Payment for DMS Order ${o.order_no} (Sale #${saleId})`, sale_id: saleId, date_added: now }));
      if (acct) events.push(cash(acct, 'in', paid, 'sale', `DMS Order #${o.order_no} sale payment received — Sale #${saleId}`, now));
    }
    events.push(change('dms_order', oid, { status: 'delivered', converted_sale_id: saleId, updated_at: now }));
    await write(events); await settle(o.customer_id);
    return { data: { saleId, orderId: oid, invoiceNumber: invRef(saleId) } };
  },
  getDmsCompanies: () => ({ data: all('dms_company').slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))) }),
  saveDmsCompany: async (c) => {
    const name = text(c.name); if (!name) fail('Company name is required');
    const row = { ...(c.id ? raw('dms_company', c.id) : { id: id(), created_at: localStamp() }), name, contact_person: c.contact_person || '', phone: c.phone || '', address: c.address || '', active: c.active ?? 1 };
    await write([ev('dms_company', c.id ? 'update' : 'create', row)]); return { data: { id: row.id } };
  },
  deleteDmsCompany: async (cid) => { await write([ev('dms_company', 'delete', { id: cid })]); },
};

// ── Money collected on a route ───────────────────────────────────────────────
const recoveries = {
  getDmsRecoveries: (range) => ({
    data: all('dms_recovery').filter((r) => within(String(r.date || ''), range)).sort(lastFirst)
      .map((r) => { const c = one('customer', r.customer_id); return { ...r, customer_name: c?.name, customer_phone: c?.phone, customer_address: c?.address }; }),
  }),
  createDmsRecovery: async (d) => {
    const amount = r2(num(d.amount_received)); if (!d.customer_id) fail('Customer is required'); if (amount <= 0) fail('Recovery amount must be greater than 0');
    if (!one('customer', d.customer_id)) fail('Customer not found');
    const rid = id(); const now = localStamp(); const before = invoiceBalance(d.customer_id); const method = d.payment_method || 'cash'; const acct = all('account').find((a) => num(a.is_default) === 1)?.id;
    await write([
      ev('dms_recovery', 'create', { id: rid, date: d.date || daysAgo(0), customer_id: Number(d.customer_id), previous_balance: before, amount_received: amount, remaining_balance: r2(before - amount), payment_method: method, notes: d.notes || '', collected_by: d.collected_by || whoAmI().name || 'Recovery Agent', created_at: now }),
      ev('customer_payment', 'create', { id: id(), customer_id: Number(d.customer_id), amount, notes: `Route Recovery #${rid} (${method})${d.notes ? ` — ${d.notes}` : ''}`, sale_id: null, date_added: now }),
      ...(acct ? [cash(acct, 'in', amount, 'sale', `Route Recovery #${rid}`, now)] : []),
    ]);
    await settle(d.customer_id); return { data: { id: rid, previous_balance: before, remaining_balance: r2(before - amount) } };
  },
  deleteDmsRecovery: async (rid) => {
    const r = one('dms_recovery', rid); if (!r) fail('Recovery record not found');
    const paid = by('customer_payment', 'customer_id', r.customer_id).filter((p) => String(p.notes || '').startsWith(`Route Recovery #${rid} (`));
    const booked = all('account_txn').filter((t) => t.type === 'in' && t.note === `Route Recovery #${rid}`);
    await write([
      ev('dms_recovery', 'delete', { id: rid, customer_id: r.customer_id, amount_received: r.amount_received }),
      ...paid.map((p) => ev('customer_payment', 'delete', { id: p.id, customer_id: r.customer_id })), ...booked.map((t) => ev('account_txn', 'delete', { id: t.id })),
    ]);
    await settle(r.customer_id);
  },
};

// ── Partners ─────────────────────────────────────────────────────────────────
const newestActive = () => all('dms_partnership').filter((p) => num(p.is_active) === 1).sort((a, b) => num(b.id) - num(a.id))[0];
const partners = {
  getDmsPartnership: () => ({ data: newestActive() || { id: 1, partner1_name: 'Partner 1', partner2_name: 'Partner 2', ratio1: 50, ratio2: 50, is_active: 1 } }),
  saveDmsPartnership: async (d) => {
    const ratio1 = Number(d.ratio1); const ratio2 = Number(d.ratio2); const n1 = text(d.partner1_name); const n2 = text(d.partner2_name); const now = localStamp();
    if (ratio1 + ratio2 !== 100 || ratio1 < 0 || ratio2 < 0) fail('Partner ratios must add up to 100%'); if (!n1 || !n2) fail('Both partners need a name'); if (n1 === n2) fail('Partner names must be different');
    const was = newestActive(); const events = [];
    if (was) {
      // A renamed partner keeps their drawings; when the two names only change places, each person's stay under their own name
      const old = [was.partner1_name, was.partner2_name]; const to = new Map([[old[0], n1], [old[1], n2]].filter(([a, b]) => a && a !== b && !old.includes(b)));
      for (const x of all('dms_partner_drawing')) if (to.has(x.partner_name)) events.push(change('dms_partner_drawing', x.id, { partner_name: to.get(x.partner_name) }));
    }
    // 1 is the row every counter PC starts with, so the two never end up as two partnerships
    events.push(ev('dms_partnership', 'upsert', { ...(was ? raw('dms_partnership', was.id) : { id: 1, created_at: now }), partner1_name: n1, partner2_name: n2, ratio1, ratio2, is_active: 1, updated_at: now }));
    await write(events);
  },
  getDmsPartnerDrawings: (range) => ({ data: all('dms_partner_drawing').filter((x) => within(String(x.date || ''), range)).sort(lastFirst) }),
  createDmsPartnerDrawing: async (d) => {
    const amount = Math.abs(r2(num(d.amount))); const name = text(d.partner_name); if (!amount) fail('Enter an amount'); if (!name) fail('Partner name is required');
    const did = id(); const now = localStamp(); const back = d.type === 'return'; const date = d.date || daysAgo(0);
    const acct = payFrom(d.account_id) || all('account').slice().sort((a, b) => num(a.id) - num(b.id))[0]?.id;
    await write([
      ev('dms_partner_drawing', 'create', { id: did, date, partner_name: name, amount, description: d.description || '', created_by: d.created_by || whoAmI().name || 'Admin', type: back ? 'return' : 'drawing', created_at: now }),
      ...(acct ? [cash(acct, back ? 'in' : 'out', amount, 'drawing', `${back ? 'Drawing Return' : 'Drawing'}: ${name} [DID:${did}]`, date === daysAgo(0) ? now : `${date} 12:00:00`)] : []),
    ]);
    return { data: { id: did } };
  },
  deleteDmsPartnerDrawing: async (did) => {
    const t = all('account_txn').find((x) => x.category === 'drawing' && String(x.note || '').endsWith(`[DID:${did}]`));
    await write([ev('dms_partner_drawing', 'delete', { id: did }), ...(t ? [ev('account_txn', 'delete', { id: t.id })] : [])]);
  },
  /** Profit to share for a period, how much of it customers have already paid, and bills that lost item lines. */
  getDmsProfitSummary: ({ startDate, endDate } = {}) => {
    const start = at(`${startDate || `${daysAgo(0).slice(0, 7)}-01`}T00:00:00`); const end = at(`${endDate || daysAgo(0)}T23:59:59`) + 999;
    const w = computeWindow({ start, end, sales: all('sale'), expenses: all('expense'), ...buildSaleLookups(all('sale_item'), all('sale_return'), all('sale_return_item')) });
    const sold = all('sale').filter((s) => isActiveSale(s) && at(s.date_created) >= start && at(s.date_created) <= end);
    const totalSales = Math.max(0, w.revenue); const grossProfit = totalSales - w.cogs; const netProfit = grossProfit - w.expenses;

    const checked = sold.map((s) => ({ s, bill: num(s.subtotal) || num(s.total) + num(s.discount), lines: sum(by('sale_item', 'sale_id', s.id), (i) => num(i.quantity) * num(i.price)) }));
    const short = checked.filter((x) => x.bill - x.lines > 1).sort((a, b) => (b.bill - b.lines) - (a.bill - a.lines)); const lineValue = sum(checked, (x) => x.lines);
    const missingRevenue = sum(short, (x) => x.bill - x.lines); const estMissingCost = Math.round(missingRevenue * (lineValue > 0 ? Math.min(1, Math.max(0, w.cogs / lineValue)) : 0));

    const left = new Map(); let pending = 0;
    for (const s of sold) {
      if (s.customer_id == null || saleStatus(s) === 'paid') continue;
      if (!left.has(s.customer_id)) {
        const bills = by('sale', 'customer_id', s.customer_id);
        left.set(s.customer_id, invoiceRemaining({ sales: bills, payments: by('customer_payment', 'customer_id', s.customer_id), returns: bills.flatMap((b) => by('sale_return', 'sale_id', b.id)), accountTxns: all('account_txn'), khatas: by('customer_khata', 'customer_id', s.customer_id), khataPayments: all('customer_khata_payment') }));
      }
      const m = left.get(s.customer_id); pending += Math.max(0, num((m.get(s.id) ?? m.get(String(s.id)))?.remaining));
    }
    const salesPending = Math.min(totalSales, r2(pending)); const salesCleared = Math.max(0, totalSales - salesPending); const grossProfitCollected = totalSales > 0 ? (grossProfit * salesCleared) / totalSales : 0;
    return { data: {
      totalSales, salesCleared, salesPending, grossProfitCollected, netProfitCollected: grossProfitCollected - w.expenses, cogs: w.cogs, grossProfit, totalExpenses: w.expenses, netProfit,
      missingBills: short.length, missingRevenue: Math.round(missingRevenue), estMissingCost, adjustedNetProfit: Math.round(netProfit - estMissingCost), startDate, endDate,
      missingList: short.slice(0, 20).map((x) => ({ id: x.s.id, date: x.s.date_created, customer: one('customer', x.s.customer_id)?.name || 'Walk-in', bill: Math.round(x.bill), lines: Math.round(x.lines) })),
    } };
  },
};

// ── A customer's own prices ──────────────────────────────────────────────────
const prices = {
  getCustomerPriceList: (cid) => ({
    data: by('customer_product_price', 'customer_id', cid).map((x) => ({ x, p: one('product', x.product_id) })).filter(({ p }) => p)
      .map(({ x, p }) => ({ ...x, price: num(x.price), product_name: p.name, barcode: p.barcode, default_price: num(p.price), unit_type: p.unit_type, cost: num(p.purchase_price) })).sort((a, b) => String(a.product_name).localeCompare(String(b.product_name))),
  }),
  getAllCustomerPriceLists: () => {
    const m = new Map(); for (const x of all('customer_product_price')) if (one('product', x.product_id)) m.set(x.customer_id, (m.get(x.customer_id) || 0) + 1);
    return { data: [...m].map(([cid, n]) => ({ c: one('customer', cid), n })).filter(({ c }) => c).map(({ c, n }) => ({ customer_id: c.id, customer_name: c.name, phone: c.phone, price_count: n })).sort((a, b) => String(a.customer_name).localeCompare(String(b.customer_name))) };
  },
  upsertCustomerPrice: async (d) => {
    const price = num(d.price); if (!(price > 0)) fail('Enter a price above zero'); const now = localStamp();
    const was = by('customer_product_price', 'customer_id', d.customer_id).find((x) => String(x.product_id) === String(d.product_id));
    await write([was ? change('customer_product_price', was.id, { price, note: d.note ?? null, updated_at: now })
      : ev('customer_product_price', 'create', { id: id(), customer_id: Number(d.customer_id), product_id: Number(d.product_id), price, note: d.note ?? null, created_at: now, updated_at: now })]);
  },
  deleteCustomerPrice: async (pid) => { await write([ev('customer_product_price', 'delete', { id: pid })]); },
};

export const distributionActions = { ...orders, ...recoveries, ...partners, ...prices };
