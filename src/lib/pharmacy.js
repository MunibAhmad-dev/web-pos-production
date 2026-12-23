// How medicine batches are read everywhere on the web: which one sells first, which have expired, and what a
// scanned pack is. Same rules as the counter app. Nothing here changes any records (desktop/pharmacy.js does).
import { parseGs1 } from '@/desktop/lib/gs1';
import { localStamp, parseDate } from '@/lib/customerAccount';

const n = (v) => Number(v) || 0;
export const SOON = 30; // days before expiry when the sales screen starts to warn
export const isMedicine = (p) => n(p?.is_pharmacy) === 1;

const utc = (key) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(key || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
/** Whole days until a medicine expires; it can still be sold on day 0. Null when there is no date. */
export function daysLeft(date) {
  const d = utc(date); return d == null ? null : Math.round((d - utc(localStamp())) / 86400000);
}
export const isExpired = (lot) => { const d = daysLeft(lot?.expiry_date); return d != null && d < 0; };
export const expiryDay = (date) => { const d = parseDate(String(date || '').slice(0, 10)); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
export const expiryWords = (days) => (days == null ? 'No expiry date' : days < 0 ? 'Expired' : days === 0 ? 'Expires today' : days === 1 ? 'Expires tomorrow' : `Expires in ${days.toLocaleString('en-PK')} days`);

/** Nearest expiry first, batches without a date last, then the one that came in first. */
export const byExpiry = (a, b) => (a.expiry_date ? 0 : 1) - (b.expiry_date ? 0 : 1) || String(a.expiry_date || '').localeCompare(String(b.expiry_date || ''))
  || (+(parseDate(a.date_created) || 0) || 0) - (+(parseDate(b.date_created) || 0) || 0) || n(a.id) - n(b.id);
/** Every product's batches, in the order they sell. */
export function groupLots(lots) {
  const m = new Map();
  for (const l of lots) { const k = String(l.product_id); const g = m.get(k); if (g) g.push(l); else m.set(k, [l]); }
  for (const g of m.values()) g.sort(byExpiry);
  return m;
}
export const inStock = (lots = []) => lots.filter((l) => n(l.stock) > 0);
export const sellable = (lots = []) => lots.filter((l) => n(l.stock) > 0 && !isExpired(l));

/** The one thing worth saying about a medicine's dates: all expired, some expired, or near its date. */
export function expiryState(p, lots = []) {
  if (!isMedicine(p)) return null;
  const have = inStock(lots);
  if (!have.length) { const d = daysLeft(p.expiry_date); return d == null || n(p.stock) <= 0 ? null : { days: d, state: d < 0 ? 'expired' : d <= SOON ? 'soon' : 'ok', someExpired: d < 0 }; }
  const good = have.filter((l) => !isExpired(l)); const price = n((good[0] || have[0]).sale_price) || n(p.price); const d = good.length ? daysLeft(good[0].expiry_date) : daysLeft(have[0].expiry_date);
  return { days: d, state: !good.length ? 'expired' : d != null && d <= SOON ? 'soon' : 'ok', someExpired: good.length < have.length, price }; // `price`: what the batch that sells next goes for
}

const clean = (v) => String(v || '').trim().toLowerCase();
/** The product code on a pack is written with or without its leading zeros. */
const gtinForms = (gtin) => { const g = clean(gtin); const short = g.replace(/^0+/, ''); return new Set([g, short, g.length === 14 ? g.slice(1) : ''].filter(Boolean)); };
/** What a scan is: a batch's own barcode, or the square code on a medicine pack. Null for anything else. */
export function readPack(code, products, lots) {
  const c = clean(code); if (!c) return null;
  const own = lots.filter((l) => clean(l.barcode) === c && n(l.stock) > 0).sort(byExpiry); const mine = own.find((l) => !isExpired(l)) || own[0];
  if (mine) { const product = products.find((p) => String(p.id) === String(mine.product_id)); if (product) return { product, lot: mine }; }
  const g = parseGs1(code); if (!g?.gtin) return null;
  const forms = gtinForms(g.gtin); const product = products.find((p) => forms.has(clean(p.barcode)) || forms.has(clean(p.barcode2)));
  const lot = product && g.batch ? lots.filter((l) => String(l.product_id) === String(product.id) && clean(l.batch_no) === clean(g.batch)).sort((a, b) => n(b.stock) - n(a.stock))[0] || null : null;
  return { product: product || null, lot, pack: g };
}
