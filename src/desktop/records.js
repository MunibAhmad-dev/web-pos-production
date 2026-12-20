// The shop's synced records, read the way the desktop's database queries read them.
// Ids are numbers here, as on the desktop, and lookups are grouped once per change so long lists stay quick.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useDataStore } from '@/store/dataStore';
import { isCancelled, vendorBalances } from '@/lib/ledger';
import { localStamp, parseDate } from '@/lib/customerAccount';
import { buildVendorAccount } from '@/lib/vendorAccount';

let store = null;
export const db = () => store;

/** Connects the desktop screens to the store. Call it in the page that shows them. */
export function useDesktopApi() {
  const s = useDataStore(); const { ensureFullHistory } = s;
  useLayoutEffect(() => { store = s; });
  useEffect(() => { ensureFullHistory?.(); }, [ensureFullHistory]);
}

/** Runs `load` again when records of these kinds change here or arrive from another device. */
export function useReloadOn(types, load) {
  const { list } = useDataStore(); const key = types.map((t) => list(t)); const first = useRef(true); const run = useRef(load);
  useEffect(() => { run.current = load; });
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const t = setTimeout(() => run.current(), 400);
    return () => clearTimeout(t);
  }, key); // eslint-disable-line react-hooks/exhaustive-deps
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for the records; old bills load after the first screen, and the stock rules need them. */
export async function ready() {
  for (let i = 0; i < 200 && !store?.bootstrapped; i += 1) await pause(50);
  if (!store) throw new Error('The shop’s records are still loading. Try again in a moment.');
  if (!store.historyLoaded) { await store.ensureFullHistory?.(); for (let i = 0; i < 40 && !store.historyLoaded; i += 1) await pause(25); }
}
/** Saves the changes, then waits until the screens can read them back. */
export async function write(events) {
  const before = store; await store.pushBatch(events);
  for (let i = 0; i < 40 && store === before; i += 1) await pause(15);
  await pause(15);
}
export const ev = (entityType, operation, payload) => ({ entityType, operation, payload });

// ── Small helpers ────────────────────────────────────────────────────────────
export const num = (v) => Number(v) || 0;
export const r2 = (v) => Math.round(v * 100) / 100;
export const r6 = (v) => Math.round(v * 1e6) / 1e6;
export const at = (raw) => parseDate(raw)?.getTime() || 0;
export const newest = (a, b) => at(b.date_created) - at(a.date_created) || num(b.id) - num(a.id);
export const day = (raw) => localStamp(parseDate(raw) || new Date(0)).slice(0, 10);
export const daysAgo = (n) => localStamp(new Date(Date.now() - n * 86400000)).slice(0, 10);

const clean = new WeakMap();
/** A record with number ids. The stored one is left alone. */
export function row(r) {
  if (!clean.has(r)) {
    const o = { ...r };
    for (const k in o) if ((k === 'id' || k.endsWith('_id')) && typeof o[k] === 'string' && /^\d+$/.test(o[k])) o[k] = Number(o[k]);
    clean.set(r, o);
  }
  return clean.get(r);
}
const tables = new WeakMap();
export function all(type) {
  const src = store.list(type);
  if (!tables.has(src)) tables.set(src, src.map(row));
  return tables.get(src);
}
const groups = new WeakMap();
/** The records of a kind whose `key` is `id`. */
export function by(type, key, id) {
  const rows = all(type);
  if (!groups.has(rows)) groups.set(rows, {});
  const g = groups.get(rows);
  if (!g[key]) {
    g[key] = new Map();
    for (const r of rows) { const k = String(r[key] ?? ''); const l = g[key].get(k); if (l) l.push(r); else g[key].set(k, [r]); }
  }
  return g[key].get(String(id ?? '')) || [];
}
export const one = (type, id) => by(type, 'id', id)[0] || null;
/** The record exactly as stored, for sending back changed. */
export const raw = (type, id) => store.get(type, String(id));
export const sum = (rows, pick) => rows.reduce((s, r) => s + num(pick(r)), 0);

// ── Purchases ────────────────────────────────────────────────────────────────
// Purchases made on an older web version kept their total in grand_total only.
export const billTotal = (p) => num(p.total ?? p.grand_total);
export const returned = (r) => num(r.total_returned ?? r.total);
export const returnsOf = (purchaseId) => by('purchase_return', 'purchase_id', purchaseId);
/** Units already sent back from a purchase, per product. */
export function sentBack(purchaseId) {
  const m = new Map();
  for (const r of returnsOf(purchaseId)) for (const i of by('purchase_return_item', 'return_id', r.id)) m.set(i.product_id, (m.get(i.product_id) || 0) + num(i.quantity));
  return m;
}

