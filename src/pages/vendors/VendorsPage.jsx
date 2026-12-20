import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, Check, ChevronDown, FileDown, Plus, Search, SearchX, Truck, X } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { rs2 } from '@/components/sales/pos/lines';
import { localStamp } from '@/lib/customerAccount';
import { isCancelled } from '@/lib/ledger';
import { cn } from '@/lib/utils';
import { useDataStore } from '../../store/dataStore';
import { useToast } from '../../context/ToastContext';
import { Segments } from '../../components/invoices/parts';
import AllCustomBills from '../../components/vendors/CustomBills';
import { PayVendor } from '../../components/vendors/PayDialog';
import VendorAccount from '../../components/vendors/VendorAccount';
import VendorFormModal from '../../components/vendors/VendorFormModal';
import VendorList, { OwedSummary } from '../../components/vendors/VendorList';
import VendorReports from '../../components/vendors/VendorReports';
import { savePaper, shopName, vendorsPaper } from '../../components/vendors/papers';
import { Ask, Chips, Nothing, card, num, outline, primary, ts } from '../../components/vendors/parts';
import { plainVendor, useVendorData } from '../../components/vendors/useVendorData';

const VIEWS = [['list', 'All vendors'], ['custom', 'Custom bills'], ['reports', 'Reports']];
const FILTERS = { all: () => true, owing: (v) => v.balance > 0.5, ahead: (v) => v.balance < -0.5, settled: (v) => Math.abs(v.balance) <= 0.5 };
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
const SORTS = [['owed', 'Most owed first', (a, b) => b.balance - a.balance || byName(a, b)], ['name', 'Name, A to Z', byName], ['recent', 'Last purchase first', (a, b) => b.last - a.last || byName(a, b)], ['bought', 'Bought the most', (a, b) => b.purchased - a.purchased || byName(a, b)]];
const bar = 'border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]';

