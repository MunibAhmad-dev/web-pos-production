import { ChevronDown, Eye, MoreHorizontal, PencilLine, SlidersHorizontal, Tag, Trash2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { pluralWord, productInitials, rs2, toneOf } from '@/components/sales/pos/lines';
import { cn } from '@/lib/utils';
import ExpiryMark from '@/components/pharmacy/ExpiryMark';
import { earns, perUnit, pnum, sellMode, stockState } from './info';

const COLS = '@[640px]:grid-cols-[minmax(0,1fr)_148px_112px_36px] @[900px]:grid-cols-[minmax(0,1fr)_160px_112px_112px_120px_36px]';

const STOCK_TONE = { ok: ['text-foreground/85', 'bg-emerald-500'], low: ['text-amber-800 dark:text-amber-400', 'bg-amber-500'], out: ['text-rose-700 dark:text-rose-400', 'bg-rose-500'], oversold: ['text-rose-700 dark:text-rose-400', 'bg-rose-500'] };
export function Stock({ p, threshold, className }) {
  const { state, text } = stockState(p, threshold); const [tone, dot] = STOCK_TONE[state];
  return (
    <span title={state === 'oversold' ? 'More were sold than you had. Count the stock and correct it.' : undefined}
      className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium tabular-nums', tone, className)}>
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot)} aria-hidden="true" />{text}
    </span>
  );
}

export function ProductTile({ p, className = 'h-10 w-10 rounded-[13px] text-[13px]' }) {
  return <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center font-semibold', toneOf(p.category || p.name), className)}>{productInitials(p.name)}</span>;
}

/** Amount with paisa when there are any, and what it is for ("per kg"). */
function Price({ value, unit, className }) {
  return (
    <span className={cn('block whitespace-nowrap tabular-nums', className)}>
      <span className="mr-1 text-[0.8em] font-normal opacity-65">Rs</span>{rs2(value).slice(3)}
      {unit && <span className="block text-[11.5px] font-normal leading-tight tracking-normal text-muted-foreground">{unit}</span>}
    </span>
  );
}

function Menu({ p, on }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={
        <button type="button" aria-label={`Actions for ${p.name}`} className="relative z-10 hidden h-9 w-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @[640px]:inline-flex">
          <MoreHorizontal size={17} />
        </button>
      } />
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => on.open(p)} className="h-9 px-2.5"><Eye /> Open</DropdownMenuItem>
        <DropdownMenuItem onClick={() => on.edit(p)} className="h-9 px-2.5"><PencilLine /> Edit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => on.adjust(p)} className="h-9 px-2.5"><SlidersHorizontal /> Adjust stock</DropdownMenuItem>
        <DropdownMenuItem onClick={() => on.label(p)} className="h-9 px-2.5"><Tag /> Print label</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => on.remove(p)} className="h-9 px-2.5 dark:text-rose-400 dark:focus:text-rose-300"><Trash2 /> Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Row({ p, on, threshold, problem, dates }) {
  const gain = earns(p); const unit = perUnit(p); const mode = sellMode(p);
  const about = [p.category, p.barcode, mode === 'carton' && `${pnum(p.carton_qty)} ${pluralWord(p.box_name || 'box', p.carton_qty)} in a carton`].filter(Boolean);
  const bad = gain && gain.each <= 0;
  return (
    <li className={cn('group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 transition-colors hover:bg-muted/45 sm:px-5', COLS)}>
      <div className="flex min-w-0 items-center gap-3">
        <ProductTile p={p} />
        <div className="min-w-0">
          {/* The whole row opens the product; this button is what the keyboard lands on */}
          <button type="button" onClick={() => on.open(p)} className="block max-w-full truncate text-left text-[14px] font-semibold outline-none after:absolute after:inset-0 focus-visible:after:rounded-[14px] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{p.name || 'No name'}</button>
          <p className="mt-0.5 flex min-w-0 gap-x-2.5 text-[12.5px] text-muted-foreground">
            {!problem && dates && dates.state !== 'ok' && <ExpiryMark days={dates.days} className="shrink-0 py-0" />}
            {!problem && dates?.someExpired && dates.state !== 'expired' && <span className="shrink-0 font-medium text-rose-700 dark:text-rose-400">Some expired</span>}
            {problem ? <span className="truncate font-medium text-rose-700 dark:text-rose-400">{problem}</span>
              : about.length ? about.map((t, i) => <span key={i} className={cn('tabular-nums', i === about.length - 1 ? 'truncate' : 'shrink-0')}>{t}</span>) : <span>No category</span>}
          </p>
        </div>
      </div>
      <Stock p={p} threshold={threshold} className="hidden @[640px]:inline-flex" />
      <Price value={p.purchase_price} unit={pnum(p.purchase_price) > 0 ? unit : undefined} className={cn('hidden text-right text-[13.5px] text-muted-foreground @[900px]:block', !(pnum(p.purchase_price) > 0) && 'invisible')} />
      <div className="text-right">
        <Price value={p.price} unit={unit} className="text-[14.5px] font-semibold tracking-tight" />
        <Stock p={p} threshold={threshold} className="text-[12px] @[640px]:hidden" />
      </div>
      <div className="hidden text-right text-[13.5px] tabular-nums @[900px]:block">
        {gain ? <>
          <p className={cn('whitespace-nowrap font-medium', bad ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>{gain.each < 0 && '−'}{rs2(Math.abs(gain.each))}</p>
          <p className="text-[12px] text-muted-foreground">{Math.abs(gain.pct) < 1000 ? `${String(Math.round(gain.pct)).replace('-', '−')}%` : ''}</p>
        </> : <button type="button" onClick={() => on.edit(p)} className="relative z-10 rounded-full px-2 py-1 text-[12.5px] font-medium text-muted-foreground underline decoration-foreground/25 underline-offset-[3px] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Add cost</button>}
      </div>
      <Menu p={p} on={on} />
    </li>
  );
}

export default function ProductList({ rows, shown, onMore, on, threshold, problems, showProblems, empty, medicines }) {
  if (!rows.length) return empty;
  return (
    <div className="@container">
      <div className={cn('hidden gap-x-4 border-y border-border/50 bg-muted/40 px-5 py-2 text-[12.5px] text-muted-foreground @[640px]:grid', COLS)} aria-hidden="true">
        <span className="pl-[52px]">Product</span><span>Stock</span><span className="hidden text-right @[900px]:block">Cost</span><span className="text-right">Price</span><span className="hidden text-right @[900px]:block">You earn</span><span />
      </div>
      <ul className="divide-y divide-border/45 border-t border-border/50 @[640px]:border-t-0">
        {rows.slice(0, shown).map((p) => <Row key={p.id} p={p} on={on} threshold={threshold} problem={showProblems ? problems.get(String(p.id)) : null} dates={medicines?.get(String(p.id))} />)}
      </ul>
      {rows.length > shown && (
        <div className="flex items-center justify-center gap-3 border-t border-border/50 p-4">
          <button type="button" onClick={onMore} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown size={15} aria-hidden="true" /> Show {Math.min(60, rows.length - shown)} more
          </button>
          <span className="text-[12.5px] tabular-nums text-muted-foreground">{shown.toLocaleString('en-PK')} of {rows.length.toLocaleString('en-PK')}</span>
        </div>
      )}
    </div>
  );
}
