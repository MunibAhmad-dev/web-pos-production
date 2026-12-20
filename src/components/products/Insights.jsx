import { useMemo, useState } from 'react';
import { PartyPopper } from 'lucide-react';
import { Rs, plural } from '@/components/dashboard/parts';
import { cn } from '@/lib/utils';
import { amountText, pnum, stockCost, stockRetail } from './info';
import { useSold } from './useSold';

const card = 'overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]';
const Head = ({ title, hint }) => <div className="px-4 pb-3 pt-4 sm:px-6 sm:pt-5"><h2 className="text-[14px] font-semibold">{title}</h2><p className="mt-0.5 text-[12.5px] text-muted-foreground">{hint}</p></div>;
const rowBtn = 'relative block w-full px-4 py-2.5 text-left outline-none transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6';

/** Which products earn, which ones just sit there, and what each category is worth. */
export default function Insights({ products, onOpen, period }) {
  const [all, setAll] = useState(false);
  const { sold, needsMore } = useSold(period);

  const { earners, losers, idle, idleCost, cats } = useMemo(() => {
    const rows = products.filter((p) => sold.has(String(p.id))).map((p) => ({ p, ...sold.get(String(p.id)) })).sort((a, b) => b.profit - a.profit);
    const still = products.filter((p) => pnum(p.stock) > 0 && !sold.has(String(p.id))).map((p) => ({ p, cost: stockCost(p) })).sort((a, b) => b.cost - a.cost);
    const m = new Map();
    for (const p of products) {
      const k = p.category || 'No category'; const c = m.get(k) || { name: k, n: 0, cost: 0, retail: 0, profit: 0 };
      c.n += 1; c.cost += stockCost(p); c.retail += stockRetail(p); c.profit += sold.get(String(p.id))?.profit || 0; m.set(k, c);
    }
    return { earners: rows.filter((r) => r.profit > 0).slice(0, 10), losers: rows.filter((r) => r.profit < -0.5).reverse().slice(0, 5), idle: still, idleCost: still.reduce((s, r) => s + r.cost, 0), cats: [...m.values()].sort((a, b) => b.profit - a.profit || b.cost - a.cost) };
  }, [products, sold]);
  const best = earners[0]?.profit || 1;
  const when = period === 'all' ? 'since you started' : `in the last ${period} days`;

  return (
    <div className="flex flex-col gap-4">
      {needsMore && <p className="text-[13px] text-muted-foreground" role="status">Loading older sales…</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={card}>
          <Head title="What earns you the most" hint={`Profit ${when}, after returns`} />
          {earners.length === 0 ? <p className="px-6 pb-7 pt-2 text-[13px] text-muted-foreground">Nothing has made a profit {when}.</p> : (
            <ol className="pb-3">
              {earners.map((r) => (
                <li key={r.p.id}>
                  <button type="button" onClick={() => onOpen(r.p)} className={rowBtn}>
                    <span className="flex items-baseline justify-between gap-4 text-[13.5px]"><span className="truncate font-medium">{r.p.name}</span><Rs value={r.profit} className="font-semibold" /></span>
                    <span className="mt-1.5 flex items-center gap-3"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, (r.profit / best) * 100)}%` }} /></span><span className="w-[104px] shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{amountText(r.p, r.qty)} sold</span></span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {losers.length > 0 && <div className="border-t border-border/50 py-3">
            <p className="px-4 pb-1 text-[12.5px] text-muted-foreground sm:px-6">Sold for less than they cost</p>
            {losers.map((r) => <button key={r.p.id} type="button" onClick={() => onOpen(r.p)} className={cn(rowBtn, 'flex items-baseline justify-between gap-4 py-2 text-[13.5px]')}><span className="truncate font-medium">{r.p.name}</span><Rs value={r.profit} className="font-semibold text-rose-700 dark:text-rose-400" /></button>)}
          </div>}
        </section>

        <section className={card}>
          <Head title="Not selling" hint={idle.length ? <>{plural(idle.length, 'product')} in stock with no sale {when}, holding <Rs value={idleCost} className="font-medium text-foreground" /></> : `Everything in stock has sold ${when}`} />
          {idle.length === 0 ? <div className="flex flex-col items-center px-6 pb-9 pt-5 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"><PartyPopper size={21} aria-hidden="true" /></span><p className="mt-3 text-[13.5px] font-medium">Nothing is sitting idle</p></div> : <>
            <ul className="pb-2">
              {idle.slice(0, all ? 100 : 9).map((r) => (
                <li key={r.p.id}><button type="button" onClick={() => onOpen(r.p)} className={cn(rowBtn, 'flex items-center justify-between gap-4')}>
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{r.p.name}</span><span className="block text-[12.5px] tabular-nums text-muted-foreground">{amountText(r.p, r.p.stock)} in stock</span></span>
                  {r.cost > 0 ? <Rs value={r.cost} className="shrink-0 text-[13.5px] font-semibold" /> : <span className="shrink-0 text-[12.5px] text-muted-foreground">No cost price</span>}
                </button></li>
              ))}
            </ul>
            {idle.length > 9 && <button type="button" onClick={() => setAll((v) => !v)} className="w-full border-t border-border/50 py-3 text-[13px] font-medium text-muted-foreground outline-none hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{all ? 'Show fewer' : `Show ${Math.min(100, idle.length) === idle.length ? 'all' : 'the first'} ${Math.min(100, idle.length)}`}</button>}
          </>}
        </section>
      </div>

      <section className={card}>
        <Head title="Category by category" hint="What each one holds now, and what it has earned" />
        <div className="overflow-x-auto pb-3">
          <table className="w-full min-w-[560px] text-[13.5px] tabular-nums">
            <thead><tr className="border-b border-border/50 text-[12.5px] text-muted-foreground"><th className="py-2 pl-4 text-left font-normal sm:pl-6">Category</th><th className="px-3 text-right font-normal">Products</th><th className="px-3 text-right font-normal">Stock at cost</th><th className="px-3 text-right font-normal">If it all sells</th><th className="pl-3 pr-4 text-right font-normal sm:pr-6">Earned {period === 'all' ? 'so far' : `in ${period} days`}</th></tr></thead>
            <tbody className="divide-y divide-border/45">
              {cats.map((c) => <tr key={c.name}><td className="max-w-[240px] truncate py-2.5 pl-4 font-medium sm:pl-6">{c.name}</td><td className="px-3 text-right text-muted-foreground">{c.n.toLocaleString('en-PK')}</td><td className="px-3 text-right"><Rs value={c.cost} /></td><td className="px-3 text-right"><Rs value={c.retail} /></td><td className={cn('pl-3 pr-4 text-right font-semibold sm:pr-6', c.profit < -0.5 && 'text-rose-700 dark:text-rose-400')}><Rs value={c.profit} /></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
