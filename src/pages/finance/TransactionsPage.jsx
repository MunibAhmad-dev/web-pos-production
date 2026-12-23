import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, X, Printer, Download, Undo2, MoreHorizontal, Pencil, Ban, MessageCircle, Receipt, RefreshCw,
  UserRound, XCircle, TrendingUp, Tag, AlertCircle, CreditCard,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { DatePicker } from '@/components/form/date-picker';
import { cn } from '@/lib/utils';
import { parseDate } from '@/lib/customerAccount';
import { StaffAvatar } from '../../desktop/components/StaffAvatar';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import EditSaleModal from '../../components/sales/EditSaleModal';
import { receiptLines, useSaleRows, useSaleActions, ReturnDialog, CancelSaleDialog, fmtDay, fmtTime } from '../../components/sales/saleActions';
import { getReceiptSettings, printInvoice, downloadInvoicePdf, buildWhatsAppLink } from '../../utils/receipt';

// "Bills" as on the desktop (pages/Transactions.tsx): headline, five figures, bills grouped by day and a side
// panel for one bill. Figures cover every bill in the chosen dates, not only the rows shown so far.

const EASE = [0.22, 1, 0.36, 1];
const PAGE_SIZE = 50;
const PERIODS = [['today', 'Today'], ['weekly', '7 days'], ['monthly', '30 days'], ['custom', 'Custom']];
const VIEWS = [['all', 'All'], ['owed', 'Owed'], ['edited', 'Edited'], ['void', 'Cancelled & returned']];
const COLS = 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_110px_130px_40px]';

