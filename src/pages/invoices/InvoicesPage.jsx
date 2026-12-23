import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Printer, Search, SearchX, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { DatePicker } from '@/components/form/date-picker';
import EditSaleModal from '../../components/sales/EditSaleModal';
import { receiptLines, useSaleActions, ReturnDialog, CancelSaleDialog, num, fmtDay, fmtTime } from '../../components/sales/saleActions';
import { useInvoiceRows } from '../../components/invoices/useInvoiceRows';
import BillsSummary from '../../components/invoices/BillsSummary';
import BillList from '../../components/invoices/BillList';
import BillDialog from '../../components/invoices/BillDialog';
import EditPurchaseModal from '../../desktop/pages/EditPurchaseModal';
import { useDesktopApi } from '../../desktop/records';
import { printBillList } from '../../components/invoices/printBillList';
import { PERIODS, STATUS_FILTERS, Segments, matchesStatus, periodRange } from '../../components/invoices/parts';
import { parseDate } from '@/lib/customerAccount';
import { getReceiptSettings, printInvoice, downloadInvoicePdf, buildWhatsAppLink } from '../../utils/receipt';

const TYPES = [['all', 'All'], ['sale', 'Sales'], ['purchase', 'Purchases']];

function NoBills({ filtered, search, onReset }) {
  const Icon = filtered ? SearchX : FileText;
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-muted text-muted-foreground"><Icon size={24} aria-hidden="true" /></span>
      <p className="mt-4 text-[15px] font-semibold">{filtered ? 'No bills found' : 'No bills yet'}</p>
      <p className="mt-1 max-w-[300px] text-[13px] text-muted-foreground">{!filtered ? 'Every sale and purchase you save shows up here.' : search ? `Nothing matches “${search}” with these filters.` : 'No bill matches these filters.'}</p>
      {filtered ? <button type="button" onClick={onReset} className="mt-5 h-10 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring">Show all bills</button>
        : <Link to="/sales" className="mt-5 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring">Make a sale</Link>}
    </div>
  );
}

