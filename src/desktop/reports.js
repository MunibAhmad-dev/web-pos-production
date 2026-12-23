// Reports and Balance Sheet: the same sums as the desktop's handlers (get-report, get-profit-loss-report,
// get-balance-sheet, get-stock-valuation, get-sales-tax-export in src/main/main.ts).
import { isActiveSale, isCancelled, saleStatus } from '@/lib/ledger';
import { buildSaleLookups, computeWindow } from '@/lib/salesMath';
import { amountText, stockCost } from '@/components/products/info';
import { getLowStockThreshold } from '@/utils/constants';
import { formatInvoiceId } from '@/utils/receipt';
import { all, at, billTotal, by, db, isOpen, newest, num, one, r2, r6, returned, sum } from './records';
import { salesOwed } from './reportBalances';

const lower = (v) => String(v ?? '').trim().toLowerCase();

const PAY_NAMES = { cash: 'Cash', card: 'Card', online: 'Online / bank', bank: 'Online / bank', bank_transfer: 'Online / bank', credit: 'On credit (khata)', cheque: 'Cheque', split: 'Split payment', partial: 'Part paid', easypaisa: 'Easypaisa', jazzcash: 'JazzCash' };
export function payName(method) {
  const k = lower(method) || 'cash'; const plain = k.replace(/_/g, ' ');
  return PAY_NAMES[k] || plain.charAt(0).toUpperCase() + plain.slice(1);
}
/** Ways of paying, biggest first. "Cash" and "cash" are one line. */
function paidBy(methods) {
  const m = new Map();
  for (const x of methods.values()) { const k = payName(x.method); const o = m.get(k) || { payment_method: k, revenue: 0, count: 0 }; o.revenue += x.total; o.count += x.count; m.set(k, o); }
  return [...m.values()].sort((a, b) => b.revenue - a.revenue);
}

const span = ({ startDate, endDate } = {}) => ({ from: startDate ? at(startDate) : -Infinity, to: endDate ? at(endDate) : Infinity });
function windowOf(range, byHour) {
  const { from, to } = span(range);
  return computeWindow({ start: from, end: to, sales: all('sale'), expenses: all('expense'), byHour, ...buildSaleLookups(all('sale_item'), all('sale_return'), all('sale_return_item')) });
}

/** Sales, cost, expenses and profit for a period, with what the charts and lists need. */
function getReport(range) {
  const w = windowOf(range); const hours = windowOf(range, true);
  const products = [...w.productSales.entries()].map(([productId, p]) => {
    const item = one('product', productId);
    return { id: productId, name: p.name, revenue: p.revenue, sold: item ? amountText(item, p.qty) : p.qty.toLocaleString('en-PK', { maximumFractionDigits: 3 }) };
  }).sort((a, b) => b.revenue - a.revenue).slice(0, 200);
  return { data: {
    revenue: w.revenue, cogs: w.cogs, expenses: w.expenses, profit: w.net, totalSales: w.count, topProducts: products, payments: paidBy(w.methods),
    salesByDay: [...w.buckets.values()].map((b) => ({ day: b.key, total: b.revenue, count: b.count })),
    salesByHour: [...hours.buckets.values()].map((b) => ({ hour: Number(b.key), total: b.revenue, count: b.count })),
  } };
}

/** Open custom bills per customer or vendor, counting what was made and paid up to `to`. */
function openBills(kind, party, to) {
  const m = new Map();
  for (const k of all(`${kind}_khata`)) {
    if (!isOpen(k) || !one(kind, k[party]) || at(k.date_created) > to) continue;
    const paid = sum(by(`${kind}_khata_payment`, 'khata_id', k.id).filter((p) => at(p.date_created) <= to), (p) => p.amount);
    m.set(String(k[party]), (m.get(String(k[party])) || 0) + Math.max(0, num(k.total_amount) - paid));
  }
  return m;
}
/** What is owed in all: money one of them paid ahead doesn't hide what another one owes. */
const owedTotal = (bills, custom) => {
  const m = new Map(custom); for (const [k, v] of bills) m.set(k, (m.get(k) || 0) + v);
  return [...m.values()].reduce((s, v) => s + (v > 0.5 ? v : 0), 0);
};
function vendorsOwed(to) {
  const m = new Map();
  for (const v of all('vendor')) {
    const bills = by('purchase', 'vendor_id', v.id).filter((p) => !isCancelled(p) && at(p.date_created) <= to);
    const paid = sum(by('vendor_payment', 'vendor_id', v.id).filter((p) => at(p.date_created) <= to), (p) => p.amount);
    m.set(String(v.id), sum(bills, billTotal) - paid - bills.reduce((s, p) => s + sum(by('purchase_return', 'purchase_id', p.id), returned), 0));
  }
  return m;
}

