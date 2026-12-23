import { Check, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { rs2 } from '@/components/sales/pos/lines';
import { byExpiry, daysLeft, expiryDay, isExpired } from '@/lib/pharmacy';
import { cn } from '@/lib/utils';
import ExpiryMark from './ExpiryMark';

/** Which batch of a medicine to sell. Expired and empty ones are shown, so nobody wonders where they went, but can't be chosen. */
export default function BatchPicker({ product, lots, current, onPick, onClose }) {
  const rank = (l) => (isExpired(l) ? 1 : 0) + (Number(l.stock) > 0 ? 0 : 2);
  const rows = [...(lots || [])].sort((a, b) => rank(a) - rank(b) || byExpiry(a, b));
  const first = rows.find((l) => rank(l) === 0);
  return (
    <Dialog open={!!product} onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[460px]">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 py-4 pl-5 pr-3 sm:pl-6">
          <div className="min-w-0"><DialogTitle className="text-[18px] font-semibold tracking-tight">Choose a batch</DialogTitle><DialogDescription className="mt-0.5 truncate text-[13px]">{product?.name}</DialogDescription></div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4 sm:px-5">
          {rows.map((l) => {
            const off = rank(l) > 0; const on = String(l.id) === String(current); const price = Number(l.sale_price) > 0 ? l.sale_price : product?.price;
            return (
              <li key={l.id}>
                <button type="button" disabled={off} onClick={() => onPick(l)} aria-pressed={on}
                  className={cn('flex w-full items-center gap-4 rounded-[16px] border px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60', on ? 'border-primary bg-primary/[0.06] ring-1 ring-primary' : 'border-border enabled:hover:bg-muted/60')}>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate text-[14px] font-semibold">{l.batch_no || 'No batch number'}</span>
                      {l === first && rows.length > 1 && <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11.5px] font-medium leading-4 text-emerald-800 dark:text-emerald-300">Sell first</span>}
                      {on && <Check size={15} className="text-primary" aria-label="On the bill now" />}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">{l.expiry_date && <span className="tabular-nums">{expiryDay(l.expiry_date)}</span>}<ExpiryMark days={daysLeft(l.expiry_date)} /></span>
                  </span>
                  <span className="shrink-0 text-right"><span className="block text-[14px] font-semibold tabular-nums">{rs2(price)}</span><span className={cn('block text-[12.5px] tabular-nums', Number(l.stock) > 0 ? 'text-muted-foreground' : 'text-rose-700 dark:text-rose-400')}>{Number(l.stock) > 0 ? `${Number(l.stock).toLocaleString('en-PK')} left` : 'None left'}</span></span>
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
