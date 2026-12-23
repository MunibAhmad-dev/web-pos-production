import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DatePicker } from '@/components/form/date-picker';
import { Switch } from '@/components/ui/switch';
import { Segments } from '@/components/invoices/parts';
import { rs2, pluralWord } from '@/components/sales/pos/lines';
import Batches, { BatchFields } from '@/components/pharmacy/Batches';
import { batchesFromStock, firstBatch, repriceLots } from '@/desktop/pharmacy';
import { ready } from '@/desktop/records';
import { parseGs1 } from '@/desktop/lib/gs1';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { localStamp } from '@/lib/customerAccount';
import { cn } from '@/lib/utils';
import { pnum } from './info';

const UNITS = ['pcs', 'kg', 'g', 'box', 'set', 'roll', 'metre', 'litre', 'ml', 'pack', 'dozen', 'strip', 'bottle'];
const PIECES = ['piece', 'pcs', 'jar', 'stick', 'pouch', 'sachet', 'bottle', 'bag', 'unit', 'pack', 'can', 'box', 'bar', 'roll', 'packet'];
const MEDICINE = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Drops', 'Cream', 'Ointment', 'Inhaler', 'Suppository', 'Powder', 'Other'];

const box = 'h-11 w-full min-w-0 rounded-[14px] border border-border bg-background text-[14.5px] outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15';
const withOwn = (options, value) => (value && !options.includes(value) ? [value, ...options] : options);
const money2 = (n) => String(Math.round(n * 100) / 100);

