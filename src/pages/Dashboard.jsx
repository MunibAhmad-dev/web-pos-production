import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Banknote, BarChart3, Boxes, CheckCircle2, HandCoins, Landmark, Package, Receipt, RefreshCw, ShoppingBag,
  ShoppingCart, Store, TrendingDown, TrendingUp, Truck, Users, Wallet, Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseDate } from '@/lib/salesMath';
import { useAuth } from '../context/AuthContext';
import { useDataStore } from '../store/dataStore';
import { getIdbMeta } from '../store/idb';
import { formatInvoiceId } from '../utils/receipt';
import { DatePicker } from '@/components/form/date-picker';
import { useShopNumbers, change } from '@/components/dashboard/useShopNumbers';
import SalesPanel from '@/components/dashboard/SalesPanel';
import ProfitPanel from '@/components/dashboard/ProfitPanel';
import PharmacyPanel from '@/components/dashboard/PharmacyPanel';
import { useStoreFeatures } from '../hooks/useStoreFeatures';
import BusyHours from '@/components/dashboard/BusyHours';
import ItemsPanel from '@/components/dashboard/ItemsPanel';
import { Bar, Empty, OwedRow, Panel, PanelHead, Rs, Stat, Strip, num, plural, qtyText, rise, stockLeft } from '@/components/dashboard/parts';

const PERIODS = [['today', 'Today'], ['week', '7 days'], ['month', 'Month'], ['year', 'Year'], ['custom', 'Custom']];

const QUICK = [
  { title: 'New sale', to: '/sales', icon: ShoppingCart },
  { title: 'Purchase', to: '/purchases', icon: Truck },
  { title: 'Products', to: '/products', icon: Package },
  { title: 'Customers', to: '/customers', icon: Users },
  { title: 'Reports', to: '/reports', icon: BarChart3 },
];

const METHOD = {
  cash: ['Cash', 'bg-emerald-500'], card: ['Card', 'bg-blue-500'], online: ['Online', 'bg-violet-500'],
  bank_transfer: ['Bank transfer', 'bg-cyan-500'], credit: ['Credit (udhar)', 'bg-amber-500'], split: ['Split', 'bg-slate-500'], mixed: ['Split', 'bg-slate-500'],
};
const methodOf = (m) => {
  const key = String(m || 'cash').trim().toLowerCase();
  const text = key.replace(/_/g, ' ');
  return METHOD[key] || [text.charAt(0).toUpperCase() + text.slice(1), 'bg-slate-500'];
};
const timeText = (d) => d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });

/** Which period the numbers are for, and a button to fetch the latest from the counter. */
function PeriodControl({ period, setPeriod, custom, setCustom }) {
  const { refresh, loading } = useDataStore();
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const doRefresh = async () => {
    setBusy(true);
    try { await refresh(); } catch { /* offline: keep showing the saved copy */ } finally { setBusy(false); }
  };
  const synced = parseDate(getIdbMeta()?.savedAt);
  const pickDate = (field) => (e) => { const { value } = e.target; if (value) setCustom((c) => ({ ...c, [field]: value })); };
  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <div className="flex items-center gap-2">
        <div role="group" aria-label="Period" className="grid flex-1 grid-cols-5 rounded-full bg-foreground/[0.06] p-0.5 sm:inline-flex sm:flex-none">
          {PERIODS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}
              className={cn('h-9 rounded-full px-1 text-[12.5px] font-medium transition-all sm:px-4',
                period === key ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.12)] dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground')}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={doRefresh} disabled={busy} aria-label="Get the latest from your counter" title="Get the latest from your counter"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition hover:text-foreground">
          <RefreshCw size={15} className={cn((busy || loading) && 'animate-spin')} />
        </button>
      </div>
      {period === 'custom' ? (
        <div className="flex items-center gap-2">
          <DatePicker value={custom?.from} onChange={pickDate('from')} className="h-9 w-[140px] rounded-full text-[12.5px]" />
          <span className="text-[12.5px] text-muted-foreground">to</span>
          <DatePicker value={custom?.to} onChange={pickDate('to')} className="h-9 w-[140px] rounded-full text-[12.5px]" />
        </div>
      ) : synced && !isNaN(synced) && <p className="px-1 text-[12px] text-muted-foreground">Updated at {timeText(synced)}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { pharmacy } = useStoreFeatures();
  const { user } = useAuth();
  const [period, choose] = useState('week');
  const [custom, setCustom] = useState(null);
  const setPeriod = (key) => {
    if (key === 'custom' && !custom) {
      const iso = (d) => d.toLocaleDateString('en-CA');
      const to = new Date();
      setCustom({ from: iso(new Date(to.getFullYear(), to.getMonth(), to.getDate() - 29)), to: iso(to) });
    }
    choose(key);
  };
  const n = useShopNumbers(period, custom);
  const { range, cur, prev, today, yesterday, flow, stock, receivables, payables, funds, methods, items, recentSales } = n;

  const pct = (a, b) => (n.canCompare ? change(a, b) : null);
  const best = useMemo(() => [...items].sort((a, b) => b.qty - a.qty).slice(0, 6), [items]);
  const margin = cur.revenue > 0 ? Math.round((cur.gross / cur.revenue) * 100) : 0;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.owner_name || '').trim().split(/\s+/)[0];
  const v = { versus: range.versus };

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 pb-10">
      <header className={cn(rise, 'flex flex-col gap-5 pt-1 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between')}>
        <div className="min-w-0">
          <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-1.5 text-balance text-[30px] font-semibold leading-tight tracking-[-0.025em] sm:text-[34px]">{greet}{firstName ? `, ${firstName}` : ''}</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">
            Here’s how your shop is doing, <span className="font-medium text-foreground">{range.title.charAt(0).toLowerCase() + range.title.slice(1)}</span>.
          </p>
        </div>
        <PeriodControl period={period} setPeriod={setPeriod} custom={custom} setCustom={setCustom} />
      </header>

      <nav aria-label="Shortcuts" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {QUICK.map((q, i) => (
          <Link key={q.to} to={q.to}
            className={cn('inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition active:scale-[0.98]',
              i === 0 ? 'bg-foreground text-background shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] hover:opacity-90' : 'border border-border/70 bg-card text-foreground/80 hover:border-foreground/20 hover:text-foreground')}>
            <q.icon size={15} strokeWidth={1.9} aria-hidden="true" /> {q.title}
          </Link>
        ))}
      </nav>

      {!n.ready && <p role="status" className="-mb-3 px-1 text-[12.5px] text-muted-foreground">Loading older bills…</p>}
      <Strip i={1} title="Sales & profit" sub={range.title}>
        <Stat label="Revenue" hint="Total sales, after returns" value={cur.revenue} icon={Banknote} hue="sky" to="/transactions" pct={pct(cur.revenue, prev.revenue)} {...v} />
        <Stat label="Gross profit" hint={`Sales minus cost of goods, ${margin}% margin`} value={cur.gross} icon={TrendingUp} hue="emerald" tone={cur.gross < 0 ? 'bad' : undefined} to="/reports" pct={pct(cur.gross, prev.gross)} {...v} />
        <Stat label="Expenses" hint="Rent, bills, salaries and other costs" value={cur.expenses} icon={HandCoins} hue="rose" to="/expenses" pct={pct(cur.expenses, prev.expenses)} better="down" {...v} />
        <Stat label="Net profit" hint="Gross profit minus expenses" value={cur.net} icon={cur.net < 0 ? TrendingDown : Wallet} hue={cur.net < 0 ? 'rose' : 'emerald'} tone={cur.net < 0 ? 'bad' : 'good'} to="/balance-sheet" pct={pct(cur.net, prev.net)} {...v} />
      </Strip>

      <Strip i={3} title="Activity" sub={range.title}>
        <Stat label="Today’s sales" hint={yesterday.count ? 'Compared with yesterday by this time' : 'Sold so far today'} value={today.revenue} icon={Zap} hue="amber" to="/invoices" pct={change(today.revenue, yesterday.revenue)} versus="yesterday by this time" />
        <Stat label="Bills" hint={cur.count ? `Average bill Rs ${num(cur.revenue / cur.count)}` : 'Number of sales'} value={cur.count} count icon={Receipt} hue="violet" to="/invoices" pct={pct(cur.count, prev.count)} {...v} />
        <Stat label="Cash collected" hint={flow.cur.collected > cur.revenue && cur.revenue > 0 ? 'Includes old dues recovered' : 'Payments actually received'} value={flow.cur.collected} icon={HandCoins} hue="teal" to="/transactions?tab=payments" pct={pct(flow.cur.collected, flow.prev.collected)} {...v} />
        <Stat label="Purchases" hint={flow.cur.bills ? `Stock bought, ${plural(flow.cur.bills, 'bill')}` : 'Stock bought from vendors'} value={flow.cur.bought} icon={Truck} hue="orange" to="/purchases" pct={pct(flow.cur.bought, flow.prev.bought)} better={null} {...v} />
      </Strip>

      <Strip i={5} title="Stock and balances" sub="Right now">
        <Stat label="Stock value at cost" hint={`${plural(stock.held, 'product')} in stock, at what you paid`} value={stock.cost} icon={Boxes} hue="cyan" to="/products?view=inventory" />
        <Stat label="Stock value at retail" hint={`Rs ${num(Math.max(0, stock.retail - stock.cost))} profit if all sold`} value={stock.retail} icon={Package} hue="emerald" to="/products?view=inventory" />
        <Stat label="Customers owe you" hint={receivables.rows.length ? `${plural(receivables.rows.length, 'customer')} with dues` : 'Nobody owes you anything'} value={receivables.total} icon={Users} hue="rose" tone={receivables.total > 0 ? 'bad' : undefined} to="/loans" />
        <Stat label="You owe vendors" hint={payables.rows.length ? `${plural(payables.rows.length, 'vendor')} waiting for payment` : 'You are all paid up'} value={payables.total} icon={Store} hue="amber" tone={payables.total > 0 ? 'warn' : undefined} to="/vendors" />
      </Strip>

      <SalesPanel n={n} />

      {pharmacy && <PharmacyPanel />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Customers who owe you" sub="Biggest balances first" to="/loans" />
          {receivables.rows.length === 0 ? <Empty icon={CheckCircle2}>Nobody owes you anything.</Empty>
            : <ul className="mt-3 divide-y divide-border/50">{receivables.rows.slice(0, 5).map((c) => <OwedRow key={c.id} to={`/customers/${c.id}`} name={c.name} phone={c.phone} balance={c.balance} />)}</ul>}
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Vendors you owe" sub="Biggest balances first" to="/vendors" />
          {payables.rows.length === 0 ? <Empty icon={CheckCircle2}>You’re all paid up.</Empty>
            : <ul className="mt-3 divide-y divide-border/50">{payables.rows.slice(0, 5).map((x) => <OwedRow key={x.id} to={`/vendors/${x.id}`} name={x.name} phone={x.phone} balance={x.balance} />)}</ul>}
        </Panel>
      </div>

      <ProfitPanel n={n} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Stock health" sub={`${plural(stock.total, 'product')}, ${stock.attention.length.toLocaleString('en-PK')} need attention`} to="/products?view=inventory" linkLabel="Inventory" />
          {stock.total > 0 && (
            <div className="mt-5">
              <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
                {[[stock.ok, 'bg-emerald-500'], [stock.low, 'bg-amber-500'], [stock.out, 'bg-rose-500']].filter(([x]) => x > 0)
                  .map(([x, c]) => <span key={c} className={cn('h-full min-w-1.5 rounded-full', c)} style={{ flexGrow: x }} />)}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
                {[['In stock', stock.ok, 'bg-emerald-500'], [`Low (${n.threshold} or less)`, stock.low, 'bg-amber-500'], [stock.oversold ? `Out of stock (${stock.oversold} oversold)` : 'Out of stock', stock.out, 'bg-rose-500']].map(([l, x, c]) => (
                  <span key={c} className="inline-flex items-center gap-1.5"><i className={cn('h-2 w-2 rounded-full', c)} />{l} <b className="font-semibold tabular-nums text-foreground">{x.toLocaleString('en-PK')}</b></span>
                ))}
              </div>
            </div>
          )}
          {stock.attention.length === 0 ? <Empty icon={CheckCircle2}>{stock.total ? 'Everything is well stocked.' : 'Add products to follow your stock here.'}</Empty> : (
            <ul className="mt-5 flex-1 divide-y divide-border/50 border-t border-border/50 pt-1">
              {stock.attention.slice(0, 5).map((p) => {
                const out = (Number(p.stock) || 0) <= 0;
                return (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{p.name}</span>{p.category && <span className="block truncate text-[11.5px] text-muted-foreground">{p.category}</span>}</span>
                    <span className={cn('shrink-0 text-[12.5px] font-semibold tabular-nums', out ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400')}>{out ? 'Out of stock' : `${stockLeft(p)} left`}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Best sellers" sub={`Most sold ${range.phrase}`} to="/reports" linkLabel="Reports" />
          {best.length === 0 ? <Empty icon={ShoppingBag}>Nothing sold {range.phrase} yet.</Empty> : (
            <ol className="mt-5 flex flex-1 flex-col justify-between gap-4">
              {best.map((p, i) => (
                <li key={p.id} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3">
                  <span className="text-[12px] font-medium tabular-nums text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="mb-1.5 flex items-baseline justify-between gap-3"><span className="truncate text-[13px] font-medium">{p.name}</span><span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{qtyText(p.qty)} sold</span></p>
                    <Bar share={p.qty / best[0].qty} className={i === 0 ? 'bg-primary' : 'bg-primary/45'} />
                  </div>
                  <Rs value={p.revenue} className="min-w-[84px] text-right text-[13px] font-semibold" />
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="How customers paid" sub={range.title} />
          {methods.length === 0 ? <Empty icon={Wallet}>No payments {range.phrase} yet.</Empty> : (
            <ul className="mt-5 space-y-5">
              {methods.slice(0, 6).map((m) => {
                const [label, tone] = methodOf(m.method);
                return (
                  <li key={m.method}>
                    <div className="mb-2 flex items-baseline gap-2 text-[13px]">
                      <span className="font-medium">{label}</span>
                      <span className="text-[12px] tabular-nums text-muted-foreground">{Math.round(m.share * 100)}%</span>
                      <Rs value={m.total} className="ml-auto font-semibold" />
                    </div>
                    <Bar share={m.share} className={tone} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Cash and bank" sub="What each account holds" to="/accounts" linkLabel="Accounts" />
          {funds.rows.length === 0 ? <Empty icon={Landmark}>Add your cash drawer and bank accounts to see them here.</Empty> : (
            <>
              <ul className="mt-3 flex-1 divide-y divide-border/50">
                {funds.rows.slice(0, 4).map((a) => {
                  const Icon = a.type === 'bank' ? Landmark : Wallet;
                  return (
                    <li key={a.id} className="flex items-center gap-3 py-2.5">
                      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70"><Icon size={14} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{a.name}</span><span className="block text-[11.5px] text-muted-foreground">{a.type === 'bank' ? 'Bank' : 'Cash'}</span></span>
                      <Rs value={a.balance} className={cn('shrink-0 text-[13px] font-semibold', a.balance < 0 && 'text-rose-600 dark:text-rose-400')} />
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 flex items-baseline justify-between border-t border-border/60 pt-3 text-[13px] font-semibold">
                {funds.rows.length > 4 ? `All ${funds.rows.length} accounts` : 'Total'} <Rs value={funds.total} className={cn('text-[18px] tracking-tight', funds.total < 0 && 'text-rose-600 dark:text-rose-400')} />
              </p>
            </>
          )}
        </Panel>
      </div>

      <BusyHours week={n.week} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel className="flex flex-col p-5 sm:p-6">
          <PanelHead title="Recent sales" sub="The latest bills" to="/transactions" />
          {recentSales.length === 0 ? <Empty icon={Receipt}>No sales yet. Your first bill will show here.</Empty> : (
            <ul className="mt-3 flex-1 divide-y divide-border/50">
              {recentSales.map((s) => {
                const d = parseDate(s.date_created);
                const [label, tone] = methodOf(s.payment_method);
                const isToday = d.toDateString() === new Date().toDateString();
                return (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{s.customer}</p>
                      <p className="truncate text-[11.5px] tabular-nums text-muted-foreground">{isToday ? timeText(d) : d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}, {formatInvoiceId(s.id, s.date_created)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <Rs value={s.total} className="text-[13.5px] font-semibold" />
                      <p className="flex items-center justify-end gap-1.5 text-[11.5px] text-muted-foreground"><i className={cn('h-1.5 w-1.5 rounded-full', tone)} />{label}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <ItemsPanel n={n} />
      </div>
    </div>
  );
}
