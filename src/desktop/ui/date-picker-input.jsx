import * as React from 'react';
import { format, parse, isValid, addMonths, addDays } from 'date-fns';
import { CalendarIcon, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Calendar } from './calendar';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

/** Quick picks for medicine / batch expiry dates. */
export const EXPIRY_PRESETS = [
  { label: '6 months', months: 6 }, { label: '1 year', months: 12 }, { label: '18 months', months: 18 },
  { label: '2 years', months: 24 }, { label: '3 years', months: 36 },
];

const toDate = (v) => {
  if (!v) return undefined;
  const d = parse(v, 'yyyy-MM-dd', new Date());
  return isValid(d) ? d : undefined;
};

/**
 * shadcn date picker (Popover + Calendar). The calendar opens in a portal, so it is never cut off
 * by scrolling panels, cards or modals; month + year dropdowns make far-off expiry dates quick.
 * Same value contract as <input type="date">: 'yyyy-MM-dd' or ''.
 */
export function DatePickerInput({
  value,
  onChange,
  placeholder = 'Pick a date',
  disabled = false,
  className,
  clearable = true,
  min,
  max,
  presets,
  align = 'start',
  id,
  ...rest
}) {
  const [open, setOpen] = React.useState(false);
  const selected = React.useMemo(() => toDate(value), [value]);
  const minD = React.useMemo(() => toDate(min), [min]);
  const maxD = React.useMemo(() => toDate(max), [max]);
  const thisYear = new Date().getFullYear();

  const pick = (day) => {
    if (!day) return;
    onChange(format(day, 'yyyy-MM-dd'));
    setOpen(false);
  };
  const disabledDays = [
    ...(minD ? [{ before: minD }] : []),
    ...(maxD ? [{ after: maxD }] : []),
  ];

  return (
    <Popover open={open} onOpenChange={o => !disabled && setOpen(o)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={rest['aria-label']}
          className={cn(
            'group flex h-9 w-full min-w-0 items-center gap-2 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-left text-sm ring-offset-background transition-colors',
            'hover:bg-accent/40 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
            'disabled:cursor-not-allowed disabled:opacity-50',
            open && 'ring-2 ring-ring/30',
            !selected && 'text-muted-foreground',
            className,
          )}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span className="min-w-0 flex-1 truncate tabular-nums">{selected ? format(selected, 'd MMM yyyy') : placeholder}</span>
          {clearable && selected && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear date"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); e.preventDefault(); onChange(''); }}
              className="-mr-1 rounded-[0.25rem] p-0.5 opacity-40 hover:bg-muted hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="pointer-events-auto z-[100000] w-max max-w-[calc(100vw-1rem)] overflow-hidden rounded-[1rem] p-0 shadow-xl" style={{ pointerEvents: 'auto' }}>
        {presets && presets.length > 0 && (
          <div className="flex w-0 min-w-full flex-wrap gap-1 border-b border-border/60 p-2">
            {presets.map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => pick(p.months ? addMonths(new Date(), p.months) : addDays(new Date(), p.days || 0))}
                className="h-7 rounded-full border border-border/70 px-2.5 text-[11.5px] font-medium hover:bg-accent"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        <Calendar
          mode="single"
          selected={selected}
          onSelect={pick}
          defaultMonth={selected ?? minD ?? new Date()}
          captionLayout="dropdown"
          startMonth={new Date(Math.min(thisYear - 12, selected?.getFullYear() ?? thisYear), 0)}
          endMonth={new Date(Math.max(thisYear + 15, selected?.getFullYear() ?? thisYear), 11)}
          disabled={disabledDays.length ? disabledDays : undefined}
          autoFocus
        />
        <div className="flex items-center justify-between border-t border-border/60 px-3 py-2">
          <button type="button" onClick={() => pick(new Date())}
            disabled={(!!minD && new Date() < minD) || (!!maxD && new Date() > maxD)}
            className="h-7 rounded-lg px-2.5 text-[12px] font-semibold text-primary hover:bg-primary/10 disabled:opacity-40">
            Today
          </button>
          {clearable && selected && (
            <button type="button" onClick={() => { onChange(''); setOpen(false); }}
              className="h-7 rounded-lg px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted">
              Clear
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