/** The lines of a purchase are its stock batches. Older web purchases only have plain lines (`plain`). */
export function linesOf(p) {
  const batches = by('inventory_batch', 'purchase_id', p.id);
  if (batches.length) return batches;
  let plain = by('purchase_item', 'purchase_id', p.id);
  if (!plain.length) { try { const e = typeof p.items === 'string' ? JSON.parse(p.items) : p.items; if (Array.isArray(e)) plain = e.map(row); } catch { /* no lines */ } }
  if (!plain.length) return plain;
  const back = sentBack(p.id);
  return plain.map((l, i) => {
    const quantity = num(l.quantity_added ?? l.quantity); const gone = Math.min(quantity, back.get(l.product_id) || 0); back.set(l.product_id, (back.get(l.product_id) || 0) - gone);
    return { ...l, id: l.id ?? `${p.id}-${i}`, purchase_id: p.id, quantity_added: quantity, quantity_remaining: quantity - gone, purchase_price: num(l.purchase_price ?? l.unit_cost ?? l.cost_price), plain: true };
  });
}
export const named = (l) => ({ ...l, product_name: one('product', l.product_id)?.name || l.product_name || 'Item' });

// ── What is owed ─────────────────────────────────────────────────────────────
const splits = new Map();
/** Each purchase and custom bill of a vendor with what is still owed, money paid ahead counted (desktop computeCreditSplit). */
export function accountOf(vendor) {
  const key = [all('purchase'), all('vendor_payment'), all('purchase_return'), all('vendor_khata'), all('vendor_khata_payment')];
  const had = splits.get(vendor.id);
  if (had && had.key.every((k, i) => k === key[i])) return had.account;
  const mine = by('purchase', 'vendor_id', vendor.id); const bills = by('vendor_khata', 'vendor_id', vendor.id);
  const account = buildVendorAccount({
    vendor, purchases: mine.map((p) => ({ ...p, total: billTotal(p), grand_total: billTotal(p), items: null })),
    payments: by('vendor_payment', 'vendor_id', vendor.id), returns: mine.flatMap((p) => returnsOf(p.id)),
    khatas: bills, khataPayments: bills.flatMap((k) => by('vendor_khata_payment', 'khata_id', k.id)),
  });
  splits.set(vendor.id, { key, account });
  return account;
}
/** Purchase balance per vendor: the desktop's get-vendors formula. */
export function balances() {
  const bal = vendorBalances({ purchases: all('purchase').map((p) => ({ ...p, grand_total: billTotal(p) })), vendorPayments: all('vendor_payment'), purchaseReturns: all('purchase_return') });
  return (id) => r2(bal.get(String(id)) || 0);
}
export const isOpen = (k) => String(k.status || '').toLowerCase() !== 'closed';
export const paidOn = (k) => sum(by('vendor_khata_payment', 'khata_id', k.id), (p) => p.amount);
export const khataOwed = (vendorId) => by('vendor_khata', 'vendor_id', vendorId).filter(isOpen).reduce((s, k) => s + Math.max(0, num(k.total_amount) - paidOn(k)), 0);
/**
 * Goods sent back on a purchase that was already paid: the vendor hands that money back in cash, so it
 * no longer counts as paid. Gives the cash that came with each return (return id → amount).
 */
export function cashBacks(p) {
  const out = new Map(); if (isCancelled(p)) return out;
  const returns = returnsOf(p.id); if (!returns.length) return out;
  const over = sum(by('vendor_payment', 'purchase_id', p.id), (x) => x.amount) - billTotal(p); let back = 0; let given = Math.max(0, over);
  for (const r of [...returns].sort((a, b) => newest(b, a))) { back += returned(r); const now = Math.max(0, over + back); if (now - given > 0.005) out.set(r.id, r2(now - given)); given = now; }
  return out;
}
export const cashBack = (p) => [...cashBacks(p).values()].reduce((s, v) => s + v, 0);
/** Everything owed to a vendor now: purchases − payments − returns + open custom bills. */
export function netOwed(id) {
  const live = by('purchase', 'vendor_id', id).filter((p) => !isCancelled(p));
  return live.reduce((s, p) => s + billTotal(p) - sum(returnsOf(p.id), returned) + cashBack(p), 0) - sum(by('vendor_payment', 'vendor_id', id), (p) => p.amount) + khataOwed(id);
}
/** A payment spread over several purchases is shown as the one payment that was made. */
export function collapse(rows) {
  const out = []; const seen = new Map();
  for (const r of rows) {
    if (!r.payment_group) { out.push(r); continue; }
    const g = seen.get(r.payment_group);
    if (g) { g.amount = r2(num(g.amount) + num(r.amount)); g.split_count += 1; continue; }
    const c = { ...r, purchase_id: null, split_count: 1 }; seen.set(r.payment_group, c); out.push(c);
  }
  return out;
}

