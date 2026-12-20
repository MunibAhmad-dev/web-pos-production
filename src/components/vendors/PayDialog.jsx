import { useMemo, useState } from 'react';
import { Check, Landmark, Wallet, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { TILL } from '@/components/sales/pos/OrderPanel';
import { rs2 } from '@/components/sales/pos/lines';
import { useDataStore } from '@/store/dataStore';
import { useToast } from '@/context/ToastContext';
import { buildVendorPaymentEvents, planVendorPayment } from '@/lib/vendorAccount';
import { cn } from '@/lib/utils';
import { field, primary } from './parts';

/** Money out of the till or the bank: how much, from where, and what it pays off. */
function Pay({ title, name, due, hint, plan, capped, onSave, onClose }) {
  const { list } = useDataStore(); const accounts = list('account');
  const [amount, setAmount] = useState(due > 0.5 ? String(Math.round(due)) : '');
  const [accountId, setAccountId] = useState(() => String((accounts.find((a) => Number(a.is_default) === 1) || accounts.find((a) => a.type !== 'bank') || accounts[0])?.id ?? ''));
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [sure, setSure] = useState(false); // paying more than is owed takes a second, deliberate press
  const amt = Math.max(0, Number(amount) || 0);
  const preview = useMemo(() => (plan && amt > 0 ? plan(amt) : { allocations: [], advance: 0 }), [plan, amt]);
  const change = (v) => { setAmount(v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')); setSure(false); setError(''); };

  const save = async () => {
    if (busy) return;
    if (!(amt > 0)) { setError('Enter the amount.'); return; }
    if (amt > 99_999_999) { setError('That amount is too large.'); return; }
    if (accounts.length && !accountId) { setError('Choose where the money comes from.'); return; }
    if (capped && amt > due + 0.5) { setError(`Only ${rs2(due)} is left on this bill.`); return; }
    if (preview.advance > 0.5 && !sure) { setSure(true); setError(`That is ${rs2(preview.advance)} more than you owe. Check the amount, or press again to pay ahead.`); return; }
    setBusy(true);
    try { await onSave({ amount: capped ? Math.min(amt, due) : amt, accountId, note }); onClose(); }
    catch (e) { setError(e?.message || 'Could not save the payment. Try again.'); setBusy(false); }
  };

  return (
    <>
      <div className={cn('shrink-0 px-5 pb-5 pt-4 sm:px-6', TILL)}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><DialogTitle className="truncate text-[18px] font-semibold tracking-tight">{title}</DialogTitle><DialogDescription className="mt-0.5 truncate text-[13px] text-white/75">{name}</DialogDescription></div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300"><X size={18} /></button>
        </div>
        <label className="mt-4 flex items-baseline gap-2 border-b border-white/25 pb-2 transition-colors focus-within:border-sky-300 short:mt-2">
          <span className="text-[17px] text-white/65">Rs</span>
          <input autoFocus inputMode="decimal" aria-label="Amount" placeholder="0" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => change(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()}
            className="w-full min-w-0 bg-transparent text-[38px] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white outline-none placeholder:text-white/35" />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-white/75">
          <span className="mr-auto tabular-nums">{due > 0.5 ? `${hint || 'You owe'} ${rs2(due)}` : 'You owe nothing right now'}</span>
          {due > 0.5 && [['All of it', due], ['Half', due / 2]].map(([l, v]) => <button key={l} type="button" onClick={() => change(String(Math.round(v)))} className="h-8 rounded-full bg-white/10 px-3 font-medium text-white outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-sky-300">{l}</button>)}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {accounts.length > 0 && (
          <fieldset><legend className="mb-2 text-[13px] font-medium">Pay from</legend>
            <div className="grid grid-cols-2 gap-2">
              {accounts.map((a) => {
                const on = String(a.id) === String(accountId); const Icon = a.type === 'bank' ? Landmark : Wallet;
                return (
                  <label key={a.id} className={cn('flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border px-3 py-3 text-[13.5px] font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', on ? 'border-primary bg-primary/[0.06] ring-1 ring-primary' : 'border-border hover:bg-muted/50')}>
                    <input type="radio" name="pay-from" className="sr-only" checked={on} onChange={() => setAccountId(String(a.id))} />
                    <Icon size={17} className={cn('shrink-0', on ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" /><span className="truncate">{a.name}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        <label className="block"><span className="mb-2 block text-[13px] font-medium">Note <span className="font-normal text-muted-foreground">(if you like)</span></span>
          <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} maxLength={200} placeholder="Cheque number, who collected it" className={field} /></label>
        {(preview.allocations.length > 0 || preview.advance > 0) && (
          <div className="rounded-[18px] bg-muted/60 px-4 py-3">
            <p className="text-[12.5px] text-muted-foreground">This pays the oldest bills first</p>
            <ul className="mt-1.5 divide-y divide-border/60">
              {preview.allocations.map((a) => (
                <li key={`${a.kind}-${a.id}`} className="flex items-center justify-between gap-4 py-2 text-[13.5px]">
                  <span className="min-w-0 truncate font-medium">{a.label}<span className="ml-2 font-normal text-muted-foreground">{a.clears ? 'cleared' : `${rs2(a.remaining - a.amount)} left`}</span></span><span className="shrink-0 tabular-nums">{rs2(a.amount)}</span>
                </li>
              ))}
              {preview.advance > 0 && <li className="flex items-center justify-between gap-4 py-2 text-[13.5px] font-medium text-emerald-700 dark:text-emerald-400"><span>Paid ahead</span><span className="tabular-nums">{rs2(preview.advance)}</span></li>}
            </ul>
          </div>
        )}
      </div>
      <div className="shrink-0 border-t border-border/70 px-5 py-3.5 sm:px-6">
        {error && <p role="alert" className="mb-3 text-[13px] font-medium text-rose-700 dark:text-rose-400">{error}</p>}
        <button type="button" onClick={save} disabled={busy} className={cn(primary, 'h-12 w-full rounded-[16px] text-[15px]')}>{busy ? 'Saving…' : <><Check size={18} aria-hidden="true" /> {sure && preview.advance > 0.5 ? `Pay, with ${rs2(preview.advance)} ahead` : `Pay${amt > 0 ? ` ${rs2(amt)}` : ''}`}</>}</button>
      </div>
    </>
  );
}

export default function PayDialog({ open, onClose, ...props }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[460px]"><Pay onClose={onClose} {...props} /></DialogContent>
    </Dialog>
  );
}

/** Pay a vendor: spread over their open purchases and custom bills, oldest first (the desktop’s Smart Pay). */
export function PayVendor({ account, vendor, open, onClose }) {
  const { pushBatch, nextId } = useDataStore(); const { showToast } = useToast();
  if (!account || !vendor) return null;
  const { totalDue } = account.totals;
  return (
    <PayDialog open={open} onClose={onClose} title="Pay vendor" name={vendor.name} due={Math.max(0, totalDue)} plan={(amt) => planVendorPayment(account, amt)}
      onSave={async ({ amount, accountId, note }) => {
        const { events } = buildVendorPaymentEvents({ account, vendor, amount, note, accountId, nextId });
        await pushBatch(events);
        showToast(`${rs2(amount)} paid to ${vendor.name}`);
      }} />
  );
}
