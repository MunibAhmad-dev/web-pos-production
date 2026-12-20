import { stockLevel } from '@/lib/stockLevels';

/* ══════════════════════════════════════════════════════════════════════════
   One set of rules for a product's stock, price and worth, used by everything on
   the Products page. Same units as the desktop app and the Dashboard:
   - weighed items:   stock in grams,  price & cost per kg
   - sold by carton:  stock in boxes,  price & cost per carton
   - everything else: stock and price per piece
   ══════════════════════════════════════════════════════════════════════════ */

export const pnum = (v) => Number(v) || 0;
const fmt = (n, d = 3) => n.toLocaleString('en-PK', { maximumFractionDigits: d });

export function sellMode(p) {
  const t = String(p?.unit_type || '').toLowerCase();
  if (t === 'gram') return 'gram';
  if (pnum(p?.carton_qty) > 0) return 'carton';
  return t === 'kg' ? 'kg' : 'unit';
}

/** "1.5 kg", "3 ctn 4 box", "12", always without a sign. */
export function amountText(p, amount) {
  const n = Math.abs(pnum(amount)); const mode = sellMode(p);
  if (mode === 'gram') return `${fmt(n / 1000)} kg`;
  if (mode === 'kg') return `${fmt(n)} kg`;
  if (mode === 'carton') {
    const per = pnum(p.carton_qty); const ctn = Math.floor(n / per + 1e-9); const box = Math.round((n - ctn * per) * 1000) / 1000;
    return [ctn ? `${fmt(ctn)} ctn` : '', box ? `${fmt(box)} ${p.box_name || 'box'}` : ''].filter(Boolean).join(' ') || '0 ctn';
  }
  const unit = p?.unit && !['pcs', 'pc', 'piece', 'pieces'].includes(String(p.unit).toLowerCase()) ? ` ${p.unit}` : '';
  return fmt(n) + unit;
}
export const perUnit = (p) => ({ gram: 'per kg', kg: 'per kg', carton: 'per carton', unit: '' })[sellMode(p)];

/** Stock in words, with the shop's own low-stock level. */
export function stockState(p, threshold) {
  const s = pnum(p.stock);
  if (s < 0) return { state: 'oversold', text: `${amountText(p, s)} oversold` };
  const level = stockLevel(p, threshold);
  if (level === 'out') return { state: 'out', text: 'Out of stock' };
  return { state: level, text: `${amountText(p, s)}${level === 'low' ? ' left' : ''}` };
}

/** An amount of stock in the units the price applies to (kg, cartons or pieces). */
const priceUnits = (p, n) => { const mode = sellMode(p); return mode === 'gram' ? n / 1000 : mode === 'carton' ? n / pnum(p.carton_qty) : n; };
/** What an amount of this product cost you. */
export const costOf = (p, n) => priceUnits(p, Math.abs(pnum(n))) * pnum(p.purchase_price);
/** Units the price applies to, for what is really on the shelf. */
const sellUnits = (p) => priceUnits(p, Math.max(0, pnum(p.stock)));
export const stockCost = (p) => Math.min(sellUnits(p) * Math.min(pnum(p.purchase_price), 50_000_000), 50_000_000);
export const stockRetail = (p) => Math.min(sellUnits(p) * pnum(p.price), 50_000_000);

/** What one sale unit earns, or null when the cost isn't known. */
export function earns(p) {
  const price = pnum(p.price); const cost = pnum(p.purchase_price);
  if (price <= 0 || cost <= 0) return null;
  return { each: price - cost, pct: ((price - cost) / price) * 100 };
}

export const groupBatches = (batches) => {
  const m = new Map();
  for (const b of batches) { const k = String(b.product_id); if (!m.has(k)) m.set(k, []); m.get(k).push(b); }
  return m;
};
/**
 * Same "Cost problems" rule as the desktop Products filter: no cost, cost at/above the selling
 * price, or stock on hand bought at/above the selling price (sales use that batch cost first).
 * Batch costs are per base unit, so batches are only checked for plain piece products.
 */
export function costProblem(p, batchesByProduct) {
  const price = pnum(p.price); const cost = pnum(p.purchase_price);
  if (cost <= 0) return 'No cost price';
  if (price > 0 && cost >= price) return cost > price ? 'Costs more than it sells for' : 'Sells for exactly what it costs';
  if (sellMode(p) === 'unit' && price > 0 && (batchesByProduct.get(String(p.id)) || []).some((b) => pnum(b.quantity_remaining) > 0 && pnum(b.purchase_price) >= price)) {
    return 'Some stock was bought above the selling price';
  }
  return null;
}

export const STOCK_FILTERS = [['all', 'All products'], ['ok', 'In stock'], ['low', 'Running low'], ['out', 'Out of stock'], ['oversold', 'Oversold'], ['cost', 'Cost problems']];
export const SORTS = [['name', 'Name, A to Z'], ['stockLow', 'Least stock first'], ['value', 'Most money in stock'], ['priceHigh', 'Highest price'], ['margin', 'Best margin'], ['newest', 'Newest first']];

const pctOf = (p) => earns(p)?.pct ?? -Infinity;
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
const stamp = (p) => String(p.created_at || '');
export const SORTERS = {
  name: byName,
  stockLow: (a, b) => pnum(a.stock) - pnum(b.stock) || byName(a, b),
  value: (a, b) => stockCost(b) - stockCost(a) || byName(a, b),
  priceHigh: (a, b) => pnum(b.price) - pnum(a.price) || byName(a, b),
  margin: (a, b) => (pctOf(b) === pctOf(a) ? byName(a, b) : pctOf(b) - pctOf(a)),
  newest: (a, b) => stamp(b).localeCompare(stamp(a)) || pnum(b.id) - pnum(a.id),
};
