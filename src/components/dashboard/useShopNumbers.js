import { useEffect, useMemo } from 'react';
import { isActiveSale, vendorBalances, khataBalances } from '@/lib/ledger';
import { customerBalances } from '@/lib/customerBalances';
import { computeWindow, buildSaleLookups, parseDate, dayKey, salesInWindow } from '@/lib/salesMath';
import { stockLevel, countStockLevels } from '@/lib/stockLevels';
import { useLowStockThreshold } from '@/hooks/useLowStockThreshold';
import { useDataStore } from '@/store/dataStore';
import { WINDOW_DAYS } from '@/store/idb';

/* ══════════════════════════════════════════════════════════════════════════
   Every number on the dashboard. Same definitions as the desktop app:
   - revenue = active sales in the period − returns on those sales
   - cost of goods = (qty sold − qty returned) × cost recorded on the sale line
     (no fallback to today's product cost, no cap at the selling price)
   - stock value: positive stock only; gram stock ÷ 1000; wholesale box stock ÷ carton qty
   - customer credit = invoice balance + open custom bills, per customer, when they owe
   ══════════════════════════════════════════════════════════════════════════ */

const DAY = 86_400_000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
/** The same date and time `n` months earlier; 31 March → 28 February, never 3 March. */
const monthsBack = (d, n) => {
  const last = new Date(d.getFullYear(), d.getMonth() - n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() - n, Math.min(d.getDate(), last), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
};
const dayCount = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY) + 1;

/**
 * The chosen period and the one it is compared with. Both cover the same stretch of time, up to
 * the same time of day, so a half-finished day is never measured against a full one.
 */
export function rangeFor(period, custom) {
  const now = new Date();
  const today = startOfDay(now);
  if (period === 'month') {
    return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now, prevStart: new Date(now.getFullYear(), now.getMonth() - 1, 1), prevEnd: monthsBack(now, 1), unit: 'day',
      title: 'This month', phrase: 'this month', versus: 'the same days last month' };
  }
  if (period === 'year') {
    return { start: new Date(now.getFullYear(), 0, 1), end: now, prevStart: new Date(now.getFullYear() - 1, 0, 1), prevEnd: monthsBack(now, 12), unit: 'month',
      title: 'This year', phrase: 'this year', versus: 'the same time last year' };
  }
  if (period === 'custom' && custom?.from && custom?.to) {
    const [a, b] = [custom.from, custom.to].sort();
    const start = new Date(`${a}T00:00:00`);
    const endOfDay = new Date(new Date(`${b}T00:00:00`).getTime() + DAY - 1);
    const end = endOfDay > now ? now : endOfDay;
    const n = Math.max(1, dayCount(start, end));
    const short = (d) => d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
    const title = n === 1 ? short(start) : `${short(start)} to ${short(end)}`;
    return { start, end, prevStart: addDays(start, -n), prevEnd: addDays(end, -n), unit: n > 92 ? 'month' : n === 1 ? 'hour' : 'day',
      title, phrase: n === 1 ? `on ${title}` : `from ${title}`, versus: n === 1 ? 'the day before' : `the ${n} days before` };
  }
  if (period === 'today') {
    return { start: today, end: now, prevStart: addDays(today, -1), prevEnd: addDays(now, -1), unit: 'hour',
      title: 'Today', phrase: 'today', versus: 'yesterday by this time' };
  }
  return { start: addDays(today, -6), end: now, prevStart: addDays(today, -13), prevEnd: addDays(now, -7), unit: 'day',
    title: 'Last 7 days', phrase: 'in the last 7 days', versus: 'the 7 days before' };
}

/** Percentage change, or null when there is nothing to compare with. */
export const change = (now, before) => (Math.abs(Number(before) || 0) < 1 ? null : ((now - before) / Math.abs(before)) * 100);

