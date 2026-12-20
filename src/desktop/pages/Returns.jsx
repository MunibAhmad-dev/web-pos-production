import { api } from '../api';
import { useReloadOn } from '../records';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { parseDate } from '@/lib/customerAccount';
import { RefreshCw, Search, X, Loader2, ChevronDown, Undo2, PackageX, MessageSquareText, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { DatePickerInput } from '../ui/date-picker-input';
import { StaffAvatar } from '../components/StaffAvatar';
import { useNotifications } from '../hooks/useNotifications';
import { cn, formatInvoiceId, formatPurchaseRef } from '../lib/utils';

const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const dayKey = (s) => String(s || '').slice(0, 10);
const dayLabel = (k) => {
  const t = format(new Date(), 'yyyy-MM-dd'); const y = format(Date.now() - 86400000, 'yyyy-MM-dd'); const d = parseDate(k);
  return k === t ? 'Today' : k === y ? 'Yesterday' : d ? format(d, 'EEEE, d MMMM') : k;
};

function Money({ v }) {
  return <span className="tabular-nums"><span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}

/** One return. Clicking opens its items right under it (no side panel). */
function ReturnRow({ side, r, open, onToggle }) {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open || items) return;
    setLoading(true);
    (side === 'sales' ? api.getSaleReturnItems(r.id) : api.getPurchaseReturnItems(r.id))
      .then((res) => {
        const m = new Map();
        for (const it of (res?.success ? res.data || [] : [])) {
          const k = String(it.product_id ?? it.product_name ?? it.id);
          const cur = m.get(k);
          if (cur) cur.quantity += Number(it.quantity) || 0; else m.set(k, { ...it, quantity: Number(it.quantity) || 0 });
        }
        setItems([...m.values()]);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const isSale = side === 'sales';
  const party = isSale ? r.customer_name || 'Walk-in customer' : r.vendor_name || 'Supplier';
  const ref = isSale ? formatInvoiceId(r.sale_id, r.sale_date_created) : formatPurchaseRef(r.purchase_id, r.purchase_date_created);
  const pct = Number(r.original_total) > 0 ? Math.min(100, (Number(r.total_returned) / Number(r.original_total)) * 100) : 0;
  const full = pct >= 99.5;

  return (
    <div className={cn('transition-colors', open && 'bg-muted/30')}>
      <button type="button" onClick={onToggle} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 text-left hover:bg-muted/40 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_150px_120px_24px]">
        <div className="flex min-w-0 items-center gap-3">
          <StaffAvatar name={party} size={38} />
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-semibold">{party}</p>
            <p className="truncate text-[12px] text-muted-foreground">{ref} · {format(parseDate(r.date_created) || 0, 'h:mm a')}{r.created_by ? ` · by ${r.created_by}` : ''}</p>
          </div>
        </div>
        <p className="hidden min-w-0 truncate text-[13px] text-muted-foreground md:block">{r.reason || <span className="opacity-50">No reason given</span>}</p>
        <div className="hidden md:block">
          <div className="flex items-center justify-between text-[11.5px] text-muted-foreground"><span>{full ? 'Whole bill' : `${Math.round(pct)}% of bill`}</span><span className="tabular-nums">of {rs(r.original_total)}</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', isSale ? 'bg-rose-500/80' : 'bg-amber-500/80')} style={{ width: `${pct}%` }} /></div>
        </div>
        <span className={cn('text-right text-[14px] font-semibold', isSale ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400')}>{isSale ? '−' : '+'}<Money v={r.total_returned} /></span>
        <ChevronDown size={16} className={cn('hidden text-muted-foreground transition-transform md:block', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
            <div className="px-5 pb-4 md:pl-[66px]">
              <div className="overflow-hidden rounded-[1rem] border border-border/60 bg-card">
                <div className="grid grid-cols-[minmax(0,1fr)_70px_100px_110px] gap-3 bg-muted/30 px-4 py-2 text-[11.5px] font-medium text-muted-foreground">
                  <span>Item returned</span><span className="text-right">Qty</span><span className="text-right">{isSale ? 'Price' : 'Cost'}</span><span className="text-right">Amount</span>
                </div>
                {loading || !items ? <div className="flex items-center gap-2 px-4 py-4 text-[13px] text-muted-foreground"><Loader2 size={14} className="animate-spin" />Loading items…</div>
                  : items.length === 0 ? <p className="px-4 py-4 text-[13px] text-muted-foreground">No item details saved for this return.</p>
                  : items.map(it => {
                    const unit = Number(isSale ? it.price : it.purchase_price) || 0;
                    return (
                      <div key={it.id} className="grid grid-cols-[minmax(0,1fr)_70px_100px_110px] gap-3 border-t border-border/40 px-4 py-2.5 text-[13px]">
                        <span className="truncate font-medium">{it.product_name}</span>
                        <span className="text-right tabular-nums">{it.quantity}</span>
                        <span className="text-right tabular-nums text-muted-foreground">{rs(unit)}</span>
                        <span className="text-right font-medium tabular-nums">{rs(unit * it.quantity)}</span>
                      </div>
                    );
                  })}
              </div>
              {r.notes && (
                <p className="mt-3 flex items-start gap-2 text-[12.5px] text-muted-foreground"><MessageSquareText size={14} className="mt-0.5 shrink-0" />
                  <span>{r.reason && <b className="font-medium text-foreground">{r.reason}</b>}{r.reason && r.notes ? ' — ' : ''}{r.notes}</span></p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Returns() {
  const { addNotification } = useNotifications();
  const [side, setSide] = useState('sales');
  const [period, setPeriod] = useState('monthly');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [sales, setSales] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [limit, setLimit] = useState(60);

  const load = useCallback(async (quiet) => {
    if (period === 'custom' && (!from || !to)) return;
    if (quiet !== true) setLoading(true);
    try {
      const opts = { dateFilter: period };
      if (period === 'custom') { opts.startDate = from; opts.endDate = to; }
      const [s, p] = await Promise.all([api.getSaleReturns(opts), api.getPurchaseReturns(opts)]);
      if (s?.success) setSales(s.data || []);
      if (p?.success) setPurchases(p.data || []);
    } catch { addNotification('Could not load returns', 'Please try again.', 'error'); }
    finally { setLoading(false); }
  }, [period, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); setLimit(60); setOpenId(null); }, [load]);
  useReloadOn(['sale_return', 'purchase_return'], () => load(true));

  const saleTotal = sales.reduce((s, r) => s + (Number(r.total_returned) || 0), 0);
  const purTotal = purchases.reduce((s, r) => s + (Number(r.total_returned) || 0), 0);
  const list = (side === 'sales' ? sales : purchases);

  const topReason = useMemo(() => {
    const m = new Map();
    list.forEach(r => { const k = (r.reason || '').trim(); if (k) m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  }, [list]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter(r => {
      const isSale = side === 'sales';
      const ref = isSale ? formatInvoiceId(r.sale_id, r.sale_date_created) : formatPurchaseRef(r.purchase_id, r.purchase_date_created);
      const party = isSale ? r.customer_name : r.vendor_name;
      return `${ref} ${party || ''} ${r.reason || ''} ${r.notes || ''} ${isSale ? r.sale_id : r.purchase_id}`.toLowerCase().includes(s);
    });
  }, [list, q, side]);
  const groups = useMemo(() => {
    const m = new Map();
    shown.slice(0, limit).forEach(r => { const k = dayKey(r.date_created); m.set(k, [...(m.get(k) || []), r]); });
    return [...m.entries()];
  }, [shown, limit]);

  const label = period === 'today' ? 'today' : period === 'weekly' ? 'in the last 7 days' : period === 'monthly' ? 'in the last 30 days' : period === 'all' ? 'so far' : from && to ? `from ${format(parseDate(from), 'd MMM')} to ${format(parseDate(to), 'd MMM')}` : '';

  const sideCards = [
    { k: 'sales', title: 'Refunded to customers', sub: `${sales.length} return${sales.length === 1 ? '' : 's'} ${label}`, v: saleTotal, icon: ArrowDownLeft, grad: 'from-rose-400 to-rose-600', note: 'Items customers brought back' },
    { k: 'purchases', title: 'Sent back to suppliers', sub: `${purchases.length} return${purchases.length === 1 ? '' : 's'} ${label}`, v: purTotal, icon: ArrowUpRight, grad: 'from-amber-300 to-orange-500', note: 'Money or credit you get back' },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Returns</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Goods that came back from customers, and goods you sent back to suppliers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {([['today', 'Today'], ['weekly', '7 days'], ['monthly', '30 days'], ['all', 'All'], ['custom', 'Custom']]).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-9 rounded-full px-3.5 text-[13px] font-medium transition-all', period === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          {period === 'custom' && (<>
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={from} max={to || undefined} onChange={setFrom} placeholder="From" />
            <DatePickerInput className="h-9 w-[140px] rounded-full text-[12.5px]" value={to} min={from || undefined} onChange={setTo} placeholder="To" align="end" />
          </>)}
          <button type="button" onClick={load} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </motion.section>

      {/* the two sides — also the switch */}
      <section className="grid gap-3 md:grid-cols-2">
        {sideCards.map((c, i) => (
          <motion.button type="button" key={c.k} onClick={() => { setSide(c.k); setOpenId(null); setQ(''); }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.45, ease: EASE }}
            className={cn('flex items-center gap-5 rounded-[24px] border p-6 text-left transition', side === c.k ? 'border-foreground/70 bg-card shadow-[0_8px_30px_-18px_rgba(0,0,0,0.35)]' : 'border-border/60 bg-card/60 hover:border-foreground/25')}>
            <span className={cn('relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-gradient-to-br text-white shadow-[0_10px_22px_-12px_rgba(0,0,0,0.6)]', c.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" /><c.icon size={20} strokeWidth={2.1} className="relative" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-foreground/70">{c.title}</p>
              <p className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]">{loading && !sales.length && !purchases.length ? <span className="inline-block h-8 w-36 animate-pulse rounded-lg bg-muted align-middle" /> : <Money v={c.v} />}</p>
              <p className="text-[12.5px] text-muted-foreground">{c.sub}</p>
            </div>
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', side === c.k ? 'bg-foreground' : 'bg-muted-foreground/25')} />
          </motion.button>
        ))}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          {topReason ? <>Most common reason: <b className="font-semibold text-foreground">{topReason[0]}</b> ({topReason[1]}×)</> : side === 'sales' ? 'Customer returns are made from Transactions → Return.' : 'Supplier returns are made from Purchases → Return.'}
        </p>
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={side === 'sales' ? 'Bill no, customer, reason' : 'Purchase no, supplier, reason'} className="h-10 w-[280px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-hidden focus:border-foreground/30" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>}
        </div>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_150px_120px_24px] gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid">
          <span>{side === 'sales' ? 'Customer' : 'Supplier'}</span><span>Reason</span><span>How much came back</span><span className="text-right">Amount</span><span />
        </div>
        {loading && !list.length ? (
          <div className="divide-y divide-border/40">{[0, 1, 2, 3].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted" /><div className="space-y-2"><div className="h-3 w-44 rounded-[0.25rem] bg-muted" /><div className="h-2.5 w-28 rounded-[0.25rem] bg-muted" /></div></div>)}</div>
        ) : shown.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">{side === 'sales' ? <Undo2 size={20} /> : <PackageX size={20} />}</span>
            <p className="mt-3 text-[14px] font-medium">{q ? 'Nothing matches' : side === 'sales' ? 'No customer returns' : 'No supplier returns'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{q ? 'Try another search.' : 'Nothing came back in this period — try a longer range.'}</p>
          </div>
        ) : (<>
          {groups.map(([day, rows]) => (
            <div key={day}>
              <div className="flex items-center justify-between border-b border-border/40 bg-muted/20 px-5 py-2 text-[12px]">
                <span className="font-semibold text-foreground/80">{dayLabel(day)}</span>
                <span className="tabular-nums text-muted-foreground">{rows.length} · Rs {rs(rows.reduce((s, r) => s + (Number(r.total_returned) || 0), 0))}</span>
              </div>
              <div className="divide-y divide-border/40">
                {rows.map(r => {
                  const k = `${side}-${r.id}`;
                  return <ReturnRow key={k} side={side} r={r} open={openId === k} onToggle={() => setOpenId(openId === k ? null : k)} />;
                })}
              </div>
            </div>
          ))}
          {shown.length > limit && (
            <div className="border-t border-border/50 p-3 text-center">
              <button type="button" onClick={() => setLimit(l => l + 60)} className="h-9 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted/60">Show more ({shown.length - limit} left)</button>
            </div>
          )}
        </>)}
      </div>
    </div>
  );
}
