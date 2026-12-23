import { api } from '../api';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Layers, Loader2, Printer, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';
import { useReloadOn } from '../records';

const n0 = (v) => Math.round(v).toLocaleString('en-PK');
const n2 = (v) => (Math.round(v * 100) / 100).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Stock valuation: every product's stock at purchase, retail and wholesale price — totals, filters, PDF, Excel. */
export default function StockValuationReport({ onClose, storeName }) {
    const { addNotification } = useNotifications();
    const [rows, setRows] = useState([]);
    const [sm, setSm] = useState(null);
    const [cats, setCats] = useState([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('');
    const [status, setStatus] = useState('all');
    const [sort, setSort] = useState('name');
    const [group, setGroup] = useState(false);
    const [visible, setVisible] = useState(300);
    const [busy, setBusy] = useState(null);
    const [shop, setShop] = useState(storeName || '');
    const t = useRef(null);

    const load = useCallback(async (search, cat, st) => {
        setLoading(true);
        try {
            const r = await api.getStockValuation({ search: search.trim() || undefined, category: cat || undefined, status: st });
            if (r?.success) {
                setRows(r.data.rows);
                setSm(r.data.summary);
                setCats(r.data.categories);
                setVisible(300);
            }
            else
                addNotification('Stock report', r?.error || 'Could not load', 'error');
        }
        finally {
            setLoading(false);
        }
    }, [addNotification]);
    useEffect(() => { load(q, category, status); }, [category, status]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!shop)
        api.getSettings?.().then((r) => r?.success && setShop(r.data?.store_name || '')).catch(() => { }); }, [shop]);
    useReloadOn(['product'], () => load(q, category, status));
    useEffect(() => {
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [onClose]);
    const onSearch = (v) => { setQ(v); if (t.current)
        clearTimeout(t.current); t.current = setTimeout(() => load(v, category, status), 300); };

    const sorted = useMemo(() => {
        const k = { name: r => r.name.toLowerCase(), value: r => -r.costAmount, retail: r => -r.retailAmount, profit: r => -r.profit, qty: r => -r.qty, margin: r => -r.margin };
        const f = k[sort];
        const list = [...rows].sort((a, b) => { const x = f(a), y = f(b); return x < y ? -1 : x > y ? 1 : 0; });
        return group ? list.sort((a, b) => a.category.localeCompare(b.category)) : list;
    }, [rows, sort, group]);
    const ws = !!sm?.hasWholesale;
    const title = 'Stock valuation';
    const dateStr = new Date().toLocaleString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const filterLabel = [category || 'All categories', { all: 'all stock', in: 'in stock', out: 'out of stock', negative: 'negative stock', low: 'running low' }[status], q ? `"${q}"` : ''].filter(Boolean).join(' · ');

    const reportHtml = () => {
        const lead = ws ? 5 : 4; // Product, Qty, Cost, Retail[, Wholesale] — subtotals go under the amount columns
        let lastCat = '';
        const body = sorted.map(r => {
            const head = group && r.category !== lastCat ? (() => { lastCat = r.category; const c = sorted.filter(x => x.category === r.category); return `<tr class="cat"><td colspan="${lead}">${esc(r.category)} · ${c.length}</td><td class="r">${n0(c.reduce((t, x) => t + x.costAmount, 0))}</td><td class="r">${n0(c.reduce((t, x) => t + x.retailAmount, 0))}</td>${ws ? `<td class="r">${n0(c.reduce((t, x) => t + x.wholesaleAmount, 0))}</td>` : ''}<td class="r">${n0(c.reduce((t, x) => t + x.profit, 0))}</td></tr>`; })() : '';
            return head + `<tr${r.qty < 0 ? ' class="neg"' : ''}><td>${esc(r.name)}${r.carton ? ` <span class="u">(${r.carton}/ctn)</span>` : ''}</td><td class="r">${n2(r.qty)} <span class="u">${esc(r.unit)}</span></td><td class="r">${n2(r.cost)}</td><td class="r">${n2(r.retail)}</td>${ws ? `<td class="r">${r.wholesale ? n2(r.wholesale) : '—'}</td>` : ''}<td class="r">${n0(r.costAmount)}</td><td class="r">${n0(r.retailAmount)}</td>${ws ? `<td class="r">${n0(r.wholesaleAmount)}</td>` : ''}<td class="r">${n0(r.profit)}</td></tr>`;
        }).join('');
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>
      @page{size:A4;margin:10mm} body{font-family:Arial,Helvetica,sans-serif;color:#111;width:190mm;font-size:9px}
      h1{font-size:18px;margin:0} .sub{color:#555;margin:2px 0 8px;font-size:10px}
      .sum{display:grid;grid-template-columns:repeat(${ws ? 6 : 5},1fr);gap:4px;margin-bottom:8px}
      .sum div{border:1px solid #ddd;border-radius:4px;padding:5px 6px} .sum b{display:block;font-size:12px;margin-top:2px}
      table{width:100%;border-collapse:collapse} th{background:#111;color:#fff;font-size:8.5px;text-transform:uppercase;padding:4px 4px;text-align:left}
      td{border-bottom:1px solid #e8e8e8;padding:3px 4px;vertical-align:top} .r{text-align:right;white-space:nowrap} .u{color:#777;font-size:8px}
      tr.neg td{color:#b91c1c} tr.cat td{background:#f2f2f2;font-weight:700} tfoot td{font-weight:700;border-top:2px solid #111;font-size:9.5px}
      thead{display:table-header-group} tr{page-break-inside:avoid}
    </style></head><body>
      <h1>${esc(shop || 'Stock')} — ${title}</h1><div class="sub">${esc(filterLabel)} · ${sm?.products ?? 0} products · printed ${esc(dateStr)}</div>
      <div class="sum">
        <div>Stock quantity<b>${n2(sm?.units ?? 0)}</b></div><div>At purchase price<b>Rs ${n0(sm?.costValue ?? 0)}</b></div><div>At retail price<b>Rs ${n0(sm?.retailValue ?? 0)}</b></div>
        ${ws ? `<div>At wholesale price (${sm?.wholesaleItems ?? 0} items)<b>Rs ${n0(sm?.wholesaleValue ?? 0)}</b></div>` : ''}<div>Expected profit<b>Rs ${n0(sm?.expectedProfit ?? 0)} (${sm?.margin ?? 0}%)</b></div>
        <div>Negative stock<b>${sm?.negative ?? 0} items · Rs ${n0(sm?.negativeValue ?? 0)}</b></div>
      </div>
      <table><thead><tr><th>Product</th><th class="r">Qty</th><th class="r">Cost</th><th class="r">Retail</th>${ws ? '<th class="r">Wholesale</th>' : ''}<th class="r">Cost amount</th><th class="r">Retail amount</th>${ws ? '<th class="r">Wholesale amount</th>' : ''}<th class="r">Profit</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td>Total (positive stock)</td><td class="r">${n2(sm?.units ?? 0)}</td><td></td><td></td>${ws ? '<td></td>' : ''}<td class="r">${n0(sm?.costValue ?? 0)}</td><td class="r">${n0(sm?.retailValue ?? 0)}</td>${ws ? `<td class="r">${n0(sm?.wholesaleValue ?? 0)}</td>` : ''}<td class="r">${n0(sm?.expectedProfit ?? 0)}</td></tr></tfoot></table>
    </body></html>`;
    };
    const run = async (key, fn, okMsg) => {
        setBusy(key);
        try {
            const r = await fn();
            if (r?.success === false) {
                if (r.error !== 'Cancelled')
                    addNotification('Stock report', r.error || 'Failed', 'error');
            }
            else
                addNotification('Stock report', okMsg, 'success');
        }
        finally {
            setBusy(null);
        }
    };
    const exportCsv = () => run('csv', () => {
        const head = ['Product', 'Category', 'Brand', 'Barcode', 'Unit', 'Qty', 'Cost price', 'Retail price', ...(ws ? ['Wholesale price'] : []), 'Cost amount', 'Retail amount', ...(ws ? ['Wholesale amount'] : []), 'Profit', 'Margin %'];
        const lines = sorted.map(r => [r.name, r.category, r.brand, r.barcode, r.unit, r.qty, r.cost, r.retail, ...(ws ? [r.wholesale] : []), r.costAmount, r.retailAmount, ...(ws ? [r.wholesaleAmount] : []), r.profit, r.margin]);
        lines.push(['TOTAL (positive stock)', '', '', '', '', sm?.units ?? 0, '', '', ...(ws ? [''] : []), sm?.costValue ?? 0, sm?.retailValue ?? 0, ...(ws ? [sm?.wholesaleValue ?? 0] : []), sm?.expectedProfit ?? 0, sm?.margin ?? 0]);
        const csv = [head, ...lines].map(l => l.map(csvCell).join(',')).join('\r\n');
        return api.saveCsvFile({ name: `Stock valuation ${new Date().toISOString().slice(0, 10)}`, csv });
    }, 'Saved for Excel.');

    const tiles = sm ? [
        { k: 'Stock quantity', v: n2(sm.units), s: `${n0(sm.inStock)} of ${n0(sm.products)} products in stock` },
        { k: 'At purchase price', v: `Rs ${n0(sm.costValue)}`, s: 'what this stock cost you' },
        { k: 'At retail price', v: `Rs ${n0(sm.retailValue)}`, s: 'if all sold at retail' },
        ...(ws ? [{ k: 'At wholesale price', v: `Rs ${n0(sm.wholesaleValue)}`, s: `${n0(sm.wholesaleItems || 0)} products that have a wholesale price` }] : []),
        { k: 'Expected profit', v: `Rs ${n0(sm.expectedProfit)}`, s: `${sm.margin}% margin at retail`, good: true },
        { k: 'Negative stock', v: `${n0(sm.negative)}`, s: sm.negative ? `items sold below zero · Rs ${n0(sm.negativeValue)} at cost` : 'none', bad: sm.negative > 0 },
    ] : [];
    const STATUSES = [['all', 'All', sm?.products], ['in', 'In stock', undefined], ['low', 'Running low', undefined], ['out', 'Out of stock', undefined], ['negative', 'Negative', undefined]];
    const gridCols = ws ? 'grid-cols-[minmax(0,2.2fr)_90px_88px_88px_88px_110px_110px_110px_100px]' : 'grid-cols-[minmax(0,2.4fr)_90px_90px_90px_120px_120px_110px]';
    let lastCat = '';

    return createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2 sm:p-4 backdrop-blur-[3px]" onClick={e => { if (e.target === e.currentTarget)
        onClose(); }}>
      <div role="dialog" aria-label={title} className="flex h-[94dvh] w-full max-w-[1280px] flex-col overflow-hidden max-sm:overflow-y-auto rounded-[28px] border border-border/60 bg-background shadow-[0_40px_120px_-30px_rgba(0,0,0,0.6)]">
        {/* header */}
        <div className="relative flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1 max-sm:basis-full max-sm:pr-10">
            <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
            <p className="text-[12.5px] text-muted-foreground">{ws ? 'Every product’s stock at purchase, retail and wholesale price' : 'Every product’s stock at purchase and retail price'} · {dateStr}</p>
          </div>
          <button type="button" onClick={() => run('pdf', () => api.saveInvoicePdf(reportHtml()), 'PDF saved.')} disabled={!!busy || loading} className="flex h-9 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50">
            {busy === 'pdf' ? <Loader2 size={14} className="animate-spin"/> : <Download size={14}/>} PDF
          </button>
          <button type="button" onClick={exportCsv} disabled={!!busy || loading} className="flex h-9 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50">
            {busy === 'csv' ? <Loader2 size={14} className="animate-spin"/> : <FileSpreadsheet size={14}/>} Excel
          </button>
          <button type="button" onClick={() => run('print', () => api.printViaElectronDialog(reportHtml()), 'Sent to print.')} disabled={!!busy || loading} className="flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[12.5px] font-medium text-background disabled:opacity-50">
            {busy === 'print' ? <Loader2 size={14} className="animate-spin"/> : <Printer size={14}/>} Print
          </button>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 max-sm:absolute max-sm:right-3 max-sm:top-3 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={16}/></button>
        </div>

        {/* totals */}
        <div className={cn('grid gap-2.5 border-b border-border/50 px-4 py-4 sm:px-6 grid-cols-2 md:grid-cols-3', ws ? 'xl:grid-cols-6' : 'xl:grid-cols-5')}>
          {sm ? tiles.map(t => (<div key={t.k} className="rounded-[18px] border border-border/60 bg-card px-3.5 py-3 sm:px-4">
              <p className="text-[11.5px] font-medium text-muted-foreground">{t.k}</p>
              <p className={cn('mt-1 text-[17px] font-semibold tabular-nums sm:text-[19px] tracking-tight', t.good && 'text-emerald-600 dark:text-emerald-400', t.bad && 'text-rose-600 dark:text-rose-400')}>{t.v}</p>
              <p className="truncate text-[11px] text-muted-foreground" title={t.s}>{t.s}</p>
            </div>)) : Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-[82px] animate-pulse rounded-[18px] bg-muted"/>)}
        </div>

        {/* filters */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-6">
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
            <input value={q} onChange={e => onSearch(e.target.value)} placeholder="Product, brand or barcode" className="h-9 w-full rounded-full border border-border/70 bg-background pl-9 pr-3 text-[13px] outline-none focus:border-foreground/30"/>
          </div>
          <select value={category} onChange={e => setCategory(e.target.value)} className="h-9 max-w-[220px] rounded-full border border-border/70 bg-background px-3 text-[12.5px]">
            <option value="">All categories</option>
            {cats.map(c => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}
          </select>
          <div className="flex flex-wrap rounded-full bg-muted p-0.5">
            {STATUSES.map(([k, l]) => (<button key={k} type="button" onClick={() => setStatus(k)} className={cn('h-8 rounded-full px-3 text-[12px] font-medium', status === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>))}
          </div>
          <select value={sort} onChange={e => setSort(e.target.value)} className="h-9 rounded-full border border-border/70 bg-background px-3 text-[12.5px]">
            <option value="name">Sort: name</option><option value="value">Sort: stock value</option><option value="retail">Sort: retail value</option>
            <option value="profit">Sort: profit</option><option value="margin">Sort: margin %</option><option value="qty">Sort: quantity</option>
          </select>
          <button type="button" onClick={() => setGroup(g => !g)} className={cn('flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium', group ? 'border-foreground bg-foreground text-background' : 'border-border/70 text-muted-foreground hover:text-foreground')}>
            <Layers size={13}/> By category
          </button>
        </div>

        {/* table */}
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-2 max-sm:flex-none sm:px-6">
          <div className="min-w-[860px] overflow-hidden rounded-[18px] border border-border/60">
            <div className={cn('sticky top-0 z-[1] grid gap-3 border-b border-border/60 bg-muted/80 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground backdrop-blur', gridCols)}>
              <span>Product</span><span className="text-right">Qty</span><span className="text-right">Cost</span><span className="text-right">Retail</span>{ws && <span className="text-right">Wholesale</span>}
              <span className="text-right">Cost amount</span><span className="text-right">Retail amount</span>{ws && <span className="text-right">Wholesale amt</span>}<span className="text-right">Profit</span>
            </div>
            {loading ? (<div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground"><Loader2 size={15} className="animate-spin"/> Adding up your stock…</div>) : sorted.length === 0 ? (<p className="py-14 text-center text-[13px] text-muted-foreground">No products match.</p>) : sorted.slice(0, visible).map(r => {
            const head = group && r.category !== lastCat;
            if (head)
                lastCat = r.category;
            const c = head ? sorted.filter(x => x.category === r.category) : [];
            return (<Fragment key={r.id}>
                  {head && (<div className={cn('grid gap-3 border-b border-border/50 bg-muted/40 px-4 py-1.5 text-[12px] font-semibold tabular-nums', gridCols)}>
                      <span className="truncate">{r.category} <span className="font-normal text-muted-foreground">· {c.length}</span></span><span /><span /><span />{ws && <span />}
                      <span className="text-right">{n0(c.reduce((t, x) => t + x.costAmount, 0))}</span><span className="text-right">{n0(c.reduce((t, x) => t + x.retailAmount, 0))}</span>
                      {ws && <span className="text-right">{n0(c.reduce((t, x) => t + x.wholesaleAmount, 0))}</span>}<span className="text-right">{n0(c.reduce((t, x) => t + x.profit, 0))}</span>
                    </div>)}
                  <div className={cn('grid items-center gap-3 border-b border-border/40 px-4 py-2 text-[12.5px] tabular-nums last:border-0 hover:bg-muted/30', gridCols)}>
                    <div className="min-w-0">
                      <p className="truncate font-medium" title={r.name}>{r.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{[!group && r.category, r.brand, r.carton ? `${r.carton} per carton` : '', r.noCost && r.qty > 0 ? 'no purchase price' : ''].filter(Boolean).join(' · ')}</p>
                    </div>
                    <span className={cn('text-right font-semibold', r.qty < 0 && 'text-rose-600 dark:text-rose-400', r.qty === 0 && 'text-amber-600')}>{n2(r.qty)} <span className="text-[10.5px] font-normal text-muted-foreground">{r.unit}</span></span>
                    <span className={cn('text-right', r.noCost && 'text-amber-600')}>{n2(r.cost)}</span>
                    <span className="text-right">{n2(r.retail)}</span>
                    {ws && <span className="text-right text-muted-foreground">{r.wholesale ? n2(r.wholesale) : '—'}</span>}
                    <span className="text-right">{n0(r.costAmount)}</span>
                    <span className="text-right">{n0(r.retailAmount)}</span>
                    {ws && <span className="text-right">{n0(r.wholesaleAmount)}</span>}
                    <span className={cn('text-right font-medium', r.profit > 0 ? 'text-emerald-600 dark:text-emerald-400' : r.profit < 0 ? 'text-rose-600' : 'text-muted-foreground')}>
                      {n0(r.profit)}{r.retail > 0 && r.qty > 0 && <span className="block text-[10.5px] font-normal text-muted-foreground">{r.margin}%</span>}
                    </span>
                  </div>
                </Fragment>);
        })}
            {!loading && sorted.length > 0 && sm && (<div className={cn('sticky bottom-0 grid gap-3 border-t-2 border-foreground/80 bg-background px-4 py-2.5 text-[12.5px] font-semibold tabular-nums', gridCols)}>
                <span>Total · {n0(sm.products)} products</span><span className="text-right">{n2(sm.units)}</span><span /><span />{ws && <span />}
                <span className="text-right">{n0(sm.costValue)}</span><span className="text-right">{n0(sm.retailValue)}</span>{ws && <span className="text-right">{n0(sm.wholesaleValue)}</span>}
                <span className="text-right text-emerald-600 dark:text-emerald-400">{n0(sm.expectedProfit)}</span>
              </div>)}
          </div>
          {sorted.length > visible && (<button type="button" onClick={() => setVisible(v => v + 500)} className="mt-2 w-full rounded-full border border-border/60 py-2 text-[12.5px] font-medium text-muted-foreground hover:bg-muted/40">Show more ({n0(visible)} of {n0(sorted.length)}) — PDF and Excel always include all</button>)}
          <p className="py-2 text-center text-[11px] text-muted-foreground">Totals count stock above zero. Negative stock (sold more than recorded) is shown on its own.</p>
        </div>
      </div>
    </div>, document.body);
}
