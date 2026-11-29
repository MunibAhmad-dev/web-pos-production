// Activity log entries for what is done in the web POS — same shape and action names as the desktop
// app's activity_log, so the desktop Activity page (and this app's) show web actions next to counter ones.
import { formatInvoiceId } from '../utils/receipt';
import { localStamp } from './customerAccount';
import { getCurrentStaff } from './staff';

const money = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;
const isCancelledStatus = (s) => String(s || '').toLowerCase() === 'cancelled';

export function whoAmI() {
  const staff = getCurrentStaff();
  if (staff) return { id: staff.id ?? 0, name: staff.full_name || staff.username || 'Staff', role: staff.role || 'staff' };
  try {
    const s = JSON.parse(localStorage.getItem('shop_session') || 'null') || {};
    return { id: 0, name: s.owner_name || s.store_name || 'Owner', role: 'owner' };
  } catch { return { id: 0, name: 'Owner', role: 'owner' }; }
}

/**
 * Activity rows for a batch of changes that just reached the cloud.
 * `lookup(type, id)` returns the record as it was before the change (and customers / vendors by id).
 */
export function activityFor(changes, lookup, nextId) {
  const who = whoAmI();
  const at = localStamp();
  const rows = [];
  const add = (action, entity_type, entity_id, ref, summary, amount = null) => rows.push({
    id: nextId(), at, user_id: who.id, user_name: who.name, role: who.role,
    action, entity_type, entity_id: entity_id != null ? String(entity_id) : null, ref: ref || null,
    summary: `${summary} · web`, amount: amount != null ? Math.round(Number(amount) * 100) / 100 : null,
  });
  const custName = (id) => (id != null ? lookup('customer', id)?.name : null);
  const vendName = (id) => (id != null ? lookup('vendor', id)?.name : null);

  for (const { entityType: t, operation: op, payload: p, before } of changes) {
    if (!p || t === 'activity_log') continue;
    if (t === 'sale' && op === 'create') {
      const ref = formatInvoiceId(p.id, p.date_created);
      const c = custName(p.customer_id);
      add('sale.create', 'sale', p.id, ref, `Sale ${ref} — ${money(p.total)}${c ? ` to ${c}` : ''}`, p.total);
    } else if (t === 'sale' && op === 'update' && isCancelledStatus(p.status) && !isCancelledStatus(before?.status)) {
      const ref = formatInvoiceId(p.id, p.date_created);
      add('sale.cancel', 'sale', p.id, ref, `Cancelled ${ref} — ${money(p.total)}`, p.total);
    } else if (t === 'sale_return' && op === 'create') {
      const sale = lookup('sale', p.sale_id);
      const ref = formatInvoiceId(p.sale_id, sale?.date_created);
      add('sale.return', 'sale', p.sale_id, ref, `Return on ${ref} — ${money(p.total_returned)}`, p.total_returned);
    } else if (t === 'customer_payment' && op === 'create') {
      const c = custName(p.customer_id);
      add('payment.receive', 'customer', p.customer_id, null, `Received ${money(p.amount)}${c ? ` from ${c}` : ''}`, p.amount);
    } else if (t === 'customer_payment' && op === 'delete') {
      add('payment.delete', 'customer', before?.customer_id ?? p.customer_id, null, `Deleted a payment of ${money(before?.amount ?? p.amount)}`, before?.amount ?? p.amount);
    } else if (t === 'vendor_payment' && op === 'create') {
      const v = vendName(p.vendor_id);
      add('vendor_payment.create', 'vendor', p.vendor_id, null, `Paid ${money(p.amount)}${v ? ` to ${v}` : ''}`, p.amount);
    } else if (t === 'purchase' && op === 'create') {
      const v = vendName(p.vendor_id);
      add('purchase.create', 'purchase', p.id, null, `Purchase — ${money(p.total ?? p.grand_total)}${v ? ` from ${v}` : ''}`, p.total ?? p.grand_total);
    } else if (t === 'expense' && op === 'create') {
      add('expense.create', 'expense', p.id, null, `Expense: ${p.title || p.description || p.category || 'expense'} — ${money(p.amount)}`, p.amount);
    } else if (t === 'expense' && op === 'delete') {
      const e = before || p;
      add('expense.delete', 'expense', p.id, null, `Deleted expense: ${e.title || e.description || e.category || 'expense'} — ${money(e.amount)}`, e.amount);
    } else if (t === 'product' && op === 'create') {
      add('product.create', 'product', p.id, null, `Added product ${p.name || ''}`.trim());
    } else if (t === 'product' && op === 'delete') {
      add('product.delete', 'product', p.id, null, `Deleted product ${before?.name || p.name || ''}`.trim());
    }
  }
  return rows;
}
