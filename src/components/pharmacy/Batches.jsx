import { useMemo, useState } from 'react';
import { PencilLine, Plus, TriangleAlert } from 'lucide-react';
import { DatePickerInput, EXPIRY_PRESETS } from '@/desktop/ui/date-picker-input';
import { batchActions } from '@/desktop/pharmacy';
import { useToast } from '@/context/ToastContext';
import { useDataStore } from '@/store/dataStore';
import { parseGs1 } from '@/desktop/lib/gs1';
import { rs2 } from '@/components/sales/pos/lines';
import { byExpiry, daysLeft, expiryDay, isExpired } from '@/lib/pharmacy';
import { cn } from '@/lib/utils';
import ExpiryMark from './ExpiryMark';

const n = (v) => Number(v) || 0;
const box = 'flex h-11 w-full min-w-0 items-center rounded-[14px] border border-border bg-background text-[14.5px] transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15';
const quiet = 'inline-flex h-10 items-center justify-center rounded-[13px] px-4 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/** Scanning the square code on a pack fills in the batch number and the expiry date. */
export function BatchFields({ value, onChange, errors = {}, children }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  const type = (raw) => { const g = parseGs1(raw); onChange(g ? { ...value, no: g.batch || value.no, expiry: g.expiry || value.expiry, gtin: g.gtin } : { ...value, no: raw }); };
  const field = (k, label, input, hint) => (
    <div className="min-w-0"><p className="mb-1.5 truncate text-[13px] font-medium" id={`batch-${k}`}>{label}</p>{input}
      {errors[k] ? <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-rose-700 dark:text-rose-400">{errors[k]}</p> : hint && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{hint}</p>}</div>
  );
  const text = (k, props) => <span className={cn(box, errors[k] && 'border-rose-500')}><input aria-labelledby={`batch-${k}`} autoComplete="off" value={value[k] ?? ''} onChange={(e) => set(k)(e.target.value)}
    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); /* a scanner presses Enter; that must not save half-way */ }} className="h-full w-full min-w-0 rounded-[14px] bg-transparent px-3.5 tabular-nums outline-none placeholder:text-muted-foreground/80" {...props} /></span>;
  const number = (k, props) => text(k, { inputMode: 'decimal', onChange: (e) => set(k)(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')), ...props });
  return (
    <>
      {field('no', 'Batch number', text('no', { onChange: (e) => type(e.target.value), placeholder: 'Type it, or scan the pack' }))}
      {field('expiry', 'Expires', <DatePickerInput aria-label="Expires" value={value.expiry || ''} onChange={set('expiry')} presets={EXPIRY_PRESETS} placeholder="Pick the date" className={cn('h-11 rounded-[14px] border-border bg-background px-3.5 text-[14.5px]', errors.expiry && 'border-rose-500')} />)}
      {children?.({ field, text, number })}
      {field('barcode', 'Barcode of this batch', text('barcode', { placeholder: 'Only if it has its own' }))}
    </>
  );
}

/** Adds a batch, changes one, or (with `loose`) puts stock that has no batch yet into one. */
function Editor({ product, lot, loose = 0, onDone }) {
  const { showToast } = useToast();
  const [v, setV] = useState(() => ({ no: lot?.batch_no || '', expiry: String(lot?.expiry_date || '').slice(0, 10), qty: lot ? String(n(lot.stock)) : loose ? String(loose) : '', sale: String(n(lot?.sale_price) || n(product.price) || ''), barcode: lot?.barcode || '' }));
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  const change = (next) => { setV(next); setErrors({}); setSure(false); };
  const run = async (job, done) => {
    setBusy(true);
    try { await job(); showToast(done); onDone(); } catch (e) { setErrors({ all: e?.message || 'That didn’t save. Try again.' }); setBusy(false); }
  };
  const save = () => {
    const wrong = {};
    if (!v.expiry && !(lot && !lot.expiry_date)) wrong.expiry = 'Pick the expiry date on the pack';
    if (!lot && !(n(v.qty) > 0)) wrong.qty = 'Enter how many came in';
    setErrors(wrong); if (Object.keys(wrong).length) return;
    run(() => (lot ? batchActions.update(lot.id, v) : loose ? batchActions.start(product.id, v) : batchActions.create(product.id, v)), lot ? 'Batch updated' : 'Batch added');
  };
  return (
    <div className="rounded-[18px] border border-primary/40 bg-primary/[0.03] p-4">
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <BatchFields value={v} onChange={change} errors={errors}>
          {({ field, number }) => <>{field('qty', lot ? 'Left in this batch' : 'How many', number('qty', { placeholder: '0', readOnly: loose > 0 }))}{field('sale', 'Selling price', number('sale', { placeholder: '0' }))}</>}
        </BatchFields>
      </div>
      {v.expiry && isExpired({ expiry_date: v.expiry }) && <p className="mt-3 text-[12.5px] font-medium text-amber-800 dark:text-amber-400">This date has passed, so the sales screen won’t sell it.</p>}
      {errors.all && <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700 dark:text-rose-400">{errors.all}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {lot && <button type="button" disabled={busy} onClick={() => (sure ? run(() => batchActions.remove(lot.id), 'Batch deleted') : setSure(true))} className={cn(quiet, sure ? 'bg-rose-600 font-semibold text-white hover:bg-rose-700' : 'text-rose-700 hover:bg-rose-500/10 dark:text-rose-400')}>{sure ? (n(lot.stock) > 0 ? `Yes, delete it and its ${n(lot.stock).toLocaleString('en-PK')}` : 'Yes, delete it') : 'Delete'}</button>}
        <button type="button" disabled={busy} onClick={onDone} className={cn(quiet, 'ml-auto text-muted-foreground hover:bg-muted hover:text-foreground')}>Back</button>
        <button type="button" disabled={busy} onClick={save} className={cn(quiet, 'bg-foreground px-5 font-semibold text-background hover:opacity-90')}>{busy ? 'Saving…' : lot ? 'Save batch' : 'Add batch'}</button>
      </div>
    </div>
  );
}

/** A medicine's batches: what is left of each, when it expires, and which one sells next. */
export default function Batches({ product: p }) {
  const { list } = useDataStore(); const { showToast } = useToast(); const all = list('product_batch');
  const [editing, setEditing] = useState(null); // a batch id, or 'new'
  const [showEmpty, setShowEmpty] = useState(false); const [busy, setBusy] = useState(false);
  const lots = useMemo(() => all.filter((l) => String(l.product_id) === String(p.id)).sort(byExpiry), [all, p.id]);
  const have = lots.filter((l) => n(l.stock) !== 0); const empty = lots.filter((l) => n(l.stock) === 0);
  const next = have.find((l) => n(l.stock) > 0 && !isExpired(l));
  const total = Math.round(have.reduce((s, l) => s + Math.max(0, n(l.stock)), 0) * 1000) / 1000; const stock = Math.max(0, n(p.stock));
  const loose = Math.max(0, Math.round((stock - total) * 1000) / 1000); // in stock, but in no batch
  const match = async () => { setBusy(true); try { await batchActions.match(p.id); showToast('Batches and stock agree again'); } catch (e) { showToast(e?.message || 'That didn’t save. Try again.', 'error'); } finally { setBusy(false); } };
  const num = (v) => v.toLocaleString('en-PK');
  return (
    <section aria-label="Batches">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="text-[14px] font-semibold">Batches</h3><p className="mt-0.5 text-[12.5px] text-muted-foreground">{have.length ? 'The next one to expire is sold first.' : loose ? 'None yet.' : 'None in stock. Buying it in Purchases adds one too.'}</p></div>
        {!editing && !loose && <button type="button" onClick={() => setEditing('new')} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><Plus size={15} aria-hidden="true" /> Add batch</button>}
      </div>
      {loose > 0 && editing !== 'loose' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] bg-amber-500/12 px-4 py-3 text-[13px] text-amber-950 dark:text-amber-200">
          <TriangleAlert size={16} className="shrink-0" aria-hidden="true" />
          <p className="min-w-[180px] flex-1">{lots.length ? `${num(loose)} of the ${num(stock)} in stock aren’t in any batch.` : `The ${num(stock)} in stock have no batch yet.`} Without one, the sales screen can’t watch their expiry date.</p>
          <button type="button" onClick={() => setEditing('loose')} className="h-9 rounded-full bg-amber-950 px-4 text-[13px] font-semibold text-amber-50 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-amber-200 dark:text-amber-950">Put them in a batch</button>
        </div>
      )}
      {total > stock && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] bg-amber-500/12 px-4 py-3 text-[13px] text-amber-950 dark:text-amber-200">
          <TriangleAlert size={16} className="shrink-0" aria-hidden="true" />
          <p className="min-w-[180px] flex-1">The batches hold {num(total)}, but the stock says {num(n(p.stock))}. Some were sold without coming off a batch.</p>
          <button type="button" disabled={busy} onClick={match} className="h-9 rounded-full bg-amber-950 px-4 text-[13px] font-semibold text-amber-50 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 dark:bg-amber-200 dark:text-amber-950">{busy ? 'Saving…' : 'Take them off'}</button>
        </div>
      )}
      {(editing === 'new' || (editing === 'loose' && loose > 0)) && <div className="mt-3"><Editor key={editing} product={p} loose={editing === 'loose' ? loose : 0} onDone={() => setEditing(null)} /></div>}
      <ul className="mt-1.5 divide-y divide-border/50">
        {[...have, ...(showEmpty ? empty : [])].map((l) => (
          <li key={l.id} className="py-2.5">
            {editing === l.id ? <Editor product={p} lot={l} onDone={() => setEditing(null)} /> : (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] font-medium"><span className="truncate">{l.batch_no || 'No batch number'}</span>
                    {l === next && have.length > 1 && <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11.5px] leading-4 text-emerald-800 dark:text-emerald-300">Sells next</span>}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] tabular-nums text-muted-foreground">{l.expiry_date && <span>{expiryDay(l.expiry_date)}</span>}<ExpiryMark days={daysLeft(l.expiry_date)} /></p>
                </div>
                <p className="shrink-0 text-right text-[13.5px] font-medium tabular-nums">{num(n(l.stock))} left<span className="block text-[12px] font-normal text-muted-foreground">{rs2(n(l.sale_price) || p.price)} each</span></p>
                <button type="button" onClick={() => setEditing(l.id)} aria-label={`Change batch ${l.batch_no || ''}`} title="Change this batch" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><PencilLine size={15} /></button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {empty.length > 0 && <button type="button" onClick={() => setShowEmpty((v) => !v)} className="mt-1 h-9 rounded-full text-[13px] text-muted-foreground underline decoration-foreground/25 underline-offset-[3px] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{showEmpty ? 'Hide' : 'Show'} {empty.length} finished {empty.length === 1 ? 'batch' : 'batches'}</button>}
    </section>
  );
}
