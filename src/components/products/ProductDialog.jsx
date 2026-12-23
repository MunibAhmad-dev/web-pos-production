import { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { ChevronLeft, ChevronRight, PencilLine, Printer, SlidersHorizontal, Tag, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TILL } from '@/components/sales/pos/OrderPanel';
import { rs2 } from '@/components/sales/pos/lines';
import { useDataStore } from '@/store/dataStore';
import Batches from '@/components/pharmacy/Batches';
import { isMedicine } from '@/lib/pharmacy';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { WINDOW_DAYS } from '@/store/idb';
import { parseDate } from '@/lib/customerAccount';
import { isCancelled } from '@/lib/ledger';
import { cn } from '@/lib/utils';
import { amountText, earns, perUnit, pnum, sellMode, stockCost, stockState } from './info';

const round = 'inline-flex h-9 w-9 items-center justify-center rounded-full text-white/75 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-30 disabled:hover:bg-transparent';
const quiet = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring';
const BADGE = { ok: 'bg-emerald-400/15 text-emerald-200', low: 'bg-amber-300/15 text-amber-200', out: 'bg-rose-400/20 text-rose-200', oversold: 'bg-rose-400/20 text-rose-200' };
const ADJUST = { wastage: 'Wasted', theft: 'Stolen', received: 'Added', correction: 'Count corrected' };

/** Everything that moved this product's stock, newest first. */
function useStockMoves(product, open) {
  const { list } = useDataStore();
  const data = {
    sales: list('sale'), saleItems: list('sale_item'), returns: list('sale_return'), returnItems: list('sale_return_item'), purchases: list('purchase'), purchaseItems: list('purchase_item'),
    purchaseReturnItems: list('purchase_return_item'), purchaseReturns: list('purchase_return'), adjustments: list('stock_adjustment'), customers: list('customer'), vendors: list('vendor'),
  };
  return useMemo(() => {
    if (!open || !product) return { moves: [], sold30: 0, earned30: 0 };
    const pid = String(product.id); const byId = (rows) => new Map(rows.map((r) => [String(r.id), r]));
    const mine = (rows) => rows.filter((r) => String(r.product_id) === pid);
    const sales = byId(data.sales); const returns = byId(data.returns); const purchases = byId(data.purchases); const purchaseReturns = byId(data.purchaseReturns);
    const customers = byId(data.customers); const vendors = byId(data.vendors);
    const now = new Date(); const monthAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29); // 30 days with today, as in “What sells”
    let sold30 = 0; let earned30 = 0;
    const back = new Map();
    for (const r of data.returnItems) if (r.sale_item_id != null) back.set(String(r.sale_item_id), (back.get(String(r.sale_item_id)) || 0) + pnum(r.quantity));
    const out = [];
    for (const it of mine(data.saleItems)) {
      const s = sales.get(String(it.sale_id)); if (!s || isCancelled(s)) continue;
      out.push({ what: 'Sold', who: customers.get(String(s.customer_id))?.name, n: -pnum(it.quantity), at: s.date_created });
      const d = parseDate(s.date_created); const kept = Math.max(0, pnum(it.quantity) - (back.get(String(it.id)) || 0));
      if (d && +d >= monthAgo) { sold30 += kept; earned30 += kept * (pnum(it.price) - pnum(it.purchase_price)); }
    }
    for (const it of mine(data.purchaseItems)) {
      const po = purchases.get(String(it.purchase_id)); if (!po || !['received', 'paid'].includes(String(po.status).toLowerCase())) continue;
      out.push({ what: 'Bought', who: vendors.get(String(po.vendor_id))?.name, n: pnum(it.quantity), at: po.date_created });
    }
    for (const it of mine(data.returnItems)) { const r = returns.get(String(it.return_id)); out.push({ what: 'Customer returned', n: pnum(it.quantity), at: it.date_created || r?.date_created }); }
    for (const it of mine(data.purchaseReturnItems)) { const r = purchaseReturns.get(String(it.return_id ?? it.purchase_return_id)); out.push({ what: 'Sent back to supplier', n: -pnum(it.quantity), at: it.date_created || r?.date_created }); }
    for (const a of mine(data.adjustments)) out.push({ what: ADJUST[String(a.type).toLowerCase()] || 'Changed by hand', who: a.reason, n: pnum(a.quantity), at: a.date_created || a.created_at });
    const time = (m) => +(parseDate(m.at) || 0) || 0;
    return { moves: out.filter((m) => m.n).sort((a, b) => time(b) - time(a)), sold30, earned30 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, open, ...Object.values(data)]);
}

const when = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleString('en-PK', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' }) : 'No date'; };
const day = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : String(raw); };

/** The sticker that goes on the product. */
function Sticker({ code, onLabel }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    try { JsBarcode(ref.current, code, { format: 'CODE128', lineColor: '#0c1730', background: 'transparent', width: 2, height: 46, displayValue: false, margin: 0 }); } catch { /* not a printable code */ }
  }, [code]);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[18px] border border-border bg-white px-5 py-4 text-[#0c1730]">
      <div className="min-w-0 flex-1"><svg ref={ref} className="h-[46px] max-w-full" role="img" aria-label={`Barcode ${code}`} /><p className="mt-1.5 break-all text-[13px] font-medium tabular-nums sm:tracking-[0.12em]">{code}</p></div>
      <button type="button" onClick={onLabel} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#0c1730]/15 px-4 text-[13px] font-semibold outline-none hover:bg-[#0c1730]/[0.05] focus-visible:ring-2 focus-visible:ring-ring"><Printer size={15} aria-hidden="true" /> Print label</button>
    </div>
  );
}

