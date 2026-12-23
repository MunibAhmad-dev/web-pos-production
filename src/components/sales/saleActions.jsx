/* eslint-disable react-refresh/only-export-components */
/**
 * Shared sale logic for the Invoices and Transactions screens — one place for the desktop's
 * rules on what a sale still owes, and for return / edit / cancel events.
 */
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { isCancelled, saleStatus, buildCancelSaleEvents, buildSaleRefundTxn } from '@/lib/ledger';
import { buildCustomerAccount, invoiceRemaining, parseDate, localStamp } from '@/lib/customerAccount';
import { ready, useDesktopApi } from '@/desktop/records';
import { cancelledMoney, editedMoney } from '@/desktop/customers';
import { readyFor, shelf } from '@/desktop/pharmacy';
import { formatInvoiceId } from '../../utils/receipt';
import { pluralWord } from './pos/lines';

export const num = (v) => Number(v) || 0;
export const r2 = (v) => Math.round(v * 100) / 100;
export const rs = (n) => 'Rs ' + Math.round(num(n)).toLocaleString('en-PK');
export const qtyFmt = (n) => num(n).toLocaleString('en-PK', { maximumFractionDigits: 3 });
export const ts = (raw) => parseDate(raw)?.getTime() || 0;
export const fmtDay = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
export const fmtTime = (raw) => { const d = parseDate(raw); return d && !isNaN(d) ? d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }) : ''; };

/** Line display: weighed items in kg (price per kg), wholesale in boxes. */
export function lineView(it, product) {
  const q = num(it.quantity); const price = num(it.price);
  if (String(product?.unit_type || it.unit_type || '').toLowerCase() === 'gram') {
    return { qty: `${qtyFmt(q / 1000)} kg`, rate: `${rs(price * 1000)}/kg`, amount: q * price };
  }
  // 'box' only for real wholesale lines — desktop lines carry box_name='box' even for single pieces.
  const wholesale = num(it.carton_qty) > 0 || num(it.box_qty) > 0 || num(it.cartons) > 0 || num(it.boxes) > 0;
  const unit = wholesale ? pluralWord(it.box_name || 'box', q) : (product?.unit && product.unit !== 'pcs' ? product.unit : '');
  return { qty: `${qtyFmt(q)}${unit ? ` ${unit}` : ''}`, rate: rs(price), amount: q * price };
}

/** Bill lines for the printed receipt: loose goods in kilos at the price per kilo, not "1500 @ Rs 11". */
export const receiptLines = (lines) => lines.map((i) => {
  const kg = String(i.view?.rate || '').endsWith('/kg');
  return { name: kg ? `${i.product_name} (kg)` : i.product_name, qty: kg ? num(i.quantity) / 1000 : num(i.quantity), price: kg ? num(i.price) * 1000 : num(i.price), lineTotal: i.view?.amount };
});