export default function InvoicesPage() {
  const { list } = useDataStore();
  const { showToast } = useToast();
  const { user } = useAuth();
  const rows = useInvoiceRows();
  const { cancelSale, saveEdit } = useSaleActions();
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
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || ''); // links from Activity name a bill
  const q = useDeferredValue(search.trim().toLowerCase());
  const [shown, setShown] = useState(50);
  const [selectedKey, setSelectedKey] = useState(null);
  const [billOpen, setBillOpen] = useState(false);
  const [returning, setReturning] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editingPurchase, setEditingPurchase] = useState(null);
  useDesktopApi();
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);

  // Everything but the status: the totals and the counts on the status buttons come from here
  const inView = useMemo(() => {
    const [start, end] = periodRange(period, from, to);
    return rows.filter((r) => {
      if (type !== 'all' && r.kind !== type) return false;
      if (start || end) { const d = parseDate(r.date); if (!d || (start && d < start) || (end && d > end)) return false; }
      return !q || r.search.includes(q);
    });
  }, [rows, type, period, from, to, q]);
  const counts = useMemo(() => Object.fromEntries(STATUS_FILTERS.map(([k]) => [k, inView.filter((r) => matchesStatus(r, k)).length])), [inView]);
  const filtered = useMemo(() => inView.filter((r) => matchesStatus(r, status)), [inView, status]);
  useEffect(() => setShown(50), [type, status, period, from, to, q]);

  const isFiltered = type !== 'all' || status !== 'all' || period !== 'all' || !!q;
  const reset = () => { setType('all'); setStatus('all'); setPeriod('all'); setSearch(''); };
  const showOwed = (kind) => { const on = status === 'owed' && type === kind; setType(on ? 'all' : kind); setStatus(on ? 'all' : 'owed'); };

  const selected = useMemo(() => rows.find((r) => r.key === selectedKey) || null, [rows, selectedKey]);
  const at = billOpen ? filtered.findIndex((r) => r.key === selectedKey) : -1;

  const invoiceData = (r) => {
    const settings = getReceiptSettings();
    return {
      saleId: r.id, items: receiptLines(r.lines),
      subtotal: r.subtotal, discount: r.discount, total: r.total, paymentMethod: r.method || 'cash',
      settings: { ...settings, ...store },
      date: `${fmtDay(r.date)} ${fmtTime(r.date)}`, dateRaw: r.date, customerName: r.customer?.name, customerPhone: r.customer?.phone, customerAddress: r.customer?.address,
      amountPaid: r.paid, balance: r.remaining,
    };
  };

  const doCancel = async () => {
    const r = cancelling; setCancelling(null);
    if (!r) return;
    setBusy(true);
    try { await cancelSale(r); } catch (e) { showToast(e?.message || 'Could not cancel the bill', 'error'); }
    finally { setBusy(false); }
  };

  const on = {
    open: (r) => { setSelectedKey(r.key); setBillOpen(true); },
    print: (r) => printInvoice(invoiceData(r)),
    pdf: async (r) => { try { await downloadInvoicePdf(invoiceData(r)); } catch { showToast('Could not create the PDF', 'error'); } },
    whatsapp: (r) => window.open(buildWhatsAppLink(invoiceData(r)), '_blank', 'noopener,noreferrer'),
    giveBack: setReturning, edit: setEditing, editPurchase: setEditingPurchase, cancel: setCancelling,
  };

  const printList = () => printBillList(filtered, {
    storeName: store.store_name,
    label: [
      type === 'all' ? 'Sales and purchases' : type === 'sale' ? 'Sales' : 'Purchases',
      period === 'custom' ? `${from || 'start'} to ${to || 'today'}` : PERIODS.find(([k]) => k === period)[1],
      status !== 'all' && STATUS_FILTERS.find(([k]) => k === status)[1], q && `“${search.trim()}”`,
    ].filter(Boolean).join(', '),
  });

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 pb-10">
      <div className="flex gap-2.5">
        <label className="flex h-12 min-w-0 flex-1 items-center rounded-[18px] border border-border/60 bg-card pl-4 pr-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15">
          <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bill, name, phone or item" aria-label="Search bills"
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ellipsis placeholder:text-muted-foreground" />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={16} /></button>}
        </label>
        <button type="button" onClick={printList} disabled={!filtered.length} title="Print these bills, or save them as a PDF"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-[18px] border border-border/60 bg-card px-4 text-[14px] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45">
          <Printer size={17} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Print list</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <Segments label="Kind of bill" options={TYPES} value={type} onChange={setType} />
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        {period === 'custom' && (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <DatePicker value={from} onChange={(e) => setFrom(e.target.value)} placeholder="From" className="h-9 w-[138px] rounded-full bg-card" />
            to
            <DatePicker value={to} onChange={(e) => setTo(e.target.value)} placeholder="To" className="h-9 w-[138px] rounded-full bg-card" />
          </div>
        )}
      </div>

      {rows.length > 0 && <BillsSummary rows={inView} type={type} status={status} onOwed={showOwed} />}

      <section aria-label="Bills" className="overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {rows.length > 0 && (
          <div role="radiogroup" aria-label="Status" className="flex gap-1 overflow-x-auto px-3 py-3 [scrollbar-width:none]">
            {STATUS_FILTERS.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={status === k} onClick={() => setStatus(k)}
                className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', status === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                {l} <span className="ml-0.5 tabular-nums opacity-65">{counts[k].toLocaleString('en-PK')}</span>
              </button>
            ))}
          </div>
        )}
        <BillList rows={filtered} shown={shown} onMore={() => setShown((n) => n + 50)} on={on} empty={<NoBills filtered={isFiltered} search={search.trim()} onReset={reset} />} />
      </section>

      {/* The bill steps aside while one of its actions is open, then comes back with the new figures */}
      <BillDialog row={selected} open={billOpen && !!selected && !returning && !editing && !editingPurchase && !cancelling} onClose={() => setBillOpen(false)} busy={busy} on={on}
        onPrev={at > 0 ? () => setSelectedKey(filtered[at - 1].key) : undefined}
        onNext={at >= 0 && at < filtered.length - 1 ? () => setSelectedKey(filtered[at + 1].key) : undefined} />
      {returning && <ReturnDialog row={returning} onClose={() => setReturning(null)} />}
      <EditSaleModal open={!!editing} onClose={() => setEditing(null)} sale={editing?.raw} items={editing?.lines || []} products={list('product')} paid={editing?.customer ? editing.paid : 0}
        customerName={editing?.customer?.name} onSave={(payload) => saveEdit(editing, payload)} />
      {editingPurchase && <EditPurchaseModal key={editingPurchase.key} onClose={() => setEditingPurchase(null)} onSaved={() => setEditingPurchase(null)}
        purchase={{ id: num(editingPurchase.id), discount: editingPurchase.raw.discount, transport_charges: editingPurchase.raw.transport_charges, date_created: editingPurchase.date, bill_no: editingPurchase.raw.bill_no }} />}
      <CancelSaleDialog row={cancelling} onClose={() => setCancelling(null)} onConfirm={doCancel} />
    </div>
  );
}
