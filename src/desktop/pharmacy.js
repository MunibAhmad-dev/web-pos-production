// Everything that changes medicine batches, by the counter app's rules (src/main/main.ts: create-sale,
// create-product-batch, update-product-batch, delete-product-batch, create-stock-adjustment).
// A batch, the stock record it mirrors and the product's own stock always move together.
import { localStamp } from '@/lib/customerAccount';
import { expiryDay, inStock, isExpired, byExpiry } from '@/lib/pharmacy';
import { by, db, ev, num, r6, raw, ready, sum, write } from './records';
import { lotFor, lotsOf, stockMoves } from './moves';
import { costPerBaseUnit, hasLots, lotExists, stockBook } from './customers';

const fail = (message) => { throw new Error(message); };
const lotsOfProduct = (pid) => by('product_batch', 'product_id', pid);
const lotTotal = (pid) => r6(sum(lotsOfProduct(pid), (l) => Math.max(0, num(l.stock))));
const unitCost = (p) => costPerBaseUnit(p?.purchase_price, p?.unit_type, p?.carton_qty);
const adjustment = (pid, quantity, type, reason, now) => ev('stock_adjustment', 'create', { id: db().nextId(), product_id: Number(pid), quantity: r6(quantity), type, reason, date_created: now, created_at: now });

/** A new batch and the stock record behind it. */
function newLot(p, { qty, no, expiry, barcode, sale, cost }, now, notes = 'Pharmacy batch') {
  const mirror = {
    id: db().nextId(), product_id: Number(p.id), quantity_added: qty, quantity_remaining: qty, purchase_price: num(cost) || unitCost(p),
    batch_number: String(no || '').trim(), expiry_date: expiry || null, notes, date_added: now, date_created: now,
  };
  return [ev('inventory_batch', 'create', mirror), lotFor(mirror, { no, expiry, barcode, sale: num(sale) || num(p.price) })];
}

/** Goods leaving and coming back, for bills. Collects the changes; `events()` gives them once each. */
export function shelf(now) {
  const book = stockBook(now); const seen = new Set();
  const align = (pid) => { if (pid != null && !seen.has(String(pid))) { seen.add(String(pid)); book.alignBatches(pid); } };
  return {
    /**
     * Takes the lines of a bill off the shelf: [{ product_id, qty, batch_id, cost }]. Gives back, for each line, the
     * batches it came out of. The chosen batch goes first; what it can't cover comes from the next to expire.
     */
    take(lines) {
      lines.forEach((l) => align(l.product_id));
      const parts = lines.map(() => []); const left = lines.map((l) => num(l.qty));
      const use = (i, lot, qty) => {
        if (!(qty > 0)) return;
        book.lotMove(lot.id, -qty); left[i] = r6(left[i] - qty);
        parts[i].push({ qty, cost: num(lot.purchase_price) || num(lines[i].cost), batch_id: Number(lot.id), batch_no: lot.batch_no || '' });
      };
      lines.forEach((l, i) => { const lot = l.batch_id != null ? book.lot(l.batch_id) : null; if (lot && !isExpired(lot)) use(i, lot, Math.min(left[i], Math.max(0, num(lot.stock)))); });
      lines.forEach((l, i) => {
        if (left[i] > 0 && hasLots(l.product_id)) for (const lot of book.lotsFefo(l.product_id)) { if (left[i] <= 0) break; use(i, lot, Math.min(left[i], num(lot.stock))); }
        // Ordinary goods: the oldest purchase first, at what it cost then. Purchases that cost the same stay one line.
        const plain = (qty, cost) => { const last = parts[i].at(-1); if (last && last.batch_id == null && Math.abs(last.cost - cost) < 0.005) last.qty = r6(last.qty + qty); else parts[i].push({ qty, cost, batch_id: null, batch_no: '' }); };
        if (left[i] > 0 && !hasLots(l.product_id)) for (const b of book.batchesFifo(l.product_id)) {
          if (left[i] <= 0) break;
          const q = Math.min(left[i], num(b.quantity_remaining)); b.quantity_remaining = r6(num(b.quantity_remaining) - q); left[i] = r6(left[i] - q);
          plain(q, num(b.purchase_price) || num(l.cost));
        }
        if (left[i] > 0) plain(left[i], num(l.cost));
        book.product(l.product_id, -num(l.qty));
      });
      return parts;
    },
    /** Puts goods back on the shelf, into the batch they were sold from. Ordinary goods come back as a batch at the cost they were sold at. */
    back(pid, qty, batchId, cost) {
      if (pid == null || !qty) return;
      align(pid);
      book.product(pid, qty); if (lotExists(batchId)) book.lotMove(batchId, qty);
      else if (!hasLots(pid) && by('inventory_batch', 'product_id', pid).length) book.addBatch(pid, num(cost) || unitCost(raw('product', pid)), qty);
    },
    events: (others) => book.events(others),
  };
}
/** Older records load after the first screen, and with them the purchase batches goods are taken from. */
export async function readyFor(productIds) { if (productIds.some((pid) => pid != null)) await ready(); }

