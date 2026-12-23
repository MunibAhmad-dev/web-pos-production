import { useState } from 'react';
import { ChevronDown, Minus, Plus, X } from 'lucide-react';
import { EXPIRY_TONE, toneOfDays } from '@/components/pharmacy/ExpiryMark';
import { daysLeft, expiryDay } from '@/lib/pharmacy';
import { cn } from '@/lib/utils';
import { pluralWord, rs2 } from './lines';

function Stepper({ value, onDec, onInc, onSet, decimal = false, label }) {
  const [draft, setDraft] = useState(null);
  const btn = 'inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div className="inline-flex items-center rounded-full border border-border bg-card">
      <button type="button" onClick={onDec} aria-label={`Less ${label}`} className={btn}><Minus size={13} /></button>
      <input
        aria-label={label}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={draft ?? String(value)}
        onFocus={(e) => { setDraft(String(value)); e.target.select(); }}
        onChange={(e) => { const raw = e.target.value.replace(decimal ? /[^0-9.]/g : /\D/g, ''); setDraft(raw); if (raw !== '' && !raw.endsWith('.')) onSet(Number(raw)); }}
        onBlur={() => setDraft(null)}
        className="h-8 w-9 bg-transparent text-center text-[14px] font-semibold tabular-nums outline-none"
      />
      <button type="button" onClick={onInc} aria-label={`More ${label}`} className={btn}><Plus size={13} /></button>
    </div>
  );
}

function PriceInput({ value, onChange, suffix }) {
  const [draft, setDraft] = useState(null);
  const shown = Math.round(value * 100) / 100;
  return (
    <label title="Change the price for this sale" className="inline-flex items-center gap-0.5 text-[12px] text-muted-foreground">
      <span>Rs</span>
      <input
        inputMode="decimal"
        value={draft ?? String(shown)}
        onFocus={(e) => { setDraft(String(shown)); e.target.select(); }}
        onChange={(e) => { const raw = e.target.value.replace(/[^0-9.]/g, ''); setDraft(raw); if (raw !== '' && !raw.endsWith('.')) onChange(Number(raw)); }}
        onBlur={() => setDraft(null)}
        style={{ width: `${Math.max(3, String(draft ?? shown).length) + 1.6}ch` }}
        className="rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[12.5px] font-medium tabular-nums text-foreground underline decoration-border decoration-dotted underline-offset-4 outline-none hover:border-border focus:border-primary focus:bg-background focus:no-underline"
        aria-label="Price"
      />
      <span>{suffix}</span>
    </label>
  );
}

/** Which batch of a medicine is on the line. On the sales screen it opens the list of batches. */
function BatchChip({ line, onBatch }) {
  const text = `${line.batchNo ? `Batch ${line.batchNo}` : 'No batch number'}${line.batchExpiry ? `, expires ${expiryDay(line.batchExpiry)}` : ''}`;
  const look = cn('mt-1 inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium leading-4 tabular-nums', EXPIRY_TONE[line.batchExpiry ? toneOfDays(daysLeft(line.batchExpiry)) : 'ok']);
  if (!onBatch) return <span className={look}><span className="truncate">{text}</span></span>;
  return <button type="button" onClick={() => onBatch(line)} title="Choose another batch" className={cn(look, 'outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125')}><span className="truncate">{text}</span><ChevronDown size={12} className="shrink-0" aria-hidden="true" /></button>;
}

