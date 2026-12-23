/**
 * One employee's page: salary month by month, udhar record, and a history of everything done.
 *
 * Salary is paid at the END of the month it is for: November's salary is due from 1 December, and the
 * running month is never shown as "due". A payment remembers its breakdown and the udhar it cut, so
 * deleting it gives that udhar back. Nothing here is silently erased — deleted udhar stays in the
 * record struck out, and deleted salary payments stay in History with who, when and why.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Banknote, CalendarDays, Check, FileText, HandCoins, History, Loader2, Pencil, Phone, Printer, Scissors, Trash2, Undo2, UserRound, Wallet, } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../ui/dialog';
import { Input } from '../../ui/input';
import { cn } from '../../lib/utils';
import { useNotifications } from '../../hooks/useNotifications';
import { useModules } from '../../hooks/useModules';
import { api as desktopApi } from '../../api';
const api = () => desktopApi;
export const rs = (n) => 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
const toDate = (s) => new Date(String(s || '').replace(' ', 'T'));
const dayLabel = (s) => { const d = toDate(s); return isNaN(+d) ? '' : d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }); };
const timeLabel = (s) => { const d = toDate(s); return isNaN(+d) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }); };
export const ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const ymNow = () => ymOf(new Date());
export const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + n, 1)); };
export const ymLabel = (ym, long = true) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
};
const monthEndLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }); };
const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
// Staff are usually added while already working, with last month's salary still owed — so the month
// before they were added counts as payable too.
const joinedYm = (e) => { const c = String(e?.created_at || '').slice(0, 7); return /^\d{4}-\d{2}$/.test(c) ? ymAdd(c, -1) : '0000-00'; };
/** Which month a new payment is most likely for: an unpaid month that has ended (oldest first), else the running month. */
export function defaultPayMonth(paid, emp) {
    const now = ymNow();
    for (const ym of [ymAdd(now, -2), ymAdd(now, -1)])
        if (ym >= joinedYm(emp) && !paid.has(ym))
            return ym;
    return now;
}
const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function slipHtml(emp, s) {
    const row = (k, v, cls = '') => `<div class="r ${cls}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box} body{font-family:'Segoe UI',Arial,sans-serif;color:#111;background:#fff}
.s{max-width:520px;margin:36px auto;border:1px solid #e5e5e5;border-radius:18px;overflow:hidden}
.h{padding:26px 30px;border-bottom:1px solid #eee} .h small{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#777}
.h h1{font-size:22px;margin-top:6px} .h p{font-size:13px;color:#555;margin-top:2px}
.b{padding:18px 30px} .r{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #f2f2f2;font-size:13px}
.r span{color:#666} .minus b{color:#b91c1c} .plus b{color:#111}
.net{margin-top:16px;border-radius:12px;background:#f0fdf4;padding:14px 18px;display:flex;justify-content:space-between;align-items:center}
.net span{font-size:13px;color:#047857;font-weight:600} .net b{font-size:24px;color:#065f46}
.f{padding:14px;text-align:center;font-size:11px;color:#999;border-top:1px solid #f2f2f2}
</style></head><body><div class="s">
<div class="h"><small>Salary slip</small><h1>${esc(emp.name)}</h1><p>${esc([emp.role, emp.phone].filter(Boolean).join(' · '))}</p></div>
<div class="b">
${row('Salary for', s.month_label)}${row('Paid on', s.date)}${s.account ? row('Paid from', s.account) : ''}
${row('Monthly salary', rs(s.gross))}
${s.bonus ? row('Bonus', '+ ' + rs(s.bonus), 'plus') : ''}
${s.udhar_cut ? row('Udhar cut', '− ' + rs(s.udhar_cut), 'minus') : ''}
${s.other_cut ? row('Other cut' + (s.other_note ? ` (${s.other_note})` : ''), '− ' + rs(s.other_cut), 'minus') : ''}
<div class="net"><span>Paid in hand</span><b>${esc(rs(s.net))}</b></div>
</div><div class="f">OsaTech POS · ${esc(new Date().toLocaleDateString('en-PK'))}</div></div></body></html>`;
}
function slipText(emp, s) {
    return [
        `*Salary slip — ${emp.name}*`, `For: ${s.month_label}`, `Paid on: ${s.date}`, `Salary: ${rs(s.gross)}`,
        s.bonus ? `Bonus: +${rs(s.bonus)}` : '', s.udhar_cut ? `Udhar cut: −${rs(s.udhar_cut)}` : '',
        s.other_cut ? `Other cut${s.other_note ? ` (${s.other_note})` : ''}: −${rs(s.other_cut)}` : '',
        `*Paid in hand: ${rs(s.net)}*`,
    ].filter(Boolean).join('\n');
}
function waUrl(phone, text) {
    const p = String(phone || '').replace(/\D/g, '');
    const num = p ? (p.startsWith('92') ? p : '92' + p.replace(/^0/, '')) : '';
    return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
const slipFromRow = (r) => {
    const isNew = r.salary_gross != null;
    const udhar = isNew ? Number(r.salary_udhar_cut) || 0 : Number(r.legacy_udhar_cut) || 0;
    return {
        month_label: r.month_label, date: dayLabel(r.date_added),
        gross: isNew ? Number(r.salary_gross) : Number(r.amount) + udhar,
        bonus: Number(r.salary_bonus) || 0, udhar_cut: udhar,
        other_cut: Number(r.salary_other_cut) || 0, other_note: r.salary_other_note || '',
        net: isNew ? (Number(r.amount) || 0) - udhar : Number(r.amount) || 0,
        account: r.account_name || null, by: r.created_by || null,
    };
};
/** Cash handed over for a salary row. */
const cashOf = (r) => slipFromRow(r).net;
/* ─── small UI pieces ────────────────────────────────────────────────────── */
const pill = 'inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none';
const pillDark = cn(pill, 'bg-foreground text-background hover:bg-foreground/90');
const pillSoft = cn(pill, 'border border-border/80 bg-card text-foreground hover:bg-muted/60');
const card = 'rounded-[24px] border border-border/70 bg-card';
const label = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground';
function Segmented({ value, onChange, items }) {
    return (<div className="inline-flex rounded-full border border-border/70 bg-muted/50 p-1">
      {items.map(it => (<button key={it.id} type="button" onClick={() => onChange(it.id)} className={cn('h-9 rounded-full px-4 text-[13px] font-semibold transition-all', value === it.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {it.label}{it.count ? <span className="ml-1.5 tabular-nums text-muted-foreground">{it.count}</span> : null}
        </button>))}
    </div>);
}
function MoneyField({ value, onChange, placeholder, autoFocus, disabled }) {
    return (<div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-muted-foreground">Rs</span>
      <Input type="number" min="0" inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || '0'} autoFocus={autoFocus} disabled={disabled} className="h-11 rounded-2xl pl-10 text-[15px] font-semibold tabular-nums"/>
    </div>);
}
/** Asks why before deleting. The record is kept in History either way. */
export function ReasonDialog({ open, title, body, confirm, onCancel, onConfirm }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => { if (open) {
        setReason('');
        setBusy(false);
    } }, [open]);
    return (<Dialog open={open} onOpenChange={o => { if (!o && !busy)
        onCancel(); }}>
      <DialogContent className="max-w-md rounded-[28px] p-0 overflow-hidden">
        <div className="p-6">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600"><Trash2 size={18}/></div>
          <DialogTitle className="text-[18px] font-semibold tracking-tight">{title}</DialogTitle>
          <DialogDescription asChild><div className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{body}</div></DialogDescription>
          <div className="mt-4 space-y-1.5">
            <p className={label}>Why? <span className="normal-case tracking-normal font-normal">(saved in history)</span></p>
            <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Entered twice, wrong amount" className="h-11 rounded-2xl" autoFocus/>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border/60 bg-muted/30 px-6 py-4">
          <button type="button" className={pillSoft} onClick={onCancel} disabled={busy}>Keep it</button>
          <button type="button" disabled={busy} className={cn(pill, 'bg-rose-600 text-white hover:bg-rose-700')} onClick={async () => { setBusy(true); try {
        await onConfirm(reason.trim());
    }
    finally {
        setBusy(false);
    } }}>
            {busy ? <Loader2 size={15} className="animate-spin"/> : <Trash2 size={15}/>} {confirm}
          </button>
        </div>
      </DialogContent>
    </Dialog>);
}
/* ─── Udhar entry ────────────────────────────────────────────────────────── */
export function UdharDialog({ open, employee, accounts = [], initialType = 'advance', onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const { modules } = useModules();
    const [type, setType] = useState(initialType);
    const [amount, setAmount] = useState('');
    const [what, setWhat] = useState('');
    const [cut, setCut] = useState(true);
    const [source, setSource] = useState('cash'); // 'cash' | 'goods' | account id
    const [busy, setBusy] = useState(false);
    const useAccounts = modules.accounting && accounts.length > 0;
    const defaultSource = () => {
        if (!useAccounts)
            return 'cash';
        const d = accounts.find((a) => a.is_default) || accounts.find((a) => a.type === 'cash') || accounts[0];
        return d ? String(d.id) : 'cash';
    };
    useEffect(() => { if (open) {
        setType(initialType);
        setAmount('');
        setWhat('');
        setCut(true);
        setSource(defaultSource());
        setBusy(false);
    } }, [open, initialType]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (type === 'repayment' && source === 'goods')
        setSource(defaultSource()); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!employee)
        return null;
    const owed = Number(employee.outstanding_balance) || 0;
    const amt = Number(amount) || 0;
    const salary = Number(employee.monthly_salary) || 0;
    const acc = /^\d+$/.test(source) ? accounts.find((a) => String(a.id) === source) : null;
    const problem = type === 'repayment'
        ? (owed <= 0 ? `${employee.name} does not owe any udhar.` : amt > owed + 0.5 ? `${employee.name} owes only ${rs(owed)}.` : '')
        : '';
    const warn = type === 'advance' && amt > 0
        ? (salary > 0 && owed + amt > salary ? `Total udhar will be ${rs(owed + amt)} — more than one month's salary (${rs(salary)}).` : acc && amt > Number(acc.current_balance) ? `${acc.name} has only ${rs(acc.current_balance)}.` : '')
        : '';
    const save = async () => {
        if (!(amt > 0)) {
            addNotification('Amount needed', 'Type how much.', 'warning');
            return;
        }
        if (problem) {
            addNotification('Check the amount', problem, 'warning');
            return;
        }
        setBusy(true);
        const r = await api().addEmployeeAdvance({
            employee_id: employee.id, type, amount: amt, description: what.trim(), deduct_from_salary: type === 'advance' && cut,
            account_id: acc ? acc.id : null, via: source === 'goods' ? 'goods' : acc ? 'account' : 'cash',
        }).catch((e) => ({ success: false, error: e?.message }));
        setBusy(false);
        if (!r?.success) {
            addNotification('Not saved', r?.error || 'Try again', 'error');
            return;
        }
        addNotification('Saved', type === 'advance' ? `${rs(amt)} udhar given to ${employee.name}${cut ? ' — will be cut from salary' : ''}.` : `${employee.name} paid back ${rs(amt)}.`, 'success');
        onSaved();
        onClose();
    };
    return (<Dialog open={open} onOpenChange={o => { if (!o && !busy)
        onClose(); }}>
      <DialogContent className="max-w-md rounded-[28px] p-0 overflow-hidden">
        <div className="space-y-5 p-6">
          <div>
            <p className={label}>{employee.name}</p>
            <DialogTitle className="mt-1 text-[20px] font-semibold tracking-tight">{type === 'advance' ? 'Give udhar' : 'Udhar paid back'}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px]">Owes now: <span className="font-semibold text-foreground tabular-nums">{rs(owed)}</span></DialogDescription>
          </div>
          <Segmented value={type} onChange={setType} items={[{ id: 'advance', label: 'Took cash / goods' }, { id: 'repayment', label: 'Paid back' }]}/>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between"><p className={label}>Amount</p>
              {type === 'repayment' && owed > 0 && <button type="button" className="text-[12px] font-medium text-muted-foreground hover:text-foreground" onClick={() => setAmount(String(Math.round(owed)))}>All {rs(owed)}</button>}
            </div>
            <MoneyField value={amount} onChange={setAmount} autoFocus placeholder="2000"/>
            {problem && amt > 0 || (type === 'repayment' && owed <= 0) ? <p className="text-[12.5px] font-medium text-rose-600">{problem}</p> : null}
            {!problem && warn && <p className="text-[12.5px] text-amber-700 dark:text-amber-400">{warn}</p>}
          </div>
          <div className="space-y-2">
            <p className={label}>{type === 'advance' ? 'Given from' : 'Received into'}</p>
            <div className="flex flex-wrap gap-2">
              {useAccounts ? accounts.map((a) => (<button key={a.id} type="button" onClick={() => setSource(String(a.id))} className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors', source === String(a.id) ? 'border-foreground bg-foreground text-background' : 'border-border/80 hover:bg-muted/60')}>
                  {a.name}<span className={cn('font-normal tabular-nums', source === String(a.id) ? 'text-background/70' : 'text-muted-foreground')}>{rs(a.current_balance)}</span>
                </button>)) : (<button type="button" onClick={() => setSource('cash')} className={cn('inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-semibold', source === 'cash' ? 'border-foreground bg-foreground text-background' : 'border-border/80 hover:bg-muted/60')}>Cash drawer</button>)}
              {type === 'advance' && (<button type="button" onClick={() => setSource('goods')} className={cn('inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-semibold', source === 'goods' ? 'border-foreground bg-foreground text-background' : 'border-border/80 hover:bg-muted/60')}>Goods from shop</button>)}
            </div>
            <p className="text-[12px] text-muted-foreground">
              {source === 'goods' ? 'No cash moves — they took items from the shop.' : acc ? (type === 'advance' ? `${acc.name} goes down by this amount.` : `${acc.name} goes up by this amount.`) : type === 'advance' ? 'Counted as cash out of the drawer.' : 'Counted as cash into the drawer.'}
            </p>
          </div>
          <div className="space-y-1.5">
            <p className={label}>What for <span className="normal-case tracking-normal font-normal">(optional)</span></p>
            <Input value={what} onChange={e => setWhat(e.target.value)} placeholder={type === 'advance' ? 'e.g. Cash for Eid, 2 bags of rice' : 'e.g. Gave back in cash'} className="h-11 rounded-2xl"/>
          </div>
          {type === 'advance' && (<button type="button" onClick={() => setCut(v => !v)} className={cn('flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors', cut ? 'border-foreground/25 bg-foreground/[0.04]' : 'border-border/70 hover:bg-muted/40')}>
              <span className={cn('flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors', cut ? 'justify-end bg-foreground' : 'justify-start bg-muted-foreground/30')}>
                <span className="h-5 w-5 rounded-full bg-background shadow-sm"/>
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold">Cut from salary</span>
                <span className="block text-[12px] text-muted-foreground">{cut ? 'Taken out of the next salary you pay' : 'They will pay it back in cash'}</span>
              </span>
            </button>)}
        </div>
        <div className="flex justify-end gap-2 border-t border-border/60 bg-muted/30 px-6 py-4">
          <button type="button" className={pillSoft} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={pillDark} onClick={save} disabled={busy || !(amt > 0) || !!problem}>
            {busy ? <Loader2 size={15} className="animate-spin"/> : <Check size={15}/>} Save
          </button>
        </div>
      </DialogContent>
    </Dialog>);
}
/* ─── Pay salary (month end) ─────────────────────────────────────────────── */
export function PaySalaryDialog({ open, employee, accounts, initialMonth, onClose, onPaid }) {
    const { addNotification } = useNotifications();
    const { modules } = useModules();
    const [portal, setPortal] = useState(null);
    const [month, setMonth] = useState('');
    const [gross, setGross] = useState('');
    const [bonus, setBonus] = useState('');
    const [otherCut, setOtherCut] = useState('');
    const [otherNote, setOtherNote] = useState('');
    const [picked, setPicked] = useState(new Set());
    const [accountId, setAccountId] = useState('');
    const [note, setNote] = useState('');
    const [again, setAgain] = useState(false);
    const [absent, setAbsent] = useState(null);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    useEffect(() => {
        if (!open || !employee)
            return;
        setPortal(null);
        setDone(null);
        setBusy(false);
        setBonus('');
        setOtherCut('');
        setOtherNote('');
        setNote('');
        setAgain(false);
        setGross(employee.monthly_salary ? String(Math.round(employee.monthly_salary)) : '');
        const def = accounts.find((a) => a.is_default) || accounts.find((a) => a.type === 'cash') || accounts[0];
        setAccountId(def ? def.id : '');
        api().getEmployeePortal(employee.id).then((r) => {
            if (!r?.success)
                return;
            setPortal(r.data);
            const paid = new Set((r.data.salaries || []).map((s) => s.ym));
            setMonth(initialMonth || defaultPayMonth(paid, r.data.employee));
            setPicked(new Set((r.data.pending || []).filter((a) => Number(a.deduct_from_salary) === 1).map((a) => Number(a.id))));
        }).catch(() => { });
    }, [open, employee?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!open || !employee || !month)
            return;
        setAbsent(null);
        setAgain(false);
        api().getAttendanceSummary?.(employee.id, month).then((r) => { if (r?.success)
            setAbsent({ absent: Number(r.data.absent) || 0, half_day: Number(r.data.half_day) || 0 }); }).catch(() => { });
    }, [open, employee?.id, month]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!employee)
        return null;
    const pending = portal?.pending || [];
    const owed = Number(portal?.employee?.outstanding_balance ?? employee.outstanding_balance) || 0;
    const salaries = portal?.salaries || [];
    const paidFor = salaries.filter(s => s.ym === month);
    const paidAmt = paidFor.reduce((t, s) => t + (Number(s.amount) || 0), 0);
    const g = Number(gross) || 0, b = Number(bonus) || 0, oc = Number(otherCut) || 0;
    const cut = pending.filter(a => picked.has(Number(a.id))).reduce((t, a) => t + (Number(a.amount) || 0), 0);
    const net = g + b - cut - oc;
    const overCut = cut > owed + 0.5;
    const now = ymNow();
    const monthChoices = [ymAdd(now, -2), ymAdd(now, -1), now].filter(ym => ym >= joinedYm(portal?.employee || employee) || salaries.some(s => s.ym === ym));
    if (month && !monthChoices.includes(month))
        monthChoices.unshift(month);
    const perDay = g / daysIn(month || now);
    const absentDays = absent ? absent.absent + absent.half_day * 0.5 : 0;
    const acc = accounts.find((a) => a.id === accountId);
    const pay = async () => {
        if (!month)
            return;
        if (net < 0) {
            addNotification('Check the amounts', 'The cuts are more than the salary.', 'warning');
            return;
        }
        if (paidFor.length && !again) {
            addNotification('Already paid', `Tick "Pay again" to pay ${ymLabel(month)} a second time.`, 'warning');
            return;
        }
        setBusy(true);
        const r = await api().payEmployeeSalary({
            employee_id: employee.id, month, gross: g, bonus: b, other_cut: oc, other_cut_note: otherNote.trim(),
            advance_ids: [...picked].filter(id => pending.some(a => Number(a.id) === id)),
            account_id: modules.accounting && accountId ? Number(accountId) : null, notes: note.trim(), allow_repeat: again,
        }).catch((e) => ({ success: false, error: e?.message }));
        setBusy(false);
        if (!r?.success) {
            addNotification('Not paid', r?.error || 'Try again', 'error');
            return;
        }
        const d = r.data;
        setDone({ month_label: d.month_label, date: dayLabel(new Date().toISOString()), gross: d.gross, bonus: d.bonus, udhar_cut: d.udhar_cut, other_cut: d.other_cut, other_note: d.other_note, net: d.net, account: modules.accounting ? acc?.name : null });
        addNotification('Salary paid', `${rs(d.net)} paid to ${employee.name} for ${d.month_label}.`, 'success');
        onPaid();
    };
    return (<Dialog open={open} onOpenChange={o => { if (!o && !busy)
        onClose(); }}>
      <DialogContent className="max-w-xl rounded-[28px] p-0 overflow-hidden max-h-[92vh] flex flex-col">
        {done ? (<div className="p-7">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600"><Check size={22}/></div>
            <DialogTitle className="mt-4 text-[22px] font-semibold tracking-tight">{rs(done.net)} paid</DialogTitle>
            <DialogDescription className="mt-1 text-[13.5px]">{employee.name} · salary for {done.month_label}</DialogDescription>
            <div className="mt-5 grid grid-cols-3 gap-2">
              <button type="button" className={pillSoft} onClick={() => api().printViaElectronDialog(slipHtml(employee, done))}><Printer size={15}/> Print</button>
              <button type="button" className={pillSoft} onClick={() => api().saveInvoicePdf(slipHtml(employee, done))}><FileText size={15}/> PDF</button>
              <button type="button" className={pillSoft} onClick={() => api().openExternalUrl(waUrl(employee.phone, slipText(employee, done)))}><Phone size={15}/> WhatsApp</button>
            </div>
            <button type="button" className={cn(pillDark, 'mt-3 w-full')} onClick={onClose}>Done</button>
          </div>) : (<>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <div>
                <p className={label}>{employee.name}{employee.role ? ` · ${employee.role}` : ''}</p>
                <DialogTitle className="mt-1 text-[22px] font-semibold tracking-tight">Pay salary</DialogTitle>
                <DialogDescription className="sr-only">Pay a month's salary</DialogDescription>
              </div>

              <div className="space-y-2">
                <p className={label}>Salary for</p>
                <div className="flex flex-wrap gap-2">
                  {monthChoices.map(ym => {
                const isPaid = salaries.some(s => s.ym === ym);
                return (<button key={ym} type="button" onClick={() => setMonth(ym)} className={cn('inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold transition-colors', month === ym ? 'border-foreground bg-foreground text-background' : 'border-border/80 hover:bg-muted/60')}>
                        {ymLabel(ym)}
                        {isPaid && <span className={cn('text-[11px] font-medium', month === ym ? 'text-background/70' : 'text-emerald-600')}>paid</span>}
                      </button>);
            })}
                </div>
                {month && (<p className="text-[12.5px] text-muted-foreground">
                    {month < now ? `${ymLabel(month)} ended on ${monthEndLabel(month)} — this salary is due.`
                    : `${ymLabel(month)} is still running (ends ${monthEndLabel(month)}). Paying now is paying early.`}
                  </p>)}
                {paidFor.length > 0 && (<label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3">
                    <input type="checkbox" checked={again} onChange={e => setAgain(e.target.checked)} className="mt-1 h-4 w-4 accent-amber-600"/>
                    <span className="text-[13px] leading-snug">
                      <b>{ymLabel(month)} is already paid</b> ({rs(paidAmt)} on {dayLabel(paidFor[0].date_added)}).
                      <span className="block text-muted-foreground">Tick to pay it again (for example the rest of a part payment).</span>
                    </span>
                  </label>)}
              </div>

              <div className={cn(card, 'divide-y divide-border/60 overflow-hidden rounded-[22px]')}>
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                  <div className="space-y-1.5"><p className={label}>Monthly salary</p><MoneyField value={gross} onChange={setGross}/></div>
                  <div className="space-y-1.5"><p className={label}>Bonus / extra <span className="normal-case tracking-normal font-normal">(+)</span></p><MoneyField value={bonus} onChange={setBonus}/></div>
                </div>

                <div className="p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className={label}>Cut udhar</p>
                    <p className="text-[12px] text-muted-foreground">Owes {rs(owed)}</p>
                  </div>
                  {!portal ? (<p className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground"><Loader2 size={14} className="animate-spin"/> Loading udhar…</p>) : pending.length === 0 ? (<p className="mt-2 text-[13px] text-muted-foreground">No udhar to cut.</p>) : (<ul className="mt-2 space-y-1.5">
                      {pending.map(a => {
                    const on = picked.has(Number(a.id));
                    return (<li key={a.id}>
                            <label className={cn('flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors', on ? 'border-foreground/30 bg-foreground/[0.035]' : 'border-border/60 hover:bg-muted/40')}>
                              <input type="checkbox" checked={on} className="h-4 w-4 accent-foreground" onChange={() => setPicked(p => { const n = new Set(p); if (n.has(Number(a.id)))
                        n.delete(Number(a.id));
                    else
                        n.add(Number(a.id)); return n; })}/>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13.5px] font-medium">{a.description || 'Udhar'}</span>
                                <span className="block text-[11.5px] text-muted-foreground">{dayLabel(a.date_added)}{Number(a.deduct_from_salary) === 1 ? ' · marked to cut from salary' : ' · cash udhar'}</span>
                              </span>
                              <span className="text-[13.5px] font-semibold tabular-nums">{rs(a.amount)}</span>
                            </label>
                          </li>);
                })}
                    </ul>)}
                  {overCut && <p className="mt-2 text-[12.5px] font-medium text-rose-600">That is more than the {rs(owed)} they owe now — untick some.</p>}
                </div>

                <div className="space-y-2 p-4">
                  <p className={label}>Other cut <span className="normal-case tracking-normal font-normal">(−, optional)</span></p>
                  <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                    <MoneyField value={otherCut} onChange={setOtherCut}/>
                    <Input value={otherNote} onChange={e => setOtherNote(e.target.value)} placeholder="Why — e.g. 2 days absent" className="h-11 rounded-2xl"/>
                  </div>
                  {absentDays > 0 && g > 0 && (<button type="button" onClick={() => { setOtherCut(String(Math.round(perDay * absentDays))); setOtherNote(`${absentDays} day${absentDays === 1 ? '' : 's'} absent`); }} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 px-3 text-[12px] font-medium hover:bg-muted/60">
                      <CalendarDays size={13}/> {absentDays} day{absentDays === 1 ? '' : 's'} absent in {ymLabel(month, false)} — cut {rs(perDay * absentDays)}
                    </button>)}
                </div>

                <div className="space-y-1.5 bg-muted/30 p-4 text-[13.5px]">
                  <div className="flex justify-between"><span className="text-muted-foreground">Salary</span><span className="tabular-nums">{rs(g)}</span></div>
                  {b > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Bonus</span><span className="tabular-nums">+ {rs(b)}</span></div>}
                  {cut > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Udhar cut</span><span className="tabular-nums text-rose-600">− {rs(cut)}</span></div>}
                  {oc > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Other cut</span><span className="tabular-nums text-rose-600">− {rs(oc)}</span></div>}
                  <div className="flex items-baseline justify-between border-t border-border/60 pt-2.5">
                    <span className="font-semibold">Pay in hand</span>
                    <span className={cn('text-[24px] font-bold tabular-nums tracking-tight', net < 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400')}>{rs(net)}</span>
                  </div>
                </div>
              </div>

              {modules.accounting && accounts.length > 0 && (<div className="space-y-2">
                  <p className={label}>Pay from</p>
                  <div className="flex flex-wrap gap-2">
                    {accounts.map((a) => (<button key={a.id} type="button" onClick={() => setAccountId(accountId === a.id ? '' : a.id)} className={cn('inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-colors', accountId === a.id ? 'border-foreground bg-foreground text-background' : 'border-border/80 hover:bg-muted/60')}>
                        {a.name}<span className={cn('font-normal tabular-nums', accountId === a.id ? 'text-background/70' : 'text-muted-foreground')}>{rs(a.current_balance)}</span>
                      </button>))}
                  </div>
                  {acc && net > Number(acc.current_balance) && <p className="text-[12.5px] text-rose-600">{acc.name} has only {rs(acc.current_balance)}.</p>}
                </div>)}
              <div className="space-y-1.5">
                <p className={label}>Note <span className="normal-case tracking-normal font-normal">(optional)</span></p>
                <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Anything to remember" className="h-11 rounded-2xl"/>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border/60 bg-muted/30 px-6 py-4">
              <button type="button" className={pillSoft} onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" className={cn(pill, 'bg-emerald-600 text-white hover:bg-emerald-700')} onClick={pay} disabled={busy || !portal || !month || net < 0 || overCut || (paidFor.length > 0 && !again)}>
                {busy ? <Loader2 size={15} className="animate-spin"/> : <Banknote size={15}/>} Pay {rs(Math.max(0, net))}
              </button>
            </div>
          </>)}
      </DialogContent>
    </Dialog>);
}
/* ─── The employee page ──────────────────────────────────────────────────── */
const ACTION_ICON = {
    'salary.pay': Banknote, 'salary.delete': Trash2, 'udhar.give': HandCoins, 'udhar.return': Undo2, 'udhar.delete': Trash2,
    'udhar.cut_on': Scissors, 'udhar.cut_off': Scissors, 'employee.create': UserRound, 'employee.update': Pencil, 'employee.delete': Trash2,
};
export default function EmployeePortal({ employeeId, accounts, reloadKey, onBack, onChanged, onEdit, onAttendance }) {
    const { addNotification } = useNotifications();
    const [data, setData] = useState(null);
    const [err, setErr] = useState('');
    const [tab, setTab] = useState('salary');
    const [pay, setPay] = useState(null);
    const [udhar, setUdhar] = useState(null);
    const [delSalary, setDelSalary] = useState(null);
    const [delUdhar, setDelUdhar] = useState(null);
    const load = useCallback(() => {
        api().getEmployeePortal(employeeId).then((r) => { if (r?.success) {
            setData(r.data);
            setErr('');
        }
        else
            setErr(r?.error || 'Could not load'); }).catch((e) => setErr(e?.message || 'Could not load'));
    }, [employeeId]);
    useEffect(() => { load(); }, [load, reloadKey]);
    const changed = () => { load(); onChanged(); };
    const emp = data?.employee || null;
    const salaries = data?.salaries || [];
    const advances = data?.advances || [];
    const history = data?.history || [];
    const owed = Number(emp?.outstanding_balance) || 0;
    const toCut = (data?.pending || []).filter((a) => Number(a.deduct_from_salary) === 1).reduce((t, a) => t + (Number(a.amount) || 0), 0);
    const now = ymNow();
    const prev = ymAdd(now, -1);
    // Months to show: the running month, then back to when they joined (max 12), plus any month that has a payment.
    const months = useMemo(() => {
        if (!emp)
            return [];
        const set = new Set();
        const start = joinedYm(emp);
        for (let i = 0; i < 12; i++) {
            const ym = ymAdd(now, -i);
            if (ym < start && i > 0)
                break;
            set.add(ym);
        }
        for (const s of salaries)
            set.add(s.ym);
        return [...set].sort().reverse();
    }, [emp, salaries, now]);
    const byMonth = useMemo(() => {
        const m = new Map();
        for (const s of salaries) {
            if (!m.has(s.ym))
                m.set(s.ym, []);
            m.get(s.ym).push(s);
        }
        return m;
    }, [salaries]);
    const prevPaid = byMonth.has(prev);
    const lastPay = salaries[0];
    if (err)
        return (<div className="space-y-4">
      <button type="button" onClick={onBack} className={pillSoft}><ArrowLeft size={15}/> Employees</button>
      <p className="text-sm text-rose-600">{err}</p>
    </div>);
    if (!emp)
        return <div className="flex items-center justify-center py-24 text-muted-foreground"><Loader2 size={18} className="mr-2 animate-spin"/> Loading…</div>;
    const toggleCut = async (a) => {
        const r = await api().setAdvanceSalaryCut(a.id, Number(a.deduct_from_salary) !== 1).catch((e) => ({ success: false, error: e?.message }));
        if (!r?.success)
            addNotification('Not changed', r?.error || 'Try again', 'error');
        else
            changed();
    };
    const printUdhar = () => {
        const rows = [...advances].reverse().map(a => `<tr class="${a.voided ? 'v' : ''}"><td>${esc(dayLabel(a.date_added))}</td><td>${esc(a.description || (a.type === 'advance' ? 'Udhar' : 'Paid back'))}${a.voided ? `<br><small>Deleted${a.void_reason ? ': ' + esc(a.void_reason) : ''}</small>` : a.cut ? `<br><small>Cut from ${esc(a.cut_month_label || 'salary')}</small>` : ''}</td><td class="n">${a.type === 'advance' ? esc(rs(a.amount)) : ''}</td><td class="n">${a.type === 'repayment' ? esc(rs(a.amount)) : a.cut && !a.voided ? esc(rs(a.amount)) : ''}</td><td class="n">${esc(rs(a.balance_after))}</td></tr>`).join('');
        api().printViaElectronDialog(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:'Segoe UI',Arial,sans-serif;color:#111;margin:32px}h1{font-size:20px}p{color:#666;font-size:12px;margin:4px 0 16px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:8px 6px;border-bottom:1px solid #eee;text-align:left}th{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#777}.n{text-align:right;white-space:nowrap}.v td{color:#aaa;text-decoration:line-through}.v small{text-decoration:none}small{color:#888}tfoot td{font-weight:700;border-top:2px solid #111}</style></head><body><h1>Udhar record — ${esc(emp.name)}</h1><p>${esc(new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' }))}</p><table><thead><tr><th>Date</th><th>What</th><th class="n">Given</th><th class="n">Returned / cut</th><th class="n">Owes</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="4">Owes now</td><td class="n">${esc(rs(owed))}</td></tr></tfoot></table></body></html>`);
    };
    return (<div className="mx-auto w-full min-w-0 max-w-[1200px] space-y-6 pb-12">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft size={15}/> All employees
      </button>

      {/* Header */}
      <section className={cn(card, 'p-6 sm:p-7')}>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-foreground text-[18px] font-bold text-background">{initials(emp.name)}</span>
            <div className="min-w-0">
              <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight">{emp.name}
                {!emp.is_active && <span className="ml-2 align-middle text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">turned off</span>}
              </h1>
              <p className="mt-0.5 truncate text-[13.5px] text-muted-foreground">
                {[emp.role, emp.phone, emp.created_at ? `since ${dayLabel(emp.created_at)}` : ''].filter(Boolean).join(' · ') || 'No role set'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {emp.is_active ? <button type="button" className={cn(pill, 'bg-emerald-600 text-white hover:bg-emerald-700')} onClick={() => setPay({})}><Banknote size={15}/> Pay salary</button> : null}
            <button type="button" className={pillSoft} onClick={() => setUdhar('advance')}><HandCoins size={15}/> Give udhar</button>
            <button type="button" className={pillSoft} onClick={() => setUdhar('repayment')} disabled={owed <= 0}><Undo2 size={15}/> Udhar returned</button>
            {onAttendance && <button type="button" className={pillSoft} onClick={() => onAttendance(emp)}><CalendarDays size={15}/> Attendance</button>}
            <button type="button" className={pillSoft} onClick={() => onEdit(emp)}><Pencil size={15}/> Edit</button>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[20px] border border-border/70 bg-border/70 lg:grid-cols-4">
          {[
            { k: 'Monthly salary', v: rs(emp.monthly_salary), sub: 'paid at month end' },
            { k: `${ymLabel(prev, false)} salary`, v: prevPaid ? 'Paid' : prev < joinedYm(emp) ? '—' : 'Due', sub: prevPaid ? rs((byMonth.get(prev) || []).reduce((t, s) => t + cashOf(s), 0)) + ' in hand' : prev < joinedYm(emp) ? 'before joining' : `month ended ${monthEndLabel(prev)}`, tone: prevPaid ? 'text-emerald-700 dark:text-emerald-400' : prev < joinedYm(emp) ? '' : 'text-rose-600' },
            { k: 'Udhar owed', v: rs(owed), sub: owed > 0 ? 'they owe the shop' : 'nothing owed', tone: owed > 0 ? 'text-amber-700 dark:text-amber-400' : '' },
            { k: 'To cut from next salary', v: rs(toCut), sub: lastPay ? `last paid ${dayLabel(lastPay.date_added)}` : 'no salary paid yet' },
        ].map(t => (<div key={t.k} className="bg-card p-4">
              <dt className="text-[11.5px] font-medium text-muted-foreground">{t.k}</dt>
              <dd className={cn('mt-1 text-[20px] font-semibold tabular-nums tracking-tight', t.tone)}>{t.v}</dd>
              <dd className="mt-0.5 text-[11.5px] text-muted-foreground">{t.sub}</dd>
            </div>))}
        </dl>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={tab} onChange={setTab} items={[
            { id: 'salary', label: 'Salary', count: salaries.length },
            { id: 'udhar', label: 'Udhar', count: advances.filter(a => !a.voided).length },
            { id: 'history', label: 'History', count: history.length },
        ]}/>
        {tab === 'udhar' && advances.length > 0 && <button type="button" className={pillSoft} onClick={printUdhar}><Printer size={15}/> Print udhar record</button>}
      </div>

      {/* Salary — month by month */}
      {tab === 'salary' && (<section className={cn(card, 'overflow-hidden')}>
          <ul className="divide-y divide-border/60">
            {months.map(ym => {
                const pays = byMonth.get(ym) || [];
                const running = ym === now;
                const due = !pays.length && ym === prev && ym >= joinedYm(emp);
                const status = pays.length ? 'Paid' : running ? `Running · pay after ${monthEndLabel(ym)}` : due ? 'Due now' : 'No payment recorded';
                return (<li key={ym} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold">{ymLabel(ym)}</p>
                      <p className={cn('text-[12.5px]', pays.length ? 'text-emerald-700 dark:text-emerald-400' : due ? 'font-medium text-rose-600' : 'text-muted-foreground')}>{status}</p>
                    </div>
                    {!pays.length && emp.is_active && !running && ym >= ymAdd(now, -3) && (<button type="button" className={due ? cn(pill, 'h-9 bg-emerald-600 text-white hover:bg-emerald-700') : cn(pillSoft, 'h-9')} onClick={() => setPay({ month: ym })}>
                        <Banknote size={14}/> Pay {ymLabel(ym, false)}
                      </button>)}
                  </div>
                  {pays.length > 0 && (<ul className="mt-3 space-y-2">
                      {pays.map(s => {
                            const slip = slipFromRow(s);
                            return (<li key={s.id} className="rounded-[18px] border border-border/60 bg-muted/20 p-3.5">
                            <div className="flex flex-wrap items-start gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="text-[18px] font-semibold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">{rs(slip.net)} <span className="text-[12px] font-medium text-muted-foreground">in hand</span></p>
                                <p className="text-[12px] text-muted-foreground">
                                  Paid {dayLabel(s.date_added)} {timeLabel(s.date_added)}{s.account_name ? ` · from ${s.account_name}` : ''}{s.created_by ? ` · by ${s.created_by}` : ''}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px]">
                                  <span className="rounded-full bg-card px-2.5 py-1 tabular-nums ring-1 ring-border/60">Salary {rs(slip.gross)}</span>
                                  {slip.bonus > 0 && <span className="rounded-full bg-card px-2.5 py-1 tabular-nums ring-1 ring-border/60">Bonus +{rs(slip.bonus)}</span>}
                                  {slip.udhar_cut > 0 && <span className="rounded-full bg-card px-2.5 py-1 tabular-nums text-rose-600 ring-1 ring-border/60">Udhar −{rs(slip.udhar_cut)}</span>}
                                  {slip.other_cut > 0 && <span className="rounded-full bg-card px-2.5 py-1 tabular-nums text-rose-600 ring-1 ring-border/60">{slip.other_note || 'Other cut'} −{rs(slip.other_cut)}</span>}
                                </div>
                              </div>
                              <div className="flex shrink-0 gap-1">
                                <button type="button" title="Print slip" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted" onClick={() => api().printViaElectronDialog(slipHtml(emp, slip))}><Printer size={15}/></button>
                                <button type="button" title="Send slip on WhatsApp" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted" onClick={() => api().openExternalUrl(waUrl(emp.phone, slipText(emp, slip)))}><Phone size={15}/></button>
                                <button type="button" title="Delete this payment" className="flex h-9 w-9 items-center justify-center rounded-full text-rose-600 hover:bg-rose-500/10" onClick={() => setDelSalary(s)}><Trash2 size={15}/></button>
                              </div>
                            </div>
                          </li>);
                        })}
                    </ul>)}
                </li>);
            })}
          </ul>
        </section>)}

      {/* Udhar record */}
      {tab === 'udhar' && (<section className={cn(card, 'overflow-hidden')}>
          {advances.length === 0 ? (<div className="px-6 py-14 text-center">
              <Wallet size={22} className="mx-auto text-muted-foreground"/>
              <p className="mt-3 text-[14px] font-medium">No udhar yet</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">When {emp.name} takes cash or goods, record it here — you can cut it from salary.</p>
            </div>) : (<>
              <ul className="divide-y divide-border/60">
                {advances.map(a => {
                    const give = a.type === 'advance';
                    return (<li key={a.id} className={cn('flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6', a.voided && 'bg-muted/30')}>
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', a.voided ? 'bg-muted text-muted-foreground' : give ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400')}>
                        {give ? <HandCoins size={15}/> : <Undo2 size={15}/>}
                      </span>
                      <div className="min-w-0 flex-1 max-sm:min-w-[calc(100%-3rem)]">
                        <p className={cn('truncate text-[14px] font-medium', a.voided && 'text-muted-foreground line-through')}>{a.description || (give ? 'Udhar' : 'Paid back in cash')}</p>
                        <p className="text-[12px] text-muted-foreground">
                          {dayLabel(a.date_added)}
                          {a.via === 'goods' ? ' · goods from shop' : a.account_name ? ` · ${give ? 'from' : 'into'} ${a.account_name}` : ''}
                          {a.voided ? <span className="text-rose-600"> · deleted {dayLabel(a.voided_at)}{a.voided_by ? ` by ${a.voided_by}` : ''}{a.void_reason ? ` — ${a.void_reason}` : ''}</span>
                            : !give ? ' · paid back'
                                : a.cut ? <span className="text-emerald-700 dark:text-emerald-400"> · cut from {a.cut_month_label || 'a'} salary</span>
                                    : Number(a.deduct_from_salary) === 1 ? ' · will be cut from next salary' : ' · to be paid back in cash'}
                        </p>
                      </div>
                      {give && !a.voided && !a.cut && (<button type="button" onClick={() => toggleCut(a)} className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors max-sm:ml-12', Number(a.deduct_from_salary) === 1 ? 'border-foreground/30 bg-foreground/[0.05]' : 'border-border/80 text-muted-foreground hover:bg-muted/60')}>
                          <Scissors size={12}/> {Number(a.deduct_from_salary) === 1 ? 'Cut from salary: on' : 'Cut from salary: off'}
                        </button>)}
                      <div className="w-28 text-right max-sm:ml-auto">
                        <p className={cn('text-[14px] font-semibold tabular-nums', a.voided ? 'text-muted-foreground line-through' : give ? '' : 'text-emerald-700 dark:text-emerald-400')}>{give ? '+' : '−'} {rs(a.amount)}</p>
                        {!a.voided && <p className="text-[11px] tabular-nums text-muted-foreground">owes {rs(a.balance_after)}</p>}
                      </div>
                      {!a.voided ? (<button type="button" title="Delete this entry" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-rose-600 hover:bg-rose-500/10" onClick={() => setDelUdhar(a)}><Trash2 size={15}/></button>) : <span className="h-9 w-9 shrink-0"/>}
                    </li>);
                })}
              </ul>
              <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-6 py-3.5">
                <span className="text-[13px] text-muted-foreground">Owes now</span>
                <span className={cn('text-[17px] font-semibold tabular-nums', owed > 0 && 'text-amber-700 dark:text-amber-400')}>{rs(owed)}</span>
              </div>
            </>)}
        </section>)}

      {/* History */}
      {tab === 'history' && (<section className={cn(card, 'overflow-hidden')}>
          {history.length === 0 ? (<div className="px-6 py-14 text-center">
              <History size={22} className="mx-auto text-muted-foreground"/>
              <p className="mt-3 text-[14px] font-medium">Nothing recorded yet</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Salary payments, udhar and any deletes will be listed here with who did them.</p>
            </div>) : (<ul className="divide-y divide-border/60">
              {history.map(h => {
                    const Icon = ACTION_ICON[h.action] || History;
                    const isDel = /delete/.test(h.action);
                    return (<li key={h.id} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                    <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', isDel ? 'bg-rose-500/10 text-rose-600' : 'bg-muted text-foreground/70')}><Icon size={14}/></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] leading-snug">{h.summary}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted-foreground">{dayLabel(h.at)} {timeLabel(h.at)} · {h.user_name || 'Owner'}</p>
                      {h.action === 'salary.delete' && h.details?.expense && (<p className="mt-1 text-[11.5px] text-muted-foreground">Was {rs(h.details.expense.amount)} paid on {dayLabel(h.details.expense.date_added)}{h.details.expense.created_by ? ` by ${h.details.expense.created_by}` : ''}.</p>)}
                    </div>
                    {h.amount != null && <span className={cn('shrink-0 text-[13.5px] font-semibold tabular-nums', isDel && 'text-muted-foreground line-through')}>{rs(h.amount)}</span>}
                  </li>);
                })}
            </ul>)}
        </section>)}

      <PaySalaryDialog open={!!pay} employee={emp} accounts={accounts} initialMonth={pay?.month} onClose={() => setPay(null)} onPaid={changed}/>
      <UdharDialog open={!!udhar} employee={emp} accounts={accounts} initialType={udhar || 'advance'} onClose={() => setUdhar(null)} onSaved={changed}/>
      <ReasonDialog open={!!delSalary} title={delSalary ? `Delete ${delSalary.month_label} salary payment?` : ''} confirm="Delete payment" body={delSalary && (<>
            <p>{rs(cashOf(delSalary))} paid in hand on {dayLabel(delSalary.date_added)}.{delSalary.account_name ? ` The money goes back to ${delSalary.account_name}.` : ''}</p>
            {Number(delSalary.salary_udhar_cut) > 0 && <p className="mt-1.5">The {rs(delSalary.salary_udhar_cut)} udhar it cut will be owed again.</p>}
            {Number(delSalary.salary_udhar_cut || 0) === 0 && Number(delSalary.legacy_udhar_cut) > 0 && <p className="mt-1.5">This older payment also cut {rs(delSalary.legacy_udhar_cut)} udhar — that udhar stays marked as cut. Add it again with Give udhar if needed.</p>}
            <p className="mt-1.5">It stays in History so you can see it was deleted.</p>
          </>)} onCancel={() => setDelSalary(null)} onConfirm={async (reason) => {
            const r = await api().deleteSalaryPayment(delSalary.id, reason).catch((e) => ({ success: false, error: e?.message }));
            if (!r?.success) {
                addNotification('Not deleted', r?.error || 'Try again', 'error');
                return;
            }
            addNotification('Payment deleted', r.data?.restored_udhar ? `${rs(r.data.restored_udhar)} udhar is owed again.` : 'Saved in history.', 'info');
            setDelSalary(null);
            changed();
        }}/>
      <ReasonDialog open={!!delUdhar} title={delUdhar ? `Delete this ${delUdhar.type === 'advance' ? 'udhar' : 'cash return'}?` : ''} confirm="Delete entry" body={delUdhar && (<>
            <p>{rs(delUdhar.amount)}{delUdhar.description ? ` — ${delUdhar.description}` : ''} on {dayLabel(delUdhar.date_added)}.</p>
            <p className="mt-1.5">It stays in the udhar record, crossed out, and stops counting in what {emp.name} owes.{delUdhar.account_name ? ` The ${rs(delUdhar.amount)} entry in ${delUdhar.account_name} is removed too.` : ''}</p>
          </>)} onCancel={() => setDelUdhar(null)} onConfirm={async (reason) => {
            const r = await api().voidEmployeeAdvance(delUdhar.id, reason).catch((e) => ({ success: false, error: e?.message }));
            if (!r?.success) {
                addNotification('Not deleted', r?.error || 'Try again', 'error');
                return;
            }
            addNotification('Entry deleted', 'Kept in the record, crossed out.', 'info');
            setDelUdhar(null);
            changed();
        }}/>
    </div>);
}
