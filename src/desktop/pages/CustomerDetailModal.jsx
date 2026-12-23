import { useReloadOn } from '../records';
import { api } from '../api';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Phone, Mail, CreditCard, Receipt, Undo2, History,
  MessageCircle, ShoppingBag, ChevronDown, ChevronRight, Plus,
  Trash2, Check, Clock, FileText, TrendingUp, Package, BookOpen, FileDown,
  MoreVertical, Pencil, CalendarRange,
} from 'lucide-react';
import EditSaleModal from './EditSaleModal';
import CustomerAuditPanel from '../components/CustomerAuditPanel';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { DatePickerInput } from '../ui/date-picker-input';
import { cn, formatInvoiceId, formatPaymentId, owedOn } from '../lib/utils';
import { prettyRefs, primeSaleDates } from '../lib/refs';
import { useNotifications } from '../hooks/useNotifications';

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');
const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateShort = (d) =>
  new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });

function saleStatus(sale) {
  if (sale.status === 'Cancelled')
    return { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' };
  if (sale.remaining <= 0.5)
    return { label: 'Paid', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' };
  if (sale.amountPaid <= 0 && sale.writeOff <= 0)
    return { label: 'Unpaid', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400' };
  return { label: 'Partial', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' };
}

function methodBadge(m) {
  if (m === 'udhaar') return 'Udhaar';
  if (m === 'online') return 'Online';
  return 'Cash';
}

const SALES_PER_PAGE = 10;

// ─── Component ────────────────────────────────────────────────────────────────
export default function CustomerDetailModal({
  customerId,
  onClose,
  onDataChanged,
}) {
  const { addNotification } = useNotifications();
  const [data, setData] = useState(null);
  const [khataBalance, setKhataBalance] = useState(0);
  const [khataData, setKhataData] = useState([]);
  const [khataPayments, setKhataPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ledger');

  const [showWaPopup, setShowWaPopup] = useState(false);
  const [waMsg, setWaMsg] = useState('');

  const [salePeriod, setSalePeriod] = useState('weekly');

  // Lazy load invoices
  const [salesPage, setSalesPage] = useState(1);
  const [expandedSaleId, setExpandedSaleId] = useState(null);

  // Per-invoice inline payment
  const [payingSaleId, setPayingSaleId] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isSavingPay, setIsSavingPay] = useState(false);

  // Ledger tab filters + pagination
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [ledgerPage, setLedgerPage] = useState(1);

  // Ledger row detail popup
  const [ledgerSalePopup, setLedgerSalePopup] = useState(null);
  const [ledgerSaleItems, setLedgerSaleItems] = useState([]);
  const [ledgerItemsVisible, setLedgerItemsVisible] = useState(10);
  const [ledgerItemsLoading, setLedgerItemsLoading] = useState(false);
  const [ledgerPaymentPopup, setLedgerPaymentPopup] = useState(null);
  const [editSale, setEditSale] = useState(null);
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [editPayAmt, setEditPayAmt] = useState('');
  const [editPayNotes, setEditPayNotes] = useState('');
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState(null);
  const [confirmDeleteKhataPayId, setConfirmDeleteKhataPayId] = useState(null);
  const [ledgerReturnPopup, setLedgerReturnPopup] = useState(null);

  // Activity tab pagination + search
  const [activityVisible, setActivityVisible] = useState(25);
  const [activitySearch, setActivitySearch] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // WA statement sharing
  const [waSending, setWaSending] = useState(null);
  const [waImageCopied, setWaImageCopied] = useState(null); // WA number after image copy
  const [waImagePeriodPicker, setWaImagePeriodPicker] = useState(false);
  const [waImagePeriod, setWaImagePeriod] = useState('week');
  const [waImageCustomFrom, setWaImageCustomFrom] = useState('');
  const [waImageCustomTo, setWaImageCustomTo] = useState('');
  const [waImageDone, setWaImageDone] = useState(null); // WA number after successful copy

  // Statement tab state
  const [genPayAmount, setGenPayAmount] = useState('');
  const [genPayNotes, setGenPayNotes] = useState('');
  const [showPayPanel, setShowPayPanel] = useState(false);
  const [stmtPeriod, setStmtPeriod] = useState('all');
  const [isExporting, setIsExporting] = useState(false);
  const [showCustomDateRange, setShowCustomDateRange] = useState(false);
  const [customFromDate, setCustomFromDate] = useState('');
  const [customToDate, setCustomToDate] = useState('');
  const [genPayAccountId, setGenPayAccountId] = useState(null);
  const [payAccountId, setPayAccountId] = useState(null);

  // Accounts for accounting integration
  const [accounts, setAccounts] = useState([]);

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    try {
      const [detailRes, khataRes, khataPayRes, acctRes] = await Promise.all([
        api.getCustomerDetails(customerId),
        api.getCustomerKhata(customerId),
        api.getCustomerKhataAllPayments(customerId),
        api.getAccounts(),
      ]);
      if (detailRes?.success) { primeSaleDates(detailRes.data?.sales); setData(detailRes.data); }
      if (khataRes?.success) {
        const allBills = (khataRes.data || []);
        // Totals here subtract every payment, so take each bill before the credit from loose payments
        // that the bill list shows against it (credit_applied) — otherwise it would come off twice.
        const gross = (k) => Number(k.balance_due || 0) + Number(k.credit_applied || 0);
        const openBills = allBills.filter((k) => k.status !== 'closed' && gross(k) > 0);
        const total = openBills.reduce((sum, k) => sum + gross(k), 0);
        setKhataBalance(total);
        setKhataData(allBills);
      }
      if (khataPayRes?.success) setKhataPayments(khataPayRes.data || []);
      if (acctRes?.success) {
        const accts = acctRes.data?.accounts || [];
        setAccounts(accts);
        const def = accts.find((a) => a.is_default) || accts[0];
        if (def) { setGenPayAccountId(def.id); setPayAccountId(def.id); }
      }
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => { load(); }, [load]);
  // Records changed (this screen, another screen or another device): show them without a loading flash.
  useReloadOn(['customer', 'sale', 'sale_item', 'customer_payment', 'sale_return', 'customer_khata', 'customer_khata_payment', 'entity_history', 'account_txn'], () => load(true));

  useEffect(() => { setSalesPage(1); }, [salePeriod]);

  // Escape to close
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const recordPayment = async (saleId, amount) => {
    const amt = amount ?? parseFloat(saleId ? payAmount : genPayAmount);
    if (!data) return;
    if (!amt || isNaN(amt) || amt <= 0) {
      addNotification('Invalid Amount', 'Enter a positive amount.', 'warning');
      return;
    }
    if (saleId) {
      const sale = data.sales?.find((s) => s.id === saleId);
      const maxAllowed = Number(sale?.remaining || 0);
      if (maxAllowed < 0.5) { addNotification('Already Settled', 'This invoice has no remaining balance.', 'info'); return; }
      if (amt > maxAllowed + 0.01) { addNotification('Amount Too High', `Max for this invoice is ${fmtPKR(maxAllowed)}.`, 'warning'); return; }
    } else {
      const netOwed = Math.max(0, owedOn(data, khataBalance, effectiveTotalReturned));
      if (netOwed < 0.5) { addNotification('Nothing Owed', 'No outstanding balance.', 'info'); return; }
      if (amt > netOwed + 0.01) { addNotification('Amount Too High', `Outstanding balance is ${fmtPKR(netOwed)}.`, 'warning'); return; }
    }
    setIsSavingPay(true);
    try {
      const res = await api.addCustomerPayment({
        customer_id: data.customer.id,
        amount: amt,
        notes: saleId ? (payNotes || undefined) : (genPayNotes || undefined),
        sale_id: saleId || undefined,
        account_id: (saleId ? payAccountId : genPayAccountId) || undefined,
      });
      if (res?.success) {
        addNotification('Payment Recorded', `${fmtPKR(amt)} recorded`, 'success');
        if (saleId) { setPayingSaleId(null); setPayAmount(''); setPayNotes(''); }
        else { setGenPayAmount(''); setGenPayNotes(''); setShowPayPanel(false); }
        load(); onDataChanged?.();
      } else {
        addNotification('Error', res?.error || 'Payment failed', 'error');
      }
    } finally {
      setIsSavingPay(false);
    }
  };

  const deletePayment = async (paymentId) => {
    const res = await api.deleteCustomerPayment(paymentId);
    if (res?.success) { addNotification('Payment Removed', '', 'success'); load(); onDataChanged?.(); }
  };

  const deleteKhataPayment = async (paymentId) => {
    const res = await api.deleteCustomerKhataPayment(paymentId);
    if (res?.success) { addNotification('Khata Payment Removed', '', 'success'); load(); onDataChanged?.(); }
    else { addNotification('Error', res?.error || 'Failed to delete', 'error'); }
  };

  const saveEditPayment = async () => {
    const amt = parseFloat(editPayAmt);
    if (!editingPaymentId || isNaN(amt) || amt <= 0) return;
    const res = await api.editCustomerPayment({ id: editingPaymentId, amount: amt, notes: editPayNotes.trim() || undefined });
    if (res?.success) {
      addNotification('Payment Updated', fmtPKR(amt) + ' updated', 'success');
      setEditingPaymentId(null);
      setLedgerPaymentPopup(null);
      load(); onDataChanged?.();
    } else {
      addNotification('Error', res?.error || 'Update failed', 'error');
    }
  };

  const openWaPopup = () => {
    if (!data) return;
    const { customer, payments, sales } = data;
    const storeName = window.__storeName || 'Store';
    const netOwed = Math.max(0, owedOn(data, khataBalance, effectiveTotalReturned));
    const fmtAmt = (n) => 'Rs.' + Math.round(n).toLocaleString('en-PK');
    const fmtDate = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    const today = fmtDate(new Date());

    // Build a map of extra payments applied to specific invoices
    // Latest invoice
    const pmtBySale = new Map();
    for (const p of (payments || [])) {
      if (p.sale_id) pmtBySale.set(p.sale_id, (pmtBySale.get(p.sale_id) || 0) + Number(p.amount));
    }
    const latestSale = [...(sales || [])]
      .filter((s) => s.status !== 'Cancelled')
      .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())[0];
    const latestLine = latestSale
      ? (() => {
          const bill = Number(latestSale.total) || 0;
          const paid = (Number(latestSale.amount_paid) || 0) + (pmtBySale.get(latestSale.id) || 0);
          const rem  = Math.max(0, bill - paid);
          const inv  = formatInvoiceId(latestSale.id, latestSale.date_created);
          const status = rem < 0.5 ? `Settled ✓` : paid > 0.5 ? `Paid ${fmtAmt(paid)} — *Due ${fmtAmt(rem)}*` : `*Due ${fmtAmt(bill)}*`;
          return `${inv}  ${fmtDate(latestSale.date_created)}\n  Bill ${fmtAmt(bill)} | ${status}`;
        })()
      : '  No invoices';

    // Last 3 payments — reference invoice by proper ID
    const saleMap = new Map();
    for (const s of (sales || [])) saleMap.set(s.id, s.date_created);
    const recentPmts = [...(payments || [])]
      .sort((a, b) => new Date(b.date_added).getTime() - new Date(a.date_added).getTime())
      .slice(0, 3);
    const pmtBlock = recentPmts.length
      ? recentPmts.map((p) => {
          const ref = p.sale_id && saleMap.has(p.sale_id)
            ? `  ${formatInvoiceId(p.sale_id, saleMap.get(p.sale_id))}`
            : '';
          return `  • ${fmtAmt(Number(p.amount))}  (${fmtDate(p.date_added)})${ref}`;
        }).join('\n')
      : '  No payments on record';

    const lines = [
      `*${customer.name}* — ${storeName}`,
      today,
      '',
      `*Total Pending: ${fmtAmt(netOwed)}*`,
      ...(khataBalance > 0.5 ? [`  (Custom bills: ${fmtAmt(khataBalance)})`] : []),
      '',
      `Latest Invoice:`,
      latestLine,
      '',
      `Recent Payments:`,
      pmtBlock,
      '',
      netOwed > 0.5 ? `Kindly settle *${fmtAmt(netOwed)}*.` : `Account fully settled. Thank you!`,
      `— ${storeName}`,
    ].join('\n');
    setWaMsg(lines);
    setShowWaPopup(true);
  };

  const sendWhatsAppMsg = () => {
    if (!data) return;
    const raw = data.customer.phone || '';
    const num = '92' + raw.replace(/^0/, '').replace(/\D/g, '');
    api?.openExternalUrl?.(`https://wa.me/${num}?text=${encodeURIComponent(waMsg)}`);
    setShowWaPopup(false);
  };

  // ── Statement ledger useMemos (MUST be before any early return) ─────────────
  const customerLedger = useMemo(() => {
    if (!data) return [];
    const rows = [];
    const isCancelled = (s) => String(s?.status || '').toLowerCase() === 'cancelled';
    (data.sales || []).forEach((s) => {
      if (!isCancelled(s)) {
        const paid = Number(s.amount_paid) || 0;
        const tot  = Number(s.total) || 0;
        const status = (s.payment_status || '').toLowerCase();
        let subDesc;
        if (status === 'paid' || (tot > 0 && paid >= tot - 0.01)) {
          subDesc = 'Fully paid';
        } else if (status === 'partial' || (paid > 0.01 && paid < tot - 0.01)) {
          subDesc = `Partial — Rs.${paid.toLocaleString('en-PK')} paid`;
        } else {
          subDesc = 'On credit';
        }
        rows.push({ date: new Date(s.date_created), type: 'Sale', desc: formatInvoiceId(s.id, s.date_created), subDesc, debit: tot, credit: 0, paymentMethod: s.payment_method || undefined, saleId: s.id });
        // Written-off amounts are excluded from the stored balance, so the running balance must drop too.
        const writeOff = Number(s.write_off_amount) || 0;
        if (writeOff > 0.005) {
          rows.push({ date: new Date(s.date_created), type: 'Payment', desc: `Write-off — ${formatInvoiceId(s.id, s.date_created)}`, debit: 0, credit: writeOff });
        }
      }
    });
    (data.payments || []).forEach((p) => {
      let desc = prettyRefs(p.notes) || 'Payment received';
      if (p.sale_id) {
        const linkedSale = (data.sales || []).find((s) => s.id === p.sale_id);
        if (linkedSale) desc = `Payment for ${formatInvoiceId(p.sale_id, linkedSale.date_created)}`;
      }
      rows.push({ date: new Date(p.date_added), type: 'Payment', desc, debit: 0, credit: Number(p.amount) || 0, paymentDetail: p });
    });
    (data.returns || []).forEach((r) => {
      const parentSale = (data.sales || []).find((s) => s.id === r.sale_id);
      if (isCancelled(parentSale)) return; // skip: cancelled sale never added a debit
      const saleLabel = formatInvoiceId(r.sale_id, r.sale_date || parentSale?.date_created);
      // Cash handed back on a return is not credit on the account (matches the stored balance).
      const refunded = Math.min(Number(r.cash_refunded) || 0, Number(r.total_returned) || 0);
      const desc = refunded > 0.005 ? `Return – ${saleLabel} (Rs.${Math.round(refunded).toLocaleString('en-PK')} refunded in cash)` : `Return – ${saleLabel}`;
      rows.push({ date: new Date(r.date_created || r.date_returned), type: 'Return', desc, debit: 0, credit: (Number(r.total_returned) || 0) - refunded, returnDetail: r });
    });
    // Include khata bills (debit) and individual khata payments (credit with real dates)
    const khataSet = new Set(khataData.filter((k) => (k.status || '').toLowerCase() !== 'cancelled').map((k) => k.id));
    khataData.forEach((k) => {
      if ((k.status || '').toLowerCase() !== 'cancelled') {
        rows.push({ date: new Date(k.date_created), type: 'Custom Bill', desc: k.title || `Custom Bill #${k.id}`, debit: Number(k.total_amount) || 0, credit: 0 });
      }
    });
    khataPayments.forEach((p) => {
      if (khataSet.has(p.khata_id)) {
        rows.push({ date: new Date(p.date_created), type: 'Khata Payment', desc: `Payment for "${p.bill_title || `Bill #${p.khata_id}`}"${p.note ? ` — ${p.note}` : ''}`, debit: 0, credit: Number(p.amount) || 0, paymentDetail: p });
      }
    });
    rows.sort((a, b) => a.date.getTime() - b.date.getTime());
    let running = 0;
    const withBalance = rows.map(row => {
      running += row.debit - row.credit;
      return { ...row, balance: running };
    });
    return withBalance.reverse();
  }, [data, khataData, khataPayments]);

  // Returns summed from the already-filtered ledger (cancelled-sale returns excluded).
  // This avoids showing a stale data.totalReturned that includes returns for cancelled sales.
  const effectiveTotalReturned = useMemo(
    () => customerLedger.filter(r => r.type === 'Return').reduce((s, r) => s + (Number(r.returnDetail?.total_returned) || r.credit), 0),
    [customerLedger]
  );

  const LEDGER_PAGE_SIZE = 25;

  const ledgerFilteredRows = useMemo(() => {
    if (ledgerFilter === 'all') return customerLedger;
    const now = new Date();
    const cutoff = new Date(now); cutoff.setHours(0, 0, 0, 0);
    if (ledgerFilter === 'week') cutoff.setDate(cutoff.getDate() - 7);
    else if (ledgerFilter === 'month') cutoff.setDate(cutoff.getDate() - 30);
    return customerLedger.filter(r => r.date >= cutoff);
  }, [customerLedger, ledgerFilter]);

  const ledgerSearchedRows = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return ledgerFilteredRows;
    return ledgerFilteredRows.filter(row => {
      const invId = (row.type === 'Sale' || row.type === 'Return') && row.saleId
        ? formatInvoiceId(row.saleId, row.date.toISOString()).toLowerCase()
        : '';
      return (
        invId.includes(q) ||
        (row.desc ?? '').toLowerCase().includes(q) ||
        (row.subDesc ?? '').toLowerCase().includes(q) ||
        row.type.toLowerCase().includes(q) ||
        String(Math.round((row.debit || 0) + (row.credit || 0))).includes(q)
      );
    });
  }, [ledgerFilteredRows, ledgerSearch]);

  const ledgerPagedRows = useMemo(() => ledgerSearchedRows.slice(0, ledgerPage * LEDGER_PAGE_SIZE), [ledgerSearchedRows, ledgerPage]);
  const ledgerHasMore = ledgerPagedRows.length < ledgerSearchedRows.length;

  const filteredLedger = useMemo(() => {
    if (stmtPeriod === 'all') return customerLedger;
    const now = new Date();
    const cutoff = new Date(now); cutoff.setHours(0, 0, 0, 0);
    if (stmtPeriod === 'week') cutoff.setDate(cutoff.getDate() - 7);
    else if (stmtPeriod === 'month') cutoff.setDate(cutoff.getDate() - 30);
    return customerLedger.filter(r => r.date >= cutoff);
  }, [customerLedger, stmtPeriod]);

  const stmtStats = useMemo(() => {
    const _sales = ((data?.sales) || []);
    const billed  = filteredLedger.filter(r => r.type === 'Sale').reduce((s, r) => s + r.debit, 0);
    const paid    = filteredLedger.filter(r => r.type === 'Payment' || r.type === 'Khata Payment').reduce((s, r) => s + r.credit, 0);
    const ret     = filteredLedger.filter(r => r.type === 'Return').reduce((s, r) => s + r.credit, 0);
    const saleIds = new Set(filteredLedger.filter(r => r.type === 'Sale' && r.saleId != null).map(r => r.saleId));
    const discount = _sales.filter(s => saleIds.has(s.id) && s.status !== 'Cancelled').reduce((acc, s) => acc + (Number(s.discount) || 0), 0);
    return { billed, paid, ret, discount };
  }, [filteredLedger, data]);

  const openLedgerSaleDetail = async (saleId, desc) => {
    setLedgerSalePopup({ saleId, desc });
    setLedgerItemsVisible(10);
    setLedgerSaleItems([]);
    setLedgerItemsLoading(true);
    try {
      const res = await api.getSaleItems(saleId);
      if (res?.success) setLedgerSaleItems(res.data || []);
    } finally {
      setLedgerItemsLoading(false);
    }
  };

  // One source for every statement (Export, WA PDF, Copy Image): period rows plus opening/closing
  // taken from the ledger's running balance, so all three always show the same numbers.
  const statementSlice = (period, customFrom, customTo) => {
    const chrono = [...customerLedger].reverse();
    const fmtL = (d) => d.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
    let from = null, to = null, label = 'All Time';
    if (period === 'week' || period === 'month') {
      from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (period === 'week' ? 6 : 29));
      label = period === 'week' ? 'Last 7 Days' : 'Last 30 Days';
    } else if (period === 'custom' && customFrom) {
      from = new Date(`${customFrom}T00:00:00`);
      to = customTo ? new Date(`${customTo}T23:59:59.999`) : null;
      label = `${fmtL(from)} – ${fmtL(to || new Date())}`;
    }
    const before = from ? chrono.filter(r => r.date < from) : [];
    const rows = chrono.filter(r => (!from || r.date >= from) && (!to || r.date <= to));
    const opening = before.length ? before[before.length - 1].balance : 0;
    const sum = (types, k) => rows.filter(r => types.includes(r.type)).reduce((s, r) => s + (r[k] || 0), 0);
    const invoiced = sum(['Sale', 'Custom Bill'], 'debit');
    const paid = sum(['Payment', 'Khata Payment'], 'credit');
    const returned = sum(['Return'], 'credit');
    const closing = opening + rows.reduce((s, r) => s + (r.debit || 0) - (r.credit || 0), 0);
    return { rows, opening, invoiced, paid, returned, closing, label };
  };

  const waShareStatement = async (type, period = 'week', customFrom, customTo) => {
    if (!data) return;
    const { customer } = data;
    const _totalTaken    = data.totalTaken    || 0;
    const _totalPaid     = data.totalPaid     || 0;
    const _totalReturned = effectiveTotalReturned;
    if (!customer.phone && type === 'pdf') { addNotification('No Phone', "Customer doesn't have a phone number.", 'warning'); return; }
    setWaSending(type);
    try {
      const pkr = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
      const netOwed    = Math.max(0, owedOn(data, khataBalance, _totalReturned));
      const todayFmt   = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' });

      const slice = statementSlice(period, customFrom, customTo);
      const filteredRows = slice.rows;
      const periodLabel = slice.label;
      const periodPaid = slice.paid;
      const periodReturned = slice.returned;
      const balTxt = (n) => n < -0.5 ? `${pkr(Math.abs(n))} (Credit)` : pkr(Math.max(0, n));

      const ledgerRows = filteredRows;
      const rows = ledgerRows.map(row => {
        const isDebit = row.type === 'Sale' || row.type === 'Custom Bill';
        const color = row.type === 'Sale' ? '#dc2626' : row.type === 'Payment' ? '#16a34a' : row.type === 'Return' ? '#d97706' : row.type === 'Custom Bill' ? '#ea580c' : '#6b7280';
        return `<tr>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;font-weight:700;color:${color}">${row.type}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.desc}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${color}">${isDebit ? '+' : '−'}${Math.round(isDebit ? row.debit : row.credit).toLocaleString('en-PK')}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${row.balance > 0 ? '#dc2626' : '#16a34a'}">${balTxt(row.balance)}</td>
        </tr>`;
      }).join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Statement – ${customer.name}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:32px;background:#fff}
h1{font-size:22px;font-weight:900;margin-bottom:3px}.sub{color:#6b7280;font-size:11px;margin-bottom:4px}
.period-badge{display:inline-block;background:#eff6ff;color:#1d4ed8;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;padding:3px 8px;border-radius:20px;margin-bottom:20px}
.kpis{display:flex;gap:12px;margin-bottom:24px}.kpi{flex:1;border:1px solid #e5e7eb;border-radius:10px;padding:14px;text-align:center}
.kpi-lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;margin-bottom:6px}
.kpi-val{font-size:17px;font-weight:900}table{width:100%;border-collapse:collapse}
th{background:#f3f4f6;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;padding:8px 10px;text-align:left}
.footer{margin-top:24px;padding-top:12px;border-top:2px solid #e5e7eb;font-size:10px;color:#9ca3af;display:flex;justify-content:space-between}</style>
</head><body>
<h1>${customer.name}</h1>
<p class="sub">${customer.phone ? customer.phone + ' · ' : ''}${customer.address || ''} · Generated ${todayFmt}</p>
<div class="period-badge">${periodLabel}</div>
<div class="kpis">
  ${period !== 'all' ? `<div class="kpi"><div class="kpi-lbl">Opening Balance</div><div class="kpi-val">${balTxt(slice.opening)}</div></div>` : ''}
  <div class="kpi"><div class="kpi-lbl">Invoiced</div><div class="kpi-val" style="color:#dc2626">${pkr(slice.invoiced)}</div></div>
  <div class="kpi"><div class="kpi-lbl">Paid</div><div class="kpi-val" style="color:#16a34a">${pkr(periodPaid)}</div></div>
  ${periodReturned > 0 ? `<div class="kpi"><div class="kpi-lbl">Returned</div><div class="kpi-val" style="color:#d97706">${pkr(periodReturned)}</div></div>` : ''}
  <div class="kpi" style="border:2px solid ${slice.closing > 0.5 ? '#fca5a5' : '#86efac'}"><div class="kpi-lbl">Closing Balance</div><div class="kpi-val" style="color:${slice.closing > 0.5 ? '#dc2626' : '#16a34a'}">${balTxt(slice.closing)}</div></div>
</div>
<table>
  <thead><tr><th>Date</th><th>Type</th><th>Description</th><th style="text-align:right">Amount</th><th style="text-align:right">Balance</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5" style="padding:16px;text-align:center;color:#9ca3af">No transactions</td></tr>'}</tbody>
</table>
<div class="footer"><span>Generated by OsaTech POS</span><span>${filteredRows.length} transactions · Balance due today: ${pkr(netOwed)}</span></div>
</body></html>`;
      const res = await api?.saveStatementWa?.({ html, name: customer.name, type });
      if (!res?.success) { addNotification('Error', res?.error || 'Failed to generate file', 'error'); return; }
      let number = '';
      if (customer.phone) {
        number = customer.phone.replace(/[^0-9]/g, '');
        if (number.startsWith('0')) number = '92' + number.substring(1);
      }
      const label = type === 'pdf' ? 'PDF' : 'image';
      if (type === 'image' && res?.clipboard) {
        setWaImageDone(number);
        setWaImageCopied(number);
        // Modal transitions to done step — no toast needed
      } else {
        window.open(`https://wa.me/${number}`, '_blank');
        addNotification(`${label.toUpperCase()} ready — attach it!`, `File highlighted in Downloads. Switch to WhatsApp and attach it.`, 'success');
      }
    } catch (err) {
      console.error(err);
      addNotification('Error', 'Failed to generate statement.', 'error');
      setWaImagePeriodPicker(false);
    } finally {
      setWaSending(null);
    }
  };

  // ── Loading state ──
  if (loading || !data) {
    return createPortal(
      <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center">
        <div className="w-9 h-9 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
      </div>,
      document.body
    );
  }

  const { customer, sales, payments, history, totalTaken, totalPaid, balance } = data;
  // Use effectiveTotalReturned (filtered) instead of data.totalReturned to avoid cancelled-sale over-deduction
  const totalReturned = effectiveTotalReturned;

  const exportStatement = async (period = 'month', customFrom, customTo) => {
    if (!data) return;
    setIsExporting(true);
    try {
      const storeName = window.__storeName || 'OsaTech POS';
      const rawNet    = owedOn(data, khataBalance, totalReturned);
      const netOwed   = Math.max(0, rawNet);

      // Period rows + opening balance from the shared statement slice (same numbers as WA PDF / image).
      const slice = statementSlice(period, customFrom, customTo);
      const exportRows = [...slice.rows].reverse(); // newest-first
      const periodLabel = slice.label;
      const openingBalance = slice.opening;

      // Date range labels
      const chronoRows = [...exportRows].reverse(); // oldest-first for rendering
      const fromDate = chronoRows.length ? chronoRows[0].date.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() : '—';
      const toDate   = (period === 'custom' && customTo ? new Date(`${customTo}T00:00:00`) : new Date()).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
      const periodDiscount = exportRows.filter(r => r.type === 'Sale' && r.saleId != null)
        .reduce((s, r) => s + (Number((data.sales || []).find((x) => x.id === r.saleId)?.discount) || 0), 0);

      // Sale items map (saleId → items[])
      const saleMap = new Map();
      (data.sales || []).forEach((s) => saleMap.set(s.id, s));

      // ── Build table rows ───────────────────────────────────────────────────
      const fmtN   = (n) => Math.round(n).toLocaleString('en-PK');
      const fmtD   = (d)   => d.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
      let running  = openingBalance;
      let totDebit = 0, totCredit = 0;
      let tableRows = '';

      // Opening balance row
      if (Math.abs(openingBalance) > 0.5) {
        const ob = openingBalance > 0;
        tableRows += `<tr class="ob-row">
          <td>${chronoRows.length ? fmtD(chronoRows[0].date) : ''}</td>
          <td></td><td><strong>OPENING BALANCE</strong></td>
          <td></td><td></td><td></td><td></td>
          <td class="rt ${ob ? 'dr' : 'cr'}"><strong>${fmtN(Math.abs(openingBalance))} (${ob ? 'DR' : 'CR'})</strong></td>
        </tr>`;
      }

      for (const row of chronoRows) {
        const dateStr = fmtD(row.date);
        if (row.type === 'Sale' && row.saleId != null) {
          const sale  = saleMap.get(row.saleId);
          const txnId = formatInvoiceId(row.saleId, row.date instanceof Date ? row.date.toISOString() : String(row.date));
          const items = sale?.items?.length ? sale.items : [];
          if (items.length) {
            // Use the invoice total (s.total) for running balance — accounts for discounts
            const saleDebit = Number(sale?.total ?? row.debit) || 0;
            running  += saleDebit;
            totDebit += saleDebit;
            const rtC = running > 0.5 ? 'dr' : 'cr';
            const rtL = running > 0.5 ? `${fmtN(running)} (DR)` : running < -0.5 ? `${fmtN(Math.abs(running))} (CR)` : 'NIL';
            items.forEach((item, i) => {
              const qty    = Number(item.quantity) || 0;
              const price  = Number(item.price ?? item.unit_price) || 0;
              const sub    = Number(item.subtotal) || (qty * price);
              const isLast = i === items.length - 1;
              tableRows += `<tr class="inv-row${i === 0 ? ' inv-first' : ''}">
                <td>${dateStr}</td>
                <td class="txn-id">${txnId}</td>
                <td>${item.product_name || item.name || '—'}</td>
                <td class="num">${qty > 0 ? fmtN(qty) : ''}</td>
                <td class="num">${price > 0 ? fmtN(price) : ''}</td>
                <td class="num dr">${fmtN(sub)}</td>
                <td></td>
                <td class="rt ${isLast ? rtC : ''}">${isLast ? rtL : '—'}</td>
              </tr>`;
            });
            // Discount row (reference only — running already uses s.total)
            const disc = Number(sale?.discount) || 0;
            if (disc > 0.5) {
              tableRows += `<tr style="background:#fffbeb"><td>${dateStr}</td><td class="txn-id" style="color:#b45309">${txnId}</td><td style="color:#b45309;font-style:italic">↓ Invoice Discount</td><td></td><td></td><td class="num" style="color:#b45309">-${fmtN(disc)}</td><td></td><td></td></tr>`;
            }
          } else {
            // No items loaded — single invoice-total row
            const amt = Number(row.debit) || 0;
            running  += amt;
            totDebit += amt;
            tableRows += `<tr class="inv-row inv-first">
              <td>${dateStr}</td>
              <td class="txn-id">${txnId}</td>
              <td>${row.desc}</td>
              <td></td><td></td>
              <td class="num dr">${fmtN(amt)}</td>
              <td></td>
              <td class="rt dr">${fmtN(running)} (DR)</td>
            </tr>`;
          }
        } else if (row.type === 'Payment' || row.type === 'Khata Payment') {
          const pid   = row.paymentDetail?.id;
          const pDate = row.paymentDetail?.date_added || row.paymentDetail?.date_created || (row.date instanceof Date ? row.date.toISOString() : String(row.date));
          const txnId = pid ? formatPaymentId(pid, pDate) : 'CP';
          const amt   = Number(row.credit) || 0;
          running   -= amt;
          totCredit += amt;
          const rtClass = running > 0.5 ? 'dr' : 'cr';
          const rtLabel = running > 0.5 ? `${fmtN(running)} (DR)` : running < -0.5 ? `${fmtN(Math.abs(running))} (CR)` : 'NIL';
          tableRows += `<tr class="pay-row">
            <td>${dateStr}</td>
            <td class="txn-id">${txnId}</td>
            <td>${row.desc}</td>
            <td></td><td></td><td></td>
            <td class="num cr">${fmtN(amt)}</td>
            <td class="rt ${rtClass}"><strong>${rtLabel}</strong></td>
          </tr>`;
        } else if (row.type === 'Return') {
          const amt   = Number(row.credit) || 0;
          running   -= amt;
          totCredit += amt;
          const rtClass = running > 0.5 ? 'dr' : 'cr';
          const rtLabel = running > 0.5 ? `${fmtN(running)} (DR)` : running < -0.5 ? `${fmtN(Math.abs(running))} (CR)` : 'NIL';
          tableRows += `<tr class="ret-row">
            <td>${dateStr}</td>
            <td class="txn-id">RT-${String(row.saleId || 0).padStart(6,'0')}</td>
            <td>${row.desc}</td>
            <td></td><td></td><td></td>
            <td class="num" style="color:#d97706">${fmtN(amt)}</td>
            <td class="rt ${rtClass}"><strong>${rtLabel}</strong></td>
          </tr>`;
        } else if (row.type === 'Custom Bill') {
          const amt = Number(row.debit) || 0;
          running  += amt;
          totDebit += amt;
          tableRows += `<tr class="inv-row inv-first">
            <td>${dateStr}</td>
            <td class="txn-id">KB</td>
            <td>${row.desc}</td>
            <td></td><td></td>
            <td class="num dr">${fmtN(amt)}</td>
            <td></td>
            <td class="rt dr">${fmtN(running)} (DR)</td>
          </tr>`;
        }
      }

      // ── HTML template ──────────────────────────────────────────────────────
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Customer Detail Ledger – ${customer.name}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#111;background:#fff;padding:28px 32px}

/* ── Page header ── */
.page-header{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:14px}
.shop-name{font-size:22px;font-weight:900;color:#0f172a;letter-spacing:-.3px}
.shop-sub{font-size:10px;color:#64748b;margin-top:2px}

/* ── Title banner ── */
.title-banner{background:#0f172a;color:#fff;text-align:center;padding:10px 0;border-radius:6px;margin-bottom:14px}
.title-banner h1{font-size:17px;font-weight:900;letter-spacing:.5px}

/* ── Meta grid ── */
.meta{display:grid;grid-template-columns:60px 1fr 60px 1fr;gap:3px 12px;margin-bottom:14px;font-size:11px}
.meta-label{font-weight:700;color:#374151}
.meta-val{color:#111}

/* ── Table ── */
table{width:100%;border-collapse:collapse;border:1px solid #d1d5db;border-radius:4px;overflow:hidden}
thead tr{background:#0f172a;color:#fff}
thead th{padding:8px 9px;text-align:left;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;border-right:1px solid rgba(255,255,255,0.15)}
thead th:last-child{border-right:none}
thead th.num{text-align:right}
td{border-right:1px solid #e5e7eb}
td:last-child{border-right:none}

/* row types */
tr.ob-row{background:#fffbeb;font-size:11px}
tr.ob-row td{padding:7px 9px;border-bottom:2px solid #d1d5db}
tr.inv-row td{padding:6px 9px;border-bottom:1px solid #f3f4f6}
tr.inv-first{border-top:1.5px solid #d1d5db}
tr.pay-row{background:#f0fdf4}
tr.pay-row td{padding:7px 9px;border-bottom:1.5px solid #d1d5db}
tr.ret-row{background:#fffbeb}
tr.ret-row td{padding:7px 9px;border-bottom:1px solid #f3f4f6}
tr.total-row{background:#0f172a;color:#fff}
tr.total-row td{padding:8px 9px;font-weight:700;font-size:11px}

.txn-id{font-family:monospace;font-size:9.5px;color:#374151;font-weight:700;white-space:nowrap}
.num{text-align:right;font-variant-numeric:tabular-nums}
.dr{color:#dc2626}
.cr{color:#16a34a}
.rt{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rt.dr{color:#dc2626;font-weight:700}
.rt.cr{color:#16a34a;font-weight:700}

/* ── Summary KPIs ── */
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:10px;margin-bottom:16px}
.kpi{border:1px solid #e5e7eb;border-radius:8px;padding:12px;text-align:center}
.kpi-label{font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;margin-bottom:5px}
.kpi-val{font-size:16px;font-weight:900}

/* ── Footer ── */
.footer{margin-top:16px;padding-top:10px;border-top:1px solid #e5e7eb;display:flex;justify-content:space-between;font-size:9.5px;color:#9ca3af}
</style>
</head><body>

<div class="page-header">
  <div>
    <div class="shop-name">${storeName}</div>
    <div class="shop-sub">Customer Detail Ledger</div>
  </div>
  <div style="text-align:right;font-size:10px;color:#64748b">
    <div>Generated: ${new Date().toLocaleDateString('en-PK',{day:'numeric',month:'long',year:'numeric'})}</div>
    <div style="margin-top:2px">Period: ${periodLabel}</div>
  </div>
</div>

<div class="title-banner"><h1>Customer Detail Ledger</h1></div>

<div class="meta">
  <span class="meta-label">From</span><span class="meta-val">${fromDate}</span>
  <span class="meta-label">To Date:</span><span class="meta-val">${toDate}</span>
  <span class="meta-label">Customer</span><span class="meta-val"><strong>${customer.name}</strong></span>
  <span class="meta-label">City:</span><span class="meta-val">${customer.address || customer.city || '—'}</span>
</div>

<div class="kpis">
  ${period !== 'all' ? `<div class="kpi"><div class="kpi-label">Opening Balance</div><div class="kpi-val">${fmtN(Math.abs(slice.opening))}${slice.opening < -0.5 ? ' (CR)' : ''}</div></div>` : ''}
  <div class="kpi"><div class="kpi-label">Invoiced</div><div class="kpi-val" style="color:#dc2626">${fmtN(slice.invoiced)}</div></div>
  ${periodDiscount > 0.5 ? `<div class="kpi"><div class="kpi-label">Discount</div><div class="kpi-val" style="color:#7c3aed">${fmtN(periodDiscount)}</div></div>` : ''}
  <div class="kpi"><div class="kpi-label">Paid</div><div class="kpi-val" style="color:#16a34a">${fmtN(slice.paid)}</div></div>
  ${slice.returned > 0.5 ? `<div class="kpi"><div class="kpi-label">Returned</div><div class="kpi-val" style="color:#d97706">${fmtN(slice.returned)}</div></div>` : ''}
  <div class="kpi" style="border:2px solid ${slice.closing>0.5?'#fca5a5':'#86efac'}"><div class="kpi-label">Closing Balance</div><div class="kpi-val" style="color:${slice.closing>0.5?'#dc2626':'#16a34a'}">${fmtN(Math.abs(slice.closing))}${slice.closing < -0.5 ? ' (CR)' : ''}</div></div>
</div>

<table>
  <thead>
    <tr>
      <th style="width:88px">Trandate</th>
      <th style="width:84px">Transaction</th>
      <th>Memo</th>
      <th class="num" style="width:70px">Quantity</th>
      <th class="num" style="width:76px">Item Price</th>
      <th class="num" style="width:90px">Debit</th>
      <th class="num" style="width:90px">Credit</th>
      <th class="num" style="width:130px">Running Total</th>
    </tr>
  </thead>
  <tbody>
    ${tableRows}
    <tr class="total-row">
      <td colspan="5" style="font-weight:900;font-size:12px">Report Total</td>
      <td class="num">${fmtN(totDebit)}</td>
      <td class="num">${fmtN(totCredit)}</td>
      <td></td>
    </tr>
  </tbody>
</table>

<div class="footer">
  <span>Generated by OsaTech POS</span>
  <span>${chronoRows.length} transactions · ${new Date().toLocaleString('en-PK')}</span>
</div>

</body></html>`;

      await api.saveInvoicePdf(html);
    } finally {
      setIsExporting(false);
    }
  };

  const filteredSales = (() => {
    if (salePeriod === 'all') return sales;
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setHours(0, 0, 0, 0);
    if (salePeriod === 'today') { /* cutoff already start of today */ }
    else if (salePeriod === 'weekly') cutoff.setDate(cutoff.getDate() - 7);
    else if (salePeriod === 'monthly') cutoff.setDate(cutoff.getDate() - 30);
    return sales.filter(s => new Date(s.date_created) >= cutoff);
  })();

  const visibleSales = filteredSales.slice(0, salesPage * SALES_PER_PAGE);
  const hasMoreSales = visibleSales.length < filteredSales.length;
  const paidCount = sales.filter(s => s.remaining <= 0.5 && s.status !== 'Cancelled').length;
  const unpaidCount = sales.filter(s => s.remaining > 0.5 && s.status !== 'Cancelled').length;
  const totalDiscount = sales.filter(s => s.status !== 'Cancelled').reduce((acc, s) => acc + (Number(s.discount) || 0), 0);

  const portal = createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative bg-background border border-border rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150 overflow-hidden">

        {/* ── Close ── */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 w-8 h-8 rounded-xl bg-muted/70 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
        >
          <X size={15} />
        </button>

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">

          {/* ── Profile Header ── */}
          {(() => {
            const netOwed = Math.max(0, owedOn(data, khataBalance, totalReturned));
            return (
              <div className="px-8 max-sm:px-4 pt-6 max-sm:pt-4 pb-0 border-b border-border shrink-0">

                {/* Row 1: avatar + name + balance (stacked on phones) */}
                <div className="flex items-start justify-between gap-4 mb-4 pr-10 max-sm:flex-col max-sm:gap-3 max-sm:pr-0">
                  <div className="flex items-center gap-4 max-sm:gap-3 max-sm:pr-10">
                    <div className="w-14 h-14 max-sm:h-11 max-sm:w-11 rounded-2xl flex items-center justify-center text-2xl font-bold text-primary bg-primary/10 shrink-0">
                      {customer.name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-foreground leading-tight tracking-tight">{customer.name}</h2>
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1.5">
                        {customer.phone && (
                          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <Phone size={11} className="shrink-0" />{customer.phone}
                          </span>
                        )}
                        {customer.email && (
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground/70">
                            <Mail size={11} className="shrink-0" />{customer.email}
                          </span>
                        )}
                        {customer.created_at && (
                          <span className="text-xs text-muted-foreground/50">
                            Customer since {new Date(customer.created_at).toLocaleDateString('en-PK', { month: 'short', year: 'numeric' })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Balance — the one number that matters */}
                  <div className="text-right shrink-0 max-sm:text-left">
                    <p className="text-[11px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-1">
                      {netOwed > 0.5 ? 'Balance Due' : 'All Settled'}
                    </p>
                    <p className={cn(
                      'text-[2rem] font-bold tabular-nums leading-none tracking-tight',
                      netOwed > 0.5 ? 'text-foreground' : 'text-emerald-500 dark:text-emerald-400'
                    )}>
                      {fmtPKR(netOwed)}
                    </p>
                    {netOwed <= 0.5 && (
                      <p className="text-xs text-emerald-500 dark:text-emerald-400 mt-1">Account cleared ✓</p>
                    )}
                  </div>
                </div>

                {/* Row 2: key stats + WhatsApp button */}
                <div className="flex items-center justify-between gap-4 pb-4 max-sm:gap-2">
                  <div className="flex min-w-0 items-center gap-6 max-sm:gap-4 max-sm:overflow-x-auto max-sm:whitespace-nowrap max-sm:[scrollbar-width:none]">
                    <div>
                      <p className="text-[11px] text-muted-foreground/60 mb-0.5">Total Sales</p>
                      <p className="text-sm font-bold tabular-nums">{fmtPKR(totalTaken + khataBalance)}</p>
                    </div>
                    <div className="w-px h-7 bg-border/70" />
                    <div>
                      <p className="text-[11px] text-muted-foreground/60 mb-0.5">Paid</p>
                      <p className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)}</p>
                    </div>
                    {totalReturned > 0.5 && (
                      <>
                        <div className="w-px h-7 bg-border/70" />
                        <div>
                          <p className="text-[11px] text-muted-foreground/60 mb-0.5">Returned</p>
                          <p className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">{fmtPKR(totalReturned)}</p>
                        </div>
                      </>
                    )}
                    <div className="w-px h-7 bg-border/70" />
                    <div>
                      <p className="text-[11px] text-muted-foreground/60 mb-0.5">Invoices</p>
                      <p className="text-sm font-bold">
                        {sales.length}
                        {sales.length > 0 && (
                          <span className="text-muted-foreground/50 font-normal text-xs ml-1">({paidCount} paid)</span>
                        )}
                      </p>
                    </div>
                    {totalDiscount > 0.5 && (
                      <>
                        <div className="w-px h-7 bg-border/70" />
                        <div>
                          <p className="text-[11px] text-muted-foreground/60 mb-0.5">Total Discount</p>
                          <p className="text-sm font-bold tabular-nums text-violet-600 dark:text-violet-400">{fmtPKR(totalDiscount)}</p>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {customer.phone && (
                      <button
                        onClick={openWaPopup}
                        className="h-8 px-3 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <MessageCircle size={13} /> WhatsApp
                      </button>
                    )}
                  </div>
                </div>

              </div>
            );
          })()}

          <Tabs value={tab} onValueChange={setTab} className="flex flex-col flex-1 min-h-0 overflow-hidden">

              {/* Tab bar — underline style */}
              <div className="border-b border-border px-6 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:px-2 pt-1 pb-0 shrink-0">
                <TabsList className="h-auto bg-transparent p-0 gap-0 border-none">
                  <TabsTrigger value="ledger" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <BookOpen size={12} /> Ledger
                  </TabsTrigger>
                  <TabsTrigger value="statement" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <TrendingUp size={12} /> Statement
                  </TabsTrigger>
                  <TabsTrigger value="invoices" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <Receipt size={12} /> Invoices
                    {sales.length > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {sales.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="payments" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <CreditCard size={12} /> Payments
                    {payments.length > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {payments.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="returns" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <Undo2 size={12} /> Returns
                    {data.returns.length > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {data.returns.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="activity" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <History size={12} /> Activity
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* ── LEDGER ── */}
              <TabsContent value="ledger" className="flex-1 overflow-y-auto m-0">
                {(() => {
                  const netOwed  = Math.max(0, owedOn(data, khataBalance, totalReturned));
                  const afterPay = Math.max(0, netOwed - Number(genPayAmount || 0));
                  return (
                    <div className="p-5 max-sm:p-3 space-y-4">

                      {/* ── Balance + Record Payment ── */}
                      <div className="rounded-2xl overflow-hidden border border-border bg-card shadow-sm">
                        {/* Balance header */}
                        <div className={cn(
                          'px-5 py-4 flex items-center justify-between gap-4 max-sm:flex-wrap max-sm:px-4',
                          netOwed > 0.5 ? 'bg-rose-500/5 border-b border-rose-500/15' : 'bg-emerald-500/5 border-b border-emerald-500/15'
                        )}>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-0.5">Balance Due</p>
                            <p className={cn('text-3xl max-sm:text-[1.6rem] whitespace-nowrap font-black tabular-nums leading-none', netOwed > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                              {fmtPKR(netOwed)}
                            </p>
                            {netOwed <= 0.5 && <p className="text-[11px] text-emerald-600 font-medium mt-1">Account cleared</p>}
                          </div>
                          <button
                            onClick={() => setShowPayPanel(v => !v)}
                            className={cn(
                              'shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all',
                              showPayPanel
                                ? 'bg-muted text-muted-foreground border border-border'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            )}
                          >
                            <CreditCard size={14} />
                            {showPayPanel ? 'Cancel' : 'Record Payment'}
                          </button>
                        </div>

                        {/* Payment panel */}
                        {showPayPanel && (
                          <div className="px-5 py-4 border-b border-border bg-emerald-500/3 space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Amount (PKR)</label>
                                <Input type="number" placeholder="Enter amount" value={genPayAmount}
                                  onChange={e => setGenPayAmount(e.target.value)} className="h-9 font-semibold" autoFocus />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Account</label>
                                <select value={genPayAccountId ?? ''} onChange={e => setGenPayAccountId(Number(e.target.value) || null)}
                                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-ring">
                                  {accounts.length === 0 && <option value="">No accounts</option>}
                                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                </select>
                              </div>
                            </div>
                            <Input placeholder="Notes (optional, e.g. by hand / bank transfer)" value={genPayNotes} onChange={e => setGenPayNotes(e.target.value)} className="h-9" />
                            {genPayAmount && Number(genPayAmount) > 0 && (
                              <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
                                <span>Remaining after this payment:</span>
                                <span className={cn('font-bold tabular-nums', afterPay > 0.5 ? 'text-rose-600' : 'text-emerald-600')}>{fmtPKR(afterPay)}</span>
                              </div>
                            )}
                            <button
                              disabled={isSavingPay || !genPayAmount || Number(genPayAmount) <= 0}
                              onClick={() => recordPayment(undefined, parseFloat(genPayAmount))}
                              className="w-full h-9 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-30 transition-all flex items-center justify-center gap-2"
                            >
                              <Check size={14} /> {isSavingPay ? 'Saving…' : `Save ${genPayAmount ? fmtPKR(Number(genPayAmount)) : 'Payment'}`}
                            </button>
                          </div>
                        )}

                        {/* Totals breakdown */}
                        <div className="divide-y divide-border/60">
                          {[
                            ...(totalDiscount > 0.5 ? [{ label: 'Total Discount', value: totalDiscount, color: 'text-violet-600 dark:text-violet-400', prefix: '− ' }] : []),
                            { label: 'Total Paid',     value: totalPaid,                 color: 'text-emerald-600 dark:text-emerald-400', prefix: '− ' },
                            ...(totalReturned > 0.5 ? [{ label: 'Returns', value: totalReturned, color: 'text-amber-600 dark:text-amber-400', prefix: '− ' }] : []),
                            ...((data.totalRefunded || 0) > 0.5 ? [{ label: 'Cash paid back on returns', value: data.totalRefunded, color: 'text-muted-foreground', prefix: '+ ' }] : []),
                            ...((data.totalWrittenOff || 0) > 0.5 ? [{ label: 'Written off', value: data.totalWrittenOff, color: 'text-muted-foreground', prefix: '− ' }] : []),
                            { label: 'Balance Due',    value: netOwed,                   color: netOwed > 0.5 ? 'text-rose-600 dark:text-rose-400 font-black' : 'text-emerald-600 dark:text-emerald-400 font-black', prefix: '= ' },
                          ].map((row, i) => (
                            <div key={i} className={cn('flex items-center justify-between px-5 py-2.5', row.prefix === '= ' && 'bg-muted/30')}>
                              <span className="text-xs text-muted-foreground">{row.label}</span>
                              <span className={cn('text-xs tabular-nums font-semibold', row.color)}>
                                {row.prefix}{fmtPKR(row.value)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* ── Running Ledger Table ── */}
                      <div className="rounded-2xl border border-border overflow-hidden">
                        {/* Header + filter */}
                        <div className="px-5 py-3 border-b border-border bg-muted/20">
                          <div className="flex items-center justify-between mb-2.5 max-sm:flex-col max-sm:items-start max-sm:gap-2">
                            <p className="text-xs font-bold text-foreground">All Transactions</p>
                            <div className="flex items-center gap-1.5 max-sm:flex-wrap">
                              <p className="text-[10px] text-muted-foreground">
                                {ledgerSearch.trim()
                                  ? `${ledgerSearchedRows.length} results`
                                  : ledgerFilter !== 'all'
                                    ? `${ledgerFilteredRows.length} of ${customerLedger.length} entries`
                                    : `${customerLedger.length} entries`}
                              </p>
                              {customer.phone && (
                                <button
                                  onClick={() => waShareStatement('pdf', 'all')}
                                  disabled={waSending !== null || customerLedger.length === 0}
                                  title="Send PDF statement via WhatsApp"
                                  className="h-7 px-2 text-[10px] font-bold rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors disabled:opacity-40 flex items-center gap-1"
                                >
                                  {waSending === 'pdf' ? '⏳' : '📄'} WA PDF
                                </button>
                              )}
                              {waImageCopied ? (
                                <button
                                  onClick={() => { window.open(`https://wa.me/${waImageCopied}`, '_blank'); setWaImageCopied(null); }}
                                  title="Open WhatsApp and paste the image with Ctrl+V"
                                  className="h-7 px-2 text-[10px] font-bold rounded-md bg-emerald-500 text-white hover:bg-emerald-600 transition-colors flex items-center gap-1 animate-pulse"
                                >
                                  Open WhatsApp
                                </button>
                              ) : (
                                <button
                                  onClick={() => { setWaImagePeriod('week'); setWaImageCustomFrom(''); setWaImageCustomTo(''); setWaImageDone(null); setWaImagePeriodPicker(true); }}
                                  disabled={waSending !== null || customerLedger.length === 0}
                                  title="Copy image statement to clipboard for WhatsApp"
                                  className="h-7 px-2 text-[10px] font-bold rounded-md border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950 transition-colors disabled:opacity-40 flex items-center gap-1"
                                >
                                  {waSending === 'image' ? '⏳' : '📋'} Copy Image
                                </button>
                              )}
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={isExporting || customerLedger.length === 0}
                                    className="h-7 px-2.5 text-[10px] font-bold gap-1.5 border-border/60 hover:bg-muted"
                                  >
                                    <FileDown size={11} />
                                    {isExporting ? 'Exporting…' : 'Export Statement'}
                                    <ChevronDown size={10} />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48" style={{ zIndex: 20000 }}>
                                  <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Period</DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => exportStatement('week')} className="text-xs gap-2 cursor-pointer">
                                    <span className="text-muted-foreground">📅</span> Last 7 Days
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => exportStatement('month')} className="text-xs gap-2 cursor-pointer">
                                    <span className="text-muted-foreground">🗓️</span> Last 30 Days
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => { setCustomFromDate(''); setCustomToDate(''); setShowCustomDateRange(true); }} className="text-xs gap-2 cursor-pointer font-semibold">
                                    <CalendarRange size={12} className="text-muted-foreground" /> Custom Date Range…
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 bg-background/60 rounded-xl p-0.5">
                            {(['today', 'week', 'month', 'all']).map(f => (
                              <button
                                key={f}
                                onClick={() => { setLedgerFilter(f); setLedgerPage(1); }}
                                className={cn(
                                  'flex-1 px-2 py-1.5 rounded-lg text-[10px] font-semibold transition-all',
                                  ledgerFilter === f
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                                )}
                              >
                                {f === 'today' ? 'Today' : f === 'week' ? 'Week' : f === 'month' ? 'Month' : 'All'}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2">
                            <Input
                              placeholder="Search by invoice, amount, type, or note…"
                              value={ledgerSearch}
                              onChange={e => { setLedgerSearch(e.target.value); setLedgerPage(1); }}
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>

                        {customerLedger.length === 0 ? (
                          <div className="py-12 text-center text-muted-foreground">
                            <FileText size={28} className="mx-auto mb-2 opacity-20" />
                            <p className="text-xs">No transactions yet</p>
                          </div>
                        ) : ledgerSearchedRows.length === 0 ? (
                          <div className="py-10 text-center text-muted-foreground">
                            <FileText size={24} className="mx-auto mb-2 opacity-20" />
                            <p className="text-xs">{ledgerSearch.trim() ? 'No matching transactions' : 'No transactions in this period'}</p>
                          </div>
                        ) : (
                          <>
                          <div className="divide-y divide-border/50">
                            {ledgerPagedRows.map((row, idx) => {
                              const isDebit  = row.type === 'Sale' || row.type === 'Custom Bill';
                              const typeColor = row.type === 'Sale' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                : row.type === 'Custom Bill' ? 'bg-orange-500/10 text-orange-700 dark:text-orange-400'
                                : row.type === 'Return' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
                              const timeStr = row.date.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', hour12: true });
                              const isSaleRow = row.type === 'Sale' && row.saleId != null;
                              const isPaymentRow = (row.type === 'Payment' || row.type === 'Khata Payment') && row.paymentDetail != null;
                              const isReturnRow  = row.type === 'Return' && row.returnDetail != null;
                              const isClickable = isSaleRow || isPaymentRow || isReturnRow;
                              return (
                                <div
                                  key={idx}
                                  className={cn('flex items-center gap-3 px-5 py-3 hover:bg-muted/20 transition-colors', isClickable && 'cursor-pointer')}
                                  onClick={isSaleRow ? () => openLedgerSaleDetail(row.saleId, row.desc) : isPaymentRow ? () => setLedgerPaymentPopup(row.paymentDetail) : isReturnRow ? () => setLedgerReturnPopup(row.returnDetail) : undefined}
                                >
                                  <div className="shrink-0 text-center w-14">
                                    <p className="text-[10px] font-bold text-foreground leading-tight">{row.date.getDate()} {row.date.toLocaleDateString(undefined, { month: 'short' })}</p>
                                    <p className="text-[10px] text-muted-foreground/55 leading-none">{row.date.getFullYear()}</p>
                                    <p className="text-[10px] font-semibold text-primary/60 leading-none mt-0.5">{timeStr}</p>
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1 flex-wrap mb-0.5">
                                      <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full', typeColor)}>{row.type}</span>
                                      {row.paymentMethod && (
                                        <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full',
                                          row.paymentMethod === 'check' ? 'bg-purple-500/10 text-purple-700 dark:text-purple-400' :
                                          row.paymentMethod === 'online' ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400' :
                                          'bg-slate-500/10 text-slate-600 dark:text-slate-400'
                                        )}>
                                          {row.paymentMethod === 'check' ? 'Check' : row.paymentMethod === 'online' ? 'Online' : 'Cash'}
                                        </span>
                                      )}
                                      {isSaleRow && <span className="text-[10px] text-primary/60 font-medium">tap for items</span>}
                                      {isPaymentRow && <span className="text-[10px] text-primary/60 font-medium">tap for details</span>}
                                      {isReturnRow && <span className="text-[10px] text-amber-500/80 font-medium">tap for details</span>}
                                    </div>
                                    <span className="text-xs text-muted-foreground">{row.desc}</span>
                                    {row.subDesc && (
                                      <p className="text-[10px] text-muted-foreground/55 mt-0.5">{row.subDesc}</p>
                                    )}
                                  </div>
                                  {isDebit ? (
                                    <div className="text-right shrink-0">
                                      <p className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">+{fmtPKR(row.debit)}</p>
                                    </div>
                                  ) : (
                                    <div className="text-right shrink-0">
                                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">−{fmtPKR(row.credit)}</p>
                                    </div>
                                  )}
                                  <div className="text-right shrink-0 w-24 border-l border-border/40 pl-3">
                                    <p className="text-[10px] text-muted-foreground/60 font-semibold uppercase tracking-wide">Balance</p>
                                    <p className={cn('text-xs font-bold tabular-nums', row.balance > 0.5 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400')}>
                                      {row.balance < -0.5 ? '(Credit)' : fmtPKR(row.balance)}
                                    </p>
                                  </div>
                                  {isSaleRow && (
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <button
                                          className="shrink-0 p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                          onClick={e => e.stopPropagation()}
                                        >
                                          <MoreVertical size={14} />
                                        </button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" className="w-40" style={{ zIndex: 20000 }}>
                                        <DropdownMenuItem
                                          className="text-xs gap-2 cursor-pointer"
                                          onClick={e => { e.stopPropagation(); setEditSale({ id: row.saleId, discount: 0, date_created: row.date.toISOString() }); }}
                                        >
                                          <Pencil size={12} /> Edit Invoice
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {ledgerHasMore && (
                            <div className="px-5 py-3 border-t border-border/40 flex items-center justify-between bg-muted/10">
                              <p className="text-[10px] text-muted-foreground">
                                Showing {ledgerPagedRows.length} of {ledgerFilteredRows.length}
                              </p>
                              <button
                                onClick={() => setLedgerPage(p => p + 1)}
                                className="text-xs font-semibold text-primary hover:underline"
                              >
                                Load {Math.min(LEDGER_PAGE_SIZE, ledgerFilteredRows.length - ledgerPagedRows.length)} more
                              </button>
                            </div>
                          )}
                          </>
                        )}
                      </div>

                    </div>
                  );
                })()}
              </TabsContent>

              {/* ── STATEMENT ── */}
              <TabsContent value="statement" className="flex-1 overflow-y-auto m-0">
                <div className="p-6 max-sm:p-3 space-y-5">

                  {/* ── Balance hero ── */}
                  {(() => {
                    const totalOwed = Math.max(0, owedOn(data, khataBalance, totalReturned));
                    const afterPay = Math.max(0, totalOwed - Number(genPayAmount || 0));
                    return (
                      <div className="rounded-2xl border border-border bg-card p-5 max-sm:p-4">
                        <div className="flex items-start justify-between gap-4 max-sm:flex-wrap">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">Total Outstanding</p>
                            <p className={cn('text-[2.2rem] font-black tabular-nums leading-none tracking-tight', totalOwed > 0.5 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400')}>
                              {fmtPKR(totalOwed)}
                            </p>
                            <p className="text-[10px] text-muted-foreground/70 mt-2 tabular-nums">
                              {fmtPKR(totalTaken + khataBalance)} billed
                              {totalPaid > 0 && <> · <span className="text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)} paid</span></>}
                            </p>
                          </div>
                          <button
                            onClick={() => setShowPayPanel(v => !v)}
                            className={cn(
                              'shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all',
                              showPayPanel
                                ? 'bg-muted text-muted-foreground border border-border'
                                : 'bg-foreground text-background hover:opacity-90'
                            )}
                          >
                            <CreditCard size={15} />
                            {showPayPanel ? 'Cancel' : 'Record Payment'}
                          </button>
                        </div>

                        {/* Payment panel — inline */}
                        {showPayPanel && (
                          <div className="mt-4 pt-4 border-t border-border space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Amount (PKR)</label>
                                <Input
                                  type="number"
                                  placeholder="Enter amount"
                                  value={genPayAmount}
                                  onChange={e => setGenPayAmount(e.target.value)}
                                  className="h-9 font-semibold"
                                  autoFocus
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Account</label>
                                <select
                                  value={genPayAccountId ?? ''}
                                  onChange={e => setGenPayAccountId(Number(e.target.value) || null)}
                                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                                >
                                  {accounts.length === 0 && <option value="">No accounts</option>}
                                  {accounts.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Notes (optional)</label>
                              <Input
                                placeholder="Notes…"
                                value={genPayNotes}
                                onChange={e => setGenPayNotes(e.target.value)}
                                className="h-9"
                              />
                            </div>
                            {genPayAmount && Number(genPayAmount) > 0 && totalOwed > 0.5 && (
                              <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
                                <span>{fmtPKR(totalOwed)} → after payment →</span>
                                <span className={cn('font-bold', afterPay > 0.5 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400')}>
                                  {fmtPKR(afterPay)}
                                </span>
                              </div>
                            )}
                            <button
                              disabled={isSavingPay || !genPayAmount || Number(genPayAmount) <= 0}
                              onClick={() => recordPayment(undefined, parseFloat(genPayAmount))}
                              className="w-full h-9 rounded-xl bg-foreground text-background text-sm font-semibold hover:opacity-90 disabled:opacity-30 transition-all flex items-center justify-center gap-2"
                            >
                              <Check size={14} />
                              {isSavingPay ? 'Saving…' : `Confirm ${genPayAmount ? fmtPKR(Number(genPayAmount)) : 'Payment'}`}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ── Stats row ── */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Billed',   value: stmtStats.billed,    count: `${filteredLedger.filter(r => r.type === 'Sale').length} invoices`,   accent: 'text-foreground',                               border: 'border-border/60' },
                      { label: 'Discount', value: stmtStats.discount,   count: 'applied to invoices',                                                accent: 'text-violet-600 dark:text-violet-400',          border: 'border-violet-500/20' },
                      { label: 'Paid',     value: stmtStats.paid,       count: `${filteredLedger.filter(r => r.type === 'Payment' || r.type === 'Khata Payment').length} payments`, accent: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-500/20' },
                      { label: 'Returned', value: stmtStats.ret,        count: `${filteredLedger.filter(r => r.type === 'Return').length} returns`,   accent: 'text-amber-600 dark:text-amber-400',            border: 'border-amber-500/20' },
                    ].filter(s => s.label !== 'Discount' || stmtStats.discount > 0.5).map(s => (
                      <div key={s.label} className={cn('rounded-xl border px-4 py-3', s.border)}>
                        <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">{s.label}</p>
                        <p className={cn('text-base font-black tabular-nums', s.accent)}>{fmtPKR(s.value)}</p>
                        <p className="text-[10px] text-muted-foreground/60 mt-1">{s.count}</p>
                      </div>
                    ))}
                  </div>

                  {/* ── Period filter + export ── */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1 bg-muted/40 rounded-xl p-1">
                      {(['today', 'week', 'month', 'all']).map(p => (
                        <button
                          key={p}
                          onClick={() => setStmtPeriod(p)}
                          className={cn(
                            'px-3 py-1 rounded-lg text-[11px] font-semibold transition-all',
                            stmtPeriod === p
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {p === 'today' ? 'Today' : p === 'week' ? 'Week' : p === 'month' ? 'Month' : 'All'}
                        </button>
                      ))}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" disabled={isExporting || customerLedger.length === 0} className="h-7 px-2.5 text-[10px] font-bold gap-1.5 border-border/60 hover:bg-muted">
                          <FileDown size={11} />
                          {isExporting ? 'Exporting…' : 'Export PDF'}
                          <ChevronDown size={10} />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48" style={{ zIndex: 20000 }}>
                        <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Period</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => exportStatement('week')} className="text-xs gap-2 cursor-pointer">
                          <span className="text-muted-foreground">📅</span> Last 7 Days
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportStatement('month')} className="text-xs gap-2 cursor-pointer">
                          <span className="text-muted-foreground">🗓️</span> Last 30 Days
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => { setCustomFromDate(''); setCustomToDate(''); setShowCustomDateRange(true); }} className="text-xs gap-2 cursor-pointer font-semibold">
                          <CalendarRange size={12} className="text-muted-foreground" /> Custom Date Range…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* ── Ledger feed ── */}
                  {filteredLedger.length === 0 ? (
                    <EmptyState icon={<TrendingUp size={36} />} text={customerLedger.length === 0 ? 'No transactions yet' : 'No transactions in this period'} />
                  ) : (
                    <div className="rounded-2xl border border-border overflow-hidden">
                      {filteredLedger.map((row, idx) => {
                        const prevBalance = idx < filteredLedger.length - 1 ? filteredLedger[idx + 1].balance : 0;
                        const isSale       = row.type === 'Sale';
                        const isReturn     = row.type === 'Return';
                        const isCustomBill = row.type === 'Custom Bill';
                        const isDebit      = isSale || isCustomBill;
                        const amt          = isDebit ? row.debit : row.credit;
                        const accentColor  = isSale ? 'bg-rose-500' : isReturn ? 'bg-amber-500' : isCustomBill ? 'bg-orange-500' : 'bg-emerald-500';
                        const amtColor     = isDebit ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400';
                        return (
                          <div key={idx} className="flex gap-0 border-b border-border/50 last:border-0 hover:bg-muted/20 transition-colors">
                            {/* Accent stripe */}
                            <div className={cn('w-[3px] shrink-0', accentColor)} />

                            <div className="flex-1 px-4 py-3.5">
                              {/* Top row: type + date + prev balance */}
                              <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-black uppercase tracking-wide text-muted-foreground/60">
                                    {isSale ? 'Invoice' : isReturn ? 'Return' : isCustomBill ? 'Custom Bill' : 'Payment'}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground/55">
                                    {row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                  </span>
                                </div>
                                <span className="text-[10px] text-muted-foreground/60">
                                  prev <span className="font-semibold tabular-nums">{prevBalance < -0.5 ? 'Credit' : fmtPKR(prevBalance).replace('PKR ', '')}</span>
                                </span>
                              </div>

                              {/* Middle row: description + amount */}
                              <div className="flex items-end justify-between gap-3">
                                <p className="text-sm font-semibold text-foreground truncate max-w-[280px] leading-snug">
                                  {row.desc}
                                </p>
                                <p className={cn('text-lg font-black tabular-nums leading-none shrink-0', amtColor)}>
                                  {isDebit ? '+' : '−'}{Math.round(amt).toLocaleString('en-PK')}
                                </p>
                              </div>

                              {/* Bottom row: balance after */}
                              <div className="flex items-center justify-end mt-1.5">
                                <span className="text-[10px] text-muted-foreground/60 mr-1.5">balance →</span>
                                <span className={cn('text-xs font-bold tabular-nums', row.balance > 0.5 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400')}>
                                  {row.balance < -0.5 ? 'Credit' : fmtPKR(row.balance)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* ── INVOICES ── */}
              <TabsContent value="invoices" className="flex-1 overflow-y-auto m-0 p-5 max-sm:p-3 space-y-3">
                {/* Period summary stats */}
                {sales.length > 0 && (() => {
                  const activeSales = filteredSales.filter(s => s.status !== 'Cancelled');
                  const iBilled    = activeSales.reduce((s, v) => s + v.total, 0);
                  const iDiscount  = activeSales.reduce((s, v) => s + (Number(v.discount) || 0), 0);
                  const iPaid      = activeSales.reduce((s, v) => s + v.amountPaid, 0);
                  const iRemaining = activeSales.reduce((s, v) => s + Math.max(0, v.remaining), 0);
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-1">
                      {[
                        { label: 'Billed',    val: iBilled,    cls: 'text-foreground',                           bcls: 'border-border/60' },
                        ...(iDiscount > 0.5 ? [{ label: 'Discount', val: iDiscount, cls: 'text-violet-600 dark:text-violet-400', bcls: 'border-violet-500/20' }] : []),
                        { label: 'Paid',      val: iPaid,      cls: 'text-emerald-600 dark:text-emerald-400',    bcls: 'border-emerald-500/20' },
                        { label: 'Remaining', val: iRemaining, cls: iRemaining > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400', bcls: iRemaining > 0.5 ? 'border-rose-500/20' : 'border-emerald-500/20' },
                      ].map(t => (
                        <div key={t.label} className={cn('rounded-xl border px-3 py-2', t.bcls)}>
                          <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70 mb-0.5">{t.label}</p>
                          <p className={cn('text-sm font-black tabular-nums', t.cls)}>{fmtPKR(t.val)}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Period filter */}
                <div className="flex items-center gap-1.5 pb-2 border-b border-border/60">
                  {(['weekly', 'monthly', 'today', 'all']).map(p => (
                    <button
                      key={p}
                      onClick={() => setSalePeriod(p)}
                      className={cn(
                        'px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors',
                        salePeriod === p
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      )}
                    >
                      {p === 'weekly' ? 'This Week' : p === 'monthly' ? 'This Month' : p === 'today' ? 'Today' : 'All Time'}
                    </button>
                  ))}
                  {salePeriod !== 'all' && filteredSales.length !== sales.length && (
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {filteredSales.length} of {sales.length}
                    </span>
                  )}
                </div>
                {filteredSales.length === 0 ? (
                  <EmptyState icon={<Receipt size={36} />} text={sales.length === 0 ? 'No invoices yet' : 'No invoices in this period'} />
                ) : (
                  <>
                    {/* Column header */}
                    <div className="hidden md:grid grid-cols-[24px_1fr_96px_100px_100px_100px_72px] gap-3 px-3 pb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground border-b border-border">
                      <span />
                      <span>Invoice</span>
                      <span className="text-right">Total</span>
                      <span className="text-right">Paid</span>
                      <span className="text-right">Due</span>
                      <span className="text-center">Method</span>
                      <span className="text-center">Status</span>
                    </div>

                    {visibleSales.map(sale => {
                      const st = saleStatus(sale);
                      const isExpanded = expandedSaleId === sale.id;
                      const invoiceNo = formatInvoiceId(sale.id, sale.date_created);
                      return (
                        <div
                          key={sale.id}
                          className={cn(
                            'border rounded-xl overflow-hidden transition-all duration-150',
                            isExpanded ? 'border-primary/40 shadow-sm' : 'border-border/60 hover:border-border'
                          )}
                        >
                          {/* ─── Invoice row ─── */}
                          <div className="flex items-center">
                          <button
                            className="flex-1 min-w-0 grid grid-cols-[24px_1fr_96px_100px_100px_100px_72px] max-sm:grid-cols-[14px_1fr_80px_58px] gap-3 max-sm:gap-2 items-center px-3 max-sm:px-2 py-3.5 hover:bg-muted/20 transition-colors text-left"
                            onClick={() => setExpandedSaleId(isExpanded ? null : sale.id)}
                          >
                            <ChevronRight
                              size={14}
                              className={cn('text-muted-foreground/50 transition-transform shrink-0', isExpanded && 'rotate-90 text-primary')}
                            />

                            {/* Invoice info */}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate max-sm:whitespace-normal max-sm:break-all">{invoiceNo}</p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                {fmtDate(sale.date_created)}
                                {sale.items?.length > 0 && (
                                  <span className="ml-1.5 text-muted-foreground/60">· {sale.items.length} item{sale.items.length !== 1 ? 's' : ''}</span>
                                )}
                              </p>
                            </div>

                            <p className="text-xs font-bold text-right tabular-nums max-sm:hidden">{fmtPKR(sale.total)}</p>
                            <p className="text-xs font-semibold text-right text-emerald-600 dark:text-emerald-400 tabular-nums max-sm:hidden">{fmtPKR(sale.amountPaid)}</p>
                            <p className={cn(
                              'text-xs font-bold text-right tabular-nums',
                              sale.remaining > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
                            )}>
                              {fmtPKR(Math.max(0, sale.remaining))}
                            </p>
                            <p className="text-[10px] text-center text-muted-foreground font-medium capitalize max-sm:hidden">
                              {methodBadge(sale.payment_method)}
                            </p>
                            <div className="flex justify-center">
                              <span className={cn('text-[10px] font-bold px-2.5 py-0.5 rounded-full', st.cls)}>
                                {st.label}
                              </span>
                            </div>
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button className="px-2 py-3.5 text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors border-l border-border/30">
                                <MoreVertical size={14} />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40" style={{ zIndex: 20000 }}>
                              <DropdownMenuItem
                                className="text-xs gap-2 cursor-pointer"
                                onClick={() => setEditSale({ id: sale.id, discount: sale.discount, date_created: sale.date_created })}
                              >
                                <Pencil size={12} /> Edit Invoice
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          </div>

                          {/* ─── Expanded detail ─── */}
                          {isExpanded && (
                            <div className="border-t border-border/40 bg-muted/10">

                              {/* Items table */}
                              {sale.items?.length > 0 && (
                                <div className="px-5 pt-4 pb-3">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <Package size={10} className="inline mr-1 mb-0.5" /> Items
                                  </p>
                                  <table className="w-full">
                                    <thead>
                                      <tr className="text-[10px] text-muted-foreground border-b border-border/40">
                                        <th className="text-left pb-1.5 font-semibold">Product</th>
                                        <th className="text-center pb-1.5 font-semibold w-16">Qty</th>
                                        <th className="text-right pb-1.5 font-semibold w-24">Unit Price</th>
                                        <th className="text-right pb-1.5 font-semibold w-28">Total</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {sale.items.map((item) => (
                                        <tr key={item.id} className="text-xs border-b border-border/20 last:border-0">
                                          <td className="py-1.5 pr-2 font-medium text-foreground/90">
                                            {item.product_name}
                                            {item.is_custom ? <span className="ml-1 text-[10px] text-purple-500">(custom)</span> : null}
                                          </td>
                                          <td className="py-1.5 text-center text-muted-foreground">{item.quantity}</td>
                                          <td className="py-1.5 text-right text-muted-foreground tabular-nums">{fmtPKR(item.price)}</td>
                                          <td className="py-1.5 text-right font-semibold tabular-nums">{fmtPKR(item.price * item.quantity)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>

                                  {/* Totals footer */}
                                  <div className="mt-2 pt-2 border-t border-border/40 space-y-1 text-xs">
                                    {sale.discount > 0 && (
                                      <div className="flex justify-between text-muted-foreground">
                                        <span>Discount</span>
                                        <span className="text-rose-600">−{fmtPKR(sale.discount)}</span>
                                      </div>
                                    )}
                                    {sale.amountReturned > 0 && (
                                      <div className="flex justify-between text-muted-foreground">
                                        <span>Returned</span>
                                        <span className="text-amber-600">−{fmtPKR(sale.amountReturned)}</span>
                                      </div>
                                    )}
                                    {sale.writeOff > 0 && (
                                      <div className="flex justify-between text-muted-foreground">
                                        <span>Write-off</span>
                                        <span className="text-amber-600">−{fmtPKR(sale.writeOff)}</span>
                                      </div>
                                    )}
                                    <div className="flex justify-between font-bold pt-0.5 border-t border-border/40">
                                      <span>Grand Total</span>
                                      <span>{fmtPKR(sale.total)}</span>
                                    </div>
                                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                      <span>Paid</span>
                                      <span>{fmtPKR(sale.amountPaid)}</span>
                                    </div>
                                    {sale.remaining > 0.5 && (
                                      <div className="flex justify-between font-bold text-rose-600 dark:text-rose-400">
                                        <span>Remaining</span>
                                        <span>{fmtPKR(sale.remaining)}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Payments on this invoice */}
                              {sale.linkedPayments?.length > 0 && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <CreditCard size={10} className="inline mr-1 mb-0.5" /> Payments on this invoice
                                  </p>
                                  <div className="space-y-1.5">
                                    {sale.linkedPayments.map((p) => (
                                      <div key={p.id} className="flex items-center justify-between text-xs rounded-lg bg-emerald-500/5 border border-emerald-500/15 px-3 py-1.5">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                          <span className="text-muted-foreground">{fmtDateShort(p.date_added)}</span>
                                          {p.notes && <span className="text-muted-foreground/60 truncate">· {p.notes}</span>}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 ml-3">
                                          <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(p.amount)}</span>
                                          <button
                                            onClick={() => deletePayment(p.id)}
                                            className="w-5 h-5 rounded flex items-center justify-center text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
                                          >
                                            <Trash2 size={11} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Returns on this invoice */}
                              {sale.linkedReturns?.length > 0 && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <Undo2 size={10} className="inline mr-1 mb-0.5" /> Returns on this invoice
                                  </p>
                                  <div className="space-y-1.5">
                                    {sale.linkedReturns.map((r) => (
                                      <div key={r.id} className="flex items-center justify-between text-xs rounded-lg bg-amber-500/5 border border-amber-500/15 px-3 py-1.5">
                                        <div className="flex items-center gap-2">
                                          <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                          <span className="text-muted-foreground">{fmtDateShort(r.date_created)}</span>
                                          {r.reason && <span className="text-muted-foreground/60">· {r.reason}</span>}
                                        </div>
                                        <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">{fmtPKR(r.total_returned)}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Inline pay for this invoice */}
                              {sale.remaining > 0.5 && sale.status !== 'Cancelled' && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  {payingSaleId === sale.id ? (
                                    <div className="space-y-2">
                                      <div className="flex gap-2 items-center">
                                        <div className="relative flex-1">
                                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">PKR</span>
                                          <Input
                                            type="number" autoFocus min="0" max={Math.round(sale.remaining)}
                                            value={payAmount}
                                            onChange={e => setPayAmount(e.target.value)}
                                            placeholder={`Due: ${Math.round(sale.remaining).toLocaleString()}`}
                                            className={cn('pl-10 h-8 text-xs', Number(payAmount) > sale.remaining + 0.01 && 'border-destructive ring-1 ring-destructive/50')}
                                          />
                                          {Number(payAmount) > sale.remaining + 0.01 && (
                                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-destructive">Max {Math.round(sale.remaining).toLocaleString()}</span>
                                          )}
                                        </div>
                                        <select
                                          value={payAccountId ?? ''}
                                          onChange={e => setPayAccountId(Number(e.target.value) || null)}
                                          className="flex-1 h-8 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                                        >
                                          {accounts.map((a) => (
                                            <option key={a.id} value={a.id}>{a.name}</option>
                                          ))}
                                        </select>
                                        <Input
                                          value={payNotes}
                                          onChange={e => setPayNotes(e.target.value)}
                                          placeholder="Notes"
                                          className="flex-1 h-8 text-xs"
                                        />
                                        <Button
                                          size="sm" className="h-8 text-xs px-3 gap-1 shrink-0"
                                          disabled={!payAmount || isSavingPay}
                                          onClick={() => recordPayment(sale.id)}
                                        >
                                          <Check size={11} /> Pay
                                        </Button>
                                        <Button
                                          size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0"
                                          onClick={() => { setPayingSaleId(null); setPayAmount(''); setPayNotes(''); }}
                                        >
                                          <X size={12} />
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1.5"
                                      onClick={() => {
                                        setPayingSaleId(sale.id);
                                        setPayAmount(String(Math.round(sale.remaining)));
                                      }}
                                    >
                                      <Plus size={12} /> Record payment for this invoice
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Load more */}
                    {hasMoreSales && (
                      <div className="flex justify-center pt-2 pb-4">
                        <Button
                          variant="outline" size="sm"
                          className="text-xs gap-2 h-8"
                          onClick={() => setSalesPage(p => p + 1)}
                        >
                          <ChevronDown size={13} />
                          Load {Math.min(SALES_PER_PAGE, filteredSales.length - visibleSales.length)} more invoices
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>

              {/* ── PAYMENTS ── */}
              <TabsContent value="payments" className="flex-1 overflow-y-auto m-0 p-5">
                {payments.length === 0 ? (
                  <EmptyState icon={<CreditCard size={36} />} text="No payments recorded yet" />
                ) : (
                  <div>
                    {/* Summary bar */}
                    <div className="grid grid-cols-3 gap-3 mb-4">
                      {[
                        { label: 'Total Paid',    val: totalPaid,                                                                 cls: 'text-emerald-600 dark:text-emerald-400', bcls: 'border-emerald-500/20' },
                        { label: 'Payments',      val: payments.length,                                                           cls: 'text-foreground',                        bcls: 'border-border/60',       isCount: true },
                        { label: 'Avg Payment',   val: payments.length ? Math.round(totalPaid / payments.length) : 0,             cls: 'text-blue-600 dark:text-blue-400',       bcls: 'border-blue-500/20' },
                      ].map(t => (
                        <div key={t.label} className={cn('rounded-xl border px-4 py-3', t.bcls)}>
                          <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70 mb-0.5">{t.label}</p>
                          <p className={cn('text-base font-black tabular-nums', t.cls)}>{t.isCount ? t.val : fmtPKR(t.val)}</p>
                        </div>
                      ))}
                    </div>
                    {/* Header */}
                    <div className="grid grid-cols-[1fr_130px_120px_56px] gap-3 px-3 pb-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground border-b border-border">
                      <span>Date & Notes</span>
                      <span className="text-right">Amount</span>
                      <span className="text-center">Invoice</span>
                      <span />
                    </div>
                    <div className="space-y-0.5 mt-1">
                      {payments.map((p) => editingPaymentId === p.id ? (
                        // ── Inline edit form ──
                        <div key={p.id} className="px-3 py-2.5 rounded-xl bg-muted/40 border border-border space-y-2">
                          <div className="flex gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground mb-0.5">Amount</p>
                              <input
                                type="number" value={editPayAmt} onChange={e => setEditPayAmt(e.target.value)}
                                className="w-full text-sm font-bold rounded-lg border border-border px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </div>
                            <div className="flex-[2] min-w-0">
                              <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground mb-0.5">Notes</p>
                              <input
                                type="text" value={editPayNotes} onChange={e => setEditPayNotes(e.target.value)} placeholder="Optional note"
                                className="w-full text-xs rounded-lg border border-border px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end">
                            <button onClick={() => setEditingPaymentId(null)} className="text-[10px] text-muted-foreground px-3 py-1 rounded-lg hover:bg-muted transition-colors">Cancel</button>
                            <button onClick={saveEditPayment} className="text-[10px] font-bold bg-primary text-primary-foreground px-3 py-1 rounded-lg hover:opacity-90 transition-opacity">Save</button>
                          </div>
                        </div>
                      ) : (
                        // ── Normal / confirm-delete row ──
                        <div
                          key={p.id}
                          className={cn(
                            'grid grid-cols-[1fr_120px_100px_72px] gap-2 items-center px-3 py-2.5 rounded-xl transition-colors group',
                            confirmDeletePaymentId === p.id
                              ? 'bg-amber-500/10 border border-amber-500/30'
                              : 'hover:bg-muted/30'
                          )}
                        >
                          <div className="min-w-0">
                            <p className={cn('text-xs font-semibold', confirmDeletePaymentId === p.id ? 'text-amber-700 dark:text-amber-400 line-through' : 'text-foreground')}>{fmtDate(p.date_added)}</p>
                            {confirmDeletePaymentId === p.id
                              ? <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded-full mt-0.5">Deleted</span>
                              : p.notes && <p className="text-[10px] text-muted-foreground truncate">{p.notes}</p>
                            }
                          </div>
                          <p className={cn('text-sm font-black text-right tabular-nums', confirmDeletePaymentId === p.id ? 'text-amber-600 dark:text-amber-400 line-through' : 'text-emerald-600 dark:text-emerald-400')}>
                            {fmtPKR(p.amount)}
                          </p>
                          <p className="text-xs text-muted-foreground text-center">
                            {confirmDeletePaymentId === p.id ? (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Remove?</span>
                            ) : p.sale_id ? (
                              <span className="bg-muted px-2 py-0.5 rounded-md font-mono text-[10px]">#{p.sale_id}</span>
                            ) : (
                              <span className="text-muted-foreground/50">General</span>
                            )}
                          </p>
                          {confirmDeletePaymentId === p.id ? (
                            <div className="flex items-center gap-1 justify-end">
                              <button
                                onClick={() => setConfirmDeletePaymentId(null)}
                                className="text-[9px] font-bold px-2 py-1 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
                              >No</button>
                              <button
                                onClick={async () => { setConfirmDeletePaymentId(null); await deletePayment(p.id); }}
                                className="text-[9px] font-bold px-2 py-1 rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition-colors"
                              >Yes</button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => { setEditingPaymentId(p.id); setEditPayAmt(String(p.amount)); setEditPayNotes(p.notes || ''); }}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground/50 hover:text-primary hover:bg-primary/10 transition-colors"
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                onClick={() => setConfirmDeletePaymentId(p.id)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground/30 hover:text-amber-600 hover:bg-amber-500/10 transition-colors"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    {/* Summary */}
                    <div className="mt-4 pt-4 border-t border-border flex justify-between text-sm font-bold">
                      <span className="text-muted-foreground">{payments.length} payment{payments.length !== 1 ? 's' : ''} total</span>
                      <span className="text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)}</span>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── RETURNS ── */}
              <TabsContent value="returns" className="flex-1 overflow-y-auto m-0 p-5">
                {data.returns.length === 0 ? (
                  <EmptyState icon={<Undo2 size={36} />} text="No returns recorded" />
                ) : (
                  <div className="space-y-2">
                    {/* Summary */}
                    <div className="grid grid-cols-2 gap-3 mb-2">
                      <div className="rounded-xl border border-amber-500/20 px-4 py-3">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70 mb-0.5">Total Returned</p>
                        <p className="text-base font-black tabular-nums text-amber-600 dark:text-amber-400">{fmtPKR(totalReturned)}</p>
                      </div>
                      <div className="rounded-xl border border-border/60 px-4 py-3">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/70 mb-0.5">Return Count</p>
                        <p className="text-base font-black tabular-nums text-foreground">{data.returns.length}</p>
                      </div>
                    </div>
                    {data.returns.map((r) => {
                      const linkedSale = sales.find((s) => s.id === r.sale_id);
                      const isCancelledSale = linkedSale?.status === 'Cancelled';
                      const invoiceNo = linkedSale
                        ? formatInvoiceId(r.sale_id, linkedSale.date_created)
                        : formatInvoiceId(r.sale_id, r.date_created);
                      return (
                        <div key={r.id} className={cn('border rounded-xl overflow-hidden', isCancelledSale ? 'border-slate-500/20 opacity-70' : 'border-amber-500/20')}>
                          <div className={cn('flex items-start justify-between gap-3 px-4 py-3', isCancelledSale ? 'bg-slate-500/5' : 'bg-amber-500/5')}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-xs font-bold text-foreground font-mono">{invoiceNo}</p>
                                <span className="text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 px-2 py-0.5 rounded-full">
                                  Returned
                                </span>
                                {isCancelledSale && (
                                  <span className="text-[10px] font-semibold bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-400 px-2 py-0.5 rounded-full">
                                    Invoice Cancelled
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-muted-foreground mt-0.5">{fmtDate(r.date_created)}</p>
                            </div>
                            <p className="text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                              {fmtPKR(r.total_returned)}
                            </p>
                          </div>
                          {(r.reason || r.notes) && (
                            <div className="px-4 py-2.5 border-t border-amber-500/10 bg-background/60">
                              {r.reason && <p className="text-xs text-muted-foreground">"{r.reason}"</p>}
                              {r.notes && r.notes !== r.reason && <p className="text-[10px] text-muted-foreground/60 mt-0.5">{r.notes}</p>}
                            </div>
                          )}
                          {linkedSale?.items?.length > 0 && (
                            <div className="px-4 pb-3 border-t border-amber-500/10">
                              <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60 mt-2 mb-1.5">Items in original invoice</p>
                              <div className="space-y-0.5">
                                {linkedSale.items.slice(0, 3).map((item) => (
                                  <div key={item.id} className="flex justify-between text-[10px] text-muted-foreground">
                                    <span className="truncate mr-2">{item.product_name} × {item.quantity}</span>
                                    <span className="tabular-nums shrink-0">{fmtPKR(item.price * item.quantity)}</span>
                                  </div>
                                ))}
                                {linkedSale.items.length > 3 && (
                                  <p className="text-[10px] text-muted-foreground/50">+{linkedSale.items.length - 3} more items</p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="pt-3 border-t border-border flex justify-between text-sm font-bold">
                      <span className="text-muted-foreground">{data.returns.length} return{data.returns.length !== 1 ? 's' : ''} total</span>
                      <span className="text-amber-600 dark:text-amber-400">{fmtPKR(totalReturned)}</span>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── ACTIVITY: account checks + full audit trail ── */}
              <TabsContent value="activity" className="flex-1 overflow-y-auto m-0 p-5">
                <CustomerAuditPanel customerId={customer.id} />
              </TabsContent>

            </Tabs>

        </div>
      </div>
    </div>,
    document.body
  );

  // Render WhatsApp popup on top when active
  return (
    <>
      {portal}
      {showWaPopup && (
        <WaPopup
          msg={waMsg}
          onChange={setWaMsg}
          onSend={sendWhatsAppMsg}
          onClose={() => setShowWaPopup(false)}
        />
      )}
      {ledgerSalePopup && createPortal(
        <div
          className="fixed inset-0 z-[10001] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setLedgerSalePopup(null); }}
        >
          <div className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Package size={15} className="text-primary shrink-0" />
                <span className="text-sm font-semibold truncate">{ledgerSalePopup.desc}</span>
              </div>
              <button onClick={() => setLedgerSalePopup(null)} className="text-muted-foreground hover:text-foreground p-1 rounded-md transition-colors shrink-0">
                <X size={15} />
              </button>
            </div>
            <div className="overflow-y-auto flex-1">
              {ledgerItemsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : ledgerSaleItems.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Package size={28} className="mx-auto mb-2 opacity-20" />
                  <p className="text-xs">No items found</p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-border/50">
                    {ledgerSaleItems.slice(0, ledgerItemsVisible).map((item, i) => {
                      const qty = Number(item.quantity) || 0;
                      const returned = Number(item.quantity_returned) || 0;
                      const netQty = qty - returned;
                      const price = Number(item.price) || 0;
                      const disc = Number(item.discount_amount) || 0;
                      return (
                        <div key={i} className="flex items-start justify-between gap-3 px-4 py-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">{item.product_name || item.name || `Item #${item.id}`}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-[10px] text-muted-foreground">Qty: {qty}</span>
                              {returned > 0 && <span className="text-[10px] text-amber-600">Ret: −{returned} (Net: {netQty})</span>}
                              {disc > 0 && <span className="text-[10px] text-blue-600">Disc: {fmtPKR(disc)}</span>}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold tabular-nums">{fmtPKR(price * netQty - disc)}</p>
                            <p className="text-[10px] text-muted-foreground">{fmtPKR(price)} × {netQty}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {ledgerSaleItems.length > ledgerItemsVisible && (
                    <div className="px-4 py-3 border-t border-border/40 flex items-center justify-between bg-muted/10">
                      <p className="text-[10px] text-muted-foreground">Showing {ledgerItemsVisible} of {ledgerSaleItems.length}</p>
                      <button
                        onClick={() => setLedgerItemsVisible(v => v + 10)}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Load {Math.min(10, ledgerSaleItems.length - ledgerItemsVisible)} more
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
      {ledgerPaymentPopup && createPortal(
        <div
          className="fixed inset-0 z-[10001] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setLedgerPaymentPopup(null); }}
        >
          <div className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-sm flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <CreditCard size={15} className="text-emerald-500" />
                <span className="text-sm font-semibold">Payment Details</span>
              </div>
              <button onClick={() => setLedgerPaymentPopup(null)} className="text-muted-foreground hover:text-foreground p-1 rounded-md transition-colors">
                <X size={15} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {/* Amount */}
              <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">Amount Paid</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">{fmtPKR(Number(ledgerPaymentPopup.amount) || 0)}</span>
              </div>
              {/* Details grid */}
              <div className="rounded-xl border border-border overflow-hidden divide-y divide-border/60">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-[11px] text-muted-foreground">Date</span>
                  <span className="text-xs font-semibold">{new Date(ledgerPaymentPopup.date_added || ledgerPaymentPopup.date_created).toLocaleString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                {(ledgerPaymentPopup.account_name || ledgerPaymentPopup.account_type) && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground">Account</span>
                    <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full',
                      ledgerPaymentPopup.account_type === 'bank' ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400' :
                      ledgerPaymentPopup.account_type === 'online' ? 'bg-purple-500/10 text-purple-700 dark:text-purple-400' :
                      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    )}>
                      {ledgerPaymentPopup.account_name || 'Default'}
                    </span>
                  </div>
                )}
                {ledgerPaymentPopup.sale_id && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground">Applied to</span>
                    <span className="text-xs font-semibold text-primary">
                      {(() => {
                        const linked = (data?.sales || []).find((s) => s.id === ledgerPaymentPopup.sale_id);
                        return linked ? formatInvoiceId(linked.id, linked.date_created) : `Sale #${ledgerPaymentPopup.sale_id}`;
                      })()}
                    </span>
                  </div>
                )}
                {ledgerPaymentPopup.bill_title && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground">Bill</span>
                    <span className="text-xs font-semibold truncate max-w-[180px]">{ledgerPaymentPopup.bill_title}</span>
                  </div>
                )}
                {(ledgerPaymentPopup.notes || ledgerPaymentPopup.note) && (
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground shrink-0">Note</span>
                    <span className="text-xs text-foreground text-right">{ledgerPaymentPopup.notes || ledgerPaymentPopup.note}</span>
                  </div>
                )}
              </div>

              {/* Edit/Delete actions — regular payment: edit + delete; khata payment: delete only */}
              {ledgerPaymentPopup.khata_id ? (
                /* ── Khata Payment: delete only ── */
                confirmDeleteKhataPayId === ledgerPaymentPopup.id ? (
                  <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-3 rounded-b-2xl space-y-2">
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400 text-center">Remove this khata payment?</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirmDeleteKhataPayId(null)}
                        className="flex-1 text-xs font-semibold border border-border rounded-xl py-2 hover:bg-muted transition-colors"
                      >Cancel</button>
                      <button
                        onClick={async () => { setConfirmDeleteKhataPayId(null); await deleteKhataPayment(ledgerPaymentPopup.id); setLedgerPaymentPopup(null); }}
                        className="flex-1 text-xs font-bold bg-amber-500 text-white rounded-xl py-2 hover:bg-amber-600 transition-colors"
                      >Yes, Delete</button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-border px-4 py-3">
                    <button
                      onClick={() => setConfirmDeleteKhataPayId(ledgerPaymentPopup.id)}
                      className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 border border-amber-500/30 rounded-xl py-2 hover:bg-amber-500/10 transition-colors"
                    >
                      <Trash2 size={12} /> Delete Khata Payment
                    </button>
                  </div>
                )
              ) : (
                /* ── Regular Payment: edit + delete ── */
                editingPaymentId === ledgerPaymentPopup.id ? (
                  <div className="border-t border-border px-4 py-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Edit Payment</p>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <p className="text-[9px] text-muted-foreground mb-0.5">Amount</p>
                        <input
                          type="number" value={editPayAmt} onChange={e => setEditPayAmt(e.target.value)}
                          className="w-full text-sm font-bold rounded-lg border border-border px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      </div>
                      <div className="flex-[1.5]">
                        <p className="text-[9px] text-muted-foreground mb-0.5">Notes</p>
                        <input
                          type="text" value={editPayNotes} onChange={e => setEditPayNotes(e.target.value)} placeholder="Optional"
                          className="w-full text-xs rounded-lg border border-border px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setEditingPaymentId(null)} className="flex-1 text-xs text-muted-foreground border border-border rounded-xl py-2 hover:bg-muted transition-colors">Cancel</button>
                      <button onClick={saveEditPayment} className="flex-1 text-xs font-bold bg-primary text-primary-foreground rounded-xl py-2 hover:opacity-90 transition-opacity">Save</button>
                    </div>
                  </div>
                ) : confirmDeletePaymentId === ledgerPaymentPopup.id ? (
                  <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-3 rounded-b-2xl space-y-2">
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400 text-center">Remove this payment?</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirmDeletePaymentId(null)}
                        className="flex-1 text-xs font-semibold border border-border rounded-xl py-2 hover:bg-muted transition-colors"
                      >Cancel</button>
                      <button
                        onClick={async () => { setConfirmDeletePaymentId(null); await deletePayment(ledgerPaymentPopup.id); setLedgerPaymentPopup(null); }}
                        className="flex-1 text-xs font-bold bg-amber-500 text-white rounded-xl py-2 hover:bg-amber-600 transition-colors"
                      >Yes, Delete</button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-border px-4 py-3 flex gap-2">
                    <button
                      onClick={() => { setEditingPaymentId(ledgerPaymentPopup.id); setEditPayAmt(String(ledgerPaymentPopup.amount)); setEditPayNotes(ledgerPaymentPopup.notes || ''); }}
                      className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold border border-border rounded-xl py-2 hover:bg-muted transition-colors"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      onClick={() => setConfirmDeletePaymentId(ledgerPaymentPopup.id)}
                      className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 border border-amber-500/30 rounded-xl py-2 hover:bg-amber-500/10 transition-colors"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* ── Return Detail Popup ── */}
      {ledgerReturnPopup && createPortal(
        <div
          className="fixed inset-0 z-[10001] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setLedgerReturnPopup(null); }}
        >
          <div className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-sm flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Undo2 size={15} className="text-amber-500" />
                <span className="text-sm font-semibold">Return Details</span>
              </div>
              <button onClick={() => setLedgerReturnPopup(null)} className="text-muted-foreground hover:text-foreground p-1 rounded-md transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="rounded-xl border border-border overflow-hidden divide-y divide-border/60">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-[11px] text-muted-foreground">Amount Returned</span>
                  <span className="text-sm font-black text-amber-600 dark:text-amber-400">{fmtPKR(Number(ledgerReturnPopup.total_returned) || 0)}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-[11px] text-muted-foreground">Date</span>
                  <span className="text-xs font-semibold">{new Date(ledgerReturnPopup.date_created || ledgerReturnPopup.date_returned).toLocaleString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-[11px] text-muted-foreground">Invoice</span>
                  <span className="text-xs font-semibold text-primary">
                    {formatInvoiceId(ledgerReturnPopup.sale_id, ledgerReturnPopup.sale_date || (data?.sales || []).find((s) => s.id === ledgerReturnPopup.sale_id)?.date_created)}
                  </span>
                </div>
                {ledgerReturnPopup.reason && (
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground shrink-0">Reason</span>
                    <span className="text-xs text-foreground text-right">{ledgerReturnPopup.reason}</span>
                  </div>
                )}
                {ledgerReturnPopup.notes && (
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground shrink-0">Notes</span>
                    <span className="text-xs text-foreground text-right">{ledgerReturnPopup.notes}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* ── Edit Invoice Modal ── */}
      {editSale && createPortal(
        <EditSaleModal
          sale={editSale}
          onClose={() => setEditSale(null)}
          onSaved={() => { setEditSale(null); void load(); onDataChanged?.(); }}
        />,
        document.body
      )}

      {/* ── Custom Date Range Dialog ── */}
      <Dialog open={showCustomDateRange} onOpenChange={setShowCustomDateRange}>
        <DialogContent className="max-w-sm" style={{ zIndex: 20001 }}>
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <CalendarRange size={16} className="text-primary" />
              Custom Date Range
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">From Date</label>
              <DatePickerInput value={customFromDate} onChange={setCustomFromDate} placeholder="Start date" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">To Date</label>
              <DatePickerInput value={customToDate} onChange={setCustomToDate} placeholder="End date (default: today)" />
            </div>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => setShowCustomDateRange(false)}>
                Cancel
              </Button>
              <Button size="sm" className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={!customFromDate || isExporting}
                onClick={() => { setShowCustomDateRange(false); void exportStatement('custom', customFromDate, customToDate || undefined); }}>
                {isExporting ? 'Exporting…' : 'Export PDF'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Copy Image Period Picker ── */}
      {waImagePeriodPicker && createPortal(
        <div
          className="fixed inset-0 z-[10002] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => { if (!waImageDone && waSending === null) { setWaImagePeriodPicker(false); setWaImageDone(null); } }}
        >
          <div
            className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-xs"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="text-base">{waImageDone ? '✅' : '📋'}</span>
                <span className="font-semibold text-sm">{waImageDone ? 'Image Copied!' : 'Copy Image — Select Period'}</span>
              </div>
              <button
                onClick={() => { setWaImagePeriodPicker(false); setWaImageDone(null); }}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            {waImageDone ? (
              /* ── Done / instruction step ── */
              <div className="px-5 py-5 space-y-4">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 space-y-2">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Image is on your clipboard!</p>
                  <div className="space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black flex items-center justify-center">1</span>
                      <span>Click <strong>Open WhatsApp</strong> below — it will open the customer's chat</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black flex items-center justify-center">2</span>
                      <span>Press <kbd className="bg-muted border border-border px-1.5 py-0.5 rounded text-[10px] font-mono">Ctrl+V</kbd> in WhatsApp to paste the image</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black flex items-center justify-center">3</span>
                      <span>Hit Send — done!</span>
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => { setWaImagePeriodPicker(false); setWaImageDone(null); }}
                    className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
                  >
                    Close
                  </button>
                  {waImageDone && (
                    <button
                      onClick={() => { window.open(`https://wa.me/${waImageDone}`, '_blank'); setWaImagePeriodPicker(false); setWaImageDone(null); setWaImageCopied(null); }}
                      className="flex-1 h-9 rounded-xl bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle size={12} /> Open WhatsApp
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* ── Period selection step ── */
              <div className="px-5 py-4 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {(['week', 'month', 'custom']).map(p => (
                    <button
                      key={p}
                      onClick={() => setWaImagePeriod(p)}
                      className={cn(
                        'h-9 rounded-xl text-xs font-semibold border transition-colors',
                        waImagePeriod === p
                          ? 'bg-blue-500 border-blue-500 text-white'
                          : 'border-border text-muted-foreground hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400'
                      )}
                    >
                      {p === 'week' ? '1 Week' : p === 'month' ? '1 Month' : 'Custom'}
                    </button>
                  ))}
                </div>

                {waImagePeriod === 'custom' && (
                  <div className="space-y-2 pt-1">
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1 block">From</label>
                      <DatePickerInput
                        value={waImageCustomFrom}
                        onChange={setWaImageCustomFrom}
                        placeholder="Start date"
                        className="h-9 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1 block">To</label>
                      <DatePickerInput
                        value={waImageCustomTo}
                        onChange={setWaImageCustomTo}
                        placeholder="End date"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setWaImagePeriodPicker(false)}
                    className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => waShareStatement('image', waImagePeriod, waImageCustomFrom || undefined, waImageCustomTo || undefined)}
                    disabled={waSending === 'image' || (waImagePeriod === 'custom' && !waImageCustomFrom)}
                    className="flex-1 h-9 rounded-xl bg-blue-500 text-white text-xs font-bold hover:bg-blue-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                  >
                    {waSending === 'image' ? '⏳ Generating…' : '📋 Copy Image'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ── PDF Export Loading Overlay ── */}
      {isExporting && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
          <div className="bg-background border border-border rounded-2xl shadow-2xl px-8 py-7 flex flex-col items-center gap-4 min-w-[260px]">
            <div className="w-12 h-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
            <div className="text-center">
              <p className="text-sm font-bold text-foreground">Generating PDF…</p>
              <p className="text-[11px] text-muted-foreground mt-1">Building customer statement</p>
            </div>
            {/* Animated progress bar */}
            <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full animate-[progress_1.8s_ease-in-out_infinite]" style={{ width: '60%', animation: 'pdffill 1.8s ease-in-out infinite' }} />
            </div>
          </div>
          <style>{`
            @keyframes pdffill {
              0%   { transform: translateX(-100%); }
              50%  { transform: translateX(60%); }
              100% { transform: translateX(200%); }
            }
            .animate-spin { animation: spin 0.9s linear infinite; }
            @keyframes spin { to { transform: rotate(360deg); } }
          `}</style>
        </div>,
        document.body
      )}
    </>
  );
}

// ─── WhatsApp popup helper ────────────────────────────────────────────────────
function WaPopup({ msg, onChange, onSend, onClose }) {
  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-sm flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <MessageCircle size={15} className="text-emerald-500" />
            <span className="text-sm font-semibold">WhatsApp Message</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1 rounded-md transition-colors">
            <X size={15} />
          </button>
        </div>
        <div className="p-4">
          <p className="text-xs text-muted-foreground mb-2">Edit the message before sending:</p>
          <textarea
            value={msg}
            onChange={e => onChange(e.target.value)}
            className="w-full h-56 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>
        <div className="flex gap-2 px-4 pb-4">
          <button onClick={onClose} className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
            Cancel
          </button>
          <button onClick={onSend} className="flex-1 h-9 rounded-xl bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5">
            <MessageCircle size={13} /> Send on WhatsApp
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Empty state helper ───────────────────────────────────────────────────────
function EmptyState({ icon, text }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center gap-3">
      <div className="text-muted-foreground/20">{icon}</div>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
