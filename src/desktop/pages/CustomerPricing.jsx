import { api } from '../api';
import { useReloadOn } from '../records';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Tag, Plus, Search, Trash2, Pencil, Package, RefreshCw, X, Check, AlertTriangle, Loader2, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { StaffAvatar } from '../components/StaffAvatar';
import { cn } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';

const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');

export default function CustomerPricing() {
    const { addNotification } = useNotifications();

    // ── left: customers ──────────────────────────────────────────────────────
    const [customers, setCustomers] = useState([]);
    const [withPricing, setWithPricing] = useState([]);
    const [customerSearch, setCustomerSearch] = useState('');
    const [listMode, setListMode] = useState('priced');
    const [selected, setSelected] = useState(null);

    // ── right: price list ────────────────────────────────────────────────────
    const [priceList, setPriceList] = useState([]);
    const [priceSearch, setPriceSearch] = useState('');
    const [loading, setLoading] = useState(false);
    const [confirmDel, setConfirmDel] = useState(null);

    // ── add / edit sheet ─────────────────────────────────────────────────────
    const [sheetOpen, setSheetOpen] = useState(false);
    const [editEntry, setEditEntry] = useState(null);
    const [productSearch, setProductSearch] = useState('');
    const [productOptions, setProductOptions] = useState([]);
    const [searchingProducts, setSearchingProducts] = useState(false);
    const [product, setProduct] = useState(null);
    const [customPrice, setCustomPrice] = useState('');
    const [priceNote, setPriceNote] = useState('');
    const [saving, setSaving] = useState(false);

    const started = useRef(false);
    const loadOverview = useCallback(async () => {
        const r = await api.getAllCustomerPriceLists().catch(() => null);
        if (r?.success) {
            setWithPricing(r.data || []);
            // With nobody priced yet, start on "All customers".
            if (!r.data?.length && !started.current) setListMode('all');
            started.current = true;
        }
    }, []);
    useEffect(() => { loadOverview(); }, [loadOverview]);
    useReloadOn(['customer_product_price', 'customer'], loadOverview);

    // Server-side customer search (all customers mode, or any search)
    useEffect(() => {
        const q = customerSearch.trim();
        if (listMode === 'priced' && !q)
            return;
        const t = setTimeout(async () => {
            const r = await api.getCustomers({ search: q || undefined, limit: 60 }).catch(() => null);
            if (r?.success)
                setCustomers(r.data?.customers ?? (Array.isArray(r.data) ? r.data : []));
        }, q ? 250 : 0);
        return () => clearTimeout(t);
    }, [customerSearch, listMode]);

    const countMap = useMemo(() => new Map(withPricing.map(c => [c.customer_id, c.price_count])), [withPricing]);
    const leftRows = useMemo(() => {
        const q = customerSearch.trim().toLowerCase();
        if (listMode === 'priced' && !q)
            return withPricing.map(c => ({ id: c.customer_id, name: c.customer_name, phone: c.phone }));
        if (listMode === 'priced')
            return customers.filter(c => countMap.has(c.id));
        return customers;
    }, [listMode, withPricing, customers, customerSearch, countMap]);

    const loadPriceList = useCallback(async (cid) => {
        setLoading(true);
        try {
            const r = await api.getCustomerPriceList(cid);
            if (r?.success)
                setPriceList(r.data || []);
        }
        finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { if (selected)
        loadPriceList(selected.id);
    else
        setPriceList([]); setConfirmDel(null); }, [selected, loadPriceList]);

    // Product search — uses the paged search (the old call ignored the search text and loaded every product).
    useEffect(() => {
        if (!sheetOpen || editEntry)
            return;
        const q = productSearch.trim();
        if (!q || (product && product.name === q)) {
            setProductOptions([]);
            return;
        }
        setSearchingProducts(true);
        const t = setTimeout(async () => {
            const r = await api.getProductsPage({ search: q, limit: 12 }).catch(() => null);
            setProductOptions(r?.success ? (r.data?.products || []) : []);
            setSearchingProducts(false);
        }, 200);
        return () => { clearTimeout(t); setSearchingProducts(false); };
    }, [productSearch, sheetOpen, editEntry, product]);

    const filtered = useMemo(() => {
        const q = priceSearch.trim().toLowerCase();
        if (!q)
            return priceList;
        return priceList.filter(p => p.product_name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q) || (p.note ?? '').toLowerCase().includes(q));
    }, [priceList, priceSearch]);

    const summary = useMemo(() => {
        const lower = priceList.filter(p => p.price < p.default_price).length;
        const higher = priceList.filter(p => p.price > p.default_price).length;
        const belowCost = priceList.filter(p => Number(p.cost) > 0 && p.price < Number(p.cost)).length;
        const withDefault = priceList.filter(p => p.default_price > 0);
        const avg = withDefault.length ? withDefault.reduce((s, p) => s + (p.price - p.default_price) / p.default_price, 0) / withDefault.length * 100 : 0;
        return { lower, higher, belowCost, avg };
    }, [priceList]);

    const openAdd = () => {
        setEditEntry(null);
        setProduct(null);
        setProductSearch('');
        setProductOptions([]);
        setCustomPrice('');
        setPriceNote('');
        setSheetOpen(true);
    };
    const openEdit = (e) => {
        setEditEntry(e);
        setProduct({ id: e.product_id, name: e.product_name, price: e.default_price, purchase_price: e.cost, barcode: e.barcode, unit_type: e.unit_type });
        setCustomPrice(String(e.price));
        setPriceNote(e.note ?? '');
        setProductSearch(e.product_name);
        setProductOptions([]);
        setSheetOpen(true);
    };
    useEffect(() => {
        if (!sheetOpen)
            return undefined;
        const k = (ev) => { if (ev.key === 'Escape' && !saving)
            setSheetOpen(false); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [sheetOpen, saving]);

    const priceNum = parseFloat(customPrice);
    const cost = Number(product?.purchase_price) || 0;
    const belowCost = !!product && cost > 0 && isFinite(priceNum) && priceNum < cost;

    const save = async () => {
        if (!selected || !product)
            return;
        if (!isFinite(priceNum) || priceNum < 0) {
            addNotification('Price needed', 'Enter a valid price.', 'error');
            return;
        }
        setSaving(true);
        try {
            const r = await api.upsertCustomerPrice({ customer_id: selected.id, product_id: product.id, price: priceNum, note: priceNote.trim() || undefined });
            if (r?.success) {
                addNotification('Price saved', `${selected.name} now pays Rs ${rs(priceNum)} for ${product.name}.`, 'success');
                setSheetOpen(false);
                await loadPriceList(selected.id);
                await loadOverview();
            }
            else
                addNotification('Could not save', r?.error || 'Please try again.', 'error');
        }
        finally {
            setSaving(false);
        }
    };

    const remove = async (e) => {
        const r = await api.deleteCustomerPrice(e.id).catch(() => null);
        if (r?.success) {
            addNotification('Removed', `${e.product_name} is back to the normal price for ${selected?.name}.`, 'success');
            setConfirmDel(null);
            if (selected) {
                await loadPriceList(selected.id);
                await loadOverview();
            }
        }
        else
            addNotification('Could not remove', r?.error || 'Please try again.', 'error');
    };

    return (<div className="mx-auto flex h-full w-full max-w-[1320px] flex-col gap-6 pb-6 pt-2">
      {/* Header */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Customer pricing</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Special prices for regular customers — used automatically when you sell to them.</p>
        </div>
        <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
          <span><span className="font-semibold text-foreground tabular-nums">{withPricing.length}</span> customer{withPricing.length === 1 ? '' : 's'} with special prices</span>
          <button type="button" onClick={() => { loadOverview(); if (selected)
        loadPriceList(selected.id); }} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground">
            <RefreshCw size={15} className={cn(loading && 'animate-spin')}/>
          </button>
        </div>
      </motion.section>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* ── Customers ── */}
        <aside className="flex min-h-[420px] flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card">
          <div className="space-y-3 p-4">
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
              <input value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Find a customer" className="h-10 w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]"/>
              {customerSearch && <button type="button" onClick={() => setCustomerSearch('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13}/></button>}
            </div>
            <div className="inline-flex w-full rounded-full bg-muted/70 p-0.5">
              {[['priced', 'With special prices'], ['all', 'All customers']].map(([k, l]) => (<button key={k} type="button" onClick={() => setListMode(k)} className={cn('h-8 flex-1 rounded-full text-[12px] font-medium transition-all', listMode === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-border/50 p-1.5">
            {leftRows.length === 0 ? (<p className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                {listMode === 'priced' && !customerSearch ? 'No special prices yet. Switch to “All customers” to start.' : 'No customers found.'}
              </p>) : leftRows.map(c => {
            const n = countMap.get(c.id) ?? 0;
            const on = selected?.id === c.id;
            return (<button key={c.id} type="button" onClick={() => { setSelected(c); setPriceSearch(''); }} className={cn('flex w-full items-center gap-3 rounded-[1rem] px-3 py-2.5 text-left transition', on ? 'bg-foreground/[0.06] shadow-[inset_0_0_0_1px_var(--border)]' : 'hover:bg-muted/60')}>
                  <StaffAvatar name={c.name} size={34}/>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-[13.5px]', on ? 'font-semibold' : 'font-medium')}>{c.name}</span>
                    <span className="block truncate text-[11.5px] tabular-nums text-muted-foreground">{c.phone || '—'}</span>
                  </span>
                  {n > 0 && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums">{n}</span>}
                </button>);
        })}
          </div>
        </aside>

        {/* ── Price list ── */}
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card">
          {!selected ? (<div className="flex flex-1 flex-col items-center justify-center px-8 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground"><Tag size={22}/></span>
              <p className="mt-4 text-[15px] font-semibold">Pick a customer</p>
              <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">Choose someone on the left to see and set the prices they always get.</p>
            </div>) : (<>
              <div className="flex flex-wrap items-center justify-between gap-4 px-6 pb-4 pt-5">
                <div className="flex min-w-0 items-center gap-3">
                  <StaffAvatar name={selected.name} size={44}/>
                  <div className="min-w-0">
                    <p className="truncate text-[17px] font-semibold tracking-tight">{selected.name}</p>
                    <p className="text-[12.5px] text-muted-foreground">{selected.phone ? `${selected.phone} · ` : ''}{priceList.length} special price{priceList.length === 1 ? '' : 's'}</p>
                  </div>
                </div>
                <button type="button" onClick={openAdd} className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] transition active:scale-[0.98]">
                  <Plus size={15}/> Add price
                </button>
              </div>

              {priceList.length > 0 && (<div className="flex flex-wrap gap-2 px-6 pb-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-3 py-1 text-[12px]"><ArrowDownRight size={13} className="text-emerald-600"/> {summary.lower} cheaper</span>
                  {summary.higher > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-3 py-1 text-[12px]"><ArrowUpRight size={13}/> {summary.higher} higher</span>}
                  <span className="rounded-full bg-muted/70 px-3 py-1 text-[12px]">Average <span className="font-semibold tabular-nums">{summary.avg > 0 ? '+' : ''}{summary.avg.toFixed(1)}%</span> vs normal</span>
                  {summary.belowCost > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-[12px] font-semibold text-rose-700 dark:text-rose-400"><AlertTriangle size={13}/> {summary.belowCost} below cost</span>}
                </div>)}

              <div className="flex items-center gap-3 border-y border-border/50 bg-muted/30 px-6 py-2.5">
                <div className="relative flex-1">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                  <input value={priceSearch} onChange={e => setPriceSearch(e.target.value)} placeholder="Filter products" className="h-8 w-full max-w-[280px] rounded-full border border-border/70 bg-background pl-8 pr-3 text-[12.5px] outline-hidden focus:border-foreground/30"/>
                </div>
                <span className="hidden w-[110px] text-right text-[11.5px] font-medium text-muted-foreground sm:block">Normal</span>
                <span className="w-[130px] text-right text-[11.5px] font-medium text-muted-foreground">Their price</span>
                <span className="w-[72px]"/>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {loading ? (<div className="divide-y divide-border/40">{[0, 1, 2, 3].map(i => <div key={i} className="flex animate-pulse items-center gap-3 px-6 py-4"><div className="h-9 w-9 rounded-full bg-muted"/><div className="h-3 w-48 rounded-[0.25rem] bg-muted"/></div>)}</div>) : filtered.length === 0 ? (<div className="px-6 py-14 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Package size={20}/></span>
                    <p className="mt-3 text-[14px] font-medium">{priceSearch ? 'No matching products' : 'No special prices yet'}</p>
                    <p className="mt-1 text-[12.5px] text-muted-foreground">{priceSearch ? 'Try another name or barcode.' : `Add the products ${selected.name.split(' ')[0]} buys at an agreed price.`}</p>
                    {!priceSearch && <button type="button" onClick={openAdd} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted"><Plus size={14}/> Add price</button>}
                  </div>) : (<div className="divide-y divide-border/40">
                    {filtered.map(e => {
                    const diff = e.price - e.default_price;
                    const pct = e.default_price > 0 ? (diff / e.default_price) * 100 : 0;
                    const under = Number(e.cost) > 0 && e.price < Number(e.cost);
                    return (<div key={e.id} className="group flex items-center gap-3 px-6 py-3 transition-colors hover:bg-muted/30">
                          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', under ? 'bg-rose-500/10 text-rose-600' : 'bg-muted text-foreground/60')}>
                            {under ? <AlertTriangle size={15}/> : <Package size={15}/>}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-medium">{e.product_name}</p>
                            <p className="truncate text-[11.5px] text-muted-foreground">
                              {e.barcode && <span className="font-mono">{e.barcode}</span>}
                              {e.barcode && e.note && ' · '}{e.note}
                              {under && <span className="font-medium text-rose-600 dark:text-rose-400">{e.barcode || e.note ? ' · ' : ''}below cost Rs {rs(Number(e.cost))}</span>}
                            </p>
                          </div>
                          <span className="hidden w-[110px] text-right text-[13px] tabular-nums text-muted-foreground line-through decoration-muted-foreground/40 sm:block">{e.default_price > 0 ? `Rs ${rs(e.default_price)}` : '—'}</span>
                          <span className="w-[130px] text-right">
                            <span className="block text-[14px] font-semibold tabular-nums">Rs {rs(e.price)}</span>
                            {diff !== 0 && e.default_price > 0 && (<span className={cn('text-[11px] font-semibold tabular-nums', diff < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>
                                {diff < 0 ? '−' : '+'}{Math.abs(pct).toFixed(pct > -10 && pct < 10 ? 1 : 0)}%
                              </span>)}
                          </span>
                          <span className="flex w-[72px] justify-end gap-0.5">
                            {confirmDel === e.id ? (<>
                                <button type="button" onClick={() => remove(e)} aria-label="Confirm remove" className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-600 text-white"><Check size={14}/></button>
                                <button type="button" onClick={() => setConfirmDel(null)} aria-label="Keep" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={14}/></button>
                              </>) : (<span className="flex gap-0.5 opacity-0 transition group-hover:opacity-100">
                                <button type="button" onClick={() => openEdit(e)} aria-label={`Edit ${e.product_name}`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil size={14}/></button>
                                <button type="button" onClick={() => setConfirmDel(e.id)} aria-label={`Remove ${e.product_name}`} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><Trash2 size={14}/></button>
                              </span>)}
                          </span>
                        </div>);
                })}
                  </div>)}
              </div>
            </>)}
        </section>
      </div>

      {/* ── Add / edit sheet ── */}
      {createPortal(<AnimatePresence>
          {sheetOpen && selected && (<motion.div className="fixed inset-0 z-[70] flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[6px]" onClick={() => !saving && setSheetOpen(false)}/>
              <motion.div role="dialog" aria-label={editEntry ? 'Edit special price' : 'Add special price'} className="relative w-full max-w-[480px] overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)]" initial={{ y: 18, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 10, scale: 0.98, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                <div className="flex items-start justify-between gap-3 px-7 pt-7">
                  <div className="flex min-w-0 items-center gap-3">
                    <StaffAvatar name={selected.name} size={40}/>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{editEntry ? 'Edit special price' : 'New special price'}</p>
                      <p className="truncate text-[17px] font-semibold tracking-tight">{selected.name}</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close" className="-mr-2 -mt-1 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={17}/></button>
                </div>

                <div className="space-y-4 px-7 pb-2 pt-6">
                  <div>
                    <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Product</span>
                    {editEntry ? (<div className="flex items-center gap-3 rounded-[1rem] bg-muted/50 px-4 py-3">
                        <Package size={16} className="text-muted-foreground"/>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{editEntry.product_name}</span>
                      </div>) : (<div className="relative">
                        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                        <input autoFocus value={productSearch} placeholder="Search by name or barcode" onChange={ev => { setProductSearch(ev.target.value); setProduct(null); setCustomPrice(''); }} className="h-11 w-full rounded-[0.75rem] border border-input bg-background pl-10 pr-10 text-[14px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]"/>
                        {searchingProducts && <Loader2 size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"/>}
                        {product && !searchingProducts && <Check size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600"/>}
                        {productOptions.length > 0 && !product && (<div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-[1rem] border border-border/60 bg-popover p-1.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]">
                            {productOptions.map(p => {
                            const has = priceList.some(x => x.product_id === p.id);
                            return (<button key={p.id} type="button" onClick={() => { setProduct(p); setCustomPrice(String(p.price)); setProductSearch(p.name); setProductOptions([]); }} className="flex w-full items-center gap-3 rounded-[0.75rem] px-3 py-2 text-left hover:bg-muted">
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                                    <span className="block text-[11.5px] text-muted-foreground">{has ? 'Already has a special price — this will update it' : p.barcode || `${p.stock ?? 0} in stock`}</span>
                                  </span>
                                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">Rs {rs(p.price)}</span>
                                </button>);
                        })}
                          </div>)}
                      </div>)}
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Their price</span>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">Rs</span>
                      <input inputMode="decimal" value={customPrice} disabled={!product} placeholder="0" autoFocus={!!editEntry} onChange={ev => setCustomPrice(ev.target.value.replace(/[^0-9.]/g, ''))} onFocus={ev => ev.currentTarget.select()} className={cn('h-14 w-full rounded-[1rem] border bg-background pl-12 pr-4 text-[24px] font-semibold tabular-nums tracking-tight outline-hidden transition focus:ring-4 disabled:opacity-50', belowCost ? 'border-rose-500/60 focus:ring-rose-500/10' : 'border-input focus:border-foreground/30 focus:ring-foreground/[0.06]')}/>
                    </div>
                    {product && (<div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                        <span>Normal <span className="font-medium text-foreground tabular-nums">Rs {rs(product.price)}</span></span>
                        {cost > 0 && <span>Cost <span className="font-medium text-foreground tabular-nums">Rs {rs(cost)}</span></span>}
                        {isFinite(priceNum) && product.price > 0 && priceNum !== product.price && (<span className={cn('font-semibold', priceNum < product.price ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>
                            {priceNum < product.price ? `Rs ${rs(product.price - priceNum)} off` : `Rs ${rs(priceNum - product.price)} more`}
                          </span>)}
                      </div>)}
                    {belowCost && (<p className="mt-2 flex items-start gap-2 rounded-[0.75rem] bg-rose-500/[0.07] px-3 py-2 text-[12.5px] text-rose-700 dark:text-rose-400">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0"/> This is Rs {rs(cost - priceNum)} below what it cost you — every sale to {selected.name.split(' ')[0]} would lose money.
                      </p>)}
                  </div>

                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span>
                    <input value={priceNote} onChange={ev => setPriceNote(ev.target.value)} placeholder="e.g. contract rate, bulk deal" className="h-11 w-full rounded-[0.75rem] border border-input bg-background px-3.5 text-[14px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]"/>
                  </label>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 border-t border-border/50 px-7 py-4">
                  <button type="button" onClick={() => setSheetOpen(false)} className="h-11 rounded-full px-5 text-[14px] font-medium text-muted-foreground hover:bg-muted">Cancel</button>
                  <button type="button" onClick={save} disabled={saving || !product || !customPrice || !isFinite(priceNum)} className={cn('inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-semibold transition active:scale-[0.98] disabled:opacity-40', belowCost ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-foreground text-background')}>
                    {saving && <Loader2 size={15} className="animate-spin"/>}{belowCost ? 'Save anyway' : editEntry ? 'Update price' : 'Save price'}
                  </button>
                </div>
              </motion.div>
            </motion.div>)}
        </AnimatePresence>, document.body)}
    </div>);
}
