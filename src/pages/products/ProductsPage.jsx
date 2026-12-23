import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, Check, ChevronDown, Download, FileSpreadsheet, PackageOpen, PackagePlus, Plus, Search, SearchX, Tags, Upload, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { expiryState, groupLots, isMedicine, readPack } from '@/lib/pharmacy';
import { useDesktopApi } from '@/desktop/records';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { useModuleSettings } from '../../hooks/useModuleSettings';
import { useLowStockThreshold } from '../../hooks/useLowStockThreshold';
import { Segments } from '../../components/invoices/parts';
import BarcodeLabelModal from '../../components/products/BarcodeLabelModal';
import ImportDialog from '../../components/products/ImportDialog';
import Insights from '../../components/products/Insights';
import Inventory from '../../components/products/Inventory';
import ProductDialog from '../../components/products/ProductDialog';
import ProductFormModal from '../../components/products/ProductFormModal';
import ProductList from '../../components/products/ProductList';
import StockAdjustDialog from '../../components/products/StockAdjustDialog';
import ShelfSummary from '../../components/products/ShelfSummary';
import { exportProducts } from '../../components/products/excel';
import { SORTERS, SORTS, STOCK_FILTERS, amountText, costProblem, groupBatches, pnum, stockState } from '../../components/products/info';

const NO_CATEGORY = '(none)';
const MEDICINE_FILTERS = [['soon', 'Expiring soon'], ['expired', 'Expired']];
const VIEWS = [['list', 'All products'], ['inventory', 'Inventory'], ['insights', 'What sells']];
const field = 'border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]';

function Nothing({ any, filter, search, onReset, onAdd, onImport }) {
  const allGood = any && !search && filter === 'cost';
  const Icon = allGood ? Check : any ? SearchX : PackageOpen;
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <span className={cn('flex h-14 w-14 items-center justify-center rounded-[18px]', allGood ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground')}><Icon size={24} aria-hidden="true" /></span>
      <p className="mt-4 text-[15px] font-semibold">{allGood ? 'No cost problems' : any ? 'No products found' : 'Put your first product on the shelf'}</p>
      <p className="mt-1 max-w-[320px] text-[13px] text-muted-foreground">{allGood ? 'Every product here costs less than it sells for.' : !any ? 'Add products one by one, or bring your whole list in from Excel.' : search ? `Nothing matches “${search}” with these filters.` : 'No product matches these filters.'}</p>
      {any ? <button type="button" onClick={onReset} className="mt-5 h-10 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring">Show all products</button> : (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onAdd} className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring"><Plus size={16} aria-hidden="true" /> Add a product</button>
          <button type="button" onClick={onImport} className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><Upload size={16} aria-hidden="true" /> Import from Excel</button>
        </div>
      )}
    </div>
  );
}