/** One line of the bill: name and amount on top, quantity and price below. */
export default function CartLine({ line, onChange, onRemove, onBatch }) {
  const set = (patch) => onChange(line.key, patch);
  const remaining = line.isCustom ? null : line.stock - line.qty;
  const short = remaining != null && remaining < 0;
  const total = line.unitPrice * line.qty;

  let qtyControl = null;
  let priceSuffix = `/ ${line.unit}`;
  let detail = null;
  if (line.mode === 'wholesale') {
    const cq = line.cartonQty;
    const setParts = (cartons, boxes) => {
      let c = Math.max(0, cartons); let b = Math.max(0, boxes);
      if (b >= cq) { c += Math.floor(b / cq); b %= cq; }
      if (c === 0 && b === 0) return onRemove(line.key);
      set({ cartons: c, boxes: b, qty: c * cq + b });
    };
    priceSuffix = `/ ${line.boxName}`;
    qtyControl = (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5">
          <Stepper label="cartons" value={line.cartons} onDec={() => setParts(line.cartons - 1, line.boxes)} onInc={() => setParts(line.cartons + 1, line.boxes)} onSet={(n) => setParts(n, line.boxes)} />
          <span className="text-[12px] text-muted-foreground">{pluralWord('carton', line.cartons)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Stepper label={line.boxName} value={line.boxes}
            onDec={() => (line.boxes > 0 ? setParts(line.cartons, line.boxes - 1) : line.cartons > 0 && setParts(line.cartons - 1, cq - 1))}
            onInc={() => setParts(line.cartons, line.boxes + 1)} onSet={(n) => setParts(line.cartons, n)} />
          <span className="text-[12px] text-muted-foreground">{pluralWord(line.boxName, line.boxes)}</span>
        </span>
      </div>
    );
    detail = `${line.qty} ${pluralWord(line.boxName, line.qty)}${line.pcsPerBox ? ` of ${line.pcsPerBox}` : ' in all'}`;
  } else if (line.mode === 'gram' || line.mode === 'kg') {
    const kg = line.mode === 'gram' ? line.qty / 1000 : line.qty;
    const setKg = (v) => { const n = Math.max(0, Math.round(v * 1000) / 1000); if (n <= 0) return; set({ qty: line.mode === 'gram' ? Math.round(n * 1000) : n }); };
    priceSuffix = '/ kg';
    qtyControl = (
      <span className="inline-flex items-center gap-1.5">
        <Stepper label="kilograms" decimal value={Math.round(kg * 1000) / 1000} onDec={() => setKg(kg - 0.25)} onInc={() => setKg(kg + 0.25)} onSet={setKg} />
        <span className="text-[12px] text-muted-foreground">kg</span>
      </span>
    );
  } else {
    qtyControl = (
      <Stepper label="quantity" value={line.qty}
        onDec={() => (line.qty > 1 ? set({ qty: line.qty - 1 }) : onRemove(line.key))}
        onInc={() => set({ qty: line.qty + 1 })} onSet={(n) => (n > 0 ? set({ qty: n }) : null)} />
    );
  }

  return (
    <li data-line={line.key} className="border-b border-dashed border-border px-1.5 py-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200 last:border-0 motion-reduce:animate-none">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug">
          <p className="line-clamp-2">{line.name}</p>
          {line.isCustom && <p className="text-[12px] font-medium text-violet-700 dark:text-violet-300">Custom item</p>}
          {line.ownPrice && <p className="text-[12px] font-medium text-sky-700 dark:text-sky-300">Customer’s own price</p>}
          {line.batchId != null && <BatchChip line={line} onBatch={onBatch} />}
        </div>
        <p className="shrink-0 text-[14px] font-semibold leading-snug tabular-nums">{rs2(total)}</p>
        <button type="button" onClick={() => onRemove(line.key)} aria-label={`Remove ${line.name}`}
          className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"><X size={14} /></button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {qtyControl}
        <PriceInput value={line.mode === 'gram' ? line.unitPrice * 1000 : line.unitPrice}
          onChange={(v) => set({ unitPrice: line.mode === 'gram' ? v / 1000 : v })} suffix={priceSuffix} />
        {detail && <span className="text-[12px] text-muted-foreground" title={`${line.cartonQty} per carton`}>{detail}</span>}
      </div>
      {short && (
        <p className="mt-1.5 text-[12px] font-medium text-amber-800 dark:text-amber-400">
          Only {line.mode === 'gram' ? `${(Math.max(0, line.stock) / 1000).toLocaleString('en-PK')} kg` : line.mode === 'kg' ? `${Math.max(0, line.stock)} kg` : `${Math.max(0, line.stock)} ${line.mode === 'wholesale' ? pluralWord(line.boxName, Math.max(0, line.stock)) : line.unit}`} {line.batchId != null ? 'in this batch. The rest comes from the next batch, if there is one.' : 'in stock'}
        </p>
      )}
    </li>
  );
}
