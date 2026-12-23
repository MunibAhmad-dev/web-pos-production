import { api as desktopApi } from '../api';
/**
 * Payment reminders — the date a customer promised to pay, and everything around it:
 * the picker at checkout, the reminder card (pay / change date / tomorrow / edit / delete)
 * and the reminders sheet used from the Customers page.
 *
 * Dates are calendar days in local time ("YYYY-MM-DD"). Never toISOString(): in Pakistan that is
 * still yesterday until 5 am, which saved every picked date one day early.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell, BellRing, CalendarDays, CalendarClock, Check, ChevronRight, Clock, Pencil, Phone, Plus,
  RotateCcw, Trash2, X, Loader2, Sun,
} from 'lucide-react';
import { Calendar } from '../ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { cn, formatInvoiceId } from '../lib/utils';

/* ── dates ─────────────────────────────────────────────────────────────────── */
export const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const addDays = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return localISO(d); };
/** Whole days from today to `iso` (negative = late). */
export const daysUntil = (iso) => { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((parseDay(iso).getTime() - t.getTime()) / 864e5); };
export const fmtDay = (iso, long = false) => parseDay(iso).toLocaleDateString('en-PK', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
export function relDay(iso) {
  const n = daysUntil(iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1) return n < 14 ? `In ${n} days` : n < 60 ? `In ${Math.round(n / 7)} weeks` : `In ${Math.round(n / 30)} months`;
  return `${-n} days late`;
}
const pkr = (n) => 'PKR ' + Math.round(Number(n) || 0).toLocaleString('en-PK');

const QUICK = [['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['15 days', 15], ['1 month', 30]];
const TINTS = ['bg-sky-500/15 text-sky-700 dark:text-sky-300', 'bg-violet-500/15 text-violet-700 dark:text-violet-300', 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', 'bg-amber-500/15 text-amber-800 dark:text-amber-300', 'bg-rose-500/15 text-rose-700 dark:text-rose-300', 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'];
const tintOf = (s = '') => TINTS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
const initials = (s = '') => s.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';

/** Urgency → dot, text and soft background. */
function tone(iso) {
  const n = daysUntil(iso);
  if (n < 0) return { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', soft: 'bg-rose-500/10', ring: 'ring-rose-500/25' };
  if (n === 0) return { dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400', soft: 'bg-amber-500/12', ring: 'ring-amber-500/30' };
  return { dot: 'bg-sky-500', text: 'text-sky-700 dark:text-sky-400', soft: 'bg-sky-500/10', ring: 'ring-sky-500/20' };
}

/* ── date chips + calendar ─────────────────────────────────────────────────── */
function DateChoices({ value, onChange, minDays = 0, size = 'md' }) {
  const [open, setOpen] = useState(false);
  const quickHit = QUICK.some(([, n]) => addDays(n) === value);
  const chip = (on) => cn('rounded-full border font-medium whitespace-nowrap transition-all active:scale-[0.97]',
    size === 'sm' ? 'h-8 px-3 text-[12px]' : 'h-9 px-3.5 text-[13px]',
    on ? 'bg-foreground text-background border-foreground shadow-xs' : 'bg-background border-border/80 text-foreground/80 hover:border-foreground/30 hover:text-foreground');
  return (
    <div className="flex flex-wrap gap-1.5">
      {QUICK.map(([l, n]) => (
        <button key={l} type="button" className={chip(value === addDays(n))} onClick={() => onChange(addDays(n))}>{l}</button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={cn(chip(!!value && !quickHit), 'inline-flex items-center gap-1.5')}>
            <CalendarDays size={size === 'sm' ? 13 : 14} />{value && !quickHit ? fmtDay(value) : 'Pick a date'}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-2 z-[100000] rounded-[1rem]" align="start" side="top">
          <Calendar
            mode="single"
            selected={value ? parseDay(value) : undefined}
            defaultMonth={value ? parseDay(value) : undefined}
            onSelect={(d) => { if (d) { onChange(localISO(d)); setOpen(false); } }}
            disabled={(d) => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + minDays); return d < t; }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/* ── checkout: "When will they pay?" ───────────────────────────────────────── */
export function PromiseDatePicker({ value, onChange, amount, customerName }) {
  const set = !!value;
  return (
    <div className={cn('rounded-[1rem] border p-4 transition-colors', set ? 'border-amber-500/40 bg-amber-500/[0.06]' : 'border-border/70 bg-muted/20')}>
      <div className="flex items-start gap-3">
        <span className={cn('h-10 w-10 shrink-0 rounded-[0.75rem] flex items-center justify-center transition-colors', set ? 'bg-amber-500 text-white shadow-xs shadow-amber-500/30' : 'bg-background border border-border/70 text-muted-foreground')}>
          {set ? <BellRing size={18} /> : <CalendarClock size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-foreground leading-tight">When will they pay?</p>
              <p className="text-[12px] text-muted-foreground mt-0.5 truncate">
                {pkr(amount)} on credit{customerName ? ` · ${customerName}` : ''} · optional
              </p>
            </div>
            {set && (
              <button type="button" onClick={() => onChange('')} aria-label="Remove the reminder"
                className="h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground hover:bg-background inline-flex items-center justify-center">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="mt-3"><DateChoices value={value} onChange={onChange} minDays={1} size="sm" /></div>
          {set && (
            <div className="mt-3 flex items-center gap-2.5 rounded-[0.75rem] bg-background/80 border border-amber-500/25 px-3 py-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-foreground tabular-nums">{fmtDay(value, true)}</p>
                <p className="text-[12px] text-muted-foreground">{relDay(value)} · you'll get a reminder when the app opens that day</p>
              </div>
              <Bell size={16} className="shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── one reminder ──────────────────────────────────────────────────────────── */

function ReminderCard({ r, showCustomer, busy, onPaid, onTomorrow, onDate, onEdit, onDelete, onReopen }) {
  const [mode, setMode] = useState('none');
  const [date, setDate] = useState(r.due_date);
  const [amount, setAmount] = useState(String(Math.round(r.amount)));
  const [note, setNote] = useState(r.note || '');
  useEffect(() => { setMode('none'); setDate(r.due_date); setAmount(String(Math.round(r.amount))); setNote(r.note || ''); }, [r.id, r.due_date, r.amount, r.note]);
  const done = r.status !== 'pending';
  const t = tone(r.due_date);
  const owes = Number(r.customer_balance ?? NaN);
  const btn = 'h-9 px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 transition-all active:scale-[0.97] disabled:opacity-40';
  return (
    <div className={cn('rounded-2xl border bg-card p-4 transition-shadow', done ? 'border-border/50 opacity-70' : 'border-border/70 hover:shadow-sm')}>
      <div className="flex items-start gap-3">
        {showCustomer && (
          <span className={cn('h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-[13px] font-semibold', tintOf(r.customer_name))}>{initials(r.customer_name)}</span>
        )}
        <div className="min-w-0 flex-1">
          {showCustomer && (
            <p className="flex items-baseline gap-2 min-w-0">
              <span className="text-[15px] font-semibold text-foreground truncate">{r.customer_name}</span>
              {r.customer_phone ? <span className="shrink-0 text-[12px] text-muted-foreground inline-flex items-center gap-1 tabular-nums"><Phone size={11} />{r.customer_phone}</span> : null}
            </p>
          )}
          <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]', showCustomer ? 'mt-0.5' : '')}>
            {done ? (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400"><Check size={12} /> {r.status === 'settled' ? 'Paid' : r.status}</span>
            ) : (
              <span className={cn('inline-flex items-center gap-1.5 font-semibold', t.text)}><span className={cn('h-1.5 w-1.5 rounded-full', t.dot)} />{relDay(r.due_date)}</span>
            )}
            <span className="text-muted-foreground">{fmtDay(r.due_date)}</span>
            {r.sale_id ? <span className="text-muted-foreground/80">· {formatInvoiceId(r.sale_id, r.created_at)}</span> : null}
          </div>
          {r.note && !/^Sale #\d+$/.test(r.note) && <p className="mt-1 text-[12px] text-muted-foreground truncate">{r.note}</p>}
        </div>
        <div className="text-right shrink-0">
          <p className={cn('text-[17px] font-semibold tabular-nums tracking-tight', done ? 'text-muted-foreground line-through decoration-1' : 'text-foreground')}>{pkr(r.amount)}</p>
          {!done && Number.isFinite(owes) && Math.abs(owes - r.amount) > 0.5 && (
            <p className="text-[11px] text-muted-foreground tabular-nums">owes {pkr(Math.max(0, owes))} now</p>
          )}
        </div>
      </div>

      {mode === 'date' && (
        <div className="mt-3.5 rounded-xl bg-muted/40 p-3 animate-in fade-in slide-in-from-top-1 duration-150">
          <p className="text-[12px] font-medium text-muted-foreground mb-2">New date</p>
          <DateChoices value={date} onChange={setDate} minDays={0} size="sm" />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className={cn(btn, 'text-muted-foreground hover:bg-background')} onClick={() => setMode('none')}>Cancel</button>
            <button type="button" disabled={busy || !date || date === r.due_date} className={cn(btn, 'bg-foreground text-background')} onClick={() => onDate(date)}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {date ? `Move to ${fmtDay(date)}` : 'Pick a new date'}
            </button>
          </div>
        </div>
      )}
      {mode === 'edit' && (
        <div className="mt-3.5 rounded-xl bg-muted/40 p-3 grid gap-2.5 sm:grid-cols-[150px_1fr] animate-in fade-in slide-in-from-top-1 duration-150">
          <label className="block"><span className="block text-[12px] font-medium text-muted-foreground mb-1">Amount</span>
            <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm tabular-nums outline-none focus:border-foreground/40" /></label>
          <label className="block"><span className="block text-[12px] font-medium text-muted-foreground mb-1">Note</span>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. said he'll pay after the weekly market" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-foreground/40" /></label>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" className={cn(btn, 'text-muted-foreground hover:bg-background')} onClick={() => setMode('none')}>Cancel</button>
            <button type="button" disabled={busy || !(Number(amount) > 0)} className={cn(btn, 'bg-foreground text-background')} onClick={() => onEdit(Number(amount), note.trim())}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save
            </button>
          </div>
        </div>
      )}
      {mode === 'delete' && (
        <div className="mt-3.5 rounded-xl bg-rose-500/[0.07] border border-rose-500/20 p-3 flex flex-wrap items-center justify-between gap-2 animate-in fade-in duration-150">
          <p className="text-[13px] text-foreground">Delete this reminder? The customer's balance doesn't change.</p>
          <div className="flex gap-2">
            <button type="button" className={cn(btn, 'text-muted-foreground hover:bg-background')} onClick={() => setMode('none')}>Keep</button>
            <button type="button" disabled={busy} className={cn(btn, 'bg-rose-600 text-white hover:bg-rose-700')} onClick={onDelete}><Trash2 size={14} /> Delete</button>
          </div>
        </div>
      )}

      {mode === 'none' && (
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          {done ? (
            onReopen && <button type="button" disabled={busy} onClick={onReopen} className={cn(btn, 'bg-muted/70 text-foreground hover:bg-muted')}><RotateCcw size={14} /> Reopen</button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={onPaid} className={cn(btn, 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20')}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Paid
              </button>
              <button type="button" disabled={busy} onClick={() => { setDate(''); setMode('date'); }} className={cn(btn, 'bg-muted/70 text-foreground hover:bg-muted')}><CalendarClock size={14} /> Change date</button>
              {onTomorrow && daysUntil(r.due_date) <= 0 && (
                <button type="button" disabled={busy} onClick={onTomorrow} className={cn(btn, 'bg-muted/70 text-foreground hover:bg-muted')}><Sun size={14} /> Remind tomorrow</button>
              )}
            </>
          )}
          <span className="flex-1" />
          {!done && <button type="button" disabled={busy} onClick={() => setMode('edit')} aria-label="Edit amount or note" title="Edit amount or note" className={cn(btn, 'w-9 px-0 justify-center text-muted-foreground hover:text-foreground hover:bg-muted')}><Pencil size={14} /></button>}
          <button type="button" disabled={busy} onClick={() => setMode('delete')} aria-label="Delete reminder" title="Delete reminder" className={cn(btn, 'w-9 px-0 justify-center text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10')}><Trash2 size={14} /></button>
        </div>
      )}
    </div>
  );
}

/* ── sheet shell ───────────────────────────────────────────────────────────── */
function Sheet({ onClose, children, labelledBy }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[3px] animate-in fade-in duration-200" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={labelledBy}
        className="relative w-full max-w-[600px] max-h-[88vh] flex flex-col bg-background rounded-[28px] shadow-2xl border border-border/60 overflow-hidden animate-in fade-in zoom-in-[0.97] slide-in-from-bottom-2 duration-200">
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Mutations shared by both sheets — each returns the API result so the caller can refresh. */
const api = () => desktopApi;
async function run(fn) { const r = await fn(); if (r && r.success === false) throw new Error(r.error || 'Could not save'); return r; }

/* ── the "payments due" popup (shown when the app opens) ───────────────────── */
export function DueRemindersSheet({ reminders: initial, onClose, onRemove }) {
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { if (list.length === 0) onClose(); }, [list.length, onClose]);
  const drop = (id) => { setList(l => l.filter(x => x.id !== id)); onRemove(id); };
  const act = async (id, fn, after) => {
    setBusy(id); setError('');
    try { await run(fn); after(); } catch (e) { setError(e?.message || 'Could not save'); } finally { setBusy(null); }
  };
  const total = list.reduce((s, r) => s + Number(r.amount || 0), 0);
  const late = list.filter(r => daysUntil(r.due_date) < 0).length;
  if (!list.length) return null;
  return (
    <Sheet onClose={onClose} labelledBy="due-title">
      <div className="px-6 pt-6 pb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="relative h-12 w-12 shrink-0 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg shadow-orange-500/25">
              <BellRing size={22} />
              <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-rose-600 text-[11px] font-bold flex items-center justify-center ring-2 ring-background">{list.length}</span>
            </span>
            <div className="min-w-0">
              <h2 id="due-title" className="text-[20px] font-semibold tracking-tight text-foreground leading-tight">Payments due</h2>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                {list.length} customer{list.length === 1 ? '' : 's'} promised to pay{late ? ` · ${late} late` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 rounded-full bg-muted/70 text-muted-foreground hover:text-foreground inline-flex items-center justify-center"><X size={16} /></button>
        </div>
        <div className="mt-5 rounded-2xl bg-muted/40 px-4 py-3 flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-muted-foreground">To collect</span>
          <span className="text-[24px] font-semibold tracking-tight tabular-nums text-foreground">{pkr(total)}</span>
        </div>
        {error && <p className="mt-3 text-[13px] text-rose-600">{error}</p>}
      </div>
      <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-2.5">
        {list.map(r => (
          <ReminderCard key={r.id} r={r} showCustomer busy={busy === r.id}
            onPaid={() => act(r.id, () => api().settleReminder(r.id), () => drop(r.id))}
            onTomorrow={() => act(r.id, () => api().snoozeReminder(r.id), () => drop(r.id))}
            onDate={(iso) => act(r.id, () => api().updateReminder({ id: r.id, due_date: iso }), () => { if (daysUntil(iso) > 0) drop(r.id); else setList(l => l.map(x => x.id === r.id ? { ...x, due_date: iso } : x)); })}
            onEdit={(amount, note) => act(r.id, () => api().updateReminder({ id: r.id, amount, note }), () => setList(l => l.map(x => x.id === r.id ? { ...x, amount, note } : x)))}
            onDelete={() => act(r.id, () => api().deleteReminder(r.id), () => drop(r.id))}
          />
        ))}
      </div>
      <div className="px-6 py-4 border-t border-border/60 flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted-foreground inline-flex items-center gap-1.5"><Clock size={12} /> “Remind tomorrow” brings it back tomorrow</p>
        <button type="button" onClick={onClose} className="h-10 px-5 rounded-full bg-foreground text-background text-[13px] font-semibold hover:opacity-90">Later</button>
      </div>
    </Sheet>
  );
}

/* ── reminders sheet (Customers page) — one customer, or everyone ──────────── */
export function RemindersSheet({ customer, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newNote, setNewNote] = useState('');
  const [showDone, setShowDone] = useState(false);
  const load = async () => {
    const r = await api().getReminders?.(customer ? { customer_id: customer.id } : {});
    if (r?.success) setData({ open: r.data.open || [], done: r.data.done || [] });
    else setError(r?.error || 'Could not load reminders');
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [customer?.id]);
  useEffect(() => { if (adding) { setNewDate(addDays(7)); setNewAmount(String(Math.max(0, Math.round(Number(customer?.balance) || 0)) || '')); setNewNote(''); } }, [adding, customer?.balance]);
  const act = async (id, fn) => {
    setBusy(id); setError('');
    try { await run(fn); await load(); onChanged?.(); } catch (e) { setError(e?.message || 'Could not save'); } finally { setBusy(null); }
  };
  const create = async () => {
    if (!customer) return;
    setBusy(-1); setError('');
    try {
      await run(() => api().createPaymentReminder({ customer_id: customer.id, amount: Number(newAmount), due_date: newDate, note: newNote.trim() || null }));
      setAdding(false); await load(); onChanged?.();
    } catch (e) { setError(e?.message || 'Could not save'); } finally { setBusy(null); }
  };
  const groups = useMemo(() => {
    const open = data?.open || [];
    return [
      ['Late', open.filter(r => daysUntil(r.due_date) < 0)],
      ['Today', open.filter(r => daysUntil(r.due_date) === 0)],
      ['Coming up', open.filter(r => daysUntil(r.due_date) > 0)],
    ].filter(([, l]) => l.length);
  }, [data]);
  const openTotal = (data?.open || []).reduce((s, r) => s + Number(r.amount || 0), 0);
  const cardProps = (r) => ({
    r, showCustomer: !customer, busy: busy === r.id,
    onPaid: () => act(r.id, () => api().settleReminder(r.id)),
    onDate: (iso) => act(r.id, () => api().updateReminder({ id: r.id, due_date: iso })),
    onEdit: (amount, note) => act(r.id, () => api().updateReminder({ id: r.id, amount, note })),
    onDelete: () => act(r.id, () => api().deleteReminder(r.id)),
    onReopen: () => act(r.id, () => api().updateReminder({ id: r.id, status: 'pending' })),
  });
  return (
    <Sheet onClose={onClose} labelledBy="rem-title">
      <div className="px-6 pt-6 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="h-12 w-12 shrink-0 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg shadow-orange-500/25"><Bell size={21} /></span>
            <div className="min-w-0">
              <h2 id="rem-title" className="text-[20px] font-semibold tracking-tight text-foreground leading-tight truncate">{customer ? 'Reminders' : 'All reminders'}</h2>
              <p className="text-[13px] text-muted-foreground mt-0.5 truncate">{customer ? customer.name : 'Dates customers promised to pay'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 rounded-full bg-muted/70 text-muted-foreground hover:text-foreground inline-flex items-center justify-center"><X size={16} /></button>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-muted/40 px-4 py-3">
            <p className="text-[12px] text-muted-foreground">Open reminders</p>
            <p className="mt-0.5 text-[22px] font-semibold tabular-nums tracking-tight">{data ? data.open.length : '—'}</p>
          </div>
          <div className="rounded-2xl bg-muted/40 px-4 py-3">
            <p className="text-[12px] text-muted-foreground">{customer ? 'Promised' : 'To collect'}</p>
            <p className="mt-0.5 text-[22px] font-semibold tabular-nums tracking-tight truncate">{pkr(openTotal)}</p>
          </div>
        </div>
        {customer && !adding && (
          <button type="button" onClick={() => setAdding(true)} className="mt-3 w-full h-11 rounded-2xl border border-dashed border-border text-[13px] font-medium text-foreground/80 hover:text-foreground hover:border-foreground/30 inline-flex items-center justify-center gap-2 transition-colors">
            <Plus size={15} /> Add a reminder
          </button>
        )}
        {customer && adding && (
          <div className="mt-3 rounded-2xl border border-border/70 p-4 space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
            <p className="text-[14px] font-semibold">New reminder</p>
            <DateChoices value={newDate} onChange={setNewDate} minDays={0} size="sm" />
            <div className="grid gap-2.5 sm:grid-cols-[150px_1fr]">
              <label className="block"><span className="block text-[12px] font-medium text-muted-foreground mb-1">Amount</span>
                <input inputMode="decimal" value={newAmount} onChange={e => setNewAmount(e.target.value.replace(/[^\d.]/g, ''))} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm tabular-nums outline-none focus:border-foreground/40" /></label>
              <label className="block"><span className="block text-[12px] font-medium text-muted-foreground mb-1">Note</span>
                <input value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Optional" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-foreground/40" /></label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className="h-9 px-4 rounded-full text-[13px] font-medium text-muted-foreground hover:bg-muted">Cancel</button>
              <button type="button" disabled={busy === -1 || !newDate || !(Number(newAmount) > 0)} onClick={create}
                className="h-9 px-4 rounded-full bg-foreground text-background text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40">
                {busy === -1 ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />} Remind on {newDate ? fmtDay(newDate) : '…'}
              </button>
            </div>
          </div>
        )}
        {error && <p className="mt-3 text-[13px] text-rose-600">{error}</p>}
      </div>
      <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-5">
        {!data ? (
          <div className="py-16 flex justify-center text-muted-foreground"><Loader2 className="animate-spin" size={22} /></div>
        ) : groups.length === 0 && !adding ? (
          <div className="py-12 text-center">
            <span className="mx-auto h-14 w-14 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground"><BellRing size={22} /></span>
            <p className="mt-3 text-[15px] font-semibold text-foreground">No open reminders</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{customer ? 'Set a date at checkout, or add one here when they promise to pay.' : 'Set a date at checkout when a customer takes goods on credit.'}</p>
          </div>
        ) : groups.map(([label, list]) => (
          <section key={label}>
            <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{label} <span className="text-muted-foreground/60 normal-case tracking-normal font-medium">· {list.length}</span></h3>
            <div className="space-y-2.5">{list.map(r => <ReminderCard key={r.id} {...cardProps(r)} />)}</div>
          </section>
        ))}
        {data && data.done.length > 0 && (
          <section>
            <button type="button" onClick={() => setShowDone(v => !v)} className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
              <ChevronRight size={13} className={cn('transition-transform', showDone && 'rotate-90')} /> Done · {data.done.length}
            </button>
            {showDone && <div className="mt-2 space-y-2.5">{data.done.map(r => <ReminderCard key={r.id} {...cardProps(r)} />)}</div>}
          </section>
        )}
      </div>
    </Sheet>
  );
}
