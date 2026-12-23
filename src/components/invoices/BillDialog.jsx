import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Ban, ChevronLeft, ChevronRight, ExternalLink, FileDown, Lock, MessageCircle, PencilLine, Printer, Undo2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TILL } from '@/components/sales/pos/OrderPanel';
import { rs2 } from '@/components/sales/pos/lines';
import { fmtDay, fmtTime } from '@/components/sales/saleActions';
import { useDataStore } from '@/store/dataStore';
import { customerBalances } from '@/lib/customerBalances';
import { cn } from '@/lib/utils';
import { TORN, money, netOf, stateWord } from './parts';

const METHOD = { cash: 'Cash', online: 'Online', cheque: 'Cheque', card: 'Card', credit: 'Udhaar', udhaar: 'Udhaar', bank_transfer: 'Bank transfer' };
const BADGE = { paid: 'bg-emerald-400/15 text-emerald-200', partial: 'bg-amber-300/15 text-amber-200', unpaid: 'bg-rose-400/20 text-rose-200', returned: 'bg-white/12 text-white/80', cancelled: 'bg-white/12 text-white/80' };

const round = 'inline-flex h-9 w-9 items-center justify-center rounded-full text-white/75 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-30 disabled:hover:bg-transparent';
const quiet = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45';

function Sum({ label, value, minus, strong, small }) {
  return (
    <div className={cn('flex justify-between gap-6', strong ? 'border-t border-border pt-2.5 text-[16px] font-semibold' : 'text-muted-foreground', small && 'text-[12.5px]')}>
      <dt>{label}</dt><dd className="tabular-nums">{minus && '− '}{rs2(value)}</dd>
    </div>
  );
}

/** What this customer owes across all their bills: the same figure as on the Customers page. */
function OwesInAll({ customer }) {
  const { list, historyLoaded } = useDataStore();
  const balance = useMemo(() => customerBalances({
    customers: [customer], sales: list('sale'), payments: list('customer_payment'), returns: list('sale_return'),
    khatas: list('customer_khata'), khataPayments: list('customer_khata_payment'), accountTxns: list('account_txn'), historyLoaded,
  })[0]?.balance || 0, [customer, list, historyLoaded]);
  return (
    <Link to={`/customers/${customer.id}`} className="mt-5 flex items-center justify-between gap-3 rounded-[16px] border border-border px-4 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-medium">{balance > 0.5 ? `${customer.name} owes in all` : balance < -0.5 ? `${customer.name} has credit with you` : `${customer.name} owes nothing`}</span>
        <span className="block text-[12.5px] text-muted-foreground">Open customer account</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-semibold tabular-nums">{Math.abs(balance) > 0.5 && `Rs ${money(Math.abs(balance))}`}<ChevronRight size={16} className="text-muted-foreground" aria-hidden="true" /></span>
    </Link>
  );
}

