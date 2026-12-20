import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronRight, FileDown, MessageCircle, NotebookPen, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Rs } from '@/components/dashboard/parts';
import { rs2 } from '@/components/sales/pos/lines';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { localStamp } from '@/lib/customerAccount';
import { isCancelled } from '@/lib/ledger';
import { purchaseNo } from '@/lib/vendorAccount';
import { buildCustomBillPayment, buildDeleteCustomBill, buildDeleteCustomBillPayment, customBillPayments } from '@/lib/vendorCustomBills';
import { cn } from '@/lib/utils';
import PayDialog from './PayDialog';
import { customBillPaper, customBillsPaper, savePaper, shopName, whatsApp } from './papers';
import { Ask, BADGE, Chips, Fact, Nothing, PaidBar, Paper, VendorTile, card, danger, day, dayTime, field, num, outline, primary, ts } from './parts';
import { useVendorData } from './useVendorData';

const stateOf = (k) => (k.remaining <= 0.5 ? 'paid' : k.paid + (k.credit || 0) > 0.5 ? 'partial' : 'unpaid');
const WORD = { paid: 'Paid', partial: 'Part paid', unpaid: 'Unpaid' };

/** Money you owe a vendor that didn’t come from a purchase: an old balance, a loan, transport. */
export function NewCustomBill({ open, vendor, vendors, onClose, onCreated }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[460px]">
        <NewForm vendor={vendor} vendors={vendors} onClose={onClose} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}
