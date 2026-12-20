import { cn } from '@/lib/utils';
import { Rs } from '@/components/dashboard/parts';

const Part = ({ dot, label, value, onClick, active }) => {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} aria-hidden="true" />{label}</span>
      <Rs value={value} className="mt-0.5 block text-[15px] font-semibold tracking-tight" />
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} title={active ? 'Show all bills' : 'Show only these bills'}
      className={cn('-mx-2.5 -my-1.5 rounded-[14px] px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', active && 'bg-muted')}>{body}</button>
  ) : <div>{body}</div>;
};

/** How much was billed, and how much of it has been paid. */
function Split({ title, hint, total, owed, writtenOff = 0, paidLabel, owedLabel, fill, onOwed, owedActive }) {
  const paid = Math.max(0, total - owed - writtenOff);
  const share = total > 0 ? Math.min(1, paid / total) : 0;
  return (
    <section aria-label={title} className="min-w-0 rounded-[24px] border border-border/60 bg-card px-4 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:px-6 sm:py-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <p className="hidden text-[12.5px] text-muted-foreground lg:block">{hint}</p>
      </div>
      <Rs value={total} className="mt-1 block text-[clamp(19px,5.4vw,34px)] sm:mt-2 sm:text-[clamp(26px,3vw,34px)] font-semibold leading-tight tracking-[-0.035em]" />
      <div className={cn('mt-3 flex h-2 sm:mt-4 sm:h-2.5 gap-0.5 overflow-hidden rounded-full', total > 0 ? 'bg-amber-400 dark:bg-amber-500' : 'bg-muted')} aria-hidden="true">
        <div className={cn('h-full border-r-2 border-card transition-[width] duration-500 ease-out motion-reduce:transition-none', fill, (owed + writtenOff <= 0.5 || share === 0) && 'border-r-0')} style={{ width: `${total > 0 && owed + writtenOff <= 0.5 ? 100 : share * 100}%` }} />
      </div>
      <div className="mt-3.5 flex flex-col gap-x-9 gap-y-3 sm:flex-row sm:flex-wrap">
        <Part dot={fill} label={paidLabel} value={paid} />
        <Part dot="bg-amber-400 dark:bg-amber-500" label={owedLabel} value={owed} onClick={owed > 0.5 || owedActive ? onOwed : undefined} active={owedActive} />
        {writtenOff > 0.5 && <Part dot="bg-muted-foreground/50" label="Written off" value={writtenOff} />}
      </div>
    </section>
  );
}

export default function BillsSummary({ rows, type, status, onOwed }) {
  const t = { sale: { n: 0, total: 0, owed: 0, off: 0 }, purchase: { n: 0, total: 0, owed: 0, off: 0 } };
  for (const r of rows) {
    if (r.state === 'cancelled') continue;
    const x = t[r.kind]; x.n += 1; x.total += r.total - r.returned; x.owed += r.remaining; x.off += r.state === 'returned' ? 0 : r.writeOff;
  }
  const hint = (n) => `${n.toLocaleString('en-PK')} bill${n === 1 ? '' : 's'}, after returns`;
  return (
    <div className={cn('grid gap-2.5 sm:gap-4', type === 'all' && 'grid-cols-2')}>
      {type !== 'purchase' && <Split title="Sold" hint={hint(t.sale.n)} total={t.sale.total} owed={t.sale.owed} writtenOff={t.sale.off} paidLabel="Customers paid" owedLabel="They still owe"
        fill="bg-blue-600 dark:bg-blue-500" owedActive={status === 'owed' && type === 'sale'} onOwed={() => onOwed('sale')} />}
      {type !== 'sale' && <Split title="Bought" hint={hint(t.purchase.n)} total={t.purchase.total} owed={t.purchase.owed} paidLabel="You paid" owedLabel="You still owe"
        fill="bg-teal-600 dark:bg-teal-500" owedActive={status === 'owed' && type === 'purchase'} onOwed={() => onOwed('purchase')} />}
    </div>
  );
}
