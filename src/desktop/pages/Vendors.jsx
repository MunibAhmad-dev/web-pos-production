import { api } from '../api';
import { useReloadOn } from '../records';
import { localStamp } from '@/lib/customerAccount';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DatePickerInput } from '../ui/date-picker-input';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus, Search, Pencil, Trash2, Phone, MessageCircle,
  History, ShoppingBag, CreditCard, X, Truck, Package,
  ChevronDown, Eye, Calendar, Layers, Undo2, RefreshCw,
  CheckCircle2, Printer, Download, MapPin, ArrowRight, Hash,
  TrendingUp, Wallet, AlertCircle, Monitor, Globe, FileText,
  Paperclip, Receipt, ZoomIn, ZoomOut, RotateCw, MoreVertical, ExternalLink,
} from 'lucide-react';
import VendorDetailModal from './VendorDetailModal';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { useNotifications } from '../hooks/useNotifications';
import { useNavigate, useParams } from 'react-router-dom';
import { usePagination } from '../hooks/usePagination';
import { useConfirm } from '../hooks/useConfirm'; // M-8
import { LoadMoreButton, SearchSpinner } from '../components/Pagination';
import { cn, formatPurchaseRef } from '../lib/utils';
import { formatVendorDataForPDF, generateVendorPDFHTML } from '../lib/pdfExportService';

const HISTORY_PAGE = 15;
const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');

// ─── Avatar gradient palette ──────────────────────────────────────────────────
const VENDOR_GRADIENTS = [
  { a: '#6366f1', b: '#8b5cf6' },
  { a: '#3b82f6', b: '#06b6d4' },
  { a: '#10b981', b: '#059669' },
  { a: '#f59e0b', b: '#ef4444' },
  { a: '#ec4899', b: '#f43f5e' },
  { a: '#8b5cf6', b: '#a78bfa' },
];
const getVendorGradient = (name) =>
  VENDOR_GRADIENTS[name.charCodeAt(0) % VENDOR_GRADIENTS.length];

// ─── Animation variants ───────────────────────────────────────────────────────
const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  show: (i) => ({
    opacity: 1, y: 0,
    transition: { delay: i * 0.04, duration: 0.28, ease: 'easeOut' },
  }),
};

// ─── QuickPaymentInput ────────────────────────────────────────────────────────
function QuickPaymentInput({ purchase, onPay }) {
  const [val, setVal] = React.useState('');
  return (
    <div className="flex-1 flex gap-1.5">
      <Input
        type="text"
        placeholder="Amount"
        className="h-8 text-xs font-mono w-24 bg-background/80"
        value={val}
        onChange={(e) => setVal(e.target.value.replace(/[^0-9]/g, ''))}
      />
      <Button
        size="sm"
        className="h-8 text-[11px] px-3 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
        onClick={() => { if (!val) return; onPay(val); setVal(''); }}
      >
        Pay
      </Button>
    </div>
  );
}

// ─── Date helpers ─────────────────────────────────────────────────────────────
const todayFmt = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const weekStartFmt = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return localStamp(d).slice(0, 10);
};
const monthStartFmt = () => `${todayFmt().slice(0, 7)}-01`;
const fmtShort = (iso) => { try { return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return iso; } };

// ─────────────────────────────────────────────────────────────────────────────
// CustomBillsPanel — dedicated full-panel UI for vendor custom bills
// Isolated as React.memo so typing inside it never re-renders the parent.
// ─────────────────────────────────────────────────────────────────────────────