function NewForm({ vendor, vendors, onClose, onCreated }) {
  const { list, pushEntity } = useDataStore(); const { showToast } = useToast();
  const [f, setF] = useState({ vendor_id: vendor ? String(vendor.id) : '', title: '', amount: '', notes: '', purchase_id: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setError(''); setF((x) => ({ ...x, [k]: e.target.value, ...(k === 'vendor_id' ? { purchase_id: '' } : {}) })); };
  const all = list('purchase');
  const mine = useMemo(() => all.filter((p) => String(p.vendor_id) === f.vendor_id && !isCancelled(p)).sort((a, b) => ts(b.date_created) - ts(a.date_created)).slice(0, 100), [all, f.vendor_id]);
  const save = async (e) => {
    e.preventDefault(); if (busy) return;
    const amount = num(f.amount.replace(/,/g, ''));
    if (!f.vendor_id) { setError('Choose the vendor.'); return; }
    if (!f.title.trim()) { setError('Say what it is for.'); return; }
    if (!(amount > 0)) { setError('Enter the amount.'); return; }
    setBusy(true);
    try {
      const made = await pushEntity('vendor_khata', 'create', { vendor_id: vendor ? vendor.id : vendors.find((v) => String(v.id) === f.vendor_id).id, title: f.title.trim(), total_amount: amount, notes: f.notes.trim() || null, purchase_id: f.purchase_id ? Number(f.purchase_id) : null, status: 'open', date_created: localStamp() });
      showToast('Custom bill added'); onCreated?.(made); onClose();
    } catch (err) { setError(err?.message || 'Could not save the bill. Try again.'); setBusy(false); }
  };
  const label = (text, optional) => <span className="mb-1.5 block text-[13px] font-medium">{text}{optional && <span className="font-normal text-muted-foreground"> (if you like)</span>}</span>;
  return (
    <form onSubmit={save} className="flex min-h-0 flex-col">
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 py-4 pl-6 pr-3">
        <div><DialogTitle className="text-[18px] font-semibold tracking-tight">New custom bill</DialogTitle><DialogDescription className="mt-0.5 text-[13px]">{vendor ? `Something you owe ${vendor.name} that wasn’t a purchase` : 'Something you owe that wasn’t a purchase'}</DialogDescription></div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {!vendor && <label className="block">{label('Vendor')}<select value={f.vendor_id} onChange={set('vendor_id')} className={cn(field, '[&>option]:bg-popover')}><option value="">Choose a vendor</option>{[...vendors].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).map((v) => <option key={v.id} value={String(v.id)}>{v.name}</option>)}</select></label>}
        <label className="block">{label('What is it for?')}<input autoFocus={!!vendor} value={f.title} onChange={set('title')} maxLength={150} placeholder="Old balance, transport, advance stock" className={field} /></label>
        <label className="block">{label('Amount')}<input inputMode="decimal" value={f.amount} onChange={(e) => set('amount')({ target: { value: e.target.value.replace(/[^0-9.,]/g, '') } })} placeholder="Rs" className={cn(field, 'text-[17px] font-semibold tabular-nums')} /></label>
        <label className="block">{label('Note', true)}<input value={f.notes} onChange={set('notes')} maxLength={300} className={field} /></label>
        {mine.length > 0 && <label className="block">{label('Belongs to a purchase', true)}<select value={f.purchase_id} onChange={set('purchase_id')} className={cn(field, '[&>option]:bg-popover')}><option value="">No purchase</option>{mine.map((p) => <option key={p.id} value={p.id}>{purchaseNo(p)}, {day(p.date_created)}, {rs2(p.grand_total ?? p.total)}</option>)}</select>
          {f.purchase_id && <span className="mt-1.5 block text-[12.5px] text-muted-foreground">Paying this bill will also count as paying that purchase.</span>}</label>}
        {error && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-400">{error}</p>}
      </div>
      <div className="shrink-0 border-t border-border/70 px-6 py-3.5"><button type="submit" disabled={busy} className={cn(primary, 'h-12 w-full rounded-[16px] text-[15px]')}>{busy ? 'Saving…' : 'Add custom bill'}</button></div>
    </form>
  );
}

/** One custom bill: what is left, its payments, and everything you can do with it. */
export function CustomBillWindow({ bill, vendor, open, onClose }) {
  const { list, pushBatch, nextId } = useDataStore(); const { showToast } = useToast();
  const [paying, setPaying] = useState(false); const [confirm, setConfirm] = useState(null); const [busy, setBusy] = useState(false);
  const khataPayments = list('vendor_khata_payment'); const purchases = list('purchase'); const accountTxns = list('account_txn');
  useEffect(() => { if (!open) { setPaying(false); setConfirm(null); } }, [open]);
  if (!bill || !vendor) return null;
  const payments = customBillPayments(bill, khataPayments).sort((a, b) => ts(b.date_created) - ts(a.date_created));
  const state = stateOf(bill); const linked = bill.purchase_id && purchases.find((p) => String(p.id) === String(bill.purchase_id));
  const shop = shopName(list('settings')?.[0]);
  const run = async () => { setBusy(true); try { await confirm.action(); setConfirm(null); } catch (e) { showToast(e?.message || 'That didn’t work. Try again.', 'error'); } finally { setBusy(false); } };

  const askPayment = (p) => setConfirm({
    title: `Delete this payment of ${rs2(p.amount)}?`, body: 'The bill goes back up by this amount, and the money goes back into the account it came from.', cta: 'Delete payment',
    action: async () => { await pushBatch(buildDeleteCustomBillPayment({ payment: p, bill, payments: khataPayments, accountTxns })); showToast('Payment deleted'); },
  });
  const askBill = () => setConfirm({
    title: 'Delete this custom bill?', body: payments.length ? `Its ${payments.length === 1 ? 'payment is' : `${payments.length} payments are`} deleted too, and that money goes back into your accounts. Payments that also paid a purchase stay. You can’t undo this.` : 'You can’t undo this.', cta: 'Delete bill',
    action: async () => { await pushBatch(buildDeleteCustomBill({ bill, payments: khataPayments, vendorPayments: list('vendor_payment'), accountTxns })); showToast('Custom bill deleted'); onClose(); },
  });
  const pdf = async () => { try { await savePaper(customBillPaper({ shop, vendor, bill, payments }), `Custom bill ${vendor.name}`); } catch { showToast('Could not make the PDF. Try again.', 'error'); } };
  const send = () => whatsApp(vendor.phone, [`*${shop}*`, `Custom bill: ${bill.title}`, day(bill.date_created || bill.created_at), '', `Total: ${rs2(bill.total_amount)}`, `Paid: ${rs2(bill.paid + (bill.credit || 0))}`, bill.remaining > 0.5 ? `*Left to pay: ${rs2(bill.remaining)}*` : '*Fully paid*']);

  return (
    <>
      <Paper open={open && !paying && !confirm} onClose={onClose} kind="Custom bill" title={bill.title || 'Custom bill'} sub={`${vendor.name}, ${day(bill.date_created || bill.created_at)}`} amount={bill.total_amount} badge={WORD[state]} badgeTone={BADGE[state]}
        footer={<>
          <button type="button" onClick={askBill} className={danger}><Trash2 size={16} /> Delete</button>
          <div className="ml-auto flex gap-1.5">
            {vendor.phone && <button type="button" onClick={send} aria-label="Send on WhatsApp" title="Send on WhatsApp" className={cn(outline, 'w-11 px-0 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400')}><MessageCircle size={17} /></button>}
            <button type="button" onClick={pdf} className={outline}><FileDown size={16} /> PDF</button>
            {bill.remaining > 0.5 && <button type="button" onClick={() => setPaying(true)} className={primary}><ArrowUpRight size={16} /> Pay</button>}
          </div>
        </>}>
        {(bill.notes || linked) && <dl className="divide-y divide-dashed divide-border">{bill.notes && <Fact label="Note">{bill.notes}</Fact>}{linked && <Fact label="For purchase">{purchaseNo(linked)}</Fact>}</dl>}
        <PaidBar paid={bill.paid + (bill.credit || 0)} left={bill.remaining}>{bill.credit > 0.5 && <p className="mt-2.5 text-[12.5px] text-muted-foreground">{rs2(bill.credit)} of this came from money you paid {vendor.name} without choosing a bill.</p>}</PaidBar>
        <h3 className="mt-6 text-[14px] font-semibold">Payments</h3>
        {payments.length === 0 ? <p className="mt-1.5 text-[13px] text-muted-foreground">No payment has been made on this bill itself.</p> : (
          <ul className="mt-1 divide-y divide-border/50">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold tabular-nums">{rs2(p.amount)}</span><span className="block truncate text-[12.5px] text-muted-foreground">{dayTime(p.date_created)}{p.note && `, ${p.note}`}</span></span>
                <button type="button" onClick={() => askPayment(p)} aria-label={`Delete payment of ${rs2(p.amount)}`} title="Delete payment" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-rose-500/10 hover:text-rose-700 focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-rose-400"><Trash2 size={16} /></button></li>
            ))}
          </ul>
        )}
      </Paper>
      <PayDialog open={open && paying} onClose={() => setPaying(false)} title="Pay custom bill" name={`${bill.title}, ${vendor.name}`} due={bill.remaining} hint="Left to pay" capped
        onSave={async ({ amount, accountId, note }) => { await pushBatch(buildCustomBillPayment({ bill, amount, note, accountId, purchases, nextId })); showToast(`${rs2(amount)} paid on ${bill.title}`); }} />
      <Ask confirm={open ? confirm : null} busy={busy} onClose={() => setConfirm(null)} onYes={run} />
    </>
  );
}

