import { api } from '../api';
import { useReloadOn } from '../records';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, Search, ChevronRight, CalendarDays, FileText, MessageCircle, Printer, RotateCcw,
  Package, CreditCard, Wallet, Plus, Loader2, X, ArrowUpRight, Info, Trash2, Receipt, Users,
} from 'lucide-react';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Calendar } from '../ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { useNotifications } from '../hooks/useNotifications';
import { useConfirm } from '../hooks/useConfirm';
import { cn } from '../lib/utils';
import {
  format, startOfDay, endOfDay, startOfWeek, endOfWeek,
  startOfMonth, endOfMonth,
} from 'date-fns';

const PAGE_SIZE = 10;
const EASE = [0.22, 1, 0.36, 1];

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt   = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
const rs    = (n) => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK');
const fmtDt = (d) => { try { return format(new Date(String(d).replace(' ', 'T')), 'dd MMM yyyy, hh:mm a'); } catch { return d; } };
const fmtD  = (d)   => format(d, 'yyyy-MM-dd');

function presetDates(p) {
  const now = new Date();
  if (p === 'today') return [startOfDay(now), endOfDay(now)];
  if (p === 'week')  return [startOfWeek(now, { weekStartsOn: 1 }), endOfWeek(now, { weekStartsOn: 1 })];
  if (p === 'month') return [startOfMonth(now), endOfMonth(now)];
  return [startOfDay(now), endOfDay(now)];
}
const presetLabelOf = (p, s, e) =>
  p === 'today' ? 'Today' : p === 'week' ? 'This week' : p === 'month' ? 'This month' : `${format(s, 'dd MMM')} – ${format(e, 'dd MMM yyyy')}`;

/**
 * One vendor's account in plain words. Every payment counts — also the ones not tied to a purchase or a
 * custom bill (that is how A Z Gujranwala came out "owed 58.9 lakh" after being paid 61.7 lakh).
 * owed < 0 = paid more than all the bills (an advance with the vendor).
 */
function acct(v) {
  const billed   = (Number(v.total_purchased) || 0) + (Number(v.total_khata) || 0);
  const returned = Number(v.total_returned) || 0;
  const owed     = Number(v.total_remaining) || 0;
  const paid     = Math.max(0, billed - returned - owed);
  const unlinked = Math.max(0, -(Number(v.purchase_balance) || 0)); // payments beyond the purchases — not on any custom bill
  return { billed, returned, owed, paid, unlinked };
}
const owedText = (owed) => (owed > 0.5 ? fmt(owed) : owed < -0.5 ? `${fmt(-owed)} paid ahead` : 'Cleared');

// ─── Small pieces ─────────────────────────────────────────────────────────────

function Money({ v, className }) {
  return <span className={cn('tabular-nums', className)}>{v < 0 && '−'}<span className="mr-0.5 text-[0.6em] font-normal opacity-50">Rs</span>{rs(v)}</span>;
}

