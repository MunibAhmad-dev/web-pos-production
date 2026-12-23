import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CalendarX2, PackageCheck, Pill, Receipt, ShieldCheck, ShoppingBag } from 'lucide-react';
import ExpiryMark from '@/components/pharmacy/ExpiryMark';
import { stockCost, stockRetail } from '@/components/products/info';
import { useDataStore } from '@/store/dataStore';
import { useLowStockThreshold } from '@/hooks/useLowStockThreshold';
import { daysLeft, expiryDay, groupLots, inStock, isMedicine, SOON } from '@/lib/pharmacy';
import { parseDate } from '@/lib/customerAccount';
import { isCancelled } from '@/lib/ledger';
import { stockLevel } from '@/lib/stockLevels';
import { cn } from '@/lib/utils';
import { Bar, Empty, Panel, PanelHead, Rs, Stat, Strip, num, plural, qtyText, stockLeft } from './parts';

const n = (v) => Number(v) || 0;
const WATCH = 90; // days ahead that "Sell these first" looks

function usePharmacy() {
  const { list } = useDataStore(); const threshold = useLowStockThreshold();
  const products = list('product'); const lots = list('product_batch'); const sales = list('sale'); const items = list('sale_item'); const returned = list('sale_return_item');
  return useMemo(() => {
    const meds = products.filter(isMedicine); const byId = new Map(meds.map((p) => [String(p.id), p])); const lotsOf = groupLots(lots);
    let cost = 0; let retail = 0; const rows = []; let batches = 0;
    for (const p of meds) {
      const mine = inStock(lotsOf.get(String(p.id)));
      if (!mine.length) { cost += stockCost(p); retail += stockRetail(p); if (n(p.stock) > 0 && p.expiry_date) rows.push({ key: `p${p.id}`, p, no: '', date: p.expiry_date, stock: n(p.stock), value: stockCost(p) }); continue; }
      for (const l of mine) {
        const value = n(l.stock) * n(l.purchase_price); batches += 1; cost += value; retail += stockRetail({ ...p, stock: l.stock, price: n(l.sale_price) || p.price });
        if (l.expiry_date) rows.push({ key: l.id, p, no: l.batch_no, date: l.expiry_date, stock: n(l.stock), value });
      }
    }
    for (const r of rows) r.days = daysLeft(r.date);
    rows.sort((a, b) => a.days - b.days);
    const now = new Date(); const from = +new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    const counted = new Set(sales.filter((s) => !isCancelled(s) && +(parseDate(s.date_created) || 0) >= from).map((s) => String(s.id)));
    const back = new Map(); for (const r of returned) if (r.sale_item_id != null) back.set(String(r.sale_item_id), (back.get(String(r.sale_item_id)) || 0) + n(r.quantity));
    const best = new Map(); let revenue = 0; let profit = 0;
    for (const it of items) {
      const p = byId.get(String(it.product_id)); if (!p || !counted.has(String(it.sale_id))) continue;
      const qty = Math.max(0, n(it.quantity) - (back.get(String(it.id)) || 0)); if (!qty) continue;
      revenue += qty * n(it.price); profit += qty * (n(it.price) - n(it.purchase_price));
      const b = best.get(p) || { p, qty: 0, revenue: 0 }; b.qty += qty; b.revenue += qty * n(it.price); best.set(p, b);
    }
    const out = meds.filter((p) => n(p.stock) <= 0); const low = meds.filter((p) => n(p.stock) > 0 && stockLevel(p, threshold) === 'low').sort((a, b) => n(a.stock) - n(b.stock));
    return { count: meds.length, batches, cost, retail, revenue, profit, out, low, expired: rows.filter((r) => r.days < 0), soon: rows.filter((r) => r.days >= 0 && r.days <= WATCH), best: [...best.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5) };
  }, [products, lots, sales, items, returned, threshold]);
}

