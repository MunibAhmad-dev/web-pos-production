import { api } from '../api';
import { useReloadOn } from '../records';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Phone, MapPin, CreditCard, Receipt, Undo2, History,
  MessageCircle, Package, ChevronDown, ChevronRight, Plus,
  Trash2, Check, Clock, FileText, TrendingUp, Truck,
  ShoppingBag, AlertCircle, BookOpen, FileDown, MoreHorizontal, Pencil, CalendarRange,
  Banknote, ToggleLeft, ToggleRight,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { DatePickerInput } from '../ui/date-picker-input';
import { cn, formatPurchaseRef } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');
const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateShort = (d) =>
  new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });

function purchaseStatus(p) {
  if (p.status === 'Cancelled')
    return { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' };
  if (p.remaining <= 0.5)
    return { label: 'Settled', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' };
  if (p.amountPaid <= 0)
    return { label: 'Unpaid', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400' };
  return { label: 'Partial', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' };
}

const PURCHASES_PER_PAGE = 10;

// ─── Component ────────────────────────────────────────────────────────────────
export default function VendorDetailModal({
  vendorId,
  onClose,
}) {
  const { addNotification } = useNotifications();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ledger');

  const [showWaPopup, setShowWaPopup] = useState(false);
  const [waMsg, setWaMsg] = useState('');

  const [khataBalance, setKhataBalance] = useState(0);
  const [khataData, setKhataData] = useState([]);
  const [khataPayments, setKhataPayments] = useState([]);
  const [purchasePeriod, setPurchasePeriod] = useState('weekly');

  const [purchasePage, setPurchasePage] = useState(1);
  const [expandedPurchaseId, setExpandedPurchaseId] = useState(null);

  // Per-purchase inline payment
  const [payingPurchaseId, setPayingPurchaseId] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isSavingPay, setIsSavingPay] = useState(false);

  // General (statement-tab) payment panel
  const [genPayAmount, setGenPayAmount] = useState('');
  const [genPayNotes, setGenPayNotes] = useState('');
  const [showPayPanel, setShowPayPanel] = useState(false);
  const [genPayAccountId, setGenPayAccountId] = useState(null);
  const [payAccountId, setPayAccountId] = useState(null);

  // Accounts for accounting integration
  const [accounts, setAccounts] = useState([]);

  // Purchase edit/cancel
  const [editingPurchaseId, setEditingPurchaseId] = useState(null);
  const [editBillNo, setEditBillNo] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [cancelConfirmId, setCancelConfirmId] = useState(null);

  // Activity tab pagination + search
  const [activityVisible, setActivityVisible] = useState(25);
  const [activitySearch, setActivitySearch] = useState('');

  // Ledger tab filters + pagination
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Ledger payment popup (edit/delete from ledger row)
  const [ledgerPaymentPopup, setLedgerPaymentPopup] = useState(null);
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [editPayAmt, setEditPayAmt] = useState('');
  const [editPayNotes, setEditPayNotes] = useState('');
  const [isSavingPayEdit, setIsSavingPayEdit] = useState(false);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState(null);

  // Statement tab period filter + export
  const [stmtPeriod, setStmtPeriod] = useState('all');
  const [isExporting, setIsExporting] = useState(false);
  const [showCustomDateRange, setShowCustomDateRange] = useState(false);
  const [customFromDate, setCustomFromDate] = useState('');
  const [customToDate, setCustomToDate] = useState('');
  const [waSending, setWaSending] = useState(null);
  const [waImageCopied, setWaImageCopied] = useState(null);
  const [waImagePeriodPicker, setWaImagePeriodPicker] = useState(false);
  const [waImagePeriod, setWaImagePeriod] = useState('week');
  const [waImageCustomFrom, setWaImageCustomFrom] = useState('');
  const [waImageCustomTo, setWaImageCustomTo] = useState('');
  const [waImageDone, setWaImageDone] = useState(null); // WA number after successful copy

  // Vendor Cheques feature
  const [cheques, setCheques] = useState([]);
  const [chequesEnabled, setChequesEnabled] = useState(false);
  const [showChequeForm, setShowChequeForm] = useState(false);
  const [editingCheque, setEditingCheque] = useState(null);
  const [chequeFormAmount, setChequeFormAmount] = useState('');
  const [chequeFormDueDate, setChequeFormDueDate] = useState('');
  const [chequeFormChequeNo, setChequeFormChequeNo] = useState('');
  const [chequeFormBankName, setChequeFormBankName] = useState('');
  const [chequeFormNotes, setChequeFormNotes] = useState('');
  const [chequeFormAccountId, setChequeFormAccountId] = useState(null);
  const [isSavingCheque, setIsSavingCheque] = useState(false);
  const chequeAccounts = React.useMemo(
    () => [...accounts].sort((a, b) => Number(b.type === 'bank') - Number(a.type === 'bank')),
    [accounts]
  );
  const defaultChequeAccountId = () =>
    (accounts.find((a) => a.type === 'bank' && a.is_default) || accounts.find((a) => a.type === 'bank')
      || accounts.find((a) => a.is_default) || accounts[0])?.id ?? null;
  const [confirmDeleteChequeId, setConfirmDeleteChequeId] = useState(null);
  const [chequesLimit, setChequesLimit] = useState(10);

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    try {
      const [res, khataRes, khataPayRes, acctRes, chequesRes] = await Promise.all([
        api.getVendorDetails(vendorId),
        api.getVendorKhata(vendorId),
        api.getVendorKhataAllPayments(vendorId),
        api.getAccounts(),
        api.getVendorCheques(vendorId),
      ]);
      if (res?.success) setData(res.data);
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
      if (chequesRes?.success) setCheques(chequesRes.data || []);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);
  useReloadOn(['vendor', 'purchase', 'vendor_payment', 'purchase_return', 'vendor_khata', 'vendor_khata_payment', 'vendor_cheque', 'account_txn'], () => load(true));

  useEffect(() => {
    api.getSettings().then((r) => {
      if (r?.success) setChequesEnabled(!!r.data?.vendor_cheques_enabled);
    }).catch(() => {});
  }, []);

  useEffect(() => { setPurchasePage(1); }, [purchasePeriod]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const recordPayment = async (purchaseId, amount) => {
    const amt = amount ?? parseFloat(purchaseId ? payAmount : genPayAmount);
    if (!data) return;
    if (!amt || isNaN(amt) || amt <= 0) {
      addNotification('Invalid Amount', 'Enter a positive amount.', 'warning');
      return;
    }
    if (purchaseId) {
      const purchase = data.purchases?.find((p) => p.id === purchaseId);
      const maxAllowed = Number(purchase?.remaining || 0);
      if (maxAllowed < 0.5) { addNotification('Already Settled', 'This purchase has no remaining balance.', 'info'); return; }
      if (amt > maxAllowed + 0.01) { addNotification('Amount Too High', `Max for this purchase is ${fmtPKR(maxAllowed)}.`, 'warning'); return; }
    } else {
      const netOwed = Math.max(0, (data.totalPurchased || 0) + khataBalance - (data.totalPaid || 0) - effectiveTotalReturned - totalChequeDeduction);
      if (netOwed < 0.5) { addNotification('Nothing Owed', 'No outstanding balance.', 'info'); return; }
      if (amt > netOwed + 0.01) { addNotification('Amount Too High', `Outstanding balance is ${fmtPKR(netOwed)}.`, 'warning'); return; }
    }
    setIsSavingPay(true);
    try {
      if (!purchaseId) {
        // General payment: single record for the full amount — balance formula handles khata + invoices together
        const res = await api.addVendorPayment({
          vendor_id: data.vendor.id,
          amount: amt,
          notes: genPayNotes || undefined,
          account_id: genPayAccountId || undefined,
        });
        if (res?.success === false) {
          addNotification('Error', res?.error || 'Payment failed', 'error');
        } else {
          addNotification('Payment Recorded', `${fmtPKR(amt)} logged`, 'success');
          setGenPayAmount(''); setGenPayNotes('');
          load();
        }
      } else {
        // PO-specific payment
        const res = await api.addVendorPayment({
          vendor_id: data.vendor.id,
          amount: amt,
          notes: payNotes || undefined,
          purchase_id: purchaseId,
          account_id: payAccountId || undefined,
        });
        if (res?.success) {
          addNotification('Payment Recorded', `${fmtPKR(amt)} logged`, 'success');
          setPayingPurchaseId(null); setPayAmount(''); setPayNotes('');
          load();
        } else {
          addNotification('Error', res?.error || 'Payment failed', 'error');
        }
      }
    } finally {
      setIsSavingPay(false);
    }
  };

  const deletePayment = async (paymentId) => {
    const res = await api.deleteVendorPayment(paymentId);
    if (res?.success) { addNotification('Payment Removed', '', 'success'); load(); }
  };

  const deleteKhataPayment = async (paymentId) => {
    const res = await api.deleteVendorKhataPayment(paymentId);
    if (res?.success) { addNotification('Khata Payment Removed', '', 'success'); load(); }
    else { addNotification('Error', res?.error || 'Failed to delete', 'error'); }
  };

  const saveEditPayment = async () => {
    if (!editingPaymentId) return;
    const amt = parseFloat(editPayAmt);
    if (!amt || amt <= 0) return;
    setIsSavingPayEdit(true);
    try {
      const res = await api.editVendorPayment({ id: editingPaymentId, amount: amt, notes: editPayNotes || undefined });
      if (res?.success) {
        addNotification('Payment Updated', `${fmtPKR(amt)} saved`, 'success');
        setLedgerPaymentPopup(null);
        setEditingPaymentId(null);
        load();
      } else {
        addNotification('Error', res?.error || 'Update failed', 'error');
      }
    } finally {
      setIsSavingPayEdit(false);
    }
  };

  const savePurchaseEdit = async (purchaseId) => {
    setIsSavingEdit(true);
    try {
      const res = await api.updatePurchase({
        purchaseId,
        bill_no: editBillNo,
        date_created: editDate || undefined,
        discount: editDiscount !== '' ? Number(editDiscount) : undefined,
      });
      if (res?.success) {
        addNotification('Bill Updated', 'Purchase details saved', 'success');
        setEditingPurchaseId(null);
        load();
      } else {
        addNotification('Error', res?.error || 'Update failed', 'error');
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const cancelPurchase = async (purchaseId) => {
    const res = await api.cancelPurchase(purchaseId);
    if (res?.success) {
      addNotification('Purchase Cancelled', 'Stock reversed and purchase cancelled', 'success');
      setCancelConfirmId(null);
      setExpandedPurchaseId(null);
      load();
    } else {
      addNotification('Error', res?.error || 'Cancellation failed', 'error');
    }
  };

  const openWaPopup = () => {
    if (!data) return;
    const { vendor, payments, purchases } = data;
    const storeName = window.__storeName || 'Store';
    const netOwed = Math.max(0, (data.totalPurchased || 0) + khataBalance - (data.totalPaid || 0) - effectiveTotalReturned - totalChequeDeduction);
    const fmtAmt = (n) => 'Rs.' + Math.round(n).toLocaleString('en-PK');
    const fmtDate = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    const today = fmtDate(new Date());

    // Map extra payments linked to specific purchase orders
    const pmtByPurchase = new Map();
    for (const p of (payments || [])) {
      if (p.purchase_id) pmtByPurchase.set(p.purchase_id, (pmtByPurchase.get(p.purchase_id) || 0) + Number(p.amount));
    }

    // Recent purchase orders (last 5, excluding cancelled)
    const recentPurchases = [...(purchases || [])]
      .filter((p) => (p.status || '').toLowerCase() !== 'cancelled')
      .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())
      .slice(0, 5);

    const purchaseBlock = recentPurchases.length
      ? recentPurchases.map((p) => {
          const bill       = Number(p.total) || 0;
          const paidAtTime = Number(p.amount_paid) || 0;
          const extraPaid  = pmtByPurchase.get(p.id) || 0;
          const totalPaid  = paidAtTime + extraPaid;
          const remaining  = Math.max(0, bill - totalPaid);
          const poRef      = formatPurchaseRef(p.id, p.date_created);
          const dateStr    = fmtDate(p.date_created);
          const statusLine = remaining < 0.5
            ? `  Paid: ${fmtAmt(totalPaid)} — Settled ✓`
            : totalPaid > 0.5
              ? `  Paid: ${fmtAmt(totalPaid)} — *Remaining: ${fmtAmt(remaining)}*`
              : `  *Not paid yet — Balance: ${fmtAmt(bill)}*`;
          return `*${poRef}*  (${dateStr})\n  Bill: ${fmtAmt(bill)}\n${statusLine}`;
        }).join('\n\n')
      : '  No recent purchase orders';

    // Recent payments (last 5)
    const recentPmts = [...(payments || [])]
      .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())
      .slice(0, 5);
    const pmtBlock = recentPmts.length
      ? recentPmts.map((p) => {
          const note = p.notes ? ` — ${p.notes}` : '';
          return `  • ${fmtAmt(Number(p.amount))}  (${fmtDate(p.date_created)})${note}`;
        }).join('\n')
      : '  No payments on record';

    const msg = [
      `*Account Statement — ${storeName}*`,
      `Date: ${today}`,
      '',
      `Dear *${vendor.name}*,`,
      '',
      `*Total Balance Due: ${fmtAmt(netOwed)}*`,
      '',
      '━━ Recent Purchase Orders ━━',
      purchaseBlock,
      '',
      '━━ Recent Payments ━━',
      pmtBlock,
      '',
      netOwed > 0.5
        ? `Please settle *${fmtAmt(netOwed)}* at your earliest convenience.`
        : 'Your account is fully settled. Thank you!',
      `— ${storeName}`,
    ].join('\n');
    setWaMsg(msg);
    setShowWaPopup(true);
  };

  const sendWhatsAppMsg = () => {
    if (!data) return;
    const raw = data.vendor.phone || '';
    const num = '92' + raw.replace(/^0/, '').replace(/\D/g, '');
    api?.openExternalUrl?.(`https://wa.me/${num}?text=${encodeURIComponent(waMsg)}`);
    setShowWaPopup(false);
  };

  // Backend-paginated "products from this vendor" — aggregated server-side from
  // inventory_batches so it isn't limited by the 100-purchase cap on `data.purchases`.
  const [vendorProducts, setVendorProducts] = useState([]);
  const [vendorProductsLoading, setVendorProductsLoading] = useState(true);
  const [vendorProductsPage, setVendorProductsPage] = useState(1);
  const [vendorProductsHasMore, setVendorProductsHasMore] = useState(false);
  const [vendorProductsTotal, setVendorProductsTotal] = useState(0);
  const [vendorProductStats, setVendorProductStats] = useState(null);

  const loadVendorProducts = useCallback(async (page = 1, append = false) => {
    setVendorProductsLoading(true);
    try {
      const res = await api.getVendorProducts({ vendor_id: vendorId, limit: 50, page });
      if (res?.success) {
        const list = res.data?.products || [];
        setVendorProducts(prev => append ? [...prev, ...list] : list);
        setVendorProductsHasMore(res.data?.hasMore ?? false);
        setVendorProductsTotal(res.data?.total ?? 0);
        setVendorProductsPage(page);
        setVendorProductStats(res.data?.stats ?? null);
      }
    } finally {
      setVendorProductsLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { loadVendorProducts(1, false); }, [loadVendorProducts]);

  const vendorLedger = useMemo(() => {
    if (!data) return [];
    const rows = [];
    (data.purchases || []).forEach((p) => {
      if ((p.status || '').toLowerCase() !== 'cancelled') {
        rows.push({ date: new Date(p.date_created), type: 'Purchase', desc: formatPurchaseRef(p.id, p.date_created), debit: Number(p.total) || 0, credit: 0, paymentMethod: p.payment_method || undefined });
      }
    });
    (data.payments || []).forEach((p) => {
      rows.push({ date: new Date(p.date_created), type: 'Payment', desc: p.notes || 'Payment sent', debit: 0, credit: Number(p.amount) || 0, paymentDetail: p });
    });
    (data.returns || []).forEach((r) => {
      const parentPurchase = (data.purchases || []).find((p) => p.id === r.purchase_id);
      if (parentPurchase?.status === 'Cancelled') return;
      const poRef = r.purchase_id ? formatPurchaseRef(r.purchase_id, r.purchase_date || parentPurchase?.date_created) : 'N/A';
      rows.push({ date: new Date(r.date_created || r.date_returned), type: 'Return', desc: `Return – ${poRef}`, debit: 0, credit: Number(r.total_returned) || 0, returnDetail: r });
      if (r.cash_back > 0) rows.push({ date: new Date(new Date(r.date_created).getTime() + 1), type: 'Cash Back', desc: 'Cash received back for returned goods', debit: r.cash_back, credit: 0 });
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
    // Cleared / due cheques not yet saved as payments are already subtracted from "We Owe",
    // so they must appear in the ledger too or its running balance never matches.
    if (chequesEnabled) {
      const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
      cheques.filter((c) => !c.payment_id && (c.status === 'cleared' || (c.status === 'pending' && new Date(c.due_date) <= endOfToday)))
        .forEach((c) => rows.push({ date: new Date(c.due_date || c.created_at), type: 'Cheque', desc: `Cheque${c.cheque_no ? ` #${c.cheque_no}` : ''}${c.bank_name ? ` — ${c.bank_name}` : ''}`, debit: 0, credit: Number(c.amount) || 0 }));
    }
    rows.sort((a, b) => a.date.getTime() - b.date.getTime());
    let running = 0;
    const withBalance = rows.map(row => {
      running += row.debit - row.credit;
      return { ...row, balance: running };
    });
    return withBalance.reverse();
  }, [data, khataData, khataPayments, cheques, chequesEnabled]);

  // One source for every vendor statement (Export, Copy Image): period rows plus opening/closing
  // taken from the ledger's running balance.
  const statementSlice = (period, customFrom, customTo) => {
    const chrono = [...vendorLedger].reverse();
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
    return {
      rows, opening, label,
      billed: sum(['Purchase', 'Custom Bill'], 'debit'),
      paid: sum(['Payment', 'Khata Payment', 'Cheque'], 'credit') - sum(['Cash Back'], 'debit'),
      returned: sum(['Return'], 'credit'),
      closing: opening + rows.reduce((s, r) => s + (r.debit || 0) - (r.credit || 0), 0),
    };
  };

  // Sums Return credits from already-filtered ledger — excludes cancelled-purchase returns.
  const effectiveTotalReturned = useMemo(
    () => vendorLedger.filter(r => r.type === 'Return').reduce((s, r) => s + r.credit, 0),
    [vendorLedger]
  );

  // Cheques applied to the balance but NOT yet recorded as real payments in the DB.
  // Once a cheque has payment_id set, it's already counted in totalPaid — don't double-subtract.
  const appliedCheques = useMemo(() => {
    if (!chequesEnabled) return [];
    const now = new Date(); now.setHours(23, 59, 59, 999);
    return cheques.filter(c =>
      !c.payment_id &&
      (c.status === 'cleared' || (c.status === 'pending' && new Date(c.due_date) <= now))
    );
  }, [cheques, chequesEnabled]);

  const totalChequeDeduction = useMemo(
    () => appliedCheques.reduce((s, c) => s + Number(c.amount), 0),
    [appliedCheques]
  );

  const LEDGER_PAGE_SIZE = 25;

  const ledgerFilteredRows = useMemo(() => {
    if (ledgerFilter === 'all') return vendorLedger;
    const now = new Date();
    const cutoff = new Date(now); cutoff.setHours(0, 0, 0, 0);
    if (ledgerFilter === 'week') cutoff.setDate(cutoff.getDate() - 7);
    else if (ledgerFilter === 'month') cutoff.setDate(cutoff.getDate() - 30);
    return vendorLedger.filter(r => r.date >= cutoff);
  }, [vendorLedger, ledgerFilter]);

  const ledgerSearchedRows = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return ledgerFilteredRows;
    return ledgerFilteredRows.filter(row => {
      const poRef = (row.type === 'Purchase' || row.type === 'Return') && row.purchaseId
        ? formatPurchaseRef(row.purchaseId, row.date.toISOString()).toLowerCase()
        : '';
      return (
        poRef.includes(q) ||
        (row.desc ?? '').toLowerCase().includes(q) ||
        row.type.toLowerCase().includes(q) ||
        String(Math.round((row.debit || 0) + (row.credit || 0))).includes(q)
      );
    });
  }, [ledgerFilteredRows, ledgerSearch]);

  const ledgerPagedRows = useMemo(() => ledgerSearchedRows.slice(0, ledgerPage * LEDGER_PAGE_SIZE), [ledgerSearchedRows, ledgerPage]);
  const ledgerHasMore = ledgerPagedRows.length < ledgerSearchedRows.length;

  const filteredLedger = useMemo(() => {
    if (stmtPeriod === 'all') return vendorLedger;
    const now = new Date();
    const cutoff = new Date(now); cutoff.setHours(0, 0, 0, 0);
    if (stmtPeriod === 'today') { /* cutoff = start of today */ }
    else if (stmtPeriod === 'week') cutoff.setDate(cutoff.getDate() - 7);
    else if (stmtPeriod === 'month') cutoff.setDate(cutoff.getDate() - 30);
    return vendorLedger.filter(r => r.date >= cutoff);
  }, [vendorLedger, stmtPeriod]);

  const stmtStats = useMemo(() => {
    const billed = filteredLedger.filter(r => r.type === 'Purchase' || r.type === 'Custom Bill').reduce((s, r) => s + r.debit, 0);
    const paid   = filteredLedger.filter(r => r.type === 'Payment' || r.type === 'Khata Payment' || r.type === 'Cheque' || r.type === 'Cash Back').reduce((s, r) => s + r.credit - r.debit, 0);
    const ret    = filteredLedger.filter(r => r.type === 'Return').reduce((s, r) => s + r.credit, 0);
    return { billed, paid, ret };
  }, [filteredLedger]);

  // type 'pdf' = save a PDF to Downloads and open the vendor's WhatsApp chat (same as the customer's WA PDF)
  const waShareStatement = async (period = 'week', customFrom, customTo, type = 'image') => {
    if (!data) return;
    const { vendor, totalPurchased, totalPaid } = data;
    if (!vendor.phone) { addNotification('No Phone', "Vendor doesn't have a phone number.", 'warning'); return; }
    setWaSending(type);
    try {
      const pkr = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
      const netOwed = Math.max(0, totalPurchased + khataBalance - totalPaid - effectiveTotalReturned - totalChequeDeduction);
      const todayFmt = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' });

      const slice = statementSlice(period, customFrom, customTo);
      const filteredRows = slice.rows;
      const periodLabel = slice.label;
      const periodPaid = slice.paid;
      const periodReturned = slice.returned;
      const balTxt = (n) => n < -0.5 ? `${pkr(Math.abs(n))} (Credit)` : pkr(Math.max(0, n));

      const ledgerRows = filteredRows;
      const rows = ledgerRows.map(row => {
        const isDebit = row.debit > 0;
        const color = row.type === 'Purchase' ? '#dc2626' : row.type === 'Payment' ? '#16a34a' : row.type === 'Return' ? '#d97706' : row.type === 'Custom Bill' ? '#ea580c' : '#16a34a';
        return `<tr>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;font-weight:700;color:${color}">${row.type}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.desc}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${color}">${isDebit ? '+' : '−'}${Math.round(isDebit ? row.debit : row.credit).toLocaleString('en-PK')}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${row.balance > 0 ? '#dc2626' : '#16a34a'}">${balTxt(row.balance)}</td>
        </tr>`;
      }).join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Vendor Statement – ${vendor.name}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:32px;background:#fff}
h1{font-size:22px;font-weight:900;margin-bottom:3px}.sub{color:#6b7280;font-size:11px;margin-bottom:4px}
.period-badge{display:inline-block;background:#eff6ff;color:#1d4ed8;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;padding:3px 8px;border-radius:20px;margin-bottom:20px}
.kpis{display:flex;gap:12px;margin-bottom:24px}.kpi{flex:1;border:1px solid #e5e7eb;border-radius:10px;padding:14px;text-align:center}
.kpi-lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;margin-bottom:6px}
.kpi-val{font-size:17px;font-weight:900}table{width:100%;border-collapse:collapse}
th{background:#f3f4f6;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;padding:8px 10px;text-align:left}
.footer{margin-top:24px;padding-top:12px;border-top:2px solid #e5e7eb;font-size:10px;color:#9ca3af;display:flex;justify-content:space-between}</style>
</head><body>
<h1>${vendor.name}</h1>
<p class="sub">${vendor.phone ? vendor.phone + ' · ' : ''}${vendor.address || ''} · Generated ${todayFmt}</p>
<div class="period-badge">${periodLabel}</div>
<div class="kpis">
  ${period !== 'all' ? `<div class="kpi"><div class="kpi-lbl">Opening Balance</div><div class="kpi-val">${balTxt(slice.opening)}</div></div>` : ''}
  <div class="kpi"><div class="kpi-lbl">Billed</div><div class="kpi-val" style="color:#dc2626">${pkr(slice.billed)}</div></div>
  <div class="kpi"><div class="kpi-lbl">Paid</div><div class="kpi-val" style="color:#16a34a">${pkr(periodPaid)}</div></div>
  ${periodReturned > 0 ? `<div class="kpi"><div class="kpi-lbl">Returned</div><div class="kpi-val" style="color:#d97706">${pkr(periodReturned)}</div></div>` : ''}
  <div class="kpi" style="border:2px solid ${slice.closing > 0.5 ? '#fca5a5' : '#86efac'}"><div class="kpi-lbl">We Owe (Closing)</div><div class="kpi-val" style="color:${slice.closing > 0.5 ? '#dc2626' : '#16a34a'};font-size:18px">${balTxt(slice.closing)}</div></div>
</div>
<table>
  <thead><tr><th>Date</th><th>Type</th><th>Description</th><th style="text-align:right">Amount</th><th style="text-align:right">Balance</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5" style="padding:16px;text-align:center;color:#9ca3af">No transactions in this period</td></tr>'}</tbody>
</table>
<div class="footer"><span>Generated by OsaTech POS</span><span>${filteredRows.length} transactions · We owe today: ${pkr(netOwed)}</span></div>
</body></html>`;
      const res = await api?.saveStatementWa?.({ html, name: vendor.name, type });
      if (!res?.success) { addNotification('Error', res?.error || 'Failed to generate file', 'error'); return; }
      let number = vendor.phone.replace(/[^0-9]/g, '');
      if (number.startsWith('0')) number = '92' + number.substring(1);
      if (type === 'pdf') {
        window.open(`https://wa.me/${number}`, '_blank');
        addNotification('PDF ready — attach it!', 'The file is in your Downloads. Attach it in WhatsApp.', 'success');
      } else if (res?.clipboard) {
        setWaImageDone(number);
        setWaImageCopied(number);
        // Modal transitions to done step — no toast needed
      }
    } catch (err) {
      addNotification('Error', err?.message || 'Unknown error', 'error');
      setWaImagePeriodPicker(false);
    } finally {
      setWaSending(null);
    }
  };

  const exportStatement = async (period = 'all', customFrom, customTo) => {
    if (!data) return;
    setIsExporting(true);
    try {
      const { vendor, balance, totalPurchased, totalPaid } = data;
      const totalReturned = effectiveTotalReturned;

      // Period rows + opening balance from the shared statement slice (same numbers as Copy Image).
      const slice = statementSlice(period, customFrom, customTo);
      const exportRows = [...slice.rows].reverse(); // newest-first
      const periodLabel = slice.label;
      const openingBalance = slice.opening;

      const rows = exportRows.map((row, idx) => {
        const prev = idx < exportRows.length - 1 ? exportRows[idx + 1].balance : openingBalance;
        const isDebitRow = row.debit > 0;
        const amt  = isDebitRow ? row.debit : row.credit;
        const sign = isDebitRow ? '+' : '−';
        const color = row.type === 'Purchase' ? '#dc2626' : row.type === 'Custom Bill' ? '#ea580c' : row.type === 'Return' ? '#d97706' : '#16a34a';
        return `<tr>
          <td>${row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td style="font-weight:700;color:${color}">${row.type}</td>
          <td>${row.desc}</td>
          <td style="text-align:right;color:#6b7280">${fmtPKR(prev)}</td>
          <td style="text-align:right;font-weight:700;color:${color}">${sign}${(Math.round(amt)).toLocaleString('en-PK')}</td>
          <td style="text-align:right;font-weight:700;color:${row.balance > 0 ? '#dc2626' : '#16a34a'}">${row.balance < -0.5 ? 'Credit' : fmtPKR(row.balance)}</td>
        </tr>`;
      }).join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Vendor Statement – ${vendor.name}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:#111;margin:0;padding:28px}
  h1{font-size:20px;margin:0 0 2px}
  .sub{color:#6b7280;font-size:11px;margin:0 0 20px}
  .kpi{display:flex;gap:16px;margin-bottom:24px}
  .kpi-card{flex:1;border:1px solid #e5e7eb;border-radius:10px;padding:14px;text-align:center}
  .kpi-label{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;margin-bottom:6px}
  .kpi-val{font-size:18px;font-weight:900}
  table{width:100%;border-collapse:collapse;margin-top:4px;border:1px solid #e5e7eb}
  th{background:#f3f4f6;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;padding:8px 10px;text-align:left;border-right:1px solid #e5e7eb}
  th:last-child{border-right:none}
  td{padding:8px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;border-right:1px solid #f0f0f0}
  td:last-child{border-right:none}
  tr:last-child td{border-bottom:none}
  .footer{margin-top:24px;padding-top:12px;border-top:2px solid #e5e7eb;display:flex;justify-content:space-between;font-size:11px;color:#6b7280}
</style></head><body>
<h1>${vendor.name}</h1>
<p class="sub">${vendor.phone ? vendor.phone + ' · ' : ''}${vendor.address || ''} · Period: ${periodLabel} · Generated ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
<div class="kpi">
  ${period !== 'all' ? `<div class="kpi-card"><div class="kpi-label">Opening Balance</div><div class="kpi-val">${slice.opening < -0.5 ? `${fmtPKR(Math.abs(slice.opening))} (Credit)` : fmtPKR(slice.opening)}</div></div>` : ''}
  <div class="kpi-card"><div class="kpi-label">Billed</div><div class="kpi-val" style="color:#dc2626">${fmtPKR(slice.billed)}</div></div>
  <div class="kpi-card"><div class="kpi-label">Paid</div><div class="kpi-val" style="color:#16a34a">${fmtPKR(slice.paid)}</div></div>
  ${slice.returned > 0.5 ? `<div class="kpi-card"><div class="kpi-label">Returns</div><div class="kpi-val" style="color:#d97706">${fmtPKR(slice.returned)}</div></div>` : ''}
  <div class="kpi-card"><div class="kpi-label">Closing Balance</div><div class="kpi-val" style="color:${slice.closing > 0.5 ? '#dc2626' : '#16a34a'}">${slice.closing < -0.5 ? `${fmtPKR(Math.abs(slice.closing))} (Credit)` : fmtPKR(slice.closing)}</div></div>
</div>
<table>
  <thead><tr>
    <th>Date</th><th>Type</th><th>Description</th>
    <th style="text-align:right">Prev Balance</th>
    <th style="text-align:right">Amount</th>
    <th style="text-align:right">Balance After</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="footer">
  <span>OsaTech POS · Vendor Statement · Period: ${periodLabel} · ${exportRows.length} transactions</span>
  <span>Closing balance: <strong style="color:${slice.closing > 0.5 ? '#dc2626' : '#16a34a'}">${slice.closing < -0.5 ? fmtPKR(Math.abs(slice.closing)) + ' (Credit)' : fmtPKR(slice.closing)}</strong></span>
</div>
</body></html>`;
      await api.saveInvoicePdf(html);
    } finally {
      setIsExporting(false);
    }
  };

  if (loading || !data) {
    return createPortal(
      <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center">
        <div className="w-9 h-9 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
      </div>,
      document.body
    );
  }

  const { vendor, purchases, payments, returns, history, totalPurchased, totalPaid, balance } = data;
  const totalReturned = effectiveTotalReturned;

  const filteredPurchases = (() => {
    if (purchasePeriod === 'all') return purchases;
    const now = new Date();
    const cutoff = new Date(now);
    cutoff.setHours(0, 0, 0, 0);
    if (purchasePeriod === 'today') { /* cutoff already start of today */ }
    else if (purchasePeriod === 'weekly') cutoff.setDate(cutoff.getDate() - 7);
    else if (purchasePeriod === 'monthly') cutoff.setDate(cutoff.getDate() - 30);
    return purchases.filter(p => new Date(p.date_created) >= cutoff);
  })();

  const visiblePurchases = filteredPurchases.slice(0, purchasePage * PURCHASES_PER_PAGE);
  const hasMorePurchases = visiblePurchases.length < filteredPurchases.length;
  const settledCount = purchases.filter(p => p.remaining <= 0.5 && p.status !== 'Cancelled').length;
  const unpaidCount = purchases.filter(p => p.remaining > 0.5 && p.status !== 'Cancelled').length;
  const totalDiscount = purchases.filter((p) => p.status !== 'Cancelled').reduce((acc, p) => acc + (Number(p.discount) || 0), 0);
  const totalCostValue = vendorProductStats?.total_cost_value ?? 0;

  const portal = createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150 overflow-hidden">

        {/* Close */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 w-8 h-8 rounded-[0.75rem] bg-muted/70 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
        >
          <X size={15} />
        </button>

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">

          {/* ── Vendor Profile Header ── */}
          {(() => {
            const netOwed = Math.max(0, totalPurchased + khataBalance - totalPaid - totalReturned - totalChequeDeduction);
            return (
              <div className="px-8 max-sm:px-4 pt-6 max-sm:pt-4 pb-0 border-b border-border shrink-0">

                {/* Row 1: avatar + name + balance we owe */}
                <div className="flex items-start justify-between gap-4 mb-4 pr-10 max-sm:flex-col max-sm:gap-3 max-sm:pr-0">
                  <div className="flex items-center gap-4 max-sm:gap-3 max-sm:pr-10">
                    <div className="w-14 h-14 max-sm:h-11 max-sm:w-11 rounded-[1rem] flex items-center justify-center text-2xl font-bold text-primary bg-primary/10 shrink-0">
                      {vendor.name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-foreground leading-tight tracking-tight">{vendor.name}</h2>
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1.5">
                        {vendor.phone && (
                          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <Phone size={11} className="shrink-0" />{vendor.phone}
                          </span>
                        )}
                        {vendor.address && (
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground/70">
                            <MapPin size={11} className="shrink-0" />{vendor.address}
                          </span>
                        )}
                        {vendor.created_at && (
                          <span className="text-xs text-muted-foreground/50">
                            Vendor since {new Date(vendor.created_at).toLocaleDateString('en-PK', { month: 'short', year: 'numeric' })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Balance we owe the vendor */}
                  <div className="text-right shrink-0 max-sm:text-left">
                    <p className="text-[11px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-1">
                      {netOwed > 0.5 ? 'We Owe (Baqi)' : 'All Settled'}
                    </p>
                    <p className={cn(
                      'text-[2rem] font-bold tabular-nums leading-none tracking-tight',
                      netOwed > 0.5 ? 'text-foreground' : 'text-emerald-500 dark:text-emerald-400'
                    )}>
                      {fmtPKR(netOwed)}
                    </p>
                    {netOwed <= 0.5 && (
                      <p className="text-xs text-emerald-500 dark:text-emerald-400 mt-1">All settled ✓</p>
                    )}
                  </div>
                </div>

                {/* Row 2: key stats + WhatsApp button */}
                <div className="flex items-center justify-between gap-4 pb-4 max-sm:gap-2">
                  <div className="flex min-w-0 items-center gap-6 max-sm:gap-4 max-sm:overflow-x-auto max-sm:whitespace-nowrap max-sm:[scrollbar-width:none]">
                    <div>
                      <p className="text-[11px] text-muted-foreground/60 mb-0.5">Total Purchased</p>
                      <p className="text-sm font-bold tabular-nums">{fmtPKR(totalPurchased + khataBalance)}</p>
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
                      <p className="text-[11px] text-muted-foreground/60 mb-0.5">Orders</p>
                      <p className="text-sm font-bold">
                        {purchases.length}
                        {purchases.length > 0 && (
                          <span className="text-muted-foreground/50 font-normal text-xs ml-1">({settledCount} settled)</span>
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
                    {vendorProductStats?.total_products > 0 && (
                      <>
                        <div className="w-px h-7 bg-border/70" />
                        <div>
                          <p className="text-[11px] text-muted-foreground/60 mb-0.5">Products</p>
                          <p className="text-sm font-bold">{vendorProductStats.total_products}</p>
                        </div>
                      </>
                    )}
                    {chequesEnabled && totalChequeDeduction > 0.5 && (
                      <>
                        <div className="w-px h-7 bg-border/70" />
                        <div>
                          <p className="text-[11px] text-muted-foreground/60 mb-0.5">Cheques Applied</p>
                          <p className="text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">{fmtPKR(totalChequeDeduction)}</p>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {vendor.phone && (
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
                  <TabsTrigger value="purchases" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <Receipt size={12} /> Purchases
                    {purchases.length > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {purchases.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="products" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <Package size={12} /> Products
                    {vendorProductsTotal > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {vendorProductsTotal}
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
                    {returns.length > 0 && (
                      <span className="ml-0.5 bg-muted text-muted-foreground text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                        {returns.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="activity" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <History size={12} /> Activity
                  </TabsTrigger>
                  <TabsTrigger value="cheques" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 py-2.5 text-xs font-medium gap-1.5 text-muted-foreground data-[state=active]:text-foreground transition-colors">
                    <Banknote size={12} /> Cheques
                    {chequesEnabled && cheques.filter(c => c.status === 'pending').length > 0 && (
                      <span className="ml-0.5 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {cheques.filter(c => c.status === 'pending').length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* ── LEDGER ── */}
              <TabsContent value="ledger" className="flex-1 overflow-y-auto m-0">
                {(() => {
                  const netOwed     = Math.max(0, totalPurchased + khataBalance - totalPaid - totalReturned - totalChequeDeduction);
                  const latestPurch = purchases.find((p) => p.status !== 'Cancelled');
                  const latestAmt   = latestPurch ? Number(latestPurch.total) : 0;
                  const latestPurchDate = latestPurch ? new Date(latestPurch.date_created) : null;
                  // Payments made since the latest purchase was created
                  const received = latestPurchDate
                    ? payments.filter((p) => new Date(p.date_added || p.date_created) >= latestPurchDate)
                        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
                    : 0;
                  // prevBaqi = what was owed before this purchase (back-derived so the math closes)
                  const prevBaqi    = Math.max(0, netOwed - latestAmt + received);
                  const totalDueLine = prevBaqi + latestAmt;
                  const latestDiscount  = Number(latestPurch?.discount) || 0;
                  const latestTransport = Number(latestPurch?.transport_charges) || 0;
                  const afterPay    = Math.max(0, netOwed - Number(genPayAmount || 0));
                  return (
                    <div className="p-5 space-y-4">

                      {/* ── Balance summary card ── */}
                      <div className="rounded-[1rem] overflow-hidden border border-border bg-card shadow-xs">
                        {/* Remaining banner */}
                        <div className={cn(
                          'px-6 py-5 flex items-center justify-between gap-4 max-sm:flex-wrap max-sm:px-4',
                          netOwed > 0.5 ? 'bg-rose-500/6 border-b border-rose-500/15' : 'bg-emerald-500/6 border-b border-emerald-500/15'
                        )}>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-1">Remaining Baqi (We Owe)</p>
                            <p className={cn('text-3xl font-black tabular-nums leading-none', netOwed > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                              {fmtPKR(netOwed)}
                            </p>
                            {netOwed <= 0.5 && <p className="text-[10px] text-emerald-600 font-semibold mt-1">All settled ✓</p>}
                          </div>
                          <button
                            onClick={() => setShowPayPanel(v => !v)}
                            className={cn(
                              'shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-[0.75rem] text-sm font-bold transition-all shadow-xs',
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
                          <div className="px-6 py-4 border-b border-border bg-emerald-500/3 space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Amount (PKR)</label>
                                <Input type="number" placeholder="Enter amount" value={genPayAmount}
                                  onChange={e => setGenPayAmount(e.target.value)} className="h-9 font-semibold" autoFocus />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-muted-foreground block mb-1.5">Account</label>
                                <select value={genPayAccountId ?? ''} onChange={e => setGenPayAccountId(Number(e.target.value) || null)}
                                  className="w-full h-9 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-sm font-medium focus:outline-hidden focus:ring-1 focus:ring-ring">
                                  {accounts.length === 0 && <option value="">No accounts</option>}
                                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                </select>
                              </div>
                            </div>
                            <Input placeholder="Notes (optional)" value={genPayNotes} onChange={e => setGenPayNotes(e.target.value)} className="h-9" />
                            {genPayAmount && Number(genPayAmount) > 0 && (
                              <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
                                <span>After payment:</span>
                                <span className={cn('font-bold tabular-nums', afterPay > 0.5 ? 'text-rose-600' : 'text-emerald-600')}>{fmtPKR(afterPay)}</span>
                              </div>
                            )}
                            <button
                              disabled={isSavingPay || !genPayAmount || Number(genPayAmount) <= 0}
                              onClick={async () => {
                                const amt = parseFloat(genPayAmount);
                                if (!amt || amt <= 0 || !data) return;
                                setIsSavingPay(true);
                                try {
                                  const res = await api.addVendorPayment({ vendor_id: data.vendor.id, amount: amt, notes: genPayNotes || undefined, account_id: genPayAccountId || undefined });
                                  if (res?.success) { addNotification('Payment Recorded', `${fmtPKR(amt)} logged`, 'success'); setGenPayAmount(''); setGenPayNotes(''); setShowPayPanel(false); load(); }
                                  else { addNotification('Error', res?.error || 'Payment failed', 'error'); }
                                } finally { setIsSavingPay(false); }
                              }}
                              className="w-full h-9 rounded-[0.75rem] bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-30 transition-all flex items-center justify-center gap-2"
                            >
                              <Check size={14} /> {isSavingPay ? 'Saving…' : `Confirm ${genPayAmount ? fmtPKR(Number(genPayAmount)) : 'Payment'}`}
                            </button>
                          </div>
                        )}

                        {/* Breakdown rows (photo format) */}
                        <div className="divide-y divide-border/60">
                          {[
                            { label: 'Discount',          value: latestDiscount,  color: latestDiscount > 0.5 ? 'text-purple-600 dark:text-purple-400' : 'text-muted-foreground', prefix: '- ' },
                            { label: 'Transport Charges', value: latestTransport, color: latestTransport > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground',   prefix: '+ ' },
                            { label: 'Total Due',        value: totalDueLine,  color: 'text-foreground font-black',                                                  prefix: '= ', border: true },
                            { label: 'Amount Received',  value: received,      color: 'text-emerald-600 dark:text-emerald-400',                                      prefix: '− ' },
                            { label: 'Remaining Baqi',   value: netOwed,       color: netOwed > 0.5 ? 'text-rose-600 dark:text-rose-400 font-black' : 'text-emerald-600 dark:text-emerald-400 font-black', prefix: '= ', border: true },
                          ].map((row, i) => (
                            <div key={i} className={cn('flex items-center justify-between px-6 py-3', row.border && 'bg-muted/30')}>
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-muted-foreground">{row.label}</span>
                                {row.badge && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">{row.badge}</span>}
                              </div>
                              <span className={cn('text-sm tabular-nums font-semibold', row.color)}>
                                {row.prefix}{fmtPKR(row.value)}
                              </span>
                            </div>
                          ))}
                        </div>
                        {/* Historical totals footnote */}
                        <div className="px-6 py-2.5 border-t border-border/40 bg-muted/20 flex items-center justify-between gap-4 flex-wrap">
                          <span className="text-[10px] text-muted-foreground/50 font-medium">All-time invoiced: {fmtPKR(totalPurchased + khataBalance)}</span>
                          {totalDiscount > 0.5 && <span className="text-[10px] font-medium text-violet-500/70">Discount: {fmtPKR(totalDiscount)}</span>}
                          <span className="text-[10px] text-muted-foreground/50 font-medium">Total paid: {fmtPKR(totalPaid + totalReturned)}</span>
                        </div>
                      </div>

                      {/* ── Running Ledger Table ── */}
                      <div className="rounded-[1rem] border border-border overflow-hidden">
                        {/* Header + filter */}
                        <div className="px-5 py-3 border-b border-border bg-muted/20">
                          <div className="flex items-center justify-between mb-2.5">
                            <p className="text-xs font-bold text-foreground">All Transactions</p>
                            <div className="flex items-center gap-2">
                              <p className="text-[10px] text-muted-foreground">
                                {ledgerSearch.trim()
                                  ? `${ledgerSearchedRows.length} results`
                                  : ledgerFilter !== 'all'
                                    ? `${ledgerFilteredRows.length} of ${vendorLedger.length} entries`
                                    : `${vendorLedger.length} entries`}
                              </p>
                              {vendor.phone && (
                                <>
                                  <button
                                    onClick={() => waShareStatement('all', undefined, undefined, 'pdf')}
                                    disabled={waSending !== null || vendorLedger.length === 0}
                                    title="Send PDF statement via WhatsApp"
                                    className="h-7 px-2 text-[10px] font-bold rounded-[calc(var(--radius)-2px)] border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors disabled:opacity-40 flex items-center gap-1"
                                  >
                                    {waSending === 'pdf' ? '⏳' : '📄'} WA PDF
                                  </button>
                                  {waImageCopied ? (
                                    <button
                                      onClick={() => { window.open(`https://wa.me/${waImageCopied}`, '_blank'); setWaImageCopied(null); }}
                                      title="Open WhatsApp and paste the image with Ctrl+V"
                                      className="h-7 px-2 text-[10px] font-bold rounded-[calc(var(--radius)-2px)] bg-emerald-500 text-white hover:bg-emerald-600 transition-colors flex items-center gap-1 animate-pulse"
                                    >
                                      Open WhatsApp
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => { setWaImagePeriod('week'); setWaImageCustomFrom(''); setWaImageCustomTo(''); setWaImageDone(null); setWaImagePeriodPicker(true); }}
                                      disabled={waSending !== null || vendorLedger.length === 0}
                                      title="Copy image statement to clipboard for WhatsApp"
                                      className="h-7 px-2 text-[10px] font-bold rounded-[calc(var(--radius)-2px)] border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950 transition-colors disabled:opacity-40 flex items-center gap-1"
                                    >
                                      {waSending === 'image' ? '⏳' : '📋'} Copy Image
                                    </button>
                                  )}
                                </>
                              )}
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={isExporting || vendorLedger.length === 0}
                                    className="h-7 px-2.5 text-[10px] font-bold gap-1.5 border-border/60 hover:bg-muted"
                                  >
                                    <FileDown size={11} />
                                    {isExporting ? 'Exporting…' : 'Export Statement'}
                                    <ChevronDown size={10} />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44" style={{ zIndex: 20000 }}>
                                  <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Period</DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => exportStatement('week')} className="text-xs gap-2 cursor-pointer">
                                    <span className="text-muted-foreground">📅</span> This Week
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => exportStatement('month')} className="text-xs gap-2 cursor-pointer">
                                    <span className="text-muted-foreground">🗓️</span> This Month
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => exportStatement('all')} className="text-xs gap-2 cursor-pointer font-semibold">
                                    <span className="text-muted-foreground">📋</span> All Time
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => { setCustomFromDate(''); setCustomToDate(''); setShowCustomDateRange(true); }} className="text-xs gap-2 cursor-pointer font-semibold">
                                    <CalendarRange size={12} className="text-muted-foreground" /> Custom Date Range…
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 bg-background/60 rounded-[0.75rem] p-0.5">
                            {(['today', 'week', 'month', 'all']).map(f => (
                              <button
                                key={f}
                                onClick={() => { setLedgerFilter(f); setLedgerPage(1); }}
                                className={cn(
                                  'flex-1 px-2 py-1.5 rounded-lg text-[10px] font-semibold transition-all',
                                  ledgerFilter === f
                                    ? 'bg-primary text-primary-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground'
                                )}
                              >
                                {f === 'today' ? 'Today' : f === 'week' ? 'Week' : f === 'month' ? 'Month' : 'All'}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2">
                            <Input
                              placeholder="Search by PO, amount, type, or note…"
                              value={ledgerSearch}
                              onChange={e => { setLedgerSearch(e.target.value); setLedgerPage(1); }}
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>

                        {vendorLedger.length === 0 ? (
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
                              const isDebit  = row.debit > 0;
                              const isPaymentRow = (row.type === 'Payment' || row.type === 'Khata Payment') && row.paymentDetail;
                              const typeColor = row.type === 'Purchase' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                : row.type === 'Custom Bill' ? 'bg-orange-500/10 text-orange-700 dark:text-orange-400'
                                : row.type === 'Return' || row.type === 'Cash Back' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
                              const timeStr = row.date.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', hour12: true });
                              return (
                                <div
                                  key={idx}
                                  onClick={isPaymentRow ? () => setLedgerPaymentPopup(row.paymentDetail) : undefined}
                                  className={cn('flex items-center gap-3 px-5 py-3 hover:bg-muted/20 transition-colors', isPaymentRow && 'cursor-pointer')}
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
                                      {isPaymentRow && <span className="text-[10px] text-primary/60 font-medium">tap for details</span>}
                                    </div>
                                    <span className="text-xs text-muted-foreground">{row.desc}</span>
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
                <div className="p-6 max-sm:p-4 space-y-5">

                  {/* ── Balance hero ── */}
                  {(() => {
                    const totalOwed = Math.max(0, totalPurchased + khataBalance - totalPaid - totalReturned);
                    const afterPay = Math.max(0, totalOwed - Number(genPayAmount || 0));
                    return (
                      <div className="rounded-[1rem] border border-border bg-card p-5 max-sm:p-4">
                        <div className="flex items-start justify-between gap-4 max-sm:flex-wrap">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">Total Outstanding</p>
                            <p className={cn('text-[2.2rem] font-black tabular-nums leading-none tracking-tight', totalOwed > 0.5 ? 'text-foreground' : 'text-emerald-600 dark:text-emerald-400')}>
                              {fmtPKR(totalOwed)}
                            </p>
                            <p className="text-[10px] text-muted-foreground/70 mt-2 tabular-nums">
                              {fmtPKR(totalPurchased + khataBalance)} owed
                              {totalPaid > 0 && <> · <span className="text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)} paid</span></>}
                            </p>
                          </div>
                          <button
                            onClick={() => setShowPayPanel(v => !v)}
                            className={cn(
                              'shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-[0.75rem] text-sm font-semibold transition-all',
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
                                  className="w-full h-9 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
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
                              onClick={async () => {
                                const amt = parseFloat(genPayAmount);
                                if (!amt || amt <= 0 || !data) return;
                                setIsSavingPay(true);
                                try {
                                  const res = await api.addVendorPayment({
                                    vendor_id: data.vendor.id,
                                    amount: amt,
                                    notes: genPayNotes || undefined,
                                    account_id: genPayAccountId || undefined,
                                  });
                                  if (res?.success) {
                                    addNotification('Payment Recorded', `${fmtPKR(amt)} logged`, 'success');
                                    setGenPayAmount(''); setGenPayNotes(''); setShowPayPanel(false);
                                    load();
                                  } else {
                                    addNotification('Error', res?.error || 'Payment failed', 'error');
                                  }
                                } finally { setIsSavingPay(false); }
                              }}
                              className="w-full h-9 rounded-[0.75rem] bg-foreground text-background text-sm font-semibold hover:opacity-90 disabled:opacity-30 transition-all flex items-center justify-center gap-2"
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
                  <div className={cn('grid gap-3', totalDiscount > 0.5 ? 'grid-cols-4 max-sm:grid-cols-2' : 'grid-cols-3 max-sm:gap-2')}>
                    {[
                      { label: 'Billed', value: stmtStats.billed, count: `${filteredLedger.filter(r => r.type === 'Purchase').length} orders`, accent: 'text-foreground' },
                      ...(totalDiscount > 0.5 ? [{ label: 'Discount', value: totalDiscount, count: 'all-time', accent: 'text-violet-600 dark:text-violet-400' }] : []),
                      { label: 'Paid', value: stmtStats.paid, count: `${filteredLedger.filter(r => r.type === 'Payment').length} payments`, accent: 'text-emerald-600 dark:text-emerald-400' },
                      { label: 'Returned', value: stmtStats.ret, count: `${filteredLedger.filter(r => r.type === 'Return').length} returns`, accent: 'text-amber-600 dark:text-amber-400' },
                    ].map(s => (
                      <div key={s.label} className="rounded-[0.75rem] border border-border/60 px-4 max-sm:px-2.5 py-3">
                        <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">{s.label}</p>
                        <p className={cn('text-base max-sm:text-[13px] font-black tabular-nums', s.accent)}>{fmtPKR(s.value)}</p>
                        <p className="text-[10px] text-muted-foreground/60 mt-1">{s.count}</p>
                      </div>
                    ))}
                  </div>

                  {/* ── Period filter + export ── */}
                  <div className="flex items-center justify-between max-sm:flex-wrap max-sm:gap-2">
                    <div className="flex items-center gap-1 bg-muted/40 rounded-[0.75rem] p-1">
                      {(['today', 'week', 'month', 'all']).map(p => (
                        <button
                          key={p}
                          onClick={() => setStmtPeriod(p)}
                          className={cn(
                            'px-3 py-1 rounded-lg text-[11px] font-semibold transition-all',
                            stmtPeriod === p
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {p === 'today' ? 'Today' : p === 'week' ? 'Week' : p === 'month' ? 'Month' : 'All'}
                        </button>
                      ))}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          disabled={isExporting || vendorLedger.length === 0}
                          className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
                        >
                          <FileDown size={13} />
                          {isExporting ? 'Exporting…' : 'Export Statement'}
                          <ChevronDown size={10} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44" style={{ zIndex: 20000 }}>
                        <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Period</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => exportStatement('week')} className="text-xs gap-2 cursor-pointer">
                          <span className="text-muted-foreground">📅</span> This Week
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportStatement('month')} className="text-xs gap-2 cursor-pointer">
                          <span className="text-muted-foreground">🗓️</span> This Month
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => exportStatement('all')} className="text-xs gap-2 cursor-pointer font-semibold">
                          <span className="text-muted-foreground">📋</span> All Time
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
                    <EmptyState icon={<TrendingUp size={36} />} text={vendorLedger.length === 0 ? 'No transactions yet' : 'No transactions in this period'} />
                  ) : (
                    <div className="rounded-[1rem] border border-border overflow-hidden">
                      {filteredLedger.map((row, idx) => {
                        const prevBalance = idx < filteredLedger.length - 1 ? filteredLedger[idx + 1].balance : 0;
                        const isPurchase   = row.type === 'Purchase';
                        const isReturn     = row.type === 'Return';
                        const isCustomBill = row.type === 'Custom Bill';
                        const isDebit      = row.debit > 0;
                        const amt          = isDebit ? row.debit : row.credit;
                        const accentColor  = isPurchase ? 'bg-rose-500' : isReturn || row.type === 'Cash Back' ? 'bg-amber-500' : isCustomBill ? 'bg-orange-500' : 'bg-emerald-500';
                        const amtColor     = isDebit ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400';
                        return (
                          <div key={idx} className={cn('flex gap-0 border-b border-border/50 last:border-0 hover:bg-muted/20 transition-colors', idx % 2 === 0 ? '' : '')}>
                            {/* Accent stripe */}
                            <div className={cn('w-[3px] shrink-0', accentColor)} />

                            <div className="flex-1 px-4 py-3.5">
                              {/* Top row: type + date + prev balance */}
                              <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-black uppercase tracking-wide text-muted-foreground/60">
                                    {isPurchase ? 'New Bill' : isReturn ? 'Return' : isCustomBill ? 'Custom Bill' : row.type === 'Cash Back' ? 'Cash received back' : 'Payment'}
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
                                  {isDebit ? '+' : '−'}{(Math.round(amt)).toLocaleString('en-PK')}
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

              {/* ── PURCHASES ── */}
              <TabsContent value="purchases" className="flex-1 overflow-y-auto m-0 p-5 space-y-3">
                {/* Stats summary */}
                {purchases.length > 0 && (() => {
                  const activePurchases = filteredPurchases.filter(p => p.status !== 'Cancelled');
                  const purBilled = activePurchases.reduce((s, p) => s + (Number(p.total) || 0), 0);
                  const purDiscount = activePurchases.reduce((s, p) => s + (Number(p.discount) || 0), 0);
                  const purPaid = activePurchases.reduce((s, p) => s + (Number(p.amountPaid) || 0), 0);
                  const purDue = activePurchases.reduce((s, p) => s + Math.max(0, Number(p.remaining) || 0), 0);
                  return (
                    <div className={cn('grid gap-3', purDiscount > 0.5 ? 'grid-cols-4 max-sm:grid-cols-2' : 'grid-cols-3')}>
                      <div className="rounded-[0.75rem] border border-border/60 px-3 py-2.5">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Billed</p>
                        <p className="text-sm font-black tabular-nums">{fmtPKR(purBilled)}</p>
                        <p className="text-[10px] text-muted-foreground/60">{activePurchases.length} orders</p>
                      </div>
                      {purDiscount > 0.5 && (
                        <div className="rounded-[0.75rem] border border-border/60 px-3 py-2.5">
                          <p className="text-[10px] text-muted-foreground font-semibold mb-1">Discount</p>
                          <p className="text-sm font-black tabular-nums text-violet-600 dark:text-violet-400">{fmtPKR(purDiscount)}</p>
                        </div>
                      )}
                      <div className="rounded-[0.75rem] border border-border/60 px-3 py-2.5">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Paid</p>
                        <p className="text-sm font-black tabular-nums text-emerald-600 dark:text-emerald-400">{fmtPKR(purPaid)}</p>
                        <p className="text-[10px] text-muted-foreground/60">{activePurchases.filter(p => p.amountPaid > 0.5).length} with payment</p>
                      </div>
                      <div className="rounded-[0.75rem] border border-border/60 px-3 py-2.5">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Outstanding</p>
                        <p className={cn('text-sm font-black tabular-nums', purDue > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>{fmtPKR(purDue)}</p>
                        <p className="text-[10px] text-muted-foreground/60">{activePurchases.filter(p => p.remaining > 0.5).length} unpaid</p>
                      </div>
                    </div>
                  );
                })()}
                {/* Period filter */}
                <div className="flex items-center gap-1.5 pb-2 border-b border-border/60">
                  {(['weekly', 'monthly', 'today', 'all']).map(p => (
                    <button
                      key={p}
                      onClick={() => setPurchasePeriod(p)}
                      className={cn(
                        'px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors',
                        purchasePeriod === p
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      )}
                    >
                      {p === 'weekly' ? 'This Week' : p === 'monthly' ? 'This Month' : p === 'today' ? 'Today' : 'All Time'}
                    </button>
                  ))}
                  {purchasePeriod !== 'all' && filteredPurchases.length !== purchases.length && (
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {filteredPurchases.length} of {purchases.length}
                    </span>
                  )}
                </div>
                {filteredPurchases.length === 0 ? (
                  <EmptyState icon={<Receipt size={36} />} text={purchases.length === 0 ? 'No purchases yet' : 'No purchases in this period'} />
                ) : (
                  <>
                    {/* Column header */}
                    <div className="hidden md:grid grid-cols-[24px_1fr_96px_100px_100px_72px] gap-3 px-3 pb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground border-b border-border">
                      <span />
                      <span>Order</span>
                      <span className="text-right">Total</span>
                      <span className="text-right">Paid</span>
                      <span className="text-right">Due</span>
                      <span className="text-center">Status</span>
                    </div>

                    {visiblePurchases.map(purchase => {
                      const st = purchaseStatus(purchase);
                      const isExpanded = expandedPurchaseId === purchase.id;
                      const ref = formatPurchaseRef(purchase.id, purchase.date_created);
                      return (
                        <div
                          key={purchase.id}
                          className={cn(
                            'border rounded-[0.75rem] overflow-hidden transition-all duration-150',
                            isExpanded ? 'border-primary/40 shadow-xs' : 'border-border/60 hover:border-border'
                          )}
                        >
                          {/* Purchase row */}
                          <div className="flex items-stretch group">
                            <button
                              className="flex-1 grid grid-cols-[24px_1fr_96px_100px_100px_72px] gap-3 items-center px-3 py-3.5 hover:bg-muted/20 transition-colors text-left"
                              onClick={() => setExpandedPurchaseId(isExpanded ? null : purchase.id)}
                            >
                              <ChevronRight
                                size={14}
                                className={cn('text-muted-foreground/50 transition-transform shrink-0', isExpanded && 'rotate-90 text-primary')}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-foreground truncate">{ref}</p>
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                  {fmtDate(purchase.date_created)}
                                  {purchase.items?.length > 0 && (
                                    <span className="ml-1.5 text-muted-foreground/60">· {purchase.items.length} batch{purchase.items.length !== 1 ? 'es' : ''}</span>
                                  )}
                                </p>
                              </div>
                              <p className="text-xs font-bold text-right tabular-nums">{fmtPKR(purchase.total)}</p>
                              <p className="text-xs font-semibold text-right text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(purchase.amountPaid)}</p>
                              <p className={cn(
                                'text-xs font-bold text-right tabular-nums',
                                purchase.remaining > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
                              )}>
                                {fmtPKR(Math.max(0, purchase.remaining))}
                              </p>
                              <div className="flex justify-center">
                                <span className={cn('text-[10px] font-bold px-2.5 py-0.5 rounded-full', st.cls)}>
                                  {st.label}
                                </span>
                              </div>
                            </button>
                            {/* Three-dot menu — only for non-cancelled purchases */}
                            {purchase.status !== 'Cancelled' && (
                              <div className="flex items-center pr-2 opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100 transition-opacity shrink-0">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <button className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                                      <MoreHorizontal size={14} />
                                    </button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-44">
                                    <DropdownMenuItem onClick={() => {
                                      setEditingPurchaseId(purchase.id);
                                      setEditBillNo(purchase.bill_no || '');
                                      setEditDate(purchase.date_created ? purchase.date_created.slice(0, 10) : '');
                                      setEditDiscount(purchase.discount ? String(purchase.discount) : '');
                                      setExpandedPurchaseId(purchase.id);
                                    }}>
                                      <Pencil size={13} className="mr-2" /> Edit Bill
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive"
                                      onClick={() => { setCancelConfirmId(purchase.id); setExpandedPurchaseId(purchase.id); }}
                                    >
                                      <X size={13} className="mr-2" /> Cancel Purchase
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            )}
                          </div>

                          {/* Expanded detail */}
                          {isExpanded && (
                            <div className="border-t border-border/40 bg-muted/10">

                              {/* Edit bill form */}
                              {editingPurchaseId === purchase.id && (
                                <div className="px-5 pt-4 pb-3 border-b border-border/40 bg-primary/5">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-primary mb-3">
                                    <Pencil size={10} className="inline mr-1 mb-0.5" /> Edit Bill Details
                                  </p>
                                  <div className="grid grid-cols-3 gap-2">
                                    <div>
                                      <label className="text-[10px] text-muted-foreground font-medium block mb-1">Bill / Reference No.</label>
                                      <Input
                                        value={editBillNo}
                                        onChange={e => setEditBillNo(e.target.value)}
                                        placeholder="e.g. BL-001"
                                        className="h-7 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-[10px] text-muted-foreground font-medium block mb-1">Date</label>
                                      <DatePickerInput
                                        value={editDate}
                                        onChange={(__dv) => setEditDate(__dv)}
                                        className="h-7 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-[10px] text-muted-foreground font-medium block mb-1">Discount (PKR)</label>
                                      <Input
                                        type="number" min="0"
                                        value={editDiscount}
                                        onChange={e => setEditDiscount(e.target.value)}
                                        placeholder="0"
                                        className="h-7 text-xs"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex gap-2 mt-3">
                                    <Button
                                      size="sm" className="h-7 text-xs px-3 gap-1"
                                      disabled={isSavingEdit}
                                      onClick={() => savePurchaseEdit(purchase.id)}
                                    >
                                      <Check size={11} /> Save Changes
                                    </Button>
                                    <Button
                                      size="sm" variant="ghost" className="h-7 text-xs"
                                      onClick={() => setEditingPurchaseId(null)}
                                    >
                                      Discard
                                    </Button>
                                  </div>
                                </div>
                              )}

                              {/* Cancel confirmation */}
                              {cancelConfirmId === purchase.id && (
                                <div className="px-5 py-3 border-b border-border/40 bg-destructive/5">
                                  <p className="text-xs font-semibold text-destructive mb-2">
                                    Cancel this purchase? Stock added by this PO will be reversed.
                                  </p>
                                  <div className="flex gap-2">
                                    <Button
                                      size="sm" variant="destructive" className="h-7 text-xs px-3"
                                      onClick={() => cancelPurchase(purchase.id)}
                                    >
                                      Yes, Cancel Purchase
                                    </Button>
                                    <Button
                                      size="sm" variant="ghost" className="h-7 text-xs"
                                      onClick={() => setCancelConfirmId(null)}
                                    >
                                      No, Keep It
                                    </Button>
                                  </div>
                                </div>
                              )}

                              {/* Items table */}
                              {purchase.items?.length > 0 && (
                                <div className="px-5 pt-4 pb-3">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <Package size={10} className="inline mr-1 mb-0.5" /> Items in this order
                                  </p>
                                  <table className="w-full">
                                    <thead>
                                      <tr className="text-[10px] text-muted-foreground border-b border-border/40">
                                        <th className="text-left pb-1.5 font-semibold">Product</th>
                                        <th className="text-center pb-1.5 font-semibold w-20">Added</th>
                                        <th className="text-center pb-1.5 font-semibold w-20">Remaining</th>
                                        <th className="text-right pb-1.5 font-semibold w-28">Cost Price</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {purchase.items.map((item) => (
                                        <tr key={item.id} className="text-xs border-b border-border/20 last:border-0">
                                          <td className="py-1.5 pr-2 font-medium text-foreground/90">{item.product_name}</td>
                                          <td className="py-1.5 text-center text-muted-foreground">{item.quantity_added}</td>
                                          <td className="py-1.5 text-center">
                                            <span className={cn(
                                              'font-semibold',
                                              item.quantity_remaining > 0 ? 'text-foreground' : 'text-muted-foreground/50'
                                            )}>
                                              {item.quantity_remaining}
                                            </span>
                                          </td>
                                          <td className="py-1.5 text-right text-muted-foreground tabular-nums">{fmtPKR(item.purchase_price)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>

                                  {/* Totals footer */}
                                  <div className="mt-2 pt-2 border-t border-border/40 space-y-1 text-xs">
                                    {purchase.amountReturned > 0 && (
                                      <div className="flex justify-between text-muted-foreground">
                                        <span>Returned</span>
                                        <span className="text-amber-600">−{fmtPKR(purchase.amountReturned)}</span>
                                      </div>
                                    )}
                                    <div className="flex justify-between font-bold pt-0.5 border-t border-border/40">
                                      <span>Grand Total</span>
                                      <span>{fmtPKR(purchase.total)}</span>
                                    </div>
                                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                      <span>Paid</span>
                                      <span>{fmtPKR(purchase.amountPaid)}</span>
                                    </div>
                                    {purchase.remaining > 0.5 && (
                                      <div className="flex justify-between font-bold text-rose-600 dark:text-rose-400">
                                        <span>Remaining</span>
                                        <span>{fmtPKR(purchase.remaining)}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Payments on this purchase */}
                              {purchase.linkedPayments?.length > 0 && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <CreditCard size={10} className="inline mr-1 mb-0.5" /> Payments on this order
                                  </p>
                                  <div className="space-y-1.5">
                                    {purchase.linkedPayments.map((p) => (
                                      <div key={p.id} className="flex items-center justify-between text-xs rounded-lg bg-emerald-500/5 border border-emerald-500/15 px-3 py-1.5">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                          <span className="text-muted-foreground">{fmtDateShort(p.date_created)}</span>
                                          {p.notes && <span className="text-muted-foreground/60 truncate">· {p.notes}</span>}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 ml-3">
                                          <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(p.amount)}</span>
                                          <button
                                            onClick={() => deletePayment(p.id)}
                                            className="w-5 h-5 rounded-[0.25rem] flex items-center justify-center text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
                                          >
                                            <Trash2 size={11} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Returns on this purchase */}
                              {purchase.linkedReturns?.length > 0 && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                    <Undo2 size={10} className="inline mr-1 mb-0.5" /> Returns on this order
                                  </p>
                                  <div className="space-y-1.5">
                                    {purchase.linkedReturns.map((r) => (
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

                              {/* Inline pay for this purchase */}
                              {purchase.remaining > 0.5 && purchase.status !== 'Cancelled' && (
                                <div className="px-5 py-3 border-t border-border/30">
                                  {payingPurchaseId === purchase.id ? (
                                    <div className="space-y-2">
                                      <div className="flex gap-2 items-center">
                                        <div className="relative flex-1">
                                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">PKR</span>
                                          <Input
                                            type="number" autoFocus min="0"
                                            value={payAmount}
                                            onChange={e => setPayAmount(e.target.value)}
                                            placeholder={`Due: ${Math.round(purchase.remaining).toLocaleString()}`}
                                            className="pl-10 h-8 text-xs"
                                          />
                                        </div>
                                        <select
                                          value={payAccountId ?? ''}
                                          onChange={e => setPayAccountId(Number(e.target.value) || null)}
                                          className="flex-1 h-8 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-2 text-xs font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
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
                                          onClick={() => recordPayment(purchase.id)}
                                        >
                                          <Check size={11} /> Pay
                                        </Button>
                                        <Button
                                          size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0"
                                          onClick={() => { setPayingPurchaseId(null); setPayAmount(''); setPayNotes(''); }}
                                        >
                                          <X size={12} />
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1.5"
                                      onClick={() => {
                                        setPayingPurchaseId(purchase.id);
                                        setPayAmount(String(Math.round(purchase.remaining)));
                                      }}
                                    >
                                      <Plus size={12} /> Record payment for this order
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
                    {hasMorePurchases && (
                      <div className="flex justify-center pt-2 pb-4">
                        <Button
                          variant="outline" size="sm"
                          className="text-xs gap-2 h-8"
                          onClick={() => setPurchasePage(p => p + 1)}
                        >
                          <ChevronDown size={13} />
                          Load {Math.min(PURCHASES_PER_PAGE, filteredPurchases.length - visiblePurchases.length)} more orders
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>

              {/* ── PRODUCTS FROM VENDOR ── */}
              <TabsContent value="products" className="flex-1 overflow-y-auto m-0 p-5">
                {vendorProducts.length === 0 ? (
                  vendorProductsLoading ? (
                    <div className="flex justify-center py-24">
                      <div className="w-7 h-7 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : (
                    <EmptyState icon={<Package size={36} />} text="No products from this vendor yet" />
                  )
                ) : (
                  <div>
                    {/* Summary banner — vendor-wide totals, not just the loaded page */}
                    <div className="grid grid-cols-3 gap-3 max-sm:gap-2 mb-5">
                      {[
                        { label: 'Products', value: vendorProductStats?.total_products ?? 0, color: 'text-foreground' },
                        { label: 'Total in Stock', value: Math.round(vendorProductStats?.total_qty_remaining ?? 0), color: 'text-primary' },
                        { label: 'Stock Cost', value: fmtPKR(totalCostValue), color: 'text-emerald-600 dark:text-emerald-400' },
                      ].map(s => (
                        <div key={s.label} className="rounded-[0.75rem] border border-border/60 bg-muted/20 px-4 py-3 text-center">
                          <p className={cn('text-lg font-black tabular-nums', s.color)}>{s.value}</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5 font-medium">{s.label}</p>
                        </div>
                      ))}
                    </div>

                    {/* Column header */}
                    <div className="grid grid-cols-[1fr_80px_80px_100px_80px] max-sm:grid-cols-[1fr_52px_86px] gap-3 px-3 pb-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground border-b border-border">
                      <span>Product</span>
                      <span className="text-center max-sm:hidden">Purchased</span>
                      <span className="text-center">In Stock</span>
                      <span className="text-right max-sm:hidden">Cost Price</span>
                      <span className="text-right">Stock Value</span>
                    </div>

                    <div className="space-y-0.5 mt-1">
                      {vendorProducts.map(p => (
                        <div
                          key={p.product_id}
                          className="grid grid-cols-[1fr_80px_80px_100px_80px] max-sm:grid-cols-[1fr_52px_86px] gap-3 items-center px-3 py-2.5 rounded-[0.75rem] hover:bg-muted/30 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate max-sm:whitespace-normal">{p.product_name}</p>
                          </div>
                          <p className="text-xs text-center text-muted-foreground tabular-nums max-sm:hidden">{p.total_qty_added}</p>
                          <div className="flex justify-center">
                            <span className={cn(
                              'text-xs font-bold tabular-nums px-2 py-0.5 rounded-full',
                              p.total_qty_remaining > 0
                                ? 'bg-primary/10 text-primary'
                                : 'bg-muted text-muted-foreground'
                            )}>
                              {p.total_qty_remaining}
                            </span>
                          </div>
                          <p className="text-xs text-right text-muted-foreground tabular-nums max-sm:hidden">{fmtPKR(p.latest_price)}</p>
                          <p className="text-xs font-bold text-right tabular-nums text-foreground">
                            {fmtPKR(p.total_qty_remaining * (p.latest_price || 0))}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Load more (server pagination) */}
                    {vendorProductsHasMore && (
                      <div className="flex justify-center pt-3 pb-1">
                        <Button
                          variant="outline" size="sm"
                          className="text-xs gap-2 h-8"
                          disabled={vendorProductsLoading}
                          onClick={() => loadVendorProducts(vendorProductsPage + 1, true)}
                        >
                          <ChevronDown size={13} />
                          Load {Math.min(50, vendorProductsTotal - vendorProducts.length)} more products
                        </Button>
                      </div>
                    )}

                    {/* Total footer — vendor-wide totals */}
                    <div className="mt-4 pt-4 border-t border-border flex justify-between text-sm font-bold">
                      <span className="text-muted-foreground">{vendorProductsTotal} product{vendorProductsTotal !== 1 ? 's' : ''}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">{fmtPKR(totalCostValue)}</span>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── PAYMENTS ── */}
              <TabsContent value="payments" className="flex-1 overflow-y-auto m-0 p-5 space-y-4">
                {payments.length === 0 ? (
                  <EmptyState icon={<CreditCard size={36} />} text="No payments recorded yet" />
                ) : (
                  <div className="space-y-3">
                    {/* Summary row */}
                    <div className="grid grid-cols-3 gap-3 max-sm:gap-2">
                      <div className="rounded-[0.75rem] border border-border/60 px-4 py-3">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Total Paid</p>
                        <p className="text-base font-black tabular-nums text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)}</p>
                        <p className="text-[10px] text-muted-foreground/60">{payments.length} payment{payments.length !== 1 ? 's' : ''}</p>
                      </div>
                      <div className="rounded-[0.75rem] border border-border/60 px-4 py-3">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Average</p>
                        <p className="text-base font-black tabular-nums">{fmtPKR(totalPaid / payments.length)}</p>
                        <p className="text-[10px] text-muted-foreground/60">per payment</p>
                      </div>
                      <div className="rounded-[0.75rem] border border-border/60 px-4 py-3">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Last Payment</p>
                        <p className="text-sm font-bold tabular-nums">{fmtPKR([...payments].sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())[0]?.amount)}</p>
                        <p className="text-[10px] text-muted-foreground/60">{fmtDate([...payments].sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())[0]?.date_created)}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-[1fr_130px_120px_40px] gap-3 max-sm:grid-cols-[1fr_92px_58px_28px] max-sm:gap-2 max-sm:px-1 px-3 pb-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground border-b border-border">
                      <span>Date & Notes</span>
                      <span className="text-right">Amount</span>
                      <span className="text-center">Order</span>
                      <span />
                    </div>
                    <div className="space-y-1 mt-1">
                      {payments.map((p) => {
                        const linkedCheque = p.cheque_id ? cheques.find((c) => c.id === p.cheque_id) : null;
                        return (
                        <div
                          key={p.id}
                          className={`rounded-[0.75rem] transition-colors group ${linkedCheque ? 'border border-blue-200 dark:border-blue-800/40 bg-blue-50/40 dark:bg-blue-950/20 px-3 py-2.5' : 'grid grid-cols-[1fr_130px_120px_40px] gap-3 max-sm:grid-cols-[1fr_92px_58px_28px] max-sm:gap-2 max-sm:px-1 items-center px-3 py-2.5 hover:bg-muted/30'}`}
                        >
                          {linkedCheque ? (
                            /* Cheque payment — rich card */
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className="text-xs font-semibold text-foreground">{fmtDate(p.date_created)}</span>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-700 text-white dark:bg-blue-600">Cheque</span>
                                  {linkedCheque.status === 'cleared' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">Cleared ✓</span>}
                                  {linkedCheque.status === 'bounced' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">Bounced</span>}
                                  {linkedCheque.status === 'pending' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-white">Pending</span>}
                                </div>
                                <div className="flex items-center gap-3 flex-wrap text-[10px] text-muted-foreground">
                                  <span className="flex items-center gap-1"><Clock size={9} /> Due: <strong className="text-foreground">{fmtDate(linkedCheque.due_date)}</strong></span>
                                  {linkedCheque.cheque_no && <span>Cheque #: <strong className="text-foreground">{linkedCheque.cheque_no}</strong></span>}
                                  {linkedCheque.bank_name && <span>Bank: <strong className="text-foreground">{linkedCheque.bank_name}</strong></span>}
                                </div>
                                {(linkedCheque.notes || p.notes) && (
                                  <p className="text-[10px] text-muted-foreground/70 mt-0.5 italic">{linkedCheque.notes || p.notes}</p>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(p.amount)}</p>
                                <button
                                  onClick={() => { const tab = document.querySelector('[value="cheques"]'); tab?.click(); }}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground/40 hover:text-primary hover:bg-primary/10 transition-colors opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100"
                                  title="Go to Cheques tab to edit"
                                >
                                  <Pencil size={11} />
                                </button>
                              </div>
                            </div>
                          ) : (
                            /* Regular payment — compact row */
                            <>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-foreground">{fmtDate(p.date_created)}</p>
                                {p.notes && <p className="text-[10px] text-muted-foreground truncate">{p.notes}</p>}
                              </div>
                              <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 text-right tabular-nums">
                                {fmtPKR(p.amount)}
                              </p>
                              <p className="text-xs text-muted-foreground text-center">
                                {p.purchase_id ? (
                                  <span className="bg-muted px-2 py-0.5 rounded-[calc(var(--radius)-2px)] font-mono text-[10px]">#{p.purchase_id}</span>
                                ) : (
                                  <span className="text-muted-foreground/50">General</span>
                                )}
                              </p>
                              <button
                                onClick={() => deletePayment(p.id)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                        );
                      })}
                    </div>
                    <div className="mt-4 pt-4 border-t border-border flex justify-between text-sm font-bold">
                      <span className="text-muted-foreground">{payments.length} payment{payments.length !== 1 ? 's' : ''} total</span>
                      <span className="text-emerald-600 dark:text-emerald-400">{fmtPKR(totalPaid)}</span>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ── RETURNS ── */}
              <TabsContent value="returns" className="flex-1 overflow-y-auto m-0 p-5 space-y-3">
                {returns.length === 0 ? (
                  <EmptyState icon={<Undo2 size={36} />} text="No returns recorded" />
                ) : (
                  <>
                    {/* Summary */}
                    <div className="grid grid-cols-3 gap-3 max-sm:gap-2">
                      <div className="rounded-[0.75rem] border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-900/10 px-4 py-3">
                        <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mb-1">Total Returned</p>
                        <p className="text-base font-black tabular-nums text-amber-700 dark:text-amber-400">{fmtPKR(totalReturned)}</p>
                      </div>
                      <div className="rounded-[0.75rem] border border-border/60 px-4 py-3">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Returns</p>
                        <p className="text-base font-black tabular-nums">{returns.length}</p>
                        <p className="text-[10px] text-muted-foreground/60">transactions</p>
                      </div>
                      <div className="rounded-[0.75rem] border border-border/60 px-4 py-3">
                        <p className="text-[10px] text-muted-foreground font-semibold mb-1">Average</p>
                        <p className="text-base font-black tabular-nums">{fmtPKR(totalReturned / returns.length)}</p>
                        <p className="text-[10px] text-muted-foreground/60">per return</p>
                      </div>
                    </div>

                    {returns.map((r) => {
                      const linkedPurchase = purchases.find(p => p.id === r.purchase_id);
                      const isCancelledPurchase = linkedPurchase?.status === 'Cancelled';
                      const poRef = r.purchase_id ? formatPurchaseRef(r.purchase_id, r.purchase_date || linkedPurchase?.date_created) : null;
                      return (
                        <div key={r.id} className={cn('border rounded-[1rem] overflow-hidden', isCancelledPurchase ? 'border-slate-300/60 dark:border-slate-700/30 opacity-70' : 'border-amber-200/60 dark:border-amber-800/30')}>
                          {/* Header band */}
                          <div className={cn('flex items-center justify-between px-5 py-3 border-b', isCancelledPurchase ? 'bg-slate-500/5 border-slate-200/40 dark:border-slate-700/20' : 'bg-amber-500/5 border-amber-200/40 dark:border-amber-800/20')}>
                            <div className="flex items-center gap-2.5">
                              <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center', isCancelledPurchase ? 'bg-slate-500/15' : 'bg-amber-500/15')}>
                                <Undo2 size={13} className={isCancelledPurchase ? 'text-slate-500' : 'text-amber-600 dark:text-amber-400'} />
                              </div>
                              <div>
                                <p className="text-xs font-bold text-foreground">
                                  {poRef ? `Return on ${poRef}` : 'General Return'}
                                </p>
                                <p className="text-[10px] text-muted-foreground/70">{fmtDate(r.date_created || r.date_returned)}</p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className={cn('text-lg font-black tabular-nums', isCancelledPurchase ? 'text-slate-500' : 'text-amber-600 dark:text-amber-400')}>{fmtPKR(r.total_returned)}</p>
                              <div className="flex gap-1 justify-end flex-wrap mt-0.5">
                                <span className="text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 px-2 py-0.5 rounded-full">Returned</span>
                                {isCancelledPurchase && (
                                  <span className="text-[10px] font-semibold bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-400 px-2 py-0.5 rounded-full">PO Cancelled</span>
                                )}
                              </div>
                            </div>
                          </div>
                          {/* Body */}
                          {r.reason && (
                            <div className="px-5 py-3">
                              <p className="text-[10px] text-muted-foreground/60 font-semibold uppercase tracking-wide mb-1">Reason</p>
                              <p className="text-xs text-foreground">{r.reason}</p>
                            </div>
                          )}
                          {r.items?.length > 0 && (
                            <div className="px-5 py-3 border-t border-amber-100 dark:border-amber-900/20">
                              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                                <Package size={10} className="inline mr-1 mb-0.5" /> Returned Items
                              </p>
                              <div className="space-y-1">
                                {r.items.map((item, i) => (
                                  <div key={i} className="flex items-center justify-between text-xs">
                                    <span className="text-foreground font-medium">{item.product_name}</span>
                                    <div className="flex items-center gap-3 text-muted-foreground">
                                      <span>×{item.quantity}</span>
                                      <span className="font-semibold tabular-nums">{fmtPKR(item.return_price * item.quantity)}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </TabsContent>

              {/* ── ACTIVITY ── */}
              <TabsContent value="activity" className="flex-1 overflow-y-auto m-0 p-5">
                {history.length === 0 ? (
                  <EmptyState icon={<History size={36} />} text="No activity recorded" />
                ) : (
                  <>
                  <div className="mb-4">
                    <Input
                      placeholder="Search by PO ref, amount, or note…"
                      value={activitySearch}
                      onChange={e => { setActivitySearch(e.target.value); setActivityVisible(25); }}
                      className="h-8 text-xs"
                    />
                  </div>
                  {(() => {
                    const q = activitySearch.trim().toLowerCase();
                    const filtered = q
                      ? history.filter((h) => {
                          const poRef = h.relatedType === 'purchase' ? formatPurchaseRef(h.relatedId, h.date).toLowerCase() : '';
                          return (
                            poRef.includes(q) ||
                            String(h.relatedId ?? '').includes(q) ||
                            (h.notes ?? '').toLowerCase().includes(q) ||
                            (h.type ?? '').toLowerCase().replace(/_/g, ' ').includes(q) ||
                            String(Math.round(h.amount ?? 0)).includes(q)
                          );
                        })
                      : history;
                    return filtered.length === 0 ? (
                      <p className="text-xs text-center text-muted-foreground py-10">No matching activity</p>
                    ) : (
                  <div className="relative pl-4">
                    <div className="absolute left-[18px] top-3 bottom-3 w-px bg-border/50" />
                    <div className="space-y-1">
                      {filtered.slice(0, activityVisible).map((h, idx) => {
                        const dot =
                          h.type === 'PAYMENT_ADDED'      ? { bg: 'bg-emerald-500', icon: <Check size={10} /> } :
                          h.type === 'PAYMENT_DELETED'    ? { bg: 'bg-rose-500',    icon: <Trash2 size={9} /> } :
                          h.type === 'PURCHASE_CANCELLED' ? { bg: 'bg-slate-400',   icon: <X size={10} /> } :
                          h.type === 'PURCHASE_CREATED'   ? { bg: 'bg-blue-500',    icon: <ShoppingBag size={10} /> } :
                          h.type === 'PURCHASE_EDITED'    ? { bg: 'bg-amber-500',   icon: <Pencil size={9} /> } :
                          h.type === 'PURCHASE_RETURN'    ? { bg: 'bg-orange-400',  icon: <Undo2 size={10} /> } :
                                                            { bg: 'bg-primary',     icon: <Clock size={10} /> };
                        const label =
                          h.type === 'PAYMENT_ADDED'      ? 'Payment received' :
                          h.type === 'PAYMENT_DELETED'    ? 'Payment deleted' :
                          h.type === 'PURCHASE_CANCELLED' ? 'Purchase cancelled' :
                          h.type === 'PURCHASE_CREATED'   ? 'Purchase created' :
                          h.type === 'PURCHASE_EDITED'    ? 'Purchase edited' :
                          h.type === 'PURCHASE_RETURN'    ? 'Items returned' :
                          h.type?.replace(/_/g, ' ') ?? 'Activity';
                        return (
                          <div key={h.id ?? idx} className="flex gap-4 py-2">
                            <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 relative z-10', dot.bg)}>
                              {dot.icon}
                            </div>
                            <div className="flex-1 min-w-0 pt-0.5">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-foreground leading-snug">{label}</p>
                                  {h.notes && <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">{h.notes}</p>}
                                  {h.amount > 0 && (
                                    <p className="text-[10px] text-muted-foreground mt-0.5">{fmtPKR(h.amount)}</p>
                                  )}
                                  {h.relatedId && (() => {
                                    const rt = h.relatedType || '';
                                    let fmtId = '';
                                    if (rt === 'purchase') fmtId = formatPurchaseRef(h.relatedId, h.date);
                                    else if (rt === 'vendor_payment') fmtId = `VP-${String(h.relatedId).padStart(6, '0')}`;
                                    else if (rt === 'purchase_return') fmtId = `PR-${String(h.relatedId).padStart(6, '0')}`;
                                    else fmtId = `${rt.replace(/_/g, '-').toUpperCase()}-${h.relatedId}`;
                                    return <p className="text-[10px] text-muted-foreground/60 font-mono">{fmtId}</p>;
                                  })()}
                                </div>
                                <span className="text-[10px] text-muted-foreground/60 whitespace-nowrap shrink-0">
                                  {h.date ? fmtDateShort(h.date) : '—'}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {filtered.length > activityVisible && (
                      <button
                        onClick={() => setActivityVisible(v => v + 25)}
                        className="mt-3 w-full text-xs text-primary font-semibold py-2.5 rounded-lg border border-dashed border-border/50 hover:bg-muted/30 transition-colors"
                      >
                        Show more ({activityVisible} of {filtered.length})
                      </button>
                    )}
                  </div>
                    );
                  })()}
                  </>
                )}
              </TabsContent>

              {/* ── CHEQUES ── */}
              <TabsContent value="cheques" className="flex-1 overflow-y-auto m-0 p-5">
                {!chequesEnabled ? (
                  <div className="flex flex-col items-center justify-center h-full gap-5 py-16 text-center">
                    <div className="w-16 h-16 rounded-[1rem] bg-primary/10 flex items-center justify-center">
                      <Banknote size={32} className="text-primary/60" />
                    </div>
                    <div>
                      <p className="text-base font-bold text-foreground">Cheque Payment Tracking</p>
                      <p className="text-sm text-muted-foreground mt-1.5 max-w-sm">
                        Track cheques issued to this vendor. After the due date, the cheque amount automatically reduces the pending balance.
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        await api.updateSettings({ vendor_cheques_enabled: true });
                        setChequesEnabled(true);
                      }}
                      className="h-9 px-6 rounded-lg bg-primary text-primary-foreground text-sm font-semibold flex items-center gap-2 hover:bg-primary/90 transition-colors"
                    >
                      <ToggleRight size={16} /> Enable Cheque Tracking
                    </button>
                    <p className="text-[11px] text-muted-foreground/50 max-w-xs">Cleared or past-due cheques are automatically recorded as real payments against the vendor's balance — both invoices and custom bills.</p>
                  </div>
                ) : (() => {
                  const todayCheq = new Date(); todayCheq.setHours(23, 59, 59, 999);
                  const pendingFuture = cheques.filter(c => c.status === 'pending' && new Date(c.due_date) > todayCheq);
                  const totalPending = pendingFuture.reduce((s, c) => s + Number(c.amount), 0);
                  // Real payments: cheques that have been recorded as vendor_payments in the DB
                  const realPaymentCheques = cheques.filter(c => c.payment_id);
                  const totalRealPaid = realPaymentCheques.reduce((s, c) => s + Number(c.amount), 0);
                  // Display-only (edge case — should be near zero once backend auto-applies)
                  const totalApplied = totalChequeDeduction + totalRealPaid;

                  const openForm = (cheque) => {
                    if (cheque) {
                      setEditingCheque(cheque);
                      setChequeFormAmount(String(cheque.amount));
                      setChequeFormDueDate(cheque.due_date.slice(0, 10));
                      setChequeFormChequeNo(cheque.cheque_no || '');
                      setChequeFormBankName(cheque.bank_name || '');
                      setChequeFormNotes(cheque.notes || '');
                      setChequeFormAccountId(cheque.account_id ?? null);
                    } else {
                      setEditingCheque(null);
                      setChequeFormAmount('');
                      setChequeFormDueDate('');
                      setChequeFormChequeNo('');
                      setChequeFormBankName('');
                      setChequeFormNotes('');
                      setChequeFormAccountId(defaultChequeAccountId());
                    }
                    setShowChequeForm(true);
                  };

                  const deleteCheque = async (id) => {
                    const res = await api.deleteVendorCheque(id);
                    if (res?.success) { addNotification('Cheque Deleted', '', 'success'); setConfirmDeleteChequeId(null); load(); }
                    else addNotification('Error', res?.error || 'Delete failed', 'error');
                  };

                  const markChequeStatus = async (id, status) => {
                    const res = await api.updateVendorCheque({ id, status });
                    if (res?.success) {
                      addNotification(status === 'cleared' ? 'Marked Cleared' : status === 'bounced' ? 'Marked Bounced' : 'Reverted', '', 'success');
                      load();
                    } else {
                      addNotification('Error', res?.error || 'Update failed', 'error');
                    }
                  };

                  const statusBadge = (c) => {
                    const isDue = new Date(c.due_date) <= todayCheq;
                    const isPaid = !!c.payment_id;
                    if (c.status === 'cleared') return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white dark:bg-emerald-500">{isPaid ? 'Cleared — Paid ✓' : 'Cleared ✓'}</span>;
                    if (c.status === 'bounced') return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white dark:bg-rose-500">Bounced</span>;
                    if (isDue) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-700 text-white dark:bg-blue-600">{isPaid ? 'Due — Paid ✓' : 'Due — Recorded ✓'}</span>;
                    return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-white dark:bg-amber-600">Pending</span>;
                  };

                  return (
                    <div className="space-y-5">
                      {/* Summary row */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex-1 min-w-[140px] border border-border rounded-xl p-3">
                          <p className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-1">Upcoming Cheques</p>
                          <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">{fmtPKR(totalPending)}</p>
                          <p className="text-[10px] text-muted-foreground/60 mt-0.5">{pendingFuture.length} cheque(s) not yet due</p>
                        </div>
                        {totalApplied > 0.5 && (
                          <div className="flex-1 min-w-[140px] border-2 border-emerald-500 dark:border-emerald-500 rounded-xl p-3">
                            <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-1">Paid via Cheque</p>
                            <p className="text-lg font-black text-foreground tabular-nums">{fmtPKR(totalApplied)}</p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{realPaymentCheques.length + appliedCheques.length} cheque(s) recorded</p>
                          </div>
                        )}
                        <button
                          onClick={() => openForm()}
                          className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5 hover:bg-primary/90 transition-colors shrink-0"
                        >
                          <Plus size={13} /> Add Cheque
                        </button>
                      </div>

                      {/* Cheques list */}
                      {cheques.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                          <Banknote size={36} className="text-muted-foreground/20 mb-3" />
                          <p className="text-sm font-medium text-muted-foreground">No cheques recorded</p>
                          <p className="text-xs text-muted-foreground/60 mt-1">Add cheques to track payments made by cheque</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {cheques.slice(0, chequesLimit).map(c => (
                            <div key={c.id} className="border border-border rounded-xl p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                    <span className="text-sm font-bold tabular-nums">{fmtPKR(c.amount)}</span>
                                    {statusBadge(c)}
                                  </div>
                                  <div className="flex items-center gap-4 flex-wrap text-[11px] text-muted-foreground">
                                    <span className="flex items-center gap-1">
                                      <Clock size={10} />
                                      Due: <span className="font-semibold text-foreground ml-0.5">{fmtDate(c.due_date)}</span>
                                    </span>
                                    {c.cheque_no && <span>Cheque #: <span className="font-semibold text-foreground">{c.cheque_no}</span></span>}
                                    {c.bank_name && <span>Bank: <span className="font-semibold text-foreground">{c.bank_name}</span></span>}
                                  </div>
                                  {c.notes && <p className="text-[11px] text-muted-foreground/70 mt-1.5 italic">{c.notes}</p>}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {c.status === 'pending' && (
                                    <button
                                      onClick={() => markChequeStatus(c.id, 'cleared')}
                                      className="h-7 px-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-semibold transition-colors"
                                    >
                                      Cleared
                                    </button>
                                  )}
                                  {c.status === 'pending' && (
                                    <button
                                      onClick={() => markChequeStatus(c.id, 'bounced')}
                                      className="h-7 px-2.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-[10px] font-semibold transition-colors"
                                    >
                                      Bounced
                                    </button>
                                  )}
                                  {c.status !== 'pending' && (
                                    <button
                                      onClick={() => markChequeStatus(c.id, 'pending')}
                                      className="h-7 px-2.5 rounded-lg bg-muted text-muted-foreground hover:bg-muted/80 text-[10px] font-semibold transition-colors"
                                    >
                                      Revert
                                    </button>
                                  )}
                                  <button
                                    onClick={() => openForm(c)}
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteChequeId(c.id)}
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                              {confirmDeleteChequeId === c.id && (
                                <div className="mt-3 pt-3 border-t border-border flex items-center justify-between gap-3">
                                  <p className="text-xs text-muted-foreground">Delete this cheque?</p>
                                  <div className="flex gap-2">
                                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setConfirmDeleteChequeId(null)}>Cancel</Button>
                                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => deleteCheque(c.id)}>Delete</Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                          {cheques.length > chequesLimit && (
                            <button
                              onClick={() => setChequesLimit(prev => prev + 10)}
                              className="w-full py-2 text-xs font-semibold text-primary hover:text-primary/80 transition-colors border border-dashed border-border rounded-xl"
                            >
                              Load more ({cheques.length - chequesLimit} remaining)
                            </button>
                          )}
                        </div>
                      )}

                      {/* Disable feature */}
                      <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                        <p className="text-[11px] text-muted-foreground/50">Pending cheques are auto-applied to vendor balance on or after the due date.</p>
                        <button
                          onClick={async () => {
                            await api.updateSettings({ vendor_cheques_enabled: false });
                            setChequesEnabled(false);
                          }}
                          className="text-[11px] text-muted-foreground/40 hover:text-muted-foreground transition-colors whitespace-nowrap ml-4 shrink-0 flex items-center gap-1"
                        >
                          <ToggleLeft size={12} /> Disable feature
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </TabsContent>

            </Tabs>

        </div>
      </div>
    </div>,
    document.body
  );

  return (
    <>
      {portal}
      {showWaPopup && (
        <VendorWaPopup
          msg={waMsg}
          onChange={setWaMsg}
          onSend={sendWhatsAppMsg}
          onClose={() => setShowWaPopup(false)}
        />
      )}

      {/* ── Cheque Add/Edit Dialog ── */}
      <Dialog open={showChequeForm} onOpenChange={v => { if (!v) setShowChequeForm(false); }}>
        <DialogContent className="max-w-sm" style={{ zIndex: 20001 }}>
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Banknote size={16} className="text-primary" />
              {editingCheque ? 'Edit Cheque' : 'Add Cheque Payment'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Amount (PKR) *</label>
              <Input
                type="number"
                placeholder="0"
                value={chequeFormAmount}
                onChange={e => setChequeFormAmount(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Due Date *</label>
              <DatePickerInput value={chequeFormDueDate} onChange={setChequeFormDueDate} placeholder="Cheque due date" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Cheque #</label>
                <Input
                  placeholder="e.g. 001234"
                  value={chequeFormChequeNo}
                  onChange={e => setChequeFormChequeNo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Bank Name</label>
                <Input
                  placeholder="e.g. HBL"
                  value={chequeFormBankName}
                  onChange={e => setChequeFormBankName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Paid From Account {editingCheque && !editingCheque.account_id ? '' : '*'}</label>
              <select
                value={chequeFormAccountId ?? ''}
                onChange={e => setChequeFormAccountId(Number(e.target.value) || null)}
                className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {(!chequeFormAccountId || chequeAccounts.length === 0) && <option value="">{chequeAccounts.length === 0 ? 'No accounts' : 'Select account'}</option>}
                {chequeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}{a.type === 'bank' ? ' (Bank)' : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Notes</label>
              <Input
                placeholder="Optional note"
                value={chequeFormNotes}
                onChange={e => setChequeFormNotes(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <p className="text-[11px] text-muted-foreground/60 bg-muted/40 rounded-lg px-3 py-2">
              After the due date, this cheque reduces the vendor's outstanding balance and is deducted from the selected account. A bounced cheque reverses both.
            </p>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => setShowChequeForm(false)} disabled={isSavingCheque}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="flex-1 bg-primary"
                disabled={!chequeFormAmount || !chequeFormDueDate || isSavingCheque || parseFloat(chequeFormAmount) <= 0 || (!editingCheque && !chequeFormAccountId)}
                onClick={async () => {
                  const amt = parseFloat(chequeFormAmount);
                  if (!amt || amt <= 0 || !chequeFormDueDate) return;
                  setIsSavingCheque(true);
                  try {
                    if (editingCheque) {
                      const res = await api.updateVendorCheque({
                        id: editingCheque.id,
                        amount: amt,
                        due_date: chequeFormDueDate,
                        cheque_no: chequeFormChequeNo,
                        bank_name: chequeFormBankName,
                        notes: chequeFormNotes,
                        account_id: chequeFormAccountId,
                      });
                      if (res?.success) { addNotification('Cheque Updated', `${fmtPKR(amt)} saved`, 'success'); setShowChequeForm(false); load(); }
                      else addNotification('Error', res?.error || 'Update failed', 'error');
                    } else {
                      const res = await api.addVendorCheque({
                        vendor_id: vendorId,
                        amount: amt,
                        due_date: chequeFormDueDate,
                        cheque_no: chequeFormChequeNo,
                        bank_name: chequeFormBankName,
                        notes: chequeFormNotes,
                        account_id: chequeFormAccountId,
                      });
                      if (res?.success) { addNotification('Cheque Added', `${fmtPKR(amt)} recorded`, 'success'); setShowChequeForm(false); load(); }
                      else addNotification('Error', res?.error || 'Failed to add', 'error');
                    }
                  } finally {
                    setIsSavingCheque(false);
                  }
                }}
              >
                {isSavingCheque ? 'Saving…' : editingCheque ? 'Save Changes' : 'Add Cheque'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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

      {/* ── PDF Export Loading Overlay ── */}
      {isExporting && createPortal(
        <div className="fixed inset-0 z-[99999] bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center gap-4">
          <div className="bg-background border border-border rounded-[1rem] shadow-2xl px-8 py-7 flex flex-col items-center gap-4 min-w-[260px]">
            <div className="w-12 h-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
            <div className="text-center">
              <p className="text-sm font-bold">Generating PDF…</p>
              <p className="text-xs text-muted-foreground mt-1">Please wait</p>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Copy Image Period Picker ── */}
      {waImagePeriodPicker && createPortal(
        <div
          className="fixed inset-0 z-[10002] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => { if (!waImageDone && waSending === null) { setWaImagePeriodPicker(false); setWaImageDone(null); } }}
        >
          <div
            className="bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-xs"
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
                <div className="rounded-[0.75rem] bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 space-y-2">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Image is on your clipboard!</p>
                  <div className="space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black flex items-center justify-center">1</span>
                      <span>Click <strong>Open WhatsApp</strong> below — it will open the vendor's chat</span>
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
                  <button
                    onClick={() => { window.open(`https://wa.me/${waImageDone}`, '_blank'); setWaImagePeriodPicker(false); setWaImageDone(null); setWaImageCopied(null); }}
                    className="flex-1 h-9 rounded-xl bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle size={12} /> Open WhatsApp
                  </button>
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
                    onClick={() => waShareStatement(waImagePeriod, waImageCustomFrom || undefined, waImageCustomTo || undefined)}
                    disabled={waSending === 'image' || (waImagePeriod === 'custom' && !waImageCustomFrom)}
                    className="flex-1 h-9 rounded-[0.75rem] bg-blue-500 text-white text-xs font-bold hover:bg-blue-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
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

      {/* ── Ledger Payment Popup ── */}
      {ledgerPaymentPopup && createPortal(
        <div
          className="fixed inset-0 z-[10001] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => { if (!confirmDeletePaymentId && !editingPaymentId) setLedgerPaymentPopup(null); }}
        >
          <div
            className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-sm"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-emerald-500/15 flex items-center justify-center">
                  <CreditCard size={13} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <span className="font-semibold text-sm">Payment Detail</span>
              </div>
              <button
                onClick={() => { setLedgerPaymentPopup(null); setEditingPaymentId(null); setConfirmDeletePaymentId(null); }}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-3">
              {editingPaymentId === ledgerPaymentPopup.id ? (
                /* Edit mode */
                <div className="space-y-3">
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1 block">Amount</label>
                    <Input
                      type="number"
                      min="1"
                      value={editPayAmt}
                      onChange={e => setEditPayAmt(e.target.value)}
                      autoFocus
                      className="h-9 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1 block">Notes</label>
                    <Input
                      value={editPayNotes}
                      onChange={e => setEditPayNotes(e.target.value)}
                      placeholder="Optional note"
                      className="h-9 text-sm"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setEditingPaymentId(null)}
                      className="flex-1 h-9 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveEditPayment}
                      disabled={isSavingPayEdit || !editPayAmt || parseFloat(editPayAmt) <= 0}
                      className="flex-1 h-9 rounded-xl bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-50 transition-colors"
                    >
                      {isSavingPayEdit ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : confirmDeletePaymentId === ledgerPaymentPopup.id ? (
                /* Delete confirm — regular or khata payment */
                <div className="space-y-3">
                  <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-xs text-destructive">
                    <p className="font-bold mb-1">Delete this payment?</p>
                    <p className="text-destructive/80">This will remove {fmtPKR(ledgerPaymentPopup.amount)} from the payment history. The vendor's outstanding balance will increase accordingly.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmDeletePaymentId(null)}
                      className="flex-1 h-9 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={async () => {
                        if (ledgerPaymentPopup.khata_id) {
                          await deleteKhataPayment(ledgerPaymentPopup.id);
                        } else {
                          await deletePayment(ledgerPaymentPopup.id);
                        }
                        setLedgerPaymentPopup(null);
                        setConfirmDeletePaymentId(null);
                      }}
                      className="flex-1 h-9 rounded-[0.75rem] bg-destructive text-white text-xs font-bold hover:bg-destructive/90 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                /* View mode */
                <div className="space-y-2">
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                    <span className="text-xs text-muted-foreground">Amount</span>
                    <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(ledgerPaymentPopup.amount)}</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                    <span className="text-xs text-muted-foreground">Date</span>
                    <span className="text-xs font-semibold">{fmtDate(ledgerPaymentPopup.date_created)}</span>
                  </div>
                  {ledgerPaymentPopup.bill_title && (
                    <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                      <span className="text-xs text-muted-foreground">Bill</span>
                      <span className="text-xs font-semibold truncate max-w-[180px]">{ledgerPaymentPopup.bill_title}</span>
                    </div>
                  )}
                  {(ledgerPaymentPopup.notes || ledgerPaymentPopup.note) && (
                    <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                      <span className="text-xs text-muted-foreground">Notes</span>
                      <span className="text-xs font-medium text-right max-w-[180px] break-words">{ledgerPaymentPopup.notes || ledgerPaymentPopup.note}</span>
                    </div>
                  )}
                  {ledgerPaymentPopup.payment_method && (
                    <div className="flex items-center justify-between py-1.5 border-b border-border/40">
                      <span className="text-xs text-muted-foreground">Method</span>
                      <span className="text-xs font-semibold capitalize">{ledgerPaymentPopup.payment_method}</span>
                    </div>
                  )}
                  <div className="flex gap-2 pt-2">
                    {!ledgerPaymentPopup.khata_id && (
                      <button
                        onClick={() => {
                          setEditingPaymentId(ledgerPaymentPopup.id);
                          setEditPayAmt(String(ledgerPaymentPopup.amount));
                          setEditPayNotes(ledgerPaymentPopup.notes || '');
                        }}
                        className="flex-1 h-9 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition-colors flex items-center justify-center gap-1.5"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmDeletePaymentId(ledgerPaymentPopup.id)}
                      className="flex-1 h-9 rounded-[0.75rem] border border-destructive/40 text-destructive text-xs font-semibold hover:bg-destructive/10 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ─── WhatsApp popup helper ────────────────────────────────────────────────────
function VendorWaPopup({ msg, onChange, onSend, onClose }) {
  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-sm flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <MessageCircle size={15} className="text-emerald-500" />
            <span className="text-sm font-semibold">WhatsApp Message</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1 rounded-[calc(var(--radius)-2px)] transition-colors">
            <X size={15} />
          </button>
        </div>
        <div className="p-4">
          <p className="text-xs text-muted-foreground mb-2">Edit the message before sending:</p>
          <textarea
            value={msg}
            onChange={e => onChange(e.target.value)}
            className="w-full h-56 rounded-[0.75rem] border border-border bg-muted/40 px-3 py-2.5 text-xs font-mono resize-none focus:outline-hidden focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>
        <div className="flex gap-2 px-4 pb-4">
          <button onClick={onClose} className="flex-1 h-9 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
            Cancel
          </button>
          <button onClick={onSend} className="flex-1 h-9 rounded-[0.75rem] bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5">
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