function getBalanceSheet(range) {
  const { to } = span(range); const w = windowOf(range);
  const inventoryValue = sum(all('product').filter((p) => num(p.stock) > 0), stockCost);
  const receivables = owedTotal(salesOwed(to), openBills('customer', 'customer_id', to));
  const payables = owedTotal(vendorsOwed(to), openBills('vendor', 'vendor_id', to));
  return { data: {
    inventoryValue, receivables, payables, revenue: w.revenue, cogs: w.cogs, expenses: w.expenses, netProfit: w.net, paymentStats: paidBy(w.methods),
    zakatRate: 0.025, zakatableAssetsGross: inventoryValue + receivables, zakatableAssetsNet: Math.max(0, inventoryValue + receivables - payables),
  } };
}

// ── Stock at purchase, retail and wholesale price ────────────────────────────
const cap = (v) => Math.min(Math.max(0, num(v)), 5_000_000);
const NO_CATEGORY = 'Uncategorised';
const categoryOf = (p) => String(p.category ?? '').trim() || NO_CATEGORY;
function valued(p) {
  const gram = p.unit_type === 'gram'; const carton = num(p.carton_qty);
  const each = (price) => (gram ? cap(price) / 1000 : carton > 0 ? cap(price) / carton : cap(price));
  const cost = each(p.purchase_price); const retail = each(p.price); const whole = cap(p.wholesale_price);
  const wholesale = gram ? whole / 1000 : (p.wholesale_price_mode || 'per_piece') !== 'per_piece' && carton > 0 ? whole / carton : whole;
  const qty = num(p.stock); const held = Math.max(0, qty); const per = gram ? 1000 : 1; // weighed goods are counted in grams and priced per kg
  return {
    id: p.id, name: p.name || 'No name', category: categoryOf(p), brand: p.brand || '', barcode: p.barcode || '', unit: gram ? 'kg' : carton > 0 ? p.box_name || 'box' : p.unit && p.unit !== 'piece' ? p.unit : 'pc',
    qty: r2(qty / per), cost: r2(cost * per), retail: r2(retail * per), wholesale: r2(wholesale * per),
    costAmount: r2(held * cost), retailAmount: r2(held * retail), wholesaleAmount: r2(held * wholesale), profit: r2(held * (retail - cost)),
    margin: retail > 0 ? Math.round(((retail - cost) / retail) * 1000) / 10 : 0, negativeValue: qty < 0 ? r2(-qty * cost) : 0, noCost: !(cost > 0), carton: carton > 0 ? carton : null,
  };
}
function getStockValuation({ search, category, status = 'all' } = {}) {
  const low = getLowStockThreshold() || 10; const text = lower(search);
  const keep = { all: () => true, in: (s) => s > 0, out: (s) => s === 0, negative: (s) => s < 0, low: (s) => s >= 0 && s < low }[status];
  const rows = all('product').filter((p) => keep(num(p.stock)) && (!category || categoryOf(p) === category) && (!text || [p.name, p.barcode, p.brand].some((f) => lower(f).includes(text))))
    .map(valued).sort((a, b) => a.name.localeCompare(b.name));
  const total = (k) => Math.round(sum(rows, (r) => r[k])); const cost = total('costAmount'); const retail = total('retailAmount');
  const count = new Map(); for (const p of all('product')) count.set(categoryOf(p), (count.get(categoryOf(p)) || 0) + 1);
  return { data: {
    rows, categories: [...count].map(([name, n]) => ({ name, count: n })).sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      products: rows.length, units: r2(sum(rows, (r) => Math.max(0, r.qty))), costValue: cost, retailValue: retail, wholesaleValue: total('wholesaleAmount'),
      expectedProfit: retail - cost, margin: retail > 0 ? Math.round(((retail - cost) / retail) * 1000) / 10 : 0,
      hasWholesale: rows.some((r) => r.wholesale > 0), wholesaleItems: rows.filter((r) => r.wholesale > 0 && r.qty > 0).length,
      inStock: rows.filter((r) => r.qty > 0).length, negative: rows.filter((r) => r.qty < 0).length, negativeValue: total('negativeValue'),
    },
  } };
}

