import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, Lock, Unlock, ArrowDownLeft, ArrowUpRight, Wallet, Receipt, Loader2, Search, X, Banknote, CreditCard, ChevronDown } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { DatePicker } from '@/components/form/date-picker';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { localStamp, parseDate } from '@/lib/customerAccount';
import { isActiveSale } from '@/lib/ledger';
import { whoAmI } from '@/lib/activity';
import { StaffAvatar } from '../../desktop/components/StaffAvatar';

// Same page as the desktop's Cash register (pages/CashRegister.tsx): one place for the shift — Today
// (open / close, cash that should be in the drawer, the day's numbers) and History (past shifts).
// The drawer maths is the desktop's get-register-summary / get-register-history, worked out from the
// synced records, so both apps show the same expected cash for the same shift.

const EASE = [0.22, 1, 0.36, 1];
const n0 = (v) => Number(v) || 0;
const rs = (n) => Math.round(n0(n)).toLocaleString('en-PK');
const ts = (s) => { const d = parseDate(s); return d && !isNaN(d.getTime()) ? d.getTime() : NaN; };
const when = (s) => {
  const d = parseDate(s);
  return !d || isNaN(d.getTime()) ? (s ? String(s) : '—') : d.toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const timeOnly = (s) => { const d = parseDate(s); return !d || isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }); };
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const isCancelled = (s) => String(s?.status || '').toLowerCase() === 'cancelled';
const isOpen = (r) => String(r?.status || 'open').toLowerCase() === 'open';

