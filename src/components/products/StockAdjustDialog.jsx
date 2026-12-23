import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ClipboardCheck, PackagePlus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { pluralWord, rs2 } from '@/components/sales/pos/lines';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { batchActions } from '@/desktop/pharmacy';
import { EXPIRY_TONE, toneOfDays } from '@/components/pharmacy/ExpiryMark';
import { localStamp } from '@/lib/customerAccount';
import { byExpiry, daysLeft, expiryDay, isExpired } from '@/lib/pharmacy';
import { cn } from '@/lib/utils';
import { amountText, costOf, pnum, sellMode, stockState } from './info';
import { ProductTile, Stock } from './ProductList';

/* The saved types are the desktop app's own: Wastage, Theft and Correction. */
const REASONS = [
  { key: 'count', type: 'Correction', icon: ClipboardCheck, label: 'I counted it', hint: 'Set the real stock', ask: 'How many are really there?' },
  { key: 'damaged', type: 'Wastage', icon: Trash2, label: 'Damaged or expired', hint: 'Comes off the stock', ask: 'How many were damaged?' },
  { key: 'stolen', type: 'Theft', icon: ShieldAlert, label: 'Lost or stolen', hint: 'Comes off the stock', ask: 'How many are missing?' },
  { key: 'found', type: 'Correction', icon: PackagePlus, label: 'Found more', hint: 'Goes onto the stock', ask: 'How many more?' },
];
const r3 = (n) => Math.round(n * 1000) / 1000;
const box = 'flex h-12 min-w-0 flex-1 items-center rounded-[14px] border border-border bg-background transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15';

function Amount({ value, onChange, tail, label, autoFocus, onEnter }) {
  return (
    <label className={box}>
      <input autoFocus={autoFocus} inputMode="decimal" autoComplete="off" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))} onKeyDown={(e) => e.key === 'Enter' && onEnter()}
        className="h-full w-full min-w-0 bg-transparent pl-4 text-[17px] font-semibold tabular-nums outline-none" />
      {tail && <span className="shrink-0 pr-4 text-[13.5px] text-muted-foreground">{tail}</span>}
    </label>
  );
}

function Picker({ products, threshold, onPick }) {
  const [text, setText] = useState(''); const q = useDeferredValue(text.trim().toLowerCase());
  const found = useMemo(() => {
    const hits = q ? products.filter((p) => [p.name, p.barcode, p.barcode2, p.category, p.urdu_name].some((v) => String(v || '').toLowerCase().includes(q))) : products;
    return [...hits].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).slice(0, 40);
  }, [products, q]);
  const scan = (e) => {
    if (e.key !== 'Enter') return;
    const code = text.trim().toLowerCase(); if (!code) return;
    const hit = products.find((p) => [p.barcode, p.barcode2].some((c) => String(c || '').trim().toLowerCase() === code)) || (found.length === 1 ? found[0] : null);
    if (hit) onPick(hit);
  };
  return (
    <>
      <div className="px-5 pb-3 pt-4 sm:px-6">
        <label className={cn(box, 'pl-4')}><Search size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={scan} placeholder="Search or scan a product" aria-label="Search products" className="h-full w-full min-w-0 bg-transparent px-3 text-[15px] outline-none placeholder:text-muted-foreground" /></label>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto pb-3">
        {found.length === 0 && <li className="px-6 py-10 text-center text-[13.5px] text-muted-foreground">No product matches “{text.trim()}”.</li>}
        {found.map((p) => (
          <li key={p.id}><button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6">
            <ProductTile p={p} /><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{p.name}</span>{(p.category || p.barcode) && <span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">{p.category || p.barcode}</span>}</span>
            <Stock p={p} threshold={threshold} />
          </button></li>
        ))}
      </ul>
    </>
  );
}