function Field({ label, hint, error, children, className }) {
  return (
    <label className={cn('block min-w-0', className)}>
      <span className="mb-1.5 block truncate text-[13px] font-medium">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1.5 block text-[12.5px] font-medium text-rose-700 dark:text-rose-400">{error}</span>
        : hint && <span className="mt-1.5 block text-[12.5px] text-muted-foreground">{hint}</span>}
    </label>
  );
}
function Text({ lead, tail, error, className, inputRef, ...props }) {
  return (
    <span className={cn(box, 'flex items-center', error && 'border-rose-500', className)}>
      {lead && <span className="shrink-0 pl-3.5 text-[13px] text-muted-foreground">{lead}</span>}
      <input ref={inputRef} autoComplete="off" aria-invalid={!!error || undefined} className={cn('h-full w-full min-w-0 bg-transparent tabular-nums outline-none', lead ? 'pl-1.5' : 'pl-3.5', tail ? 'pr-1.5' : 'pr-3.5')} {...props} />
      {tail && <span className="shrink-0 pr-3.5 text-[13px] text-muted-foreground">{tail}</span>}
    </span>
  );
}
/** Keeps what is being typed ("12."), and only lets numbers in. */
function Num({ value, onChange, minus, ...props }) {
  return <Text inputMode="decimal" value={value ?? ''} onFocus={(e) => e.target.select()}
    onChange={(e) => onChange((minus && e.target.value.trim().startsWith('-') ? '-' : '') + e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))} {...props} />;
}
function Pick({ options, blank, ...props }) {
  return (
    <span className={cn(box, 'relative block')}>
      <select className="h-full w-full appearance-none rounded-[14px] bg-transparent pl-3.5 pr-9 outline-none [&>option]:bg-popover" {...props}>
        {blank != null && <option value="">{blank}</option>}
        {options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    </span>
  );
}
function Check({ label, checked, onChange, className }) {
  return <label className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[13.5px] font-medium', className)}>{label}<Switch checked={checked} onCheckedChange={onChange} /></label>;
}
/** A kind of product with its own extra details, e.g. medicine. */
function Extra({ title, on, onToggle, children }) {
  return (
    <section className="rounded-[18px] border border-border px-4">
      <Check label={title} checked={on} onChange={onToggle} className="min-h-12" />
      {on && <div className="grid gap-x-3 gap-y-4 border-t border-border/60 py-4 sm:grid-cols-2">{children}</div>}
    </section>
  );
}

/** Stock as the shop counts it: kg for weighed items, cartons and loose boxes, or plain pieces. */
const splitStock = (p, mode) => {
  const s = pnum(p.stock); const show = (n) => (n ? String(Math.round(n * 1000) / 1000) : '');
  if (mode === 'carton') { const per = pnum(p.carton_qty); return per > 0 ? [show(Math.trunc(s / per)), show(s % per)] : ['', show(s)]; }
  return [show(mode === 'gram' ? s / 1000 : s), ''];
};
const joinStock = ([a, b], mode, per) => {
  if (mode === 'gram') return Math.round(pnum(a) * 1000 * 1000) / 1000;
  if (mode === 'carton') return pnum(a) * per + pnum(b);
  return pnum(a);
};

function ProductForm({ product, modules, categories, vendors, products, cartonsFirst, onClose, onSaved }) {
  const { pushBatch, nextId, list } = useDataStore();
  const { showToast } = useToast();
  const editing = product.id != null;
  const wholesaleOn = !!modules.wholesale_module_enabled;
  const [f, setF] = useState(() => ({ ...product, purchase_price: pnum(product.purchase_price) || '', price: pnum(product.price) || '', metadata: product.metadata && typeof product.metadata === 'object' ? product.metadata : {} }));
  const [byCarton, setByCarton] = useState(wholesaleOn && (editing ? pnum(product.carton_qty) > 0 : cartonsFirst));
  const weighed = String(f.unit_type || '').toLowerCase() === 'gram';
  const mode = weighed ? 'gram' : byCarton ? 'carton' : f.unit_type === 'kg' ? 'kg' : 'unit';
  const [typedStock, setTypedStock] = useState(null); // null until it is changed here
  const [margin, setMargin] = useState(null); // only while it is being typed
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [more, setMore] = useState(() => !!(product.vendor_id || product.barcode2 || product.urdu_name || product.description || product.metadata?.customFields?.length));
  // Medicines: stock is counted in batches, each with its own expiry date
  const medicine = !!modules.pharmacy_module_enabled && !!f.is_pharmacy;
  const live = editing ? products.find((p) => String(p.id) === String(product.id)) || product : product;
  const hasLots = editing && list('product_batch').some((l) => String(l.product_id) === String(product.id));
  const [first, setFirst] = useState(() => ({ no: '', expiry: String(product.expiry_date || '').slice(0, 10), barcode: '' }));
  const nameRef = useRef(null); const priceRef = useRef(null); const cartonRef = useRef(null);

  const set = (k) => (v) => { setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v })); setErrors((e) => (e[k] ? { ...e, [k]: null } : e)); };

  /** The square code on a medicine pack holds the product code, the batch and the expiry date. */
  const code = (v) => (v?.target ? v.target.value : v);
  const setBarcode = (e) => {
    const pack = parseGs1(code(e)); if (!pack?.gtin) { set('barcode')(code(e)); return; }
    set('barcode')(pack.gtin.replace(/^0+(?=\d{13}$)/, '')); setFirst((b) => ({ ...b, no: pack.batch || b.no, expiry: pack.expiry || b.expiry })); setErrors((x) => ({ ...x, first: null }));
    if (!editing && pack.batch && pack.expiry) set('is_pharmacy')(true); // packs that carry a batch and a date are medicines
  };
  const setBatch = ({ gtin, ...next }) => { setFirst(next); setErrors((x) => ({ ...x, first: null })); if (gtin && !f.barcode) set('barcode')(gtin.replace(/^0+(?=\d{13}$)/, '')); };

  const cost = pnum(f.purchase_price); const price = pnum(f.price);
  const per = Math.trunc(pnum(f.carton_qty)); const pcs = Math.trunc(pnum(f.box_qty));
  // Always what will be saved, also after switching between pieces and cartons
  const stock = (!hasLots && typedStock) || splitStock({ stock: hasLots ? live.stock : product.stock, carton_qty: per }, mode);
  const setPart = (i) => (v) => setTypedStock(i ? [stock[0], v] : [v, stock[1]]);
  const each = price - cost; const pct = price > 0 && cost > 0 ? (each / price) * 100 : null;
  const unitWord = { gram: 'per kg', kg: 'per kg', carton: 'per carton', unit: '' }[mode];
  const piece = f.piece_name || 'piece';

  const typeMargin = (v) => {
    setMargin(v);
    const m = parseFloat(v);
    if (!(m >= 0 && m < 100)) return;
    if (cost > 0) set('price')(money2(Math.round(cost / (1 - m / 100))));
    else if (price > 0) set('purchase_price')(money2(Math.round(price * (1 - m / 100))));
  };

  const twin = useMemo(() => {
    const code = String(f.barcode || '').trim(); const name = String(f.name || '').trim().toLowerCase();
    const others = products.filter((p) => String(p.id) !== String(product.id));
    return { code: code && others.find((p) => [p.barcode, p.barcode2].some((c) => String(c || '').trim() === code)), name: name && others.find((p) => String(p.name || '').trim().toLowerCase() === name) };
  }, [products, product.id, f.barcode, f.name]);

  const custom = Array.isArray(f.metadata?.customFields) ? f.metadata.customFields : [];
  const setCustom = (next) => setF((p) => ({ ...p, metadata: { ...p.metadata, customFields: next } }));

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const wrong = {};
    if (!String(f.name || '').trim()) wrong.name = 'Give the product a name';
    if (byCarton && !weighed && per <= 0) wrong.carton_qty = 'How many boxes are in one carton?';
    if (!(price > 0)) wrong.price = 'Enter a selling price';
    if (medicine && !hasLots && !(editing && product.is_pharmacy) && joinStock(stock, mode, per) > 0 && !first.expiry) wrong.first = 'Pick the expiry date on the pack';
    setErrors(wrong);
    if (Object.keys(wrong).length) { if (wrong.first && Object.keys(wrong).length === 1) document.getElementById('first-batch')?.scrollIntoView({ block: 'center' }); else (wrong.name ? nameRef : wrong.carton_qty ? cartonRef : priceRef).current?.focus(); return; }
    setSaving(true);
    // A sale may have moved the stock while this window was open, so start from the product as it is now
    const now = localStamp(); const latest = editing ? products.find((p) => String(p.id) === String(product.id)) || product : null;
    const text = (v) => String(v || '').trim(); const opt = (v) => (v != null && v !== '' ? Number(v) : null);
    const data = {
      name: text(f.name), price, purchase_price: cost,
      stock: editing && (hasLots || !typedStock) ? pnum(latest.stock) : joinStock(stock, mode, per),
      category: text(f.category), barcode: text(f.barcode), barcode2: text(f.barcode2), unit: text(f.unit), description: text(f.description),
      vendor_id: f.vendor_id || null, metadata: f.metadata || {}, urdu_name: text(f.urdu_name) || null,
      is_bakery: f.is_bakery ? 1 : 0, expiry_date: (hasLots ? latest.expiry_date : medicine ? first.expiry : f.expiry_date) || null, production_date: f.production_date || null, weight_value: opt(f.weight_value), unit_type: f.unit_type || 'piece',
      price_per_kg: opt(f.price_per_kg), auto_price_by_weight: f.auto_price_by_weight ? 1 : 0,
      is_dry_fruit: f.is_dry_fruit ? 1 : 0, quality_grade: f.quality_grade || null, country_of_origin: f.country_of_origin || null, dry_fruit_category: f.dry_fruit_category || null,
      // With cartons switched off for the shop these are left exactly as they were
      carton_qty: wholesaleOn ? (byCarton ? per : 0) : pnum(f.carton_qty), box_qty: wholesaleOn ? (byCarton ? pcs : 0) : pnum(f.box_qty),
      piece_name: text(f.piece_name) || 'piece', wholesale_price: opt(f.wholesale_price),
      brand: f.brand || null, wastage_percent: opt(f.wastage_percent) || 0,
      is_pharmacy: f.is_pharmacy ? 1 : 0, generic_name: f.generic_name || null, strength: f.strength || null, medicine_type: f.medicine_type || null, manufacturer: f.manufacturer || null, requires_prescription: f.requires_prescription ? 1 : 0,
    };
    try {
      const saved = editing ? { ...latest, ...data, id: product.id, updated_at: now } : { ...data, id: nextId(), created_at: now, updated_at: now };
      let lots = editing && hasLots ? repriceLots(product.id, latest.price, saved.price) : [];
      if (medicine && !hasLots && data.stock > 0 && (first.expiry || !editing)) {
        if (editing) { await ready(); lots = batchesFromStock(saved, first, now); } else lots = firstBatch(saved, first, now);
      }
      await pushBatch([{ entityType: 'product', operation: editing ? 'update' : 'create', payload: saved }, ...lots]);
      const priced = hasLots ? lots.length : 0;
      showToast(!editing ? 'Product added' : priced ? `Product updated. ${priced === 1 ? 'One batch' : `${priced} batches`} at the old price now sell${priced === 1 ? 's' : ''} at ${rs2(price)}.` : 'Product updated');
      onSaved?.(); onClose();
    } catch (err) { showToast(err?.message || 'Could not save the product', 'error'); setSaving(false); }
  };

  const date = (k) => <DatePicker value={f[k] || ''} onChange={set(k)} className="h-11 rounded-[14px] bg-background text-[14.5px]" />;
  const stockHint = hasLots ? 'This is what its batches hold. Change it under Batches.' : editing && pnum(product.stock) < 0 && !typedStock ? 'More were sold than you had. Enter what is on the shelf now.' : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-start gap-3 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        <div className="min-w-0 flex-1">
          <DialogTitle className="truncate text-[20px] font-semibold leading-tight tracking-tight">{editing ? 'Edit product' : 'Add a product'}</DialogTitle>
          <DialogDescription className="mt-1 truncate text-[13px]">{editing ? product.name : 'A name and a selling price are enough to start selling it.'}</DialogDescription>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-1 sm:px-7">
        <Field label="Name" error={errors.name} hint={twin.name ? `You already have a product called “${twin.name.name}”.` : undefined}>
          <Text id="product-name" inputRef={nameRef} error={errors.name} value={f.name || ''} onChange={set('name')} placeholder="e.g. Lux Soap 3-pack" className="h-12 text-[16px]" disabled={saving} />
        </Field>

        {wholesaleOn && !weighed && (
          <div>
            <p className="mb-1.5 text-[13px] font-medium">How do you sell it?</p>
            <Segments label="How do you sell it?" options={[['piece', 'By the piece'], ['carton', 'By the carton']]} value={byCarton ? 'carton' : 'piece'} onChange={(v) => setByCarton(v === 'carton')} className="w-fit" />
            {byCarton && (
              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
                <Field label="Boxes in a carton" error={errors.carton_qty}><Num inputRef={cartonRef} error={errors.carton_qty} value={f.carton_qty || ''} onChange={set('carton_qty')} placeholder="e.g. 24" /></Field>
                <Field label={`${pluralWord(piece, 2).replace(/^./, (c) => c.toUpperCase())} in a box`}><Num value={f.box_qty || ''} onChange={set('box_qty')} placeholder="Optional" /></Field>
                <Field label="One piece is called"><Pick options={withOwn(PIECES, f.piece_name)} value={piece} onChange={set('piece_name')} /></Field>
              </div>
            )}
          </div>
        )}

        <div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[1fr_1fr_112px]">
            <Field label={`Cost price ${unitWord}`}><Num lead="Rs" value={f.purchase_price} onChange={(v) => { setMargin(null); set('purchase_price')(v); }} placeholder="0" disabled={saving} /></Field>
            <Field label={`Selling price ${unitWord}`} error={errors.price}><Num lead="Rs" inputRef={priceRef} error={errors.price} value={f.price} onChange={(v) => { setMargin(null); set('price')(v); }} placeholder="0" className="font-semibold" disabled={saving} /></Field>
            <Field label="Margin" className="col-span-2 sm:col-span-1"><Num tail="%" value={margin ?? (pct != null ? String(Math.round(pct * 10) / 10) : '')} minus={margin == null} onChange={typeMargin} onBlur={() => setMargin(null)} placeholder="0" disabled={saving || !(cost > 0 || price > 0)} /></Field>
          </div>
          {pct != null && (
            <p className={cn('mt-3 rounded-[14px] px-4 py-3 text-[13.5px]', each > 0 ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'bg-rose-500/10 text-rose-800 dark:text-rose-300')} role="status">
              {each > 0 ? <>You earn <b className="font-semibold tabular-nums">{rs2(each)}</b> {mode === 'unit' ? 'on each one' : unitWord}</> : each < 0 ? <>You lose <b className="font-semibold tabular-nums">{rs2(-each)}</b> {mode === 'unit' ? 'on each one' : unitWord}</> : 'You earn nothing at this price'}
              {mode === 'carton' && per > 0 && <span className="block text-[12.5px] opacity-85">One box sells for {rs2(price / per)}{pcs > 0 && `, one ${piece} for ${rs2(price / per / pcs)}`}</span>}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-4">
          {mode === 'carton' ? <>
            <Field label={editing ? 'Cartons in stock' : 'Cartons you have now'} hint={stockHint}><Num minus value={stock[0]} onChange={setPart(0)} placeholder="0" disabled={saving || hasLots} /></Field>
            <Field label="and loose boxes"><Num minus value={stock[1]} onChange={setPart(1)} placeholder="0" disabled={saving || hasLots} /></Field>
          </> : <>
            <Field label={editing ? 'In stock' : 'How many you have now'} hint={stockHint}><Num minus tail={mode === 'unit' ? (f.unit && f.unit !== 'pcs' ? f.unit : undefined) : 'kg'} value={stock[0]} onChange={setPart(0)} placeholder="0" disabled={saving || hasLots} /></Field>
            {weighed ? <span /> : <Field label="Unit"><Pick blank="Not set" options={withOwn(UNITS, f.unit)} value={f.unit || ''} onChange={set('unit')} disabled={saving} /></Field>}
          </>}
          <Field label="Category"><Text value={f.category || ''} onChange={set('category')} placeholder="e.g. Grocery" list="product-categories" disabled={saving} /></Field>
          <datalist id="product-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <Field label="Barcode" hint={twin.code ? `“${twin.code.name}” already has this barcode.` : undefined}>
            {/* A scanner presses Enter after the code; that shouldn't save the product half-way */}
            <Text value={f.barcode || ''} onChange={modules.pharmacy_module_enabled ? setBarcode : set('barcode')} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="Scan or type" disabled={saving} />
          </Field>
        </div>

        {modules.pharmacy_module_enabled && (
          <Extra title="This is a medicine" on={!!f.is_pharmacy} onToggle={set('is_pharmacy')}>
            <Field label="Generic name"><Text value={f.generic_name || ''} onChange={set('generic_name')} placeholder="e.g. Paracetamol" /></Field>
            <Field label="Strength"><Text value={f.strength || ''} onChange={set('strength')} placeholder="e.g. 500mg" /></Field>
            <Field label="Type"><Pick blank="Not set" options={withOwn(MEDICINE, f.medicine_type)} value={f.medicine_type || ''} onChange={set('medicine_type')} /></Field>
            <Field label="Made by"><Text value={f.manufacturer || ''} onChange={set('manufacturer')} placeholder="e.g. GSK" /></Field>
            <Check label="Needs a prescription" checked={!!f.requires_prescription} onChange={set('requires_prescription')} className="self-end" />
            {!hasLots && (joinStock(stock, mode, per) > 0 ? (
              <div id="first-batch" className="grid gap-x-3 gap-y-4 border-t border-border/60 pt-4 sm:col-span-2 sm:grid-cols-2">
                <p className="text-[13px] text-muted-foreground sm:col-span-2">{editing ? 'The stock you have goes in as its first batch.' : 'What you have now goes in as its first batch.'} The sales screen sells the next batch to expire first, and never an expired one.</p>
                <BatchFields value={first} onChange={setBatch} errors={{ expiry: errors.first }} />
              </div>
            ) : <p className="self-center text-[13px] text-muted-foreground">When stock comes in, add its batch and expiry date with it.</p>)}
          </Extra>
        )}
        {hasLots && <div className="rounded-[18px] border border-border p-4"><Batches product={live} /></div>}
        {modules.bakery_module_enabled && (
          <Extra title="This is a bakery item" on={!!f.is_bakery} onToggle={set('is_bakery')}>
            <Field label="Sold by"><Pick options={withOwn([['piece', 'Piece'], ['gram', 'Weight (stock in kg)'], ['kg', 'Whole kg'], ['tray', 'Tray']], ['piece', 'gram', 'kg', 'tray'].includes(f.unit_type || 'piece') ? null : f.unit_type)} value={f.unit_type || 'piece'} onChange={set('unit_type')} /></Field>
            <Field label="Weight of one"><Num tail="g" value={f.weight_value ?? ''} onChange={set('weight_value')} placeholder="e.g. 250" /></Field>
            <Field label="Price per kg"><Num lead="Rs" value={f.price_per_kg ?? ''} onChange={set('price_per_kg')} placeholder="0" /></Field>
            <Check label="Work out the price by weight" checked={!!f.auto_price_by_weight} onChange={set('auto_price_by_weight')} className="self-end" />
            <Field label="Made on">{date('production_date')}</Field>
            <Field label="Expires">{date('expiry_date')}</Field>
          </Extra>
        )}
        {modules.dry_fruits_module_enabled && (
          <Extra title="This is dry fruit" on={!!f.is_dry_fruit} onToggle={set('is_dry_fruit')}>
            <Field label="Quality"><Pick blank="Not set" options={withOwn(['Premium', 'Standard', 'Economy'], f.quality_grade)} value={f.quality_grade || ''} onChange={set('quality_grade')} /></Field>
            <Field label="Comes from"><Text value={f.country_of_origin || ''} onChange={set('country_of_origin')} placeholder="e.g. Afghanistan" /></Field>
            <Field label="Kind"><Text value={f.dry_fruit_category || ''} onChange={set('dry_fruit_category')} placeholder="e.g. Nuts" list="dry-fruit-kinds" /></Field>
            <datalist id="dry-fruit-kinds">{['Nuts', 'Seeds', 'Berries', 'Dates & Figs', 'Apricots', 'Raisins', 'Mixed'].map((c) => <option key={c} value={c} />)}</datalist>
            <Field label="Wholesale price per kg"><Num lead="Rs" value={f.wholesale_price ?? ''} onChange={set('wholesale_price')} placeholder="0" /></Field>
            <Field label="Brand"><Text value={f.brand || ''} onChange={set('brand')} placeholder="e.g. National" /></Field>
            <Field label="Wastage"><Num tail="%" value={f.wastage_percent ?? ''} onChange={set('wastage_percent')} placeholder="0" /></Field>
          </Extra>
        )}

        <section>
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="inline-flex h-9 items-center gap-1.5 rounded-full text-[13.5px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown size={16} className={cn('transition-transform', more && 'rotate-180')} aria-hidden="true" /> {more ? 'Fewer details' : 'More details'}
          </button>
          {more && (
            <div className="mt-3 grid gap-x-3 gap-y-4 sm:grid-cols-2">
              <Field label="Usual supplier"><Pick blank="Nobody in particular" options={vendors.map((v) => [String(v.id), v.name])} value={f.vendor_id != null ? String(f.vendor_id) : ''} onChange={set('vendor_id')} /></Field>
              <Field label="Second barcode"><Text value={f.barcode2 || ''} onChange={set('barcode2')} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="If it has one" /></Field>
              <Field label="Name in Urdu"><Text dir="auto" value={f.urdu_name || ''} onChange={set('urdu_name')} placeholder="اردو نام" /></Field>
              <Field label="Note"><Text value={f.description || ''} onChange={set('description')} placeholder="Only you see this" /></Field>
              <div className="sm:col-span-2">
                {custom.map((c) => (
                  <div key={c.id} className="mb-2.5 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <Text aria-label="Detail name" value={c.name || ''} placeholder="Colour" onChange={(e) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))} />
                    <Text aria-label="Detail" value={c.value || ''} placeholder="Red" onChange={(e) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, value: e.target.value } : x)))} />
                    <button type="button" onClick={() => setCustom(custom.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.name || 'this detail'}`} className="row-span-2 flex h-11 w-11 items-center justify-center rounded-[14px] text-muted-foreground outline-none hover:bg-rose-500/10 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-ring"><Trash2 size={16} /></button>
                    {(c.notes || c.value) && <Text aria-label="Extra note" className="col-span-2" value={c.notes || ''} placeholder="Extra note, if any" onChange={(e) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, notes: e.target.value } : x)))} />}
                  </div>
                ))}
                <button type="button" onClick={() => setCustom([...custom, { id: `${Date.now()}`, name: '', value: '', notes: '' }])} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><Plus size={15} aria-hidden="true" /> Add your own detail</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="flex shrink-0 gap-2 border-t border-border/70 px-5 py-3.5 sm:justify-end sm:px-7">
        <button type="button" onClick={onClose} disabled={saving} className="h-12 flex-1 rounded-[16px] border border-border px-6 text-[14px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-none">Cancel</button>
        <button type="submit" disabled={saving} className="h-12 flex-[1.6] rounded-[16px] bg-gradient-to-br from-sky-500 to-blue-600 px-8 text-[14.5px] font-semibold text-white shadow-[0_14px_28px_-16px_rgba(37,99,235,0.95)] outline-none transition-[filter] hover:brightness-[1.07] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 sm:flex-none">{saving ? 'Saving…' : editing ? 'Save changes' : 'Add product'}</button>
      </div>
    </form>
  );
}

export default function ProductFormModal({ open, product, onClose, ...rest }) {
  // Keeps the last product while the window fades out
  const [held, setHeld] = useState(product);
  useEffect(() => { if (product) setHeld(product); }, [product]);
  const p = product || held;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} initialFocus={() => window.matchMedia('(pointer: coarse)').matches || document.getElementById('product-name') || true} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[600px]">
        {p && <ProductForm key={p.id ?? 'new'} product={p} onClose={onClose} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}
