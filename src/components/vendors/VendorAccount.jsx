import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Ban, ChevronLeft, ChevronRight, ClipboardList, ExternalLink, FileDown, MapPin, MessageCircle, MoreHorizontal, NotebookPen, Package, PencilLine, Phone, Plus, Printer, Mail, ReceiptText, Trash2, Wallet } from 'lucide-react';
import { DatePicker } from '@/components/form/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PERIODS, Segments, State, periodRange, stateWord } from '@/components/invoices/parts';
import { ProductTile, Stock } from '@/components/products/ProductList';
import { amountText, perUnit, pnum, sellMode } from '@/components/products/info';
import { TILL } from '@/components/sales/pos/OrderPanel';
import { rs2 } from '@/components/sales/pos/lines';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useLowStockThreshold } from '@/hooks/useLowStockThreshold';
import { localStamp, parseDate } from '@/lib/customerAccount';
import { customBillTxn } from '@/lib/vendorCustomBills';
import { cn } from '@/lib/utils';
import { useDataStore } from '@/store/dataStore';
import { buildAccountStatementHtml, downloadStatementPdf, getReceiptSettings, shareStatementViaWhatsApp } from '@/utils/receipt';
import { CustomBillRow, CustomBillWindow, NewCustomBill } from './CustomBills';
import PayDialog, { PayVendor } from './PayDialog';
import { printPaper, purchasePaper, savePaper, shopName, whatsApp } from './papers';
import { Ask, BADGE, Chips, Fact, Nothing, Owe, PaidBar, Paper, btn, card, danger, day, dayTime, field, isLinked, num, outline, primary } from './parts';
import { useVendorData } from './useVendorData';

const oldVendorNote = (p) => `Vendor payment — ${p.notes || (isLinked(p) ? `PO #${p.purchase_id}` : 'Manual payment')}`;
const ghost = 'inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[13px] px-3.5 text-[13.5px] font-medium text-white/85 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-50';
const more = 'w-full border-t border-border/50 py-3 text-[13px] font-medium text-muted-foreground outline-none hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const rowBtn = 'flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5';
const HIST = 'sm:grid-cols-[92px_minmax(0,1fr)_112px_112px_124px]';

/** Change a payment’s amount or note (the desktop’s rules decide when the amount is fixed). */
function EditPayment({ payment, total, lock, onClose, onSave }) {
  return (
    <Dialog open={!!payment} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="gap-0 rounded-[26px] p-6 sm:max-w-[420px]">{payment && <EditForm key={payment.id} {...{ payment, total, lock, onClose, onSave }} />}</DialogContent>
    </Dialog>
  );
}
function EditForm({ payment, total, lock, onClose, onSave }) {
  const [amount, setAmount] = useState(String(total)); const [note, setNote] = useState(payment.notes || '');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); if (busy) return;
    if (!lock && !(Number(amount) > 0)) { setError('Enter the amount.'); return; }
    setBusy(true);
    try { await onSave({ amount: lock ? total : Number(amount), notes: note.trim() }); onClose(); } catch (err) { setError(err?.message || 'Could not save. Try again.'); setBusy(false); }
  };
  return (
    <form onSubmit={save}>
      <DialogTitle className="pr-8 text-[18px] font-semibold tracking-tight">Edit payment</DialogTitle><DialogDescription className="mt-0.5 text-[13px]">Paid on {dayTime(payment.date_created || payment.date_added)}</DialogDescription>
      <label className="mt-5 block"><span className="mb-1.5 block text-[13px] font-medium">Amount</span><input inputMode="decimal" value={amount} disabled={!!lock} onChange={(e) => { setError(''); setAmount(e.target.value.replace(/[^0-9.]/g, '')); }} className={cn(field, 'text-[17px] font-semibold tabular-nums disabled:bg-muted/60 disabled:text-muted-foreground')} /></label>
      {lock && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{lock}</p>}
      <label className="mt-4 block"><span className="mb-1.5 block text-[13px] font-medium">Note</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={field} /></label>
      {error && <p role="alert" className="mt-3 text-[13px] font-medium text-rose-700 dark:text-rose-400">{error}</p>}
      <div className="mt-5 flex gap-2"><button type="button" onClick={onClose} disabled={busy} className={cn(outline, 'flex-1')}>Cancel</button><button type="submit" disabled={busy} className={cn(primary, 'flex-1')}>{busy ? 'Saving…' : 'Save changes'}</button></div>
    </form>
  );
}

