import { ResponsiveContainer, BarChart, Bar as ChartBar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { BarChart3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Bar, Empty, Panel, PanelHead, Rs, TipRow, axisTick, compact, keyText, tipBox } from './parts';

/** Where the money went in the chosen period, beside the net profit of each recent day. */
export default function ProfitPanel({ n }) {
  const { cur, range, last30, flow } = n;
  const of = (v) => (cur.revenue > 0 ? v / cur.revenue : 0);
  const rows = [
    ['Revenue', cur.revenue, of(cur.revenue), 'bg-primary'],
    ['Cost of goods', -cur.cogs, of(cur.cogs), 'bg-foreground/30'],
    ['Gross profit', cur.gross, of(cur.gross), 'bg-emerald-500', true],
    ['Expenses', -cur.expenses, of(cur.expenses), 'bg-rose-500'],
  ];
  return (
    <Panel className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="p-5 sm:p-7 lg:border-r lg:border-border/60">
          <PanelHead title="Profit and loss" sub={`Where the money went ${range.phrase}`} />
          <dl className="mt-6 space-y-3.5">
            {rows.map(([label, value, share, tone, strong]) => (
              <div key={label}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <dt className={cn('text-[13px]', strong ? 'font-semibold' : 'text-muted-foreground')}>{label}</dt>
                  <dd className={cn('text-[13.5px]', strong ? 'font-semibold' : 'font-medium')}><Rs value={value} /></dd>
                </div>
                <Bar share={share} className={tone} />
              </div>
            ))}
            <div className="!mt-6 flex items-baseline justify-between gap-3 border-t border-border/60 pt-4">
              <dt className="text-[14px] font-semibold">Net profit</dt>
              <dd className={cn('text-[24px] font-semibold tracking-[-0.02em]', cur.net < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}><Rs value={cur.net} /></dd>
            </div>
          </dl>
          {flow.cur.discounts > 0 && <p className="mt-3 text-[12px] text-muted-foreground">You gave <Rs value={flow.cur.discounts} className="font-semibold text-foreground" /> in discounts. They are already taken off the revenue.</p>}
        </div>
        <div className="flex min-w-0 flex-col p-5 sm:p-7">
          <PanelHead title="Net profit each day" sub="Last 30 days, after cost of goods and expenses" to="/balance-sheet" linkLabel="Balance sheet" />
          <div className="mt-4 min-h-[240px] flex-1">
            {!last30.hasSales ? <Empty icon={BarChart3}>No sales in the last 30 days.</Empty> : (
              <ResponsiveContainer width="100%" height="100%" minHeight={240} debounce={120}>
                <BarChart data={last30.days} margin={{ top: 6, right: 0, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.7} />
                  <XAxis dataKey="key" tickLine={false} axisLine={false} tick={axisTick} minTickGap={26} tickMargin={6} tickFormatter={(k) => keyText(k, 'day')} />
                  <YAxis tickLine={false} axisLine={false} width={48} tickCount={5} tick={axisTick} tickFormatter={compact} />
                  <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
                  <Tooltip cursor={{ fill: 'var(--muted)', fillOpacity: 0.7 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const r = payload[0].payload;
                      return (
                        <div className={tipBox}>
                          <p className="mb-1 text-muted-foreground">{keyText(r.key, 'day', true)}</p>
                          <TipRow label="Net profit" value={r.net} strong /><TipRow label="Gross profit" value={r.gross} /><TipRow label="Expenses" value={r.expenses} /><TipRow label="Sales" value={r.revenue} />
                        </div>
                      );
                    }} />
                  <ChartBar dataKey="net" radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={600}>
                    {last30.days.map((d) => <Cell key={d.key} fill={d.net < 0 ? '#f43f5e' : '#10b981'} />)}
                  </ChartBar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
