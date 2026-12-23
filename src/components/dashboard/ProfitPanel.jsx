import { ResponsiveContainer, BarChart, Bar as ChartBar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { BarChart3 } from 'lucide-react';
import { change } from './useShopNumbers';
import { Bar, Delta, Empty, Headline, Panel, PanelHead, Rs, TipRow, axisTick, compact, keyText, tipBox } from './parts';

/** From sales down to what the shop kept, for the chosen period. */
export function ProfitStatement({ n }) {
  const { cur, prev, range, flow, canCompare } = n;
  const of = (v) => (cur.revenue > 0 ? v / cur.revenue : 0);
  const pct = (a, b) => (canCompare ? change(a, b) : null);
  const rows = [
    ['Sales', cur.revenue, of(cur.revenue), 'bg-primary'],
    ['Cost of goods', -cur.cogs, of(cur.cogs), 'bg-foreground/25'],
    [`Gross profit (${(of(cur.gross) * 100).toFixed(1)}%)`, cur.gross, of(cur.gross), 'bg-emerald-500', pct(cur.gross, prev.gross), 'up'],
    ['Expenses', -cur.expenses, of(cur.expenses), 'bg-rose-500', pct(cur.expenses, prev.expenses), 'down'],
  ];
  return (
    <Panel className="flex flex-col p-5 sm:p-6">
      <div className="flex"><Headline label="Net profit" value={cur.net} tone={cur.net < 0 ? 'bad' : 'good'} pct={pct(cur.net, prev.net)} versus={range.versus} hint="After cost of goods and expenses" /></div>
      <dl className="mt-6 flex flex-1 flex-col justify-between gap-4 border-t border-border/60 pt-5">
        {rows.map(([label, value, share, tone, d, better]) => (
          <div key={label}>
            <div className="mb-2 flex items-center gap-2 text-[13px]">
              <dt className="font-medium text-foreground/80">{label}</dt>
              <Delta pct={d} versus={range.versus} better={better} />
              <dd className="ml-auto font-semibold"><Rs value={value} /></dd>
            </div>
            <Bar share={share} className={tone} />
          </div>
        ))}
      </dl>
      {flow.cur.discounts > 0 && <p className="mt-4 text-[12px] text-muted-foreground"><Rs value={flow.cur.discounts} className="font-semibold text-foreground" /> given in discounts, already taken off sales.</p>}
    </Panel>
  );
}

/** Net profit of each of the last 30 days. */
export function DailyProfit({ n }) {
  const { last30 } = n;
  return (
    <Panel className="flex min-w-0 flex-col p-5 sm:p-6 xl:col-span-2">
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
    </Panel>
  );
}
