import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useIsMounted } from '../hooks/useIsMounted';
import { useConfirm } from '../hooks/useConfirm';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, FileText, X, Users, UserPlus, Pencil, Phone, BadgeDollarSign, History, Image, Printer, Loader2, HandCoins, ArrowDownCircle, ArrowUpCircle, Banknote, Search, CalendarDays, ChevronLeft, ChevronRight, MoreHorizontal, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, } from '../ui/dropdown-menu';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { useNotifications } from '../hooks/useNotifications';
import { cn } from '../lib/utils';
import { useModules } from '../hooks/useModules';
import { api } from '../api';
import { useReloadOn } from '../records';
import EmployeePortal, { PaySalaryDialog, UdharDialog, ymAdd, ymNow } from '../components/employees/EmployeePortal';
const fmtPKR = (n) => 'PKR ' + Math.round(n ?? 0).toLocaleString('en-PK');
const fadeUp = {
    hidden: { opacity: 0, y: 16 },
    show: (i = 0) => ({
        opacity: 1, y: 0,
        transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1], delay: i * 0.06 },
    }),
};
/* ═══════════════════════════════════════════════════════════════════════════
   ISOLATED MODAL COMPONENTS
═══════════════════════════════════════════════════════════════════════════ */
/* ─── AddEmployeeModal ─────────────────────────────────────────────────── */
function AddEmployeeModal({ isOpen, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [name, setName] = useState('');
    const [role, setRole] = useState('');
    const [monthlySalary, setMonthlySalary] = useState('');
    const [phone, setPhone] = useState('');
    const [notes, setNotes] = useState('');
    useEffect(() => {
        if (!isOpen) {
            setName('');
            setRole('');
            setMonthlySalary('');
            setPhone('');
            setNotes('');
        }
    }, [isOpen]);
    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimName = name.trim();
        if (!trimName) {
            addNotification('Validation', 'Employee name is required.', 'warning');
            return;
        }
        if (trimName.length > 80) {
            addNotification('Validation', 'Name must be 80 characters or less.', 'warning');
            return;
        }
        const salary = parseFloat(monthlySalary) || 0;
        if (salary < 0) {
            addNotification('Validation', 'Salary cannot be negative.', 'warning');
            return;
        }
        const trimPhone = phone.trim();
        if (trimPhone) {
            const digits = trimPhone.replace(/[\s\-()]/g, '');
            if (digits.length < 7 || digits.length > 15 || !/^\d+$/.test(digits)) {
                addNotification('Invalid Phone', 'Phone must contain 7–15 digits.', 'warning');
                return;
            }
        }
        try {
            const res = await api.addEmployee({
                name: trimName, role, monthly_salary: salary, phone: trimPhone, notes,
            });
            if (res.success) {
                addNotification('Employee Added', `${trimName} added to payroll.`, 'success');
                onClose();
                onSaved();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
    };
    return (<AnimatePresence>
      {isOpen && (<motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose}/>
          <motion.div className="relative bg-card rounded-2xl border border-border/60 shadow-2xl w-full max-w-md overflow-hidden" initial={{ scale: 0.95, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 8 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            <div className="bg-emerald-500/5 border-b border-emerald-500/15 px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
                  <UserPlus size={15} className="text-emerald-500"/>
                </div>
                <div>
                  <p className="font-semibold text-sm">Add Employee</p>
                  <p className="text-[11px] text-muted-foreground">New payroll member</p>
                </div>
              </div>
              <button onClick={onClose} className="w-7 h-7 rounded-lg hover:bg-muted/60 flex items-center justify-center text-muted-foreground">
                <X size={15}/>
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5 col-span-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <Input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Muhammad Ali" className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Role / Position</label>
                    <Input value={role} onChange={e => setRole(e.target.value)} placeholder="e.g. Cashier" className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Monthly Salary (PKR)</label>
                    <Input type="number" min="0" value={monthlySalary} onChange={e => setMonthlySalary(e.target.value)} placeholder="25000" className="h-10 font-mono"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phone</label>
                    <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="0300-1234567" className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notes</label>
                    <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" className="h-10"/>
                  </div>
                </div>
              </div>
              <div className="px-5 py-4 border-t border-border/60 bg-muted/20 flex justify-end gap-3">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
                <Button type="submit" size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                  <UserPlus size={14}/> Add Employee
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>);
}
/* ─── EditEmployeeModal ────────────────────────────────────────────────── */
function EditEmployeeModal({ isOpen, employee, onClose, onSaved }) {
    const { addNotification } = useNotifications();
    const [name, setName] = useState('');
    const [role, setRole] = useState('');
    const [monthlySalary, setMonthlySalary] = useState('');
    const [phone, setPhone] = useState('');
    const [notes, setNotes] = useState('');
    useEffect(() => {
        if (isOpen && employee) {
            setName(employee.name || '');
            setRole(employee.role || '');
            setMonthlySalary(employee.monthly_salary ? String(employee.monthly_salary) : '');
            setPhone(employee.phone || '');
            setNotes(employee.notes || '');
        }
    }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!employee)
            return;
        const trimName = name.trim();
        if (!trimName) {
            addNotification('Validation', 'Employee name is required.', 'warning');
            return;
        }
        if (trimName.length > 80) {
            addNotification('Validation', 'Name must be 80 characters or less.', 'warning');
            return;
        }
        const salary = parseFloat(monthlySalary) || 0;
        if (salary < 0) {
            addNotification('Validation', 'Salary cannot be negative.', 'warning');
            return;
        }
        const trimPhone = phone.trim();
        if (trimPhone) {
            const digits = trimPhone.replace(/[\s\-()]/g, '');
            if (digits.length < 7 || digits.length > 15 || !/^\d+$/.test(digits)) {
                addNotification('Invalid Phone', 'Phone must contain 7–15 digits.', 'warning');
                return;
            }
        }
        try {
            const res = await api.updateEmployee(employee.id, {
                name: trimName, role, monthly_salary: salary, phone: trimPhone, notes, is_active: employee.is_active,
            });
            if (res.success) {
                addNotification('Updated', `${trimName} updated.`, 'success');
                onClose();
                onSaved();
            }
            else
                throw new Error(res.error);
        }
        catch (e) {
            addNotification('Error', e.message, 'error');
        }
    };
    return (<AnimatePresence>
      {isOpen && (<motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose}/>
          <motion.div className="relative bg-card rounded-2xl border border-border/60 shadow-2xl w-full max-w-md overflow-hidden" initial={{ scale: 0.95, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 8 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            <div className="bg-blue-500/5 border-b border-blue-500/15 px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                  <Pencil size={14} className="text-blue-500"/>
                </div>
                <div>
                  <p className="font-semibold text-sm">Edit Employee</p>
                  <p className="text-[11px] text-muted-foreground truncate max-w-[200px]">{employee?.name}</p>
                </div>
              </div>
              <button onClick={onClose} className="w-7 h-7 rounded-lg hover:bg-muted/60 flex items-center justify-center text-muted-foreground">
                <X size={15}/>
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5 col-span-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Full Name <span className="text-rose-500">*</span></label>
                    <Input required value={name} onChange={e => setName(e.target.value)} className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Role</label>
                    <Input value={role} onChange={e => setRole(e.target.value)} placeholder="e.g. Cashier" className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Monthly Salary (PKR)</label>
                    <Input type="number" min="0" value={monthlySalary} onChange={e => setMonthlySalary(e.target.value)} className="h-10 font-mono"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phone</label>
                    <Input value={phone} onChange={e => setPhone(e.target.value)} className="h-10"/>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notes</label>
                    <Input value={notes} onChange={e => setNotes(e.target.value)} className="h-10"/>
                  </div>
                </div>
              </div>
              <div className="px-5 py-4 border-t border-border/60 bg-muted/20 flex justify-end gap-3">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
                <Button type="submit" size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                  <Pencil size={13}/> Save Changes
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>);
}
/* ─── Salary slip HTML builder ─────────────────────────────────────────── */
function buildSalarySlipHtml(emp, amount, month, datePaid, deductions = 0) {
    const gross = deductions > 0 ? amount + deductions : 0;
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background:#fff; color:#1a1a1a; }
  .slip { max-width:520px; margin:40px auto; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; }
  .header { background:linear-gradient(135deg,#064e3b,#065f46); color:#fff; padding:28px 32px; }
  .header h1 { font-size:20px; font-weight:700; letter-spacing:.5px; }
  .header p  { font-size:12px; opacity:.75; margin-top:4px; }
  .body { padding:28px 32px; }
  .row { display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9; }
  .row:last-child { border-bottom:none; }
  .label { font-size:12px; color:#64748b; font-weight:500; }
  .value { font-size:13px; font-weight:600; color:#1e293b; }
  .deduct-row { display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9; }
  .deduct-label { font-size:12px; color:#dc2626; font-weight:500; }
  .deduct-value { font-size:13px; font-weight:600; color:#dc2626; }
  .amount-row { background:#f0fdf4; border-radius:8px; padding:14px 20px; margin-top:20px; display:flex; justify-content:space-between; align-items:center; }
  .amount-label { font-size:13px; color:#047857; font-weight:600; }
  .amount-value { font-size:22px; font-weight:800; color:#064e3b; }
  .footer { text-align:center; padding:16px; font-size:11px; color:#94a3b8; border-top:1px solid #f1f5f9; }
</style></head>
<body>
<div class="slip">
  <div class="header">
    <h1>Salary Slip</h1>
    <p>Confidential — For employee use only</p>
  </div>
  <div class="body">
    <div class="row"><span class="label">Employee Name</span><span class="value">${emp.name}</span></div>
    ${emp.role ? `<div class="row"><span class="label">Designation</span><span class="value">${emp.role}</span></div>` : ''}
    ${emp.phone ? `<div class="row"><span class="label">Phone</span><span class="value">${emp.phone}</span></div>` : ''}
    <div class="row"><span class="label">Salary Month</span><span class="value">${month || '—'}</span></div>
    <div class="row"><span class="label">Date of Payment</span><span class="value">${datePaid}</span></div>
    ${gross > 0 ? `<div class="row"><span class="label">Gross Salary</span><span class="value">PKR ${Math.round(gross).toLocaleString('en-PK')}</span></div>
    <div class="deduct-row"><span class="deduct-label">Udhar Deduction</span><span class="deduct-value">− PKR ${Math.round(deductions).toLocaleString('en-PK')}</span></div>` : ''}
    <div class="amount-row">
      <span class="amount-label">Net Salary Paid</span>
      <span class="amount-value">PKR ${Math.round(amount).toLocaleString('en-PK')}</span>
    </div>
  </div>
  <div class="footer">Generated by OsaTech POS · ${new Date().toLocaleDateString('en-PK')}</div>
</div>
</body></html>`;
}
/* ─── Udhar (goods/cash taken) report HTML builder ─────────────────────── */
function buildUdharReportHtml(emp, records, balance) {
    const rows = records.map(r => `
    <tr>
      <td>${new Date(r.date_added).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
      <td>${r.description || (r.type === 'advance' ? 'Goods/cash taken' : 'Repayment')}</td>
      <td style="text-align:right;color:${r.type === 'advance' ? '#b91c1c' : '#047857'};font-weight:700;">
        ${r.type === 'advance' ? '+' : '−'}PKR ${Math.round(r.amount).toLocaleString('en-PK')}
      </td>
    </tr>`).join('');
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background:#fff; color:#1a1a1a; }
  .doc { max-width:600px; margin:40px auto; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; }
  .header { background:linear-gradient(135deg,#7c2d12,#9a3412); color:#fff; padding:28px 32px; }
  .header h1 { font-size:20px; font-weight:700; letter-spacing:.5px; }
  .header p  { font-size:12px; opacity:.8; margin-top:4px; }
  .body { padding:24px 32px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th { text-align:left; font-size:10px; text-transform:uppercase; letter-spacing:.05em; color:#94a3b8; padding:8px 4px; border-bottom:2px solid #f1f5f9; }
  td { padding:10px 4px; border-bottom:1px solid #f1f5f9; }
  .balance-row { background:#fff7ed; border-radius:8px; padding:14px 20px; margin-top:20px; display:flex; justify-content:space-between; align-items:center; }
  .balance-label { font-size:13px; color:#9a3412; font-weight:600; }
  .balance-value { font-size:22px; font-weight:800; color:#7c2d12; }
  .footer { text-align:center; padding:16px; font-size:11px; color:#94a3b8; border-top:1px solid #f1f5f9; }
</style></head>
<body>
<div class="doc">
  <div class="header">
    <h1>Udhar / Advance Statement</h1>
    <p>${emp.name}${emp.role ? ` · ${emp.role}` : ''}</p>
  </div>
  <div class="body">
    <table>
      <thead><tr><th>Date</th><th>Description</th><th style="text-align:right;">Amount</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="3" style="text-align:center;color:#94a3b8;padding:20px;">No entries</td></tr>'}</tbody>
    </table>
    <div class="balance-row">
      <span class="balance-label">${balance >= 0 ? 'Outstanding Balance (owed by employee)' : 'Credit (owed to employee)'}</span>
      <span class="balance-value">PKR ${Math.round(Math.abs(balance)).toLocaleString('en-PK')}</span>
    </div>
  </div>
  <div class="footer">Generated by OsaTech POS · ${new Date().toLocaleDateString('en-PK')}</div>
</div>
</body></html>`;
}
/* ─── EmployeeSalaryHistoryModal ───────────────────────────────────────── */
function EmployeeSalaryHistoryModal({ employee, onClose }) {
    const { addNotification } = useNotifications();
    const [records, setRecords] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [busy, setBusy] = useState({});
    const isOpen = !!employee;
    const fetchRecords = (limit) => {
        if (!employee)
            return Promise.resolve();
        return api.getExpenses({ employeeId: employee.id, dateFilter: 'all', limit }).then((res) => {
            if (res?.success) {
                const rows = (Array.isArray(res.data) ? res.data : res.data?.expenses) ?? [];
                setRecords(rows);
                setTotal(Number(res.total) || rows.length);
            }
        }).catch(() => { });
    };
    useEffect(() => {
        if (!employee) {
            setRecords([]);
            setTotal(0);
            return;
        }
        setLoading(true);
        setExpanded(false);
        fetchRecords(20).finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [employee]);
    const handleLoadMore = () => {
        setLoadingMore(true);
        setExpanded(true);
        fetchRecords(200).finally(() => setLoadingMore(false));
    };
    const parseMonth = (title) => {
        const m = title.match(/\(([^)]+)\)/);
        return m ? m[1] : '—';
    };
    const setBusyFor = (id, val) => setBusy(prev => ({ ...prev, [id]: val }));
    const handleWhatsApp = (e) => {
        if (!employee)
            return;
        const month = parseMonth(e.title);
        const datePaid = new Date(e.date_added).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
        const lines = [
            `*Salary Slip — ${employee.name}*`,
            employee.role ? `Role: ${employee.role}` : '',
            `Month: ${month}`,
            `Date: ${datePaid}`,
            `*Net Salary: PKR ${Math.round(e.amount).toLocaleString('en-PK')}*`,
            '',
            '_Generated by OsaTech POS_',
        ].filter(Boolean).join('\n');
        const phone = employee.phone ? employee.phone.replace(/\D/g, '') : '';
        const url = phone
            ? `https://wa.me/${phone.startsWith('92') ? phone : '92' + phone.replace(/^0/, '')}?text=${encodeURIComponent(lines)}`
            : `https://wa.me/?text=${encodeURIComponent(lines)}`;
        api.openExternalUrl(url);
    };
    const handlePdf = async (e) => {
        if (!employee)
            return;
        setBusyFor(e.id, true);
        try {
            const month = parseMonth(e.title);
            const datePaid = new Date(e.date_added).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
            const html = buildSalarySlipHtml(employee, e.amount, month, datePaid);
            await api.saveInvoicePdf(html);
        }
        catch (err) {
            addNotification('PDF Error', err.message, 'error');
        }
        finally {
            setBusyFor(e.id, false);
        }
    };
    const handleImage = async (e) => {
        if (!employee)
            return;
        setBusyFor(e.id, true);
        try {
            const month = parseMonth(e.title);
            const datePaid = new Date(e.date_added).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
            const html = buildSalarySlipHtml(employee, e.amount, month, datePaid);
            const res = await api.saveHtmlAsImage(html);
            if (!res?.success)
                throw new Error(res?.error || 'Failed to save image');
        }
        catch (err) {
            addNotification('Image Error', err.message, 'error');
        }
        finally {
            setBusyFor(e.id, false);
        }
    };
    const handlePrint = async (e) => {
        if (!employee)
            return;
        setBusyFor(e.id, true);
        try {
            const month = parseMonth(e.title);
            const datePaid = new Date(e.date_added).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
            const html = buildSalarySlipHtml(employee, e.amount, month, datePaid);
            const res = await api.printViaElectronDialog(html);
            if (!res?.success && res?.fallback !== 'browser')
                throw new Error(res?.error || 'Print failed');
        }
        catch (err) {
            addNotification('Print Error', err.message, 'error');
        }
        finally {
            setBusyFor(e.id, false);
        }
    };
    return (<AnimatePresence>
      {isOpen && (<motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose}/>
          <motion.div className="relative bg-card rounded-2xl border border-border/60 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col" style={{ maxHeight: '80vh' }} initial={{ scale: 0.95, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 8 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b bg-emerald-950 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                  <History size={16} className="text-emerald-300"/>
                </div>
                <div>
                  <p className="font-bold text-white text-sm">Salary History</p>
                  <p className="text-emerald-300/70 text-[11px]">{employee?.name}{employee?.role ? ` · ${employee.role}` : ''}</p>
                </div>
              </div>
              <button onClick={onClose} className="text-white/40 hover:text-white/80 transition-colors p-1 rounded-lg hover:bg-white/10">
                <X size={16}/>
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto flex-1">
              {loading ? (<div className="flex items-center justify-center py-16 text-muted-foreground text-sm">Loading…</div>) : records.length === 0 ? (<div className="flex flex-col items-center justify-center py-16 gap-2 text-muted-foreground">
                  <BadgeDollarSign size={28} className="opacity-30"/>
                  <p className="text-sm">No salary payments recorded yet</p>
                </div>) : (<div className="divide-y divide-border/40">
                  {records.map((e, idx) => {
                    const month = parseMonth(e.title);
                    const isBusy = busy[e.id];
                    return (<motion.div key={e.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, delay: idx * 0.03 }} className="grid grid-cols-[1fr_auto_auto] gap-3 items-center px-5 py-3.5 hover:bg-muted/20 transition-colors">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{month}</p>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">
                            {new Date(e.date_added).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                        </div>
                        <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          PKR {Math.round(e.amount).toLocaleString('en-PK')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => handleWhatsApp(e)} disabled={isBusy} title="Send via WhatsApp" className="h-8 w-8 rounded-lg flex items-center justify-center bg-[#25D366]/10 hover:bg-[#25D366]/25 text-[#25D366] transition-colors disabled:opacity-40">
                            <Phone size={13}/>
                          </button>
                          <button onClick={() => handlePdf(e)} disabled={isBusy} title="Download PDF" className="h-8 w-8 rounded-lg flex items-center justify-center bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 transition-colors disabled:opacity-40">
                            <FileText size={13}/>
                          </button>
                          <button onClick={() => handleImage(e)} disabled={isBusy} title="Save as Image" className="h-8 w-8 rounded-lg flex items-center justify-center bg-violet-500/10 hover:bg-violet-500/20 text-violet-500 transition-colors disabled:opacity-40">
                            <Image size={13}/>
                          </button>
                          <button onClick={() => handlePrint(e)} disabled={isBusy} title="Print" className="h-8 w-8 rounded-lg flex items-center justify-center bg-muted/60 hover:bg-muted text-muted-foreground transition-colors disabled:opacity-40">
                            <Printer size={13}/>
                          </button>
                        </div>
                      </motion.div>);
                })}
                </div>)}
              {!loading && !expanded && total > records.length && (<button type="button" onClick={handleLoadMore} disabled={loadingMore} className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-primary hover:bg-muted/30 border-t border-border/20 transition-colors">
                  {loadingMore ? <Loader2 size={12} className="animate-spin"/> : null}
                  Load more (up to 200)
                </button>)}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-border/40 flex items-center justify-between flex-shrink-0 bg-muted/10">
              <span className="text-xs text-muted-foreground">
                {total > records.length ? `Latest ${records.length} of ${total}` : `${records.length} payment${records.length !== 1 ? 's' : ''}`}
              </span>
              <button onClick={onClose} className="text-xs text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5 rounded-lg hover:bg-muted">
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>);
}
/* ─── EmployeeUdharHistoryModal ─────────────────────────────────────────── */
function EmployeeUdharHistoryModal({ employee, onClose }) {
    const { addNotification } = useNotifications();
    const [records, setRecords] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [sending, setSending] = useState(false);
    const isOpen = !!employee;
    const fetchRecords = (limit) => {
        if (!employee)
            return Promise.resolve();
        return api.getEmployeeAdvances(employee.id, limit).then((res) => {
            if (res?.success) {
                setRecords(res.data || []);
                setTotal(Number(res.total) || (res.data || []).length);
            }
        }).catch(() => { });
    };
    useEffect(() => {
        if (!employee) {
            setRecords([]);
            setTotal(0);
            return;
        }
        setLoading(true);
        setExpanded(false);
        fetchRecords(20).finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [employee]);
    const handleLoadMore = () => {
        setLoadingMore(true);
        setExpanded(true);
        fetchRecords(200).finally(() => setLoadingMore(false));
    };
    const balance = Number(employee?.outstanding_balance) || 0;
    const handleWhatsApp = () => {
        if (!employee)
            return;
        const html = buildUdharReportHtml(employee, records, balance);
        const lines = [
            `*Udhar Statement — ${employee.name}*`,
            employee.role ? `Role: ${employee.role}` : '',
            '',
            ...records.slice(0, 20).map(r => `${new Date(r.date_added).toLocaleDateString('en-PK', { day: '2-digit', month: 'short' })} — ${r.description || (r.type === 'advance' ? 'Goods/cash taken' : 'Repayment')}: ${r.type === 'advance' ? '+' : '-'}PKR ${Math.round(r.amount).toLocaleString('en-PK')}`),
            '',
            `*${balance >= 0 ? 'Outstanding Balance' : 'Credit'}: PKR ${Math.round(Math.abs(balance)).toLocaleString('en-PK')}*`,
            '',
            '_Generated by OsaTech POS_',
        ].filter(Boolean).join('\n');
        const phone = employee.phone ? employee.phone.replace(/\D/g, '') : '';
        const url = phone
            ? `https://wa.me/${phone.startsWith('92') ? phone : '92' + phone.replace(/^0/, '')}?text=${encodeURIComponent(lines)}`
            : `https://wa.me/?text=${encodeURIComponent(lines)}`;
        api.openExternalUrl(url);
        void html; // report HTML is used by PDF/Print instead of the WhatsApp text version
    };
    const handlePdf = async () => {
        if (!employee)
            return;
        setSending(true);
        try {
            const html = buildUdharReportHtml(employee, records, balance);
            await api.saveInvoicePdf(html);
        }
        catch (err) {
            addNotification('PDF Error', err.message, 'error');
        }
        finally {
            setSending(false);
        }
    };
    const handlePrint = async () => {
        if (!employee)
            return;
        setSending(true);
        try {
            const html = buildUdharReportHtml(employee, records, balance);
            const res = await api.printViaElectronDialog(html);
            if (!res?.success && res?.fallback !== 'browser')
                throw new Error(res?.error || 'Print failed');
        }
        catch (err) {
            addNotification('Print Error', err.message, 'error');
        }
        finally {
            setSending(false);
        }
    };
    return (<AnimatePresence>
      {isOpen && (<motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose}/>
          <motion.div className="relative bg-card rounded-2xl border border-border/60 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col" style={{ maxHeight: '80vh' }} initial={{ scale: 0.95, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 8 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b bg-amber-950/90 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
                  <HandCoins size={16} className="text-amber-300"/>
                </div>
                <div>
                  <p className="font-bold text-white text-sm">Udhar History</p>
                  <p className="text-amber-300/70 text-[11px]">{employee?.name}{employee?.role ? ` · ${employee.role}` : ''}</p>
                </div>
              </div>
              <button onClick={onClose} className="text-white/40 hover:text-white/80 transition-colors p-1 rounded-lg hover:bg-white/10">
                <X size={16}/>
              </button>
            </div>

            {/* Balance strip */}
            <div className={cn('px-5 py-3 border-b border-border/40 flex items-center justify-between', balance > 0 ? 'bg-rose-500/5' : balance < 0 ? 'bg-emerald-500/5' : 'bg-muted/10')}>
              <span className="text-xs text-muted-foreground font-medium">
                {balance > 0 ? 'Owed by employee' : balance < 0 ? 'Owed to employee' : 'Balance'}
              </span>
              <span className={cn('text-lg font-black font-mono', balance > 0 ? 'text-rose-600' : balance < 0 ? 'text-emerald-600' : 'text-muted-foreground')}>
                {fmtPKR(Math.abs(balance))}
              </span>
            </div>

            {/* Body */}
            <div className="overflow-y-auto flex-1">
              {loading ? (<div className="flex items-center justify-center py-16 text-muted-foreground text-sm">Loading…</div>) : records.length === 0 ? (<div className="flex flex-col items-center justify-center py-16 gap-2 text-muted-foreground">
                  <HandCoins size={28} className="opacity-30"/>
                  <p className="text-sm">No udhar entries recorded yet</p>
                </div>) : (<div className="divide-y divide-border/40">
                  {records.map((r, idx) => (<motion.div key={r.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, delay: idx * 0.03 }} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-muted/20 transition-colors">
                      <div className="min-w-0 flex items-center gap-2.5">
                        {r.type === 'advance'
                        ? <ArrowUpCircle size={16} className="text-rose-500 shrink-0"/>
                        : <ArrowDownCircle size={16} className="text-emerald-500 shrink-0"/>}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{r.description || (r.type === 'advance' ? 'Goods/cash taken' : 'Repayment')}</p>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">
                            {new Date(r.date_added).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                        </div>
                      </div>
                      <span className={cn('font-mono font-bold text-sm shrink-0', r.type === 'advance' ? 'text-rose-600' : 'text-emerald-600')}>
                        {r.type === 'advance' ? '+' : '−'}{fmtPKR(r.amount)}
                      </span>
                    </motion.div>))}
                </div>)}
              {!loading && !expanded && total > records.length && (<button type="button" onClick={handleLoadMore} disabled={loadingMore} className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-primary hover:bg-muted/30 border-t border-border/20 transition-colors">
                  {loadingMore ? <Loader2 size={12} className="animate-spin"/> : null}
                  Load more (up to 200)
                </button>)}
            </div>

            {/* Footer — send/print the whole statement */}
            <div className="px-5 py-3 border-t border-border/40 flex items-center justify-between flex-shrink-0 bg-muted/10 gap-2">
              <span className="text-xs text-muted-foreground shrink-0">
                {total > records.length ? `Latest ${records.length} of ${total}` : `${records.length} entr${records.length !== 1 ? 'ies' : 'y'}`}
              </span>
              <div className="flex items-center gap-1.5">
                <button onClick={handleWhatsApp} disabled={sending || records.length === 0} title="Send via WhatsApp" className="h-8 w-8 rounded-lg flex items-center justify-center bg-[#25D366]/10 hover:bg-[#25D366]/25 text-[#25D366] transition-colors disabled:opacity-40">
                  <Phone size={13}/>
                </button>
                <button onClick={handlePdf} disabled={sending || records.length === 0} title="Download PDF" className="h-8 w-8 rounded-lg flex items-center justify-center bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 transition-colors disabled:opacity-40">
                  <FileText size={13}/>
                </button>
                <button onClick={handlePrint} disabled={sending || records.length === 0} title="Print" className="h-8 w-8 rounded-lg flex items-center justify-center bg-muted/60 hover:bg-muted text-muted-foreground transition-colors disabled:opacity-40">
                  <Printer size={13}/>
                </button>
                <button onClick={onClose} className="text-xs text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5 rounded-lg hover:bg-muted ml-1">
                  Close
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>);
}
/* ═══════════════════════════════════════════════════════════════════════════
   MAIN PAGE COMPONENT
═══════════════════════════════════════════════════════════════════════════ */
// ── Attendance Modal ──────────────────────────────────────────────────────────
const STATUS_CONFIG = {
    present: { label: 'P', color: 'bg-emerald-500 text-white border-emerald-600', ring: 'ring-emerald-400' },
    absent: { label: 'A', color: 'bg-rose-500 text-white border-rose-600', ring: 'ring-rose-400' },
    half_day: { label: '½', color: 'bg-amber-500 text-white border-amber-600', ring: 'ring-amber-400' },
};
function AttendanceModal({ employee, onClose }) {
    const today = new Date();
    const [year, setYear] = useState(today.getFullYear());
    const [month, setMonth] = useState(today.getMonth()); // 0-indexed
    const [records, setRecords] = useState({});
    const [saving, setSaving] = useState(null);
    const [summary, setSummary] = useState({ present: 0, absent: 0, half_day: 0 });
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const load = useCallback(async () => {
        const [attRes, sumRes] = await Promise.all([
            api.getAttendance(employee.id, monthKey),
            api.getAttendanceSummary(employee.id, monthKey),
        ]);
        if (attRes?.success) {
            const map = {};
            for (const r of (attRes.data || []))
                map[r.date] = r.status;
            setRecords(map);
        }
        if (sumRes?.success)
            setSummary(sumRes.data || { present: 0, absent: 0, half_day: 0 });
    }, [employee.id, monthKey]);
    useEffect(() => { load(); }, [load]);
    const mark = async (date, status) => {
        setSaving(date);
        try {
            await api.markAttendance(employee.id, date, status);
            setRecords(r => ({ ...r, [date]: status }));
            setSummary(s => {
                const prev = records[date];
                const next = { ...s };
                if (prev)
                    next[prev] = Math.max(0, next[prev] - 1);
                next[status] = (next[status] || 0) + 1;
                return next;
            });
        }
        finally {
            setSaving(null);
        }
    };
    const prevMonth = () => { if (month === 0) {
        setMonth(11);
        setYear(y => y - 1);
    }
    else
        setMonth(m => m - 1); };
    const nextMonth = () => { if (month === 11) {
        setMonth(0);
        setYear(y => y + 1);
    }
    else
        setMonth(m => m + 1); };
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const monthName = new Date(year, month).toLocaleString('default', { month: 'long' });
    return (<div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={e => { if (e.target === e.currentTarget)
        onClose(); }}>
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-card border border-border/60 rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
              <CalendarDays size={15} className="text-cyan-500"/>
            </div>
            <div>
              <p className="font-bold text-sm">{employee.name}</p>
              <p className="text-[10px] text-muted-foreground">Attendance</p>
            </div>
          </div>
          <button onClick={onClose} className="h-7 w-7 rounded-lg hover:bg-muted/60 flex items-center justify-center text-muted-foreground">
            <X size={15}/>
          </button>
        </div>

        {/* Month nav */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border/40">
          <button onClick={prevMonth} className="h-7 w-7 rounded-lg hover:bg-muted/60 flex items-center justify-center">
            <ChevronLeft size={15}/>
          </button>
          <span className="text-sm font-bold">{monthName} {year}</span>
          <button onClick={nextMonth} className="h-7 w-7 rounded-lg hover:bg-muted/60 flex items-center justify-center">
            <ChevronRight size={15}/>
          </button>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-3 gap-2 px-5 py-3 border-b border-border/40">
          {[['present', 'emerald'], ['absent', 'rose'], ['half_day', 'amber']].map(([s, c]) => (<div key={s} className={`rounded-lg px-3 py-2 bg-${c}-500/10 border border-${c}-500/20 text-center`}>
              <p className={`text-lg font-bold font-mono text-${c}-600`}>{summary[s]}</p>
              <p className="text-[10px] text-muted-foreground capitalize">{s.replace('_', ' ')}</p>
            </div>))}
        </div>

        {/* Calendar grid */}
        <div className="p-4">
          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 mb-1">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (<div key={d} className="text-center text-[10px] font-bold text-muted-foreground/60 py-1">{d}</div>))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {/* Blank cells before first day */}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => <div key={`b${i}`}/>)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const status = records[dateStr];
            const isToday = dateStr === todayStr;
            const isFuture = dateStr > todayStr;
            const cfg = status ? STATUS_CONFIG[status] : null;
            return (<div key={dateStr} className="flex flex-col items-center gap-0.5">
                  <span className={cn('text-[10px] font-mono', isToday ? 'text-cyan-500 font-bold' : 'text-muted-foreground/60')}>{day}</span>
                  {isFuture ? (<div className="w-7 h-7 rounded-md border border-border/30 bg-muted/20"/>) : (<div className="flex flex-col gap-0.5">
                      {['present', 'absent', 'half_day'].map(s => {
                        const c = STATUS_CONFIG[s];
                        const active = status === s;
                        return (<button key={s} disabled={saving === dateStr} onClick={() => mark(dateStr, s)} className={cn('w-7 h-[18px] rounded text-[10px] font-bold border transition-all', active ? c.color : 'bg-muted/40 border-border/40 text-muted-foreground/50 hover:bg-muted/70')}>
                            {c.label}
                          </button>);
                    })}
                    </div>)}
                </div>);
        })}
          </div>
        </div>

        <div className="px-5 pb-4 text-[10px] text-muted-foreground/50 text-center">
          P = Present · A = Absent · ½ = Half Day
        </div>
      </motion.div>
    </div>);
}
export default function Employees() {
    const mounted = useIsMounted();
    const [employees, setEmployees] = useState([]);
    const [expenseStats, setExpenseStats] = useState({ currentMonthTotal: 0, salaryTotal: 0, salaryCount: 0, salaryRecent: [] });
    const [loading, setLoading] = useState(true);
    const { addNotification } = useNotifications();
    const { modules } = useModules();
    const { confirm, ConfirmDialog } = useConfirm();
    const [accounts, setAccounts] = useState([]);
    const [showAddEmployee, setShowAddEmployee] = useState(false);
    const [editEmployee, setEditEmployee] = useState(null);
    const [payEmployee, setPayEmployee] = useState(null);
    const [historyEmployee, setHistoryEmployee] = useState(null);
    const [udharEmployee, setUdharEmployee] = useState(null);
    const [udharHistoryEmployee, setUdharHistoryEmployee] = useState(null);
    const [attendanceEmployee, setAttendanceEmployee] = useState(null);
    const [portalId, setPortalId] = useState(null);
    const [portalReload, setPortalReload] = useState(0);
    const [payMonth, setPayMonth] = useState(undefined);
    const [salaryStatus, setSalaryStatus] = useState(null);
    // per-employee paid months: { [empId]: Set<'YYYY-MM'> }
    const [salaryMonthMap, setSalaryMonthMap] = useState({});
    const [salaryMonthList, setSalaryMonthList] = useState([]); // last N months ['2026-11','2026-10',...]
    const [salaryPaidAmt, setSalaryPaidAmt] = useState({});
    const refreshSalaryStatus = () => {
        api.getSalaryMonthStatus?.()
            .then((res) => { if (mounted.current && res?.success)
            setSalaryStatus(res.data); })
            .catch(() => { });
        api.getSalaryRecentMonths?.(4)
            .then((res) => {
            if (!mounted.current || !res?.success)
                return;
            const map = {};
            const amt = {};
            for (const row of res.data.rows) {
                if (!map[row.employee_id])
                    map[row.employee_id] = new Set();
                map[row.employee_id].add(row.ym);
                (amt[row.employee_id] ||= {})[row.ym] = Number(row.total) || 0;
            }
            setSalaryMonthMap(map);
            setSalaryPaidAmt(amt);
            setSalaryMonthList(res.data.months);
        })
            .catch(() => { });
    };
    useEffect(() => {
        loadEmployees();
        api.getExpenseStats?.()
            .then((res) => { if (mounted.current && res?.success && res.data)
            setExpenseStats(res.data); })
            .catch(() => { })
            .finally(() => { if (mounted.current)
            setLoading(false); });
        refreshSalaryStatus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (modules.accounting) {
            api.getAccounts?.().then((res) => {
                if (res?.success && res.data?.accounts)
                    setAccounts(res.data.accounts);
            }).catch(() => { });
        }
        else {
            setAccounts([]);
        }
    }, [modules.accounting]);
    const loadEmployees = async () => {
        try {
            const res = await api.getEmployees();
            if (mounted.current && res?.success)
                setEmployees(res.data || []);
        }
        catch { }
    };
    const refreshAll = () => {
        loadEmployees();
        refreshSalaryStatus();
        api.getExpenseStats?.().then((res) => { if (mounted.current && res?.success && res.data)
            setExpenseStats(res.data); }).catch(() => { });
        if (modules.accounting)
            api.getAccounts?.().then((r) => { if (mounted.current && r?.success && r.data?.accounts)
                setAccounts(r.data.accounts); }).catch(() => { });
    };
    // Follow changes made here or arriving from the counter PCs (salary, udhar, staff, accounts).
    useReloadOn(['employee', 'employee_advance', 'expense', 'account', 'account_txn', 'attendance'], () => { refreshAll(); setPortalReload((n) => n + 1); });
    const handleDeleteEmployee = async (emp) => {
        if (!await confirm(`Remove ${emp.name} from payroll? If they have salary or udhar records they are turned off instead, so the record is kept.`, { title: 'Remove employee', confirmLabel: 'Remove' }))
            return;
        try {
            const res = await api.deleteEmployee(emp.id);
            if (res.success && res.data?.deactivated) {
                addNotification('Turned off', `${emp.name} has salary/udhar records, so they were turned off instead of deleted${res.data.owed > 0 ? ` — still owes ${fmtPKR(res.data.owed)}` : ''}.`, 'info');
                loadEmployees();
            }
            else if (res.success) {
                addNotification('Removed', `${emp.name} removed.`, 'info');
                loadEmployees();
            }
            else
                addNotification('Not removed', res.error || 'Try again', 'error');
        }
        catch {
            addNotification('Error', 'Failed to remove employee.', 'error');
        }
    };
    const { salaryTotal, salaryCount, salaryRecent: salaryExpenses } = expenseStats;
    const [empSearch, setEmpSearch] = useState('');
    const activeEmployees = useMemo(() => employees.filter(e => e.is_active), [employees]);
    const totalMonthlyPayroll = useMemo(() => activeEmployees.reduce((s, e) => s + (e.monthly_salary || 0), 0), [activeEmployees]);
    const totalUdharOwed = useMemo(() => employees.reduce((s, e) => s + Math.max(0, Number(e.outstanding_balance) || 0), 0), [employees]);
    const filteredEmployees = useMemo(() => {
        const q = empSearch.trim().toLowerCase();
        if (!q)
            return employees;
        return employees.filter(e => (e.name || '').toLowerCase().includes(q) || (e.role || '').toLowerCase().includes(q) || (e.phone || '').includes(q));
    }, [employees, empSearch]);
    // Salary is paid at the END of the month it is for, so the month that is due is the one that just ended.
    // Once everyone is paid for it, the card moves on to the running month ("pay after the 31st").
    const nowYm = ymNow();
    const prevYm = ymAdd(nowYm, -1);
    const isPaidFor = (id, ym) => !!salaryMonthMap[id]?.has(ym);
    // The month before an employee was added counts too: existing staff still have last month's salary owed.
    const joinedBy = (e, ym) => { const c = String(e.created_at || '').slice(0, 7); return !/^\d{4}-\d{2}$/.test(c) || ymAdd(c, -1) <= ym; };
    const prevUnpaid = useMemo(() => activeEmployees.filter(e => joinedBy(e, prevYm) && !isPaidFor(e.id, prevYm)), [activeEmployees, salaryMonthMap, prevYm]); // eslint-disable-line react-hooks/exhaustive-deps
    const focusYm = prevUnpaid.length ? prevYm : nowYm;
    const focusDue = focusYm < nowYm;
    const focusPeople = useMemo(() => activeEmployees.filter(e => joinedBy(e, focusYm)), [activeEmployees, focusYm]); // eslint-disable-line react-hooks/exhaustive-deps
    const paidSet = useMemo(() => new Set(focusPeople.filter(e => isPaidFor(e.id, focusYm)).map(e => e.id)), [focusPeople, salaryMonthMap, focusYm]); // eslint-disable-line react-hooks/exhaustive-deps
    const currentMonthLabel = useMemo(() => {
        const [y, m] = focusYm.split('-');
        return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }, [focusYm]);
    const focusEndLabel = useMemo(() => { const [y, m] = focusYm.split('-').map(Number); return new Date(y, m, 0).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }); }, [focusYm]);
    const unpaidThisMonth = useMemo(() => focusPeople.filter(e => !paidSet.has(e.id)), [focusPeople, paidSet]);
    // ── View helpers ─────────────────────────────────────────────────────────
    const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('');
    const AVATAR_TONES = [
        'bg-sky-500/10 text-sky-700 dark:text-sky-300',
        'bg-violet-500/10 text-violet-700 dark:text-violet-300',
        'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        'bg-amber-500/15 text-amber-800 dark:text-amber-300',
        'bg-rose-500/10 text-rose-700 dark:text-rose-300',
        'bg-teal-500/10 text-teal-700 dark:text-teal-300',
    ];
    const toneFor = (id) => AVATAR_TONES[Math.abs(Number(id) || 0) % AVATAR_TONES.length];
    const ymLabel = (ym, opts = { month: 'short' }) => {
        const [y, m] = ym.split('-');
        return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-PK', opts);
    };
    const months = [...salaryMonthList].reverse(); // oldest → newest
    const currentYm = nowYm;
    const paidThisMonthAmt = focusPeople.reduce((s, e) => s + (salaryPaidAmt[e.id]?.[focusYm] || 0), 0);
    const focusPayroll = focusPeople.reduce((s, e) => s + (e.monthly_salary || 0), 0);
    const paidCount = focusPeople.length - unpaidThisMonth.length;
    const payrollPct = focusPeople.length ? Math.round((paidCount / focusPeople.length) * 100) : 0;
    const sortedEmployees = [...filteredEmployees].sort((a, b) => (Number(b.is_active) - Number(a.is_active)) || a.name.localeCompare(b.name));
    const salaryForOf = (e) => {
        const m = /\(([A-Za-z]+\s+\d{4})\)/.exec(e.title || '');
        return m ? m[1] : '';
    };
    const salaryName = (e) => (e.title || '').replace(/^Salary\s*[—\-]\s*/i, '').replace(/\s*\([A-Za-z]+\s+\d{4}\)\s*$/, '') || e.title;
    const shared = (<>
      <AddEmployeeModal isOpen={showAddEmployee} onClose={() => setShowAddEmployee(false)} onSaved={loadEmployees}/>
      <EditEmployeeModal isOpen={!!editEmployee} employee={editEmployee} onClose={() => setEditEmployee(null)} onSaved={() => { refreshAll(); setPortalReload(k => k + 1); }}/>
      {attendanceEmployee && (<AttendanceModal employee={attendanceEmployee} onClose={() => { setAttendanceEmployee(null); setPortalReload(k => k + 1); }}/>)}
    </>);
    if (portalId != null) {
        return (<>
        <EmployeePortal employeeId={portalId} accounts={accounts} reloadKey={portalReload} onBack={() => { setPortalId(null); refreshAll(); }} onChanged={refreshAll} onEdit={e => setEditEmployee(e)} onAttendance={modules.attendance ? e => setAttendanceEmployee(e) : undefined}/>
        {shared}
      </>);
    }
    return (<div className="w-full min-w-0 max-w-[1400px] mx-auto space-y-6 pb-10">
      {ConfirmDialog}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">People</p>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-foreground mt-1">Employees & payroll</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {activeEmployees.length} active {activeEmployees.length === 1 ? 'employee' : 'employees'}
            <span className="mx-2 text-muted-foreground/40">|</span>
            {fmtPKR(totalMonthlyPayroll)} a month
          </p>
        </div>
        <Button onClick={() => setShowAddEmployee(true)} className="h-9 gap-2 px-4 font-semibold self-start sm:self-auto">
          <UserPlus size={15}/> Add employee
        </Button>
      </header>

      {/* ── This month's payroll ───────────────────────────────────────────── */}
      {activeEmployees.length > 0 && (<section className="rounded-2xl border border-border/70 bg-card overflow-hidden">
          <div className="p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                {currentMonthLabel} salaries
                <span className={cn('ml-2 text-xs font-medium', focusDue ? 'text-rose-600' : 'text-muted-foreground')}>
                  {focusDue ? `due — month ended ${focusEndLabel}` : `pay after ${focusEndLabel}`}
                </span>
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">{paidCount} of {focusPeople.length} paid</span>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
              <p className="text-[30px] leading-none font-bold tabular-nums tracking-tight text-foreground">{fmtPKR(paidThisMonthAmt)}</p>
              <p className="pb-1 text-sm text-muted-foreground tabular-nums">paid of {fmtPKR(focusPayroll)}</p>
            </div>
            <div className="mt-4 h-2 w-full rounded-full bg-muted overflow-hidden">
              <div className={cn('h-full rounded-full transition-all', payrollPct === 100 ? 'bg-emerald-500' : 'bg-sky-500')} style={{ width: `${payrollPct}%` }}/>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] font-medium text-muted-foreground">Monthly payroll</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{fmtPKR(totalMonthlyPayroll)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-muted-foreground">Salaries paid, last 30 days</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{fmtPKR(salaryTotal)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-muted-foreground">Udhar outstanding</dt>
                <dd className={cn('mt-0.5 text-base font-semibold tabular-nums', totalUdharOwed > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-foreground')}>{fmtPKR(totalUdharOwed)}</dd>
              </div>
            </dl>
          </div>

          {unpaidThisMonth.length > 0 ? (<div className="border-t border-border/70 bg-muted/20">
              <p className="px-5 sm:px-6 pt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{focusDue ? `Still to pay for ${currentMonthLabel}` : `To pay after ${focusEndLabel}`}</p>
              <ul className="divide-y divide-border/50">
                {unpaidThisMonth.map(emp => (<li key={emp.id} className="flex items-center gap-3 px-5 sm:px-6 py-2.5">
                    <span className={cn('w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0', toneFor(emp.id))}>{initials(emp.name)}</span>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setPortalId(emp.id)}>
                      <p className="text-sm font-medium text-foreground truncate hover:underline">{emp.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        <span className="sm:hidden">{fmtPKR(emp.monthly_salary || 0)}{emp.role || Number(emp.pending_cut) > 0 ? ' · ' : ''}</span>
                        {[emp.role, Number(emp.pending_cut) > 0 ? `${fmtPKR(emp.pending_cut)} udhar to cut` : ''].filter(Boolean).join(' · ')}
                      </p>
                    </button>
                    <span className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{fmtPKR(emp.monthly_salary || 0)}</span>
                    <Button size="sm" variant={focusDue ? 'default' : 'outline'} className="h-8 px-3 gap-1.5 rounded-full" onClick={() => { setPayMonth(focusYm); setPayEmployee(emp); }}>
                      <Banknote size={14}/> {focusDue ? 'Pay' : 'Pay early'}
                    </Button>
                  </li>))}
              </ul>
            </div>) : (<div className="border-t border-emerald-500/20 bg-emerald-500/[0.06] px-5 sm:px-6 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
              Everyone has been paid for {ymAdd(nowYm, -1) === focusYm ? currentMonthLabel : new Date(Number(prevYm.slice(0, 4)), Number(prevYm.slice(5)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}{focusYm === nowYm ? '' : '.'}{focusYm === nowYm ? ` and ${currentMonthLabel} too.` : ''}
            </div>)}
        </section>)}

      {/* ── Staff ──────────────────────────────────────────────────────────── */}
      <section className="min-w-0 rounded-2xl border border-border/70 bg-card overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between border-b border-border/70">
          <div className="flex items-baseline gap-3">
            <h2 className="text-sm font-semibold text-foreground">Staff</h2>
            <span className="text-xs text-muted-foreground">{employees.length} total</span>
          </div>
          {employees.length > 0 && (<div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"/>
              <Input placeholder="Search name, role or phone" value={empSearch} onChange={e => setEmpSearch(e.target.value)} className="pl-8 h-9 text-sm"/>
            </div>)}
        </div>

        {loading ? (<div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
            <Loader2 size={16} className="animate-spin mr-2"/> Loading…
          </div>) : employees.length === 0 ? (<div className="py-16 px-6 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
              <Users size={20} className="text-muted-foreground"/>
            </div>
            <p className="text-sm font-medium text-foreground">No employees yet</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs">Add your staff to track salaries, advances and attendance in one place.</p>
            <Button size="sm" className="mt-4 gap-2" onClick={() => setShowAddEmployee(true)}>
              <UserPlus size={14}/> Add first employee
            </Button>
          </div>) : sortedEmployees.length === 0 ? (<p className="py-12 text-center text-sm text-muted-foreground">No employees match “{empSearch}”.</p>) : (<ul className="divide-y divide-border/50">
            {sortedEmployees.map(emp => {
                const balance = Number(emp.outstanding_balance) || 0;
                const paidNow = isPaidFor(emp.id, prevYm) || !joinedBy(emp, prevYm);
                return (<li key={emp.id} className={cn('px-5 py-4 transition-colors hover:bg-muted/20', !emp.is_active && 'opacity-60')}>
                  {/* line 1 */}
                  <div className="flex items-center gap-3">
                    <span className={cn('w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0', toneFor(emp.id))}>{initials(emp.name)}</span>
                    <div className="min-w-0 flex-1 cursor-pointer" role="button" tabIndex={0} onClick={() => setPortalId(emp.id)} onKeyDown={e => { if (e.key === 'Enter')
                    setPortalId(emp.id); }}>
                      <p className="text-sm font-semibold text-foreground truncate">
                        {emp.name}
                        {!emp.is_active && <span className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">inactive</span>}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        <span className="sm:hidden">{fmtPKR(emp.monthly_salary || 0)} a month · </span>
                        {[emp.role, emp.phone].filter(Boolean).join(' · ') || 'No role set'}
                      </p>
                    </div>
                    <div className="text-right shrink-0 max-sm:hidden">
                      <p className="text-sm font-semibold tabular-nums text-foreground">{fmtPKR(emp.monthly_salary || 0)}</p>
                      <p className="text-[11px] text-muted-foreground">a month</p>
                    </div>
                    <Button size="sm" variant="outline" className="h-8 px-3 gap-1.5 shrink-0 rounded-full max-sm:hidden" onClick={() => setPortalId(emp.id)}>
                      Open
                    </Button>
                    {!!emp.is_active && (<Button size="sm" variant={paidNow ? 'outline' : 'default'} className="h-8 px-3 gap-1.5 shrink-0 rounded-full" onClick={() => { setPayMonth(undefined); setPayEmployee(emp); }}>
                        <Banknote size={14}/> Pay
                      </Button>)}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label={`More actions for ${emp.name}`}>
                          <MoreHorizontal size={16}/>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onClick={() => setPortalId(emp.id)} className="gap-2"><Users size={14}/> Open page</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setUdharEmployee(emp)} className="gap-2"><HandCoins size={14}/> Give udhar</DropdownMenuItem>
                        {modules.attendance && (<DropdownMenuItem onClick={() => setAttendanceEmployee(emp)} className="gap-2"><CalendarDays size={14}/> Attendance</DropdownMenuItem>)}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setEditEmployee(emp)} className="gap-2"><Pencil size={14}/> Edit details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleDeleteEmployee(emp)} className="gap-2 text-rose-600 focus:text-rose-600"><Trash2 size={14}/> Remove</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* line 2: salary months + udhar */}
                  {(emp.is_active && months.length > 0) || balance !== 0 ? (<div className="mt-3 pl-[52px] max-sm:pl-0 flex flex-wrap items-center justify-between gap-2">
                      {emp.is_active && months.length > 0 ? (<div className="flex items-center gap-1" aria-label="Salary paid by month">
                          {months.map(ym => {
                                const paid = !!salaryMonthMap[emp.id]?.has(ym);
                                const isCurrent = ym === currentYm;
                                const isDue = !paid && ym === prevYm && joinedBy(emp, ym);
                                return (<span key={ym} title={`${ymLabel(ym, { month: 'long', year: 'numeric' })}: ${paid ? 'paid' : isCurrent ? 'running — pay at month end' : isDue ? 'due' : 'not paid'}`} className={cn('inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11px] font-medium', paid ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                        : isDue ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 ring-1 ring-inset ring-rose-500/30'
                                            : isCurrent ? 'ring-1 ring-inset ring-border text-muted-foreground'
                                                : 'bg-muted text-muted-foreground')}>
                                <span className={cn('w-1.5 h-1.5 rounded-full', paid ? 'bg-emerald-500' : isDue ? 'bg-rose-500' : 'bg-muted-foreground/40')}/>
                                {ymLabel(ym)}
                              </span>);
                            })}
                        </div>) : <span />}
                      {balance !== 0 && (<button type="button" onClick={() => setPortalId(emp.id)} className={cn('inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-semibold tabular-nums transition-colors', balance > 0 ? 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400')}>
                          <HandCoins size={12}/>
                          {balance > 0 ? `Owes ${fmtPKR(balance)}` : `Credit ${fmtPKR(Math.abs(balance))}`}
                        </button>)}
                    </div>) : null}
                  {emp.notes && <p className="mt-2 pl-[52px] max-sm:pl-0 text-xs text-muted-foreground truncate">{emp.notes}</p>}
                </li>);
            })}
          </ul>)}
      </section>

      {/* ── Recent salary payments ─────────────────────────────────────────── */}
      {salaryCount > 0 && (<section className="min-w-0 rounded-2xl border border-border/70 bg-card overflow-hidden">
          <div className="flex items-baseline justify-between gap-3 px-5 py-4 border-b border-border/70">
            <h2 className="text-sm font-semibold text-foreground">Recent salary payments</h2>
            <span className="text-xs text-muted-foreground">{salaryCount} in the last 30 days</span>
          </div>
          <ul className="divide-y divide-border/50">
            {salaryExpenses.map(e => {
                const forMonth = salaryForOf(e);
                const emp = employees.find(x => x.id === e.employee_id);
                return (<li key={e.id} className="flex items-center gap-3 px-5 py-3">
                  <span className={cn('w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0', emp ? toneFor(emp.id) : 'bg-muted text-muted-foreground')}>
                    {initials(salaryName(e))}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">{salaryName(e)}</p>
                    <p className="text-xs text-muted-foreground truncate tabular-nums">
                      {forMonth ? `For ${forMonth} · ` : ''}paid {new Date(e.date_added).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-foreground">{fmtPKR(e.amount)}</span>
                </li>);
            })}
          </ul>
          <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
            <span>Total paid, last 30 days</span>
            <span className="text-sm font-bold tabular-nums text-foreground">{fmtPKR(salaryTotal)}</span>
          </div>
        </section>)}

      {/* ── Modal instances ── */}
      {shared}
      <PaySalaryDialog open={!!payEmployee} employee={payEmployee} accounts={accounts} initialMonth={payMonth} onClose={() => setPayEmployee(null)} onPaid={refreshAll}/>
      <UdharDialog open={!!udharEmployee} employee={udharEmployee} accounts={accounts} onClose={() => setUdharEmployee(null)} onSaved={refreshAll}/>
    </div>);
}
