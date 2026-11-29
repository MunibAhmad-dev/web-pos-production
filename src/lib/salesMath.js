// Sales maths shared by the Dashboard and Reports — the same rules as the desktop app:
// active bills (completed / paid / partial, not cancelled), revenue after returns, cost of what
// was actually kept (returned quantities taken off), recorded line cost (capped like the desktop).
import { isActiveSale } from '@/lib/ledger';

export const parseDate = (raw) => (raw ? new Date(String(raw).replace(' ', 'T')) : null);
export const dayKey = (d) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

/** Lookups built once per data change. */
export function buildSaleLookups(saleItems = [], saleReturns = [], saleReturnItems = []) {
  const itemsBySale = new Map();
  for (const it of saleItems) {
    const k = String(it.sale_id);
    if (!itemsBySale.has(k)) itemsBySale.set(k, []);
    itemsBySale.get(k).push(it);
  }
  const returnsBySale = new Map();
  for (const r of saleReturns) {
    const k = String(r.sale_id);
    returnsBySale.set(k, (returnsBySale.get(k) || 0) + (Number(r.total_returned) || 0));
  }
  const returnedQtyByItem = new Map();
  for (const ri of saleReturnItems) {
    const k = String(ri.sale_item_id ?? '');
    if (k) returnedQtyByItem.set(k, (returnedQtyByItem.get(k) || 0) + (Number(ri.quantity) || 0));
  }
  return { itemsBySale, returnsBySale, returnedQtyByItem };
}

/** Revenue, cost, profit and the per-day series for one window. */
export function computeWindow({ start, end, sales, itemsBySale, returnsBySale, returnedQtyByItem, expenses, byHour }) {
  let revenue = 0; let cogs = 0; let count = 0; let expenseTotal = 0;
  const buckets = new Map();
  const bucketOf = (d) => (byHour ? String(d.getHours()).padStart(2, '0') : dayKey(d));
  const bump = (key, field, v) => {
    const b = buckets.get(key) || { key, revenue: 0, cogs: 0, count: 0 };
    b[field] += v; buckets.set(key, b);
  };
  const productSales = new Map();
  const methods = new Map();

  for (const s of sales) {
    if (!isActiveSale(s)) continue;
    const d = parseDate(s.date_created);
    if (!d || isNaN(d) || d < start || d > end) continue;
    const sid = String(s.id);
    const ret = returnsBySale.get(sid) || 0;
    const net = (Number(s.total) || 0) - ret;
    const key = bucketOf(d);
    revenue += net; count++;
    bump(key, 'revenue', net);
    bump(key, 'count', 1);

    const m = String(s.payment_method || 'cash').trim().toLowerCase() || 'cash';
    const me = methods.get(m) || { method: m, total: 0, count: 0 };
    me.total += Number(s.total) || 0; me.count++; methods.set(m, me);

    for (const it of itemsBySale.get(sid) || []) {
      const qty = Math.max(0, (Number(it.quantity) || 0) - (returnedQtyByItem.get(String(it.id)) || 0));
      const pp = Number(it.purchase_price) > 0 ? Math.min(Number(it.purchase_price), 1_000_000) : 0;
      const lineCost = qty * pp;
      cogs += lineCost;
      bump(key, 'cogs', lineCost);
      // Best sellers: real products only (typed-in lines such as old balances aren't stock), like the desktop.
      if (qty > 0 && it.product_id != null && !Number(it.is_custom)) {
        const pk = String(it.product_id);
        const p = productSales.get(pk) || { name: it.product_name || 'Item', qty: 0, revenue: 0, profit: 0 };
        p.qty += qty; p.revenue += qty * (Number(it.price) || 0); p.profit += qty * ((Number(it.price) || 0) - pp); productSales.set(pk, p);
      }
    }
  }
  for (const e of expenses) {
    const d = parseDate(e.date_added ?? e.date_created ?? e.date);
    if (!d || isNaN(d) || d < start || d > end) continue;
    expenseTotal += Number(e.amount) || 0;
  }
  return {
    revenue, cogs, count, expenses: expenseTotal,
    gross: revenue - cogs, net: revenue - cogs - expenseTotal,
    buckets, productSales, methods,
  };
}


/** Active bills inside [start, end], newest first. */
export function salesInWindow(sales, start, end) {
  return sales.filter((s) => {
    if (!isActiveSale(s)) return false;
    const d = parseDate(s.date_created);
    return d && !isNaN(d) && (!start || d >= start) && (!end || d <= end);
  }).sort((a, b) => (parseDate(b.date_created) || 0) - (parseDate(a.date_created) || 0));
}
