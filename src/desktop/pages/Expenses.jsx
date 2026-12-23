import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, X, Search, Printer, Globe, FileText, Loader2, Receipt, Home, Zap, Users, Wrench, Package, Utensils, Truck, MoreHorizontal, Wallet, ChevronDown, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { DatePickerInput } from '../ui/date-picker-input';
import { useNotifications } from '../hooks/useNotifications';
import { useModules } from '../hooks/useModules';
import { cn } from '../lib/utils';
import { api } from '../api';
import { useReloadOn } from '../records';
const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayLabel = (k) => {
    const t = localDay(new Date());
    const y = localDay(new Date(Date.now() - 86400000));
    if (k === t)
        return 'Today';
    if (k === y)
        return 'Yesterday';
    const x = new Date(k + 'T00:00:00');
    return isNaN(x.getTime()) ? k : x.toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' });
};
const timeOf = (s) => { const d = new Date(String(s).replace(' ', 'T')); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }); };
const CATS = [
    { name: 'Rent', icon: Home, color: '#8b5cf6' },
    { name: 'Electricity', icon: Zap, color: '#f59e0b' },
    { name: 'Utilities', icon: Zap, color: '#0ea5e9' },
    { name: 'Salary', icon: Users, color: '#10b981' },
    { name: 'Maintenance', icon: Wrench, color: '#f97316' },
    { name: 'Supplies', icon: Package, color: '#06b6d4' },
    { name: 'Food', icon: Utensils, color: '#ec4899' },
    { name: 'Transport', icon: Truck, color: '#6366f1' },
    { name: 'Misc', icon: MoreHorizontal, color: '#71717a' },
];
const catMeta = (c) => {
    const k = (c || '').trim().toLowerCase();
    const hit = CATS.find(x => x.name.toLowerCase() === k || (k === 'salaries' && x.name === 'Salary'));
    if (hit)
        return hit;
    let h = 0;
    for (const ch of k)
        h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const palette = ['#8b5cf6', '#0ea5e9', '#10b981', '#f97316', '#ec4899', '#6366f1', '#14b8a6', '#eab308'];
    return { name: c || 'Misc', icon: Receipt, color: k ? palette[h % palette.length] : '#71717a' };
};
function Money({ v, className }) {
    return <span className={cn('tabular-nums', className)}><span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}