/** Sale rows with the desktop get-invoices / get-sales rules for paid, returned and remaining. */
export function useSaleRows() {
  const { list } = useDataStore();
  const sales = list('sale'); const saleItems = list('sale_item'); const payments = list('customer_payment');
  const returns = list('sale_return'); const returnItems = list('sale_return_item');
  const customers = list('customer'); const products = list('product'); const accountTxns = list('account_txn');
  const khatas = list('customer_khata'); const khataPayments = list('customer_khata_payment');

  return useMemo(() => {
    // What each customer bill still owes, worked out from the money (desktop computeCustomerInvoiceRemaining)
    const owed = invoiceRemaining({ sales, payments, returns, accountTxns, khatas, khataPayments });
    const cust = new Map(customers.map((c) => [String(c.id), c]));
    const prod = new Map(products.map((p) => [String(p.id), p]));
    const items = new Map();
    for (const it of saleItems) { const k = String(it.sale_id); if (!items.has(k)) items.set(k, []); items.get(k).push(it); }
    const sum = (arr, key, f = 'amount') => { const m = new Map(); for (const x of arr) { if (x[key] == null) continue; const k = String(x[key]); m.set(k, (m.get(k) || 0) + num(x[f])); } return m; };
    const paid = sum(payments, 'sale_id'); const ret = sum(returns, 'sale_id', 'total_returned');
    const refund = sum(returns, 'sale_id', 'cash_refunded'); const retQty = sum(returnItems, 'sale_item_id', 'quantity');

    return sales.map((s) => {
      const k = String(s.id); const customer = s.customer_id != null ? cust.get(String(s.customer_id)) || null : null;
      const st = saleStatus(s); const cancelled = isCancelled(s);
      const total = num(s.total); const p = paid.get(k) || 0; const returned = ret.get(k) || 0; const writeOff = num(s.write_off_amount);
      // Never trust the saved "paid" status: it stays after the payment is deleted or edited, or the bill grows.
      const o = s.customer_id != null ? owed.get(k) : null;
      const remaining = (cancelled || !s.customer_id || st === 'returned') ? 0
        : o ? o.remaining : Math.max(0, total - p - returned - writeOff);
      const lump = o?.credit || 0;
      const fullyReturned = st === 'returned' || (returned > 0 && returned >= total - 0.5);
      const state = cancelled ? 'cancelled' : fullyReturned ? 'returned' : remaining <= 0.5 ? 'paid' : (p > 0 || returned > 0 || lump > 0.01) ? 'partial' : 'unpaid';
      const lines = (items.get(k) || []).map((it) => {
        const product = prod.get(String(it.product_id)); const returnedQty = retQty.get(String(it.id)) || 0;
        return { ...it, returnedQty, view: { ...lineView(it, product), returned: returnedQty > 0 ? lineView({ ...it, quantity: returnedQty }, product).qty : '' } };
      });
      const no = formatInvoiceId(s.id, s.date_created);
      return {
        kind: 'sale', key: `s${k}`, id: s.id, raw: s, no, date: s.date_created,
        party: customer?.name || 'Walk-in customer', phone: customer?.phone || '', customer,
        total, subtotal: num(s.subtotal ?? s.total), discount: num(s.discount),
        paid: !s.customer_id && !cancelled ? total : o ? r2(o.linked + lump) : p, returned, refunded: refund.get(k) || 0, writeOff,
        remaining: r2(remaining), state, edited: !!s.edited_at,
        method: s.payment_method || '', lines,
        itemsSummary: lines.map((l) => `${l.product_name} ×${qtyFmt(l.quantity)}`).join(', '),
        search: `${no} ${s.id} ${customer?.name || 'walk-in'} ${customer?.phone || ''} ${s.payment_method || ''} ${lines.map((l) => l.product_name).join(' ')}`.toLowerCase(),
      };
    }).sort((a, b) => ts(b.date) - ts(a.date) || num(b.id) - num(a.id));
  }, [sales, saleItems, payments, returns, returnItems, customers, products, accountTxns, khatas, khataPayments]);
}

