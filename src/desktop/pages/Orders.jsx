import { api } from '../api';
import { useReloadOn } from '../records';
import { whoAmI } from '@/lib/activity';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, RefreshCw, Trash2, CheckCircle2, Clock, Truck, XCircle, Building2, Calendar, Phone, FileText, Printer, Globe, MoreHorizontal, X, Minus, Loader2, PackageOpen, ArrowRight, RotateCcw, MapPin, User, ClipboardList, Wallet, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, } from '../ui/dropdown-menu';
import { DatePickerInput } from '../ui/date-picker-input';
import { StaffAvatar } from '../components/StaffAvatar';
import { useNotifications } from '../hooks/useNotifications';
import { cn } from '../lib/utils';
import { prettyRefs, useRefs } from '../lib/refs';

/* ─────────────────────────────── helpers ─────────────────────────────── */
const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const me = () => whoAmI().name || '';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const niceDate = (d, withYear = false) => {
    if (!d)
        return '';
    const x = new Date(String(d).slice(0, 10) + 'T00:00:00');
    return isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
};
const dayLabel = (d) => {
    const t = todayStr();
    const y = new Date(Date.now() - 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (d === t)
        return 'Today';
    if (d === y)
        return 'Yesterday';
    const x = new Date(d + 'T00:00:00');
    return isNaN(x.getTime()) ? d : x.toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' });
};
const linesOf = (o) => o.items && o.items.length ? o.items : [{ product_name: o.product_name || 'Goods', bundles: o.bundles, rate: o.rate, total_amount: o.total_amount }];
const isOverdue = (o) => !!o.expected_delivery_date && (o.status === 'pending' || o.status === 'confirmed') && o.expected_delivery_date < todayStr();

const STATUS = {
    pending: { label: 'Waiting', pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-400', dot: 'bg-amber-500', icon: Clock, step: 0 },
    confirmed: { label: 'Confirmed', pill: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', dot: 'bg-sky-500', icon: CheckCircle2, step: 1 },
    delivered: { label: 'Delivered', pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', dot: 'bg-emerald-500', icon: Truck, step: 2 },
    cancelled: { label: 'Cancelled', pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-400', dot: 'bg-rose-500', icon: XCircle, step: -1 },
};

function Money({ v, className }) {
    return <span className={cn('tabular-nums', className)}><span className="mr-0.5 text-[0.62em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}

function StatusPill({ s }) {
    const S = STATUS[s] || STATUS.pending;
    return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', S.pill)}><span className={cn('h-1.5 w-1.5 rounded-full', S.dot)}/>{S.label}</span>;
}

/** Right-side drawer. Kept at module level so inputs inside keep focus between renders. */
function Sheet({ open, onClose, width = 560, children }) {
    useEffect(() => {
        if (!open)
            return;
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [open, onClose]);
    return (<AnimatePresence>
      {open && (<div className="fixed inset-0 z-50 flex justify-end">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"/>
          <motion.aside role="dialog" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} style={{ width }} className="relative flex h-full max-w-full flex-col border-l border-border/60 bg-background shadow-2xl">
            {children}
          </motion.aside>
        </div>)}
    </AnimatePresence>);
}

function Field({ label, hint, children }) {
    return (<label className="block">
      <span className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-muted-foreground">{label}{hint && <span className="text-[11px] font-normal opacity-70">{hint}</span>}</span>
      {children}
    </label>);
}
const inputCls = 'h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[14px] outline-none transition focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]';

/* ─────────────────────────────── slip ─────────────────────────────── */
function buildOrderSlipHtml(o, shop) {
    const rows = linesOf(o).map((it, i) => `
    <tr><td>${i + 1}</td><td><b>${esc(it.product_name || 'Item')}</b></td>
    <td class="r">${esc(it.bundles)}${it.unit ? ` ${esc(it.unit)}${it.unit === 'carton' && it.bundles !== 1 ? 's' : ''}` : ''}</td><td class="r">Rs ${rs(it.rate)}</td><td class="r">Rs ${rs(it.total_amount ?? it.bundles * it.rate)}</td></tr>`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Order ${esc(o.order_no)}</title><style>
    *{box-sizing:border-box} body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;max-width:680px;margin:0 auto;padding:28px}
    .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:14px;margin-bottom:18px}
    .shop{font-size:20px;font-weight:700} .kind{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#666;margin-top:2px}
    .no{text-align:right;font-size:12px;color:#555} .no b{display:block;font-size:16px;color:#111}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:18px;font-size:12.5px;line-height:1.55}
    .card{border:1px solid #ddd;border-radius:10px;padding:10px 12px} .lbl{font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:#777;margin-bottom:3px}
    table{width:100%;border-collapse:collapse;font-size:12.5px} th{text-align:left;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#666;border-bottom:1px solid #111;padding:7px 6px}
    td{padding:8px 6px;border-bottom:1px solid #eee} .r{text-align:right}
    .total{display:flex;justify-content:space-between;font-size:16px;font-weight:700;border-top:2px solid #111;margin-top:6px;padding-top:10px}
    .note{font-size:12px;color:#444;margin-top:14px} .sign{display:flex;justify-content:space-between;margin-top:46px;font-size:11px;color:#666}
    .sign span{border-top:1px solid #999;padding-top:6px;width:42%;text-align:center}
  </style></head><body>
    <div class="top"><div><div class="shop">${esc(shop || 'Order slip')}</div><div class="kind">Order booking slip</div></div>
      <div class="no"><b>${esc(o.order_no)}</b>${esc(niceDate(o.date, true))}</div></div>
    <div class="grid">
      <div class="card"><div class="lbl">Customer</div><b>${esc(o.customer_name || 'Customer')}</b>${o.customer_phone ? `<br>${esc(o.customer_phone)}` : ''}${o.customer_address ? `<br>${esc(o.customer_address)}` : ''}</div>
      <div class="card"><div class="lbl">Delivery</div>Company: ${esc(o.company_name || '—')}<br>Booked by: ${esc(o.salesman_name || o.created_by || '—')}<br>Deliver by: ${esc(o.expected_delivery_date ? niceDate(o.expected_delivery_date, true) : 'Normal delivery')}</div>
    </div>
    <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="total"><span>Order total</span><span>Rs ${rs(o.total_amount)}</span></div>
    ${o.remarks ? `<div class="note"><b>Note:</b> ${esc(o.remarks)}</div>` : ''}
    <div class="sign"><span>Booked by</span><span>Received by</span></div>
  </body></html>`;
}

export default function Orders() {
    const { addNotification } = useNotifications();
    const [orders, setOrders] = useState([]);
    const [companies, setCompanies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [shopName, setShopName] = useState('');
    const [tab, setTab] = useState('all');
    const [search, setSearch] = useState('');
    const [openId, setOpenId] = useState(null);
    const [showNew, setShowNew] = useState(false);
    const [showCompanies, setShowCompanies] = useState(false);
    const [converting, setConverting] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [o, c] = await Promise.all([api.getDmsOrders().catch(() => null), api.getDmsCompanies().catch(() => null)]);
            if (o?.success)
                setOrders(o.data || []);
            if (c?.success)
                setCompanies(c.data || []);
        }
        finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { load(); }, [load]);
    useReloadOn(['dms_order', 'dms_company', 'customer'], load);
    useEffect(() => { api.getSettings().then((r) => setShopName(r?.data?.store_name || r?.data?.storeName || '')).catch(() => { }); }, []);

    const counts = useMemo(() => {
        const c = { all: orders.length, pending: 0, confirmed: 0, delivered: 0, cancelled: 0 };
        orders.forEach(o => { c[o.status] = (c[o.status] || 0) + 1; });
        return c;
    }, [orders]);
    const valueOf = (st) => orders.filter(o => o.status === st).reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
    const month = todayStr().slice(0, 7);
    const deliveredThisMonth = orders.filter(o => o.status === 'delivered' && String(o.date).startsWith(month));
    const overdue = orders.filter(isOverdue);

    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return orders.filter(o => (tab === 'all' || o.status === tab) && (!q || [o.order_no, o.customer_name, o.customer_phone, o.company_name, o.salesman_name, ...linesOf(o).map(i => i.product_name)]
            .some(v => String(v || '').toLowerCase().includes(q))));
    }, [orders, tab, search]);
    const groups = useMemo(() => {
        const m = new Map();
        shown.forEach(o => { const k = String(o.date).slice(0, 10); m.set(k, [...(m.get(k) || []), o]); });
        return [...m.entries()];
    }, [shown]);
    const current = orders.find(o => o.id === openId) || null;

    /* actions */
    const setStatus = async (o, status) => {
        const r = await api.updateDmsOrderStatus(o.id, status).catch((e) => ({ success: false, error: e?.message }));
        if (r?.success) {
            setOrders(p => p.map(x => x.id === o.id ? { ...x, status } : x));
            addNotification('Order updated', `${o.order_no} is now ${STATUS[status].label.toLowerCase()}.`, 'success');
        }
        else
            addNotification('Could not update', r?.error || 'Please try again.', 'error');
    };
    const remove = async (o) => {
        const r = await api.deleteDmsOrder(o.id).catch((e) => ({ success: false, error: e?.message }));
        if (r?.success) {
            setOrders(p => p.filter(x => x.id !== o.id));
            setOpenId(null);
            addNotification('Order deleted', `${o.order_no} was removed.`, 'info');
        }
        else
            addNotification('Could not delete', r?.error || 'Please try again.', 'error');
    };
    const print = async (o, mode) => {
        const html = buildOrderSlipHtml(o, shopName);
        try {
            if (mode === 'pdf') {
                const r = await api.saveInvoicePdf(html);
                if (r?.success)
                    addNotification('PDF saved', `${o.order_no} saved as PDF.`, 'success');
                else if (r?.error && !/cancel/i.test(r.error))
                    addNotification('PDF failed', r.error, 'error');
            }
            else if (mode === 'browser') {
                const r = await api.printViaBrowser?.(html);
                if (r && r.success === false && r.error)
                    addNotification('Browser print', r.error, 'error');
            }
            else {
                await api.printViaElectronDialog(html);
            }
        }
        catch {
            addNotification('Print error', 'Could not open printing.', 'error');
        }
    };

    const menuItems = (o) => (<>
      {o.status === 'pending' && <DropdownMenuItem onSelect={() => setStatus(o, 'confirmed')}><CheckCircle2 size={14} className="mr-2"/>Mark confirmed</DropdownMenuItem>}
      {o.status === 'confirmed' && !o.converted_sale_id && <DropdownMenuItem onSelect={() => setStatus(o, 'pending')}><RotateCcw size={14} className="mr-2"/>Back to waiting</DropdownMenuItem>}
      {(o.status === 'pending' || o.status === 'confirmed') && !o.converted_sale_id && <DropdownMenuItem disabled={!!o.lines_missing} onSelect={() => setConverting(o)}><Truck size={14} className="mr-2"/>Deliver &amp; make bill</DropdownMenuItem>}
      {o.status === 'cancelled' && <DropdownMenuItem onSelect={() => setStatus(o, 'pending')}><RotateCcw size={14} className="mr-2"/>Reopen order</DropdownMenuItem>}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => print(o, 'system')}><Printer size={14} className="mr-2"/>Print slip</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => print(o, 'browser')}><Globe size={14} className="mr-2"/>Browser print<span className="ml-auto pl-3 text-[11px] text-muted-foreground">preview first</span></DropdownMenuItem>
      <DropdownMenuItem onSelect={() => print(o, 'pdf')}><FileText size={14} className="mr-2"/>Save as PDF</DropdownMenuItem>
      {(o.status === 'pending' || o.status === 'confirmed') && !o.converted_sale_id && (<>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setStatus(o, 'cancelled')} className="text-rose-600 focus:text-rose-600"><XCircle size={14} className="mr-2"/>Cancel order</DropdownMenuItem>
      </>)}
    </>);

    const tiles = [
        { label: 'Waiting to confirm', count: counts.pending, value: valueOf('pending'), icon: Clock, grad: 'from-amber-300 to-orange-500', go: 'pending' },
        { label: 'Ready to deliver', count: counts.confirmed, value: valueOf('confirmed'), icon: CheckCircle2, grad: 'from-sky-400 to-blue-600', go: 'confirmed' },
        { label: 'Delivered this month', count: deliveredThisMonth.length, value: deliveredThisMonth.reduce((s, o) => s + (Number(o.total_amount) || 0), 0), icon: Truck, grad: 'from-emerald-400 to-emerald-600', go: 'delivered' },
        { label: 'Late deliveries', count: overdue.length, value: overdue.reduce((s, o) => s + (Number(o.total_amount) || 0), 0), icon: Calendar, grad: 'from-rose-400 to-rose-600', go: 'all' },
    ];
    const openValue = valueOf('pending') + valueOf('confirmed');

    return (<div className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 pb-16 pt-2">
      {/* header */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">Orders still to deliver</p>
          <h1 className="mt-1 text-[40px] font-semibold leading-none tracking-[-0.035em]"><Money v={openValue}/></h1>
          <p className="mt-2 text-[14px] text-muted-foreground">{counts.pending + counts.confirmed} open order{counts.pending + counts.confirmed === 1 ? '' : 's'} booked from shops. Deliver one to turn it into a bill.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowCompanies(true)} className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card px-4 text-[13px] font-medium hover:bg-muted/60"><Building2 size={15}/>Companies</button>
          <button type="button" onClick={() => setShowNew(true)} className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background hover:opacity-90"><Plus size={15}/>Book order</button>
          <button type="button" onClick={load} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></button>
        </div>
      </motion.section>

      {/* tiles */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (<motion.button type="button" key={t.label} onClick={() => setTab(t.go)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: EASE }} className="rounded-[22px] border border-border/60 bg-card p-5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-foreground/20">
            <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]', t.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent"/><t.icon size={16} strokeWidth={2.1} className="relative"/>
            </span>
            <p className="mt-4 text-[12.5px] font-medium text-foreground/70">{t.label}</p>
            <p className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em] tabular-nums">{t.count}<span className="ml-1.5 text-[13px] font-normal text-muted-foreground">order{t.count === 1 ? '' : 's'}</span></p>
            <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">worth Rs {rs(t.value)}</p>
          </motion.button>))}
      </section>

      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full overflow-x-auto rounded-full bg-muted/70 p-0.5 [&::-webkit-scrollbar]:hidden">
          {[['all', 'All'], ['pending', 'Waiting'], ['confirmed', 'Confirmed'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']].map(([k, l]) => (<button key={k} type="button" onClick={() => setTab(k)} className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-all', tab === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
              {l}<span className="ml-1.5 text-[11.5px] tabular-nums opacity-60">{counts[k]}</span>
            </button>))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Order no, shop, item, company" className="h-10 w-[300px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30"/>
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13}/></button>}
        </div>
      </div>

      {/* list */}
      <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_130px_120px_110px_40px] gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground lg:grid">
          <span>Shop</span><span>Items</span><span>Deliver by</span><span className="text-right">Amount</span><span>Status</span><span />
        </div>
        {loading && !orders.length ? (<div className="divide-y divide-border/40">{[0, 1, 2, 3, 4].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted"/><div className="space-y-2"><div className="h-3 w-48 rounded bg-muted"/><div className="h-2.5 w-28 rounded bg-muted"/></div></div>)}</div>) : shown.length === 0 ? (<div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><ClipboardList size={20}/></span>
            <p className="mt-3 text-[14px] font-medium">{orders.length ? 'No orders match' : 'No orders booked yet'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{orders.length ? 'Try another search or tab.' : 'Book an order when a shop places one, then deliver it to make the bill.'}</p>
            {!orders.length && <button type="button" onClick={() => setShowNew(true)} className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background"><Plus size={15}/>Book first order</button>}
          </div>) : groups.map(([day, list]) => (<div key={day}>
            <div className="flex items-center justify-between border-b border-border/40 bg-muted/20 px-5 py-2 text-[12px]">
              <span className="font-semibold text-foreground/80">{dayLabel(day)}</span>
              <span className="tabular-nums text-muted-foreground">{list.length} · Rs {rs(list.filter(o => o.status !== 'cancelled').reduce((s, o) => s + (Number(o.total_amount) || 0), 0))}</span>
            </div>
            <div className="divide-y divide-border/40">
              {list.map(o => {
                const ls = linesOf(o);
                const late = isOverdue(o);
                return (<div key={o.id} onClick={() => setOpenId(o.id)} className={cn('group grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_130px_120px_110px_40px]', o.status === 'cancelled' && 'opacity-60')}>
                    <div className="flex min-w-0 items-center gap-3">
                      <StaffAvatar name={o.customer_name || '?'} size={38}/>
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold">{o.customer_name || 'Customer'}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{o.order_no}{o.company_name ? ` · ${o.company_name}` : ''}{o.salesman_name ? ` · by ${o.salesman_name}` : ''}</p>
                      </div>
                    </div>
                    <div className="hidden min-w-0 lg:block">
                      <p className="truncate text-[13px]">{ls.map(i => i.product_name || 'Item').join(', ')}</p>
                      <p className="text-[12px] text-muted-foreground">{ls.length} item{ls.length === 1 ? '' : 's'} · {ls.reduce((s, i) => s + (Number(i.bundles) || 0), 0)} qty</p>
                    </div>
                    <div className="hidden text-[12.5px] lg:block">
                      {o.expected_delivery_date ? <span className={cn('inline-flex items-center gap-1.5', late ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}><Calendar size={13}/>{niceDate(o.expected_delivery_date)}{late && ' · late'}</span> : <span className="text-muted-foreground/60">—</span>}
                    </div>
                    <div className="text-right text-[14px] font-semibold"><Money v={o.total_amount}/></div>
                    <div className="hidden lg:block"><StatusPill s={o.status}/></div>
                    <div className="hidden justify-end lg:flex" onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><button type="button" aria-label="More" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground opacity-60 transition hover:bg-muted hover:text-foreground group-hover:opacity-100"><MoreHorizontal size={16}/></button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">{menuItems(o)}</DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>);
            })}
            </div>
          </div>))}
      </div>

      <OrderPanel order={current} onClose={() => setOpenId(null)} menuItems={menuItems} onConvert={setConverting} onStatus={setStatus} onDelete={remove} onPrint={print}/>
      <NewOrderSheet open={showNew} onClose={() => setShowNew(false)} companies={companies} onManageCompanies={() => setShowCompanies(true)} onBooked={() => { setShowNew(false); load(); }}/>
      <CompaniesSheet open={showCompanies} onClose={() => setShowCompanies(false)} companies={companies} setCompanies={setCompanies}/>
      <ConvertDialog order={converting} onClose={() => setConverting(null)} onDone={() => { setConverting(null); load(); }}/>
    </div>);
}

/* ═══════════════════════════════ detail panel ═══════════════════════════════ */
function OrderPanel({ order: o, onClose, menuItems, onConvert, onStatus, onDelete, onPrint }) {
    const [confirmDel, setConfirmDel] = useState(false);
    useRefs([o?.converted_sale_id ? `Bill #${o.converted_sale_id}` : null]);
    useEffect(() => setConfirmDel(false), [o?.id]);
    const steps = [{ k: 'Booked', icon: ClipboardList }, { k: 'Confirmed', icon: CheckCircle2 }, { k: 'Delivered', icon: Truck }];
    const step = o ? (STATUS[o.status]?.step ?? 0) : 0;
    return (<Sheet open={!!o} onClose={onClose} width={520}>
      {o && (<>
        <div className="flex items-start justify-between gap-3 border-b border-border/50 px-6 pb-5 pt-6">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-muted-foreground">{o.order_no} · {niceDate(o.date, true)}</p>
            <h2 className="mt-1 truncate text-[22px] font-semibold tracking-[-0.02em]">{o.customer_name || 'Customer'}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2"><StatusPill s={o.status}/>{isOverdue(o) && <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-rose-700 dark:text-rose-400">Late</span>}{o.converted_sale_id ? <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11.5px] font-medium">{prettyRefs(`Bill #${o.converted_sale_id}`)}</span> : null}</div>
          </div>
          <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" aria-label="More" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><MoreHorizontal size={17}/></button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">{menuItems(o)}</DropdownMenuContent>
            </DropdownMenu>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={17}/></button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {o.status !== 'cancelled' ? (<div className="flex items-center">
              {steps.map((s, i) => (<React.Fragment key={s.k}>
                  <div className="flex flex-col items-center gap-1.5">
                    <span className={cn('flex h-9 w-9 items-center justify-center rounded-full transition', i <= step ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground')}><s.icon size={15}/></span>
                    <span className={cn('text-[11.5px]', i <= step ? 'font-semibold' : 'text-muted-foreground')}>{s.k}</span>
                  </div>
                  {i < steps.length - 1 && <span className={cn('mx-2 mb-5 h-[2px] flex-1 rounded-full', i < step ? 'bg-foreground' : 'bg-muted')}/>}
                </React.Fragment>))}
            </div>) : <p className="rounded-2xl bg-rose-500/10 px-4 py-3 text-[13px] text-rose-700 dark:text-rose-400">This order was cancelled. Reopen it from the ⋯ menu if the shop still wants it.</p>}

          <div className="grid grid-cols-2 gap-3 text-[13px]">
            {[
                { icon: Phone, label: 'Phone', v: o.customer_phone },
                { icon: MapPin, label: 'Address', v: o.customer_address },
                { icon: Building2, label: 'Company', v: o.company_name },
                { icon: Calendar, label: 'Deliver by', v: o.expected_delivery_date ? niceDate(o.expected_delivery_date, true) : '' },
                { icon: User, label: 'Booked by', v: o.salesman_name || o.created_by },
            ].filter(x => x.v).map(x => (<div key={x.label} className="rounded-2xl border border-border/60 px-3.5 py-2.5">
                <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><x.icon size={12}/>{x.label}</p>
                <p className="mt-0.5 truncate font-medium" title={String(x.v)}>{x.v}</p>
              </div>))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-border/60">
            <div className="grid grid-cols-[minmax(0,1fr)_60px_90px_100px] gap-2 bg-muted/30 px-4 py-2 text-[11.5px] font-medium text-muted-foreground"><span>Item</span><span className="text-right">Qty</span><span className="text-right">Rate</span><span className="text-right">Amount</span></div>
            {linesOf(o).map((it, i) => (<div key={i} className="grid grid-cols-[minmax(0,1fr)_60px_90px_100px] gap-2 border-t border-border/40 px-4 py-2.5 text-[13px]">
                <span className="truncate font-medium">{it.product_name || 'Item'}</span>
                <span className="text-right tabular-nums">{it.bundles}{it.unit && <span className="block text-[11px] leading-3 text-muted-foreground">{it.unit}{it.unit === 'carton' && it.bundles !== 1 ? 's' : ''}</span>}</span>
                <span className="text-right tabular-nums text-muted-foreground">{rs(it.rate)}</span>
                <span className="text-right font-medium tabular-nums">{rs(it.total_amount ?? it.bundles * it.rate)}</span>
              </div>))}
            <div className="flex items-center justify-between border-t border-border/60 px-4 py-3">
              <span className="text-[13px] font-medium text-muted-foreground">Order total</span>
              <span className="text-[20px] font-semibold tracking-tight"><Money v={o.total_amount}/></span>
            </div>
          </div>
          {o.lines_missing && <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[13px] leading-relaxed">This order was booked on the counter PC and only its first item has reached the web. The total is right. See the other items and bill it on the counter PC.</div>}
          {o.remarks && <div className="rounded-2xl bg-muted/50 px-4 py-3 text-[13px]"><span className="font-medium">Note: </span>{o.remarks}</div>}
        </div>

        <div className="border-t border-border/50 px-6 py-4">
          {confirmDel ? (<div className="flex items-center justify-between gap-3">
              <p className="text-[13px]">Delete {o.order_no} for good?</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmDel(false)} className="h-10 rounded-full border border-border/70 px-4 text-[13px] font-medium">Keep</button>
                <button type="button" onClick={() => onDelete(o)} className="h-10 rounded-full bg-rose-600 px-4 text-[13px] font-semibold text-white">Delete</button>
              </div>
            </div>) : (<div className="flex items-center gap-2">
              {!o.converted_sale_id && <button type="button" onClick={() => setConfirmDel(true)} aria-label="Delete order" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 text-muted-foreground hover:text-rose-600"><Trash2 size={15}/></button>}
              <button type="button" onClick={() => onPrint(o, 'system')} className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 px-4 text-[13px] font-medium hover:bg-muted/60"><Printer size={15}/>Print slip</button>
              <div className="flex-1"/>
              {o.status === 'pending' && <button type="button" onClick={() => onStatus(o, 'confirmed')} className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 px-4 text-[13px] font-medium hover:bg-muted/60"><CheckCircle2 size={15}/>Confirm</button>}
              {(o.status === 'pending' || o.status === 'confirmed') && !o.converted_sale_id && (<button type="button" onClick={() => onConvert(o)} disabled={!!o.lines_missing} className="disabled:pointer-events-none disabled:opacity-40 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background"><Truck size={15}/>Deliver &amp; make bill</button>)}
            </div>)}
        </div>
      </>)}
    </Sheet>);
}

/* ═══════════════════════════════ new order ═══════════════════════════════ */
function NewOrderSheet({ open, onClose, companies, onManageCompanies, onBooked }) {
    const { addNotification } = useNotifications();
    const [date, setDate] = useState(todayStr());
    const [deliverBy, setDeliverBy] = useState('');
    const [customer, setCustomer] = useState(null);
    const [custQ, setCustQ] = useState('');
    const [custList, setCustList] = useState([]);
    const [custOpen, setCustOpen] = useState(false);
    const [companyId, setCompanyId] = useState('');
    const [prodQ, setProdQ] = useState('');
    const [prodList, setProdList] = useState([]);
    const [prodOpen, setProdOpen] = useState(false);
    const [lines, setLines] = useState([]);
    const [salesman, setSalesman] = useState('');
    const [remarks, setRemarks] = useState('');
    const [busy, setBusy] = useState(false);
    const prodRef = useRef(null);

    useEffect(() => {
        if (!open)
            return;
        setDate(todayStr());
        setDeliverBy('');
        setCustomer(null);
        setCustQ('');
        setCompanyId('');
        setProdQ('');
        setLines([]);
        setSalesman(me());
        setRemarks('');
    }, [open]);

    // server-side search: works the same with 50 or 50,000 customers / products
    useEffect(() => {
        if (!open)
            return;
        const t = setTimeout(() => {
            api.getCustomers({ search: custQ.trim(), limit: 8 }).then((r) => setCustList(r?.success ? (Array.isArray(r.data) ? r.data : r.data?.customers || []) : [])).catch(() => { });
        }, 180);
        return () => clearTimeout(t);
    }, [custQ, open]);
    useEffect(() => {
        if (!open)
            return;
        const t = setTimeout(() => {
            api.getOrderProducts({ search: prodQ.trim(), limit: 10, customerId: customer?.id }).then((r) => setProdList(r?.success ? r.data?.products || [] : [])).catch(() => { });
        }, 180);
        return () => clearTimeout(t);
    }, [prodQ, open, customer]);

    const addProduct = (p) => {
        setLines(prev => {
            const i = prev.findIndex(l => l.product_id === p.id);
            if (i >= 0)
                return prev.map((l, j) => j === i ? { ...l, bundles: l.bundles + 1 } : l);
            return [...prev, { product_id: p.id, product_name: p.name, bundles: 1, rate: Number(p.price) || 0, unit: p.unit, stock: Number(p.stock) }];
        });
        setProdQ('');
        prodRef.current?.focus();
    };
    const patch = (i, p) => setLines(prev => prev.map((l, j) => j === i ? { ...l, ...p } : l));
    const total = lines.reduce((s, l) => s + (l.bundles || 0) * (l.rate || 0), 0);

    const submit = async () => {
        if (!customer) {
            addNotification('Pick a shop', 'Choose who placed this order.', 'warning');
            return;
        }
        const valid = lines.filter(l => l.bundles > 0);
        if (!valid.length) {
            addNotification('Add items', 'Add at least one item to the order.', 'warning');
            return;
        }
        setBusy(true);
        try {
            const r = await api.createDmsOrder({
                date, customer_id: customer.id, company_id: companyId ? Number(companyId) : undefined,
                items: valid.map(l => ({ product_id: l.product_id ? Number(l.product_id) : undefined, product_name: l.product_name || undefined, bundles: Number(l.bundles), rate: Number(l.rate) })),
                expected_delivery_date: deliverBy || undefined, remarks: remarks.trim() || undefined, salesman_name: salesman.trim() || undefined, created_by: me() || undefined,
            });
            if (r?.success) {
                addNotification('Order booked', `${r.data?.order_no} for ${customer.name} · Rs ${rs(total)}`, 'success');
                onBooked();
            }
            else
                addNotification('Could not book', r?.error || 'Please try again.', 'error');
        }
        finally {
            setBusy(false);
        }
    };

    const bal = Number(customer?.outstanding_balance) || 0;
    return (<Sheet open={open} onClose={onClose} width={620}>
      <div className="flex items-start justify-between border-b border-border/50 px-6 pb-4 pt-6">
        <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">Book an order</h2><p className="mt-0.5 text-[13px] text-muted-foreground">Write down what the shop wants. Stock is only taken out when you deliver it.</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17}/></button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        {/* customer */}
        <Field label="Shop / customer">
          {customer ? (<div className="flex items-center gap-3 rounded-2xl border border-border/70 px-3.5 py-3">
              <StaffAvatar name={customer.name} size={36}/>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{customer.name}</p>
                <p className="truncate text-[12px] text-muted-foreground">{[customer.phone, customer.address].filter(Boolean).join(' · ') || 'No phone saved'}</p>
              </div>
              <span className={cn('rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums', bal > 0 ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400')}>{bal > 0 ? `Owes Rs ${rs(bal)}` : 'Nothing owed'}</span>
              <button type="button" onClick={() => { setCustomer(null); setCustQ(''); }} className="text-[12px] font-medium text-muted-foreground hover:text-foreground">Change</button>
            </div>) : (<div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
              <input autoFocus value={custQ} onChange={e => { setCustQ(e.target.value); setCustOpen(true); }} onFocus={() => setCustOpen(true)} onBlur={() => setTimeout(() => setCustOpen(false), 150)} placeholder="Search by name, phone or area" className={cn(inputCls, 'pl-10')}/>
              {custOpen && custList.length > 0 && (<div className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl border border-border/70 bg-popover shadow-xl">
                  {custList.map(c => (<button key={c.id} type="button" onMouseDown={e => { e.preventDefault(); setCustomer(c); setCustOpen(false); }} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60">
                      <StaffAvatar name={c.name} size={28}/>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{c.name}</span><span className="block truncate text-[11.5px] text-muted-foreground">{[c.phone, c.address].filter(Boolean).join(' · ')}</span></span>
                      {Number(c.outstanding_balance) > 0 && <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-rose-600 dark:text-rose-400">owes {rs(c.outstanding_balance)}</span>}
                    </button>))}
                </div>)}
            </div>)}
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Order date"><DatePickerInput value={date} onChange={setDate} clearable={false} className="h-11 rounded-xl"/></Field>
          <Field label="Deliver by" hint="optional"><DatePickerInput value={deliverBy} onChange={setDeliverBy} min={date} placeholder="Any day" className="h-11 rounded-xl"/></Field>
          <Field label="Company" hint="optional">
            <select value={companyId} onChange={e => e.target.value === '__add' ? onManageCompanies() : setCompanyId(e.target.value ? Number(e.target.value) : '')} className={cn(inputCls, 'pr-8')}>
              <option value="">Any company</option>
              {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="__add">+ Add a company…</option>
            </select>
          </Field>
        </div>

        {/* items */}
        <div>
          <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">Items</p>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
            <input ref={prodRef} value={prodQ} onChange={e => { setProdQ(e.target.value); setProdOpen(true); }} onFocus={() => setProdOpen(true)} onBlur={() => setTimeout(() => setProdOpen(false), 150)} onKeyDown={e => { if (e.key === 'Enter' && prodList[0]) {
        e.preventDefault();
        addProduct(prodList[0]);
    } }} placeholder="Search a product to add (Enter adds the first)" className={cn(inputCls, 'pl-10')}/>
            {prodOpen && prodList.length > 0 && (<div className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-border/70 bg-popover shadow-xl">
                {prodList.map(p => (<button key={p.id} type="button" onMouseDown={e => { e.preventDefault(); addProduct(p); }} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{p.name}</span>{p.unit && <span className="block text-[11.5px] text-muted-foreground">{p.unit}</span>}</span>
                    <span className="shrink-0 text-[13px] font-medium tabular-nums">Rs {rs(p.price)}</span>
                    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', Number(p.stock) > 0 ? 'bg-muted text-foreground/70' : 'bg-rose-500/10 text-rose-600')}>{Number(p.stock) > 0 ? `${rs(p.stock)} in stock` : 'Out of stock'}</span>
                    <Plus size={15} className="shrink-0 text-muted-foreground"/>
                  </button>))}
              </div>)}
          </div>
          {lines.length === 0 ? (<div className="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-border/70 py-8 text-center">
              <PackageOpen size={22} className="text-muted-foreground"/>
              <p className="mt-2 text-[13px] text-muted-foreground">No items yet. Search above to add them.</p>
            </div>) : (<div className="mt-3 divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60">
              {lines.map((l, i) => (<div key={`${l.product_id}-${i}`} className="flex items-center gap-3 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{l.product_name}</p>
                    <p className={cn('text-[11.5px]', l.stock != null && l.bundles > l.stock ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}>
                      {l.stock != null ? (l.stock <= 0 ? 'Out of stock' : l.bundles > l.stock ? `Only ${rs(l.stock)} in stock` : `${rs(l.stock)} in stock`) : ''}{l.unit ? ` · ${l.unit}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center rounded-full border border-border/70">
                    <button type="button" onClick={() => patch(i, { bundles: Math.max(0, l.bundles - 1) })} className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground"><Minus size={13}/></button>
                    <input inputMode="decimal" value={l.bundles || ''} onChange={e => patch(i, { bundles: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 })} className="w-10 bg-transparent text-center text-[13.5px] font-semibold tabular-nums outline-none"/>
                    <button type="button" onClick={() => patch(i, { bundles: l.bundles + 1 })} className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground"><Plus size={13}/></button>
                  </div>
                  <div className="relative w-[96px]">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">Rs</span>
                    <input inputMode="decimal" value={l.rate || ''} onChange={e => patch(i, { rate: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 })} className="h-8 w-full rounded-lg border border-border/70 bg-background pl-7 pr-2 text-right text-[13px] tabular-nums outline-none focus:border-foreground/30"/>
                  </div>
                  <span className="w-[86px] text-right text-[13.5px] font-semibold tabular-nums">{rs(l.bundles * l.rate)}</span>
                  <button type="button" onClick={() => setLines(p => p.filter((_, j) => j !== i))} aria-label="Remove" className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-rose-600"><X size={14}/></button>
                </div>))}
            </div>)}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Booked by"><input value={salesman} onChange={e => setSalesman(e.target.value)} placeholder="Order booker’s name" className={inputCls}/></Field>
          <Field label="Note" hint="optional"><input value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Anything the delivery person should know" className={inputCls}/></Field>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border/50 px-6 py-4">
        <div><p className="text-[12px] text-muted-foreground">{lines.length} item{lines.length === 1 ? '' : 's'} · order total</p><p className="text-[22px] font-semibold leading-tight tracking-tight"><Money v={total}/></p></div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 rounded-full border border-border/70 px-5 text-[13.5px] font-medium">Cancel</button>
          <button type="button" disabled={busy} onClick={submit} className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-6 text-[13.5px] font-semibold text-background disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin"/> : <CheckCircle2 size={15}/>}Book order</button>
        </div>
      </div>
    </Sheet>);
}

/* ═══════════════════════════════ companies ═══════════════════════════════ */
function CompaniesSheet({ open, onClose, companies, setCompanies }) {
    const { addNotification } = useNotifications();
    const [name, setName] = useState('');
    const [contact, setContact] = useState('');
    const [phone, setPhone] = useState('');
    const [confirmId, setConfirmId] = useState(null);
    const refresh = async () => { const r = await api.getDmsCompanies().catch(() => null); if (r?.success)
        setCompanies(r.data || []); };
    const add = async (e) => {
        e.preventDefault();
        if (!name.trim())
            return;
        const r = await api.saveDmsCompany({ name: name.trim(), contact_person: contact.trim(), phone: phone.trim() }).catch((er) => ({ success: false, error: er?.message }));
        if (r?.success) {
            addNotification('Company added', `${name.trim()} saved.`, 'success');
            setName('');
            setContact('');
            setPhone('');
            refresh();
        }
        else
            addNotification('Could not save', r?.error || 'Please try again.', 'error');
    };
    const del = async (c) => {
        const r = await api.deleteDmsCompany(c.id).catch((er) => ({ success: false, error: er?.message }));
        if (r?.success) {
            setCompanies(companies.filter(x => x.id !== c.id));
            addNotification('Company removed', c.name, 'info');
        }
        else
            addNotification('Could not remove', r?.error || 'Please try again.', 'error');
        setConfirmId(null);
    };
    return (<Sheet open={open} onClose={onClose} width={460}>
      <div className="flex items-start justify-between border-b border-border/50 px-6 pb-4 pt-6">
        <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">Companies</h2><p className="mt-0.5 text-[13px] text-muted-foreground">The brands you distribute for, e.g. Unilever, Nestlé, Shan.</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17}/></button>
      </div>
      <form onSubmit={add} className="space-y-2.5 border-b border-border/50 px-6 py-5">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Company name" className={inputCls} required/>
        <div className="grid grid-cols-2 gap-2.5">
          <input value={contact} onChange={e => setContact(e.target.value)} placeholder="Contact person" className={inputCls}/>
          <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Phone" className={inputCls}/>
        </div>
        <button type="submit" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[13px] font-semibold text-background"><Plus size={15}/>Add company</button>
      </form>
      <div className="flex-1 overflow-y-auto">
        {companies.length === 0 ? <p className="px-6 py-12 text-center text-[13px] text-muted-foreground">No companies yet.</p> : (<div className="divide-y divide-border/40">
            {companies.map(c => (<div key={c.id} className="flex items-center gap-3 px-6 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-foreground/70"><Building2 size={15}/></span>
                <div className="min-w-0 flex-1"><p className="truncate text-[13.5px] font-medium">{c.name}</p>{(c.contact_person || c.phone) && <p className="truncate text-[12px] text-muted-foreground">{[c.contact_person, c.phone].filter(Boolean).join(' · ')}</p>}</div>
                {confirmId === c.id ? (<div className="flex gap-1.5">
                    <button type="button" onClick={() => setConfirmId(null)} className="h-8 rounded-full border border-border/70 px-3 text-[12px]">Keep</button>
                    <button type="button" onClick={() => del(c)} className="h-8 rounded-full bg-rose-600 px-3 text-[12px] font-semibold text-white">Remove</button>
                  </div>) : <button type="button" onClick={() => setConfirmId(c.id)} aria-label="Remove company" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-rose-600"><Trash2 size={14}/></button>}
              </div>))}
          </div>)}
      </div>
    </Sheet>);
}

/* ═══════════════════════════════ deliver → bill ═══════════════════════════════ */
function ConvertDialog({ order: o, onClose, onDone }) {
    const { addNotification } = useNotifications();
    const [pay, setPay] = useState('credit');
    const [busy, setBusy] = useState(false);
    useEffect(() => { setPay('credit'); }, [o?.id]);
    useEffect(() => {
        if (!o)
            return;
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [o, onClose]);
    const go = async () => {
        if (!o)
            return;
        setBusy(true);
        try {
            const r = await api.convertDmsOrderToSale(o.id, { paymentType: pay });
            if (r?.success) {
                addNotification('Delivered', `${o.order_no} is now bill ${r.data?.invoiceNumber || ''}. Stock and the shop’s account are updated.`, 'success');
                onDone();
            }
            else
                addNotification('Could not make the bill', r?.error || 'Please try again.', 'error');
        }
        finally {
            setBusy(false);
        }
    };
    return (<AnimatePresence>
      {o && (<div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"/>
          <motion.div role="dialog" initial={{ opacity: 0, scale: 0.97, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.3, ease: EASE }} className="relative w-full max-w-[440px] rounded-[26px] border border-border/60 bg-background p-6 shadow-2xl">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground text-background"><Truck size={18}/></span>
            <h3 className="mt-4 text-[19px] font-semibold tracking-tight">Deliver and make the bill</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">This creates a sale for {o.customer_name}, takes the items out of stock, and adds it to their account.</p>
            <div className="mt-4 rounded-2xl bg-muted/50 px-4 py-3">
              {linesOf(o).slice(0, 4).map((it, i) => <div key={i} className="flex justify-between py-0.5 text-[13px]"><span className="truncate pr-3">{it.product_name} × {it.bundles}</span><span className="tabular-nums">{rs(it.total_amount ?? it.bundles * it.rate)}</span></div>)}
              {linesOf(o).length > 4 && <p className="text-[12px] text-muted-foreground">+ {linesOf(o).length - 4} more</p>}
              <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2"><span className="text-[13px] font-medium">Bill total</span><span className="text-[18px] font-semibold"><Money v={o.total_amount}/></span></div>
            </div>
            <p className="mb-2 mt-5 text-[12px] font-medium text-muted-foreground">How is the shop paying?</p>
            <div className="grid grid-cols-2 gap-2">
              {[['credit', 'On credit', 'Add to their khata', Wallet], ['cash', 'Paid in cash', 'Full amount received', CheckCircle2]].map(([k, t, d, Icon]) => (<button key={k} type="button" onClick={() => setPay(k)} className={cn('rounded-2xl border p-3.5 text-left transition', pay === k ? 'border-foreground bg-foreground/[0.04]' : 'border-border/70 hover:border-foreground/30')}>
                  <Icon size={16} className={pay === k ? 'text-foreground' : 'text-muted-foreground'}/>
                  <p className="mt-2 text-[13.5px] font-semibold">{t}</p><p className="text-[11.5px] text-muted-foreground">{d}</p>
                </button>))}
            </div>
            <div className="mt-6 flex gap-2">
              <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full border border-border/70 text-[13.5px] font-medium">Not now</button>
              <button type="button" disabled={busy} onClick={go} className="inline-flex h-11 flex-[1.4] items-center justify-center gap-2 rounded-full bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin"/> : <ArrowRight size={15}/>}Make the bill</button>
            </div>
          </motion.div>
        </div>)}
    </AnimatePresence>);
}
