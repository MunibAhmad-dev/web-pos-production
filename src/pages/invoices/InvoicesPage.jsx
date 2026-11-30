import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MoreVertical, ShoppingCart, Truck,
  Search, X, ChevronLeft, ChevronDown, Printer, FileDown, MessageCircle, Undo2, PencilLine, Ban,
  ArrowUpRight, ArrowDownLeft, FileText, ExternalLink, Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import EditSaleModal from '../../components/sales/EditSaleModal';
import { useSaleRows, useSaleActions, ReturnDialog, CancelSaleDialog, num, r2, rs, ts, fmtDay, fmtTime, qtyFmt } from '../../components/sales/saleActions';
import { parseDate } from '@/lib/customerAccount';
import { getReceiptSettings, printInvoice, downloadInvoicePdf, buildWhatsAppLink } from '../../utils/receipt';

function dayLabel(raw) {
  const d = parseDate(raw);
  if (!d || isNaN(d)) return 'Undated';
  const sod = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((sod(new Date()) - sod(d)) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

const PERIODS = [['all', 'All time'], ['today', 'Today'], ['week', '7 days'], ['30', '30 days'], ['month', 'This month'], ['custom', 'Custom']];
function periodStart(period, from) {
  if (period === '30') return new Date(Date.now() - 30 * 864e5);
  const n = new Date();
  if (period === 'today') return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  if (period === 'week') return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 6);
  if (period === 'month') return new Date(n.getFullYear(), n.getMonth(), 1);
  if (period === 'custom' && from) return new Date(`${from}T00:00:00`);
  return null;
}

const STATE = {
  paid: ['Paid', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', 'text-emerald-600 border-emerald-600/40'],
  partial: ['Part paid', 'bg-amber-500/12 text-amber-800 dark:text-amber-400', 'text-amber-600 border-amber-600/40'],
  unpaid: ['Unpaid', 'bg-rose-500/10 text-rose-700 dark:text-rose-400', 'text-rose-600 border-rose-600/40'],
  returned: ['Returned', 'bg-muted text-muted-foreground', 'text-muted-foreground border-border'],
  cancelled: ['Cancelled', 'bg-muted text-muted-foreground', 'text-muted-foreground border-border'],
};
const STATUS_FILTERS = [['all', 'Any status'], ['owed', 'Still owed'], ['paid', 'Paid'], ['cancelled', 'Cancelled & returned'], ['edited', 'Edited']];
const STATUS_LOOK = { paid: ['Paid', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', 'bg-emerald-500'], partial: ['Partial', 'bg-amber-500/10 text-amber-700 dark:text-amber-400', 'bg-amber-500'], unpaid: ['Unpaid', 'bg-rose-500/10 text-rose-700 dark:text-rose-400', 'bg-rose-500'], returned: ['Returned', 'bg-muted text-muted-foreground', 'bg-muted-foreground/60'], cancelled: ['Cancelled', 'bg-muted text-muted-foreground', 'bg-muted-foreground/60'] };
const initialsOf = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/* ── Rows (desktop get-invoices rules) ────────────────────────────────────── */
function useInvoiceRows() {
  const { list } = useDataStore();
  const saleRows = useSaleRows();
  const products = list('product');
  const purchases = list('purchase'); const purchaseItems = list('purchase_item'); const batches = list('inventory_batch');
  const vendorPayments = list('vendor_payment'); const purchaseReturns = list('purchase_return'); const vendors = list('vendor');

  return useMemo(() => {
    const byId = (arr) => new Map(arr.map((x) => [String(x.id), x]));
    const vend = byId(vendors); const prod = byId(products);
    const group = (arr, key) => { const m = new Map(); for (const x of arr) { const k = String(x[key]); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
    const sum = (arr, key, f = 'amount') => { const m = new Map(); for (const x of arr) { if (x[key] == null) continue; const k = String(x[key]); m.set(k, (m.get(k) || 0) + num(x[f])); } return m; };

    const pItems = group(purchaseItems, 'purchase_id'); const pBatches = group(batches, 'purchase_id');
    const vPaid = sum(vendorPayments, 'purchase_id'); const pRet = sum(purchaseReturns, 'purchase_id', 'total_returned');
    const purchaseRows = purchases.map((pu) => {
      const k = String(pu.id); const vendor = vend.get(String(pu.vendor_id));
      let embedded = pu.items;
      if (typeof embedded === 'string') { try { embedded = JSON.parse(embedded); } catch { embedded = null; } }
      const src = pItems.get(k) || (Array.isArray(embedded) && embedded.length ? embedded : null) || pBatches.get(k) || [];
      const lines = src.map((it, i) => {
        const product = prod.get(String(it.product_id));
        const quantity = num(it.quantity ?? it.quantity_added); const price = num(it.purchase_price ?? it.unit_cost ?? it.cost_price);
        return { id: it.id ?? `${k}-${i}`, product_name: it.product_name || product?.name || 'Item', quantity, price, view: { qty: qtyFmt(quantity), rate: rs(price), amount: quantity * price } };
      });
      const st = String(pu.status || '').toLowerCase(); const total = num(pu.grand_total ?? pu.total);
      const p = vPaid.get(k) || 0; const returned = pRet.get(k) || 0;
      const remaining = ['cancelled', 'returned'].includes(st) ? 0 : Math.max(0, total - p - returned);
      const state = st === 'cancelled' ? 'cancelled' : st === 'returned' ? 'returned' : remaining <= 0.5 ? 'paid' : (p > 0 || returned > 0) ? 'partial' : 'unpaid';
      return {
        kind: 'purchase', key: `p${k}`, id: pu.id, raw: pu, no: pu.bill_no ? `Bill ${pu.bill_no}` : `PO #${pu.id}`, date: pu.date_created,
        party: vendor?.name || 'Unknown vendor', phone: vendor?.phone || '', total, subtotal: total + num(pu.discount), discount: num(pu.discount),
        paid: p, returned, refunded: 0, writeOff: 0, remaining: r2(remaining), state, method: '', lines,
        search: `po #${pu.id} ${pu.bill_no || ''} ${vendor?.name || ''} ${lines.map((l) => l.product_name).join(' ')}`.toLowerCase(),
      };
    });
    return [...saleRows, ...purchaseRows].sort((a, b) => ts(b.date) - ts(a.date) || num(b.id) - num(a.id));
  }, [saleRows, products, purchases, purchaseItems, batches, vendorPayments, purchaseReturns, vendors]);
}

/* ── Invoice document ─────────────────────────────────────────────────────── */
function InvoiceDocument({ row, store }) {
  const s = { ...getReceiptSettings(), ...store };
  const [label, , stamp] = STATE[row.state];
  const isSale = row.kind === 'sale';
  return (
    <article className="relative mx-auto w-full max-w-[640px] rounded-2xl bg-white text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,.06),0_12px_32px_-12px_rgba(0,0,0,.18)] ring-1 ring-black/5 dark:bg-zinc-50">
      <div className="h-1.5 rounded-t-2xl bg-gradient-to-r from-primary via-primary/70 to-primary/40" aria-hidden="true" />
      <div className="px-6 sm:px-9 pt-7 pb-8">
        <header className="flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold tracking-tight">{s.store_name || 'My Store'}</p>
            {s.store_address && <p className="mt-0.5 text-xs text-zinc-500">{s.store_address}</p>}
            {s.store_phone && <p className="text-xs text-zinc-500 tabular-nums">{s.store_phone}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{isSale ? 'Sale invoice' : 'Purchase bill'}</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums">{row.no}</p>
            <p className="text-xs text-zinc-500 tabular-nums">{fmtDay(row.date)} · {fmtTime(row.date)}</p>
          </div>
        </header>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-y border-dashed border-zinc-200 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">{isSale ? 'Billed to' : 'From vendor'}</p>
            <p className="mt-1 text-sm font-semibold">{row.party}</p>
            {row.phone && <p className="text-xs text-zinc-500 tabular-nums">{row.phone}</p>}
          </div>
          <span className={cn('rotate-[-4deg] rounded-md border-2 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-[0.12em]', stamp)}>{label}</span>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">
                <th className="py-2.5 text-left font-semibold">Item</th>
                <th className="py-2.5 px-2 text-right font-semibold">Qty</th>
                <th className="hidden sm:table-cell py-2.5 px-2 text-right font-semibold">Rate</th>
                <th className="py-2.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {row.lines.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-xs text-zinc-500">Item lines for this bill haven’t synced to the web yet.</td></tr>}
              {row.lines.map((it) => (
                <tr key={it.id}>
                  <td className="py-2.5 pr-2">{it.product_name}{isSale && !it.product_id && <span title="Typed by hand with Custom Item — not linked to a product, so stock was not reduced" className="ml-2 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-700">Custom item</span>}{it.returnedQty > 0 && <span className="ml-2 rounded bg-zinc-100 px-1.5 py-px text-[10px] font-semibold text-zinc-600 tabular-nums">{qtyFmt(it.returnedQty)} returned</span>}<span className="block sm:hidden text-[11px] text-zinc-500 tabular-nums">{it.view.rate} each</span></td>
                  <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">{it.view.qty}</td>
                  <td className="hidden sm:table-cell py-2.5 px-2 text-right tabular-nums whitespace-nowrap text-zinc-600">{it.view.rate}</td>
                  <td className="py-2.5 text-right tabular-nums whitespace-nowrap font-medium">{rs(it.view.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="mt-4 ml-auto w-full max-w-[280px] grid gap-1.5 text-sm">
          {row.discount > 0 && <>
            <div className="flex justify-between text-zinc-600"><dt>Subtotal</dt><dd className="tabular-nums">{rs(row.subtotal)}</dd></div>
            <div className="flex justify-between text-zinc-600"><dt>Discount</dt><dd className="tabular-nums">− {rs(row.discount)}</dd></div>
          </>}
          <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{rs(row.total)}</dd></div>
          {row.state !== 'cancelled' && <>
            <div className="flex justify-between text-zinc-600"><dt>Paid</dt><dd className="tabular-nums">{rs(row.paid)}</dd></div>
            {row.returned > 0 && <div className="flex justify-between text-zinc-600"><dt>Returned</dt><dd className="tabular-nums">− {rs(row.returned)}</dd></div>}
            {row.refunded > 0 && <div className="flex justify-between text-zinc-500 text-xs"><dt>of which cash given back</dt><dd className="tabular-nums">{rs(row.refunded)}</dd></div>}
            {row.writeOff > 0 && <div className="flex justify-between text-zinc-600"><dt>Written off</dt><dd className="tabular-nums">− {rs(row.writeOff)}</dd></div>}
            <div className={cn('mt-1 flex justify-between rounded-lg px-3 py-2 font-semibold', row.remaining > 0.5 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800')}>
              <dt>{row.remaining > 0.5 ? 'Balance due' : 'Nothing due'}</dt><dd className="tabular-nums">{rs(row.remaining)}</dd>
            </div>
          </>}
        </dl>
        {isSale && row.method && <p className="mt-6 text-xs text-zinc-500">Payment method: {String(row.method).toLowerCase()}{s.receipt_footer ? ` · ${s.receipt_footer}` : ''}</p>}
      </div>
    </article>
  );
}

/* ══════════════════════════════════════════════════════════════════════════ */

export default function InvoicesPage() {
  const navigate = useNavigate();
  const { list } = useDataStore();
  const { showToast } = useToast();
  const { user } = useAuth();
  const rows = useInvoiceRows();
  const { cancelSale, saveEdit: saveSaleEdit } = useSaleActions();
  // Shop details: receipt settings on this browser, else what the counter app synced
  const store = useMemo(() => {
    const local = getReceiptSettings(); const synced = list('settings')?.[0] || {};
    return {
      store_name: local.store_name || synced.store_name || user?.store_name || 'My Store',
      store_address: local.store_address || synced.store_address || '',
      store_phone: local.store_phone || synced.store_phone || '',
    };
  }, [list, user]);

  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [period, setPeriod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(50);
  const [selectedKey, setSelectedKey] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [returning, setReturning] = useState(null);
  const [editing, setEditing] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const start = periodStart(period, from);
    const end = period === 'custom' && to ? new Date(`${to}T23:59:59`) : null;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (type !== 'all' && r.kind !== type) return false;
      if (status === 'owed' && !(r.remaining > 0.5 && r.state !== 'cancelled')) return false;
      if (status === 'paid' && r.state !== 'paid') return false;
      if (status === 'cancelled' && !['cancelled', 'returned'].includes(r.state)) return false;
      if (status === 'edited' && !r.raw?.edited_at) return false;
      if (start || end) { const d = parseDate(r.date); if (!d || (start && d < start) || (end && d > end)) return false; }
      return !q || r.search.includes(q);
    });
  }, [rows, type, status, period, from, to, search]);
  useEffect(() => setShown(50), [type, status, period, from, to, search]);

  const summary = useMemo(() => {
    const live = filtered.filter((r) => r.state !== 'cancelled');
    const sales = live.filter((r) => r.kind === 'sale'); const buys = live.filter((r) => r.kind === 'purchase');
    const tot = (a, f) => a.reduce((s, r) => s + r[f], 0);
    return {
      salesCount: sales.length, billed: tot(sales, 'total') - tot(sales, 'returned'), due: tot(sales, 'remaining'), dueCount: sales.filter((r) => r.remaining > 0.5).length,
      buyCount: buys.length, bought: tot(buys, 'total') - tot(buys, 'returned'), owed: tot(buys, 'remaining'),
    };
  }, [filtered]);

  const groups = useMemo(() => {
    const out = [];
    for (const r of filtered.slice(0, shown)) {
      const l = dayLabel(r.date);
      if (!out.length || out[out.length - 1].label !== l) out.push({ label: l, rows: [] });
      out[out.length - 1].rows.push(r);
    }
    return out;
  }, [filtered, shown]);

  const selected = rows.find((r) => r.key === selectedKey) || null;
  const pick = (r) => { setSelectedKey(r.key); setMobileOpen(true); };
  const closeDetail = () => { setSelectedKey(null); setMobileOpen(false); };

  const invoiceData = (r) => {
    const settings = getReceiptSettings();
    return {
      saleId: r.id, items: r.lines.map((i) => ({ name: i.product_name, qty: num(i.quantity), price: num(i.price), lineTotal: i.view.amount })),
      subtotal: r.subtotal, discount: r.discount, total: r.total, paymentMethod: r.method || 'cash',
      settings: { ...settings, ...store },
      date: `${fmtDay(r.date)} ${fmtTime(r.date)}`, dateRaw: r.date, customerName: r.customer?.name, customerPhone: r.customer?.phone, customerAddress: r.customer?.address,
      amountPaid: r.paid, balance: r.remaining,
    };
  };

  const doCancel = async () => {
    const r = confirmCancel; setConfirmCancel(null);
    if (!r) return;
    setBusy(true);
    try { await cancelSale(r); } catch (e) { showToast(e?.message || 'Could not cancel', 'error'); }
    finally { setBusy(false); }
  };
  const saveEdit = (payload) => saveSaleEdit(editing, payload);

  const sel = selected;
  const canAct = sel && sel.kind === 'sale' && sel.state !== 'cancelled';
  const editLocked = sel && sel.returned > 0;

  const visible = filtered.slice(0, shown);
  const pill = (on) => cn('rounded-full font-medium transition-all', on ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground');
  const GRID = 'md:grid-cols-[minmax(0,1fr)_120px_110px_40px] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,160px)_120px_110px_90px_40px]';

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 pb-12 pt-2">
      {/* Header — same as the desktop Invoices page */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Invoices</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Every sale and purchase bill — open one to print, edit, return or cancel it.</p>
        </div>
        <span className="text-[13px] text-muted-foreground">{filtered.length.toLocaleString('en-PK')} bill{filtered.length === 1 ? '' : 's'}</span>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-muted/70 p-0.5">
          {[['all', 'All'], ['sale', 'Sales'], ['purchase', 'Purchases']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setType(k)} className={cn('h-9 px-4 text-[13px]', pill(type === k))}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Invoice no, customer or supplier"
            className="h-10 w-[300px] max-w-full rounded-full border border-border/70 bg-background pl-10 pr-9 text-[13px] outline-none focus:border-foreground/30" />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-full bg-muted/70 p-0.5">
          {PERIODS.map(([k, l]) => <button key={k} type="button" onClick={() => setPeriod(k)} className={cn('h-8 px-3.5 text-[12.5px]', pill(period === k))}>{l}</button>)}
        </div>
        {period === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="h-8 rounded-full border border-border/70 bg-background px-3 text-[12.5px]" />
            <span className="text-muted-foreground">to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" className="h-8 rounded-full border border-border/70 bg-background px-3 text-[12.5px]" />
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setStatus(k)}
              className={cn('h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors', status === k ? 'border-foreground bg-foreground text-background' : 'border-border/70 text-muted-foreground hover:text-foreground')}>{l}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {[
          { k: 'Bills', v: filtered.length.toLocaleString('en-PK'), s: status !== 'all' ? 'matching the filters' : `${filtered.filter((r) => r.kind === 'sale').length.toLocaleString('en-PK')} sales · ${filtered.filter((r) => r.kind === 'purchase').length.toLocaleString('en-PK')} purchases`, show: true },
          { k: 'Sold', v: `PKR ${Math.round(summary.billed).toLocaleString('en-PK')}`, s: 'after returns, not cancelled', show: type !== 'purchase' },
          { k: 'Bought', v: `PKR ${Math.round(summary.bought).toLocaleString('en-PK')}`, s: 'after returns, not cancelled', show: type !== 'sale' },
          { k: 'Customers still owe', v: `PKR ${Math.round(summary.due).toLocaleString('en-PK')}`, s: 'on these sale bills', show: type !== 'purchase' },
          { k: 'You still owe suppliers', v: `PKR ${Math.round(summary.owed).toLocaleString('en-PK')}`, s: 'on these purchase bills', show: type !== 'sale' },
        ].filter((t) => t.show).map((t) => (
          <div key={t.k} className="rounded-[20px] border border-border/60 bg-card px-4 py-3">
            <p className="text-[11.5px] font-medium text-muted-foreground">{t.k}</p>
            <p className="mt-1 text-[20px] font-semibold tabular-nums tracking-tight">{t.v}</p>
            <p className="text-[11px] text-muted-foreground">{t.s}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
        <div className={cn('hidden gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid', GRID)}>
          <span>Bill</span><span className="hidden xl:block">Done by</span><span className="text-right">Total</span><span className="text-center">Status</span><span className="hidden text-center xl:block">Date</span><span />
        </div>
        {visible.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><FileText size={20} /></span>
            <p className="mt-3 text-[14px] font-medium">{search ? 'Nothing matches' : 'No bills yet'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{search ? `No bill matches “${search}”.` : 'Sales and purchases show up here.'}</p>
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {visible.map((r) => {
              const [label, tone, dot] = STATUS_LOOK[r.state] || STATUS_LOOK.unpaid;
              const off = r.state === 'cancelled' || r.state === 'returned';
              const by = r.raw?.created_by;
              const d = parseDate(r.date);
              return (
                <div key={r.key} onClick={() => pick(r)}
                  className={cn('group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40', GRID, off && 'opacity-60')}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', r.kind === 'sale' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-sky-500/10 text-sky-600 dark:text-sky-400')}>
                      {r.kind === 'sale' ? <ShoppingCart size={16} /> : <Truck size={16} />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[13.5px] font-semibold">{r.party || (r.kind === 'sale' ? 'Walk-in customer' : 'Supplier')}</p>
                        {r.raw?.edited_at && <span className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-px text-[10.5px] font-medium text-amber-700 dark:text-amber-400">edited</span>}
                      </div>
                      <p className="truncate text-[12px] tabular-nums text-muted-foreground">{r.no}<span className="xl:hidden"> · {d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }) : ''}</span></p>
                      {by && <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-[11.5px] text-muted-foreground xl:hidden"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-violet-500 text-[8px] font-bold text-white">{initialsOf(by)}</span> By <span className="truncate font-medium text-foreground">{String(by).split(' ')[0]}</span></span>}
                    </div>
                  </div>
                  <div className="hidden min-w-0 xl:block">
                    {by ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-violet-500 text-[10px] font-bold text-white">{initialsOf(by)}</span>
                        <span className="min-w-0 leading-tight"><span className="block truncate text-[12.5px] font-medium text-foreground">{by}</span><span className="block truncate text-[11px] text-muted-foreground">Made this</span></span>
                      </span>
                    ) : <span className="text-[12.5px] text-muted-foreground">—</span>}
                  </div>
                  <p className="text-right text-[14px] font-semibold tabular-nums">PKR {Math.round(Math.max(0, r.total - r.returned)).toLocaleString('en-PK')}</p>
                  <div className="hidden justify-center md:flex">
                    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', tone)}><span className={cn('h-1.5 w-1.5 rounded-full', dot)} />{label}</span>
                  </div>
                  <p className="hidden text-center text-[12.5px] text-muted-foreground xl:block">{d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }) : ''}</p>
                  <div className="hidden justify-end md:flex">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"><MoreVertical size={14} /></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {filtered.length > shown && (
          <div className="flex justify-center border-t border-border/40 p-4">
            <button type="button" onClick={() => setShown((n) => n + 50)} className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-4 text-[12.5px] font-medium hover:bg-muted">
              <ChevronDown size={13} /> Load {Math.min(50, filtered.length - shown)} more
            </button>
          </div>
        )}
      </div>

      {/* Bill — opens in a window, like the desktop */}
      {sel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]" onClick={closeDetail}>
          <div className="flex max-h-[92vh] w-full max-w-[760px] flex-col overflow-hidden rounded-[28px] border border-border/60 bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-card px-4 py-3">
              <p className="mr-auto min-w-0 truncate text-[15px] font-semibold">{sel.no}</p>
              {sel.kind === 'sale' ? (
                <>
                  <button type="button" onClick={() => printInvoice(invoiceData(sel))} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted"><Printer size={15} /> Print</button>
                  <button type="button" onClick={async () => { try { await downloadInvoicePdf(invoiceData(sel)); } catch { showToast('Could not create the PDF', 'error'); } }} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted"><FileDown size={15} /> PDF</button>
                  {sel.phone && <a href={buildWhatsAppLink(invoiceData(sel))} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"><MessageCircle size={15} /> WhatsApp</a>}
                </>
              ) : (
                <button type="button" onClick={() => navigate('/purchases')} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted"><ExternalLink size={15} /> Open in Purchases</button>
              )}
              <button type="button" onClick={closeDetail} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={17} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-4 py-6 sm:px-6">
              <InvoiceDocument row={sel} store={store} />
              {canAct && (
                <div className="mx-auto mt-5 flex w-full max-w-[640px] flex-wrap gap-2">
                  <button type="button" onClick={() => setReturning(sel)} disabled={busy || sel.state === 'returned' || !sel.lines.length}
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"><Undo2 size={15} /> Return items</button>
                  <button type="button" onClick={() => setEditing(sel)} disabled={busy || editLocked || !sel.lines.length}
                    title={editLocked ? 'Items were returned on this invoice, so it can’t be edited' : 'Edit items'}
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium hover:bg-muted disabled:opacity-50">
                    {editLocked ? <Lock size={15} /> : <PencilLine size={15} />} Edit items
                  </button>
                  <button type="button" onClick={() => setConfirmCancel(sel)} disabled={busy}
                    className="ml-auto inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-50"><Ban size={15} /> Cancel invoice</button>
                  {editLocked && <p className="basis-full text-xs text-muted-foreground">Editing is locked because items were returned on this invoice — the same rule as the counter app.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {returning && <ReturnDialog row={returning} onClose={() => setReturning(null)} />}
      <EditSaleModal open={!!editing} onClose={() => setEditing(null)} sale={editing?.raw} items={editing?.lines || []} products={list('product')} onSave={saveEdit} />
      <CancelSaleDialog row={confirmCancel} onClose={() => setConfirmCancel(null)} onConfirm={doCancel} />
    </div>
  );
}
