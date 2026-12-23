import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, Trash2, ArrowLeftRight, ArrowDownLeft, ArrowUpRight, Landmark, Banknote, RefreshCw, Pencil, MoreHorizontal, Search, ArrowDownUp, } from 'lucide-react';
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { DatePickerInput } from '../ui/date-picker-input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, } from '../ui/dropdown-menu';
import { useNotifications } from '../hooks/useNotifications';
import { cn } from '../lib/utils';
import { prettyRefs, useRefs, invoiceRef } from '../lib/refs';
import { useConfirm } from '../hooks/useConfirm';
import { api } from '../api';
import { useReloadOn } from '../records';
/* ─── Helpers ──────────────────────────────────────────────────────────── */
const n0 = (v) => Number(v) || 0;
const money = (v) => Math.round(Math.abs(n0(v))).toLocaleString('en-PK');
const rs = (v) => `${n0(v) < 0 ? '−' : ''}Rs ${money(v)}`;
const toYMD = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const CATEGORY_LABELS = {
    sale: 'Sale', purchase: 'Purchase', expense: 'Expense', salary: 'Salary', transfer: 'Transfer',
    opening: 'Opening balance', manual: 'Manual entry', sale_return: 'Sale return', purchase_return: 'Purchase return',
    drawing: 'Drawing', adjustment: 'Correction', employee_udhar: 'Employee udhar',
};
/** Notes carry internal link tags ([SPG:…], [VPId:…], [EID:…]) — keep them out of sight. */
const cleanNote = (n) => prettyRefs(String(n || '').replace(/\s*\[[A-Za-z]+:[^\]]*\]/g, '').trim());
const catLabel = (c) => CATEGORY_LABELS[c] ?? (c ? c.charAt(0).toUpperCase() + c.slice(1) : 'Entry');
const QUICK_IN = ['Sale income', 'Customer payment', 'Loan received', 'Investment', 'Other income'];
const QUICK_OUT = ['Purchase', 'Expense', 'Salary', 'Withdrawal', 'Rent', 'Other'];
const RANGES = [
    { key: 'week', label: '7 days' }, { key: 'month', label: '30 days' },
    { key: 'all', label: 'All time' }, { key: 'custom', label: 'Custom' },
];
function rangeDates(k) {
    const now = new Date();
    if (k === 'week')
        return { from: toYMD(new Date(now.getTime() - 6 * 86400000)), to: toYMD(now) };
    if (k === 'month')
        return { from: toYMD(new Date(now.getTime() - 29 * 86400000)), to: toYMD(now) };
    return null;
}
function deleteWarning(txn) {
    const amt = rs(txn.amount);
    switch (txn.category) {
        case 'sale': return `Delete this ${amt} sale payment entry? The account balance goes down, but the customer payment itself is not removed.`;
        case 'purchase': return `Delete this ${amt} purchase payment entry? The account balance changes, but the vendor payment itself is not removed.`;
        case 'transfer': return `Delete this ${amt} transfer? Both sides of the transfer are removed.`;
        default: return `Delete this ${amt} entry? The account balance will be updated.`;
    }
}
const dayTitle = (ymd) => {
    const today = toYMD(new Date());
    const yest = toYMD(new Date(Date.now() - 86400000));
    if (ymd === today)
        return 'Today';
    if (ymd === yest)
        return 'Yesterday';
    return new Date(ymd + 'T00:00:00').toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' });
};
const timeOf = (s) => {
    const d = new Date(String(s).replace(' ', 'T'));
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
};
const EASE = [0.22, 1, 0.36, 1];
const rise = { hidden: { opacity: 0, y: 12 }, show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE, delay: i * 0.05 } }) };
/* ─── Small pieces ─────────────────────────────────────────────────────── */
function Amount({ value, className, currencyClass }) {
    return (<span className={cn('tabular-nums tracking-tight', className)}>
      {n0(value) < 0 && '−'}<span className={cn('font-normal opacity-60 mr-1', currencyClass)}>Rs</span>{money(value)}
    </span>);
}
function Segmented({ value, options, onChange, size = 'md' }) {
    return (<div className="inline-flex rounded-full bg-muted/70 p-0.5">
      {options.map(o => (<button key={o.key} type="button" onClick={() => onChange(o.key)} className={cn('rounded-full font-medium transition-all', size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]', value === o.key ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>))}
    </div>);
}
function Sparkline({ points, className }) {
    if (points.length < 2)
        return null;
    const w = 220, h = 56, pad = 2;
    const min = Math.min(...points), max = Math.max(...points);
    const span = max - min || 1;
    const xy = points.map((p, i) => [pad + (i / (points.length - 1)) * (w - pad * 2), pad + (1 - (p - min) / span) * (h - pad * 2)]);
    const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${h} L${xy[0][0].toFixed(1)},${h} Z`;
    return (<svg viewBox={`0 0 ${w} ${h}`} className={className} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="acc-spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.18"/>
          <stop offset="100%" stopColor="currentColor" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <path d={area} fill="url(#acc-spark)"/>
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.6" fill="currentColor"/>
    </svg>);
}
/** Card stock: deep, solid colours like real bank cards. Cash is always the green of a banknote. */
const CASH_STOCK = ['#1f7a5a', '#0f5540', '#0a3d2e'];
const BANK_STOCK = [['#2b4a86', '#1a2f5c', '#111f40'], ['#3a3d45', '#24262c', '#15161a'], ['#7c2f45', '#561d2f', '#38111d'], ['#4b3f8f', '#322a66', '#1f1a43'], ['#8a6232', '#624320', '#402b13'], ['#1f6b80', '#134a5a', '#0b303b']];

/** The gold contact plate of a bank card. */
function Chip() {
    return (<svg viewBox="0 0 40 30" className="h-[26px] w-[35px] shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]" aria-hidden>
      <defs><linearGradient id="acc-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6e3ab"/><stop offset=".45" stopColor="#d2ad5c"/><stop offset="1" stopColor="#a17c34"/></linearGradient></defs>
      <rect x=".5" y=".5" width="39" height="29" rx="5" fill="url(#acc-chip)" stroke="#7d5f26" strokeOpacity=".7"/>
      <g fill="none" stroke="#6f531f" strokeOpacity=".75" strokeWidth=".9"><path d="M0 10h13M0 20h13M27 10h13M27 20h13M20 0v7M20 23v7"/><rect x="13" y="7" width="14" height="16" rx="4"/></g>
    </svg>);
}
const Contactless = () => (<svg viewBox="0 0 20 24" className="h-[18px] w-[15px] text-white/75" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
  <path d="M4 8.5a8 8 0 0 1 0 7M8.5 6a13 13 0 0 1 0 12M13 3.5a18 18 0 0 1 0 17"/>
</svg>);
/** Fine engraved lines, as printed on banknotes. */
const Engraving = () => (<svg viewBox="0 0 200 200" className="pointer-events-none absolute -right-9 top-1/2 h-[118%] -translate-y-1/2 text-white" fill="none" stroke="currentColor" strokeWidth=".7" aria-hidden>
  <g opacity=".26">{Array.from({ length: 18 }, (_, i) => <ellipse key={i} cx="100" cy="100" rx="92" ry="34" transform={`rotate(${i * 10} 100 100)`}/>)}</g>
  <circle cx="100" cy="100" r="35" fill="#0f5540" stroke="currentColor" strokeOpacity=".4"/>
  <text x="100" y="111" textAnchor="middle" fontSize="30" fontWeight="600" fill="currentColor" fillOpacity=".7" stroke="none">Rs</text>
</svg>);

/* ─── Wallet card ──────────────────────────────────────────────────────── */
function WalletCard({ account, stock, selected, share, onSelect, onRecord, onTransfer, onCorrect, onDelete, canTransfer, index }) {
    const isBank = account.type === 'bank';
    const bal = n0(account.current_balance);
    const last4 = String(account.account_number || '').replace(/\D/g, '').slice(-4);
    const kind = isBank ? (account.bank_name || 'Bank account') : 'Cash';
    return (<motion.div variants={rise} initial="hidden" animate="show" custom={index} onClick={onSelect}
      role="button" tabIndex={0} aria-pressed={selected} aria-label={`${account.name}, ${rs(bal)}`}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(); } }}
      className={cn('group relative flex aspect-[1.586/1] cursor-pointer select-none flex-col justify-between overflow-hidden rounded-2xl p-[18px] text-white outline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ring',
        selected ? 'outline-2 outline-foreground' : 'outline-none')}
      style={{
        background: `radial-gradient(120% 90% at 12% 0%, rgba(255,255,255,.17), transparent 55%), linear-gradient(155deg, ${stock[0]}, ${stock[1]} 52%, ${stock[2]})`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.28), inset 0 0 0 1px rgba(255,255,255,.07), inset 0 -1px 0 rgba(0,0,0,.35), 0 1px 2px rgba(0,0,0,.22), 0 12px 22px -12px rgba(0,0,0,.45)',
      }}>
      {!isBank && <Engraving />}
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[15.5px] font-semibold leading-tight">{account.name}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-white/80">{kind}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" onClick={e => e.stopPropagation()} aria-label={`Actions for ${account.name}`} className="-mr-2 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 hover:bg-white/15 hover:text-white">
              <MoreHorizontal size={18}/>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 rounded-xl" onClick={e => e.stopPropagation()}>
            <DropdownMenuItem onClick={onRecord}><Plus size={14} className="mr-2"/>Record money</DropdownMenuItem>
            {canTransfer && <DropdownMenuItem onClick={onTransfer}><ArrowLeftRight size={14} className="mr-2"/>Transfer</DropdownMenuItem>}
            <DropdownMenuItem onClick={onCorrect}><Pencil size={14} className="mr-2"/>Correct balance</DropdownMenuItem>
            {!n0(account.is_default) && <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onDelete} className="text-rose-600 focus:text-rose-600"><Trash2 size={14} className="mr-2"/>Delete account</DropdownMenuItem>
            </>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {isBank && <div className="relative flex items-center gap-2.5"><Chip /><Contactless /></div>}
      <div className="relative">
        <p className={cn('text-[27px] font-semibold leading-none [text-shadow:0_1px_1px_rgba(0,0,0,.35)]', bal < 0 && 'text-rose-200')}>
          <Amount value={bal} currencyClass="text-[15px] opacity-80"/>
        </p>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[12.5px] tabular-nums text-white/85">
          {isBank && last4 && <span className="tracking-[0.08em]">•••• {last4}</span>}
          <span>{bal < 0 ? 'Below zero' : `${share}% of your money`}</span>
        </div>
      </div>
    </motion.div>);
}
/* ─── Sheet shell (all dialogs share it) ───────────────────────────────── */
function Sheet({ open, onClose, title, subtitle, children, footer, width = 440 }) {
    useEffect(() => {
        if (!open)
            return undefined;
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [open, onClose]);
    return (<AnimatePresence>
      {open && (<motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[6px]" onClick={onClose}/>
          <motion.div role="dialog" aria-label={title} className="relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)]" style={{ maxWidth: width }} initial={{ y: 18, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 10, scale: 0.98, opacity: 0 }} transition={{ duration: 0.32, ease: EASE }}>
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div>
                <p className="text-[18px] font-semibold tracking-tight">{title}</p>
                {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground">
                <X size={17}/>
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto px-6 pb-2 pt-5">{children}</div>
            <div className="flex items-center justify-end gap-2 px-6 pb-6 pt-3">{footer}</div>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>);
}
const fieldLabel = 'text-[12px] font-medium text-muted-foreground';
const fieldInput = 'h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[14px] outline-none transition focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]';
const primaryBtn = 'h-11 rounded-full bg-foreground px-6 text-[14px] font-semibold text-background transition active:scale-[0.98] disabled:opacity-40';
const ghostBtn = 'h-11 rounded-full px-5 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground';
/** Big centred amount entry. */
function AmountField({ value, onChange, autoFocus, tone }) {
    const ref = useRef(null);
    useEffect(() => { if (autoFocus)
        setTimeout(() => ref.current?.focus(), 80); }, [autoFocus]);
    const shown = value ? Number(value).toLocaleString('en-PK') : '';
    return (<div onClick={() => ref.current?.focus()} className="flex cursor-text items-baseline justify-center gap-2 py-3">
      <span className="text-[22px] font-medium text-muted-foreground">Rs</span>
      <input ref={ref} inputMode="numeric" value={shown} onChange={e => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))} placeholder="0" className={cn('w-full max-w-[260px] bg-transparent text-center text-[46px] font-semibold tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/30', tone === 'in' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'out' ? 'text-foreground' : 'text-foreground')} style={{ width: `${Math.max(2, shown.length || 1) + 0.6}ch` }}/>
    </div>);
}
function AccountPick({ accounts, value, onChange, exclude }) {
    return (<div className="flex flex-wrap gap-2">
      {accounts.filter(a => a.id !== exclude).map(a => {
            const on = value === a.id;
            return (<button key={a.id} type="button" onClick={() => onChange(a.id)} className={cn('flex min-w-0 items-center gap-2 rounded-2xl border px-3 py-2 text-left transition', on ? 'border-foreground bg-foreground text-background' : 'border-border/70 hover:bg-muted/60')}>
            {a.type === 'bank' ? <Landmark size={14} className="shrink-0 opacity-70"/> : <Banknote size={14} className="shrink-0 opacity-70"/>}
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold leading-tight">{a.name}</span>
              <span className={cn('block text-[11px] tabular-nums', on ? 'text-background/60' : 'text-muted-foreground')}>{rs(a.current_balance)}</span>
            </span>
          </button>);
        })}
    </div>);
}
/* ─── Record money ─────────────────────────────────────────────────────── */
function RecordSheet({ open, accounts, prefill, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [kind, setKind] = useState('in');
    const [acc, setAcc] = useState('');
    const [amount, setAmount] = useState('');
    const [category, setCategory] = useState('');
    const [note, setNote] = useState('');
    const busy = useRef(false);
    useEffect(() => {
        if (!open)
            return;
        setKind('in');
        setAmount('');
        setCategory('');
        setNote('');
        setAcc(prefill ? prefill.id : (accounts.find(a => a.is_default)?.id ?? accounts[0]?.id ?? ''));
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const amt = Number(amount) || 0;
    const save = async () => {
        if (!acc || amt <= 0 || busy.current)
            return;
        busy.current = true;
        try {
            const res = await api.addAccountTxn({ account_id: acc, type: kind, amount: amt, category: category.toLowerCase() || 'manual', note });
            if (res.success) {
                addNotification('Recorded', `${rs(amt)} ${kind === 'in' ? 'added to' : 'taken from'} ${accounts.find(a => a.id === acc)?.name ?? 'the account'}.`, 'success');
                onClose();
                onSaved();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
        finally {
            busy.current = false;
        }
    };
    return (<Sheet open={open} onClose={onClose} title="Record money" subtitle={prefill ? prefill.name : 'Money that came in or went out'} footer={<>
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="button" className={primaryBtn} disabled={!acc || amt <= 0} onClick={save}>{kind === 'in' ? 'Add money' : 'Take out money'}</button>
      </>}>
      <div className="flex justify-center"><Segmented value={kind} onChange={v => { setKind(v); setCategory(''); }} options={[{ key: 'in', label: 'Money in' }, { key: 'out', label: 'Money out' }]}/></div>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <AmountField value={amount} onChange={setAmount} autoFocus={open} tone={kind}/>
        <button type="submit" hidden/>
      </form>
      <div className="space-y-4">
        {!prefill && (<div className="space-y-1.5"><p className={fieldLabel}>Account</p><AccountPick accounts={accounts} value={acc} onChange={setAcc}/></div>)}
        <div className="space-y-1.5">
          <p className={fieldLabel}>What for</p>
          <div className="flex flex-wrap gap-1.5">
            {(kind === 'in' ? QUICK_IN : QUICK_OUT).map(c => (<button key={c} type="button" onClick={() => setCategory(category === c ? '' : c)} className={cn('h-8 rounded-full border px-3 text-[12.5px] font-medium transition', category === c ? 'border-foreground bg-foreground text-background' : 'border-border/70 text-foreground/75 hover:bg-muted/60')}>{c}</button>))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p className={fieldLabel}>Note</p>
          <input className={fieldInput} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" onKeyDown={e => { if (e.key === 'Enter')
        save(); }}/>
        </div>
      </div>
    </Sheet>);
}
/* ─── Transfer ─────────────────────────────────────────────────────────── */
function TransferSheet({ open, accounts, fromId, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const busy = useRef(false);
    useEffect(() => {
        if (!open)
            return;
        const f = fromId || accounts[0]?.id || '';
        setFrom(f);
        setTo(accounts.find(a => a.id !== f)?.id ?? '');
        setAmount('');
        setNote('');
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const amt = Number(amount) || 0;
    const fromAcc = accounts.find(a => a.id === from);
    const over = !!fromAcc && amt > 0 && amt > n0(fromAcc.current_balance);
    const save = async () => {
        if (!from || !to || from === to || amt <= 0 || busy.current)
            return;
        busy.current = true;
        try {
            const res = await api.transferBetweenAccounts({ from_account_id: from, to_account_id: to, amount: amt, note: note || 'Internal transfer' });
            if (res.success) {
                addNotification('Transferred', `${rs(amt)} moved.`, 'success');
                onClose();
                onSaved();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
        finally {
            busy.current = false;
        }
    };
    return (<Sheet open={open} onClose={onClose} title="Transfer" subtitle="Move money between your accounts" width={480} footer={<>
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="button" className={primaryBtn} disabled={!from || !to || from === to || amt <= 0} onClick={save}>Transfer {amt > 0 ? rs(amt) : ''}</button>
      </>}>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <AmountField value={amount} onChange={setAmount} autoFocus={open}/>
        <button type="submit" hidden/>
      </form>
      {over && <p className="-mt-1 mb-3 text-center text-[12.5px] text-amber-600">More than {fromAcc?.name} holds ({rs(fromAcc.current_balance)}).</p>}
      <div className="space-y-3">
        <div className="space-y-1.5"><p className={fieldLabel}>From</p><AccountPick accounts={accounts} value={from} onChange={id => { setFrom(id); if (id === to)
        setTo(''); }}/></div>
        <div className="flex justify-center">
          <button type="button" onClick={() => { const f = from; setFrom(to); setTo(f); }} aria-label="Swap" className="h-9 w-9 rounded-full border border-border/70 flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground">
            <ArrowDownUp size={15}/>
          </button>
        </div>
        <div className="space-y-1.5"><p className={fieldLabel}>To</p><AccountPick accounts={accounts} value={to} onChange={setTo} exclude={from}/></div>
        <div className="space-y-1.5"><p className={fieldLabel}>Note</p><input className={fieldInput} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional"/></div>
      </div>
    </Sheet>);
}
/* ─── New account ──────────────────────────────────────────────────────── */
function NewAccountSheet({ open, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [type, setType] = useState('bank');
    const [name, setName] = useState('');
    const [opening, setOpening] = useState('');
    const [bank, setBank] = useState('');
    const [number, setNumber] = useState('');
    const [notes, setNotes] = useState('');
    useEffect(() => { if (open) {
        setType('bank');
        setName('');
        setOpening('');
        setBank('');
        setNumber('');
        setNotes('');
    } }, [open]);
    const save = async () => {
        if (!name.trim()) {
            addNotification('Name needed', 'Give the account a name.', 'warning');
            return;
        }
        try {
            const res = await api.addAccount({ name: name.trim(), type, opening_balance: Number(opening) || 0, bank_name: bank, account_number: number, notes });
            if (res.success) {
                addNotification('Account added', `"${name.trim()}" is ready.`, 'success');
                onClose();
                onSaved();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
    };
    return (<Sheet open={open} onClose={onClose} title="New account" subtitle="A bank account or another cash drawer" width={460} footer={<>
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="button" className={primaryBtn} disabled={!name.trim()} onClick={save}>Add account</button>
      </>}>
      <div className="grid grid-cols-2 gap-2">
        {[['bank', 'Bank account', Landmark], ['cash', 'Cash', Banknote]].map(([k, l, I]) => (<button key={k} type="button" onClick={() => setType(k)} className={cn('flex flex-col items-start gap-3 rounded-2xl border p-4 text-left transition', type === k ? 'border-foreground bg-foreground text-background' : 'border-border/70 hover:bg-muted/60')}>
            <I size={18} className="opacity-80"/>
            <span className="text-[14px] font-semibold">{l}</span>
          </button>))}
      </div>
      <div className="mt-4 space-y-3">
        <div className="space-y-1.5"><p className={fieldLabel}>Name</p><input autoFocus className={fieldInput} value={name} onChange={e => setName(e.target.value)} placeholder={type === 'bank' ? 'e.g. Meezan current' : 'e.g. Counter 2 cash'}/></div>
        {type === 'bank' && (<div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><p className={fieldLabel}>Bank</p><input className={fieldInput} value={bank} onChange={e => setBank(e.target.value)} placeholder="e.g. Meezan Bank"/></div>
            <div className="space-y-1.5"><p className={fieldLabel}>Account number</p><input className={cn(fieldInput, 'tabular-nums')} value={number} onChange={e => setNumber(e.target.value)} placeholder="Optional"/></div>
          </div>)}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><p className={fieldLabel}>Opening balance</p><input inputMode="numeric" className={cn(fieldInput, 'tabular-nums')} value={opening} onChange={e => setOpening(e.target.value.replace(/[^0-9]/g, ''))} placeholder="0"/></div>
          <div className="space-y-1.5"><p className={fieldLabel}>Note</p><input className={fieldInput} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional"/></div>
        </div>
      </div>
    </Sheet>);
}
/* ─── Correct balance ──────────────────────────────────────────────────── */
function CorrectSheet({ account, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [value, setValue] = useState('');
    const [saving, setSaving] = useState(false);
    useEffect(() => { if (account)
        setValue(String(Math.max(0, Math.round(n0(account.current_balance))))); }, [account]);
    const diff = account ? (Number(value) || 0) - n0(account.current_balance) : 0;
    const save = async () => {
        if (!account)
            return;
        setSaving(true);
        try {
            const res = await api.adjustAccountBalance({ account_id: account.id, new_balance: Number(value) || 0 });
            if (res.success) {
                addNotification('Balance corrected', `${account.name} is now ${rs(Number(value) || 0)}.`, 'success');
                onClose();
                onSaved();
            }
            else
                addNotification('Error', res.error || 'Could not update the balance.', 'error');
        }
        finally {
            setSaving(false);
        }
    };
    return (<Sheet open={!!account} onClose={onClose} title="Correct balance" subtitle={account ? `What ${account.name} actually holds right now` : ''} footer={<>
        <button type="button" className={ghostBtn} onClick={onClose}>Cancel</button>
        <button type="button" className={primaryBtn} disabled={saving || Math.abs(diff) < 0.5} onClick={save}>{saving ? 'Saving…' : 'Save balance'}</button>
      </>}>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <AmountField value={value} onChange={setValue} autoFocus={!!account}/>
        <button type="submit" hidden/>
      </form>
      {account && (<p className="pb-2 text-center text-[13px] text-muted-foreground">
          {Math.abs(diff) < 0.5 ? `Books say ${rs(account.current_balance)}` : `${diff > 0 ? 'Adds' : 'Removes'} ${rs(Math.abs(diff))} as a correction entry`}
        </p>)}
    </Sheet>);
}
/* ─── Page ─────────────────────────────────────────────────────────────── */
export default function Accounts() {
    const { addNotification } = useNotifications();
    const { confirm, ConfirmDialog } = useConfirm();
    const [accounts, setAccounts] = useState([]);
    const [txns, setTxns] = useState([]);
    const [txnsTotal, setTxnsTotal] = useState(0);
    useRefs(txns.map(t => t.note));
    const [loadingMore, setLoadingMore] = useState(false);
    const [chartData, setChartData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const TXN_PAGE = 50;
    const [range, setRange] = useState('month');
    const [dateFrom, setDateFrom] = useState(() => toYMD(new Date(Date.now() - 29 * 86400000)));
    const [dateTo, setDateTo] = useState(() => toYMD(new Date()));
    const [filterAccount, setFilterAccount] = useState('');
    const [flow, setFlow] = useState('all');
    const [query, setQuery] = useState('');
    const [recordOpen, setRecordOpen] = useState(false);
    const [recordFor, setRecordFor] = useState(null);
    const [transferOpen, setTransferOpen] = useState(false);
    const [transferFrom, setTransferFrom] = useState('');
    const [newOpen, setNewOpen] = useState(false);
    const [correcting, setCorrecting] = useState(null);
    /* ── load ── */
    const loadAccounts = useCallback(async () => {
        try {
            const res = await api.getAccounts();
            if (res.success) {
                setAccounts(res.data.accounts);
                setChartData(res.data.chartData || []);
            }
        }
        catch {
            addNotification('Error', 'Could not load accounts.', 'error');
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const loadTxns = useCallback(async (offset = 0, append = false, limit = 50) => {
        try {
            if (append)
                setLoadingMore(true);
            const r = rangeDates(range);
            const res = await api.getAccountTxns({
                account_id: filterAccount || undefined,
                date_from: r ? r.from : (range === 'custom' ? dateFrom : undefined),
                date_to: r ? r.to : (range === 'custom' ? dateTo : undefined),
                limit, offset,
            });
            if (res.success) {
                setTxns(prev => append ? [...prev, ...res.data] : res.data);
                setTxnsTotal(res.total);
            }
        }
        catch {
            addNotification('Error', 'Could not load transactions.', 'error');
        }
        finally {
            if (append)
                setLoadingMore(false);
        }
    }, [range, dateFrom, dateTo, filterAccount]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { (async () => { setLoading(true); await loadAccounts(); await loadTxns(); setLoading(false); })(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!loading)
        loadTxns(); }, [range, dateFrom, dateTo, filterAccount]); // eslint-disable-line react-hooks/exhaustive-deps
    // Changes made elsewhere (a sale, another device) show up here, keeping the rows already opened.
    useReloadOn(['account', 'account_txn', 'customer_payment', 'vendor_payment', 'expense'], () => { if (!loading) { loadAccounts(); loadTxns(0, false, Math.max(TXN_PAGE, txns.length)); } });
    const reloadAll = async () => { await loadAccounts(); await loadTxns(); };
    /* ── derived ── */
    const total = accounts.reduce((s, a) => s + n0(a.current_balance), 0);
    const cash = accounts.filter(a => a.type === 'cash').reduce((s, a) => s + n0(a.current_balance), 0);
    const bank = accounts.filter(a => a.type === 'bank').reduce((s, a) => s + n0(a.current_balance), 0);
    const positive = accounts.reduce((s, a) => s + Math.max(0, n0(a.current_balance)), 0);
    const days30 = useMemo(() => {
        const map = new Map(chartData.map(d => [d.day, d]));
        const out = [];
        for (let i = 29; i >= 0; i--) {
            const d = toYMD(new Date(Date.now() - i * 86400000));
            const row = map.get(d);
            out.push({ day: d, total_in: n0(row?.total_in), total_out: n0(row?.total_out) });
        }
        return out;
    }, [chartData]);
    const in30 = days30.reduce((s, d) => s + d.total_in, 0);
    const out30 = days30.reduce((s, d) => s + d.total_out, 0);
    const net30 = in30 - out30;
    // balance path over 30 days, walked back from today's total
    const balancePath = useMemo(() => {
        const pts = [];
        let b = total;
        for (let i = days30.length - 1; i >= 0; i--) {
            pts.unshift(b);
            b -= days30[i].total_in - days30[i].total_out;
        }
        return pts;
    }, [days30, total]);
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return txns.filter(t => (flow === 'all' || t.type === flow)
            && (!q || `${cleanNote(t.note)} ${catLabel(t.category)} ${t.account_name} ${t.amount}`.toLowerCase().includes(q)));
    }, [txns, flow, query]);
    const groups = useMemo(() => {
        const g = [];
        for (const t of visible) {
            const key = String(t.date_created).slice(0, 10);
            let grp = g[g.length - 1];
            if (!grp || grp.key !== key) {
                grp = { key, rows: [], inSum: 0, outSum: 0 };
                g.push(grp);
            }
            grp.rows.push(t);
            if (t.type === 'in')
                grp.inSum += n0(t.amount);
            else
                grp.outSum += n0(t.amount);
        }
        return g;
    }, [visible]);
    /* ── actions ── */
    const handleDeleteTxn = async (txn) => {
        let src = null;
        try {
            const r = await api.findTxnSource?.(txn.id);
            if (r?.success)
                src = r.data;
        }
        catch { /* plain delete */ }
        if (src?.kind === 'employee_udhar') {
            addNotification('Recorded on Employees', `This is ${src.party}'s udhar (${rs(src.amount)}). Delete it from Employees → ${src.party} → Udhar, so what they owe stays right.`, 'warning');
            return;
        }
        if (src?.kind === 'sale') {
            addNotification('Recorded by a sale', `This money came in with bill ${await invoiceRef(src.saleId)}. Edit or cancel that sale in Invoices to change it.`, 'warning');
            return;
        }
        let msg = deleteWarning(txn), title = 'Delete entry', label = 'Delete';
        if (src?.kind === 'customer_payment') {
            title = 'Undo customer payment';
            label = 'Undo payment';
            msg = `This is ${src.party}'s payment of ${rs(src.amount)}${src.parts > 1 ? `, split across ${src.parts} invoices` : ''}. Removing it undoes the payment: ${src.party} will owe ${rs(src.after)} instead of ${rs(src.before)}, and ${rs(src.amount)} comes off this account.`;
        }
        else if (src?.kind === 'vendor_payment') {
            title = 'Undo vendor payment';
            label = 'Undo payment';
            msg = `This is your payment of ${rs(src.amount)} to ${src.party}${src.parts > 1 ? `, split across ${src.parts} bills` : ''}. Removing it undoes the payment: you will owe ${src.party} ${rs(src.amount)} more, and the money goes back into this account.`;
        }
        else if (src?.kind === 'expense') {
            title = 'Delete expense';
            label = 'Delete expense';
            msg = `This is the expense "${src.title}" (${rs(src.amount)}). Removing it deletes the expense too, so profit goes up by ${rs(src.amount)} and the money goes back into this account.`;
            if (src.udhar > 0) msg = `This is the salary "${src.title}" (${rs(src.paid)} paid, ${rs(src.udhar)} cut from udhar). Removing it deletes the salary: ${rs(src.paid)} goes back into this account and the ${rs(src.udhar)} udhar is owed again.`;
        }
        if (!await confirm(msg, { title, confirmLabel: label }))
            return;
        try {
            const res = src?.kind === 'customer_payment' ? await api.deleteCustomerPayment(src.paymentId)
                : src?.kind === 'vendor_payment' ? await api.deleteVendorPayment(src.paymentId)
                    : src?.kind === 'expense' ? await api.deleteExpense(src.expenseId)
                        : await api.deleteAccountTxn(txn.id);
            if (res.success) {
                addNotification('Removed', 'Balance updated.', 'info');
                await reloadAll();
            }
            else
                addNotification('Error', res.error || 'Could not delete.', 'error');
        }
        catch {
            addNotification('Error', 'Could not delete.', 'error');
        }
    };
    const handleDeleteAccount = async (acc) => {
        const bal = n0(acc.current_balance);
        const extra = Math.abs(bal) > 0.5 ? ` Its balance of ${rs(Math.abs(bal))} comes off your total funds.` : '';
        if (!await confirm(`Delete "${acc.name}" and every entry in it?${extra}`, { title: 'Delete account', confirmLabel: 'Delete' }))
            return;
        try {
            const res = await api.deleteAccount(acc.id);
            if (res.success) {
                addNotification('Account deleted', `"${acc.name}" was removed.`, 'info');
                if (filterAccount === acc.id)
                    setFilterAccount('');
                await reloadAll();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
    };
    const banks = accounts.filter(a => a.type === 'bank');
    const stockOf = (a) => (a.type === 'bank' ? BANK_STOCK[banks.indexOf(a) % BANK_STOCK.length] : CASH_STOCK);
    const filteredName = filterAccount ? accounts.find(a => a.id === filterAccount)?.name : '';
    /* ── render ── */
    return (<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 pb-16 pt-2">
      {ConfirmDialog}

      {/* Header + headline */}
      <motion.section variants={rise} initial="hidden" animate="show" custom={0} className="flex flex-wrap items-end justify-between gap-6 lg:flex-nowrap">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted-foreground">Total money</p>
          <h1 className="mt-2 text-[44px] font-semibold leading-none tracking-[-0.035em] sm:text-[56px]">
            <Amount value={total} currencyClass="text-[26px] sm:text-[30px]"/>
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
            <span title={`Last 30 days — money in: Rs ${money(in30)} · money out: Rs ${money(out30)}. This is cash flow, not profit or loss.`} className={cn('cursor-help font-medium [&>svg]:mr-1 [&>svg]:inline', net30 >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {net30 >= 0 ? <ArrowUpRight size={14}/> : <ArrowDownLeft size={14}/>}
              {net30 >= 0 ? 'Up' : 'Down'} Rs {money(net30)} <span className="font-normal text-muted-foreground">vs 30 days ago · in Rs {money(in30)}, out Rs {money(out30)}</span>
            </span>
            <span className="text-muted-foreground">Cash <span className="font-medium text-foreground tabular-nums">{rs(cash)}</span></span>
            <span className="text-muted-foreground">Bank <span className="font-medium text-foreground tabular-nums">{rs(bank)}</span></span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-4 max-sm:w-full max-sm:items-start">
          <Sparkline points={balancePath} className={cn('h-14 w-[220px] max-sm:hidden', net30 >= 0 ? 'text-emerald-500' : 'text-rose-500')}/>
          <div className="flex items-center gap-2">
            <button type="button" onClick={async () => { setRefreshing(true); await reloadAll(); setRefreshing(false); }} aria-label="Refresh" className="h-10 w-10 rounded-full border border-border/70 flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground">
              <RefreshCw size={15} className={cn(refreshing && 'animate-spin')}/>
            </button>
            {accounts.length > 1 && (<button type="button" onClick={() => { setTransferFrom(''); setTransferOpen(true); }} className="h-10 rounded-full border border-border/70 px-4 text-[13.5px] font-medium hover:bg-muted inline-flex items-center gap-2">
                <ArrowLeftRight size={15}/> Transfer
              </button>)}
            <button type="button" onClick={() => { setRecordFor(null); setRecordOpen(true); }} className="h-10 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background inline-flex items-center gap-2 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] active:scale-[0.98]">
              <Plus size={16}/> Record money
            </button>
          </div>
        </div>
      </motion.section>

      {/* Wallets */}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold tracking-tight">Accounts <span className="ml-1 font-normal text-muted-foreground">{accounts.length}</span></h2>
          <div className="flex items-center gap-4">
            {filterAccount !== '' && (<button type="button" onClick={() => setFilterAccount('')} className="text-[12.5px] font-medium text-muted-foreground hover:text-foreground">Show all accounts</button>)}
            {accounts.length >= 3 && (<button type="button" onClick={() => setNewOpen(true)} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground hover:text-foreground"><Plus size={14}/> New account</button>)}
          </div>
        </div>
        {loading ? (<div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,268px),1fr))] max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:gap-3 max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1.5 max-sm:[scroll-padding-inline:16px] max-sm:[scrollbar-width:none] max-sm:[&>*]:w-[82%] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start">
            {[0, 1, 2].map(i => <div key={i} className="aspect-[1.586/1] animate-pulse rounded-2xl bg-muted"/>)}
          </div>) : (<div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,268px),1fr))] max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:gap-3 max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1.5 max-sm:[scroll-padding-inline:16px] max-sm:[scrollbar-width:none] max-sm:[&>*]:w-[82%] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start">
            {accounts.map((a, i) => (<WalletCard key={a.id} account={a} index={i} stock={stockOf(a)} selected={filterAccount === a.id} share={positive > 0 ? Math.round((Math.max(0, n0(a.current_balance)) / positive) * 100) : 0} canTransfer={accounts.length > 1} onSelect={() => setFilterAccount(filterAccount === a.id ? '' : a.id)} onRecord={() => { setRecordFor(a); setRecordOpen(true); }} onTransfer={() => { setTransferFrom(a.id); setTransferOpen(true); }} onCorrect={() => setCorrecting(a)} onDelete={() => handleDeleteAccount(a)}/>))}
            {accounts.length < 3 && <motion.button type="button" variants={rise} initial="hidden" animate="show" custom={accounts.length} onClick={() => setNewOpen(true)} className="group aspect-[1.586/1] rounded-2xl border border-dashed border-border flex flex-col items-center justify-center gap-2 text-muted-foreground transition hover:border-foreground/40 hover:text-foreground">
              <span className="h-11 w-11 rounded-full border border-border flex items-center justify-center transition group-hover:border-foreground/40"><Plus size={18}/></span>
              <span className="text-[13.5px] font-medium">New account</span>
            </motion.button>}
          </div>)}
      </section>

      {/* Flow */}
      <motion.section variants={rise} initial="hidden" animate="show" custom={2}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-tight">Money in and out <span className="ml-1 font-normal text-muted-foreground">last 30 days</span></h2>
          <div className="flex items-center gap-5 text-[13px]">
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-600"/> In <span className="font-semibold tabular-nums">{rs(in30)}</span></span>
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-muted-foreground/60"/> Out <span className="font-semibold tabular-nums">{rs(out30)}</span></span>
          </div>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card px-4 pt-5 pb-2">
          {in30 + out30 === 0 ? (<p className="py-16 text-center text-[13px] text-muted-foreground">No money moved in the last 30 days.</p>) : (<ResponsiveContainer width="100%" height={180}>
              <BarChart data={days30} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                <XAxis dataKey="day" tickLine={false} axisLine={false} interval={6} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickFormatter={d => new Date(d + 'T00:00:00').toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}/>
                <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.5, radius: 6 }} content={({ active, payload, label }) => !active || !payload?.length ? null : (<div className="rounded-xl border border-border/60 bg-background/95 px-3 py-2 shadow-lg backdrop-blur">
                      <p className="mb-1 text-[11px] text-muted-foreground">{new Date(label + 'T00:00:00').toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                      <p className="text-[12.5px] tabular-nums">In <span className="font-semibold">{rs(payload.find((p) => p.dataKey === 'total_in')?.value)}</span></p>
                      <p className="text-[12.5px] tabular-nums text-muted-foreground">Out <span className="font-semibold text-foreground">{rs(payload.find((p) => p.dataKey === 'total_out')?.value)}</span></p>
                    </div>)}/>
                <Bar dataKey="total_in" fill="#059669" radius={[5, 5, 2, 2]} maxBarSize={14}/>
                <Bar dataKey="total_out" fill="var(--muted-foreground)" fillOpacity={0.55} radius={[5, 5, 2, 2]} maxBarSize={14}/>
              </BarChart>
            </ResponsiveContainer>)}
        </div>
      </motion.section>

      {/* Ledger */}
      <motion.section variants={rise} initial="hidden" animate="show" custom={3}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-tight">
            Activity {filteredName && <span className="ml-1 font-normal text-muted-foreground">· {filteredName}</span>}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search" className="h-8 w-44 rounded-full border border-border/70 bg-background pl-8 pr-3 text-[12.5px] outline-none focus:border-foreground/30"/>
            </div>
            <Segmented size="sm" value={flow} onChange={setFlow} options={[{ key: 'all', label: 'All' }, { key: 'in', label: 'In' }, { key: 'out', label: 'Out' }]}/>
            <Segmented size="sm" value={range} onChange={setRange} options={RANGES.map(r => ({ key: r.key, label: r.label }))}/>
          </div>
        </div>
        {range === 'custom' && (<div className="mb-4 flex items-center justify-end gap-2">
            <DatePickerInput className="h-9 w-[160px] rounded-full" value={dateFrom} max={dateTo || undefined} onChange={setDateFrom} placeholder="From" clearable={false}/>
            <span className="text-muted-foreground">→</span>
            <DatePickerInput className="h-9 w-[160px] rounded-full" value={dateTo} min={dateFrom || undefined} onChange={setDateTo} placeholder="To" clearable={false} align="end"/>
          </div>)}

        <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
          {groups.length === 0 ? (<div className="py-20 text-center">
              <p className="text-[14px] font-medium">No activity</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{query || flow !== 'all' ? 'Nothing matches these filters.' : 'Money you record or receive shows up here.'}</p>
            </div>) : groups.map(g => (<div key={g.key}>
              <div className="sticky top-0 z-[1] flex items-center justify-between gap-3 border-y border-border/60 bg-muted px-5 py-2 max-sm:px-4">
                <p className="text-[12.5px] font-semibold">{dayTitle(g.key)}</p>
                <p className="text-[12px] tabular-nums text-muted-foreground">
                  {g.inSum > 0 && <span className="text-emerald-600 dark:text-emerald-400">+{money(g.inSum)}</span>}
                  {g.inSum > 0 && g.outSum > 0 && <span className="mx-1.5 opacity-40">·</span>}
                  {g.outSum > 0 && <span>−{money(g.outSum)}</span>}
                </p>
              </div>
              <div className="divide-y divide-border/40">
                {g.rows.map(t => {
                const isIn = t.type === 'in';
                const title = cleanNote(t.note) || catLabel(t.category);
                return (<div key={t.id} className="group flex items-center gap-4 px-5 py-3.5 max-sm:gap-3 max-sm:px-4 transition-colors hover:bg-muted/40">
                      <span className={cn('h-9 w-9 shrink-0 rounded-full flex items-center justify-center', isIn ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-foreground/70')}>
                        {t.category === 'transfer' ? <ArrowLeftRight size={15}/> : isIn ? <ArrowDownLeft size={16}/> : <ArrowUpRight size={16}/>}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium leading-snug max-sm:line-clamp-2 max-sm:whitespace-normal">{title}</p>
                        <p className="truncate text-[12px] text-muted-foreground">
                          {t.account_name} · {catLabel(t.category)}{timeOf(t.date_created) ? ` · ${timeOf(t.date_created)}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={cn('text-[14.5px] font-semibold tabular-nums', isIn ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground')}>
                          {isIn ? '+' : '−'}Rs {money(t.amount)}
                        </p>
                        <p className="text-[11.5px] tabular-nums text-muted-foreground"><span className="max-sm:hidden">Balance </span>{rs(t.balance_after)}</p>
                      </div>
                      <button type="button" onClick={() => handleDeleteTxn(t)} aria-label="Remove entry" className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground opacity-70 transition hover:bg-rose-500/10 hover:text-rose-600 hover:opacity-100">
                        <Trash2 size={14}/>
                      </button>
                    </div>);
            })}
              </div>
            </div>))}
          {txns.length < txnsTotal && (<div className="flex items-center justify-between border-t border-border/50 px-5 py-3.5">
              <p className="text-[12.5px] text-muted-foreground">{(txnsTotal - txns.length).toLocaleString('en-PK')} older entries</p>
              <button type="button" disabled={loadingMore} onClick={() => loadTxns(txns.length, true)} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50">
                {loadingMore ? 'Loading…' : `Show ${Math.min(TXN_PAGE, txnsTotal - txns.length)} more`}
              </button>
            </div>)}
        </div>
      </motion.section>

      <RecordSheet open={recordOpen} accounts={accounts} prefill={recordFor} onClose={() => { setRecordOpen(false); setRecordFor(null); }} onSaved={reloadAll}/>
      <TransferSheet open={transferOpen} accounts={accounts} fromId={transferFrom} onClose={() => setTransferOpen(false)} onSaved={reloadAll}/>
      <NewAccountSheet open={newOpen} onClose={() => setNewOpen(false)} onSaved={loadAccounts}/>
      <CorrectSheet account={correcting} onClose={() => setCorrecting(null)} onSaved={reloadAll}/>
    </div>);
}
