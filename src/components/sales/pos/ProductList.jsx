import { memo } from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import ExpiryMark from '@/components/pharmacy/ExpiryMark';
import { lineMode, productInitials, qtyBadge, stockInfo, toneOf } from './lines';

const STOCK_TONE = {
  ok: 'text-muted-foreground',
  low: 'font-medium text-amber-800 dark:text-amber-400',
  out: 'font-medium text-rose-700 dark:text-rose-400',
};
const STOCK_DOT = { ok: 'bg-emerald-500', low: 'bg-amber-500', out: 'bg-rose-500' };
export const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 @[560px]:grid-cols-[minmax(0,1fr)_128px_88px_52px] @[700px]:grid-cols-[minmax(0,1fr)_104px_128px_88px_52px]';
const money = (p, dates) => Math.round(Number(dates?.price ?? p.price) || 0).toLocaleString('en-PK');

function Stock({ info }) {
  return <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] tabular-nums', STOCK_TONE[info.level])}><span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STOCK_DOT[info.level])} />{info.text}</span>;
}

/** The round button at the end of a row: a plus, or how many are already on the bill. */
function AddButton({ name, badge, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Add ${name}`}
      className={cn('flex h-9 min-w-9 items-center justify-center whitespace-nowrap rounded-full px-2 text-[12.5px] font-semibold tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        badge ? 'bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.8)]'
          : 'border border-border bg-card text-foreground/70 group-hover/row:border-foreground group-hover/row:bg-foreground group-hover/row:text-background')}>
      {badge || <Plus size={15} strokeWidth={2.2} />}
    </button>
  );
}

/** Medicines only: expired or close to it, and whether a prescription is needed. */
function MedicineMarks({ p, dates }) {
  const some = dates?.state !== 'expired' && dates?.someExpired;
  return (
    <>
      {dates && dates.state !== 'ok' && <ExpiryMark days={dates.days} className="py-0" />}
      {Number(p.requires_prescription) === 1 && <span className="font-medium text-violet-700 dark:text-violet-300">Prescription</span>}
      {some && <span className="text-rose-700 dark:text-rose-400">Some expired</span>}
    </>
  );
}

const Row = memo(function Row({ p, badge, mode, threshold, onAdd, medicine, dates }) {
  const info = stockInfo(p, mode, threshold);
  return (
    <div onClick={() => onAdd(p)}
      className={cn(ROW, 'group/row cursor-pointer rounded-[14px] px-3 py-2 transition-colors hover:bg-muted/70', badge && 'bg-primary/[0.06] hover:bg-primary/[0.09]')}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[12.5px] font-semibold', toneOf(p.category || p.name))} aria-hidden="true">{productInitials(p.name)}</span>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold leading-tight">{p.name}</p>
          <p className="mt-1 flex h-4 flex-wrap items-center gap-x-2.5 overflow-hidden whitespace-nowrap text-[12px] leading-4 text-muted-foreground">
            {/* One line tall: what does not fit drops out whole instead of being cut. */}
            <span className="@[560px]:hidden"><Stock info={info} /></span>
            {medicine && <MedicineMarks p={p} dates={dates} />}
            {medicine && p.generic_name && <span className="hidden @[560px]:inline">{p.generic_name}</span>}
            {mode === 'wholesale' && <span>{p.carton_qty} {p.box_name || 'box'} per carton</span>}
            {p.barcode && <span className="hidden font-mono text-[11.5px] @[560px]:inline">{p.barcode}</span>}
            {/* Faint until you point at the row, so a customer looking at the screen doesn't read it. */}
            {Number(p.purchase_price) > 0 && <span className="hidden opacity-35 transition-opacity group-hover/row:opacity-100 @[560px]:inline">Cost {Math.round(Number(p.purchase_price)).toLocaleString('en-PK')}</span>}
          </p>
        </div>
      </div>
      <span className="hidden truncate text-[12.5px] text-muted-foreground @[700px]:block">{p.category || 'No category'}</span>
      <span className="hidden @[560px]:flex"><Stock info={info} /></span>
      <span className="hidden text-right @[560px]:block">
        <span className="text-[15px] font-semibold tracking-tight tabular-nums"><span className="mr-0.5 text-[11px] font-normal text-muted-foreground">Rs</span>{money(p, dates)}</span>
        {(mode === 'gram' || mode === 'kg') && <span className="block text-[11.5px] leading-tight text-muted-foreground">per kg</span>}
        {mode === 'wholesale' && <span className="block text-[11.5px] leading-tight text-muted-foreground">per carton</span>}
      </span>
      <span className="flex items-center justify-end gap-3">
        <span className="text-right text-[14px] font-semibold tabular-nums @[560px]:hidden">Rs {money(p, dates)}</span>
        <AddButton name={p.name} badge={badge} onClick={(e) => { e.stopPropagation(); onAdd(p); }} />
      </span>
    </div>
  );
});

const Card = memo(function Card({ p, badge, mode, threshold, onAdd, medicine, dates }) {
  const info = stockInfo(p, mode, threshold);
  return (
    <button type="button" onClick={() => onAdd(p)} aria-label={`Add ${p.name}`}
      className={cn('group/row relative flex min-h-[148px] flex-col rounded-[18px] border bg-card p-3 text-left outline-none transition-[border-color,box-shadow,translate] duration-200 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-[0_18px_36px_-26px_rgba(15,23,42,0.5)] focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0 motion-reduce:transition-none',
        badge ? 'border-primary/50 bg-primary/[0.05]' : 'border-border/70')}>
      <span className="flex items-start justify-between">
        <span className={cn('flex h-11 w-11 items-center justify-center rounded-[13px] text-[13.5px] font-semibold', toneOf(p.category || p.name))} aria-hidden="true">{productInitials(p.name)}</span>
        {badge && <span className="rounded-full bg-gradient-to-br from-sky-400 to-blue-600 px-2.5 py-1 text-[12.5px] font-semibold tabular-nums leading-none text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.8)]">{badge}</span>}
      </span>
      <span className="mt-2.5 line-clamp-2 text-[13.5px] font-semibold leading-snug">{p.name}</span>
      <span className="mt-auto pt-2">
        <span className="block text-[17px] font-semibold tracking-tight tabular-nums"><span className="mr-0.5 text-[11.5px] font-normal text-muted-foreground">Rs</span>{money(p, dates)}
          {mode !== 'unit' && <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">{mode === 'wholesale' ? 'a carton' : 'a kg'}</span>}
        </span>
        <span className="mt-0.5 block"><Stock info={info} /></span>
        {medicine && <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]"><MedicineMarks p={p} dates={dates} /></span>}
      </span>
    </button>
  );
});

export default function ProductList({ products, view, inCart, wholesaleOn, threshold, onAdd, hasAny, search, medicines }) {
  if (products.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 py-14 text-center">
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-[18px] bg-muted text-muted-foreground"><PackageSearch size={24} /></span>
        <p className="text-[15px] font-semibold">{hasAny ? 'No product matches' : 'No products yet'}</p>
        <p className="mt-1 max-w-[280px] text-[13px] text-muted-foreground">
          {hasAny ? (search ? `Nothing found for “${search}”. Check the spelling, or sell it as a custom item.` : 'This category is empty.') : 'Add what you sell once, then tap it here to make a bill.'}
        </p>
        {!hasAny && <Link to="/products" className="mt-4 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background">Add products</Link>}
      </div>
    );
  }
  const props = (p) => ({ p, badge: qtyBadge(inCart.get(String(p.id))), mode: lineMode(p, wholesaleOn), threshold, onAdd, medicine: !!medicines?.has(String(p.id)), dates: medicines?.get(String(p.id)) || null });
  return view === 'cards'
    ? <div className="grid grid-cols-2 gap-2.5 p-3 @[480px]:grid-cols-[repeat(auto-fill,minmax(156px,1fr))]">{products.map((p) => <Card key={p.id} {...props(p)} />)}</div>
    : <div className="grid gap-0.5 p-2">{products.map((p) => <Row key={p.id} {...props(p)} />)}</div>;
}
