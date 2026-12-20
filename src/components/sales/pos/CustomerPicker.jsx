import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, UserRound, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { initials, rs, toneOf } from './lines';

/** Who is buying. Optional for a paid bill, needed for udhaar. */
export default function CustomerPicker({ customers, balances, value, onChange, onNew, needed = false }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const selected = customers.find((c) => String(c.id) === String(value));
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? customers.filter((c) => c.name?.toLowerCase().includes(s) || String(c.phone || '').includes(s)) : customers;
    return list.slice(0, 40);
  }, [customers, q]);
  const owedBy = (c) => balances.get(String(c.id)) || 0;
  const owes = selected ? owedBy(selected) : 0;
  const missing = needed && !selected;
  const choose = (id) => { onChange(id); setOpen(false); setQ(''); };

  return (
    <div className="relative" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <div className={cn('flex items-center rounded-[14px] border transition-colors',
        missing ? 'border-amber-500/50 bg-amber-500/[0.08]' : 'border-border/70 bg-muted/40 hover:border-foreground/20')}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold',
            selected ? toneOf(selected.name) : 'bg-card text-muted-foreground')}>
            {selected ? initials(selected.name) : <UserRound size={15} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold leading-tight">{selected ? selected.name : 'Walk-in customer'}</span>
            <span className={cn('mt-0.5 block truncate text-[12px] leading-tight', missing || owes > 0.5 ? 'text-amber-800 dark:text-amber-400' : 'text-muted-foreground')}>
              {selected ? (owes > 0.5 ? `Already owes ${rs(owes)}` : owes < -0.5 ? `Has ${rs(-owes)} credit` : selected.phone || 'Nothing owed')
                : missing ? 'Choose who takes it on udhaar' : 'Choose a customer'}
            </span>
          </span>
          {!selected && <ChevronDown size={15} className="mr-1 shrink-0 text-muted-foreground" />}
        </button>
        {selected && (
          <button type="button" aria-label="Remove customer" onClick={() => onChange('')}
            className="mr-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"><X size={14} /></button>
        )}
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-[16px] border border-border bg-popover shadow-[0_24px_50px_-20px_rgba(15,23,42,0.4)]">
          <div className="relative border-b border-border p-2">
            <Search size={14} className="absolute left-4.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or phone" aria-label="Search customers"
              onKeyDown={(e) => { if (e.key === 'Enter' && q.trim() && rows[0]) choose(String(rows[0].id)); }}
              className="h-9 w-full rounded-[10px] bg-muted/60 pl-8 pr-2 text-[13.5px] outline-none focus:ring-2 focus:ring-ring/40" />
          </div>
          <ul className="max-h-64 overflow-y-auto p-1 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
            {!q.trim() && (
              <li>
                <button type="button" onClick={() => choose('')} className="flex h-10 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] hover:bg-muted">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground"><UserRound size={14} /></span> Walk-in customer
                  {!selected && <Check size={14} className="ml-auto text-primary" />}
                </button>
              </li>
            )}
            {rows.map((c) => {
              const b = owedBy(c);
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => choose(String(c.id))} className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left hover:bg-muted">
                    <span className={cn('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10.5px] font-semibold', toneOf(c.name))}>{initials(c.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px]">{c.name}</span>
                      {c.phone && <span className="block text-[12px] tabular-nums text-muted-foreground">{c.phone}</span>}
                    </span>
                    {b > 0.5 && <span className="text-[12px] font-medium tabular-nums text-amber-800 dark:text-amber-400">{rs(b)}</span>}
                    {String(c.id) === String(value) && <Check size={14} className="text-primary" />}
                  </button>
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-3 py-5 text-center text-[13px] text-muted-foreground">No customer with that name or phone.</li>}
          </ul>
          <button type="button" onClick={() => { setOpen(false); onNew(); }}
            className="flex w-full items-center gap-2 border-t border-border px-4 py-3 text-[13.5px] font-semibold text-primary hover:bg-muted">
            <Plus size={15} /> New customer
          </button>
        </div>
      )}
    </div>
  );
}
