import { useMemo, useState } from 'react';
import { ArrowDown, Package, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Empty, Panel, PanelHead, Rs, plural, qtyText, stockLeft } from './parts';

const GRID = 'grid grid-cols-[minmax(0,1fr)_56px_92px] items-center gap-3 px-5 sm:grid-cols-[minmax(0,1fr)_70px_110px_110px] sm:px-6';
const COLUMNS = [['qty', 'Sold', ''], ['revenue', 'Amount', ''], ['profit', 'Profit', 'hidden sm:inline-flex']];

/** Every item sold in the period, and the stock that isn't moving. */
export default function ItemsPanel({ n }) {
  const { items, range, last30 } = n;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('revenue');
  const [limit, setLimit] = useState(10);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((p) => !q || String(p.name).toLowerCase().includes(q)).sort((a, b) => b[sort] - a[sort]);
  }, [items, query, sort]);
  return (
    <Panel className="flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4 sm:p-6 sm:pb-4">
        <PanelHead title="Item performance" sub={`What each product earned ${range.phrase}`} />
        <label className="relative w-full sm:w-auto">
          <span className="sr-only">Find an item</span>
          <Search size={13} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(10); }} placeholder="Find an item"
            className="h-9 w-full rounded-full border border-border/70 bg-background pl-8 pr-3 text-[12.5px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06] sm:w-[190px]" />
        </label>
      </div>
      <div className={cn(GRID, 'border-y border-border/50 bg-muted/40 text-[11.5px] font-medium text-muted-foreground')}>
        <span>Item</span>
        {COLUMNS.map(([field, label, hide]) => (
          <button key={field} type="button" onClick={() => setSort(field)} aria-pressed={sort === field} title={`Sort by ${label.toLowerCase()}`}
            className={cn('inline-flex items-center justify-end gap-1 py-2 hover:text-foreground', sort === field && 'text-foreground', hide)}>
            {sort === field && <ArrowDown size={11} aria-hidden="true" />}{label}
          </button>
        ))}
      </div>
      <ul className="flex-1 divide-y divide-border/40">
        {rows.slice(0, limit).map((r) => (
          <li key={r.id} className={cn(GRID, 'py-2.5')}>
            <span className="truncate text-[13px] font-medium" title={r.name}>{r.name}</span>
            <span className="text-right text-[12.5px] tabular-nums">{qtyText(r.qty)}</span>
            <Rs value={r.revenue} className="text-right text-[13px] font-semibold" />
            <Rs value={r.profit} className={cn('hidden text-right text-[13px] sm:block', r.profit < 0 && 'text-rose-600 dark:text-rose-400')} />
          </li>
        ))}
        {rows.length === 0 && <li><Empty icon={Package}>{query ? `Nothing sold ${range.phrase} matches “${query}”.` : `Nothing sold ${range.phrase} yet.`}</Empty></li>}
      </ul>
      {rows.length > limit && (
        <div className="flex items-center justify-between border-t border-border/50 px-5 py-3 sm:px-6">
          <span className="text-[12px] text-muted-foreground">{plural(rows.length - limit, 'more item')}</span>
          <button type="button" onClick={() => setLimit((l) => l + 10)} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted">Show more</button>
        </div>
      )}
      {last30.hasSales && last30.unsold.length > 0 && (
        <div className="border-t border-border/50 px-5 py-4 sm:px-6">
          <p className="text-[12px] text-muted-foreground">In stock but not sold in 30 days: <span className="font-semibold text-foreground">{plural(last30.unsold.length, 'product')}</span></p>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {last30.unsold.slice(0, 8).map((p) => (
              <li key={p.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/60 py-1 pl-3 pr-1 text-[12px] text-foreground/80">
                <span className="truncate">{p.name}</span><span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-semibold tabular-nums text-muted-foreground">{stockLeft(p)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
