import { api } from '../api';
import { useReloadOn } from '../records';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Settings2, RefreshCw, Trash2, Printer, AlertCircle, ArrowUpRight, ArrowDownRight, Receipt, FileText, CheckCircle2, ChevronDown, Wallet, Landmark, } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, } from '../ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, } from '../ui/dropdown-menu';
import { DatePickerInput } from '../ui/date-picker-input';
import { cn, formatInvoiceId } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';

function getDateRange(period, customFrom, customTo) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const todayS = `${yyyy}-${mm}-${dd}`;

    if (period === 'this_week') {
        const dow = today.getDay();
        const offset = dow === 0 ? 6 : dow - 1;
        const mon = new Date(today);
        mon.setDate(today.getDate() - offset);
        const monS = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
        return { start: monS, end: todayS, label: `${monS} – ${todayS}` };
    }
    if (period === 'last_month') {
        const d = new Date(yyyy, today.getMonth() - 1, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return { start: `${ym}-01`, end: `${ym}-31`, label: ym };
    }
    if (period === 'all_time') {
        return { start: '2000-01-01', end: '2099-12-31', label: 'All Time' };
    }
    if (period === 'custom') {
        const s = customFrom || `${yyyy}-${mm}-01`;
        const e = customTo || todayS;
        return { start: s, end: e, label: `${s} – ${e}` };
    }
    // this_month
    return { start: `${yyyy}-${mm}-01`, end: `${yyyy}-${mm}-31`, label: `${yyyy}-${mm}` };
}

function fmt(n) {
    return 'Rs. ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });
}

function currentMonthStr() {
    return new Date().toISOString().slice(0, 7);
}

