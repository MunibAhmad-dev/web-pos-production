import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, FileDown, PackageCheck, SearchX, SlidersHorizontal } from 'lucide-react';
import { Rs, plural } from '@/components/dashboard/parts';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { parseDate } from '@/lib/customerAccount';
import { shopName } from '@/components/vendors/papers';
import { cn } from '@/lib/utils';
import { ProductTile, Stock } from './ProductList';
import { amountText, costOf, pnum, stockState } from './info';
import { downloadStockReport } from './stockReport';
import { useSold } from './useSold';

const card = 'overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]';
const SOON = 7; // days of stock left that count as "buy soon"
const TABS = [['buy', 'Buy soon'], ['low', 'Running low'], ['out', 'Out of stock'], ['oversold', 'Oversold'], ['all', 'All products']];
const COLS = '@[640px]:grid-cols-[minmax(0,1fr)_132px_120px_92px] @[860px]:grid-cols-[minmax(0,1fr)_132px_124px_132px_92px]';
const KIND = { wastage: 'Damaged or expired', theft: 'Lost or stolen', correction: 'Count corrected', received: 'Added' };
const when = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'No date'; };

/** How long the stock lasts at the speed it sells. */
const lastsText = (r) => (r.stock <= 0 ? (r.qty > 0 ? 'Customers want it' : '') : !r.qty ? '' : r.days < 1 ? 'Less than a day' : r.days > 365 ? 'Over a year' : `About ${plural(Math.round(r.days), 'day')}`);

function Row({ r, on, threshold }) {
  const { p } = r; const lasts = lastsText(r);
  return (
    <li className={cn('relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-muted/45 sm:px-5', COLS)}>
      <div className="flex min-w-0 items-center gap-3">
        <ProductTile p={p} />
        <div className="min-w-0">
          <button type="button" onClick={() => on.open(p)} className="block max-w-full truncate text-left text-[14px] font-semibold outline-none after:absolute after:inset-0 focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{p.name || 'No name'}</button>
          <p className="truncate text-[12.5px] text-muted-foreground">{r.vendor ? `From ${r.vendor}` : p.category || 'No supplier yet'}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-[12.5px] tabular-nums @[640px]:hidden"><Stock p={p} threshold={threshold} className="text-[12.5px]" />{r.qty > 0 && <span className="text-muted-foreground">{amountText(p, r.qty)} sold</span>}</p>
        </div>
      </div>
      <Stock p={p} threshold={threshold} className="hidden @[640px]:inline-flex" />
      <span className="hidden text-[13px] tabular-nums @[640px]:block">{r.qty > 0 ? amountText(p, r.qty) : <span className="text-muted-foreground">None</span>}</span>
      <span className={cn('hidden text-[13px] tabular-nums @[860px]:block', r.days <= SOON ? 'font-medium' : 'text-muted-foreground')}>{lasts}</span>
      <button type="button" onClick={() => on.adjust(p)} aria-label={`Adjust stock of ${p.name}`} className="relative z-10 h-9 rounded-full border border-border bg-card px-4 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Adjust</button>
    </li>
  );
}