function Money({ v, className }) {
  return <span className={cn('tabular-nums', className)}>{v < 0 && '−'}<span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(Math.abs(v))}</span>;
}
/** Desktop get-register-summary for one shift. */
function useRegisterMath() {
  const { list } = useDataStore();
  const sales = list('sale'); const payments = list('customer_payment'); const returns = list('sale_return');
  const expenses = list('expense'); const accounts = list('account'); const advances = list('employee_advance'); const book = list('account_txn');
  return useMemo(() => {
    const saleById = new Map(sales.map((s) => [String(s.id), s]));
    const acctType = new Map(accounts.map((a) => [String(a.id), String(a.type || 'cash')]));
    const isCash = (accountId) => (acctType.get(String(accountId)) || 'cash') === 'cash';
    // Paid in cash: into the cash account or, when no account was noted, by any way of paying other than card, online or bank.
    const cashPayments = payments.filter((p) => (p.account_id != null ? isCash(p.account_id)
      : p.sale_id == null || ['cash', 'credit', 'udhaar', 'udhar', 'loan', ''].includes(String(saleById.get(String(p.sale_id))?.payment_method || 'cash').toLowerCase())));
    const paysBySale = new Map();
    for (const p of cashPayments) { if (p.sale_id == null) continue; const k = String(p.sale_id); if (!paysBySale.has(k)) paysBySale.set(k, []); paysBySale.get(k).push(p); }
    const summary = (reg) => {
      const a = ts(reg.opened_at || reg.opening_time); const b = reg.closed_at && !isOpen(reg) ? ts(reg.closed_at) : Date.now();
      const inWin = (s) => { const t = ts(s); return t >= a && t <= b; };
      let salesCount = 0, salesTotal = 0, cashSales = 0, onBills = 0, cardSales = 0, creditSales = 0, otherSales = 0;
      for (const s of sales) {
        if (isCancelled(s) || !inWin(s.date_created)) continue;
        const total = n0(s.total); salesCount += 1; salesTotal += total;
        const method = String(s.payment_method || 'cash').toLowerCase();
        if (method === 'cash') {
          if (s.customer_id == null) cashSales += total;
          else { const got = Math.min(total, (paysBySale.get(String(s.id)) || []).filter((p) => inWin(p.date_added)).reduce((t, p) => t + n0(p.amount), 0)); cashSales += got; onBills += got; }
        } else otherSales += total;
        if (method !== 'cash' && !/credit|udhaa?r|loan/.test(method)) cardSales += total; // card, online, bank, cheque
        else if (method !== 'cash') creditSales += total;
      }
      let returnsTotal = 0;
      for (const r of returns) {
        if (!inWin(r.date_created) || isCancelled(saleById.get(String(r.sale_id)))) continue;
        if (r.cash_refunded == null) returnsTotal += n0(r.total_returned);
        else if (r.refund_account_id == null || (acctType.get(String(r.refund_account_id)) || 'cash') === 'cash') returnsTotal += n0(r.cash_refunded);
      }
      let expensesTotal = 0;
      for (const e of expenses) {
        if (!inWin(e.date_added || e.date_created)) continue;
        // Udhar cut from a salary is money the person already had, so it never left the drawer now
        if (e.account_id == null || acctType.get(String(e.account_id)) === 'cash') expensesTotal += n0(e.amount) - n0(e.salary_udhar_cut);
      }
      let advancesOut = 0, repaymentsIn = 0;
      for (const x of advances) {
        // Deleted entries, goods given instead of cash, and bank money don't touch the drawer
        if (!inWin(x.date_added || x.date_created) || x.voided_at || x.via === 'goods') continue;
        if (x.account_id != null && acctType.get(String(x.account_id)) !== 'cash') continue;
        if (x.type === 'advance') advancesOut += n0(x.amount); else if (x.type === 'repayment') repaymentsIn += n0(x.amount);
      }
      // Old udhar received in cash and cash paid to vendors go through the same drawer. Custom bills and vendors are read
      // from the cash book, which notes the account each payment went through.
      let udharReceived = cashPayments.filter((p) => inWin(p.date_added)).reduce((t, p) => t + n0(p.amount), 0) - onBills; let vendorsPaid = 0, vendorsBack = 0;
      for (const t of book) {
        if (!isCash(t.account_id) || !inWin(t.date_created)) continue;
        const category = String(t.category || '').toLowerCase();
        if (t.type === 'in' && category === 'sale' && String(t.note || '').startsWith('Custom Bill Payment Received')) udharReceived += n0(t.amount);
        else if (t.type === 'out' && (category === 'purchase' || category === 'inventory purchase')) vendorsPaid += n0(t.amount);
        else if (t.type === 'in' && category === 'purchase_return') vendorsBack += n0(t.amount);
      }
      const expectedCash = n0(reg.opening_balance) + cashSales + udharReceived - returnsTotal - expensesTotal - advancesOut + repaymentsIn - vendorsPaid + vendorsBack;
      return { salesCount, salesTotal, cashSales, cardSales, creditSales, otherSales, returnsTotal, expensesTotal, advancesOut, repaymentsIn, udharReceived, vendorsPaid, vendorsBack, expectedCash };
    };
    return { summary };
  }, [sales, payments, returns, expenses, accounts, advances, book]);
}

/** What came into and went out of the drawer, line by line. */
const drawerRows = (reg, s) => [
  { label: 'Opening cash', value: n0(reg.opening_balance), sign: 0, icon: Wallet },
  { label: 'Cash sales', value: s.cashSales, sign: 1, icon: ArrowDownLeft },
  { label: 'Old udhar received', value: s.udharReceived, sign: 1, icon: ArrowDownLeft },
  { label: 'Refunds paid out', value: s.returnsTotal, sign: -1, icon: ArrowUpRight },
  { label: 'Paid to vendors', value: s.vendorsPaid, sign: -1, icon: ArrowUpRight },
  { label: 'Money back from vendors', value: s.vendorsBack, sign: 1, icon: ArrowDownLeft },
  { label: 'Cash expenses', value: s.expensesTotal, sign: -1, icon: ArrowUpRight },
  { label: 'Advances to staff', value: s.advancesOut, sign: -1, icon: ArrowUpRight },
  { label: 'Advances repaid', value: s.repaymentsIn, sign: 1, icon: ArrowDownLeft },
].filter((x) => x.sign === 0 || Math.abs(x.value) >= 0.5);

