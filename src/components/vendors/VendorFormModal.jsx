import { useState } from 'react';
import { X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { field, primary } from './parts';

const FIELDS = ['name', 'phone', 'email', 'address'];
const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^92/, '0');

function Form({ vendor, vendors, onSubmit, onClose }) {
  const editing = vendor?.id != null;
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, vendor?.[k] || ''])));
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setError(''); setF((x) => ({ ...x, [k]: e.target.value })); };
  const others = vendors.filter((v) => String(v.id) !== String(vendor?.id));
  const name = f.name.trim().toLowerCase(); const phone = digits(f.phone);
  const twin = others.find((v) => (name && String(v.name || '').trim().toLowerCase() === name) || (phone.length > 6 && digits(v.phone) === phone));
  const save = async (e) => {
    e.preventDefault(); if (busy) return;
    if (!name) { setError('Enter the vendor’s name.'); return; }
    setBusy(true);
    try { await onSubmit({ name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), address: f.address.trim() }); onClose(); }
    catch (err) { setError(err?.message || 'Could not save the vendor. Try again.'); setBusy(false); }
  };
  const row = (k, label, props) => <label className="block"><span className="mb-1.5 block text-[13px] font-medium">{label}</span><input value={f[k]} onChange={set(k)} autoComplete="off" className={field} {...props} /></label>;
  return (
    <form onSubmit={save} className="flex min-h-0 flex-col">
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 py-4 pl-6 pr-3">
        <div><DialogTitle className="text-[18px] font-semibold tracking-tight">{editing ? 'Edit vendor' : 'Add a vendor'}</DialogTitle><DialogDescription className="mt-0.5 text-[13px]">{editing ? 'Changes show everywhere, old bills too' : 'Someone you buy stock from'}</DialogDescription></div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {row('name', 'Name', { autoFocus: true, placeholder: 'Shah Traders', dir: 'auto' })}
        <div className="grid gap-4 sm:grid-cols-2">{row('phone', 'Phone', { inputMode: 'tel', placeholder: '0300 1234567' })}{row('email', 'Email', { type: 'email', placeholder: 'If they have one' })}</div>
        {row('address', 'Address', { placeholder: 'Shop, market, city', dir: 'auto' })}
        {twin && <p className="rounded-[14px] bg-amber-500/12 px-4 py-3 text-[13px] text-amber-900 dark:text-amber-300">You already have <b className="font-semibold">{twin.name}</b>{twin.phone ? ` (${twin.phone})` : ''}. Save only if this is someone else.</p>}
        {error && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-400">{error}</p>}
      </div>
      <div className="shrink-0 border-t border-border/70 px-6 py-3.5"><button type="submit" disabled={busy} className={cn(primary, 'h-12 w-full rounded-[16px] text-[15px]')}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add vendor'}</button></div>
    </form>
  );
}

export default function VendorFormModal({ open, vendor, vendors = [], onSubmit, onClose }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[480px]"><Form vendor={vendor} vendors={vendors} onSubmit={onSubmit} onClose={onClose} /></DialogContent>
    </Dialog>
  );
}