function Adjust({ p, threshold, onSaved, onBack }) {
  const { list, pushBatch } = useDataStore(); const { showToast } = useToast();
  const [why, setWhy] = useState(() => REASONS[0]);
  const [a, setA] = useState(''); const [b, setB] = useState(''); // kg / pieces / cartons, and loose boxes
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  // A medicine is corrected batch by batch: the damaged ones came out of one of them
  const lots = list('product_batch').filter((l) => String(l.product_id) === String(p.id)).sort(byExpiry);
  const held = lots.filter((l) => pnum(l.stock) > 0);
  const [lotId, setLotId] = useState(() => (held.find(isExpired) || held[0] || lots[0])?.id ?? null);
  const lot = lots.find((l) => String(l.id) === String(lotId)) || null;
  const pickable = held.length ? held : lots.slice(0, 4);
  useEffect(() => setError(''), [why, a, b, lotId]);

  const mode = sellMode(p); const per = pnum(p.carton_qty); const stock = pnum(p.stock); const boxName = p.box_name || 'box';
  const typed = a !== '' || b !== '';
  const amount = r3(mode === 'gram' ? pnum(a) * 1000 : mode === 'carton' ? pnum(a) * per + pnum(b) : pnum(a));
  const inHand = lot ? pnum(lot.stock) : stock;
  const change = !typed ? 0 : why.key === 'count' ? r3(amount - inHand) : why.key === 'found' ? amount : -amount;
  const after = r3(stock + change); const cost = costOf(p, change);
  const unit = mode === 'gram' || mode === 'kg' ? 'kg' : p.unit && p.unit !== 'pcs' ? p.unit : 'pieces';

  const save = async () => {
    if (busy) return;
    if (!typed || (why.key !== 'count' && !(amount > 0))) { setError('Enter how many.'); return; }
    if (change === 0) { setError(`That is what the ${lot ? 'batch' : 'stock'} already says, so there is nothing to change.`); return; }
    if ((why.key === 'damaged' || why.key === 'stolen') && inHand + change < 0) { setError(inHand > 0 ? `${lot ? 'This batch only has' : 'You only have'} ${amountText(p, inHand)}. If more is gone, choose “I counted it”.` : 'There is nothing left to take off. Choose “I counted it” to set the real stock.'); return; }
    setBusy(true);
    try {
      const now = localStamp(); const latest = list('product').find((x) => String(x.id) === String(p.id)) || p;
      if (lot) await batchActions.adjust(lot.id, change, why.type, note.trim());
      else await pushBatch([
        { entityType: 'stock_adjustment', operation: 'create', payload: { product_id: p.id, quantity: change, type: why.type, reason: note.trim(), date_created: now, created_at: now } },
        { entityType: 'product', operation: 'update', payload: { ...latest, stock: r3(pnum(latest.stock) + change), updated_at: now } },
      ]);
      showToast(`${p.name}: stock is now ${after < 0 ? 'minus ' : ''}${amountText(p, after)}`);
      onSaved();
    } catch (e) { setError(e?.message || 'Could not save the change. Try again.'); setBusy(false); }
  };

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="flex items-center gap-3">
          {onBack && <button type="button" onClick={onBack} aria-label="Choose another product" title="Choose another product" className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft size={18} /></button>}
          <ProductTile p={p} className="h-11 w-11 rounded-[14px] text-[14px]" />
          <div className="min-w-0"><p className="truncate text-[15px] font-semibold">{p.name}</p><Stock p={p} threshold={threshold} /></div>
        </div>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">What happened?</legend>
          <div className="grid grid-cols-2 gap-2">
            {REASONS.map((r) => (
              <label key={r.key} className={cn('flex cursor-pointer items-start gap-2.5 rounded-[16px] border px-3 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', why.key === r.key ? 'border-primary bg-primary/[0.06] ring-1 ring-primary' : 'border-border hover:bg-muted/50')}>
                <input type="radio" name="why" className="sr-only" checked={why.key === r.key} onChange={() => setWhy(r)} />
                <r.icon size={17} className={cn('mt-px shrink-0', why.key === r.key ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                <span className="min-w-0"><span className="block text-[13.5px] font-medium leading-snug">{r.label}</span><span className="block text-[12.5px] leading-snug text-muted-foreground">{r.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        {lot && (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Which batch?</legend>
            <div className="flex flex-wrap gap-2">
              {pickable.map((l) => (
                <label key={l.id} className={cn('cursor-pointer rounded-[14px] border px-3 py-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', l === lot ? 'border-primary bg-primary/[0.06] ring-1 ring-primary' : 'border-border hover:bg-muted/50')}>
                  <input type="radio" name="batch" className="sr-only" checked={l === lot} onChange={() => setLotId(l.id)} />
                  <span className="block text-[13.5px] font-medium">{l.batch_no || 'No batch number'}, {pnum(l.stock).toLocaleString('en-PK')} left</span>
                  <span className={cn('mt-1 inline-block rounded-full px-2 text-[11.5px] font-medium leading-5 tabular-nums', EXPIRY_TONE[toneOfDays(daysLeft(l.expiry_date))])}>{!l.expiry_date ? 'No expiry date' : `${isExpired(l) ? 'Expired' : 'Expires'} ${expiryDay(l.expiry_date)}`}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div>
          <p className="mb-2 text-[13px] font-medium">{mode === 'gram' || mode === 'kg' ? why.ask.replace('How many are', 'How much is').replace('How many were', 'How much was').replace('How many', 'How much') : why.ask}{lot && pnum(lot.stock) > 0 && why.key !== 'count' && why.key !== 'found' && <button type="button" onClick={() => setA(String(pnum(lot.stock)))} className="ml-2 rounded-full px-2 text-[12.5px] text-primary underline underline-offset-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring">All {pnum(lot.stock).toLocaleString('en-PK')}</button>}</p>
          <div className="flex gap-2">
            <Amount key={why.key} autoFocus value={a} onChange={setA} onEnter={save} label={mode === 'carton' ? 'Cartons' : 'Amount'} tail={mode === 'carton' ? pluralWord('carton', a) : unit} />
            {mode === 'carton' && <Amount value={b} onChange={setB} onEnter={save} label={`Loose ${pluralWord(boxName, 2)}`} tail={pluralWord(boxName, b)} />}
          </div>
          {error && <p role="alert" className="mt-2 text-[13px] font-medium text-rose-700 dark:text-rose-400">{error}</p>}
        </div>

        <label className="block"><span className="mb-2 block text-[13px] font-medium">Note <span className="font-normal text-muted-foreground">(if you like)</span></span>
          <span className={cn(box, 'h-11')}><input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} maxLength={200} placeholder="Leaked in the store room" className="h-full w-full min-w-0 bg-transparent px-4 text-[14.5px] outline-none placeholder:text-muted-foreground/80" /></span></label>

        {typed && change !== 0 && (
          <div className="flex items-center justify-between gap-4 rounded-[18px] bg-muted/60 px-4 py-3.5" aria-live="polite">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[14.5px] tabular-nums"><span className="text-muted-foreground">{stockState(p, threshold).state === 'out' ? '0' : `${stock < 0 ? '−' : ''}${amountText(p, stock)}`}</span><ArrowRight size={15} className="text-muted-foreground" aria-label="becomes" /><b className="font-semibold">{after < 0 ? '−' : ''}{amountText(p, after)}</b></p>
            {cost > 0 && <p className={cn('shrink-0 text-right text-[13px] font-medium tabular-nums', change < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>{change < 0 ? '−' : '+'}{rs2(Math.round(cost))}<span className="block text-[12px] font-normal text-muted-foreground">of stock, at cost</span></p>}
          </div>
        )}
      </div>
      <div className="shrink-0 border-t border-border/70 px-5 py-3.5 sm:px-6">
        <button type="button" onClick={save} disabled={busy} className="h-12 w-full rounded-[16px] bg-gradient-to-br from-sky-500 to-blue-600 text-[15px] font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.9)] outline-none hover:brightness-[1.07] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60">{busy ? 'Saving…' : 'Save stock'}</button>
      </div>
    </>
  );
}

/** Correct a product's stock by hand. Opened for one product, or with `product={null}` to choose one first. */
export default function StockAdjustDialog({ open, product, products, threshold, onClose }) {
  const [picked, setPicked] = useState(null);
  useEffect(() => { if (open) setPicked(null); }, [open]);
  const p = product || products.find((x) => String(x.id) === String(picked)) || null;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[480px]">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 py-4 pl-5 pr-3 sm:pl-6">
          <div><DialogTitle className="text-[18px] font-semibold tracking-tight">Adjust stock</DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px]">{p ? 'For anything that wasn’t a sale or a purchase' : 'Which product needs correcting?'}</DialogDescription></div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
        </div>
        {p ? <Adjust key={p.id} p={p} threshold={threshold} onSaved={onClose} onBack={product ? undefined : () => setPicked(null)} /> : <Picker products={products} threshold={threshold} onPick={(x) => setPicked(x.id)} />}
      </DialogContent>
    </Dialog>
  );
}
