import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { format, differenceInCalendarDays } from 'date-fns';
import { parseDate as toDate } from '@/lib/customerAccount';
/** A date the records hold, or null when it can't be read. */
const parseDate = (raw) => { const d = toDate(raw); return d && !isNaN(d.getTime()) ? d : null; };
import { RefreshCw, Search, X, MessageCircle, FileText, ArrowRight, Printer, Globe, ChevronDown, ArrowDownLeft, ArrowUpRight, Loader2, CheckCircle2, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { StaffAvatar } from '../components/StaffAvatar';
import { useNotifications } from '../hooks/useNotifications';
import { cn, formatInvoiceId, formatPurchaseRef } from '../lib/utils';
import { registerInvoiceNumber } from '@/utils/receipt';
import { api } from '../api';
import { useReloadOn } from '../records';
const EASE = [0.22, 1, 0.36, 1];
const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const quietDays = (p) => { if (!p.last_activity)
    return null; const d = parseDate(p.last_activity); return d ? Math.max(0, differenceInCalendarDays(new Date(), d)) : null; };
const ago = (n) => n === null ? 'no activity recorded' : n === 0 ? 'active today' : n === 1 ? 'active yesterday' : n < 30 ? `active ${n} days ago` : n < 365 ? `quiet for ${Math.floor(n / 30)} month${Math.floor(n / 30) === 1 ? '' : 's'}` : 'quiet for over a year';
function Money({ v }) {
    return <span className="tabular-nums"><span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}
const APP_NAME = 'OsaTech POS';
async function loadShop() {
    try {
        const r = await api.getSettings();
        return r?.success && r.data ? r.data : {};
    }
    catch {
        return {};
    }
}
/** Printed page with the shop (and owner) on top and the software name at the bottom — every Loans PDF uses it. */
function docShell(o) {
    const shopName = o.shop.store_name || 'My shop';
    const owner = [o.shop.owner_full_name ? `Owner: ${o.shop.owner_full_name}` : '', o.shop.owner_mobile || o.shop.store_phone || ''].filter(Boolean).join(' · ');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(o.title)}${o.party ? ` — ${esc(o.party.name)}` : ''}</title><style>
    @page{size:A4;margin:14mm}
    *{box-sizing:border-box} body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;margin:0 auto;max-width:780px;padding:8px 4px 0;font-size:12px}
    .head{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:14px;border-bottom:2px solid #111}
    .shop{font-size:21px;font-weight:700;letter-spacing:-.01em} .small{color:#555;font-size:11.5px;line-height:1.55;margin-top:2px}
    .doc{text-align:right} .doc .t{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.12em} .doc .m{color:#666;font-size:11px;margin-top:4px}
    .party{display:flex;justify-content:space-between;gap:24px;margin:16px 0 4px;padding:12px 14px;border:1px solid #ddd;border-radius:10px}
    .party .l{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#777} .party .n{font-size:17px;font-weight:700;margin-top:2px}
    .sum{display:flex;justify-content:space-between;align-items:baseline;border-top:2px solid #111;border-bottom:1px solid #ddd;padding:12px 0;margin:14px 0} .sum b{font-size:20px} .head + .sum{border-top:0}
    table{width:100%;border-collapse:collapse;font-size:11.5px;margin-top:6px} th{text-align:left;font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:#666;border-bottom:1px solid #111;padding:6px 6px}
    td{padding:6px;border-bottom:1px solid #eee;vertical-align:top} .r{text-align:right;white-space:nowrap} .n2{color:#888;font-size:10.5px} tr.op td{background:#f6f6f6;font-weight:600}
    .foot{margin-top:26px;padding-top:10px;border-top:1px solid #ddd;display:flex;justify-content:space-between;color:#888;font-size:10.5px}
  </style></head><body>
    <div class="head">
      <div><div class="shop">${esc(shopName)}</div><div class="small">${[owner, o.shop.store_address].filter(Boolean).map(esc).join('<br>')}</div></div>
      <div class="doc"><div class="t">${esc(o.title)}</div><div class="m">${esc(o.meta)}</div></div>
    </div>
    ${o.party ? `<div class="party"><div><div class="l">${esc(o.party.label)}</div><div class="n">${esc(o.party.name)}</div><div class="small">${[o.party.phone, o.party.address].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div></div></div>` : ''}
    ${o.body}
    <div class="foot"><span>${esc(shopName)}${o.shop.owner_full_name ? ` · ${esc(o.shop.owner_full_name)}` : ''}</span><span>Made with ${APP_NAME} · ${esc(format(new Date(), 'd MMM yyyy, h:mm a'))}</span></div>
  </body></html>`;
}
const withKhata = (r) => ({ ...r, balance: (Number(r.balance) || 0) + (Number(r.khata_balance) || 0) });
export default function Loans() {
    const { addNotification } = useNotifications();
    const navigate = useNavigate();
    const [side, setSide] = useState('receivables');
    const [customers, setCustomers] = useState([]);
    const [vendors, setVendors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [age, setAge] = useState('all');
    const [q, setQ] = useState('');
    const [found, setFound] = useState(null); // server search results (any customer, not only the loaded ones)
    const [busyId, setBusyId] = useState(null);
    const [limit, setLimit] = useState(40);
    const load = useCallback(async (quiet) => {
        if (quiet !== true)
            setLoading(true);
        try {
            // Customers come sorted by what they owe — read pages until balances run out (max 10k).
            const cs = [];
            for (let page = 1; page <= 5; page++) {
                const r = await api.getCustomers({ page, limit: 2000 });
                const rows = r?.success ? r.data?.customers || [] : [];
                cs.push(...rows.map(withKhata));
                const last = rows[rows.length - 1];
                if (rows.length < 2000 || !last || (Number(last.balance) || 0) <= 0.5)
                    break;
            }
            const vs = [];
            for (let page = 1; page <= 25; page++) {
                const r = await api.getVendors({ page, limit: 200 });
                const rows = r?.success ? r.data?.vendors || (Array.isArray(r.data) ? r.data : []) : [];
                vs.push(...rows.map(withKhata));
                if (rows.length < 200)
                    break;
            }
            setCustomers(cs.filter(c => Math.abs(c.balance) > 0.5));
            setVendors(vs.filter(v => Math.abs(v.balance) > 0.5));
        }
        catch {
            addNotification('Could not load balances', 'Please try again.', 'error');
        }
        finally {
            setLoading(false);
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load]);
    // Balances follow every change on this device or the counter PCs, without the loading shimmer.
    useReloadOn(['customer', 'sale', 'customer_payment', 'sale_return', 'customer_khata', 'customer_khata_payment', 'vendor', 'purchase', 'vendor_payment', 'purchase_return', 'vendor_khata', 'vendor_khata_payment'], () => load(true));
    // Search the server too, so a customer who isn't in the loaded list can still be found.
    useEffect(() => {
        const s = q.trim();
        if (!s) {
            setFound(null);
            return;
        }
        const t = setTimeout(() => {
            const call = side === 'receivables' ? api.getCustomers({ search: s, limit: 100 }) : api.getVendors({ search: s, limit: 100 });
            call.then((r) => {
                const rows = r?.success ? (side === 'receivables' ? r.data?.customers : r.data?.vendors) || [] : [];
                setFound(rows.map(withKhata));
            }).catch(() => setFound([]));
        }, 220);
        return () => clearTimeout(t);
    }, [q, side]);
    const owedToUs = customers.reduce((s, c) => s + Math.max(0, c.balance), 0);
    const weOwe = vendors.reduce((s, v) => s + Math.max(0, v.balance), 0);
    const advances = side === 'receivables' ? customers.filter(c => c.balance < -0.5) : vendors.filter(v => v.balance < -0.5);
    const base = found ?? (side === 'receivables' ? customers : vendors);
    const list = useMemo(() => base
        .filter(p => found ? true : p.balance > 0.5)
        .filter(p => {
        if (age === 'all')
            return true;
        const d = quietDays(p);
        if (age === 'fresh')
            return d !== null && d < 30;
        if (age === 'q30')
            return d === null || d >= 30;
        return d === null || d >= 90;
    })
        .sort((a, b) => b.balance - a.balance), [base, found, age]);
    const listTotal = list.reduce((s, p) => s + Math.max(0, p.balance), 0);
    const maxBal = Math.max(1, ...list.map(p => p.balance));
    const ageCount = (a) => (side === 'receivables' ? customers : vendors).filter(p => p.balance > 0.5).filter(p => {
        const d = quietDays(p);
        return a === 'q30' ? d === null || d >= 30 : a === 'q90' ? d === null || d >= 90 : a === 'fresh' ? d !== null && d < 30 : true;
    }).length;
    const listHtml = async () => {
        const isR = side === 'receivables';
        const title = isR ? 'Customers who owe us' : 'Suppliers we owe';
        const rows = list.map((p, i) => `<tr><td class="n2">${i + 1}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.phone || '—')}</td><td>${esc(ago(quietDays(p)))}</td><td class="r"><b>Rs ${rs(p.balance)}</b></td></tr>`).join('');
        return docShell({
            title, shop: await loadShop(), party: null,
            meta: `${format(new Date(), 'd MMMM yyyy')} · ${list.length} ${isR ? 'customer' : 'supplier'}${list.length === 1 ? '' : 's'}`,
            body: `<div class="sum"><span>${isR ? 'Total they owe' : 'Total we owe'}</span><b>Rs ${rs(listTotal)}</b></div>
        <table><thead><tr><th>#</th><th>${isR ? 'Customer' : 'Supplier'}</th><th>Phone</th><th>Last activity</th><th class="r">Balance</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Nothing outstanding.</td></tr>'}</tbody></table>`,
        });
    };
    const printList = async (mode) => {
        const html = await listHtml();
        try {
            if (mode === 'pdf') {
                const r = await api.saveInvoicePdf(html);
                if (r?.success)
                    addNotification('PDF saved', 'List saved as PDF.', 'success');
            }
            else if (mode === 'browser') {
                const r = await api.printViaBrowser?.(html);
                if (r && r.success === false && r.error)
                    addNotification('Browser print', r.error, 'error');
            }
            else
                await api.printViaElectronDialog(html);
        }
        catch {
            addNotification('Print error', 'Could not open printing.', 'error');
        }
    };
    const statement = async (p) => {
        setBusyId(p.id);
        try {
            const isR = side === 'receivables';
            // One statement built in the main process from the same rules as the balance, so it always ends on what they owe.
            const [res, shop] = await Promise.all([api.getPartyStatement({ kind: isR ? 'customer' : 'vendor', id: p.id }), loadShop()]);
            if (!res?.success)
                throw new Error(res?.error || 'Could not load the account');
            const d = res.data;
            const ref = (e) => {
                if (!e.ref_id)
                    return '';
                if (isR) {
                    if (e.invoice_no != null)
                        registerInvoiceNumber(e.ref_id, e.invoice_no);
                    return formatInvoiceId(e.ref_id, e.ref_date || e.date);
                }
                return formatPurchaseRef(e.ref_id, e.ref_date || e.date);
            };
            let bal = 0;
            const rows = d.entries.map(e => {
                bal += (Number(e.debit) || 0) - (Number(e.credit) || 0);
                const r = ref(e);
                const note = [r && !String(e.note || '').includes(r) ? r : '', e.note].filter(Boolean).join(' · ');
                return `<tr><td class="r" style="text-align:left">${esc((parseDate(e.date) ? format(parseDate(e.date), 'd MMM yyyy') : ''))}</td><td>${esc(e.title)}${note ? `<div class="n2">${esc(note)}</div>` : ''}</td>
          <td class="r">${e.debit ? rs(e.debit) : ''}</td><td class="r">${e.credit ? rs(e.credit) : ''}</td><td class="r"><b>${bal < -0.5 ? `${rs(-bal)} adv` : rs(bal)}</b></td></tr>`;
            }).join('');
            const owed = Number(d.owed) || 0;
            const adv = Number(d.advance) || 0;
            const party = d.party || p;
            const html = docShell({
                title: 'Statement of account', shop,
                party: { label: isR ? 'Customer' : 'Supplier', name: party.name || p.name, phone: party.phone, address: party.address },
                meta: `${format(new Date(), 'd MMMM yyyy')} · ${d.entries.length} entr${d.entries.length === 1 ? 'y' : 'ies'}`,
                body: `<div class="sum"><span>${adv > 0.5 ? (isR ? 'Advance with us' : 'Advance with supplier') : isR ? 'They owe' : 'We owe'}</span><b>Rs ${rs(adv > 0.5 ? adv : owed)}</b></div>
          <table><thead><tr><th>Date</th><th>Details</th><th class="r">${isR ? 'Billed' : 'Bought'}</th><th class="r">${isR ? 'Received' : 'Paid'}</th><th class="r">Balance</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5">No entries.</td></tr>'}</tbody></table>`,
            });
            const r = await api.saveInvoicePdf(html);
            if (r?.success)
                addNotification('Statement saved', `${p.name}'s statement is ready.`, 'success');
            else if (r?.error && !/cancel/i.test(r.error))
                addNotification('Could not save', r.error, 'error');
        }
        catch (e) {
            addNotification('Could not make the statement', e?.message || 'Please try again.', 'error');
        }
        finally {
            setBusyId(null);
        }
    };
    const whatsapp = (p) => {
        if (!p.phone) {
            addNotification('No phone number', `Add a phone number for ${p.name} first.`, 'warning');
            return;
        }
        const clean = p.phone.replace(/[^0-9]/g, '');
        const num = clean.startsWith('0') ? '92' + clean.substring(1) : clean;
        const amt = rs(p.balance);
        const msg = side === 'receivables'
            ? `Hello ${p.name},\nThis is a gentle reminder that your pending balance is Rs ${amt}. Please clear it at your earliest convenience. Thank you!\n\nالسلام علیکم ${p.name}،\nیہ یاد دہانی ہے کہ آپ کا بقایا بیلنس ${amt} روپے ہے۔ براہ کرم جلد از جلد ادا کریں۔ شکریہ!`
            : `Hello ${p.name},\nThis is to inform you that our pending balance to you is Rs ${amt}. We will clear it soon. Thank you!\n\nالسلام علیکم ${p.name}،\nہمارا آپ کی طرف بقایا بیلنس ${amt} روپے ہے۔ ہم اسے جلد ادا کر دیں گے۔ شکریہ!`;
        window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank');
    };
    const sides = [
        { k: 'receivables', title: 'Customers owe you', v: owedToUs, n: customers.filter(c => c.balance > 0.5).length, who: 'customer', icon: ArrowDownLeft, grad: 'from-emerald-400 to-emerald-600' },
        { k: 'payables', title: 'You owe suppliers', v: weOwe, n: vendors.filter(v => v.balance > 0.5).length, who: 'supplier', icon: ArrowUpRight, grad: 'from-amber-300 to-orange-500' },
    ];
    const net = owedToUs - weOwe;
    return (<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Loans &amp; dues</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">
            {loading ? 'Adding up balances…' : <>All together you are <b className="font-semibold text-foreground">{net >= 0 ? 'owed' : 'owing'} Rs {rs(Math.abs(net))}</b> after paying suppliers.</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card px-4 text-[13px] font-medium hover:bg-muted/60"><Printer size={15}/>Print list<ChevronDown size={13} className="opacity-60"/></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => printList('system')}><Printer size={14} className="mr-2"/>Print</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => printList('browser')}><Globe size={14} className="mr-2"/>Browser print<span className="ml-auto pl-3 text-[11px] text-muted-foreground">preview first</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => printList('pdf')}><FileText size={14} className="mr-2"/>Save as PDF</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={load} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></button>
        </div>
      </motion.section>

      <section className="grid gap-3 md:grid-cols-2">
        {sides.map((c, i) => (<motion.button type="button" key={c.k} onClick={() => { setSide(c.k); setQ(''); setFound(null); setLimit(40); }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.45, ease: EASE }} className={cn('flex items-center gap-5 rounded-[24px] border p-6 text-left transition', side === c.k ? 'border-foreground/70 bg-card shadow-[0_8px_30px_-18px_rgba(0,0,0,0.35)]' : 'border-border/60 bg-card/60 hover:border-foreground/25')}>
            <span className={cn('relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-gradient-to-br text-white shadow-[0_10px_22px_-12px_rgba(0,0,0,0.6)]', c.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent"/><c.icon size={20} strokeWidth={2.1} className="relative"/>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-foreground/70">{c.title}</p>
              <p className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]">{loading ? <span className="inline-block h-8 w-40 animate-pulse rounded-lg bg-muted align-middle"/> : <Money v={c.v}/>}</p>
              <p className="text-[12.5px] text-muted-foreground">{c.n} {c.who}{c.n === 1 ? '' : 's'} with a balance</p>
            </div>
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', side === c.k ? 'bg-foreground' : 'bg-muted-foreground/25')}/>
          </motion.button>))}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-full bg-muted/70 p-0.5 max-sm:flex max-sm:w-full max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[scrollbar-width:none]">
          {[['all', 'Everyone'], ['fresh', 'Active this month'], ['q30', 'Quiet 30+ days'], ['q90', 'Quiet 90+ days']].map(([k, l]) => (<button key={k} type="button" onClick={() => { setAge(k); setLimit(40); }} className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-all', age === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
              {l}<span className="ml-1.5 text-[11.5px] tabular-nums opacity-60">{ageCount(k)}</span>
            </button>))}
        </div>
        <div className="relative max-sm:w-full">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={side === 'receivables' ? 'Find any customer' : 'Find any supplier'} className="h-10 w-[260px] max-sm:w-full max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-none focus:border-foreground/30"/>
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13}/></button>}
        </div>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[12px] text-muted-foreground">
          <span>{list.length} {side === 'receivables' ? 'customer' : 'supplier'}{list.length === 1 ? '' : 's'}{found ? ' found' : ''}</span>
          <span className="tabular-nums">{side === 'receivables' ? 'They owe' : 'You owe'} <b className="font-semibold text-foreground">Rs {rs(listTotal)}</b></span>
        </div>
        {loading ? (<div className="divide-y divide-border/40">{[0, 1, 2, 3, 4].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted"/><div className="space-y-2"><div className="h-3 w-44 rounded bg-muted"/><div className="h-2.5 w-28 rounded bg-muted"/></div></div>)}</div>) : list.length === 0 ? (<div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600"><CheckCircle2 size={22}/></span>
            <p className="mt-3 text-[14px] font-medium">{q ? 'No one found' : age !== 'all' ? 'No one in this group' : 'All settled'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{q ? 'Try another name or phone number.' : side === 'receivables' ? 'No customer owes you anything right now.' : 'You don’t owe any supplier right now.'}</p>
          </div>) : (<>
          <div className="divide-y divide-border/40">
            {list.slice(0, limit).map(p => {
                const d = quietDays(p);
                const owes = p.balance > 0.5;
                return (<div key={p.id} className="group grid grid-cols-[minmax(0,1fr)_auto] max-sm:grid-cols-1 items-center gap-4 max-sm:gap-2.5 px-5 max-sm:px-4 py-3.5 transition-colors hover:bg-muted/30 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]">
                  <div className="flex min-w-0 items-center gap-3">
                    <StaffAvatar name={p.name} size={40}/>
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{p.name}</p>
                      <p className="flex flex-wrap items-center gap-x-2 truncate text-[12px] text-muted-foreground">
                        <span>{p.phone || 'No phone'}</span>
                        <span className={cn(d !== null && d >= 90 ? 'font-medium text-rose-600 dark:text-rose-400' : d !== null && d >= 30 ? 'font-medium text-amber-600 dark:text-amber-400' : '')}>· {ago(d)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="hidden md:block">
                    <p className={cn('text-[15px] font-semibold', !owes && 'text-emerald-600 dark:text-emerald-400')}>{owes ? <Money v={p.balance}/> : p.balance < -0.5 ? <>Advance <Money v={-p.balance}/></> : 'Settled'}</p>
                    {owes && <div className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', side === 'receivables' ? 'bg-foreground/70' : 'bg-amber-500/80')} style={{ width: `${(p.balance / maxBal) * 100}%` }}/></div>}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 max-sm:pl-[52px]">
                    <span className="mr-1 text-[14px] font-semibold md:hidden max-sm:mr-auto">{owes ? `Rs ${rs(p.balance)}` : ''}</span>
                    <button type="button" onClick={() => whatsapp(p)} title="WhatsApp reminder" aria-label="WhatsApp reminder" className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 text-emerald-600 transition hover:bg-emerald-500/10"><MessageCircle size={15}/></button>
                    <button type="button" onClick={() => statement(p)} disabled={busyId === p.id} title="Statement (PDF)" aria-label="Statement PDF" className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50">{busyId === p.id ? <Loader2 size={15} className="animate-spin"/> : <FileText size={15}/>}</button>
                    <button type="button" onClick={() => navigate(side === 'receivables' ? `/customers/${p.id}` : `/vendors/${p.id}`)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[12.5px] font-semibold text-background transition hover:opacity-90">{side === 'receivables' ? 'Collect' : 'Pay'}<ArrowRight size={13}/></button>
                  </div>
                </div>);
            })}
          </div>
          {list.length > limit && (<div className="border-t border-border/50 p-3 text-center">
              <button type="button" onClick={() => setLimit(l => l + 40)} className="h-9 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted/60">Show more ({list.length - limit} left)</button>
            </div>)}
        </>)}
      </div>

      {!found && advances.length > 0 && (<p className="text-[12.5px] text-muted-foreground">
          {side === 'receivables'
            ? <>{advances.length} customer{advances.length === 1 ? ' has' : 's have'} paid you in advance (Rs {rs(advances.reduce((s, p) => s - p.balance, 0))} in total). They aren’t counted above.</>
            : <>You have paid {advances.length} supplier{advances.length === 1 ? '' : 's'} in advance (Rs {rs(advances.reduce((s, p) => s - p.balance, 0))} in total). They aren’t counted above.</>}
        </p>)}
    </div>);
}
