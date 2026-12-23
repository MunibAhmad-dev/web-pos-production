import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, FileSpreadsheet, TriangleAlert, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { rs2 } from '@/components/sales/pos/lines';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { repriceLots, wholeStockEvents } from '@/desktop/pharmacy';
import { localStamp } from '@/lib/customerAccount';
import { cn } from '@/lib/utils';
import { pnum } from './info';
import { IMPORT_FIELDS, downloadTemplate, guessColumns, readRows, readWorkbook } from './excel';

const STEPS = ['Choose a file', 'Match the columns', 'Check and save'];
const main = 'h-12 rounded-[16px] bg-gradient-to-br from-sky-500 to-blue-600 px-7 text-[14.5px] font-semibold text-white shadow-[0_14px_28px_-16px_rgba(37,99,235,0.95)] outline-none transition-[filter] hover:brightness-[1.07] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45';
const side = 'inline-flex h-12 items-center justify-center gap-2 rounded-[16px] border border-border px-5 text-[14px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring';
const n = (x) => x.toLocaleString('en-PK');

function Choice({ name, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13.5px] font-medium">{name}</legend>
      <div className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        {options.map(([k, l, d]) => (
          <label key={k} className={cn('flex cursor-pointer gap-2.5 rounded-[16px] border px-3.5 py-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring', value === k ? 'border-primary bg-primary/[0.07]' : 'border-border hover:bg-muted/50')}>
            <input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-primary" />
            <span><span className="block text-[13.5px] font-medium leading-snug">{l}</span><span className="block text-[12.5px] leading-snug text-muted-foreground">{d}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Importer({ products, wholesaleOn, onClose, onBusy }) {
  const { pushEntity, pushBatch } = useDataStore();
  const { showToast } = useToast();
  const [step, setStep] = useState(0); // 3 = saving, then the result
  const [file, setFile] = useState(null);
  const [columns, setColumns] = useState({});
  const [update, setUpdate] = useState('skip');
  const [stockMode, setStockMode] = useState('keep');
  const [progress, setProgress] = useState(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef(null);
  const now = useRef(products);
  useEffect(() => { now.current = products; }, [products]);

  const open = async (f) => {
    if (!f) return;
    try {
      const { rows, headers } = readWorkbook(/\.csv$/i.test(f.name) ? await f.text() : await f.arrayBuffer());
      if (!rows.length) { showToast('That file has no rows in it', 'error'); return; }
      setFile({ name: f.name, rows, headers }); setColumns(guessColumns(headers)); setStep(1);
    } catch { showToast('Could not read that file. Save it as .xlsx and try again.', 'error'); }
  };
  // One column per field: choosing a field that is already taken moves it
  const match = (header, field) => setColumns((c) => Object.fromEntries(Object.entries({ ...c, [header]: field }).map(([h, f]) => [h, h !== header && f === field && field !== '__skip__' ? '__skip__' : f])));

  const rows = useMemo(() => (step >= 2 && file ? readRows(file.rows, columns, products) : []),
    // The list is fixed while it is being saved, so products it has just added don't turn into "already there"
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [file, columns, step >= 2]);
  const fresh = rows.filter((r) => !r.problem && !r.existing); const known = rows.filter((r) => !r.problem && r.existing); const bad = rows.filter((r) => r.problem);
  const toSave = update === 'update' ? [...fresh, ...known] : fresh;
  const has = (f) => Object.values(columns).includes(f);
  const ready = has('name') && has('price');

  const save = async () => {
    setStep(3); onBusy(true);
    const failed = []; let done = 0; setProgress({ done, total: toSave.length, failed });
    const stamp = localStamp();
    for (const r of toSave) {
      try {
        if (r.existing) {
          // The product as it is at this moment, so a sale made meanwhile keeps its stock change
          const p = now.current.find((x) => String(x.id) === String(r.existing.id)) || r.existing; const was = pnum(p.stock);
          const stock = !r.hasStock || stockMode === 'keep' ? was : stockMode === 'set' ? r.stock : was + r.stock;
          const next = {
            ...p, stock, updated_at: stamp, price: r.price,
            ...(r.purchase_price > 0 && { purchase_price: r.purchase_price }), ...(r.barcode && { barcode: r.barcode }),
            ...(r.carton_qty > 0 && { carton_qty: r.carton_qty }), ...(r.box_qty > 0 && { box_qty: r.box_qty }),
            ...(r.piece_name && { piece_name: r.piece_name }), ...(r.wholesale_price > 0 && { wholesale_price: r.wholesale_price }),
          };
          const moved = Math.round((stock - was) * 1000) / 1000;
          const lots = moved ? await wholeStockEvents(p.id, moved, stamp, { price: next.price, purchase_price: next.purchase_price }) : null; // a medicine's batches follow its stock
          if (moved) {
            await pushBatch([
              { entityType: 'stock_adjustment', operation: 'create', payload: { product_id: p.id, quantity: moved, type: stockMode === 'add' ? 'Received' : 'Correction', reason: stockMode === 'add' ? 'Excel import (added)' : 'Excel import (set to file)', date_created: stamp, created_at: stamp } },
              ...(lots || []).filter((e) => e.entityType !== 'product'),
              { entityType: 'product', operation: 'update', payload: { ...next, ...(lots && { expiry_date: lots.find((e) => e.entityType === 'product')?.payload.expiry_date ?? next.expiry_date }) } },
            ]);
          } else await pushEntity('product', 'update', next);
          const priced = repriceLots(p.id, p.price, next.price);
          if (priced.length) await pushBatch(priced);
        } else {
          await pushEntity('product', 'create', {
            name: r.name, price: r.price, purchase_price: r.purchase_price, stock: r.stock, category: r.category, barcode: r.barcode, unit: r.unit,
            carton_qty: r.carton_qty || 0, box_qty: r.box_qty || 0, piece_name: r.piece_name || 'piece', wholesale_price: r.wholesale_price || null, metadata: {}, created_at: stamp, updated_at: stamp,
          });
        }
      } catch (e) { failed.push(`${r.name}: ${e?.message || 'could not be saved'}`); }
      done += 1; setProgress({ done, total: toSave.length, failed: [...failed] });
    }
    onBusy(false); setProgress({ done, total: toSave.length, failed, finished: true });
  };

  const saving = step === 3 && !progress?.finished;
  const saved = progress ? progress.done - progress.failed.length : 0;

  return (
    <>
      <div className="flex shrink-0 items-start gap-3 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-[20px] font-semibold leading-tight tracking-tight">Import from Excel</DialogTitle>
          <DialogDescription className="mt-1 truncate text-[13px]">{step === 3 ? file?.name : `Step ${step + 1} of 3: ${STEPS[step].toLowerCase()}`}</DialogDescription>
        </div>
        {!saving && <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-7">
        {step === 0 && <>
          <button type="button" onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); open(e.dataTransfer.files?.[0]); }}
            className={cn('flex w-full flex-col items-center rounded-[22px] border-2 border-dashed px-6 py-11 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', over ? 'border-primary bg-primary/[0.07]' : 'border-border hover:border-foreground/25 hover:bg-muted/40')}>
            <span className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"><FileSpreadsheet size={25} aria-hidden="true" /></span>
            <span className="mt-4 text-[15px] font-semibold">Choose an Excel file</span>
            <span className="mt-1 text-[13px] text-muted-foreground">or drop it here. Any column names will do.</span>
          </button>
          <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
          <p className="mt-4 text-center text-[13px] text-muted-foreground">No file yet? <button type="button" onClick={() => downloadTemplate(wholesaleOn)} className="font-medium text-foreground underline decoration-foreground/30 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring">Download an example</button> and fill it in.</p>
        </>}

        {step === 1 && file && (
          <ul className="divide-y divide-border/60 border-y border-border/60">
            {file.headers.map((h) => {
              const sample = file.rows.slice(0, 3).map((r) => String(r[h] ?? '').trim()).filter(Boolean).join(', ');
              const on = columns[h] !== '__skip__';
              return (
                <li key={h} className="grid grid-cols-2 items-center gap-4 py-2.5">
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{h}</span><span className="block truncate text-[12.5px] text-muted-foreground">{sample || 'Empty'}</span></span>
                  <span className={cn('relative block h-10 rounded-[13px] border', on ? 'border-emerald-500/50 bg-emerald-500/[0.07]' : 'border-border text-muted-foreground')}>
                    <select aria-label={`What is “${h}”?`} value={columns[h]} onChange={(e) => match(h, e.target.value)} className="h-full w-full appearance-none rounded-[13px] bg-transparent pl-3 pr-8 text-[13.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring [&>option]:bg-popover [&>option]:text-foreground">
                      <option value="__skip__">Leave out</option>
                      {IMPORT_FIELDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <p className="text-[13.5px] text-muted-foreground">
              <b className="font-semibold text-foreground">{n(fresh.length)}</b> new
              {known.length > 0 && <>, <b className="font-semibold text-foreground">{n(known.length)}</b> you already have</>}
              {bad.length > 0 && <>, <b className="font-semibold text-rose-700 dark:text-rose-400">{n(bad.length)}</b> can’t be used</>}
            </p>
            {known.length > 0 && <Choice name={`The ${n(known.length)} you already have`} value={update} onChange={setUpdate} options={[['skip', 'Leave them alone', 'Only add the new ones'], ['update', 'Update prices', 'Selling and cost price from the file']]} />}
            {known.length > 0 && update === 'update' && has('stock') && <Choice name="Their stock" value={stockMode} onChange={setStockMode} options={[['keep', 'Keep what I have', 'Only prices change'], ['set', 'Use the file’s count', 'The file has the real count'], ['add', 'Add the file’s count', 'The file is a delivery']]} />}
            <ul className="max-h-[300px] divide-y divide-border/50 overflow-y-auto rounded-[18px] border border-border">
              {[...bad, ...fresh, ...known].slice(0, 300).map((r) => {
                const skipped = r.existing && !r.problem && update === 'skip';
                return (
                  <li key={r.key} className={cn('flex items-center justify-between gap-4 px-4 py-2.5', skipped && 'opacity-60')}>
                    <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{r.name || 'No name'}</span><span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">{[r.purchase_price > 0 && `Cost ${rs2(r.purchase_price)}`, r.hasStock && `${n(r.stock)} in stock`].filter(Boolean).join(', ') || 'No cost or stock'}</span></span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[13.5px] font-semibold tabular-nums">{r.price > 0 ? rs2(r.price) : 'No price'}</span>
                      <span className={cn('block text-[12px] font-medium', r.problem ? 'text-rose-700 dark:text-rose-400' : r.existing ? 'text-muted-foreground' : 'text-emerald-700 dark:text-emerald-400')}>{r.problem || (!r.existing ? 'New' : skipped ? 'Left alone' : pnum(r.existing.price) !== r.price ? `was ${rs2(r.existing.price)}` : 'Same price')}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            {rows.length > 300 && <p className="text-[12.5px] text-muted-foreground">Showing the first 300 of {n(rows.length)}.</p>}
          </div>
        )}

        {step === 3 && progress && (
          <div className="flex flex-col items-center py-6 text-center" role="status">
            <span className={cn('flex h-14 w-14 items-center justify-center rounded-[18px]', saving ? 'bg-muted text-muted-foreground' : progress.failed.length ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300')}>
              {saving ? <FileSpreadsheet size={25} /> : progress.failed.length ? <TriangleAlert size={25} /> : <Check size={26} />}
            </span>
            <p className="mt-4 text-[16px] font-semibold">{saving ? `Saving ${n(progress.done)} of ${n(progress.total)}` : `${n(saved)} product${saved === 1 ? '' : 's'} saved`}</p>
            {saving && <p className="mt-1 text-[13px] text-muted-foreground">Keep this page open until it finishes.</p>}
            <div className="mt-5 h-2 w-full max-w-[320px] overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-blue-600 transition-[width] duration-200 dark:bg-blue-500" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} /></div>
            {progress.failed.length > 0 && (
              <div className="mt-5 w-full rounded-[16px] bg-rose-500/10 px-4 py-3 text-left text-[13px] text-rose-800 dark:text-rose-300">
                <p className="font-semibold">{n(progress.failed.length)} didn’t save</p>
                <ul className="mt-1 max-h-32 overflow-y-auto">{progress.failed.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </div>

      {step > 0 && !saving && (
        <div className="flex shrink-0 items-center gap-3 border-t border-border/70 px-5 py-3.5 sm:px-7">
          {step < 3 && <button type="button" onClick={() => setStep(step - 1)} className={side}><ArrowLeft size={16} aria-hidden="true" /> Back</button>}
          {step === 1 && !ready && <p className="hidden min-w-0 text-[12.5px] text-muted-foreground sm:block">Match at least the name and the selling price.</p>}
          {step === 1 && <button type="button" onClick={() => setStep(2)} disabled={!ready} className={cn(main, 'ml-auto')}>Continue</button>}
          {step === 2 && <button type="button" onClick={save} disabled={!toSave.length} className={cn(main, 'ml-auto')}>{toSave.length ? `Save ${n(toSave.length)} product${toSave.length === 1 ? '' : 's'}` : 'Nothing to save'}</button>}
          {step === 3 && <button type="button" onClick={onClose} className={cn(main, 'ml-auto')}>Done</button>}
        </div>
      )}
    </>
  );
}

export default function ImportDialog({ open, onClose, ...rest }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[600px]">
        <Importer onClose={onClose} onBusy={setBusy} {...rest} />
      </DialogContent>
    </Dialog>
  );
}