export function CustomBillRow({ bill, vendor, onOpen }) {
  const paid = bill.paid + (bill.credit || 0); const left = bill.remaining; const share = num(bill.total_amount) > 0 ? Math.min(1, paid / num(bill.total_amount)) : 1;
  return (
    <li><button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5">
      {vendor && <VendorTile name={vendor.name} />}
      <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{vendor ? vendor.name : bill.title || 'Custom bill'}</span><span className="block truncate text-[12.5px] text-muted-foreground">{vendor ? `${bill.title || 'Custom bill'}, ` : ''}{day(bill.date_created || bill.created_at)}</span></span>
      <span className="hidden w-[132px] shrink-0 sm:block"><span className="block h-1.5 overflow-hidden rounded-full bg-amber-400 dark:bg-amber-500" aria-hidden="true"><span className="block h-full bg-emerald-500" style={{ width: `${left <= 0.5 ? 100 : share * 100}%` }} /></span><span className="mt-1 block text-[12px] tabular-nums text-muted-foreground">{left <= 0.5 ? 'Fully paid' : paid > 0.5 ? `${rs2(paid)} paid` : 'Nothing paid yet'}</span></span>
      <span className="w-[112px] shrink-0 text-right"><span className={cn('block text-[14.5px] font-semibold tabular-nums', left <= 0.5 && 'font-medium text-muted-foreground')}>{left <= 0.5 ? 'Paid' : rs2(left)}</span><span className="block text-[12px] tabular-nums text-muted-foreground">of {rs2(bill.total_amount)}</span></span>
      <ChevronRight size={16} className="hidden shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
    </button></li>
  );
}

