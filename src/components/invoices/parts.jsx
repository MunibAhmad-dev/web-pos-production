/* eslint-disable react-refresh/only-export-components */
import { cn } from '@/lib/utils';
import { parseDate } from '@/lib/customerAccount';

/* Words, colours and dates shared by the Invoices page. */

/* The torn lower edge of a bill’s dark header. */
export const TORN = { maskImage: 'radial-gradient(circle at 50% 100%, transparent 5px, #000 5.5px)', maskSize: '18px 100%', maskPosition: 'center bottom', maskRepeat: 'repeat-x' };
export const money = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
/** What the bill is worth after returns. */
export const netOf = (r) => Math.max(0, r.total - r.returned);

const LOOK = {
  paid: ['Paid', 'text-emerald-700 dark:text-emerald-400', 'bg-emerald-500'],
  partial: ['Part paid', 'text-amber-800 dark:text-amber-400', 'bg-amber-500'],
  unpaid: ['Unpaid', 'text-rose-700 dark:text-rose-400', 'bg-rose-500'],
  returned: ['Returned', 'text-muted-foreground', 'bg-muted-foreground/50'],
  cancelled: ['Cancelled', 'text-muted-foreground', 'bg-muted-foreground/50'],
};
export const stateWord = (state) => (LOOK[state] || LOOK.unpaid)[0];

export function State({ state, className }) {
  const [label, tone, dot] = LOOK[state] || LOOK.unpaid;
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium', tone, className)}>
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot)} aria-hidden="true" />{label}
    </span>
  );
}

const valid = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d : null; };
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const dayKey = (raw) => { const d = valid(raw); return d ? startOfDay(d).getTime() : 0; };
/** "Today", "Yesterday", "Thu, 18 Dec" */
export function dayLabel(raw) {
  const d = valid(raw);
  if (!d) return 'No date';
  const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export const PERIODS = [['all', 'All time'], ['today', 'Today'], ['week', '7 days'], ['30', '30 days'], ['month', 'This month'], ['custom', 'Choose dates']];
export function periodRange(period, from, to) {
  const n = new Date(); const back = (days) => new Date(n.getFullYear(), n.getMonth(), n.getDate() - days);
  if (period === 'today') return [back(0), null];
  if (period === 'week') return [back(6), null];
  if (period === '30') return [back(29), null];
  if (period === 'month') return [new Date(n.getFullYear(), n.getMonth(), 1), null];
  if (period === 'custom') return [from ? new Date(`${from}T00:00:00`) : null, to ? new Date(`${to}T23:59:59`) : null];
  return [null, null];
}

export const STATUS_FILTERS = [['all', 'All bills'], ['owed', 'Still owed'], ['paid', 'Paid'], ['cancelled', 'Cancelled & returned'], ['edited', 'Edited']];
export const matchesStatus = (r, status) => {
  if (status === 'owed') return r.remaining > 0.5 && r.state !== 'cancelled';
  if (status === 'paid') return r.state === 'paid';
  if (status === 'cancelled') return r.state === 'cancelled' || r.state === 'returned';
  if (status === 'edited') return !!r.raw?.edited_at;
  return true;
};

/** "Lux Soap ×2, Cardamom 1.5 kg" */
export const itemsText = (lines) => lines.map((l) => `${l.product_name} ${/\D$/.test(l.view.qty) ? l.view.qty : `×${l.view.qty}`}`).join(', ');

/** A row of choices where the picked one is raised. Scrolls sideways when there is no room. */
export function Segments({ options, value, onChange, label, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex max-w-full overflow-x-auto rounded-full bg-foreground/[0.06] p-1 [scrollbar-width:none]', className)}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={cn('h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
            value === k ? 'bg-card text-foreground dark:bg-foreground/[0.16] shadow-[0_1px_3px_rgba(0,0,0,0.14)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
      ))}
    </div>
  );
}