export default function VendorAccount({ vendor, onBack, onEdit, onDelete }) {
  const data = useVendorData(); const { purchases, purchaseItems, batches, products, payments, returns, khataPayments, accounts, accountTxns, accountOf } = data;
  const { list, pushBatch, nextId } = useDataStore(); const { showToast } = useToast(); const { user } = useAuth(); const navigate = useNavigate(); const threshold = useLowStockThreshold();
  const [tab, setTab] = useState('history'); const [status, setStatus] = useState('all'); const [shown, setShown] = useState(50);
  const [period, setPeriod] = useState('all'); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [paying, setPaying] = useState(false); const [entry, setEntry] = useState(null); const [payBill, setPayBill] = useState(null); const [editPay, setEditPay] = useState(null);
  const [confirm, setConfirm] = useState(null); const [working, setWorking] = useState(false); const [stmtBusy, setStmtBusy] = useState(null); const [adding, setAdding] = useState(false);

  const account = useMemo(() => accountOf(vendor), [accountOf, vendor]); const t = account.totals;
  const billOf = (pid) => account.bills.find((b) => String(b.id) === String(pid)); const billNo = (pid) => billOf(pid)?.no || `PO #${pid}`;
  const groupOf = (p) => (p.payment_group ? account.payments.filter((x) => x.payment_group === p.payment_group) : [p]);
  const sum = (rows) => Math.round(rows.reduce((s, r) => s + num(r.amount), 0) * 100) / 100;

  // ── What the chosen dates show ──
  const [start, end] = useMemo(() => periodRange(period, from, to), [period, from, to]); const dated = !!(start || end);
  const history = useMemo(() => {
    const decorate = (r) => ({ ...r, sub: r.type === 'Payment' ? [r.ref ? `on ${r.ref}` : 'General', r.detail].filter(Boolean).join(' · ') : r.detail });
    let opening = 0; const rows = [];
    for (const r of account.ledger) { const d = parseDate(r.date); if (start && d && d < start) opening = r.balance; else if (!dated || (d && (!end || d <= end))) rows.push(decorate(r)); }
    return { opening, rows };
  }, [account, start, end, dated]);
  const inRange = (raw) => { if (!dated) return true; const d = parseDate(raw); return d && (!start || d >= start) && (!end || d <= end); };
  const bills = account.bills.filter((b) => inRange(b.date_created));
  const BILLS = { all: () => true, owed: (b) => b.remaining > 0.5, paid: (b) => b.state === 'paid', off: (b) => b.state === 'cancelled' || b.state === 'returned' };
  const billRows = bills.filter(BILLS[status]);
  const paid = useMemo(() => { // a payment spread over several bills is one payment
    const seen = new Set(); const out = [];
    for (const p of account.payments) { if (p.payment_group) { if (seen.has(p.payment_group)) continue; seen.add(p.payment_group); } const parts = p.payment_group ? account.payments.filter((x) => x.payment_group === p.payment_group) : [p]; out.push({ p, parts, total: parts.reduce((s, r) => s + num(r.amount), 0) }); }
    return out;
  }, [account]);
  const paidRows = paid.filter((r) => inRange(r.p.date_created || r.p.date_added));
  const supplied = useMemo(() => {
    const mine = new Set(account.bills.filter((b) => !b.cancelled).map((b) => String(b.id))); const m = new Map();
    for (const p of products) if (String(p.vendor_id) === String(vendor.id)) m.set(String(p.id), { p, bought: 0 });
    for (const it of purchaseItems) { if (!mine.has(String(it.purchase_id))) continue; const k = String(it.product_id); const r = m.get(k) || { p: products.find((x) => String(x.id) === k), bought: 0 }; if (!r.p) continue; r.bought += num(it.quantity); m.set(k, r); }
    return [...m.values()].sort((a, b) => String(a.p.name || '').localeCompare(String(b.p.name || '')));
  }, [account, products, purchaseItems, vendor.id]);
  const pickTab = (k) => { setTab(k); setShown(50); };

  // ── Payments: the same records the desktop writes ──
  const txnFor = (p) => {
    const khataPay = khataPayments.find((k) => String(k.vendor_payment_id) === String(p.id)); // a custom bill’s copy is booked under the bill
    if (khataPay) { const bill = account.customBills.find((k) => String(k.id) === String(khataPay.khata_id)); return bill ? customBillTxn({ payment: khataPay, bill, payments: khataPayments, accountTxns }) : null; }
    return accountTxns.find((x) => x.type === 'out' && (p.payment_group ? String(x.note || '').includes(`[SPG:${p.payment_group}]`) : String(x.note || '').includes(`[VPId:${p.id}]`) || (x.note === oldVendorNote(p) && Math.abs(num(x.amount) - num(p.amount)) < 0.01)));
  };
  const editLock = (p) => {
    if (!p) return null;
    if (p.payment_group) return groupOf(p).length > 1 ? 'This payment is spread over several bills. To change the amount, delete it and pay again.' : 'To change the amount, delete this payment and pay again.';
    if (p.cheque_id) return 'This payment comes from a cheque, so change the cheque instead.';
    if (khataPayments.some((k) => String(k.vendor_payment_id) === String(p.id))) return 'This payment belongs to a custom bill, so change it there.';
    return null;
  };
  const askDeletePayment = (p) => {
    const rows = groupOf(p);
    if (rows.some((r) => r.cheque_id)) { setConfirm({ title: 'This payment comes from a cheque', body: 'Mark the cheque as bounced, or delete the cheque, on the counter app. The payment goes with it.', blocked: true }); return; }
    const khataPay = khataPayments.filter((k) => rows.some((r) => String(k.vendor_payment_id) === String(r.id)));
    setConfirm({
      title: `Delete this payment of ${rs2(sum(rows))}?`,
      body: `${rows.length > 1 ? `It was spread over ${rows.length} bills and comes off all of them. ` : khataPay.length ? 'It comes off the custom bill too. ' : ''}The money goes back into the account it came from, and you owe ${vendor.name} this much again.`, cta: 'Delete payment',
      action: async () => {
        const events = [...rows.map((r) => ({ entityType: 'vendor_payment', operation: 'delete', payload: { id: r.id } })), ...khataPay.map((k) => ({ entityType: 'vendor_khata_payment', operation: 'delete', payload: { id: k.id } }))];
        const txn = txnFor(p); if (txn) events.push({ entityType: 'account_txn', operation: 'delete', payload: { id: txn.id } });
        await pushBatch(events); setEntry(null); showToast('Payment deleted');
      },
    });
  };
  const savePayment = async (p, { amount, notes }) => {
    if (p.payment_group) { await pushBatch(groupOf(p).map((r) => ({ entityType: 'vendor_payment', operation: 'update', payload: { ...r, notes } }))); showToast('Note saved'); return; }
    const lock = editLock(p); const amt = lock ? num(p.amount) : amount; const events = [{ entityType: 'vendor_payment', operation: 'update', payload: { ...p, amount: amt, notes } }];
    const txn = khataPayments.some((k) => String(k.vendor_payment_id) === String(p.id)) ? null : txnFor(p);
    if (txn) events.push({ entityType: 'account_txn', operation: 'update', payload: { ...txn, amount: amt, note: `Vendor payment — ${notes || (isLinked(p) ? `PO #${p.purchase_id}` : 'Manual payment')} [VPId:${p.id}]` } });
    await pushBatch(events); showToast('Payment saved');
  };
  // Desktop add-vendor-payment with a purchase: only this bill is paid
  const savePayBill = async (b, { amount, accountId, note }) => {
    const id = nextId(); const now = localStamp(); const memo = note.trim();
    const events = [{ entityType: 'vendor_payment', operation: 'create', payload: { id, vendor_id: vendor.id, amount, notes: memo, purchase_id: b.id, date_created: now, account_id: accountId ? Number(accountId) : null } }];
    if (accountId) events.push({ entityType: 'account_txn', operation: 'create', payload: { id: nextId(), account_id: Number(accountId), type: 'out', amount, category: 'purchase', note: `Vendor payment — ${memo || `PO #${b.id}`} [VPId:${id}]`, date_created: now } });
    await pushBatch(events); showToast(`${rs2(amount)} paid on ${b.no}`);
  };

  // Desktop cancel-purchase: blocked after returns; takes back what is left in its batches. Shares of a
  // spread payment stay as money paid ahead, its own payments are deleted with their cash entries.
  const askCancel = (b) => {
    if (b.returned > 0 || returns.some((r) => String(r.purchase_id) === String(b.id))) { setConfirm({ title: `${b.no} can’t be cancelled`, body: 'Some of it was already sent back. Return the rest of the items instead, on the Purchases page.', blocked: true }); return; }
    setConfirm({
      title: `Cancel ${b.no}?`, body: 'What is left of this stock comes off your shelves and payments made only for this purchase are taken back. You can’t undo this.', cta: 'Cancel purchase',
      action: async () => {
        const now = localStamp(); const events = []; const raw = purchases.find((p) => String(p.id) === String(b.id)) || b;
        const mine = batches.filter((x) => String(x.purchase_id) === String(b.id)); const delta = new Map();
        if (mine.length) {
          for (const x of mine) { const q = num(x.quantity_remaining); if (x.product_id != null && q > 0) delta.set(String(x.product_id), (delta.get(String(x.product_id)) || 0) + q); events.push({ entityType: 'inventory_batch', operation: 'delete', payload: { id: x.id } }); }
        } else {
          for (const l of b.lines) { const pid = purchaseItems.find((pi) => String(pi.id) === String(l.id))?.product_id; if (pid != null) delta.set(String(pid), (delta.get(String(pid)) || 0) + l.quantity); }
        }
        for (const [pid, q] of delta) { const p = products.find((x) => String(x.id) === pid); if (p) events.push({ entityType: 'product', operation: 'update', payload: { ...p, stock: num(p.stock) - q, updated_at: now } }); }
        events.push({ entityType: 'purchase', operation: 'update', payload: { ...raw, status: 'Cancelled', updated_at: now } });
        for (const p of payments.filter((x) => String(x.purchase_id) === String(b.id))) {
          if (p.payment_group) { events.push({ entityType: 'vendor_payment', operation: 'update', payload: { ...p, purchase_id: null } }); continue; }
          events.push({ entityType: 'vendor_payment', operation: 'delete', payload: { id: p.id } });
          const txn = txnFor(p); if (txn) events.push({ entityType: 'account_txn', operation: 'delete', payload: { id: txn.id } });
        }
        for (const x of accountTxns.filter((x) => x.type === 'out' && x.note === `Purchase payment — PO #${b.id}`)) events.push({ entityType: 'account_txn', operation: 'delete', payload: { id: x.id } });
        await pushBatch(events); setEntry(null); showToast(`${b.no} cancelled`);
      },
    });
  };
  const run = async () => { setWorking(true); try { await confirm.action(); setConfirm(null); } catch (e) { showToast(e?.message || 'That didn’t work. Try again.', 'error'); } finally { setWorking(false); } };

  const statement = async (action) => {
    if (stmtBusy) return;
    setStmtBusy(action);
    try {
      const settings = getReceiptSettings(); const synced = list('settings')?.[0] || {};
      const rows = history.rows.map((r) => ({ date: parseDate(r.date) || new Date(), type: r.type, desc: [r.type === 'Payment' ? 'Payment' : r.ref || r.type, r.sub].filter(Boolean).join(' — '), debit: r.debit, credit: r.credit }));
      if (start && Math.abs(history.opening) > 0.005) rows.unshift({ date: start, type: 'Opening', desc: 'Opening balance', debit: Math.max(0, history.opening), credit: Math.max(0, -history.opening) });
      const html = buildAccountStatementHtml({ name: vendor.name, phone: vendor.phone, address: vendor.address, type: 'vendor', ledger: rows, totals: { invoiced: t.purchased + t.khataDue, paid: t.paid, returned: t.returned, balance: t.totalDue }, settings: { ...settings, store_name: settings.store_name || synced.store_name || user?.store_name || 'My Store' } });
      const filename = `statement-${(vendor.name || 'vendor').replace(/\s+/g, '-')}.pdf`;
      if (action === 'pdf') await downloadStatementPdf(html, filename);
      else await shareStatementViaWhatsApp(html, { name: vendor.name, phone: vendor.phone, balance: t.totalDue, filename });
    } catch { showToast('Could not make the statement. Try again.', 'error'); }
    finally { setStmtBusy(null); }
  };
  const copyPhone = async () => { try { await navigator.clipboard.writeText(vendor.phone); showToast('Number copied'); } catch { /* not allowed here */ } };

  const openLedger = (r) => { const m = String(r.key).match(/^(p|v|r|kp|k)(.+)$/); if (!m) return; const [, pre, id] = m; setEntry(pre === 'kp' ? { kind: 'custom', id: khataPayments.find((k) => String(k.id) === id)?.khata_id } : { kind: { p: 'purchase', v: 'payment', r: 'return', k: 'custom' }[pre], id }); };
  const quietNow = !confirm && !editPay && !payBill; // windows step aside for the question on top

  // Cost and quantity the way the shop says them: kg, cartons, pieces
  const viewLines = (b) => b.lines.map((l) => {
    const pid = (purchaseItems.find((x) => String(x.id) === String(l.id)) || batches.find((x) => String(x.id) === String(l.id)))?.product_id; const p = pid != null && products.find((x) => String(x.id) === String(pid));
    const mode = p ? sellMode(p) : 'unit'; const times = mode === 'gram' ? 1000 : mode === 'carton' ? pnum(p.carton_qty) : 1;
    return { ...l, qty: p ? amountText(p, l.quantity) : num(l.quantity).toLocaleString('en-PK'), rate: `${rs2(l.price * times)}${p && perUnit(p) ? ` ${perUnit(p)}` : ''}` };
  });

  const purchaseWindow = () => {
    const b = entry?.kind === 'purchase' ? billOf(entry.id) : null; if (!b) return null;
    const lines = viewLines(b); const credit = Math.max(0, b.rawRemaining - b.remaining); const shop = shopName(list('settings')?.[0]); const own = account.payments.filter((p) => String(p.purchase_id) === String(b.id));
    const paper = () => purchasePaper({ shop, vendor, bill: b, lines, credit });
    const send = () => whatsApp(vendor.phone, [`*${shop}*`, `Purchase ${b.no}, ${day(b.date_created)}`, '', ...lines.slice(0, 20).map((l) => `${l.name}: ${l.qty}`), lines.length > 20 && `and ${lines.length - 20} more`, '', `Total: ${rs2(b.total)}`, b.returned > 0 && `Sent back: ${rs2(b.returned)}`, `Paid: ${rs2(b.paid + credit)}`, b.remaining > 0.5 ? `*Left to pay: ${rs2(b.remaining)}*` : '*Fully paid*']);
    return (
      <Paper open={quietNow} onClose={() => setEntry(null)} width="sm:max-w-[700px]" kind="Purchase" title={b.no} sub={dayTime(b.date_created)} amount={b.total} struck={b.cancelled} badge={stateWord(b.state)} badgeTone={BADGE[b.state]}
        footer={<>
          {!b.cancelled && <button type="button" onClick={() => askCancel(b)} className={danger}><Ban size={16} /> Cancel purchase</button>}
          <button type="button" onClick={() => navigate('/purchases')} className={cn(btn, 'hover:bg-muted')}><ExternalLink size={16} /> Edit or return</button>
          <div className="flex w-full gap-1.5 sm:ml-auto sm:w-auto">
            {vendor.phone && <button type="button" onClick={send} aria-label="Send on WhatsApp" title="Send on WhatsApp" className={cn(outline, 'w-11 px-0 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400')}><MessageCircle size={17} /></button>}
            <button type="button" onClick={() => savePaper(paper(), `Purchase ${b.no}`).catch(() => showToast('Could not make the PDF. Try again.', 'error'))} aria-label="Save as PDF" title="Save as PDF" className={cn(outline, 'w-11 px-0')}><FileDown size={17} /></button>
            <button type="button" onClick={() => printPaper(paper())} aria-label="Print" title="Print" className={cn(outline, 'w-11 px-0')}><Printer size={17} /></button>
            {b.remaining > 0.5 && <button type="button" onClick={() => setPayBill(b)} className={cn(primary, 'flex-1 sm:flex-none')}><ArrowUpRight size={16} /> Pay this bill</button>}
          </div>
        </>}>
        {lines.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">The items on this purchase haven’t reached the web yet.</p> : (
          <ul className="divide-y divide-dashed divide-border">{lines.map((l) => <li key={l.id} className="flex items-start justify-between gap-4 py-3"><div className="min-w-0"><p className="text-[14px] font-medium leading-snug">{l.name}</p><p className="mt-0.5 text-[12.5px] tabular-nums text-muted-foreground">{l.qty} × {l.rate}</p></div><p className="shrink-0 text-[14px] font-semibold tabular-nums">{rs2(l.amount)}</p></li>)}</ul>
        )}
        {b.returned > 0 && <dl className="border-t border-dashed border-border"><Fact label="Sent back">− {rs2(b.returned)}</Fact></dl>}
        {b.cancelled ? <p className="mt-5 rounded-[18px] bg-muted/60 px-4 py-3.5 text-[13px] text-muted-foreground">This purchase was cancelled. It doesn’t count in what you owe.</p>
          : <PaidBar paid={b.paid + credit} left={b.remaining}>{credit > 0.5 && <p className="mt-2.5 text-[12.5px] text-muted-foreground">{rs2(credit)} of this came from money you had paid ahead.</p>}</PaidBar>}
        {own.length > 0 && <><h3 className="mt-6 text-[14px] font-semibold">Payments on this purchase</h3><ul className="mt-1 divide-y divide-border/50">{own.map((p) => <li key={p.id}><button type="button" onClick={() => setEntry({ kind: 'payment', id: p.id })} className="flex w-full items-center justify-between gap-4 rounded-[10px] py-2.5 text-left text-[13.5px] outline-none hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0 truncate text-muted-foreground">{dayTime(p.date_created || p.date_added)}{p.notes && `, ${p.notes}`}</span><span className="shrink-0 font-semibold tabular-nums">{rs2(p.amount)}</span></button></li>)}</ul></>}
      </Paper>
    );
  };
  const paymentWindow = () => {
    const p = entry?.kind === 'payment' ? account.payments.find((x) => String(x.id) === String(entry.id)) : null; if (!p) return null;
    const parts = groupOf(p); const from = accounts.find((a) => String(a.id) === String(p.account_id ?? txnFor(p)?.account_id));
    return (
      <Paper open={quietNow} onClose={() => setEntry(null)} kind="Payment" title={`Paid to ${vendor.name}`} sub={dayTime(p.date_created || p.date_added)} amount={sum(parts)} footer={<><button type="button" onClick={() => askDeletePayment(p)} className={danger}><Trash2 size={16} /> Delete</button><button type="button" onClick={() => setEditPay(p)} className={cn(outline, 'ml-auto')}><PencilLine size={16} /> Edit</button></>}>
        <dl className="divide-y divide-dashed divide-border">{from && <Fact label="Paid from">{from.name}</Fact>}{p.cheque_id && <Fact label="Paid by">Cheque</Fact>}{p.notes && p.notes !== 'Smart Pay' && <Fact label="Note">{p.notes}</Fact>}</dl>
        <h3 className="mt-5 text-[14px] font-semibold">What it paid</h3>
        <ul className="mt-1 divide-y divide-border/50">{parts.map((x) => <li key={x.id} className="flex items-center justify-between gap-4 py-2.5 text-[13.5px]">{isLinked(x) && billOf(x.purchase_id) ? <button type="button" onClick={() => setEntry({ kind: 'purchase', id: x.purchase_id })} className="rounded font-medium underline decoration-foreground/25 underline-offset-[3px] outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring">{billNo(x.purchase_id)}</button> : <span className="font-medium">{isLinked(x) ? billNo(x.purchase_id) : 'Oldest bills first, or paid ahead'}</span>}<span className="tabular-nums">{rs2(x.amount)}</span></li>)}</ul>
      </Paper>
    );
  };
  const returnWindow = () => {
    const r = entry?.kind === 'return' ? returns.find((x) => String(x.id) === String(entry.id)) : null; if (!r) return null;
    return (
      <Paper open={quietNow} onClose={() => setEntry(null)} kind="Sent back" title={`From ${billNo(r.purchase_id)}`} sub={dayTime(r.date_created)} amount={num(r.total_returned ?? r.total)} footer={<button type="button" onClick={() => setEntry({ kind: 'purchase', id: r.purchase_id })} className={cn(outline, 'ml-auto')}><ReceiptText size={16} /> Open purchase</button>}>
        {r.reason && <dl><Fact label="Why">{r.reason}</Fact></dl>}<p className="py-3 text-[13px] text-muted-foreground">Returns can’t be changed here, because the stock and the money have already moved.</p>
      </Paper>
    );
  };
  const customOpen = entry?.kind === 'custom' ? account.customBills.find((k) => String(k.id) === String(entry.id)) : null;

  const TABS = [['history', 'History'], ['bills', `Purchases ${bills.length.toLocaleString('en-PK')}`], ['payments', `Payments ${paidRows.length.toLocaleString('en-PK')}`], ['custom', `Custom bills ${account.customBills.length.toLocaleString('en-PK')}`], ['products', `Products ${supplied.length.toLocaleString('en-PK')}`]];
  const hist = [...history.rows].reverse(); const none = dated ? 'Nothing in these dates' : null;
  const showMore = (n) => n > shown && <button type="button" onClick={() => setShown((x) => x + 100)} className={more}>Show more of {n.toLocaleString('en-PK')}</button>;
  const figure = t.totalDue; const onCustom = account.customBills.reduce((x, k) => x + k.remaining, 0); const amount = rs2(Math.round(Math.abs(figure))).slice(3); const lastBill = account.bills.find((b) => !b.cancelled);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label={vendor.name} className={cn('overflow-hidden rounded-[26px] shadow-[0_24px_50px_-34px_rgba(12,23,48,0.9)]', TILL)}>
        <div className="px-4 pb-5 pt-3 sm:px-7 sm:pb-6 sm:pt-4">
          <div className="flex items-center gap-1">
            <button type="button" onClick={onBack} className={cn(ghost, '-ml-2.5 mr-auto pl-2')}><ChevronLeft size={18} aria-hidden="true" /> Vendors</button>
            <button type="button" onClick={onEdit} className={ghost}><PencilLine size={16} aria-hidden="true" /> Edit</button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" aria-label="More actions" className={cn(ghost, '-mr-2 w-10 px-0')}><MoreHorizontal size={18} /></button>} />
              <DropdownMenuContent align="end" className="w-52"><DropdownMenuItem onClick={() => setAdding(true)} className="h-9 px-2.5"><NotebookPen /> New custom bill</DropdownMenuItem><DropdownMenuItem onClick={() => navigate('/purchases')} className="h-9 px-2.5"><ClipboardList /> New purchase</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onClick={onDelete} className="h-9 px-2.5 dark:text-rose-400 dark:focus:text-rose-300"><Trash2 /> Delete vendor</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="mt-3 flex flex-col gap-x-10 gap-y-5 md:flex-row md:items-end md:justify-between short:mt-1">
            <div className="flex min-w-0 items-center gap-4">
              <span aria-hidden="true" className="hidden h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[19px] bg-white/10 text-[20px] font-semibold ring-1 ring-inset ring-white/15 sm:flex">{vendor.name?.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
              <div className="min-w-0">
                <h2 className="text-balance break-words text-[24px] font-semibold leading-tight tracking-tight">{vendor.name}</h2>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-white/75">
                  {vendor.phone && <button type="button" onClick={copyPhone} title="Copy the number" className="inline-flex items-center gap-1.5 rounded tabular-nums outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300"><Phone size={13} aria-hidden="true" /> {vendor.phone}</button>}
                  {vendor.email && <span className="inline-flex min-w-0 items-center gap-1.5"><Mail size={13} className="shrink-0" aria-hidden="true" /> <span className="truncate">{vendor.email}</span></span>}
                  {vendor.address && <span className="inline-flex items-center gap-1.5"><MapPin size={13} className="shrink-0" aria-hidden="true" /> {vendor.address}</span>}
                  {!vendor.phone && !vendor.address && !vendor.email && <button type="button" onClick={onEdit} className="rounded underline decoration-white/40 underline-offset-[3px] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300">Add a phone number</button>}
                </div>
              </div>
            </div>
            <div className="shrink-0 md:text-right">
              <p className="text-[13px] text-white/75">{figure < -0.5 ? 'You have paid ahead' : 'You owe them'}</p>
              <p className={cn('mt-1 font-semibold leading-none tracking-[-0.04em] tabular-nums', amount.length > 9 ? 'text-[36px]' : 'text-[44px]', figure < -0.5 && 'text-emerald-200')}><span className="mr-1.5 text-[0.4em] font-normal tracking-normal text-white/65">Rs</span>{amount}</p>
              {onCustom > 0.5 && <p className="mt-2 text-[13px] tabular-nums text-white/75">{rs2(Math.round(onCustom))} of it on custom bills</p>}
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => setPaying(true)} className="col-span-2 inline-flex h-12 items-center justify-center gap-2 rounded-[15px] bg-white px-6 text-[14.5px] font-semibold text-[#0c1730] outline-none transition-colors hover:bg-sky-50 focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16284f]"><ArrowUpRight size={18} aria-hidden="true" /> Pay vendor</button>
            <button type="button" onClick={() => statement('pdf')} disabled={!!stmtBusy} className={cn(ghost, 'h-12 rounded-[15px] bg-white/10 px-4 hover:bg-white/[0.17]', !vendor.phone && 'col-span-2')}><FileDown size={17} aria-hidden="true" /> {stmtBusy === 'pdf' ? 'Making it…' : 'Statement'}</button>
            {vendor.phone && <button type="button" onClick={() => statement('wa')} disabled={!!stmtBusy} className={cn(ghost, 'h-12 rounded-[15px] bg-white/10 px-4 hover:bg-white/[0.17]')}><MessageCircle size={17} aria-hidden="true" /> {stmtBusy === 'wa' ? 'Making it…' : 'WhatsApp it'}</button>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 bg-black/20 px-4 py-4 sm:px-7 md:grid-cols-5">
          {[['Bought so far', rs2(Math.round(t.purchased))], ['Paid', rs2(Math.round(t.paid))], ['Sent back', rs2(Math.round(t.returned))], ['Bills to pay', (t.openBills + account.customBills.filter((k) => k.remaining > 0.5).length).toLocaleString('en-PK')], ['Last purchase', lastBill ? day(lastBill.date_created) : 'None yet']].map(([l, v], i) => <div key={l} className={cn(i === 4 && 'hidden md:block')}><dt className="text-[12.5px] text-white/65">{l}</dt><dd className="mt-0.5 text-[15.5px] font-semibold tracking-tight tabular-nums">{v}</dd></div>)}
        </dl>
      </section>

      <section className={card} aria-label="Account">
        <div className="flex flex-col gap-2.5 px-3 py-3 sm:px-4 xl:flex-row xl:items-center xl:justify-between">
          <Segments label="Show" options={TABS} value={tab} onChange={pickTab} className="self-start" />
          {tab !== 'custom' && tab !== 'products' && <div className="flex flex-wrap items-center gap-2">
            <label className="relative"><span className="sr-only">Dates</span><select value={period} onChange={(e) => { setPeriod(e.target.value); setShown(50); }} className="h-9 cursor-pointer appearance-none rounded-full border border-border bg-card pl-4 pr-8 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&>option]:bg-popover">{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><ChevronRight size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-muted-foreground" aria-hidden="true" /></label>
            {period === 'custom' && <><DatePicker value={from} onChange={(e) => setFrom(e.target.value)} placeholder="From" className="h-9 w-[138px] rounded-full bg-card" /><DatePicker value={to} onChange={(e) => setTo(e.target.value)} placeholder="To" className="h-9 w-[138px] rounded-full bg-card" /></>}
          </div>}
        </div>

        {tab === 'history' && (hist.length === 0 && !start ? <div className="border-t border-border/50"><Nothing icon={ReceiptText} title={none || 'Nothing has happened yet'}>{none ? undefined : `Purchases from ${vendor.name} and payments to them show up here.`}</Nothing></div> : <>
          <div className={cn('hidden gap-x-4 border-y border-border/50 bg-muted/40 px-5 py-2 text-[12.5px] text-muted-foreground sm:grid', HIST)} aria-hidden="true"><span>Date</span><span>What</span><span className="text-right">Bought</span><span className="text-right">Paid</span><span className="text-right">You owed then</span></div>
          <ul className="divide-y divide-border/45 border-t border-border/50 sm:border-t-0">
            {hist.slice(0, shown).map((r) => {
              const what = { Purchase: ['Purchase', r.ref], Payment: ['Payment', r.ref && `on ${r.ref}`], Return: ['Sent back', r.ref && `from ${billNo(String(r.ref).replace('PO #', ''))}`], 'Custom bill': ['Custom bill', null], 'Bill payment': ['Payment', 'on a custom bill'] }[r.type] || [r.type, r.ref];
              return (
                <li key={r.key}><button type="button" onClick={() => openLedger(r)} className={cn('grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5', HIST)}>
                  <span className="hidden text-[13px] tabular-nums text-muted-foreground sm:block">{day(r.date)}</span>
                  <span className="min-w-0"><span className="block truncate text-[14px]"><span className="font-semibold">{what[0]}</span>{what[1] && <span className="ml-1.5 text-muted-foreground">{what[1]}</span>}</span><span className="block truncate text-[12.5px] text-muted-foreground"><span className="tabular-nums sm:hidden">{day(r.date)}{r.detail && r.detail !== 'Smart Pay' ? ', ' : ''}</span>{r.detail !== 'Smart Pay' && r.detail}</span></span>
                  <span className="hidden text-right text-[14px] tabular-nums sm:block">{r.debit > 0 && rs2(r.debit)}</span>
                  <span className="hidden text-right text-[14px] tabular-nums text-emerald-700 dark:text-emerald-400 sm:block">{r.credit > 0 && rs2(r.credit)}</span>
                  <span className="text-right"><span className={cn('block text-[14.5px] font-semibold tabular-nums sm:hidden', r.credit > 0 && 'text-emerald-700 dark:text-emerald-400')}>{r.credit > 0 ? '−' : '+'}{rs2(r.credit || r.debit)}</span><span className="text-[12px] text-muted-foreground sm:text-[14px] sm:text-foreground">{r.balance > 0.5 && <span className="sm:hidden">owed </span>}<Owe value={r.balance} className="sm:font-semibold" /></span></span>
                </button></li>
              );
            })}
            {start && <li className="flex items-center justify-between gap-4 px-4 py-3 text-[13.5px] sm:px-5"><span className="text-muted-foreground">Before {day(start)}</span><Owe value={history.opening} className="font-semibold" /></li>}
          </ul>{showMore(hist.length)}
        </>)}

        {tab === 'bills' && <>
          <div className="px-3 pb-3 sm:px-4"><Chips label="Purchases" value={status} onChange={(k) => { setStatus(k); setShown(50); }} options={[['all', 'All'], ['owed', 'Still owed'], ['paid', 'Paid'], ['off', 'Cancelled or sent back']].map(([k, l]) => [k, l, bills.filter(BILLS[k]).length])} /></div>
          {billRows.length === 0 ? <div className="border-t border-border/50"><Nothing icon={ClipboardList} title={none || (status === 'all' ? 'No purchases yet' : 'None of these')}>{status === 'all' && !dated ? 'Add one on the Purchases page when stock arrives.' : undefined}</Nothing></div> : (
            <ul className="divide-y divide-border/45 border-t border-border/50">{billRows.slice(0, shown).map((b) => (
              <li key={b.id}><button type="button" onClick={() => setEntry({ kind: 'purchase', id: b.id })} className={rowBtn}>
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold tabular-nums">{b.no}</span><span className="block truncate text-[12.5px] text-muted-foreground">{day(b.date_created)}{b.lines.length > 0 && `, ${b.lines.slice(0, 3).map((l) => l.name).join(', ')}${b.lines.length > 3 ? ` and ${b.lines.length - 3} more` : ''}`}</span></span>
                <State state={b.state} className="hidden w-[96px] shrink-0 sm:inline-flex" />
                <span className="w-[118px] shrink-0 text-right"><span className={cn('block text-[14.5px] font-semibold tabular-nums', b.cancelled && 'font-normal text-muted-foreground line-through')}>{rs2(b.total)}</span>{b.remaining > 0.5 ? <span className="block text-[12px] tabular-nums text-amber-800 dark:text-amber-400">{rs2(b.remaining)} left</span> : <State state={b.state} className="text-[12px] sm:hidden" />}</span>
                <ChevronRight size={16} className="hidden shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
              </button></li>))}</ul>
          )}{showMore(billRows.length)}
        </>}

        {tab === 'payments' && (paidRows.length === 0 ? <div className="border-t border-border/50"><Nothing icon={Wallet} title={none || 'No payments yet'}>{none ? undefined : `Money you pay ${vendor.name} is listed here.`}</Nothing></div> : <>
          <ul className="divide-y divide-border/45 border-t border-border/50">{paidRows.slice(0, shown).map(({ p, parts, total }) => {
            const acc = accounts.find((a) => String(a.id) === String(p.account_id));
            return (
              <li key={p.id}><button type="button" onClick={() => setEntry({ kind: 'payment', id: p.id })} className={rowBtn}>
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{parts.length > 1 ? `Spread over ${parts.length} bills` : isLinked(p) ? `On ${billNo(p.purchase_id)}` : 'On the oldest bills'}</span><span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">{[dayTime(p.date_created || p.date_added), acc?.name, p.cheque_id && 'Cheque', p.notes !== 'Smart Pay' && p.notes].filter(Boolean).join(', ')}</span></span>
                <span className="shrink-0 text-[14.5px] font-semibold tabular-nums">{rs2(total)}</span><ChevronRight size={16} className="hidden shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
              </button></li>);
          })}</ul>{showMore(paidRows.length)}
        </>)}

        {tab === 'custom' && (account.customBills.length === 0 ? <div className="border-t border-border/50"><Nothing icon={NotebookPen} title="No custom bills" action={<button type="button" onClick={() => setAdding(true)} className={outline}><Plus size={16} /> New custom bill</button>}>Use one when you owe {vendor.name} for something that wasn’t a purchase, like an old balance.</Nothing></div> : <>
          <ul className="divide-y divide-border/45 border-t border-border/50">{account.customBills.map((k) => <CustomBillRow key={k.id} bill={k} onOpen={() => setEntry({ kind: 'custom', id: k.id })} />)}</ul>
          <div className="flex justify-center border-t border-border/50 p-4"><button type="button" onClick={() => setAdding(true)} className={cn(outline, 'h-10 rounded-full px-5')}><Plus size={16} /> New custom bill</button></div>
        </>)}

        {tab === 'products' && (supplied.length === 0 ? <div className="border-t border-border/50"><Nothing icon={Package} title="No products yet">What you buy from {vendor.name} is listed here, with what is left on your shelf.</Nothing></div> : <>
          <ul className="divide-y divide-border/45 border-t border-border/50">{supplied.slice(0, shown).map(({ p, bought }) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3 sm:px-5"><ProductTile p={p} /><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{p.name}</span><span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">{bought > 0 ? `${amountText(p, bought)} bought so far` : 'Usual supplier'}</span></span>
              <Stock p={p} threshold={threshold} /><span className="hidden w-[110px] shrink-0 text-right text-[13.5px] tabular-nums sm:block">{pnum(p.purchase_price) > 0 && <>{rs2(p.purchase_price)}<span className="block text-[12px] text-muted-foreground">cost{perUnit(p) && ` ${perUnit(p)}`}</span></>}</span></li>))}</ul>{showMore(supplied.length)}
        </>)}
      </section>

      {purchaseWindow()}{paymentWindow()}{returnWindow()}
      <CustomBillWindow bill={customOpen} vendor={vendor} open={!!customOpen} onClose={() => setEntry(null)} />
      <NewCustomBill open={adding} vendor={vendor} vendors={data.vendors} onClose={() => setAdding(false)} onCreated={(b) => { pickTab('custom'); setEntry({ kind: 'custom', id: b?.id }); }} />
      <PayVendor account={account} vendor={vendor} open={paying} onClose={() => setPaying(false)} />
      <PayDialog open={!!payBill} onClose={() => setPayBill(null)} title="Pay this bill" name={`${payBill?.no}, ${vendor.name}`} due={payBill?.remaining || 0} hint="Left to pay" capped onSave={(v) => savePayBill(payBill, v)} />
      <EditPayment payment={editPay} total={editPay ? sum(groupOf(editPay)) : 0} lock={editLock(editPay)} onClose={() => setEditPay(null)} onSave={(v) => savePayment(editPay, v)} />
      <Ask confirm={confirm} busy={working} onClose={() => setConfirm(null)} onYes={run} />
    </div>
  );
}