/** Every vendor’s custom bills in one list. */
export default function AllCustomBills({ q }) {
  const { vendors, khatas, accountOf } = useVendorData(); const { list } = useDataStore(); const { showToast } = useToast();
  const [show, setShow] = useState('open'); const [openId, setOpenId] = useState(null); const [adding, setAdding] = useState(false); const [shown, setShown] = useState(40);
  const rows = useMemo(() => {
    const have = new Set(khatas.map((k) => String(k.vendor_id)));
    return vendors.filter((v) => have.has(String(v.id))).flatMap((vendor) => accountOf(vendor).customBills.map((k) => ({ ...k, vendor }))).sort((a, b) => ts(b.date_created || b.created_at) - ts(a.date_created || a.created_at));
  }, [vendors, khatas, accountOf]);
  const hits = q ? rows.filter((k) => `${k.vendor.name} ${k.vendor.phone || ''} ${k.title || ''} ${k.notes || ''}`.toLowerCase().includes(q)) : rows;
  const groups = { open: hits.filter((k) => k.remaining > 0.5), paid: hits.filter((k) => k.remaining <= 0.5), all: hits };
  const view = groups[show]; const owed = rows.filter((k) => k.remaining > 0.5); const open = rows.find((k) => String(k.id) === String(openId));
  const pdf = async () => { try { await savePaper(customBillsPaper({ shop: shopName(list('settings')?.[0]), rows: view, title: show === 'open' ? 'Custom bills to pay' : 'Custom bills' }), 'Custom bills'); } catch { showToast('Could not make the PDF. Try again.', 'error'); } };

  return (
    <>
      <section className={cn(card, 'flex flex-wrap items-end justify-between gap-x-8 gap-y-4 px-4 py-4 sm:px-6 sm:py-5')} aria-label="Custom bills you owe">
        <div><h2 className="text-[14px] font-semibold">Left to pay on custom bills</h2><Rs value={owed.reduce((s, k) => s + k.remaining, 0)} className="mt-1 block text-[clamp(26px,3.4vw,36px)] font-semibold leading-tight tracking-[-0.035em]" />
          <p className="mt-1 text-[12.5px] text-muted-foreground">{owed.length ? `${owed.length.toLocaleString('en-PK')} open bill${owed.length === 1 ? '' : 's'}, for things that weren’t purchases` : 'Old balances, transport and anything else that wasn’t a purchase'}</p></div>
        <div className="flex w-full gap-2 sm:w-auto"><button type="button" onClick={pdf} disabled={!view.length} className={cn(outline, 'flex-1 sm:flex-none')}><FileDown size={17} /> PDF</button><button type="button" onClick={() => setAdding(true)} disabled={!vendors.length} className={cn(primary, 'flex-1 sm:flex-none')}><Plus size={17} /> New custom bill</button></div>
      </section>
      <section className={card} aria-label="Custom bills">
        {rows.length === 0 ? <Nothing icon={NotebookPen} title="No custom bills yet" action={vendors.length ? <button type="button" onClick={() => setAdding(true)} className={outline}><Plus size={16} /> New custom bill</button> : null}>Use one when you owe a vendor for something that wasn’t a purchase, like an old balance.</Nothing> : <>
          <div className="px-3 py-3"><Chips label="Show" value={show} onChange={(k) => { setShow(k); setShown(40); }} options={[['open', 'To pay', groups.open.length], ['paid', 'Paid', groups.paid.length], ['all', 'All', groups.all.length]]} /></div>
          {view.length === 0 ? <div className="border-t border-border/50"><Nothing icon={NotebookPen} title={q ? 'No custom bills found' : show === 'paid' ? 'None paid yet' : 'Everything is paid'}>{q ? 'Try another name.' : undefined}</Nothing></div>
            : <ul className="divide-y divide-border/45 border-t border-border/50">{view.slice(0, shown).map((k) => <CustomBillRow key={k.id} bill={k} vendor={k.vendor} onOpen={() => setOpenId(k.id)} />)}</ul>}
          {view.length > shown && <button type="button" onClick={() => setShown((n) => n + 60)} className="w-full border-t border-border/50 py-3 text-[13px] font-medium text-muted-foreground outline-none hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">Show more of {view.length.toLocaleString('en-PK')}</button>}
        </>}
      </section>
      <CustomBillWindow bill={open} vendor={open?.vendor} open={!!open} onClose={() => setOpenId(null)} />
      <NewCustomBill open={adding} vendors={vendors} onClose={() => setAdding(false)} onCreated={(b) => setOpenId(b?.id)} />
    </>
  );
}