/** Refuses to sell a batch past its date, e.g. when the bill was left open overnight. */
export function checkDates(lines) {
  for (const l of lines) { const lot = l.batch_id != null ? raw('product_batch', l.batch_id) : null; if (lot && isExpired(lot)) fail(`${l.name}: batch ${lot.batch_no || ''} expired on ${expiryDay(lot.expiry_date)}. Take it off the bill.`); }
}

/**
 * A medicine's stock changed as a whole (Excel import). Less: off the next batches to expire. More: a new batch.
 * Gives null for a product without batches, so the caller changes its stock the ordinary way.
 */
export async function wholeStockEvents(pid, change, now, latest = {}) {
  if (!hasLots(pid)) return null;
  await ready();
  const book = stockBook(now); let made = []; book.product(pid, change);
  if (change > 0) made = newLot({ ...raw('product', pid), ...latest }, { qty: change, no: 'ADJ' }, now, 'Stock adjustment');
  else takeOff(book, pid, -change);
  return [...made, ...book.events(made)];
}
/** A new selling price also goes to the batches that were selling at the old one. Batches priced on their own keep theirs. */
export const repriceLots = (pid, was, price) => (Math.abs(num(was) - num(price)) < 0.005 || !(num(price) > 0) ? [] : inStock(lotsOfProduct(pid))
  .filter((l) => Math.abs(num(l.sale_price) - num(was)) < 0.005).map((l) => ev('product_batch', 'update', { ...raw('product_batch', l.id), sale_price: num(price) })));
/** Batches that can be sold go first; expired ones only when nothing else is left. */
function takeOff(book, pid, qty) {
  let left = qty; const rest = inStock(lotsOfProduct(pid)).filter(isExpired).sort(byExpiry);
  for (const lot of [...book.lotsFefo(pid), ...rest.map((l) => book.lot(l.id))]) { if (left <= 0) break; const take = Math.min(left, num(lot.stock)); book.lotMove(lot.id, -take); left = r6(left - take); }
}

/** The first batch of a product that is being saved in the same go. `product` already carries its new id and stock. */
export const firstBatch = (product, { no, expiry, barcode }, now) => newLot(product, { qty: num(product.stock), no: no || 'OPENING', expiry, barcode }, now);
/**
 * Stock of a medicine that isn't in any batch yet becomes one. Deliveries still on record keep their own cost;
 * they are matched newest first, because older ones were sold first.
 */
export function batchesFromStock(product, details, now) {
  const events = []; let left = r6(Math.max(0, num(product.stock)) - lotTotal(product.id));
  const deliveries = by('inventory_batch', 'product_id', product.id).filter((b) => num(b.quantity_remaining) > 0 && !lotsOf(b.id).length).sort((a, b) => num(b.id) - num(a.id));
  for (const d of deliveries) {
    if (left <= 0) break;
    const b = { ...raw('inventory_batch', d.id), quantity_remaining: Math.min(left, num(d.quantity_remaining)), expiry_date: details.expiry || d.expiry_date || null }; left = r6(left - b.quantity_remaining);
    events.push(ev('inventory_batch', 'update', b), lotFor(b, { no: details.no || b.batch_number, expiry: b.expiry_date, barcode: details.barcode, sale: num(details.sale) || num(product.price) }));
  }
  if (left > 0) events.push(...newLot(product, { qty: left, no: details.no || 'OPENING', expiry: details.expiry, barcode: details.barcode, sale: details.sale }, now));
  return events;
}