function byCategory(rows) {
    const m = new Map();
    rows.forEach(e => { const k = (e.category || '').trim() || 'Misc'; m.set(k, (m.get(k) || 0) + (Number(e.amount) || 0)); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function buildReportHtml(label, rows, total, byCat) {
    const lines = rows.map(e => `<tr><td>${esc(new Date(String(e.date_added).replace(' ', 'T')).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }))}</td>
    <td><b>${esc(e.title)}</b>${e.notes ? `<div class="n">${esc(e.notes)}</div>` : ''}</td><td>${esc(e.category || 'Misc')}</td><td class="r">Rs ${rs(e.amount)}</td></tr>`).join('');
    const cats = byCat.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="r">${total > 0 ? Math.round(v / total * 100) : 0}%</td><td class="r">Rs ${rs(v)}</td></tr>`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Expenses — ${esc(label)}</title><style>
    *{box-sizing:border-box} body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;max-width:720px;margin:0 auto;padding:28px}
    h1{font-size:20px;margin:0} .sub{color:#666;font-size:12px;margin-top:3px}
    .total{display:flex;justify-content:space-between;align-items:baseline;border-top:2px solid #111;border-bottom:1px solid #ddd;padding:12px 0;margin:18px 0}
    .total b{font-size:22px} h2{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#666;margin:22px 0 6px}
    table{width:100%;border-collapse:collapse;font-size:12.5px} th{text-align:left;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#666;border-bottom:1px solid #111;padding:6px}
    td{padding:7px 6px;border-bottom:1px solid #eee;vertical-align:top} .r{text-align:right} .n{color:#777;font-size:11px;margin-top:2px}
  </style></head><body>
    <h1>Expense report</h1><div class="sub">${esc(label)} · ${rows.length} expense${rows.length === 1 ? '' : 's'}</div>
    <div class="total"><span>Total spent</span><b>Rs ${rs(total)}</b></div>
    ${cats ? `<h2>By category</h2><table><tbody>${cats}</tbody></table>` : ''}
    <h2>All expenses</h2><table><thead><tr><th>Date</th><th>Expense</th><th>Category</th><th class="r">Amount</th></tr></thead><tbody>${lines || '<tr><td colspan="4">No expenses in this period.</td></tr>'}</tbody></table>
  </body></html>`;
}
/* ═══════════════════════════════ add sheet ═══════════════════════════════ */
function AddExpenseSheet({ open, onClose, onSaved, accounts, accounting, recentCats }) {
    const { addNotification } = useNotifications();
    const [amount, setAmount] = useState('');
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('');
    const [notes, setNotes] = useState('');
    const [accountId, setAccountId] = useState('');
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    useEffect(() => {
        if (!open)
            return;
        setAmount('');
        setTitle('');
        setCategory('');
        setNotes('');
        const def = accounts.find((a) => a.is_default) || accounts.find((a) => a.type === 'cash') || accounts[0];
        setAccountId(def ? def.id : '');
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const chips = useMemo(() => {
        const seen = new Set();
        const out = [];
        for (const c of [...recentCats, ...CATS.map(c => c.name)]) {
            const k = c.trim();
            if (k && !seen.has(k.toLowerCase())) {
                seen.add(k.toLowerCase());
                out.push(k);
            }
        }
        return out.slice(0, 12);
    }, [recentCats]);
    const amt = parseFloat(amount) || 0;
    const acc = accounts.find((a) => a.id === accountId);
    const after = acc ? (Number(acc.current_balance) || 0) - amt : null;
    const save = async (e) => {
        e.preventDefault();
        if (busyRef.current)
            return; // a double click / Enter must not save twice
        if (!(amt > 0)) {
            addNotification('Enter the amount', 'How much was spent?', 'warning');
            return;
        }
        if (amt > 99_999_999) {
            addNotification('Amount too large', 'Please check the amount.', 'warning');
            return;
        }
        if (!title.trim()) {
            addNotification('What was it for?', 'Give the expense a short name, e.g. “Chai pani”.', 'warning');
            return;
        }
        busyRef.current = true;
        setBusy(true);
        try {
            const r = await api.addExpense({ title: title.trim(), category: category.trim(), amount: amt, notes: notes.trim(), account_id: accountId ? Number(accountId) : undefined });
            if (r?.success) {
                addNotification('Expense saved', `${title.trim()} · Rs ${rs(amt)}`, 'success');
                onSaved();
            }
            else
                addNotification('Could not save', r?.error || 'Please try again.', 'error');
        }
        finally {
            busyRef.current = false;
            setBusy(false);
        }
    };
    const inputCls = 'h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[14px] outline-none transition focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]';
    return (<AnimatePresence>
      {open && (<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"/>
          <motion.form role="dialog" onSubmit={save} initial={{ opacity: 0, scale: 0.97, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 10 }} transition={{ duration: 0.3, ease: EASE }} className="relative flex max-h-[calc(100dvh-2rem)] w-[520px] max-w-full flex-col overflow-hidden rounded-[26px] border border-border/60 bg-background shadow-2xl">
            <div className="flex items-start justify-between border-b border-border/50 px-6 pb-4 pt-6">
              <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">Add an expense</h2><p className="mt-0.5 text-[13px] text-muted-foreground">Money spent on running the shop. It comes off your profit.</p></div>
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17}/></button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Amount</span>
                <span className="relative block">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground">Rs</span>
                  <input autoFocus inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" className="h-16 w-full rounded-2xl border border-input bg-background pl-12 pr-4 text-[30px] font-semibold tabular-nums outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]"/>
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">What was it for?</span>
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Chai pani, shop rent, light bill" className={inputCls}/>
              </label>
              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Category</span>
                <div className="flex flex-wrap gap-1.5">
                  {chips.map(c => {
                const m = catMeta(c);
                const on = category.toLowerCase() === c.toLowerCase();
                return (<button key={c} type="button" onClick={() => setCategory(on ? '' : c)} className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition', on ? 'border-foreground bg-foreground text-background' : 'border-border/70 hover:border-foreground/30')}>
                        <m.icon size={13} style={on ? undefined : { color: m.color }}/>{c}
                      </button>);
            })}
                </div>
                <input value={category} onChange={e => setCategory(e.target.value)} placeholder="…or type your own" className={cn(inputCls, 'mt-2 h-10 text-[13px]')}/>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything to remember about it" className={inputCls}/>
              </label>
              {accounting && accounts.length > 0 && (<div>
                  <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Paid from</span>
                  <div className="grid grid-cols-2 gap-2">
                    {accounts.map((a) => (<button key={a.id} type="button" onClick={() => setAccountId(accountId === a.id ? '' : a.id)} className={cn('rounded-2xl border px-3.5 py-3 text-left transition', accountId === a.id ? 'border-foreground bg-foreground/[0.04]' : 'border-border/70 hover:border-foreground/30')}>
                        <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold"><Wallet size={13} className="text-muted-foreground"/>{a.name}</p>
                        <p className="mt-0.5 text-[11.5px] tabular-nums text-muted-foreground">Rs {rs(a.current_balance)} now</p>
                      </button>))}
                  </div>
                  <p className={cn('mt-2 text-[12px]', !accountId ? 'text-amber-600 dark:text-amber-400' : after !== null && after < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>
                    {!accountId ? 'No account picked — no cash or bank balance will change.'
                    : amt > 0 && after !== null ? (after < 0 ? `Not enough in ${acc?.name}: it will go to −Rs ${rs(-after)}.` : `${acc?.name} will have Rs ${rs(after)} left.`) : ''}
                  </p>
                </div>)}
            </div>
            <div className="flex gap-2 border-t border-border/50 px-6 py-4">
              <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full border border-border/70 text-[13.5px] font-medium">Cancel</button>
              <button type="submit" disabled={busy} className="inline-flex h-11 flex-[1.5] items-center justify-center gap-2 rounded-full bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-50">
                {busy ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}Save expense{amt > 0 ? ` · Rs ${rs(amt)}` : ''}
              </button>
            </div>
          </motion.form>
        </div>)}
    </AnimatePresence>);
}
/* ═══════════════════════════════ page ═══════════════════════════════ */
export default function Expenses() {
    const { addNotification } = useNotifications();
    const { modules } = useModules();
    const [period, setPeriod] = useState('monthly');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const [catFilter, setCatFilter] = useState('');
    const [accounts, setAccounts] = useState([]);
    const [showAdd, setShowAdd] = useState(false);
    const [allCats, setAllCats] = useState(false);
    const [confirmId, setConfirmId] = useState(null);
    const [limit, setLimit] = useState(60);
    const load = useCallback(async () => {
        if (period === 'custom' && (!from || !to))
            return;
        setLoading(true);
        try {
            const r = await api.getExpenses({ dateFilter: period, startDate: period === 'custom' ? `${from} 00:00:00` : undefined, endDate: period === 'custom' ? `${to} 23:59:59` : undefined });
            if (r?.success)
                setRows(Array.isArray(r.data) ? r.data : r.data?.expenses || []);
            else
                addNotification('Could not load expenses', r?.error || 'Please try again.', 'error');
        }
        catch {
            addNotification('Could not load expenses', 'Please try again.', 'error');
        }
        finally {
            setLoading(false);
        }
    }, [period, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); setLimit(60); }, [load]);
    const loadAccounts = useCallback(() => {
        if (!modules.accounting) {
            setAccounts([]);
            return;
        }
        api.getAccounts?.().then((r) => { if (r?.success)
            setAccounts(r.data?.accounts || []); }).catch(() => { });
    }, [modules.accounting]);
    useEffect(loadAccounts, [loadAccounts]);
    useReloadOn(['expense', 'account', 'account_txn'], () => { load(); loadAccounts(); });
    const total = useMemo(() => rows.reduce((s, e) => s + (Number(e.amount) || 0), 0), [rows]);
    const byCat = useMemo(() => byCategory(rows), [rows]);
    const days = useMemo(() => {
        if (period === 'today')
            return 1;
        if (period === 'weekly')
            return 7;
        if (period === 'monthly')
            return 30;
        if (from && to)
            return Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1);
        return 1;
    }, [period, from, to]);
    const biggest = useMemo(() => rows.reduce((b, e) => (!b || Number(e.amount) > Number(b.amount) ? e : b), null), [rows]);
    const shown = useMemo(() => {
        const s = q.trim().toLowerCase();
        return rows.filter(e => (!catFilter || ((e.category || '').trim() || 'Misc') === catFilter) && (!s || `${e.title} ${e.category} ${e.notes || ''}`.toLowerCase().includes(s)));
    }, [rows, q, catFilter]);
    const groups = useMemo(() => {
        const m = new Map();
        shown.slice(0, limit).forEach(e => { const k = String(e.date_added).slice(0, 10); m.set(k, [...(m.get(k) || []), e]); });
        return [...m.entries()];
    }, [shown, limit]);
    const shownTotal = shown.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const label = period === 'today' ? 'Today' : period === 'weekly' ? 'Last 7 days' : period === 'monthly' ? 'Last 30 days' : from && to ? `${from} to ${to}` : 'Custom range';
    const print = async (mode) => {
        const html = buildReportHtml(label + (catFilter ? ` · ${catFilter}` : '') + (q.trim() ? ` · “${q.trim()}”` : ''), shown, shownTotal, catFilter ? [] : byCategory(shown));
        try {
            if (mode === 'pdf') {
                const r = await api.saveInvoicePdf(html);
                if (r?.success)
                    addNotification('PDF saved', 'Expense report saved.', 'success');
            }
            else if (mode === 'browser') {
                const r = await api.printViaBrowser?.(html);
                if (r && r.success === false && r.error)
                    addNotification('Browser print', r.error, 'error');
            }
            else
                await api.printViaElectronDialog(html);
        }
        catch {
            addNotification('Print error', 'Could not open printing.', 'error');
        }
    };
    const remove = async (e) => {
        const r = await api.deleteExpense(e.id).catch((er) => ({ success: false, error: er?.message }));
        setConfirmId(null);
        if (r?.success) {
            setRows(p => p.filter(x => x.id !== e.id));
            addNotification('Expense deleted', `${e.title} · Rs ${rs(e.amount)}`, 'info');
            loadAccounts();
        }
        else
            addNotification('Could not delete', r?.error || 'Please try again.', 'error');
    };
    return (<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      {/* header */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">Spent · {label.toLowerCase()}</p>
          <h1 className="mt-1 text-[42px] font-semibold leading-none tracking-[-0.035em]"><Money v={total}/></h1>
          <p className="mt-2 text-[14px] text-muted-foreground">
            {rows.length} expense{rows.length === 1 ? '' : 's'}{days > 1 && rows.length ? ` · about Rs ${rs(total / days)} a day` : ''}{biggest ? ` · biggest: ${biggest.title} (Rs ${rs(biggest.amount)})` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card px-4 text-[13px] font-medium hover:bg-muted/60"><Printer size={15}/>Report<ChevronDown size={13} className="opacity-60"/></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => print('system')}><Printer size={14} className="mr-2"/>Print</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => print('browser')}><Globe size={14} className="mr-2"/>Browser print<span className="ml-auto pl-3 text-[11px] text-muted-foreground">preview first</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => print('pdf')}><FileText size={14} className="mr-2"/>Save as PDF</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={() => setShowAdd(true)} className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background hover:opacity-90"><Plus size={15}/>Add expense</button>
        </div>
      </motion.section>

      {/* filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {[['today', 'Today'], ['weekly', '7 days'], ['monthly', '30 days'], ['custom', 'Custom']].map(([k, l]) => (<button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-9 rounded-full px-4 text-[13px] font-medium transition-all', period === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>))}
          </div>
          {period === 'custom' && (<>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={from} max={to || undefined} onChange={setFrom} placeholder="From"/>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={to} min={from || undefined} onChange={setTo} placeholder="To" align="end"/>
          </>)}
        </div>
        <div className="relative max-sm:w-full">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search expenses" className="h-10 w-[260px] max-w-full rounded-full max-sm:w-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30"/>
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13}/></button>}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* list */}
        <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
          {loading && !rows.length ? (<div className="divide-y divide-border/40">{[0, 1, 2, 3, 4].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted"/><div className="space-y-2"><div className="h-3 w-44 rounded bg-muted"/><div className="h-2.5 w-24 rounded bg-muted"/></div></div>)}</div>) : shown.length === 0 ? (<div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Receipt size={20}/></span>
              <p className="mt-3 text-[14px] font-medium">{rows.length ? 'Nothing matches' : 'No expenses in this period'}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{rows.length ? 'Try another search or category.' : 'Rent, bills, chai pani — add them so your profit is right.'}</p>
              {!rows.length && <button type="button" onClick={() => setShowAdd(true)} className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background"><Plus size={15}/>Add expense</button>}
            </div>) : (<>
            {(catFilter || q) && (<div className="flex items-center justify-between border-b border-border/50 px-5 py-2.5 text-[12.5px]">
                <span className="text-muted-foreground">{shown.length} shown · <span className="font-semibold text-foreground tabular-nums">Rs {rs(shownTotal)}</span></span>
                {catFilter && <button type="button" onClick={() => setCatFilter('')} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium">{catFilter}<X size={12}/></button>}
              </div>)}
            {groups.map(([day, list]) => (<div key={day}>
                <div className="flex items-center justify-between border-b border-border/40 bg-muted/20 px-5 py-2 text-[12px]">
                  <span className="font-semibold text-foreground/80">{dayLabel(day)}</span>
                  <span className="tabular-nums text-muted-foreground">Rs {rs(list.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</span>
                </div>
                <div className="divide-y divide-border/40">
                  {list.map(e => {
                    const m = catMeta(e.category);
                    return (<div key={e.id} className="group flex items-center gap-3.5 px-5 py-3 max-sm:gap-3 max-sm:px-3.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: m.color + '1a', color: m.color }}><m.icon size={16}/></span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold max-sm:line-clamp-2 max-sm:whitespace-normal">{e.title}</p>
                          <p className="truncate text-[12px] text-muted-foreground">{confirmId === e.id && e.salary_month ? 'Deletes this salary. Any udhar it cut is owed again.' : [(e.category || '').trim() || 'Misc', timeOf(e.date_added), e.account_name ? `from ${e.account_name}` : '', e.notes].filter(Boolean).join(' · ')}</p>
                        </div>
                        {confirmId === e.id ? (<div className="flex shrink-0 items-center gap-1.5">
                            <button type="button" onClick={() => setConfirmId(null)} className="h-8 rounded-full border border-border/70 px-3 text-[12px]">Keep</button>
                            <button type="button" onClick={() => remove(e)} className="h-8 rounded-full bg-rose-600 px-3 text-[12px] font-semibold text-white">Delete</button>
                          </div>) : (<>
                          <span className="shrink-0 text-[14px] font-semibold tabular-nums">−Rs {rs(e.amount)}</span>
                          <button type="button" onClick={() => setConfirmId(e.id)} aria-label="Delete expense" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-70 transition hover:bg-muted hover:text-rose-600 hover:opacity-100"><Trash2 size={14}/></button>
                        </>)}
                      </div>);
                })}
                </div>
              </div>))}
            {shown.length > limit && (<div className="border-t border-border/50 p-3 text-center">
                <button type="button" onClick={() => setLimit(l => l + 60)} className="h-9 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted/60">Show more ({shown.length - limit} left)</button>
              </div>)}
          </>)}
        </div>

        {/* where it went */}
        <aside className={cn('rounded-[24px] border border-border/60 bg-card p-5 max-lg:order-first max-sm:px-3 lg:sticky lg:top-4', !byCat.length && 'max-lg:hidden')}>
          <h3 className="text-[15px] font-semibold">Where the money went</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Tap a category to see only those.</p>
          {byCat.length === 0 ? <p className="py-10 text-center text-[13px] text-muted-foreground">Nothing spent yet.</p> : (<div className={cn('mt-4 space-y-1', !allCats && 'max-lg:[&>button:nth-of-type(n+5)]:hidden')}>
              {byCat.map(([c, v]) => {
                const m = catMeta(c);
                const pct = total > 0 ? (v / total) * 100 : 0;
                const on = catFilter === c;
                return (<button key={c} type="button" onClick={() => setCatFilter(on ? '' : c)} className={cn('w-full rounded-2xl px-3 py-2.5 text-left transition', on ? 'bg-muted' : 'hover:bg-muted/50')}>
                    <div className="flex items-center gap-2.5 text-[13px]">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full" style={{ background: m.color + '1a', color: m.color }}><m.icon size={13}/></span>
                      <span className="min-w-0 flex-1 truncate font-medium">{c}</span>
                      <span className="tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
                      <span className="w-[86px] text-right font-semibold tabular-nums">Rs {rs(v)}</span>
                    </div>
                    <div className="ml-[38px] mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: EASE }} className="h-full rounded-full" style={{ background: m.color }}/>
                    </div>
                  </button>);
            })}
            </div>)}
          {byCat.length > 4 && <button type="button" onClick={() => setAllCats(v => !v)} className="mt-2 h-9 w-full rounded-full text-[12.5px] font-medium text-muted-foreground hover:bg-muted lg:hidden">{allCats ? 'Show fewer' : `Show all ${byCat.length} categories`}</button>}
        </aside>
      </div>

      <AddExpenseSheet open={showAdd} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); loadAccounts(); }} accounts={accounts} accounting={!!modules.accounting} recentCats={byCat.map(([c]) => c)}/>
    </div>);
}
