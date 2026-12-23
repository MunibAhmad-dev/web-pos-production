import { api } from '../api';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StockValuationReport from '../components/StockValuationReport';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import dayjs from '../lib/dates';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { RefreshCw, Search, X, Package, ShoppingBag, Users, Truck, Receipt, FileText, ArrowRight, Minus, Equal, BarChart3 } from 'lucide-react';
import { DatePickerInput } from '../ui/date-picker-input';
import { useNotifications } from '../hooks/useNotifications';
import { cn } from '../lib/utils';
import { useReloadOn } from '../records';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';

const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const short = (n) => { const a = Math.abs(n); return a >= 1e7 ? `${(n / 1e7).toFixed(1)}cr` : a >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : a >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n)); };
function Money({ v, className }) {
    return <span className={cn('tabular-nums', className)}>{v < 0 && '−'}<span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(Math.abs(v))}</span>;
}

function range(period, cs, ce) {
    if (period === 'custom')
        return { startDate: dayjs(cs).startOf('day').toISOString(), endDate: dayjs(ce).endOf('day').toISOString() };
    const end = dayjs().endOf('day').toISOString();
    const start = period === 'today' ? dayjs().startOf('day') : period === 'week' ? dayjs().subtract(6, 'day').startOf('day') : period === 'month' ? dayjs().startOf('month') : dayjs().startOf('year');
    return { startDate: start.toISOString(), endDate: end };
}

const ChartTip = ({ active, payload, label }) => {
    if (!active || !payload?.length)
        return null;
    const p = payload[0].payload;
    return (<div className="rounded-[1rem] border border-border/60 bg-popover px-3.5 py-2.5 shadow-xl">
      <p className="text-[11.5px] text-muted-foreground">{p.full || label}</p>
      <p className="mt-0.5 text-[14px] font-semibold tabular-nums">Rs {rs(p.total)}</p>
      <p className="text-[11.5px] text-muted-foreground">{p.count} bill{p.count === 1 ? '' : 's'}</p>
    </div>);
};

