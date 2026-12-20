import { useMemo } from 'react';
import { Rs } from '@/components/dashboard/parts';
import { cn } from '@/lib/utils';
import { pnum, stockCost, stockRetail } from './info';

/* Colours checked for colour-blind readers and contrast, light and dark. The last one is "everything else". */
const FILL = ['bg-[#257de0] dark:bg-[#338ced]', 'bg-[#f47230] dark:bg-[#e76624]', 'bg-[#00b894] dark:bg-[#00a888]', 'bg-[#f2a600] dark:bg-[#d28e05]', 'bg-[#ee7fac] dark:bg-[#e24d8b]'];
const REST = 'bg-muted-foreground/35';

/** The money on the shelves, split by category. Pressing a category shows its products. */
export default function ShelfSummary({ products, category, onCategory, noCost, onNoCost }) {
  const t = useMemo(() => {
    const cats = new Map(); let cost = 0; let retail = 0; let retailKnown = 0;
    for (const p of products) {
      const c = stockCost(p); const r = stockRetail(p);
      cost += c; retail += r; if (pnum(p.purchase_price) > 0) retailKnown += r;
      const k = p.category || ''; const row = cats.get(k) || { key: k, cost: 0, n: 0 };
      row.cost += c; row.n += 1; cats.set(k, row);
    }
    const rows = [...cats.values()].filter((r) => r.cost > 0).sort((a, b) => b.cost - a.cost);
    const top = rows.slice(0, 5); const rest = rows.slice(5);
    return { cost, retail, profit: retailKnown - cost, top, rest: rest.reduce((s, r) => s + r.cost, 0), restN: rest.length };
  }, [products]);
  const parts = [...t.top.map((r, i) => ({ ...r, fill: FILL[i], label: r.key || 'No category' })), ...(t.rest > 0 ? [{ key: null, cost: t.rest, fill: REST, label: `${t.restN} more` }] : [])];

  return (
    <section aria-label="Stock value" className="rounded-[24px] border border-border/60 bg-card px-4 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h2 className="text-[14px] font-semibold">On your shelves</h2>
          <Rs value={t.cost} className="mt-1 block text-[clamp(26px,3.4vw,36px)] font-semibold leading-tight tracking-[-0.035em]" />
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            What you paid for your stock.
            {noCost > 0 && <> <button type="button" onClick={onNoCost} className="font-medium text-foreground underline decoration-foreground/30 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring">{noCost === 1 ? '1 product has' : `${noCost.toLocaleString('en-PK')} products have`} no cost price</button></>}
          </p>
        </div>
        <dl className="flex gap-x-9 gap-y-3">
          <div><dt className="text-[12.5px] text-muted-foreground">If it all sells</dt><dd><Rs value={t.retail} className="mt-0.5 block text-[16px] font-semibold tracking-tight" /></dd></div>
          <div><dt className="text-[12.5px] text-muted-foreground">You would earn</dt><dd><Rs value={t.profit} className={cn('mt-0.5 block text-[16px] font-semibold tracking-tight', t.profit < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')} /></dd></div>
        </dl>
      </div>

      {parts.length > 0 && t.cost > 0 && <>
        <div className="mt-4 flex h-9 gap-[2px] overflow-hidden rounded-[11px] short:h-6" aria-hidden="true">
          {parts.map((c) => (
            <div key={String(c.key)} title={`${c.label}: Rs ${Math.round(c.cost).toLocaleString('en-PK')}`} onClick={c.key ? () => onCategory(c.key) : undefined}
              className={cn('h-full min-w-[3px] transition-opacity duration-200', c.fill, c.key && 'cursor-pointer', category && category !== c.key && 'opacity-30')} style={{ flexGrow: c.cost, flexBasis: 0 }} />
          ))}
        </div>
        <ul className="-mx-2 mt-2.5 flex gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-wrap">
          {parts.map((c) => {
            const body = <>
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-muted-foreground"><span className={cn('h-2 w-2 shrink-0 rounded-full', c.fill)} aria-hidden="true" />{c.label}</span>
              <span className="mt-0.5 block text-[13.5px] font-semibold tabular-nums">{Math.round((c.cost / t.cost) * 100) || '<1'}%</span>
            </>;
            return (
              <li key={String(c.key)} className="shrink-0">
                {c.key ? <button type="button" onClick={() => onCategory(c.key)} aria-pressed={category === c.key} title={category === c.key ? 'Show every category' : `Show only ${c.label}`}
                  className={cn('rounded-[12px] px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', category === c.key && 'bg-muted')}>{body}</button>
                  : <div className="px-2.5 py-1.5">{body}</div>}
              </li>
            );
          })}
        </ul>
      </>}
    </section>
  );
}