const hourKeys = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => String(from + i).padStart(2, '0'));
const dayKeys = (a, b) => Array.from({ length: Math.max(0, dayCount(a, b)) }, (_, i) => dayKey(addDays(startOfDay(a), i)));
const monthKeys = (a, b) => {
  const out = [];
  for (let d = new Date(a.getFullYear(), a.getMonth(), 1); d <= b; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(dayKey(d).slice(0, 7));
  return out;
};
const revenueByMonth = (buckets) => {
  const out = new Map();
  for (const [k, b] of buckets) out.set(k.slice(0, 7), (out.get(k.slice(0, 7)) || 0) + b.revenue);
  return out;
};

export function useShopNumbers(period, custom) {
  const { list, ensureFullHistory, historyLoaded } = useDataStore();
  const threshold = useLowStockThreshold();

  const sales = list('sale');
  const saleItems = list('sale_item');
  const saleReturns = list('sale_return');
  const saleReturnItems = list('sale_return_item');
  const expenses = list('expense');
  const products = list('product');
  const customers = list('customer');
  const vendors = list('vendor');
  const purchases = list('purchase');
  const vendorPayments = list('vendor_payment');
  const purchaseReturns = list('purchase_return');
  const accounts = list('account');
  const accountTxns = list('account_txn');
  const khatas = list('customer_khata');
  const khataPayments = list('customer_khata_payment');
  const vendorKhatas = list('vendor_khata');
  const vendorKhataPayments = list('vendor_khata_payment');
  const customerPayments = list('customer_payment');

  // `sales` is in the list so the period's end moves forward as new bills arrive.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const range = useMemo(() => rangeFor(period, custom), [period, custom, sales]);

  // Only the last WINDOW_DAYS are kept in memory at first; a longer period needs the older bills too.
  const inMemory = (d) => historyLoaded || d >= new Date(Date.now() - WINDOW_DAYS * DAY);
  const ready = inMemory(range.start);
  const hasBefore = inMemory(range.prevStart);
  useEffect(() => { if (!hasBefore) ensureFullHistory?.(); }, [hasBefore, ensureFullHistory]);

  // A shop that opened part-way through the earlier period has nothing fair to be compared with.
  const firstSale = useMemo(() => {
    let first = Infinity;
    for (const s of sales) { const d = isActiveSale(s) ? +parseDate(s.date_created) : NaN; if (d < first) first = d; }
    return first;
  }, [sales]);
  const canCompare = hasBefore && firstSale <= +range.prevStart + (range.prevEnd - range.prevStart) * 0.1;

  const lookups = useMemo(() => buildSaleLookups(saleItems, saleReturns, saleReturnItems), [saleItems, saleReturns, saleReturnItems]);
  const { cur, prev, today, yesterday } = useMemo(() => {
    const run = (start, end, byHour) => computeWindow({ start, end, sales, expenses, byHour, ...lookups });
    const t = rangeFor('today');
    const byHour = range.unit === 'hour';
    return {
      cur: run(range.start, range.end, byHour), prev: run(range.prevStart, range.prevEnd, byHour),
      today: run(t.start, t.end, true), yesterday: run(t.prevStart, t.prevEnd, true),
    };
  }, [range, sales, expenses, lookups]);

  // Sales through the period, each point beside the matching one from the period before.
  const series = useMemo(() => {
    let keys; let before; let now = cur.buckets; let then = prev.buckets;
    const value = (b) => (typeof b === 'number' ? b : b?.revenue || 0);
    if (range.unit === 'hour') {
      const seen = [...now.keys(), ...then.keys()].map(Number);
      const last = Math.max(range.end.getHours(), ...seen);
      keys = hourKeys(Math.min(9, last, ...seen), last); before = keys;
    } else if (range.unit === 'month') {
      keys = monthKeys(range.start, range.end); before = monthKeys(range.prevStart, range.prevEnd);
      now = revenueByMonth(now); then = revenueByMonth(then);
    } else {
      keys = dayKeys(range.start, range.end); before = dayKeys(range.prevStart, range.prevEnd);
    }
    return keys.map((k, i) => ({ key: k, beforeKey: before[i] ?? null, revenue: Math.round(value(now.get(k))), before: before[i] ? Math.round(value(then.get(before[i]))) : null }));
  }, [cur, prev, range]);

  // Cash collected = money received: customer payments + walk-in bills (paid at the till, no payment
  // row) + custom-bill payments. Purchases = purchase bills that weren't cancelled.
  const flow = useMemo(() => {
    const between = (raw, a, b) => { const d = parseDate(raw); return !!d && !isNaN(d) && d >= a && d <= b; };
    const calc = (a, b) => {
      let collected = 0; let bought = 0; let bills = 0; let discounts = 0;
      for (const p of customerPayments) if (between(p.date_added ?? p.date_created, a, b)) collected += Number(p.amount) || 0;
      for (const k of khataPayments) if (k.customer_payment_id == null && between(k.date_created, a, b)) collected += Number(k.amount) || 0;
      for (const x of sales) {
        if (!isActiveSale(x) || !between(x.date_created, a, b)) continue;
        if (x.customer_id == null) collected += Number(x.total) || 0;
        discounts += Number(x.discount) || 0;
      }
      for (const p of purchases) if (String(p.status || '').toLowerCase() !== 'cancelled' && between(p.date_created, a, b)) { bought += Number(p.total) || 0; bills++; }
      return { collected, bought, bills, discounts };
    };
    return { cur: calc(range.start, range.end), prev: calc(range.prevStart, range.prevEnd) };
  }, [customerPayments, khataPayments, purchases, sales, range]);

  // Net profit for each of the last 30 days, and the stock that didn't move in that time.
  const last30 = useMemo(() => {
    const end = new Date(); const start = addDays(startOfDay(end), -29);
    const w = computeWindow({ start, end, sales, expenses, byHour: false, ...lookups });
    const spent = new Map();
    for (const e of expenses) {
      const d = parseDate(e.date_added ?? e.date_created ?? e.date);
      if (d && !isNaN(d) && d >= start && d <= end) spent.set(dayKey(d), (spent.get(dayKey(d)) || 0) + (Number(e.amount) || 0));
    }
    const days = dayKeys(start, end).map((key) => {
      const b = w.buckets.get(key) || { revenue: 0, cogs: 0 }; const cost = spent.get(key) || 0;
      return { key, revenue: Math.round(b.revenue), gross: Math.round(b.revenue - b.cogs), expenses: Math.round(cost), net: Math.round(b.revenue - b.cogs - cost) };
    });
    const unsold = products
      .filter((p) => (Number(p.stock) || 0) > 0 && !w.productSales.has(String(p.id)))
      .sort((a, b) => (Number(b.stock) || 0) * (Number(b.purchase_price) || 0) - (Number(a.stock) || 0) * (Number(a.purchase_price) || 0));
    return { days, unsold, hasSales: w.count > 0 };
  }, [sales, expenses, products, lookups]);

  // The usual week: average sales for each weekday and hour over the last four full weeks.
  const week = useMemo(() => {
    const end = startOfDay(new Date()); const start = addDays(end, -28);
    const sums = new Map(); let first = null; let from = 9; let to = 20;
    for (const s of sales) {
      if (!isActiveSale(s)) continue;
      const d = parseDate(s.date_created);
      if (!d || isNaN(d) || d < start || d >= end) continue;
      if (!first || d < first) first = d;
      const h = d.getHours(); from = Math.min(from, h); to = Math.max(to, h);
      const k = `${(d.getDay() + 6) % 7}:${h}`;
      sums.set(k, (sums.get(k) || 0) + (Number(s.total) || 0) - (lookups.returnsBySale.get(String(s.id)) || 0));
    }
    const seen = Array(7).fill(0); // how many of each weekday the shop has been selling for
    if (first) for (let d = startOfDay(first); d < end; d = addDays(d, 1)) seen[(d.getDay() + 6) % 7]++;
    const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const values = []; let peak = -1;
    for (let day = 0; day < 7; day++) for (const h of hours) {
      const v = Math.max(0, (sums.get(`${day}:${h}`) || 0) / (seen[day] || 1));
      if (v > 0 && (peak < 0 || v > values[peak])) peak = values.length;
      values.push(v);
    }
    return { hours, values, peak };
  }, [sales, lookups]);

  const items = useMemo(() => [...cur.productSales.entries()].map(([id, p]) => ({ id, ...p })), [cur]);
  const methods = useMemo(() => {
    const rows = [...cur.methods.values()].sort((a, b) => b.total - a.total);
    const total = rows.reduce((s, r) => s + r.total, 0) || 1;
    return rows.map((r) => ({ ...r, share: r.total / total }));
  }, [cur]);

  const stock = useMemo(() => {
    let cost = 0; let retail = 0; let held = 0; const attention = [];
    for (const p of products) {
      const s = Number(p.stock) || 0;
      if (stockLevel(p, threshold) !== 'ok') attention.push(p);
      if (s <= 0) continue;
      held += 1;
      const units = p.unit_type === 'gram' ? s / 1000 : (Number(p.carton_qty) > 0 ? s / Number(p.carton_qty) : s);
      cost += Math.min(units * Math.min(Number(p.purchase_price) || 0, 50_000_000), 50_000_000);
      retail += Math.min(units * (Number(p.price) || 0), 50_000_000);
    }
    attention.sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0));
    const levels = countStockLevels(products, threshold);
    return { cost, retail, held, attention, total: products.length, ok: Math.max(0, products.length - levels.low - levels.out), ...levels };
  }, [products, threshold]);

  // The same sum as the Customers and Loans pages, worked out from the bills: a saved balance can be out of date.
  const receivables = useMemo(() => {
    const rows = customerBalances({ customers, sales, payments: customerPayments, returns: saleReturns, khatas, khataPayments, accountTxns, historyLoaded })
      .filter((c) => c.balance > 0.5)
      .sort((a, b) => b.balance - a.balance);
    return { total: rows.reduce((s, c) => s + c.balance, 0), rows };
  }, [customers, khatas, khataPayments, sales, customerPayments, saleReturns, accountTxns, historyLoaded]);

  const payables = useMemo(() => {
    // Same as the desktop: purchase debt + open vendor custom bills (khata).
    const vb = vendorBalances({ purchases, vendorPayments, purchaseReturns });
    const kb = khataBalances(vendorKhatas, vendorKhataPayments, 'vendor_id');
    const rows = vendors
      .map((v) => ({ ...v, balance: (vb.get(String(v.id)) || 0) + (kb.get(String(v.id)) || 0) }))
      .filter((v) => v.balance > 0.5)
      .sort((a, b) => b.balance - a.balance);
    return { total: rows.reduce((s, v) => s + v.balance, 0), rows };
  }, [vendors, purchases, vendorPayments, purchaseReturns, vendorKhatas, vendorKhataPayments]);

  const funds = useMemo(() => {
    const delta = new Map();
    for (const t of accountTxns) {
      const k = String(t.account_id);
      delta.set(k, (delta.get(k) || 0) + (t.type === 'in' ? 1 : -1) * (Number(t.amount) || 0));
    }
    const rows = accounts
      .map((a) => ({ ...a, balance: (Number(a.opening_balance) || 0) + (delta.get(String(a.id)) || 0) }))
      .sort((a, b) => b.balance - a.balance);
    return { rows, total: rows.reduce((s, a) => s + a.balance, 0) };
  }, [accounts, accountTxns]);

  const recentSales = useMemo(() => {
    const names = new Map(customers.map((c) => [String(c.id), c.name]));
    return salesInWindow(sales).slice(0, 8)
      .map((s) => ({ ...s, customer: s.customer_id ? names.get(String(s.customer_id)) || 'Customer' : 'Walk-in customer' }));
  }, [sales, customers]);

  return { range, ready, canCompare, cur, prev, today, yesterday, series, flow, last30, week, items, methods, stock, receivables, payables, funds, recentSales, threshold };
}