/** What has changed on the shelves by hand, and what was lost that way. */
function Changes({ products, onOpen }) {
  const { list } = useDataStore(); const [shown, setShown] = useState(8);
  const adjustments = list('stock_adjustment');
  const { rows, lost, lostN, total } = useMemo(() => {
    const byId = new Map(products.map((p) => [String(p.id), p])); const now = new Date(); const from = +new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    const all = adjustments.map((a) => ({ a, p: byId.get(String(a.product_id)), n: pnum(a.quantity), t: +(parseDate(a.date_created || a.created_at) || 0) || 0 })).filter((r) => r.p && r.n).sort((x, y) => y.t - x.t);
    const gone = all.filter((r) => r.t >= from && r.n < 0 && ['wastage', 'theft'].includes(String(r.a.type).toLowerCase()));
    return { rows: all.slice(0, 200), total: all.length, lost: gone.reduce((s, r) => s + costOf(r.p, r.n), 0), lostN: gone.length };
  }, [adjustments, products]);
  return (
    <section className={cn(card, 'xl:sticky xl:top-20')} aria-label="Stock changed by hand">
      <div className="px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
        <h2 className="text-[14px] font-semibold">Changed by hand</h2>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">{lost > 0 ? <><Rs value={lost} className="font-medium text-rose-700 dark:text-rose-400" /> of stock damaged or lost in 30 days</> : lostN > 0 ? `${plural(lostN, 'loss', 'losses')} written down in 30 days` : 'Nothing written off as damaged or lost in 30 days'}</p>
      </div>
      {rows.length === 0 ? <p className="px-5 pb-6 pt-1 text-[13px] text-muted-foreground">When you correct a product’s stock, it is written down here with the reason.</p> : (
        <ul className="pb-2">
          {rows.slice(0, shown).map(({ a, p, n }) => (
            <li key={a.id}><button type="button" onClick={() => onOpen(p)} className="flex w-full items-start justify-between gap-4 px-4 py-2.5 text-left outline-none transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5">
              <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                <span className="block truncate text-[12.5px] text-muted-foreground">{KIND[String(a.type).toLowerCase()] || 'Changed by hand'}{a.reason && `, ${a.reason}`}</span>
                <span className="block text-[12px] tabular-nums text-muted-foreground">{when(a.date_created || a.created_at)}</span></span>
              <span className={cn('shrink-0 text-[13.5px] font-semibold tabular-nums', n > 0 && 'text-emerald-700 dark:text-emerald-400')}>{n > 0 ? '+' : '−'}{amountText(p, n)}</span>
            </button></li>
          ))}
        </ul>
      )}
      {rows.length > shown && <button type="button" onClick={() => setShown((n) => n + 20)} className="w-full border-t border-border/50 py-3 text-[13px] font-medium text-muted-foreground outline-none hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">Show more of {total.toLocaleString('en-PK')}</button>}
    </section>
  );
}

const HEALTH = [['ok', 'In stock', 'bg-emerald-500'], ['low', 'Running low', 'bg-amber-500'], ['out', 'Out of stock', 'bg-rose-500'], ['oversold', 'Oversold', 'bg-rose-800 dark:bg-rose-300']];

