import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';
import { ShoppingBag } from 'lucide-react';
import { Empty, Panel, PanelHead, Rs, TipRow, keyText, tipBox } from './parts';

/** Sales of each of the last 30 days, quiet days included. */
export default function SalesPanel({ n }) {
  const { days } = n.last30;
  const total = days.reduce((s, d) => s + d.revenue, 0);
  const best = days.reduce((b, d) => (d.revenue > (b?.revenue || 0) ? d : b), null);
  const facts = [
    ['Total', <Rs key="t" value={total} />], ['Daily average', <Rs key="a" value={total / 30} />],
    ['Best day', best ? <Rs key="b" value={best.revenue} /> : 'None yet'], ['Days with sales', days.filter((d) => d.revenue > 0).length],
  ];
  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 px-5 pt-5 sm:px-6 sm:pt-6">
        <PanelHead title="Daily sales" sub="Last 30 days" />
        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex">
          {facts.map(([l, v]) => <div key={l} className="sm:text-right"><dt className="text-[12px] text-muted-foreground">{l}</dt><dd className="mt-0.5 text-[15px] font-semibold tabular-nums">{v}</dd></div>)}
        </dl>
      </div>
      <div className="mt-2 h-[200px]">
        {!total ? <Empty icon={ShoppingBag}>No sales in the last 30 days.</Empty> : (
          <ResponsiveContainer width="100%" height="100%" debounce={120}>
            <AreaChart data={days} margin={{ top: 12, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="dashSales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.22} /><stop offset="100%" stopColor="#0ea5e9" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="key" hide />
              <YAxis hide domain={[0, (max) => Math.max(1, max * 1.12)]} />
              <Tooltip cursor={{ stroke: 'var(--muted-foreground)', strokeOpacity: 0.4, strokeWidth: 1 }}
                content={({ active, payload }) => (active && payload?.length ? <div className={tipBox}><TipRow label={keyText(payload[0].payload.key, 'day', true)} value={payload[0].payload.revenue} strong /></div> : null)} />
              <Area dataKey="revenue" type="monotone" stroke="#0ea5e9" strokeWidth={2} fill="url(#dashSales)" dot={false} activeDot={{ r: 4.5, fill: '#0ea5e9', stroke: 'var(--card)', strokeWidth: 2 }} animationDuration={700} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}
