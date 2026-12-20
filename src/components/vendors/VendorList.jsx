import { ArrowUpRight, ChevronDown, Eye, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Rs, plural } from '@/components/dashboard/parts';
import { rs2 } from '@/components/sales/pos/lines';
import { dayLabel } from '@/components/invoices/parts';
import { cn } from '@/lib/utils';
import { Owe, VendorTile, card, day } from './parts';

/* The same checked colours as "On your shelves" on the Products page; grey is everyone else. */
const FILL = ['bg-[#257de0] dark:bg-[#338ced]', 'bg-[#f47230] dark:bg-[#e76624]', 'bg-[#00b894] dark:bg-[#00a888]', 'bg-[#f2a600] dark:bg-[#d28e05]', 'bg-[#ee7fac] dark:bg-[#e24d8b]'];

/** What you owe everyone, and who most of it goes to. */
export function OwedSummary({ rows, month, onOpen }) {
  const owing = rows.filter((v) => v.balance > 0.5).sort((a, b) => b.balance - a.balance); const total = owing.reduce((s, v) => s + v.balance, 0);
  const ahead = rows.filter((v) => v.balance < -0.5).reduce((s, v) => s - v.balance, 0);
  const top = owing.slice(0, 5); const rest = owing.slice(5);
  const parts = [...top.map((v, i) => ({ key: v.id, v, label: v.name, value: v.balance, fill: FILL[i] })), ...(rest.length ? [{ key: 'rest', label: `${rest.length} more`, value: rest.reduce((s, v) => s + v.balance, 0), fill: 'bg-muted-foreground/35' }] : [])];
  return (
    <section aria-label="What you owe vendors" className={cn(card, 'px-4 py-4 sm:px-6 sm:py-5')}>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div><h2 className="text-[14px] font-semibold">You owe your vendors</h2><Rs value={total} className="mt-1 block text-[clamp(26px,3.4vw,36px)] font-semibold leading-tight tracking-[-0.035em]" />
          <p className="mt-1 text-[12.5px] text-muted-foreground">{owing.length ? `${plural(owing.length, 'vendor')} waiting for payment` : 'Everyone is paid'}</p></div>
        <dl className="flex flex-wrap gap-x-9 gap-y-3">
          {[['Bought in 30 days', month.bought], ['Paid in 30 days', month.paid], ...(ahead > 0.5 ? [['Paid ahead', ahead, 'text-emerald-700 dark:text-emerald-400']] : [])].map(([l, v, tone]) => <div key={l}><dt className="text-[12.5px] text-muted-foreground">{l}</dt><dd><Rs value={v} className={cn('mt-0.5 block text-[16px] font-semibold tracking-tight', tone)} /></dd></div>)}
        </dl>
      </div>
      {total > 0 && <>
        <div className="mt-4 flex h-9 gap-[2px] overflow-hidden rounded-[11px] short:h-6" aria-hidden="true">
          {parts.map((p) => <div key={p.key} title={`${p.label}: ${rs2(Math.round(p.value))}`} onClick={p.v ? () => onOpen(p.v) : undefined} className={cn('h-full min-w-[3px]', p.fill, p.v && 'cursor-pointer')} style={{ flexGrow: p.value, flexBasis: 0 }} />)}
        </div>
        <ul className="-mx-2 mt-2.5 flex gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-wrap">
          {parts.map((p) => {
            const body = <><span className="flex max-w-[180px] items-center gap-1.5 text-[12.5px] text-muted-foreground"><span className={cn('h-2 w-2 shrink-0 rounded-full', p.fill)} aria-hidden="true" /><span className="truncate">{p.label}</span></span><span className="mt-0.5 block whitespace-nowrap text-[13.5px] font-semibold tabular-nums">{rs2(Math.round(p.value))}</span></>;
            return <li key={p.key} className="shrink-0">{p.v ? <button type="button" onClick={() => onOpen(p.v)} title={`Open ${p.label}`} className="rounded-[12px] px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">{body}</button> : <div className="px-2.5 py-1.5">{body}</div>}</li>;
          })}
        </ul>
      </>}
    </section>
  );
}

