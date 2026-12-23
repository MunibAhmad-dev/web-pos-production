import { stockLevel } from '@/lib/stockLevels';

/* ══════════════════════════════════════════════════════════════════════════
   Sale lines follow the desktop app's conventions so both apps agree:
   - unit items:      qty in pieces,       price & cost per piece
   - weighed (gram):  qty in grams,        price & cost per gram   (product price/cost are per kg)
   - weighed (kg):    qty in kg (decimal), price & cost per kg
   - wholesale:       qty in boxes,        price & cost per box    (product price/cost are per carton)
   ══════════════════════════════════════════════════════════════════════════ */

export const rs = (n) => 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
/** Keeps paisa when there are any. */
export const rs2 = (n) => {
  const v = Number(n) || 0;
  return 'Rs ' + (Math.abs(v - Math.round(v)) > 0.004 ? v.toLocaleString('en-PK', { maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('en-PK'));
};

const TILE_TONES = [
  'bg-sky-500/12 text-sky-700 dark:text-sky-300', 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:text-rose-300', 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
];
export const toneOf = (s = '') => TILE_TONES[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % TILE_TONES.length];
export const initials = (s = '') => String(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
/** "Colgate 150g" → "CO", not "C1": sizes say nothing at a glance. */
export const productInitials = (s = '') => {
  const words = String(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || s).slice(0, 2)).toUpperCase() || '?';
};
export const pluralWord = (word, n) => (Number(n) === 1 ? word : /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`);

export function lineMode(p, wholesaleOn) {
  if (wholesaleOn && Number(p.carton_qty) > 0) return 'wholesale';
  if (p.unit_type === 'gram') return 'gram';
  if (p.unit_type === 'kg') return 'kg';
  return 'unit';
}

export function makeLine(p, wholesaleOn) {
  const mode = lineMode(p, wholesaleOn);
  const price = Number(p.price) || 0;
  const cost = Number(p.purchase_price) || 0;
  const base = { key: String(p.id), productId: p.id, name: p.name, mode, stock: Number(p.stock) || 0, unit: p.unit || 'pcs' };
  if (mode === 'wholesale') {
    const cq = Number(p.carton_qty);
    return { ...base, cartonQty: cq, cartons: 1, boxes: 0, qty: cq, unitPrice: price / cq, unitCost: cost / cq,
      boxName: p.box_name || 'box', pieceName: p.piece_name || 'piece', pcsPerBox: Number(p.box_qty) || 0 };
  }
  if (mode === 'gram') return { ...base, qty: 1000, unitPrice: price / 1000, unitCost: cost / 1000 };
  return { ...base, qty: 1, unitPrice: price, unitCost: cost };
}

/** A medicine sold from one of its batches: that batch's price, cost and stock. */
export function makeLotLine(p, lot, wholesaleOn) {
  const line = makeLine({ ...p, price: Number(lot.sale_price) > 0 ? lot.sale_price : p.price }, wholesaleOn);
  return { ...line, key: `${p.id}_b${lot.id}`, unitCost: Number(lot.purchase_price) || line.unitCost, stock: Number(lot.stock) || 0, batchId: lot.id, batchNo: lot.batch_no || '', batchExpiry: lot.expiry_date || '' };
}

/** A line at the customer's own price, which is set the way the product's price is: per carton, per kilo or per piece. */
export function withOwnPrice(l, price) {
  const unitPrice = l.mode === 'wholesale' ? price / l.cartonQty : l.mode === 'gram' ? price / 1000 : price;
  return { ...l, unitPrice, normalPrice: l.ownPrice ? l.normalPrice : l.unitPrice, ownPrice: true };
}

/** What is on the bill per product: a medicine can be there in several batches. */
export function byProduct(lines) {
  const m = new Map();
  for (const l of lines) {
    if (l.isCustom) continue;
    const k = String(l.productId); const had = m.get(k);
    if (!had) { m.set(k, l); continue; }
    const qty = Math.round((had.qty + l.qty) * 1000) / 1000;
    m.set(k, { ...had, qty, ...(had.mode === 'wholesale' && { cartons: Math.floor(qty / had.cartonQty), boxes: qty % had.cartonQty }) });
  }
  return m;
}

/** One more of a product that is already on the bill. */
export function addOne(l) {
  if (l.mode === 'wholesale') return { ...l, cartons: l.cartons + 1, qty: (l.cartons + 1) * l.cartonQty + l.boxes };
  if (l.mode === 'gram') return { ...l, qty: l.qty + 250 };
  if (l.mode === 'kg') return { ...l, qty: Math.round((l.qty + 0.25) * 1000) / 1000 };
  return { ...l, qty: l.qty + 1 };
}

/** How much of a product is on the bill, short enough for a badge: "3", "1.5kg", "2c 4b". */
export function qtyBadge(l) {
  if (!l) return null;
  if (l.mode === 'wholesale') return [l.cartons ? `${l.cartons}c` : '', l.boxes ? `${l.boxes}b` : ''].filter(Boolean).join(' ');
  if (l.mode === 'gram') return `${(l.qty / 1000).toLocaleString('en-PK')}kg`;
  return l.mode === 'kg' ? `${l.qty}kg` : String(l.qty);
}

const amountText = (p, mode, n) => {
  if (mode === 'wholesale') {
    const cq = Math.max(1, Number(p.carton_qty) || 1); const c = Math.trunc(n / cq); const b = Math.round((n % cq) * 10) / 10;
    return [c ? `${c} ctn` : '', b ? `${b} ${p.box_name || 'box'}` : ''].filter(Boolean).join(' ') || '0';
  }
  if (mode === 'gram') return `${(n / 1000).toLocaleString('en-PK', { maximumFractionDigits: 1 })} kg`;
  if (mode === 'kg') return `${n.toLocaleString('en-PK', { maximumFractionDigits: 1 })} kg`;
  return n.toLocaleString('en-PK', { maximumFractionDigits: 1 });
};

/** Stock in words, with the same low / out rule as the Dashboard and Inventory. */
export function stockInfo(p, mode, threshold) {
  const s = Number(p.stock) || 0; const level = stockLevel(p, threshold);
  if (s < 0) return { level, text: `${amountText(p, mode, -s)} oversold` };
  if (s === 0) return { level, text: 'Out of stock' };
  return { level, text: `${amountText(p, mode, s)} ${level === 'low' ? 'left' : 'in stock'}` };
}
