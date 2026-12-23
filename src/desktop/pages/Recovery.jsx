import { api } from '../api';
import { useReloadOn } from '../records';
import { whoAmI } from '@/lib/activity';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import dayjs from '../lib/dates';
import { Plus, Search, RefreshCw, Trash2, Printer, Globe, FileText, X, Loader2, MoreHorizontal, Banknote, Landmark, Smartphone, Wallet, HandCoins, CalendarDays, Store, CheckCircle2, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { DatePickerInput } from '../ui/date-picker-input';
import { StaffAvatar } from '../components/StaffAvatar';
import { useNotifications } from '../hooks/useNotifications';
import { cn, formatRecoveryRef } from '../lib/utils';

const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => dayjs().format('YYYY-MM-DD');
const me = () => whoAmI().name || '';
const METHODS = [
    { k: 'cash', label: 'Cash', icon: Banknote },
    { k: 'bank', label: 'Bank', icon: Landmark },
    { k: 'easypaisa', label: 'Easypaisa / JazzCash', icon: Smartphone },
    { k: 'other', label: 'Other', icon: Wallet },
];
const methodLabel = (m) => METHODS.find(x => x.k === m)?.label || 'Cash';
const dayLabel = (k) => k === todayStr() ? 'Today' : k === dayjs().subtract(1, 'day').format('YYYY-MM-DD') ? 'Yesterday' : dayjs(k).isValid() ? dayjs(k).format('dddd, D MMMM') : k;

function Money({ v }) {
    return <span className="tabular-nums"><span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}

function receiptHtml(r, shop) {
    const ref = formatRecoveryRef(r.id, r.created_at || r.date);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt ${esc(ref)}</title><style>
    *{box-sizing:border-box} body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;max-width:440px;margin:0 auto;padding:24px}
    .top{text-align:center;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:14px} .shop{font-size:18px;font-weight:700} .kind{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:#666;margin-top:2px}
    .meta{font-size:12px;color:#555;margin-top:6px} .row{display:flex;justify-content:space-between;font-size:13px;padding:5px 0}
    .big{font-size:20px;font-weight:700;border-top:1px dashed #999;border-bottom:1px dashed #999;padding:10px 0;margin:8px 0} .muted{color:#666}
    .sign{display:flex;justify-content:space-between;margin-top:40px;font-size:11px;color:#666} .sign span{border-top:1px solid #999;padding-top:6px;width:44%;text-align:center}
  </style></head><body>
    <div class="top"><div class="shop">${esc(shop || 'Payment receipt')}</div><div class="kind">Payment received</div><div class="meta">${esc(ref)} · ${esc(dayjs(r.date).format('D MMMM YYYY'))}</div></div>
    <div class="row"><span class="muted">From</span><b>${esc(r.customer_name || 'Customer')}</b></div>
    ${r.customer_phone ? `<div class="row"><span class="muted">Phone</span><span>${esc(r.customer_phone)}</span></div>` : ''}
    <div class="row"><span class="muted">Paid by</span><span>${esc(methodLabel(r.payment_method))}</span></div>
    <div class="row"><span class="muted">Collected by</span><span>${esc(r.collected_by || '—')}</span></div>
    <div class="row" style="margin-top:8px"><span class="muted">Balance before</span><span>Rs ${rs(r.previous_balance)}</span></div>
    <div class="row big"><span>Received</span><span>Rs ${rs(r.amount_received)}</span></div>
    <div class="row"><b>Still owed</b><b>Rs ${rs(r.remaining_balance)}</b></div>
    ${r.notes ? `<p style="font-size:12px;color:#444;margin-top:12px"><b>Note:</b> ${esc(r.notes)}</p>` : ''}
    <div class="sign"><span>Collected by</span><span>Customer</span></div>
  </body></html>`;
}

/* ═════════════════════ log a collection — centred dialog ═════════════════════ */
function LogDialog({ open, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [date, setDate] = useState(todayStr());
    const [cust, setCust] = useState(null);
    const [cq, setCq] = useState('');
    const [list, setList] = useState([]);
    const [listOpen, setListOpen] = useState(false);
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('cash');
    const [by, setBy] = useState('');
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!open)
            return;
        setDate(todayStr());
        setCust(null);
        setCq('');
        setAmount('');
        setMethod('cash');
        setBy(me());
        setNotes('');
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    // Server search — every shop can be found, not just the first thousand.
    useEffect(() => {
        if (!open || cust)
            return;
        const t = setTimeout(() => {
            api.getCustomers({ search: cq.trim(), limit: 8 }).then((r) => setList(r?.success ? r.data?.customers || [] : [])).catch(() => { });
        }, 180);
        return () => clearTimeout(t);
    }, [cq, open, cust]);

    const bal = Number(cust?.outstanding_balance) || 0;
    const amt = parseFloat(amount) || 0;
    const left = bal - amt;

    const save = async (e) => {
        e.preventDefault();
        if (!cust) {
            addNotification('Pick a shop', 'Who paid?', 'warning');
            return;
        }
        if (!(amt > 0)) {
            addNotification('Enter the amount', 'How much did they pay?', 'warning');
            return;
        }
        setBusy(true);
        try {
            const r = await api.createDmsRecovery({ date, customer_id: cust.id, amount_received: amt, payment_method: method, notes: notes.trim() || undefined, collected_by: by.trim() || undefined });
            if (r?.success) {
                addNotification('Payment recorded', `Rs ${rs(amt)} from ${cust.name}. ${left > 0.5 ? `Still owes Rs ${rs(left)}.` : 'Account is clear.'}`, 'success');
                onSaved();
            }
            else
                addNotification('Could not save', r?.error || 'Please try again.', 'error');
        }
        finally {
            setBusy(false);
        }
    };

    const inputCls = 'h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[14px] outline-none transition focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]';
    return (<AnimatePresence>
      {open && (<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"/>
          <motion.form role="dialog" onSubmit={save} initial={{ opacity: 0, scale: 0.97, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 10 }} transition={{ duration: 0.3, ease: EASE }} className="relative flex max-h-[92vh] w-[560px] max-w-full flex-col overflow-hidden rounded-[26px] border border-border/60 bg-background shadow-2xl">
            <div className="flex items-start justify-between px-6 pb-2 pt-6">
              <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">Record a collection</h2><p className="mt-0.5 text-[13px] text-muted-foreground">Money a shop paid on the route. It comes off what they owe.</p></div>
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17}/></button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Shop</span>
                {cust ? (<div className="flex items-center gap-3 rounded-2xl border border-border/70 px-3.5 py-3">
                    <StaffAvatar name={cust.name} size={36}/>
                    <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-semibold">{cust.name}</p><p className="truncate text-[12px] text-muted-foreground">{[cust.phone, cust.address].filter(Boolean).join(' · ') || 'No phone saved'}</p></div>
                    <button type="button" onClick={() => setCust(null)} className="text-[12px] font-medium text-muted-foreground hover:text-foreground">Change</button>
                  </div>) : (<div className="relative">
                    <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                    <input autoFocus value={cq} onChange={e => { setCq(e.target.value); setListOpen(true); }} onFocus={() => setListOpen(true)} onBlur={() => setTimeout(() => setListOpen(false), 150)} placeholder="Search by name, phone or area" className={cn(inputCls, 'pl-10')}/>
                    {listOpen && list.length > 0 && (<div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl border border-border/70 bg-popover shadow-xl">
                        {list.map(c => (<button key={c.id} type="button" onMouseDown={e => { e.preventDefault(); setCust(c); setListOpen(false); }} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60">
                            <StaffAvatar name={c.name} size={28}/>
                            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{c.name}</span><span className="block truncate text-[11.5px] text-muted-foreground">{[c.phone, c.address].filter(Boolean).join(' · ')}</span></span>
                            <span className={cn('shrink-0 text-[11.5px] font-medium tabular-nums', Number(c.outstanding_balance) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{Number(c.outstanding_balance) > 0 ? `owes ${rs(c.outstanding_balance)}` : 'nothing owed'}</span>
                          </button>))}
                      </div>)}
                  </div>)}
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Amount received</span>
                <span className="relative block">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground">Rs</span>
                  <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" className="h-16 w-full rounded-2xl border border-input bg-background pl-12 pr-4 text-[30px] font-semibold tabular-nums outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]"/>
                </span>
              </label>
              {cust && (<div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-border/60 text-center">
                  {[{ l: 'Owed before', v: bal }, { l: 'Paying now', v: amt }, { l: left < -0.5 ? 'Paid extra' : 'Still owes', v: Math.abs(left), strong: true }].map((x, i) => (<div key={x.l} className={cn('px-3 py-3', i > 0 && 'border-l border-border/60')}>
                      <p className="text-[11.5px] text-muted-foreground">{x.l}</p>
                      <p className={cn('mt-0.5 text-[16px] font-semibold tabular-nums', x.strong && (left > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'))}>Rs {rs(x.v)}</p>
                    </div>))}
                </div>)}
              {cust && bal > 0 && (<div className="flex flex-wrap gap-1.5">
                  {[bal, Math.round(bal / 2), 1000, 5000].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map(v => (<button key={v} type="button" onClick={() => setAmount(String(Math.round(v)))} className="h-8 rounded-full border border-border/70 px-3 text-[12.5px] font-medium hover:border-foreground/30">{v === bal ? `Full · Rs ${rs(v)}` : `Rs ${rs(v)}`}</button>))}
                </div>)}

              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Paid by</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {METHODS.map(m => (<button key={m.k} type="button" onClick={() => setMethod(m.k)} className={cn('flex flex-col items-start gap-1.5 rounded-2xl border px-3 py-2.5 text-left text-[12.5px] font-medium transition', method === m.k ? 'border-foreground bg-foreground/[0.04]' : 'border-border/70 hover:border-foreground/30')}>
                      <m.icon size={15} className={method === m.k ? 'text-foreground' : 'text-muted-foreground'}/>{m.label}
                    </button>))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block"><span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Date</span><DatePickerInput value={date} onChange={setDate} clearable={false} max={todayStr()} className="h-11 rounded-xl"/></label>
                <label className="block"><span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Collected by</span><input value={by} onChange={e => setBy(e.target.value)} placeholder="Salesman’s name" className={inputCls}/></label>
              </div>
              <label className="block"><span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span><input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Promised the rest next week" className={inputCls}/></label>
            </div>
            <div className="flex gap-2 border-t border-border/50 px-6 py-4">
              <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full border border-border/70 text-[13.5px] font-medium">Cancel</button>
              <button type="submit" disabled={busy} className="inline-flex h-11 flex-[1.6] items-center justify-center gap-2 rounded-full bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin"/> : <CheckCircle2 size={15}/>}Save{amt > 0 ? ` · Rs ${rs(amt)}` : ''}</button>
            </div>
          </motion.form>
        </div>)}
    </AnimatePresence>);
}

/* ═══════════════════════════════ page ═══════════════════════════════ */
export default function Recovery() {
    const { addNotification } = useNotifications();
    const [rows, setRows] = useState([]);
    const [due, setDue] = useState(null);
    const [loading, setLoading] = useState(true);
    const [period, setPeriod] = useState('month');
    const [from, setFrom] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
    const [to, setTo] = useState(todayStr());
    const [q, setQ] = useState('');
    const [showLog, setShowLog] = useState(false);
    const [confirmId, setConfirmId] = useState(null);
    const [shop, setShop] = useState('');
    const [limit, setLimit] = useState(60);

    const range = useMemo(() => period === 'today' ? [todayStr(), todayStr()] : period === 'week' ? [dayjs().subtract(6, 'day').format('YYYY-MM-DD'), todayStr()] : period === 'month' ? [dayjs().startOf('month').format('YYYY-MM-DD'), todayStr()] : [from, to], [period, from, to]);

    const load = useCallback(async () => {
        if (!range[0] || !range[1])
            return;
        setLoading(true);
        try {
            const [r, c] = await Promise.all([
                api.getDmsRecoveries({ startDate: range[0], endDate: range[1] }),
                api.getCustomers({ limit: 2000 }), // sorted by what they owe
            ]);
            if (r?.success)
                setRows(r.data || []);
            if (c?.success) {
                const cs = c.data?.customers || [];
                // Same figure as Loans & dues: bills + custom bills (khata).
                const owe = (x) => (Number(x.balance ?? x.outstanding_balance) || 0) + (Number(x.khata_balance) || 0);
                const owing = cs.filter(x => owe(x) > 0.5);
                setDue({ total: owing.reduce((s, x) => s + owe(x), 0), shops: owing.length });
            }
        }
        catch {
            addNotification('Could not load collections', 'Please try again.', 'error');
        }
        finally {
            setLoading(false);
        }
    }, [range]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); setLimit(60); }, [load]);
    useReloadOn(['dms_recovery', 'customer', 'customer_payment', 'sale'], load);
    useEffect(() => { api.getSettings().then((r) => setShop(r?.data?.store_name || '')).catch(() => { }); }, []);

    const total = rows.reduce((s, r) => s + (Number(r.amount_received) || 0), 0);
    const todayTotal = rows.filter(r => r.date === todayStr()).reduce((s, r) => s + (Number(r.amount_received) || 0), 0);
    const shopsPaid = new Set(rows.map(r => r.customer_id)).size;
    const byPerson = useMemo(() => {
        const m = new Map();
        rows.forEach(r => { const k = (r.collected_by || '').trim() || 'Not recorded'; m.set(k, (m.get(k) || 0) + (Number(r.amount_received) || 0)); });
        return [...m.entries()].sort((a, b) => b[1] - a[1]);
    }, [rows]);

    const shown = useMemo(() => {
        const s = q.trim().toLowerCase();
        return s ? rows.filter(r => `${r.customer_name || ''} ${r.customer_phone || ''} ${r.collected_by || ''} ${r.notes || ''} ${formatRecoveryRef(r.id, r.created_at || r.date)}`.toLowerCase().includes(s)) : rows;
    }, [rows, q]);
    const groups = useMemo(() => {
        const m = new Map();
        shown.slice(0, limit).forEach(r => m.set(r.date, [...(m.get(r.date) || []), r]));
        return [...m.entries()];
    }, [shown, limit]);

    const print = async (r, mode) => {
        const html = receiptHtml(r, shop);
        try {
            if (mode === 'pdf') {
                const x = await api.saveInvoicePdf(html);
                if (x?.success)
                    addNotification('PDF saved', `Receipt ${formatRecoveryRef(r.id, r.created_at || r.date)} saved.`, 'success');
            }
            else if (mode === 'browser') {
                const x = await api.printViaBrowser?.(html);
                if (x && x.success === false && x.error)
                    addNotification('Browser print', x.error, 'error');
            }
            else
                await api.printViaElectronDialog(html);
        }
        catch {
            addNotification('Print error', 'Could not open printing.', 'error');
        }
    };
    const remove = async (r) => {
        const x = await api.deleteDmsRecovery(r.id).catch((e) => ({ success: false, error: e?.message }));
        setConfirmId(null);
        if (x?.success) {
            addNotification('Collection deleted', `Rs ${rs(r.amount_received)} is back on ${r.customer_name || 'the shop'}’s account.`, 'info');
            load();
        }
        else
            addNotification('Could not delete', x?.error || 'Please try again.', 'error');
    };

    const tiles = [
        { label: 'Collected today', v: <Money v={todayTotal}/>, hint: `${rows.filter(r => r.date === todayStr()).length} payment${rows.filter(r => r.date === todayStr()).length === 1 ? '' : 's'}`, icon: HandCoins, grad: 'from-emerald-400 to-emerald-600' },
        { label: 'Shops that paid', v: rs(shopsPaid), hint: 'in this period', icon: Store, grad: 'from-sky-400 to-blue-600' },
        { label: 'Still owed by shops', v: <Money v={due?.total ?? 0}/>, hint: `${rs(due?.shops ?? 0)} shops with a balance`, icon: Wallet, grad: 'from-rose-400 to-rose-600' },
        { label: 'Average payment', v: <Money v={rows.length ? total / rows.length : 0}/>, hint: `${rows.length} payment${rows.length === 1 ? '' : 's'} in this period`, icon: CalendarDays, grad: 'from-amber-300 to-orange-500' },
    ];
    const periodWord = period === 'today' ? 'today' : period === 'week' ? 'in the last 7 days' : period === 'month' ? 'this month' : `from ${dayjs(from).format('D MMM')} to ${dayjs(to).format('D MMM')}`;

    return (<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">Collected from shops {periodWord}</p>
          <h1 className="mt-1 text-[42px] font-semibold leading-none tracking-[-0.035em]">{loading && !rows.length ? <span className="inline-block h-10 w-48 animate-pulse rounded-xl bg-muted align-middle"/> : <Money v={total}/>}</h1>
          <p className="mt-2 text-[14px] text-muted-foreground">Route recovery — payments your salesmen bring back from the market.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowLog(true)} className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background hover:opacity-90"><Plus size={15}/>Record collection</button>
          <button type="button" onClick={load} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></button>
        </div>
      </motion.section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (<motion.div key={t.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: EASE }} className="rounded-[22px] border border-border/60 bg-card p-5">
            <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]', t.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent"/><t.icon size={16} strokeWidth={2.1} className="relative"/>
            </span>
            <p className="mt-4 text-[12.5px] font-medium text-foreground/70">{t.label}</p>
            <p className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.025em]">{t.v}</p>
            <p className="mt-1 truncate text-[11.5px] text-muted-foreground">{t.hint}</p>
          </motion.div>))}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {[['today', 'Today'], ['week', '7 days'], ['month', 'This month'], ['custom', 'Custom']].map(([k, l]) => (<button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-9 rounded-full px-4 text-[13px] font-medium transition-all', period === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>))}
          </div>
          {period === 'custom' && (<>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={from} max={to || undefined} onChange={setFrom} clearable={false}/>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={to} min={from || undefined} onChange={setTo} clearable={false} align="end"/>
          </>)}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Shop, salesman or receipt no" className="h-10 w-[280px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30"/>
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13}/></button>}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
          {loading && !rows.length ? (<div className="divide-y divide-border/40">{[0, 1, 2, 3].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted"/><div className="space-y-2"><div className="h-3 w-44 rounded bg-muted"/><div className="h-2.5 w-28 rounded bg-muted"/></div></div>)}</div>) : shown.length === 0 ? (<div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><HandCoins size={20}/></span>
              <p className="mt-3 text-[14px] font-medium">{q ? 'Nothing matches' : 'No collections in this period'}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{q ? 'Try another search.' : 'When a salesman brings money back from a shop, record it here.'}</p>
              {!q && <button type="button" onClick={() => setShowLog(true)} className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background"><Plus size={15}/>Record collection</button>}
            </div>) : (<>
            {groups.map(([day, list]) => (<div key={day}>
                <div className="flex items-center justify-between border-b border-border/40 bg-muted/20 px-5 py-2 text-[12px]">
                  <span className="font-semibold text-foreground/80">{dayLabel(day)}</span>
                  <span className="tabular-nums text-muted-foreground">{list.length} · Rs {rs(list.reduce((s, r) => s + (Number(r.amount_received) || 0), 0))}</span>
                </div>
                <div className="divide-y divide-border/40">
                  {list.map(r => (<div key={r.id} className="group flex items-center gap-3.5 px-5 py-3">
                      <StaffAvatar name={r.customer_name || '?'} size={40}/>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold">{r.customer_name || 'Customer'}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{[formatRecoveryRef(r.id, r.created_at || r.date), methodLabel(r.payment_method), r.collected_by ? `by ${r.collected_by}` : '', r.notes].filter(Boolean).join(' · ')}</p>
                      </div>
                      {confirmId === r.id ? (<div className="flex shrink-0 items-center gap-1.5">
                          <span className="hidden text-[12px] text-muted-foreground sm:inline">Put it back on their account?</span>
                          <button type="button" onClick={() => setConfirmId(null)} className="h-8 rounded-full border border-border/70 px-3 text-[12px]">Keep</button>
                          <button type="button" onClick={() => remove(r)} className="h-8 rounded-full bg-rose-600 px-3 text-[12px] font-semibold text-white">Delete</button>
                        </div>) : (<>
                        <div className="shrink-0 text-right">
                          <p className="text-[14px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">+Rs {rs(r.amount_received)}</p>
                          <p className="text-[11.5px] tabular-nums text-muted-foreground">{Number(r.remaining_balance) > 0.5 ? `still owes ${rs(r.remaining_balance)}` : 'cleared'}</p>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild><button type="button" aria-label="More" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground group-hover:opacity-100"><MoreHorizontal size={16}/></button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onSelect={() => print(r, 'system')}><Printer size={14} className="mr-2"/>Print receipt</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => print(r, 'browser')}><Globe size={14} className="mr-2"/>Browser print<span className="ml-auto pl-3 text-[11px] text-muted-foreground">preview first</span></DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => print(r, 'pdf')}><FileText size={14} className="mr-2"/>Save as PDF</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => setConfirmId(r.id)} className="text-rose-600 focus:text-rose-600"><Trash2 size={14} className="mr-2"/>Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>)}
                    </div>))}
                </div>
              </div>))}
            {shown.length > limit && (<div className="border-t border-border/50 p-3 text-center"><button type="button" onClick={() => setLimit(l => l + 60)} className="h-9 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted/60">Show more ({shown.length - limit} left)</button></div>)}
          </>)}
        </div>

        <aside className="rounded-[24px] border border-border/60 bg-card p-5">
          <h3 className="text-[15px] font-semibold">Who collected</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Money brought back by each salesman {periodWord}.</p>
          {byPerson.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">No collections yet.</p> : (<div className="mt-4 space-y-3">
              {byPerson.map(([name, v]) => (<div key={name}>
                  <div className="flex items-center gap-2.5 text-[13px]"><StaffAvatar name={name} size={26}/><span className="min-w-0 flex-1 truncate font-medium">{name}</span><span className="font-semibold tabular-nums">Rs {rs(v)}</span></div>
                  <div className="ml-[36px] mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground/70" style={{ width: `${total > 0 ? (v / total) * 100 : 0}%` }}/></div>
                </div>))}
            </div>)}
        </aside>
      </div>

      <LogDialog open={showLog} onClose={() => setShowLog(false)} onSaved={() => { setShowLog(false); load(); }}/>
    </div>);
}
