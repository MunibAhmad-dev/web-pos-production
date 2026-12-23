// The desktop's account handlers (src/main/main.ts: accounts, account_txns, find-txn-source), answered from this
// app's synced records. Counter PCs take new and deleted cash-book entries, so those are the only changes made to them.
import { localStamp } from '@/lib/customerAccount';
import { whoAmI } from '@/lib/activity';
import { all, at, by, day, daysAgo, db, ev, num, one, r2, raw, sum, write } from './records';
import { accountsNow, cash } from './moves';
import { owesNet } from './customers';
import { employeeActions, expenseTxn, isSalary, settle } from './employees';

const fail = (message) => { throw new Error(message); };
const isTransfer = (t) => String(t.category || '').toLowerCase() === 'transfer';
const positive = (v, message) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) fail(message); return r2(n); };

/** A shop's first account is the desktop's "Cash in Hand", with the desktop's own id so both apps mean the same drawer.
 *  Amounts are left out: a counter PC that already has this drawer keeps its own. */
let seeding = null;
function firstAccount() {
  if (all('account').length) return null;
  seeding ||= write([ev('account', 'create', { id: 1, name: 'Cash in Hand', type: 'cash', is_default: 1, created_at: localStamp() })])
    .catch(() => {}).finally(() => { seeding = null; });
  return seeding;
}

/** The balance of its account right after each entry, whatever dates the list is showing. */
function balancesAfter(accountId) {
  const run = new Map(all('account').map((a) => [String(a.id), num(a.opening_balance)])); const after = new Map();
  const rows = accountId ? by('account_txn', 'account_id', accountId) : all('account_txn');
  for (const t of rows.slice().sort((a, b) => at(a.date_created) - at(b.date_created) || num(a.id) - num(b.id))) {
    const k = String(t.account_id); if (!run.has(k)) continue;
    run.set(k, run.get(k) + (t.type === 'in' ? num(t.amount) : -num(t.amount))); after.set(String(t.id), r2(run.get(k)));
  }
  return after;
}

