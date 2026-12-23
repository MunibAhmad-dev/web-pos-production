import { ResponsiveContainer, ComposedChart, Bar as ChartBar, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { BarChart3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Bar, Empty, Panel, PanelHead, Rs, TipRow, axisTick, compact, keyText, tipBox } from './parts';

/** Where the money went in the chosen period, beside each of the last 30 days. */
export default function ProfitPanel({ n }) {
  const { cur, range, flow, last30 } = n;
  const of = (v) => (cur.revenue > 0 ? Math.max(0, v) / cur.revenue : 0);
  const rows = [
    ['Revenue', cur.revenue, cur.revenue > 0 ? 1 : 0, 'bg-foreground/75'],
    ['Cost of goods', -cur.cogs, of(cur.cogs), 'bg-foreground/25'],
    ['Gross profit', cur.gross, of(cur.gross), 'bg-emerald-500/80', true],
    ['Expenses', -cur.expenses, of(cur.expenses), 'bg-rose-500/70'],
  ];
  return (
    <Panel className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="p-5 sm:p-7 lg:border-r lg:border-border/60">
          <PanelHead title="Profit & loss" sub={`Where the money went ${range.phrase}`} />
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
          </dl>
          <p className="mt-6 flex items-baseline justify-between gap-3 border-t border-border/60 pt-4">
            <span className="text-[14px] font-semibold">Net profit</span>
            <Rs value={cur.net} className={cn('text-[24px] font-semibold tracking-[-0.02em]', cur.net < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')} />
          </p>
          {flow.cur.discounts > 0 && <p className="mt-3 text-[12px] text-muted-foreground"><Rs value={flow.cur.discounts} className="font-semibold text-foreground" /> given in discounts, already taken off revenue.</p>}
        </div>
        <div className="flex min-w-0 flex-col p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-muted-foreground">Last 30 days</p>
            <div className="flex items-center gap-4 text-[11.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-foreground/20" />Revenue</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-3 rounded-full bg-emerald-500" />Net profit</span>
            </div>
          </div>
          <div className="mt-4 h-[240px] min-w-0 flex-1 text-foreground">
            {!last30.hasSales ? <Empty icon={BarChart3}>No sales in the last 30 days.</Empty> : (
              <ResponsiveContainer width="100%" height="100%" minHeight={240} debounce={120}>
                <ComposedChart data={last30.days} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.7} />
                  <XAxis dataKey="key" tickLine={false} axisLine={false} tick={axisTick} minTickGap={24} tickMargin={6} tickFormatter={(k) => keyText(k, 'day')} />
                  <YAxis tickLine={false} axisLine={false} width={46} tick={axisTick} tickFormatter={compact} />
                  <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.4} />
                  <Tooltip cursor={{ fill: 'var(--muted)', fillOpacity: 0.7 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const r = payload[0].payload;
                      return (
                        <div className={tipBox}>
                          <p className="mb-1 text-muted-foreground">{keyText(r.key, 'day', true)}</p>
                          <TipRow label="Revenue" value={r.revenue} /><TipRow label="Gross profit" value={r.gross} /><TipRow label="Expenses" value={r.expenses} /><TipRow label="Net profit" value={r.net} strong />
                        </div>
                      );
                    }} />
                  <ChartBar dataKey="revenue" fill="currentColor" fillOpacity={0.15} radius={[6, 6, 2, 2]} maxBarSize={22} animationDuration={600} />
                  <Line type="monotone" dataKey="net" stroke="#10b981" strokeWidth={2} dot={false} activeDot={{ r: 4 }} animationDuration={700} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
