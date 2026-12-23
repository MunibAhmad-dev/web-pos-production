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
  const add = (action, entity_type, entity_id, ref, summary, amount = null, details = null) => rows.push({
    id: nextId(), at, user_id: who.id, user_name: who.name, role: who.role,
    action, entity_type, entity_id: entity_id != null ? String(entity_id) : null, ref: ref || null,
    summary: `${summary} · web`, amount: amount != null ? Math.round(Number(amount) * 100) / 100 : null,
    ...(details ? { details: JSON.stringify(details) } : {}),
  });
  // Bill edits: line-by-line changes, same shape as the desktop's activity_log.details (kind sale_edit).
  const editDetails = (saleId, before, after) => {
    const sid = String(saleId); const was = []; const now = [];
    for (const c of changes) {
      if (c.entityType !== 'sale_item') continue;
      const owner = String((c.before && c.before.sale_id) ?? (c.payload && c.payload.sale_id) ?? '');
      if (owner !== sid) continue;
      if (c.operation === 'delete') { if (c.before) was.push(c.before); }
      else if (c.operation === 'update') { if (c.before) was.push(c.before); now.push({ ...(c.before || {}), ...c.payload }); }
      else if (c.operation === 'create') now.push(c.payload);
    }
    const key = (l) => `${l.product_id ?? ''}|${String(l.product_name || '').trim().toLowerCase()}|${Number(l.price) || 0}`;
    const m = new Map();
    for (const l of was) { const e = m.get(key(l)) || { name: l.product_name || 'Item', price: Number(l.price) || 0, from: 0, to: 0 }; e.from += Number(l.quantity) || 0; m.set(key(l), e); }
    for (const l of now) { const e = m.get(key(l)) || { name: l.product_name || 'Item', price: Number(l.price) || 0, from: 0, to: 0 }; e.to += Number(l.quantity) || 0; m.set(key(l), e); }
    const list = [...m.values()].filter((e) => Math.abs(e.to - e.from) > 0.0005).map((e) => ({ ...e, amount: Math.round((e.to - e.from) * e.price * 100) / 100 }));
    return { kind: 'sale_edit', total_before: Number(before?.total) || 0, total_after: Number(after?.total) || 0,
      discount_before: Number(before?.discount) || 0, discount_after: Number(after?.discount) || 0, paid: 0, credit_created: 0,
      lines_before: was.length, lines_after: now.length, changes: list };
  };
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
    } else if (t === 'sale' && op === 'update' && before && !isCancelledStatus(p.status) && p.edited_at && p.edited_at !== before.edited_at) {
      const ref = formatInvoiceId(p.id, p.date_created);
      const d = editDetails(p.id, before, p);
      const what = d.changes.slice(0, 3).map((l) => (l.to === 0 ? `${l.name} ×${l.from} removed` : l.from === 0 ? `${l.name} ×${l.to} added` : `${l.name} ${l.from}→${l.to}`)).join(', ');
      add('sale.edit', 'sale', p.id, ref, `Edited bill ${ref} · ${money(before.total)} → ${money(p.total)}${what ? ` · ${what}` : ''}`, p.total, d);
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
    } else if (t === 'expense' && op === 'create' && p.salary_month) {
      // A salary paid from the Employees page writes its own "Paid … salary" entry, as the desktop does.
    } else if (t === 'expense' && op === 'create') {
      add('expense.create', 'expense', p.id, null, `Expense: ${p.title || p.description || p.category || 'expense'} — ${money(p.amount)}`, p.amount);
    } else if (t === 'expense' && op === 'delete' && (before || p).salary_month) {
      // The same for deleting one: it writes "Deleted … salary payment".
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