/* ═══════════════════════════ detailed report drawer ═══════════════════════════ */
function ReportSheet({ title, subtitle, onClose, children }) {
    useEffect(() => {
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [onClose]);
    return createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"/>
      <motion.aside role="dialog" aria-label={title} initial={{ opacity: 0, scale: 0.97, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 10 }} transition={{ duration: 0.3, ease: EASE }} className="relative flex max-h-[88vh] w-[820px] max-w-full flex-col overflow-hidden rounded-[26px] border border-border/60 bg-background shadow-2xl">
        <div className="flex items-start justify-between border-b border-border/50 px-6 pb-4 pt-6">
          <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2><p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17}/></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
      </motion.aside>
    </div>, document.body);
}
function Stats({ items }) {
    return (<div className={cn('grid gap-3', items.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : items.length === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')}>
      {items.map(s => (<div key={s.label} className="rounded-[1rem] border border-border/60 px-4 py-3">
          <p className="text-[12px] text-muted-foreground">{s.label}</p>
          <p className={cn('mt-0.5 text-[19px] font-semibold tracking-tight', s.tone === 'bad' && 'text-rose-600 dark:text-rose-400', s.tone === 'good' && 'text-emerald-600 dark:text-emerald-400', s.tone === 'warn' && 'text-amber-600 dark:text-amber-400')}>{s.value}</p>
        </div>))}
    </div>);
}
function SearchBox({ value, onChange, placeholder }) {
    return (<div className="relative">
      <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="h-10 w-full rounded-full border border-border/70 bg-background pl-9 pr-4 text-[13px] outline-hidden focus:border-foreground/30"/>
    </div>);
}
/** `wide` columns are left out on phones, so the amount always fits. */
function Table({ cols, rows, empty }) {
    const widths = (list) => list.map(c => c.w || 'minmax(0,1fr)').join(' ');
    const style = { '--wide': widths(cols), '--phone': widths(cols.filter(c => !c.wide)) };
    const line = 'grid gap-3 px-4 grid-cols-[var(--phone)] sm:grid-cols-[var(--wide)]';
    return (<div className="overflow-hidden rounded-[1rem] border border-border/60" style={style}>
      <div className={cn(line, 'bg-muted/30 py-2 text-[11.5px] font-medium text-muted-foreground')}>{cols.map(c => <span key={c.label} className={cn(c.right && 'text-right', c.wide && 'max-sm:hidden')}>{c.label}</span>)}</div>
      {rows.length === 0 ? <p className="px-4 py-10 text-center text-[13px] text-muted-foreground">{empty}</p> : rows.map((r, i) => (<div key={i} className={cn(line, 'items-center border-t border-border/40 py-2.5 text-[13px]')}>
          {r.map((cell, j) => <div key={j} className={cn('min-w-0 truncate', cols[j].right && 'text-right tabular-nums', cols[j].wide && 'max-sm:hidden')}>{cell}</div>)}
        </div>))}
    </div>);
}
const useDebounced = (fn, ms = 280) => {
    const t = useRef(null);
    return (q) => { if (t.current)
        clearTimeout(t.current); t.current = setTimeout(() => fn(q), ms); };
};
const Loading = () => <div className="flex h-40 items-center justify-center gap-2 text-[13px] text-muted-foreground"><RefreshCw size={15} className="animate-spin"/>Loading…</div>;

function PurchasesReport({ onClose }) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const load = useCallback((s) => { api.getPurchases({ search: s.trim() || undefined, limit: 60 }).then((r) => { if (r?.success)
        setRows(Array.isArray(r.data) ? r.data : r.data?.purchases || []); }).finally(() => setLoading(false)); }, []);
    const search = useDebounced(load);
    useEffect(() => { load(''); }, [load]);
    const t = rows.reduce((a, p) => ({ total: a.total + (Number(p.total) || 0), paid: a.paid + (Number(p.amount_paid) || 0), due: a.due + Math.max(0, Number(p.balance_due) || 0) }), { total: 0, paid: 0, due: 0 });
    return (<ReportSheet title="Purchases" subtitle="Stock you bought from suppliers — latest first." onClose={onClose}>
      <div className="space-y-4">
        <Stats items={[{ label: 'Bought (shown)', value: <Money v={t.total}/> }, { label: 'Paid', value: <Money v={t.paid}/>, tone: 'good' }, { label: 'Still to pay', value: <Money v={t.due}/>, tone: t.due > 0 ? 'bad' : undefined }]}/>
        <SearchBox value={q} onChange={v => { setQ(v); search(v); }} placeholder="Search a supplier"/>
        {loading ? <Loading /> : <Table cols={[{ label: 'Date', w: '86px' }, { label: 'Supplier', w: 'minmax(0,1.6fr)' }, { label: 'Total', right: true, wide: true, w: '110px' }, { label: 'Paid', right: true, wide: true, w: '110px' }, { label: 'To pay', right: true, w: '110px' }]} empty="No purchases found." rows={rows.map(p => [p.date_created ? dayjs(p.date_created).format('D MMM YYYY') : '—', <span className="font-medium">{p.vendor_name || 'Unknown'}</span>, rs(p.total), rs(p.amount_paid),
                <span className={cn('font-semibold', (Number(p.balance_due) || 0) > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{rs(Math.max(0, Number(p.balance_due) || 0))}</span>])}/>}
      </div>
    </ReportSheet>);
}
function CustomersReport({ onClose }) {
    const [rows, setRows] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    // Server sorts by what they owe, so the top of the list is right even with 100,000 customers.
    const load = useCallback((s) => { api.getCustomers({ search: s.trim() || undefined, limit: 2000 }).then((r) => { if (r?.success) {
        setRows(r.data?.customers || (Array.isArray(r.data) ? r.data : []));
        setTotal(Number(r.data?.total) || 0);
    } }).finally(() => setLoading(false)); }, []);
    const search = useDebounced(load);
    useEffect(() => { load(''); }, [load]);
    const owe = (c) => (Number(c.balance) || 0) + (Number(c.khata_balance) || 0);
    return (<ReportSheet title="Customers who owe" subtitle="Biggest balances first. Includes custom bills (khata)." onClose={onClose}>
      <div className="space-y-4">
        <Stats items={[{ label: 'Customers', value: rs(total || rows.length) }, { label: 'Owed in total', value: <Money v={rows.reduce((s, c) => s + Math.max(0, owe(c)), 0)}/>, tone: 'bad' }]}/>
        <SearchBox value={q} onChange={v => { setQ(v); search(v); }} placeholder="Search name or phone"/>
        {loading ? <Loading /> : <Table cols={[{ label: 'Customer', w: 'minmax(0,1.6fr)' }, { label: 'Phone', wide: true, w: '120px' }, { label: 'Bills', right: true, wide: true, w: '70px' }, { label: 'Bought', right: true, wide: true, w: '110px' }, { label: 'Owes', right: true, w: '110px' }]} empty="No customers found." rows={[...rows].sort((a, b) => owe(b) - owe(a)).slice(0, 60).map(c => [<span className="font-medium">{c.name}</span>, <span className="text-muted-foreground">{c.phone || '—'}</span>, rs(c.total_sales), rs(c.total_spent),
                <span className={cn('font-semibold', owe(c) > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{rs(Math.max(0, owe(c)))}</span>])}/>}
      </div>
    </ReportSheet>);
}
function VendorsReport({ onClose }) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const load = useCallback((s) => { api.getVendors({ search: s.trim() || undefined, limit: 5000 }).then((r) => { if (r?.success)
        setRows(r.data?.vendors || (Array.isArray(r.data) ? r.data : [])); }).finally(() => setLoading(false)); }, []);
    const search = useDebounced(load);
    useEffect(() => { load(''); }, [load]);
    const owe = (v) => (Number(v.balance) || 0) + (Number(v.khata_balance) || 0);
    const sorted = [...rows].sort((a, b) => owe(b) - owe(a));
    const due = rows.reduce((s, v) => s + Math.max(0, owe(v)), 0);
    return (<ReportSheet title="Suppliers you owe" subtitle="What you still have to pay each supplier. Includes custom bills." onClose={onClose}>
      <div className="space-y-4">
        <Stats items={[{ label: 'Suppliers', value: rs(rows.length) }, { label: 'You owe in total', value: <Money v={due}/>, tone: due > 0 ? 'bad' : undefined }]}/>
        <SearchBox value={q} onChange={v => { setQ(v); search(v); }} placeholder="Search a supplier"/>
        {loading ? <Loading /> : <Table cols={[{ label: 'Supplier', w: 'minmax(0,1.6fr)' }, { label: 'Phone', wide: true, w: '130px' }, { label: 'Last activity', wide: true, w: '120px' }, { label: 'You owe', right: true, w: '120px' }]} empty="No suppliers found." rows={sorted.map(v => [<span className="font-medium">{v.name}</span>, <span className="text-muted-foreground">{v.phone || '—'}</span>, v.last_activity ? dayjs(v.last_activity).format('D MMM YYYY') : '—',
                <span className={cn('font-semibold', owe(v) > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{rs(Math.max(0, owe(v)))}</span>])}/>}
      </div>
    </ReportSheet>);
}
/* ═══════════════════════════════ page ═══════════════════════════════ */
export default function Reports() {
    const { addNotification } = useNotifications();
    const navigate = useNavigate();
    const [period, setPeriod] = useState('month');
    const [cs, setCs] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
    const [ce, setCe] = useState(dayjs().format('YYYY-MM-DD'));
    const [loading, setLoading] = useState(true);
    const [rep, setRep] = useState(null);
    const [sub, setSub] = useState(null);
    const { fbr } = useStoreFeatures();
    const [pq, setPq] = useState('');
    const [showAll, setShowAll] = useState(false);
    const reqId = useRef(0);

    const load = useCallback(async () => {
        if (period === 'custom' && (!cs || !ce || cs > ce))
            return;
        const id = ++reqId.current;
        setLoading(true);
        try {
            const { startDate, endDate } = range(period, cs, ce);
            const r = await api.getReport({ startDate, endDate });
            if (id !== reqId.current)
                return; // a newer period was picked meanwhile
            setRep(r?.success ? r.data : null);
            if (!r?.success) addNotification('Could not load reports', r?.error || 'Please try again.', 'error');
        }
        catch {
            addNotification('Could not load reports', 'Please try again.', 'error');
        }
        finally {
            if (id === reqId.current)
                setLoading(false);
        }
    }, [period, cs, ce]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load]);
    useReloadOn(['sale', 'sale_item', 'sale_return', 'sale_return_item', 'expense', 'product'], load);
    const refresh = async () => { setLoading(true); await api.clearReportCache(); await load(); };

    const revenue = Number(rep?.revenue || 0);
    const cogs = Number(rep?.cogs || 0);
    const expenses = Number(rep?.expenses || 0);
    const gross = revenue - cogs;
    const net = gross - expenses;
    const bills = Number(rep?.totalSales || 0);
    const margin = revenue > 0 ? (net / revenue) * 100 : 0;
    const periodWord = period === 'today' ? 'today' : period === 'week' ? 'in the last 7 days' : period === 'month' ? 'this month' : period === 'year' ? 'this year' : `from ${dayjs(cs).format('D MMM')} to ${dayjs(ce).format('D MMM')}`;

    const chart = useMemo(() => {
        if (!rep)
            return [];
        if (period === 'today') {
            const by = new Map((rep.salesByHour || []).map((h) => [Number(h.hour), h]));
            const hrs = [...by.keys()];
            const lo = hrs.length ? Math.min(8, ...hrs) : 8;
            const hi = hrs.length ? Math.max(20, ...hrs) : 20;
            return Array.from({ length: hi - lo + 1 }, (_, i) => { const h = lo + i; const r = by.get(h); return { label: dayjs().hour(h).format('h A'), full: dayjs().hour(h).minute(0).format('h:mm A'), total: Number(r?.total) || 0, count: Number(r?.count) || 0 }; });
        }
        const by = new Map((rep.salesByDay || []).map((d) => [d.day, d]));
        const { startDate, endDate } = range(period, cs, ce);
        const s = dayjs(startDate).startOf('day');
        const e = dayjs(endDate).startOf('day');
        const n = Math.min(400, e.diff(s, 'day') + 1);
        const daysArr = Array.from({ length: n }, (_, i) => { const d = s.add(i, 'day'); const r = by.get(d.format('YYYY-MM-DD')); return { d, total: Number(r?.total) || 0, count: Number(r?.count) || 0 }; });
        if (n > 62) { // a year: one bar per month
            const m = new Map();
            daysArr.forEach(x => { const k = x.d.format('YYYY-MM'); const o = m.get(k) || { label: x.d.format('MMM'), full: x.d.format('MMMM YYYY'), total: 0, count: 0 }; o.total += x.total; o.count += x.count; m.set(k, o); });
            return [...m.values()];
        }
        return daysArr.map(x => ({ label: n <= 7 ? x.d.format('ddd') : x.d.format('D'), full: x.d.format('dddd, D MMMM'), total: x.total, count: x.count }));
    }, [rep, period, cs, ce]);
    const best = useMemo(() => chart.reduce((b, x) => (!b || x.total > b.total ? x : b), null), [chart]);

    const products = useMemo(() => {
        const list = (rep?.topProducts || []);
        const q = pq.trim().toLowerCase();
        return q ? list.filter(p => String(p.name || '').toLowerCase().includes(q)) : list;
    }, [rep, pq]);
    const maxRev = Math.max(1, ...products.map((p) => Number(p.revenue) || 0));
    const payments = rep?.payments || [];
    const payTotal = payments.reduce((s, v) => s + v.revenue, 0);
    const hours = useMemo(() => {
        const arr = Array.from({ length: 24 }, (_, h) => ({ h, total: 0, count: 0 }));
        (rep?.salesByHour || []).forEach((r) => { const h = Number(r.hour); if (arr[h]) {
            arr[h].total = Number(r.total) || 0;
            arr[h].count = Number(r.count) || 0;
        } });
        return arr;
    }, [rep]);
    const busiest = hours.reduce((b, x) => (x.count > b.count ? x : b), hours[0]);
    const maxHour = Math.max(1, ...hours.map(h => h.count));

    const steps = [
        { label: 'Sales', hint: `${rs(bills)} bill${bills === 1 ? '' : 's'}`, v: revenue, op: null, strong: false },
        { label: 'Cost of goods sold', hint: 'What those items cost you', v: cogs, op: Minus, strong: false },
        { label: 'Gross profit', hint: revenue > 0 ? `${((gross / revenue) * 100).toFixed(1)}% of sales` : '—', v: gross, op: Equal, strong: false },
        { label: 'Expenses', hint: 'Rent, bills, salaries…', v: expenses, op: Minus, strong: false },
        { label: 'Net profit', hint: revenue > 0 ? `${margin.toFixed(1)}% of sales` : '—', v: net, op: Equal, strong: true },
    ];

    return (<div className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 pb-16 pt-2">
      {/* header */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">Net profit {periodWord}</p>
          <h1 className={cn('mt-1 text-[36px] font-semibold leading-none sm:text-[44px] tracking-[-0.035em]', net < 0 && 'text-rose-600 dark:text-rose-400')}>{!rep ? <span className="inline-block h-10 w-56 animate-pulse rounded-[0.75rem] bg-muted align-middle"/> : <Money v={net}/>}</h1>
          <p className="mt-2 max-w-2xl text-[14px] text-muted-foreground">
            {!rep ? 'Adding it up…' : <>You sold <b className="font-semibold text-foreground">Rs {rs(revenue)}</b>, the goods cost you <b className="font-semibold text-foreground">Rs {rs(cogs)}</b> and you spent <b className="font-semibold text-foreground">Rs {rs(expenses)}</b> on expenses.</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex max-w-full overflow-x-auto rounded-full [scrollbar-width:none] bg-muted/70 p-0.5">
            {[['today', 'Today'], ['week', '7 days'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']].map(([k, l]) => (<button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-9 shrink-0 rounded-full px-3 text-[13px] sm:px-3.5 font-medium transition-all', period === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>))}
          </div>
          {period === 'custom' && (<>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={cs} max={ce || undefined} onChange={setCs} clearable={false}/>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={ce} min={cs || undefined} onChange={setCe} clearable={false} align="end"/>
          </>)}
          <button type="button" onClick={refresh} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></button>
        </div>
      </motion.section>

      {/* profit, step by step */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {steps.map((s, i) => (<motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: EASE }} className={cn('relative rounded-[22px] border p-5', s.strong && 'max-md:col-span-2', s.strong ? 'border-foreground/80 bg-foreground text-background' : 'border-border/60 bg-card')}>
            {s.op && <span className="absolute -left-[13px] top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground md:flex"><s.op size={12} strokeWidth={2.5}/></span>}
            <p className={cn('text-[12.5px] font-medium', s.strong ? 'text-background/70' : 'text-foreground/70')}>{s.label}</p>
            <p className={cn('mt-1.5 text-[22px] font-semibold leading-tight tracking-[-0.025em]', !s.strong && s.v < 0 && 'text-rose-600 dark:text-rose-400')}>{!rep ? <span className="inline-block h-6 w-24 animate-pulse rounded-[0.25rem] bg-muted/60"/> : <Money v={s.v}/>}</p>
            <p className={cn('mt-1 text-[11.5px]', s.strong ? 'text-background/60' : 'text-muted-foreground')}>{s.hint}</p>
          </motion.div>))}
      </section>

      {/* sales chart */}
      <section className="rounded-[24px] border border-border/60 bg-card p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold">{period === 'today' ? 'Sales by hour' : chart.length > 62 || period === 'year' ? 'Sales by month' : 'Sales by day'}</h3>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{bills ? <>Average bill <b className="font-semibold text-foreground">Rs {rs(revenue / Math.max(1, bills))}</b>{best && best.total > 0 ? <> · best {period === 'today' ? 'hour' : period === 'year' ? 'month' : 'day'}: <b className="font-semibold text-foreground">{best.full}</b> (Rs {rs(best.total)})</> : null}</> : 'No sales in this period yet.'}</p>
          </div>
          <span className="text-[13px] text-muted-foreground">{rs(bills)} bill{bills === 1 ? '' : 's'}</span>
        </div>
        <div className="mt-5 h-[240px] text-foreground">
          {!rep ? <div className="h-full animate-pulse rounded-[1rem] bg-muted/50"/> : chart.every((c) => !c.total) ? (<div className="flex h-full flex-col items-center justify-center text-muted-foreground"><BarChart3 size={26} className="opacity-30"/><p className="mt-2 text-[13px]">Nothing sold in this period.</p></div>) : (<ResponsiveContainer initialDimension={{ width: 1, height: 1 }} width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.07}/>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'currentColor', fillOpacity: 0.5 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8}/>
                <YAxis tick={{ fontSize: 11, fill: 'currentColor', fillOpacity: 0.5 }} axisLine={false} tickLine={false} width={44} tickFormatter={short}/>
                <Tooltip content={<ChartTip />} cursor={{ fill: 'currentColor', fillOpacity: 0.05 }}/>
                <Bar dataKey="total" fill="currentColor" fillOpacity={0.85} radius={[6, 6, 2, 2]} maxBarSize={38}/>
              </BarChart>
            </ResponsiveContainer>)}
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* best sellers */}
        <section className="rounded-[24px] border border-border/60 bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-3 pt-5">
            <div><h3 className="text-[15px] font-semibold">Best-selling items</h3><p className="mt-0.5 text-[12.5px] text-muted-foreground">By money taken {periodWord}, after returns.</p></div>
            <div className="w-[200px]"><SearchBox value={pq} onChange={setPq} placeholder="Find an item"/></div>
          </div>
          {!rep ? <Loading /> : products.length === 0 ? <p className="px-6 pb-10 pt-6 text-center text-[13px] text-muted-foreground">No items sold.</p> : (<div className="divide-y divide-border/40 border-t border-border/50">
              {products.slice(0, showAll ? 50 : 10).map((p, i) => (<div key={p.id} className="px-6 py-2.5">
                  <div className="flex items-center gap-3 text-[13px]">
                    <span className="w-5 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{p.sold} sold</span>
                    <span className="w-[96px] shrink-0 text-right font-semibold tabular-nums">Rs {rs(p.revenue)}</span>
                  </div>
                  <div className="ml-8 mt-1.5 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground/70" style={{ width: `${(Number(p.revenue) / maxRev) * 100}%` }}/></div>
                </div>))}
              {products.length > 10 && (<div className="p-3 text-center"><button type="button" onClick={() => setShowAll(v => !v)} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted/60">{showAll ? 'Show top 10' : `Show top ${Math.min(50, products.length)}`}</button></div>)}
            </div>)}
        </section>

        <div className="flex flex-col gap-4">
          {/* payments */}
          <section className="rounded-[24px] border border-border/60 bg-card p-6">
            <h3 className="text-[15px] font-semibold">How customers paid</h3>
            {payments.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">No sales yet.</p> : (<div className="mt-4 space-y-3">
                {payments.map((v) => {
                const pct = payTotal > 0 ? (v.revenue / payTotal) * 100 : 0;
                return (<div key={v.payment_method}>
                      <div className="flex items-center justify-between text-[13px]"><span className="font-medium">{v.payment_method}</span><span className="tabular-nums text-muted-foreground">{rs(v.count)} bill{v.count === 1 ? '' : 's'} · <span className="font-semibold text-foreground">Rs {rs(v.revenue)}</span></span></div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: EASE }} className="h-full rounded-full bg-foreground/75"/></div>
                        <span className="w-9 text-right text-[11.5px] tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
                      </div>
                    </div>);
            })}
              </div>)}
          </section>
          {/* busiest hours */}
          <section className="rounded-[24px] border border-border/60 bg-card p-6">
            <h3 className="text-[15px] font-semibold">Busiest time of day</h3>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{busiest && busiest.count ? <>Most bills around <b className="font-semibold text-foreground">{dayjs().hour(busiest.h).format('h A')}</b> ({rs(busiest.count)} bills)</> : 'No sales yet.'}</p>
            <div className="mt-4 flex h-20 items-end gap-[3px]">
              {hours.map(h => (<div key={h.h} title={`${dayjs().hour(h.h).format('h A')} · ${h.count} bills · Rs ${rs(h.total)}`} className="flex-1 rounded-t-[3px] bg-foreground transition-all" style={{ height: `${Math.max(3, (h.count / maxHour) * 100)}%`, opacity: h.count ? 0.25 + 0.65 * (h.count / maxHour) : 0.08 }}/>))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10.5px] text-muted-foreground"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span></div>
          </section>
        </div>
      </div>

      {/* detailed reports */}
      <section>
        <h3 className="mb-3 text-[15px] font-semibold">Detailed reports</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {[
            { id: 'inventory', label: 'Stock', desc: 'What’s on the shelves', icon: Package, grad: 'from-emerald-400 to-emerald-600' },
            { id: 'purchases', label: 'Purchases', desc: 'Bought from suppliers', icon: ShoppingBag, grad: 'from-sky-400 to-blue-600' },
            { id: 'customers', label: 'Customers', desc: 'Who owes you', icon: Users, grad: 'from-violet-400 to-violet-600' },
            { id: 'vendors', label: 'Suppliers', desc: 'Who you owe', icon: Truck, grad: 'from-amber-300 to-orange-500' },
            { id: 'expenses', label: 'Expenses', desc: 'Where money went', icon: Receipt, grad: 'from-rose-400 to-rose-600' },
            ...(fbr ? [{ id: 'fbr', label: 'FBR', desc: 'Tax invoices', icon: FileText, grad: 'from-teal-400 to-teal-600' }] : []),
        ].map(r => (<button key={r.id} type="button" onClick={() => (r.id === 'expenses' || r.id === 'fbr' ? navigate(`/${r.id}`) : setSub(r.id))} className="group flex flex-col items-start rounded-[22px] border border-border/60 bg-card p-4 text-left transition hover:border-foreground/20">
              <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]', r.grad)}>
                <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent"/><r.icon size={16} strokeWidth={2.1} className="relative"/>
              </span>
              <p className="mt-3 text-[13.5px] font-semibold">{r.label}</p>
              <p className="text-[12px] text-muted-foreground">{r.desc}</p>
              <ArrowRight size={14} className="mt-2 text-muted-foreground/50 transition group-hover:translate-x-0.5 group-hover:text-foreground"/>
            </button>))}
        </div>
      </section>

      {sub === 'inventory' && <StockValuationReport onClose={() => setSub(null)}/>}
      {sub === 'purchases' && <PurchasesReport onClose={() => setSub(null)}/>}
      {sub === 'customers' && <CustomersReport onClose={() => setSub(null)}/>}
      {sub === 'vendors' && <VendorsReport onClose={() => setSub(null)}/>}
    </div>);
}