const CustomBillsPanel = React.memo(function CustomBillsPanel({
  vendor, vendorDetails, onClose, onRefresh, addNotification, shopName,
}) {
  const [bills, setBills]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [allPayments, setAllPayments] = useState([]);

  // Activity filter (how much paid in a period)
  const [actFilter, setActFilter] = useState('today');
  const [actFrom, setActFrom]     = useState(todayFmt());
  const [actTo, setActTo]         = useState(todayFmt());

  // Report / invoice generation filter
  const [repFilter, setRepFilter] = useState('today');
  const [repFrom, setRepFrom]     = useState(todayFmt());
  const [repTo, setRepTo]         = useState(todayFmt());

  // Bills list tab: active or settled history
  const [billsTab, setBillsTab]       = useState('active');
  const [activeVisible, setActiveVisible]   = useState(15);
  const [settledVisible, setSettledVisible] = useState(15);
  const [actGroupVisible, setActGroupVisible] = useState(15);

  // New bill form
  const [showNewForm, setShowNewForm]   = useState(false);
  const [newTitle, setNewTitle]         = useState('');
  const [newAmount, setNewAmount]       = useState('');
  const [newNotes, setNewNotes]         = useState('');
  const [newPurchaseId, setNewPurchaseId] = useState(null);
  const [saving, setSaving]             = useState(false);

  // Per-bill
  const [expandedId, setExpandedId]         = useState(null);
  const [paymentsMap, setPaymentsMap]       = useState({});
  const [paymentsLoading, setPaymentsLoading] = useState({});

  // Add-payment inline form
  const [payFormBillId, setPayFormBillId] = useState(null);
  const [payAmt, setPayAmt]               = useState('');
  const [payNote, setPayNote]             = useState('');
  const [payingSaving, setPayingSaving]   = useState(false);
  const [payAcctId, setPayAcctId]         = useState(null);
  const [payAccounts, setPayAccounts]     = useState([]);

  // Delete spinners
  const [deletingPayId, setDeletingPayId]   = useState(null);
  const [deletingBillId, setDeletingBillId] = useState(null);

  // Global payment
  const [globalAmt, setGlobalAmt]       = useState('');
  const [globalNote, setGlobalNote]     = useState('');
  const [globalPaying, setGlobalPaying] = useState(false);
  const [globalResult, setGlobalResult] = useState(null);

  // ── load ──────────────────────────────────────────────────────────────────
  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getVendorKhata(vendor.id);
      if (res.success) setBills(res.data || res.khata || []);
    } finally { setLoading(false); }
  }, [vendor.id]);

  const loadAllPayments = useCallback(async () => {
    try {
      const res = await api.getVendorKhataAllPayments?.(vendor.id);
      if (res?.success) setAllPayments(res.data || []);
    } catch {}
  }, [vendor.id]);

  useEffect(() => {
    loadBills();
    loadAllPayments();
    setActiveVisible(15);
    setSettledVisible(15);
  }, [loadBills, loadAllPayments]);

  const loadPayments = useCallback(async (billId, force = false) => {
    if (paymentsMap[billId] && !force) return;
    setPaymentsLoading(l => ({ ...l, [billId]: true }));
    try {
      const res = await api.getVendorKhataPayments(billId);
      if (res.success) setPaymentsMap(m => ({ ...m, [billId]: res.data || res.payments || [] }));
    } finally { setPaymentsLoading(l => ({ ...l, [billId]: false })); }
  }, [paymentsMap]);

  // ── activity filter helpers ────────────────────────────────────────────────
  const getActRange = () => {
    const t = todayFmt();
    if (actFilter === 'today')  return [t, t];
    if (actFilter === 'week')   return [weekStartFmt(), t];
    if (actFilter === 'month')  return [monthStartFmt(), t];
    return [actFrom, actTo];
  };
  const getRepRange = () => {
    const t = todayFmt();
    if (repFilter === 'today')  return [t, t];
    if (repFilter === 'week')   return [weekStartFmt(), t];
    if (repFilter === 'month')  return [monthStartFmt(), t];
    return [repFrom, repTo];
  };
  const filterByRange = (pays, from, to) =>
    pays.filter(p => { const d = (p.date_created || '').slice(0, 10); return d >= from && d <= to; });

  const { actPays, actTotal } = useMemo(() => {
    const [f, t] = getActRange();
    const pays = filterByRange(allPayments, f, t);
    return { actPays: pays, actTotal: pays.reduce((s, p) => s + Number(p.amount), 0) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPayments, actFilter, actFrom, actTo]);

  // ── create ─────────────────────────────────────────────────────────────────
  const handleCreate = async () => {
    const amt = parseFloat(newAmount);
    if (!newTitle.trim() || isNaN(amt) || amt <= 0) return;
    setSaving(true);
    try {
      const res = await api.createVendorKhata({
        vendor_id: vendor.id, title: newTitle.trim(),
        total_amount: amt, notes: newNotes.trim() || null, purchase_id: newPurchaseId || null,
      });
      if (res.success) {
        addNotification('Bill Created', `"${newTitle.trim()}" added.`, 'success');
        setShowNewForm(false);
        setNewTitle(''); setNewAmount(''); setNewNotes(''); setNewPurchaseId(null);
        await loadBills(); onRefresh();
      } else { addNotification('Error', res.error || 'Failed to create', 'error'); }
    } finally { setSaving(false); }
  };

  // ── add payment ────────────────────────────────────────────────────────────
  const handleAddPayment = async (bill) => {
    const amt = parseFloat(payAmt);
    if (isNaN(amt) || amt <= 0) return;
    const bal = Math.max(0, Number(bill.balance_due || 0));
    if (amt > bal + 0.01) {
      addNotification('Invalid Amount', `Cannot pay more than the remaining balance of ${fmtPKR(bal)}.`, 'error');
      return;
    }
    setPayingSaving(true);
    try {
      const res = await api.addVendorKhataPayment({
        khata_id: bill.id, amount: amt, note: payNote.trim() || null, account_id: payAcctId || undefined,
      });
      if (res.success) {
        addNotification('Payment Recorded', `${fmtPKR(amt)} recorded.`, 'success');
        setPayFormBillId(null); setPayAmt(''); setPayNote('');
        setPaymentsMap(m => { const n = { ...m }; delete n[bill.id]; return n; });
        await Promise.all([loadBills(), loadAllPayments()]); onRefresh();
      } else { addNotification('Error', res.error || 'Failed to record payment', 'error'); }
    } finally { setPayingSaving(false); }
  };

  const { confirm, ConfirmDialog } = useConfirm();

  // ── delete payment ─────────────────────────────────────────────────────────
  const handleDeletePayment = async (payId, billId) => {
    if (!await confirm('Delete this payment? The money goes back to the account it was paid from, and the bill is owed again.', { title: 'Delete payment', confirmLabel: 'Delete payment' })) return;
    setDeletingPayId(payId);
    try {
      const res = await api.deleteVendorKhataPayment?.(payId);
      if (res?.success) {
        addNotification('Payment Deleted', 'Payment removed.', 'success');
        setPaymentsMap(m => ({ ...m, [billId]: (m[billId] || []).filter((p) => p.id !== payId) }));
        await Promise.all([loadBills(), loadAllPayments()]); onRefresh();
      } else { addNotification('Error', res?.error || 'Failed', 'error'); }
    } finally { setDeletingPayId(null); }
  };

  // ── delete bill ────────────────────────────────────────────────────────────
  const handleDeleteBill = async (billId) => {
    if (!await confirm('Delete this custom bill and every payment on it? The money goes back to the accounts it was paid from.', { title: 'Delete custom bill', confirmLabel: 'Delete bill' })) return;
    setDeletingBillId(billId);
    try {
      const res = await api.deleteVendorKhata(billId);
      if (res.success) {
        addNotification('Bill Deleted', 'Custom bill removed.', 'success');
        if (expandedId === billId) setExpandedId(null);
        await loadBills(); onRefresh();
      } else { addNotification('Error', res.error || 'Failed', 'error'); }
    } finally { setDeletingBillId(null); }
  };

  // ── toggle expand ──────────────────────────────────────────────────────────
  const toggleExpand = async (billId) => {
    if (expandedId === billId) { setExpandedId(null); return; }
    setExpandedId(billId);
    await loadPayments(billId);
  };

  // ── PDF helpers ────────────────────────────────────────────────────────────
  const getPays = async (billId) => {
    if (paymentsMap[billId]) return paymentsMap[billId];
    const res = await api.getVendorKhataPayments(billId);
    const pays = res.success ? (res.data || res.payments || []) : [];
    setPaymentsMap(m => ({ ...m, [billId]: pays }));
    return pays;
  };

  const buildBillHtml = (bill, pays, paid, rem) => {
    const recentTx = (vendorDetails?.purchases || []).filter((p) => String(p.status || '').toLowerCase() !== 'cancelled').slice(0, 4);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body{font-family:Arial,sans-serif;padding:28px;color:#111;max-width:620px;margin:0 auto}
      .brand{font-size:11px;font-weight:700;color:#4f46e5;letter-spacing:.5px;text-transform:uppercase;margin-bottom:2px}
      h1{color:#b45309;font-size:22px;margin:0 0 4px}
      .vendor{color:#6b7280;font-size:13px;margin-bottom:18px}
      .summary{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:16px 0}
      .sc{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;text-align:center}
      .sl{font-size:10px;color:#6b7280;text-transform:uppercase;font-weight:700}
      .sv{font-size:18px;font-weight:900;margin-top:2px}
      .due{color:#d97706}.paid{color:#059669}.tot{color:#374151}
      table{width:100%;border-collapse:collapse;margin:10px 0}
      th{background:#fef3c7;text-align:left;padding:7px 9px;font-size:11px;color:#92400e;font-weight:700}
      td{padding:7px 9px;font-size:12px;border-bottom:1px solid #f3f4f6}
      .tr{background:#fffbeb;font-weight:bold}
      .linked{background:#ede9fe;border:1px solid #c4b5fd;border-radius:6px;padding:8px 10px;font-size:11px;color:#6d28d9;margin:10px 0}
      h2{font-size:14px;margin:20px 0 6px;color:#374151;font-weight:700}
      .footer{text-align:center;margin-top:24px;font-size:10px;color:#94a3b8}
      @media print{body{padding:0}}
    </style></head><body>
      <div class="brand">${shopName}</div>
      <h1>📋 Custom Bill</h1>
      <div class="vendor">Vendor: <strong>${vendor.name}</strong>${vendor.phone ? ' · ' + vendor.phone : ''}</div>
      <p style="font-size:12px;color:#6b7280;margin:2px 0">Bill: <strong>${bill.title}</strong></p>
      <p style="font-size:12px;color:#6b7280;margin:2px 0">Created: ${new Date(bill.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <p style="font-size:12px;color:#6b7280;margin:2px 0 14px">Generated: ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      ${bill.notes ? `<p style="font-size:12px;color:#6b7280;font-style:italic;margin-bottom:14px">Notes: ${bill.notes}</p>` : ''}
      <div class="summary">
        <div class="sc"><div class="sl">Total Bill</div><div class="sv tot">${fmtPKR(bill.total_amount)}</div></div>
        <div class="sc"><div class="sl">Total Paid</div><div class="sv paid">${fmtPKR(paid)}</div></div>
        <div class="sc"><div class="sl">Remaining</div><div class="sv due">${fmtPKR(rem)}</div></div>
      </div>
      ${bill.linked_bill_no ? `<div class="linked">📎 Linked Purchase: #${bill.linked_bill_no} · ${bill.linked_purchase_date ? new Date(bill.linked_purchase_date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : ''} · ${fmtPKR(bill.linked_purchase_total)}</div>` : ''}
      <h2>Payment History</h2>
      ${pays.length === 0 ? '<p style="color:#9ca3af;font-size:12px;margin:4px 0">No payments recorded yet.</p>' : `
        <table><tr><th>#</th><th>Date</th><th>Amount</th><th>Note</th></tr>
        ${pays.map((p, i) => `<tr><td>${i + 1}</td><td>${new Date(p.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</td><td>${fmtPKR(p.amount)}</td><td>${p.note || '—'}</td></tr>`).join('')}
        <tr class="tr"><td colspan="2">Total Paid</td><td>${fmtPKR(paid)}</td><td></td></tr></table>`}
      ${recentTx.length > 0 ? `<h2>Recent Purchases — ${vendor.name}</h2><table><tr><th>Bill No</th><th>Date</th><th>Total</th></tr>${recentTx.map((p) => { const rd = p.date_created || p.date; const dd = rd ? new Date(rd) : null; const ds = dd && !isNaN(dd.getTime()) ? dd.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; return `<tr><td>${p.bill_no ? '#' + p.bill_no : '—'}</td><td>${ds}</td><td>${fmtPKR(p.total)}</td></tr>`; }).join('')}</table>` : ''}
      <div class="footer">${shopName} · ${vendor.name} · Custom Bill · ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
    </body></html>`;
  };

  const buildOverallHtml = (periodLabel, paysInPeriod) => {
    const activeBillsForPdf = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) > 0.1);
    const totalBilled = activeBillsForPdf.reduce((s, k) => s + Number(k.total_amount), 0);
    const totalPaid   = activeBillsForPdf.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
    const totalDue    = activeBillsForPdf.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
    const paidInPer   = paysInPeriod.reduce((s, p) => s + Number(p.amount), 0);
    const billRows    = activeBillsForPdf.map((k, i) => {
      const bal = Math.max(0, Number(k.balance_due || 0));
      const linked = k.linked_bill_no ? ` <span style="color:#6d28d9;font-size:10px">[PO #${k.linked_bill_no}]</span>` : '';
      return `<tr>
        <td>${i + 1}</td>
        <td>${k.title}${linked}</td>
        <td>${fmtShort(k.date_created)}</td>
        <td style="text-align:right">${fmtPKR(k.total_amount)}</td>
        <td style="text-align:right;color:#059669">${fmtPKR(k.amount_paid || 0)}</td>
        <td style="text-align:right;color:#d97706;font-weight:700">${fmtPKR(bal)}</td>
        <td style="color:${bal <= 0.1 ? '#059669' : '#d97706'};font-weight:700">${bal <= 0.1 ? '✓ Settled' : 'Pending'}</td>
      </tr>`;
    }).join('');
    const payRows = paysInPeriod.map(p => `<tr>
      <td>${fmtShort(p.date_created)}</td>
      <td>${p.bill_title}</td>
      <td style="text-align:right;color:#059669;font-weight:700">${fmtPKR(p.amount)}</td>
      <td>${p.note || '—'}</td>
    </tr>`).join('');

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:Arial,sans-serif;padding:28px;color:#111;font-size:12px}
      .brand{font-size:11px;font-weight:700;color:#4f46e5;letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px}
      h1{font-size:20px;font-weight:900;color:#1e293b;margin-bottom:2px}
      .sub{color:#64748b;font-size:11px;margin-bottom:16px}
      .big-due{background:#fef2f2;border:2px solid #fca5a5;border-radius:12px;padding:14px 20px;margin:14px 0;text-align:center}
      .big-due .lbl{font-size:11px;color:#dc2626;text-transform:uppercase;font-weight:700;letter-spacing:.5px}
      .big-due .val{font-size:32px;font-weight:900;color:#dc2626;margin-top:4px}
      .stats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:14px 0}
      .sc{border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;text-align:center}
      .sl{font-size:9px;color:#6b7280;text-transform:uppercase;font-weight:700;letter-spacing:.5px}
      .sv{font-size:18px;font-weight:900;margin-top:3px}
      .c-due{color:#d97706}.c-paid{color:#059669}.c-tot{color:#374151}
      hr{border:none;border-top:1px solid #e5e7eb;margin:16px 0}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th{background:#f8fafc;text-align:left;padding:7px 8px;font-size:10px;color:#374151;font-weight:700;border-bottom:2px solid #e5e7eb}
      td{padding:7px 8px;font-size:11px;border-bottom:1px solid #f1f5f9}
      tr:last-child td{border-bottom:none}
      h2{font-size:13px;font-weight:700;color:#1e293b;margin:18px 0 6px}
      .period-box{background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px 14px;margin:14px 0}
      .period-box .pl{font-size:10px;color:#166534;font-weight:700;text-transform:uppercase}
      .period-box .pv{font-size:20px;font-weight:900;color:#15803d;margin-top:2px}
      .footer{text-align:center;margin-top:24px;font-size:10px;color:#94a3b8}
      @media print{body{padding:16px}}
    </style></head><body>
      <div class="brand">${shopName}</div>
      <h1>Custom Bills Invoice</h1>
      <div class="sub">
        Vendor: <strong>${vendor.name}</strong>${vendor.phone ? ' · ' + vendor.phone : ''}
        &nbsp;·&nbsp; Generated: ${fmtShort(new Date().toISOString())}
        &nbsp;·&nbsp; Period: ${periodLabel}
      </div>

      <div class="big-due">
        <div class="lbl">⚠ Total Outstanding — Amount to Pay</div>
        <div class="val">${fmtPKR(totalDue)}</div>
      </div>

      <div class="stats">
        <div class="sc"><div class="sl">Total Billed (Active)</div><div class="sv c-tot">${fmtPKR(totalBilled)}</div></div>
        <div class="sc"><div class="sl">Total Paid (Active)</div><div class="sv c-paid">${fmtPKR(totalPaid)}</div></div>
        <div class="sc"><div class="sl">Pending Bills</div><div class="sv c-due">${activeBillsForPdf.length}</div></div>
      </div>

      <h2>Active Bills (Pending Payment)</h2>
      <table>
        <thead><tr><th>#</th><th>Description</th><th>Created</th><th style="text-align:right">Total</th><th style="text-align:right">Paid</th><th style="text-align:right">Remaining</th><th>Status</th></tr></thead>
        <tbody>${billRows}</tbody>
      </table>

      ${paysInPeriod.length > 0 ? `
      <div class="period-box">
        <div class="pl">✓ Paid in This Period (${periodLabel})</div>
        <div class="pv">${fmtPKR(paidInPer)}</div>
      </div>
      <h2>Payments in Period (${paysInPeriod.length} transactions)</h2>
      <table>
        <thead><tr><th>Date</th><th>Bill</th><th style="text-align:right">Amount</th><th>Note</th></tr></thead>
        <tbody>${payRows}</tbody>
      </table>` : `<p style="color:#94a3b8;font-size:11px;margin-top:12px">No payments recorded in the selected period.</p>`}

      <div class="footer">${shopName} · ${vendor.name} · Custom Bills Invoice · ${fmtShort(new Date().toISOString())}</div>
    </body></html>`;
  };

  const handleBillPdf = async (bill) => {
    const pays = await getPays(bill.id);
    const paid = pays.reduce((s, p) => s + Number(p.amount), 0);
    const rem  = Math.max(0, Number(bill.total_amount) - paid);
    const res  = await api.saveVendorKhataPdf?.(buildBillHtml(bill, pays, paid, rem), vendor.name);
    if (res && !res.success) addNotification('PDF Error', res.error || 'Failed to save PDF', 'error');
  };

  const handleBillWa = async (bill) => {
    const pays = await getPays(bill.id);
    const paid = pays.reduce((s, p) => s + Number(p.amount), 0);
    const rem  = Math.max(0, Number(bill.total_amount) - paid);
    const raw  = (vendor.phone || '').replace(/\D/g, '');
    const num  = raw.startsWith('0') ? '92' + raw.slice(1) : raw.startsWith('92') ? raw : '92' + raw;
    const payLines = pays.length > 0
      ? pays.map((p) => `  • ${new Date(p.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} — ${fmtPKR(p.amount)}${p.note ? ` (${p.note})` : ''}`).join('\n')
      : '  No payments recorded yet';
    const recentTx = (vendorDetails?.purchases || []).filter((p) => String(p.status || '').toLowerCase() !== 'cancelled').slice(0, 3);
    const txLines  = recentTx.length > 0
      ? `\n\n📦 Recent Purchases:\n${recentTx.map((p) => { const rd = p.date_created || p.date; const dd = rd ? new Date(rd) : null; const ds = dd && !isNaN(dd.getTime()) ? dd.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }) : '—'; return `  • ${p.bill_no ? '#' + p.bill_no + ' ' : ''}${ds} — ${fmtPKR(p.total)}`; }).join('\n')}`
      : '';
    const msg = encodeURIComponent(
      `📋 Custom Bill — ${vendor.name}\nBill: ${bill.title}\nDate: ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}\n\n` +
      `💰 Total: ${fmtPKR(bill.total_amount)}\n✅ Paid: ${fmtPKR(paid)}\n🔴 Remaining: ${fmtPKR(rem)}\n\nPayment History:\n${payLines}${txLines}`
    );
    api.openExternalUrl(`https://wa.me/${num}?text=${msg}`);
  };

  const handleOverallPdf = async () => {
    const [f, t] = getRepRange();
    const pays   = filterByRange(allPayments, f, t);
    const label  = f === t ? fmtShort(f + 'T00:00:00') : `${fmtShort(f + 'T00:00:00')} – ${fmtShort(t + 'T00:00:00')}`;
    const res    = await api.saveVendorKhataPdf?.(buildOverallHtml(label, pays), vendor.name);
    if (res && !res.success) addNotification('PDF Error', res.error || 'Failed to save PDF', 'error');
  };

  const handleOverallWa = () => {
    const [f, t]    = getRepRange();
    const paysInPer = filterByRange(allPayments, f, t);
    const totalPaid = bills.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
    const totalDue  = bills.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
    const paidInPer = paysInPer.reduce((s, p) => s + Number(p.amount), 0);
    const raw = (vendor.phone || '').replace(/\D/g, '');
    const num = raw.startsWith('0') ? '92' + raw.slice(1) : raw.startsWith('92') ? raw : '92' + raw;
    const label = f === t ? fmtShort(f + 'T00:00:00') : `${fmtShort(f + 'T00:00:00')} – ${fmtShort(t + 'T00:00:00')}`;
    const billLines = bills.map(k => `  • ${k.title}: ${fmtPKR(k.total_amount)} total, *${fmtPKR(Math.max(0, Number(k.balance_due || 0)))} remaining*`).join('\n');
    const payLines  = paysInPer.length > 0 ? `\n\n✅ Paid in Period (${label}):\n${paysInPer.map(p => `  • ${fmtShort(p.date_created)} — ${fmtPKR(p.amount)}${p.note ? ' (' + p.note + ')' : ''} [${p.bill_title}]`).join('\n')}\n  *Total: ${fmtPKR(paidInPer)}*` : '';
    const msg = encodeURIComponent(
      `📋 *Custom Bills — ${vendor.name}*\n${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}\n\n` +
      `⚠️ *Outstanding: ${fmtPKR(totalDue)}*\n✅ All-time Paid: ${fmtPKR(totalPaid)}\n\nBills:\n${billLines}${payLines}\n\n_OsaTech POS_`
    );
    api.openExternalUrl(`https://wa.me/${num}?text=${msg}`);
  };

  // ── global payment ─────────────────────────────────────────────────────────
  const handleGlobalPay = async () => {
    const n = Number(globalAmt);
    if (!n || n <= 0) { addNotification('Invalid', 'Enter a valid amount', 'error'); return; }
    setGlobalPaying(true);
    setGlobalResult(null);
    try {
      const res = await api.globalPayVendorKhata({ amount: n, note: globalNote.trim() || undefined, vendor_id: vendor.id });
      if (!res?.success) throw new Error(res?.error || 'Payment failed');
      setGlobalResult(res.data);
      setGlobalAmt('');
      setGlobalNote('');
      addNotification('Global Payment Applied', `${fmtPKR(n)} distributed across ${res.data.bills_paid} bill(s)`, 'success');
      await Promise.all([loadBills(), loadAllPayments()]);
      onRefresh();
    } catch (e) {
      addNotification('Error', e.message || 'Failed', 'error');
    } finally { setGlobalPaying(false); }
  };

  // ── derived stats — active bills only (settled bills excluded) ─────────────
  const activeBills  = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) > 0.1);
  const settledBills = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) <= 0.1);
  const totalBilled  = activeBills.reduce((s, k) => s + Number(k.total_amount), 0);
  const totalPaid    = activeBills.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
  const totalDue     = activeBills.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
  const partialCount = activeBills.filter(k => Number(k.amount_paid || 0) > 0).length;
  const unpaidCount  = activeBills.filter(k => Number(k.amount_paid || 0) <= 0).length;

  // Group activity-period payments by bill for breakdown display
  const actPayGrouped = actPays.reduce((acc, p) => {
    const id = Number(p.khata_id);
    if (!acc[id]) {
      const bill = bills.find(b => b.id === id);
      acc[id] = { title: p.bill_title, total: 0, count: 0, cleared: bill ? Number(bill.balance_due || 0) <= 0.1 : false };
    }
    acc[id].total += Number(p.amount);
    acc[id].count++;
    return acc;
  }, {});

  const FILTER_LABELS = { today: 'Today', week: 'This Week', month: 'This Month', custom: 'Custom' };

  // ── render ─────────────────────────────────────────────────────────────────
  return <>
  {createPortal(
    <div className="fixed inset-0 z-[99990] flex" onClick={onClose}>
      <div className="flex-1 bg-black/30 backdrop-blur-xs" />
      {/* Drawer panel */}
      <div
        className="w-[min(680px,100vw)] h-full bg-background border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-250"
        onClick={e => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b bg-card shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-[0.75rem] bg-amber-500/15"><Wallet size={18} className="text-amber-600" /></div>
            <div>
              <h2 className="font-bold text-sm leading-none">Custom Bills</h2>
              <p className="text-xs text-muted-foreground mt-0.5">{vendor.name}{vendor.phone ? ` · ${vendor.phone}` : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { loadBills(); loadAllPayments(); }} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"><RefreshCw size={15} /></button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"><X size={18} /></button>
          </div>
        </div>

        {/* ── Scrollable body ── */}
        <div className="flex-1 overflow-y-auto">

          {/* ── KPI Board ── */}
          {!loading && activeBills.length > 0 && (
            <div className="p-4 border-b space-y-3">
              {/* Big Outstanding card — solid red */}
              <div className="bg-red-600 rounded-[0.75rem] px-4 py-5 text-center shadow-xs">
                <p className="text-[10px] font-bold uppercase tracking-widest text-red-100 mb-2">⚠ Total Outstanding — Amount to Pay</p>
                <p className="text-4xl font-black text-white tabular-nums leading-none">{fmtPKR(totalDue)}</p>
              </div>

              {/* 3-col row */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-card border border-border rounded-[0.75rem] p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Total Billed</p>
                  <p className="text-base font-black text-foreground tabular-nums leading-tight">{fmtPKR(totalBilled)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{activeBills.length} active bill{activeBills.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-card border border-border rounded-[0.75rem] p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Total Paid</p>
                  <p className="text-base font-black text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight">{fmtPKR(totalPaid)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{partialCount} partially paid</p>
                </div>
                <div className="bg-card border border-border rounded-[0.75rem] p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Pending Bills</p>
                  <p className="text-base font-black text-amber-600 dark:text-amber-400 tabular-nums leading-tight">{partialCount + unpaidCount}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{partialCount} partial · {unpaidCount} unpaid</p>
                </div>
              </div>
            </div>
          )}

          {/* ── Global Payment ── */}
          {!loading && activeBills.length >= 1 && totalDue > 0 && (
            <div className="px-4 py-3 border-b">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-1">Global Payment</p>
              <p className="text-[10px] text-muted-foreground mb-2">Pays oldest bills first. Fills each bill fully before moving to the next.</p>

              {globalResult && (
                <div className="mb-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs space-y-0.5">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {fmtPKR(globalResult.total_applied)} applied across {globalResult.bills_paid} bill{globalResult.bills_paid !== 1 ? 's' : ''}
                  </p>
                  {globalResult.leftover > 0 && (
                    <p className="text-muted-foreground">{fmtPKR(globalResult.leftover)} leftover — all bills are now fully paid</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[110px]">
                  <label className="text-[10px] text-muted-foreground mb-1 block">Amount (PKR)</label>
                  <input
                    type="number" min="1"
                    placeholder={`Up to ${Math.round(totalDue)}`}
                    value={globalAmt}
                    onChange={e => { setGlobalAmt(e.target.value); setGlobalResult(null); }}
                    onKeyDown={e => e.key === 'Enter' && handleGlobalPay()}
                    disabled={globalPaying}
                    className="w-full h-8 px-2.5 text-sm font-mono rounded-lg border border-input bg-background text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                  />
                </div>
                <div className="flex-1 min-w-[140px]">
                  <label className="text-[10px] text-muted-foreground mb-1 block">Note (optional)</label>
                  <input
                    type="text" placeholder="e.g. Cash payment"
                    value={globalNote} onChange={e => setGlobalNote(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleGlobalPay()}
                    disabled={globalPaying}
                    className="w-full h-8 px-2.5 text-sm rounded-lg border border-input bg-background text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                  />
                </div>
                <button
                  onClick={handleGlobalPay}
                  disabled={globalPaying || !globalAmt}
                  className="h-8 px-3 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                >
                  {globalPaying
                    ? <><span className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />Processing…</>
                    : <>Pay</>}
                </button>
              </div>
            </div>
          )}

          {/* ── Payment Activity ── */}
          {bills.length > 0 && (
            <div className="px-4 py-3 border-b">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-2">Payment Activity</p>
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {(['today', 'week', 'month', 'custom']).map(f => (
                  <button key={f} onClick={() => { setActFilter(f); setActGroupVisible(15); }}
                    className={cn('px-2.5 py-1 rounded-[calc(var(--radius)-2px)] text-[11px] font-semibold transition-colors',
                      actFilter === f ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80')}
                  >{FILTER_LABELS[f]}</button>
                ))}
                {actFilter === 'custom' && (
                  <div className="flex items-center gap-1.5 ml-1">
                    <DatePickerInput value={actFrom} onChange={(__dv) => setActFrom(__dv)} className="h-7 text-xs w-32" />
                    <span className="text-xs text-muted-foreground">–</span>
                    <DatePickerInput value={actTo} onChange={(__dv) => setActTo(__dv)} className="h-7 text-xs w-32" />
                  </div>
                )}
              </div>
              {/* Total bar */}
              <div className="flex items-center gap-3 bg-emerald-600 rounded-lg px-4 py-2.5 mb-2">
                <CheckCircle2 size={16} className="text-white shrink-0" />
                <div className="flex-1">
                  <span className="text-lg font-black text-white tabular-nums">{fmtPKR(actTotal)}</span>
                  <span className="text-xs text-emerald-100 ml-2">paid · {actPays.length} payment{actPays.length !== 1 ? 's' : ''}</span>
                </div>
              </div>
              {/* Per-bill breakdown */}
              {Object.keys(actPayGrouped).length > 0 && (() => {
                const groupEntries = Object.entries(actPayGrouped);
                return (
                  <div className="space-y-1">
                    {groupEntries.slice(0, actGroupVisible).map(([khataId, info]) => (
                      <div key={khataId} className="flex items-center justify-between px-3 py-1.5 rounded-[calc(var(--radius)-2px)] bg-muted/40">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <CheckCircle2 size={11} className={info.cleared ? 'text-emerald-500 shrink-0' : 'text-amber-500 shrink-0'} />
                          <span className="text-[11px] font-medium text-foreground truncate">{info.title}</span>
                          {info.cleared && (
                            <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full font-semibold shrink-0">Cleared</span>
                          )}
                        </div>
                        <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0 ml-2">{fmtPKR(info.total)}</span>
                      </div>
                    ))}
                    {groupEntries.length > actGroupVisible && (
                      <button onClick={() => setActGroupVisible(v => v + 15)} className="w-full mt-1 py-1.5 rounded-[calc(var(--radius)-2px)] text-[10px] font-bold text-muted-foreground hover:bg-muted/60 transition-colors">
                        Load More ({groupEntries.length - actGroupVisible} remaining)
                      </button>
                    )}
                  </div>
                );
              })()}
              {actPays.length === 0 && (
                <p className="text-[11px] text-muted-foreground/50 text-center py-1">No payments in this period</p>
              )}
            </div>
          )}

          {/* ── Action bar ── */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b bg-muted/5">
            <button
              onClick={() => { setNewTitle(''); setNewAmount(''); setNewNotes(''); setNewPurchaseId(null); setShowNewForm(true); }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white transition-colors"
            ><Plus size={13} /> New Bill</button>
            {activeBills.length > 0 && (
              <div className="ml-auto flex items-center gap-1.5 flex-wrap justify-end">
                {/* Report filter */}
                <div className="flex rounded-[calc(var(--radius)-2px)] overflow-hidden border border-border">
                  {(['today', 'week', 'month', 'custom']).map((f, i) => (
                    <button key={f} onClick={() => setRepFilter(f)}
                      className={cn('px-2.5 py-1.5 text-[11px] font-semibold transition-colors', i > 0 && 'border-l border-border',
                        repFilter === f ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted')}
                    >{FILTER_LABELS[f]}</button>
                  ))}
                </div>
                {repFilter === 'custom' && (
                  <>
                    <DatePickerInput value={repFrom} onChange={(__dv) => setRepFrom(__dv)} className="h-7 text-xs w-32" />
                    <span className="text-xs text-muted-foreground">–</span>
                    <DatePickerInput value={repTo} onChange={(__dv) => setRepTo(__dv)} className="h-7 text-xs w-32" />
                  </>
                )}
                <button onClick={handleOverallPdf}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-400 text-[11px] font-bold border border-blue-500/20 transition-colors"
                ><FileText size={12} /> Invoice PDF</button>
                {vendor.phone && (
                  <button onClick={handleOverallWa}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/10 hover:bg-green-500/20 text-green-700 dark:text-green-400 text-[11px] font-bold border border-green-500/20 transition-colors"
                  ><MessageCircle size={12} /> WhatsApp</button>
                )}
              </div>
            )}
          </div>

          {/* new bill modal rendered via second portal — see bottom of return */}

          {/* ── Tab switcher: Active | History ── */}
          {!loading && bills.length > 0 && (
            <div className="flex items-center gap-1 px-4 pt-3 pb-3 border-b">
              <button
                onClick={() => setBillsTab('active')}
                className={cn('px-3 py-1.5 rounded-[calc(var(--radius)-2px)] text-[11px] font-bold transition-colors', billsTab === 'active' ? 'bg-amber-500 text-white' : 'text-muted-foreground hover:bg-muted')}
              >Active ({activeBills.length})</button>
              <button
                onClick={() => setBillsTab('history')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-[calc(var(--radius)-2px)] text-[11px] font-bold transition-colors', billsTab === 'history' ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted')}
              ><History size={11} /> Settled ({settledBills.length})</button>
            </div>
          )}

          {/* Bills list */}
          <div className="p-4 space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-20 gap-2 text-muted-foreground">
                <RefreshCw size={18} className="animate-spin" /><span className="text-sm">Loading bills...</span>
              </div>
            ) : billsTab === 'history' ? (
              settledBills.length === 0 ? (
                <div className="py-16 text-center">
                  <History size={36} className="mx-auto opacity-10 mb-3" />
                  <p className="text-sm text-muted-foreground">No settled bills yet</p>
                </div>
              ) : (
                <>
                  {settledBills.slice(0, settledVisible).map((bill) => (
                    <div key={bill.id} className="rounded-[0.75rem] border border-emerald-500/25 overflow-hidden shadow-xs">
                      <div className="h-1 bg-emerald-500" />
                      <div className="p-3 bg-card">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400">✓ Settled</span>
                              <span className="text-[10px] text-muted-foreground/60">{new Date(bill.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                            </div>
                            <p className="text-sm font-bold">{bill.title}</p>
                            {bill.notes && <p className="text-[11px] text-muted-foreground/60 italic mt-0.5">{bill.notes}</p>}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[10px] text-muted-foreground/50 mb-0.5">Total</p>
                            <p className="text-base font-black text-emerald-600 dark:text-emerald-400">{fmtPKR(bill.total_amount)}</p>
                            <p className="text-[10px] text-emerald-600/70">Fully paid</p>
                          </div>
                        </div>
                        {bill.linked_bill_no && (
                          <div className="flex items-center gap-1.5 mb-2 text-[10px] text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-[0.25rem] px-2 py-1">
                            <Paperclip size={10} /> PO #{bill.linked_bill_no}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button onClick={() => handleBillPdf(bill)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-bold border border-blue-500/20 hover:bg-blue-500/20 transition-colors">
                            <FileText size={11} /> PDF
                          </button>
                          {vendor.phone && (
                            <button onClick={() => handleBillWa(bill)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-500/10 text-green-600 dark:text-green-400 text-[11px] font-bold border border-green-500/20 hover:bg-green-500/20 transition-colors">
                              <MessageCircle size={11} /> WA
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {settledBills.length > settledVisible && (
                    <button onClick={() => setSettledVisible(v => v + 15)}
                      className="w-full py-2.5 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
                      Load More ({settledBills.length - settledVisible} remaining)
                    </button>
                  )}
                </>
              )
            ) : activeBills.length === 0 ? (
              <div className="py-20 text-center">
                <Wallet size={40} className="mx-auto opacity-10 mb-3" />
                <p className="text-sm font-semibold text-muted-foreground">{bills.length > 0 ? 'All bills settled!' : 'No custom bills yet'}</p>
                <p className="text-xs text-muted-foreground/60 mt-1.5">{bills.length > 0 ? `${bills.length} bill${bills.length !== 1 ? 's' : ''} fully paid — tap "Settled" tab to view history` : `Click "New Bill" above to create the first bill for ${vendor.name}`}</p>
              </div>
            ) : (
              <>{activeBills.slice(0, activeVisible).map((bill) => {
              const bal       = Math.max(0, Number(bill.balance_due || 0));
              const isSettled = bal <= 0.1;
              const isExp     = expandedId === bill.id;
              const paidPct   = Math.min(100, (Number(bill.amount_paid || 0) / Number(bill.total_amount || 1)) * 100);

              return (
                <div key={bill.id} className={cn('rounded-[1rem] border overflow-hidden shadow-xs', isSettled ? 'border-emerald-500/30' : 'border-amber-500/25')}>
                  {/* Top colour strip */}
                  <div className={cn('h-1.5', isSettled ? 'bg-emerald-500' : 'bg-amber-500')} />

                  {/* Bill card body */}
                  <div className="p-4 bg-card">
                    {/* Title row */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className={cn('text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full', isSettled ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/20 text-amber-700 dark:text-amber-400')}>
                            {isSettled ? '✓ Settled' : '● Pending'}
                          </span>
                          <span className="text-[10px] text-muted-foreground/60">{new Date(bill.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        </div>
                        <h3 className="text-sm font-bold leading-snug">{bill.title}</h3>
                        {bill.notes && <p className="text-[11px] text-muted-foreground/70 mt-0.5 italic">{bill.notes}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[10px] font-semibold uppercase text-muted-foreground/50 mb-0.5">Total</p>
                        <p className="text-lg font-black">{fmtPKR(bill.total_amount)}</p>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mb-2">
                      <div className="h-2.5 bg-muted/40 rounded-full overflow-hidden">
                        <div className={cn('h-full rounded-full transition-all', isSettled ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${paidPct}%` }} />
                      </div>
                      <div className="flex justify-between mt-1.5">
                        <span className="text-[11px] text-emerald-600 font-semibold">Paid: {fmtPKR(bill.amount_paid || 0)}</span>
                        {!isSettled && <span className="text-[11px] text-amber-600 font-semibold">Remaining: {fmtPKR(bal)}</span>}
                        {isSettled && <span className="text-[11px] text-emerald-600 font-semibold">Fully settled ✓</span>}
                      </div>
                    </div>

                    {/* Linked purchase badge */}
                    {bill.linked_bill_no && (
                      <div className="flex items-center gap-1.5 bg-violet-500/10 border border-violet-400/20 rounded-lg px-2.5 py-1.5 mt-2">
                        <Receipt size={11} className="text-violet-500 shrink-0" />
                        <span className="text-[11px] text-violet-600 dark:text-violet-400">
                          Linked Purchase: #{bill.linked_bill_no}
                          {bill.linked_purchase_date ? ` · ${new Date(bill.linked_purchase_date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                          {bill.linked_purchase_total ? ` · ${fmtPKR(bill.linked_purchase_total)}` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* ── Action buttons — fully labelled ── */}
                  <div className="px-4 pb-3 bg-card border-t border-border/30 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/40 mb-2">Actions</p>
                    <div className="flex flex-wrap gap-2">
                      {!isSettled && (
                        <button
                          onClick={() => {
                            const opening = payFormBillId !== bill.id;
                            setPayFormBillId(opening ? bill.id : null); setPayAmt(''); setPayNote('');
                            if (opening && payAccounts.length === 0) {
                              api.getAccounts().then((r) => {
                                if (r?.success) {
                                  const accts = r.data?.accounts || [];
                                  setPayAccounts(accts);
                                  const def = accts.find((a) => a.is_default) || accts[0];
                                  if (def) setPayAcctId(def.id);
                                }
                              });
                            }
                          }}
                          className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors', payFormBillId === bill.id ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/20')}
                        ><CreditCard size={12} /> {payFormBillId === bill.id ? 'Cancel Payment' : 'Add Payment'}</button>
                      )}
                      <button
                        onClick={() => handleBillPdf(bill)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-400 text-[11px] font-bold border border-blue-500/20 transition-colors"
                      ><FileText size={12} /> Generate PDF</button>
                      {vendor.phone && (
                        <button
                          onClick={() => handleBillWa(bill)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/10 hover:bg-green-500/20 text-green-700 dark:text-green-400 text-[11px] font-bold border border-green-500/20 transition-colors"
                        ><MessageCircle size={12} /> Send via WhatsApp</button>
                      )}
                      <button
                        onClick={() => toggleExpand(bill.id)}
                        className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors', isExp ? 'bg-muted border-border' : 'bg-muted/40 hover:bg-muted border-border/50 text-muted-foreground')}
                      ><ChevronDown size={12} className={cn('transition-transform', isExp && 'rotate-180')} /> {isExp ? 'Hide Payments' : 'View Payments'}</button>
                      <button
                        onClick={() => handleDeleteBill(bill.id)}
                        disabled={deletingBillId === bill.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-[11px] font-bold border border-rose-500/20 transition-colors disabled:opacity-50"
                      >{deletingBillId === bill.id ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />} Delete Bill</button>
                    </div>
                  </div>

                  {/* ── Inline Add Payment form ── */}
                  {payFormBillId === bill.id && (
                    <div className="mx-4 mb-3 p-3.5 rounded-[0.75rem] bg-emerald-500/5 border border-emerald-500/25 animate-in slide-in-from-top duration-150">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2.5">Record Payment</p>
                      <div className="space-y-2">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-muted-foreground">Payment Amount (PKR) <span className="text-destructive">*</span></label>
                            <button type="button" onClick={() => setPayAmt(String(bal))} disabled={payingSaving || bal <= 0} className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-40">Pay Full ({fmtPKR(bal)})</button>
                          </div>
                          <Input
                            type="text"
                            placeholder={`Max: ${fmtPKR(bal)}`}
                            value={payAmt}
                            onChange={e => setPayAmt(e.target.value.replace(/[^0-9.]/g, ''))}
                            disabled={payingSaving}
                            className={cn('h-8 text-sm font-mono', parseFloat(payAmt) > bal && 'border-destructive focus-visible:ring-destructive/30')}
                            autoFocus
                          />
                          {parseFloat(payAmt) > bal && (
                            <p className="text-[10px] text-destructive font-semibold mt-1">Exceeds remaining balance of {fmtPKR(bal)}</p>
                          )}
                        </div>
                        {payAccounts.length > 0 && (
                          <div>
                            <label className="text-[10px] font-bold text-muted-foreground block mb-1">Account</label>
                            <select
                              value={payAcctId ?? ''}
                              onChange={e => setPayAcctId(Number(e.target.value) || null)}
                              disabled={payingSaving}
                              className="w-full h-8 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-2 text-sm font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                            >
                              {payAccounts.map((a) => (
                                <option key={a.id} value={a.id}>{a.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="text-[10px] font-bold text-muted-foreground block mb-1">Payment Note (Optional)</label>
                          <Input placeholder="e.g. Cash, Bank transfer, Cheque..." value={payNote} onChange={e => setPayNote(e.target.value)} disabled={payingSaving} className="h-8 text-sm" />
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={() => setPayFormBillId(null)} disabled={payingSaving}>Cancel</Button>
                          <Button size="sm" onClick={() => handleAddPayment(bill)} disabled={payingSaving || !payAmt || parseFloat(payAmt) > bal} className="flex-1 h-8 text-xs bg-emerald-600 hover:bg-emerald-700 gap-1">
                            {payingSaving ? <RefreshCw size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Save Payment
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ── Payment history ── */}
                  {isExp && (
                    <div className="border-t border-border/40 bg-muted/5 px-4 py-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 mb-2.5">Payment History</p>
                      {Number(bill.credit_applied) > 0.5 && (
                        <p className="mb-2.5 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{fmtPKR(Number(bill.credit_applied))}</span> counted from payments made to this vendor without picking a bill (oldest custom bills first).
                        </p>
                      )}
                      {paymentsLoading[bill.id] ? (
                        <div className="flex items-center gap-2 py-4 text-muted-foreground text-xs">
                          <RefreshCw size={12} className="animate-spin" /> Loading payments...
                        </div>
                      ) : (paymentsMap[bill.id] || []).length === 0 ? (
                        <p className="text-xs text-muted-foreground/50 py-3 text-center italic">No payments recorded yet for this bill.</p>
                      ) : (
                        <div className="space-y-2">
                          {(paymentsMap[bill.id] || []).map((pay, idx) => (
                            <div key={pay.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-background border border-border/40">
                              <span className="text-[10px] text-muted-foreground/40 w-4 shrink-0">{idx + 1}</span>
                              <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                              <div className="flex-1 min-w-0">
                                <span className="text-sm font-bold text-emerald-600">{fmtPKR(pay.amount)}</span>
                                {pay.note && <span className="text-[11px] text-muted-foreground ml-2">· {pay.note}</span>}
                              </div>
                              <span className="text-[10px] text-muted-foreground/60 shrink-0">{new Date(pay.date_created).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                              <button
                                onClick={() => handleDeletePayment(pay.id, bill.id)}
                                disabled={deletingPayId === pay.id}
                                className="flex items-center gap-1 px-2 py-1 rounded-[calc(var(--radius)-2px)] bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-[10px] font-bold transition-colors disabled:opacity-50 shrink-0"
                              >
                                {deletingPayId === pay.id ? <RefreshCw size={10} className="animate-spin" /> : <Trash2 size={10} />}
                                Delete
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
              {activeBills.length > activeVisible && (
                <button onClick={() => setActiveVisible(v => v + 15)}
                  className="w-full py-2.5 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
                  Load More ({activeBills.length - activeVisible} remaining)
                </button>
              )}
            </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )}

  {ConfirmDialog}

  {/* ── New Bill modal ─────────────────────────────────────────────────── */}
  {showNewForm && createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4" onClick={() => !saving && setShowNewForm(false)}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" />
      <div
        className="relative w-full max-w-lg bg-card rounded-[1rem] shadow-2xl border border-border/60 animate-in zoom-in-95 duration-200 overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-border/60 bg-amber-500/5">
          <div className="p-2 rounded-[0.75rem] bg-amber-500/15">
            <Receipt size={18} className="text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">New Custom Bill</h2>
            <p className="text-xs text-muted-foreground">{vendor.name}</p>
          </div>
          <button
            onClick={() => !saving && setShowNewForm(false)}
            className="ml-auto p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          ><X size={16} /></button>
        </div>

        {/* Modal body */}
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">
              Description / Title <span className="text-destructive">*</span>
            </label>
            <Input
              placeholder="e.g. Goods on credit, Security deposit, Advance..."
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              disabled={saving}
              className="h-10 text-sm"
              autoFocus
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">
              Bill Amount (PKR) <span className="text-destructive">*</span>
            </label>
            <Input
              type="text"
              placeholder="0"
              value={newAmount}
              onChange={e => setNewAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              disabled={saving}
              className="h-10 text-sm font-mono"
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">
              Notes <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <Input
              placeholder="Any extra details about this bill..."
              value={newNotes}
              onChange={e => setNewNotes(e.target.value)}
              disabled={saving}
              className="h-10 text-sm"
            />
          </div>

          {(vendorDetails?.purchases || []).length > 0 && (
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1.5">
                Link to Purchase <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <Select
                value={newPurchaseId != null ? String(newPurchaseId) : '__none__'}
                onValueChange={v => setNewPurchaseId(v === '__none__' ? null : Number(v))}
                disabled={saving}
              >
                <SelectTrigger className="h-10 text-sm">
                  <SelectValue placeholder="— Not linked to any purchase —" />
                </SelectTrigger>
                <SelectContent className="z-[999999]">
                  <SelectItem value="__none__">— Not linked —</SelectItem>
                  {(vendorDetails?.purchases || []).map((pur) => {
                    const rawDate = pur.date_created || pur.date;
                    const d = rawDate ? new Date(rawDate) : null;
                    const dateStr = d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: '2-digit' }) : 'Unknown date';
                    const total = Number(pur.total) || 0;
                    return (
                      <SelectItem key={pur.id} value={String(pur.id)}>
                        {pur.bill_no ? `#${pur.bill_no} · ` : ''}{dateStr} · {fmtPKR(total)}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {newPurchaseId && (
                <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-1.5 flex items-center gap-1">
                  <CheckCircle2 size={11} /> Payments on this bill will also update the purchase balance
                </p>
              )}
            </div>
          )}
        </div>

        {/* Modal footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-border/60 bg-muted/30">
          <Button variant="outline" className="flex-1 h-10" onClick={() => setShowNewForm(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            className="flex-1 h-10 bg-amber-500 hover:bg-amber-600 text-white gap-2"
            onClick={handleCreate}
            disabled={saving || !newTitle.trim() || !newAmount}
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            {saving ? 'Creating…' : 'Create Bill'}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )}

  </>;
});

// ─── SmartPayDialog ───────────────────────────────────────────────────────────
function SmartPayDialog({
  open, onClose, title, totalBalance, outstanding, onSubmit,
}) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [acctId, setAcctId] = useState(null);

  useEffect(() => {
    if (open) {
      setAmount(String(Math.round(totalBalance))); setNote('');
      api.getAccounts().then((res) => {
        if (res?.success) {
          const accts = res.data?.accounts || [];
          setAccounts(accts);
          const def = accts.find((a) => a.is_default) || accts[0];
          if (def) setAcctId(def.id);
        }
      });
    }
  }, [open, totalBalance]);

  const previewAmt = parseFloat(amount) || 0;
  // More than is owed = an advance; it needs a second, deliberate click (an extra digit used to slip in silently).
  const overBy = Math.max(0, previewAmt - Math.max(0, totalBalance));
  const [confirmAdv, setConfirmAdv] = useState(false);
  useEffect(() => { setConfirmAdv(false); }, [amount, open]);

  const handleSubmit = async () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    if (overBy > 0.5 && !confirmAdv) { setConfirmAdv(true); return; }
    setLoading(true);
    try { await onSubmit(amt, note, acctId || undefined, overBy > 0.5); onClose(); }
    finally { setLoading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Recorded as a single payment — reduces total vendor balance immediately</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground block mb-1.5">Amount (PKR)</label>
            <Input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" autoFocus className="h-10" />
          </div>
          {accounts.length > 0 && (
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground block mb-1.5">Account</label>
              <select
                value={acctId ?? ''}
                onChange={e => setAcctId(Number(e.target.value) || null)}
                className="w-full h-9 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground block mb-1.5">Note (optional)</label>
            <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Cash, bank transfer…" className="h-9" />
          </div>
          {previewAmt > 0 && (
            <div className="rounded-[0.75rem] border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Balance after payment</span>
              <span className="text-sm font-black text-emerald-600">
                PKR {Math.max(0, Math.round(totalBalance - previewAmt)).toLocaleString()}
              </span>
            </div>
          )}
        </div>
        {overBy > 0.5 && (
          <div role="alert" className="rounded-[0.75rem] border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[12px] leading-relaxed text-amber-800 dark:text-amber-300">
            <span className="font-semibold">PKR {Math.round(overBy).toLocaleString()} more than you owe this vendor</span> (PKR {Math.round(Math.max(0, totalBalance)).toLocaleString()}).
            {confirmAdv ? ' Press again to keep the extra as an advance.' : ' Check the amount — or keep the extra as an advance.'}
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 gap-2"
            onClick={handleSubmit}
            disabled={loading || !(parseFloat(amount) > 0)}
          >
            {loading ? <><span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />Saving…</> : confirmAdv && overBy > 0.5 ? `Save with PKR ${Math.round(overBy).toLocaleString()} advance` : 'Record Payment'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────
export default function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [current, setCurrent] = useState({ name: '', phone: '', email: '', address: '' });
  const [isEditing, setIsEditing] = useState(false);

  const [selectedVendor, setSelectedVendor] = useState(null);
  const [vendorDetails, setVendorDetails] = useState(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(''); // required by closeVendor / handleAddPayment
  const [showSmartPay, setShowSmartPay] = useState(false);

  const [historyVisible, setHistoryVisible] = useState(HISTORY_PAGE);
  const [shopName, setShopName] = useState('My Store');

  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [purchaseItems, setPurchaseItems] = useState([]);
  const [purchaseItemsLoading, setPurchaseItemsLoading] = useState(false);
  const [billViewer, setBillViewer] = useState(null);
  const [billViewerLoading, setBillViewerLoading] = useState(null);
  const [billZoom, setBillZoom] = useState(1);

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnReason, setReturnReason] = useState('');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  const [inlinePayments, setInlinePayments] = useState({});

  const [historyQuery, setHistoryQuery] = useState('');
  const [historyDateFilter, setHistoryDateFilter] = useState('this_month');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all');
  const [historyTypeFilter, setHistoryTypeFilter] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState({});
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  const [detailVendorId, setDetailVendorId] = useState(null);
  const [vendorOverview, setVendorOverview] = useState(null);
  const [vendorPage, setVendorPage] = useState(1);
  const [vendorHasMore, setVendorHasMore] = useState(false);

  const [summaryDateFilter, setSummaryDateFilter] = useState('weekly');
  const [summaryMonths, setSummaryMonths] = useState('1');
  const [summaryFrom, setSummaryFrom] = useState('');
  const [summaryTo, setSummaryTo] = useState('');

  // H-11: Controlled modal replacing window.prompt() for vendor payments
  const [promptModal, setPromptModal] = useState({ open: false, remaining: 0, value: '' });
  const [vpAccounts, setVpAccounts] = useState([]);
  const [vpAcctId, setVpAcctId] = useState(null);

  // ── Khata / Custom Bills state ──
  const [khataList, setKhataList] = useState([]);          // kept for linked badge in tx history
  const [khataLoading, setKhataLoading] = useState(false);        // kept for initial load
  const [vendorDetailTab, setVendorDetailTab] = useState('tx-history');
  const [showCustomBillsPanel, setShowCustomBillsPanel] = useState(false);
  const [showPanelWaPopup, setShowPanelWaPopup] = useState(false);
  const [panelWaMsg, setPanelWaMsg] = useState('');

  const searchTimerRef = useRef(null);
  const { addNotification } = useNotifications();
  const { confirm, ConfirmDialog } = useConfirm(); // M-8
  const navigate = useNavigate();
  const { id: linkedVendorId } = useParams(); // /vendors/123, from the dashboard or the activity list

  // ── Effects ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    loadVendors();
    api.getSettings().then((r) => {
      if (r?.success && r.data) setShopName(r.data.shopName || r.data.businessName || r.data.business_name || r.data.shop_name || 'My Store');
    }).catch(() => {});
    api.getVendorOverview?.().then((r) => {
      if (r?.success) setVendorOverview(r.data);
    }).catch(() => {});

    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  // Keep the list and the open vendor up to date when something changes here or on another device
  useReloadOn(['vendor', 'purchase', 'vendor_payment', 'purchase_return', 'vendor_khata', 'vendor_khata_payment'], () => {
    loadVendors(searchTerm);
    if (selectedVendor?.id) { loadVendorDetails(selectedVendor.id); loadKhata(selectedVendor.id); }
  });

  useEffect(() => {
    if (linkedVendorId) api.getVendorDetails(Number(linkedVendorId)).then((r) => (r.success ? setDetailVendorId(Number(linkedVendorId)) : addNotification('Vendor not found', 'It may have been deleted.', 'warning')));
  }, [linkedVendorId, addNotification]);

  // ── Data handlers ─────────────────────────────────────────────────────────────
  const loadVendors = async (search, page = 1, append = false) => {
    try {
      const res = await api.getVendors({ search: search?.trim() || undefined, limit: 50, page });
      if (res.success) {
        const list = (res.data)?.vendors ?? (Array.isArray(res.data) ? res.data : []);
        if (append) setVendors(prev => [...prev, ...list]);
        else setVendors(list);
        setVendorHasMore((res.data)?.hasMore ?? false);
        setVendorPage(page);
      } else addNotification('Error', res.error || 'Failed to load vendors', 'error');
    } catch (err) { console.error(err); }
    finally { setIsLoading(false); }
  };

  const loadVendorDetails = async (id) => {
    try {
      const res = await api.getVendorDetails(id);
      if (res.success) setVendorDetails(res.data);
      else addNotification('Error', res.error || 'Failed to load details', 'error');
    } catch (err) { console.error(err); }
  };

  const openVendor = (v) => {
    setSelectedVendor(v);
    setVendorDetails(null);
    setHistoryVisible(HISTORY_PAGE);
    setHistoryPage(1);
    setSelectedPurchase(null);
    setVendorDetailTab('tx-history');
    setKhataList([]);
    setShowCustomBillsPanel(false);
    if (v.id) { loadVendorDetails(v.id); loadKhata(v.id); }
  };

  const loadKhata = async (vendorId) => {
    setKhataLoading(true);
    try {
      const res = await api.getVendorKhata(vendorId);
      if (res.success) setKhataList(res.data || []);
    } finally { setKhataLoading(false); }
  };

  const closeVendor = () => {
    setSelectedVendor(null);
    setVendorDetails(null);
    setPaymentAmount('');
    setSelectedPurchase(null);
    setShowCustomBillsPanel(false);
  };

  const openPurchaseDetail = (purchase) => {
    setSelectedPurchase(purchase);
    setPurchaseItemsLoading(true);
    setPurchaseItems([]);
    setTimeout(async () => {
      try {
        const res = await api.getPurchaseItems(purchase.id);
        if (res.success) setPurchaseItems(res.data || []);
      } catch { } finally { setPurchaseItemsLoading(false); }
    }, 0);
  };

  const openBillViewer = async (purchase) => {
    if (!purchase.bill_image) return;
    setBillViewerLoading(purchase.id);
    try {
      const res = await api.getPurchaseBill?.({ filename: purchase.bill_image });
      if (res?.success && res.dataUrl) {
        setBillZoom(1);
        setBillViewer({ dataUrl: res.dataUrl, mimeType: res.mimeType || 'image/jpeg', purchaseId: purchase.id });
      } else {
        addNotification('Error', res?.error || 'Could not load bill image', 'error');
      }
    } catch (e) {
      addNotification('Error', e?.message || 'Failed to load bill', 'error');
    } finally {
      setBillViewerLoading(null);
    }
  };

  const buildPurchaseReceiptHtml = (purchase, items) => {
    const subtotal = items.reduce((s, i) => s + (i.purchase_price * i.quantity_added), 0);
    const remaining = Math.max(0, Number(purchase.remaining) || 0);
    const vendorName = selectedVendor?.name || '';
    const vendorPhone = selectedVendor?.phone || '';
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
<title>${formatPurchaseRef(purchase.id, purchase.date_created)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#111;padding:20px}
.hdr{text-align:center;border-bottom:2px solid #16a34a;padding-bottom:10px;margin-bottom:14px}
.hdr h1{font-size:18px;font-weight:800;color:#15803d}
.hdr .sub{font-size:11px;color:#555;margin-top:3px}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
.mb{background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;padding:8px 10px}
.mb .lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#16a34a;margin-bottom:2px}
.mb .val{font-size:12px;font-weight:700}
.mb .sub2{font-size:10px;color:#555;margin-top:2px}
table{width:100%;border-collapse:collapse;margin-bottom:14px}
thead th{background:#15803d;color:#fff;font-size:10px;font-weight:700;text-transform:uppercase;padding:7px 8px;text-align:left}
thead th.r{text-align:right}
tbody td{padding:7px 8px;font-size:11px;border-bottom:1px solid #e5e7eb}
tbody td.r{text-align:right;font-weight:600}
tbody tr:nth-child(even){background:#f9fafb}
.totals{margin-left:auto;width:250px}
.totals table{margin-bottom:0}
.totals td{padding:5px 8px;font-size:12px}
.totals td.r{text-align:right;font-weight:600}
.gr{background:#15803d;color:#fff;font-weight:800;font-size:13px}
.pd{background:#eff6ff;font-weight:700}
.bl{background:#fef3c7;font-weight:700;color:#b45309}
.foot{text-align:center;margin-top:20px;font-size:10px;color:#888;border-top:1px dashed #d1d5db;padding-top:10px}
@media print{body{padding:10mm}}
</style></head><body>
<div class="hdr"><h1>${shopName}</h1><div class="sub">Purchase Order / Goods Received Note</div></div>
<div class="meta">
  <div class="mb">
    <div class="lbl">Vendor</div>
    <div class="val">${vendorName}</div>
    ${vendorPhone ? `<div class="sub2">${vendorPhone}</div>` : ''}
  </div>
  <div class="mb">
    <div class="lbl">${formatPurchaseRef(purchase.id, purchase.date_created)}</div>
    <div class="val">${new Date(purchase.date_created).toLocaleDateString('en-PK',{day:'2-digit',month:'short',year:'numeric'})}</div>
    <div class="sub2">${new Date(purchase.date_created).toLocaleTimeString('en-PK',{hour:'2-digit',minute:'2-digit'})}</div>
  </div>
</div>
<table>
  <thead><tr><th>#</th><th>Product</th><th class="r">Qty</th><th class="r">Unit Cost</th><th class="r">Amount</th></tr></thead>
  <tbody>${items.map((item, i) => `<tr>
    <td style="color:#888">${i + 1}</td>
    <td>${item.product_name || 'Unknown'}</td>
    <td class="r">${item.quantity_added}</td>
    <td class="r">PKR ${Math.round(item.purchase_price).toLocaleString('en-PK')}</td>
    <td class="r">PKR ${Math.round(item.purchase_price * item.quantity_added).toLocaleString('en-PK')}</td>
  </tr>`).join('')}</tbody>
</table>
<div class="totals"><table>
  <tr><td>Subtotal</td><td class="r">PKR ${Math.round(subtotal).toLocaleString('en-PK')}</td></tr>
  <tr class="gr"><td>Grand Total</td><td class="r">PKR ${Math.round(purchase.total).toLocaleString('en-PK')}</td></tr>
  <tr class="pd"><td>Amount Paid</td><td class="r">PKR ${Math.round(Number(purchase.amountPaid) || 0).toLocaleString('en-PK')}</td></tr>
  ${remaining > 0 ? `<tr class="bl"><td>Balance Due</td><td class="r">PKR ${Math.round(remaining).toLocaleString('en-PK')}</td></tr>` : '<tr style="background:#f0fdf4"><td style="color:#16a34a;font-weight:700">Fully Paid</td><td class="r" style="color:#16a34a">✓</td></tr>'}
</table></div>
<div class="foot">Thank you for your supply! · ${shopName}</div>
</body></html>`;
  };

  const handleReturnSubmit = async () => {
    if (!selectedPurchase) return;
    const itemsToReturn = purchaseItems
      .filter((item, idx) => {
        const itemKey = item.id || item.product_id || idx;
        return (parseInt(String(returnQuantities[itemKey])) || 0) > 0;
      })
      .map((item, idx) => {
        const itemKey = item.id || item.product_id || idx;
        return {
          id: item.id, product_id: item.product_id,
          product_name: item.product_name,
          quantity: parseInt(String(returnQuantities[itemKey])) || 0,
          purchase_price: item.purchase_price,
        };
      });

    if (itemsToReturn.length === 0) {
      addNotification('Warning', 'Please select at least one item to return', 'warning');
      return;
    }
    const totalReturned = itemsToReturn.reduce((sum, item) => sum + (item.purchase_price * item.quantity), 0);
    setIsSubmittingReturn(true);
    try {
      const res = await api.createPurchaseReturn({
        purchase_id: selectedPurchase.id, items: itemsToReturn,
        reason: returnReason, total_returned: totalReturned,
      });
      if (res.success) {
        addNotification('Success', 'Return processed successfully', 'success');
        setReturnModalOpen(false);
        if (selectedVendor?.id) {
          await loadVendorDetails(selectedVendor.id);
          if (selectedPurchase) {
            const freshVendor = await api.getVendorDetails(selectedVendor.id);
            if (freshVendor.success) {
              const freshPurchase = freshVendor.data.purchases.find((p) => p.id === selectedPurchase.id);
              if (freshPurchase) setSelectedPurchase(freshPurchase);
            }
          }
        }
        loadVendors();
      } else {
        addNotification('Error', res.error || 'Failed to process return', 'error');
      }
    } catch { addNotification('Error', 'Critical error processing return', 'error'); }
    finally { setIsSubmittingReturn(false); }
  };

  const handleCancelPurchase = async (purchaseId) => {
    if (await confirm('Are you sure you want to CANCEL this purchase? This will mark the bill as void.')) {
      const res = await api.cancelPurchase(purchaseId);
      if (res.success) {
        addNotification('Success', 'Purchase cancelled', 'success');
        if (selectedVendor?.id) {
          await loadVendorDetails(selectedVendor.id);
          if (selectedPurchase?.id === purchaseId) {
            const freshVendor = await api.getVendorDetails(selectedVendor.id);
            if (freshVendor.success) {
              const freshPurchase = freshVendor.data.purchases.find((p) => p.id === purchaseId);
              if (freshPurchase) setSelectedPurchase(freshPurchase);
            }
          }
        }
      } else {
        addNotification('Error', res.error || 'Failed to cancel', 'error');
      }
    }
  };

  const handleSearch = (v) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    setIsSearching(true);
    setSearchTerm(v);
    searchTimerRef.current = setTimeout(async () => {
      await loadVendors(v);
      setIsSearching(false);
    }, 300);
  };

  const { visible: visibleVendors, hasMore, loadMore, total, showing } = usePagination(vendors, 10, 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = current.name.trim();
    if (!name) { addNotification('Validation Error', 'Vendor name is required.', 'warning'); return; }
    if (name.length > 80) { addNotification('Validation Error', 'Vendor name must be 80 characters or less.', 'warning'); return; }
    const phone = (current.phone || '').trim();
    if (phone) {
      const digits = phone.replace(/[\s\-()]/g, '');
      if (digits.length < 7 || digits.length > 15 || !/^\d+$/.test(digits)) {
        addNotification('Invalid Phone', 'Phone number must contain 7–15 digits (e.g. 0300-1234567).', 'warning'); return;
      }
    }
    const email = (current.email || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      addNotification('Invalid Email', 'Please enter a valid email address.', 'warning'); return;
    }
    const payload = { ...current, name, phone, email };
    if (isEditing && current.id) {
      const res = await api.updateVendor(current.id, payload);
      if (res.success) {
        if (selectedVendor?.id === current.id) setSelectedVendor(res.data);
        setShowDialog(false);
        addNotification('Success', 'Vendor updated', 'success');
        loadVendors(searchTerm);
      } else addNotification('Error', res.error || 'Failed to update', 'error');
    } else {
      const res = await api.addVendor(payload);
      if (res.success) {
        setShowDialog(false);
        addNotification('Success', 'Vendor created', 'success');
        loadVendors(searchTerm);
      } else addNotification('Error', res.error || 'Failed to create', 'error');
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (await confirm('Are you sure you want to delete this vendor?', { title: 'Delete Vendor', confirmLabel: 'Delete' })) {
      const res = await api.deleteVendor(id);
      if (res.success) {
        if (selectedVendor?.id === id) closeVendor();
        addNotification('Deleted', 'Vendor removed successfully.', 'success');
        loadVendors(searchTerm);
      } else addNotification('Error', res.error || 'Failed to delete vendor', 'error');
    }
  };

  const openEdit = (v, e) => {
    e.stopPropagation();
    setCurrent(v);
    setIsEditing(true);
    setShowDialog(true);
  };

  const handleQuickPayment = async (purchase) => {
    const amount = inlinePayments[purchase.id];
    if (!amount || isNaN(Number(amount))) return;
    await handleAddPayment(purchase.id, amount);
  };

  const handleAddPayment = async (purchaseId, amountOverride) => {
    let finalAmount = amountOverride || paymentAmount;
    if (purchaseId && !amountOverride) {
      // H-11: Open controlled modal instead of window.prompt()
      const remaining = Math.round(vendorDetails?.purchases?.find((p) => p.id === purchaseId)?.remaining || 0);
      // Load accounts on first open
      if (vpAccounts.length === 0) {
        api.getAccounts().then((r) => {
          if (r?.success) {
            const accts = r.data?.accounts || [];
            setVpAccounts(accts);
            const def = accts.find((a) => a.is_default) || accts[0];
            if (def) setVpAcctId(def.id);
          }
        });
      }
      setPromptModal({ open: true, purchaseId, remaining, value: String(remaining) });
      return;
    }
    if (!selectedVendor?.id || !finalAmount || isNaN(Number(finalAmount)) || Number(finalAmount) <= 0) return;
    setPaymentLoading(true);
    try {
      const res = await api.addVendorPayment({
        vendor_id: selectedVendor.id, amount: Number(finalAmount),
        notes: purchaseId ? `Payment for PO #${purchaseId}` : 'Manual Account Payment',
        purchase_id: purchaseId,
        account_id: vpAcctId || undefined,
      });
      if (res.success) {
        addNotification('Payment Recorded', `Successfully recorded PKR ${finalAmount}`, 'success');
        if (selectedVendor?.id) {
          await loadVendorDetails(selectedVendor.id);
          if (selectedPurchase) {
            const freshVendor = await api.getVendorDetails(selectedVendor.id);
            if (freshVendor.success) {
              const freshPurchase = freshVendor.data.purchases.find((p) => p.id === selectedPurchase.id);
              if (freshPurchase) setSelectedPurchase(freshPurchase);
            }
          }
        }
      } else addNotification('Error', res.error || 'Failed to record payment', 'error');
    } finally { setPaymentLoading(false); }
  };

  const handleDeletePayment = async (paymentId) => {
    if (!await confirm('Are you sure you want to delete this payment? This will restore the balance.', { title: 'Delete Payment', confirmLabel: 'Delete' })) return; // M-8
    const res = await api.deleteVendorPayment(paymentId);
    if (res.success) {
      addNotification('Success', 'Payment deleted successfully', 'success');
      if (selectedVendor?.id) {
        await loadVendorDetails(selectedVendor.id);
        if (selectedPurchase) {
          const freshVendor = await api.getVendorDetails(selectedVendor.id);
          if (freshVendor.success) {
            const freshPurchase = freshVendor.data.purchases.find((p) => p.id === selectedPurchase.id);
            if (freshPurchase) setSelectedPurchase(freshPurchase);
          }
        }
      }
    } else {
      addNotification('Error', res.error || 'Failed to delete payment', 'error');
    }
  };

  const handleSmartPay = async (amount, note, accountId, allowAdvance) => {
    if (!selectedVendor?.id) return;
    const res = await api.smartPayUnifiedVendor({
      vendor_id: selectedVendor.id, amount, notes: note || 'Smart Pay', account_id: accountId, allow_advance: !!allowAdvance,
    });
    if (res.success) {
      addNotification('Payment Recorded', `PKR ${Math.round(amount).toLocaleString()} applied.`, 'success');
      if (selectedVendor?.id) {
        await loadVendorDetails(selectedVendor.id);
        loadKhata(selectedVendor.id);
        if (selectedPurchase) {
          const freshVendor = await api.getVendorDetails(selectedVendor.id);
          if (freshVendor.success) {
            const freshPurchase = freshVendor.data.purchases.find((p) => p.id === selectedPurchase.id);
            if (freshPurchase) setSelectedPurchase(freshPurchase);
          }
        }
      }
    } else {
      addNotification('Error', res.error || 'Payment failed', 'error');
    }
  };

  // Totals: vendorDetails.balance already subtracts every payment, so add each custom bill BEFORE the credit
  // from loose payments that the bill list shows against it (credit_applied) — else it comes off twice.
  const khataBalance = useMemo(() => {
    return khataList
      .filter((k) => k.status !== 'closed' && Number(k.balance_due || 0) + Number(k.credit_applied || 0) > 0.5)
      .reduce((sum, k) => sum + Number(k.balance_due || 0) + Number(k.credit_applied || 0), 0);
  }, [khataList]);
  // What the custom bills still show as left (after that credit) — for the breakdown and the bills badge.
  const khataLeft = useMemo(() => khataList
    .filter((k) => k.status !== 'closed')
    .reduce((sum, k) => sum + Math.max(0, Number(k.balance_due || 0)), 0), [khataList]);

  const smartPayOutstanding = useMemo(() => {
    const purchaseItems = (vendorDetails?.purchases ?? []);
    const purchases = purchaseItems
      .filter((p) => (p.status == null || p.status.toLowerCase() !== 'cancelled') && Number(p.remaining) > 0.5)
      .map((p) => ({ id: p.id, label: `PO #${p.id}`, remaining: Number(p.remaining), date_created: p.date_created }));
    const khata = khataList
      .filter((k) => k.status !== 'closed' && Number(k.balance_due) > 0.5)
      .map((k) => ({ id: k.id, label: `Bill: ${k.title}`, remaining: Number(k.balance_due), date_created: k.date_created }));
    return [...purchases, ...khata].sort((a, b) =>
      (new Date(a.date_created).getTime() || 0) - (new Date(b.date_created).getTime() || 0)
    );
  }, [vendorDetails, khataList]);

  const exportPDF = async () => {
    if (!vendorDetails) { addNotification('Error', 'Vendor details are still loading.', 'error'); return; }
    try {
      const pdfData = formatVendorDataForPDF(vendorDetails);
      const html = generateVendorPDFHTML(pdfData);
      const res = await api.saveInvoicePdf(html);
      if (res.success) {
        addNotification('PDF Saved', 'Vendor statement PDF saved successfully.', 'success');
      } else if (res.error !== 'Cancelled') {
        addNotification('Error', res.error || 'Failed to save vendor statement.', 'error');
      }
    } catch (err) {
      console.error(err);
      addNotification('Error', 'Failed to export vendor statement.', 'error');
    }
  };

  const sendWhatsApp = (purchase) => {
    if (!selectedVendor?.phone) { addNotification('No Phone', "Vendor doesn't have a phone number.", 'warning'); return; }
    const cleanPhone = selectedVendor.phone.replace(/[^0-9]/g, '');
    const finalPhone = cleanPhone.startsWith('0') ? '92' + cleanPhone.substring(1) : cleanPhone;
    let msg = '';
    const fmtAmt   = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
    const fmtDate2 = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    const unpaidBalance     = vendorDetails?.balance || 0;
    const netOwed           = Math.max(0, unpaidBalance + khataBalance);
    if (purchase) {
      const remaining = Math.max(0, Math.round(purchase.remaining));
      msg = [
        `*Purchase Reminder — ${selectedVendor.name}*`,
        `Date: ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}`,
        ``,
        `*Total Pending Balance: ${fmtAmt(netOwed)}*`,
        ``,
        `━━ This Order ━━`,
        `PO:           ${formatPurchaseRef(purchase.id, purchase.date_created)}`,
        `Date:         ${fmtDate2(purchase.date_created)}`,
        `Bill Amount:  ${fmtAmt(purchase.total)}`,
        `Amount Paid:  ${fmtAmt(purchase.amountPaid)}`,
        `*Remaining:   ${fmtAmt(remaining)}*`,
        ``,
        remaining > 0
          ? `Kindly acknowledge. We will clear this at the earliest.`
          : `This order is fully settled. Thank you!`,
        ``,
        `— ${selectedVendor.name} (via POS)`,
      ].join('\n');
      window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    } else {
      // Per-PO payment map
      const pmtByPurchase = new Map();
      for (const p of ((vendorDetails?.payments || []))) {
        if (p.purchase_id) pmtByPurchase.set(p.purchase_id, (pmtByPurchase.get(p.purchase_id) || 0) + Number(p.amount));
      }
      // Recent POs (last 5)
      const recentPurchases = [...((vendorDetails?.purchases || []))]
        .filter((p) => (p.status || '').toLowerCase() !== 'cancelled')
        .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())
        .slice(0, 5);
      const poBlock = recentPurchases.length
        ? recentPurchases.map((p) => {
            const bill         = Number(p.total) || 0;
            const paidAtTime   = Number(p.amount_paid) || 0;
            const extraPaid    = pmtByPurchase.get(p.id) || 0;
            const totalPaidPO  = paidAtTime + extraPaid;
            const rem          = Math.max(0, bill - totalPaidPO);
            const statusLine   = rem < 0.5
              ? `  Paid: ${fmtAmt(totalPaidPO)} — Settled ✓`
              : totalPaidPO > 0.5
                ? `  Paid: ${fmtAmt(totalPaidPO)} — *Remaining: ${fmtAmt(rem)}*`
                : `  *Not paid yet — Balance: ${fmtAmt(bill)}*`;
            return `*${formatPurchaseRef(p.id, p.date_created)}*  (${fmtDate2(p.date_created)})\n  Bill: ${fmtAmt(bill)}\n${statusLine}`;
          }).join('\n\n')
        : '  No recent purchase orders';
      // Recent payments (last 5)
      const recentPmts = [...((vendorDetails?.payments || []))]
        .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())
        .slice(0, 5);
      const pmtLines = recentPmts.length
        ? recentPmts.map((p) => {
            const note = p.notes ? ` — ${p.notes}` : '';
            return `  • ${fmtAmt(Number(p.amount))}  (${fmtDate2(p.date_created)})${note}`;
          }).join('\n')
        : '  No payments on record';
      msg = [
        `*Account Statement — ${selectedVendor.name}*`,
        `Date: ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}`,
        ``,
        `*Total Balance Due: ${fmtAmt(netOwed)}*`,
        ...(khataLeft > 0.5 ? [`  (Includes extra bills: ${fmtAmt(khataLeft)})`] : []),
        ``,
        '━━ Recent Purchase Orders ━━',
        poBlock,
        ``,
        '━━ Recent Payments ━━',
        pmtLines,
        ``,
        netOwed > 0
          ? `We owe *${fmtAmt(netOwed)}* — will clear at earliest convenience.`
          : `Account fully settled. Thank you!`,
        ``,
        `— (via OsaTech POS)`,
      ].join('\n');
      setPanelWaMsg(msg);
      setShowPanelWaPopup(true);
    }
  };

  const confirmSendVendorPanelWa = () => {
    if (!selectedVendor?.phone) return;
    const cleanPhone = selectedVendor.phone.replace(/[^0-9]/g, '');
    const finalPhone = cleanPhone.startsWith('0') ? '92' + cleanPhone.substring(1) : cleanPhone;
    api.openExternalUrl(`https://wa.me/${finalPhone}?text=${encodeURIComponent(panelWaMsg)}`);
    setShowPanelWaPopup(false);
  };

  const printPurchaseInvoice = async (purchase) => {
    try {
      const res = await api.getPurchaseItems(purchase.id);
      if (!res.success) throw new Error('Failed to load items');
      // Merge duplicate product rows (same product in multiple batches)
      const rawItems = res.data;
      const mergedItemMap = new Map();
      for (const i of rawItems) {
        const key = String(i.product_id ?? i.product_name ?? Math.random());
        if (mergedItemMap.has(key)) {
          const ex = mergedItemMap.get(key);
          ex.quantity_added = (Number(ex.quantity_added) || 0) + (Number(i.quantity_added) || 0);
        } else {
          mergedItemMap.set(key, { ...i });
        }
      }
      const items = Array.from(mergedItemMap.values());
      const html = `
        <div style="font-family: sans-serif; padding: 10px; max-width: 300px; margin: auto; border: 1px solid #eee;">
          <h2 style="text-align: center; margin-bottom: 5px;">PURCHASE INVOICE</h2>
          <p style="text-align: center; font-size: 12px; margin-top: 0;">${formatPurchaseRef(purchase.id, purchase.date_created)} | ${new Date(purchase.date_created).toLocaleString()}</p>
          <hr/>
          <p><strong>Vendor:</strong> ${selectedVendor?.name}</p>
          <table style="width: 100%; font-size: 12px; border-collapse: collapse;">
            <thead><tr style="border-bottom: 1px solid #ddd;">
              <th style="text-align: left; padding: 4px 0;">Item</th>
              <th style="text-align: center;">Qty</th>
              <th style="text-align: right;">Total</th>
            </tr></thead>
            <tbody>
              ${items.map((i) => `<tr><td style="padding: 4px 0;">${i.product_name}</td><td style="text-align: center;">${i.quantity_added}</td><td style="text-align: right;">${fmtPKR(i.purchase_price * i.quantity_added)}</td></tr>`).join('')}
            </tbody>
          </table>
          <hr/>
          <div style="display: flex; justify-content: space-between; font-weight: bold;"><span>Grand Total:</span><span>${fmtPKR(purchase.total)}</span></div>
          <div style="display: flex; justify-content: space-between; font-size: 14px; margin-top: 4px;"><span>Amount Paid:</span><span>${fmtPKR(purchase.amountPaid)}</span></div>
          <div style="display: flex; justify-content: space-between; font-size: 16px; font-weight: 900; margin-top: 5px; color: red;"><span>Remaining:</span><span>${fmtPKR(purchase.remaining)}</span></div>
          <p style="text-align: center; font-size: 10px; margin-top: 20px; color: #888;">Generated by POS System</p>
        </div>`;
      await api.printInvoice(html);
    } catch { addNotification('Error', 'Failed to print invoice', 'error'); }
  };

  // purchase_id → khata entry map (for "linked to custom bill" badge in transaction history)
  const khataPurchaseMap = useMemo(() => {
    const m = new Map();
    for (const k of khataList) { if (k.purchase_id) m.set(Number(k.purchase_id), k); }
    return m;
  }, [khataList]);

  // ── Computed data (all unchanged) ─────────────────────────────────────────────
  const historyLogs = useMemo(() => {
    if (!vendorDetails) return [];
    const logs = [];
    vendorDetails.purchases?.forEach((p) => logs.push({ ...p, type: 'PURCHASE', date: p.date_created }));
    vendorDetails.payments?.forEach((p) => logs.push({ ...p, type: 'PAYMENT', date: p.date_created }));
    vendorDetails.returns?.forEach((r) => logs.push({ ...r, type: 'RETURN', date: r.date_created, amount: r.total_returned }));
    return logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [vendorDetails]);

  const visibleHistory = historyLogs.slice(0, historyVisible);
  const hasMoreHistory = historyVisible < historyLogs.length;
  const actionHistory = useMemo(() => (vendorDetails?.history || []), [vendorDetails]);

  const advancedHistoryRows = useMemo(() => {
    if (!vendorDetails) return [];
    const purchaseRefById = new Map(
      (vendorDetails.purchases || []).map((p) => [Number(p.id), formatPurchaseRef(p.id, p.date_created)])
    );
    const purchases = (vendorDetails.purchases || []).map((p) => ({
      rowKind: 'PURCHASE', id: `purchase-${p.id}`, date: p.date_created,
      invoiceId: p.id, displayRef: formatPurchaseRef(p.id, p.date_created),
      itemsText: (p.items || []).map((i) => i.product_name).join(', '),
      itemsCount: (p.items || []).length, total: Number(p.total) || 0,
      paid: Number(p.amountPaid) || 0, returned: Number(p.amountReturned) || 0,
      remaining: Math.max(0, Number(p.remaining) || 0),
      status: p.status === 'Cancelled' ? 'Cancelled' : (Number(p.amountReturned) || 0) > 0 ? 'Returned' : Math.max(0, Number(p.remaining) || 0) <= 0.5 ? 'Settled' : 'Pending',
      notes: '', ref: formatPurchaseRef(p.id, p.date_created), raw: p,
    }));
    const payments = (vendorDetails.payments || []).map((p) => ({
      rowKind: 'PAYMENT', id: `payment-${p.id}`, date: p.date_created,
      invoiceId: p.purchase_id || null,
      displayRef: p.purchase_id ? purchaseRefById.get(Number(p.purchase_id)) || formatPurchaseRef(p.purchase_id, p.date_created) : `VP-${p.id}`,
      itemsText: '', itemsCount: 0, total: 0, paid: Number(p.amount) || 0,
      returned: 0, remaining: 0, status: 'Settled', notes: p.notes || '',
      ref: `VP-${p.id}`, raw: p,
    }));
    const returns = (vendorDetails.returns || []).map((r) => ({
      rowKind: 'RETURN', id: `return-${r.id}`,
      date: r.date_created || r.date_returned, invoiceId: r.purchase_id || null,
      displayRef: r.purchase_id ? purchaseRefById.get(Number(r.purchase_id)) || formatPurchaseRef(r.purchase_id, r.date_created || r.date_returned) : `PR-${r.id}`,
      itemsText: '', itemsCount: 0, total: 0, paid: 0,
      returned: Number(r.total_returned) || 0, remaining: 0, status: 'Returned',
      notes: r.reason || r.notes || '', ref: `PR-${r.id}`, raw: r,
    }));
    // Purchases, payments and returns are listed above already: only what isn't there (deleted, edited, cancelled) is added.
    const history = (actionHistory || []).filter((h) => !['PURCHASE_CREATED', 'PAYMENT_ADDED', 'PURCHASE_RETURN'].includes(h.type)).map((h) => ({
      rowKind: h.type === 'PAYMENT_DELETED' ? 'DELETED_PAYMENT' : h.type === 'PURCHASE_CANCELLED' ? 'CANCELLED_BILL' : 'HISTORY',
      id: `history-${h.id}`, date: h.date, invoiceId: h.relatedId || null,
      displayRef: h.relatedId && String(h.relatedType || '').toUpperCase().includes('PURCHASE')
        ? purchaseRefById.get(Number(h.relatedId)) || formatPurchaseRef(h.relatedId, h.date)
        : `${h.relatedType || 'H'}-${h.relatedId || h.id}`,
      itemsText: '', itemsCount: 0, total: 0,
      paid: h.type?.includes('PAYMENT') ? Number(h.amount) || 0 : 0,
      returned: h.type?.includes('RETURN') ? Number(h.amount) || 0 : 0,
      remaining: 0,
      status: h.status === 'DELETED' ? 'Cancelled' : h.status === 'CANCELLED' ? 'Cancelled' : 'Settled',
      notes: h.notes || h.type || '', ref: `${h.relatedType || 'H'}-${h.relatedId || h.id}`, raw: h,
    }));
    return [...purchases, ...payments, ...returns, ...history]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [vendorDetails, actionHistory]);

  const filteredAdvancedHistory = useMemo(() => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfDay); startOfWeek.setDate(startOfDay.getDate() - startOfDay.getDay());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const inDateRange = (d) => {
      if (historyDateFilter === 'today') return d >= startOfDay;
      if (historyDateFilter === 'this_week') return d >= startOfWeek;
      if (historyDateFilter === 'this_month') return d >= startOfMonth;
      if (historyDateFilter === 'last_month') return d >= startOfLastMonth && d <= endOfLastMonth;
      if (historyDateFilter === 'this_year') return d >= startOfYear;
      if (historyDateFilter === 'custom') {
        const from = historyFrom ? new Date(`${historyFrom}T00:00:00`) : null;
        const to = historyTo ? new Date(`${historyTo}T23:59:59`) : null;
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      return true;
    };
    const query = historyQuery.trim().toLowerCase();
    return advancedHistoryRows.filter((row) => {
      const d = new Date(row.date);
      if (Number.isNaN(d.getTime()) || !inDateRange(d)) return false;
      if (historyStatusFilter !== 'all' && row.status !== historyStatusFilter) return false;
      if (historyTypeFilter !== 'all') {
        if (historyTypeFilter === 'Purchases' && row.rowKind !== 'PURCHASE') return false;
        if (historyTypeFilter === 'Payments' && row.rowKind !== 'PAYMENT') return false;
        if (historyTypeFilter === 'Returns' && row.rowKind !== 'RETURN') return false;
        if (historyTypeFilter === 'Deleted Payments' && row.rowKind !== 'DELETED_PAYMENT') return false;
        if (historyTypeFilter === 'Cancelled Bills' && row.rowKind !== 'CANCELLED_BILL') return false;
      }
      if (!query) return true;
      const pool = [row.displayRef || '', row.ref, row.invoiceId ? String(row.invoiceId) : '', row.itemsText || '', row.notes || '', String(row.total || ''), String(row.paid || ''), String(row.returned || '')].join(' ').toLowerCase();
      return pool.includes(query);
    });
  }, [advancedHistoryRows, historyDateFilter, historyFrom, historyTo, historyStatusFilter, historyTypeFilter, historyQuery]);

  const summaryStats = useMemo(() => {
    if (!vendorDetails) return { totalPurchased: 0, totalPaid: 0, totalReturned: 0 };
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfDay); startOfWeek.setDate(startOfDay.getDate() - 6);
    const monthsBack = Math.min(12, Math.max(1, Number(summaryMonths) || 1));
    const startOfMonths = new Date(now); startOfMonths.setHours(0, 0, 0, 0); startOfMonths.setMonth(startOfMonths.getMonth() - monthsBack);
    const inSummaryRange = (dateRaw) => {
      const d = new Date(dateRaw);
      if (Number.isNaN(d.getTime())) return false;
      if (summaryDateFilter === 'today') return d >= startOfDay;
      if (summaryDateFilter === 'weekly') return d >= startOfWeek;
      if (summaryDateFilter === 'months') return d >= startOfMonths;
      if (summaryDateFilter === 'custom') {
        const from = summaryFrom ? new Date(`${summaryFrom}T00:00:00`) : null;
        const to = summaryTo ? new Date(`${summaryTo}T23:59:59`) : null;
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      return true;
    };
    const totalPurchased = (vendorDetails.purchases || []).filter((p) => (p.status || '').toLowerCase() !== 'cancelled' && inSummaryRange(p.date_created)).reduce((sum, p) => sum + (Number(p.total) || 0), 0);
    const totalPaid = (vendorDetails.payments || []).filter((p) => inSummaryRange(p.date_created)).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      - (vendorDetails.returns || []).filter((r) => inSummaryRange(r.date_created)).reduce((sum, r) => sum + (r.cash_back || 0), 0);
    const totalReturned = (vendorDetails.returns || []).filter((r) => inSummaryRange(r.date_created || r.date_returned)).reduce((sum, r) => sum + (Number(r.total_returned) || 0), 0);
    return { totalPurchased, totalPaid, totalReturned };
  }, [vendorDetails, summaryDateFilter, summaryMonths, summaryFrom, summaryTo]);

  const vendorLedger = useMemo(() => {
    if (!vendorDetails) return [];
    const rows = [];

    (vendorDetails.purchases || []).forEach((p) => {
      if ((p.status || '').toLowerCase() !== 'cancelled') {
        rows.push({ date: new Date(p.date_created), type: 'Purchase', desc: formatPurchaseRef(p.id, p.date_created), debit: Number(p.total) || 0, credit: 0 });
      }
    });
    (vendorDetails.payments || []).forEach((p) => {
      rows.push({ date: new Date(p.date_created), type: 'Payment', desc: p.notes || 'Payment sent', debit: 0, credit: Number(p.amount) || 0 });
    });
    (vendorDetails.returns || []).forEach((r) => {
      rows.push({ date: new Date(r.date_created || r.date_returned), type: 'Return', desc: `Return – ${r.purchase_id ? formatPurchaseRef(r.purchase_id, r.date_created || r.date_returned) : 'N/A'}`, debit: 0, credit: Number(r.total_returned) || 0 });
      if (r.cash_back > 0) rows.push({ date: new Date(new Date(r.date_created).getTime() + 1), type: 'Cash Back', desc: 'Cash received back for returned goods', debit: r.cash_back, credit: 0 });
    });

    rows.sort((a, b) => a.date.getTime() - b.date.getTime());
    let balance = 0;
    const withBalance = rows.map(row => {
      balance += row.debit - row.credit;
      return { ...row, balance: Math.max(0, balance) };
    });
    return withBalance; // oldest-first: balance increases with new bills, decreases with payments
  }, [vendorDetails]);

  const HISTORY_PAGE_SIZE = 20;
  const historyTotalPages = Math.max(1, Math.ceil(filteredAdvancedHistory.length / HISTORY_PAGE_SIZE));
  const pagedAdvancedHistory = useMemo(() => {
    const safePage = Math.min(historyPage, historyTotalPages);
    const start = (safePage - 1) * HISTORY_PAGE_SIZE;
    return filteredAdvancedHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredAdvancedHistory, historyPage, historyTotalPages]);

  const statusBadgeClass = (status) => {
    if (status === 'Settled') return 'border-transparent bg-emerald-600 text-white shadow-xs hover:bg-emerald-600';
    if (status === 'Pending') return 'border-transparent bg-amber-500 text-white shadow-xs hover:bg-amber-500';
    if (status === 'Cancelled') return 'border-transparent bg-rose-600 text-white shadow-xs hover:bg-rose-600';
    if (status === 'Returned') return 'border-transparent bg-violet-600 text-white shadow-xs hover:bg-violet-600';
    return 'border-transparent bg-slate-600 text-white shadow-xs hover:bg-slate-600';
  };

  const typeBadgeClass = (type) => {
    if (type === 'PURCHASE') return 'border-transparent bg-blue-600 text-white shadow-xs hover:bg-blue-600';
    if (type === 'PAYMENT') return 'border-transparent bg-emerald-600 text-white shadow-xs hover:bg-emerald-600';
    if (type === 'RETURN') return 'border-transparent bg-violet-600 text-white shadow-xs hover:bg-violet-600';
    if (type === 'DELETED_PAYMENT' || type === 'CANCELLED_BILL') return 'border-transparent bg-rose-600 text-white shadow-xs hover:bg-rose-600';
    return 'border-transparent bg-slate-600 text-white shadow-xs hover:bg-slate-600';
  };

  // ── JSX ────────────────────────────────────────────────────────────────────────
  return (
    <div className="h-full flex gap-5">
      {ConfirmDialog}{/* M-8 */}

      {/* ════════════════════════════════════════════════════════════════════
          LEFT PANEL — Vendor List
      ════════════════════════════════════════════════════════════════════ */}
      <div className={cn('flex-1 flex flex-col min-w-0 rounded-[1rem] border border-border/60 bg-card overflow-hidden shadow-xs', selectedVendor && 'max-lg:hidden')}>

        {/* Header */}
        <div className="p-5 border-b border-border/60 bg-muted/5 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2.5 mb-0.5">
                <div className="w-9 h-9 rounded-[0.75rem] bg-primary/10 flex items-center justify-center">
                  <Truck size={18} className="text-primary" />
                </div>
                <h1 className="text-xl font-black tracking-tight">Vendors</h1>
              </div>
              <p className="text-xs text-muted-foreground/70 pl-[46px]">
                {vendors.length} supplier{vendors.length !== 1 ? 's' : ''} · Accounts Payable
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => navigate('/vendor-reports')}
              className="gap-2 h-9 text-sm font-semibold"
            >
              <FileText size={16} /> Vendor Reports
            </Button>
            <Button
              onClick={() => { setCurrent({ name: '', phone: '', email: '', address: '' }); setIsEditing(false); setShowDialog(true); }}
              className="gap-2 h-9 text-sm font-semibold shadow-xs"
            >
              <Plus size={16} /> Add Vendor
            </Button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" size={15} />
            <Input
              placeholder="Search by name or phone..."
              className="pl-9 h-10 text-sm bg-background border-border/60"
              value={searchTerm}
              onChange={(e) => handleSearch(e.target.value)}
            />
            {isSearching && <SearchSpinner className="right-3 top-2.5 absolute" />}
          </div>
        </div>

        {/* Vendor list */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="divide-y divide-border/40">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3.5 px-5 py-4 animate-pulse">
                  <div className="w-11 h-11 rounded-[1rem] bg-muted shrink-0" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="h-3.5 bg-muted rounded-[calc(var(--radius)-2px)] w-2/5" />
                    <div className="h-3 bg-muted rounded-[calc(var(--radius)-2px)] w-1/4" />
                  </div>
                  <div className="h-6 w-16 bg-muted rounded-full shrink-0" />
                </div>
              ))}
            </div>
          ) : vendors.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground p-12">
              <div className="w-16 h-16 rounded-[1rem] bg-muted/30 flex items-center justify-center">
                <Truck size={28} className="opacity-30" />
              </div>
              <div className="text-center">
                <p className="font-semibold text-sm">No vendors yet</p>
                <p className="text-xs mt-0.5">Click "Add Vendor" to create your first supplier.</p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {visibleVendors.map((v, i) => {
                const grad = getVendorGradient(v.name);
                const isActive = detailVendorId === v.id;
                return (
                  <motion.div
                    key={v.id}
                    custom={i}
                    variants={fadeUp}
                    initial="hidden"
                    animate="show"
                    onClick={() => setDetailVendorId(v.id ?? null)}
                    className={cn(
                      'relative flex items-center gap-3.5 max-sm:gap-2.5 px-4 max-sm:pr-1.5 py-3.5 cursor-pointer transition-all duration-150 group',
                      detailVendorId === v.id
                        ? 'bg-primary/5'
                        : 'hover:bg-muted/30'
                    )}
                  >
                    {/* Active pill */}
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-9 rounded-r-full bg-primary" />
                    )}

                    {/* Avatar */}
                    <div
                      className="w-10 h-10 rounded-[0.75rem] flex items-center justify-center text-white font-black text-base shrink-0 shadow-xs"
                      style={{ background: `linear-gradient(135deg, ${grad.a}, ${grad.b})` }}
                    >
                      {v.name.charAt(0).toUpperCase()}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className={cn('font-semibold text-sm truncate max-sm:line-clamp-2 max-sm:whitespace-normal', isActive && 'text-primary')}>{v.name}</p>
                      {v.phone && (
                        <p className="text-[11px] text-muted-foreground/70 flex items-center gap-1 mt-0.5">
                          <Phone size={9} /> {v.phone}
                        </p>
                      )}
                    </div>

                    {/* Center balance */}
                    {((Number(v.balance || 0) + Number(v.khata_balance || 0)) > 0.5) && (
                      <div className="mx-3 shrink-0 max-sm:mx-0">
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full whitespace-nowrap">
                          PKR {Math.round(Number(v.balance || 0) + Number(v.khata_balance || 0)).toLocaleString('en-PK')}<span className="max-sm:hidden"> we owe</span>
                        </span>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-1 opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100 transition-opacity shrink-0">
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-primary rounded-lg max-sm:hidden"
                        onClick={(e) => openEdit(v, e)}
                      >
                        <Pencil size={13} />
                      </Button>
                      <div onClick={e => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground rounded-lg hover:bg-muted">
                              <MoreVertical size={13} />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onSelect={() => openVendor(v)}>
                              <Eye size={13} className="mr-2" /> Quick View (Sidebar)
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { setCurrent({ ...v }); setIsEditing(true); setShowDialog(true); }}>
                              <Pencil size={13} className="mr-2" /> Edit Vendor
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => handleDelete(v.id, { stopPropagation: () => {} })}
                            >
                              <Trash2 size={13} className="mr-2" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {isActive
                      ? <div className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      : <ArrowRight size={14} className="text-muted-foreground/25 shrink-0 group-hover:text-muted-foreground/50 transition-colors max-sm:hidden" />
                    }
                  </motion.div>
                );
              })}
              <LoadMoreButton hasMore={hasMore} onLoadMore={loadMore} showing={showing} total={total} />
              {vendorHasMore && !hasMore && (
                <div className="pt-1 pb-3 flex justify-center">
                  <button
                    className="text-xs text-primary hover:underline font-medium"
                    onClick={() => loadVendors(searchTerm, vendorPage + 1, true)}
                  >
                    Load more from server
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          RIGHT PANEL — Vendor Detail
      ════════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {selectedVendor && (
          <motion.div
            key="vendor-detail"
            initial={{ opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 32 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="w-full lg:w-[420px] shrink-0 flex flex-col rounded-[1rem] border border-border/60 bg-card overflow-hidden shadow-xs"
          >
            {/* Panel header */}
            <div className="shrink-0 p-5 border-b border-border/60 relative">
              {/* Gradient accent bar */}
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-emerald-500 via-blue-500 to-emerald-400" />
              <Button
                variant="ghost" size="icon"
                className="absolute right-4 top-5 h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                onClick={closeVendor}
              >
                <X size={16} />
              </Button>

              <div className="flex items-center gap-3 mb-3 pr-10">
                {(() => {
                  const grad = getVendorGradient(selectedVendor.name);
                  return (
                    <div
                      className="w-12 h-12 rounded-[1rem] flex items-center justify-center text-white font-black text-xl shrink-0 shadow-md"
                      style={{ background: `linear-gradient(135deg, ${grad.a}, ${grad.b})` }}
                    >
                      {selectedVendor.name.charAt(0).toUpperCase()}
                    </div>
                  );
                })()}
                <div className="min-w-0">
                  <h2 className="font-black text-base truncate">{selectedVendor.name}</h2>
                  <div className="flex flex-col gap-0.5 mt-0.5">
                    {selectedVendor.phone && (
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Phone size={9} /> {selectedVendor.phone}
                      </span>
                    )}
                    {selectedVendor.address && (
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                        <MapPin size={9} /> {selectedVendor.address}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick actions */}
              <div className="grid grid-cols-3 gap-2">
                <Button size="sm" className="h-8 gap-1 text-xs bg-[#25d366] hover:bg-[#1fba57] text-white font-semibold" onClick={() => sendWhatsApp()}>
                  <MessageCircle size={12} /> WhatsApp
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-1 text-xs font-semibold" onClick={() => navigate(`/purchases?vendor_id=${selectedVendor.id}`)}>
                  <ShoppingBag size={12} /> New PO
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-1 text-xs font-semibold border-amber-400 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                  onClick={() => setShowCustomBillsPanel(true)}>
                  <Wallet size={12} /> Custom Bills
                </Button>
              </div>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto">
              {!vendorDetails ? (
                <div className="flex h-full min-h-[400px] items-center justify-center">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-16 h-16 rounded-[1rem] bg-primary/10 border border-primary/20 flex items-center justify-center">
                      <RefreshCw size={26} className="animate-spin text-primary" />
                    </div>
                    <p className="text-sm font-semibold">Loading details...</p>
                  </div>
                </div>
              ) : (
                <>
                  {/* ── KPI Cards ── */}
                  <div className="p-4 border-b border-border/60">
                    {/* Summary filter bar */}
                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                      <Select value={summaryDateFilter} onValueChange={(v) => setSummaryDateFilter(v)}>
                        <SelectTrigger className="h-7 w-[120px] text-[11px] rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="months">By Months</SelectItem>
                          <SelectItem value="today">Today</SelectItem>
                          <SelectItem value="weekly">Weekly</SelectItem>
                          <SelectItem value="custom">Custom</SelectItem>
                        </SelectContent>
                      </Select>
                      {summaryDateFilter === 'months' && (
                        <Select value={summaryMonths} onValueChange={setSummaryMonths}>
                          <SelectTrigger className="h-7 w-[130px] text-[11px] rounded-lg">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                              <SelectItem key={m} value={String(m)}>Last {m} {m === 1 ? 'Month' : 'Months'}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {summaryDateFilter === 'custom' && (
                        <>
                          <DatePickerInput className="h-7 text-[11px] w-28 rounded-lg" value={summaryFrom} onChange={(__dv) => {
                            const v = __dv;
                            if (summaryTo && v > summaryTo) { addNotification('Date Range', 'Start date cannot be after end date.', 'warning'); return; }
                            setSummaryFrom(v);
                          }} />
                          <DatePickerInput className="h-7 text-[11px] w-28 rounded-lg" value={summaryTo} onChange={(__dv) => {
                            const v = __dv;
                            if (summaryFrom && v < summaryFrom) { addNotification('Date Range', 'End date cannot be before start date.', 'warning'); return; }
                            setSummaryTo(v);
                          }} />
                        </>
                      )}
                      <Badge className={cn(
                        'ml-auto text-[10px] font-bold border-none',
                        ((vendorDetails.balance || 0) + khataBalance) > 0
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      )}>
                        {((vendorDetails.balance || 0) + khataBalance) > 0 ? 'Unpaid Balance' : 'Fully Settled'}
                      </Badge>
                    </div>

                    {/* KPI grid */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { label: 'Total Purchased', value: summaryStats.totalPurchased, icon: ShoppingBag, iconCls: 'text-blue-500', bgCls: 'bg-blue-500/10' },
                        { label: 'Total Paid', value: summaryStats.totalPaid, icon: CheckCircle2, iconCls: 'text-emerald-500', bgCls: 'bg-emerald-500/10' },
                        { label: 'Stock Returns', value: summaryStats.totalReturned, icon: Undo2, iconCls: 'text-amber-500', bgCls: 'bg-amber-500/10' },
                        {
                          label: 'Net Balance',
                          value: Math.max(0, (vendorDetails.balance || 0) + khataBalance),
                          icon: Wallet,
                          iconCls: ((vendorDetails.balance || 0) + khataBalance) > 0 ? 'text-destructive' : 'text-emerald-500',
                          bgCls: ((vendorDetails.balance || 0) + khataBalance) > 0 ? 'bg-destructive/10' : 'bg-emerald-500/10',
                        },
                      ].map((kpi) => (
                        <div key={kpi.label} className="rounded-[0.75rem] border border-border/60 bg-background/60 p-3">
                          <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center mb-2', kpi.bgCls)}>
                            <kpi.icon size={14} className={kpi.iconCls} />
                          </div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-0.5">{kpi.label}</p>
                          <p className={cn('text-sm font-black', kpi.iconCls)}>{fmtPKR(kpi.value)}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* ── Total Owed Breakdown ── */}
                  <div className="px-4 pb-4">
                    <div className="rounded-[0.75rem] border border-border/60 bg-background/60 overflow-hidden">
                      <div className="px-3 py-2 border-b border-border/40 bg-muted/30">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">Total Owed Breakdown</p>
                      </div>
                      <div className="divide-y divide-border/40">
                        <div className="flex items-center justify-between px-3 py-2">
                          <span className="text-[11px] text-muted-foreground">Purchase Bills (Baqi)</span>
                          <span className="text-[11px] font-bold text-foreground">{fmtPKR(Math.max(0, vendorDetails.balance || 0))}</span>
                        </div>
                        <div className="flex items-center justify-between px-3 py-2">
                          <span className="text-[11px] text-muted-foreground">Custom Bills (Khata)</span>
                          <span className="text-[11px] font-bold text-foreground">{fmtPKR(khataLeft)}</span>
                        </div>
                        {((vendorDetails.balance || 0) + khataBalance) < -0.5 ? (
                          <div className="flex items-center justify-between px-3 py-2.5 bg-emerald-500/5">
                            <span className="text-[11px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Paid ahead</span>
                            <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">{fmtPKR(-((vendorDetails.balance || 0) + khataBalance))}</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between px-3 py-2.5 bg-destructive/5">
                            <span className="text-[11px] font-black uppercase tracking-wide text-destructive">Total Owed</span>
                            <span className="text-sm font-black text-destructive">{fmtPKR(Math.max(0, (vendorDetails.balance || 0) + khataBalance))}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ── Action buttons ── */}
                  <div className="p-4 border-b border-border/60 flex flex-col gap-2">
                    {((vendorDetails.balance || 0) + khataBalance > 0) && (
                      <Button
                        className="w-full h-9 gap-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700"
                        onClick={() => setShowSmartPay(true)}
                      >
                        <CreditCard size={14} />
                        Record Payment
                        <Badge variant="secondary" className="ml-auto text-[10px] bg-white/20 text-white border-none">
                          {fmtPKR((vendorDetails.balance || 0) + khataBalance)}
                        </Badge>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="w-full h-9 gap-2 text-xs font-semibold justify-start"
                      onClick={() => setShowCustomBillsPanel(true)}
                    >
                      <FileText size={14} className="text-purple-500" />
                      Manage Custom Bills
                      {khataLeft > 0.5 && (
                        <Badge variant="secondary" className="ml-auto text-[10px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border-none">
                          {fmtPKR(khataLeft)}
                        </Badge>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full h-9 gap-2 text-xs font-semibold justify-start"
                      onClick={() => setHistoryModalOpen(true)}
                    >
                      <History size={14} className="text-primary" />
                      Advanced History
                      <Badge variant="secondary" className="ml-auto text-[10px] font-bold">{filteredAdvancedHistory.length}</Badge>
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full h-9 gap-2 text-xs font-semibold justify-start"
                      onClick={exportPDF}
                    >
                      <Download size={14} className="text-blue-500" />
                      Export Statement PDF
                    </Button>
                  </div>

                  <SmartPayDialog
                    open={showSmartPay}
                    onClose={() => setShowSmartPay(false)}
                    title={`Record Payment — ${selectedVendor?.name}`}
                    totalBalance={(vendorDetails?.balance || 0) + khataBalance}
                    outstanding={smartPayOutstanding}
                    onSubmit={handleSmartPay}
                  />

                  {/* ── Transaction Timeline ── */}
                  <div className="p-4">
                    <Tabs value={vendorDetailTab} onValueChange={setVendorDetailTab}>
                      <TabsList className="w-full grid grid-cols-3 mb-4 h-8">
                        <TabsTrigger value="tx-history" className="text-[11px]">Transactions</TabsTrigger>
                        <TabsTrigger value="ledger" className="text-[11px]">Ledger</TabsTrigger>
                        <TabsTrigger value="activity-log" className="text-[11px]">Action Log</TabsTrigger>
                      </TabsList>

                      {/* ── Transaction History tab ── */}
                      <TabsContent value="tx-history">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">Timeline</p>
                          <Badge variant="secondary" className="text-[10px]">{historyLogs.length} entries</Badge>
                        </div>

                        {historyLogs.length === 0 ? (
                          <div className="py-10 text-center border border-dashed rounded-[0.75rem] text-sm text-muted-foreground">
                            No activity yet.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3">
                            {visibleHistory.map((item, idx) => {

                              /* ── PURCHASE card ── */
                              if (item.type === 'PURCHASE') {
                                const p = item;
                                const paid = Number(p.amountPaid) || 0;
                                const total = Number(p.total) || 1;
                                const progress = Math.min(100, Math.round((paid / total) * 100));
                                const isCancelled = p.status === 'Cancelled';
                                const isSettled = !isCancelled && Math.round(p.remaining) <= 0;
                                const isReturned = !isCancelled && (p.amountReturned > 0);
                                const isPartial = !isCancelled && !isSettled && paid > 0;

                                return (
                                  <div key={`p-${p.id}`} className="rounded-[0.75rem] border border-border/60 bg-background/50 overflow-hidden hover:border-primary/30 transition-colors">
                                    {/* Card top */}
                                    <div className="px-4 pt-3.5 pb-2.5 flex items-start justify-between">
                                      <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">
                                            PO #{p.id}
                                          </span>
                                          <Badge className={cn(
                                            'text-[10px] h-4 px-1.5 font-bold border-none',
                                            isCancelled ? 'bg-slate-500 text-white'
                                              : isSettled ? 'bg-emerald-500 text-white'
                                              : isReturned ? 'bg-violet-500 text-white'
                                              : isPartial ? 'bg-amber-500 text-white'
                                              : 'bg-rose-500 text-white'
                                          )}>
                                            {isCancelled ? 'Cancelled' : isSettled ? 'Settled' : isReturned ? 'Returned' : isPartial ? 'Partial' : 'Pending'}
                                          </Badge>
                                          {p.bill_no && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-400 bg-violet-500/10 border border-violet-400/25 px-1.5 py-0.5 rounded-[calc(var(--radius)-2px)]">
                                              <Receipt size={8} /> {p.bill_no}
                                            </span>
                                          )}
                                          {khataPurchaseMap.has(p.id) && (
                                            <button
                                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-400/25 px-1.5 py-0.5 rounded-[calc(var(--radius)-2px)] hover:bg-amber-500/20 transition-colors"
                                              onClick={e => { e.stopPropagation(); setShowCustomBillsPanel(true); }}
                                              title="Linked to Custom Bill — click to open Custom Bills"
                                            >
                                              <Wallet size={8} /> {khataPurchaseMap.get(p.id)?.title}
                                            </button>
                                          )}
                                        </div>
                                        <p className="text-[10px] text-muted-foreground/60 mt-0.5 flex items-center gap-1">
                                          <Calendar size={9} />
                                          {new Date(p.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </p>
                                      </div>
                                      <Button
                                        variant="ghost" size="icon"
                                        className="h-7 w-7 rounded-lg hover:bg-primary/10 hover:text-primary shrink-0 -mt-0.5"
                                        onClick={() => openPurchaseDetail(p)}
                                      >
                                        <Eye size={13} />
                                      </Button>
                                    </div>

                                    {/* Financials */}
                                    <div className="px-4 pb-2 grid grid-cols-3 gap-2">
                                      {[
                                        { label: 'Total', value: p.total, cls: 'text-foreground' },
                                        { label: 'Paid', value: p.amountPaid, cls: 'text-emerald-600 dark:text-emerald-400' },
                                        { label: 'Remaining', value: Math.max(0, Number(p.remaining) || 0), cls: Math.max(0, Number(p.remaining) || 0) > 0.5 ? 'text-destructive' : 'text-muted-foreground' },
                                      ].map((f) => (
                                        <div key={f.label}>
                                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50">{f.label}</p>
                                          <p className={cn('text-xs font-bold mt-0.5', f.cls)}>{fmtPKR(f.value)}</p>
                                        </div>
                                      ))}
                                    </div>

                                    {/* Progress bar */}
                                    {!isCancelled && (
                                      <div className="px-4 pb-2.5">
                                        <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
                                          <div
                                            className={cn(
                                              'h-full rounded-full transition-all duration-700',
                                              progress >= 100 ? 'bg-emerald-500' : progress > 0 ? 'bg-amber-500' : 'bg-rose-500'
                                            )}
                                            style={{ width: `${progress}%` }}
                                          />
                                        </div>
                                        <p className="text-[10px] text-muted-foreground/50 mt-1">{progress}% paid</p>
                                      </div>
                                    )}

                                    {/* Items preview */}
                                    {p.items?.length > 0 && (
                                      <div className="mx-4 mb-2.5 px-2.5 py-2 rounded-lg bg-muted/20 border border-border/40">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 mb-1 flex items-center gap-1">
                                          <Layers size={9} /> Items
                                        </p>
                                        <p className="text-[11px] text-muted-foreground line-clamp-2">
                                          {p.items.map((item) => `${item.product_name} ×${item.quantity}`).join(' · ')}
                                        </p>
                                      </div>
                                    )}

                                    {/* Action row */}
                                    <div className="px-4 pb-3.5 flex gap-1.5">
                                      {!isCancelled && p.remaining > 0.1 && (
                                        <QuickPaymentInput purchase={p} onPay={(amt) => handleAddPayment(p.id, amt)} />
                                      )}
                                      {p.bill_image && (
                                        <Button
                                          size="sm" variant="outline"
                                          className="h-8 w-8 p-0 border-violet-400/30 text-violet-600 hover:bg-violet-500/10"
                                          title="View Bill Photo"
                                          disabled={billViewerLoading === p.id}
                                          onClick={() => openBillViewer(p)}
                                        >
                                          {billViewerLoading === p.id
                                            ? <RefreshCw size={12} className="animate-spin" />
                                            : <Paperclip size={12} />
                                          }
                                        </Button>
                                      )}
                                      <Button size="sm" variant="outline" className="h-8 w-8 p-0 border-[#25d366]/30 text-[#25d366] hover:bg-[#25d366]/10" onClick={() => sendWhatsApp(p)}>
                                        <MessageCircle size={13} />
                                      </Button>
                                      <Button size="sm" variant="outline" className="h-8 w-8 p-0 border-primary/20 text-primary hover:bg-primary/5" onClick={() => printPurchaseInvoice(p)}>
                                        <Printer size={13} />
                                      </Button>
                                      {!isCancelled && (
                                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground/40 hover:text-destructive" onClick={() => handleCancelPurchase(p.id)} title="Cancel">
                                          <X size={12} />
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                );
                              }

                              /* ── PAYMENT row ── */
                              if (item.type === 'PAYMENT') {
                                return (
                                  <div key={`pay-${item.id}-${idx}`} className="bg-emerald-500/8 border border-emerald-500/20 p-3 rounded-[0.75rem] flex justify-between items-center group">
                                    <div className="flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-full bg-emerald-500/15 flex items-center justify-center shrink-0">
                                        <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
                                      </div>
                                      <div>
                                        <p className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">Payment Sent</p>
                                        <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                                          {new Date(item.date).toLocaleString()}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">{fmtPKR(item.amount)}</span>
                                      <Button
                                        variant="ghost" size="icon"
                                        className="h-7 w-7 text-destructive opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100 transition-opacity"
                                        onClick={() => handleDeletePayment(item.id)}
                                      >
                                        <Trash2 size={12} />
                                      </Button>
                                    </div>
                                  </div>
                                );
                              }

                              /* ── RETURN row ── */
                              if (item.type === 'RETURN') {
                                return (
                                  <div key={`ret-${item.id}-${idx}`} className="bg-amber-500/8 border border-amber-500/20 p-3 rounded-[0.75rem] flex justify-between items-center">
                                    <div className="flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-full bg-amber-500/15 flex items-center justify-center shrink-0">
                                        <Undo2 size={14} className="text-amber-600 dark:text-amber-400" />
                                      </div>
                                      <div>
                                        <p className="text-xs font-black uppercase text-amber-700 dark:text-amber-400">Return Processed</p>
                                        <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                                          {new Date(item.date).toLocaleString()}
                                        </p>
                                      </div>
                                    </div>
                                    <span className="text-sm font-black text-amber-700 dark:text-amber-400">−{fmtPKR(item.amount)}</span>
                                  </div>
                                );
                              }
                              return null;
                            })}

                            {hasMoreHistory && (
                              <Button
                                variant="outline"
                                onClick={() => setHistoryVisible(v => v + HISTORY_PAGE)}
                                className="w-full text-xs h-9 border-dashed text-muted-foreground hover:text-foreground"
                              >
                                <ChevronDown size={13} className="mr-1.5" />
                                Load more ({historyVisible} of {historyLogs.length})
                              </Button>
                            )}
                          </div>
                        )}
                      </TabsContent>

                      {/* ── Ledger tab ── */}
                      <TabsContent value="ledger">
                        {/* Current outstanding summary */}
                        <div className={`flex items-center justify-between mb-3 px-3 py-2 rounded-lg border ${(vendorDetails?.balance || 0) > 0 ? 'bg-rose-500/5 border-rose-500/20' : 'bg-emerald-500/5 border-emerald-500/20'}`}>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70">Current Outstanding</p>
                          <span className={`text-sm font-black ${(vendorDetails?.balance || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {fmtPKR(Math.max(0, vendorDetails?.balance || 0))}
                          </span>
                        </div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50">History (oldest → newest)</p>
                          <Badge variant="secondary" className="text-[10px]">{vendorLedger.length} entries</Badge>
                        </div>

                        {vendorLedger.length === 0 ? (
                          <div className="py-10 text-center border border-dashed rounded-[0.75rem] text-sm text-muted-foreground">
                            No transactions yet.
                          </div>
                        ) : (
                          <div className="rounded-[0.75rem] border border-border/60 overflow-hidden">
                            {/* Header */}
                            <div className="grid grid-cols-[1fr_52px_52px_70px] text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 bg-muted/30 px-3 py-2 border-b border-border/40">
                              <span>Details</span>
                              <span className="text-right">Dr (Loan)</span>
                              <span className="text-right">Cr (Paid)</span>
                              <span className="text-right">Total After</span>
                            </div>
                            <div className="max-h-64 overflow-y-auto divide-y divide-border/40">
                              {vendorLedger.map((row, idx) => (
                                <div
                                  key={idx}
                                  className={`grid grid-cols-[1fr_52px_52px_70px] px-3 py-2.5 text-xs items-start hover:bg-muted/20 transition-colors ${idx === vendorLedger.length - 1 ? 'bg-muted/10' : ''}`}
                                >
                                  <div>
                                    <p className={`font-semibold ${row.type === 'Purchase' ? 'text-rose-600 dark:text-rose-400' : row.type === 'Payment' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                                      {row.type === 'Purchase' ? '↑ Bill Added' : row.type === 'Payment' ? '↓ Paid' : row.type === 'Cash Back' ? '↑ Cash received back' : '↓ Return'}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground/70 mt-0.5 truncate">{row.desc}</p>
                                    <p className="text-[10px] text-muted-foreground/50 mt-0.5">
                                      {row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                    </p>
                                  </div>
                                  <p className="text-right font-mono text-rose-600 dark:text-rose-400 text-[10px] pt-0.5">
                                    {row.debit > 0 ? fmtPKR(row.debit).replace('PKR ', '') : '—'}
                                  </p>
                                  <p className="text-right font-mono text-emerald-600 dark:text-emerald-400 text-[10px] pt-0.5">
                                    {row.credit > 0 ? fmtPKR(row.credit).replace('PKR ', '') : '—'}
                                  </p>
                                  <p className={`text-right font-black text-[11px] pt-0.5 ${row.balance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                    {fmtPKR(row.balance).replace('PKR ', '')}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </TabsContent>

                      {/* ── Action Log tab ── */}
                      <TabsContent value="activity-log">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">Action Log</p>
                          <Badge variant="secondary" className="text-[10px]">{actionHistory.length}</Badge>
                        </div>
                        {actionHistory.length === 0 ? (
                          <div className="py-8 text-center border border-dashed rounded-[0.75rem] text-xs text-muted-foreground">
                            No history available yet.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {actionHistory.map((h) => (
                              <div key={`vh-${h.id}`} className="rounded-[0.75rem] border border-border/60 bg-background/50 p-3 text-xs">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="font-bold text-foreground">{h.type}</span>
                                  <span className="text-muted-foreground/60 text-[10px]">{new Date(h.date).toLocaleString()}</span>
                                </div>
                                <div className="text-muted-foreground text-[11px]">
                                  {fmtPKR(h.amount || 0)} · {h.relatedType || '-'} #{h.relatedId || '-'} · {h.status || 'COMPLETED'}
                                </div>
                                {h.notes && <div className="mt-1 text-muted-foreground/60">{h.notes}</div>}
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>
                    </Tabs>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════════════
          ADVANCED HISTORY MODAL
      ════════════════════════════════════════════════════════════════════ */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-[min(1180px,96vw)] max-h-[92vh] overflow-hidden p-0 gap-0">
          <DialogHeader className="border-b px-5 py-4 pr-12">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <History size={18} className="text-primary" /> Advanced History
            </DialogTitle>
            <DialogDescription>
              Search by purchase reference, filter records, and expand purchase rows.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 overflow-y-auto">
            <div className="space-y-3">
              {/* Filters */}
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_220px_220px] gap-2">
                <Input
                  value={historyQuery}
                  onChange={(e) => { setHistoryQuery(e.target.value); setHistoryPage(1); }}
                  placeholder="Search purchase ref, product, notes, amount..."
                />
                <Select value={historyDateFilter} onValueChange={(v) => { setHistoryDateFilter(v); setHistoryPage(1); }}>
                  <SelectTrigger><SelectValue placeholder="Date range" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="this_week">This Week</SelectItem>
                    <SelectItem value="this_month">This Month</SelectItem>
                    <SelectItem value="last_month">Last Month</SelectItem>
                    <SelectItem value="this_year">This Year</SelectItem>
                    <SelectItem value="custom">Custom Range</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={historyStatusFilter} onValueChange={(v) => { setHistoryStatusFilter(v); setHistoryPage(1); }}>
                  <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Settled">Settled</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                    <SelectItem value="Returned">Returned</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {historyDateFilter === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <DatePickerInput value={historyFrom} onChange={(__dv) => {
                    const v = __dv;
                    if (historyTo && v > historyTo) { addNotification('Date Range', 'Start date cannot be after end date.', 'warning'); return; }
                    setHistoryFrom(v); setHistoryPage(1);
                  }} />
                  <DatePickerInput value={historyTo} onChange={(__dv) => {
                    const v = __dv;
                    if (historyFrom && v < historyFrom) { addNotification('Date Range', 'End date cannot be before start date.', 'warning'); return; }
                    setHistoryTo(v); setHistoryPage(1);
                  }} />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {(['all', 'Purchases', 'Payments', 'Returns', 'Deleted Payments', 'Cancelled Bills']).map((t) => (
                  <Button
                    key={t} size="sm"
                    variant={historyTypeFilter === t ? 'default' : 'outline'}
                    className="text-xs h-8"
                    onClick={() => { setHistoryTypeFilter(t); setHistoryPage(1); }}
                  >
                    {t === 'all' ? 'All Types' : t}
                  </Button>
                ))}
              </div>

              {/* Table */}
              <div className="border rounded-[0.75rem] overflow-hidden">
                <div className="max-h-[60vh] overflow-auto">
                  <Table>
                    <TableHeader className="sticky top-0 bg-card z-10">
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Purchase Ref</TableHead>
                        <TableHead>Items</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Returned</TableHead>
                        <TableHead className="text-right">Remaining</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Type</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedAdvancedHistory.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center text-muted-foreground py-10">
                            No records found for selected filters.
                          </TableCell>
                        </TableRow>
                      ) : pagedAdvancedHistory.map((row) => (
                        <React.Fragment key={row.id}>
                          <TableRow
                            className={row.rowKind === 'PURCHASE' ? 'cursor-pointer hover:bg-muted/40' : ''}
                            onClick={() => {
                              if (row.rowKind !== 'PURCHASE') return;
                              setExpandedInvoiceIds((prev) => ({ ...prev, [row.invoiceId]: !prev[row.invoiceId] }));
                            }}
                          >
                            <TableCell className="text-xs whitespace-nowrap">{new Date(row.date).toLocaleString()}</TableCell>
                            <TableCell>
                              <div className="font-semibold whitespace-nowrap">{row.displayRef || '-'}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {row.ref && row.ref !== row.displayRef ? row.ref : row.invoiceId ? `ID #${row.invoiceId}` : 'No linked purchase'}
                              </div>
                            </TableCell>
                            <TableCell className="max-w-[260px]">
                              <div className="truncate">{row.itemsText || row.notes || '-'}</div>
                              {row.itemsCount ? <div className="text-[11px] text-muted-foreground">{row.itemsCount} item{row.itemsCount === 1 ? '' : 's'}</div> : null}
                            </TableCell>
                            <TableCell className="text-right">{fmtPKR(row.total || 0)}</TableCell>
                            <TableCell className="text-right text-emerald-600 dark:text-emerald-400">{fmtPKR(row.paid || 0)}</TableCell>
                            <TableCell className="text-right text-amber-600 dark:text-amber-400">{fmtPKR(row.returned || 0)}</TableCell>
                            <TableCell className="text-right">{fmtPKR(Math.max(0, row.remaining || 0))}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className={cn('whitespace-nowrap', statusBadgeClass(row.status))}>{row.status}</Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className={cn('whitespace-nowrap', typeBadgeClass(row.rowKind))}>{row.rowKind.replace('_', ' ')}</Badge>
                            </TableCell>
                          </TableRow>
                          {row.rowKind === 'PURCHASE' && expandedInvoiceIds[row.invoiceId] && (
                            <TableRow>
                              <TableCell colSpan={9} className="bg-muted/20">
                                <div className="text-xs space-y-1 py-1">
                                  <div><span className="font-bold">Products:</span> {(row.raw.items || []).map((i) => `${i.product_name} x${i.quantity}`).join(', ') || 'No items'}</div>
                                  <div><span className="font-bold">Payments:</span> {(row.raw.linkedPayments || []).map((p) => `${fmtPKR(p.amount)} (${new Date(p.date_created).toLocaleDateString()})`).join(', ') || 'None'}</div>
                                  <div><span className="font-bold">Returns:</span> {(row.raw.linkedReturns || []).map((r) => `${fmtPKR(r.total_returned)} (${new Date(r.date_created).toLocaleDateString()})`).join(', ') || 'None'}</div>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between px-4 py-2 border-t bg-muted/5">
                  <span className="text-xs text-muted-foreground">Page {Math.min(historyPage, historyTotalPages)} of {historyTotalPages}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={historyPage <= 1} onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}>Prev</Button>
                    <Button size="sm" variant="outline" disabled={historyPage >= historyTotalPages} onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}>Next</Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════════════════════════════════════════════════════════════════════
          PURCHASE DETAIL MODAL
      ════════════════════════════════════════════════════════════════════ */}
      {selectedPurchase && createPortal(
        <div
          className="fixed inset-0 z-[9999] overflow-y-auto flex min-h-full items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedPurchase(null)}
        >
          <div
            className="w-full max-w-lg animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rounded-[1rem] border border-border/50 bg-card shadow-2xl overflow-hidden">
              <div className="h-[3px] bg-gradient-to-r from-green-500 via-emerald-400 to-teal-400" />

              {/* Header */}
              <div className="px-6 py-5 border-b border-border/40 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-1">
                    <div className="p-2 rounded-[0.75rem] bg-green-500/10 border border-green-500/15">
                      <Package size={15} className="text-green-600" />
                    </div>
                    <h2 className="text-base font-black">{formatPurchaseRef(selectedPurchase.id, selectedPurchase.date_created)}</h2>
                    {selectedPurchase.status === 'Cancelled' && (
                      <Badge className="bg-slate-500 text-white text-[10px]">Cancelled</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 ml-[42px] flex-wrap">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Calendar size={11} />
                      {new Date(selectedPurchase.date_created).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                    {selectedPurchase.bill_no && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 border border-violet-400/25 px-2 py-0.5 rounded-lg">
                        <Receipt size={10} /> Bill# {selectedPurchase.bill_no}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/60 mb-0.5">Grand Total</p>
                  <p className="text-2xl font-black text-destructive">{fmtPKR(selectedPurchase.total)}</p>
                  {Math.max(0, Number(selectedPurchase.remaining) || 0) > 0.1 && (
                    <div className="text-[10px] text-amber-600 font-bold mt-0.5">Due: {fmtPKR(selectedPurchase.remaining)}</div>
                  )}
                </div>
              </div>

              {/* Content */}
              <div className="max-h-[55vh] overflow-y-auto">
                {/* Payment history */}
                <div className="px-5 py-4 bg-emerald-500/5 border-b border-emerald-500/15">
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
                    <History size={12} /> Payment History
                  </h4>
                  {(selectedPurchase.linkedPayments || []).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic">No payments recorded for this bill.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(selectedPurchase.linkedPayments || []).map((pay) => (
                        <div key={pay.id} className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-lg border border-border/50 shadow-xs text-xs group hover:border-rose-300 transition-colors">
                          <CheckCircle2 size={11} className="text-emerald-500" />
                          <span className="font-bold">{fmtPKR(pay.amount)}</span>
                          <span className="text-[10px] text-muted-foreground border-l pl-2">{new Date(pay.date_created).toLocaleDateString()}</span>
                          <button
                            onClick={() => handleDeletePayment(pay.id)}
                            className="ml-1 text-destructive hover:scale-110 transition-all p-1 rounded-full bg-destructive/5"
                            title="Delete payment"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Items */}
                {purchaseItemsLoading ? (
                  <div className="p-8 text-center text-muted-foreground">
                    <RefreshCw size={18} className="animate-spin mx-auto mb-2 opacity-50" />
                    <p className="text-sm">Loading items…</p>
                  </div>
                ) : purchaseItems.length === 0 ? (
                  <div className="p-10 text-center text-muted-foreground">
                    <Layers size={28} className="mx-auto opacity-20 mb-2" />
                    <p className="text-sm">No item breakdown found.</p>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/30 border-b sticky top-0">
                      <tr>
                        {['#', 'Product', 'Qty', 'Unit Cost', 'Subtotal'].map((h, i) => (
                          <th key={h} className={cn('py-2.5 px-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground', i > 1 && 'text-right')}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                      {purchaseItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-muted/20 transition-colors">
                          <td className="py-2.5 px-3 text-[11px] text-muted-foreground">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[12px]">{item.product_name || 'Unknown'}</p>
                            {item.batch_number && <p className="text-[10px] text-muted-foreground">Batch: {item.batch_number}</p>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px]">{item.quantity_added}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px] text-muted-foreground">{fmtPKR(item.purchase_price)}</td>
                          <td className="py-2.5 px-3 text-right font-black text-[12px] text-green-600">{fmtPKR(item.purchase_price * item.quantity_added)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 bg-muted/20">
                      <tr>
                        <td colSpan={4} className="py-3 px-3 font-black text-sm">Grand Total</td>
                        <td className="py-3 px-3 text-right font-black text-base text-destructive">{fmtPKR(selectedPurchase.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-4 border-t border-border/40 bg-card flex flex-col gap-2.5">
                {selectedPurchase.bill_image && (
                  <Button
                    variant="outline"
                    className="w-full h-9 rounded-[0.75rem] gap-2 border-violet-400/30 text-violet-600 hover:bg-violet-500/5 text-sm"
                    disabled={billViewerLoading === selectedPurchase.id}
                    onClick={() => openBillViewer(selectedPurchase)}
                  >
                    {billViewerLoading === selectedPurchase.id
                      ? <RefreshCw size={13} className="animate-spin" />
                      : <Paperclip size={13} />
                    }
                    View Attached Bill
                  </Button>
                )}
                <div className="flex gap-2.5">
                  <Button variant="outline" className="flex-1 h-10 rounded-[0.75rem]" onClick={() => setSelectedPurchase(null)}>Close</Button>
                  <Button
                    className="flex-1 h-10 rounded-[0.75rem] gap-2 bg-amber-600 hover:bg-amber-700 text-white"
                    disabled={selectedPurchase.status === 'Cancelled' || selectedPurchase.status === 'Returned'}
                    onClick={() => {
                      const initialQtys = {};
                      purchaseItems.forEach((item, idx) => { initialQtys[item.id || item.product_id || idx] = ''; });
                      setReturnQuantities(initialQtys);
                      setReturnReason('');
                      setReturnModalOpen(true);
                    }}
                  >
                    <Undo2 size={15} /> Return Items
                  </Button>
                </div>
                {/* Print options */}
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">Print Options</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => api.printInvoice(buildPurchaseReceiptHtml(selectedPurchase, purchaseItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                  >
                    <Printer size={12} /> Direct Print
                  </button>
                  <button
                    onClick={() => api.printViaElectronDialog?.(buildPurchaseReceiptHtml(selectedPurchase, purchaseItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors"
                  >
                    <Monitor size={12} /> System Dialog
                  </button>
                  <button
                    onClick={() => api.printViaBrowser(buildPurchaseReceiptHtml(selectedPurchase, purchaseItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-600 text-xs font-semibold hover:bg-purple-500/20 transition-colors"
                  >
                    <Globe size={12} /> Browser
                  </button>
                  <button
                    onClick={() => api.saveInvoicePdf(buildPurchaseReceiptHtml(selectedPurchase, purchaseItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/30 text-green-600 text-xs font-semibold hover:bg-green-500/20 transition-colors"
                  >
                    <FileText size={12} /> Save PDF
                  </button>
                </div>
                {selectedVendor?.phone && (
                  <button
                    onClick={() => {
                      const phone = (selectedVendor.phone || '').replace(/\D/g, '');
                      const intl = phone.startsWith('92') ? phone : phone.startsWith('0') ? '92' + phone.slice(1) : '92' + phone;
                      const remaining = Math.max(0, Number(selectedPurchase.remaining) || 0);
                      const lines = [
                        `*${formatPurchaseRef(selectedPurchase.id, selectedPurchase.date_created)}*`,
                        `Date: ${new Date(selectedPurchase.date_created).toLocaleDateString('en-PK')}`,
                        `Items: ${purchaseItems.map(i => `${i.product_name || 'Item'} x${i.quantity_added}`).join(', ')}`,
                        `Total: PKR ${Math.round(selectedPurchase.total).toLocaleString('en-PK')}`,
                        `Paid: PKR ${Math.round(Number(selectedPurchase.amountPaid) || 0).toLocaleString('en-PK')}`,
                        ...(remaining > 0 ? [`Balance Due: PKR ${Math.round(remaining).toLocaleString('en-PK')}`] : ['✓ Fully Paid']),
                        '',
                        'Thank you for your supply!',
                      ];
                      api.openExternalUrl(`https://wa.me/${intl}?text=${encodeURIComponent(lines.join('\n'))}`);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#25D366]/10 border border-[#25D366]/30 text-[#128C7E] dark:text-[#25D366] text-xs font-semibold hover:bg-[#25D366]/20 transition-colors"
                  >
                    <MessageCircle size={12} /> WhatsApp to Vendor
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ════════════════════════════════════════════════════════════════════
          BILL IMAGE VIEWER LIGHTBOX
      ════════════════════════════════════════════════════════════════════ */}
      {billViewer && createPortal(
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/90 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setBillViewer(null)}
        >
          <div className="relative flex flex-col items-center max-w-[95vw] max-h-[95vh]" onClick={(e) => e.stopPropagation()}>
            {/* Controls bar */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-white/60 text-xs">Purchase #{billViewer.purchaseId} — Bill Image</span>
              <div className="flex items-center gap-1 ml-4">
                <button
                  onClick={() => setBillZoom(z => Math.max(0.3, +(z - 0.2).toFixed(1)))}
                  className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <ZoomOut size={13} />
                </button>
                <span className="text-white/70 text-xs min-w-[40px] text-center">{Math.round(billZoom * 100)}%</span>
                <button
                  onClick={() => setBillZoom(z => Math.min(4, +(z + 0.2).toFixed(1)))}
                  className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  onClick={() => setBillZoom(1)}
                  className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors ml-1"
                  title="Reset zoom"
                >
                  <RotateCw size={12} />
                </button>
              </div>
              <button
                onClick={() => setBillViewer(null)}
                className="h-7 w-7 rounded-lg bg-white/10 hover:bg-destructive/80 text-white flex items-center justify-center transition-colors ml-2"
              >
                <X size={13} />
              </button>
            </div>

            {/* Image or PDF */}
            <div className="overflow-auto max-h-[85vh] rounded-[0.75rem] border border-white/10 shadow-2xl">
              {billViewer.mimeType === 'application/pdf' ? (
                <iframe
                  src={billViewer.dataUrl}
                  className="w-[80vw] h-[80vh] bg-white rounded-[0.75rem]"
                  title="Bill PDF"
                />
              ) : (
                <img
                  src={billViewer.dataUrl}
                  alt="Purchase bill"
                  style={{ transform: `scale(${billZoom})`, transformOrigin: 'top left', display: 'block' }}
                  className="rounded-[0.75rem]"
                  draggable={false}
                />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ════════════════════════════════════════════════════════════════════
          PURCHASE RETURN MODAL
      ════════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {returnModalOpen && selectedPurchase && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="w-full max-w-2xl"
            >
              <Card className="shadow-2xl border-none overflow-hidden">
                <CardHeader className="bg-amber-600 text-white p-5 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Undo2 size={20} /> Return Items — PO #{selectedPurchase.id}
                    </CardTitle>
                    <CardDescription className="text-amber-50/70 mt-0.5">
                      Select items and quantities to return to supplier.
                    </CardDescription>
                  </div>
                  <Button variant="ghost" size="icon" className="rounded-full hover:bg-white/10 text-white" onClick={() => setReturnModalOpen(false)}>
                    <X size={18} />
                  </Button>
                </CardHeader>

                <CardContent className="p-5 space-y-5">
                  <div className="rounded-[0.75rem] border border-border/60 overflow-hidden max-h-[40vh] overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 hover:bg-muted/50 sticky top-0 z-10">
                          <TableHead>Product</TableHead>
                          <TableHead className="text-center">Bought</TableHead>
                          <TableHead className="text-center">Returned</TableHead>
                          <TableHead className="text-center text-primary">Available</TableHead>
                          <TableHead className="text-right">Cost</TableHead>
                          <TableHead className="text-right w-32">Qty to Return</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {purchaseItems.map((item, idx) => {
                          const availableToReturn = Math.max(0, item.quantity_remaining);
                          const itemKey = item.id || item.product_id || idx;
                          return (
                            <TableRow key={itemKey}>
                              <TableCell className="font-medium">{item.product_name}</TableCell>
                              <TableCell className="text-center">{item.quantity_added}</TableCell>
                              <TableCell className="text-center text-amber-600 dark:text-amber-400 font-bold">{item.quantity_returned || 0}</TableCell>
                              <TableCell className="text-center font-black text-primary">{availableToReturn}</TableCell>
                              <TableCell className="text-right text-sm">{fmtPKR(item.purchase_price)}</TableCell>
                              <TableCell className="text-right">
                                <div className="flex flex-col items-end gap-1">
                                  <div className="flex items-center gap-1.5">
                                    {availableToReturn > 0 && (
                                      <Button
                                        variant="ghost" size="sm"
                                        className="h-6 px-1.5 text-[10px] text-primary hover:bg-primary/10"
                                        onClick={() => setReturnQuantities(prev => ({ ...prev, [itemKey]: String(availableToReturn) }))}
                                      >
                                        Max
                                      </Button>
                                    )}
                                    <Input
                                      type="text"
                                      className={cn(
                                        'h-8 w-20 text-right font-bold',
                                        (parseInt(String(returnQuantities[itemKey])) || 0) > availableToReturn ? 'border-destructive text-destructive bg-destructive/5' : 'border-primary/20',
                                        availableToReturn === 0 && 'opacity-50 cursor-not-allowed bg-muted'
                                      )}
                                      value={returnQuantities[itemKey] || ''}
                                      disabled={availableToReturn <= 0}
                                      onChange={(e) => {
                                        const raw = e.target.value.replace(/[^0-9]/g, '');
                                        setReturnQuantities(prev => ({ ...prev, [itemKey]: raw }));
                                      }}
                                      placeholder="0"
                                    />
                                  </div>
                                  {(parseInt(String(returnQuantities[itemKey])) || 0) > availableToReturn && (
                                    <span className="text-[10px] text-destructive font-bold uppercase animate-pulse">Exceeds Stock</span>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  <div>
                    <label className="text-xs font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-400 mb-2">
                      <Package size={12} /> Reason for Return
                    </label>
                    <Input
                      placeholder="e.g. Expired, Damaged, Quality issues…"
                      className="border-amber-500/20"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-border/60">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Debit Note Value</p>
                      <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                        {fmtPKR(purchaseItems.reduce((sum, item, idx) => {
                          const itemKey = item.id || item.product_id || idx;
                          return sum + (item.purchase_price * (parseInt(String(returnQuantities[itemKey])) || 0));
                        }, 0))}
                      </p>
                    </div>
                    <div className="flex gap-3 w-full sm:w-auto">
                      <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setReturnModalOpen(false)}>Cancel</Button>
                      <Button
                        className="flex-1 sm:flex-none gap-2 bg-amber-600 hover:bg-amber-700 text-white"
                        onClick={handleReturnSubmit}
                        disabled={isSubmittingReturn || purchaseItems.reduce((sum, item, idx) => {
                          const itemKey = item.id || item.product_id || idx;
                          return sum + (parseInt(String(returnQuantities[itemKey])) || 0);
                        }, 0) === 0}
                      >
                        {isSubmittingReturn
                          ? <RefreshCw className="animate-spin" size={15} />
                          : <Undo2 size={15} />}
                        Process Return
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════════════
          ADD / EDIT VENDOR DIALOG
      ════════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {showDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto flex min-h-full items-center justify-center p-4 bg-background/80 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="w-full max-w-md"
            >
              <Card className="shadow-2xl border-border/60">
                <form onSubmit={handleSubmit}>
                  <CardHeader className="pb-4 border-b border-border/60">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-[0.75rem] bg-primary/10 flex items-center justify-center">
                        <Truck size={18} className="text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-base">{isEditing ? 'Edit Vendor' : 'Add New Vendor'}</CardTitle>
                        <CardDescription className="text-xs mt-0.5">Enter supplier details below.</CardDescription>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-5 space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wide">
                        Vendor Name <span className="text-destructive">*</span>
                      </label>
                      <Input
                        type="text"
                        required
                        maxLength={80}
                        value={current.name}
                        onChange={(e) => setCurrent({ ...current, name: e.target.value })}
                        placeholder="e.g. Sony Distributors"
                        className="h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Phone Number</label>
                      <Input
                        type="tel"
                        maxLength={20}
                        value={current.phone || ''}
                        onChange={(e) => setCurrent({ ...current, phone: e.target.value })}
                        placeholder="0300-1234567"
                        className="h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Address</label>
                      <Input
                        type="text"
                        value={current.address || ''}
                        onChange={(e) => setCurrent({ ...current, address: e.target.value })}
                        placeholder="Warehouse 12, Main Bazar"
                        className="h-10"
                      />
                    </div>
                  </CardContent>

                  <CardFooter className="gap-3 pt-4 border-t border-border/60">
                    <Button type="button" variant="outline" className="flex-1" onClick={() => setShowDialog(false)}>Cancel</Button>
                    <Button type="submit" className="flex-1 font-semibold">
                      {isEditing ? 'Save Changes' : 'Create Vendor'}
                    </Button>
                  </CardFooter>
                </form>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* H-11 FIX: Controlled prompt modal — replaces window.prompt() for vendor payments */}
      {promptModal.open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-xs"
          onClick={(e) => { if (e.target === e.currentTarget) setPromptModal(p => ({ ...p, open: false })); }}>
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="bg-card border border-border rounded-[1rem] shadow-2xl w-full max-w-sm mx-4 p-6">
            <p className="text-sm font-semibold text-foreground mb-1">Record Vendor Payment</p>
            <p className="text-xs text-muted-foreground mb-4">
              Enter payment amount (max: {fmtPKR(promptModal.remaining)}):
            </p>
            <Input
              autoFocus
              type="number"
              min="1"
              max={promptModal.remaining}
              className="h-11 text-base font-bold mb-3 bg-background"
              value={promptModal.value}
              onChange={(e) => setPromptModal(p => ({ ...p, value: e.target.value.replace(/[^0-9.]/g, '') }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && promptModal.value) {
                  const v = promptModal.value;
                  const pid = promptModal.purchaseId;
                  setPromptModal(p => ({ ...p, open: false }));
                  handleAddPayment(pid, v);
                }
                if (e.key === 'Escape') setPromptModal(p => ({ ...p, open: false }));
              }}
            />
            {vpAccounts.length > 0 && (
              <div className="mb-4">
                <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground block mb-1.5">Account</label>
                <select
                  value={vpAcctId ?? ''}
                  onChange={e => setVpAcctId(Number(e.target.value) || null)}
                  className="w-full h-9 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                >
                  {vpAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 h-10" onClick={() => setPromptModal(p => ({ ...p, open: false }))}>
                Cancel
              </Button>
              <Button className="flex-1 h-10 bg-primary hover:bg-primary/90" disabled={!promptModal.value}
                onClick={() => {
                  const v = promptModal.value;
                  const pid = promptModal.purchaseId;
                  setPromptModal(p => ({ ...p, open: false }));
                  handleAddPayment(pid, v);
                }}>
                Confirm
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Vendor Detail Modal ── */}
      {detailVendorId !== null && (
        <VendorDetailModal
          vendorId={detailVendorId}
          onClose={() => { setDetailVendorId(null); if (linkedVendorId) navigate('/vendors', { replace: true }); }}
        />
      )}

      {/* ── Custom Bills Panel ── */}
      {showCustomBillsPanel && selectedVendor && (
        <CustomBillsPanel
          vendor={selectedVendor}
          vendorDetails={vendorDetails}
          onClose={() => setShowCustomBillsPanel(false)}
          onRefresh={() => selectedVendor?.id && loadKhata(selectedVendor.id)}
          addNotification={addNotification}
          shopName={shopName}
        />
      )}

      {/* ── Vendor Panel WhatsApp Popup ── */}
      {showPanelWaPopup && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setShowPanelWaPopup(false); }}>
          <div className="bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-md animate-in fade-in zoom-in-95 duration-150 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[0.75rem] bg-[#25d366]/15 flex items-center justify-center">
                  <MessageCircle size={16} className="text-[#25d366]" />
                </div>
                <div>
                  <p className="text-sm font-bold">Send WhatsApp</p>
                  <p className="text-[11px] text-muted-foreground">{selectedVendor?.name}</p>
                </div>
              </div>
              <button onClick={() => setShowPanelWaPopup(false)}
                className="w-7 h-7 rounded-lg bg-muted/70 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                <X size={13} />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-muted-foreground">Review and edit the message before sending:</p>
              <textarea
                className="w-full h-52 text-xs font-mono rounded-[0.75rem] border border-border bg-muted/30 px-3 py-2.5 resize-none focus:outline-hidden focus:ring-2 focus:ring-[#25d366]/40"
                value={panelWaMsg}
                onChange={e => setPanelWaMsg(e.target.value)}
              />
              <div className="flex gap-2 justify-end">
                <button onClick={() => setShowPanelWaPopup(false)}
                  className="px-4 py-2 rounded-[0.75rem] text-xs font-semibold border border-border hover:bg-muted/50 transition-colors">
                  Cancel
                </button>
                <button onClick={confirmSendVendorPanelWa}
                  className="px-4 py-2 rounded-[0.75rem] text-xs font-bold bg-[#25d366] hover:bg-[#1fba57] text-white flex items-center gap-1.5 transition-colors">
                  <MessageCircle size={13} /> Send on WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
