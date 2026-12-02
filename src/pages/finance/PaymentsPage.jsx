import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, RefreshCcw, ArrowUpRight, ArrowDownLeft, Download, Printer, MessageCircle, X, Undo2, RotateCcw, MoreHorizontal } from 'lucide-react';
import { DatePicker } from '@/components/form/date-picker';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { parseDate } from '@/lib/customerAccount';
import { formatInvoiceId, printHtml, getReceiptSettings } from '../../utils/receipt';

// Same as the desktop's "Payments in & out" (pages/Payments.tsx, the old Payment Ledger): money that actually
// moved — customers paying, you paying suppliers, refunds and return credits. Rows are the desktop's
// get-all-payments union, built from the synced records.

const money = (n) => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK');
const isIncoming = (t) => t === 'Customer Payment' || t === 'Purchase Return';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const toYMD = (s) => { const d = parseDate(s); return !d || isNaN(d.getTime()) ? String(s || '').slice(0, 10) : ymd(d); };
const today = () => ymd(new Date());
const dayTitle = (key) => {
  if (key === today()) return 'Today';
  if (key === ymd(new Date(Date.now() - 86400000))) return 'Yesterday';
  return new Date(`${key}T00:00:00`).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' });
};
const timeOf = (s) => { const d = parseDate(s); return !d || isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }); };
const fullDate = (s) => { const d = parseDate(s); return !d || isNaN(d.getTime()) ? String(s || '') : d.toLocaleString('en-PK', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const ts = (s) => { const d = parseDate(s); return d && !isNaN(d.getTime()) ? d.getTime() : 0; };

const TYPE_META = {
  'Customer Payment': { label: 'Customer payment', receipt: 'Payment received', icon: ArrowDownLeft, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  'Vendor Payment':   { label: 'Vendor payment',   receipt: 'Payment made',     icon: ArrowUpRight,  tone: 'bg-muted text-foreground/70' },
  'Sale Refund':      { label: 'Refund to customer', receipt: 'Refund',         icon: Undo2,         tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
  'Purchase Return':  { label: 'Return to vendor', receipt: 'Return credit',    icon: RotateCcw,     tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
};
const meta = (t) => TYPE_META[t] ?? TYPE_META['Customer Payment'];
const EASE = [0.22, 1, 0.36, 1];
const PERIODS = [{ key: 'today', label: 'Today' }, { key: 'weekly', label: '7 days' }, { key: 'monthly', label: '30 days' }, { key: 'custom', label: 'Custom' }];
const PAGE_SIZE = 40;

function Segmented({ value, options, onChange }) {
  return (
    <div className="inline-flex rounded-full bg-muted/70 p-0.5">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)}
          className={cn('h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-all', value === o.key ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function PaymentsPage() {
  const { list, refresh, ensureFullHistory } = useDataStore();
  const { showToast } = useToast();
  const cps = list('customer_payment'); const vps = list('vendor_payment'); const srs = list('sale_return'); const prs = list('purchase_return');
  const customers = list('customer'); const vendors = list('vendor'); const sales = list('sale'); const purchases = list('purchase');
  const settings = list('settings')?.[0];
  const storeName = settings?.store_name || getReceiptSettings().store_name || 'OsaTech POS';

  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [period, setPeriod] = useState('weekly');
  const [appliedPeriod, setAppliedPeriod] = useState('weekly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedFrom, setAppliedFrom] = useState('');
  const [appliedTo, setAppliedTo] = useState('');
  const [flow, setFlow] = useState('all');
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(null);

  useEffect(() => { const t = setTimeout(() => setSearchTerm(searchInput.trim().toLowerCase()), 300); return () => clearTimeout(t); }, [searchInput]);
  useEffect(() => { setShownCount(PAGE_SIZE); }, [searchTerm, appliedPeriod, appliedFrom, appliedTo]);
  useEffect(() => { if (appliedPeriod === 'custom') ensureFullHistory?.(); }, [appliedPeriod, ensureFullHistory]);

  // Notes say "Sale #1795…" (the desktop matches on that text); people see the bill number.
  const saleDate = useMemo(() => new Map(sales.map((s) => [String(s.id), s.date_created])), [sales]);
  const cleanNote = (n) => String(n || '').replace(/\s*\[[A-Za-z]+:[^\]]*\]/g, '').trim()
    .replace(/\b(Sale|sale|Bill|bill|Invoice|invoice|INV)\s*#\s*(\d{2,})/g, (all, word, id) => (saleDate.has(id) ? `${word === 'INV' ? '' : `${word} `}${formatInvoiceId(id, saleDate.get(id))}` : `${word} #${id.length > 6 ? id.slice(-6) : id}`));

  const all = useMemo(() => {
    const cust = new Map(customers.map((c) => [String(c.id), c.name]));
    const vend = new Map(vendors.map((v) => [String(v.id), v.name]));
    const saleById = new Map(sales.map((s) => [String(s.id), s]));
    const purById = new Map(purchases.map((p) => [String(p.id), p]));
    const out = [];
    for (const p of cps) out.push({ type: 'Customer Payment', id: p.id, amount: Number(p.amount) || 0, date_added: p.date_added || p.date_created, party_name: cust.get(String(p.customer_id)) || '', notes: p.notes || '' });
    for (const p of vps) out.push({ type: 'Vendor Payment', id: p.id, amount: Number(p.amount) || 0, date_added: p.date_created || p.date_added, party_name: vend.get(String(p.vendor_id)) || '', notes: p.notes || '' });
    for (const r of srs) {
      const s = saleById.get(String(r.sale_id)); if (!s) continue;
      out.push({ type: 'Sale Refund', id: r.id, amount: Number(r.total_returned) || 0, date_added: r.date_created, party_name: cust.get(String(s.customer_id)) || '', notes: r.notes || '' });
    }
    for (const r of prs) {
      const pu = purById.get(String(r.purchase_id)); if (!pu) continue;
      out.push({ type: 'Purchase Return', id: r.id, amount: Number(r.total_returned) || 0, date_added: r.date_created, party_name: vend.get(String(pu.vendor_id)) || '', notes: r.notes || '' });
    }
    return out.sort((a, b) => ts(b.date_added) - ts(a.date_added));
  }, [cps, vps, srs, prs, customers, vendors, sales, purchases]);

  const filtered = useMemo(() => {
    const t = today();
    const daysAgo = (n) => ymd(new Date(Date.now() - n * 86400000));
    return all.filter((p) => {
      const day = toYMD(p.date_added);
      if (appliedPeriod === 'today' && day !== t) return false;
      if (appliedPeriod === 'weekly' && day < daysAgo(6)) return false;
      if (appliedPeriod === 'monthly' && day < daysAgo(29)) return false;
      if (appliedPeriod === 'custom' && ((appliedFrom && day < appliedFrom) || (appliedTo && day > appliedTo))) return false;
      if (!searchTerm) return true;
      return `${p.type} ${p.party_name} ${p.notes} ${cleanNote(p.notes)} ${p.id} ${p.amount}`.toLowerCase().includes(searchTerm);
    });
  }, [all, appliedPeriod, appliedFrom, appliedTo, searchTerm]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalIn = filtered.reduce((s, p) => s + (isIncoming(p.type) ? p.amount : 0), 0);
  const totalOut = filtered.reduce((s, p) => s + (isIncoming(p.type) ? 0 : p.amount), 0);
  const total = filtered.length;
  const payments = filtered.slice(0, shownCount);

  const pickPeriod = (p) => { setPeriod(p); if (p !== 'custom') { setAppliedPeriod(p); setAppliedFrom(''); setAppliedTo(''); } };
  const visible = useMemo(() => payments.filter((p) => flow === 'all' || (flow === 'in' ? isIncoming(p.type) : !isIncoming(p.type))), [payments, flow]);
  const groups = useMemo(() => {
    const g = [];
    for (const p of visible) {
      const key = toYMD(p.date_added);
      let grp = g[g.length - 1];
      if (!grp || grp.key !== key) { grp = { key, rows: [], inSum: 0, outSum: 0 }; g.push(grp); }
      grp.rows.push(p);
      if (isIncoming(p.type)) grp.inSum += p.amount; else grp.outSum += p.amount;
    }
    return g;
  }, [visible]);

  const net = totalIn - totalOut;
  const periodLabel = appliedPeriod === 'today' ? 'today' : appliedPeriod === 'weekly' ? 'in the last 7 days' : appliedPeriod === 'monthly' ? 'in the last 30 days'
    : appliedFrom && appliedTo ? `${new Date(`${appliedFrom}T00:00:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} – ${new Date(`${appliedTo}T00:00:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'in this period';

  const receiptHtml = (p) => {
    const m = meta(p.type); const note = cleanNote(p.notes);
    const ref = `${p.type === 'Sale Refund' || p.type === 'Purchase Return' ? 'RET' : 'PAY'}-${p.id}`;
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${m.receipt}</title></head><body style="margin:0"><div style="font-family:'Segoe UI',system-ui,sans-serif;max-width:520px;margin:24px auto;padding:44px 40px;background:#fff;color:#111;border:1px solid #ececec;border-radius:20px">
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div><div style="font-size:15px;font-weight:600">${esc(storeName)}</div><div style="font-size:12px;color:#888;margin-top:2px">${m.receipt}</div></div>
    <div style="text-align:right;font-size:12px;color:#888">#${ref}<br/>${fullDate(p.date_added)}</div>
  </div>
  <div style="margin:44px 0 36px;text-align:center">
    <div style="font-size:12px;color:#888;letter-spacing:.08em;text-transform:uppercase">${isIncoming(p.type) ? 'Amount received' : 'Amount paid'}</div>
    <div style="font-size:44px;font-weight:600;letter-spacing:-1px;margin-top:6px"><span style="font-size:22px;color:#999;font-weight:400;margin-right:6px">Rs</span>${money(p.amount)}</div>
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:13px">
    <tr><td style="padding:10px 0;color:#888;border-top:1px solid #f0f0f0">${p.type === 'Vendor Payment' || p.type === 'Purchase Return' ? 'Vendor' : 'Customer'}</td><td style="padding:10px 0;text-align:right;font-weight:600;border-top:1px solid #f0f0f0">${esc(p.party_name || '—')}</td></tr>
    <tr><td style="padding:10px 0;color:#888;border-top:1px solid #f0f0f0">Type</td><td style="padding:10px 0;text-align:right;border-top:1px solid #f0f0f0">${m.label}</td></tr>
    ${note ? `<tr><td style="padding:10px 0;color:#888;border-top:1px solid #f0f0f0">Note</td><td style="padding:10px 0;text-align:right;border-top:1px solid #f0f0f0">${esc(note)}</td></tr>` : ''}
  </table>
  <div style="margin-top:40px;text-align:center;font-size:11px;color:#bbb">Computer-generated receipt · no signature required</div>
</div></body></html>`;
  };
  const printReceipt = (p) => printHtml(receiptHtml(p));
  const savePdf = async (p) => {
    try {
      const { default: html2pdf } = await import('html2pdf.js');
      const box = document.createElement('div'); box.innerHTML = receiptHtml(p).replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/g, '');
      box.style.cssText = 'position:fixed;left:-10000px;top:0;width:600px;background:#fff';
      document.body.appendChild(box);
      try { await html2pdf().set({ margin: 8, filename: `${meta(p.type).receipt.replace(/\s+/g, '-')}-${p.id}.pdf`, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a5' } }).from(box.firstElementChild).save(); }
      finally { box.remove(); }
      showToast('Receipt saved as PDF');
    } catch { showToast('Could not create the PDF', 'error'); }
  };
  const shareWhatsApp = (p) => {
    const m = meta(p.type); const note = cleanNote(p.notes);
    const msg = `*${m.receipt}* — ${storeName}\n\nRs ${money(p.amount)}\n${p.party_name}\n${fullDate(p.date_added)}${note ? `\n${note}` : ''}\nRef #${p.id}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  };
  const exportCSV = () => {
    const rows = [['Date', 'Type', 'Party', 'Direction', 'Amount', 'Note'],
      ...filtered.map((p) => [fullDate(p.date_added), meta(p.type).label, p.party_name, isIncoming(p.type) ? 'In' : 'Out', String(Math.round(p.amount)), cleanNote(p.notes)])];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `payments_${today()}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-10 pb-16 pt-2">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="text-[13px] text-muted-foreground">Net {net >= 0 ? 'received' : 'paid out'} {periodLabel}</p>
          <h1 className={cn('mt-1 text-[44px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[54px]', net < 0 && 'text-rose-600 dark:text-rose-400')}>
            {net < 0 && '−'}<span className="mr-1.5 text-[24px] font-normal opacity-55 sm:text-[28px]">Rs</span>{money(net)}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13.5px]">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><ArrowDownLeft size={14} className="text-emerald-600" /> In <span className="font-semibold tabular-nums text-foreground">Rs {money(totalIn)}</span></span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><ArrowUpRight size={14} /> Out <span className="font-semibold tabular-nums text-foreground">Rs {money(totalOut)}</span></span>
            <span className="text-muted-foreground">{total.toLocaleString('en-PK')} payment{total === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={async () => { setRefreshing(true); try { await refresh?.(); } finally { setRefreshing(false); } }} aria-label="Refresh"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground">
            <RefreshCcw size={15} className={cn(refreshing && 'animate-spin')} />
          </button>
          <button type="button" onClick={exportCSV} disabled={!filtered.length}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] disabled:opacity-40">
            <Download size={15} /> Export CSV
          </button>
        </div>
      </motion.section>

      {(totalIn + totalOut) > 0 && (
        <div className="-mt-4">
          <div className="flex h-2 w-full gap-[3px] overflow-hidden rounded-full">
            <motion.div className="h-full rounded-full bg-emerald-500/80" initial={{ width: 0 }} animate={{ width: `${(totalIn / (totalIn + totalOut)) * 100}%` }} transition={{ duration: 0.8, ease: EASE }} />
            <motion.div className="h-full rounded-full bg-foreground/20" initial={{ width: 0 }} animate={{ width: `${(totalOut / (totalIn + totalOut)) * 100}%` }} transition={{ duration: 0.8, ease: EASE }} />
          </div>
        </div>
      )}

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name, note or amount"
              className="h-10 w-[300px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]" />
            {searchInput && (
              <button type="button" onClick={() => setSearchInput('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={flow} onChange={setFlow} options={[{ key: 'all', label: 'All' }, { key: 'in', label: 'In' }, { key: 'out', label: 'Out' }]} />
            <Segmented value={period} onChange={pickPeriod} options={PERIODS} />
          </div>
        </div>
        {period === 'custom' && (
          <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
            <DatePicker value={fromDate} onChange={(e) => setFromDate(e.target.value)} placeholder="From" className="w-[160px]" />
            <span className="text-muted-foreground">→</span>
            <DatePicker value={toDate} onChange={(e) => setToDate(e.target.value)} placeholder="To" className="w-[160px]" />
            <button type="button" disabled={!fromDate || !toDate} onClick={() => { setAppliedPeriod('custom'); setAppliedFrom(fromDate); setAppliedTo(toDate); }}
              className="h-9 rounded-full bg-foreground px-4 text-[12.5px] font-semibold text-background disabled:opacity-40">Apply</button>
          </div>
        )}

        <div className="overflow-hidden rounded-[22px] border border-border/60 bg-card">
          {groups.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-[14px] font-medium">No payments</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{searchTerm || flow !== 'all' ? 'Nothing matches these filters.' : 'Customer and vendor payments, refunds and returns show up here.'}</p>
            </div>
          ) : groups.map((g) => (
            <div key={g.key}>
              <div className="flex items-center justify-between border-b border-border/50 bg-muted/30 px-5 py-2.5">
                <p className="text-[12.5px] font-semibold">{dayTitle(g.key)}</p>
                <p className="text-[12px] tabular-nums text-muted-foreground">
                  {g.inSum > 0 && <span className="text-emerald-600 dark:text-emerald-400">+{money(g.inSum)}</span>}
                  {g.inSum > 0 && g.outSum > 0 && <span className="mx-1.5 opacity-40">·</span>}
                  {g.outSum > 0 && <span>−{money(g.outSum)}</span>}
                </p>
              </div>
              <div className="divide-y divide-border/40">
                {g.rows.map((p) => {
                  const m = meta(p.type); const Icon = m.icon; const incoming = isIncoming(p.type); const note = cleanNote(p.notes);
                  return (
                    <div key={`${p.type}-${p.id}`} onClick={() => setOpen(p)} className="group flex cursor-pointer items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40">
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', m.tone)}><Icon size={16} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium leading-snug">{p.party_name || '—'}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{m.label} · {timeOf(p.date_added)}{note ? ` · ${note}` : ''}</p>
                      </div>
                      <p className={cn('shrink-0 text-[14.5px] font-semibold tabular-nums', p.type === 'Sale Refund' ? 'text-rose-600 dark:text-rose-400' : incoming ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground')}>
                        {incoming ? '+' : '−'}Rs {money(p.amount)}
                      </p>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button type="button" onClick={(e) => e.stopPropagation()} aria-label="Receipt actions"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100">
                            <MoreHorizontal size={16} />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44 rounded-xl" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenuItem onClick={() => printReceipt(p)}><Printer size={14} className="mr-2" />Print receipt</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => savePdf(p)}><Download size={14} className="mr-2" />Save as PDF</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => shareWhatsApp(p)}><MessageCircle size={14} className="mr-2" />Send on WhatsApp</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {payments.length < total && (
            <div className="flex items-center justify-between border-t border-border/50 px-5 py-3.5">
              <p className="text-[12.5px] text-muted-foreground">Showing {payments.length.toLocaleString('en-PK')} of {total.toLocaleString('en-PK')}</p>
              <button type="button" onClick={() => setShownCount((c) => c + PAGE_SIZE)} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted">
                Show {Math.min(PAGE_SIZE, total - payments.length)} more
              </button>
            </div>
          )}
        </div>
      </section>

      <AnimatePresence>
        {open && (() => {
          const m = meta(open.type); const incoming = isIncoming(open.type); const note = cleanNote(open.notes);
          return (
            <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[6px]" onClick={() => setOpen(null)} />
              <motion.div role="dialog" aria-label={m.receipt}
                className="relative w-full max-w-[420px] overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)]"
                initial={{ y: 18, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 10, scale: 0.98, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                <div className="flex items-center justify-between px-6 pt-6">
                  <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', m.tone)}><m.icon size={13} /> {m.receipt}</span>
                  <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="-mr-2 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={17} /></button>
                </div>
                <div className="px-6 pb-2 pt-8 text-center">
                  <p className="text-[12px] text-muted-foreground">{incoming ? 'Amount received' : 'Amount paid'}</p>
                  <p className="mt-1 text-[44px] font-semibold leading-none tracking-tight tabular-nums"><span className="mr-1.5 text-[22px] font-normal opacity-55">Rs</span>{money(open.amount)}</p>
                  <p className="mt-3 text-[15px] font-semibold">{open.party_name || '—'}</p>
                  <p className="text-[12.5px] text-muted-foreground">{fullDate(open.date_added)}</p>
                </div>
                <div className="mx-6 mt-6 divide-y divide-border/50 rounded-2xl border border-border/60 px-4">
                  <div className="flex justify-between py-3 text-[13px]"><span className="text-muted-foreground">Type</span><span className="font-medium">{m.label}</span></div>
                  <div className="flex justify-between py-3 text-[13px]"><span className="text-muted-foreground">Reference</span><span className="font-medium tabular-nums">#{open.id}</span></div>
                  {note && <div className="flex justify-between gap-6 py-3 text-[13px]"><span className="shrink-0 text-muted-foreground">Note</span><span className="text-right font-medium">{note}</span></div>}
                </div>
                <div className="grid grid-cols-3 gap-2 p-6">
                  {[{ label: 'Print', icon: Printer, run: () => printReceipt(open) }, { label: 'PDF', icon: Download, run: () => savePdf(open) }, { label: 'WhatsApp', icon: MessageCircle, run: () => shareWhatsApp(open) }].map((a) => (
                    <button key={a.label} type="button" onClick={a.run} className="flex h-16 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border/70 text-[12.5px] font-medium transition hover:bg-muted">
                      <a.icon size={17} className="text-muted-foreground" /> {a.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