/** Edit items and cancel — stock follows the change; the customer's balance moves with the total. */
export function useSaleActions() {
  const { list, get, pushBatch } = useDataStore();
  const { showToast } = useToast();
  useDesktopApi();

  const cancelSale = async (row) => {
    await ready();
    const events = buildCancelSaleEvents({
      sale: get('sale', row.id) || row.raw, items: row.lines, customer: row.customer, products: list('product'),
      payments: list('customer_payment'), returns: list('sale_return'), returnItems: list('sale_return_item'), now: localStamp(),
    });
    if (!events) { showToast('This invoice is already cancelled', 'error'); return; }
    // What wasn't returned already goes back on the shelf; medicines go back into the batch they came from
    const stock = shelf(localStamp());
    for (const l of row.lines) stock.back(l.product_id, Math.max(0, num(l.quantity) - num(l.returnedQty)), l.batch_id, l.purchase_price);
    events.splice(0, events.length, ...events.filter((e) => e.entityType !== 'product' && e.entityType !== 'customer_payment'), ...cancelledMoney(row.id), ...stock.events());
    // Desktop recomputeCustomerBalance after cancel: rebuild from the data as it will be, not from
    // the stored (possibly stale) balance, and allow credit (negative).
    if (row.customer) {
      const gone = new Set(events.filter((e) => e.entityType === 'customer_payment' && e.operation === 'delete').map((e) => String(e.payload.id)));
      const acct = buildCustomerAccount({
        customer: row.customer,
        sales: list('sale').map((s) => (String(s.id) === String(row.id) ? { ...s, status: 'Cancelled' } : s)),
        payments: list('customer_payment').filter((p) => !gone.has(String(p.id))).map((p) => (String(p.sale_id) === String(row.id) ? { ...p, sale_id: null } : p)),
        returns: list('sale_return'), accountTxns: list('account_txn'),
      });
      const ev = events.find((e) => e.entityType === 'customer' && String(e.payload.id) === String(row.customer.id));
      if (ev) ev.payload = { ...ev.payload, outstanding_balance: r2(acct.totals.invoiceBalance) };
      else events.push({ entityType: 'customer', operation: 'update', payload: { ...row.customer, outstanding_balance: r2(acct.totals.invoiceBalance), updated_at: localStamp() } });
    }
    await pushBatch(events);
    showToast(`${row.no} cancelled · stock restored`);
  };

  const saveEdit = async (row, { lines, subtotal, discount, total }) => {
    await readyFor([...row.lines, ...lines].map((l) => l.product_id));
    const now = localStamp(); const stock = shelf(now);
    const sale = get('sale', row.id) || row.raw;
    const events = [{ entityType: 'sale', operation: 'update', payload: { ...sale, subtotal, discount, total, edited_at: now } }];
    const byId = new Map(row.lines.map((i) => [String(i.id), i]));
    const kept = new Set(lines.filter((l) => l.saleItemId != null).map((l) => String(l.saleItemId)));
    for (const o of row.lines) {
      if (kept.has(String(o.id))) continue;
      events.push({ entityType: 'sale_item', operation: 'delete', payload: { id: o.id } });
      stock.back(o.product_id, num(o.quantity), o.batch_id, o.purchase_price);
    }
    // First everything that comes back, then what is taken, so one batch can cover both
    const more = [];
    const plan = lines.map((l) => {
      const o = l.saleItemId != null ? byId.get(String(l.saleItemId)) : null; const change = num(l.qty) - num(o?.quantity);
      if (l.product_id == null || !change) return { l, extra: null };
      if (change < 0) { stock.back(l.product_id, -change, o.batch_id, o.purchase_price); return { l, extra: null }; }
      more.push({ product_id: l.product_id, qty: change, batch_id: o?.batch_id ?? null, cost: l.purchase_price });
      return { l, extra: more.length - 1 };
    });
    const taken = stock.take(more);
    for (const { l, extra } of plan) {
      const o = l.saleItemId != null ? byId.get(String(l.saleItemId)) : null;
      // eslint-disable-next-line no-unused-vars
      const { view, returnedQty, ...base } = o || {};
      // Goods added to a medicine line may come out of another batch, which gets a line of its own
      const parts = extra == null ? [] : taken[extra].filter((p) => !(o && String(p.batch_id ?? '') === String(o.batch_id ?? '')));
      const first = o ? null : parts.shift() || null;
      const own = o ? num(l.qty) - parts.reduce((s, p) => s + p.qty, 0) : first ? first.qty : num(l.qty);
      const boxes = (q) => (l.wholesale ? (parts.length ? { ...l.wholesale, cartons: Math.floor(q / l.wholesale.carton_qty), boxes: q % l.wholesale.carton_qty } : l.wholesale) : {});
      const batch = (p) => (p?.batch_id != null ? { batch_id: p.batch_id, batch_no: p.batch_no } : {});
      events.push({ entityType: 'sale_item', operation: o ? 'update' : 'create', payload: {
        ...base, id: l.saleItemId ?? undefined, sale_id: row.id, product_id: l.product_id, product_name: l.name, quantity: own, price: l.price,
        purchase_price: first ? first.cost : l.purchase_price, is_custom: l.isCustom ? 1 : 0, created_at: o?.created_at || now, date_created: o?.date_created || now,
        ...boxes(own), ...batch(first), // carton and box counts follow the new quantity
      } });
      for (const p of parts) {
        events.push({ entityType: 'sale_item', operation: 'create', payload: {
          sale_id: row.id, product_id: l.product_id, product_name: l.name, quantity: p.qty, price: l.price, purchase_price: p.cost, is_custom: 0, created_at: now, date_created: o?.date_created || now, ...boxes(p.qty), ...batch(p),
        } });
      }
    }
    events.push(...editedMoney(sale, total), ...stock.events());
    if (row.customer && Math.abs(total - row.total) > 0.005) {
      const acct = buildCustomerAccount({ customer: row.customer, sales: list('sale'), payments: list('customer_payment'), returns: list('sale_return'), accountTxns: list('account_txn') });
      events.push({ entityType: 'customer', operation: 'update', payload: { ...row.customer, outstanding_balance: r2(acct.totals.invoiceBalance + (total - row.total)), updated_at: now } });
    }
    await pushBatch(events);
    showToast(`${row.no} updated`);
  };

  return { cancelSale, saveEdit };
}