export default function VendorsPage() {
  const navigate = useNavigate(); const { id } = useParams(); const [params, setParams] = useSearchParams();
  const { list, pushEntity, pushBatch, bootstrapped } = useDataStore(); const { showToast } = useToast();
  const { vendors, purchases, payments, khataPayments, rows, accountOf } = useVendorData();
  const view = VIEWS.some(([k]) => k === params.get('view')) ? params.get('view') : 'list';
  const [search, setSearch] = useState(''); const q = useDeferredValue(search.trim().toLowerCase());
  const [filter, setFilter] = useState('all'); const [sort, setSort] = useState('owed'); const [shown, setShown] = useState(60); const [period, setPeriod] = useState('90');
  const [form, setForm] = useState(null); const [paying, setPaying] = useState(null); const [removing, setRemoving] = useState(null); const [busy, setBusy] = useState(false); const [making, setMaking] = useState(false);
  useEffect(() => setShown(60), [q, filter, sort]);

  const hits = useMemo(() => (q ? rows.filter((v) => [v.name, v.phone, v.address, v.email].some((x) => String(x || '').toLowerCase().includes(q))) : rows), [rows, q]);
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, hits.filter(f).length]));
  const listed = useMemo(() => hits.filter(FILTERS[filter]).sort(SORTS.find(([k]) => k === sort)[2]), [hits, filter, sort]);
  const month = useMemo(() => {
    const n = new Date(); const from = +new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29); const add = (xs, f) => xs.reduce((s, x) => s + (ts(x.date_created || x.date_added) >= from ? f(x) : 0), 0);
    return { bought: add(purchases.filter((p) => !isCancelled(p)), (p) => num(p.grand_total ?? p.total)), paid: add(payments, (p) => num(p.amount)) + add(khataPayments.filter((p) => !p.vendor_payment_id), (p) => num(p.amount)) };
  }, [purchases, payments, khataPayments]);
  const current = id ? rows.find((v) => String(v.id) === String(id)) : null;
  const payAccount = useMemo(() => (paying ? accountOf(paying) : null), [paying, accountOf]);

  const open = (v) => navigate(`/vendors/${v.id}`);
  // Back to the list as it was left, unless the account was opened from somewhere else
  const back = () => (window.history.state?.idx > 0 && sessionStorage.getItem('vendor_from') === 'list' ? navigate(-1) : navigate('/vendors'));
  const openFromList = (v) => { try { sessionStorage.setItem('vendor_from', 'list'); } catch { /* private window */ } open(v); };
  useEffect(() => { if (!id) { try { sessionStorage.removeItem('vendor_from'); } catch { /* private window */ } } else document.querySelector('main')?.scrollTo?.(0, 0); }, [id]);

  const saveVendor = async (f) => {
    const now = localStamp();
    if (form?.id != null) { await pushEntity('vendor', 'update', { ...plainVendor(form), ...f, updated_at: now }); showToast('Vendor saved'); return; }
    const made = await pushEntity('vendor', 'create', { ...f, created_at: now, updated_at: now });
    showToast('Vendor added'); if (made?.id != null) openFromList(made);
  };
  const owesStill = removing && Math.abs(removing.balance) > 0.5;
  const doRemove = async () => {
    setBusy(true);
    try { await pushBatch([{ entityType: 'vendor', operation: 'delete', payload: { id: removing.id } }]); showToast('Vendor deleted'); setRemoving(null); if (id) navigate('/vendors', { replace: true }); }
    catch (e) { showToast(e?.message || 'Could not delete the vendor. Try again.', 'error'); }
    finally { setBusy(false); }
  };
  const pdf = async () => { if (making) return; setMaking(true); try { await savePaper(vendorsPaper({ shop: shopName(list('settings')?.[0]), rows: listed }), 'Vendors'); } catch { showToast('Could not make the PDF. Try again.', 'error'); } finally { setMaking(false); } };
  const on = { open: openFromList, pay: setPaying, edit: setForm, remove: setRemoving };

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 pb-10">
      {id ? (current ? <VendorAccount key={current.id} vendor={current} onBack={back} onEdit={() => setForm(current)} onDelete={() => setRemoving(current)} />
        : bootstrapped && <section className={card}><Nothing icon={SearchX} title="This vendor isn’t here any more" action={<button type="button" onClick={() => navigate('/vendors')} className={outline}>See all vendors</button>}>It may have been deleted.</Nothing></section>) : <>
        <div className="flex gap-2.5">
          <label className={cn('flex h-12 min-w-0 flex-1 items-center rounded-[18px] pl-4 pr-2 transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15', bar)}>
            <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or phone" aria-label="Search vendors" className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ellipsis placeholder:text-muted-foreground" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={16} /></button>}
          </label>
          {view === 'list' && vendors.length > 0 && <button type="button" onClick={pdf} disabled={making || !listed.length} className={cn('inline-flex h-12 shrink-0 items-center gap-2 rounded-[18px] px-4 text-[14px] font-semibold outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', bar)}><FileDown size={17} aria-hidden="true" /><span className="sr-only md:not-sr-only">{making ? 'Making it…' : 'PDF list'}</span></button>}
          <button type="button" onClick={() => setForm({})} className={cn(primary, 'h-12 shrink-0 rounded-[18px] text-[14px] sm:px-5')}><Plus size={18} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Add vendor</span></button>
        </div>

        {vendors.length > 0 && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
          <Segments label="View" options={VIEWS} value={view} onChange={(v) => setParams(v === 'list' ? {} : { view: v })} />
          {view === 'reports' && <Segments label="Period" options={[['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All time']]} value={period} onChange={setPeriod} />}
        </div>}

        {view === 'custom' && vendors.length > 0 ? <AllCustomBills q={q} /> : view === 'reports' && vendors.length > 0 ? <VendorReports q={q} period={period} onOpen={openFromList} /> : <>
          {vendors.length > 0 && <OwedSummary rows={rows} month={month} onOpen={openFromList} />}
          <section aria-label="Vendors" className={card}>
            {vendors.length > 0 && <div className="flex flex-col gap-x-3 gap-y-1 px-3 py-3 lg:flex-row lg:items-center">
              <Chips label="Balance" value={filter} onChange={setFilter} options={[['all', 'All', counts.all], ['owing', 'You owe', counts.owing], ...(counts.ahead || filter === 'ahead' ? [['ahead', 'Paid ahead', counts.ahead]] : []), ['settled', 'Settled', counts.settled]]} />
              <DropdownMenu>
                <DropdownMenuTrigger render={<button type="button" className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-full px-3 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:ml-auto"><ArrowDownWideNarrow size={15} aria-hidden="true" />{SORTS.find(([k]) => k === sort)[1]}<ChevronDown size={14} className="opacity-70" aria-hidden="true" /></button>} />
                <DropdownMenuContent align="end" className="w-52">{SORTS.map(([k, l]) => <DropdownMenuItem key={k} onClick={() => setSort(k)} className="h-9 px-2.5"><span className={cn('flex-1', sort === k && 'font-semibold')}>{l}</span>{sort === k && <Check aria-hidden="true" />}</DropdownMenuItem>)}</DropdownMenuContent>
              </DropdownMenu>
            </div>}
            <VendorList rows={listed} shown={shown} onMore={() => setShown((n) => n + 60)} on={on} empty={vendors.length
              ? <Nothing icon={SearchX} title="No vendors found" action={<button type="button" onClick={() => { setSearch(''); setFilter('all'); }} className={outline}>Show all vendors</button>}>{search.trim() ? `Nothing matches “${search.trim()}”.` : 'No vendor fits this filter.'}</Nothing>
              : <Nothing icon={Truck} title="Who do you buy from?" action={<button type="button" onClick={() => setForm({})} className={primary}><Plus size={17} /> Add a vendor</button>}>Add the people you buy stock from to follow what you bought, paid and still owe.</Nothing>} />
          </section>
        </>}
      </>}

      <VendorFormModal open={!!form} vendor={form} vendors={vendors} onSubmit={saveVendor} onClose={() => setForm(null)} />
      <PayVendor account={payAccount} vendor={paying} open={!!paying} onClose={() => setPaying(null)} />
      <Ask busy={busy} onClose={() => setRemoving(null)} onYes={doRemove} confirm={removing && {
        title: owesStill ? `${removing.name} isn’t settled yet` : `Delete ${removing.name}?`, blocked: owesStill, cta: 'Delete',
        body: owesStill ? `${removing.balance > 0 ? `You still owe them ${rs2(Math.round(removing.balance))}.` : `You have paid ${rs2(Math.round(-removing.balance))} ahead.`} Settle it first, then you can delete them.` : 'Old purchases stay in your records. You can’t undo this.',
      }} />
    </div>
  );
}
