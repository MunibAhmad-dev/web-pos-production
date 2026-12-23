// The desktop's employee handlers (src/main/main.ts: employees, udhar, salary, attendance), answered from this
// app's synced records. Same checks, same records and the same cash-book wording, so the counter PC reads them alike.
// Employees, udhar entries and expenses are changed in place on the counter PCs; cash-book entries are not, so a
// change there is a delete and a new entry. Attendance is not synced by the desktop: the web keeps its own.
import { localStamp, parseDate } from '@/lib/customerAccount';
import { whoAmI } from '@/lib/activity';
import { all, at, by, db, ev, num, one, r2, raw, sum, write } from './records';
import { savePicture } from './lib/paper';

const fail = (message) => { throw new Error(message); };
const id = () => db().nextId();
const lower = (v) => String(v ?? '').toLowerCase();
const rsAmt = (n) => `Rs ${Math.round(num(n)).toLocaleString('en-PK')}`;

// ── Months ───────────────────────────────────────────────────────────────────
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function ymLabelEn(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return String(ym || '');
  return `${MONTHS[m - 1].charAt(0).toUpperCase()}${MONTHS[m - 1].slice(1)} ${y}`;
}
/** The month a salary is FOR: its own field, else read from its title ("Salary — Ali (October 2026)"), else the day it was paid. */
function salaryYm(r) {
  if (r?.salary_month && /^\d{4}-\d{2}$/.test(r.salary_month)) return r.salary_month;
  const m = /\(([A-Za-z]+)\s+(\d{4})\)/.exec(String(r?.title || ''));
  if (m) { const i = MONTHS.indexOf(m[1].toLowerCase()); if (i >= 0) return `${m[2]}-${String(i + 1).padStart(2, '0')}`; }
  return String(r?.date_added || '').slice(0, 7);
}
const shownExpense = (e) => {
  const when = parseDate(e.date_added || e.date_created || e.date); const title = e.title || e.description || e.category || 'Expense';
  return { ...e, title, date_added: when ? localStamp(when) : '', notes: e.notes === title ? '' : e.notes };
};
export const isSalary = (e) => lower(e.category) === 'salary';
const salariesOf = (empId) => by('expense', 'employee_id', empId).filter(isSalary);

// ── Udhar ────────────────────────────────────────────────────────────────────
const live = (a) => !a.voided_at;
const isCut = (a) => num(a.salary_deducted) === 1 || num(a.salary_applied) === 1;
const advancesOf = (empId) => by('employee_advance', 'employee_id', empId);
/** Udhar given − cash returned − udhar cut from a salary, over entries that were not deleted. */
const balanceOf = (empId) => r2(advancesOf(empId).filter(live).reduce((s, a) => s + (a.type === 'advance' ? num(a.amount) - (isCut(a) ? num(a.amount) : 0) : a.type === 'repayment' ? -num(a.amount) : 0), 0));
const pendingCutOf = (empId) => r2(sum(advancesOf(empId).filter((a) => live(a) && a.type === 'advance' && num(a.deduct_from_salary) === 1 && !isCut(a)), (a) => a.amount));

/** An activity entry in the desktop's shape, so the employee's History tab and the Activity page show it. */
function act(action, empId, ref, summary, amount = null, details = null) {
  const who = whoAmI();
  return ev('activity_log', 'create', {
    id: id(), at: localStamp(), user_id: who.id, user_name: who.name, role: who.role, action, entity_type: 'employee',
    entity_id: empId != null ? String(empId) : null, ref: ref != null ? String(ref) : null, summary: `${summary} · web`,
    amount: amount != null ? r2(amount) : null, ...(details ? { details: JSON.stringify(details) } : {}),
  });
}
/** Keep the employee's saved udhar balance in step (desktop recomputeEmployeeBalance) once the change is saved. */
export async function settle(empId) {
  const e = raw('employee', empId); if (!e) return;
  const bal = balanceOf(empId);
  if (Math.abs(num(e.outstanding_balance) - bal) > 0.004) await write([ev('employee', 'update', { ...e, outstanding_balance: bal })]);
}
/** The cash-book entries an udhar entry made, by its [EADV:id] mark. */
const advanceTxns = (advId) => all('account_txn').filter((t) => String(t.note || '').endsWith(` [EADV:${advId}]`));
/** The cash-book entry a salary or expense took money from (by its [EID:id] mark, else the older title-and-amount match). */
export function expenseTxn(e) {
  const outs = all('account_txn').filter((t) => t.category === 'expense');
  return outs.find((t) => t.note === `Expense: ${e.title} [EID:${e.id}]`)
    || outs.find((t) => t.type === 'out' && Math.abs(num(t.amount) - num(e.amount)) < 0.005 && t.note === `Expense: ${e.title}`) || null;
}