const Figure = ({ label, value, note, tone }) => (
  <div className="min-w-0">
    <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
    <dd className={cn('mt-0.5 text-[17px] font-semibold tracking-tight tabular-nums', tone)}>{value}</dd>
    {note && <dd className="text-[12.5px] text-muted-foreground">{note}</dd>}
  </div>
);

export default function ProductDialog({ product: p, open, onClose, onPrev, onNext, on, threshold, vendors, problem }) {
  const { list, historyLoaded, ensureFullHistory } = useDataStore();
  const allBatches = list('inventory_batch');
  // Oldest first: that is the order they are sold in
  const batches = useMemo(() => (open && p ? allBatches.filter((b) => String(b.product_id) === String(p.id) && pnum(b.quantity_remaining) > 0).sort((a, b) => (+(parseDate(a.date_added) || 0) || 0) - (+(parseDate(b.date_added) || 0) || 0) || pnum(a.id) - pnum(b.id)) : []), [allBatches, open, p]);
  const { pharmacy } = useStoreFeatures();
  // Medicines are counted in batches; everything else by delivery
  const byBatch = !!p && isMedicine(p) && (pharmacy || list('product_batch').some((l) => String(l.product_id) === String(p.id)));
  const { moves, sold30, earned30 } = useStockMoves(p, open);
  const [limit, setLimit] = useState(8);
  const [asked, setAsked] = useState(false);
  useEffect(() => setLimit(8), [p?.id]);
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === 'ArrowLeft') onPrev?.(); else if (e.key === 'ArrowRight') onNext?.(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onPrev, onNext]);
  if (!p) return null;

  const gain = earns(p); const unit = perUnit(p); const st = stockState(p, threshold); const mode = sellMode(p);
  const code = p.barcode || p.barcode2; const price = rs2(p.price).slice(3);
  const custom = Array.isArray(p.metadata?.customFields) ? p.metadata.customFields.filter((f) => f.name || f.value) : [];
  const about = [
    ['Usual supplier', vendors.find((v) => String(v.id) === String(p.vendor_id))?.name], ['Unit', mode === 'unit' && p.unit !== 'pcs' && p.unit],
    ['Boxes in a carton', mode === 'carton' && pnum(p.carton_qty)], ['Pieces in a box', mode === 'carton' && pnum(p.box_qty)],
    ['Second barcode', p.barcode && p.barcode2], ['Name in Urdu', p.urdu_name],
    ['Generic name', p.generic_name], ['Strength', p.strength], ['Type', p.medicine_type], ['Made by', p.manufacturer], ['Prescription', Number(p.requires_prescription) === 1 && 'Needed'],
    ['Brand', p.brand], ['Quality', p.quality_grade], ['Comes from', p.country_of_origin],
    ['Made on', p.production_date && day(p.production_date)], ['Expires', !byBatch && p.expiry_date && day(p.expiry_date)], ['Note', p.description],
    ...custom.map((f) => [f.name || 'Detail', [f.value, f.notes && `(${f.notes})`].filter(Boolean).join(' ')]),
  ].filter(([, v]) => v);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[620px]">
        <div className={cn('shrink-0 px-5 pb-6 pt-4 sm:px-7', TILL)}>
          <div className="flex items-center gap-1">
            <p className="mr-auto min-w-0 truncate text-[13.5px] text-white/75">{p.category || 'No category'}</p>
            <button type="button" onClick={onPrev} disabled={!onPrev} aria-label="Previous product" title="Previous product" className={round}><ChevronLeft size={18} /></button>
            <button type="button" onClick={onNext} disabled={!onNext} aria-label="Next product" title="Next product" className={round}><ChevronRight size={18} /></button>
            <button type="button" onClick={onClose} aria-label="Close" className={cn(round, '-mr-2')}><X size={18} /></button>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:flex-nowrap short:mt-1">
            <div className="min-w-0">
              <DialogTitle className="text-balance text-[21px] font-semibold leading-tight tracking-tight">{p.name}</DialogTitle>
              <DialogDescription className="sr-only">Price, stock and history of this product</DialogDescription>
              <p className="mt-2.5"><span className={cn('rounded-full px-2.5 py-1 text-[12.5px] font-semibold tabular-nums', BADGE[st.state])}>{st.state === 'ok' ? `${st.text} in stock` : st.text}</span></p>
            </div>
            <div className="shrink-0 sm:text-right">
              <p className={cn('font-semibold leading-none tracking-[-0.035em] tabular-nums', price.length > 9 ? 'text-[28px]' : 'text-[36px]')}><span className="mr-1.5 text-[0.42em] font-normal tracking-normal text-white/65">Rs</span>{price}</p>
              <p className="mt-2 text-[12.5px] text-white/70">Selling price{unit && ` ${unit}`}</p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-7">
          {problem && (
            <button type="button" onClick={() => on.edit(p)} className="flex w-full items-center justify-between gap-3 rounded-[16px] bg-rose-500/10 px-4 py-3 text-left text-[13.5px] font-medium text-rose-800 outline-none hover:bg-rose-500/15 focus-visible:ring-2 focus-visible:ring-ring dark:text-rose-300">
              {problem}<span className="shrink-0 underline underline-offset-[3px]">Fix it</span>
            </button>
          )}
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
            <Figure label="Cost price" value={pnum(p.purchase_price) > 0 ? rs2(p.purchase_price) : 'Not set'} note={pnum(p.purchase_price) > 0 ? unit : undefined} />
            <Figure label="You earn" value={gain ? `${gain.each < 0 ? '−' : ''}${rs2(Math.abs(gain.each))}` : 'Unknown'} note={gain && Math.abs(gain.pct) < 1000 ? `${String(Math.round(gain.pct)).replace('-', '−')}% margin` : undefined}
              tone={gain && (gain.each > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')} />
            <Figure label="Stock is worth" value={rs2(Math.round(stockCost(p)))} note="at cost" />
            <Figure label="Sold in 30 days" value={sold30 > 0 ? amountText(p, sold30) : 'None'} note={sold30 > 0 ? `earned ${earned30 < 0 ? '−' : ''}${rs2(Math.round(Math.abs(earned30)))}` : undefined} />
          </dl>

          {byBatch && <Batches key={p.id} product={p} />}

          {code ? <Sticker code={String(code)} onLabel={() => on.label(p)} /> : (
            <button type="button" onClick={() => on.edit(p)} className="flex w-full items-center justify-between gap-3 rounded-[18px] border border-dashed border-border px-5 py-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
              <span><span className="block text-[13.5px] font-medium">No barcode yet</span><span className="block text-[12.5px] text-muted-foreground">Add one to scan it at the counter and print labels.</span></span>
              <span className="shrink-0 text-[13px] font-semibold">Add</span>
            </button>
          )}

          {about.length > 0 && (
            <dl className="divide-y divide-dashed divide-border text-[13.5px]">
              {about.map(([k, v], i) => <div key={i} className="flex justify-between gap-6 py-2.5 first:pt-0 last:pb-0"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right font-medium" dir="auto">{v}</dd></div>)}
            </dl>
          )}

          {!byBatch && batches.length > 0 && (
            <section>
              <h3 className="text-[14px] font-semibold">Deliveries still on the shelf</h3>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">The oldest one is sold first.</p>
              <ul className="mt-1.5 divide-y divide-border/50">
                {batches.slice(0, 6).map((b, i) => {
                  const each = pnum(b.purchase_price) * (mode === 'gram' ? 1000 : mode === 'carton' ? pnum(p.carton_qty) : 1);
                  const from = b.vendor_name || vendors.find((v) => String(v.id) === String(b.vendor_id))?.name;
                  return (
                    <li key={b.id} className="flex items-center justify-between gap-4 py-2.5">
                      <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{amountText(p, b.quantity_remaining)} left{i === 0 && batches.length > 1 && <span className="ml-2 rounded-full bg-sky-500/12 px-2 py-0.5 text-[11.5px] font-medium text-sky-800 dark:text-sky-300">Selling now</span>}</span>
                        <span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">{b.date_added ? day(b.date_added) : 'No date'}{from && `, from ${from}`}</span></span>
                      {each > 0 && <span className="shrink-0 text-right text-[13.5px] font-medium tabular-nums">{rs2(Math.round(each * 100) / 100)}<span className="block text-[12px] font-normal text-muted-foreground">cost{unit && ` ${unit}`}</span></span>}
                    </li>
                  );
                })}
              </ul>
              {batches.length > 6 && <p className="mt-1 text-[12.5px] text-muted-foreground">and {batches.length - 6} newer</p>}
            </section>
          )}

          <section>
            <h3 className="text-[14px] font-semibold">What moved the stock</h3>
            {moves.length === 0 ? <p className="mt-2 text-[13px] text-muted-foreground">Nothing yet. Sales, purchases and returns of this product show up here.</p> : (
              <ul className="mt-1.5 divide-y divide-border/50">
                {moves.slice(0, limit).map((m, i) => (
                  <li key={i} className="flex items-center justify-between gap-4 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-medium">{m.what}{m.who && <span className="font-normal text-muted-foreground"> {m.what === 'Sold' ? `to ${m.who}` : m.what === 'Bought' ? `from ${m.who}` : `(${m.who})`}</span>}</span>
                      <span className="block text-[12.5px] tabular-nums text-muted-foreground">{when(m.at)}</span>
                    </span>
                    <span className={cn('shrink-0 text-[14px] font-semibold tabular-nums', m.n > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground')}>{m.n > 0 ? '+' : '−'}{amountText(p, m.n)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {moves.length > limit && <button type="button" onClick={() => setLimit((n) => n + 30)} className="h-9 rounded-full border border-border px-4 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Show more</button>}
              {!historyLoaded && <button type="button" disabled={asked} onClick={() => { setAsked(true); ensureFullHistory?.(); }} className="h-9 rounded-full px-1 text-[13px] text-muted-foreground underline decoration-foreground/25 underline-offset-[3px] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline">{asked ? 'Loading older bills…' : `Only the last ${WINDOW_DAYS} days are here. Load older`}</button>}
            </div>
          </section>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 border-t border-border/70 px-4 py-3 sm:px-5">
          <button type="button" onClick={() => on.remove(p)} className={cn(quiet, 'text-rose-700 hover:bg-rose-500/10 dark:text-rose-400')}><Trash2 size={16} /> Delete</button>
          {!code && <button type="button" onClick={() => on.label(p)} aria-label="Print label" title="Print label" className={cn(quiet, 'ml-auto border border-border hover:bg-muted')}><Tag size={16} /><span className="hidden sm:inline">Label</span></button>}
          <button type="button" onClick={() => on.adjust(p)} className={cn(quiet, code && 'ml-auto', 'border border-border hover:bg-muted')}><SlidersHorizontal size={16} /> Adjust<span className="-ml-1 hidden sm:inline">stock</span></button>
          <button type="button" onClick={() => on.edit(p)} className={cn(quiet, 'flex-1 bg-gradient-to-br from-sky-500 to-blue-600 px-6 font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.9)] hover:brightness-[1.07] sm:flex-none')}><PencilLine size={16} /> Edit</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
