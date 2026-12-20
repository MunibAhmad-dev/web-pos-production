/* eslint-disable react-refresh/only-export-components */
import { X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TORN } from '@/components/invoices/parts';
import { TILL } from '@/components/sales/pos/OrderPanel';
import { initials, rs2, toneOf } from '@/components/sales/pos/lines';
import { parseDate } from '@/lib/customerAccount';
import { cn } from '@/lib/utils';

/* Shared look and words of everything on the Vendors page. */

export const card = 'overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]';
export const btn = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[14px] px-4 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';
export const outline = cn(btn, 'border border-border hover:bg-muted');
export const primary = cn(btn, 'bg-gradient-to-br from-sky-500 to-blue-600 font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.9)] hover:brightness-[1.07] focus-visible:ring-offset-2');
export const danger = cn(btn, 'text-rose-700 hover:bg-rose-500/10 dark:text-rose-400');
export const field = 'h-11 w-full min-w-0 rounded-[14px] border border-border bg-background px-4 text-[14.5px] outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 focus:border-primary focus:ring-[3px] focus:ring-primary/15';

export const num = (v) => Number(v) || 0;
export const ts = (raw) => +(parseDate(raw) || 0) || 0;
export const isLinked = (p) => p.purchase_id != null && p.purchase_id !== '' && Number(p.purchase_id) !== 0;
const yearOf = (d) => (d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric');
export const day = (raw) => { const d = raw instanceof Date ? raw : parseDate(raw); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: yearOf(d) }) : 'No date'; };
export const dayTime = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleString('en-PK', { day: 'numeric', month: 'short', year: yearOf(d), hour: 'numeric', minute: '2-digit' }) : 'No date'; };

export const VendorTile = ({ name, className = 'h-10 w-10 rounded-[13px] text-[13px]' }) => <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center font-semibold', toneOf(name), className)}>{initials(name)}</span>;

/** What you owe, or how far ahead you have paid. */
export function Owe({ value, className }) {
  if (Math.abs(value) <= 0.5) return <span className={cn('whitespace-nowrap text-muted-foreground', className, 'font-normal')}>Settled</span>;
  return <span className={cn('whitespace-nowrap tabular-nums', value < 0 && 'text-emerald-700 dark:text-emerald-400', className)}>{rs2(Math.round(Math.abs(value)))}{value < 0 && <span className="ml-1 text-[0.86em] font-normal">ahead</span>}</span>;
}

/** Dark header with the amount, like a bill pulled off the roll. */
export function Paper({ open, onClose, kind, title, sub, amount, badge, badgeTone = 'bg-white/12 text-white/80', struck, children, footer, width = 'sm:max-w-[560px]' }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className={cn('flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0', width)}>
        <div className={cn('shrink-0 px-5 pb-7 pt-4 sm:px-7', TILL)} style={TORN}>
          <div className="flex items-center gap-2"><p className="mr-auto min-w-0 truncate text-[13.5px] text-white/75">{kind}</p>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-white/75 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300"><X size={18} /></button></div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 short:mt-0">
            <div className="min-w-0"><DialogTitle className="text-balance text-[20px] font-semibold leading-tight tracking-tight">{title}</DialogTitle><DialogDescription className="mt-1.5 text-[13px] text-white/75">{sub}</DialogDescription></div>
            <div className="shrink-0 sm:text-right">
              <p className={cn('text-[32px] font-semibold leading-none tracking-[-0.035em] tabular-nums', struck && 'text-white/55 line-through')}><span className="mr-1.5 text-[0.42em] font-normal tracking-normal text-white/65">Rs</span>{rs2(amount).slice(3)}</p>
              {badge && <p className="mt-2.5"><span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', badgeTone)}>{badge}</span></p>}
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 sm:px-7">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-border/70 px-4 py-3 sm:px-5">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}
export const BADGE = { paid: 'bg-emerald-400/15 text-emerald-200', partial: 'bg-amber-300/15 text-amber-200', unpaid: 'bg-rose-400/20 text-rose-200', returned: 'bg-white/12 text-white/80', cancelled: 'bg-white/12 text-white/80' };

/** Paid against still owed. */
export function PaidBar({ paid, left, paidLabel = 'Paid', children }) {
  const share = paid + left > 0 ? Math.min(1, paid / (paid + left)) : 1; const done = left <= 0.5;
  return (
    <div className="mt-5 rounded-[18px] bg-muted/60 px-4 py-3.5">
      <div className="flex items-end justify-between gap-4">
        <div><p className="text-[12.5px] text-muted-foreground">{paidLabel}</p><p className="text-[16px] font-semibold tabular-nums">{rs2(paid)}</p></div>
        <div className="text-right"><p className="text-[12.5px] text-muted-foreground">Left to pay</p><p className={cn('text-[16px] font-semibold tabular-nums', !done && 'text-amber-800 dark:text-amber-400')}>{done ? 'Nothing' : rs2(left)}</p></div>
      </div>
      <div className={cn('mt-3 h-2 overflow-hidden rounded-full', done ? 'bg-emerald-500' : 'bg-amber-400 dark:bg-amber-500')} aria-hidden="true">{!done && <div className="h-full bg-emerald-500" style={{ width: `${share * 100}%` }} />}</div>
      {children}
    </div>
  );
}

export function Fact({ label, children }) {
  return <div className="flex justify-between gap-6 py-2.5 text-[13.5px]"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium">{children}</dd></div>;
}

export function Nothing({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-muted text-muted-foreground"><Icon size={24} aria-hidden="true" /></span>
      <p className="mt-4 text-[15px] font-semibold">{title}</p>{children && <p className="mt-1 max-w-[320px] text-[13px] text-muted-foreground">{children}</p>}{action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Round filter buttons with counts. */
export function Chips({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
      {options.map(([k, l, n]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', value === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          {l}{n != null && <span className="ml-1 tabular-nums opacity-65">{n.toLocaleString('en-PK')}</span>}
        </button>
      ))}
    </div>
  );
}

/** One question before something that can’t be undone. `confirm` = { title, body, cta, keep, blocked, action }. */
export function Ask({ confirm, busy, onClose, onYes }) {
  return (
    <Dialog open={!!confirm} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="gap-0 rounded-[26px] p-6 sm:max-w-[420px]">
        <DialogTitle className="pr-8 text-[18px] font-semibold tracking-tight">{confirm?.title}</DialogTitle>
        <DialogDescription className="mt-2 text-[13.5px] leading-relaxed">{confirm?.body}</DialogDescription>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cn(outline, 'flex-1')}>{confirm?.blocked ? 'OK' : confirm?.keep || 'Keep it'}</button>
          {!confirm?.blocked && <button type="button" onClick={onYes} disabled={busy} className={cn(btn, 'flex-1 bg-rose-600 font-semibold text-white hover:bg-rose-700')}>{busy ? 'Working…' : confirm?.cta}</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