const COLS = '@[640px]:grid-cols-[minmax(0,1fr)_128px_88px_36px] @[860px]:grid-cols-[minmax(0,1fr)_132px_132px_140px_88px_36px]';
const last = (v) => (v.last ? (Date.now() - v.last < 7 * 864e5 ? dayLabel(new Date(v.last).toISOString()) : day(new Date(v.last))) : 'Nothing bought yet');

function Row({ v, on }) {
  return (
    <li className={cn('relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 transition-colors hover:bg-muted/45 sm:px-5', COLS)}>
      <div className="flex min-w-0 items-center gap-3">
        <VendorTile name={v.name} className="h-11 w-11 rounded-[14px] text-[14px]" />
        <div className="min-w-0">
          <button type="button" onClick={() => on.open(v)} className="block max-w-full truncate text-left text-[14.5px] font-semibold outline-none after:absolute after:inset-0 focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{v.name || 'No name'}</button>
          <p className="mt-0.5 flex min-w-0 gap-x-2.5 text-[12.5px] text-muted-foreground">{v.phone && <span className="shrink-0 tabular-nums">{v.phone}</span>}{v.address ? <span className="truncate">{v.address}</span> : !v.phone && <span>No phone yet</span>}</p>
        </div>
      </div>
      <span className="hidden text-[13px] text-muted-foreground @[860px]:block">{last(v)}</span>
      <span className="hidden text-right text-[13.5px] tabular-nums text-muted-foreground @[860px]:block">{v.purchased > 0 ? rs2(Math.round(v.purchased)) : ''}</span>
      <Owe value={v.balance} className="text-right text-[15px] font-semibold tracking-tight" />
      <div className="hidden justify-self-end @[640px]:block">{v.balance > 0.5 && <button type="button" onClick={() => on.pay(v)} aria-label={`Pay ${v.name}`} className="relative z-10 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[13px] font-semibold outline-none transition-colors hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-ring">Pay</button>}</div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" aria-label={`Actions for ${v.name}`} className="relative z-10 hidden h-9 w-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @[640px]:inline-flex"><MoreHorizontal size={17} /></button>} />
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => on.open(v)} className="h-9 px-2.5"><Eye /> Open</DropdownMenuItem>
          <DropdownMenuItem onClick={() => on.pay(v)} className="h-9 px-2.5"><ArrowUpRight /> Pay</DropdownMenuItem>
          <DropdownMenuItem onClick={() => on.edit(v)} className="h-9 px-2.5"><PencilLine /> Edit</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => on.remove(v)} className="h-9 px-2.5 dark:text-rose-400 dark:focus:text-rose-300"><Trash2 /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export default function VendorList({ rows, shown, onMore, on, empty }) {
  if (!rows.length) return <div className="border-t border-border/50">{empty}</div>;
  return (
    <div className="@container">
      <div className={cn('hidden gap-x-4 border-y border-border/50 bg-muted/40 px-5 py-2 text-[12.5px] text-muted-foreground @[640px]:grid', COLS)} aria-hidden="true"><span className="pl-[56px]">Vendor</span><span className="hidden @[860px]:block">Last purchase</span><span className="hidden text-right @[860px]:block">Bought so far</span><span className="text-right">You owe</span><span /><span /></div>
      <ul className="divide-y divide-border/45 border-t border-border/50 @[640px]:border-t-0">{rows.slice(0, shown).map((v) => <Row key={v.id} v={v} on={on} />)}</ul>
      {rows.length > shown && <div className="flex items-center justify-center gap-3 border-t border-border/50 p-4"><button type="button" onClick={onMore} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ChevronDown size={15} aria-hidden="true" /> Show {Math.min(60, rows.length - shown)} more</button><span className="text-[12.5px] tabular-nums text-muted-foreground">{shown.toLocaleString('en-PK')} of {rows.length.toLocaleString('en-PK')}</span></div>}
    </div>
  );
}
