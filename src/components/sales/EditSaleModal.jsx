import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatInvoiceId } from '../../utils/receipt';
import { useDataStore } from '../../store/dataStore';
import { inStock, isMedicine, sellable } from '@/lib/pharmacy';
import { useStoreFeatures } from '../../hooks/useStoreFeatures';
import CartLine from './pos/CartLine';
import { addOne, makeLine, productInitials, rs, rs2, stockInfo, toneOf } from './pos/lines';

const r2 = (v) => Math.round(v * 100) / 100;

/** A saved bill line in the shape the New sale page works with (grams stay grams, cartons stay cartons). */
function toLine(it, product, i, lot) {
  const qty = Number(it.quantity) || 0; const cq = Number(it.carton_qty) || 0;
  const unitType = String(product?.unit_type || it.unit_type || '').toLowerCase();
  const isCustom = Boolean(Number(it.is_custom)) || it.product_id == null;
  return {
    key: `s${it.id ?? i}`, saleItemId: it.id, productId: it.product_id, name: it.product_name, isCustom,
    mode: cq > 0 ? 'wholesale' : unitType === 'gram' ? 'gram' : unitType === 'kg' || !Number.isInteger(qty) ? 'kg' : 'unit',
    unit: product?.unit || 'pcs', qty, unitPrice: Number(it.price) || 0, unitCost: Number(it.purchase_price) || 0,
    stock: (Number((lot || product)?.stock) || 0) + qty, // what this bill holds can stay on it
    ...(lot && { batchId: lot.id, batchNo: lot.batch_no || it.batch_no || '', batchExpiry: lot.expiry_date || '' }),
    cartonQty: cq, cartons: cq > 0 ? Math.floor(qty / cq) : 0, boxes: cq > 0 ? r2(qty % cq) : 0,
    boxName: it.box_name || 'box', pieceName: it.piece_name || 'piece', pcsPerBox: Number(it.box_qty) || 0,
  };
}

