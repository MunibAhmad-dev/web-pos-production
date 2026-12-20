import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Rs } from '@/components/dashboard/parts';
import { isCancelled } from '@/lib/ledger';
import { cn } from '@/lib/utils';
import { Nothing, Owe, VendorTile, card, day, num, ts } from './parts';
import { useVendorData } from './useVendorData';

const SORTS = { bought: 'Bought', paid: 'Paid', balance: 'You owe now' };

/** Who you buy from most, and how the paying keeps up with the buying. */
export default function VendorReports({ q, period, onOpen }) {
  const { rows, purchases, payments, returns, khatas, khataPayments } = useVendorData();
  const [sort, setSort] = useState('bought');
  const data = useMemo(() => {
    const now = new Date(); const from = period === 'all' ? 0 : +new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(period) + 1);
    const m = new Map(rows.map((v) => [String(v.id), { v, bought: 0, paid: 0, returned: 0, n: 0, last: 0 }]));
    const owner = new Map();
    for (const p of purchases) { if (isCancelled(p)) continue; owner.set(String(p.id), String(p.vendor_id)); const r = m.get(String(p.vendor_id)); const t = ts(p.date_created); if (!r || t < from) continue; r.bought += num(p.grand_total ?? p.total); r.n += 1; r.last = Math.max(r.last, t); }
    for (const x of returns) { const r = m.get(owner.get(String(x.purchase_id))); if (r && ts(x.date_created) >= from) r.returned += num(x.total_returned ?? x.total); }
    for (const p of payments) { const r = m.get(String(p.vendor_id)); if (r && ts(p.date_created || p.date_added) >= from) r.paid += num(p.amount); }
    const bill = new Map(khatas.map((k) => [String(k.id), String(k.vendor_id)]));
    // A custom-bill payment that also paid a purchase is already counted above
    for (const p of khataPayments) { const r = m.get(bill.get(String(p.khata_id))); if (r && !p.vendor_payment_id && ts(p.date_created) >= from) r.paid += num(p.amount); }
    return [...m.values()].filter((r) => r.bought > 0 || r.paid > 0 || Math.abs(r.v.balance) > 0.5);
  }, [rows, purchases, payments, returns, khatas, khataPayments, period]);
  const total = data.reduce((s, r) => s + r.bought, 0);
  const view = (q ? data.filter((r) => `${r.v.name} ${r.v.phone || ''}`.toLowerCase().includes(q)) : [...data]).sort((a, b) => (sort === 'balance' ? b.v.balance - a.v.balance : b[sort] - a[sort]) || b.bought - a.bought);
  const top = Math.max(1, ...data.map((r) => r.bought)); const when = period === 'all' ? 'since you started' : period === '365' ? 'in a year' : `in ${period} days`;
  const sums = [['Bought', total], ['Sent back', data.reduce((s, r) => s + r.returned, 0)], ['Paid', data.reduce((s, r) => s + r.paid, 0)], ['Purchases', data.reduce((s, r) => s + r.n, 0), true]];

  return (
    <>
      <section className={cn(card, 'grid grid-cols-2 gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-4 sm:px-6 sm:py-5')} aria-label={`Totals ${when}`}>
        {sums.map(([l, v, count]) => <div key={l} className="min-w-0"><p className="text-[12.5px] text-muted-foreground">{l}</p>{count ? <p className="mt-0.5 text-[clamp(17px,2.2vw,24px)] font-semibold tracking-tight tabular-nums">{v.toLocaleString('en-PK')}</p> : <Rs value={v} className="mt-0.5 block text-[clamp(17px,2.2vw,24px)] font-semibold tracking-tight" />}</div>)}
      </section>
      <section className={cn(card, '@container')} aria-label="Vendors compared">
        <div className="px-4 pb-3 pt-4 sm:px-6 sm:pt-5"><h2 className="text-[14px] font-semibold">Who you buy from</h2><p className="mt-0.5 text-[12.5px] text-muted-foreground">Their share of everything you bought {when}</p></div>
        {view.length === 0 ? <div className="border-t border-border/50"><Nothing icon={BarChart3} title={q ? 'No vendors found' : 'Nothing to compare yet'}>{q ? 'Try another name.' : 'Your purchases and payments will show up here.'}</Nothing></div> : (
          <div className="overflow-x-auto pb-2">
            <table className="w-full text-[13.5px] tabular-nums">
              <thead><tr className="border-y border-border/50 bg-muted/40 text-[12.5px] text-muted-foreground">
                <th className="py-2 pl-4 text-left font-normal sm:pl-6">Vendor</th><th className="hidden px-3 text-right font-normal @[760px]:table-cell">Purchases</th>
                {Object.entries(SORTS).map(([k, l]) => <th key={k} aria-sort={sort === k ? 'descending' : undefined} className={cn('px-3 text-right font-normal last:pr-4 sm:last:pr-6', k === 'paid' && 'hidden @[560px]:table-cell', k === 'balance' && 'hidden @[420px]:table-cell')}><button type="button" onClick={() => setSort(k)} className={cn('whitespace-nowrap rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', sort === k && 'font-medium text-foreground underline decoration-2 underline-offset-4')}>{l}</button></th>)}
              </tr></thead>
              <tbody className="divide-y divide-border/45">
                {view.map((r) => (
                  <tr key={r.v.id} onClick={() => onOpen(r.v)} className="cursor-pointer transition-colors hover:bg-muted/45">
                    <td className="w-full max-w-0 py-3 pl-4 pr-3 sm:pl-6"><div className="flex items-center gap-3"><VendorTile name={r.v.name} /><div className="min-w-0 flex-1">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(r.v); }} className="block max-w-full truncate rounded text-left text-[14px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{r.v.name}</button>
                      <span className="mt-1.5 flex items-center gap-3"><span className="h-1.5 max-w-[320px] flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-blue-600 dark:bg-blue-500" style={{ width: `${(r.bought / top) * 100}%` }} /></span><span className="w-9 shrink-0 text-[12px] text-muted-foreground">{total > 0 && r.bought > 0 ? `${Math.round((r.bought / total) * 100) || '<1'}%` : ''}</span></span>
                    </div></div></td>
                    <td className="hidden whitespace-nowrap px-3 text-right @[760px]:table-cell">{r.n.toLocaleString('en-PK')}<span className="block text-[12px] text-muted-foreground">{r.last ? `last ${day(new Date(r.last))}` : ''}</span></td>
                    <td className="whitespace-nowrap px-3 pr-4 text-right font-semibold"><Rs value={r.bought} /></td>
                    <td className="hidden whitespace-nowrap px-3 text-right @[560px]:table-cell"><Rs value={r.paid} /></td>
                    <td className="hidden whitespace-nowrap pl-3 pr-4 text-right @[420px]:table-cell sm:pr-6"><Owe value={r.v.balance} className="font-semibold" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