const open = (p) => `/products?product=${p.id}`;
function BatchRow({ r, children }) {
  return (
    <li><Link to={open(r.p)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{r.p.name}</span>
        <span className="block truncate text-[12px] tabular-nums text-muted-foreground">{r.no ? `Batch ${r.no}, ` : ''}{stockLeft({ ...r.p, stock: r.stock })} left, {expiryDay(r.date)}</span></span>
      {children}
    </Link></li>
  );
}
const More = ({ of, shown, to }) => (of > shown ? <Link to={to} className="mt-2 inline-block text-[12.5px] text-muted-foreground underline decoration-foreground/25 underline-offset-[3px] hover:text-foreground">and {of - shown} more</Link> : null);

/** For shops that sell medicines: what is about to expire, what already has, and what to buy again. */
export default function PharmacyPanel() {
  const d = usePharmacy(); const near = d.soon.filter((r) => r.days <= SOON); const sum = (rows) => rows.reduce((s, r) => s + r.value, 0);
  if (!d.count) return null; // no medicines yet: nothing to watch
  return (
    <>
      <Strip i={6} title="Pharmacy" sub={`${plural(d.count, 'medicine')} in ${plural(d.batches, 'batch', 'batches')}`}>
        <Stat label="Expired" hint={d.expired.length ? `Rs ${num(sum(d.expired))} at cost, not for sale` : 'Nothing on the shelf has expired'} value={d.expired.length} count icon={CalendarX2} hue="rose" tone={d.expired.length ? 'bad' : undefined} to="/products?stock=expired" />
        <Stat label={`Expiring in ${SOON} days`} hint={near.length ? `Rs ${num(sum(near))} at cost, sell first` : 'Nothing to hurry with'} value={near.length} count icon={CalendarClock} hue="amber" tone={near.length ? 'warn' : undefined} to="/products?stock=soon" />
        <Stat label="Medicine sales" hint={`${d.profit < 0 ? '−' : ''}Rs ${num(d.profit)} profit in 30 days`} value={d.revenue} icon={Receipt} hue="violet" to="/products?view=insights" />
        <Stat label="Medicine stock at cost" hint={`Sells for Rs ${num(d.retail)}`} value={d.cost} icon={Pill} hue="sky" to="/products" />
      </Strip>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Sell these first" sub={`Expiring in the next ${WATCH} days. The sales screen picks them first.`} />
          {!d.soon.length ? <Empty icon={ShieldCheck}>Nothing expires in the next {WATCH} days.</Empty> : <ul className="mt-3 divide-y divide-border/50">{d.soon.slice(0, 6).map((r) => <BatchRow key={r.key} r={r}><ExpiryMark days={r.days} /></BatchRow>)}</ul>}
          <More of={d.soon.length} shown={6} to="/products?stock=soon" />
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Take off the shelf" sub={d.expired.length ? 'Expired, so the sales screen won’t sell them.' : 'Expired medicines show here.'} />
          {!d.expired.length ? <Empty icon={PackageCheck}>Nothing has expired.</Empty> : <ul className="mt-3 divide-y divide-border/50">{d.expired.slice(0, 6).map((r) => <BatchRow key={r.key} r={r}><Rs value={r.value} className="shrink-0 text-[13px] font-semibold text-rose-700 dark:text-rose-400" /></BatchRow>)}</ul>}
          <More of={d.expired.length} shown={6} to="/products?stock=expired" />
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Best selling medicines" sub="In the last 30 days" />
          {!d.best.length ? <Empty icon={ShoppingBag}>No medicine sold in the last 30 days.</Empty> : (
            <ol className="mt-5 flex flex-col gap-4">
              {d.best.map((b, i) => (
                <li key={b.p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0"><p className="mb-1.5 flex items-baseline justify-between gap-3"><span className="truncate text-[13px] font-medium">{b.p.name}</span><span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{qtyText(b.qty)} sold</span></p>
                    <Bar share={b.revenue / d.best[0].revenue} className={i === 0 ? 'bg-primary' : 'bg-primary/45'} /></div>
                  <Rs value={b.revenue} className="min-w-[84px] text-right text-[13px] font-semibold" />
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Buy again" sub="Out of stock and running low" to="/purchases" linkLabel="Purchases" />
          {!d.out.length && !d.low.length ? <Empty icon={PackageCheck}>Every medicine is well stocked.</Empty> : (
            <ul className="mt-3 divide-y divide-border/50">
              {[...d.out, ...d.low].slice(0, 6).map((p) => (
                <li key={p.id}><Link to={open(p)} className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="truncate text-[13px] font-medium">{p.name}</span><span className={cn('shrink-0 text-[12.5px] font-semibold tabular-nums', n(p.stock) <= 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400')}>{n(p.stock) <= 0 ? 'Out of stock' : `${stockLeft(p)} left`}</span>
                </Link></li>
              ))}
            </ul>
          )}
          <More of={d.out.length + d.low.length} shown={6} to="/products?view=inventory" />
        </Panel>
      </div>
    </>
  );
}