/** Change the items, quantities, prices or discount of a saved bill. */
export default function EditSaleModal({ open, onClose, sale, items, products, onSave, paid = 0, customerName }) {
  const { list } = useDataStore();
  const { pharmacy: pharmacyOn } = useStoreFeatures();
  const lots = list('product_batch');
  const wholesaleOn = Boolean(Number(list('settings')?.[0]?.wholesale_module_enabled));
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState('');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim().toLowerCase());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !sale) return;
    const byId = new Map(products.map((p) => [String(p.id), p]));
    const lotOf = new Map(lots.map((l) => [String(l.id), l]));
    setLines((items || []).map((it, i) => toLine(it, byId.get(String(it.product_id)), i, it.batch_id != null ? lotOf.get(String(it.batch_id)) : null)));
    setDiscount(Number(sale.discount) ? String(sale.discount) : '');
    setSearch(''); setError('');
  }, [open, sale?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- a sync in the background must not undo what is being typed

  const found = useMemo(() => (q ? products.filter((p) => `${p.name} ${p.generic_name || ''} ${p.barcode || ''} ${p.category || ''}`.toLowerCase().includes(q)).slice(0, 6) : []), [products, q]);
  const subtotal = r2(lines.reduce((s, l) => s + l.unitPrice * l.qty, 0));
  const off = Math.min(Number(discount) || 0, subtotal);
  const total = r2(subtotal - off);
  const was = Number(sale?.total) || 0;
  const credit = paid > total + 0.5 ? r2(paid - total) : 0;

  const change = (key, patch) => { setError(''); setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l))); };
  const remove = (key) => setLines((all) => all.filter((l) => l.key !== key));
  const add = (p) => {
    const mine = pharmacyOn && isMedicine(p) ? inStock(lots.filter((l) => String(l.product_id) === String(p.id))) : [];
    if (mine.length && !sellable(mine).length) { setSearch(''); setError(`Every batch of ${p.name} has expired, so it can’t be sold.`); return; }
    const fresh = makeLine(p, wholesaleOn);
    setError(''); setSearch('');
    setLines((all) => {
      // Same product at the same price joins its line; at a new price it gets its own, like the desktop
      const same = all.find((l) => !l.isCustom && String(l.productId) === String(p.id) && l.mode === fresh.mode && Math.abs(l.unitPrice - fresh.unitPrice) < 0.005);
      return same ? all.map((l) => (l === same ? addOne(l) : l)) : [...all, { ...fresh, key: `n${p.id}-${Date.now()}`, saleItemId: null }];
    });
  };

  const save = async () => {
    if (!lines.length) { setError('A bill needs at least one item. To remove the whole bill, cancel it instead.'); return; }
    setSaving(true); setError('');
    try {
      await onSave({
        subtotal, discount: off, total,
        lines: lines.map((l) => ({
          saleItemId: l.saleItemId ?? null, product_id: l.productId ?? null, name: l.name, price: l.unitPrice, purchase_price: l.unitCost, qty: l.qty, isCustom: Boolean(l.isCustom),
          wholesale: l.mode === 'wholesale' ? { carton_qty: l.cartonQty, cartons: l.cartons, boxes: l.boxes, box_qty: l.pcsPerBox, box_name: l.boxName, piece_name: l.pieceName } : null,
        })),
      });
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'The changes could not be saved. Try again.');
    } finally { setSaving(false); }
  };

  if (!sale) return null;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent initialFocus={!window.matchMedia('(pointer: coarse)').matches} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[560px]">
        <div className="shrink-0 px-5 pb-4 pt-5 sm:px-6">
          <DialogTitle className="text-[18px] font-semibold tracking-tight">Edit {formatInvoiceId(sale.id, sale.date_created)}</DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">Stock follows whatever you change here.</DialogDescription>
          <label className="mt-4 flex h-11 items-center rounded-[14px] border border-border bg-background pl-3.5 pr-1.5 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15">
            <Search size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Add a product by name or barcode" aria-label="Add a product"
              onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); add(found[0]); } }}
              className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[14px] outline-none placeholder:text-muted-foreground" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={15} /></button>}
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2 sm:px-5">
          {q ? (
            found.length ? (
              <ul>
                {found.map((p) => {
                  const line = makeLine(p, wholesaleOn); const stock = stockInfo(p, line.mode);
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => add(p)} className="flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                        <span aria-hidden="true" className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-[12px] font-semibold', toneOf(p.name))}>{productInitials(p.name)}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{p.name}</span><span className={cn('block text-[12px] text-muted-foreground', stock.level === 'out' && 'text-rose-600 dark:text-rose-400')}>{stock.text}</span></span>
                        <span className="text-[13.5px] font-semibold tabular-nums">{rs(p.price)}</span>
                        <Plus size={16} className="text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="py-10 text-center text-[13px] text-muted-foreground">No product matches “{search.trim()}”.</p>
          ) : lines.length ? (
            <ul>{lines.map((l) => <CartLine key={l.key} line={l} onChange={change} onRemove={remove} />)}</ul>
          ) : <p className="py-10 text-center text-[13px] text-muted-foreground">No items left. Add a product above.</p>}
        </div>

        <div className="shrink-0 border-t border-border/70 px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="edit-discount" className="text-[13.5px] text-muted-foreground">Discount</label>
            <span className="flex h-9 w-[130px] items-center rounded-[12px] border border-border bg-background px-3 text-[13px] text-muted-foreground focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15">Rs
              <input id="edit-discount" inputMode="decimal" value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))} className="h-full w-full bg-transparent text-right text-[14px] font-semibold tabular-nums text-foreground outline-none" />
            </span>
          </div>
          <div className="mt-3 flex items-end justify-between gap-4">
            <span className="text-[13.5px] text-muted-foreground">New total{Math.abs(total - was) > 0.005 && <span className="block text-[12.5px] tabular-nums">It was {rs2(was)}</span>}</span>
            <span className="text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{rs2(total)}</span>
          </div>
          {credit > 0 && <p className="mt-3 rounded-[14px] bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-300">{rs2(paid)} is already paid on this bill. The extra {rs2(credit)} becomes {customerName ? `${customerName}’s` : 'the customer’s'} credit.</p>}
          {error && <p role="alert" className="mt-3 text-[13px] text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="h-11 rounded-[14px] px-4 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Back</button>
            <button type="button" onClick={save} disabled={saving} className="h-11 flex-1 rounded-[14px] bg-gradient-to-br from-sky-500 to-blue-600 text-[14.5px] font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.9)] transition-[filter] hover:brightness-[1.07] disabled:opacity-60">{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