export function CancelSaleDialog({ row, onClose, onConfirm }) {
  return (
    <Dialog open={!!row} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="gap-0 rounded-[26px] p-6 sm:max-w-[400px]">
        <DialogTitle className="pr-8 text-[18px] font-semibold tracking-tight">Cancel {row?.no}?</DialogTitle>
        <DialogDescription className="mt-2 text-[13.5px] leading-relaxed">The stock goes back, payments on this bill are reversed, and it stops counting in your sales. You can’t undo this.</DialogDescription>
        {row && <p className="mt-4 flex justify-between gap-4 rounded-[14px] bg-muted/60 px-4 py-3 text-[13.5px]"><span className="truncate font-medium">{row.party}</span><span className="shrink-0 font-semibold tabular-nums">{rs(row.total)}</span></p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-[14px] border border-border text-[14px] font-medium hover:bg-muted">Keep bill</button>
          <button type="button" onClick={onConfirm} className="h-11 flex-1 rounded-[14px] bg-rose-600 text-[14px] font-semibold text-white hover:bg-rose-700">Cancel bill</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Keeps what is being typed ("1.") and never goes above what can come back. */
function ReturnQty({ label, value, max, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <input inputMode="decimal" aria-label={label} placeholder="0" value={draft ?? (value ? String(value) : '')}
      onFocus={(e) => e.target.select()} onBlur={() => setDraft(null)}
      onChange={(e) => { const raw = e.target.value.replace(/[^0-9.]/g, ''); const n = Math.min(max, num(raw)); setDraft(num(raw) > max ? String(max) : raw); onChange(n); }}
      className="h-8 w-12 bg-transparent text-center text-sm font-semibold tabular-nums outline-none" />
  );
}

/** Return items: credit comes off what the customer still owes first, the rest is cash back. */
export function ReturnDialog({ row, onClose }) {
  const { list, pushBatch, nextId } = useDataStore();
  const { showToast } = useToast();
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useDesktopApi();
  useEffect(() => { setQty({}); setReason(''); }, [row]);

  const returnedOf = useMemo(() => {
    if (!row) return () => 0;
    const ids = new Set(list('sale_return').filter((x) => String(x.sale_id) === String(row.id)).map((x) => String(x.id)));
    const prior = list('sale_return_item').filter((ri) => ids.has(String(ri.return_id)));
    return (it) => prior.filter((ri) => (ri.sale_item_id != null ? String(ri.sale_item_id) === String(it.id) : String(ri.product_id) === String(it.product_id)))
      .reduce((a, ri) => a + num(ri.quantity), 0);
  }, [row, list]);

  if (!row) return null;
  const lines = row.lines.map((it) => ({ ...it, left: Math.max(0, num(it.quantity) - returnedOf(it)) }));
  const lineTotal = lines.reduce((s, it) => s + Math.min(num(qty[it.id]), it.left) * num(it.price), 0);
  const refund = r2(Math.max(0, Math.min(lineTotal, row.total - row.returned)));
  const offBalance = row.customer ? r2(Math.min(row.remaining, refund)) : 0;
  const cash = r2(refund - offBalance);
  // Loose goods are saved in grams but given back in kilos
  const weighed = (it) => / kg$/.test(it.view.qty) && it.view.rate.endsWith('/kg');
  const inUnit = (it, q) => (weighed(it) ? q / 1000 : q);
  const step = (it, d) => setQty((q) => ({ ...q, [it.id]: Math.max(0, Math.min(it.left, r2(num(q[it.id]) + d * (weighed(it) ? 250 : 1)))) }));

  const submit = async () => {
    const picked = lines.filter((it) => num(qty[it.id]) > 0);
    if (!picked.length) return showToast('Choose what is coming back', 'error');
    setBusy(true);
    try {
      await readyFor(picked.map((it) => it.product_id));
      const now = localStamp(); const stock = shelf(now);
      const returnId = nextId();
      const refundTxn = buildSaleRefundTxn({ saleId: row.id, amount: cash, accounts: list('account'), accountTxns: list('account_txn'), now });
      const events = [{ entityType: 'sale_return', operation: 'create', payload: {
        id: returnId, sale_id: row.id, customer_id: row.raw.customer_id ?? null, date_created: now, reason: reason.trim(),
        total_returned: refund, cash_refunded: cash, refund_account_id: refundTxn?.accountId ?? null,
      } }];
      if (refundTxn) events.push(refundTxn.event);
      for (const it of picked) {
        const q = Math.min(num(qty[it.id]), it.left);
        events.push({ entityType: 'sale_return_item', operation: 'create', payload: {
          return_id: returnId, sale_item_id: it.id, product_id: it.product_id, product_name: it.product_name, quantity: q, price: it.price, date_created: now,
        } });
        stock.back(it.product_id, q, it.batch_id, it.purchase_price);
      }
      events.push(...stock.events());
      if (row.customer && offBalance > 0.009) {
        const acct = buildCustomerAccount({ customer: row.customer, sales: list('sale'), payments: list('customer_payment'), returns: list('sale_return'), accountTxns: list('account_txn') });
        events.push({ entityType: 'customer', operation: 'update', payload: { ...row.customer, outstanding_balance: r2(acct.totals.invoiceBalance - offBalance), updated_at: now } });
      }
      await pushBatch(events);
      showToast(`Return saved · ${rs(refund)}`);
      onClose();
    } catch (e) { showToast(e?.message || 'Could not save the return', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[520px]">
        <div className="shrink-0 border-b border-border/70 px-5 pb-4 pt-5 sm:px-6">
          <DialogTitle className="text-[18px] font-semibold tracking-tight">Return items</DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">{row.no}, {row.party}</DialogDescription>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-dashed divide-border overflow-y-auto px-5 sm:px-6">
          {lines.map((it) => (
            <li key={it.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">{it.product_name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{it.view.rate}, {it.left > 0 ? `${qtyFmt(inUnit(it, it.left))}${weighed(it) ? ' kg' : ''} can come back` : 'all returned'}</p>
              </div>
              <div className={cn('inline-flex items-center rounded-full border border-border', it.left <= 0 && 'opacity-40 pointer-events-none')}>
                <button type="button" onClick={() => step(it, -1)} className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground" aria-label={`Less ${it.product_name}`}><Minus size={14} /></button>
                <ReturnQty label={`Return quantity for ${it.product_name}`} value={qty[it.id] ? inUnit(it, num(qty[it.id])) : 0} max={inUnit(it, it.left)}
                  onChange={(v) => setQty((q) => ({ ...q, [it.id]: weighed(it) ? Math.round(v * 1000) : v }))} />
                <button type="button" onClick={() => step(it, 1)} className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground" aria-label={`More ${it.product_name}`}><Plus size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
        <div className="grid shrink-0 gap-3 border-t border-border/70 px-5 py-4 sm:px-6">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, if you want to note it: damaged, wrong size" aria-label="Reason"
            className="h-11 rounded-[14px] border border-border bg-background px-3.5 text-[14px] outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15" />
          {refund > 0 && (
            <div className="grid gap-1 rounded-[16px] bg-muted/60 px-4 py-3 text-[13.5px]">
              <div className="flex justify-between font-semibold text-foreground"><span>Return value</span><span className="tabular-nums">{rs(refund)}</span></div>
              {offBalance > 0 && <div className="flex justify-between text-muted-foreground"><span>Comes off their balance</span><span className="tabular-nums">{rs(offBalance)}</span></div>}
              {cash > 0 && <div className="flex justify-between text-muted-foreground"><span>Cash to give back</span><span className="tabular-nums">{rs(cash)}</span></div>}
              {lineTotal > refund + 0.5 && <p className="text-xs text-muted-foreground">Capped at what’s left of the bill after its discount and earlier returns.</p>}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="h-11 rounded-[14px] px-4 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Back</button>
            <button type="button" onClick={submit} disabled={busy || refund <= 0}
              className="h-11 flex-1 rounded-[14px] bg-gradient-to-br from-sky-500 to-blue-600 text-[14.5px] font-semibold text-white transition-[filter] hover:brightness-[1.07] disabled:opacity-50">{busy ? 'Saving…' : refund > 0 ? `Return ${rs(refund)}` : 'Choose what is coming back'}</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