/** The stock room: what to buy next, how long things last, and every correction. */
export default function Inventory({ products, vendors, q, search, matchesSearch, threshold, on, onClearSearch }) {
  const { list } = useDataStore(); const { showToast } = useToast();
  const { sold } = useSold('30');
  const [tab, setTab] = useState(null); const [shown, setShown] = useState(40); const [busy, setBusy] = useState(false);

  const all = useMemo(() => {
    const names = new Map(vendors.map((v) => [String(v.id), v.name]));
    return products.map((p) => {
      const { state } = stockState(p, threshold); const stock = pnum(p.stock); const qty = Math.max(0, sold.get(String(p.id))?.qty || 0);
      const days = qty > 0 ? Math.max(0, stock) / (qty / 30) : Infinity;
      return { p, state, stock, qty, days, vendor: names.get(String(p.vendor_id)), value: sold.get(String(p.id))?.revenue || 0 };
    });
  }, [products, vendors, sold, threshold]);
  const hits = useMemo(() => (q ? all.filter((r) => matchesSearch(r.p)) : all), [all, q, matchesSearch]);
  const is = (r, k) => (k === 'all' ? true : k === 'buy' ? r.state !== 'ok' || r.days <= SOON : r.state === k);
  const counts = Object.fromEntries(TABS.map(([k]) => [k, hits.filter((r) => is(r, k)).length]));
  const health = Object.fromEntries(HEALTH.map(([k]) => [k, all.filter((r) => r.state === k).length]));
  // Start on what needs buying; with nothing to buy, or while searching, show everything
  const current = tab || (q || !counts.buy ? 'all' : 'buy');
  const rows = hits.filter((r) => is(r, current)).sort(current === 'all' ? (a, b) => String(a.p.name || '').localeCompare(String(b.p.name || ''))
    // What customers are asking for comes first, then what runs out soonest
    : (a, b) => (b.qty > 0) - (a.qty > 0) || a.days - b.days || b.value - a.value || String(a.p.name || '').localeCompare(String(b.p.name || '')));
  useEffect(() => setShown(40), [current, q]);

  const report = async () => {
    if (busy || !rows.length) return;
    setBusy(true);
    try {
      const s = list('settings')?.[0] || {}; const label = TABS.find(([k]) => k === current)[1];
      await downloadStockReport(rows.map((r) => r.p), { storeName: shopName(s), threshold, title: current === 'all' ? 'Stock report' : `Stock report: ${label.toLowerCase()}` });
    } catch { showToast('Could not make the report. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <section aria-label="Stock health" className={cn(card, 'flex flex-col gap-x-10 gap-y-4 px-4 py-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center')}>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold">Stock health</h2>
          <div className="mt-3 flex h-3 gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
            {HEALTH.filter(([k]) => health[k] > 0).map(([k, , c]) => <span key={k} className={cn('h-full min-w-1.5 rounded-full', c)} style={{ flexGrow: health[k], flexBasis: 0 }} />)}
          </div>
          <ul className="-mx-2.5 mt-2 flex flex-wrap gap-x-1">
            {HEALTH.filter(([k]) => k !== 'oversold' || health.oversold > 0).map(([k, l, c]) => {
              const body = <><span className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-muted-foreground"><span className={cn('h-2 w-2 rounded-full', c)} aria-hidden="true" />{l}</span><span className="mt-0.5 block text-[18px] font-semibold tracking-tight tabular-nums">{health[k].toLocaleString('en-PK')}</span></>;
              return <li key={k}>{k === 'ok' ? <div className="px-2.5 py-1.5">{body}</div> : <button type="button" onClick={() => setTab(k)} title={`Show ${l.toLowerCase()}`} className="rounded-[12px] px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">{body}</button>}</li>;
            })}
          </ul>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={report} disabled={busy || !rows.length} className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[15px] border border-border px-4 text-[13.5px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:flex-none"><FileDown size={17} aria-hidden="true" /> {busy ? 'Making it…' : 'Stock report'}</button>
          <button type="button" onClick={() => on.adjust(null)} className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[15px] bg-foreground px-4 text-[13.5px] font-semibold text-background outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:flex-none"><SlidersHorizontal size={17} aria-hidden="true" /> Adjust stock</button>
        </div>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Stock list" className={cn(card, '@container')}>
          <div role="radiogroup" aria-label="Show" className="flex gap-1 overflow-x-auto px-3 py-3 [scrollbar-width:none]">
            {TABS.filter(([k]) => k !== 'oversold' || health.oversold > 0 || current === k).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={current === k} onClick={() => setTab(k)}
                className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', current === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                {l} <span className="ml-0.5 tabular-nums opacity-65">{counts[k].toLocaleString('en-PK')}</span>
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <div className="flex flex-col items-center border-t border-border/50 px-6 py-14 text-center">
              <span className={cn('flex h-14 w-14 items-center justify-center rounded-[18px]', q ? 'bg-muted text-muted-foreground' : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300')}>{q ? <SearchX size={24} aria-hidden="true" /> : current === 'buy' ? <PackageCheck size={24} aria-hidden="true" /> : <Check size={24} aria-hidden="true" />}</span>
              <p className="mt-4 text-[15px] font-semibold">{q ? 'No products found' : current === 'buy' ? 'Nothing to buy right now' : current === 'low' ? 'Nothing is running low' : current === 'out' ? 'Nothing is out of stock' : 'Nothing is oversold'}</p>
              <p className="mt-1 max-w-[300px] text-[13px] text-muted-foreground">{q ? `Nothing here matches “${search}”.` : 'Your shelves are in good shape.'}</p>
              <button type="button" onClick={() => { if (q) onClearSearch(); setTab('all'); }} className="mt-5 h-10 rounded-full border border-border px-5 text-[13.5px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Show all products</button>
            </div>
          ) : <>
            <div className={cn('hidden gap-x-4 border-y border-border/50 bg-muted/40 px-5 py-2 text-[12.5px] text-muted-foreground @[640px]:grid', COLS)} aria-hidden="true">
              <span className="pl-[52px]">Product</span><span>Stock</span><span>Sold in 30 days</span><span className="hidden @[860px]:block">Will last</span><span />
            </div>
            <ul className="divide-y divide-border/45 border-t border-border/50 @[640px]:border-t-0">{rows.slice(0, shown).map((r) => <Row key={r.p.id} r={r} on={on} threshold={threshold} />)}</ul>
            {rows.length > shown && <div className="flex items-center justify-center gap-3 border-t border-border/50 p-4">
              <button type="button" onClick={() => setShown((n) => n + 60)} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ChevronDown size={15} aria-hidden="true" /> Show {Math.min(60, rows.length - shown)} more</button>
              <span className="text-[12.5px] tabular-nums text-muted-foreground">{shown.toLocaleString('en-PK')} of {rows.length.toLocaleString('en-PK')}</span>
            </div>}
          </>}
        </section>
        <Changes products={products} onOpen={on.open} />
      </div>
    </>
  );
}