export const accountActions = {
  getAccounts: async () => {
    await firstAccount();
    // Money moved between the shop's own accounts is neither income nor spending, so it stays out of in and out.
    const since = daysAgo(30); const days = new Map(); const known = new Set(all('account').map((a) => String(a.id)));
    for (const t of all('account_txn')) {
      if (isTransfer(t) || !known.has(String(t.account_id))) continue;
      const d = day(t.date_created); if (d < since) continue;
      const row = days.get(d) || { day: d, total_in: 0, total_out: 0 };
      if (t.type === 'in') row.total_in += num(t.amount); else row.total_out += num(t.amount);
      days.set(d, row);
    }
    return { data: { accounts: accountsNow(), chartData: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) } };
  },

  addAccount: async (d = {}) => {
    const name = String(d.name || '').trim(); if (!name) fail('Account name is required');
    const opening = Number(d.opening_balance ?? 0);
    if (Number.isNaN(opening)) fail('Opening balance must be a valid number');
    if (opening < 0) fail('Opening balance cannot be negative');
    const account = { id: db().nextId(), name, type: d.type || 'cash', opening_balance: opening, current_balance: opening, bank_name: d.bank_name || '', account_number: d.account_number || '', notes: d.notes || '', is_default: 0, created_at: localStamp() };
    await write([ev('account', 'create', account)]);
    return { data: account };
  },
  updateAccount: async (accountId, d = {}) => {
    const was = raw('account', accountId); if (!was) fail('Account not found');
    const next = { ...was, name: String(d.name || '').trim() || was.name };
    for (const k of ['bank_name', 'account_number', 'notes']) if (d[k] != null) next[k] = d[k];
    await write([ev('account', 'update', next)]);
    return { data: next };
  },
  /** The account and every entry in it. Expenses paid from it stay, without an account. */
  deleteAccount: async (accountId) => {
    const a = one('account', accountId); if (!a) fail('Account not found');
    if (num(a.is_default) === 1) fail('Cannot delete the default Cash in Hand account');
    // The cloud takes 100 changes at a time. The account itself goes last, so a dropped connection can simply be tried again.
    const events = [
      ...by('account_txn', 'account_id', a.id).map((t) => ev('account_txn', 'delete', { id: t.id })),
      ...by('expense', 'account_id', a.id).map((e) => ev('expense', 'update', { ...raw('expense', e.id), account_id: null })),
      ev('account', 'delete', { id: a.id }),
    ];
    for (let i = 0; i < events.length; i += 100) await write(events.slice(i, i + 100));
  },

  getAccountTxns: (o = {}) => {
    const accounts = new Map(all('account').map((a) => [String(a.id), a]));
    const rows = (o.account_id ? by('account_txn', 'account_id', o.account_id) : all('account_txn')).filter((t) => {
      if (!accounts.has(String(t.account_id))) return false;
      if (!o.date_from && !o.date_to) return true;
      const d = day(t.date_created); return (!o.date_from || d >= o.date_from) && (!o.date_to || d <= o.date_to);
    }).sort((a, b) => at(b.date_created) - at(a.date_created) || num(b.id) - num(a.id));
    const after = balancesAfter(o.account_id); const offset = o.offset ?? 0;
    return {
      total: rows.length,
      data: rows.slice(offset, offset + (o.limit ?? 150)).map((t) => { const a = accounts.get(String(t.account_id)); return { ...t, account_name: a.name, account_type: a.type, balance_after: after.get(String(t.id)) ?? 0 }; }),
    };
  },

  addAccountTxn: async (d = {}) => {
    if (!d.account_id) fail('Account is required');
    const amount = positive(d.amount, 'Amount must be a positive number');
    if (d.type !== 'in' && d.type !== 'out') fail('Type must be "in" or "out"');
    if (!one('account', d.account_id)) fail('Account not found');
    await write([cash(d.account_id, d.type, amount, d.category || 'manual', d.note || '', d.date_created || localStamp())]);
  },
  transferBetweenAccounts: async (d = {}) => {
    const amount = positive(d.amount, 'Amount must be positive');
    if (String(d.from_account_id) === String(d.to_account_id)) fail('Cannot transfer to the same account');
    if (!one('account', d.from_account_id) || !one('account', d.to_account_id)) fail('Account not found');
    const now = localStamp(); const note = d.note || 'Internal Transfer';
    await write([cash(d.from_account_id, 'out', amount, 'transfer', note, now), cash(d.to_account_id, 'in', amount, 'transfer', note, now)]);
  },
  adjustAccountBalance: async (d = {}) => {
    const a = accountsNow().find((x) => String(x.id) === String(d.account_id)); if (!a) fail('Account not found');
    const target = Number(d.new_balance); if (Number.isNaN(target)) fail('Invalid balance amount');
    const diff = target - a.current_balance; if (Math.abs(diff) < 0.01) return;
    const pkr = (v) => `PKR ${Math.round(v).toLocaleString()}`;
    await write([cash(a.id, diff > 0 ? 'in' : 'out', Math.abs(diff), 'adjustment', d.note || `Balance adjusted from ${pkr(a.current_balance)} to ${pkr(target)}`)]);
  },
  /** Deleting one side of a transfer deletes the other, so both accounts stay right. */
  deleteAccountTxn: async (txnId) => {
    const t = one('account_txn', txnId); if (!t) fail('Transaction not found');
    const leg = isTransfer(t) && all('account_txn')
      .filter((x) => isTransfer(x) && x.type !== t.type && num(x.amount) === num(t.amount) && (x.note || '') === (t.note || '') && String(x.date_created) === String(t.date_created) && String(x.account_id) !== String(t.account_id))
      .sort((a, b) => Math.abs(num(a.id) - num(t.id)) - Math.abs(num(b.id) - num(t.id)))[0];
    await write([ev('account_txn', 'delete', { id: t.id }), ...(leg ? [ev('account_txn', 'delete', { id: leg.id })] : [])]);
  },

  /** What an entry was recorded for, so removing it can undo that record too. */
  findTxnSource: (txnId) => {
    const t = one('account_txn', txnId); if (!t) fail('Transaction not found');
    const note = String(t.note || ''); const mark = (k) => new RegExp(`\\[${k}:([^\\]]+)\\]`).exec(note)?.[1];
    const total = (rows) => r2(sum(rows, (r) => r.amount));
    const adv = mark('EADV') && one('employee_advance', mark('EADV'));
    if (adv) return { data: { kind: 'employee_udhar', advanceId: adv.id, employeeId: adv.employee_id, party: one('employee', adv.employee_id)?.name || 'Employee', amount: num(adv.amount), udharType: adv.type } };
    const group = mark('SPG');
    if (t.type === 'in') {
      let rows = group ? all('customer_payment').filter((p) => p.payment_group === group) : [];
      if (!group && note.startsWith('Customer payment received — ')) {
        rows = all('customer_payment').filter((p) => Math.abs(num(p.amount) - num(t.amount)) < 0.005).sort((a, b) => num(b.id) - num(a.id))
          .filter((p) => `Customer payment received — ${p.notes || (p.sale_id ? `INV #${p.sale_id}` : 'General payment')}` === note).slice(0, 1);
      }
      if (rows.length) {
        const cid = rows[0].customer_id; const net = owesNet(cid); const amount = total(rows);
        return { data: { kind: 'customer_payment', paymentId: rows[0].id, customerId: cid, party: one('customer', cid)?.name || 'Customer', amount, before: Math.max(0, net), after: Math.max(0, net + amount), parts: rows.length, invoices: rows.map((r) => r.sale_id).filter(Boolean) } };
      }
      const sale = /^(?:Sale|DMS Order #.* sale) payment received — Sale #(\d+)/.exec(note)?.[1];
      if (sale) return { data: { kind: 'sale', saleId: Number(sale) } };
    } else {
      const own = mark('VPId') && one('vendor_payment', mark('VPId'));
      const rows = own ? [own] : group ? all('vendor_payment').filter((p) => p.payment_group === group) : [];
      if (rows.length) return { data: { kind: 'vendor_payment', paymentId: rows[0].id, vendorId: rows[0].vendor_id, party: one('vendor', rows[0].vendor_id)?.name || 'Vendor', amount: total(rows), parts: rows.length } };
      const e = mark('EID') && one('expense', mark('EID'));
      if (e) return { data: { kind: 'expense', expenseId: e.id, title: e.title || 'Expense', amount: num(e.amount) || num(t.amount), paid: num(t.amount), udhar: total(all('employee_advance').filter((a) => String(a.salary_expense_id ?? '') === String(e.id))) } };
    }
    return { data: { kind: null } };
  },

  /** The [EID:id] mark in the cash entry is how the counter app finds it again when the expense is deleted. */
  addExpense: async (d = {}) => {
    const title = String(d.title || '').trim(); if (!title) fail('Expense title is required');
    if (title.length > 120) fail('Title must be 120 characters or less');
    const amount = Number(d.amount);
    if (Number.isNaN(amount) || amount < 0) fail('Amount must be a valid non-negative number');
    if (amount > 99_999_999) fail('Amount is too large');
    const account = d.account_id ? one('account', d.account_id) : null; const now = localStamp(); const expenseId = db().nextId();
    await write([
      ev('expense', 'create', { id: expenseId, title, category: d.category || '', amount: r2(amount), date_added: now, notes: d.notes || '', employee_id: d.employee_id || null, created_by: whoAmI().name, account_id: account?.id ?? null }),
      ...(account ? [cash(account.id, 'out', amount, 'expense', `Expense: ${title} [EID:${expenseId}]`, now)] : []),
    ]);
  },

  /** Deletes the expense and the cash entry it made. A salary also gives back any udhar it cut. */
  deleteExpense: async (expenseId) => {
    const e = one('expense', expenseId); if (!e) fail('Expense not found');
    if (isSalary(e) && e.employee_id) { await employeeActions.deleteSalaryPayment(e.id); return; }
    const t = expenseTxn(e);
    await write([...(t ? [ev('account_txn', 'delete', { id: t.id })] : []), ev('expense', 'delete', { id: e.id })]);
    if (e.employee_id) await settle(e.employee_id);
  },
};
