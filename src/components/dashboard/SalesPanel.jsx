import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { ShoppingBag } from 'lucide-react';
import { change } from './useShopNumbers';
import { Empty, Headline, Panel, Rs, TipRow, axisTick, compact, keyText, tipBox } from './parts';

/** Sales through the chosen period, drawn over the period before it. */
export default function SalesPanel({ n }) {
  const { range, series, cur, prev, canCompare } = n;
  const { unit } = range;
  const compare = canCompare && prev.count > 0;
  const best = series.reduce((b, r) => (r.revenue > (b?.revenue || 0) ? r : b), null);
  const active = series.filter((r) => r.revenue > 0).length;
  const facts = [
    [`Average ${unit}`, <Rs key="a" value={active ? cur.revenue / active : 0} />],
    [`Best ${unit}`, best ? <><Rs value={best.revenue} /> <span className="text-[12.5px] font-normal text-muted-foreground">{keyText(best.key, unit)}</span></> : 'None yet'],
  ];
  const before = range.versus.charAt(0).toUpperCase() + range.versus.slice(1);
  return (
    <Panel className="flex flex-col overflow-hidden xl:col-span-2">
      <div className="px-5 pt-5 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <Headline label="Sales" value={cur.revenue} pct={canCompare ? change(cur.revenue, prev.revenue) : null} versus={range.versus} hint={`${range.title}, after returns`} />
          <dl className="flex flex-wrap gap-x-8 gap-y-3 sm:pt-0.5">
            {facts.map(([l, v]) => (
              <div key={l}><dt className="text-[12px] text-muted-foreground">{l}</dt><dd className="mt-0.5 text-[16px] font-semibold tabular-nums tracking-tight">{v}</dd></div>
            ))}
          </dl>
        </div>
        {compare && (
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-[3px] w-4 rounded-full bg-primary" />{range.title}</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-muted-foreground/60" />{before}</span>
          </div>
        )}
      </div>
      <div className="mt-3 min-h-[250px] flex-1">
        {cur.count === 0 && !compare ? <Empty icon={ShoppingBag}>No sales {range.phrase} yet.</Empty> : (
          <ResponsiveContainer width="100%" height="100%" minHeight={250} debounce={120}>
            <AreaChart data={series} margin={{ top: 10, right: 30, left: 6, bottom: 10 }}>
              <defs>
                <linearGradient id="dashSales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.26} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.7} />
              <XAxis dataKey="key" tickLine={false} axisLine={false} tick={axisTick} minTickGap={22} tickMargin={8} tickFormatter={(k) => keyText(k, unit)} />
              <YAxis tickLine={false} axisLine={false} width={48} tickCount={4} tick={axisTick} tickFormatter={compact} />
              <Tooltip cursor={{ stroke: 'var(--muted-foreground)', strokeOpacity: 0.4, strokeWidth: 1 }}
                content={({ active: on, payload }) => {
                  if (!on || !payload?.length) return null;
                  const r = payload[0].payload;
                  return (
                    <div className={tipBox}>
                      <TipRow label={keyText(r.key, unit, true)} value={r.revenue} strong />
                      {compare && r.before != null && <TipRow label={unit === 'hour' ? 'Day before' : keyText(r.beforeKey, unit, true)} value={r.before} />}
                    </div>
                  );
                }} />
              {compare && (
                <Area dataKey="before" type="monotone" stroke="var(--muted-foreground)" strokeOpacity={0.65} strokeWidth={1.5} strokeDasharray="5 5" fill="none"
                  dot={false} activeDot={{ r: 3, fill: 'var(--muted-foreground)', strokeWidth: 0 }} isAnimationActive={false} />
              )}
              <Area dataKey="revenue" type="monotone" stroke="var(--primary)" strokeWidth={2.25} fill="url(#dashSales)"
                dot={series.length === 1 ? { r: 4, fill: 'var(--primary)' } : false}
                activeDot={{ r: 5, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }} animationDuration={600} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}