function DrawerRows({ rows }) {
  return (
    <div className="divide-y divide-border/50 rounded-2xl border border-border/60">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
          <span className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
            <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', r.sign > 0 ? 'bg-emerald-500/10 text-emerald-600' : r.sign < 0 ? 'bg-rose-500/10 text-rose-600' : 'bg-muted text-foreground/60')}><r.icon size={12} /></span>
            {r.label}
          </span>
          <span className={cn('shrink-0 font-semibold tabular-nums', r.sign > 0 && 'text-emerald-600 dark:text-emerald-400', r.sign < 0 && 'text-rose-600 dark:text-rose-400')}>{r.sign > 0 ? '+' : r.sign < 0 ? '−' : ''}Rs {rs(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function ShiftSales({ s, className }) {
  if (!s.salesCount) return null;
  return (
    <p className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground', className)}>
      <span>{s.salesCount} sale{s.salesCount === 1 ? '' : 's'} this shift, <span className="font-medium tabular-nums text-foreground">Rs {rs(s.salesTotal)}</span></span>
      {s.cardSales > 0 && <span className="inline-flex items-center gap-1.5"><CreditCard size={13} /> Card, online or bank <span className="font-medium tabular-nums text-foreground">Rs {rs(s.cardSales)}</span> (not in the drawer)</span>}
      {s.creditSales > 0 && <span>On credit <span className="font-medium tabular-nums text-foreground">Rs {rs(s.creditSales)}</span></span>}
    </p>
  );
}

/* ═══════════════════════════════ Today ═══════════════════════════════ */
function TodayView() {
  const { list, pushEntity, historyLoaded } = useDataStore();
  const { showToast } = useToast();
  const { summary: summarize } = useRegisterMath();
  const registers = list('register'); const sales = list('sale'); const expenses = list('expense'); const returns = list('sale_return');
  const accounts = list('account'); const txns = list('account_txn');
  const register = useMemo(() => registers.filter(isOpen).sort((a, b) => ts(b.opened_at) - ts(a.opened_at))[0] || null, [registers]);
  const summary = register ? summarize(register) : null;
  const [opening, setOpening] = useState('');
  const last = register ? null : registers.filter((x) => !isOpen(x) && x.actual_cash != null).sort((a, b) => ts(b.closed_at) - ts(a.closed_at))[0];
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const countedRef = useRef(null);

  const t = ymd(new Date());
  const dayOf = (s) => { const d = parseDate(s); return d && !isNaN(d.getTime()) ? ymd(d) : String(s || '').slice(0, 10); };
  const todaysSales = sales.filter((s) => isActiveSale(s) && dayOf(s.date_created) === t);
  const todayIds = new Set(todaysSales.map((s) => String(s.id)));
  const salesToday = todaysSales.reduce((a, s) => a + n0(s.total), 0) - returns.reduce((a, x) => a + (todayIds.has(String(x.sale_id)) ? n0(x.total_returned) : 0), 0); // after returns, as on the dashboard
  const todaysExpenses = expenses.filter((e) => dayOf(e.date_added || e.date_created) === t).sort((a, b) => ts(b.date_added || b.date_created) - ts(a.date_added || a.date_created));
  const expensesToday = todaysExpenses.reduce((a, e) => a + n0(e.amount), 0);
  const cashAccount = accounts.find((a) => a.type === 'cash' && Number(a.is_default) === 1) || accounts.find((a) => a.type === 'cash');
  const cashBalance = cashAccount
    ? n0(cashAccount.opening_balance) + txns.filter((x) => String(x.account_id) === String(cashAccount.id)).reduce((s, x) => s + (x.type === 'in' ? n0(x.amount) : -n0(x.amount)), 0)
    : 0;
  const expected = summary ? summary.expectedCash : 0;
  const countedNum = parseFloat(counted);
  const diff = Number.isFinite(countedNum) ? countedNum - expected : null;

  const openShift = async () => {
    if (register) { showToast('A shift is already open. Close it first.', 'error'); return; }
    setBusy(true);
    try {
      const now = localStamp();
      await pushEntity('register', 'create', {
        opening_balance: parseFloat(opening) || 0, opened_by: whoAmI().name, status: 'open', opened_at: now, opening_time: now,
        closed_at: null, actual_cash: null, closed_by: null, notes: '',
      });
      showToast(`Shift opened — starting with Rs ${rs(parseFloat(opening) || 0)} in the drawer`);
      setOpening('');
    } catch (e) { showToast(e?.message || 'Could not open the shift', 'error'); }
    finally { setBusy(false); }
  };
  const closeShift = async () => {
    if (!counted.trim()) { showToast('Enter how much cash is in the drawer', 'error'); countedRef.current?.focus(); return; }
    setBusy(true);
    try {
      await pushEntity('register', 'update', { ...register, status: 'closed', closed_at: localStamp(), actual_cash: countedNum || 0, closed_by: whoAmI().name, notes });
      showToast(Math.abs(diff) < 0.5 ? 'Shift closed — the drawer matches exactly' : `Shift closed — drawer is ${diff > 0 ? 'over' : 'short'} by Rs ${rs(Math.abs(diff))}`);
      setCounted(''); setNotes('');
    } catch (e) { showToast(e?.message || 'Could not close the shift', 'error'); }
    finally { setBusy(false); }
  };

  const tiles = [
    { label: 'Sales today', value: salesToday, hint: `${todaysSales.length} bill${todaysSales.length === 1 ? '' : 's'}, after returns`, icon: Receipt, grad: 'from-emerald-400 to-emerald-600' },
    { label: 'Expenses today', value: expensesToday, hint: `${todaysExpenses.length} entr${todaysExpenses.length === 1 ? 'y' : 'ies'}`, icon: ArrowUpRight, grad: 'from-rose-400 to-rose-600' },
    { label: 'Net for the day', value: salesToday - expensesToday, hint: 'Sales minus expenses', icon: Wallet, grad: 'from-sky-400 to-blue-600' },
    { label: 'Cash account', value: cashBalance, wait: !historyLoaded, hint: cashAccount?.name || 'No cash account', icon: Banknote, grad: 'from-amber-300 to-orange-500' },
  ];
  const rows = summary ? drawerRows(register, summary) : [];

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((x, i) => (
          <motion.div key={x.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: EASE }}
            className="rounded-[22px] border border-border/60 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5">
            <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]', x.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" /><x.icon size={16} strokeWidth={2.1} className="relative" />
            </span>
            <p className="mt-4 text-[12.5px] font-medium text-foreground/70">{x.label}</p>
            <p className={cn('mt-1 text-[22px] font-semibold leading-tight tracking-[-0.025em]', x.value < 0 && 'text-rose-600 dark:text-rose-400')}>{x.wait ? <span className="inline-block h-5 w-24 animate-pulse rounded-md bg-muted" /> : <Money v={x.value} />}</p>
            <p className="mt-1 truncate text-[11.5px] text-muted-foreground">{x.hint}</p>
          </motion.div>
        ))}
      </section>

      {!register ? (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }}
          className="grid items-center gap-8 rounded-[24px] border border-border/60 bg-card p-6 sm:p-8 md:grid-cols-[1fr_minmax(0,380px)]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-[12px] font-medium"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />No shift open</span>
            <h2 className="mt-4 text-[26px] font-semibold tracking-[-0.02em]">Start the day’s shift</h2>
            <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-muted-foreground">Count the cash already in the drawer and enter it. Every cash sale, refund and expense is tracked against it until you close the shift.</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); openShift(); }} className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Cash in the drawer now</span>
              <span className="relative block">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">Rs</span>
                <input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0"
                  className="h-14 w-full rounded-2xl border border-input bg-background pl-12 pr-4 text-[24px] font-semibold tabular-nums outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
              </span>
            </label>
            {last && n0(last.actual_cash) > 0 && !opening && (
              <button type="button" onClick={() => setOpening(String(n0(last.actual_cash)))} className="block text-left text-[12.5px] text-muted-foreground hover:text-foreground">
                Last shift closed with <span className="font-semibold tabular-nums text-foreground">Rs {rs(last.actual_cash)}</span>. <span className="font-medium text-foreground underline underline-offset-2">Use this</span>
              </button>
            )}
            <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[14px] font-semibold text-background disabled:opacity-50">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Unlock size={16} />} Open shift
            </button>
          </form>
        </motion.section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }} className="rounded-[24px] border border-border/60 bg-card p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />Shift open since {timeOnly(register.opened_at)}
              </span>
              <span className="inline-flex items-center gap-2 text-[12.5px] text-muted-foreground"><StaffAvatar size={22} name={register.opened_by || 'Owner'} />Opened by {register.opened_by || '—'}</span>
            </div>
            <p className="mt-6 text-[13px] text-muted-foreground">Cash that should be in the drawer</p>
            <p className="mt-1 text-[38px] font-semibold leading-none sm:text-[44px] tracking-[-0.035em]"><Money v={expected} /></p>
            <div className="mt-6"><DrawerRows rows={rows} /></div>
            {rows.length <= 1 && <p className="mt-3 text-[12.5px] text-muted-foreground">No cash has come in or gone out yet this shift. Cash sales, refunds and expenses will appear here as they happen.</p>}
            <ShiftSales s={summary} className="mt-4" />
          </motion.section>

          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE, delay: 0.05 }} className="flex flex-col rounded-[24px] border border-border/60 bg-card p-6 sm:p-7">
            <h3 className="text-[17px] font-semibold tracking-tight">Close the shift</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">Count the drawer and enter the amount. We’ll show whether it’s over or short.</p>
            <form onSubmit={(e) => { e.preventDefault(); closeShift(); }} className="mt-5 flex flex-1 flex-col gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Cash counted</span>
                <span className="relative block">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">Rs</span>
                  <input ref={countedRef} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={rs(expected)}
                    className="h-14 w-full rounded-2xl border border-input bg-background pl-12 pr-4 text-[24px] font-semibold tabular-nums outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
                </span>
              </label>
              <AnimatePresence>
                {diff !== null && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                    className={cn('overflow-hidden rounded-2xl px-4 py-3 text-[13.5px] font-medium', Math.abs(diff) < 0.5 ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : diff > 0 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-rose-500/10 text-rose-700 dark:text-rose-400')}>
                    {Math.abs(diff) < 0.5 ? 'Matches exactly — nice.' : diff > 0 ? `Over by Rs ${rs(diff)}` : `Short by Rs ${rs(-diff)}`}
                  </motion.div>
                )}
              </AnimatePresence>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why it’s over or short, who took cash out…"
                  className="w-full resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-[13.5px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
              </label>
              <button type="submit" disabled={busy} className="mt-auto inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[14px] font-semibold text-background disabled:opacity-50">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />} Close shift
              </button>
            </form>
          </motion.section>
        </div>
      )}

      {todaysExpenses.length > 0 && (
        <section className="rounded-[24px] border border-border/60 bg-card">
          <div className="flex items-center justify-between px-6 pb-3 pt-5">
            <h3 className="text-[15px] font-semibold">Today’s expenses</h3>
            <span className="text-[13px] font-semibold tabular-nums">Rs {rs(expensesToday)}</span>
          </div>
          <div className="divide-y divide-border/40 border-t border-border/50">
            {todaysExpenses.slice(0, 8).map((e) => (
              <div key={e.id} className="flex items-center justify-between px-6 py-2.5 text-[13px]">
                <span className="min-w-0 truncate"><span className="font-medium">{e.title || e.category || 'Expense'}</span>{e.category && e.title ? <span className="text-muted-foreground"> · {e.category}</span> : null}</span>
                <span className="shrink-0 tabular-nums text-rose-600 dark:text-rose-400">−Rs {rs(e.amount)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ═══════════════════════════════ History ═══════════════════════════════ */
function HistoryView() {
  const { list, historyLoaded } = useDataStore();
  const [openId, setOpenId] = useState(null);
  const { summary: summarize } = useRegisterMath();
  const registers = list('register');
  const [period, setPeriod] = useState('weekly');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const today = ymd(new Date());
    const daysAgo = (n) => ymd(new Date(Date.now() - n * 86400000));
    return registers.filter((r) => {
      const d = parseDate(r.opened_at); if (!d || isNaN(d.getTime())) return false;
      const day = ymd(d);
      if (period === 'today') return day === today;
      if (period === 'weekly') return day >= daysAgo(6);
      if (period === 'monthly') return day >= daysAgo(29);
      if (period === 'custom') return (!from || day >= from) && (!to || day <= to);
      return true;
    }).map((r) => {
      const s = summarize(r);
      return { ...r, math: s, closed: !isOpen(r), cash_sales: s.cashSales, other_sales: s.otherSales, expected: s.expectedCash, actual: r.actual_cash != null ? n0(r.actual_cash) : null };
    }).sort((a, b) => ts(b.opened_at) - ts(a.opened_at));
  }, [registers, period, from, to, summarize]);
  const shown = rows.filter((h) => !q || `${h.opened_by || ''} ${h.closed_by || ''}`.toLowerCase().includes(q.toLowerCase()));
  const totals = shown.reduce((t, h) => {
    if (h.closed && h.actual != null) t.diff += h.actual - h.expected;
    t.sales += h.cash_sales + h.other_sales;
    return t;
  }, { diff: 0, sales: 0 });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {[['today', 'Today'], ['weekly', '7 days'], ['monthly', '30 days'], ['custom', 'Custom']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-all', period === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          {period === 'custom' && (
            <>
              <DatePicker value={from} onChange={(e) => setFrom(e.target.value)} placeholder="From" className="w-[150px]" />
              <DatePicker value={to} onChange={(e) => setTo(e.target.value)} placeholder="To" className="w-[150px]" />
            </>
          )}
        </div>
        <div className="relative max-sm:w-full">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by person" className="h-10 w-full rounded-full sm:w-[240px] border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>}
        </div>
      </div>
      {historyLoaded && shown.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          {shown.length} shift{shown.length === 1 ? '' : 's'} · sales <span className="font-semibold tabular-nums text-foreground">Rs {rs(totals.sales)}</span> · drawer overall{' '}
          <span className={cn('font-semibold tabular-nums', Math.abs(totals.diff) < 0.5 ? 'text-emerald-600 dark:text-emerald-400' : totals.diff > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400')}>
            {Math.abs(totals.diff) < 0.5 ? 'balanced' : `${totals.diff > 0 ? 'over' : 'short'} Rs ${rs(Math.abs(totals.diff))}`}
          </span>
        </p>
      )}
      <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_110px_120px_120px_140px] gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid">
          <span>Shift</span><span>People</span><span className="text-right">Opening</span><span className="text-right">Expected</span><span className="text-right">Counted</span><span className="text-right">Difference</span>
        </div>
        {!historyLoaded ? (
          <div className="divide-y divide-border/40" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-9 w-9 rounded-full bg-muted" /><div className="h-3 w-56 max-w-[60%] rounded bg-muted" /></div>)}</div>
        ) : shown.length === 0 ? (
          <p className="px-6 py-16 text-center text-[13px] text-muted-foreground">No shifts in this period.</p>
        ) : (
          <div className="divide-y divide-border/40">
            {shown.map((h) => {
              const d = h.closed && h.actual != null ? h.actual - h.expected : null;
              return (
                <Fragment key={h.id}>
                <button type="button" aria-expanded={openId === h.id} onClick={() => setOpenId(openId === h.id ? null : h.id)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-muted/35 focus:outline-none focus-visible:bg-muted/50 sm:px-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_110px_120px_120px_140px]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', h.closed ? 'bg-muted text-foreground/60' : 'bg-emerald-500/10 text-emerald-600')}>{h.closed ? <Lock size={15} /> : <Unlock size={15} />}</span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium">{when(h.opened_at)}</p>
                      <p className="truncate text-[12px] text-muted-foreground">{h.closed ? `closed ${when(h.closed_at)}` : 'Still open'}</p>
                    </div>
                  </div>
                  <div className="hidden min-w-0 items-center gap-2 md:flex">
                    <StaffAvatar size={22} name={h.opened_by || '?'} />
                    <span className="truncate text-[12.5px] text-muted-foreground">{h.opened_by || '—'}{h.closed_by && h.closed_by !== h.opened_by ? ` → ${h.closed_by}` : ''}</span>
                  </div>
                  <span className="hidden text-right text-[13px] tabular-nums md:block">Rs {rs(h.opening_balance)}</span>
                  <span className="hidden text-right text-[13px] tabular-nums md:block">{h.closed ? `Rs ${rs(h.expected)}` : '—'}</span>
                  <span className="hidden text-right text-[13px] font-medium tabular-nums md:block">{h.closed && h.actual != null ? `Rs ${rs(h.actual)}` : '—'}</span>
                  <span className="inline-flex items-center justify-end gap-2 text-right">
                    {d === null ? <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">Open</span>
                      : <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums', Math.abs(d) < 0.5 ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : d > 0 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-rose-500/10 text-rose-700 dark:text-rose-400')}>
                          {Math.abs(d) < 0.5 ? 'Balanced' : `${d > 0 ? '+' : '−'}Rs ${rs(Math.abs(d))}`}
                        </span>}
                    <ChevronDown size={14} className={cn('shrink-0 text-muted-foreground transition-transform', openId === h.id && 'rotate-180')} />
                  </span>
                </button>
                {openId === h.id && (
                  <div className="grid gap-4 bg-muted/20 px-4 py-4 sm:px-5 md:grid-cols-2">
                    <div><DrawerRows rows={drawerRows(h, h.math)} /><ShiftSales s={h.math} className="mt-3" /></div>
                    <div className="space-y-2 text-[13.5px]">
                      <p className="flex justify-between gap-4"><span className="text-muted-foreground">Should be in the drawer</span><span className="font-semibold tabular-nums">Rs {rs(h.expected)}</span></p>
                      {d !== null && <p className="flex justify-between gap-4"><span className="text-muted-foreground">Counted at closing</span><span className="font-semibold tabular-nums">Rs {rs(h.actual)}</span></p>}
                      {d !== null && <p className="flex justify-between gap-4"><span className="text-muted-foreground">Difference</span><span className={cn('font-semibold tabular-nums', Math.abs(d) < 0.5 ? 'text-emerald-600 dark:text-emerald-400' : d > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400')}>{Math.abs(d) < 0.5 ? 'Balanced' : `${d > 0 ? 'Over' : 'Short'} by Rs ${rs(Math.abs(d))}`}</span></p>}
                      <p className="flex justify-between gap-4"><span className="text-muted-foreground">Opened by</span><span className="font-medium">{h.opened_by || '—'}</span></p>
                      {h.closed && <p className="flex justify-between gap-4"><span className="text-muted-foreground">Closed by</span><span className="font-medium">{h.closed_by || '—'}</span></p>}
                      {h.notes && <div className="rounded-2xl border border-border/60 bg-background px-4 py-3"><p className="text-[12px] text-muted-foreground">Note</p><p className="mt-0.5 whitespace-pre-wrap break-words">{h.notes}</p></div>}
                    </div>
                  </div>
                )}
                </Fragment>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════ Page ═══════════════════════════════ */
export default function CashRegisterPage({ initialTab = 'today' }) {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'history' ? 'history' : initialTab);
  const [key, setKey] = useState(0);
  const { refresh, historyLoaded, ensureFullHistory } = useDataStore();
  useEffect(() => { if (!historyLoaded) ensureFullHistory(); }, [historyLoaded, ensureFullHistory]);
  useEffect(() => setTab(params.get('tab') === 'history' ? 'history' : initialTab), [initialTab, params]);
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-1 text-[32px] font-semibold leading-tight tracking-[-0.025em]">Cash register</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Open and close shifts, see today’s cash, and look back at past shifts.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {[['today', 'Today'], ['history', 'History']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setParams(k === 'history' ? { tab: 'history' } : {}, { replace: true })} className={cn('h-9 rounded-full px-4 text-[13px] font-medium transition-all', tab === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          <button type="button" onClick={() => { refresh?.(); setKey((k) => k + 1); }} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground">
            <RefreshCw size={15} />
          </button>
        </div>
      </motion.section>
      {tab === 'today' ? <TodayView key={`t${key}`} /> : <HistoryView key={`h${key}`} />}
    </div>
  );
}
