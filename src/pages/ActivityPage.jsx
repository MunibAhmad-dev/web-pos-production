import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ExternalLink, Globe, Search, Users, X } from 'lucide-react';
import { useDataStore } from '../store/dataStore';
import { StaffAvatar } from '@/desktop/components/StaffAvatar';
import { DatePickerInput } from '@/desktop/ui/date-picker-input';
import { actionMeta, EditChanges, parseDetails, relTime } from '@/components/activity/bits';
import { all, at, billTotal, by, linesOf, named, num, one, sum, useDesktopApi } from '@/desktop/records';
import { owesNet } from '@/desktop/customers';
import { localStamp } from '@/lib/customerAccount';
import { isActiveSale, isCancelled } from '@/lib/ledger';
import { fetchStaff } from '@/lib/staff';
import { formatInvoiceId } from '@/utils/receipt';
import { cn } from '@/lib/utils';

// The desktop's Activity screen (src/renderer/pages/Activity.tsx) on the shop's synced log.
const GROUPS = [
  ['', 'Everything'], ['sales', 'Sales', ['sale.']], ['payments', 'Payments', ['payment.', 'vendor_payment.']], ['purchases', 'Purchases', ['purchase.']],
  ['stock', 'Products & stock', ['product.', 'stock.']], ['expenses', 'Expenses', ['expense.']], ['logins', 'Sign-ins & accounts', ['auth.', 'user.']],
];
const DETAIL_TYPES = new Set(['sale', 'purchase', 'customer', 'vendor', 'product', 'expense']);
const NEGATIVE = /\.(cancel|delete|return)$/;
const ROLE = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
const WEB = ' · web';
const PAGE = 60;
const money = (n) => Math.round(Math.abs(num(n))).toLocaleString('en-PK');
const ymd = (ms) => localStamp(new Date(ms)).slice(0, 10);
const who = (r) => r.user_name || 'Owner';
const clock = (ms) => new Date(ms).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
const when = (raw) => (at(raw) ? new Date(at(raw)).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const dayTitle = (key) => (key === ymd(Date.now()) ? 'Today' : key === ymd(Date.now() - 864e5) ? 'Yesterday'
  : new Date(`${key}T00:00:00`).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

export default function ActivityPage() {
  useDesktopApi();
  const { list, get } = useDataStore();
  const refOf = (r) => { const s = r.entity_type === 'sale' && r.entity_id ? get('sale', String(r.entity_id)) : null; return s ? formatInvoiceId(s.id, s.date_created) : null; };
  const log = list('activity_log'); const sales = list('sale');
  const [team, setTeam] = useState({ owner: { name: 'Owner' }, users: [] });
  const [person, setPerson] = useState(''); const [group, setGroup] = useState('');
  const [q, setQ] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [shown, setShown] = useState(PAGE); const [openId, setOpenId] = useState(null);
  useEffect(() => { let live = true; fetchStaff().then((t) => { if (live) setTeam(t); }); return () => { live = false; }; }, []);

  const rows = useMemo(() => log.map((r) => ({ ...r, ms: at(r.at) })).filter((r) => r.ms).sort((a, b) => b.ms - a.ms || num(b.id) - num(a.id)), [log]);
  const people = useMemo(() => {
    const today = ymd(Date.now()); const m = new Map();
    const put = (name, role) => { if (!m.has(name)) m.set(name, { name, role, todayActions: 0, bills: 0, amount: 0, last: 0 }); return m.get(name); };
    put(team.owner?.name || 'Owner', 'owner'); for (const u of team.users) put(u.full_name || u.username, u.role || 'staff');
    for (const r of rows) { const p = put(who(r), r.role || 'staff'); p.last = Math.max(p.last, r.ms); if (ymd(r.ms) === today) p.todayActions += 1; }
    for (const s of sales) {
      const p = s.created_by && isActiveSale(s) ? m.get(s.created_by) : null; if (!p) continue;
      const ms = at(s.date_created); p.last = Math.max(p.last, ms);
      if (ymd(ms) === today) { p.bills += 1; p.amount += num(s.total); }
    }
    return [...m.values()].sort((a, b) => (b.role === 'owner') - (a.role === 'owner') || b.last - a.last);
  }, [rows, sales, team]);

  const found = useMemo(() => {
    const words = q.trim().toLowerCase(); const starts = GROUPS.find((g) => g[0] === group)?.[2];
    return rows.filter((r) => (!person || who(r) === person) && (!starts || starts.some((s) => String(r.action).startsWith(s)))
      && (!from || ymd(r.ms) >= from) && (!to || ymd(r.ms) <= to)
      && (!words || `${r.summary || ''} ${r.ref || ''} ${who(r)} ${refOf(r) || ''}`.toLowerCase().includes(words)));
  }, [rows, person, group, q, from, to, get]); // eslint-disable-line react-hooks/exhaustive-deps
  const [seen, setSeen] = useState(''); const key = [person, group, q, from, to].join('|');
  if (seen !== key) { setSeen(key); setShown(PAGE); setOpenId(null); } // new filters start at the top again

  const days = [];
  for (const r of found.slice(0, shown)) { const k = ymd(r.ms); if (days.at(-1)?.key !== k) days.push({ key: k, rows: [] }); days.at(-1).rows.push(r); }
  const filtered = !!(person || group || q || from || to);
  const clear = () => { setPerson(''); setGroup(''); setQ(''); setFrom(''); setTo(''); };

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8 pb-16 pt-2">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.025em]">Activity</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Who sold, edited, paid and changed what, at the counter and on the web. Newest first.</p>
        </div>
        <Link to="/settings" onClick={() => { try { localStorage.setItem('web_settings_tab', 'users'); } catch { /* opens General */ } }}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card px-4 text-[13px] font-medium hover:border-foreground/20"><Users size={15} /> Staff & users</Link>
      </section>

      <section className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2 lg:grid-cols-4" aria-label="People">
        {people.map((p) => {
          const on = person === p.name;
          return (
            <button key={p.name} type="button" aria-pressed={on} onClick={() => setPerson(on ? '' : p.name)}
              className={cn('relative flex flex-col rounded-[22px] border bg-card p-4 text-left transition-colors', on ? 'border-foreground/50 ring-1 ring-foreground/40' : 'border-border/60 hover:border-foreground/20')}>
              <span className="flex items-center gap-3">
                <StaffAvatar name={p.name} size={40} />
                <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{p.name}</span><span className="block text-[12px] text-muted-foreground">{ROLE[p.role] || p.role}</span></span>
              </span>
              <span className="mt-4 grid grid-cols-[1.7fr_1fr_1fr] gap-2">
                <span><span className="block text-[11.5px] text-muted-foreground">Sales today</span><span className="text-[15px] font-semibold tabular-nums">{p.amount ? `Rs ${money(p.amount)}` : 'None'}</span></span>
                <span><span className="block text-[11.5px] text-muted-foreground">Bills</span><span className="text-[15px] font-semibold tabular-nums">{p.bills}</span></span>
                <span><span className="block text-[11.5px] text-muted-foreground">Actions</span><span className="text-[15px] font-semibold tabular-nums">{p.todayActions}</span></span>
              </span>
              <span className="mt-3 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <i className={cn('h-1.5 w-1.5 rounded-full', p.last && Date.now() - p.last < 36e5 ? 'bg-emerald-500' : 'bg-muted-foreground/40')} />{p.last ? `Active ${relTime(p.last)}` : 'No activity yet'}
              </span>
            </button>
          );
        })}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex max-w-full overflow-x-auto rounded-full bg-muted/70 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {GROUPS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={group === k} onClick={() => setGroup(k)}
                className={cn('h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-medium transition-colors', group === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activity" placeholder="Search name, customer, bill"
                className="h-9 w-[230px] rounded-full border border-border/70 bg-background pl-9 pr-3 text-[12.5px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]" />
            </div>
            <DatePickerInput className="h-9 w-[138px] rounded-full text-[12.5px]" value={from} max={to || undefined} onChange={setFrom} placeholder="From" />
            <DatePickerInput className="h-9 w-[138px] rounded-full text-[12.5px]" value={to} min={from || undefined} onChange={setTo} placeholder="To" align="end" />
          </div>
        </div>
        {filtered && (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
            <span>{found.length.toLocaleString('en-PK')} result{found.length === 1 ? '' : 's'}</span>
            {person && <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 py-0.5 pl-1 pr-2 text-foreground"><StaffAvatar name={person} size={18} />{person}<button type="button" aria-label="Clear person" onClick={() => setPerson('')}><X size={12} /></button></span>}
            <button type="button" onClick={clear} className="rounded-full px-2 py-0.5 font-medium text-foreground hover:bg-muted">Clear all</button>
          </div>
        )}
      </section>

      <section className="overflow-clip rounded-[24px] border border-border/60 bg-card">
        {days.length === 0 ? (
          <div className="px-6 py-20 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Users size={20} /></span>
            <p className="mt-3 text-[14px] font-medium">{filtered ? 'Nothing matches these filters' : 'No activity yet'}</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">{filtered ? 'Try a different person, type or date.' : 'Sales, edits, payments and sign-ins appear here as your team works.'}</p>
          </div>
        ) : days.map((g) => (
          <div key={g.key}>
            <p className="border-b border-border/50 bg-muted/40 px-5 py-2.5 text-[12.5px] font-semibold">{dayTitle(g.key)}</p>
            <div className="divide-y divide-border/40">{g.rows.map((r) => <Entry key={r.id} r={r} refText={refOf(r)} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />)}</div>
          </div>
        ))}
        {found.length > shown && (
          <div className="flex items-center justify-between border-t border-border/50 px-5 py-3">
            <span className="text-[12px] text-muted-foreground">Showing {shown.toLocaleString('en-PK')} of {found.length.toLocaleString('en-PK')}</span>
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="inline-flex h-8 items-center gap-1 rounded-full border border-border/70 px-4 text-[12.5px] font-medium hover:bg-muted">Show more <ChevronRight size={13} /></button>
          </div>
        )}
      </section>
    </div>
  );
}

function Entry({ r, refText: ref, open, onToggle }) {
  const m = actionMeta(r.action); const web = String(r.summary || '').endsWith(WEB);
  const canOpen = !!r.entity_id && DETAIL_TYPES.has(r.entity_type);
  const Row = canOpen ? 'button' : 'div';
  return (
    <div className={cn(open && 'bg-muted/20')}>
      <Row {...(canOpen ? { type: 'button', onClick: onToggle, 'aria-expanded': open } : {})} className={cn('flex w-full items-center gap-4 px-4 py-3.5 text-left sm:px-5', canOpen && 'transition-colors hover:bg-muted/30')}>
        <span className="relative shrink-0">
          <StaffAvatar name={who(r)} size={36} />
          <span className="absolute -bottom-1 -right-1 rounded-full bg-card p-0.5"><span className={cn('flex h-[17px] w-[17px] items-center justify-center rounded-full', m.tone)}><m.icon size={10} strokeWidth={2.4} /></span></span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px]"><span className="font-semibold">{who(r)}</span> <span className="text-muted-foreground">{m.verb}</span>
            {web && <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-1.5 py-px text-[11px] font-medium text-sky-700 dark:text-sky-400"><Globe size={10} /> web</span>}</span>
          <span className="block truncate text-[12.5px] text-muted-foreground">{ref && <span className="mr-1.5 rounded-md bg-muted px-1.5 py-px text-[11px] tabular-nums text-foreground/80">{ref}</span>}{web ? r.summary.slice(0, -WEB.length) : r.summary}</span>
        </span>
        <span className="shrink-0 text-right">
          {r.amount != null && num(r.amount) !== 0 && r.action !== 'auth.login' && (
            <span className={cn('block text-[13.5px] font-semibold tabular-nums', NEGATIVE.test(r.action) ? 'text-rose-600 dark:text-rose-400' : r.action === 'sale.create' || r.action === 'payment.receive' ? 'text-emerald-600 dark:text-emerald-400' : '')}>Rs {money(r.amount)}</span>
          )}
          <span className="block text-[12px] tabular-nums text-muted-foreground">{clock(r.ms)}</span>
        </span>
        {canOpen && <ChevronRight size={15} className={cn('shrink-0 text-muted-foreground/50 transition-transform', open && 'rotate-90 text-foreground')} />}
      </Row>
      {open && <Detail r={r} refText={ref} />}
    </div>
  );
}

const Stat = ({ label, value, bad }) => <div><p className="text-[12px] text-muted-foreground">{label}</p><p className={cn('mt-0.5 text-[15px] font-semibold tabular-nums', bad && 'text-rose-600 dark:text-rose-400')}>{value}</p></div>;
const Lines = ({ items }) => items.length > 0 && (
  <div className="divide-y divide-border/40 rounded-xl border border-border/50">
    {items.slice(0, 12).map((it, i) => (
      <div key={it.id ?? i} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
        <span className="min-w-0 truncate">{it.product_name} <span className="text-muted-foreground">× {num(it.quantity)}</span></span><span className="shrink-0 font-medium tabular-nums">Rs {money(num(it.quantity) * num(it.price))}</span>
      </div>
    ))}
    {items.length > 12 && <p className="px-3 py-2 text-[12px] text-muted-foreground">and {items.length - 12} more</p>}
  </div>
);
const Payments = ({ title, rows }) => rows.length > 0 && (
  <div>
    <p className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{title}</p>
    {rows.map((p) => <p key={p.id} className="flex justify-between gap-3 py-0.5 text-[12.5px]"><span className="truncate text-muted-foreground">{when(p.date_added || p.date_created)}{p.notes ? `, ${p.notes}` : ''}</span><span className="shrink-0 font-medium tabular-nums">Rs {money(p.amount)}</span></p>)}
  </div>
);

/** What an entry is about, opened in place: the bill with its items and payments, the customer, and every change to it. */
function Detail({ r, refText }) {
  const type = r.entity_type; const id = r.entity_id; const rec = one(type, id);
  const history = all('activity_log').filter((h) => h.entity_type === type && String(h.entity_id) === String(id)).sort((a, b) => at(a.at) - at(b.at));
  let body = null; let link = null;
  if (!rec) {
    const d = parseDetails(r.details);
    body = <><p className="text-[13.5px] font-medium">This {type} is no longer in the records.</p>
      {d?.kind === 'customer_delete' && <p className="text-[12.5px] text-muted-foreground">They owed Rs {money(d.balance)} at the time. {num(d.bills)} bill{num(d.bills) === 1 ? ' was' : 's were'} kept as walk-in.</p>}
      <p className="text-[12.5px] text-muted-foreground">If it was deleted by mistake, OsaTech support may be able to bring it back.</p></>;
  } else if (type === 'sale') {
    const pays = by('customer_payment', 'sale_id', id); const paid = sum(pays, (p) => p.amount); const back = sum(by('sale_return', 'sale_id', id), (x) => x.total_returned);
    const gone = isCancelled(rec); const walkIn = !rec.customer_id; const c = walkIn ? null : one('customer', rec.customer_id);
    const left = gone || walkIn ? 0 : Math.max(0, num(rec.total) - paid - back - num(rec.write_off_amount));
    link = [`/invoices?q=${encodeURIComponent(refText || id)}`, 'Open in Invoices'];
    const owes = c ? owesNet(c.id) : 0;
    body = <>
      <div><p className="text-[14px] font-semibold">Bill {refText}{gone && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Cancelled</span>}</p>
        <p className="text-[12.5px] text-muted-foreground">{when(rec.date_created)}, {walkIn ? 'walk-in customer' : c?.name || 'customer'}{rec.created_by ? `, by ${rec.created_by}` : ''}</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Total" value={`Rs ${money(rec.total)}`} /><Stat label="Paid" value={`Rs ${money(walkIn && !gone ? rec.total : paid)}`} />{back > 0 && <Stat label="Returned" value={`Rs ${money(back)}`} />}<Stat label="Still owed on this bill" value={`Rs ${money(left)}`} bad={left > 0.5} /></div>
      <Lines items={by('sale_item', 'sale_id', id)} /><Payments title="Payments on this bill" rows={pays} />
      {c && <p className="text-[12.5px] text-muted-foreground">{c.name} {owes < -0.5 ? 'has' : 'owes'} <span className={cn('font-semibold tabular-nums', owes > 0.5 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground')}>Rs {money(owes)}</span> {owes < -0.5 ? 'paid in advance now.' : 'in total now.'}</p>}
    </>;
  } else if (type === 'purchase') {
    const pays = by('vendor_payment', 'purchase_id', id); const paid = sum(pays, (p) => p.amount); const v = one('vendor', rec.vendor_id);
    link = [v ? `/vendors/${v.id}` : '/purchases', v ? 'Open the vendor' : 'Open Purchases'];
    body = <><div><p className="text-[14px] font-semibold">Purchase{rec.bill_no ? `, bill ${rec.bill_no}` : ''}</p><p className="text-[12.5px] text-muted-foreground">{when(rec.date_created)}, {v?.name || 'vendor'}</p></div>
      <div className="grid grid-cols-3 gap-3"><Stat label="Total" value={`Rs ${money(billTotal(rec))}`} /><Stat label="Paid" value={`Rs ${money(paid)}`} /><Stat label="Left" value={`Rs ${money(isCancelled(rec) ? 0 : Math.max(0, billTotal(rec) - paid))}`} /></div>
      <Lines items={linesOf(rec).map(named).map((l) => ({ ...l, quantity: l.quantity_added ?? l.quantity, price: l.purchase_price ?? l.price }))} /></>;
  } else if (type === 'customer' || type === 'vendor') {
    link = [`/${type}s/${rec.id}`, `Open the ${type}`];
    const pays = by(type === 'customer' ? 'customer_payment' : 'vendor_payment', `${type}_id`, id).slice().sort((a, b) => at(b.date_added || b.date_created) - at(a.date_added || a.date_created)).slice(0, 8);
    body = <><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[14px] font-semibold">{rec.name}</p><p className="text-[12.5px] text-muted-foreground">{rec.phone || (type === 'customer' ? 'Customer' : 'Vendor')}</p></div>
      {type === 'customer' && (() => { const o = owesNet(rec.id); return <Stat label={o < -0.5 ? 'Paid in advance' : 'Owes now'} value={`Rs ${money(o)}`} bad={o > 0.5} />; })()}</div><Payments title="Latest payments" rows={pays} /></>;
  } else if (type === 'product') {
    link = [`/products?product=${rec.id}`, 'Open the product'];
    body = <><p className="text-[14px] font-semibold">{rec.name}</p><div className="grid grid-cols-3 gap-3"><Stat label="Sale price" value={`Rs ${money(rec.price)}`} /><Stat label="Cost" value={`Rs ${money(rec.purchase_price)}`} /><Stat label="In stock" value={num(rec.stock).toLocaleString('en-PK')} /></div></>;
  } else {
    body = <><p className="text-[14px] font-semibold">{rec.title || rec.category || 'Expense'}</p><p className="text-[12.5px] text-muted-foreground">{[when(rec.date_added || rec.date_created), rec.category, rec.notes].filter(Boolean).join(', ')}</p><Stat label="Amount" value={`Rs ${money(rec.amount)}`} /></>;
  }
  return (
    <div className="mx-4 mb-4 space-y-4 rounded-[18px] border border-border/60 bg-card p-4 sm:mx-5 sm:ml-[76px]">
      {link && <Link to={link[0]} className="float-right ml-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 px-3 text-[12.5px] font-medium hover:bg-muted"><ExternalLink size={13} /> {link[1]}</Link>}
      {body}
      {(history.length > 1 || history.some((h) => h.details)) && (
        <div>
          <p className="mb-2 text-[12px] font-semibold text-muted-foreground">Everything done to it</p>
          <ol className="space-y-2 border-l border-border/70 pl-4">
            {history.slice(-30).map((h) => (
              <li key={h.id} className="relative text-[12.5px]">
                <i className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-muted-foreground" />
                <span className="font-medium">{who(h)}</span> <span className="text-muted-foreground">{actionMeta(h.action).verb}, {when(h.at)}</span>
                {h.summary && <span className="block text-[12px] text-muted-foreground">{h.summary}</span>}
                {h.details && <EditChanges details={h.details} />}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
