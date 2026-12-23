import { useReloadOn } from '../records';
import { api } from '../api';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DatePickerInput } from '../ui/date-picker-input';
import { createPortal } from 'react-dom';
import {
  Plus, Search, Users, Pencil, Trash2, Phone, MessageCircle, DollarSign,
  ArrowRight, History, ShoppingBag, CreditCard, X, Receipt, Eye,
  Calendar, ChevronDown, Layers, Tag, Undo2, Printer, CheckCircle2, Check, FileText, RefreshCw, Download,
  Monitor, Globe, MoreVertical, ExternalLink, Wallet, Upload, AlertCircle, FileSpreadsheet, AlertTriangle, BookOpen,
  MapPin, Route, ChevronRight, GripVertical, UserPlus, UserMinus, Scissors, Wrench, Bell,
} from 'lucide-react';
import CustomerDetailModal from './CustomerDetailModal';
import { RemindersSheet } from '../components/ReminderKit';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { cn, formatInvoiceId, formatPaymentId, owedOn } from '../lib/utils';
import { prettyRefs, primeSaleDates } from '../lib/refs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { useNotifications } from '../hooks/useNotifications';
import { useNavigate, useParams } from 'react-router-dom';
import { usePagination } from '../hooks/usePagination';
import { useConfirm } from '../hooks/useConfirm'; // M-8
import { LoadMoreButton, SearchSpinner } from '../components/Pagination';
import { formatCustomerDataForPDF, generateCustomerPDFHTML } from '../lib/pdfExportService';
import * as XLSX from 'xlsx';

// ─── Types ───────────────────────────────────────────────────────────────────

/** A custom bill's own unpaid amount, before credit from loose payments credit_applied. Use it when the
 *  custom bills are added to totals that already subtract every payment (totalPaid / stored balance). */
const khataGross = (k) => Math.max(0, Number(k?.balance_due || 0) + Number(k?.credit_applied || 0));

// ─── Constants & Helpers ──────────────────────────────────────────────────────
const HISTORY_PAGE = 15;
const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');

// ─── Animation Variants ───────────────────────────────────────────────────────
const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: (i = 0) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.38, delay: i * 0.05, ease: [0.23, 1, 0.32, 1] }
  }),
};

const slideIn = {
  hidden: { opacity: 0, x: 24 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.38, ease: [0.23, 1, 0.32, 1] } },
  exit: { opacity: 0, x: 24, transition: { duration: 0.22, ease: [0.23, 1, 0.32, 1] } },
};

// ─── CSS-only Tooltip ────────────────────────────────────────────────────────
const HoverTip = ({ text, children }) => (
  <div className="group/tip relative">
    {children}
    <div className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-50 opacity-0 group-hover/tip:opacity-100 transition-all duration-150 translate-y-1 group-hover/tip:translate-y-0">
      <div className="bg-foreground text-background text-[11px] font-semibold px-2.5 py-1.5 rounded-xl shadow-xl whitespace-nowrap">{text}</div>
    </div>
  </div>
);

// ─── Gradient palette (per-customer color based on name) ─────────────────────
const CUSTOMER_GRADIENTS = [
  { a: '#3b82f6', b: '#8b5cf6' },
  { a: '#06b6d4', b: '#3b82f6' },
  { a: '#10b981', b: '#06b6d4' },
  { a: '#f59e0b', b: '#ef4444' },
  { a: '#ec4899', b: '#8b5cf6' },
  { a: '#6366f1', b: '#a78bfa' },
];
const getCustomerGradient = (name) =>
  CUSTOMER_GRADIENTS[name.charCodeAt(0) % CUSTOMER_GRADIENTS.length];