function todayStr() {
    return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export default function Partnership() {
    const { addNotification } = useNotifications();

    const [period, setPeriod] = useState('this_month');
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [partnership, setPartnership] = useState(null);
    const [drawings, setDrawings] = useState([]);
    const [summary, setSummary] = useState({
        totalSales: 0,
        cogs: 0,
        grossProfit: 0,
        totalExpenses: 0,
        netProfit: 0,
        startDate: '',
        endDate: '',
    });
    const [loading, setLoading] = useState(true);
    const [accounts, setAccounts] = useState([]);

    // Settings Modal State
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [p1Name, setP1Name] = useState('Partner 1');
    const [p2Name, setP2Name] = useState('Partner 2');
    const [p1Ratio, setP1Ratio] = useState(50);
    const [p2Ratio, setP2Ratio] = useState(50);
    const [savingSettings, setSavingSettings] = useState(false);

    // Drawing Modal State
    const [showDrawingModal, setShowDrawingModal] = useState(false);
    const [drawDate, setDrawDate] = useState(todayStr());
    const [drawPartner, setDrawPartner] = useState('');
    const [drawAmount, setDrawAmount] = useState(0);
    const [drawDesc, setDrawDesc] = useState('');
    const [drawType, setDrawType] = useState('drawing');
    const [drawAccountId, setDrawAccountId] = useState(null);
    const [submittingDrawing, setSubmittingDrawing] = useState(false);

    // Export dialog
    const [showExportDialog, setShowExportDialog] = useState(false);
    const [exportPeriod, setExportPeriod] = useState('this_month');
    const [exportFrom, setExportFrom] = useState('');
    const [exportTo, setExportTo] = useState('');

    // Ledger filters & pagination
    const [ledgerPartnerFilter, setLedgerPartnerFilter] = useState('all');
    const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');
    const [ledgerVisible, setLedgerVisible] = useState(30);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const { start, end } = getDateRange(period, customFrom, customTo);
            const [partRes, drawRes, profRes, acctRes] = await Promise.all([
                api.getDmsPartnership(),
                api.getDmsPartnerDrawings({ startDate: start, endDate: end }),
                api.getDmsProfitSummary({ startDate: start, endDate: end }),
                api.getAccounts(),
            ]);

            if (partRes.success && partRes.data) {
                setPartnership(partRes.data);
                setP1Name(partRes.data.partner1_name);
                setP2Name(partRes.data.partner2_name);
                setP1Ratio(partRes.data.ratio1);
                setP2Ratio(partRes.data.ratio2);
                if (!drawPartner)
                    setDrawPartner(partRes.data.partner1_name);
            }

            if (drawRes.success && drawRes.data) {
                setDrawings(drawRes.data);
                setLedgerVisible(30);
            }

            if (profRes.success && profRes.data) {
                setSummary(profRes.data);
            }

            if (acctRes?.success && Array.isArray(acctRes.data?.accounts)) {
                setAccounts(acctRes.data.accounts);
                // Pre-select default account for drawings
                const def = acctRes.data.accounts.find((a) => a.is_default === 1) ?? acctRes.data.accounts[0];
                if (def)
                    setDrawAccountId(def.id);
            }
        }
        catch (err) {
            addNotification('Error loading partnership data', err.message, 'error');
        }
        finally {
            setLoading(false);
        }
    }, [addNotification, period, customFrom, customTo]);

    useEffect(() => {
        loadData();
    }, [loadData]);
    useReloadOn(['dms_partnership', 'dms_partner_drawing', 'sale', 'sale_item', 'sale_return', 'expense', 'customer_payment', 'account_txn'], loadData);

    const handleRatio1Change = (val) => {
        const r1 = Math.min(100, Math.max(0, val));
        setP1Ratio(r1);
        setP2Ratio(100 - r1);
    };

    const handleRatio2Change = (val) => {
        const r2 = Math.min(100, Math.max(0, val));
        setP2Ratio(r2);
        setP1Ratio(100 - r2);
    };

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        if (!p1Name.trim() || !p2Name.trim()) {
            addNotification('Validation Error', 'Both partner names are required.', 'warning');
            return;
        }
        if (p1Ratio + p2Ratio !== 100) {
            addNotification('Ratio Error', 'Partner ratios must sum to exactly 100%.', 'warning');
            return;
        }

        setSavingSettings(true);
        try {
            const res = await api.saveDmsPartnership({
                partner1_name: p1Name.trim(),
                partner2_name: p2Name.trim(),
                ratio1: p1Ratio,
                ratio2: p2Ratio,
            });

            if (res.success) {
                addNotification('Settings Saved', 'Partnership configuration updated successfully.', 'success');
                setShowSettingsModal(false);
                loadData();
            }
            else {
                addNotification('Error', res.error || 'Failed to save settings', 'error');
            }
        }
        catch (err) {
            addNotification('Error', err.message, 'error');
        }
        finally {
            setSavingSettings(false);
        }
    };

    const handleCreateDrawing = async (e) => {
        e.preventDefault();
        if (!drawPartner) {
            addNotification('Select Partner', 'Please select a partner.', 'warning');
            return;
        }
        if (drawAmount <= 0) {
            addNotification('Invalid Amount', 'Drawing amount must be greater than 0.', 'warning');
            return;
        }

        setSubmittingDrawing(true);
        try {
            const res = await api.createDmsPartnerDrawing({
                date: drawDate,
                partner_name: drawPartner,
                amount: Number(drawAmount),
                description: drawDesc.trim() || undefined,
                type: drawType,
                account_id: drawAccountId ?? undefined,
            });

            if (res.success) {
                const label = drawType === 'return' ? 'Return Logged' : 'Drawing Logged';
                const msg = drawType === 'return'
                    ? `Rs. ${Math.round(drawAmount).toLocaleString()} returned by ${drawPartner}.`
                    : `${fmt(drawAmount)} drawing recorded for ${drawPartner}.`;
                addNotification(label, msg, 'success');
                setShowDrawingModal(false);
                setDrawAmount(0);
                setDrawDesc('');
                setDrawType('drawing');
                loadData();
            }
            else {
                addNotification('Error', res.error || 'Failed to save drawing', 'error');
            }
        }
        catch (err) {
            addNotification('Error', err.message, 'error');
        }
        finally {
            setSubmittingDrawing(false);
        }
    };

    const handleDeleteDrawing = async (id, partner, amt) => {
        if (!window.confirm(`Delete drawing of ${fmt(amt)} by ${partner}?`))
            return;
        try {
            const res = await api.deleteDmsPartnerDrawing(id);
            if (res.success) {
                addNotification('Drawing Deleted', 'Record removed.', 'info');
                loadData();
            }
            else {
                addNotification('Error', res.error || 'Failed to delete', 'error');
            }
        }
        catch (err) {
            addNotification('Error', err.message, 'error');
        }
    };

    // Calculations for Partners
    const p1 = partnership?.partner1_name || 'Partner 1';
    const p2 = partnership?.partner2_name || 'Partner 2';
    const r1 = partnership?.ratio1 ?? 50;
    const r2 = partnership?.ratio2 ?? 50;

    const summaryOnScreen = summary;
    const p1Share = (summary.netProfit * r1) / 100;
    const p2Share = (summary.netProfit * r2) / 100;

    const p1DrawingsGross = drawings.filter(d => d.partner_name === p1 && d.type !== 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const p1Returns = drawings.filter(d => d.partner_name === p1 && d.type === 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const p1Drawings = p1DrawingsGross - p1Returns;

    const p2DrawingsGross = drawings.filter(d => d.partner_name === p2 && d.type !== 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const p2Returns = drawings.filter(d => d.partner_name === p2 && d.type === 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const p2Drawings = p2DrawingsGross - p2Returns;

    const p1Remaining = p1Share - p1Drawings;
    const p2Remaining = p2Share - p2Drawings;

    const periodLabel = getDateRange(period, customFrom, customTo).label;

    const filteredDrawings = useMemo(() => {
        let d = drawings;
        if (ledgerPartnerFilter !== 'all')
            d = d.filter(x => x.partner_name === ledgerPartnerFilter);
        if (ledgerTypeFilter !== 'all')
            d = d.filter(x => (x.type || 'drawing') === ledgerTypeFilter);
        return d;
    }, [drawings, ledgerPartnerFilter, ledgerTypeFilter]);
    const visibleDrawings = filteredDrawings.slice(0, ledgerVisible);
    const hasMoreDrawings = ledgerVisible < filteredDrawings.length;

    const buildPartnershipStatementHtml = (overridePeriod, overrideFrom, overrideTo, src) => {
        const ep = overridePeriod ?? period;
        const ef = overrideFrom ?? customFrom;
        const et = overrideTo ?? customTo;
        const { start: epStart, end: epEnd, label: epLabel } = getDateRange(ep, ef, et);
        const summary = src?.summary ?? summaryOnScreen;
        const p1Share = (summary.netProfit * r1) / 100;
        const p2Share = (summary.netProfit * r2) / 100;
        const epDrawings = (src?.drawings ?? drawings).filter(d => d.date >= epStart && d.date <= epEnd);
        const ep1DrawingsGross = epDrawings.filter(d => d.partner_name === p1 && d.type !== 'return').reduce((s, d) => s + (d.amount || 0), 0);
        const ep1Returns = epDrawings.filter(d => d.partner_name === p1 && d.type === 'return').reduce((s, d) => s + (d.amount || 0), 0);
        const ep2DrawingsGross = epDrawings.filter(d => d.partner_name === p2 && d.type !== 'return').reduce((s, d) => s + (d.amount || 0), 0);
        const ep2Returns = epDrawings.filter(d => d.partner_name === p2 && d.type === 'return').reduce((s, d) => s + (d.amount || 0), 0);
        const ep1Drawings = ep1DrawingsGross - ep1Returns;
        const ep2Drawings = ep2DrawingsGross - ep2Returns;
        const ep1Remaining = p1Share - ep1Drawings;
        const ep2Remaining = p2Share - ep2Drawings;
        return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Partnership Statement - ${epLabel}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 28px; color: #1e293b; max-width: 700px; margin: 0 auto; }
            .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; }
            .title { font-size: 22px; font-weight: 800; letter-spacing: 0.5px; }
            .meta { font-size: 13px; color: #64748b; margin-top: 4px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 24px; }
            .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
            .card-title { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
            .card-val { font-size: 18px; font-weight: 800; margin-top: 4px; }
            .partner-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
            .partner-card { border: 2px solid #e2e8f0; border-radius: 10px; padding: 16px; background: #ffffff; }
            .partner-name { font-size: 16px; font-weight: 800; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 8px; }
            .p-row { display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 13px; }
            .net-box { border-top: 2px dashed #94a3b8; padding-top: 8px; margin-top: 8px; font-size: 15px; font-weight: 800; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
            th { text-align: left; padding: 8px; background: #f1f5f9; border-bottom: 1px solid #cbd5e1; }
            td { padding: 8px; border-bottom: 1px solid #e2e8f0; }
            .footer { margin-top: 36px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 12px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="title">PARTNERSHIP PROFIT & DRAWINGS STATEMENT</div>
            <div class="meta">Accounting Period: <b>${epLabel}</b> | Generated on ${todayStr()}</div>
          </div>

          <div class="grid">
            <div class="card">
              <div class="card-title">Gross Profit</div>
              <div class="card-val" style="color: #059669;">${fmt(summary.grossProfit)}</div>
            </div>
            <div class="card">
              <div class="card-title">Total Expenses</div>
              <div class="card-val" style="color: #dc2626;">${fmt(summary.totalExpenses)}</div>
            </div>
            <div class="card">
              <div class="card-title">Net Distributable Profit</div>
              <div class="card-val" style="color: #2563eb;">${fmt(summary.netProfit)}</div>
            </div>
          </div>

          <div class="partner-grid">
            <div class="partner-card">
              <div class="partner-name">${p1} (${r1}%)</div>
              <div class="p-row"><span>Profit Share:</span> <b>${fmt(p1Share)}</b></div>
              <div class="p-row"><span>Drawings Taken:</span> <span style="color: #dc2626;">-${fmt(ep1Drawings)}</span></div>
              <div class="p-row net-box"><span>Net Balance Payable:</span> <span style="color: ${ep1Remaining >= 0 ? '#059669' : '#dc2626'};">${fmt(ep1Remaining)}</span></div>
            </div>

            <div class="partner-card">
              <div class="partner-name">${p2} (${r2}%)</div>
              <div class="p-row"><span>Profit Share:</span> <b>${fmt(p2Share)}</b></div>
              <div class="p-row"><span>Drawings Taken:</span> <span style="color: #dc2626;">-${fmt(ep2Drawings)}</span></div>
              <div class="p-row net-box"><span>Net Balance Payable:</span> <span style="color: ${ep2Remaining >= 0 ? '#059669' : '#dc2626'};">${fmt(ep2Remaining)}</span></div>
            </div>
          </div>

          <h3>Drawings Ledger — ${epLabel}</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Partner</th>
                <th>Description</th>
                <th style="text-align: right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${epDrawings.length === 0 ? '<tr><td colspan="4" style="text-align:center; padding: 16px; color: #94a3b8;">No drawings recorded for this period</td></tr>' : epDrawings.map(d => `
                <tr>
                  <td>${d.date}</td>
                  <td><b>${d.partner_name}</b></td>
                  <td>${d.description || '—'}</td>
                  <td style="text-align: right; color: #dc2626; font-weight: 700;">${fmt(d.amount)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="footer">
            Distribution Management System • Retailer POS Financials
          </div>
        </body>
      </html>
    `;
    };

    const handlePrintStatement = async (mode, ep, ef, et) => {
        // A different period than the one on screen needs its own profit and drawings — the loaded
        // ones only cover the current period, so the old statement showed this period's profit.
        let src;
        const want = getDateRange(ep ?? period, ef ?? customFrom, et ?? customTo);
        const cur = getDateRange(period, customFrom, customTo);
        if (want.start !== cur.start || want.end !== cur.end) {
            try {
                const [dr, pr] = await Promise.all([
                    api.getDmsPartnerDrawings({ startDate: want.start, endDate: want.end }),
                    api.getDmsProfitSummary({ startDate: want.start, endDate: want.end }),
                ]);
                if (!dr?.success || !pr?.success)
                    throw new Error(dr?.error || pr?.error || 'Could not load that period');
                src = { drawings: dr.data || [], summary: pr.data };
            }
            catch (e) {
                addNotification('Statement', e.message || 'Could not load that period', 'error');
                return;
            }
        }
        const slipHtml = buildPartnershipStatementHtml(ep, ef, et, src);
        const { label: epLabel } = getDateRange(ep ?? period, ef ?? customFrom, et ?? customTo);
        if (mode === 'pdf') {
            try {
                const res = await api.saveInvoicePdf(slipHtml);
                if (res?.success) {
                    addNotification('PDF Saved', `Partnership statement (${epLabel}) saved as PDF.`, 'success');
                }
                else if (res?.error && res.error !== 'cancelled') {
                    addNotification('PDF Export', res.error, 'error');
                }
            }
            catch (e) {
                addNotification('PDF Export Error', e.message, 'error');
            }
            return;
        }

        if (mode === 'system') {
            try {
                if (api?.printViaElectronDialog) {
                    await api.printViaElectronDialog(slipHtml);
                    return;
                }
            }
            catch { }
        }

        // Quick print
        const win = window.open('', '_blank');
        if (win) {
            win.document.write(slipHtml);
            win.document.close();
            win.focus();
            setTimeout(() => { win.print(); }, 250);
        }
    };

    const buildDrawingSlipHtml = (d) => {
        return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Partner Drawing Voucher #${d.id}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 24px; color: #1e293b; max-width: 480px; margin: 0 auto; }
            .header { text-align: center; border-bottom: 2px dashed #94a3b8; padding-bottom: 12px; margin-bottom: 14px; }
            .title { font-size: 18px; font-weight: 800; letter-spacing: 0.5px; }
            .meta { font-size: 12px; color: #64748b; margin-top: 4px; }
            .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 16px; }
            .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
            .highlight { font-size: 18px; font-weight: 800; color: #dc2626; border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 8px; }
            .footer { text-align: center; font-size: 11px; color: #94a3b8; margin-top: 24px; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="title">PARTNER DRAWING VOUCHER</div>
            <div class="meta">Voucher #${d.id} | Date: ${d.date}</div>
          </div>
          <div class="box">
            <div class="row"><b>Partner Name:</b> <span>${d.partner_name}</span></div>
            <div class="row"><b>Accounting Period:</b> <span>${periodLabel}</span></div>
            <div class="row highlight"><span>Drawing Amount:</span> <span>${fmt(d.amount)}</span></div>
            ${d.description ? `<div class="row" style="margin-top: 6px;"><b>Reason / Description:</b> <span>${d.description}</span></div>` : ''}
          </div>
          <div class="footer">
            Deducted from monthly partner profit distribution • Retailer POS Financials
          </div>
        </body>
      </html>
    `;
    };

    const handlePrintDrawing = async (d, mode) => {
        const slipHtml = buildDrawingSlipHtml(d);
        if (mode === 'pdf') {
            try {
                const res = await api.saveInvoicePdf(slipHtml);
                if (res?.success) {
                    addNotification('PDF Saved', `Drawing voucher #${d.id} saved as PDF.`, 'success');
                }
                else if (res?.error && res.error !== 'cancelled') {
                    addNotification('PDF Export', res.error, 'error');
                }
            }
            catch (e) {
                addNotification('PDF Export Error', e.message, 'error');
            }
            return;
        }

        if (mode === 'system') {
            try {
                if (api?.printViaElectronDialog) {
                    await api.printViaElectronDialog(slipHtml);
                    return;
                }
            }
            catch { }
        }

        // Quick print
        const win = window.open('', '_blank');
        if (win) {
            win.document.write(slipHtml);
            win.document.close();
            win.focus();
            setTimeout(() => { win.print(); }, 250);
        }
    };

    // ── View helpers ─────────────────────────────────────────────────────────
    const PARTNER_TONE = [
        { bar: 'bg-sky-500', soft: 'bg-sky-500/10', text: 'text-sky-700 dark:text-sky-300', ring: 'ring-sky-500/30', dot: 'bg-sky-500', border: 'border-sky-500/40' },
        { bar: 'bg-violet-500', soft: 'bg-violet-500/10', text: 'text-violet-700 dark:text-violet-300', ring: 'ring-violet-500/30', dot: 'bg-violet-500', border: 'border-violet-500/40' },
    ];
    const toneOf = (name) => PARTNER_TONE[name === p2 ? 1 : 0];
    const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('') || '?';
    const isLoss = summary.netProfit < 0;
    const namesAreDefault = p1 === 'Partner 1' && p2 === 'Partner 2';
    const PERIODS = [
        { key: 'this_week', label: 'This week' },
        { key: 'this_month', label: 'This month' },
        { key: 'last_month', label: 'Last month' },
        { key: 'all_time', label: 'All time' },
        { key: 'custom', label: 'Custom' },
    ];
    const prettyPeriod = (() => {
        const { start, end } = getDateRange(period, customFrom, customTo);
        if (period === 'all_time')
            return 'All time';
        const nice = (d) => { const dt = new Date(`${d}T00:00:00`); return isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }); };
        if (period === 'this_month' || period === 'last_month') {
            const dt = new Date(`${start}T00:00:00`);
            return dt.toLocaleDateString('en-PK', { month: 'long', year: 'numeric' });
        }
        return `${nice(start)} – ${nice(end)}`;
    })();
    const fmtDay = (d) => {
        const dt = new Date(`${d}T00:00:00`);
        return isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
    };
    const fmtWeekday = (d) => {
        const dt = new Date(`${d}T00:00:00`);
        return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-PK', { weekday: 'short' });
    };
    // Proportions of sales: cost of goods / expenses / what's left as net profit
    const salesBase = Math.max(summary.totalSales, summary.cogs + summary.totalExpenses, 1);
    const pct = (n) => `${Math.max(0, Math.min(100, (n / salesBase) * 100))}%`;
    const ledgerOut = filteredDrawings.filter(d => (d.type || 'drawing') !== 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const ledgerIn = filteredDrawings.filter(d => d.type === 'return').reduce((s, d) => s + (d.amount || 0), 0);
    const fundsTotal = accounts.reduce((s, a) => s + (Number(a.current_balance) || 0), 0);
    const closeDrawingModal = () => { setShowDrawingModal(false); setDrawAmount(0); setDrawDesc(''); setDrawType('drawing'); };

    const cashProfit = Number(summary.netProfitCollected ?? summary.netProfit) || 0;
    const salesCleared = Number(summary.salesCleared ?? summary.totalSales) || 0;
    const salesPending = Number(summary.salesPending ?? 0) || 0;
    const clearedPct = summary.totalSales > 0 ? Math.round((salesCleared / summary.totalSales) * 100) : 0;
    const partners = [
        { name: p1, ratio: r1, share: p1Share, cashShare: (cashProfit * r1) / 100, gross: p1DrawingsGross, returns: p1Returns, net: p1Drawings, remaining: p1Remaining, tone: PARTNER_TONE[0] },
        { name: p2, ratio: r2, share: p2Share, cashShare: (cashProfit * r2) / 100, gross: p2DrawingsGross, returns: p2Returns, net: p2Drawings, remaining: p2Remaining, tone: PARTNER_TONE[1] },
    ];

    return (<div className="w-full min-w-0 max-w-[1400px] mx-auto space-y-6 pb-10">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Partnership</p>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-foreground mt-1">Profit & partner drawings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {p1} <span className="text-muted-foreground/50">·</span> {r1}% &nbsp;&nbsp; {p2} <span className="text-muted-foreground/50">·</span> {r2}%
            <span className="mx-2 text-muted-foreground/40">|</span>{prettyPeriod}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-2" onClick={() => { setExportPeriod(period); setExportFrom(customFrom); setExportTo(customTo); setShowExportDialog(true); }}>
            <Printer size={14}/> Statement
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-2" onClick={() => setShowSettingsModal(true)}>
            <Settings2 size={14}/> Partners
          </Button>
          <Button size="sm" className="h-9 gap-2 px-4 font-semibold" onClick={() => setShowDrawingModal(true)}>
            <Plus size={15}/> Record drawing
          </Button>
        </div>
      </header>

      {/* Period control */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex max-w-full overflow-x-auto rounded-[0.75rem] border border-border/70 bg-muted/40 p-1 [&::-webkit-scrollbar]:hidden">
          {PERIODS.map(p => (<button key={p.key} type="button" onClick={() => setPeriod(p.key)} className={cn('px-3.5 h-8 shrink-0 whitespace-nowrap rounded-lg text-[13px] font-medium transition-all', period === p.key ? 'bg-background text-foreground shadow-xs ring-1 ring-border/70' : 'text-muted-foreground hover:text-foreground')}>
              {p.label}
            </button>))}
        </div>
        {period === 'custom' && (<div className="flex items-center gap-2">
            <DatePickerInput value={customFrom} onChange={(__dv) => setCustomFrom(__dv)} className="h-9 w-[150px] text-sm tabular-nums" aria-label="From date"/>
            <span className="text-muted-foreground text-sm">to</span>
            <DatePickerInput value={customTo} onChange={(__dv) => setCustomTo(__dv)} className="h-9 w-[150px] text-sm tabular-nums" aria-label="To date"/>
          </div>)}
        <button type="button" onClick={loadData} title="Refresh" className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''}/> {loading ? 'Updating…' : 'Refresh'}
        </button>
      </div>

      {namesAreDefault && (<div className="flex items-center justify-between gap-3 rounded-[0.75rem] border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            <AlertCircle size={15} className="inline -mt-0.5 mr-1.5"/>
            Partners still have placeholder names. Set the real names and profit ratio before recording drawings.
          </p>
          <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setShowSettingsModal(true)}>Set partners</Button>
        </div>)}

      {/* ── Sales made: cleared vs pending ──────────────────────────────────── */}
      <section className="rounded-[1rem] border border-border/70 bg-card p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">Sales made</h2>
          <span className="text-xs text-muted-foreground">{prettyPeriod} · paid status as of today</span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground">All sales (after returns)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground truncate" title={fmt(summary.totalSales)}>{fmt(summary.totalSales)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"/> Cleared — money received</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate" title={fmt(salesCleared)}>{fmt(salesCleared)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400"/> Pending — customers still owe</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 truncate" title={fmt(salesPending)}>{fmt(salesPending)}</p>
          </div>
        </div>
        <div className="mt-4">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-emerald-500" style={{ width: `${clearedPct}%` }} title={`Cleared ${fmt(salesCleared)}`}/>
            <div className="h-full bg-amber-400" style={{ width: `${summary.totalSales > 0 ? 100 - clearedPct : 0}%` }} title={`Pending ${fmt(salesPending)}`}/>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">{summary.totalSales > 0 ? `${clearedPct}% of these sales has been paid` : 'No sales in this period'}</p>
          <p className="mt-1 text-[11px] text-muted-foreground/80 leading-relaxed">Same as the Invoices page: a payment taken on a bill clears that bill, a general payment clears the customer’s oldest bills first, and payments taken on a custom bill (khata) clear that khata, not these sales.</p>
        </div>
      </section>

      {/* ── Bills with missing item lines (profit overstated) ──────────────── */}
      {(summary.missingBills ?? 0) > 0 && (<section className="rounded-[1rem] border border-amber-500/40 bg-amber-500/10 px-5 py-4 flex gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5"/>
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-foreground">
              Profit below is too high — {summary.missingBills} bill{summary.missingBills === 1 ? '' : 's'} {summary.missingBills === 1 ? 'is' : 'are'} missing item lines
            </p>
            <p className="mt-1 text-muted-foreground leading-relaxed">
              These bills' totals include items worth {fmt(summary.missingRevenue ?? 0)} that are no longer in the bill's item list, so the
              cost of those items isn't counted and the profit below is too high. Please don't divide profit until these bills are fixed —
              contact OsaTech support.
            </p>
            {(summary.missingList?.length ?? 0) > 0 && (<div className="mt-3 rounded-[0.75rem] border border-amber-500/30 bg-background/60 divide-y divide-border/60">
                {summary.missingList.map(b => (<div key={b.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-3 py-2 text-xs tabular-nums">
                    <span className="font-semibold text-foreground">{formatInvoiceId(b.id, b.date)}</span>
                    <span className="text-muted-foreground">{String(b.date).slice(0, 10)}</span>
                    <span className="text-muted-foreground truncate">{b.customer}</span>
                    <span className="ml-auto text-muted-foreground">bill {fmt(b.bill)} · items {fmt(b.lines)} · <span className="font-semibold text-amber-700 dark:text-amber-400">missing {fmt(b.bill - b.lines)}</span></span>
                  </div>))}
              </div>)}
          </div>
        </section>)}

      {/* ── Profit breakdown ───────────────────────────────────────────────── */}
      <section className="rounded-[1rem] border border-border/70 bg-card overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="p-5 sm:p-6 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">Where the profit came from</h2>
              <span className="text-xs text-muted-foreground">{prettyPeriod}</span>
            </div>

            {/* Equation */}
            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              {[
            { label: 'Sales', hint: 'after returns', value: summary.totalSales, sign: '', tone: 'text-foreground' },
            { label: 'Cost of goods', hint: 'at purchase cost', value: summary.cogs, sign: '−', tone: 'text-foreground' },
            { label: 'Gross profit', hint: 'sales − cost', value: summary.grossProfit, sign: '=', tone: summary.grossProfit >= 0 ? 'text-foreground' : 'text-rose-600' },
            { label: 'Expenses', hint: 'rent, salaries, bills', value: summary.totalExpenses, sign: '−', tone: 'text-foreground' },
        ].map((m, i) => (<div key={m.label} className="min-w-0">
                  <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5 whitespace-nowrap">
                    {m.sign && <span className="inline-flex w-4 h-4 shrink-0 items-center justify-center rounded-[0.25rem] bg-muted text-[11px] font-bold text-muted-foreground">{m.sign}</span>}
                    {m.label}
                  </p>
                  <p className={cn('mt-1 text-lg font-semibold tabular-nums truncate', m.tone)} title={fmt(m.value)}>{fmt(m.value)}</p>
                  <p className="text-[10px] text-muted-foreground/80 truncate">{m.hint}</p>
                </div>))}
            </div>

            {/* Proportion bar */}
            <div className="mt-6">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-slate-400/70 dark:bg-slate-500" style={{ width: pct(summary.cogs) }} title={`Cost of goods ${fmt(summary.cogs)}`}/>
                <div className="h-full bg-amber-400" style={{ width: pct(summary.totalExpenses) }} title={`Expenses ${fmt(summary.totalExpenses)}`}/>
                {!isLoss && <div className="h-full bg-emerald-500" style={{ width: pct(summary.netProfit) }} title={`Net profit ${fmt(summary.netProfit)}`}/>}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-slate-400/70 dark:bg-slate-500"/> Cost of goods</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400"/> Expenses</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"/> Net profit</span>
                {summary.totalSales > 0 && (<span className="ml-auto tabular-nums">Net margin {((summary.netProfit / summary.totalSales) * 100).toFixed(1)}%</span>)}
              </div>
            </div>
          </div>

          {/* Result */}
          <div className={cn('flex flex-col justify-center gap-1 border-t lg:border-t-0 lg:border-l border-border/70 px-6 py-6 min-w-0', isLoss ? 'bg-rose-500/[0.05]' : 'bg-emerald-500/[0.05]')}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{isLoss ? 'Net loss to share' : 'Net profit to share'}</p>
            <p className={cn('text-[32px] leading-none font-bold tabular-nums tracking-tight mt-1', isLoss ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>
              {fmt(summary.netProfit)}
            </p>
            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
              Gross profit {fmt(summary.grossProfit)} minus expenses {fmt(summary.totalExpenses)}. Drawings don't reduce profit — they're taken from each partner's share.
            </p>
            <dl className="mt-3 pt-3 border-t border-border/60 space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"/> Received in cash</dt>
                <dd className={cn('tabular-nums font-semibold', cashProfit < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>{fmt(cashProfit)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400"/> Still with customers</dt>
                <dd className="tabular-nums font-semibold text-amber-600 dark:text-amber-400">{fmt(summary.netProfit - cashProfit)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* ── Split + funds ──────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 min-w-0">
        <section className="xl:col-span-2 rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">How it splits</h2>
            <button type="button" onClick={() => setShowSettingsModal(true)} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
              Change ratio
            </button>
          </div>

          {/* Equity bar */}
          <div className="mt-4 flex h-9 w-full overflow-hidden rounded-xl text-[12px] font-semibold text-white">
            <div className={cn('flex items-center px-3 min-w-0', PARTNER_TONE[0].bar)} style={{ width: `${r1}%` }}>
              <span className="truncate">{p1} · {r1}%</span>
            </div>
            <div className={cn('flex items-center justify-end px-3 min-w-0', PARTNER_TONE[1].bar)} style={{ width: `${r2}%` }}>
              <span className="truncate">{r2}% · {p2}</span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {partners.map(pt => {
            const overdrawn = pt.remaining < -0.5;
            const used = pt.share > 0 ? Math.min(100, Math.max(0, (pt.net / pt.share) * 100)) : (pt.net > 0 ? 100 : 0);
            return (<div key={pt.name} className="rounded-xl border border-border/70 p-4 flex flex-col">
                  <div className="flex items-center gap-3">
                    <div className={cn('w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ring-4', pt.tone.soft, pt.tone.text, pt.tone.ring)}>
                      {initials(pt.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground truncate">{pt.name}</p>
                      <p className="text-xs text-muted-foreground">{pt.ratio}% of {isLoss ? 'the loss' : 'profit'}</p>
                    </div>
                    <button type="button" onClick={() => { setDrawPartner(pt.name); setShowDrawingModal(true); }} title={`Record a drawing for ${pt.name}`} aria-label={`Record a drawing for ${pt.name}`} className="shrink-0 w-8 h-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground border border-border/70 rounded-lg transition-colors">
                      <Plus size={15}/>
                    </button>
                  </div>

                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{isLoss ? 'Share of loss' : 'Profit share'}</dt>
                      <dd className={cn('tabular-nums font-medium', pt.share < 0 ? 'text-rose-600' : 'text-foreground')}>{fmt(pt.share)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Of which received in cash</dt>
                      <dd className={cn('tabular-nums font-medium', pt.cashShare < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>{fmt(pt.cashShare)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Drawings taken</dt>
                      <dd className="tabular-nums font-medium text-foreground">{pt.gross > 0 ? `− ${fmt(pt.gross)}` : fmt(0)}</dd>
                    </div>
                    {pt.returns > 0 && (<div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Returned to shop</dt>
                        <dd className="tabular-nums font-medium text-foreground">+ {fmt(pt.returns)}</dd>
                      </div>)}
                  </dl>

                  {/* Drawn vs share meter */}
                  <div className="mt-auto pt-4">
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div className={cn('h-full rounded-full transition-all', overdrawn ? 'bg-rose-500' : pt.tone.bar)} style={{ width: `${used}%` }}/>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                      {pt.share > 0 ? `${Math.round((pt.net / pt.share) * 100)}% of share drawn` : pt.net > 0 ? 'Drawn with no profit to cover it' : 'Nothing drawn yet'}
                    </p>
                  </div>

                  <div className={cn('mt-4 -mx-4 -mb-4 px-4 py-3 rounded-b-xl border-t flex items-center justify-between gap-3', overdrawn ? 'bg-rose-500/[0.06] border-rose-500/20' : 'bg-emerald-500/[0.06] border-emerald-500/20')}>
                    <span className={cn('text-xs font-semibold', overdrawn ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>
                      {overdrawn ? 'Overdrawn by' : 'Still payable'}
                    </span>
                    <span className={cn('text-lg font-bold tabular-nums', overdrawn ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>
                      {fmt(Math.abs(pt.remaining))}
                    </span>
                  </div>
                </div>);
        })}
          </div>
        </section>

        {/* Funds */}
        <section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Funds available</h2>
            <span className="text-xs text-muted-foreground">today</span>
          </div>
          <p className={cn('mt-3 text-2xl font-bold tabular-nums', fundsTotal < 0 ? 'text-rose-600' : 'text-foreground')}>{fmt(fundsTotal)}</p>
          <p className="text-xs text-muted-foreground">across {accounts.length} account{accounts.length !== 1 ? 's' : ''}</p>

          <ul className="mt-5 space-y-2 flex-1">
            {accounts.length === 0 && <li className="text-sm text-muted-foreground">No cash or bank accounts set up.</li>}
            {accounts.map(acct => {
            const isCash = acct.type === 'cash';
            const Icon = isCash ? Wallet : Landmark;
            return (<li key={acct.id} className="flex items-center gap-3 rounded-xl border border-border/60 px-3 py-2.5">
                  <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', isCash ? 'bg-emerald-500/10 text-emerald-600' : 'bg-sky-500/10 text-sky-600')}>
                    <Icon size={15}/>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">
                      {acct.name}
                      {acct.is_default === 1 && <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">default</span>}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">{isCash ? 'Cash' : acct.bank_name || 'Bank'}</p>
                  </div>
                  <span className={cn('text-sm font-semibold tabular-nums', acct.current_balance < 0 ? 'text-rose-600' : 'text-foreground')}>
                    {fmt(acct.current_balance)}
                  </span>
                </li>);
        })}
          </ul>
          {accounts.some(a => a.current_balance < 0) && (<p className="mt-4 text-[11px] text-rose-600 leading-relaxed">
              An account is below zero — check missing payments or entries before paying out drawings.
            </p>)}
        </section>
      </div>

      {/* ── Ledger ─────────────────────────────────────────────────────────── */}
      <section className="min-w-0 rounded-2xl border border-border/70 bg-card overflow-hidden">
        <div className="flex flex-col gap-3 p-5 border-b border-border/70">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Drawings & returns</h2>
            <p className="text-xs text-muted-foreground">{filteredDrawings.length} entr{filteredDrawings.length === 1 ? 'y' : 'ies'} · {prettyPeriod}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              {['all', p1, p2].map(opt => (<button key={opt} type="button" onClick={() => { setLedgerPartnerFilter(opt); setLedgerVisible(30); }} className={cn('px-2.5 h-7 rounded-md text-xs font-medium transition-all inline-flex items-center gap-1.5', ledgerPartnerFilter === opt ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70' : 'text-muted-foreground hover:text-foreground')}>
                  {opt !== 'all' && <span className={cn('w-1.5 h-1.5 rounded-full', toneOf(opt).dot)}/>}
                  {opt === 'all' ? 'Both' : opt}
                </button>))}
            </div>
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              {[['all', 'All'], ['drawing', 'Drawings'], ['return', 'Returns']].map(([k, label]) => (<button key={k} type="button" onClick={() => { setLedgerTypeFilter(k); setLedgerVisible(30); }} className={cn('px-2.5 h-7 rounded-md text-xs font-medium transition-all', ledgerTypeFilter === k ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70' : 'text-muted-foreground hover:text-foreground')}>
                  {label}
                </button>))}
            </div>
          </div>
        </div>

        <ul className="divide-y divide-border/50">
          {loading && drawings.length === 0 ? (<li className="px-5 py-12 text-center text-sm text-muted-foreground">
              <RefreshCw size={16} className="animate-spin inline mr-2 -mt-0.5"/> Loading…
            </li>) : filteredDrawings.length === 0 ? (<li className="px-5 py-14 text-center">
              <div className="mx-auto w-11 h-11 rounded-full bg-muted flex items-center justify-center mb-3">
                <Receipt size={18} className="text-muted-foreground"/>
              </div>
              <p className="text-sm font-medium text-foreground">No drawings in this period</p>
              <p className="text-xs text-muted-foreground mt-1">Record a drawing when a partner takes money from the shop.</p>
            </li>) : visibleDrawings.map(d => {
            const isReturn = d.type === 'return';
            const tone = toneOf(d.partner_name);
            return (<li key={d.id} className="group flex items-center gap-3 px-5 py-3.5 hover:bg-muted/30 transition-colors">
                <span className={cn('w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold', tone.soft, tone.text)}>
                  {initials(d.partner_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground truncate">
                    <span className="font-medium">{d.partner_name}</span>
                    <span className={cn('ml-2 inline-flex items-center gap-0.5 align-middle text-[10px] font-semibold rounded px-1.5 py-px', isReturn ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground')}>
                      {isReturn ? <ArrowDownRight size={10}/> : <ArrowUpRight size={10}/>}
                      {isReturn ? 'Returned' : 'Drawing'}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground truncate tabular-nums">
                    {fmtWeekday(d.date)}, {fmtDay(d.date)}{d.description ? <> · {d.description}</> : null}
                  </p>
                </div>
                <span className={cn('shrink-0 text-sm font-semibold tabular-nums', isReturn ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground')}>
                  {isReturn ? '+ ' : '− '}{fmt(d.amount)}
                </span>
                <div className="shrink-0 flex items-center gap-0.5 opacity-50 group-hover:opacity-100 transition-opacity">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" title="Print voucher" aria-label="Print voucher" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                        <Printer size={14}/>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => handlePrintDrawing(d, 'system')} className="gap-2 text-xs"><Printer size={13}/> Print voucher</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handlePrintDrawing(d, 'pdf')} className="gap-2 text-xs"><FileText size={13}/> Save as PDF</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handlePrintDrawing(d, 'quick')} className="gap-2 text-xs"><CheckCircle2 size={13}/> Quick print</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button size="icon" variant="ghost" title="Delete entry" aria-label="Delete entry" onClick={() => handleDeleteDrawing(d.id, d.partner_name, d.amount)} className="h-8 w-8 text-muted-foreground hover:text-rose-600">
                    <Trash2 size={14}/>
                  </Button>
                </div>
              </li>);
        })}
        </ul>
        {filteredDrawings.length > 0 && (<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border/70 bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
            <span>
              Taken <span className="font-semibold text-foreground tabular-nums">{fmt(ledgerOut)}</span>
              {ledgerIn > 0 && <> &nbsp;·&nbsp; Returned <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmt(ledgerIn)}</span></>}
            </span>
            <span>Net drawn <span className="ml-1 text-sm font-bold text-foreground tabular-nums">{fmt(ledgerOut - ledgerIn)}</span></span>
          </div>)}
        {hasMoreDrawings && (<div className="p-3 border-t border-border/70 flex justify-center">
            <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground" onClick={() => setLedgerVisible(v => v + 30)}>
              <ChevronDown size={13}/> Show more ({visibleDrawings.length} of {filteredDrawings.length})
            </Button>
          </div>)}
      </section>

      {/* ── Statement dialog ───────────────────────────────────────────────── */}
      <Dialog open={showExportDialog} onOpenChange={setShowExportDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Partnership statement</DialogTitle>
            <DialogDescription>Profit, each partner's share, drawings and balance for the period you choose.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-2">
              {PERIODS.map(opt => (<button key={opt.key} type="button" onClick={() => setExportPeriod(opt.key)} className={cn('h-9 rounded-lg border text-sm font-medium transition-colors', exportPeriod === opt.key ? 'border-primary bg-primary/10 text-foreground' : 'border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50', opt.key === 'custom' && 'col-span-2')}>
                  {opt.label}
                </button>))}
            </div>
            {exportPeriod === 'custom' && (<div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">From</label>
                  <DatePickerInput value={exportFrom} onChange={setExportFrom}/>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">To</label>
                  <DatePickerInput value={exportTo} onChange={setExportTo}/>
                </div>
              </div>)}
            <p className="text-xs text-muted-foreground rounded-lg bg-muted/50 px-3 py-2">
              Period <span className="font-semibold text-foreground tabular-nums">{getDateRange(exportPeriod, exportFrom, exportTo).label}</span>
            </p>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setShowExportDialog(false)}>Cancel</Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setShowExportDialog(false); handlePrintStatement('system', exportPeriod, exportFrom, exportTo); }}>
              <Printer size={13}/> Print
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => { setShowExportDialog(false); handlePrintStatement('pdf', exportPeriod, exportFrom, exportTo); }}>
              <FileText size={13}/> Save PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Partners dialog ────────────────────────────────────────────────── */}
      <Dialog open={showSettingsModal} onOpenChange={setShowSettingsModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Partners & profit ratio</DialogTitle>
            <DialogDescription>Renaming a partner keeps their drawing history.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSettings} className="space-y-5 pt-1">
            <div className="grid grid-cols-2 gap-3">
              {[
            { label: 'First partner', value: p1Name, set: setP1Name, tone: PARTNER_TONE[0], ph: 'e.g. Tariq' },
            { label: 'Second partner', value: p2Name, set: setP2Name, tone: PARTNER_TONE[1], ph: 'e.g. Asif' },
        ].map(f => (<div key={f.label}>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1.5">
                    <span className={cn('w-2 h-2 rounded-full', f.tone.dot)}/> {f.label}
                  </label>
                  <Input required value={f.value} onChange={e => f.set(e.target.value)} placeholder={f.ph} className="h-10"/>
                </div>))}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground mb-2">
                <span>Profit ratio</span>
                <span className="tabular-nums text-foreground">{p1Ratio}% / {p2Ratio}%</span>
              </div>
              <div className="flex h-8 w-full overflow-hidden rounded-lg text-[11px] font-semibold text-white mb-3">
                <div className={cn('flex items-center px-2.5 min-w-0 transition-all', PARTNER_TONE[0].bar)} style={{ width: `${p1Ratio}%` }}>
                  <span className="truncate">{p1Name || 'Partner 1'}</span>
                </div>
                <div className={cn('flex items-center justify-end px-2.5 min-w-0 transition-all', PARTNER_TONE[1].bar)} style={{ width: `${p2Ratio}%` }}>
                  <span className="truncate">{p2Name || 'Partner 2'}</span>
                </div>
              </div>
              <input type="range" min={1} max={99} step={1} value={p1Ratio} onChange={e => handleRatio1Change(Number(e.target.value))} className="w-full accent-sky-500" aria-label="Profit ratio"/>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="relative">
                  <Input type="number" min={1} max={99} required value={p1Ratio} onChange={e => handleRatio1Change(Number(e.target.value))} className="h-9 pr-8 tabular-nums" aria-label="First partner percent"/>
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                </div>
                <div className="relative">
                  <Input type="number" min={1} max={99} required value={p2Ratio} onChange={e => handleRatio2Change(Number(e.target.value))} className="h-9 pr-8 tabular-nums" aria-label="Second partner percent"/>
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowSettingsModal(false)}>Cancel</Button>
              <Button type="submit" disabled={savingSettings || p1Ratio + p2Ratio !== 100}>
                {savingSettings ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Record drawing dialog ──────────────────────────────────────────── */}
      <Dialog open={showDrawingModal} onOpenChange={open => { if (!open)
        closeDrawingModal();
    else
        setShowDrawingModal(true); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{drawType === 'return' ? 'Record money returned' : 'Record a drawing'}</DialogTitle>
            <DialogDescription>
              {drawType === 'return' ? 'A partner is putting money back into the shop.' : 'A partner is taking money out of the shop.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateDrawing} className="space-y-5 pt-1">
            <div className="grid grid-cols-2 gap-1 rounded-[0.75rem] bg-muted/60 p-1">
              {[['drawing', 'Taking out', ArrowUpRight], ['return', 'Putting back', ArrowDownRight]].map(([k, label, Icon]) => (<button key={k} type="button" onClick={() => setDrawType(k)} className={cn('h-9 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-all', drawType === k ? 'bg-background text-foreground shadow-xs ring-1 ring-border/70' : 'text-muted-foreground hover:text-foreground')}>
                  <Icon size={14}/> {label}
                </button>))}
            </div>

            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1.5">Partner</p>
              <div className="grid grid-cols-2 gap-2">
                {[p1, p2].map((name, i) => {
            const tone = PARTNER_TONE[i];
            const active = drawPartner === name;
            return (<button key={name} type="button" onClick={() => setDrawPartner(name)} className={cn('flex items-center gap-2.5 rounded-[0.75rem] border px-3 py-2.5 text-left transition-all', active ? cn('bg-background shadow-xs', tone.border) : 'border-border/70 hover:bg-muted/40')}>
                      <span className={cn('w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold', tone.soft, tone.text)}>{initials(name)}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground truncate">{name}</span>
                        <span className="block text-[11px] text-muted-foreground tabular-nums">
                          {fmt(Math.abs(partners[i].remaining))} {partners[i].remaining < -0.5 ? 'overdrawn' : 'payable'}
                        </span>
                      </span>
                    </button>);
        })}
              </div>
            </div>

            <div className="grid grid-cols-[1fr_150px] gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Amount</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rs.</span>
                  <Input type="number" min="1" step="any" required value={drawAmount || ''} onChange={e => setDrawAmount(Number(e.target.value))} placeholder="0" className="h-11 pl-10 text-lg font-semibold tabular-nums" autoFocus/>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Date</label>
                <DatePickerInput value={drawDate} onChange={setDrawDate} clearable={false} placeholder="Date"/>
              </div>
            </div>

            {accounts.length > 0 && (<div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">{drawType === 'drawing' ? 'Paid from' : 'Put into'}</p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {accounts.map(a => {
                const active = drawAccountId === a.id;
                const isCash = a.type === 'cash';
                const Icon = isCash ? Wallet : Landmark;
                const short = drawType === 'drawing' && drawAmount > 0 && drawAmount > (Number(a.current_balance) || 0);
                return (<button key={a.id} type="button" onClick={() => setDrawAccountId(a.id)} className={cn('w-full flex items-center gap-3 rounded-[0.75rem] border px-3 py-2 text-left transition-all', active ? 'border-primary/60 bg-primary/[0.05] ring-1 ring-primary/30' : 'border-border/70 hover:bg-muted/40')}>
                        <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', isCash ? 'bg-emerald-500/10 text-emerald-600' : 'bg-sky-500/10 text-sky-600')}>
                          <Icon size={14}/>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground truncate">{a.name}</span>
                          <span className="block text-[11px] text-muted-foreground truncate">{isCash ? 'Cash' : a.bank_name || 'Bank'}</span>
                        </span>
                        <span className={cn('text-sm tabular-nums font-medium', (a.current_balance < 0 || (active && short)) ? 'text-rose-600' : 'text-muted-foreground')}>
                          {fmt(a.current_balance)}
                        </span>
                      </button>);
            })}
                </div>
                {(() => {
                const acc = accounts.find(a => a.id === drawAccountId);
                if (!acc || drawType !== 'drawing' || !(drawAmount > 0) || drawAmount <= (Number(acc.current_balance) || 0))
                    return null;
                return (<p className="text-[11px] text-amber-700 dark:text-amber-400 mt-2">
                      {acc.name} has {fmt(acc.current_balance)} — this drawing takes it below zero.
                    </p>);
            })()}
              </div>)}

            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Note <span className="font-normal">(optional)</span></label>
              <Input value={drawDesc} onChange={e => setDrawDesc(e.target.value)} placeholder="e.g. Household expenses" className="h-10"/>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" onClick={closeDrawingModal}>Cancel</Button>
              <Button type="submit" disabled={submittingDrawing || !(drawAmount > 0)} className="min-w-[150px]">
                {submittingDrawing ? 'Saving…' : drawType === 'return' ? `Record ${drawAmount > 0 ? fmt(drawAmount) + ' ' : ''}return` : `Record ${drawAmount > 0 ? fmt(drawAmount) + ' ' : ''}drawing`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>);
}