export default function BillDialog({ row: r, open, onClose, onPrev, onNext, on, busy }) {
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === 'ArrowLeft') onPrev?.(); else if (e.key === 'ArrowRight') onNext?.(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onPrev, onNext]);
  if (!r) return null;

  const sale = r.kind === 'sale';
  const cancelled = r.state === 'cancelled';
  const locked = r.returned > 0;
  const method = METHOD[String(r.method).toLowerCase()] || r.method;
  const paidShare = cancelled || netOf(r) <= 0 ? 1 : Math.min(1, Math.max(0, 1 - r.remaining / netOf(r)));

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[660px]">
        <div className={cn('shrink-0 px-5 pb-7 pt-4 sm:px-7', TILL)} style={TORN}>
          <div className="flex items-center gap-1">
            <p className="mr-auto min-w-0 truncate text-[13.5px] font-medium text-white/75">{sale ? 'Sale' : 'Purchase'} <span className="tabular-nums text-white">{r.no}</span></p>
            <button type="button" onClick={onPrev} disabled={!onPrev} aria-label="Newer bill" title="Newer bill" className={round}><ChevronLeft size={18} /></button>
            <button type="button" onClick={onNext} disabled={!onNext} aria-label="Older bill" title="Older bill" className={round}><ChevronRight size={18} /></button>
            <button type="button" onClick={onClose} aria-label="Close" className={cn(round, '-mr-2')}><X size={18} /></button>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 short:mt-1">
            <div className="min-w-0">
              <DialogTitle className="truncate text-[20px] font-semibold leading-tight tracking-tight">{r.party}</DialogTitle>
              <DialogDescription className="mt-1.5 text-[13px] text-white/75">
                {fmtDay(r.date)} at {fmtTime(r.date)}{r.raw?.created_by ? `, made by ${r.raw.created_by}` : ''}
              </DialogDescription>
            </div>
            <div className="sm:text-right">
              <p className={cn('text-[34px] font-semibold leading-none tracking-[-0.035em] tabular-nums', cancelled && 'text-white/55 line-through')}><span className="mr-1.5 text-[0.42em] font-normal tracking-normal text-white/65">Rs</span>{money(r.total)}</p>
              <p className="mt-2.5 flex gap-1.5 sm:justify-end">
                {r.raw?.edited_at && <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-[12px] font-medium text-white/80">Edited</span>}
                <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', BADGE[r.state])}>{stateWord(r.state)}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 sm:px-7">
          {r.lines.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">The items on this bill haven’t reached the web yet.</p> : (
            <ul className="divide-y divide-dashed divide-border">
              {r.lines.map((it) => (
                <li key={it.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium leading-snug">{it.product_name}</p>
                    <p className="mt-0.5 text-[12.5px] tabular-nums text-muted-foreground">
                      {it.view.qty} × {it.view.rate}
                      {sale && !it.product_id && <span title="Typed by hand, so no stock was taken" className="ml-2 text-violet-700 dark:text-violet-300">Custom item</span>}
                      {it.batch_no && <span className="ml-2">Batch {it.batch_no}</span>}
                      {it.returnedQty > 0 && <span className="ml-2 text-amber-800 dark:text-amber-400">{it.view.returned} returned</span>}
                    </p>
                  </div>
                  <p className="shrink-0 text-[14px] font-semibold tabular-nums">{rs2(it.view.amount)}</p>
                </li>
              ))}
            </ul>
          )}

          <dl className="ml-auto mt-3 grid w-full gap-2 text-[13.5px] sm:max-w-[320px]">
            {r.discount > 0 && <><Sum label="Subtotal" value={r.subtotal} /><Sum label="Discount" value={r.discount} minus /></>}
            <Sum label="Total" value={r.total} strong />
            {r.returned > 0 && <Sum label="Returned" value={r.returned} minus />}
            {r.refunded > 0 && <Sum label="Cash given back" value={r.refunded} small />}
            {r.writeOff > 0 && <Sum label="Written off" value={r.writeOff} minus />}
          </dl>

          {!cancelled && (
            <div className="mt-5 rounded-[18px] bg-muted/60 px-4 py-3.5">
              <div className="flex items-end justify-between gap-4">
                <div><p className="text-[12.5px] text-muted-foreground">Paid{sale && method && method !== 'Udhaar' && r.paid > 0 ? ` (${String(method).toLowerCase()})` : ''}</p><p className="text-[16px] font-semibold tabular-nums">{rs2(r.paid)}</p></div>
                <div className="text-right"><p className="text-[12.5px] text-muted-foreground">Still owed</p><p className={cn('text-[16px] font-semibold tabular-nums', r.remaining > 0.5 && 'text-amber-800 dark:text-amber-400')}>{r.remaining > 0.5 ? rs2(r.remaining) : 'Nothing'}</p></div>
              </div>
              <div className={cn('mt-3 h-2 overflow-hidden rounded-full', r.remaining > 0.5 ? 'bg-amber-400 dark:bg-amber-500' : 'bg-emerald-500')} aria-hidden="true">
                {r.remaining > 0.5 && <div className="h-full bg-emerald-500" style={{ width: `${paidShare * 100}%` }} />}
              </div>
            </div>
          )}
          {cancelled && <p className="mt-5 rounded-[18px] bg-muted/60 px-4 py-3.5 text-[13px] text-muted-foreground">This bill was cancelled. Its stock went back and it doesn’t count in sales.</p>}
          {sale && r.customer && open && <OwesInAll customer={r.customer} />}
          {!cancelled && locked && <p className="mt-4 flex items-center gap-2 text-[12.5px] text-muted-foreground"><Lock size={13} className="shrink-0" aria-hidden="true" /> {sale ? 'Items came back on this bill, so it can’t be edited any more.' : 'Items from this purchase went back, so it can’t be edited any more.'}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-border/70 px-4 py-3 sm:px-5">
          {sale ? <>
            {!cancelled && <div className="flex w-full gap-1 sm:w-auto">
              <button type="button" onClick={() => on.giveBack(r)} disabled={busy || r.state === 'returned' || !r.lines.length} className={cn(quiet, 'flex-1 hover:bg-muted')}><Undo2 size={16} /> Return</button>
              <button type="button" onClick={() => on.edit(r)} disabled={busy || locked || !r.lines.length} className={cn(quiet, 'flex-1 hover:bg-muted')}><PencilLine size={16} /> Edit</button>
              <button type="button" onClick={() => on.cancel(r)} disabled={busy} className={cn(quiet, 'flex-1 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400')}><Ban size={16} /> Cancel</button>
            </div>}
            <div className="flex w-full gap-1.5 sm:ml-auto sm:w-auto">
              {r.phone && <button type="button" onClick={() => on.whatsapp(r)} aria-label="Send on WhatsApp" title="Send on WhatsApp" className={cn(quiet, 'w-11 border border-border px-0 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400')}><MessageCircle size={17} /></button>}
              <button type="button" onClick={() => on.pdf(r)} className={cn(quiet, 'border border-border hover:bg-muted')}><FileDown size={16} /> PDF</button>
              <button type="button" onClick={() => on.print(r)} className={cn(quiet, 'flex-1 bg-gradient-to-br from-sky-500 to-blue-600 px-5 font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.9)] hover:brightness-[1.07] sm:flex-none')}><Printer size={16} /> Print</button>
            </div>
          </> : <>
            {!cancelled && <button type="button" onClick={() => on.editPurchase(r)} disabled={locked || !r.lines.length} className={cn(quiet, 'hover:bg-muted')}><PencilLine size={16} /> Edit items</button>}
            <Link to="/purchases" className={cn(quiet, 'ml-auto border border-border hover:bg-muted')}><ExternalLink size={16} /> Open in Purchases</Link>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