/** Custom bills as the desktop lists them, with the part covered by loose payments. */
export function khataRows(vendor) {
  const split = new Map(accountOf(vendor).customBills.map((k) => [String(k.id), k]));
  return by('vendor_khata', 'vendor_id', vendor.id).map((k) => {
    const paid = paidOn(k); const credit = isOpen(k) ? num(split.get(String(k.id))?.credit) : 0; const linked = k.purchase_id ? one('purchase', k.purchase_id) : null;
    return {
      ...k, total_amount: num(k.total_amount), date_created: k.date_created || k.created_at, paid_on_bill: paid, credit_applied: credit, amount_paid: paid + credit, balance_due: num(k.total_amount) - paid - credit,
      linked_bill_no: linked?.bill_no ?? null, linked_purchase_date: linked?.date_created ?? null, linked_purchase_total: linked ? billTotal(linked) : null,
    };
  }).sort(newest);
}

const LOGGED = {
  'vendor_payment.delete': ['PAYMENT_DELETED', 'DELETED'], 'vendor_payment.edit': ['PAYMENT_EDITED', 'EDITED'],
  'purchase.cancel': ['PURCHASE_CANCELLED', 'CANCELLED'], 'purchase.edit': ['PURCHASE_EDITED', 'COMPLETED'],
};
/** The vendor's story: the records themselves, plus deletions and edits from the activity log. */
function historyOf(vendor, mine) {
  const ids = new Set(mine.map((p) => String(p.id))); const out = [];
  const add = (id, type, amount, relatedId, relatedType, notes, date, status = 'COMPLETED') => out.push({ id, type, amount: num(amount), relatedId, relatedType, notes: notes || '', status, date });
  for (const p of mine) {
    add(`p${p.id}`, 'PURCHASE_CREATED', billTotal(p), p.id, 'purchase', `New purchase — ${linesOf(p).length} item(s)`, p.date_created);
    for (const r of returnsOf(p.id)) add(`r${r.id}`, 'PURCHASE_RETURN', returned(r), r.id, 'purchase_return', r.reason || `Return for purchase #${p.id}`, r.date_created);
  }
  for (const p of collapse(by('vendor_payment', 'vendor_id', vendor.id))) add(`v${p.id}`, 'PAYMENT_ADDED', p.amount, p.id, 'vendor_payment', p.notes || (p.purchase_id ? `Payment for purchase #${p.purchase_id}` : 'Manual payment recorded'), p.date_created);
  for (const a of all('activity_log')) {
    const kind = LOGGED[a.action]; if (!kind) continue;
    const entity = String(a.entity_id ?? ''); const onPurchase = a.entity_type === 'purchase';
    if (onPurchase ? !ids.has(entity) : entity !== String(vendor.id)) continue;
    add(`a${a.id}`, kind[0], a.amount, onPurchase ? num(entity) : a.id, onPurchase ? 'purchase' : 'vendor_payment', `${a.summary || ''}${a.user_name ? ` — ${a.user_name}` : ''}`, a.at, kind[1]);
  }
  return out.sort((a, b) => at(b.date) - at(a.date));
}

/** Everything the vendor window shows (desktop get-vendor-details). */
export function vendorDetails(id) {
  const vendor = one('vendor', id); if (!vendor) throw new Error('Vendor not found');
  const mine = [...by('purchase', 'vendor_id', id)].sort(newest); const payments = [...by('vendor_payment', 'vendor_id', id)].sort(newest);
  const left = new Map(accountOf(vendor).bills.map((b) => [String(b.id), b.remaining]));
  const purchases = mine.map((p) => {
    const linkedPayments = payments.filter((x) => x.purchase_id === p.id); const linkedReturns = returnsOf(p.id); const total = billTotal(p); const cancelled = isCancelled(p);
    const paid = sum(linkedPayments, (x) => x.amount); const back = sum(linkedReturns, returned);
    const before = total - paid - back; const remaining = cancelled ? 0 : num(left.get(String(p.id)));
    return { ...p, total, amountPaid: paid + (!cancelled && before - remaining > 0.005 ? before - remaining : 0), amountReturned: back, remaining, linkedPayments, linkedReturns, items: linesOf(p).map(named) };
  });
  const live = purchases.filter((p) => !isCancelled(p));
  return {
    vendor, purchases, payments: collapse(payments),
    returns: mine.flatMap((p) => { const cash = cashBacks(p); return returnsOf(p.id).map((r) => ({ ...r, total_returned: returned(r), purchase_date: p.date_created, cash_back: cash.get(r.id) || 0 })); }).sort(newest),
    history: historyOf(vendor, mine), totalPurchased: sum(live, (p) => p.total), totalPaid: sum(payments, (p) => p.amount) - sum(mine, cashBack),
    totalReturned: sum(live, (p) => p.amountReturned), balance: balances()(id),
  };
}