function checkEmployee(data) {
  const name = String(data.name || '').trim();
  if (!name) fail('Employee name is required');
  if (name.length > 80) fail('Name must be 80 characters or less');
  const salary = Number(data.monthly_salary) || 0;
  if (isNaN(salary) || salary < 0) fail('Salary must be a valid non-negative number');
  const phone = String(data.phone || '').trim();
  if (phone) { const digits = phone.replace(/[\s\-()]/g, ''); if (digits.length < 7 || digits.length > 15 || !/^\d+$/.test(digits)) fail('Invalid phone number format'); }
  return { name, salary, phone };
}
const DATE_SPANS = { today: 0, weekly: 6, monthly: 29 };
const dayOf = (raw0) => { const t = at(raw0); return t ? localStamp(new Date(t)).slice(0, 10) : ''; };

export const employeeActions = {
  getEmployees: () => ({
    data: all('employee').slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
      .map((e) => ({ ...e, outstanding_balance: balanceOf(e.id), pending_cut: pendingCutOf(e.id) })),
  }),

  addEmployee: async (data = {}) => {
    const { name, salary, phone } = checkEmployee(data);
    const emp = { id: id(), name, role: data.role || '', monthly_salary: salary, phone, notes: data.notes || '', is_active: 1, outstanding_balance: 0, created_at: localStamp() };
    await write([ev('employee', 'create', emp), act('employee.create', emp.id, null, `Added employee · ${name}`, salary)]);
    return {};
  },

  updateEmployee: async (empId, data = {}) => {
    const { name, salary, phone } = checkEmployee(data);
    const before = raw('employee', empId); if (!before) fail('Employee not found');
    const active = data.is_active ?? 1;
    const bits = [];
    if (num(before.monthly_salary) !== salary) bits.push(`salary ${rsAmt(before.monthly_salary)} → ${rsAmt(salary)}`);
    if (num(before.is_active ?? 1) !== num(active)) bits.push(num(active) ? 'turned on' : 'turned off');
    await write([
      ev('employee', 'update', { ...before, name, role: data.role || '', monthly_salary: salary, phone, notes: data.notes || '', is_active: active }),
      act('employee.update', before.id, null, `Updated ${name}${bits.length ? ` · ${bits.join(', ')}` : ''}`, salary),
    ]);
    return {};
  },

  /** Anyone with udhar or salary records is turned off instead, so that record is never lost. */
  deleteEmployee: async (empId) => {
    const emp = raw('employee', empId); if (!emp) fail('Employee not found');
    if (advancesOf(emp.id).length || salariesOf(emp.id).length) {
      const owed = balanceOf(emp.id);
      await write([ev('employee', 'update', { ...emp, is_active: 0 }), act('employee.update', emp.id, null, `Turned off ${emp.name} (has salary/udhar records)${owed > 0 ? ` · still owes ${rsAmt(owed)}` : ''}`)]);
      return { data: { deactivated: true, owed } };
    }
    await write([
      ev('employee', 'delete', { id: emp.id }),
      ...by('attendance', 'employee_id', emp.id).map((r) => ev('attendance', 'delete', { id: r.id })),
      act('employee.delete', emp.id, null, `Removed employee · ${emp.name || ''}`),
    ]);
    return {};
  },

  // ── Udhar ──
  addEmployeeAdvance: async (data = {}) => {
    const empId = Number(data.employee_id); if (!empId) fail('Employee is required');
    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) fail('Amount must be a positive number');
    if (amount > 99_999_999) fail('Amount is too large');
    if (data.type !== 'advance' && data.type !== 'repayment') fail('Invalid entry type');
    const emp = one('employee', empId); if (!emp) fail('Employee not found');
    const description = String(data.description || '').trim().slice(0, 200);
    if (data.type === 'repayment') {
      const owed = balanceOf(empId);
      if (owed <= 0.004) fail(`${emp.name} does not owe any udhar.`);
      if (amount > owed + 0.5) fail(`${emp.name} owes only ${rsAmt(owed)} — the return can't be more than that.`);
    }
    const via = data.type === 'advance' && data.via === 'goods' ? 'goods' : (data.account_id ? 'account' : 'cash');
    const acc = via === 'account' ? one('account', data.account_id) : null;
    if (via === 'account' && !acc) fail('That account was not found');
    const now = localStamp(); const advId = id();
    const events = [ev('employee_advance', 'create', {
      id: advId, employee_id: empId, type: data.type, amount, description, deduct_from_salary: data.type === 'advance' && data.deduct_from_salary ? 1 : 0,
      salary_deducted: 0, salary_applied: 0, account_id: acc ? acc.id : null, via, date_added: now,
    })];
    if (acc) events.push(ev('account_txn', 'create', { id: id(), account_id: acc.id, type: data.type === 'advance' ? 'out' : 'in', amount, category: 'employee_udhar', note: `${data.type === 'advance' ? 'Udhar given' : 'Udhar returned'} — ${emp.name}${description ? `: ${description}` : ''} [EADV:${advId}]`, date_created: now }));
    const cutNote = data.type === 'advance' && data.deduct_from_salary ? ' · cut from salary' : '';
    events.push(act(data.type === 'advance' ? 'udhar.give' : 'udhar.return', empId, advId, data.type === 'advance'
      ? `Gave udhar to ${emp.name}${description ? ` · ${description}` : ''}${via === 'goods' ? ' · goods from shop' : acc ? ` · from ${acc.name}` : ''}${cutNote}`
      : `${emp.name} returned udhar${acc ? ` into ${acc.name}` : ' in cash'}${description ? ` · ${description}` : ''}`, amount));
    await write(events); await settle(empId);
    return { data: { id: advId } };
  },

  /** Delete an udhar entry. It stays in the record (struck out, with who and why); only its amount stops counting. */
  voidEmployeeAdvance: async (advId, reason) => {
    const row = raw('employee_advance', advId); if (!row) fail('That entry was not found');
    if (row.voided_at) fail('That entry is already deleted');
    if (row.type === 'advance' && isCut(row)) {
      const sal = row.salary_expense_id ? one('expense', row.salary_expense_id) : null;
      fail(`This udhar was already cut from ${sal ? `the ${ymLabelEn(salaryYm(sal))} salary` : 'a salary'}. Delete that salary payment first, then delete this udhar.`);
    }
    if (row.type === 'advance') {
      const after = balanceOf(row.employee_id) - num(row.amount);
      if (after < -0.5) fail(`Part of this udhar was already paid back (they would be owed ${rsAmt(-after)}). Delete that cash return first, then this udhar.`);
    }
    const why = String(reason || '').trim().slice(0, 200);
    const emp = one('employee', row.employee_id);
    await write([
      ev('employee_advance', 'update', { ...row, voided_at: localStamp(), void_reason: why, voided_by: whoAmI().name }),
      ...advanceTxns(row.id).map((t) => ev('account_txn', 'delete', { id: t.id })),
      act('udhar.delete', row.employee_id, row.id, `Deleted ${row.type === 'advance' ? 'udhar' : 'cash return'} of ${emp?.name || 'employee'}${row.description ? ` (${row.description})` : ''}${why ? ` · ${why}` : ''}`, num(row.amount),
        { kind: 'udhar_delete', entry: { id: row.id, type: row.type, amount: row.amount, description: row.description, date_added: row.date_added }, reason: why }),
    ]);
    await settle(row.employee_id);
    return {};
  },

  /** Turn "cut from salary" on or off for udhar that has not been cut yet. */
  setAdvanceSalaryCut: async (advId, on) => {
    const row = raw('employee_advance', advId);
    if (!row || row.type !== 'advance') fail('That udhar entry was not found');
    if (row.voided_at) fail('That entry is deleted');
    if (isCut(row)) fail('It was already cut from a salary');
    const emp = one('employee', row.employee_id);
    await write([
      ev('employee_advance', 'update', { ...row, deduct_from_salary: on ? 1 : 0 }),
      act(on ? 'udhar.cut_on' : 'udhar.cut_off', row.employee_id, row.id, `${on ? 'Will cut' : 'Will not cut'} ${rsAmt(row.amount)} udhar from ${emp?.name || 'employee'}'s salary${row.description ? ` (${row.description})` : ''}`, num(row.amount)),
    ]);
    return {};
  },

  getEmployeeAdvances: (empId, limit) => {
    if (!empId) fail('Employee ID required');
    const cap = Math.min(200, Math.max(1, Number(limit) || 20));
    const rows = advancesOf(empId).slice().sort((a, b) => at(b.date_added) - at(a.date_added) || num(b.id) - num(a.id));
    return { data: rows.slice(0, cap), total: rows.length, capped: rows.length > cap };
  },

  // ── Salary ──
  /** One month's salary in one step: gross + bonus − udhar cut − other cut = cash paid. Ticked udhar is linked to it. */
  payEmployeeSalary: async (p = {}) => {
    const empId = Number(p.employee_id); const emp = one('employee', empId); if (!emp) fail('Employee not found');
    const month = String(p.month || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail('Pick the month this salary is for');
    const money = (v, label) => { const n = Number(v ?? 0); if (!isFinite(n) || n < 0) fail(`${label} must be zero or more`); if (n > 99_999_999) fail(`${label} is too large`); return r2(n); };
    const gross = money(p.gross, 'Salary'); const bonus = money(p.bonus, 'Bonus');
    if (month > ymOf(new Date())) fail(`${ymLabelEn(month)} has not started yet.`);
    if (gross + bonus <= 0) fail('Type the salary amount.');
    const otherCut = money(p.other_cut, 'Other cut');
    const otherNote = String(p.other_cut_note || '').trim().slice(0, 120);
    const ids = [...new Set((p.advance_ids || []).map(Number).filter(Boolean))];
    const adv = ids.map((x) => raw('employee_advance', x)).filter((a) => a && Number(a.employee_id) === empId);
    if (adv.length !== ids.length || adv.some((a) => a.type !== 'advance' || a.voided_at || isCut(a))) fail('The udhar list changed (maybe on another computer). Close this and open Pay salary again.');
    const udharCut = r2(sum(adv, (a) => a.amount));
    const owed = balanceOf(empId);
    if (udharCut > owed + 0.5) fail(`${emp.name} only owes ${rsAmt(owed)} udhar now — untick some entries.`);
    const net = r2(gross + bonus - udharCut - otherCut);
    if (net < 0) fail(`The cuts (${rsAmt(udharCut + otherCut)}) are more than the salary${bonus ? ' and bonus' : ''} (${rsAmt(gross + bonus)}).`);
    // The expense is what the salary cost the shop (the udhar cut left earlier as udhar); only `net` leaves the account now.
    const cost = r2(gross + bonus - otherCut);
    const monthLabel = ymLabelEn(month);
    const already = salariesOf(empId).filter((r) => salaryYm(r) === month);
    if (already.length && !p.allow_repeat) return { success: false, code: 'already_paid', error: `${monthLabel} salary is already paid (${rsAmt(sum(already, (r) => r.amount))}).` };

    const title = `Salary — ${emp.name} (${monthLabel})`.slice(0, 120);
    const lines = [`Salary for ${monthLabel}: ${rsAmt(gross)}`];
    if (bonus) lines.push(`Bonus: +${rsAmt(bonus)}`);
    if (udharCut) lines.push(`Udhar cut: −${rsAmt(udharCut)}`);
    if (otherCut) lines.push(`Other cut${otherNote ? ` (${otherNote})` : ''}: −${rsAmt(otherCut)}`);
    lines.push(`Paid: ${rsAmt(net)}`);
    const userNote = String(p.notes || '').trim().slice(0, 300); if (userNote) lines.push(userNote);
    const accountId = p.account_id ? Number(p.account_id) : null;
    const now = localStamp(); const expenseId = id();
    const events = [ev('expense', 'create', {
      id: expenseId, title, category: 'Salary', amount: cost, date_added: now, notes: lines.join(' | '), employee_id: empId, created_by: whoAmI().name, account_id: accountId,
      salary_month: month, salary_gross: gross, salary_bonus: bonus, salary_udhar_cut: udharCut, salary_other_cut: otherCut, salary_other_note: otherNote,
    })];
    if (accountId && net > 0 && one('account', accountId)) events.push(ev('account_txn', 'create', { id: id(), account_id: accountId, type: 'out', amount: net, category: 'expense', note: `Expense: ${title} [EID:${expenseId}]`, date_created: now }));
    for (const a of adv) events.push(ev('employee_advance', 'update', { ...a, salary_deducted: 1, salary_applied: 1, salary_expense_id: expenseId }));
    events.push(act('salary.pay', empId, expenseId, `Paid ${emp.name} · ${monthLabel} salary${udharCut ? ` · udhar cut ${rsAmt(udharCut)}` : ''}${otherCut ? ` · other cut ${rsAmt(otherCut)}` : ''}${bonus ? ` · bonus ${rsAmt(bonus)}` : ''}`, net,
      { kind: 'salary_pay', expense_id: expenseId, month, gross, bonus, udhar_cut: udharCut, other_cut: otherCut, other_note: otherNote, net, advance_ids: ids }));
    await write(events); await settle(empId);
    return { data: { expense_id: expenseId, month, month_label: monthLabel, gross, bonus, udhar_cut: udharCut, other_cut: otherCut, other_note: otherNote, net, cost } };
  },

  /** Delete a salary payment: the money goes back to its account and any udhar it cut is owed again. */
  deleteSalaryPayment: async (expenseId, reason) => {
    const exp = raw('expense', expenseId); if (!exp) fail('That payment was not found');
    if (!isSalary(exp)) fail('That is not a salary payment');
    const linked = all('employee_advance').filter((a) => String(a.salary_expense_id ?? '') === String(exp.id));
    const why = String(reason || '').trim().slice(0, 200);
    const txn = expenseTxn(exp);
    const restored = r2(sum(linked, (a) => a.amount));
    const monthLabel = ymLabelEn(salaryYm(exp));
    await write([
      ...linked.map((a) => ev('employee_advance', 'update', { ...a, salary_deducted: 0, salary_applied: 0, salary_expense_id: null })),
      ...(txn ? [ev('account_txn', 'delete', { id: txn.id })] : []),
      ev('expense', 'delete', { id: exp.id }),
      act('salary.delete', exp.employee_id ?? null, exp.id, `Deleted ${monthLabel} salary payment${restored ? ` · ${rsAmt(restored)} udhar owed again` : ''}${why ? ` · ${why}` : ''}`, num(exp.amount), {
        kind: 'salary_delete', reason: why, restored_udhar: linked.map((a) => ({ id: a.id, amount: a.amount, description: a.description })),
        expense: { id: exp.id, title: exp.title, amount: exp.amount, date_added: exp.date_added, month: salaryYm(exp), gross: exp.salary_gross, bonus: exp.salary_bonus, udhar_cut: exp.salary_udhar_cut, other_cut: exp.salary_other_cut, account_id: exp.account_id, notes: exp.notes, created_by: exp.created_by },
      }),
    ]);
    if (exp.employee_id) await settle(exp.employee_id);
    return { data: { restored_udhar: restored } };
  },

  /** Everything for one employee's page: balance, udhar record (deleted ones included), salaries, attendance and history. */
  getEmployeePortal: (empId) => {
    const e = one('employee', empId); if (!e) fail('Employee not found');
    const emp = { ...e, outstanding_balance: balanceOf(e.id) };
    const accName = (accId) => (accId ? one('account', accId)?.name ?? null : null);
    const salaries = salariesOf(e.id).slice().sort((a, b) => at(b.date_added) - at(a.date_added) || num(b.id) - num(a.id)).slice(0, 240).map((r) => {
      const legacy = /Udhar deducted:\s*PKR\s*([\d,]+)/i.exec(String(r.notes || '')); const ym = salaryYm(r);
      return { ...r, account_name: accName(r.account_id), ym, month_label: ymLabelEn(ym), legacy_udhar_cut: legacy ? Number(legacy[1].replace(/,/g, '')) || 0 : 0 };
    });
    const salaryById = new Map(salaries.map((s) => [String(s.id), s]));
    const advances = advancesOf(e.id).slice().sort((a, b) => at(b.date_added) - at(a.date_added) || num(b.id) - num(a.id)).slice(0, 500).map((a) => {
      const sal = a.salary_expense_id ? salaryById.get(String(a.salary_expense_id)) : null;
      return { ...a, account_name: accName(a.account_id), cut: isCut(a), cut_month_label: sal?.month_label || null, voided: !!a.voided_at, balance_after: 0 };
    });
    let run = 0; // running balance, oldest first, over entries that count
    for (const a of [...advances].reverse()) {
      if (!a.voided) { run += a.type === 'advance' ? num(a.amount) : -num(a.amount); if (a.type === 'advance' && a.cut) run -= num(a.amount); }
      a.balance_after = r2(run);
    }
    const pending = advances.filter((a) => a.type === 'advance' && !a.voided && !a.cut);
    const history = all('activity_log').filter((h) => h.entity_type === 'employee' && String(h.entity_id) === String(e.id))
      .sort((a, b) => at(b.at) - at(a.at) || num(b.id) - num(a.id)).slice(0, 300)
      .map((h) => { let details = null; try { details = typeof h.details === 'string' ? JSON.parse(h.details) : h.details || null; } catch { details = null; } return { ...h, details }; });
    const now = new Date(); const attendance = {};
    for (const ym of [ymOf(now), ymOf(new Date(now.getFullYear(), now.getMonth() - 1, 1))]) attendance[ym] = employeeActions.getAttendanceSummary(e.id, ym).data;
    return { data: { employee: emp, salaries, advances, pending, history, attendance, ready: true } };
  },

  // ── Attendance (kept by this app only; the desktop keeps its own) ──
  markAttendance: async (empId, date, status, notes) => {
    if (!empId) fail('Employee ID required');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Invalid date format (expected YYYY-MM-DD)');
    if (!['present', 'absent', 'half_day'].includes(status)) fail('Invalid status');
    const had = by('attendance', 'employee_id', empId).find((r) => r.date === date);
    await write([had ? ev('attendance', 'update', { ...raw('attendance', had.id), status, notes: notes || '' })
      : ev('attendance', 'create', { id: id(), employee_id: Number(empId), date, status, notes: notes || '', created_at: localStamp() })]);
    return {};
  },
  getAttendance: (empId, month) => ({
    data: by('attendance', 'employee_id', empId).filter((r) => String(r.date || '').startsWith(`${month}-`))
      .sort((a, b) => String(a.date).localeCompare(String(b.date))).map((r) => ({ date: r.date, status: r.status, notes: r.notes || '' })),
  }),
  getAttendanceSummary: (empId, month) => {
    const summary = { present: 0, absent: 0, half_day: 0 };
    for (const r of by('attendance', 'employee_id', empId)) if (String(r.date || '').startsWith(`${month}-`) && r.status in summary) summary[r.status] += 1;
    return { data: summary };
  },

  // ── Salary months ──
  getSalaryMonthStatus: () => {
    const currentMonth = ymOf(new Date());
    const paidIds = [...new Set(all('expense').filter((e) => isSalary(e) && e.employee_id != null && salaryYm(e) === currentMonth).map((e) => Number(e.employee_id)))];
    return { data: { paidIds, currentMonth } };
  },
  /** Salary paid per employee per salary month (the month it is for, not the day it was paid), for the last few months. */
  getSalaryRecentMonths: (months = 4) => {
    const cap = Math.min(12, Math.max(1, Number(months) || 4)); const now = new Date(); const list = [];
    for (let i = 0; i < cap; i += 1) list.push(ymOf(new Date(now.getFullYear(), now.getMonth() - i, 1)));
    const agg = new Map();
    for (const e of all('expense')) {
      if (!isSalary(e) || e.employee_id == null) continue;
      const ym = salaryYm(e); if (!list.includes(ym)) continue;
      const k = `${e.employee_id}|${ym}`; const cur = agg.get(k) || { employee_id: Number(e.employee_id), ym, total: 0 };
      cur.total += num(e.amount); agg.set(k, cur);
    }
    return { data: { rows: [...agg.values()], months: list } };
  },

  // ── Expenses (desktop get-expenses / get-expense-stats) ──
  // Expenses made on the older web page carry their text in `description`, and some only a `date_created`.
  getExpenses: (opts = {}) => {
    const filter = String(opts.dateFilter || 'weekly'); const today = localStamp().slice(0, 10);
    const from = filter in DATE_SPANS ? localStamp(new Date(Date.now() - DATE_SPANS[filter] * 86400000)).slice(0, 10) : '';
    let rows = all('expense').filter((e) => !opts.employeeId || String(e.employee_id) === String(opts.employeeId)).map(shownExpense);
    if (from) rows = rows.filter((e) => { const d = dayOf(e.date_added); return d >= from && d <= today; });
    else if (filter === 'custom') rows = rows.filter((e) => (!opts.startDate || String(e.date_added) >= localStamp(new Date(opts.startDate))) && (!opts.endDate || String(e.date_added) <= localStamp(new Date(opts.endDate))));
    rows = rows.slice().sort((a, b) => at(b.date_added) - at(a.date_added) || num(b.id) - num(a.id));
    if (opts.limit != null) { const cap = Math.min(200, Math.max(1, Number(opts.limit) || 20)); return { data: rows.slice(0, cap), total: rows.length, capped: rows.length > cap }; }
    return { data: rows.slice(0, filter === 'all' ? 5000 : rows.length).map((e) => { const a = e.account_id ? one('account', e.account_id) : null; return { ...e, account_name: a?.name ?? null, account_type: a?.type ?? null }; }) };
  },
  getExpenseStats: () => {
    // The Employees page shows these as "last 30 days"; the desktop sums every salary ever paid under that label.
    const month = ymOf(new Date()); const since = localStamp(new Date(Date.now() - 29 * 86400000)).slice(0, 10);
    const salary = all('expense').filter((e) => isSalary(e) && dayOf(e.date_added) >= since);
    return { data: {
      currentMonthTotal: sum(all('expense').filter((e) => dayOf(e.date_added).slice(0, 7) === month), (e) => e.amount),
      salaryTotal: sum(salary, (e) => e.amount), salaryCount: salary.length,
      salaryRecent: salary.slice().sort((a, b) => at(b.date_added) - at(a.date_added) || num(b.id) - num(a.id)).slice(0, 20),
    } };
  },

  saveHtmlAsImage: (html) => savePicture(html, 'salary-slip'),
};