function Segmented({ value, options, onChange, size = 'md' }) {
  return (
    <div className="inline-flex rounded-full bg-muted/70 p-0.5">
      {options.map(o => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)}
          className={cn('inline-flex items-center gap-1.5 rounded-full font-medium transition-all', size === 'sm' ? 'h-8 px-3.5 text-[12.5px]' : 'h-9 px-4 text-[13px]',
            value === o.key ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Today / This week / This month / Custom — custom opens a calendar. */
function PeriodPicker({ preset, start, end, onChange }) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState({ from: start, to: end });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented size="sm" value={preset === 'custom' ? 'custom' : preset}
        options={[{ key: 'today', label: 'Today' }, { key: 'week', label: 'This week' }, { key: 'month', label: 'This month' }, { key: 'custom', label: 'Custom' }]}
        onChange={p => { if (p === 'custom') { setOpen(true); return; } const [s, e] = presetDates(p); onChange(s, e, p); }} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 px-3 text-[12.5px] font-medium hover:bg-muted', preset !== 'custom' && 'hidden')}>
            <CalendarDays size={13} /> {format(start, 'dd MMM')} – {format(end, 'dd MMM yyyy')}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto rounded-2xl p-2" align="end">
          <Calendar mode="range" selected={range}
            onSelect={(r) => { setRange(r || {}); if (r?.from && r?.to) { onChange(startOfDay(r.from), endOfDay(r.to), 'custom'); setOpen(false); } }} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function Tile({ label, value, hint, tone = 'default', icon: Icon, i = 0 }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: EASE }}
      className="rounded-[22px] border border-border/60 bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-foreground/70"><Icon size={16} /></span>
      <p className="mt-4 text-[12.5px] font-medium text-foreground/70">{label}</p>
      <p className={cn('mt-1 text-[22px] font-semibold leading-tight tracking-[-0.025em]', tone === 'owed' && 'text-rose-600 dark:text-rose-400', tone === 'good' && 'text-emerald-600 dark:text-emerald-400')}>{value}</p>
      {hint && <p className="mt-1 truncate text-[11.5px] text-muted-foreground">{hint}</p>}
    </motion.div>
  );
}

function Card({ title, sub, right, children, className }) {
  return (
    <section className={cn('overflow-hidden rounded-[24px] border border-border/60 bg-card', className)}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-6 pb-3 pt-5">
          <div className="min-w-0">
            {title && <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>}
            {sub && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{sub}</p>}
          </div>
          {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

function Avatar({ name, size = 36 }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] font-semibold text-foreground/80" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
      {String(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

function OwedChip({ owed }) {
  if (owed > 0.5) return <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-rose-700 dark:text-rose-400">Rs {rs(owed)}</span>;
  if (owed < -0.5) return <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">Rs {rs(owed)} ahead</span>;
  return <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">Cleared</span>;
}

const ghostBtn = 'inline-flex h-9 items-center gap-2 rounded-full border border-border/70 bg-background px-4 text-[13px] font-medium transition-colors hover:bg-muted disabled:opacity-50';
const inkBtn = 'inline-flex h-9 items-center gap-2 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background transition-transform active:scale-[0.98] disabled:opacity-50';

function LoadMore({ showing, total, onLoad }) {
  if (showing >= total) return null;
  return (
    <div className="flex items-center justify-between border-t border-border/50 px-5 py-3">
      <p className="text-[12.5px] text-muted-foreground">Showing {showing.toLocaleString('en-PK')} of {total.toLocaleString('en-PK')}</p>
      <button type="button" onClick={onLoad} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted">
        Show {Math.min(PAGE_SIZE, total - showing)} more
      </button>
    </div>
  );
}

// ─── Report builders ──────────────────────────────────────────────────────────

const REPORT_CSS = `
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Segoe UI',Arial,sans-serif;font-size:13px;background:#fff;color:#111}
    .doc{max-width:640px;margin:32px auto;padding:36px 36px 28px;border:1px solid #ececec;border-radius:20px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
    h1{font-size:20px;font-weight:650;letter-spacing:-.2px}
    .muted{color:#888;font-size:12px}
    .big{margin:30px 0 26px;text-align:center}
    .big .k{font-size:11px;color:#888;letter-spacing:.08em;text-transform:uppercase}
    .big .v{font-size:40px;font-weight:650;letter-spacing:-1px;margin-top:6px}
    .big .v small{font-size:20px;color:#999;font-weight:400;margin-right:6px}
    .sec{margin-top:18px}
    .sec-t{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#999;margin-bottom:6px}
    .row{display:flex;justify-content:space-between;padding:9px 0;border-top:1px solid #f0f0f0}
    .row .l{color:#666}.row .r{font-weight:600;font-variant-numeric:tabular-nums}
    .note{margin-top:14px;font-size:11.5px;color:#777;background:#fafafa;border-radius:10px;padding:10px 12px}
    .foot{margin-top:28px;text-align:center;font-size:11px;color:#bbb}`;

function reportHtml(v, period) {
  const a = acct(v);
  const head = a.owed > 0.5 ? 'Still owed' : a.owed < -0.5 ? 'Paid ahead' : 'Balance';
  const row = (l, r) => `<div class="row"><span class="l">${l}</span><span class="r">${r}</span></div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Vendor report – ${v.name}</title><style>${REPORT_CSS}</style></head>
  <body><div class="doc">
    <div class="top"><div><h1>${v.name}</h1><div class="muted">${v.phone || ''}</div></div>
      <div class="muted" style="text-align:right">Vendor account<br/>${format(new Date(), 'dd MMM yyyy, hh:mm a')}</div></div>
    <div class="big"><div class="k">${head}</div><div class="v"><small>Rs</small>${rs(a.owed)}</div></div>
    <div class="sec"><div class="sec-t">All time</div>
      ${row('Purchases', fmt(v.total_purchased))}
      ${v.total_khata > 0 ? row('Custom bills', fmt(v.total_khata)) : ''}
      ${row('Total billed', fmt(a.billed))}
      ${a.returned > 0 ? row('Returned', fmt(a.returned)) : ''}
      ${row('Paid', fmt(a.paid))}
      ${row(head, a.owed < -0.5 ? `${fmt(-a.owed)}` : fmt(Math.max(0, a.owed)))}
    </div>
    ${period ? `<div class="sec"><div class="sec-t">Paid — ${period.label}</div>
      ${row('Against purchases', fmt(period.txn))}
      ${row('Against custom bills', fmt(period.khata))}
      ${row('Total paid', fmt(period.txn + period.khata))}</div>` : ''}
    ${a.unlinked > 0.5 && v.khata_balance > 0.5 ? `<div class="note">${fmt(a.unlinked)} was paid without picking a purchase or a custom bill. It is counted in "Paid" above and against the oldest custom bills.</div>` : ''}
    <div class="foot">OsaTech POS · Vendor report</div>
  </div></body></html>`;
}

function reportText(v, period) {
  const a = acct(v);
  const div = '━━━━━━━━━━━━━━━━━━━━━━';
  const lines = [
    `📊 *Vendor account*`, `🏪 *${v.name}*${v.phone ? `\n📞 ${v.phone}` : ''}`, `📅 ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`, div,
    `Purchases: ${fmt(v.total_purchased)}`,
    ...(v.total_khata > 0 ? [`Custom bills: ${fmt(v.total_khata)}`] : []),
    `Total billed: ${fmt(a.billed)}`,
    ...(a.returned > 0 ? [`Returned: ${fmt(a.returned)}`] : []),
    `Paid: ${fmt(a.paid)}`, div,
  ];
  if (period) {
    lines.push(`💸 *Paid — ${period.label}*`);
    if (period.txn + period.khata === 0) lines.push('No payments in this period.');
    else lines.push(`Against purchases: ${fmt(period.txn)}`, `Against custom bills: ${fmt(period.khata)}`, `Total: ${fmt(period.txn + period.khata)}`);
    lines.push(div);
  }
  lines.push(a.owed > 0.5 ? `👉 *Still owed: ${fmt(a.owed)}*` : a.owed < -0.5 ? `✅ *Paid ahead: ${fmt(-a.owed)}*` : '✅ All cleared — nothing owed.');
  lines.push(div, '_Sent via OsaTech POS_');
  return lines.join('\n');
}

// Kept names for the callers below.
const buildDetailReportText = (v, _k, label, txn, khata) => reportText(v, { label, txn, khata });
const buildDetailReportHtml = (v, _k, label, txn, khata) => reportHtml(v, { label, txn, khata });
const buildReportText = (v) => reportText(v);
const buildPrintHtml = (v, _title) => reportHtml(v);

// ─── Custom Bill PDF / WhatsApp builders ─────────────────────────────────────

function buildSingleBillHtml(
  bill, vendorName, vendorPhone, payments
) {
  const paid  = payments.reduce((s, p) => s + Number(p.amount), 0);
  const rem   = Math.max(0, bill.total_amount - paid);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Custom Bill – ${vendorName}</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Segoe UI',Arial,sans-serif;font-size:13px;background:#fff;color:#1a1a1a}
    .doc{max-width:640px;margin:32px auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
    .header{background:linear-gradient(135deg,#1e3a5f,#2563eb);color:#fff;padding:22px 28px}
    .header h1{font-size:18px;font-weight:700;margin-bottom:2px}
    .header p{font-size:11px;opacity:.75}
    .section{padding:14px 28px;border-bottom:1px solid #f1f5f9}
    .section-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:8px}
    .row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f8fafc}
    .row:last-child{border-bottom:none}
    .lbl{font-size:12px;color:#64748b}
    .val{font-size:13px;font-weight:700;font-family:monospace}
    .highlight{background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;margin:12px 0 0}
    .highlight .lbl{color:#c2410c;font-weight:600;font-size:14px}
    .highlight .val{font-size:20px;color:#ea580c}
    .pay-row{display:flex;justify-content:space-between;padding:4px 0;font-size:12px;color:#374151}
    .footer{text-align:center;padding:12px;font-size:11px;color:#94a3b8}
    .notes{font-size:11px;color:#64748b;font-style:italic;margin-top:4px}
  </style></head><body><div class="doc">
    <div class="header">
      <h1>${vendorName}</h1>
      <p>${vendorPhone || ''} · Generated ${format(new Date(), 'dd MMM yyyy, hh:mm a')}</p>
    </div>
    <div class="section">
      <div class="section-title">Custom Bill</div>
      <div class="row"><span class="lbl">Bill Title</span><span class="val">${bill.title}</span></div>
      <div class="row"><span class="lbl">Date Created</span><span class="val">${format(new Date(bill.date_created), 'dd MMM yyyy')}</span></div>
      <div class="row"><span class="lbl">Bill Total</span><span class="val">${fmt(bill.total_amount)}</span></div>
      ${bill.notes ? `<p class="notes">Note: ${bill.notes}</p>` : ''}
      ${bill.linked_bill_no ? `<div class="row"><span class="lbl">Linked Purchase Bill#</span><span class="val">${bill.linked_bill_no}</span></div>` : ''}
    </div>
    <div class="section">
      <div class="section-title">Payment History (${payments.length})</div>
      ${payments.length === 0 ? '<p style="font-size:12px;color:#94a3b8">No payments yet.</p>' : payments.map((p) =>
        `<div class="pay-row"><span>${format(new Date(p.date_created), 'dd MMM yyyy')}${p.notes ? ' · ' + p.notes : ''}</span><span style="color:#16a34a;font-weight:700;font-family:monospace">${fmt(Number(p.amount))}</span></div>`
      ).join('')}
      <div class="row" style="margin-top:8px"><span class="lbl">Total Paid</span><span class="val" style="color:#16a34a">${fmt(paid)}</span></div>
    </div>
    <div class="section">
      <div class="highlight">
        <span class="lbl">Remaining Balance</span>
        <span class="val">${fmt(rem)}</span>
      </div>
    </div>
    <div class="footer">OsaTech POS · Custom Bill</div>
  </div></body></html>`;
}

function buildOverallBillsHtml(
  bills, vendorName, vendorPhone, recentPurchases
) {
  const totalAll  = bills.reduce((s, b) => s + Number(b.total_amount), 0);
  const paidAll   = bills.reduce((s, b) => s + Number(b.amount_paid || 0), 0);
  const remAll    = bills.reduce((s, b) => s + Math.max(0, Number(b.total_amount) - Number(b.amount_paid || 0)), 0);
  const recent5   = recentPurchases.slice(0, 5);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>All Custom Bills – ${vendorName}</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Segoe UI',Arial,sans-serif;font-size:13px;background:#fff;color:#1a1a1a}
    .doc{max-width:680px;margin:32px auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
    .header{background:linear-gradient(135deg,#1e3a5f,#2563eb);color:#fff;padding:22px 28px}
    .header h1{font-size:20px;font-weight:700;margin-bottom:2px}
    .header p{font-size:11px;opacity:.75}
    .section{padding:14px 28px;border-bottom:1px solid #f1f5f9}
    .section-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:8px}
    .row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f8fafc}
    .row:last-child{border-bottom:none}
    .lbl{font-size:12px;color:#64748b}
    .val{font-size:13px;font-weight:700;font-family:monospace}
    .bill-card{border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;margin-bottom:8px}
    .bill-title{font-weight:700;font-size:13px;margin-bottom:4px}
    .bill-row{display:flex;justify-content:space-between;font-size:11px;color:#64748b;padding:2px 0}
    .highlight{background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;margin:12px 0 0}
    .highlight .lbl{color:#c2410c;font-weight:600;font-size:14px}
    .highlight .val{font-size:22px;color:#ea580c}
    .footer{text-align:center;padding:12px;font-size:11px;color:#94a3b8}
  </style></head><body><div class="doc">
    <div class="header">
      <h1>${vendorName}</h1>
      <p>${vendorPhone || ''} · Generated ${format(new Date(), 'dd MMM yyyy, hh:mm a')}</p>
    </div>
    <div class="section">
      <div class="section-title">Custom Bills Summary</div>
      <div class="row"><span class="lbl">Total Bills</span><span class="val">${bills.length}</span></div>
      <div class="row"><span class="lbl">Total Amount</span><span class="val">${fmt(totalAll)}</span></div>
      <div class="row"><span class="lbl">Total Paid</span><span class="val" style="color:#16a34a">${fmt(paidAll)}</span></div>
      <div class="highlight">
        <span class="lbl">Total Remaining</span>
        <span class="val">${fmt(remAll)}</span>
      </div>
    </div>
    <div class="section">
      <div class="section-title">All Bills</div>
      ${bills.map((b) => {
        const bPaid = Number(b.amount_paid || 0);
        const bRem  = Math.max(0, Number(b.total_amount) - bPaid);
        return `<div class="bill-card">
          <div class="bill-title">${b.title}</div>
          <div class="bill-row"><span>${format(new Date(b.date_created), 'dd MMM yyyy')}</span><span></span></div>
          <div class="bill-row"><span>Total</span><span style="font-family:monospace;font-weight:700">${fmt(Number(b.total_amount))}</span></div>
          <div class="bill-row"><span>Paid</span><span style="color:#16a34a;font-family:monospace;font-weight:700">${fmt(bPaid)}</span></div>
          <div class="bill-row"><span>Remaining</span><span style="color:${bRem > 0 ? '#ea580c' : '#64748b'};font-family:monospace;font-weight:700">${fmt(bRem)}</span></div>
        </div>`;
      }).join('')}
    </div>
    ${recent5.length > 0 ? `<div class="section">
      <div class="section-title">Recent Transactions</div>
      ${recent5.map((p) =>
        `<div class="row"><span class="lbl">${format(new Date(p.date_created), 'dd MMM yyyy')}${p.bill_no ? ' · Bill# ' + p.bill_no : ''}</span><span class="val">${fmt(Number(p.total))}</span></div>`
      ).join('')}
    </div>` : ''}
    <div class="footer">OsaTech POS · Custom Bills Report</div>
  </div></body></html>`;
}

function buildSingleBillText(bill, vendorName, vendorPhone, payments) {
  const paid = payments.reduce((s, p) => s + Number(p.amount), 0);
  const rem  = Math.max(0, bill.total_amount - paid);
  const div  = '━━━━━━━━━━━━━━━━━━━━━━';
  const lines = [
    `🧾 *Custom Bill*`,
    `🏪 *${vendorName}*${vendorPhone ? `\n📞 ${vendorPhone}` : ''}`,
    `📅 ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`,
    div,
    `*${bill.title}*`,
    `Bill Total: ${fmt(bill.total_amount)}`,
    `Total Paid: ${fmt(paid)}`,
  ];
  if (payments.length > 0) {
    lines.push(div);
    lines.push(`💸 *Payments*`);
    payments.forEach((p) => lines.push(`  • ${format(new Date(p.date_created), 'dd MMM yyyy')} — ${fmt(Number(p.amount))}${p.notes ? ' (' + p.notes + ')' : ''}`));
  }
  lines.push(div);
  if (rem > 0) {
    lines.push(`🔴 *Remaining: ${fmt(rem)}*`);
  } else {
    lines.push(`✅ Fully cleared.`);
  }
  lines.push(`_Sent via OsaTech POS_`);
  return lines.join('\n');
}

function buildOverallBillsText(bills, vendorName, vendorPhone) {
  const totalAll = bills.reduce((s, b) => s + Number(b.total_amount), 0);
  const paidAll  = bills.reduce((s, b) => s + Number(b.amount_paid || 0), 0);
  const remAll   = bills.reduce((s, b) => s + Math.max(0, Number(b.total_amount) - Number(b.amount_paid || 0)), 0);
  const div = '━━━━━━━━━━━━━━━━━━━━━━';
  const lines = [
    `📋 *Custom Bills — All*`,
    `🏪 *${vendorName}*${vendorPhone ? `\n📞 ${vendorPhone}` : ''}`,
    `📅 ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`,
    div,
    `Total Bills: ${bills.length}`,
    `Total Amount: ${fmt(totalAll)}`,
    `Total Paid: ${fmt(paidAll)}`,
    div,
  ];
  bills.forEach((b) => {
    const bPaid = Number(b.amount_paid || 0);
    const bRem  = Math.max(0, Number(b.total_amount) - bPaid);
    lines.push(`• *${b.title}*`);
    lines.push(`  Total: ${fmt(Number(b.total_amount))} | Paid: ${fmt(bPaid)} | Left: ${fmt(bRem)}`);
  });
  lines.push(div);
  if (remAll > 0) {
    lines.push(`🔴 *Total Remaining: ${fmt(remAll)}*`);
  } else {
    lines.push(`✅ All bills cleared.`);
  }
  lines.push(`_Sent via OsaTech POS_`);
  return lines.join('\n');
}

// ─── Custom Bills Tab — isolated so typing doesn't lag the parent ────────────

const CustomBillsTab = React.memo(function CustomBillsTab({
  khata, purchases, vendorId, vendorName, vendorPhone,
  autoOpenForm, onFormOpened, onRefresh, onLoadOverview,
}) {
  const { addNotification } = useNotifications();
  const { confirm, ConfirmDialog } = useConfirm();

  const [showBillForm, setShowBillForm]         = useState(false);
  const [newBillTitle, setNewBillTitle]         = useState('');
  const [newBillAmount, setNewBillAmount]       = useState('');
  const [newBillNotes, setNewBillNotes]         = useState('');
  const [newBillPurchaseId, setNewBillPurchaseId] = useState(null);
  const [billCreating, setBillCreating]         = useState(false);
  const [expandedBillId, setExpandedBillId]     = useState(null);
  const [billPaymentsMap, setBillPaymentsMap]   = useState(new Map());
  const [billPayLoadingId, setBillPayLoadingId] = useState(null);
  const [addPayBillId, setAddPayBillId]         = useState(null);
  const [addPayAmt, setAddPayAmt]               = useState('');
  const [addPayNote, setAddPayNote]             = useState('');
  const [addPaySaving, setAddPaySaving]         = useState(false);

  useEffect(() => {
    if (autoOpenForm) { setShowBillForm(true); onFormOpened(); }
  }, [autoOpenForm]); // eslint-disable-line

  const khataRem      = khata.reduce((s, k) => s + Math.max(0, k.total_amount - (k.amount_paid || 0)), 0);
  const totalKhataAll  = khata.reduce((s, k) => s + Number(k.total_amount), 0);
  const totalKhataPaid = khata.reduce((s, k) => s + Number(k.amount_paid || 0), 0);

  const loadBillPayments = async (khataId) => {
    setBillPayLoadingId(khataId);
    try {
      const res = await api.getVendorKhataPayments?.(khataId);
      if (res?.success) setBillPaymentsMap(prev => new Map(prev).set(khataId, res.data || []));
    } finally { setBillPayLoadingId(null); }
  };

  const toggleBill = async (khataId) => {
    if (expandedBillId === khataId) { setExpandedBillId(null); return; }
    setExpandedBillId(khataId);
    await loadBillPayments(khataId);
  };

  const handleCreateBill = async () => {
    const amt = parseFloat(newBillAmount);
    if (!newBillTitle.trim()) { addNotification('Validation', 'Bill title is required.', 'warning'); return; }
    if (isNaN(amt) || amt <= 0) { addNotification('Validation', 'Enter a valid amount.', 'warning'); return; }
    setBillCreating(true);
    try {
      const res = await api.createVendorKhata?.({
        vendor_id: vendorId, title: newBillTitle.trim(), total_amount: amt,
        notes: newBillNotes.trim() || undefined, purchase_id: newBillPurchaseId || null,
      });
      if (res?.success) {
        addNotification('Bill Created', `"${newBillTitle.trim()}" created.`, 'success');
        setShowBillForm(false); setNewBillTitle(''); setNewBillAmount(''); setNewBillNotes(''); setNewBillPurchaseId(null);
        await onRefresh(); onLoadOverview();
      } else { addNotification('Error', res?.error || 'Failed to create bill', 'error'); }
    } finally { setBillCreating(false); }
  };

  const handleAddBillPayment = async (khataId) => {
    const amt = parseFloat(addPayAmt);
    if (isNaN(amt) || amt <= 0) { addNotification('Validation', 'Enter a valid payment amount.', 'warning'); return; }
    setAddPaySaving(true);
    try {
      const res = await api.addVendorKhataPayment?.({ khata_id: khataId, amount: amt, note: addPayNote.trim() || undefined });
      if (res?.success) {
        addNotification('Payment Added', `${fmt(amt)} recorded.`, 'success');
        setAddPayBillId(null); setAddPayAmt(''); setAddPayNote('');
        await loadBillPayments(khataId);
        await onRefresh(); onLoadOverview();
      } else { addNotification('Error', res?.error || 'Failed', 'error'); }
    } finally { setAddPaySaving(false); }
  };

  const handleDeleteBillPayment = async (paymentId, khataId) => {
    const res = await api.deleteVendorKhataPayment?.(paymentId);
    if (res?.success) {
      addNotification('Deleted', 'Payment removed.', 'success');
      await loadBillPayments(khataId);
      await onRefresh(); onLoadOverview();
    } else { addNotification('Error', res?.error || 'Failed', 'error'); }
  };

  const handleDeleteBill = async (khataId) => {
    const res = await api.deleteVendorKhata?.(khataId);
    if (res?.success) {
      addNotification('Deleted', 'Bill deleted.', 'success');
      if (expandedBillId === khataId) setExpandedBillId(null);
      setBillPaymentsMap(prev => { const m = new Map(prev); m.delete(khataId); return m; });
      await onRefresh(); onLoadOverview();
    } else { addNotification('Error', res?.error || 'Failed', 'error'); }
  };

  const printSingleBill = async (bill) => {
    const pmts = billPaymentsMap.get(bill.id) || [];
    await api.saveInvoicePdf?.(buildSingleBillHtml(bill, vendorName, vendorPhone, pmts));
  };
  const waSingleBill = (bill) => {
    const pmts = billPaymentsMap.get(bill.id) || [];
    window.open(`https://wa.me/?text=${encodeURIComponent(buildSingleBillText(bill, vendorName, vendorPhone, pmts))}`);
  };
  const printAllBills = async () => {
    await api.saveInvoicePdf?.(buildOverallBillsHtml(khata, vendorName, vendorPhone, purchases));
  };
  const waAllBills = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildOverallBillsText(khata, vendorName, vendorPhone))}`);
  };

  return (
    <div className="mt-4 space-y-4">
      {ConfirmDialog}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          {khata.length} custom {khata.length === 1 ? 'bill' : 'bills'}
          {totalKhataAll > 0 && <> · paid <span className="font-medium tabular-nums text-foreground">Rs {rs(totalKhataPaid)}</span> of <span className="tabular-nums">Rs {rs(totalKhataAll)}</span></>}
          {khataRem > 0.5 && <> · <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">Rs {rs(khataRem)} left</span></>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {khata.length > 0 && (<>
            <button type="button" className={ghostBtn} onClick={printAllBills}><Printer size={14} /> PDF of all</button>
            <button type="button" className={ghostBtn} onClick={waAllBills}><MessageCircle size={14} /> WhatsApp all</button>
          </>)}
          <button type="button" className={inkBtn} onClick={() => setShowBillForm(f => !f)}>
            {showBillForm ? <X size={14} /> : <Plus size={14} />}{showBillForm ? 'Cancel' : 'New custom bill'}
          </button>
        </div>
      </div>

      {/* Create bill form */}
      {showBillForm && (
        <div className="rounded-[22px] border border-border/60 bg-card p-5">
          <p className="text-[14px] font-semibold">New custom bill</p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">For money you owe this vendor outside a normal purchase — an old balance, a service, an advance bill.</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">What is it for *</span>
              <Input placeholder="e.g. Old khata, Wall panels…" value={newBillTitle} onChange={e => setNewBillTitle(e.target.value)} className="h-10 rounded-[0.75rem] text-sm" autoFocus /></label>
            <label className="space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">Amount (Rs) *</span>
              <Input type="number" min="1" placeholder="0" value={newBillAmount} onChange={e => setNewBillAmount(e.target.value)} className="h-10 rounded-[0.75rem] text-sm tabular-nums" /></label>
            <label className="space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span>
              <Input placeholder="Any note…" value={newBillNotes} onChange={e => setNewBillNotes(e.target.value)} className="h-10 rounded-[0.75rem] text-sm" /></label>
            <div className="space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">Link to a purchase <span className="opacity-60">(optional)</span></span>
              <Select value={newBillPurchaseId ? String(newBillPurchaseId) : 'none'} onValueChange={v => setNewBillPurchaseId(v === 'none' ? null : Number(v))}>
                <SelectTrigger className="h-10 rounded-[0.75rem] text-sm"><SelectValue placeholder="Select purchase…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not linked</SelectItem>
                  {purchases.slice(0, 30).map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>{fmtDt(p.date_created)}{p.bill_no ? ` · #${p.bill_no}` : ''} · {fmt(Number(p.total))}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="button" className={inkBtn} disabled={billCreating} onClick={handleCreateBill}>
              {billCreating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create bill
            </button>
          </div>
        </div>
      )}

      {khata.length === 0 && !showBillForm && (
        <div className="rounded-[22px] border border-dashed border-border/70 py-12 text-center">
          <p className="text-[14px] font-medium">No custom bills</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">Use “New custom bill” for an old balance or anything outside a purchase.</p>
        </div>
      )}

      <div className="space-y-3">
        {khata.map((k) => {
          const rem        = Math.max(0, k.total_amount - (k.amount_paid || 0));
          const isExpanded = expandedBillId === k.id;
          const isLoading  = billPayLoadingId === k.id;
          const payments   = billPaymentsMap.get(k.id) || [];
          const isAddingPay = addPayBillId === k.id;
          const pct = k.total_amount > 0 ? Math.min(100, ((k.amount_paid || 0) / k.total_amount) * 100) : 100;
          return (
            <div key={k.id} className={cn('overflow-hidden rounded-[22px] border bg-card transition-shadow', isExpanded ? 'border-foreground/20 shadow-[0_8px_30px_-18px_rgba(0,0,0,0.35)]' : 'border-border/60')}>
              <button type="button" className="flex w-full items-start gap-4 px-5 py-4 text-left hover:bg-muted/30" onClick={() => toggleBill(k.id)}>
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70"><Receipt size={15} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-semibold">{k.title}</p>
                    {k.linked_bill_no && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Purchase #{k.linked_bill_no}</span>}
                    {rem <= 0.5 && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Cleared</span>}
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">{fmtDt(k.date_created)}{k.notes ? ` · ${k.notes}` : ''}</p>
                  <div className="mt-2.5 h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-foreground/60" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn('text-[15px] font-semibold tabular-nums', rem > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>Rs {rs(rem)}</p>
                  <p className="text-[11.5px] tabular-nums text-muted-foreground">left of Rs {rs(k.total_amount)}</p>
                  <p className="text-[11.5px] tabular-nums text-muted-foreground">paid Rs {rs(k.amount_paid || 0)}</p>
                </div>
                {isLoading ? <Loader2 size={14} className="mt-1 shrink-0 animate-spin text-muted-foreground" /> : <ChevronRight size={15} className={cn('mt-1 shrink-0 text-muted-foreground transition-transform', isExpanded && 'rotate-90')} />}
              </button>

              {isExpanded && (
                <div className="border-t border-border/50">
                  <div className="flex flex-wrap items-center gap-2 px-5 py-3">
                    <button type="button" className={ghostBtn}
                      onClick={() => { if (isAddingPay) { setAddPayBillId(null); setAddPayAmt(''); setAddPayNote(''); } else { setAddPayBillId(k.id); setAddPayAmt(''); setAddPayNote(''); } }}>
                      {isAddingPay ? <X size={14} /> : <Plus size={14} />}{isAddingPay ? 'Cancel' : 'Add payment'}
                    </button>
                    <button type="button" className={ghostBtn} onClick={async () => { if (!billPaymentsMap.has(k.id)) await loadBillPayments(k.id); printSingleBill(k); }}><Printer size={14} /> PDF</button>
                    <button type="button" className={ghostBtn} onClick={async () => { if (!billPaymentsMap.has(k.id)) await loadBillPayments(k.id); waSingleBill(k); }}><MessageCircle size={14} /> WhatsApp</button>
                    <button type="button" className={cn(ghostBtn, 'ml-auto text-rose-600 hover:bg-rose-500/10 dark:text-rose-400')}
                      onClick={async () => { if (await confirm(`Delete the custom bill "${k.title}" (${fmt(k.total_amount)})${payments.length ? ` and its ${payments.length} payment${payments.length === 1 ? '' : 's'}` : ''}?`, { title: 'Delete custom bill', confirmLabel: 'Delete bill' })) handleDeleteBill(k.id); }}>
                      <Trash2 size={14} /> Delete bill
                    </button>
                  </div>

                  {isAddingPay && (
                    <div className="flex flex-wrap items-end gap-2 border-t border-border/50 bg-muted/20 px-5 py-4">
                      <label className="min-w-[140px] flex-1 space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">Amount (Rs)</span>
                        <Input type="number" min="1" placeholder={rem > 0 ? `Up to ${rs(rem)}` : '0'} value={addPayAmt} onChange={e => setAddPayAmt(e.target.value)} className="h-10 rounded-[0.75rem] text-sm tabular-nums" autoFocus /></label>
                      <label className="min-w-[140px] flex-1 space-y-1.5"><span className="text-[12px] font-medium text-muted-foreground">Note <span className="opacity-60">(optional)</span></span>
                        <Input placeholder="e.g. cash, online…" value={addPayNote} onChange={e => setAddPayNote(e.target.value)} className="h-10 rounded-[0.75rem] text-sm" /></label>
                      <button type="button" className={cn(inkBtn, 'h-10')} disabled={addPaySaving || !addPayAmt} onClick={() => handleAddBillPayment(k.id)}>
                        {addPaySaving && <Loader2 size={14} className="animate-spin" />} Save payment
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-border/40 border-t border-border/50">
                    {Number(k.credit_applied) > 0.5 && (
                      <div className="flex items-center gap-3 px-5 py-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-foreground/70"><Wallet size={13} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium tabular-nums">Rs {rs(Number(k.credit_applied))}</p>
                          <p className="truncate text-[11.5px] text-muted-foreground">From payments made to {vendorName} without picking a bill — counted on the oldest custom bills</p>
                        </div>
                      </div>
                    )}
                    {payments.length === 0 && !(Number(k.credit_applied) > 0.5) && <p className="px-5 py-4 text-[12.5px] text-muted-foreground">No payments on this bill yet.</p>}
                    {payments.map((pay) => (
                      <div key={pay.id} className="group flex items-center gap-3 px-5 py-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600"><ArrowUpRight size={13} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium tabular-nums">Rs {rs(Number(pay.amount))}</p>
                          <p className="truncate text-[11.5px] text-muted-foreground">{fmtDt(pay.date_created)}{pay.notes || pay.note ? ` · ${pay.notes || pay.note}` : ''}</p>
                        </div>
                        <button type="button" aria-label="Delete payment" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground opacity-0 [@media(hover:none)]:opacity-100 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100"
                          onClick={async () => { if (await confirm(`Delete this payment of ${fmt(Number(pay.amount))} on "${k.title}"? The bill will show it as unpaid again.`, { title: 'Delete payment', confirmLabel: 'Delete payment' })) handleDeleteBillPayment(pay.id, k.id); }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

// ─── Main component ───────────────────────────────────────────────────────────

export default function VendorReports() {
  const navigate = useNavigate();
  const { addNotification } = useNotifications();

  // All-time vendor data
  const [vendors, setVendors]   = useState([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [filter, setFilter]     = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Overview period filter
  const [ovStart, setOvStart]         = useState(startOfDay(new Date()));
  const [ovEnd, setOvEnd]             = useState(endOfDay(new Date()));
  const [ovTxnPmts, setOvTxnPmts]    = useState([]);
  const [ovKhataP, setOvKhataP]       = useState([]);
  const [ovPmtLoading, setOvPmtLoading] = useState(false);
  const [ovPreset, setOvPreset]       = useState('today');

  // Selected vendor detail
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [vendorDetail, setVendorDetail]     = useState(null);
  const [detailLoading, setDetailLoading]   = useState(false);
  const [detailTab, setDetailTab]           = useState('khata');

  // Vendor detail extras
  const [purchasesVisible, setPurchasesVisible]   = useState(PAGE_SIZE);
  const [detailReportBusy, setDetailReportBusy]   = useState(false);

  // Signal to auto-open the New Bill form inside CustomBillsTab
  const [openBillFormSignal, setOpenBillFormSignal] = useState(false);

  // Vendor detail period filter
  const [vdPreset, setVdPreset]       = useState('today');
  const [vdStart, setVdStart]         = useState(startOfDay(new Date()));
  const [vdEnd, setVdEnd]             = useState(endOfDay(new Date()));
  const [vdTxnPmts, setVdTxnPmts]    = useState([]);
  const [vdKhataP, setVdKhataP]       = useState([]);
  const [vdPmtLoading, setVdPmtLoading] = useState(false);

  // Payments tab
  const [payStart, setPayStart]   = useState(startOfDay(new Date()));
  const [payEnd, setPayEnd]       = useState(endOfDay(new Date()));
  const [payTxn, setPayTxn]       = useState([]);
  const [payKhata, setPayKhata]   = useState([]);
  const [payLoading, setPayLoading] = useState(false);
  const [payVendorF, setPayVendorF] = useState('all');
  const [payVisibleCount, setPayVisibleCount] = useState(PAGE_SIZE);
  const [payPreset, setPayPreset] = useState('today');
  const [mainTab, setMainTab] = useState('overview');

  // Report tab — search & select single vendor
  const [reportSearch, setReportSearch]   = useState('');
  const [reportVendorId, setReportVendorId] = useState(null);
  const [reportBusy, setReportBusy]       = useState(false);

  // ── API helpers ─────────────────────────────────────────────────────────────

  const fetchAllPayments = useCallback(async (
    start, end, vendor_id) => {
    const res = await api.getVendorAllPaymentsByDate?.({
      start_date: fmtD(start), end_date: fmtD(end),
      ...(vendor_id ? { vendor_id } : {}),
    });
    if (res?.success) return { txn: res.data.transaction_payments || [], khata: res.data.khata_payments || [] };
    return { txn: [], khata: [] };
  }, []);

  // ── Load overview ────────────────────────────────────────────────────────────

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getVendorReportOverview?.();
      if (res?.success) setVendors(res.data || []);
      else addNotification('Error', res?.error || 'Failed to load vendors', 'error');
    } catch (e) { addNotification('Error', e.message, 'error'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  // ── Overview period payments ───────────────────────────────────────────────

  const loadOvPayments = useCallback(async (s, e) => {
    setOvPmtLoading(true);
    try {
      const { txn, khata } = await fetchAllPayments(s, e);
      setOvTxnPmts(txn); setOvKhataP(khata);
    } catch { /* non-fatal */ }
    finally { setOvPmtLoading(false); }
  }, [fetchAllPayments]);

  useEffect(() => { loadOvPayments(ovStart, ovEnd); }, []); // eslint-disable-line

  // ── Vendor detail ─────────────────────────────────────────────────────────

  const refreshVendorKhata = async (vendorId) => {
    const khataRes = await api.getVendorKhata?.(vendorId);
    if (khataRes?.success) setVendorDetail((prev) => ({ ...prev, khata: khataRes.data || [] }));
  };

  const openVendor = async (v) => {
    setSelectedVendor(v); setDetailLoading(true);
    setOpenBillFormSignal(false);
    setPurchasesVisible(PAGE_SIZE);
    setDetailTab('khata');
    setVdPreset('today'); const [s, e] = presetDates('today');
    setVdStart(s); setVdEnd(e);
    try {
      const [detRes, khataRes] = await Promise.all([
        api.getVendorDetails?.(v.id),
        api.getVendorKhata?.(v.id),
      ]);
      setVendorDetail({ ...(detRes?.data || {}), khata: khataRes?.data || [] });
    } catch { /* non-fatal */ }
    finally { setDetailLoading(false); }
    loadVdPayments(s, e, v.id);
  };

  // ── Vendor detail period payments ─────────────────────────────────────────

  const loadVdPayments = useCallback(async (s, e, vid) => {
    setVdPmtLoading(true);
    try {
      const { txn, khata } = await fetchAllPayments(s, e, vid);
      setVdTxnPmts(txn); setVdKhataP(khata);
    } catch { /* non-fatal */ }
    finally { setVdPmtLoading(false); }
  }, [fetchAllPayments]);

  // ── Payments tab ──────────────────────────────────────────────────────────

  const loadPayments = useCallback(async (s, e) => {
    setPayLoading(true);
    try {
      const { txn, khata } = await fetchAllPayments(s, e);
      setPayTxn(txn); setPayKhata(khata);
      setPayVisibleCount(PAGE_SIZE);
    } catch { /* non-fatal */ }
    finally { setPayLoading(false); }
  }, [fetchAllPayments]);

  useEffect(() => { loadPayments(payStart, payEnd); }, []); // eslint-disable-line

  // Keep the figures up to date when something changes here or on another device
  useReloadOn(['vendor', 'purchase', 'vendor_payment', 'purchase_return', 'vendor_khata', 'vendor_khata_payment'], async () => {
    const [list, today, paid] = await Promise.all([api.getVendorReportOverview(), fetchAllPayments(ovStart, ovEnd), fetchAllPayments(payStart, payEnd)]);
    if (list.success) setVendors(list.data);
    setOvTxnPmts(today.txn); setOvKhataP(today.khata); setPayTxn(paid.txn); setPayKhata(paid.khata);
    if (!selectedVendor) return;
    const [details, bills, mine] = await Promise.all([api.getVendorDetails(selectedVendor.id), api.getVendorKhata(selectedVendor.id), fetchAllPayments(vdStart, vdEnd, selectedVendor.id)]);
    if (details.success) setVendorDetail({ ...details.data, khata: bills.data || [] });
    setVdTxnPmts(mine.txn); setVdKhataP(mine.khata);
  });

  // ── Derived values ────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    let list = vendors;
    if (filter === 'balance') list = list.filter(v => v.total_remaining > 0.5);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(v => v.name.toLowerCase().includes(q) || (v.phone || '').includes(q));
    }
    return list;
  }, [vendors, filter, search]);

  // Reset pagination when filter/search changes
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [search, filter]);

  const visibleVendors = filtered.slice(0, visibleCount);
  const hasMoreVendors = filtered.length > visibleCount;

  const grand = useMemo(() => ({
    purchased:   vendors.reduce((s, v) => s + v.total_purchased, 0),
    paid:        vendors.reduce((s, v) => s + v.total_paid, 0),
    remaining:   vendors.reduce((s, v) => s + v.total_remaining, 0),
    withBalance: vendors.filter(v => v.total_remaining > 0.5).length,
  }), [vendors]);

  const ovTxnTotal   = ovTxnPmts.reduce((s, p) => s + p.amount, 0);
  const ovKhataTotal = ovKhataP.reduce((s, p) => s + p.amount, 0);

  const vdTxnTotal   = vdTxnPmts.reduce((s, p) => s + p.amount, 0);
  const vdKhataTotal = vdKhataP.reduce((s, p) => s + p.amount, 0);

  // Payments tab — merge + sort all rows, then paginate
  const payTxnF   = payVendorF === 'all' ? payTxn   : payTxn.filter(p => String(p.vendor_id) === payVendorF);
  const payKhataF = payVendorF === 'all' ? payKhata : payKhata.filter(p => String(p.vendor_id) === payVendorF);
  const payTxnTotal   = payTxnF.reduce((s, p) => s + p.amount, 0);
  const payKhataTotal = payKhataF.reduce((s, p) => s + p.amount, 0);
  const payGrand = payTxnTotal + payKhataTotal;

  const allPayRows = useMemo(() => [
    ...payTxnF.map(p => ({ ...p, _type: 'txn'  })),
    ...payKhataF.map(p => ({ ...p, _type: 'khata'  })),
  ].sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime()),
  [payTxnF, payKhataF]); // eslint-disable-line

  const visiblePayRows = allPayRows.slice(0, payVisibleCount);
  const hasMorePay     = allPayRows.length > payVisibleCount;

  // Report tab
  const selectedReportVendor = vendors.find(v => v.id === reportVendorId) ?? null;
  const reportCandidates = useMemo(() => {
    if (!reportSearch.trim()) return vendors;
    const q = reportSearch.toLowerCase();
    return vendors.filter(v => v.name.toLowerCase().includes(q) || (v.phone || '').includes(q));
  }, [vendors, reportSearch]);

  // ─────────────────────────────────────────────────────────────────────────────
  // Vendor Detail view
  // ─────────────────────────────────────────────────────────────────────────────

  if (selectedVendor) {
    const d = vendorDetail;
    const khata    = d?.khata || [];
    const purchases = d?.purchases || [];
    const allPmts  = d?.payments || [];
    const totalKhataAll  = khata.reduce((s, k) => s + k.total_amount, 0);
    const a = acct(selectedVendor);
    const presetLabel = presetLabelOf(vdPreset, vdStart, vdEnd);
    const vdRows = [
      ...vdTxnPmts.map(p => ({ ...p, _k: 'txn'  })),
      ...vdKhataP.map(p => ({ ...p, _k: 'khata'  })),
    ].sort((x, y) => new Date(String(y.date_created).replace(' ', 'T')).getTime() - new Date(String(x.date_created).replace(' ', 'T')).getTime());

    const khataPurchaseMap = new Map();
    for (const k of khata) { if (k.purchase_id) khataPurchaseMap.set(Number(k.purchase_id), k); }

    return (
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 pb-16 pt-2">
        {/* Header */}
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-col gap-5">
          <button type="button" onClick={() => setSelectedVendor(null)} className="inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground">
            <ArrowLeft size={15} /> All vendors
          </button>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={selectedVendor.name} size={56} />
              <div className="min-w-0">
                <h1 className="truncate text-[30px] font-semibold leading-tight tracking-[-0.025em]">{selectedVendor.name}</h1>
                <p className="mt-0.5 text-[14px] text-muted-foreground">{[selectedVendor.phone, selectedVendor.address].filter(Boolean).join(' · ') || 'Vendor'}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[13px] text-muted-foreground">{a.owed > 0.5 ? 'You still owe' : a.owed < -0.5 ? 'You have paid ahead' : 'Account'}</p>
              <p className={cn('mt-1 text-[44px] font-semibold leading-none tracking-[-0.035em]', a.owed > 0.5 && 'text-rose-600 dark:text-rose-400', a.owed < -0.5 && 'text-emerald-600 dark:text-emerald-400')}>
                {Math.abs(a.owed) < 0.5 ? 'Cleared' : <Money v={Math.abs(a.owed)} />}
              </p>
            </div>
          </div>
        </motion.section>

        {/* Account summary */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile i={0} icon={Package} label="Purchases" value={<Money v={selectedVendor.total_purchased} />} hint={`${purchases.length} purchase${purchases.length === 1 ? '' : 's'}`} />
          <Tile i={1} icon={Receipt} label="Custom bills" value={<Money v={totalKhataAll || selectedVendor.total_khata} />} hint={`${khata.length} bill${khata.length === 1 ? '' : 's'}`} />
          <Tile i={2} icon={ArrowUpRight} label="Paid" value={<Money v={a.paid} />} hint={a.returned > 0 ? `plus Rs ${rs(a.returned)} returned` : 'all payments'} />
          <Tile i={3} icon={Wallet} label={a.owed < -0.5 ? 'Paid ahead' : 'Still owed'} tone={a.owed > 0.5 ? 'owed' : a.owed < -0.5 ? 'good' : 'default'}
            value={Math.abs(a.owed) < 0.5 ? 'Cleared' : <Money v={Math.abs(a.owed)} />} hint={`of Rs ${rs(a.billed)} billed`} />
        </section>

        {a.unlinked > 0.5 && selectedVendor.khata_balance > 0.5 && (
          <div className="flex items-start gap-3 rounded-[20px] border border-amber-500/25 bg-amber-500/[0.07] px-5 py-4 text-[13px]">
            <Info size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <p className="leading-relaxed text-foreground/80">
              <span className="font-semibold">Rs {rs(a.unlinked)}</span> was paid to {selectedVendor.name} without choosing a purchase or a custom bill.
              It is counted in <span className="font-medium">Paid</span>, and the custom bills below show it against the oldest bills first.
            </p>
          </div>
        )}

        {/* Paid in a period */}
        <Card title="Paid in a period" sub={`${presetLabel} · Rs ${rs(vdTxnTotal + vdKhataTotal)} paid`}
          right={<><PeriodPicker preset={vdPreset} start={vdStart} end={vdEnd} onChange={(s, e, p) => { setVdPreset(p); setVdStart(s); setVdEnd(e); loadVdPayments(s, e, selectedVendor.id); }} />{vdPmtLoading && <Loader2 size={14} className="animate-spin text-muted-foreground" />}</>}>
          <div className="grid grid-cols-3 gap-px border-t border-border/50 bg-border/50">
            {[['Against purchases', vdTxnTotal], ['Against custom bills', vdKhataTotal], ['Total', vdTxnTotal + vdKhataTotal]].map(([l, v]) => (
              <div key={l} className="bg-card px-6 py-4">
                <p className="text-[12px] text-muted-foreground">{l}</p>
                <p className="mt-1 text-[18px] font-semibold tracking-tight"><Money v={v} /></p>
              </div>
            ))}
          </div>
          {vdRows.length > 0 ? (
            <div className="divide-y divide-border/40 border-t border-border/50">
              {vdRows.map(p => (
                <div key={`${p._k}-${p.id}`} className="flex items-center gap-3 px-6 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70">{p._k === 'khata' ? <Receipt size={14} /> : <ArrowUpRight size={14} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{p._k === 'khata' ? `Custom bill · ${p.khata_title}` : 'Payment'}</p>
                    <p className="truncate text-[12px] text-muted-foreground">{fmtDt(p.date_created)}{p.notes ? ` · ${p.notes}` : ''}</p>
                  </div>
                  <p className="shrink-0 text-[14px] font-semibold tabular-nums">−Rs {rs(p.amount)}</p>
                </div>
              ))}
            </div>
          ) : !vdPmtLoading && <p className="border-t border-border/50 px-6 py-5 text-[12.5px] text-muted-foreground">No payments in this period.</p>}
        </Card>

        {/* Sections */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented value={detailTab} onChange={(v) => setDetailTab(v)}
            options={[
              { key: 'khata', label: <><Receipt size={14} /> Custom bills</> },
              { key: 'purchases', label: <><Package size={14} /> Purchases</> },
              { key: 'payments', label: <><CreditCard size={14} /> Payments</> },
              { key: 'report', label: <><FileText size={14} /> Report</> },
            ]} />
          {detailTab !== 'khata' && (
            <button type="button" className={inkBtn} onClick={() => { setDetailTab('khata'); setOpenBillFormSignal(true); }}><Plus size={14} /> New custom bill</button>
          )}
        </div>

        {detailLoading ? (
          <div className="flex h-32 items-center justify-center text-[13px] text-muted-foreground"><Loader2 size={16} className="mr-2 animate-spin" /> Loading…</div>
        ) : detailTab === 'khata' ? (
          <CustomBillsTab
            khata={khata} purchases={purchases}
            vendorId={selectedVendor.id} vendorName={selectedVendor.name} vendorPhone={selectedVendor.phone}
            autoOpenForm={openBillFormSignal} onFormOpened={() => setOpenBillFormSignal(false)}
            onRefresh={() => refreshVendorKhata(selectedVendor.id)} onLoadOverview={loadOverview}
          />
        ) : detailTab === 'purchases' ? (
          <Card>
            <div className="hidden grid-cols-[minmax(0,1.4fr)_120px_120px_120px_100px] gap-4 border-b border-border/50 bg-muted/30 px-6 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid">
              <span>Purchase</span><span className="text-right">Total</span><span className="text-right">Paid</span><span className="text-right">Left</span><span className="text-right">Status</span>
            </div>
            {purchases.length === 0 && <p className="px-6 py-12 text-center text-[13px] text-muted-foreground">No purchases from this vendor.</p>}
            <div className="divide-y divide-border/40">
              {purchases.slice(0, purchasesVisible).map((p) => {
                const paid = p.amountPaid ?? 0;
                const rem  = p.remaining ?? Math.max(0, Number(p.total) - paid);
                const pmts = p.linkedPayments ?? [];
                const isCancelled = (p.status || '').toLowerCase() === 'cancelled';
                const st = isCancelled ? ['Cancelled', 'bg-muted text-muted-foreground'] : rem > 0.5 ? (paid > 0.5 ? ['Part paid', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'] : ['Unpaid', 'bg-rose-500/10 text-rose-700 dark:text-rose-400']) : ['Paid', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'];
                return (
                  <div key={p.id} className={cn(isCancelled && 'opacity-55')}>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-6 py-3.5 md:grid-cols-[minmax(0,1.4fr)_120px_120px_120px_100px]">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium">{p.bill_no ? `Bill #${p.bill_no}` : `Purchase #${p.id}`}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{fmtDt(p.date_created)}
                          {khataPurchaseMap.has(p.id) && <button type="button" onClick={() => setDetailTab('khata')} className="ml-2 underline-offset-2 hover:underline">· custom bill “{khataPurchaseMap.get(p.id)?.title}”</button>}
                        </p>
                      </div>
                      <span className="hidden text-right text-[13px] tabular-nums md:block">Rs {rs(Number(p.total))}</span>
                      <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground md:block">Rs {rs(paid)}</span>
                      <span className={cn('hidden text-right text-[13px] font-semibold tabular-nums md:block', rem > 0.5 && !isCancelled && 'text-rose-600 dark:text-rose-400')}>Rs {rs(rem)}</span>
                      <span className="text-right"><span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-medium', st[1])}>{st[0]}</span></span>
                    </div>
                    {pmts.map((pay, idx) => (
                      <div key={`pay-${p.id}-${idx}`} className="flex items-center justify-between gap-3 bg-muted/20 px-6 py-2 pl-12 text-[12px] text-muted-foreground">
                        <span className="truncate">Payment · {fmtDt(pay.date_created)}{pay.notes ? ` · ${pay.notes}` : ''}</span>
                        <span className="shrink-0 font-medium tabular-nums text-foreground">−Rs {rs(Number(pay.amount))}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            <LoadMore showing={Math.min(purchasesVisible, purchases.length)} total={purchases.length} onLoad={() => setPurchasesVisible(c => c + PAGE_SIZE)} />
          </Card>
        ) : detailTab === 'payments' ? (
          <Card>
            {allPmts.length === 0 && <p className="px-6 py-12 text-center text-[13px] text-muted-foreground">No payments recorded against purchases.</p>}
            <div className="divide-y divide-border/40">
              {allPmts.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-6 py-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70"><ArrowUpRight size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{p.notes || 'Payment'}</p>
                    <p className="truncate text-[12px] text-muted-foreground">{fmtDt(p.date_created)}{!p.purchase_id ? ' · not tied to a purchase' : ''}</p>
                  </div>
                  <p className="shrink-0 text-[14px] font-semibold tabular-nums">−Rs {rs(p.amount)}</p>
                </div>
              ))}
            </div>
            <p className="border-t border-border/50 px-6 py-3 text-[12px] text-muted-foreground">Payments made on a custom bill are listed inside that bill.</p>
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="rounded-[22px] bg-muted/40 p-5">
              <div className="mx-auto max-w-[640px] overflow-hidden rounded-[18px] bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] ring-1 ring-black/[0.04]">
                <iframe title="Report preview" className="h-[620px] w-full border-0" srcDoc={buildDetailReportHtml(selectedVendor, totalKhataAll, presetLabel, vdTxnTotal, vdKhataTotal)} />
              </div>
              <p className="mt-3 text-center text-[11.5px] text-muted-foreground">Preview — exactly what prints or goes into the PDF</p>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-[13px] font-semibold">Report period</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">Which payments the “Paid” part shows.</p>
                <div className="mt-3"><PeriodPicker preset={vdPreset} start={vdStart} end={vdEnd} onChange={(s, e, p) => { setVdPreset(p); setVdStart(s); setVdEnd(e); loadVdPayments(s, e, selectedVendor.id); }} /></div>
              </div>
              <div className="space-y-2 pt-2">
                <button type="button" className={cn(inkBtn, 'w-full justify-center')} disabled={detailReportBusy}
                  onClick={async () => {
                    setDetailReportBusy(true);
                    try {
                      const res = await api.printViaElectronDialog?.(buildDetailReportHtml(selectedVendor, totalKhataAll, presetLabel, vdTxnTotal, vdKhataTotal));
                      if (res && !res.success && res.fallback !== 'browser') addNotification('Print Error', res.error || 'Print failed', 'error');
                    } catch (e) { addNotification('Print Error', e.message, 'error'); }
                    finally { setDetailReportBusy(false); }
                  }}>
                  {detailReportBusy ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} Print
                </button>
                <button type="button" className={cn(ghostBtn, 'w-full justify-center')} disabled={detailReportBusy}
                  onClick={async () => {
                    setDetailReportBusy(true);
                    try { await api.saveInvoicePdf?.(buildDetailReportHtml(selectedVendor, totalKhataAll, presetLabel, vdTxnTotal, vdKhataTotal)); }
                    catch (e) { addNotification('PDF Error', e.message, 'error'); }
                    finally { setDetailReportBusy(false); }
                  }}>
                  <FileText size={14} /> Save as PDF
                </button>
                <button type="button" className={cn(ghostBtn, 'w-full justify-center')}
                  onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(buildDetailReportText(selectedVendor, totalKhataAll, presetLabel, vdTxnTotal, vdKhataTotal))}`, '_blank')}>
                  <MessageCircle size={14} /> Send on WhatsApp
                </button>
                <p className="px-1 text-[11.5px] leading-relaxed text-muted-foreground">To send the PDF on WhatsApp, save it first, then attach the file in WhatsApp.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Main (Overview / Payments / Report)
  // ─────────────────────────────────────────────────────────────────────────────

  const owedTotal  = vendors.reduce((s, v) => s + Math.max(0, v.total_remaining), 0);
  const aheadTotal = vendors.reduce((s, v) => s + Math.max(0, -v.total_remaining), 0);
  const billedAll  = vendors.reduce((s, v) => s + acct(v).billed, 0);
  const paidAll    = vendors.reduce((s, v) => s + acct(v).paid, 0);
  const ovLabel    = presetLabelOf(ovPreset, ovStart, ovEnd);
  const ovByVendor = (() => {
    const map = new Map();
    ovTxnPmts.forEach(p => { const c = map.get(p.vendor_id) || { name: p.vendor_name, txn: 0, khata: 0 }; map.set(p.vendor_id, { ...c, txn: c.txn + p.amount }); });
    ovKhataP.forEach(p => { const c = map.get(p.vendor_id) || { name: p.vendor_name, txn: 0, khata: 0 }; map.set(p.vendor_id, { ...c, khata: c.khata + p.amount }); });
    return Array.from(map.entries()).sort((x, y) => (y[1].txn + y[1].khata) - (x[1].txn + x[1].khata));
  })();

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 pb-16 pt-2">
      {/* Header */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-col gap-4">
        <button type="button" onClick={() => navigate('/vendors')} className="inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft size={15} /> Vendors
        </button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Vendor reports</h1>
            <p className="mt-1 text-[14px] text-muted-foreground">What you owe each supplier, what you paid, and a report to send them.</p>
          </div>
          <div className="flex items-center gap-2">
            <Segmented value={mainTab} onChange={setMainTab}
              options={[{ key: 'overview', label: 'Overview' }, { key: 'payments', label: 'Payments' }, { key: 'report', label: 'Send a report' }]} />
            <button type="button" onClick={() => { loadOverview(); loadOvPayments(ovStart, ovEnd); loadPayments(payStart, payEnd); }} aria-label="Refresh"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground">
              <RotateCcw size={15} />
            </button>
          </div>
        </div>
      </motion.section>

      {/* ────────── Overview ────────── */}
      {mainTab === 'overview' && (
        <>
          <section className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }} className="rounded-[24px] border border-border/60 bg-card p-6 sm:p-7">
              <p className="text-[13px] text-muted-foreground">You owe your suppliers</p>
              <p className="mt-1 text-[48px] font-semibold leading-none tracking-[-0.035em] text-rose-600 dark:text-rose-400">{loading ? '—' : <Money v={owedTotal} />}</p>
              <p className="mt-3 text-[13px] text-muted-foreground">
                {grand.withBalance} of {vendors.length} vendor{vendors.length === 1 ? '' : 's'} still to pay
                {aheadTotal > 0.5 && <> · <span className="font-medium text-emerald-700 dark:text-emerald-400">Rs {rs(aheadTotal)} paid ahead</span></>}
              </p>
              {billedAll > 0 && (
                <div className="mt-6">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                    <motion.div className="h-full rounded-full bg-foreground/70" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (paidAll / billedAll) * 100)}%` }} transition={{ duration: 0.8, ease: EASE }} />
                  </div>
                  <p className="mt-2 flex justify-between text-[12px] text-muted-foreground">
                    <span>Paid <span className="font-medium tabular-nums text-foreground">Rs {rs(paidAll)}</span></span>
                    <span>Billed <span className="font-medium tabular-nums text-foreground">Rs {rs(billedAll)}</span></span>
                  </p>
                </div>
              )}
            </motion.div>
            <Card title="Paid to vendors" sub={`${ovLabel} · Rs ${rs(ovTxnTotal + ovKhataTotal)}`}
              right={ovPmtLoading ? <Loader2 size={14} className="animate-spin text-muted-foreground" /> : null}>
              <div className="px-6 pb-3"><PeriodPicker preset={ovPreset} start={ovStart} end={ovEnd} onChange={(s, e, p) => { setOvPreset(p); setOvStart(s); setOvEnd(e); loadOvPayments(s, e); }} /></div>
              {ovByVendor.length === 0 ? (
                <p className="border-t border-border/50 px-6 py-6 text-[12.5px] text-muted-foreground">Nothing paid {ovPreset === 'today' ? 'today' : 'in this period'}.</p>
              ) : (
                <div className="max-h-[220px] divide-y divide-border/40 overflow-y-auto border-t border-border/50">
                  {ovByVendor.map(([id, r]) => (
                    <div key={id} className="flex items-center justify-between gap-3 px-6 py-2.5 text-[13px]">
                      <span className="truncate font-medium">{r.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums">Rs {rs(r.txn + r.khata)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search vendor or phone"
                  className="h-10 w-[300px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-9 text-[13px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]" />
                {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear" className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={13} /></button>}
              </div>
              <div className="flex items-center gap-3">
                <Segmented size="sm" value={filter} onChange={setFilter} options={[{ key: 'all', label: 'All' }, { key: 'balance', label: 'Still to pay' }]} />
                <span className="text-[12.5px] text-muted-foreground">{filtered.length} vendor{filtered.length === 1 ? '' : 's'}</span>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
              <div className="hidden grid-cols-[minmax(0,1.5fr)_140px_140px_150px_24px] gap-4 border-b border-border/50 bg-muted/30 px-6 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid">
                <span>Vendor</span><span className="text-right">Billed</span><span className="text-right">Paid</span><span className="text-right">Still owed</span><span />
              </div>
              {loading ? (
                <div className="divide-y divide-border/40">{[0, 1, 2, 3].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-6 py-4"><div className="h-9 w-9 rounded-full bg-muted" /><div className="h-3 w-56 rounded-[0.25rem] bg-muted" /></div>)}</div>
              ) : filtered.length === 0 ? (
                <p className="px-6 py-16 text-center text-[13px] text-muted-foreground">{filter === 'balance' ? 'Nothing owed to any vendor.' : 'No vendors found.'}</p>
              ) : (
                <div className="divide-y divide-border/40">
                  {visibleVendors.map(v => {
                    const x = acct(v);
                    return (
                      <button key={v.id} type="button" onClick={() => openVendor(v)}
                        className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-6 py-3.5 text-left transition-colors hover:bg-muted/40 md:grid-cols-[minmax(0,1.5fr)_140px_140px_150px_24px]">
                        <span className="flex min-w-0 items-center gap-3">
                          <Avatar name={v.name} />
                          <span className="min-w-0">
                            <span className="block truncate text-[14px] font-medium">{v.name}</span>
                            <span className="block truncate text-[12px] text-muted-foreground">{v.phone || (v.total_khata > 0 ? 'Custom bills' : 'Supplier')}</span>
                          </span>
                        </span>
                        <span className="hidden text-right text-[13px] tabular-nums md:block">Rs {rs(x.billed)}</span>
                        <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground md:block">Rs {rs(x.paid)}</span>
                        <span className="text-right"><OwedChip owed={x.owed} /></span>
                        <ChevronRight size={15} className="hidden text-muted-foreground/50 transition-colors group-hover:text-foreground md:block" />
                      </button>
                    );
                  })}
                </div>
              )}
              <LoadMore showing={visibleVendors.length} total={filtered.length} onLoad={() => setVisibleCount(c => c + PAGE_SIZE)} />
            </div>
          </section>
        </>
      )}

      {/* ────────── Payments ────────── */}
      {mainTab === 'payments' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PeriodPicker preset={payPreset} start={payStart} end={payEnd} onChange={(s, e, p) => { setPayPreset(p); setPayStart(s); setPayEnd(e); loadPayments(s, e); }} />
            <Select value={payVendorF} onValueChange={v => { setPayVendorF(v); setPayVisibleCount(PAGE_SIZE); }}>
              <SelectTrigger className="h-10 w-56 rounded-full text-[13px]"><SelectValue placeholder="All vendors" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All vendors</SelectItem>
                {vendors.map(v => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Tile i={0} icon={Package} label="Against purchases" value={<Money v={payTxnTotal} />} hint={`${payTxnF.length} payment${payTxnF.length === 1 ? '' : 's'}`} />
            <Tile i={1} icon={Receipt} label="Against custom bills" value={<Money v={payKhataTotal} />} hint={`${payKhataF.length} payment${payKhataF.length === 1 ? '' : 's'}`} />
            <Tile i={2} icon={ArrowUpRight} label="Total paid" value={<Money v={payGrand} />} hint={presetLabelOf(payPreset, payStart, payEnd)} />
          </section>

          <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
            {payLoading ? (
              <div className="flex h-32 items-center justify-center text-[13px] text-muted-foreground"><Loader2 size={16} className="mr-2 animate-spin" /> Loading…</div>
            ) : allPayRows.length === 0 ? (
              <p className="px-6 py-16 text-center text-[13px] text-muted-foreground">No payments to vendors in this period.</p>
            ) : (
              <div className="divide-y divide-border/40">
                {visiblePayRows.map(p => (
                  <div key={`${p._type}-${p.id}`} className="flex items-center gap-4 px-6 py-3.5">
                    <Avatar name={p.vendor_name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">{p.vendor_name}</p>
                      <p className="truncate text-[12px] text-muted-foreground">
                        {p._type === 'khata' ? `Custom bill${p.khata_title ? ` · ${p.khata_title}` : ''}` : 'Payment'} · {fmtDt(p.date_created)}{p.notes ? ` · ${p.notes}` : ''}
                      </p>
                    </div>
                    <p className="shrink-0 text-[14.5px] font-semibold tabular-nums">−Rs {rs(p.amount)}</p>
                  </div>
                ))}
              </div>
            )}
            <LoadMore showing={visiblePayRows.length} total={allPayRows.length} onLoad={() => setPayVisibleCount(c => c + PAGE_SIZE)} />
          </div>
        </>
      )}

      {/* ────────── Send a report ────────── */}
      {mainTab === 'report' && (
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Card title="Choose a vendor" sub="Their account, ready to print or send.">
            <div className="px-5 pb-3">
              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input value={reportSearch} onChange={e => setReportSearch(e.target.value)} placeholder="Search by name or phone"
                  className="h-10 w-full rounded-full border border-border/70 bg-background pl-9 pr-3 text-[13px] outline-hidden focus:border-foreground/30" />
              </div>
            </div>
            <div className="max-h-[520px] divide-y divide-border/40 overflow-y-auto border-t border-border/50">
              {reportCandidates.length === 0 && <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">No vendors found.</p>}
              {reportCandidates.map(v => (
                <button key={v.id} type="button" onClick={() => setReportVendorId(v.id)}
                  className={cn('flex w-full items-center gap-3 px-5 py-3 text-left transition-colors', reportVendorId === v.id ? 'bg-foreground/[0.06]' : 'hover:bg-muted/40')}>
                  <Avatar name={v.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{v.name}</span>
                    {v.phone && <span className="block truncate text-[12px] text-muted-foreground">{v.phone}</span>}
                  </span>
                  <OwedChip owed={v.total_remaining} />
                </button>
              ))}
            </div>
          </Card>

          {selectedReportVendor ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_240px]">
              <div className="rounded-[22px] bg-muted/40 p-5">
                <div className="mx-auto max-w-[640px] overflow-hidden rounded-[18px] bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] ring-1 ring-black/[0.04]">
                  <iframe title="Report preview" className="h-[560px] w-full border-0" srcDoc={buildPrintHtml(selectedReportVendor, '')} />
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">{selectedReportVendor.name}</p>
                <p className="pb-2 text-[12px] text-muted-foreground">{owedText(selectedReportVendor.total_remaining)}</p>
                <button type="button" className={cn(inkBtn, 'w-full justify-center')} disabled={reportBusy}
                  onClick={async () => {
                    setReportBusy(true);
                    try {
                      const res = await api.printViaElectronDialog?.(buildPrintHtml(selectedReportVendor, ''));
                      if (res && !res.success && res.fallback !== 'browser') addNotification('Print Error', res.error || 'Print failed', 'error');
                    } catch (e) { addNotification('Print Error', e.message, 'error'); }
                    finally { setReportBusy(false); }
                  }}>
                  {reportBusy ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} Print
                </button>
                <button type="button" className={cn(ghostBtn, 'w-full justify-center')} disabled={reportBusy}
                  onClick={async () => {
                    setReportBusy(true);
                    try { await api.saveInvoicePdf?.(buildPrintHtml(selectedReportVendor, '')); }
                    catch (e) { addNotification('PDF Error', e.message, 'error'); }
                    finally { setReportBusy(false); }
                  }}>
                  <FileText size={14} /> Save as PDF
                </button>
                <button type="button" className={cn(ghostBtn, 'w-full justify-center')}
                  onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(buildReportText(selectedReportVendor))}`, '_blank')}>
                  <MessageCircle size={14} /> Send on WhatsApp
                </button>
                <button type="button" className={cn(ghostBtn, 'w-full justify-center')} onClick={() => openVendor(selectedReportVendor)}>
                  <Users size={14} /> Open account
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-[24px] border border-dashed border-border/70 text-center">
              <FileText size={28} className="text-muted-foreground/40" />
              <p className="mt-3 text-[14px] font-medium">Pick a vendor</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Their report shows up here, ready to print or send.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