/** A quiet button that opens a list to choose one thing from. */
function Chooser({ icon: Icon, label, value, options, onChange, active }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={
        <button type="button" aria-label={`${label}: ${options.find(([k]) => k === value)?.[1]}`} className={cn('inline-flex h-9 max-w-[200px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
          <Icon size={15} className="shrink-0" aria-hidden="true" /><span className="truncate">{options.find(([k]) => k === value)?.[1]}</span><ChevronDown size={14} className="shrink-0 opacity-70" aria-hidden="true" />
        </button>
      } />
      <DropdownMenuContent align="end" className="max-h-[320px] w-60 overflow-y-auto">
        {options.map(([k, l, n]) => (
          <DropdownMenuItem key={k} onClick={() => onChange(k)} className="h-9 px-2.5">
            <span className={cn('min-w-0 flex-1 truncate', value === k && 'font-semibold')}>{l}</span>
            {n != null && <span className="tabular-nums text-muted-foreground">{n.toLocaleString('en-PK')}</span>}
            {value === k && <Check aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function ProductsPage() {
  const navigate = useNavigate();
  const { list, pushEntity } = useDataStore();
  const { showToast } = useToast();
  const { modules } = useModuleSettings();
  const threshold = useLowStockThreshold();
  const wholesaleOn = !!modules.wholesale_module_enabled; const pharmacyOn = !!modules.pharmacy_module_enabled;
  useDesktopApi(); // batches of medicines change by the counter app's rules

  const products = list('product'); const vendors = list('vendor'); const batches = list('inventory_batch'); const lots = list('product_batch');
  const lotsOf = useMemo(() => (pharmacyOn ? groupLots(lots) : new Map()), [pharmacyOn, lots]);
  const medicines = useMemo(() => new Map(pharmacyOn ? products.filter(isMedicine).map((p) => [String(p.id), expiryState(p, lotsOf.get(String(p.id)))]) : []), [pharmacyOn, products, lotsOf]);
  const filters = pharmacyOn ? [...STOCK_FILTERS, ...MEDICINE_FILTERS] : STOCK_FILTERS;

  // The open view is in the address, so links and the back button can reach it
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some(([k]) => k === params.get('view')) ? params.get('view') : 'list';
  const setView = (v) => { if (v !== view) setParams(v === 'list' ? {} : { view: v }); };
  const [period, setPeriod] = useState('30');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim().toLowerCase());
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('name');
  const [shown, setShown] = useState(60);
  // Links from the dashboard and the bell open one product
  const [selectedId, setSelectedId] = useState(() => params.get('product'));
  const [open, setOpen] = useState(() => !!params.get('product'));
  const linked = params.get('product'); const wanted = params.get('stock');
  useEffect(() => {
    if (linked) { setSelectedId(linked); setOpen(true); }
    if (MEDICINE_FILTERS.some(([k]) => k === wanted)) { setFilter(wanted); setSearch(''); setCategory(''); }
    if (linked || wanted) setParams({}, { replace: true });
  }, [linked, wanted, setParams]);
  const [form, setForm] = useState(null); // the product being edited, {} for a new one
  const [label, setLabel] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [adjusting, setAdjusting] = useState(null); // { product }, or { product: null } to choose one first
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);

  const problems = useMemo(() => {
    const by = groupBatches(batches); const m = new Map();
    for (const p of products) { const why = costProblem(p, by); if (why) m.set(String(p.id), why); }
    return m;
  }, [products, batches]);
  const noCost = useMemo(() => products.filter((p) => !(pnum(p.purchase_price) > 0) && pnum(p.stock) > 0).length, [products]);

  const categories = useMemo(() => {
    const m = new Map();
    for (const p of products) { const k = p.category || NO_CATEGORY; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].sort((a, b) => (a[0] === NO_CATEGORY) - (b[0] === NO_CATEGORY) || a[0].localeCompare(b[0]));
  }, [products]);
  const index = useMemo(() => new Map(products.map((p) => [p, [p.name, p.barcode, p.barcode2, p.category, p.urdu_name, p.generic_name, p.brand, ...(lotsOf.get(String(p.id)) || []).map((l) => l.batch_no)].filter(Boolean).join(' ').toLowerCase()])), [products, lotsOf]);

  const matches = useCallback((p, k) => {
    if (k === 'all') return true;
    if (k === 'cost') return problems.has(String(p.id));
    if (k === 'soon' || k === 'expired') { const m = medicines.get(String(p.id)); return !!m && (k === 'soon' ? m.state === 'soon' : m.someExpired); }
    const { state } = stockState(p, threshold);
    return k === 'ok' ? state === 'ok' || state === 'low' : state === k;
  }, [problems, threshold, medicines]);
  // Everything but the stock filter: the counts on the filter buttons come from here
  const inView = useMemo(() => products.filter((p) => (!category || (p.category || NO_CATEGORY) === category) && (!q || index.get(p)?.includes(q))), [products, category, q, index]);
  const counts = useMemo(() => Object.fromEntries([...STOCK_FILTERS, ...MEDICINE_FILTERS].map(([k]) => [k, inView.filter((p) => matches(p, k)).length])), [inView, matches]);
  const rows = useMemo(() => inView.filter((p) => matches(p, filter)).sort(SORTERS[sort]), [inView, matches, filter, sort]);
  useEffect(() => setShown(60), [q, category, filter, sort]);

  const reset = () => { setSearch(''); setCategory(''); setFilter('all'); };
  const selected = useMemo(() => products.find((p) => String(p.id) === String(selectedId)) || null, [products, selectedId]);
  const at = open && view === 'list' ? rows.findIndex((p) => String(p.id) === String(selectedId)) : -1;
  const on = { open: (p) => { setSelectedId(p.id); setOpen(true); }, edit: setForm, label: setLabel, remove: setRemoving, adjust: (p) => setAdjusting({ product: p }) };

  const scan = (e) => {
    if (e.key !== 'Enter') return;
    const code = search.trim().toLowerCase(); if (!code) return;
    const hit = products.find((p) => [p.barcode, p.barcode2].some((c) => String(c || '').trim().toLowerCase() === code)) || (pharmacyOn && readPack(search, products, lots)?.product) || (rows.length === 1 && q === code ? rows[0] : null);
    if (hit) on.open(hit);
  };

  const doExport = () => {
    if (!products.length) { showToast('There are no products to export yet', 'error'); return; }
    exportProducts(products, wholesaleOn);
    showToast(`${products.length.toLocaleString('en-PK')} products exported`);
  };
  const doRemove = async () => {
    const p = removing; if (!p || busy) return;
    setBusy(true);
    try { await pushEntity('product', 'delete', { id: p.id }); showToast('Product deleted'); setOpen(false); setRemoving(null); }
    catch (e) { showToast(e?.message || 'Could not delete the product', 'error'); }
    finally { setBusy(false); }
  };

  const pickCategory = (k) => setCategory((c) => (c === (k || NO_CATEGORY) ? '' : k || NO_CATEGORY));

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 pb-10">
      <div className="flex gap-2.5">
        <label className={cn('flex h-12 min-w-0 flex-1 items-center rounded-[18px] pl-4 pr-2 transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15', field)}>
          <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); if (view === 'insights') setView('list'); }} onKeyDown={scan} placeholder="Search or scan" aria-label="Search products" className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ellipsis placeholder:text-muted-foreground" />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={16} /></button>}
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger render={
            <button type="button" className={cn('inline-flex h-12 shrink-0 items-center gap-2 rounded-[18px] px-4 text-[14px] font-semibold outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring', field)}>
              <FileSpreadsheet size={17} aria-hidden="true" /><span className="sr-only md:not-sr-only">Excel</span>
            </button>
          } />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => setImporting(true)} className="h-10 px-2.5"><Upload /> Import from Excel</DropdownMenuItem>
            <DropdownMenuItem onClick={doExport} className="h-10 px-2.5"><Download /> Export to Excel</DropdownMenuItem>
            {wholesaleOn && <DropdownMenuItem onClick={() => navigate('/wholesale')} className="h-10 px-2.5"><Tags /> Wholesale price list</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" onClick={() => setForm({ metadata: {} })} className="inline-flex h-12 shrink-0 items-center gap-2 rounded-[18px] bg-gradient-to-br from-sky-500 to-blue-600 px-4 text-[14px] font-semibold text-white shadow-[0_14px_28px_-16px_rgba(37,99,235,0.95)] outline-none transition-[filter] hover:brightness-[1.07] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:px-5">
          <PackagePlus size={18} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Add product</span>
        </button>
      </div>

      {products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
          <Segments label="View" options={VIEWS} value={view} onChange={setView} />
          {view === 'insights' && <Segments label="Period" options={[['30', '30 days'], ['90', '90 days'], ['all', 'All time']]} value={period} onChange={setPeriod} />}
        </div>
      )}

      {view === 'insights' && products.length > 0 ? <Insights products={products} onOpen={on.open} period={period} />
        : view === 'inventory' && products.length > 0 ? <Inventory products={products} vendors={vendors} q={q} search={search.trim()} matchesSearch={(p) => index.get(p)?.includes(q)} threshold={threshold} on={on} onClearSearch={() => setSearch('')} /> : <>
        {products.length > 0 && <ShelfSummary products={products} category={category === NO_CATEGORY ? '' : category} onCategory={pickCategory} noCost={noCost} onNoCost={() => { reset(); setFilter('cost'); }} />}

        <section aria-label="Products" className={cn('overflow-hidden rounded-[24px]', field)}>
          {products.length > 0 && (
            <div className="flex flex-col gap-x-3 gap-y-1 px-3 py-3 xl:flex-row xl:items-center">
              <div role="radiogroup" aria-label="Stock" className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
                {filters.filter(([k]) => !['oversold', 'soon', 'expired'].includes(k) || counts[k] > 0 || filter === k).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}
                    className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', filter === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                    {l} <span className="ml-0.5 tabular-nums opacity-65">{counts[k].toLocaleString('en-PK')}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-1 xl:ml-auto">
                <Chooser icon={Tags} label="Category" value={category} active={!!category} onChange={setCategory} options={[['', 'All categories', products.length], ...categories.map(([k, n]) => [k, k === NO_CATEGORY ? 'No category' : k, n])]} />
                <Chooser icon={ArrowDownWideNarrow} label="Order" value={sort} active={sort !== 'name'} onChange={setSort} options={SORTS} />
              </div>
            </div>
          )}
          <ProductList rows={rows} shown={shown} onMore={() => setShown((n) => n + 60)} on={on} threshold={threshold} problems={problems} showProblems={filter === 'cost'} medicines={medicines}
            empty={<Nothing any={products.length > 0} filter={filter} search={search.trim()} onReset={reset} onAdd={() => setForm({ metadata: {} })} onImport={() => setImporting(true)} />} />
        </section>
      </>}

      {/* The product steps aside while one of its actions is open, then comes back with the new figures */}
      <ProductDialog product={selected} open={open && !!selected && !form && !label && !removing && !adjusting} onClose={() => setOpen(false)} on={on} threshold={threshold} vendors={vendors} problem={selected && problems.get(String(selected.id))}
        onPrev={at > 0 ? () => setSelectedId(rows[at - 1].id) : undefined} onNext={at >= 0 && at < rows.length - 1 ? () => setSelectedId(rows[at + 1].id) : undefined} />
      <ProductFormModal open={!!form} product={form} onClose={() => setForm(null)} modules={modules} categories={categories.map(([k]) => k).filter((k) => k !== NO_CATEGORY)} vendors={vendors} products={products}
        cartonsFirst={products.filter((p) => pnum(p.carton_qty) > 0).length > products.length / 2} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} products={products} wholesaleOn={wholesaleOn} />
      <StockAdjustDialog open={!!adjusting} product={adjusting?.product || null} products={products} threshold={threshold} onClose={() => setAdjusting(null)} />
      {label && <BarcodeLabelModal product={label} onClose={() => setLabel(null)} />}

      <Dialog open={!!removing} onOpenChange={(v) => !v && !busy && setRemoving(null)}>
        <DialogContent className="gap-0 rounded-[26px] p-6 sm:max-w-[400px]">
          <DialogTitle className="pr-8 text-[18px] font-semibold tracking-tight">Delete this product?</DialogTitle>
          <DialogDescription className="mt-2 text-[13.5px] leading-relaxed">It leaves your product list and the New sale page. Bills you already made keep it. You can’t undo this.</DialogDescription>
          {removing && <p className="mt-4 flex justify-between gap-4 rounded-[14px] bg-muted/60 px-4 py-3 text-[13.5px]"><span className="truncate font-medium">{removing.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{pnum(removing.stock) > 0 ? `${amountText(removing, removing.stock)} in stock` : 'No stock'}</span></p>}
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={() => setRemoving(null)} disabled={busy} className="h-11 flex-1 rounded-[14px] border border-border text-[14px] font-medium hover:bg-muted disabled:opacity-50">Keep it</button>
            <button type="button" onClick={doRemove} disabled={busy} className="h-11 flex-1 rounded-[14px] bg-rose-600 text-[14px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