const lotOr = (lid) => raw('product_batch', lid) || fail('This batch is no longer there.');
const nameOf = (l) => `batch ${l.batch_no || 'without a number'}`;
export const batchActions = {
  async create(pid, d) {
    await ready();
    const p = raw('product', pid) || fail('This product is no longer there.'); const qty = num(d.qty); const now = localStamp();
    if (!(qty > 0)) fail('Enter how many came in.');
    const made = newLot(p, { ...d, qty, no: d.no || 'BATCH' }, now); const moves = stockMoves();
    moves.get(pid).is_pharmacy = 1; moves.move(pid, qty);
    await write([...made, adjustment(pid, qty, 'Received', `New ${nameOf(made[1].payload)}`, now), ...moves.events(now, made)]);
  },
  async update(lid, d) {
    await ready();
    const l = lotOr(lid); const now = localStamp(); const qty = num(d.qty); const diff = r6(qty - num(l.stock)); const moves = stockMoves();
    if (qty < 0) fail('A batch can’t hold less than nothing.');
    const lot = { ...l, batch_no: String(d.no || '').trim(), barcode: String(d.barcode || '').trim(), expiry_date: d.expiry || '', stock: qty, sale_price: num(d.sale) };
    const events = [ev('product_batch', 'update', lot)]; const b = l.inventory_batch_id ? raw('inventory_batch', l.inventory_batch_id) : null;
    if (b) events.push(ev('inventory_batch', 'update', { ...b, batch_number: lot.batch_no, expiry_date: lot.expiry_date || null, quantity_remaining: qty, quantity_added: r6(num(b.quantity_added) + Math.max(0, diff)) }));
    if (diff) events.push(adjustment(l.product_id, diff, 'Correction', `Corrected ${nameOf(lot)}`, now));
    moves.move(l.product_id, diff);
    await write([...events, ...moves.events(now, events)]);
  },
  async remove(lid) {
    await ready();
    const l = lotOr(lid); const now = localStamp(); const moves = stockMoves(); const b = l.inventory_batch_id ? raw('inventory_batch', l.inventory_batch_id) : null;
    const events = [ev('product_batch', 'delete', { id: l.id })];
    if (b) events.push(ev('inventory_batch', 'update', { ...b, quantity_remaining: 0 }));
    if (num(l.stock)) events.push(adjustment(l.product_id, -num(l.stock), 'Correction', `Deleted ${nameOf(l)}`, now));
    moves.move(l.product_id, -num(l.stock));
    await write([...events, ...moves.events(now, events)]);
  },
  /** One batch changed by hand: damaged, stolen, found or counted. */
  async adjust(lid, change, type, reason) {
    await ready();
    const l = lotOr(lid); const now = localStamp(); const book = stockBook(now);
    if (num(l.stock) + change < -1e-9) fail(`There are only ${num(l.stock)} in this batch now.`);
    book.lotMove(lid, change); book.product(l.product_id, change);
    await write([adjustment(l.product_id, change, type, reason, now), ...book.events()]);
  },
  /** Stock that isn't in any batch goes into one. The stock itself stays the same. */
  async start(pid, d) {
    await ready();
    const p = raw('product', pid) || fail('This product is no longer there.'); const now = localStamp(); const moves = stockMoves();
    const made = batchesFromStock(p, d, now); if (!made.length) fail('All of the stock is in batches already.');
    moves.get(pid).is_pharmacy = 1;
    await write([...made, ...moves.events(now, made)]);
  },
  /** The batches hold more than the stock says: bills made on older web versions didn't come off them. */
  async match(pid) {
    await ready();
    const p = raw('product', pid) || fail('This product is no longer there.'); const book = stockBook(localStamp());
    takeOff(book, pid, r6(lotTotal(pid) - Math.max(0, num(p.stock)))); book.product(pid, 0);
    await write(book.events());
  },
};