const money = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12)); };
const dayOf = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? ymd(d) : ''; };
const dayTitle = (key) => {
  if (!key) return 'No date';
  if (key === daysAgo(0)) return 'Today';
  if (key === daysAgo(1)) return 'Yesterday';
  return new Date(`${key}T00:00:00`).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: key.slice(0, 4) === daysAgo(0).slice(0, 4) ? undefined : 'numeric' });
};
const longDate = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—'; };
const shortDay = (key) => new Date(`${key}T00:00:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
const looksLikeBillNo = (q) => /^(inv-|\d{3,})/i.test(q);

const isCheque = (m) => /che(q|ck)/i.test(String(m || ''));
const methodText = (m) => { const k = String(m || 'cash').toLowerCase().replace(/[_-]+/g, ' '); return k.charAt(0).toUpperCase() + k.slice(1); };
const methodDot = (m) => {
  const k = String(m || '').toLowerCase();
  if (isCheque(k) || /credit|udhaa?r|loan/.test(k)) return 'bg-violet-500';
  return /online|bank|card|jazz|easy/.test(k) ? 'bg-sky-500' : 'bg-emerald-500';
};

const itemsText = (r) => r.lines.map((l) => `${l.product_name} (${/^[\d.,]+$/.test(l.view.qty) ? `x${l.view.qty}` : l.view.qty})`).join(', ');
const isVoid = (r) => r.state === 'cancelled' || r.state === 'returned';
const owes = (r) => r.remaining > 0.5;
const net = (r) => (r.state === 'returned' || r.state === 'cancelled' ? r.total : Math.max(0, r.total - r.returned));
const STATE = {
  paid: ['Paid', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'],
  partial: ['Part paid', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'],
  unpaid: ['Unpaid', 'bg-rose-500/10 text-rose-700 dark:text-rose-400'],
  returned: ['Returned', 'bg-rose-500/10 text-rose-700 dark:text-rose-400'],
  cancelled: ['Cancelled', 'bg-rose-500/10 text-rose-700 dark:text-rose-400'],
};

function StateBadge({ r, className }) {
  if (!r.customer && r.state === 'paid') return null; // walk-in bills are paid at the counter
  const [label, tone] = STATE[r.state];
  return <span className={cn('rounded-full px-2 py-px text-[10.5px] font-semibold', tone, className)}>{label}</span>;
}
function Method({ r }) {
  return <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground/80"><span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', methodDot(r.method))} />{methodText(r.method)}</span>;
}
function Staff({ name }) {
  if (!name) return <span className="text-[12.5px] text-muted-foreground">Not recorded</span>;
  return <span className="flex min-w-0 items-center gap-2"><StaffAvatar name={name} size={24} /><span className="truncate text-[12.5px] font-medium">{name}</span></span>;
}
function Pills({ value, options, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full bg-muted/70 p-0.5 [scrollbar-width:none]">
      {options.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={cn('h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-medium transition-all',
            value === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
      ))}
    </div>
  );
}
function Line({ label, value, tone, strong }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'pt-1 text-[14px] font-semibold')}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span><span className={cn('tabular-nums', tone)}>{value}</span>
    </div>
  );
}

export default function TransactionsPage() {
  const navigate = useNavigate();
  const { list, refresh, ensureFullHistory, historyLoaded } = useDataStore();
  const { showToast } = useToast();
  const { user } = useAuth();
  const rows = useSaleRows();
  const { cancelSale, saveEdit } = useSaleActions();
  const activity = list('activity_log');

  const [period, setPeriod] = useState('today');
  const [from, setFrom] = useState(daysAgo(0));
  const [to, setTo] = useState(daysAgo(0));
  const [search, setSearch] = useState('');
  const [view, setView] = useState('all');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState(null);
  const [returning, setReturning] = useState(null);
  const [editing, setEditing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const q = search.trim().toLowerCase();
  const everyDate = looksLikeBillNo(q);
  // A customer's payments settle their oldest bills first, so what a bill still owes is only right once the
  // older bills are in memory. Until then the page shows placeholders, not a too-small balance.
  useEffect(() => { if (!historyLoaded) ensureFullHistory(); }, [historyLoaded, ensureFullHistory]);
  useEffect(() => setShown(PAGE_SIZE), [period, from, to, search, view]);

  const store = useMemo(() => {
    const local = getReceiptSettings(); const synced = list('settings')?.[0] || {};
    return {
      store_name: local.store_name || synced.store_name || user?.store_name || 'My Store',
      store_address: local.store_address || synced.store_address || '',
      store_phone: local.store_phone || synced.store_phone || '',
    };
  }, [list, user]);

  const inPeriod = useMemo(() => {
    const start = period === 'today' ? daysAgo(0) : period === 'weekly' ? daysAgo(6) : period === 'monthly' ? daysAgo(29) : from;
    const end = period === 'custom' ? to : '';
    return rows.filter((r) => { const d = dayOf(r.date); return (!start || d >= start) && (!end || d <= end); });
  }, [rows, period, from, to]);

  const filtered = useMemo(() => (everyDate ? rows : inPeriod).filter((r) => (!q || r.search.includes(q))
    && (view === 'all' || (view === 'owed' ? owes(r) : view === 'edited' ? r.edited : isVoid(r)))), [rows, inPeriod, everyDate, q, view]);

  const groups = useMemo(() => {
    const byDay = new Map();
    for (const r of filtered) {
      const key = dayOf(r.date);
      if (!byDay.has(key)) byDay.set(key, { key, rows: [], count: 0, sum: 0 });
      const g = byDay.get(key); g.count += 1; if (!isVoid(r)) g.sum += net(r);
      g.rows.push(r);
    }
    let left = shown; const out = [];
    for (const g of byDay.values()) { if (left <= 0) break; out.push({ ...g, rows: g.rows.slice(0, left) }); left -= g.rows.length; }
    return out;
  }, [filtered, shown]);

  const kpi = useMemo(() => {
    const live = inPeriod.filter((r) => !isVoid(r)); const owing = inPeriod.filter(owes);
    const cheques = live.filter((r) => isCheque(r.method)); const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);
    return {
      bills: live.length, voided: inPeriod.length - live.length, revenue: sum(live, net), discounts: sum(live, (r) => r.discount),
      owed: sum(owing, (r) => r.remaining), owedCount: owing.length, cheques: cheques.length, chequeTotal: sum(cheques, (r) => r.total),
    };
  }, [inPeriod]);

  const phrase = period === 'today' ? 'today' : period === 'weekly' ? 'in the last 7 days' : period === 'monthly' ? 'in the last 30 days'
    : from && to ? (from === to ? `on ${shortDay(from)}` : `from ${shortDay(from)} to ${shortDay(to)}`) : '';
  const tiles = [
    { label: 'Bills', value: kpi.bills.toLocaleString('en-PK'), hint: `${kpi.voided} cancelled or returned`, icon: Receipt, grad: 'from-sky-400 to-blue-600' },
    { label: 'Average bill', money: kpi.bills ? kpi.revenue / kpi.bills : 0, hint: 'Net sales ÷ bills', icon: TrendingUp, grad: 'from-emerald-400 to-emerald-600' },
    { label: 'Discounts given', money: kpi.discounts, hint: 'Across these bills', icon: Tag, grad: 'from-amber-300 to-orange-500' },
    { label: 'Customers owe', money: kpi.owed, hint: `${kpi.owedCount} bill${kpi.owedCount === 1 ? '' : 's'} with a balance`, icon: AlertCircle, grad: kpi.owed > 0.5 ? 'from-rose-400 to-rose-600' : 'from-slate-300 to-slate-500', tone: kpi.owed > 0.5 && 'text-rose-600 dark:text-rose-400' },
    { label: 'Paid by cheque', money: kpi.chequeTotal, hint: `${kpi.cheques} bill${kpi.cheques === 1 ? '' : 's'}`, icon: CreditCard, grad: 'from-violet-400 to-indigo-600' },
  ];

  const invoiceData = (r) => ({
    saleId: r.id, items: receiptLines(r.lines),
    subtotal: r.subtotal, discount: r.discount, total: r.total, paymentMethod: r.method || 'cash',
    settings: { ...getReceiptSettings(), ...store }, date: `${fmtDay(r.date)} ${fmtTime(r.date)}`,
    customerName: r.customer?.name, customerPhone: r.customer?.phone, amountPaid: r.paid, balance: r.remaining,
  });
  const print = (r) => printInvoice(invoiceData(r));
  const pdf = async (r) => { try { await downloadInvoicePdf(invoiceData(r)); } catch { showToast('Could not create the PDF', 'error'); } };
  const whatsApp = (r) => window.open(buildWhatsAppLink(invoiceData(r)), '_blank', 'noopener');
  const doCancel = async () => {
    const r = cancelling; setCancelling(null);
    if (r) { try { await cancelSale(r); } catch (e) { showToast(e?.message || 'Could not cancel', 'error'); } }
  };
  const canReturn = (r) => !isVoid(r) && r.lines.length > 0;
  const canEdit = (r) => canReturn(r) && r.returned <= 0;

  const open = openId == null ? null : rows.find((r) => String(r.id) === String(openId)) || null;
  const busy = !!(returning || editing || cancelling);
  useEffect(() => {
    if (openId == null || busy) return undefined;
    const k = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) setOpenId(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [openId, busy]);
  const history = useMemo(() => (openId == null ? [] : activity
    .filter((a) => a.entity_type === 'sale' && String(a.entity_id) === String(openId))
    .sort((a, b) => (parseDate(b.at)?.getTime() || 0) - (parseDate(a.at)?.getTime() || 0))), [activity, openId]);

  const rowMenu = (r) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={
        <button type="button" onClick={(e) => e.stopPropagation()} aria-label={`More actions for ${r.no}`}
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground data-[popup-open]:bg-muted"><MoreHorizontal size={16} /></button>
      } />
      <DropdownMenuContent align="end" className="w-52 rounded-xl" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => print(r)} className="h-8 px-2"><Printer /> Print</DropdownMenuItem>
        <DropdownMenuItem onClick={() => pdf(r)} className="h-8 px-2"><Download /> Save as PDF</DropdownMenuItem>
        {r.phone && <DropdownMenuItem onClick={() => whatsApp(r)} className="h-8 px-2"><MessageCircle /> Send on WhatsApp</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!canEdit(r)} onClick={() => setEditing(r)} className="h-8 px-2"><Pencil /> Edit items</DropdownMenuItem>
        <DropdownMenuItem disabled={!canReturn(r)} onClick={() => setReturning(r)} className="h-8 px-2"><Undo2 /> Return items</DropdownMenuItem>
        {r.customer && <DropdownMenuItem onClick={() => navigate(`/customers/${r.customer.id}`)} className="h-8 px-2"><UserRound /> Customer account</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" disabled={r.state === 'cancelled'} onClick={() => setCancelling(r)} className="h-8 px-2"><Ban /> Cancel bill</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-7 pb-16 pt-2">
      {/* Headline */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[13px] text-muted-foreground">Net sales {phrase}</p>
          <h1 className="mt-1 text-[40px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[52px]">
            <span className="mr-1.5 text-[24px] font-normal opacity-50 sm:text-[28px]">Rs</span>{historyLoaded ? money(kpi.revenue) : <span className="inline-block h-9 w-52 animate-pulse rounded-xl bg-muted align-bottom" />}
          </h1>
          <p className="mt-3 text-[13.5px] text-muted-foreground">{historyLoaded ? <><span className="font-semibold text-foreground">{kpi.bills.toLocaleString('en-PK')}</span> bill{kpi.bills === 1 ? '' : 's'} after returns and cancellations</> : 'Adding up your bills…'}</p>
        </div>
        <div className="flex flex-col items-start gap-2.5 sm:items-end">
          <div className="flex items-center gap-2">
            <Pills label="Period" value={period} options={PERIODS} onChange={setPeriod} />
            <button type="button" aria-label="Refresh" onClick={async () => { setRefreshing(true); try { await refresh?.(); } finally { setRefreshing(false); } }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition hover:text-foreground"><RefreshCw size={15} className={cn(refreshing && 'animate-spin')} /></button>
          </div>
          {period === 'custom' && (
            <div className="flex items-center gap-2">
              <DatePicker value={from} placeholder="From" className="h-9 w-[142px] rounded-full text-[12.5px]"
                onChange={(e) => { const v = e.target.value; if (!v) return; setFrom(v); if (to < v) setTo(v); }} />
              <span className="text-[12.5px] text-muted-foreground">to</span>
              <DatePicker value={to} placeholder="To" className="h-9 w-[142px] rounded-full text-[12.5px]"
                onChange={(e) => { const v = e.target.value; if (!v) return; setTo(v); if (from > v) setFrom(v); }} />
            </div>
          )}
        </div>
      </motion.section>

      {/* Figures */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 rounded-[22px] border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5 max-sm:last:col-span-2">
            <span className={cn('flex h-9 w-9 items-center justify-center rounded-[11px] bg-gradient-to-br text-white', t.grad)}><t.icon size={16} strokeWidth={2.1} /></span>
            <p className="mt-4 text-[12.5px] font-medium text-foreground/70">{t.label}</p>
            <p className={cn('mt-1 text-[20px] font-semibold leading-tight tracking-[-0.025em] tabular-nums sm:text-[22px]', historyLoaded && t.tone)}>
              {!historyLoaded ? <span className="inline-block h-5 w-20 animate-pulse rounded-md bg-muted" /> : t.value ?? <><span className="mr-0.5 text-[13px] font-normal opacity-50">Rs</span>{money(t.money)}</>}
            </p>
            <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{historyLoaded ? t.hint : '\u00a0'}</p>
          </div>
        ))}
      </section>

      {/* Bills */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative max-sm:w-full">
            <Search size={14} className="absolute left-3.5 top-5 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice, customer or item" aria-label="Search bills"
              className="h-10 w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05] sm:w-[320px]" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>}
            {everyDate && <p className="mt-1 pl-4 text-[11px] text-muted-foreground">Searching every date</p>}
          </div>
          <Pills label="Show" value={view} options={VIEWS} onChange={setView} />
        </div>

        <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
          <div className={cn('hidden gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground lg:grid', COLS)}>
            <span>Bill</span><span>Items</span><span>Sold by</span><span>Payment</span><span className="text-right">Amount</span><span />
          </div>

          {!historyLoaded ? (
            <div className="divide-y divide-border/40" aria-busy="true">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
                  <div className="h-9 w-9 rounded-full bg-muted" />
                  <div className="flex-1 space-y-2"><div className="h-3 w-40 max-w-full rounded bg-muted" /><div className="h-2.5 w-28 rounded bg-muted" /></div>
                  <div className="h-3 w-20 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="px-6 py-20 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Receipt size={20} /></span>
              <p className="mt-3 text-[14px] font-medium">{search ? `Nothing found for “${search.trim()}”` : view !== 'all' ? 'No bills in this view' : 'No sales yet'}</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">{search ? 'Try an invoice number, a customer or an item name, or pick a longer period.' : `Bills ${phrase} will show up here.`}</p>
            </div>
          ) : groups.map((g) => (
            <div key={g.key}>
              <div className="flex items-center justify-between border-b border-border/50 bg-muted/20 px-5 py-2">
                <p className="text-[12.5px] font-semibold">{dayTitle(g.key)} <span className="ml-1 font-normal text-muted-foreground">{g.count}</span></p>
                <p className="text-[12px] tabular-nums text-muted-foreground">Rs {money(g.sum)}</p>
              </div>
              <div className="divide-y divide-border/40 border-b border-border/40 last:border-b-0">
                {g.rows.map((r) => {
                  const voided = isVoid(r); const owed = owes(r);
                  return (
                    <div key={r.key} role="button" tabIndex={0} onClick={() => setOpenId(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setOpenId(r.id); }}
                      className={cn('grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/35 focus:outline-none focus-visible:bg-muted/50 sm:px-5', COLS, openId === r.id && 'bg-muted/40')}>
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', voided ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' : owed ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400')}>
                          {voided ? <XCircle size={16} /> : <Receipt size={16} />}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-[13px] font-semibold tabular-nums"><span className="truncate">{r.no}</span>
                            {r.edited && <span title={`Edited ${fmtDay(r.raw.edited_at)} ${fmtTime(r.raw.edited_at)}`} className="hidden shrink-0 rounded-full bg-amber-500/10 px-1.5 py-px text-[10px] font-semibold sm:inline text-amber-700 dark:text-amber-400">Edited</span>}
                          </p>
                          <p className="truncate text-[12px] text-muted-foreground"><span className={cn(r.customer && 'font-medium text-foreground/80')}>{r.customer ? r.party : 'Walk-in'}</span> · {fmtTime(r.date)}</p>
                          <div className="mt-1 flex items-center gap-2 lg:hidden"><Method r={r} /><StateBadge r={r} />{r.edited && <span className="rounded-full bg-amber-500/10 px-2 py-px text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 sm:hidden">Edited</span>}</div>
                        </div>
                      </div>
                      <p className="hidden truncate text-[12.5px] text-muted-foreground lg:block" title={itemsText(r)}>{itemsText(r) || '—'}</p>
                      <div className="hidden min-w-0 lg:block"><Staff name={r.raw.created_by} /></div>
                      <div className="hidden min-w-0 flex-col items-start gap-1 lg:flex"><Method r={r} /><StateBadge r={r} /></div>
                      <div className="text-right">
                        <p className={cn('whitespace-nowrap text-[14.5px] font-semibold tabular-nums', voided && 'text-muted-foreground line-through decoration-1')}>Rs {money(net(r))}</p>
                        {owed ? <p className="whitespace-nowrap text-[11.5px] font-medium tabular-nums text-rose-600 dark:text-rose-400">Owes Rs {money(r.remaining)}</p>
                          : r.discount > 0 ? <p className="whitespace-nowrap text-[11.5px] tabular-nums text-muted-foreground">−Rs {money(r.discount)} off</p> : null}
                      </div>
                      <div className="hidden justify-end lg:flex" onClick={(e) => e.stopPropagation()}>{rowMenu(r)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {historyLoaded && filtered.length > 0 && (
            <div className="flex items-center justify-between border-t border-border/50 px-5 py-3">
              <span className="text-[12px] tabular-nums text-muted-foreground">{filtered.length > shown ? `Showing ${shown.toLocaleString('en-PK')} of ${filtered.length.toLocaleString('en-PK')}` : `${filtered.length.toLocaleString('en-PK')} bill${filtered.length === 1 ? '' : 's'}`}</span>
              {filtered.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted">Show more</button>}
            </div>
          )}
        </div>
      </section>

      {/* One bill */}
      {open && createPortal(
            <div className="fixed inset-0 z-50 flex justify-end text-foreground">
              <div className="absolute inset-0 bg-black/40" onClick={() => setOpenId(null)} />
              <motion.aside role="dialog" aria-modal="true" aria-label={`Bill ${open.no}`}
                className="relative flex h-full w-full max-w-[480px] flex-col border-l border-border/60 bg-background shadow-[0_0_80px_-20px_rgba(0,0,0,0.5)]"
                initial={{ x: 40 }} animate={{ x: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold tabular-nums">{open.no}</p>
                    <p className="text-[12.5px] text-muted-foreground">{longDate(open.date)}, {fmtTime(open.date)}</p>
                  </div>
                  <div className="flex items-center gap-1">{rowMenu(open)}
                    <button type="button" onClick={() => setOpenId(null)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={17} /></button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-6">
                  <div className="rounded-[22px] border border-border/60 bg-card p-5">
                    <p className="text-[12.5px] text-muted-foreground">{isVoid(open) ? `${STATE[open.state][0]} bill` : 'Total'}</p>
                    <p className={cn('mt-1 text-[36px] font-semibold leading-none tracking-[-0.03em] tabular-nums', isVoid(open) && 'text-muted-foreground line-through decoration-2')}><span className="mr-1 text-[20px] font-normal opacity-50">Rs</span>{money(net(open))}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2"><Method r={open} /><StateBadge r={open} />
                      {open.edited && <span className="rounded-full bg-amber-500/10 px-2 py-px text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">Edited</span>}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/50 pt-4">
                      <div className="min-w-0"><p className="text-[11.5px] text-muted-foreground">Customer</p><p className="mt-1 truncate text-[13.5px] font-medium">{open.customer ? open.party : 'Walk-in'}</p>{open.phone && <p className="text-[12px] tabular-nums text-muted-foreground">{open.phone}</p>}</div>
                      <div className="min-w-0"><p className="mb-1 text-[11.5px] text-muted-foreground">Sold by</p><Staff name={open.raw.created_by} /></div>
                    </div>
                  </div>

                  <p className="mb-2 mt-6 text-[12.5px] font-semibold">Items</p>
                  <div className="overflow-hidden rounded-2xl border border-border/60">
                    {open.lines.length === 0 ? <p className="p-4 text-[12.5px] text-muted-foreground">The items on this bill haven’t reached the web yet.</p> : (
                      <div className="divide-y divide-border/40">
                        {open.lines.map((i) => (
                          <div key={i.id} className="flex items-center gap-3 px-4 py-3">
                            <span className="flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-lg bg-muted px-2 text-[12px] font-semibold tabular-nums">{i.view.qty}</span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-medium" title={i.product_name}>{i.product_name}</p>
                              <p className="text-[11.5px] tabular-nums text-muted-foreground">{i.view.rate}{/\/kg$/.test(i.view.rate) ? '' : ' each'}{i.returnedQty > 0 && <span className="ml-1.5 font-medium text-rose-600 dark:text-rose-400">{i.view.returned} returned</span>}</p>
                            </div>
                            <span className="shrink-0 text-[13px] font-semibold tabular-nums">Rs {money(i.view.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="space-y-1.5 border-t border-border/60 bg-muted/25 px-4 py-3 text-[13px]">
                      <Line label="Subtotal" value={`Rs ${money(open.subtotal)}`} />
                      {open.discount > 0 && <Line label="Discount" value={`−Rs ${money(open.discount)}`} tone="text-rose-600 dark:text-rose-400" />}
                      {open.returned > 0 && !isVoid(open) && <Line label="Returned" value={`−Rs ${money(open.returned)}`} tone="text-rose-600 dark:text-rose-400" />}
                      <Line strong label="Total" value={`Rs ${money(net(open))}`} />
                      {!isVoid(open) && <Line label="Paid" value={`Rs ${money(open.customer ? open.paid : net(open))}`} tone="text-emerald-600 dark:text-emerald-400" />}
                      {open.writeOff > 0 && <Line label="Written off" value={`Rs ${money(open.writeOff)}`} />}
                      {owes(open) && <div className="flex justify-between font-semibold text-rose-600 dark:text-rose-400"><span>Still owed</span><span className="tabular-nums">Rs {money(open.remaining)}</span></div>}
                    </div>
                  </div>

                  {history.length > 0 && (<>
                    <p className="mb-2 mt-6 text-[12.5px] font-semibold">History</p>
                    <ul className="divide-y divide-border/40 rounded-2xl border border-border/60 px-4">
                      {history.map((h) => (
                        <li key={h.id} className="py-3 text-[12.5px]"><p className="font-medium">{h.summary || 'Changed'}</p><p className="mt-0.5 text-[11.5px] text-muted-foreground">{h.user_name ? `${h.user_name}, ` : ''}{fmtDay(h.at)} {fmtTime(h.at)}</p></li>
                      ))}
                    </ul>
                  </>)}
                </div>

                <div className="grid grid-cols-4 gap-2 border-t border-border/60 px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-6">
                  {[['Print', Printer, () => print(open), true], ['PDF', Download, () => pdf(open), true], ['Edit', Pencil, () => setEditing(open), canEdit(open)], ['Return', Undo2, () => setReturning(open), canReturn(open)]].map(([l, Icon, run, on]) => (
                    <button key={l} type="button" disabled={!on} onClick={run} title={l === 'Edit' && !on && open.returned > 0 && !isVoid(open) ? 'Items were returned, so this bill can’t be edited' : undefined}
                      className="flex h-14 flex-col items-center justify-center gap-1 rounded-2xl border border-border/70 text-[12px] font-medium hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"><Icon size={16} className="text-muted-foreground" />{l}</button>
                  ))}
                </div>
              </motion.aside>
            </div>, document.body)}

      {returning && <ReturnDialog row={returning} onClose={() => setReturning(null)} />}
      <EditSaleModal open={!!editing} onClose={() => setEditing(null)} sale={editing?.raw} items={editing?.lines || []} products={list('product')} onSave={(p) => saveEdit(editing, p)} />
      <CancelSaleDialog row={cancelling} onClose={() => setCancelling(null)} onConfirm={doCancel} />
    </div>
  );
}