/**
 * One line per item sold, for the FBR Annex-C workbook, at what the customer really paid (desktop taxLines). A bill's
 * discount is spread over its lines and goods returned in the period come off. Goods returned in the period from an
 * earlier bill are listed on their own, because that bill was already reported.
 */
function getSalesTaxExport(range) {
  const { from, to } = span(range); const inside = (d) => at(d) >= from && at(d) <= to;
  const returnDay = new Map(all('sale_return').map((r) => [String(r.id), r.date_created]));
  const back = new Map(); const known = new Set(); // what came back in this period, by bill line
  for (const i of all('sale_return_item')) {
    if (i.sale_item_id == null || !returnDay.has(String(i.return_id))) continue;
    known.add(String(i.sale_item_id)); const date = returnDay.get(String(i.return_id)); if (!inside(date)) continue;
    const k = String(i.sale_item_id); const had = back.get(k); back.set(k, { qty: num(had?.qty) + num(i.quantity), date: had && at(had.date) > at(date) ? had.date : date });
  }
  const priced = (x) => {
    const items = by('sale_item', 'sale_id', x.id); const total = num(x.total); const goods = num(x.subtotal) || total;
    const plain = (i) => num(i.price) * num(i.quantity);
    // Goods the counter PC prices by weight keep the line's whole price in `price`. Use that reading only when it is the one that adds up.
    const weighed = (i) => (num(one('product', i.product_id)?.auto_price_by_weight) ? num(i.price) : plain(i));
    const off = (f) => Math.abs(sum(items, f) - goods); const gross = off(weighed) < off(plain) ? weighed : plain;
    const itemsTotal = sum(items, gross); const charged = Math.max(0, total - num(x.tax)); const share = itemsTotal > 0 ? charged / itemsTotal : 0;
    const who = one('customer', x.customer_id)?.name?.trim() || 'Walk-in Customer';
    return { discount: itemsTotal - charged, lines: items.map((i) => {
      const p = one('product', i.product_id); const qty = num(i.quantity); const r = back.get(String(i.id));
      return { sale_id: x.id, invoice: formatInvoiceId(x.id, x.date_created), date: x.date_created, customer_name: who, product_name: i.product_name, unit: p?.unit || p?.unit_type || '', qty, full: gross(i) * share, gone: Math.min(qty, num(r?.qty)), returned_on: r?.date, known: known.has(String(i.id)) };
    }) };
  };
  const counted = (s) => isActiveSale(s) || saleStatus(s) === 'returned';
  const sales = all('sale').filter((s) => counted(s) && at(s.date_created) <= to).sort((a, b) => newest(b, a));
  const rows = []; const earlier = []; let discounts = 0; let returns = 0;
  for (const x of sales) {
    if (!inside(x.date_created)) {
      if (!by('sale_return', 'sale_id', x.id).some((r) => inside(r.date_created))) continue;
      for (const { full, gone, qty, known: _k, ...l } of priced(x).lines) if (gone > 0) earlier.push({ ...l, quantity: gone, amount: full * (gone / qty) });
      continue;
    }
    const bill = priced(x);
    // Very old returned bills have no record of which goods came back: the whole bill did.
    if (saleStatus(x) === 'returned' && !bill.lines.some((l) => l.known)) continue;
    discounts += bill.discount;
    for (const { full, gone, qty, known: _k, ...l } of bill.lines) {
      const left = r6(qty - gone); const amount = qty > 0 ? full * (left / qty) : full; returns += full - amount;
      if (qty > 0 && left <= 0) continue;
      rows.push({ ...l, quantity: left, price: left > 0 ? amount / left : 0, amount });
    }
  }
  const s = all('settings')[0] || {};
  return { data: {
    rows, earlier, discounts: r2(discounts), returns: r2(returns),
    seller: { store_name: s.store_name || s.business_name || window.__storeName || '', store_address: s.store_address || '', tax_strn: s.tax_strn || '', tax_ntn: s.tax_ntn || '' },
  } };
}

/** Hands a file made here to the browser's downloads. */
export function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a');
  a.href = url; a.download = name.replace(/[\\/:*?"<>|]+/g, '-'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const reportActions = {
  getReport, getBalanceSheet, getStockValuation, getSalesTaxExport,
  /** Brings in anything new from the counter PC. */
  clearReportCache: async () => { await db().refresh?.(); },
  saveCsvFile: ({ name, csv }) => { download(`\uFEFF${csv}`, `${name}.csv`, 'text/csv;charset=utf-8'); },
};
