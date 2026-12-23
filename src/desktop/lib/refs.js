import { api } from '../api';
import { useEffect, useState } from 'react';
import { formatInvoiceId, formatPurchaseRef } from './utils';

/**
 * Notes are stored as "Sale #1794939261039002" / "PO #123" (the database matches on that text),
 * but people should see the same invoice number as everywhere else: "INV-2026326-039002".
 * The number needs the bill's date, so dates are looked up once and cached here.
 */
const saleDates = new Map();
const poDates = new Map();
const listeners = new Set();
let pendingSales = new Set();
let pendingPos = new Set();
let timer = null;

const SALE_RE = /\b(Sale|sale|Bill|bill|Invoice|invoice)\s*#\s*(\d{2,})/g;
const PO_RE = /\b(PO|Purchase|purchase)\s*#\s*(\d{2,})/g;

function flush() {
  timer = null;
  const sales = [...pendingSales]; const purchases = [...pendingPos];
  pendingSales = new Set(); pendingPos = new Set();
  if (!sales.length && !purchases.length) return;
  if (!api?.getRefDates) return;
  api.getRefDates({ sales, purchases }).then((r) => {
    const s = r?.data?.sales || {}; const p = r?.data?.purchases || {};
    sales.forEach(id => saleDates.set(id, s[id] ?? null));
    purchases.forEach(id => poDates.set(id, p[id] ?? null));
    listeners.forEach(fn => fn());
  }).catch(() => {
    sales.forEach(id => saleDates.set(id, null));
    purchases.forEach(id => poDates.set(id, null));
  });
}

function want(text) {
  if (!text) return;
  for (const m of String(text).matchAll(SALE_RE)) if (!saleDates.has(m[2])) pendingSales.add(m[2]);
  for (const m of String(text).matchAll(PO_RE)) if (!poDates.has(m[2])) pendingPos.add(m[2]);
  if ((pendingSales.size || pendingPos.size) && !timer) timer = setTimeout(flush, 30);
}

const short = (id) => (id.length > 6 ? id.slice(-6) : id);

/** "Return for Sale #1794939261039002" → "Return for Sale INV-2026326-039002". */
export function prettyRefs(text) {
  if (!text) return '';
  want(text);
  return String(text)
    .replace(SALE_RE, (all, word, id) => {
      if (!saleDates.has(id)) return `${word} #${short(id)}`;
      const d = saleDates.get(id);
      return `${word} ${d ? formatInvoiceId(id, d) : `#${short(id)}`}`;
    })
    .replace(PO_RE, (all, word, id) => {
      if (!poDates.has(id)) return `${word} #${short(id)}`;
      const d = poDates.get(id);
      return `${word === 'PO' ? '' : word + ' '}${d ? formatPurchaseRef(id, d) : `PO #${short(id)}`}`;
    });
}

/** Re-render when bill dates for these texts arrive. */
export function useRefs(texts) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick(t => t + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  texts.forEach(want);
}

/** For a single id when the date is unknown to the caller (e.g. a notification). */
export async function invoiceRef(id) {
  const k = String(id);
  if (!saleDates.has(k)) {
    try { const r = await api?.getRefDates?.({ sales: [k] }); saleDates.set(k, r?.data?.sales?.[k] ?? null); } catch { saleDates.set(k, null); }
  }
  const d = saleDates.get(k);
  return d ? formatInvoiceId(k, d) : formatInvoiceId(k);
}

/** Rows already loaded on a page (e.g. a customer's bills) — no lookup needed for these. */
export function primeSaleDates(rows = []) {
  let added = false;
  for (const r of rows || []) if (r && r.id != null && r.date_created && !saleDates.get(String(r.id))) { saleDates.set(String(r.id), r.date_created); added = true; }
  if (added) listeners.forEach(fn => fn());
}
