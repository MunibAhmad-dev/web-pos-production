import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Phone, Pencil, MoreVertical, ArrowRight, ChevronDown, Trash2, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';

// Same look as the desktop app's Customers / Vendors list (pages/Customers.tsx, pages/Vendors.tsx).
export const CUSTOMER_GRADIENTS = [
  { a: '#3b82f6', b: '#8b5cf6' }, { a: '#06b6d4', b: '#3b82f6' }, { a: '#10b981', b: '#06b6d4' },
  { a: '#f59e0b', b: '#ef4444' }, { a: '#ec4899', b: '#8b5cf6' }, { a: '#6366f1', b: '#a78bfa' },
];
export const VENDOR_GRADIENTS = [
  { a: '#6366f1', b: '#8b5cf6' }, { a: '#3b82f6', b: '#06b6d4' }, { a: '#10b981', b: '#059669' },
  { a: '#f59e0b', b: '#ef4444' }, { a: '#ec4899', b: '#f43f5e' }, { a: '#8b5cf6', b: '#a78bfa' },
];
const gradientFor = (name, palette) => palette[String(name || '?').charCodeAt(0) % palette.length];
const fadeUp = { hidden: { opacity: 0, y: 8 }, visible: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.28, delay: Math.min(i, 12) * 0.025 } }) };

export function PartyAvatar({ name, palette = CUSTOMER_GRADIENTS, className = 'w-11 h-11 text-lg rounded-2xl shadow-md' }) {
  const g = gradientFor(name, palette);
  return (
    <div className={cn('flex shrink-0 items-center justify-center font-black text-white', className)}
      style={{ background: `linear-gradient(135deg, ${g.a}, ${g.b})` }}>
      {String(name || '?').charAt(0).toUpperCase()}
    </div>
  );
}

function RowMenu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="More" onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-muted"><MoreVertical size={14} /></button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-48 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-lg">
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { setOpen(false); it.onSelect(); }}
              className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-muted', it.danger && 'text-destructive')}>
              {it.icon && <it.icon size={13} />} {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * kind: 'customer' (rose "PKR … pending") | 'vendor' (amber "PKR … we owe").
 * rows: [{ id, name, phone, balance }] already in the desktop's order.
 */
export default function DesktopPartyList({
  kind = 'customer', icon: Icon, title, subtitle, actions, rows, onOpen, onEdit, onDelete,
  searchPlaceholder = 'Search by name or phone...', emptyTitle, emptyHint, activeId,
}) {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(10);
  const palette = kind === 'vendor' ? VENDOR_GRADIENTS : CUSTOMER_GRADIENTS;
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => String(r.name || '').toLowerCase().includes(s) || String(r.phone || '').includes(s)) : rows;
  }, [rows, q]);
  useEffect(() => { setShown(10); }, [q]);
  const visible = filtered.slice(0, shown);
  const hasMore = shown < filtered.length;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
      <div className="border-b border-border/40 bg-card px-6 pb-5 pt-6">
        <motion.div custom={0} variants={fadeUp} initial="hidden" animate="visible" className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-3">
              <div className={cn('rounded-xl border p-2.5', kind === 'vendor' ? 'border-sky-500/15 bg-sky-500/10' : 'border-blue-500/15 bg-blue-500/10')}>
                <Icon size={18} className={kind === 'vendor' ? 'text-sky-600' : 'text-blue-500'} />
              </div>
              <h1 className="text-2xl font-black tracking-tight">{title}</h1>
            </div>
            <p className={cn('ml-[52px]', kind === 'vendor' ? 'text-[13px] text-muted-foreground' : 'text-[11px] font-semibold uppercase tracking-widest text-muted-foreground')}>{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </motion.div>
        <motion.div custom={1} variants={fadeUp} initial="hidden" animate="visible" className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
          <input placeholder={searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)}
            className="h-11 w-full rounded-xl border border-border/60 bg-background pl-10 pr-3 text-sm shadow-sm outline-none focus:border-foreground/30" />
        </motion.div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center gap-4 text-muted-foreground">
            <Icon size={52} className="opacity-15" />
            <div className="text-center">
              <p className="text-sm font-semibold">{emptyTitle}</p>
              <p className="mt-1 text-xs opacity-70">{emptyHint}</p>
            </div>
          </div>
        ) : (
          <div>
            {visible.map((r, i) => {
              const owed = Number(r.balance || 0) > 0.5;
              const isActive = activeId != null && String(activeId) === String(r.id);
              return (
                <motion.div key={r.id} custom={i} variants={fadeUp} initial="hidden" animate="visible" onClick={() => onOpen?.(r)}
                  className={cn('group flex cursor-pointer items-center border-b border-border/30 px-5 py-4 transition-all duration-200 last:border-none hover:bg-muted/25',
                    isActive ? 'border-l-[3px] border-l-primary bg-primary/5 pl-[17px]' : 'border-l-[3px] border-l-transparent')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    {kind === 'vendor'
                      ? <PartyAvatar name={r.name} palette={palette} className="w-10 h-10 text-base rounded-xl shadow-sm" />
                      : <PartyAvatar name={r.name} palette={palette} />}
                    <div className="min-w-0">
                      <h4 className={cn('truncate', kind === 'vendor' ? 'text-sm font-semibold' : 'text-[15px] font-bold')}>{r.name}</h4>
                      {r.phone && (
                        <span className={cn('mt-0.5 flex items-center gap-1.5 text-muted-foreground', kind === 'vendor' ? 'text-[11px] text-muted-foreground/70' : 'text-xs')}>
                          <Phone size={kind === 'vendor' ? 9 : 11} /> {r.phone}
                        </span>
                      )}
                    </div>
                  </div>
                  {owed && (
                    <div className="mx-3 shrink-0">
                      {kind === 'vendor' ? (
                        <span className="whitespace-nowrap rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          PKR {Math.round(r.balance).toLocaleString('en-PK')} we owe
                        </span>
                      ) : (
                        <span className="whitespace-nowrap rounded-full border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          PKR {Math.round(r.balance).toLocaleString('en-PK')} pending
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex shrink-0 items-center gap-1">
                    {kind === 'customer' && onEdit && (
                      <button type="button" title="Edit customer" onClick={(e) => { e.stopPropagation(); onEdit(r); }}
                        className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-primary/10 hover:text-primary"><Pencil size={14} /></button>
                    )}
                    {kind === 'customer' && (
                      <RowMenu items={[
                        { label: 'Open', icon: Eye, onSelect: () => onOpen?.(r) },
                        ...(onEdit ? [{ label: 'Edit Customer', icon: Pencil, onSelect: () => onEdit(r) }] : []),
                        ...(onDelete ? [{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => onDelete(r) }] : []),
                      ]} />
                    )}
                    <ArrowRight size={16} className={cn('ml-1 transition-colors', isActive ? 'text-primary' : 'text-muted-foreground/30')} />
                  </div>
                </motion.div>
              );
            })}
            {hasMore ? (
              <div className="flex flex-col items-center gap-1 py-4">
                <button type="button" onClick={() => setShown((n) => n + 10)}
                  className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-background px-3 text-xs font-semibold shadow-sm transition-all hover:shadow-md">
                  <ChevronDown size={14} /> Load 10 More
                </button>
                <p className="text-[10px] text-muted-foreground">Showing {visible.length.toLocaleString()} of {filtered.length.toLocaleString()}</p>
              </div>
            ) : (
              <p className="py-3 text-center text-xs text-muted-foreground">Showing all {filtered.length.toLocaleString()} items</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
