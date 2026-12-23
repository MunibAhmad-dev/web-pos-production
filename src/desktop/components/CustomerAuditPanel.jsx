import { api } from '../api';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Download, Info, Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '../hooks/useNotifications';

const rs = (n) => 'Rs ' + Math.round(n).toLocaleString('en-PK');
const day = (v) => { const d = new Date(String(v).replace(' ', 'T')); return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
const time = (v) => { const d = new Date(String(v).replace(' ', 'T')); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }); };
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const LEVEL = {
  ok:   { icon: CheckCircle2,  tone: 'text-emerald-600 dark:text-emerald-400', ring: 'bg-emerald-500/10' },
  warn: { icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400',     ring: 'bg-amber-500/10' },
  info: { icon: Info,          tone: 'text-sky-600 dark:text-sky-400',         ring: 'bg-sky-500/10' },
};

const FILTERS = [['all', 'Everything'], ['money', 'Money'], ['change', 'Changes'], ['removed', 'Deleted & cancelled']];

/**
 * Customer details → Activity: account checks (what looks wrong), a balance proof, and the full trail
 * of bills, payments, returns, khata, edits, cancellations and deletions with the balance after each.
 */
export default function CustomerAuditPanel({ customerId }) {
  const { addNotification } = useNotifications();
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('all');
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [visible, setVisible] = useState(60);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await api.getCustomerAudit(customerId);
      if (r?.success) setAudit(r.data); else setError(r?.error || 'Could not load the audit');
    } catch (e) { setError(e?.message || 'Could not load the audit'); }
    finally { setLoading(false); }
  }, [customerId]);
  useEffect(() => { load(); }, [load]);

  const people = useMemo(() => [...new Set((audit?.trail || []).map(t => t.by).filter(Boolean))].sort(), [audit]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (audit?.trail || []).filter(t =>
      (filter === 'all' || t.group === filter) && (!who || t.by === who) &&
      (!s || `${t.title} ${t.detail || ''} ${t.ref || ''} ${t.by || ''} ${Math.round(t.amount || 0)}`.toLowerCase().includes(s)));
  }, [audit, filter, who, q]);

  if (loading) return <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking this account…</div>;
  if (error || !audit) return <div className="py-16 text-center text-sm text-muted-foreground">{error || 'Nothing to show'} <button className="ml-2 underline" onClick={load}>Try again</button></div>;

  const { summary: sm, checks } = audit;
  const problems = checks.filter(c => c.level === 'warn');
  const notes = checks.filter(c => c.level === 'info');
  const diff = sm.stored - sm.computed;

  const exportPdf = async () => {
    setBusy(true);
    try {
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Account audit — ${esc(audit.customer.name)}</title><style>
        @page{size:A4;margin:12mm} body{font-family:Arial,sans-serif;font-size:10.5px;color:#111;width:186mm}
        h1{font-size:18px;margin:0} .sub{color:#555;margin:2px 0 12px} h2{font-size:12px;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.06em}
        table{width:100%;border-collapse:collapse} td,th{border-bottom:1px solid #e5e5e5;padding:4px 6px;text-align:left;vertical-align:top} th{background:#f4f4f5;font-size:9.5px;text-transform:uppercase}
        .r{text-align:right;white-space:nowrap} .warn{color:#b45309;font-weight:700} .ok{color:#047857} .info{color:#0369a1}
      </style></head><body>
      <h1>Account audit — ${esc(audit.customer.name)}</h1>
      <div class="sub">${esc([audit.customer.phone, audit.customer.address].filter(Boolean).join(' · '))} · printed ${new Date().toLocaleString('en-PK')}</div>
      <h2>Balance</h2><table>
        <tr><td>Bills (not cancelled)</td><td class="r">${rs(sm.invoices)}</td></tr><tr><td>− Write-offs</td><td class="r">${rs(sm.writeOffs)}</td></tr>
        <tr><td>− Payments</td><td class="r">${rs(sm.paid)}</td></tr><tr><td>− Returns</td><td class="r">${rs(sm.returned)}</td></tr>
        <tr><th>Balance from the records</th><th class="r">${rs(sm.computed)}</th></tr><tr><td>Balance saved in the app</td><td class="r">${rs(sm.stored)}</td></tr>
        ${sm.khataOpen ? `<tr><td>Custom bills (khata) still open</td><td class="r">${rs(sm.khataOpen)}</td></tr>` : ''}</table>
      <h2>Checks</h2><table>${checks.map(c => `<tr><td class="${c.level}">${c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : 'i'} ${esc(c.title)}</td><td>${esc(c.detail)}${c.items.length ? '<br/>' + c.items.map(i => `${esc(i.ref)}${i.date ? ' · ' + esc(String(i.date).slice(0, 10)) : ''}${i.note ? ' · ' + esc(i.note) : ''}${i.amount != null ? ' · ' + rs(i.amount) : ''}`).join('<br/>') : ''}</td></tr>`).join('')}</table>
      <h2>Trail (${rows.length})</h2><table><tr><th>When</th><th>What</th><th>By</th><th class="r">Amount</th><th class="r">Balance</th></tr>
      ${rows.map(t => `<tr><td>${esc(String(t.at).slice(0, 16))}</td><td><b>${esc(t.title)}</b>${t.detail ? '<br/>' + esc(t.detail) : ''}</td><td>${esc(t.by || '')}</td><td class="r">${t.amount != null ? (t.effect && t.effect < 0 ? '− ' : '') + rs(t.amount) : ''}</td><td class="r">${t.balance != null ? rs(t.balance) : ''}</td></tr>`).join('')}</table>
      </body></html>`;
      const r = await api.saveInvoicePdf(html);
      if (r?.success) addNotification('Audit saved', 'Account audit PDF saved.', 'success');
      else if (r?.error && r.error !== 'Cancelled') addNotification('PDF failed', r.error, 'error');
    } finally { setBusy(false); }
  };

  let lastDay = '';
  return (
    <div className="space-y-4">
      {/* ── Checks + balance proof ── */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="rounded-[22px] border border-border/70 bg-card">
          <div className="flex items-center gap-3 border-b border-border/60 px-5 py-4">
            <span className={cn('flex h-10 w-10 items-center justify-center rounded-full', problems.length ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600')}>
              {problems.length ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">{problems.length ? `${problems.length} ${problems.length === 1 ? 'thing needs' : 'things need'} a look` : 'Everything checks out'}</p>
              <p className="text-[12px] text-muted-foreground">{checks.length} checks on {sm.bills} bills, {sm.payments} payments and {sm.returns} returns{notes.length ? ` · ${notes.length} note${notes.length === 1 ? '' : 's'}` : ''}</p>
            </div>
            <button onClick={load} title="Check again" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><RefreshCw size={14} /></button>
          </div>
          <ul className="divide-y divide-border/50">
            {[...problems, ...notes, ...checks.filter(c => c.level === 'ok')].map(c => {
              const L = LEVEL[c.level]; const Icon = L.icon; const can = c.items.length > 0 || c.level !== 'ok';
              return (
                <li key={c.key}>
                  <button type="button" disabled={!can} onClick={() => setOpen(open === c.key ? null : c.key)} className={cn('flex w-full items-center gap-3 px-5 py-2.5 text-left', can && 'hover:bg-muted/40')}>
                    <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', L.ring, L.tone)}><Icon size={13} /></span>
                    <span className={cn('flex-1 text-[13px]', c.level === 'ok' ? 'text-muted-foreground' : 'font-medium')}>{c.title}</span>
                    {can && <ChevronDown size={14} className={cn('text-muted-foreground transition-transform', open === c.key && 'rotate-180')} />}
                  </button>
                  {open === c.key && (
                    <div className="px-5 pb-3 pl-14">
                      <p className="text-[12px] leading-relaxed text-muted-foreground">{c.detail}</p>
                      {c.items.length > 0 && (
                        <div className="mt-2 divide-y divide-border/50 rounded-xl border border-border/60">
                          {c.items.slice(0, 50).map((i, k) => (
                            <div key={k} className="flex flex-wrap items-baseline gap-x-3 px-3 py-1.5 text-[12px] tabular-nums">
                              <span className="font-semibold">{i.ref}</span>
                              {i.date && <span className="text-muted-foreground">{String(i.date).slice(0, 10)}</span>}
                              {i.note && <span className="min-w-0 truncate text-muted-foreground">{i.note}</span>}
                              {i.amount != null && <span className={cn('ml-auto font-semibold', LEVEL[c.level].tone)}>{rs(i.amount)}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-[22px] border border-border/70 bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Balance proof</p>
          <dl className="mt-3 space-y-1.5 text-[13px] tabular-nums">
            {[['Bills (not cancelled)', sm.invoices, ''], ['Write-offs', sm.writeOffs, '−'], ['Payments', sm.paid, '−'], ['Returns', sm.returned, '−'], ...(sm.refunded ? [['Cash refunded on returns', sm.refunded, '+']] : [])].map(([l, v, sgn]) => (
              <div key={l} className="flex justify-between gap-3"><dt className="text-muted-foreground">{sgn ? `${sgn} ` : ''}{l}</dt><dd>{rs(v)}</dd></div>
            ))}
            <div className="flex justify-between gap-3 border-t border-border/60 pt-2 font-semibold"><dt>From the records</dt><dd>{rs(sm.computed)}</dd></div>
            {(sm.credit || 0) > 1 && <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-400"><dt>Paid ahead (credit)</dt><dd>{rs(sm.credit || 0)}</dd></div>}
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Saved in the app</dt><dd>{rs(sm.stored)}</dd></div>
          </dl>
          <p className={cn('mt-3 rounded-xl px-3 py-2 text-[12px] font-medium', Math.abs(diff) > 1 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400')}>
            {Math.abs(diff) > 1 ? `The saved balance is ${rs(Math.abs(diff))} ${diff > 0 ? 'higher' : 'lower'} than the records.` : 'Saved balance matches the records.'}
          </p>
          {sm.khataOpen > 0 && <p className="mt-2 text-[12px] text-muted-foreground">Custom bills (khata) still open: <span className="font-semibold text-foreground tabular-nums">{rs(sm.khataOpen)}</span> — counted separately.</p>}
          <p className="mt-2 text-[11.5px] text-muted-foreground">{sm.cancelled} cancelled bill{sm.cancelled === 1 ? '' : 's'} not counted.</p>
        </section>
      </div>

      {/* ── Trail ── */}
      <section className="rounded-[22px] border border-border/70 bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3">
          <div className="flex rounded-full bg-muted p-1">
            {FILTERS.map(([k, l]) => (
              <button key={k} onClick={() => { setFilter(k); setVisible(60); }} className={cn('rounded-full px-3 py-1 text-[12px] font-medium', filter === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          {people.length > 0 && (
            <select value={who} onChange={e => setWho(e.target.value)} className="h-8 rounded-full border border-border bg-background px-3 text-[12px]">
              <option value="">Anyone</option>
              {people.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          )}
          <div className="relative min-w-[180px] flex-1">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={e => { setQ(e.target.value); setVisible(60); }} placeholder="Bill, payment, amount, note or person" className="h-8 w-full rounded-full border border-border bg-background pl-8 pr-3 text-[12px] outline-none focus:ring-1 focus:ring-ring" />
          </div>
          <button onClick={exportPdf} disabled={busy} className="flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium hover:bg-muted disabled:opacity-50">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} PDF report
          </button>
        </div>
        <div className="hidden grid-cols-[64px_minmax(0,1fr)_120px_110px_110px] gap-3 px-4 py-2 text-[11px] font-medium text-muted-foreground md:grid">
          <span>Time</span><span>What happened</span><span>By</span><span className="text-right">Amount</span><span className="text-right">Balance after</span>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-muted-foreground">Nothing matches.</p>
        ) : (
          <div>
            {rows.slice(0, visible).map((t, i) => {
              const d = day(t.at); const head = d !== lastDay; lastDay = d;
              const minus = (t.effect || 0) < 0;
              return (
                <React.Fragment key={i}>
                  {head && <div className="border-y border-border/50 bg-muted/30 px-4 py-1.5 text-[11.5px] font-semibold text-muted-foreground">{d}</div>}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-2.5 md:grid-cols-[64px_minmax(0,1fr)_120px_110px_110px]">
                    <span className="hidden text-[12px] tabular-nums text-muted-foreground md:block">{time(t.at)}</span>
                    <div className="min-w-0">
                      <p className={cn('text-[13px] font-medium', t.group === 'removed' && 'text-rose-600 dark:text-rose-400', t.group === 'change' && 'text-violet-600 dark:text-violet-400')}>{t.title}</p>
                      {t.detail && <p className="truncate text-[12px] text-muted-foreground" title={t.detail}>{t.detail}</p>}
                      <p className="text-[11.5px] text-muted-foreground md:hidden">{time(t.at)}{t.by ? ` · ${t.by}` : ''}</p>
                    </div>
                    <span className="hidden truncate text-[12px] text-muted-foreground md:block">{t.by || '—'}</span>
                    <span className={cn('text-right text-[13px] font-semibold tabular-nums', minus && 'text-emerald-600 dark:text-emerald-400', !t.effect && 'font-normal text-muted-foreground')}>
                      {t.amount != null ? `${minus ? '− ' : t.effect ? '+ ' : ''}${rs(t.amount)}` : ''}
                    </span>
                    <span className="hidden text-right text-[12.5px] tabular-nums md:block">{t.balance != null ? rs(t.balance) : ''}</span>
                  </div>
                </React.Fragment>
              );
            })}
            {rows.length > visible && (
              <button onClick={() => setVisible(v => v + 100)} className="w-full border-t border-border/60 py-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted/40">
                Show more ({visible} of {rows.length})
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
