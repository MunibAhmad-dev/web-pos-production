import { Ban, ChevronDown, FileDown, FileText, Lock, MessageCircle, MoreHorizontal, PencilLine, Printer, ShoppingBag, Truck, Undo2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { initials, toneOf } from '@/components/sales/pos/lines';
import { fmtTime } from '@/components/sales/saleActions';
import { cn } from '@/lib/utils';
import { State, dayKey, dayLabel, itemsText, money, netOf } from './parts';

const COLS = '@[620px]:grid-cols-[minmax(0,1fr)_118px_112px_36px] @[940px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_112px_118px_112px_36px]';

export function BillIcon({ row, className = 'h-10 w-10 rounded-[13px] text-[13px]' }) {
  const named = row.kind === 'sale' && row.customer;
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center font-semibold',
      named ? toneOf(row.party) : row.kind === 'purchase' ? 'bg-teal-500/12 text-teal-700 dark:text-teal-300' : 'bg-muted text-muted-foreground', className)}>
      {named ? initials(row.party) : row.kind === 'purchase' ? <Truck size={17} /> : <ShoppingBag size={17} />}
    </span>
  );
}

function Menu({ r, on }) {
  const off = r.state === 'cancelled';
  const locked = r.returned > 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={
        <button type="button" aria-label={`Actions for ${r.no}`} className="relative z-10 hidden h-9 w-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @[620px]:inline-flex">
          <MoreHorizontal size={17} />
        </button>
      } />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => on.open(r)} className="h-9 px-2.5"><FileText /> Open bill</DropdownMenuItem>
        {r.kind === 'sale' && <>
          <DropdownMenuItem onClick={() => on.print(r)} className="h-9 px-2.5"><Printer /> Print</DropdownMenuItem>
          <DropdownMenuItem onClick={() => on.pdf(r)} className="h-9 px-2.5"><FileDown /> Save as PDF</DropdownMenuItem>
          {r.phone && <DropdownMenuItem onClick={() => on.whatsapp(r)} className="h-9 px-2.5"><MessageCircle /> Send on WhatsApp</DropdownMenuItem>}
          {!off && <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={r.state === 'returned' || !r.lines.length} onClick={() => on.giveBack(r)} className="h-9 px-2.5"><Undo2 /> Return items</DropdownMenuItem>
            <DropdownMenuItem disabled={locked || !r.lines.length} onClick={() => on.edit(r)} className="h-9 px-2.5">{locked ? <Lock /> : <PencilLine />} Edit items</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => on.cancel(r)} className="h-9 px-2.5 dark:text-rose-400 dark:focus:text-rose-300"><Ban /> Cancel bill</DropdownMenuItem>
          </>}
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Row({ r, on }) {
  const off = r.state === 'cancelled' || r.state === 'returned';
  const by = r.raw?.created_by;
  const owes = r.remaining > 0.5 && r.state === 'partial';
  return (
    <li className={cn('group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 transition-colors hover:bg-muted/45 sm:px-5', COLS)}>
      <div className="flex min-w-0 items-center gap-3">
        <BillIcon row={r} className={cn('h-10 w-10 rounded-[13px] text-[13px]', off && 'opacity-55')} />
        <div className="min-w-0">
          {/* The whole row opens the bill; this button is what the keyboard lands on */}
          <button type="button" onClick={() => on.open(r)} className={cn('block max-w-full truncate text-left text-[14px] font-semibold outline-none after:absolute after:inset-0 focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring', off && 'text-muted-foreground')}>
            {r.party}<span className="sr-only">, open {r.no}</span>
          </button>
          <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[12.5px] tabular-nums text-muted-foreground">
            <span className="truncate">{r.no}</span><span className="shrink-0 @[940px]:hidden">{fmtTime(r.date)}</span>
            {r.raw?.edited_at && <span className="shrink-0 rounded-full bg-amber-500/12 px-1.5 text-[11.5px] font-medium text-amber-800 dark:text-amber-400">Edited</span>}
          </p>
        </div>
      </div>
      <p title={itemsText(r.lines)} className="hidden truncate text-[13px] text-foreground/70 @[940px]:block">{r.lines.length ? itemsText(r.lines) : <span className="text-muted-foreground">Items not loaded yet</span>}</p>
      <div className="hidden min-w-0 text-[12.5px] leading-snug @[940px]:block">
        <p className="tabular-nums text-foreground/80">{fmtTime(r.date)}</p>
        {by && <p className="truncate text-muted-foreground" title={`Made by ${by}`}>by {by}</p>}
      </div>
      <div className="hidden @[620px]:block">
        <State state={r.state} />
        {owes && <p className="pl-3 text-[12px] tabular-nums text-muted-foreground">Rs {money(r.remaining)} left</p>}
      </div>
      <div className="text-right">
        <p className={cn('whitespace-nowrap text-[14.5px] font-semibold tabular-nums tracking-tight', off && 'text-muted-foreground', r.state === 'cancelled' && 'line-through')}>
          <span className="mr-1 text-[11.5px] font-normal opacity-65">Rs</span>{money(r.state === 'cancelled' ? r.total : netOf(r))}
        </p>
        <State state={r.state} className="text-[12px] @[620px]:hidden" />
      </div>
      <Menu r={r} on={on} />
    </li>
  );
}

/** Bills under the day they were made, each day with its own total, like a shop's day book. */
export default function BillList({ rows, shown, onMore, on, empty }) {
  if (!rows.length) return empty;
  const days = new Map();
  for (const r of rows) {
    const k = dayKey(r.date);
    if (!days.has(k)) days.set(k, { label: dayLabel(r.date), n: 0, sale: 0, purchase: 0, rows: [] });
    const d = days.get(k); d.n += 1;
    if (r.state !== 'cancelled') d[r.kind] += r.total - r.returned;
  }
  for (const r of rows.slice(0, shown)) days.get(dayKey(r.date)).rows.push(r);
  return (
    <div className="@container">
      {[...days].filter(([, d]) => d.rows.length).map(([k, d]) => (
        <section key={k} aria-label={d.label}>
          <h3 className="flex flex-wrap items-baseline gap-x-2.5 border-y border-border/50 bg-muted/40 px-4 py-2.5 text-[13px] first:border-t-0 sm:px-5">
            <span className="font-semibold">{d.label}</span>
            <span className="text-muted-foreground">{d.n} bill{d.n === 1 ? '' : 's'}</span>
            <span className="flex w-full gap-4 tabular-nums sm:ml-auto sm:w-auto text-muted-foreground">
              {d.sale > 0.5 && <span>Sold <span className="font-semibold text-foreground">Rs {money(d.sale)}</span></span>}
              {d.purchase > 0.5 && <span>Bought <span className="font-semibold text-foreground">Rs {money(d.purchase)}</span></span>}
            </span>
          </h3>
          <ul className="divide-y divide-border/45">{d.rows.map((r) => <Row key={r.key} r={r} on={on} />)}</ul>
        </section>
      ))}
      {rows.length > shown && (
        <div className="flex items-center justify-center gap-3 border-t border-border/50 p-4">
          <button type="button" onClick={onMore} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown size={15} aria-hidden="true" /> Show {Math.min(50, rows.length - shown)} more
          </button>
          <span className="text-[12.5px] tabular-nums text-muted-foreground">{shown.toLocaleString('en-PK')} of {rows.length.toLocaleString('en-PK')}</span>
        </div>
      )}
    </div>
  );
}