// ─── Avatar initial circle ────────────────────────────────────────────────────
const Avatar = ({ name, size = 'md' }) => {
  const sizeMap = { sm: 'w-8 h-8 text-sm', md: 'w-11 h-11 text-lg', lg: 'w-14 h-14 text-2xl' };
  const grad = getCustomerGradient(name);
  return (
    <div
      className={cn('rounded-2xl flex items-center justify-center text-white font-black shrink-0 shadow-md', sizeMap[size])}
      style={{ background: `linear-gradient(135deg, ${grad.a}, ${grad.b})` }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
};

// ─── Status Badge helper ──────────────────────────────────────────────────────
const statusBadgeClass = (status) => {
  if (status === 'Settled') return 'border-transparent bg-emerald-500 text-white shadow-sm hover:bg-emerald-500';
  if (status === 'Pending') return 'border-transparent bg-amber-500 text-white shadow-sm hover:bg-amber-500';
  if (status === 'Cancelled') return 'border-transparent bg-rose-600 text-white shadow-sm hover:bg-rose-600';
  if (status === 'Returned') return 'border-transparent bg-violet-600 text-white shadow-sm hover:bg-violet-600';
  return 'border-transparent bg-slate-500 text-white shadow-sm hover:bg-slate-500';
};

const typeBadgeClass = (type) => {
  if (type === 'SALE') return 'border-transparent bg-blue-500 text-white shadow-sm hover:bg-blue-500';
  if (type === 'PAYMENT') return 'border-transparent bg-emerald-500 text-white shadow-sm hover:bg-emerald-500';
  if (type === 'RETURN') return 'border-transparent bg-violet-600 text-white shadow-sm hover:bg-violet-600';
  if (type === 'DELETED_PAYMENT' || type === 'CANCELLED_BILL') return 'border-transparent bg-rose-600 text-white shadow-sm hover:bg-rose-600';
  return 'border-transparent bg-slate-500 text-white shadow-sm hover:bg-slate-500';
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function QuickPaymentInput({ sale, onPay }) {
  const [val, setVal] = React.useState('');
  return (
    <div className="flex-1 flex gap-1.5">
      <Input
        type="text"
        placeholder="Amount"
        className="h-8 text-[11px] font-bold w-24 shadow-sm bg-background"
        value={val}
        onChange={(e) => setVal(e.target.value.replace(/[^0-9]/g, ''))}
      />
      <Button
        size="sm"
        className="h-8 text-[11px] px-3 flex-1 bg-primary hover:bg-primary/90 shadow-sm"
        onClick={() => { if (!val) return; onPay(val); setVal(''); }}
      >
        Pay
      </Button>
    </div>
  );
}

// ─── Date helpers for CustomBillsPanel ───────────────────────────────────────
const _todayFmt = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const _weekStartFmt = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const _monthStartFmt = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
const _fmtShort = (iso) => { try { return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return iso; } };

// ─────────────────────────────────────────────────────────────────────────────
// CustomerCustomBillsPanel — dedicated full-panel UI for customer custom bills
// ─────────────────────────────────────────────────────────────────────────────

const CustomerCustomBillsPanel = React.memo(function CustomerCustomBillsPanel({
  customer, onClose, onRefresh, addNotification, shopName,
}) {
  const [bills, setBills]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [allPayments, setAllPayments] = useState([]);

  const [actFilter, setActFilter] = useState('today');
  const [actFrom, setActFrom]   = useState(_todayFmt());
  const [actTo, setActTo]       = useState(_todayFmt());
  const [repFilter, setRepFilter] = useState('today');
  const [repFrom, setRepFrom]   = useState(_todayFmt());
  const [repTo, setRepTo]       = useState(_todayFmt());

  const [billsTab, setBillsTab] = useState('active');
  const [activeVisible, setActiveVisible]     = useState(15);
  const [settledVisible, setSettledVisible]   = useState(15);
  const [actGroupVisible, setActGroupVisible] = useState(15);

  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle]       = useState('');
  const [newAmount, setNewAmount]     = useState('');
  const [newNotes, setNewNotes]       = useState('');
  const [saving, setSaving]           = useState(false);

  const [expandedId, setExpandedId]         = useState(null);
  const [paymentsMap, setPaymentsMap]       = useState({});
  const [paymentsLoading, setPaymentsLoading] = useState({});

  const [payFormBillId, setPayFormBillId]   = useState(null);
  const [payAmt, setPayAmt]                 = useState('');
  const [payNote, setPayNote]               = useState('');
  const [payingSaving, setPayingSaving]     = useState(false);
  const [payAcctId, setPayAcctId]           = useState(null);
  const [payAccounts, setPayAccounts]       = useState([]);

  const [deletingPayId, setDeletingPayId]   = useState(null);
  const [deletingBillId, setDeletingBillId] = useState(null);

  const [editingBillId, setEditingBillId]   = useState(null);
  const [editTitle, setEditTitle]           = useState('');
  const [editAmount, setEditAmount]         = useState('');
  const [editNotes, setEditNotes]           = useState('');
  const [editSaving, setEditSaving]         = useState(false);

  const [globalAmt, setGlobalAmt]         = useState('');
  const [globalNote, setGlobalNote]       = useState('');
  const [globalPaying, setGlobalPaying]   = useState(false);
  const [globalResult, setGlobalResult]   = useState(null);
  const [showKhataSmartPay, setShowKhataSmartPay] = useState(false);

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCustomerKhata(customer.id);
      if (res.success) setBills(res.data || []);
    } finally { setLoading(false); }
  }, [customer.id]);

  const loadAllPayments = useCallback(async () => {
    try {
      const res = await api.getCustomerKhataAllPayments?.(customer.id);
      if (res?.success) setAllPayments(res.data || []);
    } catch {}
  }, [customer.id]);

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
      const res = await api.getCustomerKhataPayments(billId);
      if (res.success) setPaymentsMap(m => ({ ...m, [billId]: res.data || [] }));
    } finally { setPaymentsLoading(l => ({ ...l, [billId]: false })); }
  }, [paymentsMap]);

  const getActRange = () => {
    const t = _todayFmt();
    if (actFilter === 'today')  return [t, t];
    if (actFilter === 'week')   return [_weekStartFmt(), t];
    if (actFilter === 'month')  return [_monthStartFmt(), t];
    return [actFrom, actTo];
  };
  const getRepRange = () => {
    const t = _todayFmt();
    if (repFilter === 'today')  return [t, t];
    if (repFilter === 'week')   return [_weekStartFmt(), t];
    if (repFilter === 'month')  return [_monthStartFmt(), t];
    return [repFrom, repTo];
  };
  const filterByRange = (pays, from, to) =>
    pays.filter(p => { const d = (p.date_created || '').slice(0, 10); return d >= from && d <= to; });

  const [actFrom2, actTo2] = getActRange();
  const actPays  = filterByRange(allPayments, actFrom2, actTo2);
  const actTotal = actPays.reduce((s, p) => s + Number(p.amount), 0);

  const handleCreate = async () => {
    const amt = parseFloat(newAmount);
    if (!newTitle.trim() || isNaN(amt) || amt <= 0) return;
    setSaving(true);
    try {
      const res = await api.createCustomerKhata({
        customer_id: customer.id, title: newTitle.trim(),
        total_amount: amt, notes: newNotes.trim() || null,
      });
      if (res.success) {
        addNotification('Bill Created', `"${newTitle.trim()}" added.`, 'success');
        setShowNewForm(false);
        setNewTitle(''); setNewAmount(''); setNewNotes('');
        await loadBills(); onRefresh();
      } else { addNotification('Error', res.error || 'Failed to create', 'error'); }
    } finally { setSaving(false); }
  };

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
      const res = await api.addCustomerKhataPayment({ khata_id: bill.id, amount: amt, note: payNote.trim() || null, account_id: payAcctId || undefined });
      if (res.success) {
        addNotification('Payment Recorded', `${fmtPKR(amt)} recorded.`, 'success');
        setPayFormBillId(null); setPayAmt(''); setPayNote('');
        setPaymentsMap(m => { const n = { ...m }; delete n[bill.id]; return n; });
        await Promise.all([loadBills(), loadAllPayments()]); onRefresh();
      } else { addNotification('Error', res.error || 'Failed to record payment', 'error'); }
    } finally { setPayingSaving(false); }
  };

  const handleDeletePayment = async (payId, billId) => {
    setDeletingPayId(payId);
    try {
      const res = await api.deleteCustomerKhataPayment?.(payId);
      if (res?.success) {
        addNotification('Payment Deleted', 'Payment removed.', 'success');
        setPaymentsMap(m => ({ ...m, [billId]: (m[billId] || []).filter((p) => p.id !== payId) }));
        await Promise.all([loadBills(), loadAllPayments()]); onRefresh();
      } else { addNotification('Error', res?.error || 'Failed', 'error'); }
    } finally { setDeletingPayId(null); }
  };

  const handleDeleteBill = async (billId) => {
    setDeletingBillId(billId);
    try {
      const res = await api.deleteCustomerKhata(billId);
      if (res.success) {
        addNotification('Bill Deleted', 'Custom bill removed.', 'success');
        if (expandedId === billId) setExpandedId(null);
        if (editingBillId === billId) setEditingBillId(null);
        await loadBills(); onRefresh();
      } else { addNotification('Error', res.error || 'Failed', 'error'); }
    } finally { setDeletingBillId(null); }
  };

  const openEditBill = (bill) => {
    setEditingBillId(bill.id);
    setEditTitle(bill.title || '');
    setEditAmount(String(Math.round(Number(bill.total_amount) || 0)));
    setEditNotes(bill.notes || '');
  };

  const handleUpdateBill = async (bill) => {
    const amt = parseFloat(editAmount);
    if (!editTitle.trim()) { addNotification('Validation', 'Title is required.', 'warning'); return; }
    if (isNaN(amt) || amt <= 0) { addNotification('Validation', 'Enter a valid amount.', 'warning'); return; }
    const paid = Number(bill.amount_paid || 0);
    if (amt < paid - 0.01) {
      addNotification('Invalid Amount', `Cannot be less than the amount already paid (${fmtPKR(paid)}).`, 'warning');
      return;
    }
    setEditSaving(true);
    try {
      const res = await api.updateCustomerKhata?.({ id: bill.id, title: editTitle.trim(), total_amount: amt, notes: editNotes.trim() || undefined });
      if (res?.success) {
        addNotification('Bill Updated', `"${editTitle.trim()}" updated.`, 'success');
        setEditingBillId(null);
        await loadBills(); onRefresh();
      } else { addNotification('Error', res?.error || 'Update failed', 'error'); }
    } finally { setEditSaving(false); }
  };

  const toggleExpand = async (billId) => {
    if (expandedId === billId) { setExpandedId(null); return; }
    setExpandedId(billId);
    await loadPayments(billId);
  };

  const getPays = async (billId) => {
    if (paymentsMap[billId]) return paymentsMap[billId];
    const res = await api.getCustomerKhataPayments(billId);
    const pays = res.success ? (res.data || []) : [];
    setPaymentsMap(m => ({ ...m, [billId]: pays }));
    return pays;
  };

  const buildBillHtml = (bill, pays, paid, rem) => `
    <!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body{font-family:Arial,sans-serif;padding:28px;color:#111;max-width:620px;margin:0 auto}
      .brand{font-size:11px;font-weight:700;color:#4f46e5;letter-spacing:.5px;text-transform:uppercase;margin-bottom:2px}
      h1{color:#b45309;font-size:22px;margin:0 0 4px}
      .sub{color:#6b7280;font-size:13px;margin-bottom:18px}
      .summary{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:16px 0}
      .sc{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;text-align:center}
      .sl{font-size:10px;color:#6b7280;text-transform:uppercase;font-weight:700}
      .sv{font-size:18px;font-weight:900;margin-top:2px}
      .due{color:#d97706}.paid{color:#059669}.tot{color:#374151}
      table{width:100%;border-collapse:collapse;margin:10px 0}
      th{background:#fef3c7;text-align:left;padding:7px 9px;font-size:11px;color:#92400e;font-weight:700}
      td{padding:7px 9px;font-size:12px;border-bottom:1px solid #f3f4f6}
      .footer{text-align:center;margin-top:24px;font-size:10px;color:#94a3b8}
    </style></head><body>
      <div class="brand">${shopName}</div>
      <h1>📋 Custom Bill</h1>
      <div class="sub">Customer: <strong>${customer.name}</strong>${customer.phone ? ' · ' + customer.phone : ''}</div>
      <p style="font-size:12px;color:#6b7280;margin:2px 0">Bill: <strong>${bill.title}</strong></p>
      <p style="font-size:12px;color:#6b7280;margin:2px 0">Created: ${_fmtShort(bill.date_created)}</p>
      <p style="font-size:12px;color:#6b7280;margin:2px 0 14px">Generated: ${_fmtShort(new Date().toISOString())}</p>
      ${bill.notes ? `<p style="font-size:12px;color:#6b7280;font-style:italic;margin-bottom:14px">Notes: ${bill.notes}</p>` : ''}
      <div class="summary">
        <div class="sc"><div class="sl">Total Bill</div><div class="sv tot">${fmtPKR(bill.total_amount)}</div></div>
        <div class="sc"><div class="sl">Total Paid</div><div class="sv paid">${fmtPKR(paid)}</div></div>
        <div class="sc"><div class="sl">Remaining</div><div class="sv due">${fmtPKR(rem)}</div></div>
      </div>
      <h2 style="font-size:14px;margin:20px 0 6px;color:#374151">Payment History</h2>
      ${pays.length === 0 ? '<p style="color:#9ca3af;font-size:12px">No payments recorded yet.</p>' : `
        <table><tr><th>#</th><th>Date</th><th>Amount</th><th>Note</th></tr>
        ${pays.map((p, i) => `<tr><td>${i + 1}</td><td>${_fmtShort(p.date_created)}</td><td>${fmtPKR(p.amount)}</td><td>${p.note || '—'}</td></tr>`).join('')}
        </table>`}
      <div class="footer">${shopName} · ${customer.name} · Custom Bill · ${_fmtShort(new Date().toISOString())}</div>
    </body></html>`;

  const buildOverallHtml = (periodLabel, paysInPeriod) => {
    const activeBillsForPdf = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) > 0.1);
    const totalBilled = activeBillsForPdf.reduce((s, k) => s + Number(k.total_amount), 0);
    const totalPaid   = activeBillsForPdf.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
    const totalDue    = activeBillsForPdf.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
    const paidInPer   = paysInPeriod.reduce((s, p) => s + Number(p.amount), 0);
    const billRows    = activeBillsForPdf.map((k, i) => `<tr>
      <td>${i + 1}</td><td>${k.title}</td><td>${_fmtShort(k.date_created)}</td>
      <td style="text-align:right">${fmtPKR(k.total_amount)}</td>
      <td style="text-align:right;color:#059669">${fmtPKR(k.amount_paid || 0)}</td>
      <td style="text-align:right;color:#d97706;font-weight:700">${fmtPKR(Math.max(0, Number(k.balance_due || 0)))}</td>
      <td style="color:${Math.max(0, Number(k.balance_due || 0)) <= 0.1 ? '#059669' : '#d97706'};font-weight:700">${Math.max(0, Number(k.balance_due || 0)) <= 0.1 ? '✓ Settled' : 'Pending'}</td>
    </tr>`).join('');
    const payRows = paysInPeriod.map(p => `<tr>
      <td>${_fmtShort(p.date_created)}</td><td>${p.bill_title}</td>
      <td style="text-align:right;color:#059669;font-weight:700">${fmtPKR(p.amount)}</td>
      <td>${p.note || '—'}</td>
    </tr>`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      *{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;padding:28px;color:#111;font-size:12px}
      .brand{font-size:11px;font-weight:700;color:#4f46e5;letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px}
      h1{font-size:20px;font-weight:900;color:#1e293b;margin-bottom:2px}.sub{color:#64748b;font-size:11px;margin-bottom:16px}
      .big-due{background:#fef2f2;border:2px solid #fca5a5;border-radius:12px;padding:14px 20px;margin:14px 0;text-align:center}
      .big-due .lbl{font-size:11px;color:#dc2626;text-transform:uppercase;font-weight:700}.big-due .val{font-size:32px;font-weight:900;color:#dc2626;margin-top:4px}
      .stats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:14px 0}
      .sc{border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;text-align:center}
      .sl{font-size:9px;color:#6b7280;text-transform:uppercase;font-weight:700;letter-spacing:.5px}.sv{font-size:18px;font-weight:900;margin-top:3px}
      .c-due{color:#d97706}.c-paid{color:#059669}.c-tot{color:#374151}
      hr{border:none;border-top:1px solid #e5e7eb;margin:16px 0}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th{background:#f8fafc;text-align:left;padding:7px 8px;font-size:10px;color:#374151;font-weight:700;border-bottom:2px solid #e5e7eb}
      td{padding:7px 8px;font-size:11px;border-bottom:1px solid #f1f5f9}tr:last-child td{border-bottom:none}
      h2{font-size:13px;font-weight:700;color:#1e293b;margin:18px 0 6px}
      .period-box{background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px 14px;margin:14px 0}
      .period-box .pl{font-size:10px;color:#166534;font-weight:700;text-transform:uppercase}.period-box .pv{font-size:20px;font-weight:900;color:#15803d;margin-top:2px}
      .footer{text-align:center;margin-top:24px;font-size:10px;color:#94a3b8}
    </style></head><body>
      <div class="brand">${shopName}</div><h1>Customer Custom Bills Invoice</h1>
      <div class="sub">Customer: <strong>${customer.name}</strong>${customer.phone ? ' · ' + customer.phone : ''} · Generated: ${_fmtShort(new Date().toISOString())} · Period: ${periodLabel}</div>
      <div class="big-due"><div class="lbl">⚠ Total Outstanding</div><div class="val">${fmtPKR(totalDue)}</div></div>
      <div class="stats">
        <div class="sc"><div class="sl">Total Billed (Active)</div><div class="sv c-tot">${fmtPKR(totalBilled)}</div></div>
        <div class="sc"><div class="sl">Total Paid (Active)</div><div class="sv c-paid">${fmtPKR(totalPaid)}</div></div>
        <div class="sc"><div class="sl">Pending Bills</div><div class="sv c-due">${activeBillsForPdf.length}</div></div>
      </div>
      <h2>Active Bills</h2>
      <table><thead><tr><th>#</th><th>Description</th><th>Created</th><th style="text-align:right">Total</th><th style="text-align:right">Paid</th><th style="text-align:right">Remaining</th><th>Status</th></tr></thead><tbody>${billRows}</tbody></table>
      ${paysInPeriod.length > 0 ? `<div class="period-box"><div class="pl">✓ Paid in Period (${periodLabel})</div><div class="pv">${fmtPKR(paidInPer)}</div></div>
      <h2>Payments in Period</h2><table><thead><tr><th>Date</th><th>Bill</th><th style="text-align:right">Amount</th><th>Note</th></tr></thead><tbody>${payRows}</tbody></table>` : ''}
      <div class="footer">${shopName} · ${customer.name} · Customer Custom Bills · ${_fmtShort(new Date().toISOString())}</div>
    </body></html>`;
  };

  const handleBillPdf = async (bill) => {
    const pays = await getPays(bill.id);
    const paid = pays.reduce((s, p) => s + Number(p.amount), 0);
    const rem  = Math.max(0, Number(bill.total_amount) - paid);
    const res  = await api.saveCustomerKhataPdf?.(buildBillHtml(bill, pays, paid, rem), customer.name);
    if (res && !res.success) addNotification('PDF Error', res.error || 'Failed to save PDF', 'error');
  };

  const handleBillWa = async (bill) => {
    const pays    = await getPays(bill.id);
    const paid    = pays.reduce((s, p) => s + Number(p.amount), 0);
    const rem     = Math.max(0, Number(bill.total_amount) - paid);
    const totalDueAll = bills.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
    const raw  = (customer.phone || '').replace(/\D/g, '');
    const num  = raw.startsWith('0') ? '92' + raw.slice(1) : raw.startsWith('92') ? raw : '92' + raw;
    const today = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    const payLines = pays.length > 0
      ? pays.map((p) => `  • ${_fmtShort(p.date_created)} — ${fmtPKR(p.amount)}${p.note ? ` (${p.note})` : ''}`).join('\n')
      : '  No payments recorded yet';
    const lines = [
      `*Bill Reminder — ${shopName}*`,
      `Date: ${today}`,
      ``,
      `Dear *${customer.name}*,`,
      ``,
      `*Total Pending Balance: ${fmtPKR(totalDueAll)}*`,
      ``,
      `━━ This Bill ━━`,
      `Bill:         ${bill.title}`,
      `Bill Amount:  ${fmtPKR(bill.total_amount)}`,
      `Amount Paid:  ${fmtPKR(paid)}`,
      `*Remaining:   ${fmtPKR(rem)}*`,
      ``,
      `━━ Payments ━━`,
      payLines,
      ``,
      rem > 0 ? `Kindly clear the outstanding balance at your earliest convenience.` : `Thank you — this bill is fully settled.`,
      ``,
      `— ${shopName}`,
    ];
    api.openExternalUrl(`https://wa.me/${num}?text=${encodeURIComponent(lines.join('\n'))}`);
  };

  const handleOverallPdf = async () => {
    const [f, t] = getRepRange();
    const pays   = filterByRange(allPayments, f, t);
    const label  = f === t ? _fmtShort(f + 'T00:00:00') : `${_fmtShort(f + 'T00:00:00')} – ${_fmtShort(t + 'T00:00:00')}`;
    const res    = await api.saveCustomerKhataPdf?.(buildOverallHtml(label, pays), customer.name);
    if (res && !res.success) addNotification('PDF Error', res.error || 'Failed to save PDF', 'error');
  };

  const handleOverallWa = () => {
    const [f, t]    = getRepRange();
    const paysInPer = filterByRange(allPayments, f, t);
    const totalPaid = bills.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
    const totalDue  = bills.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
    const paidInPer = paysInPer.reduce((s, p) => s + Number(p.amount), 0);
    const raw  = (customer.phone || '').replace(/\D/g, '');
    const num  = raw.startsWith('0') ? '92' + raw.slice(1) : raw.startsWith('92') ? raw : '92' + raw;
    const today = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    const label = f === t ? _fmtShort(f + 'T00:00:00') : `${_fmtShort(f + 'T00:00:00')} – ${_fmtShort(t + 'T00:00:00')}`;
    const billLines = activeBills.map(k =>
      `*${k.title}*\n  Bill: ${fmtPKR(k.total_amount)} | Paid: ${fmtPKR(Number(k.amount_paid || 0))}\n  *Remaining: ${fmtPKR(Math.max(0, Number(k.balance_due || 0)))}*`
    ).join('\n\n');
    const pmtSection = paysInPer.length > 0
      ? [`━━ Payments (${label}) ━━`, ...paysInPer.map(p => `  • ${_fmtShort(p.date_created)} — ${fmtPKR(p.amount)}${p.note ? ` (${p.note})` : ''} [${p.bill_title}]`), `  *Total paid: ${fmtPKR(paidInPer)}*`]
      : [`━━ Payments ━━`, `  No payments in this period`];
    const lines = [
      `*Custom Bills Statement — ${shopName}*`,
      `Date: ${today}`,
      ``,
      `Dear *${customer.name}*,`,
      ``,
      `*Total Pending Balance: ${fmtPKR(totalDue)}*`,
      ...(totalPaid > 0 ? [`  (All-time paid: ${fmtPKR(totalPaid)})`] : []),
      ``,
      `━━ Active Bills ━━`,
      activeBills.length > 0 ? billLines : `  No pending bills`,
      ``,
      ...pmtSection,
      ``,
      totalDue > 0 ? `Please settle *${fmtPKR(totalDue)}* at your earliest convenience.` : `Your custom bills are fully settled. Thank you!`,
      ``,
      `— ${shopName}`,
    ];
    api.openExternalUrl(`https://wa.me/${num}?text=${encodeURIComponent(lines.join('\n'))}`);
  };

  const handleGlobalPay = async () => {
    const n = Number(globalAmt);
    if (!n || n <= 0) { addNotification('Invalid', 'Enter a valid amount', 'error'); return; }
    setGlobalPaying(true);
    setGlobalResult(null);
    try {
      const res = await api.globalPayCustomerKhata({ amount: n, note: globalNote.trim() || undefined, customer_id: customer.id });
      if (!res?.success) throw new Error(res?.error || 'Payment failed');
      setGlobalResult(res.data);
      setGlobalAmt(''); setGlobalNote('');
      addNotification('Global Payment Applied', `${fmtPKR(n)} distributed across ${res.data.bills_paid} bill(s)`, 'success');
      await Promise.all([loadBills(), loadAllPayments()]);
      onRefresh();
    } catch (e) {
      addNotification('Error', e.message || 'Failed', 'error');
    } finally { setGlobalPaying(false); }
  };

  const handleKhataSmartPay = async (amount, note) => {
    const res = await api.smartPayKhata({ customer_id: customer.id, amount, note: note || 'Smart Pay' });
    if (res.success) {
      addNotification('Payment Recorded', `PKR ${Math.round(amount).toLocaleString()} applied.`, 'success');
      await Promise.all([loadBills(), loadAllPayments()]);
      onRefresh();
    } else {
      addNotification('Error', res.error || 'Payment failed', 'error');
    }
  };

  const activeBills  = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) > 0.1);
  const settledBills = bills.filter(k => Math.max(0, Number(k.balance_due || 0)) <= 0.1);
  const totalBilled  = activeBills.reduce((s, k) => s + Number(k.total_amount), 0);
  const totalPaid    = activeBills.reduce((s, k) => s + Number(k.amount_paid || 0), 0);
  const totalDue     = activeBills.reduce((s, k) => s + Math.max(0, Number(k.balance_due || 0)), 0);
  const partialCount = activeBills.filter(k => Number(k.amount_paid || 0) > 0).length;
  const unpaidCount  = activeBills.filter(k => Number(k.amount_paid || 0) <= 0).length;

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

  return <>{createPortal(
    <div className="fixed inset-0 z-[99990] flex" onClick={onClose}>
      <div className="flex-1 bg-black/30 backdrop-blur-sm" />
      <div
        className="w-[min(680px,100vw)] h-full bg-background border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-250"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b bg-card shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/15"><Wallet size={18} className="text-amber-600" /></div>
            <div>
              <h2 className="font-bold text-sm leading-none">Custom Bills</h2>
              <p className="text-xs text-muted-foreground mt-0.5">{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { loadBills(); loadAllPayments(); }} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"><RefreshCw size={15} /></button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"><X size={18} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* KPI Board */}
          {!loading && activeBills.length > 0 && (
            <div className="p-4 border-b space-y-3">
              <div className="bg-red-600 rounded-xl px-4 py-5 text-center shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest text-red-100 mb-2">⚠ Total Outstanding — Amount to Collect</p>
                <p className="text-4xl font-black text-white tabular-nums leading-none">{fmtPKR(totalDue)}</p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-card border border-border rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Total Billed</p>
                  <p className="text-base font-black text-foreground tabular-nums leading-tight">{fmtPKR(totalBilled)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{activeBills.length} active bill{activeBills.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-card border border-border rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Total Collected</p>
                  <p className="text-base font-black text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight">{fmtPKR(totalPaid)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{partialCount} partially paid</p>
                </div>
                <div className="bg-card border border-border rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Pending Bills</p>
                  <p className="text-base font-black text-amber-600 dark:text-amber-400 tabular-nums leading-tight">{partialCount + unpaidCount}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{partialCount} partial · {unpaidCount} unpaid</p>
                </div>
              </div>
            </div>
          )}

          {/* Smart Payment Button */}
          {!loading && activeBills.length >= 1 && totalDue > 0 && (
            <div className="px-4 py-3 border-b">
              <Button
                className="w-full gap-2 h-9 bg-emerald-600 hover:bg-emerald-700"
                onClick={() => setShowKhataSmartPay(true)}
              >
                <CreditCard size={14} />
                Record Payment
                <span className="ml-auto text-[10px] font-bold bg-white/20 px-1.5 py-0.5 rounded-md">{fmtPKR(totalDue)}</span>
              </Button>
              <SmartPayDialog
                open={showKhataSmartPay}
                onClose={() => setShowKhataSmartPay(false)}
                title={`Record Payment — ${customer.name}`}
                totalBalance={totalDue}
                outstanding={activeBills
                  .map(b => ({ id: b.id, label: b.title, remaining: Math.max(0, Number(b.balance_due || 0)) }))
                  .sort((a, b) => a.remaining - b.remaining)}
                onSubmit={handleKhataSmartPay}
              />
            </div>
          )}

          {/* Payment Activity */}
          {bills.length > 0 && (
            <div className="px-4 py-3 border-b">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-2">Payment Activity</p>
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {(['today', 'week', 'month', 'custom']).map(f => (
                  <button key={f} onClick={() => { setActFilter(f); setActGroupVisible(15); }}
                    className={cn('px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors',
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
              <div className="flex items-center gap-3 bg-emerald-600 rounded-lg px-4 py-2.5 mb-2">
                <CheckCircle2 size={16} className="text-white shrink-0" />
                <div className="flex-1">
                  <span className="text-lg font-black text-white tabular-nums">{fmtPKR(actTotal)}</span>
                  <span className="text-xs text-emerald-100 ml-2">collected · {actPays.length} payment{actPays.length !== 1 ? 's' : ''}</span>
                </div>
              </div>
              {Object.keys(actPayGrouped).length > 0 && (() => {
                const groupEntries = Object.entries(actPayGrouped);
                return (
                  <div className="space-y-1">
                    {groupEntries.slice(0, actGroupVisible).map(([khataId, info]) => (
                      <div key={khataId} className="flex items-center justify-between px-3 py-1.5 rounded-md bg-muted/40">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <CheckCircle2 size={11} className={info.cleared ? 'text-emerald-500 shrink-0' : 'text-amber-500 shrink-0'} />
                          <span className="text-[11px] font-medium text-foreground truncate">{info.title}</span>
                          {info.cleared && <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full font-semibold shrink-0">Cleared</span>}
                        </div>
                        <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0 ml-2">{fmtPKR(info.total)}</span>
                      </div>
                    ))}
                    {groupEntries.length > actGroupVisible && (
                      <button onClick={() => setActGroupVisible(v => v + 15)} className="w-full mt-1 py-1.5 rounded-md text-[10px] font-bold text-muted-foreground hover:bg-muted/60 transition-colors">
                        Load More ({groupEntries.length - actGroupVisible} remaining)
                      </button>
                    )}
                  </div>
                );
              })()}
              {actPays.length === 0 && <p className="text-[11px] text-muted-foreground/50 text-center py-1">No payments in this period</p>}
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b bg-muted/5">
            <button
              onClick={() => { setNewTitle(''); setNewAmount(''); setNewNotes(''); setShowNewForm(true); }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white transition-colors"
            ><Plus size={13} /> New Bill</button>
            {activeBills.length > 0 && (
              <div className="ml-auto flex items-center gap-1.5 flex-wrap justify-end">
                <div className="flex rounded-md overflow-hidden border border-border">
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
                {customer.phone && (
                  <button onClick={handleOverallWa}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/10 hover:bg-green-500/20 text-green-700 dark:text-green-400 text-[11px] font-bold border border-green-500/20 transition-colors"
                  ><MessageCircle size={12} /> WhatsApp</button>
                )}
              </div>
            )}
          </div>

          {/* Tab switcher */}
          {!loading && bills.length > 0 && (
            <div className="flex items-center gap-1 px-4 pt-3 pb-3 border-b">
              <button onClick={() => setBillsTab('active')}
                className={cn('px-3 py-1.5 rounded-md text-[11px] font-bold transition-colors', billsTab === 'active' ? 'bg-amber-500 text-white' : 'text-muted-foreground hover:bg-muted')}
              >Active ({activeBills.length})</button>
              <button onClick={() => setBillsTab('history')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-bold transition-colors', billsTab === 'history' ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:bg-muted')}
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
                <div className="py-16 text-center"><History size={36} className="mx-auto opacity-10 mb-3" /><p className="text-sm text-muted-foreground">No settled bills yet</p></div>
              ) : <>
                {settledBills.slice(0, settledVisible).map((bill) => (
                  <div key={bill.id} className="rounded-xl border border-emerald-500/25 overflow-hidden shadow-sm">
                    <div className="h-1 bg-emerald-500" />
                    <div className="p-3 bg-card">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400">✓ Settled</span>
                            <span className="text-[10px] text-muted-foreground/60">{_fmtShort(bill.date_created)}</span>
                          </div>
                          <p className="text-sm font-bold">{bill.title}</p>
                          {bill.notes && <p className="text-[11px] text-muted-foreground/60 italic mt-0.5">{bill.notes}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-muted-foreground/60 mb-0.5">Total</p>
                          <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">{fmtPKR(bill.total_amount)}</p>
                          <p className="text-[10px] text-emerald-600/70">Fully paid</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => handleBillPdf(bill)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-bold border border-blue-500/20 hover:bg-blue-500/20 transition-colors"><FileText size={11} /> PDF</button>
                        {customer.phone && <button onClick={() => handleBillWa(bill)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-500/10 text-green-600 dark:text-green-400 text-[11px] font-bold border border-green-500/20 hover:bg-green-500/20 transition-colors"><MessageCircle size={11} /> WA</button>}
                        <button onClick={() => editingBillId === bill.id ? setEditingBillId(null) : openEditBill(bill)}
                          className={cn('flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors', editingBillId === bill.id ? 'bg-muted border-border text-muted-foreground' : 'bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-400 border-violet-500/20')}
                        ><Pencil size={11} /> {editingBillId === bill.id ? 'Cancel' : 'Edit'}</button>
                        <button onClick={() => handleDeleteBill(bill.id)} disabled={deletingBillId === bill.id}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-[11px] font-bold border border-rose-500/20 transition-colors disabled:opacity-50"
                        >{deletingBillId === bill.id ? <RefreshCw size={11} className="animate-spin" /> : <Trash2 size={11} />} Delete</button>
                      </div>
                      {editingBillId === bill.id && (
                        <div className="mt-2 p-3 rounded-xl bg-violet-500/5 border border-violet-500/20 animate-in slide-in-from-top duration-150">
                          <p className="text-[10px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-400 mb-2">Edit Bill</p>
                          <div className="space-y-2">
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground block mb-1">Bill Title <span className="text-destructive">*</span></label>
                              <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} disabled={editSaving} className="h-8 text-sm" placeholder="e.g. Advance for goods" autoFocus />
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground block mb-1">Total Amount (PKR) <span className="text-destructive">*</span></label>
                              <Input type="number" min="1" value={editAmount} onChange={e => setEditAmount(e.target.value)} disabled={editSaving} className="h-8 text-sm font-mono" />
                              <p className="text-[10px] text-muted-foreground/70 mt-0.5">Fully paid: {fmtPKR(bill.amount_paid)} — amount cannot be less than this</p>
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground block mb-1">Notes (optional)</label>
                              <Input value={editNotes} onChange={e => setEditNotes(e.target.value)} disabled={editSaving} className="h-8 text-sm" placeholder="Optional notes" />
                            </div>
                            <div className="flex gap-2">
                              <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={() => setEditingBillId(null)} disabled={editSaving}>Cancel</Button>
                              <Button size="sm" onClick={() => handleUpdateBill(bill)} disabled={editSaving || !editTitle.trim() || !editAmount}
                                className="flex-1 h-8 text-xs bg-violet-600 hover:bg-violet-700 gap-1">
                                {editSaving ? <RefreshCw size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Save Changes
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {settledBills.length > settledVisible && (
                  <button onClick={() => setSettledVisible(v => v + 15)} className="w-full py-2.5 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">Load More ({settledBills.length - settledVisible} remaining)</button>
                )}
              </>
            ) : activeBills.length === 0 ? (
              <div className="py-20 text-center">
                <Wallet size={40} className="mx-auto opacity-10 mb-3" />
                <p className="text-sm font-semibold text-muted-foreground">{bills.length > 0 ? 'All bills settled!' : 'No custom bills yet'}</p>
                <p className="text-xs text-muted-foreground/60 mt-1.5">{bills.length > 0 ? `${bills.length} bill${bills.length !== 1 ? 's' : ''} fully settled` : `Click "New Bill" to create the first bill for ${customer.name}`}</p>
              </div>
            ) : <>
              {activeBills.slice(0, activeVisible).map((bill) => {
                const bal       = Math.max(0, Number(bill.balance_due || 0));
                const isSettled = bal <= 0.1;
                const isExp     = expandedId === bill.id;
                const paidPct   = Math.min(100, (Number(bill.amount_paid || 0) / Number(bill.total_amount || 1)) * 100);
                return (
                  <div key={bill.id} className={cn('rounded-2xl border overflow-hidden shadow-sm', isSettled ? 'border-emerald-500/30' : 'border-amber-500/25')}>
                    <div className={cn('h-1.5', isSettled ? 'bg-emerald-500' : 'bg-amber-500')} />
                    <div className="p-4 bg-card">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <span className={cn('text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full', isSettled ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/20 text-amber-700 dark:text-amber-400')}>
                              {isSettled ? '✓ Settled' : '● Pending'}
                            </span>
                            <span className="text-[10px] text-muted-foreground/60">{_fmtShort(bill.date_created)}</span>
                          </div>
                          <h3 className="text-sm font-bold leading-snug">{bill.title}</h3>
                          {bill.notes && <p className="text-[11px] text-muted-foreground/70 mt-0.5 italic">{bill.notes}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] font-bold uppercase text-muted-foreground/60 mb-0.5">Total</p>
                          <p className="text-lg font-bold">{fmtPKR(bill.total_amount)}</p>
                        </div>
                      </div>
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
                    </div>
                    <div className="px-4 pb-3 bg-card border-t border-border/30 pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 mb-2">Actions</p>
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
                        <button onClick={() => handleBillPdf(bill)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-400 text-[11px] font-bold border border-blue-500/20 transition-colors"
                        ><FileText size={12} /> Generate PDF</button>
                        {customer.phone && (
                          <button onClick={() => handleBillWa(bill)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/10 hover:bg-green-500/20 text-green-700 dark:text-green-400 text-[11px] font-bold border border-green-500/20 transition-colors"
                          ><MessageCircle size={12} /> Send via WhatsApp</button>
                        )}
                        <button onClick={() => toggleExpand(bill.id)}
                          className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors', isExp ? 'bg-muted border-border' : 'bg-muted/40 hover:bg-muted border-border/50 text-muted-foreground')}
                        ><ChevronDown size={12} className={cn('transition-transform', isExp && 'rotate-180')} /> {isExp ? 'Hide Payments' : 'View Payments'}</button>
                        <button onClick={() => editingBillId === bill.id ? setEditingBillId(null) : openEditBill(bill)}
                          className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors', editingBillId === bill.id ? 'bg-muted border-border text-muted-foreground' : 'bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-400 border-violet-500/20')}
                        ><Pencil size={12} /> {editingBillId === bill.id ? 'Cancel Edit' : 'Edit'}</button>
                        <button onClick={() => handleDeleteBill(bill.id)} disabled={deletingBillId === bill.id}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-[11px] font-bold border border-rose-500/20 transition-colors disabled:opacity-50"
                        >{deletingBillId === bill.id ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />} Delete Bill</button>
                      </div>
                    </div>
                    {editingBillId === bill.id && (
                      <div className="mx-4 mb-3 p-3.5 rounded-xl bg-violet-500/5 border border-violet-500/20 animate-in slide-in-from-top duration-150">
                        <p className="text-[10px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-400 mb-2.5">Edit Bill</p>
                        <div className="space-y-2">
                          <div>
                            <label className="text-[10px] font-bold text-muted-foreground block mb-1">Bill Title <span className="text-destructive">*</span></label>
                            <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} disabled={editSaving} className="h-8 text-sm" placeholder="e.g. Advance for goods" autoFocus />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-muted-foreground block mb-1">Total Amount (PKR) <span className="text-destructive">*</span></label>
                            <Input type="number" min="1" value={editAmount} onChange={e => setEditAmount(e.target.value)} disabled={editSaving} className="h-8 text-sm font-mono" />
                            {Number(bill.amount_paid || 0) > 0 && (
                              <p className="text-[10px] text-muted-foreground/70 mt-0.5">Already paid: {fmtPKR(bill.amount_paid)} — amount cannot be less than this</p>
                            )}
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-muted-foreground block mb-1">Notes (optional)</label>
                            <Input value={editNotes} onChange={e => setEditNotes(e.target.value)} disabled={editSaving} className="h-8 text-sm" placeholder="Optional notes" />
                          </div>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={() => setEditingBillId(null)} disabled={editSaving}>Cancel</Button>
                            <Button size="sm" onClick={() => handleUpdateBill(bill)} disabled={editSaving || !editTitle.trim() || !editAmount}
                              className="flex-1 h-8 text-xs bg-violet-600 hover:bg-violet-700 gap-1">
                              {editSaving ? <RefreshCw size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Save Changes
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                    {payFormBillId === bill.id && (
                      <div className="mx-4 mb-3 p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 animate-in slide-in-from-top duration-150">
                        <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2.5">Record Payment</p>
                        <div className="space-y-2">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] font-bold text-muted-foreground">Payment Amount (PKR) <span className="text-destructive">*</span></label>
                              <button type="button" onClick={() => setPayAmt(String(bal))} disabled={payingSaving || bal <= 0} className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-40">Pay Full ({fmtPKR(bal)})</button>
                            </div>
                            <Input type="text" placeholder={`Max: ${fmtPKR(bal)}`} value={payAmt}
                              onChange={e => setPayAmt(e.target.value.replace(/[^0-9.]/g, ''))}
                              disabled={payingSaving}
                              className={cn('h-8 text-sm font-mono', parseFloat(payAmt) > bal && 'border-destructive focus-visible:ring-destructive/30')}
                              autoFocus
                            />
                            {parseFloat(payAmt) > bal && <p className="text-[10px] text-destructive font-semibold mt-1">Exceeds remaining balance of {fmtPKR(bal)}</p>}
                          </div>
                          {payAccounts.length > 0 && (
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground block mb-1">Account</label>
                              <select
                                value={payAcctId ?? ''}
                                onChange={e => setPayAcctId(Number(e.target.value) || null)}
                                disabled={payingSaving}
                                className="w-full h-8 rounded-md border border-input bg-background px-2 text-sm font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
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
                            <Button size="sm" onClick={() => handleAddPayment(bill)} disabled={payingSaving || !payAmt || parseFloat(payAmt) > bal}
                              className="flex-1 h-8 text-xs bg-emerald-600 hover:bg-emerald-700 gap-1">
                              {payingSaving ? <RefreshCw size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Save Payment
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                    {isExp && (
                      <div className="border-t border-border/40 bg-muted/5 px-4 py-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 mb-2.5">Payment History</p>
                        {Number(bill.credit_applied) > 0.5 && (
                          <p className="mb-2.5 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                            <span className="font-semibold text-foreground">{fmtPKR(Number(bill.credit_applied))}</span> counted from payments made by this customer without picking a bill (oldest custom bills first).
                          </p>
                        )}
                        {paymentsLoading[bill.id] ? (
                          <div className="flex items-center gap-2 py-4 text-muted-foreground text-xs"><RefreshCw size={12} className="animate-spin" /> Loading payments...</div>
                        ) : (paymentsMap[bill.id] || []).length === 0 ? (
                          <p className="text-xs text-muted-foreground/50 py-3 text-center italic">No payments recorded yet.</p>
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
                                <span className="text-[10px] text-muted-foreground/60 shrink-0">{_fmtShort(pay.date_created)}</span>
                                <button onClick={() => handleDeletePayment(pay.id, bill.id)} disabled={deletingPayId === pay.id}
                                  className="flex items-center gap-1 px-2 py-1 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-[10px] font-bold transition-colors disabled:opacity-50 shrink-0">
                                  {deletingPayId === pay.id ? <RefreshCw size={10} className="animate-spin" /> : <Trash2 size={10} />} Delete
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
                  className="w-full py-2.5 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
                  Load More ({activeBills.length - activeVisible} remaining)
                </button>
              )}
            </>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )}

  {/* New Bill modal */}
  {showNewForm && createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4" onClick={() => !saving && setShowNewForm(false)}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative w-full max-w-lg bg-card rounded-2xl shadow-2xl border border-border/60 animate-in zoom-in-95 duration-200 overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-6 py-4 border-b border-border/60 bg-amber-500/5">
          <div className="p-2 rounded-xl bg-amber-500/15"><Receipt size={18} className="text-amber-600 dark:text-amber-400" /></div>
          <div><h2 className="text-base font-bold leading-tight">New Custom Bill</h2><p className="text-xs text-muted-foreground">{customer.name}</p></div>
          <button onClick={() => !saving && setShowNewForm(false)} className="ml-auto p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">Description / Title <span className="text-destructive">*</span></label>
            <Input placeholder="e.g. Credit sale, Advance, Security deposit..." value={newTitle} onChange={e => setNewTitle(e.target.value)} disabled={saving} className="h-10 text-sm" autoFocus />
          </div>
          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">Bill Amount (PKR) <span className="text-destructive">*</span></label>
            <Input type="text" placeholder="0" value={newAmount} onChange={e => setNewAmount(e.target.value.replace(/[^0-9.]/g, ''))} disabled={saving} className="h-10 text-sm font-mono" onKeyDown={e => e.key === 'Enter' && handleCreate()} />
          </div>
          <div>
            <label className="text-xs font-semibold text-foreground block mb-1.5">Notes <span className="text-muted-foreground font-normal">(optional)</span></label>
            <Input placeholder="Any extra details..." value={newNotes} onChange={e => setNewNotes(e.target.value)} disabled={saving} className="h-10 text-sm" />
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1 h-11" onClick={() => setShowNewForm(false)} disabled={saving}>Cancel</Button>
            <Button className="flex-1 h-11 bg-amber-500 hover:bg-amber-600 text-white gap-2" onClick={handleCreate} disabled={saving || !newTitle.trim() || !newAmount}>
              {saving ? <RefreshCw size={15} className="animate-spin" /> : <Receipt size={15} />} {saving ? 'Creating…' : 'Create Bill'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )}</>;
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
      setAmount(String(Math.round(totalBalance))); setNote(''); setShowAllPreview(false);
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
          <DialogTitle className="flex items-center gap-2">
            <span className="text-base">{title}</span>
          </DialogTitle>
          <DialogDescription>Recorded as a single payment — reduces total customer balance immediately</DialogDescription>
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
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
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
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Balance after payment</span>
              <span className="text-sm font-black text-emerald-600">
                PKR {Math.max(0, Math.round(totalBalance - previewAmt)).toLocaleString()}
              </span>
            </div>
          )}
        </div>
        {overBy > 0.5 && (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[12px] leading-relaxed text-amber-800 dark:text-amber-300">
            <span className="font-semibold">PKR {Math.round(overBy).toLocaleString()} more than the customer owes</span> (PKR {Math.round(Math.max(0, totalBalance)).toLocaleString()}).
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

// ─── Route Book Khata Print Helpers ──────────────────────────────────────────
function buildKhataSlipBody(customer, locationName, shopName, printDate) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const pkr = (n) => Math.round(n).toLocaleString('en-PK');

  const salesOutstanding = (customer.bills || []).reduce((sum, b) => sum + Math.max(0, b.balance_due || 0), 0);
  const customOutstanding = Number(customer.custom_outstanding) || 0;
  const totalOutstanding = salesOutstanding + customOutstanding;
  const hasCustomBills = (customer.custom_bills || []).length > 0 && customOutstanding > 0.01;

  const billRows = (customer.bills || []).map((b) => {
    const date = b.date_created ? b.date_created.slice(0, 10) : '—';
    const bal = b.balance_due || 0;
    return `<tr class="ir">
      <td class="c">${esc(date)}</td>
      <td>${esc(formatInvoiceId(b.id, b.date_created))}</td>
      <td class="r">PKR ${pkr(b.total || 0)}</td>
      <td class="r">PKR ${pkr(b.amount_paid || 0)}</td>
      <td class="r am" style="color:#dc2626">PKR ${pkr(bal)}</td>
    </tr>`;
  }).join('');

  const customBillRows = (customer.custom_bills || []).map((k) => {
    const date = k.date_created ? k.date_created.slice(0, 10) : '—';
    const bal = Math.max(0, k.balance_due || 0);
    return `<tr class="ir">
      <td class="c">${esc(date)}</td>
      <td>${esc(k.title || 'Bill')}</td>
      <td class="r">PKR ${pkr(k.total_amount || 0)}</td>
      <td class="r">PKR ${pkr(k.amount_paid || 0)}</td>
      <td class="r am" style="color:#7c3aed">PKR ${pkr(bal)}</td>
    </tr>`;
  }).join('');

  return `<div style="width:210mm;height:148mm;padding:5mm 8mm 4mm;box-sizing:border-box;display:flex;flex-direction:column;font-family:Arial,Helvetica,sans-serif;font-size:7pt;color:#1a1a1a;background:#fff;overflow:hidden">
<style scoped>
  .ki *{box-sizing:border-box}
  .ki table{width:100%;border-collapse:collapse}
  .ki thead tr{background:#1a56db;color:#fff}
  .ki .ck thead tr{background:#7c3aed}
  .ki thead th{padding:2.5px 4px;font-size:6pt;font-weight:700;text-transform:uppercase;border:1px solid #aaa}
  .ki .ir td{border:1px solid #ccc;padding:2px 4px;font-size:6.5pt;vertical-align:top}
  .ki .ir:nth-child(even){background:#fafafa}
  .ki .ck .ir:nth-child(even){background:#faf5ff}
  .ki .c{text-align:center}.ki .r{text-align:right}.ki .am{font-weight:700}
</style>
<div class="ki" style="display:flex;flex-direction:column;height:100%">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:4px;border-bottom:2px solid #1a56db;margin-bottom:4px">
    <div>
      <div style="font-size:12pt;font-weight:900;color:#1a56db;line-height:1.1">${esc(shopName)}</div>
      <div style="font-size:5.5pt;color:#555;margin-top:1px">Route: ${esc(locationName)}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:10pt;font-weight:900;letter-spacing:1px">KHATA LEDGER</div>
      <div style="font-size:6pt;color:#555;margin-top:1px">Printed: ${esc(printDate)}</div>
    </div>
  </div>
  <div style="display:flex;justify-content:space-between;margin-bottom:4px;padding:3px 6px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:2px">
    <div>
      <div style="font-size:5pt;font-weight:700;color:#999;text-transform:uppercase">Customer</div>
      <div style="font-size:7.5pt;font-weight:800">${esc(customer.name)}</div>
      ${customer.phone ? `<div style="font-size:6pt;color:#555">${esc(customer.phone)}</div>` : ''}
    </div>
    ${totalOutstanding > 0.01 ? `<div style="text-align:right;padding:2px 6px;background:#fef2f2;border:1px solid #fecaca;border-radius:2px">
      <div style="font-size:5pt;font-weight:700;color:#999;text-transform:uppercase">Total Outstanding</div>
      <div style="font-size:9pt;font-weight:900;color:#dc2626">PKR ${pkr(totalOutstanding)}</div>
    </div>` : `<div style="text-align:right;padding:2px 6px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:2px">
      <div style="font-size:7pt;font-weight:800;color:#16a34a">All Settled ✓</div>
    </div>`}
  </div>
  ${(customer.bills || []).length > 0 ? `
  <div style="font-size:5.5pt;font-weight:700;color:#1a56db;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">Outstanding Sales (Qaraz)</div>
  <div style="overflow:hidden${hasCustomBills ? ';margin-bottom:4px' : ';flex:1'}">
  <table>
    <thead><tr><th style="width:52px">Date</th><th style="text-align:left">Invoice #</th><th style="width:72px">Total</th><th style="width:60px">Paid</th><th style="width:70px">Remaining</th></tr></thead>
    <tbody>${billRows}</tbody>
  </table>
  </div>` : '<div style="font-size:6.5pt;color:#888;padding:2px 0;font-style:italic">No outstanding sales.</div>'}
  ${hasCustomBills ? `
  <div style="font-size:5.5pt;font-weight:700;color:#7c3aed;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">Custom Bills (Khata)</div>
  <div class="ck" style="overflow:hidden;flex:1">
  <table>
    <thead><tr><th style="width:52px">Date</th><th style="text-align:left">Bill Title</th><th style="width:72px">Total</th><th style="width:60px">Paid</th><th style="width:70px">Remaining</th></tr></thead>
    <tbody>${customBillRows}</tbody>
  </table>
  </div>` : ''}
  <div style="margin-top:auto;padding-top:3px;border-top:1.5px solid #1a56db;display:flex;justify-content:space-between;align-items:center">
    <div style="font-size:6pt;color:#888">Receiver signature: _________________________</div>
    <div style="font-size:7.5pt;font-weight:900;color:${totalOutstanding > 0.01 ? '#dc2626' : '#16a34a'}">
      ${totalOutstanding > 0.01 ? 'TOTAL DUE: PKR ' + pkr(totalOutstanding) : 'SETTLED ✓'}
    </div>
  </div>
</div>
</div>`;
}

function buildLocationKhataHtml(customers, locationName, shopName) {
  const printDate = new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
  const slips = customers.map(c => buildKhataSlipBody(c, locationName, shopName, printDate));

  const pages = [];
  for (let i = 0; i < slips.length; i += 2) {
    const top = slips[i];
    const bot = slips[i + 1] ?? '';
    pages.push(`<div class="merged-wrap">${top}${bot ? '<div class="cut"></div>' + bot : ''}</div>`);
  }

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>Route Khata — ${locationName}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  @page{size:A4 portrait;margin:0}
  html,body{background:#fff;width:210mm}
  @media screen{html,body{background:#e0e0e0;display:flex;flex-direction:column;align-items:center;padding:20px 0}}
  .merged-wrap{width:210mm;background:#fff;page-break-after:always}
  .merged-wrap:last-child{page-break-after:auto}
  .cut{border-top:1.5px dashed #aaa;margin:0 8mm;position:relative}
  .cut::before{content:'✂';position:absolute;left:-5mm;top:-7px;font-size:9px;color:#aaa}
  @media print{html,body{width:210mm;display:block;background:#fff;padding:0}}
</style>
</head>
<body>${pages.join('\n')}</body></html>`;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [current, setCurrent] = useState({ name: '', phone: '', email: '', address: '' });
  const [isEditing, setIsEditing] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importPhase, setImportPhase] = useState('upload');
  const [importRawHeaders, setImportRawHeaders] = useState([]);
  const [importRawRows, setImportRawRows] = useState([]);
  const [importColumnMap, setImportColumnMap] = useState({});
  const [importRows, setImportRows] = useState([]);
  const [importProgress, setImportProgress] = useState(null);
  const [isImporting, setIsImporting] = useState(false);
  const importFileRef = useRef(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [detailCustomerId, setDetailCustomerId] = useState(null);

  // Details view state
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerDetails, setCustomerDetails] = useState(null);
  const [panelKhataBalance, setPanelKhataBalance] = useState(0);
  const [panelKhataEntries, setPanelKhataEntries] = useState([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [showSmartPay, setShowSmartPay] = useState(false);

  // History pagination
  const [historyVisible, setHistoryVisible] = useState(HISTORY_PAGE);

  // Sale detail modal
  const [selectedSale, setSelectedSale] = useState(null);
  const [saleItems, setSaleItems] = useState([]);
  const [saleItemsLoading, setSaleItemsLoading] = useState(false);
  const [inlinePayments, setInlinePayments] = useState({});

  // Sale Return state
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnReason, setReturnReason] = useState('');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  // History filters
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyDateFilter, setHistoryDateFilter] = useState('this_month');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all');
  const [historyTypeFilter, setHistoryTypeFilter] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState({});
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  // Summary date filter
  const [summaryDateFilter, setSummaryDateFilter] = useState('weekly');
  const [summaryMonths, setSummaryMonths] = useState('1');
  const [summaryFrom, setSummaryFrom] = useState('');
  const [summaryTo, setSummaryTo] = useState('');

  // Custom Bills panel
  const [showCustomBillsPanel, setShowCustomBillsPanel] = useState(false);

  // WhatsApp popup
  const [showWaPopup, setShowWaPopup] = useState(false);
  const [waPopupMsg, setWaPopupMsg] = useState('');
  const [waSending, setWaSending] = useState(null);
  const [panelPaymentPopup, setPanelPaymentPopup] = useState(null);

  // Route Book state
  const [showRouteBook, setShowRouteBook]         = useState(false);
  // Payment reminders: 'all' = every customer, a customer = just theirs.
  const [remindersFor, setRemindersFor] = useState(null);
  const [openReminderCount, setOpenReminderCount] = useState(0);
  const [customerReminderCount, setCustomerReminderCount] = useState(0);
  const refreshReminderCounts = useCallback(async (customerId) => {
    try {
      const all = await api.getReminders?.({});
      if (all?.success) setOpenReminderCount((all.data.open || []).length);
      if (customerId) {
        const one = await api.getReminders?.({ customer_id: customerId });
        if (one?.success) setCustomerReminderCount((one.data.open || []).length);
      }
    } catch { /* badge is decorative */ }
  }, []);
  useEffect(() => { setCustomerReminderCount(0); refreshReminderCounts(selectedCustomer?.id); }, [selectedCustomer?.id, refreshReminderCounts]);
  const [locations, setLocations]                 = useState([]);
  const [locLoading, setLocLoading]               = useState(false);
  const [editingLoc, setEditingLoc]               = useState(null);  // null = create new
  const [locForm, setLocForm]                     = useState({ name: '', visit_days: '', notes: '' });
  const [locFormOpen, setLocFormOpen]             = useState(false);
  const [managingLoc, setManagingLoc]             = useState(null);  // location whose members we're editing
  const [previewLoc, setPreviewLoc]               = useState(null);  // location being printed/previewed
  const [previewData, setPreviewData]             = useState([]);
  const [previewLoading, setPreviewLoading]       = useState(false);
  const [selectedPreviewCusts, setSelectedPreviewCusts] = useState(new Set());
  const [previewError, setPreviewError]           = useState(null);
  const [previewPrinting, setPreviewPrinting]     = useState(false);
  const [memberSearch, setMemberSearch]           = useState('');
  const [memberSearchResults, setMemberSearchResults] = useState([]);
  const [memberSearchLoading, setMemberSearchLoading] = useState(false);
  const memberSearchTimer = useRef(null);

  const loadLocations = async () => {
    setLocLoading(true);
    try {
      const r = await api.getCustomerLocations();
      if (r?.success) setLocations(r.data || []);
    } finally { setLocLoading(false); }
  };

  // Refresh route book and customer list when a background cloud pull brings in new records
  useEffect(() => {
    const handler = () => {
      if (showRouteBook) loadLocations();
      // Also reload top-level customer list so new/updated customers appear
      void loadCustomers(undefined, 1, false);
    };
    window.addEventListener('cloud-data-updated', handler);
    return () => window.removeEventListener('cloud-data-updated', handler);
  }, [showRouteBook]);

  // Delete customer dialog
  const [deleteDialog, setDeleteDialog] = useState({ open: false, customerId: null, customerName: '', loading: false, deleting: false, summary: null });

  // H-11 FIX: Replace window.prompt() with a controlled inline modal.
  // window.prompt() blocks the JS thread, breaks dark mode, and can be suppressed by the OS.
  const [promptModal, setPromptModal] = useState({ open: false, mode: 'payment', remaining: 0, value: '', label: '' });
  const [vpAccounts, setVpAccounts] = useState([]);
  const [vpAcctId, setVpAcctId] = useState(null);
  const [vpNote, setVpNote] = useState('');

  const [shopName, setShopName] = useState('My Store');
  const [customerHasMore, setCustomerHasMore] = useState(false);
  const [customerTotal, setCustomerTotal] = useState(null); // all customers, not just the loaded page
  const [customerPage, setCustomerPage] = useState(1);
  const searchTimerRef = useRef(null);
  const { addNotification } = useNotifications();
  useReloadOn(['customer', 'sale', 'customer_payment', 'sale_return', 'customer_khata', 'customer_khata_payment', 'customer_location', 'customer_location_member', 'payment_reminder'], () => {
    loadCustomers(searchTerm);
    if (selectedCustomer?.id) loadCustomerDetails(selectedCustomer.id);
  });
  // /customers/123 (from the dashboard, a bill or the cash book) opens that customer's window.
  const { id: linkedCustomerId } = useParams();
  useEffect(() => {
    if (linkedCustomerId) api.getCustomerDetails(Number(linkedCustomerId)).then((r) => (r.success ? setDetailCustomerId(Number(linkedCustomerId)) : addNotification('Customer not found', 'They may have been deleted.', 'warning')));
  }, [linkedCustomerId, addNotification]);
  const { confirm, ConfirmDialog } = useConfirm(); // M-8
  const navigate = useNavigate();

  // ─── Data Loading ─────────────────────────────────────────────────────────
  // H-22 FIX: mounted guard prevents setState after component unmounts
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const res = await api.getCustomers({ limit: 50, page: 1 });
        if (!mounted) return;
        if (res.success) {
          setCustomers(res.data?.customers ?? (Array.isArray(res.data) ? res.data : []));
          setCustomerHasMore(res.data?.hasMore ?? false);
          if (typeof res.data?.total === 'number') setCustomerTotal(res.data.total);
          setCustomerPage(1);
        }
        else addNotification('Error', res.error || 'Failed to load customers', 'error');
      } catch (err) { console.error(err); }
      finally { if (mounted) setIsLoading(false); }
    };
    init();
    api.getSettings().then((r) => {
      if (r?.success && r.data) setShopName(r.data.shopName || r.data.businessName || r.data.business_name || r.data.shop_name || 'My Store');
    }).catch(() => {});
    return () => {
      mounted = false;
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (memberSearchTimer.current) clearTimeout(memberSearchTimer.current);
    };
  }, []);

  const loadCustomers = async (search, page = 1, append = false) => {
    try {
      const res = await api.getCustomers({ search: search?.trim() || undefined, limit: 50, page });
      if (res.success) {
        const list = res.data?.customers ?? (Array.isArray(res.data) ? res.data : []);
        if (append) setCustomers(prev => [...prev, ...list]);
        else setCustomers(list);
        setCustomerHasMore(res.data?.hasMore ?? false);
        if (!search?.trim() && typeof res.data?.total === 'number') setCustomerTotal(res.data.total);
        setCustomerPage(page);
      } else addNotification('Error', res.error || 'Failed to load customers', 'error');
    } catch (err) { console.error(err); }
  };

  const loadCustomerDetails = async (id) => {
    try {
      const [res, khataRes] = await Promise.all([
        api.getCustomerDetails(id),
        api.getCustomerKhata(id),
      ]);
      if (res.success) { primeSaleDates(res.data?.sales); setCustomerDetails(res.data); }
      else addNotification('Error', res.error || 'Failed to load details', 'error');
      if (khataRes?.success) {
        const entries = khataRes.data;
        setPanelKhataEntries(entries);
        const total = entries
          // Added to a balance that already subtracts every payment → each bill before the loose-payment
          // credit the bill list shows against it (credit_applied), else that money comes off twice.
          .filter((k) => k.status !== 'closed' && khataGross(k) > 0)
          .reduce((sum, k) => sum + khataGross(k), 0);
        setPanelKhataBalance(total);
      } else {
        setPanelKhataEntries([]);
        setPanelKhataBalance(0);
      }
    } catch (err) { console.error(err); }
  };

  // ─── Handlers ─────────────────────────────────────────────────────────────
  const handleReturnSubmit = async () => {
    const itemsToReturn = saleItems.map(item => ({
      sale_item_id: item.id,
      product_id: item.product_id,
      product_name: item.product_name || item.name,
      quantity: parseFloat(returnQuantities[item.id] || '0') || 0, // 0.5 kg (the desktop's parseInt made it 0)
      price: item.price,
      max_available: Math.max(0, item.quantity - (item.quantity_returned || 0))
    })).filter(i => i.quantity > 0);

    const invalidItems = itemsToReturn.filter(i => i.quantity > i.max_available);
    if (invalidItems.length > 0) {
      addNotification('Validation', `Cannot return more than sold for: ${invalidItems.map(i => i.product_name).join(', ')}`, 'error');
      return;
    }
    if (itemsToReturn.length === 0) {
      addNotification('Validation', 'Please enter at least one quantity to return.', 'warning');
      return;
    }
    const totalReturnAmount = itemsToReturn.reduce((sum, i) => sum + (i.quantity * i.price), 0);
    if (await confirm(`Are you sure you want to return items worth ${fmtPKR(totalReturnAmount)}?`, { title: 'Confirm Return', confirmLabel: 'Return', destructive: false })) { // M-8
      setIsSubmittingReturn(true);
      try {
        const res = await api.createSaleReturn({
          sale_id: selectedSale.id,
          items: itemsToReturn,
          total_returned: totalReturnAmount,
          reason: returnReason || 'Customer Return',
          notes: `Return processed from Customer page`
        });
        if (res.success) {
          addNotification('Success', 'Return processed successfully', 'success');
          setReturnModalOpen(false);
          await loadCustomerDetails(selectedCustomer?.id);
          void loadCustomers(searchTerm);
          if (selectedSale) {
            const freshCust = await api.getCustomerDetails(selectedCustomer?.id);
            if (freshCust.success) {
              const freshSale = freshCust.data.sales.find((s) => s.id === selectedSale.id);
              if (freshSale) setSelectedSale(freshSale);
            }
          }
          const itemsRes = await api.getSaleItems(selectedSale.id);
          if (itemsRes.success) setSaleItems(itemsRes.data);
        } else addNotification('Error', res.error || 'Failed to process return', 'error');
      } catch (err) {
        console.error(err);
        addNotification('Error', 'An unexpected error occurred', 'error');
      } finally { setIsSubmittingReturn(false); }
    }
  };

  const handleCancelSale = async (saleId) => {
    if (await confirm("Are you sure you want to CANCEL this sale? This will mark the bill as void.", { title: 'Cancel Sale', confirmLabel: 'Cancel Sale' })) { // M-8
      const res = await api.cancelSale(saleId);
      if (res.success) {
        addNotification("Success", "Sale cancelled", "success");
        if (selectedCustomer?.id) {
          await loadCustomerDetails(selectedCustomer.id);
          void loadCustomers(searchTerm);
          if (selectedSale?.id === saleId) {
            const freshCust = await api.getCustomerDetails(selectedCustomer.id);
            if (freshCust.success) {
              const freshSale = freshCust.data.sales.find((s) => s.id === saleId);
              if (freshSale) setSelectedSale(freshSale);
            }
          }
        }
      } else addNotification("Error", res.error || "Failed to cancel", "error");
    }
  };

  const openCustomer = (c) => {
    setSelectedCustomer(c);
    setCustomerDetails(null);
    setPanelKhataBalance(0);
    setPanelKhataEntries([]);
    setHistoryVisible(HISTORY_PAGE);
    setHistoryPage(1);
    setSelectedSale(null);
    if (c.id) loadCustomerDetails(c.id);
  };

  const closeCustomer = () => {
    setSelectedCustomer(null);
    setCustomerDetails(null);
    setPanelKhataBalance(0);
    setPanelKhataEntries([]);
    setPaymentAmount('');
    setSelectedSale(null);
  };

  const openSaleDetail = (sale) => {
    setSelectedSale(sale);
    setSaleItemsLoading(true);
    setSaleItems([]);
    // Defer IPC call so the portal modal paints before the network round-trip
    setTimeout(async () => {
      try {
        const res = await api.getSaleItems(sale.id);
        if (res.success) setSaleItems(res.data || []);
      } catch { } finally { setSaleItemsLoading(false); }
    }, 0);
  };

  const buildSaleReceiptHtml = (sale, items) => {
    const totalRet = Number(sale.total_returned) || 0;
    // Merge split rows (same product added in multiple batches), then subtract returned qty
    const mergedMap = new Map();
    for (const i of items) {
      const key = String(i.product_id ?? i.id ?? i.product_name ?? Math.random());
      if (mergedMap.has(key)) {
        const ex = mergedMap.get(key);
        ex.quantity = (Number(ex.quantity) || 0) + (Number(i.quantity) || 0);
        ex.quantity_returned = (Number(ex.quantity_returned) || 0) + (Number(i.quantity_returned) || 0);
      } else {
        mergedMap.set(key, { ...i });
      }
    }
    const netItems = Array.from(mergedMap.values())
      .map(i => ({ ...i, quantity: i.quantity - (Number(i.quantity_returned) || 0) }))
      .filter(i => i.quantity > 0);
    const subtotal = netItems.reduce((s, i) => s + (i.price * i.quantity), 0);
    const netGrandTotal = Math.max(0, sale.total - totalRet);
    const remaining = Math.max(0, Number(sale.remaining) || 0);
    const custName = selectedCustomer?.name || '';
    const custPhone = selectedCustomer?.phone || '';
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
<title>Sale Receipt ${formatInvoiceId(sale.id, sale.date_created)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#111;padding:20px}
.hdr{text-align:center;border-bottom:2px solid #3b82f6;padding-bottom:10px;margin-bottom:14px}
.hdr h1{font-size:18px;font-weight:800;color:#1d4ed8}
.hdr .sub{font-size:11px;color:#555;margin-top:3px}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
.mb{background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:8px 10px}
.mb .lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#2563eb;margin-bottom:2px}
.mb .val{font-size:12px;font-weight:700}
.mb .sub2{font-size:10px;color:#555;margin-top:2px}
table{width:100%;border-collapse:collapse;margin-bottom:14px}
thead th{background:#1d4ed8;color:#fff;font-size:10px;font-weight:700;text-transform:uppercase;padding:7px 8px;text-align:left}
thead th.r{text-align:right}
tbody td{padding:7px 8px;font-size:11px;border-bottom:1px solid #e5e7eb}
tbody td.r{text-align:right;font-weight:600}
tbody tr:nth-child(even){background:#f9fafb}
.totals{margin-left:auto;width:250px}
.totals table{margin-bottom:0}
.totals td{padding:5px 8px;font-size:12px}
.totals td.r{text-align:right;font-weight:600}
.gr{background:#1d4ed8;color:#fff;font-weight:800;font-size:13px}
.pd{background:#f0fdf4;font-weight:700}
.bl{background:#fef3c7;font-weight:700;color:#b45309}
.foot{text-align:center;margin-top:20px;font-size:10px;color:#888;border-top:1px dashed #d1d5db;padding-top:10px}
@media print{body{padding:10mm}}
</style></head><body>
<div class="hdr"><h1>${shopName}</h1><div class="sub">Sale Receipt</div></div>
<div class="meta">
  <div class="mb">
    <div class="lbl">Customer</div>
    <div class="val">${custName || 'Walk-in Customer'}</div>
    ${custPhone ? `<div class="sub2">${custPhone}</div>` : ''}
  </div>
  <div class="mb">
    <div class="lbl">${formatInvoiceId(sale.id, sale.date_created)}</div>
    <div class="val">${new Date(sale.date_created).toLocaleDateString('en-PK',{day:'2-digit',month:'short',year:'numeric'})}</div>
    <div class="sub2">${new Date(sale.date_created).toLocaleTimeString('en-PK',{hour:'2-digit',minute:'2-digit'})}</div>
  </div>
</div>
<table>
  <thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Unit Price</th><th class="r">Amount</th></tr></thead>
  <tbody>${netItems.map((item, i) => `<tr>
    <td style="color:#888">${i + 1}</td>
    <td>${item.product_name || item.name || 'Item'}</td>
    <td class="r">${item.quantity}</td>
    <td class="r">PKR ${Math.round(item.price).toLocaleString('en-PK')}</td>
    <td class="r">PKR ${Math.round(item.price * item.quantity).toLocaleString('en-PK')}</td>
  </tr>`).join('')}</tbody>
</table>
<div class="totals"><table>
  <tr><td>Subtotal</td><td class="r">PKR ${Math.round(subtotal).toLocaleString('en-PK')}</td></tr>
  ${Number(sale.discount) > 0 ? `<tr><td>Discount</td><td class="r" style="color:#16a34a">− PKR ${Math.round(sale.discount).toLocaleString('en-PK')}</td></tr>` : ''}
  <tr class="gr"><td>Grand Total</td><td class="r">PKR ${Math.round(netGrandTotal).toLocaleString('en-PK')}</td></tr>
  <tr class="pd"><td>Amount Paid</td><td class="r">PKR ${Math.round(Number(sale.amountPaid) || 0).toLocaleString('en-PK')}</td></tr>
  ${remaining > 0 ? `<tr class="bl"><td>Balance Due</td><td class="r">PKR ${Math.round(remaining).toLocaleString('en-PK')}</td></tr>` : '<tr style="background:#f0fdf4"><td style="color:#16a34a;font-weight:700">Fully Paid</td><td class="r" style="color:#16a34a">✓</td></tr>'}
</table></div>
<div class="foot">Thank you for your business! · ${shopName}</div>
</body></html>`;
  };

  const handleSearch = (v) => {
    setSearchTerm(v);
    setIsSearching(true);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(async () => {
      const res = await api.getCustomers({ search: v.trim() || undefined, limit: 50 });
      if (res.success) setCustomers(res.data?.customers ?? (Array.isArray(res.data) ? res.data : []));
      setIsSearching(false);
    }, 300);
  };

  const { visible: visibleCustomers, hasMore, loadMore, total, showing } = usePagination(customers, 10, 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = current.name.trim();
    if (!name) { addNotification('Validation Error', 'Customer name is required.', 'warning'); return; }
    if (name.length > 80) { addNotification('Validation Error', 'Customer name must be 80 characters or less.', 'warning'); return; }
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
    if (isEditing && current.id) {
      const res = await api.updateCustomer(current.id, { ...current, name, phone, email });
      if (res.success) { addNotification('Customer updated', `${name} updated successfully.`, 'success'); loadCustomers(searchTerm); setShowDialog(false); }
      else { addNotification('Error', res.error || 'Failed to update customer.', 'error'); }
    } else {
      const res = await api.addCustomer({ ...current, name, phone, email });
      if (res.success) { addNotification('Customer added', `${name} added to database.`, 'success'); loadCustomers(searchTerm); setShowDialog(false); }
      else { addNotification('Error', res.error || 'Failed to add customer.', 'error'); }
    }
  };

  const handleDelete = async (e, id, name) => {
    if (e) e.stopPropagation();
    if (!id) return;
    setDeleteDialog({ open: true, customerId: id, customerName: name || 'this customer', loading: true, deleting: false, summary: null });
    const res = await api.getCustomerDeleteSummary(id);
    if (res?.success) {
      setDeleteDialog(d => ({ ...d, loading: false, summary: res.data }));
    } else {
      setDeleteDialog(d => ({ ...d, loading: false, summary: { salesCount: 0, paymentsCount: 0, khataCount: 0, khataPaymentsCount: 0, outstanding: 0 } }));
    }
  };

  const handleConfirmDelete = async (force) => {
    const { customerId } = deleteDialog;
    if (!customerId) return;
    setDeleteDialog(d => ({ ...d, deleting: true }));
    const res = await api.deleteCustomer(customerId, force);
    if (res.success) {
      addNotification('Customer deleted', 'Customer record removed.', 'info');
      if (selectedCustomer?.id === customerId) closeCustomer();
      loadCustomers();
      setDeleteDialog({ open: false, customerId: null, customerName: '', loading: false, deleting: false, summary: null });
    } else {
      setDeleteDialog(d => ({ ...d, deleting: false }));
      addNotification('Cannot delete', res.error || 'Failed to delete customer.', 'error');
    }
  };

  // ── Customer Import (4-phase: upload → mapping → preview → progress) ────────
  const CUSTOMER_IMPORTABLE_FIELDS = [
    { key: 'name',    label: 'Customer Name ✱' },
    { key: 'phone',   label: 'Phone / Contact' },
    { key: 'email',   label: 'Email' },
    { key: 'address', label: 'Address' },
    { key: 'balance', label: 'Opening Balance' },
  ];

  const CUSTOMER_FIELD_ALIASES = {
    name:    ['name', 'customer name', 'customer', 'client', 'title', 'full name', 'naam', 'customer_name'],
    phone:   ['phone', 'contact', 'mobile', 'cell', 'telephone', 'tel', 'mob', 'phone number', 'contact number', 'cell number'],
    email:   ['email', 'mail', 'e-mail', 'email address'],
    address: ['address', 'addr', 'location', 'city', 'area', 'address1'],
    balance: ['balance', 'opening balance', 'amount', 'bal', 'remaining', 'due', 'debt', 'owed', 'outstanding'],
  };

  const autoDetectCustomerMapping = (headers) => {
    const result = {};
    const usedFields = new Set();
    for (const header of headers) {
      const norm = header.toLowerCase().trim().replace(/[-_/]/g, ' ');
      let bestField = '__skip__', bestScore = 0;
      for (const [field, aliases] of Object.entries(CUSTOMER_FIELD_ALIASES)) {
        if (usedFields.has(field)) continue;
        for (const alias of aliases) {
          if (norm === alias)                               { bestField = field; bestScore = 3; break; }
          if (norm.includes(alias) || alias.includes(norm)) { if (2 > bestScore) { bestField = field; bestScore = 2; } }
        }
        if (bestScore === 3) break;
      }
      result[header] = bestField;
      if (bestField !== '__skip__') usedFields.add(bestField);
    }
    return result;
  };

  const resetImport = () => {
    setImportPhase('upload');
    setImportRawHeaders([]);
    setImportRawRows([]);
    setImportColumnMap({});
    setImportRows([]);
    setImportProgress(null);
  };

  const closeImportDialog = () => {
    if (isImporting) return;
    setShowImportDialog(false);
    resetImport();
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (!raw.length) { addNotification('Empty File', 'No data rows found in the file.', 'warning'); return; }
        const headers = Object.keys(raw[0]);
        setImportRawHeaders(headers);
        setImportRawRows(raw);
        setImportColumnMap(autoDetectCustomerMapping(headers));
        setImportPhase('mapping');
        setShowImportDialog(true);
      } catch { addNotification('Parse Error', 'Could not read file. Ensure it is a valid .xlsx, .xls or .csv format.', 'error'); }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const applyColumnMapAndPreview = () => {
    const parsed = importRawRows.map(rawRow => {
      const mapped = {};
      for (const [header, field] of Object.entries(importColumnMap)) {
        if (field !== '__skip__') mapped[field] = rawRow[header];
      }
      const errors = [];
      const name    = String(mapped.name    ?? '').trim();
      const phone   = String(mapped.phone   ?? '').trim();
      const email   = String(mapped.email   ?? '').trim();
      const address = String(mapped.address ?? '').trim();
      const balRaw  = String(mapped.balance ?? '').replace(/[^\d.]/g, '');
      const balance = balRaw ? Math.abs(parseFloat(balRaw) || 0) : 0;
      if (!name) errors.push('Name required');
      return { name, phone, email, address, balance, _valid: errors.length === 0, _errors: errors };
    }).filter(r => r.name !== '' || r._errors.length > 0);
    setImportRows(parsed);
    setImportPhase('preview');
  };

  const executeImport = async () => {
    const validRows = importRows.filter(r => r._valid);
    if (!validRows.length) return;
    setIsImporting(true);
    setImportPhase('progress');
    setImportProgress({ done: 0, total: validRows.length, errors: [] });
    const errors = [];
    let done = 0;
    for (const row of validRows) {
      try {
        const res = await api.addCustomer({ name: row.name, phone: row.phone, email: row.email, address: row.address });
        if (res.success && row.balance > 0 && res.data?.id) {
          await api.createCustomerKhata({ customer_id: res.data.id, title: 'Opening Balance', total_amount: row.balance, notes: 'Imported from previous records' });
        } else if (!res.success) {
          errors.push(`${row.name}: ${res.error || 'Failed'}`);
        }
      } catch (err) {
        errors.push(`${row.name}: ${err.message}`);
      }
      done++;
      setImportProgress({ done, total: validRows.length, errors: [...errors] });
    }
    setIsImporting(false);
    await loadCustomers(searchTerm);
    if (!errors.length) addNotification('Import Complete!', `${done} customers imported successfully.`, 'success');
    else addNotification('Import Done', `${done - errors.length} imported, ${errors.length} failed.`, 'warning');
  };

  const downloadCustomerTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Name', 'Phone', 'Email', 'Address', 'Opening Balance'],
      ['Ahmed Khan', '0300-1234567', 'ahmed@example.com', 'Lahore, Pakistan', 5000],
    ]);
    ws['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 28 }, { wch: 40 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = 'customers_import_template.xlsx';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleAddPayment = async (saleId, amountOverride) => {
    let finalAmount = amountOverride || paymentAmount;
    if (saleId && !amountOverride) {
      // H-11 FIX: Use controlled modal instead of window.prompt()
      const sale = customerDetails?.sales?.find((s) => s.id === saleId);
      if (vpAccounts.length === 0) {
        const acctRes = await api.getAccounts();
        if (acctRes?.success) {
          const accts = acctRes.data?.accounts || [];
          setVpAccounts(accts);
          const def = accts.find((a) => a.is_default) || accts[0];
          if (def) setVpAcctId(def.id);
        }
      }
      setVpNote('');
      setPromptModal({
        open: true, mode: 'payment', saleId,
        remaining: Math.round(sale?.remaining || 0),
        value: String(Math.round(sale?.remaining || 0)),
        label: `Payment for ${formatInvoiceId(saleId, sale?.date_created)}`,
      });
      return; // modal will call handleAddPayment again with amountOverride
    }
    if (!selectedCustomer?.id || !finalAmount || isNaN(Number(finalAmount)) || Number(finalAmount) <= 0) {
      addNotification('Validation', 'Please enter a valid amount.', 'warning');
      return;
    }
    const currentBalance = (customerDetails?.balance || 0);
    if (saleId) {
      const s = customerDetails.sales.find((sale) => sale.id === saleId);
      if (s && Number(finalAmount) > (s.remaining + 0.5)) { addNotification('Warning', 'Payment cannot exceed sale balance', 'warning'); return; }
    } else if (Number(finalAmount) > currentBalance + 0.5) {
      addNotification('Warning', `Payment cannot exceed the remaining balance of ${fmtPKR(currentBalance)}`, 'warning');
      return;
    }
    setPaymentLoading(true);
    const res = await api.addCustomerPayment({
      customer_id: selectedCustomer.id,
      amount: Number(finalAmount),
      notes: vpNote.trim() || (saleId ? `Payment for Sale #${saleId}` : 'Manual Account Payment'),
      sale_id: saleId,
      account_id: vpAcctId || undefined,
    });
    if (res.success) {
      setVpNote('');
      addNotification('Payment Added', `PKR ${finalAmount} has been recorded.`, 'success');
      await loadCustomerDetails(selectedCustomer.id);
      void loadCustomers(searchTerm);
      if (selectedSale) {
        const freshCust = await api.getCustomerDetails(selectedCustomer.id);
        if (freshCust.success) {
          const freshSale = freshCust.data.sales.find((s) => s.id === selectedSale.id);
          if (freshSale) setSelectedSale(freshSale);
        }
      }
    } else addNotification('Error', res.error || 'Payment failed', 'error');
    setPaymentLoading(false);
  };

  const handleDeletePayment = async (paymentId) => {
    if (!await confirm('Are you sure you want to delete this payment? This will restore the balance.', { title: 'Delete Payment', confirmLabel: 'Delete' })) return; // M-8
    const res = await api.deleteCustomerPayment(paymentId);
    if (res.success) {
      addNotification('Success', 'Payment deleted successfully', 'success');
      if (selectedCustomer?.id) {
        await loadCustomerDetails(selectedCustomer.id);
        void loadCustomers(searchTerm);
        if (selectedSale) {
          const freshCust = await api.getCustomerDetails(selectedCustomer.id);
          if (freshCust.success) {
            const freshSale = freshCust.data.sales.find((s) => s.id === selectedSale.id);
            if (freshSale) setSelectedSale(freshSale);
          }
        }
      }
    } else addNotification('Error', res.error || 'Failed to delete payment', 'error');
  };

  const handleWriteOff = async (saleId, remaining, amountOverride) => {
    if (!amountOverride) {
      // H-11 FIX: Use controlled modal instead of window.prompt()
      setPromptModal({
        open: true, mode: 'writeOff', saleId,
        remaining: Math.round(remaining),
        value: String(Math.round(remaining)),
        label: `Write off balance for ${formatInvoiceId(saleId, customerDetails?.sales?.find((s) => s.id === saleId)?.date_created)} (Remaining: ${fmtPKR(remaining)})`,
      });
      return;
    }
    const amount = parseFloat(amountOverride);
    if (isNaN(amount) || amount <= 0) {
      addNotification('Invalid', 'Enter a valid positive amount.', 'warning');
      return;
    }
    if (amount > remaining + 0.5) {
      addNotification('Too High', `Cannot write off more than the remaining balance (${fmtPKR(remaining)}).`, 'warning');
      return;
    }
    const res = await api.writeOffSaleBalance(saleId, amount);
    if (res?.success) {
      addNotification('Written Off', `${fmtPKR(amount)} written off as discount on ${formatInvoiceId(saleId, customerDetails?.sales?.find((s) => s.id === saleId)?.date_created)}.`, 'success');
      if (selectedCustomer?.id) {
        await loadCustomerDetails(selectedCustomer.id);
        void loadCustomers(searchTerm);
        if (selectedSale?.id === saleId) {
          const freshCust = await api.getCustomerDetails(selectedCustomer.id);
          if (freshCust.success) {
            const freshSale = freshCust.data.sales.find((s) => s.id === saleId);
            if (freshSale) setSelectedSale(freshSale);
          }
        }
      }
    } else {
      addNotification('Error', res?.error || 'Failed to write off balance.', 'error');
    }
  };

  const handleMarkAllPaid = async () => {
    if (!selectedCustomer?.id || !customerDetails?.balance || customerDetails.balance <= 0) {
      addNotification('Info', 'Balance is already 0.', 'info');
      return;
    }
    if (!await confirm(`Record a payment of ${fmtPKR(customerDetails.balance)} to clear the full balance for ${selectedCustomer.name}?`, { title: 'Settle Balance', confirmLabel: 'Settle', destructive: false })) return; // M-8
    setPaymentLoading(true);
    const res = await api.addCustomerPayment({ customer_id: selectedCustomer.id, amount: customerDetails.balance, notes: 'Marked All as Paid' });
    if (res.success) {
      addNotification('Settled', 'Customer balance settled.', 'success');
      await loadCustomerDetails(selectedCustomer.id);
      void loadCustomers(searchTerm);
      if (selectedSale) {
        const freshCust = await api.getCustomerDetails(selectedCustomer.id);
        if (freshCust.success) {
          const freshSale = freshCust.data.sales.find((s) => s.id === selectedSale.id);
          if (freshSale) setSelectedSale(freshSale);
        }
      }
    }
    setPaymentLoading(false);
  };

  const handleSmartPay = async (amount, note, accountId, allowAdvance) => {
    if (!selectedCustomer?.id) return;
    const res = await api.smartPayUnifiedCustomer({
      customer_id: selectedCustomer.id, amount, notes: note || 'Smart Pay', account_id: accountId, allow_advance: !!allowAdvance,
    });
    if (res.success) {
      addNotification('Payment Recorded', `PKR ${Math.round(amount).toLocaleString()} applied.`, 'success');
      await loadCustomerDetails(selectedCustomer.id);
      void loadCustomers(searchTerm);
      if (selectedSale) {
        const freshCust = await api.getCustomerDetails(selectedCustomer.id);
        if (freshCust.success) {
          const freshSale = freshCust.data.sales.find((s) => s.id === selectedSale.id);
          if (freshSale) setSelectedSale(freshSale);
        }
      }
    } else {
      addNotification('Error', res.error || 'Payment failed', 'error');
    }
  };

  // Unified outstanding for SmartPayDialog: credit sales + khata bills, FIFO (oldest first)
  const smartPayOutstanding = useMemo(() => {
    const salesItems = (customerDetails?.sales ?? []);
    const sales = salesItems
      .filter((s) => s.status?.toLowerCase() !== 'cancelled' && Number(s.remaining) > 0.5)
      .map((s) => ({ id: s.id, label: formatInvoiceId(s.id, s.date_created), remaining: Number(s.remaining), date_created: s.date_created }));
    const khata = panelKhataEntries
      .filter((k) => k.status !== 'closed' && Number(k.balance_due) > 0.5)
      .map((k) => ({ id: k.id, label: `Bill: ${k.title}`, remaining: Number(k.balance_due), date_created: k.date_created }));
    return [...sales, ...khata].sort((a, b) =>
      (new Date(a.date_created).getTime() || 0) - (new Date(b.date_created).getTime() || 0)
    );
  }, [customerDetails, panelKhataEntries]);

  const sendWhatsApp = (sale) => {
    if (!selectedCustomer?.phone) { addNotification('No Phone', "Customer doesn't have a phone number.", 'warning'); return; }
    let number = selectedCustomer.phone.replace(/[^0-9]/g, '');
    if (number.startsWith('0')) number = '92' + number.substring(1);
    const storeName = customerDetails?.settings?.store_name || 'Our Store';
    const fmtAmt = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
    const todayDate = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    let msg = '';
    const fmtDate = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
    if (sale) {
      const remaining      = Math.max(0, Math.round(sale.remaining));
      const totalTakenAll  = customerDetails?.totalTaken || 0;
      const totalPaidAll   = customerDetails?.totalPaid  || 0;
      const totalRetAll    = customerDetails?.totalReturned || 0;
      const khataAmt0      = panelKhataEntries.filter((k) => k.status !== 'closed').reduce((s, k) => s + khataGross(k), 0);
      const totalPending   = Math.max(0, totalTakenAll + khataAmt0 - totalPaidAll - totalRetAll);
      msg = [
        `*Invoice Reminder — ${storeName}*`,
        `Date: ${todayDate}`,
        ``,
        `Dear *${selectedCustomer.name}*,`,
        ``,
        `*Total Pending Balance: ${fmtAmt(totalPending)}*`,
        ``,
        `━━ This Invoice ━━`,
        `Invoice:      ${formatInvoiceId(sale.id, sale.date_created)}`,
        `Date:         ${fmtDate(sale.date_created)}`,
        `Bill Amount:  ${fmtAmt(sale.total)}`,
        `Amount Paid:  ${fmtAmt(sale.amountPaid)}`,
        `*Remaining:   ${fmtAmt(remaining)}*`,
        ``,
        remaining > 0
          ? `Kindly clear the outstanding balance at your earliest convenience.`
          : `Thank you — this invoice is fully settled.`,
        ``,
        `— ${storeName}`,
      ].join('\n');
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(msg)}`, '_blank');
    } else {
      // Show editable popup for general account summary
      const totalTaken    = customerDetails?.totalTaken || 0;
      const totalPaid     = customerDetails?.totalPaid  || 0;
      const totalReturned = customerDetails?.totalReturned || 0;
      const khataAmt = panelKhataEntries.filter((k) => k.status !== 'closed').reduce((s, k) => s + khataGross(k), 0);
      const netOwed  = Math.max(0, owedOn(customerDetails, khataAmt, totalReturned));

      // Latest unpaid invoice
      const pmtBySale = new Map();
      for (const p of (customerDetails?.payments || [])) {
        if (p.sale_id) pmtBySale.set(p.sale_id, (pmtBySale.get(p.sale_id) || 0) + Number(p.amount));
      }
      const latestSale = [...(customerDetails?.sales || [])]
        .filter((s) => s.status !== 'Cancelled')
        .sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime())[0];
      const latestLine = latestSale
        ? (() => {
            const bill  = Number(latestSale.total) || 0;
            const paid  = (Number(latestSale.amount_paid) || 0) + (pmtBySale.get(latestSale.id) || 0);
            const rem   = Math.max(0, bill - paid);
            const inv   = formatInvoiceId(latestSale.id, latestSale.date_created);
            const status = rem < 0.5 ? `Settled ✓` : paid > 0.5 ? `Paid ${fmtAmt(paid)} — *Due ${fmtAmt(rem)}*` : `*Due ${fmtAmt(bill)}*`;
            return `${inv}  ${fmtDate(latestSale.date_created)}\n  Bill ${fmtAmt(bill)} | ${status}`;
          })()
        : '  No invoices';

      // Last 3 payments — reference invoice by proper ID
      const saleMap = new Map();
      for (const s of (customerDetails?.sales || [])) saleMap.set(s.id, s.date_created);
      const recentPmts = [...(customerDetails?.payments || [])]
        .sort((a, b) => new Date(b.date_added).getTime() - new Date(a.date_added).getTime())
        .slice(0, 3);
      const pmtLines = recentPmts.length
        ? recentPmts.map((p) => {
            const ref = p.sale_id && saleMap.has(p.sale_id)
              ? `  ${formatInvoiceId(p.sale_id, saleMap.get(p.sale_id))}`
              : '';
            return `  • ${fmtAmt(Number(p.amount))}  (${fmtDate(p.date_added)})${ref}`;
          }).join('\n')
        : '  No payments on record';

      msg = [
        `*${selectedCustomer.name}* — ${storeName}`,
        todayDate,
        ``,
        `*Total Pending: ${fmtAmt(netOwed)}*`,
        ...(khataAmt > 0.5 ? [`  (Custom bills: ${fmtAmt(khataAmt)})`] : []),
        ``,
        `Latest Invoice:`,
        latestLine,
        ``,
        `Recent Payments:`,
        pmtLines,
        ``,
        netOwed > 0 ? `Kindly settle *${fmtAmt(netOwed)}*.` : `Account fully settled. Thank you!`,
        `— ${storeName}`,
      ].join('\n');
      setWaPopupMsg(msg);
      setShowWaPopup(true);
    }
  };

  const confirmSendWa = () => {
    if (!selectedCustomer?.phone) return;
    let number = selectedCustomer.phone.replace(/[^0-9]/g, '');
    if (number.startsWith('0')) number = '92' + number.substring(1);
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(waPopupMsg)}`, '_blank');
    setShowWaPopup(false);
  };

  const waShareStatement = async (type) => {
    if (!selectedCustomer?.phone) { addNotification('No Phone', "Customer doesn't have a phone number.", 'warning'); return; }
    if (!customerDetails) { addNotification('No Data', 'Customer details not loaded.', 'warning'); return; }
    setWaSending(type);
    try {
      const pkr = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
      const totalTaken = customerDetails.totalTaken || 0;
      const totalPaid  = customerDetails.totalPaid  || 0;
      const totalRet   = customerDetails.totalReturned || 0;
      const khataAmt   = panelKhataEntries.filter((k) => k.status !== 'closed').reduce((s, k) => s + khataGross(k), 0);
      const netOwed    = Math.max(0, owedOn(customerDetails, khataAmt, totalRet));
      const todayFmt   = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' });

      // Build combined ledger: sales/payments/returns + khata bills + khata payments
      const khataRows = [];
      panelKhataEntries.forEach((k) => {
        if ((k.status || '').toLowerCase() !== 'cancelled') {
          khataRows.push({ date: new Date(k.date_created), type: 'Custom Bill', desc: k.title || `Bill #${k.id}`, debit: Number(k.total_amount) || 0, credit: 0, balance: 0 });
          if (Number(k.amount_paid) > 0) {
            khataRows.push({ date: new Date(k.date_created), type: 'Khata Payment', desc: `Payment for "${k.title || `Bill #${k.id}`}"`, debit: 0, credit: Number(k.amount_paid) || 0, balance: 0 });
          }
        }
      });
      const allRows = [...customerLedger.map(r => ({ ...r, balance: r.balance })), ...khataRows]
        .sort((a, b) => a.date.getTime() - b.date.getTime());
      let runBal = 0;
      const finalRows = allRows.map(row => { runBal += row.debit - row.credit; return { ...row, balance: Math.max(0, runBal) }; });

      // Build ledger rows (oldest→newest, reversed for PDF newest-first)
      const ledgerDesc = [...finalRows].reverse().map(row => {
        const isDebit = row.type === 'Sale' || row.type === 'Custom Bill';
        const color = row.type === 'Sale' ? '#dc2626' : row.type === 'Payment' ? '#16a34a' : row.type === 'Return' ? '#d97706' : row.type === 'Custom Bill' ? '#ea580c' : '#6b7280';
        return `<tr>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;font-weight:700;color:${color}">${row.type}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px">${row.desc}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${color}">${isDebit ? '+' : '−'}${Math.round(isDebit ? row.debit : row.credit).toLocaleString('en-PK')}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #f3f4f6;font-size:11px;text-align:right;font-weight:700;color:${row.balance > 0 ? '#dc2626' : '#16a34a'}">${pkr(row.balance)}</td>
        </tr>`;
      }).join('');

      const storePhone = customerDetails?.settings?.store_phone || '';
      const storeAddress = customerDetails?.settings?.store_address || '';
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Statement – ${selectedCustomer.name}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:28px 36px;background:#fff}
  .hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px;padding-bottom:14px;border-bottom:3px solid #1e40af}
  .hdr-left .shop{font-size:20px;font-weight:900;color:#1e40af;line-height:1.1}
  .hdr-left .shop-meta{font-size:10px;color:#6b7280;margin-top:4px}
  .hdr-right{text-align:right}
  .hdr-right .doc-title{font-size:14px;font-weight:900;text-transform:uppercase;letter-spacing:.08em;color:#111}
  .hdr-right .doc-meta{font-size:10px;color:#6b7280;margin-top:4px}
  .bill-to{background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #1e40af;border-radius:6px;padding:12px 16px;margin-bottom:18px}
  .bill-to .label{font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#94a3b8;margin-bottom:4px}
  .bill-to .name{font-size:14px;font-weight:900;color:#111}
  .bill-to .meta{font-size:10px;color:#6b7280;margin-top:3px}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
  .kpi{border:1px solid #e5e7eb;border-radius:8px;padding:12px 10px;text-align:center}
  .kpi-lbl{font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#9ca3af;margin-bottom:5px}
  .kpi-val{font-size:16px;font-weight:900}
  table{width:100%;border-collapse:collapse;margin-bottom:18px}
  thead tr{background:#1e40af;color:#fff}
  th{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;padding:9px 10px;text-align:left}
  td{padding:7px 10px;border-bottom:1px solid #f1f5f9;font-size:11px}
  tr:nth-child(even) td{background:#f8fafc}
  .footer{margin-top:16px;padding-top:12px;border-top:2px solid #e2e8f0;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between}
</style></head><body>
<div class="hdr">
  <div class="hdr-left">
    <div class="shop">${shopName}</div>
    ${storePhone || storeAddress ? `<div class="shop-meta">${[storePhone, storeAddress].filter(Boolean).join(' &nbsp;·&nbsp; ')}</div>` : ''}
  </div>
  <div class="hdr-right">
    <div class="doc-title">Account Statement</div>
    <div class="doc-meta">Generated ${todayFmt}</div>
  </div>
</div>
<div class="bill-to">
  <div class="label">Bill To</div>
  <div class="name">${selectedCustomer.name}</div>
  ${selectedCustomer.phone || selectedCustomer.address ? `<div class="meta">${[selectedCustomer.phone, selectedCustomer.address].filter(Boolean).join(' &nbsp;·&nbsp; ')}</div>` : ''}
</div>
<div class="kpis">
  <div class="kpi" style="border:2px solid ${netOwed > 0 ? '#fca5a5' : '#86efac'}"><div class="kpi-lbl">Balance Due</div><div class="kpi-val" style="color:${netOwed > 0 ? '#dc2626' : '#16a34a'};font-size:18px">${pkr(netOwed)}</div></div>
  <div class="kpi"><div class="kpi-lbl">Total Paid</div><div class="kpi-val" style="color:#16a34a">${pkr(totalPaid)}</div></div>
  ${totalRet > 0 ? `<div class="kpi"><div class="kpi-lbl">Total Returned</div><div class="kpi-val" style="color:#d97706">${pkr(totalRet)}</div></div>` : '<div></div>'}
  ${khataAmt > 0.5 ? `<div class="kpi"><div class="kpi-lbl">Custom Bills</div><div class="kpi-val" style="color:#9333ea">${pkr(khataAmt)}</div></div>` : '<div></div>'}
</div>
<table>
  <thead><tr><th>Date</th><th>Type</th><th>Invoice / Reference</th><th style="text-align:right">Amount (PKR)</th><th style="text-align:right">Balance (PKR)</th></tr></thead>
  <tbody>${ledgerDesc || '<tr><td colspan="5" style="padding:16px;text-align:center;color:#9ca3af">No transactions</td></tr>'}</tbody>
</table>
<div class="footer"><span>${shopName}${storePhone ? ' · ' + storePhone : ''}</span><span>${finalRows.length} transaction(s) · Balance Due: ${pkr(netOwed)}</span></div>
</body></html>`;

      const res = await api.saveStatementWa({ html, name: selectedCustomer.name, type });
      if (!res?.success) { addNotification('Error', res?.error || 'Failed to generate file', 'error'); return; }

      let number = selectedCustomer.phone.replace(/[^0-9]/g, '');
      if (number.startsWith('0')) number = '92' + number.substring(1);
      const label = type === 'pdf' ? 'PDF' : 'image';
      if (type === 'image' && res?.clipboard) {
        // Image is on clipboard — open WhatsApp immediately so user can paste
        api.openExternalUrl?.(`https://wa.me/${number}`) || window.open(`https://wa.me/${number}`, '_blank');
        setShowWaPopup(false);
        addNotification('Image copied! WhatsApp opened', `Press Ctrl+V in WhatsApp to paste the statement image.`, 'success');
      } else {
        api.openExternalUrl?.(`https://wa.me/${number}`) || window.open(`https://wa.me/${number}`, '_blank');
        addNotification(`${label.toUpperCase()} ready — attach it!`, `File highlighted in Downloads. Switch to WhatsApp and attach it.`, 'success');
        setShowWaPopup(false);
      }
    } catch (e) {
      addNotification('Error', e?.message || 'Something went wrong', 'error');
    } finally {
      setWaSending(null);
    }
  };

  const printSaleInvoice = async (sale) => {
    try {
      const res = await api.getSaleItems(sale.id);
      if (!res.success) throw new Error("Failed to load items");
      const items = res.data;
      const html = `
        <div style="font-family: sans-serif; padding: 10px; max-width: 300px; margin: auto; border: 1px solid #eee;">
          <h2 style="text-align: center; margin-bottom: 5px;">INVOICE</h2>
          <p style="text-align: center; font-size: 12px; margin-top: 0;">${formatInvoiceId(sale.id, sale.date_created)} | ${new Date(sale.date_created).toLocaleString()}</p>
          <hr/>
          <p><strong>Customer:</strong> ${selectedCustomer?.name}</p>
          <table style="width: 100%; font-size: 12px; border-collapse: collapse;">
            <thead><tr style="border-bottom: 1px solid #ddd;"><th style="text-align: left; padding: 4px 0;">Item</th><th style="text-align: center;">Qty</th><th style="text-align: right;">Total</th></tr></thead>
            <tbody>${items.map((i) => `<tr><td style="padding: 4px 0;">${i.product_name || i.name}</td><td style="text-align: center;">${i.quantity}</td><td style="text-align: right;">${fmtPKR(i.price * i.quantity)}</td></tr>`).join('')}</tbody>
          </table>
          <hr/>
          <div style="display: flex; justify-content: space-between; font-weight: bold;"><span>Grand Total:</span><span>${fmtPKR(sale.total)}</span></div>
          <div style="display: flex; justify-content: space-between; font-size: 14px; margin-top: 4px;"><span>Amount Paid:</span><span>${fmtPKR(sale.amountPaid)}</span></div>
          <div style="display: flex; justify-content: space-between; font-size: 16px; font-weight: 900; margin-top: 5px; color: red;"><span>Remaining:</span><span>${fmtPKR(sale.remaining)}</span></div>
          <p style="text-align: center; font-size: 10px; margin-top: 20px; color: #888;">Thank you for your business!</p>
        </div>
      `;
      await api.printInvoice(html);
    } catch (e) { addNotification("Error", "Failed to print invoice", "error"); }
  };

  // ─── Computed Data ────────────────────────────────────────────────────────
  const historyLogs = useMemo(() => {
    if (!customerDetails) return [];
    const sales = (customerDetails.sales || []).map((s) => ({ ...s, type: 'SALE', date: s.date_created }));
    const payments = (customerDetails.payments || []).map((p) => ({ ...p, type: 'PAYMENT', date: p.date_added }));
    const returns = (customerDetails.returns || []).map((r) => ({ ...r, type: 'RETURN', date: r.date_returned, total: r.total_returned }));
    return [...sales, ...payments, ...returns].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [customerDetails]);

  const visibleHistory = historyLogs.slice(0, historyVisible);
  const hasMoreHistory = historyVisible < historyLogs.length;
  const actionHistory = useMemo(() => (customerDetails?.history || []), [customerDetails]);

  const advancedHistoryRows = useMemo(() => {
    if (!customerDetails) return [];
    const saleRefById = new Map(
      (customerDetails.sales || []).map((s) => [Number(s.id), formatInvoiceId(s.id, s.date_created)])
    );
    const sales = (customerDetails.sales || []).map((s) => ({
      rowKind: 'SALE', id: `sale-${s.id}`, date: s.date_created, invoiceId: s.id,
      displayRef: formatInvoiceId(s.id, s.date_created),
      itemsText: (s.items || []).map((i) => i.product_name).join(', '),
      itemsCount: (s.items || []).length,
      total: Number(s.total) || 0, paid: Number(s.amountPaid) || 0,
      returned: Number(s.amountReturned) || 0, remaining: Math.max(0, Number(s.remaining) || 0),
      status: s.status === 'Cancelled' ? 'Cancelled' : (Number(s.amountReturned) || 0) > 0 ? 'Returned' : Math.max(0, Number(s.remaining) || 0) <= 0.5 ? 'Settled' : 'Pending',
      notes: s.notes || '', ref: formatInvoiceId(s.id, s.date_created), raw: s
    }));
    const payments = (customerDetails.payments || []).map((p) => ({
      rowKind: 'PAYMENT', id: `payment-${p.id}`, date: p.date_added || p.date_created, invoiceId: p.sale_id || null,
      displayRef: p.sale_id ? saleRefById.get(Number(p.sale_id)) || formatInvoiceId(p.sale_id, p.date_added || p.date_created) : `CP-${p.id}`,
      itemsText: '', itemsCount: 0, total: 0, paid: Number(p.amount) || 0, returned: 0, remaining: 0,
      status: 'Settled', notes: prettyRefs(p.notes) || '', ref: `CP-${p.id}`, raw: p
    }));
    const returns = (customerDetails.returns || []).map((r) => ({
      rowKind: 'RETURN', id: `return-${r.id}`, date: r.date_created || r.date_returned, invoiceId: r.sale_id || null,
      displayRef: r.sale_id ? saleRefById.get(Number(r.sale_id)) || formatInvoiceId(r.sale_id, r.date_created || r.date_returned) : `SR-${r.id}`,
      itemsText: '', itemsCount: 0, total: 0, paid: 0, returned: Number(r.total_returned) || 0, remaining: 0,
      status: 'Returned', notes: r.reason || r.notes || '', ref: `SR-${r.id}`, raw: r
    }));
    const history = (actionHistory || []).map((h) => ({
      rowKind: h.type === 'PAYMENT_DELETED' ? 'DELETED_PAYMENT' : h.type === 'SALE_CANCELLED' ? 'CANCELLED_BILL' : 'HISTORY',
      id: `history-${h.id}`, date: h.date,
      invoiceId: h.relatedId || null,
      displayRef: h.relatedId && String(h.relatedType || '').toUpperCase().includes('SALE')
        ? saleRefById.get(Number(h.relatedId)) || formatInvoiceId(h.relatedId, h.date)
        : `${h.relatedType || 'H'}-${h.relatedId || h.id}`,
      itemsText: '', itemsCount: 0, total: 0,
      paid: h.type?.includes('PAYMENT') ? Number(h.amount) || 0 : 0,
      returned: h.type?.includes('RETURN') ? Number(h.amount) || 0 : 0,
      remaining: 0,
      status: h.status === 'DELETED' ? 'Cancelled' : h.status === 'CANCELLED' ? 'Cancelled' : 'Settled',
      notes: h.notes || h.type || '', ref: `${h.relatedType || 'H'}-${h.relatedId || h.id}`, raw: h
    }));
    return [...sales, ...payments, ...returns, ...history]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [customerDetails, actionHistory]);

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
        if (historyTypeFilter === 'Sales' && row.rowKind !== 'SALE') return false;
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
    if (!customerDetails) return { totalTaken: 0, totalPaid: 0, totalReturned: 0 };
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
    const totalTaken = (customerDetails.sales || []).filter((s) => (s.status || '').toLowerCase() !== 'cancelled' && inSummaryRange(s.date_created)).reduce((sum, s) => sum + (Number(s.total) || 0), 0);
    const totalPaid = (customerDetails.payments || []).filter((p) => inSummaryRange(p.date_added || p.date_created)).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalReturned = (customerDetails.returns || []).filter((r) => inSummaryRange(r.date_created || r.date_returned)).reduce((sum, r) => sum + (Number(r.total_returned) || 0), 0);
    return { totalTaken, totalPaid, totalReturned };
  }, [customerDetails, summaryDateFilter, summaryMonths, summaryFrom, summaryTo]);

  const customerLedger = useMemo(() => {
    if (!customerDetails) return [];
    const rows = [];
    (customerDetails.sales || []).forEach((s) => {
      const isCancelled = (s.status || '').toLowerCase() === 'cancelled';
      if (!isCancelled) {
        rows.push({ date: new Date(s.date_created), type: 'Sale', desc: formatInvoiceId(s.id, s.date_created), debit: Number(s.total) || 0, credit: 0, saleId: s.id });
        const writeOff = Number(s.writeOff) || 0;
        if (writeOff > 0) {
          rows.push({ date: new Date(s.date_created), type: 'WriteOff', desc: `Discount/Write-off – ${formatInvoiceId(s.id, s.date_created)}`, debit: 0, credit: writeOff });
        }
      }
    });
    (customerDetails.payments || []).forEach((p) => {
      rows.push({ date: new Date(p.date_added || p.date_created), type: 'Payment', desc: prettyRefs(p.notes) || 'Payment received', debit: 0, credit: Number(p.amount) || 0, paymentDetail: p });
    });
    (customerDetails.returns || []).forEach((r) => {
      rows.push({ date: new Date(r.date_returned || r.date_created), type: 'Return', desc: r.sale_id ? `Return — ${formatInvoiceId(r.sale_id, (customerDetails.sales || []).find((s) => Number(s.id) === Number(r.sale_id))?.date_created || r.date_returned || r.date_created)}` : 'Item Return', debit: 0, credit: Number(r.total_returned) || 0 });
    });
    rows.sort((a, b) => a.date.getTime() - b.date.getTime());
    let balance = 0;
    const withBalance = rows.map(row => {
      balance += row.debit - row.credit;
      return { ...row, balance: Math.max(0, balance) };
    });
    return withBalance; // oldest-first: balance increases with loans, decreases with payments
  }, [customerDetails]);

  const HISTORY_PAGE_SIZE = 20;
  const historyTotalPages = Math.max(1, Math.ceil(filteredAdvancedHistory.length / HISTORY_PAGE_SIZE));
  const pagedAdvancedHistory = useMemo(() => {
    const safePage = Math.min(historyPage, historyTotalPages);
    const start = (safePage - 1) * HISTORY_PAGE_SIZE;
    return filteredAdvancedHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredAdvancedHistory, historyPage, historyTotalPages]);

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="h-full flex gap-5">
      {ConfirmDialog}{/* M-8 */}

      {/* ════════════════ LEFT: Customer List ════════════════ */}
      <div className={cn('flex-1 flex flex-col min-w-0 rounded-[1rem] border border-border/50 bg-card shadow-xs overflow-hidden', selectedCustomer && 'max-lg:hidden')}>

        {/* Header */}
        <div className="px-6 pt-6 pb-5 border-b border-border/40 bg-card">
          <motion.div custom={0} variants={fadeUp} initial="hidden" animate="visible" className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="p-2.5 rounded-[0.75rem] bg-blue-500/10 border border-blue-500/15">
                  <Users size={18} className="text-blue-500" />
                </div>
                <h1 className="text-2xl font-black tracking-tight">Customers</h1>
              </div>
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest ml-[52px]">
                {(customerTotal ?? customers.length).toLocaleString('en-PK')} total customers
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
              <input ref={importFileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportFile} />
              <Button
                variant="outline"
                onClick={() => { resetImport(); setShowImportDialog(true); }}
                className="gap-2 shadow-xs h-10 px-4 rounded-[0.75rem]"
              >
                <Upload size={15} /> Import Excel
              </Button>
              <Button
                variant="outline"
                onClick={() => setRemindersFor('all')}
                className="relative gap-2 shadow-xs h-10 px-4 rounded-[0.75rem] border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/8"
              >
                <Bell size={15} /> Reminders
                {openReminderCount > 0 && (
                  <span className="ml-0.5 min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">{openReminderCount}</span>
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => { setShowRouteBook(true); loadLocations(); }}
                className="gap-2 shadow-xs h-10 px-4 rounded-[0.75rem] border-violet-500/30 text-violet-600 dark:text-violet-400 hover:bg-violet-500/8"
              >
                <Route size={15} /> Route Book
              </Button>
              <Button
                onClick={() => { setCurrent({ name: '', phone: '', email: '', address: '' }); setIsEditing(false); setShowDialog(true); }}
                className="gap-2 shadow-xs h-10 px-4 rounded-[0.75rem]"
              >
                <Plus size={16} /> New Customer
              </Button>
            </div>
          </motion.div>

          <motion.div custom={1} variants={fadeUp} initial="hidden" animate="visible" className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <Input
              placeholder="Search by name or phone..."
              className="pl-10 h-11 bg-background border-border/60 rounded-[0.75rem] text-sm shadow-xs"
              value={searchTerm}
              onChange={(e) => handleSearch(e.target.value)}
            />
            {isSearching && <SearchSpinner className="right-3.5 top-3 absolute" />}
          </motion.div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="divide-y divide-border/30">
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
          ) : customers.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-4 text-muted-foreground">
              <Users size={52} className="opacity-15" />
              <div className="text-center">
                <p className="font-semibold text-sm">No customers yet</p>
                <p className="text-xs mt-1 opacity-70">Click "New Customer" to get started</p>
              </div>
            </div>
          ) : (
            <div>
              {visibleCustomers.map((c, i) => (
                <motion.div
                  key={c.id}
                  custom={i}
                  variants={fadeUp}
                  initial="hidden"
                  animate="visible"
                  onClick={() => setDetailCustomerId(c.id ?? null)}
                  className={cn(
                    'group flex items-center px-5 max-sm:px-3 py-4 max-sm:py-3 cursor-pointer transition-all duration-200 border-b border-border/30 last:border-none',
                    'hover:bg-muted/25',
                    detailCustomerId === c.id
                      ? 'bg-primary/5 border-l-[3px] border-l-primary pl-[17px]'
                      : 'border-l-[3px] border-l-transparent'
                  )}
                >
                  <div className="flex items-center gap-3.5 max-sm:gap-2.5 min-w-0 flex-1">
                    <Avatar name={c.name} size="md" />
                    <div className="min-w-0">
                      <h4 className="font-bold text-[15px] max-sm:text-sm truncate max-sm:line-clamp-2 max-sm:whitespace-normal">{c.name}</h4>
                      {c.phone && (
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                          <Phone size={11} /> {c.phone}
                        </span>
                      )}
                    </div>
                  </div>
                  {((Number(c.balance || 0) + Number(c.khata_balance || 0)) > 0.5) && (
                    <div className="mx-3 max-sm:mx-1 shrink-0">
                      <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 max-sm:px-2 py-1 rounded-full whitespace-nowrap">
                        PKR {Math.round(Number(c.balance || 0) + Number(c.khata_balance || 0)).toLocaleString('en-PK')}<span className="max-sm:hidden"> pending</span>
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-1 shrink-0">
                    <HoverTip text="Edit customer">
                      <Button
                        variant="ghost" size="icon"
                        className="h-8 w-8 rounded-[0.75rem] hover:text-primary hover:bg-primary/10 max-sm:hidden"
                        onClick={(e) => { e.stopPropagation(); setCurrent({ ...c }); setIsEditing(true); setShowDialog(true); }}
                      >
                        <Pencil size={14} />
                      </Button>
                    </HoverTip>
                    <div onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-[0.75rem] hover:bg-muted">
                            <MoreVertical size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onSelect={() => openCustomer(c)}>
                            <Eye size={13} className="mr-2" /> Quick View (Sidebar)
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => { setCurrent({ ...c }); setIsEditing(true); setShowDialog(true); }}>
                            <Pencil size={13} className="mr-2" /> Edit Customer
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => handleDelete(null, c.id, c.name)}
                          >
                            <Trash2 size={13} className="mr-2" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <ArrowRight size={16} className={cn('ml-1 transition-colors max-sm:hidden', detailCustomerId === c.id ? 'text-primary' : 'text-muted-foreground/30')} />
                  </div>
                </motion.div>
              ))}
              <LoadMoreButton hasMore={hasMore} onLoadMore={loadMore} showing={showing} total={total} />
              {customerHasMore && !hasMore && (
                <div className="pt-1 pb-3 flex justify-center">
                  <button
                    className="text-xs text-primary hover:underline font-medium"
                    onClick={() => loadCustomers(searchTerm, customerPage + 1, true)}
                  >
                    Load more from server
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ════════════════ RIGHT: Customer Detail Panel ════════════════ */}
      <AnimatePresence>
        {selectedCustomer && (
          <motion.div
            key="detail-panel"
            variants={slideIn}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="w-full lg:w-[340px] lg:min-w-[300px] lg:max-w-[430px] xl:w-[430px] shrink-0 flex flex-col rounded-[1rem] border border-border/50 bg-card shadow-xs overflow-hidden"
          >
            {/* Panel Header */}
            <div className="relative border-b border-border/40 bg-card">
              {/* Gradient accent bar */}
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-blue-500 via-violet-500 to-blue-400" />

              <div className="px-5 pt-7 pb-5">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={selectedCustomer.name} size="lg" />
                    <div>
                      <h2 className="text-lg font-black leading-tight">{selectedCustomer.name}</h2>
                      <div className="flex flex-col gap-0.5 mt-1">
                        {selectedCustomer.phone && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Phone size={11} /> {selectedCustomer.phone}
                          </span>
                        )}
                        {selectedCustomer.address && (
                          <span className="text-xs text-muted-foreground truncate max-w-[200px]">{selectedCustomer.address}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" className="rounded-[0.75rem] h-8 w-8 shrink-0" onClick={closeCustomer}>
                    <X size={16} />
                  </Button>
                </div>

                {/* Two by two: four buttons in one row ran past the panel's edge */}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    className="flex-1 gap-2 h-9 rounded-[0.75rem] bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                    onClick={() => sendWhatsApp()}
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 gap-2 h-9 rounded-[0.75rem]"
                    onClick={() => navigate(`/sales`)}
                  >
                    <ShoppingBag size={14} /> New Sale
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 gap-2 h-9 rounded-[0.75rem] border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/30"
                    onClick={() => setShowCustomBillsPanel(true)}
                  >
                    <Wallet size={12} /> Custom Bills
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 gap-2 h-9 rounded-[0.75rem]"
                    onClick={() => selectedCustomer?.id && setRemindersFor({ id: selectedCustomer.id, name: selectedCustomer.name, balance: customerDetails?.balance || 0 })}
                  >
                    <Bell size={13} /> Reminders
                    {customerReminderCount > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">{customerReminderCount}</span>}
                  </Button>
                </div>
              </div>
            </div>

            {/* Panel Content */}
            <div className="flex-1 overflow-y-auto">
              {!customerDetails ? (
                <div className="flex h-full min-h-[400px] items-center justify-center">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-16 h-16 rounded-[1rem] bg-primary/10 border border-primary/20 flex items-center justify-center">
                      <RefreshCw size={26} className="animate-spin text-primary" />
                    </div>
                    <p className="text-sm font-semibold">Loading details...</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col">

                  {/* ── Summary Stats ── */}
                  <div className="p-5 border-b border-border/30">
                    {/* Summary filter controls */}
                    <div className="flex items-center gap-2 mb-4 flex-wrap">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mr-1">Period</p>
                      <Select value={summaryDateFilter} onValueChange={(v) => setSummaryDateFilter(v)}>
                        <SelectTrigger className="h-7 w-[120px] text-[11px] rounded-lg border-border/60">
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
                          <SelectTrigger className="h-7 w-[130px] text-[11px] rounded-lg border-border/60">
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
                          <DatePickerInput className="h-7 text-[11px] w-32 rounded-lg" value={summaryFrom} onChange={(__dv) => {
                            const v = __dv;
                            if (summaryTo && v > summaryTo) { addNotification('Date Range', 'Start date cannot be after end date.', 'warning'); return; }
                            setSummaryFrom(v);
                          }} />
                          <DatePickerInput className="h-7 text-[11px] w-32 rounded-lg" value={summaryTo} onChange={(__dv) => {
                            const v = __dv;
                            if (summaryFrom && v < summaryFrom) { addNotification('Date Range', 'End date cannot be before start date.', 'warning'); return; }
                            setSummaryTo(v);
                          }} />
                        </>
                      )}
                    </div>

                    {/* KPI cards */}
                    <div className="grid grid-cols-3 gap-2.5 mb-3">
                      <div className="relative overflow-hidden rounded-[0.75rem] border border-blue-500/15 bg-card p-3">
                        <div className="absolute inset-0 bg-gradient-to-br from-blue-500/6 via-transparent to-transparent opacity-70" />
                        <div className="relative z-10">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1">Purchased</p>
                          <p className="text-sm font-bold tracking-tight text-blue-600">{fmtPKR(summaryStats.totalTaken)}</p>
                        </div>
                      </div>
                      <div className="relative overflow-hidden rounded-[0.75rem] border border-emerald-500/15 bg-card p-3">
                        <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/6 via-transparent to-transparent opacity-70" />
                        <div className="relative z-10">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1">Paid</p>
                          <p className="text-sm font-bold tracking-tight text-emerald-600">{fmtPKR(summaryStats.totalPaid)}</p>
                        </div>
                      </div>
                      <div className="relative overflow-hidden rounded-[0.75rem] border border-amber-500/15 bg-card p-3">
                        <div className="absolute inset-0 bg-gradient-to-br from-amber-500/6 via-transparent to-transparent opacity-70" />
                        <div className="relative z-10">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1">Returned</p>
                          <p className="text-sm font-bold tracking-tight text-amber-600">-{fmtPKR(summaryStats.totalReturned)}</p>
                        </div>
                      </div>
                    </div>

                    {/* Net Balance — invoice debt + open khata combined */}
                    {(() => {
                      const totalOwed = (customerDetails.balance || 0) + panelKhataBalance;
                      return (
                        <div className={cn(
                          'flex items-center justify-between rounded-[0.75rem] px-4 py-3 border',
                          totalOwed > 0
                            ? 'bg-rose-500/5 border-rose-500/20'
                            : 'bg-emerald-500/5 border-emerald-500/20'
                        )}>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Total Balance Due</p>
                            <Badge className={cn(
                              'mt-1 text-[10px] border-none font-semibold',
                              totalOwed > 0 ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-white'
                            )}>
                              {totalOwed > 0 ? 'Unpaid' : 'Settled'}
                            </Badge>
                          </div>
                          {totalOwed > 0 ? (
                            <span className="text-xl font-black text-rose-500">{fmtPKR(totalOwed)}</span>
                          ) : (
                            <span className="text-sm font-black text-emerald-600">Fully Settled ✓</span>
                          )}
                        </div>
                      );
                    })()}

                    {/* Total Owed Breakdown — Sales Loans + Custom Bills */}
                    {((customerDetails.balance || 0) > 0 || panelKhataBalance > 0) && (
                      <div className="mt-3 rounded-[0.75rem] border border-border overflow-hidden">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground px-3 pt-2.5 pb-1.5 border-b border-border/60 bg-muted/30">
                          Total Owed Breakdown
                        </p>
                        {/* Sales Loans row */}
                        <div className="flex items-center justify-between px-3 py-2 border-b border-border/60">
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <CreditCard size={11} className="text-rose-500 shrink-0" />
                            <span>Sales Loans (Qaraz)</span>
                          </div>
                          <span className={cn('text-[11px] font-bold', (customerDetails.balance || 0) > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>
                            {fmtPKR(customerDetails.balance || 0)}
                          </span>
                        </div>
                        {/* Custom Bills row */}
                        <div className="flex items-center justify-between px-3 py-2 border-b border-border/60">
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <BookOpen size={11} className="text-orange-500 shrink-0" />
                            <span>Custom Bills (Khata)</span>
                          </div>
                          <span className={cn('text-[11px] font-bold', panelKhataBalance > 0 ? 'text-orange-600 dark:text-orange-400' : 'text-muted-foreground')}>
                            {fmtPKR(panelKhataBalance)}
                          </span>
                        </div>
                        {/* Grand Total row */}
                        <div className={cn(
                          'flex items-center justify-between px-3 py-2.5',
                          ((customerDetails.balance || 0) + panelKhataBalance) > 0.5 ? 'bg-rose-500/8' : 'bg-emerald-500/8'
                        )}>
                          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide">
                            <AlertTriangle size={11} className={cn('shrink-0', ((customerDetails.balance || 0) + panelKhataBalance) > 0.5 ? 'text-rose-500' : 'text-emerald-500')} />
                            <span className={((customerDetails.balance || 0) + panelKhataBalance) > 0.5 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}>
                              Total Owed
                            </span>
                          </div>
                          <span className={cn(
                            'text-sm font-black',
                            ((customerDetails.balance || 0) + panelKhataBalance) > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                          )}>
                            {fmtPKR((customerDetails.balance || 0) + panelKhataBalance)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ── Action Buttons ── */}
                  <div className="px-5 py-4 border-b border-border/30 flex flex-col gap-2.5">
                    {((customerDetails.balance || 0) + panelKhataBalance > 0) && (
                      <Button
                        className="w-full gap-2 h-10 rounded-[0.75rem] bg-emerald-600 hover:bg-emerald-700 shadow-xs"
                        onClick={() => setShowSmartPay(true)}
                      >
                        <CreditCard size={15} />
                        Record Payment
                        <Badge variant="secondary" className="ml-auto text-[10px] bg-white/20 text-white border-none">
                          {fmtPKR((customerDetails.balance || 0) + panelKhataBalance)}
                        </Badge>
                      </Button>
                    )}
                    {panelKhataBalance > 0 && (
                      <Button
                        variant="outline"
                        className="w-full gap-2 h-10 rounded-[0.75rem] shadow-xs"
                        onClick={() => setShowCustomBillsPanel(true)}
                      >
                        <BookOpen size={15} className="text-amber-500" />
                        Manage Custom Bills
                        <Badge variant="secondary" className="ml-auto text-[10px] font-bold">
                          {fmtPKR(panelKhataBalance)}
                        </Badge>
                      </Button>
                    )}
                    <Button
                      className="w-full gap-2 h-10 rounded-[0.75rem] shadow-xs"
                      onClick={() => setHistoryModalOpen(true)}
                    >
                      <History size={15} />
                      Advanced History
                      <Badge variant="secondary" className="ml-auto text-[10px] bg-white/20 text-white border-none">
                        {filteredAdvancedHistory.length}
                      </Badge>
                    </Button>
                    <Button
                      className="w-full gap-2 h-10 rounded-[0.75rem] bg-blue-600 hover:bg-blue-700 shadow-xs"
                      onClick={() => { if (selectedCustomer?.id) setDetailCustomerId(selectedCustomer.id); }}
                    >
                      <Download size={15} />
                      Export Statement PDF
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full gap-2 h-9 rounded-[0.75rem] text-xs text-orange-600 border-orange-300 hover:bg-orange-50 dark:border-orange-700 dark:text-orange-400 dark:hover:bg-orange-900/20"
                      onClick={async () => {
                        const res = await api.consolidateCustomerPayments();
                        if (res?.success) {
                          addNotification('Repair Done', `Consolidated ${res.groupsConsolidated} split payment group(s).`, 'success');
                          if (selectedCustomer?.id) await loadCustomerDetails(selectedCustomer.id);
                        } else {
                          addNotification('Error', res?.error || 'Repair failed', 'error');
                        }
                      }}
                    >
                      <Wrench size={13} />
                      Repair Split Payments
                    </Button>
                  </div>

                  <SmartPayDialog
                    open={showSmartPay}
                    onClose={() => setShowSmartPay(false)}
                    title={`Record Payment — ${selectedCustomer?.name}`}
                    totalBalance={(customerDetails?.balance || 0) + panelKhataBalance}
                    outstanding={smartPayOutstanding}
                    onSubmit={handleSmartPay}
                  />

                  {/* ── Transaction Tabs ── */}
                  <div className="p-5">
                    <Tabs defaultValue="tx-history">
                      <TabsList className="w-full grid grid-cols-3 mb-4 h-10 rounded-[0.75rem]">
                        <TabsTrigger value="tx-history" className="rounded-lg text-xs font-semibold">Transactions</TabsTrigger>
                        <TabsTrigger value="ledger" className="rounded-lg text-xs font-semibold">Ledger</TabsTrigger>
                        <TabsTrigger value="activity-log" className="rounded-lg text-xs font-semibold">Activity Log</TabsTrigger>
                      </TabsList>

                      {/* ── Transactions Tab ── */}
                      <TabsContent value="tx-history">
                        <div className="flex items-center justify-between mb-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Transaction History</p>
                          <Badge variant="secondary" className="text-[10px]">{historyLogs.length} entries</Badge>
                        </div>
                        <div className="flex flex-col gap-3">
                          {historyLogs.length === 0 ? (
                            <div className="py-10 text-center border border-dashed border-border/60 rounded-[0.75rem] bg-muted/5">
                              <History size={28} className="mx-auto opacity-15 mb-3" />
                              <p className="text-sm text-muted-foreground font-medium">No activity found.</p>
                            </div>
                          ) : (
                            visibleHistory.map((item, idx) => {
                              if (item.type === 'SALE') {
                                const s = item;
                                return (
                                  <motion.div
                                    key={`s-${s.id}`}
                                    custom={idx}
                                    variants={fadeUp}
                                    initial="hidden"
                                    animate="visible"
                                    className="rounded-[0.75rem] border border-border/50 bg-card overflow-hidden shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-300"
                                  >
                                    {/* Sale card top accent */}
                                    <div className="h-[2px] bg-gradient-to-r from-blue-500 to-violet-500" />

                                    {/* Sale card header */}
                                    <div className="px-4 pt-3 pb-2.5 flex justify-between items-start border-b border-border/30">
                                      <div>
                                        <div className="flex items-center gap-2 mb-0.5">
                                          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">{formatInvoiceId(s.id, s.date_created)}</span>
                                          {s.status === 'Cancelled' ? (
                                            <Badge className="bg-slate-500 text-white text-[10px] py-0.5 h-5 border-none font-semibold">Cancelled</Badge>
                                          ) : s.status === 'Returned' || s.amountReturned > 0 ? (
                                            <Badge className="bg-amber-500 text-white text-[10px] py-0.5 h-5 border-none font-semibold">Returned</Badge>
                                          ) : Math.round(s.remaining) <= 0 ? (
                                            <Badge className="bg-emerald-500 text-white text-[10px] py-0.5 h-5 border-none font-semibold">Settled</Badge>
                                          ) : s.amountPaid > 0 ? (
                                            <Badge className="bg-amber-500 text-white text-[10px] py-0.5 h-5 border-none font-semibold">Partial</Badge>
                                          ) : (
                                            <Badge className="bg-rose-500 text-white text-[10px] py-0.5 h-5 border-none font-semibold">Pending</Badge>
                                          )}
                                        </div>
                                        <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                                          <Calendar size={10} />
                                          {new Date(s.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </span>
                                      </div>
                                      <Button
                                        variant="ghost" size="icon"
                                        className="h-7 w-7 rounded-lg hover:bg-blue-500/10 hover:text-blue-600"
                                        onClick={() => openSaleDetail(s)}
                                      >
                                        <Eye size={13} />
                                      </Button>
                                    </div>

                                    {/* Sale card body */}
                                    <div className="px-4 py-3 space-y-3">
                                      <div className="grid grid-cols-3 gap-1.5">
                                        <div className="bg-muted/20 rounded-lg p-2 text-center">
                                          <p className="text-[10px] text-muted-foreground uppercase font-bold mb-0.5">Total</p>
                                          <p className="text-xs font-bold">{fmtPKR(Math.max(0, (Number(s.total) || 0) - (Number(s.amountReturned) || 0)))}</p>
                                        </div>
                                        <div className="bg-emerald-500/5 rounded-lg p-2 text-center border border-emerald-500/10">
                                          <p className="text-[10px] text-muted-foreground uppercase font-bold mb-0.5">Paid</p>
                                          <p className="text-xs font-bold text-emerald-600">{fmtPKR(s.amountPaid)}</p>
                                        </div>
                                        <div className={cn('rounded-lg p-2 text-center', Math.round(s.remaining) > 0 ? 'bg-rose-500/5 border border-rose-500/10' : 'bg-muted/20')}>
                                          <p className="text-[10px] text-muted-foreground uppercase font-bold mb-0.5">Balance</p>
                                          <p className={cn('text-xs font-black', Math.round(s.remaining) > 0 ? 'text-rose-500' : 'text-emerald-600')}>
                                            {fmtPKR(Math.max(0, Math.round(s.remaining)))}
                                          </p>
                                        </div>
                                      </div>

                                      {/* Payment progress bar */}
                                      {s.status !== 'Cancelled' && (() => {
                                        const paid = Number(s.amountPaid) || 0;
                                        const total = Math.max(0.01, (Number(s.total) || 0) - (Number(s.amountReturned) || 0));
                                        const progress = Math.min(100, Math.round((paid / total) * 100));
                                        return (
                                          <div>
                                            <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                                              <div
                                                className={cn(
                                                  'h-full rounded-full transition-all duration-700',
                                                  progress >= 100 ? 'bg-emerald-500' : progress > 0 ? 'bg-amber-500' : 'bg-rose-500'
                                                )}
                                                style={{ width: `${progress}%` }}
                                              />
                                            </div>
                                            <p className="text-[10px] text-muted-foreground/60 mt-1">{progress}% paid</p>
                                          </div>
                                        );
                                      })()}

                                      {s.items?.length > 0 && (
                                        <div className="text-[11px] text-muted-foreground bg-muted/20 px-2.5 py-2 rounded-lg border border-border/30">
                                          <p className="font-bold mb-0.5 flex items-center gap-1 text-foreground/70">
                                            <Layers size={10} /> Items:
                                          </p>
                                          <p className="line-clamp-2 leading-relaxed">
                                            {s.items.map((item) => `${item.product_name} ×${item.quantity}`).join(', ')}
                                          </p>
                                        </div>
                                      )}

                                      <div className="flex gap-1.5 pt-0.5">
                                        {s.status !== 'Cancelled' && s.remaining > 0.1 && (
                                          <QuickPaymentInput sale={s} onPay={(amt) => handleAddPayment(s.id, amt)} />
                                        )}
                                        {s.status !== 'Cancelled' && s.remaining > 0.1 && (
                                          <HoverTip text="Write off as discount">
                                            <Button
                                              variant="ghost" size="sm"
                                              className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-violet-500 hover:bg-violet-500/10"
                                              onClick={() => handleWriteOff(s.id, s.remaining)}
                                            >
                                              <Tag size={12} />
                                            </Button>
                                          </HoverTip>
                                        )}
                                        <HoverTip text="View details">
                                          <Button variant="outline" size="sm" className="h-8 w-8 p-0 rounded-lg" onClick={() => openSaleDetail(s)}>
                                            <Eye size={12} />
                                          </Button>
                                        </HoverTip>
                                        {s.status !== 'Cancelled' && (
                                          <HoverTip text="Cancel sale">
                                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10" onClick={() => handleCancelSale(s.id)}>
                                              <X size={12} />
                                            </Button>
                                          </HoverTip>
                                        )}
                                        <HoverTip text="WhatsApp">
                                          <Button size="sm" variant="outline" className="h-8 w-8 p-0 rounded-lg border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-900 dark:hover:bg-emerald-950" onClick={() => sendWhatsApp(s)}>
                                            <MessageCircle size={12} />
                                          </Button>
                                        </HoverTip>
                                        <HoverTip text="Print invoice">
                                          <Button size="sm" variant="outline" className="h-8 w-8 p-0 rounded-lg border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-900 dark:hover:bg-blue-950" onClick={() => printSaleInvoice(s)}>
                                            <Printer size={12} />
                                          </Button>
                                        </HoverTip>
                                      </div>
                                    </div>
                                  </motion.div>
                                );
                              } else if (item.type === 'PAYMENT') {
                                return (
                                  <motion.div
                                    key={`pay-${item.id}-${idx}`}
                                    custom={idx}
                                    variants={fadeUp}
                                    initial="hidden"
                                    animate="visible"
                                    className="rounded-[0.75rem] border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 flex justify-between items-center group hover:border-emerald-500/30 transition-colors"
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-[0.75rem] bg-emerald-500/15 flex items-center justify-center text-emerald-600 shrink-0">
                                        <CheckCircle2 size={14} />
                                      </div>
                                      <div>
                                        <p className="text-[11px] font-black uppercase text-emerald-700 dark:text-emerald-400">Payment Collected</p>
                                        <p className="text-[10px] text-muted-foreground">{new Date(item.date).toLocaleString()}</p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">{fmtPKR(item.amount)}</span>
                                      <Button
                                        variant="ghost" size="icon"
                                        className="h-7 w-7 rounded-lg text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                                        onClick={() => handleDeletePayment(item.id)}
                                      >
                                        <Trash2 size={12} />
                                      </Button>
                                    </div>
                                  </motion.div>
                                );
                              } else if (item.type === 'RETURN') {
                                return (
                                  <motion.div
                                    key={`ret-${item.id}-${idx}`}
                                    custom={idx}
                                    variants={fadeUp}
                                    initial="hidden"
                                    animate="visible"
                                    className="rounded-[0.75rem] border border-amber-500/20 bg-amber-500/5 px-4 py-3 flex justify-between items-center"
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-[0.75rem] bg-amber-500/15 flex items-center justify-center text-amber-600 shrink-0">
                                        <Undo2 size={14} />
                                      </div>
                                      <div>
                                        <p className="text-[11px] font-black uppercase text-amber-700 dark:text-amber-400">Return</p>
                                        <p className="text-[10px] text-muted-foreground">{new Date(item.date).toLocaleString()}</p>
                                      </div>
                                    </div>
                                    <span className="text-sm font-black text-amber-700 dark:text-amber-400">-{fmtPKR(item.total)}</span>
                                  </motion.div>
                                );
                              }
                              return null;
                            })
                          )}
                        </div>

                        {hasMoreHistory && (
                          <Button
                            variant="ghost"
                            onClick={() => setHistoryVisible(v => v + HISTORY_PAGE)}
                            className="w-full text-xs text-primary mt-4 border border-dashed border-border/50 rounded-[0.75rem] h-10 hover:bg-primary/5"
                          >
                            <ChevronDown size={14} className="mr-1.5" />
                            Load more ({historyVisible} of {historyLogs.length})
                          </Button>
                        )}
                      </TabsContent>

                      {/* ── Ledger Tab ── */}
                      <TabsContent value="ledger">
                        {/* Current outstanding summary */}
                        <div className={`flex items-center justify-between mb-3 px-3 py-2 rounded-lg border ${(customerDetails?.balance || 0) > 0 ? 'bg-rose-500/5 border-rose-500/20' : 'bg-emerald-500/5 border-emerald-500/20'}`}>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground/70">Current Outstanding</p>
                          <span className={`text-sm font-bold ${(customerDetails?.balance || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {fmtPKR(Math.max(0, customerDetails?.balance || 0))}
                          </span>
                        </div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground/60">History (oldest → newest)</p>
                          <Badge variant="secondary" className="text-[10px]">{customerLedger.length} entries</Badge>
                        </div>
                        {customerLedger.length === 0 ? (
                          <div className="py-10 text-center border border-dashed border-border/60 rounded-[0.75rem] bg-muted/5">
                            <Layers size={28} className="mx-auto opacity-15 mb-3" />
                            <p className="text-sm text-muted-foreground font-medium">No transactions yet.</p>
                          </div>
                        ) : (
                          <div className="rounded-[0.75rem] border border-border/60 overflow-hidden">
                            {/* Header row */}
                            <div className="grid grid-cols-[1fr_52px_52px_70px] text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 bg-muted/30 px-3 py-2 border-b border-border/40">
                              <span>Details</span>
                              <span className="text-right">Dr (Loan)</span>
                              <span className="text-right">Cr (Paid)</span>
                              <span className="text-right">Total After</span>
                            </div>
                            <div className="max-h-64 overflow-y-auto divide-y divide-border/40">
                              {customerLedger.map((row, idx) => (
                                <div
                                  key={idx}
                                  className={`grid grid-cols-[1fr_52px_52px_70px] px-3 py-2.5 text-xs items-start hover:bg-muted/20 transition-colors ${idx === customerLedger.length - 1 ? 'bg-muted/10' : ''} ${row.paymentDetail ? 'cursor-pointer' : ''}`}
                                  onClick={row.paymentDetail ? () => setPanelPaymentPopup(row.paymentDetail) : undefined}
                                >
                                  <div>
                                    <p className={`font-semibold ${row.type === 'Sale' ? 'text-rose-600 dark:text-rose-400' : row.type === 'WriteOff' ? 'text-violet-600 dark:text-violet-400' : row.type === 'Payment' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                                      {row.type === 'Sale' ? '↑ Loan Added' : row.type === 'WriteOff' ? '↓ Discount' : row.type === 'Payment' ? '↓ Paid' : '↓ Return'}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground/70 mt-0.5 truncate">{row.desc}</p>
                                    <p className="text-[10px] text-muted-foreground/60 mt-0.5">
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

                      {/* ── Activity Log Tab ── */}
                      <TabsContent value="activity-log">
                        <div className="flex items-center justify-between mb-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Activity Log</p>
                          <Badge variant="secondary" className="text-[10px]">{actionHistory.length} entries</Badge>
                        </div>
                        {actionHistory.length === 0 ? (
                          <div className="py-10 text-center border border-dashed border-border/60 rounded-[0.75rem] bg-muted/5">
                            <History size={28} className="mx-auto opacity-15 mb-3" />
                            <p className="text-sm text-muted-foreground font-medium">No history available yet.</p>
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {actionHistory.map((h) => (
                              <div key={`ch-${h.id}`} className="rounded-[0.75rem] border border-border/40 bg-muted/10 p-3 text-xs hover:bg-muted/20 transition-colors">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="font-bold text-[11px]">{h.type}</span>
                                  <span className="text-[10px] text-muted-foreground">{new Date(h.date).toLocaleString()}</span>
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  Amount: <span className="font-semibold text-foreground">{fmtPKR(h.amount || 0)}</span>
                                  {' · '} Related: {h.relatedType || '-'} #{h.relatedId || '-'}
                                  {' · '} Status: {h.status || 'COMPLETED'}
                                </div>
                                {h.notes && <div className="mt-1 text-[11px] text-muted-foreground italic">{h.notes}</div>}
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>
                    </Tabs>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════ Advanced History Modal ════════════════ */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-[min(1180px,96vw)] max-h-[92vh] overflow-hidden p-0 gap-0 rounded-[1rem] border-border/50">
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-blue-500 via-violet-500 to-blue-400 rounded-t-[1rem] z-10" />
          <DialogHeader className="border-b border-border/40 px-6 py-5 pr-14 pt-7">
            <DialogTitle className="flex items-center gap-2.5 text-lg font-black">
              <div className="p-2 rounded-[0.75rem] bg-blue-500/10 border border-blue-500/15">
                <History size={16} className="text-blue-500" />
              </div>
              Advanced History
            </DialogTitle>
            <DialogDescription className="text-xs mt-1">
              Search by invoice number, filter records, and expand sale rows for products, payments, and returns.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 overflow-y-auto space-y-4">
            {/* Filters */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_200px_200px] gap-2.5">
                <Input
                  value={historyQuery}
                  onChange={(e) => { setHistoryQuery(e.target.value); setHistoryPage(1); }}
                  placeholder="Search invoice #, product, notes, amount, reference..."
                  className="rounded-[0.75rem] h-10 border-border/60"
                />
                <Select value={historyDateFilter} onValueChange={(v) => { setHistoryDateFilter(v); setHistoryPage(1); }}>
                  <SelectTrigger className="rounded-[0.75rem] h-10 border-border/60"><SelectValue placeholder="Date range" /></SelectTrigger>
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
                  <SelectTrigger className="rounded-[0.75rem] h-10 border-border/60"><SelectValue placeholder="Status" /></SelectTrigger>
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
                <div className="grid grid-cols-2 gap-2.5">
                  <DatePickerInput value={historyFrom} onChange={(__dv) => {
                    const v = __dv;
                    if (historyTo && v > historyTo) { addNotification('Date Range', 'Start date cannot be after end date.', 'warning'); return; }
                    setHistoryFrom(v); setHistoryPage(1);
                  }} className="rounded-[0.75rem] h-10 border-border/60" />
                  <DatePickerInput value={historyTo} onChange={(__dv) => {
                    const v = __dv;
                    if (historyFrom && v < historyFrom) { addNotification('Date Range', 'End date cannot be before start date.', 'warning'); return; }
                    setHistoryTo(v); setHistoryPage(1);
                  }} className="rounded-[0.75rem] h-10 border-border/60" />
                </div>
              )}

              {/* Type filter pills */}
              <div className="flex flex-wrap gap-2">
                {(['all', 'Sales', 'Payments', 'Returns', 'Deleted Payments', 'Cancelled Bills']).map((t) => (
                  <button
                    key={t}
                    onClick={() => { setHistoryTypeFilter(t); setHistoryPage(1); }}
                    className={cn(
                      'text-[11px] font-semibold px-3 py-1.5 rounded-lg border transition-all duration-150',
                      historyTypeFilter === t
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-background border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Table */}
            <div className="rounded-[0.75rem] border border-border/50 overflow-hidden shadow-xs">
              <div className="max-h-[55vh] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted/30 z-10 backdrop-blur-xs">
                    <TableRow className="border-b border-border/40 hover:bg-transparent">
                      {['Date', 'Invoice Ref', 'Items', 'Total', 'Paid', 'Returned', 'Remaining', 'Status', 'Type'].map((h) => (
                        <TableHead key={h} className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground py-3">
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedAdvancedHistory.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center text-muted-foreground py-12">
                          <History size={32} className="mx-auto opacity-15 mb-3" />
                          <p className="text-sm font-medium">No records found for selected filters.</p>
                        </TableCell>
                      </TableRow>
                    ) : pagedAdvancedHistory.map((row) => (
                      <React.Fragment key={row.id}>
                        <TableRow
                          className={cn(
                            'border-b border-border/20 transition-colors',
                            row.rowKind === 'SALE' ? 'cursor-pointer hover:bg-muted/25' : 'hover:bg-muted/10'
                          )}
                          onClick={() => {
                            if (row.rowKind !== 'SALE') return;
                            setExpandedInvoiceIds((prev) => ({ ...prev, [row.invoiceId]: !prev[row.invoiceId] }));
                          }}
                        >
                          <TableCell className="text-[11px] whitespace-nowrap text-muted-foreground">{new Date(row.date).toLocaleString()}</TableCell>
                          <TableCell>
                            <div className="font-bold text-[12px] whitespace-nowrap">{row.displayRef || '-'}</div>
                            <div className="text-[10px] text-muted-foreground">{row.ref && row.ref !== row.displayRef ? row.ref : row.invoiceId ? `ID #${row.invoiceId}` : 'No linked invoice'}</div>
                          </TableCell>
                          <TableCell className="max-w-[220px]">
                            <div className="truncate text-[12px]">{row.itemsText || row.notes || '-'}</div>
                            {row.itemsCount ? <div className="text-[10px] text-muted-foreground">{row.itemsCount} item{row.itemsCount === 1 ? '' : 's'}</div> : null}
                          </TableCell>
                          <TableCell className="text-[12px] font-semibold">{fmtPKR(row.total || 0)}</TableCell>
                          <TableCell className="text-[12px] font-semibold text-emerald-600">{fmtPKR(row.paid || 0)}</TableCell>
                          <TableCell className="text-[12px] font-semibold text-amber-600">{fmtPKR(row.returned || 0)}</TableCell>
                          <TableCell className="text-[12px] font-semibold">{fmtPKR(Math.max(0, row.remaining || 0))}</TableCell>
                          <TableCell><Badge variant="outline" className={cn('whitespace-nowrap text-[10px]', statusBadgeClass(row.status))}>{row.status}</Badge></TableCell>
                          <TableCell><Badge variant="outline" className={cn('whitespace-nowrap text-[10px]', typeBadgeClass(row.rowKind))}>{row.rowKind.replace('_', ' ')}</Badge></TableCell>
                        </TableRow>
                        {row.rowKind === 'SALE' && expandedInvoiceIds[row.invoiceId] && (
                          <TableRow>
                            <TableCell colSpan={9} className="bg-muted/20 border-b border-border/20">
                              <div className="text-[11px] space-y-1.5 py-1 text-muted-foreground">
                                <div><span className="font-bold text-foreground">Products:</span> {(row.raw.items || []).map((i) => `${i.product_name} ×${i.quantity}`).join(', ') || 'No items'}</div>
                                <div><span className="font-bold text-foreground">Payment History:</span> {(row.raw.linkedPayments || []).map((p) => `${fmtPKR(p.amount)} (${new Date(p.date_added || p.date_created).toLocaleDateString()})`).join(', ') || 'None'}</div>
                                <div><span className="font-bold text-foreground">Returns:</span> {(row.raw.linkedReturns || []).map((r) => `${fmtPKR(r.total_returned)} (${new Date(r.date_created).toLocaleDateString()})`).join(', ') || 'None'}</div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between px-4 py-3 border-t border-border/30 bg-muted/10">
                <span className="text-[11px] text-muted-foreground font-medium">
                  Page {Math.min(historyPage, historyTotalPages)} of {historyTotalPages}
                  <span className="ml-2 text-muted-foreground/60">({filteredAdvancedHistory.length} records)</span>
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" disabled={historyPage <= 1} onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}>← Prev</Button>
                  <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" disabled={historyPage >= historyTotalPages} onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}>Next →</Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════════════════ Sale Detail Modal ════════════════ */}
      {selectedSale && createPortal(
        <div
          className="fixed inset-0 z-[9999] overflow-y-auto flex min-h-full items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSelectedSale(null)}
        >
          <div
            className="w-full max-w-lg animate-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}
          >
            <div className="rounded-[1rem] border border-border/50 bg-card shadow-2xl overflow-hidden">
              <div className="h-[3px] bg-gradient-to-r from-blue-500 via-violet-500 to-blue-400" />

              {/* Header */}
              <div className="px-6 py-5 border-b border-border/40 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-1">
                    <div className="p-2 rounded-[0.75rem] bg-blue-500/10 border border-blue-500/15">
                      <Receipt size={15} className="text-blue-500" />
                    </div>
                    <h2 className="text-base font-black">{formatInvoiceId(selectedSale.id, selectedSale.date_created)}</h2>
                    {selectedSale.status === 'Cancelled' && (
                      <Badge className="bg-slate-500 text-white text-[10px]">Cancelled</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 ml-[42px]">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Calendar size={11} />
                      {new Date(selectedSale.date_created).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                    {selectedSale.payment_method && (
                      <Badge variant="outline" className="text-[10px] h-5">{selectedSale.payment_method}</Badge>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-muted-foreground uppercase font-bold mb-0.5">Grand Total</div>
                  <div className="text-2xl font-black text-rose-500">{fmtPKR(Math.max(0, (Number(selectedSale.total) || 0) - (Number(selectedSale.amountReturned) || 0)))}</div>
                  {(Number(selectedSale.amountReturned) || 0) > 0.1 && (
                    <div className="text-[10px] text-amber-500 font-bold mt-0.5">Returned: {fmtPKR(selectedSale.amountReturned)}</div>
                  )}
                  {Math.max(0, Number(selectedSale.remaining) || 0) > 0.1 && (
                    <div className="text-[10px] text-amber-600 font-bold mt-0.5">Due: {fmtPKR(selectedSale.remaining)}</div>
                  )}
                </div>
              </div>

              {/* Content */}
              <div className="max-h-[55vh] overflow-y-auto">
                {/* Payment history */}
                <div className="px-5 py-4 bg-emerald-500/5 border-b border-emerald-500/15">
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
                    <History size={12} /> Payment Logs
                  </h4>
                  {(selectedSale.linkedPayments || []).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic">No payments collected for this bill yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(selectedSale.linkedPayments || []).map((pay) => (
                        <div key={pay.id} className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-lg border border-border/50 shadow-xs text-xs group hover:border-rose-300 transition-colors">
                          <CheckCircle2 size={12} className="text-emerald-500" />
                          <span className="font-bold">{fmtPKR(pay.amount)}</span>
                          <span className="text-[10px] text-muted-foreground border-l pl-2">{new Date(pay.date_added || pay.date_created).toLocaleDateString()}</span>
                          <button onClick={() => handleDeletePayment(pay.id)} className="ml-1 text-rose-500 hover:scale-110 transition-transform p-0.5" title="Undo Payment">
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Items */}
                {saleItemsLoading ? (
                  <div className="flex items-center justify-center py-10 gap-3 text-muted-foreground">
                    <RefreshCw size={18} className="animate-spin" />
                    <span className="text-sm">Loading items...</span>
                  </div>
                ) : saleItems.length === 0 ? (
                  <div className="py-10 text-center text-muted-foreground">
                    <Layers size={32} className="mx-auto opacity-15 mb-3" />
                    <p className="text-sm">No item breakdown found for this sale.</p>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/20 border-b border-border/30 sticky top-0">
                      <tr>
                        {['#', 'Item', 'Qty', 'Unit Price', 'Subtotal'].map((h, i) => (
                          <th key={h} className={cn('py-2.5 px-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground', i > 1 && 'text-right')}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {saleItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-muted/25 transition-colors">
                          <td className="py-2.5 px-3 text-[11px] text-muted-foreground">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-[12px]">{item.product_name || item.name || 'Unknown Item'}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px]">{item.quantity}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px] text-muted-foreground">{fmtPKR(item.price)}</td>
                          <td className="py-2.5 px-3 text-right font-black text-[12px] text-blue-600">{fmtPKR(item.price * item.quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-border/40 bg-muted/10">
                      {Number(selectedSale.discount) > 0 && (
                        <tr>
                          <td colSpan={4} className="py-2 px-3 text-[11px] text-muted-foreground">Discount</td>
                          <td className="py-2 px-3 text-right text-[11px] text-emerald-600 font-semibold">−{fmtPKR(selectedSale.discount)}</td>
                        </tr>
                      )}
                      <tr>
                        <td colSpan={4} className="py-3 px-3 font-bold text-sm">Grand Total</td>
                        <td className="py-3 px-3 text-right font-black text-base text-rose-500">{fmtPKR(Math.max(0, (Number(selectedSale.total) || 0) - (Number(selectedSale.amountReturned) || 0)))}</td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-4 border-t border-border/40 bg-card flex flex-col gap-2.5">
                <div className="flex gap-2.5">
                  <Button variant="outline" className="flex-1 h-10 rounded-[0.75rem]" onClick={() => setSelectedSale(null)}>Close</Button>
                  <Button
                    className="flex-1 h-10 rounded-[0.75rem] gap-2 bg-amber-500 hover:bg-amber-600 shadow-xs shadow-amber-500/20"
                    disabled={selectedSale.status === 'Cancelled' || selectedSale.status === 'Returned'}
                    onClick={() => {
                      const initialQtys = {};
                      saleItems.forEach(item => { initialQtys[item.product_id] = ''; });
                      setReturnQuantities(initialQtys);
                      setReturnReason('');
                      setReturnModalOpen(true);
                    }}
                  >
                    <Undo2 size={15} /> Return Items
                  </Button>
                </div>
                {/* Print options */}
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70">Print Options</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => api.printInvoice(buildSaleReceiptHtml(selectedSale, saleItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                  >
                    <Printer size={12} /> Direct Print
                  </button>
                  <button
                    onClick={() => api.printViaElectronDialog?.(buildSaleReceiptHtml(selectedSale, saleItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors"
                  >
                    <Monitor size={12} /> System Dialog
                  </button>
                  <button
                    onClick={() => api.printViaBrowser(buildSaleReceiptHtml(selectedSale, saleItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-600 text-xs font-semibold hover:bg-purple-500/20 transition-colors"
                  >
                    <Globe size={12} /> Browser
                  </button>
                  <button
                    onClick={() => api.saveInvoicePdf(buildSaleReceiptHtml(selectedSale, saleItems))}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/30 text-green-600 text-xs font-semibold hover:bg-green-500/20 transition-colors"
                  >
                    <FileText size={12} /> Save PDF
                  </button>
                </div>
                {selectedCustomer?.phone && (
                  <button
                    onClick={() => {
                      const phone = (selectedCustomer.phone || '').replace(/\D/g, '');
                      const intl = phone.startsWith('92') ? phone : phone.startsWith('0') ? '92' + phone.slice(1) : '92' + phone;
                      const fmtAmt = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
                      const fmtD   = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
                      const today  = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
                      const remaining   = Math.max(0, Number(selectedSale.remaining) || 0);
                      const totalTaken  = customerDetails?.totalTaken || 0;
                      const totalPaid0  = customerDetails?.totalPaid  || 0;
                      const totalRet0   = customerDetails?.totalReturned || 0;
                      const khataAmt    = panelKhataEntries.filter((k) => k.status !== 'closed').reduce((s, k) => s + khataGross(k), 0);
                      const totalPending = Math.max(0, totalTaken + khataAmt - totalPaid0 - totalRet0);
                      const itemLines   = saleItems.map((i) => `  • ${i.product_name || 'Item'} × ${i.quantity}  ${fmtAmt((i.price ?? 0) * (i.quantity ?? 1))}`).join('\n');
                      const lines = [
                        `*Invoice Receipt — ${shopName}*`,
                        `Date: ${today}`,
                        ``,
                        `Dear *${selectedCustomer.name}*,`,
                        ``,
                        `*Total Pending Balance: ${fmtAmt(totalPending)}*`,
                        ...(khataAmt > 0.5 ? [`  (Includes custom bills: ${fmtAmt(khataAmt)})`] : []),
                        ``,
                        `━━ This Invoice ━━`,
                        `Invoice:      ${formatInvoiceId(selectedSale.id, selectedSale.date_created)}`,
                        `Date:         ${fmtD(selectedSale.date_created)}`,
                        ``,
                        itemLines,
                        ``,
                        `Bill Amount:  ${fmtAmt(selectedSale.total)}`,
                        `Amount Paid:  ${fmtAmt(Number(selectedSale.amountPaid) || 0)}`,
                        `*Remaining:   ${fmtAmt(remaining)}*`,
                        ``,
                        remaining > 0 ? `Kindly clear the outstanding balance at your earliest convenience.` : `Thank you — this invoice is fully settled.`,
                        ``,
                        `— ${shopName}`,
                      ];
                      api.openExternalUrl(`https://wa.me/${intl}?text=${encodeURIComponent(lines.join('\n'))}`);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#25D366]/10 border border-[#25D366]/30 text-[#128C7E] dark:text-[#25D366] text-xs font-semibold hover:bg-[#25D366]/20 transition-colors"
                  >
                    <MessageCircle size={12} /> WhatsApp to Customer
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ════════════════ Add / Edit Customer Dialog ════════════════ */}
      <AnimatePresence>
        {showDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto flex min-h-full items-center justify-center p-4 bg-background/80 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-md"
            >
              <div className="rounded-[1rem] border border-border/50 bg-card shadow-2xl overflow-hidden">
                <div className="h-[3px] bg-gradient-to-r from-blue-500 via-violet-500 to-blue-400" />
                <form onSubmit={handleSubmit}>
                  <div className="px-6 py-5 border-b border-border/40">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-[0.75rem] bg-blue-500/10 border border-blue-500/15">
                        <Users size={16} className="text-blue-500" />
                      </div>
                      <div>
                        <h2 className="text-base font-black">{isEditing ? 'Edit Customer' : 'New Customer'}</h2>
                        <p className="text-xs text-muted-foreground">Enter contact details below.</p>
                      </div>
                    </div>
                  </div>

                  <div className="px-6 py-5 space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">
                        Full Name <span className="text-rose-500">*</span>
                      </label>
                      <Input
                        type="text"
                        required
                        maxLength={80}
                        value={current.name}
                        onChange={(e) => setCurrent({ ...current, name: e.target.value })}
                        placeholder="e.g. Ahmad Khan"
                        className="h-11 rounded-[0.75rem] border-border/60 bg-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">Phone Number</label>
                      <Input
                        type="tel"
                        maxLength={20}
                        value={current.phone || ''}
                        onChange={(e) => setCurrent({ ...current, phone: e.target.value })}
                        placeholder="0300-1234567"
                        className="h-11 rounded-[0.75rem] border-border/60 bg-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">Address</label>
                      <Input
                        type="text"
                        value={current.address || ''}
                        onChange={(e) => setCurrent({ ...current, address: e.target.value })}
                        placeholder="Shop 12, Main Bazar"
                        className="h-11 rounded-[0.75rem] border-border/60 bg-background"
                      />
                    </div>
                  </div>

                  <div className="px-6 py-4 border-t border-border/40 flex gap-3">
                    <Button type="button" variant="outline" className="flex-1 h-11 rounded-[0.75rem]" onClick={() => setShowDialog(false)}>Cancel</Button>
                    <Button type="submit" className="flex-1 h-11 rounded-[0.75rem] shadow-xs">
                      {isEditing ? 'Save Changes' : 'Create Customer'}
                    </Button>
                  </div>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════ Delete Customer Dialog ════════════════ */}
      {deleteDialog.open && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-md bg-card rounded-[1rem] shadow-2xl border border-border/60 overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b border-border/40">
              <div className="w-10 h-10 rounded-[0.75rem] bg-rose-500/10 flex items-center justify-center shrink-0">
                <Trash2 size={18} className="text-rose-500" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-foreground">Delete Customer</h3>
                <p className="text-[12px] text-muted-foreground truncate">{deleteDialog.customerName}</p>
              </div>
              <button onClick={() => setDeleteDialog(d => ({ ...d, open: false }))} disabled={deleteDialog.deleting} className="ml-auto p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-4">
              {deleteDialog.loading ? (
                <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
                  <RefreshCw size={16} className="animate-spin" />
                  <span className="text-sm">Loading customer history…</span>
                </div>
              ) : deleteDialog.summary && (
                <>
                  {/* History summary */}
                  {(deleteDialog.summary.salesCount > 0 || deleteDialog.summary.paymentsCount > 0 || deleteDialog.summary.khataCount > 0) ? (
                    <div className="rounded-[0.75rem] border border-amber-400/30 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-2">
                      <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-semibold text-sm">
                        <AlertTriangle size={15} />
                        This customer has existing history
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-1">
                        {deleteDialog.summary.salesCount > 0 && (
                          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                            <ShoppingBag size={12} className="text-blue-500" />
                            <span><strong className="text-foreground">{deleteDialog.summary.salesCount}</strong> sale{deleteDialog.summary.salesCount !== 1 ? 's' : ''}</span>
                          </div>
                        )}
                        {deleteDialog.summary.paymentsCount > 0 && (
                          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                            <CreditCard size={12} className="text-emerald-500" />
                            <span><strong className="text-foreground">{deleteDialog.summary.paymentsCount}</strong> payment{deleteDialog.summary.paymentsCount !== 1 ? 's' : ''}</span>
                          </div>
                        )}
                        {deleteDialog.summary.khataCount > 0 && (
                          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                            <FileText size={12} className="text-purple-500" />
                            <span><strong className="text-foreground">{deleteDialog.summary.khataCount}</strong> khata bill{deleteDialog.summary.khataCount !== 1 ? 's' : ''}</span>
                          </div>
                        )}
                        {deleteDialog.summary.khataPaymentsCount > 0 && (
                          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                            <Wallet size={12} className="text-indigo-500" />
                            <span><strong className="text-foreground">{deleteDialog.summary.khataPaymentsCount}</strong> khata payment{deleteDialog.summary.khataPaymentsCount !== 1 ? 's' : ''}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">This customer has no history. Safe to delete.</p>
                  )}

                  {/* Outstanding balance warning */}
                  {deleteDialog.summary.outstanding > 0.5 && (
                    <div className="rounded-[0.75rem] border border-rose-400/40 bg-rose-50 dark:bg-rose-950/20 px-4 py-3 flex items-start gap-2">
                      <AlertCircle size={15} className="text-rose-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Outstanding Balance</p>
                        <p className="text-[12px] text-rose-600 dark:text-rose-300 mt-0.5">
                          PKR {Math.round(deleteDialog.summary.outstanding).toLocaleString('en-PK')} is still owed. Force Delete will remove all records and write off this amount.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Force delete explanation */}
                  {(deleteDialog.summary.salesCount > 0 || deleteDialog.summary.paymentsCount > 0 || deleteDialog.summary.khataCount > 0 || deleteDialog.summary.outstanding > 0.5) && (
                    <p className="text-[11px] text-muted-foreground/70 leading-relaxed">
                      <strong>Force Delete</strong> will permanently remove all khata bills, payments, and custom bills for this customer. Sale records will be kept but unlinked from the customer.
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            {!deleteDialog.loading && (
              <div className="flex items-center gap-2 px-5 pb-5 pt-1">
                <button onClick={() => setDeleteDialog(d => ({ ...d, open: false }))} disabled={deleteDialog.deleting} className="flex-1 px-4 py-2.5 rounded-[0.75rem] border border-border/60 text-sm font-medium hover:bg-muted transition-colors">
                  Cancel
                </button>
                {deleteDialog.summary && (deleteDialog.summary.salesCount > 0 || deleteDialog.summary.paymentsCount > 0 || deleteDialog.summary.khataCount > 0 || deleteDialog.summary.outstanding > 0.5) ? (
                  <button
                    onClick={() => handleConfirmDelete(true)}
                    disabled={deleteDialog.deleting}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-[0.75rem] bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
                  >
                    {deleteDialog.deleting ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    Force Delete
                  </button>
                ) : (
                  <button
                    onClick={() => handleConfirmDelete(false)}
                    disabled={deleteDialog.deleting}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-[0.75rem] bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
                  >
                    {deleteDialog.deleting ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ════════════════ Import Customers Dialog (4-phase) ════════════════ */}
      {showImportDialog && createPortal(
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-8 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={closeImportDialog}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="w-full max-w-2xl bg-card rounded-[1rem] shadow-2xl border border-border/50 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="relative p-6 border-b"
              style={{ background: 'linear-gradient(135deg, #0f172a 0%, #134e4a 50%, #0f172a 100%)' }}
            >
              <div className="pointer-events-none absolute -top-8 -right-8 w-40 h-40 rounded-full bg-emerald-500/10 blur-3xl" />
              <div className="flex items-center justify-between relative z-10">
                <div className="flex items-center gap-3">
                  <div className="bg-emerald-500/20 border border-emerald-400/30 p-2.5 rounded-[0.75rem]">
                    <FileSpreadsheet size={20} className="text-emerald-300" />
                  </div>
                  <div>
                    <h2 className="text-white text-lg font-bold">Import Customers from Excel</h2>
                    <p className="text-emerald-300/70 text-xs mt-0.5">Any column names — we'll help you map them</p>
                  </div>
                </div>
                <button onClick={closeImportDialog} className="text-white/50 hover:text-white/90 transition-colors p-1 rounded-lg hover:bg-white/10">
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Step indicator */}
              {(importPhase === 'mapping' || importPhase === 'preview') && (
                <div className="flex items-center gap-1.5 mb-1">
                  {(['Upload', 'Map Columns', 'Preview & Import']).map((label, i) => {
                    const done   = (importPhase === 'mapping' && i === 0) || (importPhase === 'preview' && i <= 1);
                    const active = (importPhase === 'mapping' && i === 1) || (importPhase === 'preview' && i === 2);
                    return (
                      <React.Fragment key={label}>
                        <div className={cn('flex items-center gap-1', active ? 'text-primary' : done ? 'text-emerald-600' : 'text-muted-foreground/40')}>
                          <div className={cn('w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0',
                            active ? 'bg-primary text-primary-foreground' : done ? 'bg-emerald-500/20 text-emerald-700' : 'bg-muted text-muted-foreground/40'
                          )}>{done ? '✓' : i + 1}</div>
                          <span className="text-[11px] font-medium whitespace-nowrap">{label}</span>
                        </div>
                        {i < 2 && <div className={cn('flex-1 h-px', i < (importPhase === 'preview' ? 2 : 1) ? 'bg-emerald-500/40' : 'bg-border/40')} />}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              {/* Phase 1: Upload */}
              {importPhase === 'upload' && (
                <>
                  <div
                    onClick={() => importFileRef.current?.click()}
                    className="border-2 border-dashed border-border/50 hover:border-primary/50 rounded-xl p-10 text-center cursor-pointer transition-all duration-200 group hover:bg-muted/20"
                  >
                    <div className="bg-primary/8 group-hover:bg-primary/15 w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-3 transition-colors border border-primary/20">
                      <Upload size={24} className="text-primary" />
                    </div>
                    <p className="font-semibold text-sm mb-1">Click to upload Excel or CSV file</p>
                    <p className="text-xs text-muted-foreground">Any column names — we'll help you map them</p>
                    <input ref={importFileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} className="hidden" />
                  </div>
                  <div className="flex items-center justify-between p-4 bg-muted/30 rounded-[0.75rem] border border-border/30">
                    <div>
                      <p className="text-sm font-semibold">Need a template?</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Download pre-formatted Excel with the correct headers</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={downloadCustomerTemplate} className="gap-2 shrink-0 ml-4">
                      <Download size={13} /> Template
                    </Button>
                  </div>
                  <div className="p-4 bg-blue-500/5 border border-blue-500/15 rounded-[0.75rem]">
                    <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-2.5">How Import Works</p>
                    <ul className="space-y-1.5">
                      {[
                        'Upload any Excel file — we auto-detect your column names',
                        'Review and fix column mapping before anything is saved',
                        'Preview every row with name, phone, and balance before confirming',
                        'Opening Balance is created as a khata entry automatically',
                      ].map((tip, i) => (
                        <li key={i} className="text-xs text-muted-foreground flex items-start gap-2">
                          <CheckCircle2 size={12} className="text-blue-500 mt-0.5 shrink-0" /> {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}

              {/* Phase 2: Column Mapping */}
              {importPhase === 'mapping' && (
                <>
                  <div>
                    <p className="text-sm font-semibold">Map Your Columns</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Auto-detected {Object.values(importColumnMap).filter(v => v !== '__skip__').length} of {importRawHeaders.length} columns. Adjust any that look wrong, then click Preview.
                    </p>
                  </div>
                  <div className="border border-border/50 rounded-[0.75rem] overflow-hidden max-h-64 overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/40 sticky top-0 z-10">
                          <TableHead className="text-xs pl-4 py-2.5">Your Column</TableHead>
                          <TableHead className="text-xs py-2.5">Sample Values</TableHead>
                          <TableHead className="text-xs pr-4 py-2.5 w-48">Maps To</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {importRawHeaders.map(header => {
                          const mapped = importColumnMap[header] || '__skip__';
                          const isAutoMapped = mapped !== '__skip__';
                          const sample = importRawRows.slice(0, 3).map(r => String(r[header] ?? '')).filter(Boolean).join(', ');
                          return (
                            <TableRow key={header}>
                              <TableCell className="pl-4 py-2">
                                <span className="font-mono bg-muted/60 px-1.5 py-0.5 rounded-[0.25rem] text-[11px]">{header}</span>
                              </TableCell>
                              <TableCell className="py-2 max-w-[130px]">
                                <span className="text-[11px] text-muted-foreground truncate block">{sample.substring(0, 36) || '—'}</span>
                              </TableCell>
                              <TableCell className="pr-4 py-2">
                                <Select value={mapped} onValueChange={val => setImportColumnMap(prev => ({ ...prev, [header]: val }))}>
                                  <SelectTrigger className={cn('h-7 text-xs w-44', isAutoMapped ? 'border-emerald-500/50 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300' : 'text-muted-foreground')}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__skip__" className="text-xs text-muted-foreground/70">— Skip column —</SelectItem>
                                    {CUSTOMER_IMPORTABLE_FIELDS.map(f => (
                                      <SelectItem key={f.key} value={f.key} className="text-xs">{f.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  {!Object.values(importColumnMap).includes('name') && (
                    <div className="flex items-start gap-2 p-3 bg-amber-500/8 border border-amber-500/20 rounded-[0.75rem]">
                      <AlertCircle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                      <p className="text-xs text-amber-700 dark:text-amber-400"><strong>Customer Name</strong> column is required. Please map it above before continuing.</p>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button variant="outline" className="flex-1" onClick={resetImport}>Cancel</Button>
                    <Button className="flex-1 gap-2" disabled={!Object.values(importColumnMap).includes('name')} onClick={applyColumnMapAndPreview}>
                      Preview Import →
                    </Button>
                  </div>
                </>
              )}

              {/* Phase 3: Preview */}
              {importPhase === 'preview' && (
                <>
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-sm">
                        <span className="text-emerald-600">{importRows.filter(r => r._valid).length} ready</span>
                        {importRows.filter(r => !r._valid).length > 0 && (
                          <span className="text-muted-foreground"> · {importRows.filter(r => !r._valid).length} will be skipped</span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        <span className="text-amber-600 font-medium">{importRows.filter(r => r._valid && r.balance > 0).length} with opening balance</span>
                        {' · '}
                        <span className="text-emerald-600 font-medium">{importRows.filter(r => r._valid && !r.balance).length} no balance</span>
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setImportPhase('mapping')} className="gap-1.5 text-xs h-8">← Edit Mapping</Button>
                  </div>
                  <div className="border border-border/50 rounded-[0.75rem] overflow-hidden max-h-64 overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/40 sticky top-0 z-10">
                          <TableHead className="text-xs pl-4 py-2.5">Name</TableHead>
                          <TableHead className="text-xs py-2.5">Phone</TableHead>
                          <TableHead className="text-xs py-2.5">Address</TableHead>
                          <TableHead className="text-xs text-right pr-4 py-2.5">Balance</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {importRows.map((row, i) => (
                          <TableRow key={i} className={cn(!row._valid && 'opacity-50 bg-destructive/5')}>
                            <TableCell className="pl-4 py-2">
                              <p className="text-xs font-medium leading-tight">{row.name || '—'}</p>
                              {!row._valid && <span className="text-[10px] text-destructive">{row._errors[0]}</span>}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground py-2">{row.phone || '—'}</TableCell>
                            <TableCell className="text-xs text-muted-foreground py-2 max-w-[140px] truncate">{row.address || '—'}</TableCell>
                            <TableCell className="text-xs text-right pr-4 py-2 font-mono">
                              {row.balance > 0
                                ? <span className="text-amber-600 font-semibold">{row.balance.toLocaleString()}</span>
                                : <span className="text-muted-foreground/50">—</span>}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex gap-3">
                    <Button variant="outline" className="flex-1" onClick={resetImport}>Cancel</Button>
                    <Button
                      className="flex-1 gap-2"
                      disabled={importRows.filter(r => r._valid).length === 0}
                      onClick={executeImport}
                    >
                      <Upload size={14} /> Import {importRows.filter(r => r._valid).length} Customers
                    </Button>
                  </div>
                </>
              )}

              {/* Phase 4: Progress */}
              {importPhase === 'progress' && importProgress && (
                <div className="space-y-5 py-2">
                  <div className="text-center">
                    {isImporting ? (
                      <>
                        <div className="w-14 h-14 rounded-full border-2 border-primary/25 border-t-primary animate-spin mx-auto mb-4" />
                        <p className="font-semibold">Importing customers...</p>
                        <p className="text-xs text-muted-foreground mt-1">{importProgress.done} of {importProgress.total} done</p>
                      </>
                    ) : (
                      <>
                        <div className="bg-emerald-500/10 border border-emerald-500/20 w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4">
                          <CheckCircle2 size={26} className="text-emerald-500" />
                        </div>
                        <p className="font-bold text-base">Import Complete!</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {importProgress.done - importProgress.errors.length} customers imported
                          {importProgress.errors.length > 0 && `, ${importProgress.errors.length} failed`}
                        </p>
                      </>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${(importProgress.done / importProgress.total) * 100}%` }} />
                    </div>
                    <p className="text-xs text-muted-foreground text-right">{Math.round((importProgress.done / importProgress.total) * 100)}%</p>
                  </div>
                  {importProgress.errors.length > 0 && !isImporting && (
                    <div className="bg-destructive/5 border border-destructive/20 rounded-[0.75rem] p-3 max-h-28 overflow-y-auto">
                      <p className="text-xs font-semibold text-destructive mb-1.5">Errors:</p>
                      {importProgress.errors.map((err, i) => <p key={i} className="text-xs text-muted-foreground">{err}</p>)}
                    </div>
                  )}
                  {!isImporting && (
                    <Button className="w-full" onClick={closeImportDialog}>Done</Button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>,
        document.body
      )}

      {/* ════════════════ Sale Return Modal ════════════════ */}
      <AnimatePresence>
        {returnModalOpen && selectedSale && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-2xl"
            >
              <div className="rounded-[1rem] border border-border/50 bg-card shadow-2xl overflow-hidden">
                {/* Amber accent bar */}
                <div className="h-[3px] bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />

                {/* Header */}
                <div className="px-6 py-5 border-b border-border/40 flex items-center justify-between bg-amber-500/5">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-[0.75rem] bg-amber-500/15 border border-amber-500/20">
                      <Undo2 size={16} className="text-amber-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-black">Return Items</h2>
                      <p className="text-xs text-muted-foreground">{formatInvoiceId(selectedSale.id, selectedSale.date_created)} · Select quantities to return</p>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" className="rounded-[0.75rem] h-8 w-8" onClick={() => setReturnModalOpen(false)}>
                    <X size={16} />
                  </Button>
                </div>

                {/* Body */}
                <div className="px-6 py-5 space-y-5">
                  <div className="rounded-[0.75rem] border border-border/50 overflow-hidden shadow-xs">
                    <div className="max-h-[38vh] overflow-y-auto">
                      <Table>
                        <TableHeader className="sticky top-0 bg-muted/30 backdrop-blur-xs z-10">
                          <TableRow className="border-b border-border/40 hover:bg-transparent">
                            {['Product', 'Prev. Returned', 'Available', 'Price', 'Qty to Return'].map((h, i) => (
                              <TableHead key={h} className={cn('text-[10px] font-bold uppercase tracking-widest text-muted-foreground py-3', i >= 2 && 'text-right')}>{h}</TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {saleItems.map((item) => {
                            const prevReturned = item.quantity_returned || 0;
                            const availableToReturn = Math.max(0, item.quantity - prevReturned);
                            return (
                              <TableRow key={item.id} className="border-b border-border/20 hover:bg-muted/25 transition-colors">
                                <TableCell className="font-semibold text-[13px]">{item.product_name || item.name}</TableCell>
                                <TableCell className="text-right font-bold text-[13px] text-amber-600">{prevReturned}</TableCell>
                                <TableCell className="text-right text-[13px]">
                                  <span className={cn('font-black', availableToReturn > 0 ? 'text-emerald-600' : 'text-muted-foreground/40')}>
                                    {availableToReturn}
                                  </span>
                                </TableCell>
                                <TableCell className="text-right text-[13px] text-muted-foreground">{fmtPKR(item.price)}</TableCell>
                                <TableCell className="text-right">
                                  <Input
                                    type="text"
                                    className={cn(
                                      'h-8 text-right font-bold w-20 ml-auto rounded-lg text-[12px]',
                                      availableToReturn === 0 && 'opacity-50 cursor-not-allowed bg-muted',
                                      (parseFloat(returnQuantities[item.id] || '0') > availableToReturn) && 'border-rose-500 bg-rose-500/5 text-rose-500'
                                    )}
                                    value={returnQuantities[item.id] || ''}
                                    disabled={availableToReturn <= 0}
                                    onChange={(e) => {
                                      const raw = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'); // 0.5 kg allowed
                                      setReturnQuantities(prev => ({ ...prev, [item.id]: raw }));
                                    }}
                                    placeholder="0"
                                  />
                                  {availableToReturn > 0 && (
                                    <div className="flex items-center justify-end gap-1 mt-1">
                                      <span className={cn(
                                        'text-[10px]',
                                        (parseFloat(returnQuantities[item.id] || '0') > availableToReturn) ? 'text-rose-500 font-bold' : 'text-muted-foreground'
                                      )}>
                                        Max: {availableToReturn}
                                      </span>
                                      <Button
                                        variant="ghost" size="sm"
                                        className="h-5 px-1.5 text-[10px] text-primary hover:bg-primary/10 rounded-[0.25rem] font-semibold"
                                        onClick={() => setReturnQuantities(prev => ({ ...prev, [item.id]: String(availableToReturn) }))}
                                      >
                                        Fill
                                      </Button>
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                      <FileText size={12} /> Reason for Return
                    </label>
                    <Input
                      placeholder="e.g., Defective item, customer changed mind..."
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      className="h-11 rounded-[0.75rem] border-border/60 bg-background"
                    />
                  </div>
                </div>

                {/* Credit Note Value */}
                {(() => {
                  const creditValue = saleItems.reduce((sum, item) => sum + (Number(item.price) * (parseFloat(returnQuantities[item.id] || '0') || 0)), 0);
                  if (creditValue <= 0) return null;
                  return (
                    <div className="flex items-center justify-between px-6 py-3 border-t border-border/40 bg-amber-500/5">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Credit Note Value</p>
                        <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{fmtPKR(creditValue)}</p>
                      </div>
                      <div className="text-[10px] text-muted-foreground/50 text-right">
                        <p>Customer balance will</p>
                        <p>reduce by this amount</p>
                      </div>
                    </div>
                  );
                })()}

                {/* Footer */}
                <div className="px-6 py-4 border-t border-border/40 bg-muted/10 flex gap-3">
                  <Button variant="outline" className="flex-1 h-11 rounded-[0.75rem]" onClick={() => setReturnModalOpen(false)}>Cancel</Button>
                  <Button
                    className="flex-1 h-11 rounded-[0.75rem] gap-2 bg-amber-500 hover:bg-amber-600 shadow-xs shadow-amber-500/20"
                    onClick={handleReturnSubmit}
                    disabled={isSubmittingReturn || saleItems.reduce((sum, item) => sum + (parseFloat(returnQuantities[item.id] || '0') || 0), 0) === 0}
                  >
                    {isSubmittingReturn ? <RefreshCw className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                    {isSubmittingReturn ? 'Processing...' : 'Confirm Return'}
                  </Button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* H-11 FIX: Controlled prompt modal — replaces window.prompt() for payments & write-offs */}
      {promptModal.open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-xs"
          onClick={(e) => { if (e.target === e.currentTarget) setPromptModal(p => ({ ...p, open: false })); }}>
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="bg-card border border-border rounded-[1rem] shadow-2xl w-full max-w-sm mx-4 p-6">
            <p className="text-sm font-semibold text-foreground mb-1">{promptModal.label}</p>
            <p className="text-xs text-muted-foreground mb-4">
              {promptModal.mode === 'writeOff' ? 'Enter write-off amount:' : 'Enter amount collected:'}
            </p>
            <Input
              autoFocus
              type="number"
              min="1"
              max={promptModal.remaining}
              className={cn('h-11 text-base font-bold mb-1 bg-background', Number(promptModal.value) > promptModal.remaining + 0.01 && 'border-destructive ring-1 ring-destructive/40')}
              value={promptModal.value}
              onChange={(e) => setPromptModal(p => ({ ...p, value: e.target.value.replace(/[^0-9.]/g, '') }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && promptModal.value) {
                  const v = promptModal.value;
                  setPromptModal(p => ({ ...p, open: false }));
                  if (promptModal.mode === 'payment') handleAddPayment(promptModal.saleId, v);
                  else handleWriteOff(promptModal.saleId, promptModal.remaining, v);
                }
                if (e.key === 'Escape') setPromptModal(p => ({ ...p, open: false }));
              }}
            />
            {promptModal.mode === 'payment' && Number(promptModal.value) > promptModal.remaining + 0.01 && (
              <p className="text-xs text-destructive font-semibold mb-3">Max allowed: {Math.round(promptModal.remaining).toLocaleString()} PKR</p>
            )}
            {promptModal.mode === 'payment' && vpAccounts.length > 0 && (
              <div className="mb-4">
                <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Account</label>
                <select
                  value={vpAcctId ?? ''}
                  onChange={e => setVpAcctId(Number(e.target.value) || null)}
                  className="w-full h-10 rounded-[calc(var(--radius)-2px)] border border-input bg-background px-3 text-sm font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                >
                  {vpAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
            )}
            {promptModal.mode === 'payment' && (
              <div className="mb-4">
                <label className="text-xs font-semibold text-muted-foreground block mb-1.5">Note (optional)</label>
                <Input
                  placeholder="e.g. Cash received, online transfer…"
                  value={vpNote}
                  onChange={e => setVpNote(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 h-10" onClick={() => setPromptModal(p => ({ ...p, open: false }))}>
                Cancel
              </Button>
              <Button className="flex-1 h-10 bg-primary hover:bg-primary/90" disabled={!promptModal.value}
                onClick={() => {
                  const v = promptModal.value;
                  setPromptModal(p => ({ ...p, open: false }));
                  if (promptModal.mode === 'payment') handleAddPayment(promptModal.saleId, v);
                  else handleWriteOff(promptModal.saleId, promptModal.remaining, v);
                }}>
                Confirm
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Customer Detail Modal ── */}
      {detailCustomerId !== null && (
        <CustomerDetailModal
          customerId={detailCustomerId}
          onClose={() => { setDetailCustomerId(null); if (linkedCustomerId) navigate('/customers', { replace: true }); }}
          onDataChanged={() => {
            void loadCustomers(searchTerm);
            if (selectedCustomer?.id) void loadCustomerDetails(selectedCustomer.id);
          }}
        />
      )}

      {/* ── Payment reminders ── */}
      {remindersFor && (
        <RemindersSheet
          customer={remindersFor === 'all' ? null : remindersFor}
          onClose={() => { setRemindersFor(null); refreshReminderCounts(selectedCustomer?.id); }}
          onChanged={() => refreshReminderCounts(selectedCustomer?.id)}
        />
      )}

      {/* ── Customer Custom Bills Panel ── */}
      {showCustomBillsPanel && selectedCustomer && (
        <CustomerCustomBillsPanel
          customer={selectedCustomer}
          onClose={() => setShowCustomBillsPanel(false)}
          onRefresh={() => {
            void loadCustomers(searchTerm);
            if (selectedCustomer?.id) void loadCustomerDetails(selectedCustomer.id);
          }}
          addNotification={addNotification}
          shopName={shopName}
        />
      )}

      {/* ════════════════ Route Book Panel ════════════════ */}
      {showRouteBook && createPortal(
        <div className="fixed inset-0 z-[200] bg-background flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border/50 bg-card shrink-0">
            <div className="flex items-center gap-3">
              {managingLoc ? (
                <button
                  onClick={() => setManagingLoc(null)}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors mr-1"
                >
                  <ChevronRight size={18} className="rotate-180" />
                </button>
              ) : null}
              <div className="p-2 rounded-[0.75rem] bg-violet-500/10 border border-violet-500/20">
                <Route size={18} className="text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <h2 className="text-lg font-black">
                  {managingLoc ? `Members — ${managingLoc.name}` : 'Route Book'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {managingLoc
                    ? 'Assign customers/shops to this route location'
                    : 'Manage route locations and print khata ledgers'}
                </p>
              </div>
            </div>
            <button
              onClick={() => { setShowRouteBook(false); setManagingLoc(null); setLocFormOpen(false); setPreviewLoc(null); }}
              className="p-2 rounded-[0.75rem] hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-hidden flex">

            {/* ── Location List View ── */}
            {!managingLoc && (
              <div className="flex-1 overflow-y-auto p-6">
                {/* Create location form */}
                {locFormOpen && (
                  <div className="mb-6 rounded-[1rem] border border-violet-500/20 bg-violet-500/5 p-5">
                    <h3 className="text-sm font-bold mb-4 text-violet-700 dark:text-violet-300">
                      {editingLoc ? 'Edit Location' : 'New Location'}
                    </h3>
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1.5">Location Name *</label>
                        <Input
                          value={locForm.name}
                          onChange={e => setLocForm(f => ({ ...f, name: e.target.value }))}
                          placeholder="e.g. Timergara, Lower Dir"
                          className="h-10 rounded-[0.75rem] border-violet-500/30"
                          autoFocus
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1.5">Visit Days</label>
                        <Input
                          value={locForm.visit_days}
                          onChange={e => setLocForm(f => ({ ...f, visit_days: e.target.value }))}
                          placeholder="e.g. Mon, Wed, Fri"
                          className="h-10 rounded-[0.75rem] border-violet-500/30"
                        />
                      </div>
                    </div>
                    <div className="mb-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1.5">Notes</label>
                      <Input
                        value={locForm.notes}
                        onChange={e => setLocForm(f => ({ ...f, notes: e.target.value }))}
                        placeholder="Optional notes about this route"
                        className="h-10 rounded-[0.75rem]"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1 h-9 rounded-[0.75rem]"
                        onClick={() => { setLocFormOpen(false); setEditingLoc(null); setLocForm({ name: '', visit_days: '', notes: '' }); }}
                      >
                        Cancel
                      </Button>
                      <Button
                        className="flex-1 h-9 rounded-[0.75rem] bg-violet-600 hover:bg-violet-700 text-white"
                        disabled={!locForm.name.trim()}
                        onClick={async () => {
                          try {
                            if (editingLoc) {
                              const r = await api.updateCustomerLocation({ id: editingLoc.id, ...locForm });
                              if (r?.success) { addNotification('Route Book', 'Location updated.', 'success'); }
                            } else {
                              const r = await api.createCustomerLocation(locForm);
                              if (r?.success) { addNotification('Route Book', 'Location created.', 'success'); }
                            }
                            setLocFormOpen(false); setEditingLoc(null); setLocForm({ name: '', visit_days: '', notes: '' });
                            loadLocations();
                          } catch { addNotification('Error', 'Could not save location.', 'error'); }
                        }}
                      >
                        {editingLoc ? 'Save Changes' : 'Create Location'}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Locations grid */}
                {locLoading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1,2,3].map(i => (
                      <div key={i} className="rounded-[1rem] border border-border/50 bg-card p-5 animate-pulse">
                        <div className="h-4 bg-muted rounded-[0.25rem] w-2/3 mb-3" />
                        <div className="h-3 bg-muted rounded-[0.25rem] w-1/3 mb-2" />
                        <div className="h-3 bg-muted rounded-[0.25rem] w-1/2" />
                      </div>
                    ))}
                  </div>
                ) : locations.length === 0 && !locFormOpen ? (
                  <div className="flex flex-col items-center justify-center min-h-[300px] gap-4 text-muted-foreground">
                    <MapPin size={52} className="opacity-15" />
                    <div className="text-center">
                      <p className="font-semibold text-sm">No locations yet</p>
                      <p className="text-xs mt-1 opacity-70">Create a route location to get started</p>
                    </div>
                    <Button
                      className="gap-2 bg-violet-600 hover:bg-violet-700 text-white rounded-[0.75rem]"
                      onClick={() => { setLocFormOpen(true); setEditingLoc(null); setLocForm({ name: '', visit_days: '', notes: '' }); }}
                    >
                      <Plus size={15} /> New Location
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                      {locations.map(loc => (
                        <div key={loc.id} className="group rounded-[1rem] border border-border/50 bg-card hover:border-violet-500/30 hover:shadow-md transition-all p-5">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="min-w-0">
                              <h3 className="font-black text-base truncate">{loc.name}</h3>
                              {loc.visit_days && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {loc.visit_days.split(',').map((d) => d.trim()).filter(Boolean).map((day) => (
                                    <span key={day} className="text-[10px] font-semibold uppercase bg-violet-500/10 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 rounded-[calc(var(--radius)-2px)]">
                                      {day}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                onClick={() => { setEditingLoc(loc); setLocForm({ name: loc.name, visit_days: loc.visit_days || '', notes: loc.notes || '' }); setLocFormOpen(true); }}
                                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                title="Edit location"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                onClick={async () => {
                                  if (!confirm(`Delete location "${loc.name}"? This will remove all member assignments.`)) return;
                                  const r = await api.deleteCustomerLocation(loc.id);
                                  if (r?.success) { addNotification('Route Book', 'Location deleted.', 'success'); loadLocations(); }
                                  else addNotification('Error', 'Could not delete.', 'error');
                                }}
                                className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 transition-colors"
                                title="Delete location"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 mb-3 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Users size={11} />
                              {loc.member_count ?? 0} shop{(loc.member_count ?? 0) !== 1 ? 's' : ''}
                            </span>
                            {loc.last_printed && (
                              <span className="flex items-center gap-1">
                                <Printer size={11} />
                                {loc.last_printed.slice(0, 10)}
                              </span>
                            )}
                          </div>

                          {(loc.total_owed ?? 0) > 0 && (
                            <div className="flex items-center justify-between bg-rose-500/8 border border-rose-500/20 rounded-[0.75rem] px-3 py-2 mb-3">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Total Owed</span>
                              <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                                PKR {(loc.total_owed).toLocaleString()}
                              </span>
                            </div>
                          )}
                          {(loc.total_owed ?? 0) === 0 && (loc.member_count ?? 0) > 0 && (
                            <div className="flex items-center justify-between bg-emerald-500/8 border border-emerald-500/20 rounded-[0.75rem] px-3 py-2 mb-3">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">All Cleared</span>
                              <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">PKR 0</span>
                            </div>
                          )}

                          {loc.notes && (
                            <p className="text-[11px] text-muted-foreground/70 mb-3 italic line-clamp-1">{loc.notes}</p>
                          )}

                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 h-8 text-xs rounded-[0.75rem] gap-1.5"
                              onClick={() => {
                                setManagingLoc(loc);
                                setMemberSearch('');
                                setMemberSearchResults([]);
                              }}
                            >
                              <UserPlus size={12} /> Members
                            </Button>
                            <Button
                              size="sm"
                              className="flex-1 h-8 text-xs rounded-[0.75rem] gap-1.5 bg-violet-600 hover:bg-violet-700 text-white"
                              disabled={(loc.member_count ?? 0) === 0}
                              onClick={async () => {
                                setPreviewLoc(loc);
                                setPreviewLoading(true);
                                setPreviewData([]);
                                setPreviewError(null);
                                try {
                                  const r = await api.getLocationKhata(loc.id);
                                  if (r?.success) {
                                    setPreviewData(r.data || []);
                                    setSelectedPreviewCusts(new Set((r.data || []).map((c) => c.customer_id)));
                                  } else {
                                    setPreviewError(r?.error || 'Failed to load customer data. Please try again.');
                                  }
                                } catch (e) {
                                  setPreviewError(e?.message || 'Unexpected error loading khata data.');
                                } finally { setPreviewLoading(false); }
                              }}
                            >
                              <Printer size={12} /> Print
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {!locFormOpen && (
                      <Button
                        variant="outline"
                        className="gap-2 rounded-[0.75rem] border-violet-500/30 text-violet-600 dark:text-violet-400"
                        onClick={() => { setLocFormOpen(true); setEditingLoc(null); setLocForm({ name: '', visit_days: '', notes: '' }); }}
                      >
                        <Plus size={15} /> New Location
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── Member Management View ── */}
            {managingLoc && (
              <div className="flex-1 overflow-hidden flex flex-col">
                <div className="flex-1 overflow-y-auto p-6">
                  <div className="max-w-2xl mx-auto space-y-6">
                    {/* Current members */}
                    <div>
                      <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-widest mb-3">
                        Assigned Shops ({managingLoc.members?.length ?? 0})
                      </h3>
                      {(managingLoc.members || []).length === 0 ? (
                        <div className="rounded-[0.75rem] border border-border/50 bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
                          No shops assigned. Search below to add shops to this route.
                        </div>
                      ) : (
                        <div className="rounded-[0.75rem] border border-border/50 bg-card overflow-hidden">
                          {(managingLoc.members || []).map((m, idx) => (
                            <div
                              key={m.customer_id}
                              className={cn(
                                'flex items-center justify-between px-4 py-3 gap-3',
                                idx < (managingLoc.members || []).length - 1 && 'border-b border-border/30'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold truncate">{m.name}</p>
                                  {m.phone && <p className="text-xs text-muted-foreground">{m.phone}</p>}
                                </div>
                              </div>
                              {(m.outstanding_balance || 0) > 0.5 && (
                                <span className="text-xs font-bold text-rose-500 shrink-0">
                                  {fmtPKR(m.outstanding_balance)}
                                </span>
                              )}
                              <button
                                className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 transition-colors shrink-0"
                                title="Remove from route"
                                onClick={async () => {
                                  const newMembers = (managingLoc.members || []).filter((x) => x.customer_id !== m.customer_id);
                                  const r = await api.setLocationMembers({
                                    location_id: managingLoc.id,
                                    customer_ids: newMembers.map((x) => x.customer_id),
                                  });
                                  if (r?.success) {
                                    setManagingLoc({ ...managingLoc, members: newMembers, member_count: newMembers.length });
                                    setLocations(prev => prev.map(l => l.id === managingLoc.id ? { ...l, member_count: newMembers.length } : l));
                                  }
                                }}
                              >
                                <UserMinus size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Add members from customer list */}
                    <div>
                      <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-widest mb-3">
                        Add Shop to Route
                      </h3>
                      <div className="relative mb-3">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                        <Input
                          value={memberSearch}
                          onChange={e => {
                            const val = e.target.value;
                            setMemberSearch(val);
                            if (memberSearchTimer.current) clearTimeout(memberSearchTimer.current);
                            if (!val.trim()) { setMemberSearchResults([]); setMemberSearchLoading(false); return; }
                            setMemberSearchLoading(true);
                            memberSearchTimer.current = setTimeout(async () => {
                              try {
                                const r = await api.getCustomers({ search: val.trim(), limit: 50, page: 1 });
                                const list = r?.data?.customers ?? (Array.isArray(r?.data) ? r.data : []);
                                setMemberSearchResults(list);
                              } catch { setMemberSearchResults([]); }
                              finally { setMemberSearchLoading(false); }
                            }, 300);
                          }}
                          placeholder="Search customers by name or phone..."
                          className="pl-9 h-10 rounded-[0.75rem]"
                        />
                        {memberSearchLoading && <RefreshCw size={13} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground" />}
                      </div>
                      {(() => {
                        const assignedIds = new Set((managingLoc.members || []).map((m) => m.customer_id));
                        const pool = memberSearch.trim() ? memberSearchResults : customers;
                        const filtered = pool
                          .filter((c) => !assignedIds.has(c.id))
                          .slice(0, 20);
                        if (filtered.length === 0) return (
                          <p className="text-sm text-muted-foreground text-center py-4">
                            {memberSearch.trim() ? 'No matching customers found.' : 'All customers are already assigned. Type to search more.'}
                          </p>
                        );
                        return (
                          <div className="rounded-[0.75rem] border border-border/50 bg-card overflow-hidden">
                            {filtered.map((c, idx) => (
                              <div
                                key={c.id}
                                className={cn(
                                  'flex items-center justify-between px-4 py-3 gap-3 hover:bg-muted/20 transition-colors',
                                  idx < filtered.length - 1 && 'border-b border-border/30'
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold truncate">{c.name}</p>
                                  {c.phone && <p className="text-xs text-muted-foreground">{c.phone}</p>}
                                </div>
                                <button
                                  className="p-1.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 text-violet-600 dark:text-violet-400 transition-colors shrink-0"
                                  title="Add to route"
                                  onClick={async () => {
                                    const newIds = [...(managingLoc.members || []).map((m) => m.customer_id), c.id];
                                    const r = await api.setLocationMembers({
                                      location_id: managingLoc.id,
                                      customer_ids: newIds,
                                    });
                                    if (r?.success) {
                                      await loadLocations();
                                      const updated = (await api.getCustomerLocations())?.data?.find((l) => l.id === managingLoc.id);
                                      if (updated) setManagingLoc(updated);
                                    }
                                  }}
                                >
                                  <UserPlus size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ════════════════ Route Book Print Preview ════════════════ */}
      {previewLoc && createPortal(
        <div className="fixed inset-0 z-[300] bg-black/70 backdrop-blur-xs flex flex-col">
          <div className="flex-1 overflow-hidden flex flex-col bg-background">
            {/* Preview Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border/50 bg-card shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-[0.75rem] bg-violet-500/10 border border-violet-500/20">
                  <Printer size={18} className="text-violet-600 dark:text-violet-400" />
                </div>
                <div>
                  <h2 className="text-base font-black">Print Preview — {previewLoc.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedPreviewCusts.size} of {previewData.length} customers selected
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const canPrint = selectedPreviewCusts.size > 0 && !previewLoading && !previewPrinting;
                  const getHtml = () => buildLocationKhataHtml(
                    previewData.filter(c => selectedPreviewCusts.has(c.customer_id)),
                    previewLoc.name, shopName
                  );
                  const afterPrint = async () => {
                    await api.markLocationPrinted?.(previewLoc.id).catch(() => {});
                    loadLocations();
                  };
                  const wrap = async (fn) => {
                    setPreviewPrinting(true);
                    try { await fn(); } finally { setPreviewPrinting(false); }
                  };
                  return (
                    <>
                      {/* Direct silent print */}
                      <Button
                        className="gap-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-[0.75rem] h-9 px-3 text-xs"
                        disabled={!canPrint}
                        title="Direct silent print (no dialog)"
                        onClick={() => wrap(async () => {
                          await api.printInvoice?.(getHtml());
                          await afterPrint();
                        })}
                      >
                        {previewPrinting ? <RefreshCw size={13} className="animate-spin" /> : <Printer size={13} />}
                        Print
                      </Button>
                      {/* System dialog */}
                      <Button
                        variant="outline"
                        className="gap-1.5 rounded-[0.75rem] h-9 px-3 text-xs border-violet-500/30 text-violet-700 dark:text-violet-300"
                        disabled={!canPrint}
                        title="System print dialog — choose printer & paper"
                        onClick={() => wrap(async () => {
                          await api.printViaElectronDialog?.(getHtml());
                          await afterPrint();
                        })}
                      >
                        <Monitor size={13} /> Dialog
                      </Button>
                      {/* Save PDF */}
                      <Button
                        variant="outline"
                        className="gap-1.5 rounded-[0.75rem] h-9 px-3 text-xs border-violet-500/30 text-violet-700 dark:text-violet-300"
                        disabled={!canPrint}
                        title="Save as PDF file"
                        onClick={() => wrap(async () => {
                          await api.saveInvoicePdf?.(getHtml());
                          await afterPrint();
                        })}
                      >
                        <FileText size={13} /> PDF
                      </Button>
                      {/* Browser */}
                      <Button
                        variant="outline"
                        className="gap-1.5 rounded-[0.75rem] h-9 px-3 text-xs border-violet-500/30 text-violet-700 dark:text-violet-300"
                        disabled={!canPrint}
                        title="Open in browser to print"
                        onClick={() => wrap(async () => {
                          const html = getHtml();
                          const res = await api.printViaBrowser?.(html);
                          if (!res) {
                            const win = window.open('', '_blank');
                            if (win) { win.document.write(html); win.document.close(); win.focus(); setTimeout(() => win.print(), 600); }
                          }
                          await afterPrint();
                        })}
                      >
                        <Monitor size={13} /> Browser
                      </Button>
                    </>
                  );
                })()}
                <button
                  onClick={() => { setPreviewLoc(null); setPreviewError(null); }}
                  className="p-2 rounded-[0.75rem] hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Preview Body */}
            <div className="flex-1 overflow-hidden flex gap-0">
              {/* Customer checklist */}
              <div className="w-64 shrink-0 border-r border-border/50 overflow-y-auto p-4 bg-muted/10">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Customers</p>
                  <button
                    className="text-[10px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                    onClick={() => {
                      if (selectedPreviewCusts.size === previewData.length) {
                        setSelectedPreviewCusts(new Set());
                      } else {
                        setSelectedPreviewCusts(new Set(previewData.map(c => c.customer_id)));
                      }
                    }}
                  >
                    {selectedPreviewCusts.size === previewData.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>
                {previewLoading ? (
                  <div className="flex items-center gap-2 py-4 text-muted-foreground text-sm">
                    <RefreshCw size={14} className="animate-spin" /> Loading...
                  </div>
                ) : (
                  <div className="space-y-1">
                    {previewData.map(c => {
                      const salesOut = (c.bills || []).reduce((s, b) => s + Math.max(0, b.balance_due || 0), 0);
                      const outstanding = salesOut + (Number(c.custom_outstanding) || 0);
                      return (
                        <label
                          key={c.customer_id}
                          className={cn(
                            'flex items-center gap-2.5 px-3 py-2.5 rounded-[0.75rem] cursor-pointer transition-colors',
                            selectedPreviewCusts.has(c.customer_id)
                              ? 'bg-violet-500/10 border border-violet-500/20'
                              : 'hover:bg-muted/40 border border-transparent'
                          )}
                        >
                          <input
                            type="checkbox"
                            className="rounded-[0.25rem] accent-violet-600"
                            checked={selectedPreviewCusts.has(c.customer_id)}
                            onChange={e => {
                              const next = new Set(selectedPreviewCusts);
                              if (e.target.checked) next.add(c.customer_id); else next.delete(c.customer_id);
                              setSelectedPreviewCusts(next);
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-semibold truncate">{c.name}</p>
                            {outstanding > 0.01 && (
                              <p className="text-[10px] text-rose-500 font-bold">PKR {Math.round(outstanding).toLocaleString('en-PK')}</p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* A4 Preview */}
              <div className="flex-1 overflow-auto bg-gray-200 dark:bg-zinc-800 p-6 flex flex-col items-center gap-4">
                {previewLoading ? (
                  <div className="flex items-center gap-2 py-20 text-muted-foreground">
                    <RefreshCw size={18} className="animate-spin" /> Loading preview...
                  </div>
                ) : previewError ? (
                  <div className="py-16 flex flex-col items-center gap-4 max-w-sm text-center">
                    <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center">
                      <X size={22} className="text-rose-500" />
                    </div>
                    <div>
                      <p className="font-bold text-sm text-foreground mb-1">Failed to load customers</p>
                      <p className="text-xs text-muted-foreground">{previewError}</p>
                    </div>
                    <button
                      className="px-4 py-2 rounded-[0.75rem] bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold flex items-center gap-2"
                      onClick={async () => {
                        if (!previewLoc) return;
                        setPreviewLoading(true);
                        setPreviewError(null);
                        try {
                          const r = await api.getLocationKhata(previewLoc.id);
                          if (r?.success) {
                            setPreviewData(r.data || []);
                            setSelectedPreviewCusts(new Set((r.data || []).map((c) => c.customer_id)));
                          } else {
                            setPreviewError(r?.error || 'Failed to load customer data.');
                          }
                        } catch (e) {
                          setPreviewError(e?.message || 'Unexpected error.');
                        } finally { setPreviewLoading(false); }
                      }}
                    >
                      <RefreshCw size={14} /> Retry
                    </button>
                  </div>
                ) : selectedPreviewCusts.size === 0 ? (
                  <div className="py-20 text-muted-foreground text-sm">Select at least one customer to preview.</div>
                ) : (() => {
                  const toPrint = previewData.filter(c => selectedPreviewCusts.has(c.customer_id));
                  const pages = [];
                  for (let i = 0; i < toPrint.length; i += 2) {
                    pages.push({ top: toPrint[i], bot: toPrint[i + 1] ?? null });
                  }
                  const printDate = new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
                  const KhataHalf = ({ c }) => {
                    const salesOutstanding = (c.bills || []).reduce((s, b) => s + Math.max(0, b.balance_due || 0), 0);
                    const customOutstanding = Number(c.custom_outstanding) || 0;
                    const outstanding = salesOutstanding + customOutstanding;
                    const hasCustomBills = (c.custom_bills || []).length > 0 && customOutstanding > 0.01;
                    return (
                      <div style={{ width: '210mm', height: '148mm', overflow: 'hidden', boxSizing: 'border-box', padding: '5mm 8mm 4mm', display: 'flex', flexDirection: 'column', fontSize: '7pt', color: '#1a1a1a', background: '#fff' }}>
                        {/* Header */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '4px', borderBottom: '2px solid #1a56db', marginBottom: '4px' }}>
                          <div>
                            <div style={{ fontSize: '12pt', fontWeight: 900, color: '#1a56db' }}>{shopName}</div>
                            <div style={{ fontSize: '5.5pt', color: '#555' }}>Route: {previewLoc.name}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '10pt', fontWeight: 900 }}>KHATA LEDGER</div>
                            <div style={{ fontSize: '6pt', color: '#555' }}>Printed: {printDate}</div>
                          </div>
                        </div>
                        {/* Customer info + outstanding chip */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', padding: '3px 6px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '2px' }}>
                          <div>
                            <div style={{ fontSize: '5pt', fontWeight: 700, color: '#999', textTransform: 'uppercase' }}>Customer</div>
                            <div style={{ fontSize: '7.5pt', fontWeight: 800 }}>{c.name}</div>
                            {c.phone && <div style={{ fontSize: '6pt', color: '#555' }}>{c.phone}</div>}
                          </div>
                          {outstanding > 0.01
                            ? <div style={{ textAlign: 'right', padding: '2px 6px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '2px' }}>
                                <div style={{ fontSize: '5pt', fontWeight: 700, color: '#999', textTransform: 'uppercase' }}>Total Outstanding</div>
                                <div style={{ fontSize: '9pt', fontWeight: 900, color: '#dc2626' }}>PKR {Math.round(outstanding).toLocaleString('en-PK')}</div>
                              </div>
                            : <div style={{ textAlign: 'right', padding: '2px 6px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '2px' }}>
                                <div style={{ fontSize: '7pt', fontWeight: 800, color: '#16a34a' }}>All Settled ✓</div>
                              </div>
                          }
                        </div>
                        {/* Sales invoices table */}
                        {(c.bills || []).length > 0 ? (
                          <>
                            <div style={{ fontSize: '5.5pt', fontWeight: 700, color: '#1a56db', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>Outstanding Sales (Qaraz)</div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '6.5pt', marginBottom: hasCustomBills ? '4px' : 0 }}>
                              <thead>
                                <tr style={{ background: '#1a56db', color: '#fff' }}>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'center', border: '1px solid #aaa', width: '52px' }}>Date</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'left', border: '1px solid #aaa' }}>Invoice #</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '72px' }}>Total</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '60px' }}>Paid</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '70px' }}>Remaining</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(c.bills || []).map((b, bi) => {
                                  const bal = b.balance_due || 0;
                                  const settled = bal <= 0.01;
                                  return (
                                    <tr key={bi} style={{ background: bi % 2 === 1 ? '#fafafa' : '#fff', opacity: settled ? 0.65 : 1 }}>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'center' }}>{b.date_created ? b.date_created.slice(0, 10) : '—'}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px' }}>#{b.id}{settled ? ' ✓' : ''}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right' }}>PKR {Math.round(b.total || 0).toLocaleString('en-PK')}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right' }}>PKR {Math.round(b.amount_paid || 0).toLocaleString('en-PK')}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: settled ? '#16a34a' : '#dc2626' }}>
                                        {settled ? 'Settled' : `PKR ${Math.round(bal).toLocaleString('en-PK')}`}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </>
                        ) : (
                          <div style={{ fontSize: '6.5pt', color: '#888', padding: '2px 0', fontStyle: 'italic' }}>No outstanding sales.</div>
                        )}
                        {/* Custom khata bills (only if balance > 0) */}
                        {hasCustomBills && (
                          <>
                            <div style={{ fontSize: '5.5pt', fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>Custom Bills (Khata)</div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '6.5pt' }}>
                              <thead>
                                <tr style={{ background: '#7c3aed', color: '#fff' }}>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'center', border: '1px solid #aaa', width: '52px' }}>Date</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'left', border: '1px solid #aaa' }}>Bill Title</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '72px' }}>Total</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '60px' }}>Paid</th>
                                  <th style={{ padding: '2.5px 4px', textAlign: 'right', border: '1px solid #aaa', width: '70px' }}>Remaining</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(c.custom_bills || []).map((k, ki) => {
                                  const bal = Math.max(0, k.balance_due || 0);
                                  return (
                                    <tr key={ki} style={{ background: ki % 2 === 1 ? '#faf5ff' : '#fff' }}>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'center' }}>{k.date_created ? k.date_created.slice(0, 10) : '—'}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px' }}>{k.title || 'Bill'}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right' }}>PKR {Math.round(k.total_amount || 0).toLocaleString('en-PK')}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right' }}>PKR {Math.round(k.amount_paid || 0).toLocaleString('en-PK')}</td>
                                      <td style={{ border: '1px solid #ccc', padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: '#7c3aed' }}>
                                        PKR {Math.round(bal).toLocaleString('en-PK')}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </>
                        )}
                        {/* Footer */}
                        <div style={{ marginTop: 'auto', paddingTop: '3px', borderTop: '1.5px solid #1a56db', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '6pt', color: '#888' }}>Receiver signature: _________________________</div>
                          <div style={{ fontSize: '7.5pt', fontWeight: 900, color: outstanding > 0.01 ? '#dc2626' : '#16a34a' }}>
                            {outstanding > 0.01 ? `TOTAL DUE: PKR ${Math.round(outstanding).toLocaleString('en-PK')}` : 'SETTLED ✓'}
                          </div>
                        </div>
                      </div>
                    );
                  };
                  return pages.map((pg, pi) => (
                    <div key={pi} className="bg-white shadow-2xl" style={{ width: '210mm', minHeight: '297mm' }}>
                      <KhataHalf c={pg.top} />
                      {pg.bot && (
                        <>
                          <div style={{ borderTop: '1.5px dashed #aaa', margin: '0 8mm', position: 'relative' }}>
                            <span style={{ position: 'absolute', left: '-5mm', top: '-7px', fontSize: '9px', color: '#aaa' }}>✂</span>
                          </div>
                          <KhataHalf c={pg.bot} />
                        </>
                      )}
                    </div>
                  ));
                })()}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* WhatsApp popup */}
      {showWaPopup && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-sm flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <MessageCircle size={15} className="text-emerald-500" />
                <span className="text-sm font-semibold">WhatsApp Message</span>
              </div>
              <button onClick={() => { setShowWaPopup(false); setWaImageCopied(null); }} className="text-muted-foreground hover:text-foreground p-1 rounded-[calc(var(--radius)-2px)] transition-colors">
                <X size={15} />
              </button>
            </div>
            <div className="p-4">
              <p className="text-xs text-muted-foreground mb-2">Edit the message before sending:</p>
              <textarea
                value={waPopupMsg}
                onChange={e => setWaPopupMsg(e.target.value)}
                className="w-full h-56 rounded-[0.75rem] border border-border bg-muted/40 px-3 py-2.5 text-xs font-mono resize-none focus:outline-hidden focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div className="flex gap-2 px-4 pb-2">
              <button onClick={() => { setShowWaPopup(false); setWaImageCopied(null); }} className="flex-1 h-9 rounded-[0.75rem] border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">
                Cancel
              </button>
              <button onClick={confirmSendWa} className="flex-1 h-9 rounded-[0.75rem] bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5">
                <MessageCircle size={13} /> Send Text
              </button>
            </div>
            <div className="px-4 pb-4 pt-1 border-t border-border/40 mt-1">
              <p className="text-[10px] text-muted-foreground mb-2 font-medium uppercase tracking-wider">Or send full statement with attachment</p>
              <div className="flex gap-2">
                <button
                  onClick={() => waShareStatement('pdf')}
                  disabled={waSending !== null}
                  className="flex-1 h-9 rounded-[0.75rem] border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {waSending === 'pdf' ? '⏳ Saving…' : '📄 PDF Statement'}
                </button>
                <button
                  onClick={() => waShareStatement('image')}
                  disabled={waSending !== null}
                  className="flex-1 h-9 rounded-[0.75rem] border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 text-xs font-bold hover:bg-blue-50 dark:hover:bg-blue-950 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {waSending === 'image' ? '⏳ Opening…' : '🖼️ Image Statement'}
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1.5 text-center">
                Image → copies to clipboard &amp; opens WhatsApp · PDF → saved to Downloads
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}

      {panelPaymentPopup && createPortal(
        <div
          className="fixed inset-0 z-[10001] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setPanelPaymentPopup(null); }}
        >
          <div className="bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-sm flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                <CreditCard size={15} className="text-emerald-500" />
                <span className="text-sm font-semibold">Payment Details</span>
              </div>
              <button onClick={() => setPanelPaymentPopup(null)} className="text-muted-foreground hover:text-foreground p-1 rounded-[calc(var(--radius)-2px)] transition-colors">
                <X size={15} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="rounded-[0.75rem] bg-emerald-500/8 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">Amount Paid</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">{fmtPKR(Number(panelPaymentPopup.amount) || 0)}</span>
              </div>
              <div className="rounded-[0.75rem] border border-border overflow-hidden divide-y divide-border/60">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-[11px] text-muted-foreground">Date</span>
                  <span className="text-xs font-semibold">{new Date(panelPaymentPopup.date_added || panelPaymentPopup.date_created).toLocaleString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                {(panelPaymentPopup.account_name || panelPaymentPopup.account_type) && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground">Account</span>
                    <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full',
                      panelPaymentPopup.account_type === 'bank' ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400' :
                      panelPaymentPopup.account_type === 'online' ? 'bg-purple-500/10 text-purple-700 dark:text-purple-400' :
                      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    )}>
                      {panelPaymentPopup.account_name || 'Default'}
                    </span>
                  </div>
                )}
                {panelPaymentPopup.sale_id && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground">Applied to</span>
                    <span className="text-xs font-semibold text-primary">
                      {(() => {
                        const linked = (customerDetails?.sales || []).find((s) => s.id === panelPaymentPopup.sale_id);
                        return linked ? formatInvoiceId(linked.id, linked.date_created) : `Sale #${panelPaymentPopup.sale_id}`;
                      })()}
                    </span>
                  </div>
                )}
                {panelPaymentPopup.notes && (
                  <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <span className="text-[11px] text-muted-foreground shrink-0">Note</span>
                    <span className="text-xs text-foreground text-right">{panelPaymentPopup.notes}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}