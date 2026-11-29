import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingCart, Pencil, XCircle, Undo2, ArrowDownLeft, ArrowUpRight, Trash2, Truck, Package, Boxes,
  Receipt, LogIn, UserPlus, UserCog, Circle, Search, X, Globe,
} from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { cn } from '@/lib/utils';

// Same actions and wording as the desktop app's Activity log.
const ACTIONS = {
  'sale.create': [ShoppingCart, 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400', 'made a sale'],
  'sale.edit': [Pencil, 'text-amber-600 bg-amber-500/10 dark:text-amber-400', 'edited a bill'],
  'sale.cancel': [XCircle, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'cancelled a bill'],
  'sale.return': [Undo2, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'took a return'],
  'payment.receive': [ArrowDownLeft, 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400', 'received a payment'],
  'payment.edit': [Pencil, 'text-amber-600 bg-amber-500/10 dark:text-amber-400', 'changed a payment'],
  'payment.delete': [Trash2, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'deleted a payment'],
  'vendor_payment.create': [ArrowUpRight, 'text-foreground/70 bg-muted', 'paid a vendor'],
  'vendor_payment.edit': [Pencil, 'text-amber-600 bg-amber-500/10 dark:text-amber-400', 'changed a vendor payment'],
  'vendor_payment.delete': [Trash2, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'deleted a vendor payment'],
  'purchase.create': [Truck, 'text-sky-600 bg-sky-500/10 dark:text-sky-400', 'added a purchase'],
  'purchase.edit': [Pencil, 'text-amber-600 bg-amber-500/10 dark:text-amber-400', 'edited a purchase'],
  'purchase.cancel': [XCircle, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'cancelled a purchase'],
  'purchase.return': [Undo2, 'text-sky-600 bg-sky-500/10 dark:text-sky-400', 'returned stock'],
  'product.create': [Package, 'text-violet-600 bg-violet-500/10 dark:text-violet-400', 'added a product'],
  'product.update': [Pencil, 'text-violet-600 bg-violet-500/10 dark:text-violet-400', 'updated a product'],
  'product.delete': [Trash2, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'deleted a product'],
  'stock.adjust': [Boxes, 'text-cyan-600 bg-cyan-500/10 dark:text-cyan-400', 'adjusted stock'],
  'expense.create': [Receipt, 'text-orange-600 bg-orange-500/10 dark:text-orange-400', 'added an expense'],
  'expense.delete': [Trash2, 'text-rose-600 bg-rose-500/10 dark:text-rose-400', 'deleted an expense'],
  'auth.login': [LogIn, 'text-sky-600 bg-sky-500/10 dark:text-sky-400', 'signed in'],
  'user.create': [UserPlus, 'text-violet-600 bg-violet-500/10 dark:text-violet-400', 'added a staff account'],
  'user.update': [UserCog, 'text-violet-600 bg-violet-500/10 dark:text-violet-400', 'changed a staff account'],
};
const meta = (a) => ACTIONS[a] || [Circle, 'text-muted-foreground bg-muted', a];
const GROUPS = [
  ['', 'Everything'], ['sales', 'Sales'], ['payments', 'Payments'], ['purchases', 'Purchases'],
  ['stock', 'Products & stock'], ['expenses', 'Expenses'], ['logins', 'Sign-ins & accounts'],
];
const inGroup = (a, g) => !g
  || (g === 'sales' && a.startsWith('sale.'))
  || (g === 'payments' && (a.startsWith('payment.') || a.startsWith('vendor_payment.')))
  || (g === 'purchases' && a.startsWith('purchase.'))
  || (g === 'stock' && (a.startsWith('product.') || a.startsWith('stock.')))
  || (g === 'expenses' && a.startsWith('expense.'))
  || (g === 'logins' && (a.startsWith('auth.') || a.startsWith('user.')));
const RANGES = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All']];
const parse = (at) => new Date(String(at || '').replace(' ', 'T'));
const ymd = (d) => d.toLocaleDateString('en-CA');
const dayTitle = (key) => {
  const t = ymd(new Date()); const y = ymd(new Date(Date.now() - 864e5));
  if (key === t) return 'Today';
  if (key === y) return 'Yesterday';
  return new Date(key + 'T00:00:00').toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' });
};
const money = (n) => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK');
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const NEGATIVE = /\.(cancel|delete|return)$/;

export default function ActivityPage() {
  const { list } = useDataStore();
  const all = list('activity_log');
  const [range, setRange] = useState('7');
  const [group, setGroup] = useState('');
  const [person, setPerson] = useState('');
  const [q, setQ] = useState('');

  const people = useMemo(() => {
    const m = new Map();
    for (const r of all) { const k = r.user_name || 'Owner'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  }, [all]);

  const rows = useMemo(() => {
    const from = range === 'all' ? null
      : range === 'today' ? new Date(new Date().setHours(0, 0, 0, 0))
        : new Date(Date.now() - Number(range) * 864e5);
    const s = q.trim().toLowerCase();
    return all
      .filter((r) => { const d = parse(r.at); return !isNaN(d) && (!from || d >= from); })
      .filter((r) => inGroup(String(r.action || ''), group))
      .filter((r) => !person || (r.user_name || 'Owner') === person)
      .filter((r) => !s || `${r.summary} ${r.ref || ''} ${r.user_name || ''}`.toLowerCase().includes(s))
      .sort((a, b) => parse(b.at) - parse(a.at));
  }, [all, range, group, person, q]);

  const days = useMemo(() => {
    const m = new Map();
    for (const r of rows.slice(0, 600)) { const k = ymd(parse(r.at)); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return [...m.entries()];
  }, [rows]);

  const sales = rows.filter((r) => r.action === 'sale.create');
  const salesAmount = sales.reduce((t, r) => t + (Number(r.amount) || 0), 0);
  const fromWeb = rows.filter((r) => String(r.summary || '').endsWith('· web')).length;

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
          <p className="mt-1 text-sm text-muted-foreground">Who did what — at the counter PCs and here on the web.</p>
        </div>
        <div className="flex rounded-full bg-muted p-0.5">
          {RANGES.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setRange(k)}
              className={cn('h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors', range === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Actions', rows.length.toLocaleString('en-PK')],
          ['Sales made', `${sales.length.toLocaleString('en-PK')}`],
          ['Sales amount', `Rs ${money(salesAmount)}`],
          ['Done on the web', fromWeb.toLocaleString('en-PK')],
        ].map(([l, v]) => (
          <div key={l} className="rounded-[20px] border border-border/70 bg-card px-4 py-3.5">
            <p className="text-[12px] text-muted-foreground">{l}</p>
            <p className="mt-1 text-[20px] font-semibold tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-[24px] border border-border/70 bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bill number, customer, product…"
              className="h-9 w-full rounded-full border border-border/70 bg-background pl-9 pr-8 text-[13px] outline-none focus:border-foreground/30" />
            {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X size={14} /></button>}
          </div>
          <select value={person} onChange={(e) => setPerson(e.target.value)}
            className="h-9 rounded-full border border-border/70 bg-background px-3 text-[13px] outline-none">
            <option value="">Everyone</option>
            {people.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.n})</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setGroup(k)}
              className={cn('h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors', group === k ? 'border-foreground bg-foreground text-background' : 'border-border/70 text-muted-foreground hover:text-foreground')}>{l}</button>
          ))}
        </div>
      </div>

      {days.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-border/80 px-6 py-16 text-center">
          <p className="text-[15px] font-medium">Nothing here for this filter</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Sales, payments, expenses and stock changes appear as they happen — from the counter PCs and from here.</p>
        </div>
      ) : days.map(([day, items]) => (
        <section key={day}>
          <p className="mb-2 px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{dayTitle(day)} · {items.length}</p>
          <ol className="overflow-hidden rounded-[22px] border border-border/70 bg-card">
            {items.map((r) => {
              const [Icon, tone, verb] = meta(r.action);
              const web = String(r.summary || '').endsWith('· web');
              const summary = web ? String(r.summary).slice(0, -6) : r.summary;
              const to = r.entity_type === 'customer' && r.entity_id ? `/customers/${r.entity_id}` : r.entity_type === 'vendor' && r.entity_id ? `/vendors/${r.entity_id}` : null;
              return (
                <li key={r.id} className="flex items-start gap-3 border-b border-border/60 px-4 py-3 last:border-0">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground/80">{initials(r.user_name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px]"><span className="font-semibold">{r.user_name || 'Owner'}</span> <span className="text-muted-foreground">{verb}</span>
                      {web && <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-1.5 py-px text-[10.5px] font-medium text-sky-700 dark:text-sky-400"><Globe size={10} /> web</span>}
                    </p>
                    <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{to ? <Link to={to} className="hover:text-foreground hover:underline">{summary}</Link> : summary}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={cn('flex h-6 w-6 items-center justify-center rounded-full', tone)}><Icon size={12} /></span>
                    {r.amount != null && Number(r.amount) !== 0 && (
                      <span className={cn('text-[12.5px] font-semibold tabular-nums', NEGATIVE.test(r.action) ? 'text-rose-600 dark:text-rose-400' : '')}>Rs {money(r.amount)}</span>
                    )}
                    <span className="text-[11px] text-muted-foreground">{parse(r.at).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {rows.length > 600 && <p className="text-center text-[12px] text-muted-foreground">Showing the latest 600 — narrow the dates or search to see older ones.</p>}
    </div>
  );
}
