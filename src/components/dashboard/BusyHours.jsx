import { useMemo } from 'react';
import { Clock } from 'lucide-react';
import { Empty, Panel, PanelHead, num } from './parts';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const half = (h) => (h % 24 < 12 ? 'am' : 'pm');
const twelve = (h) => h % 12 || 12;
const span = (h) => `${twelve(h)}${half(h) === half(h + 1) ? '' : ` ${half(h)}`} to ${twelve(h + 1)} ${half(h + 1)}`;

/**
 * The shop's usual week, darker where more is sold.
 * `week` = { hours: [9, 10, …], values: average sales, weekday by weekday, peak: index or -1 }.
 */
export default function BusyHours({ week }) {
  const { hours, values, peak } = week;
  const cols = hours.length;
  const max = useMemo(() => Math.max(1, ...values), [values]);
  const say = (i) => `${DAYS[Math.floor(i / cols)]}, ${span(hours[i % cols])}`;
  return (
    <Panel className="p-5 sm:p-6">
      <PanelHead title="Your busiest hours" sub={peak < 0 ? 'Average sales by day and hour' : <>Most sales come on <b className="font-semibold text-foreground">{say(peak)}</b>. Average of the last 4 weeks.</>} />
      {peak < 0 ? <Empty icon={Clock}>After your first day of sales, you will see here when your shop is busiest.</Empty> : (
        <div className="mt-5 grid gap-[3px] sm:gap-1" style={{ gridTemplateColumns: `34px repeat(${cols}, minmax(0, 1fr))` }}>
          {DAYS.map((day, r) => [
            <span key={day} className="self-center text-[11.5px] text-muted-foreground">{day.slice(0, 3)}</span>,
            ...hours.map((h, c) => {
              const i = r * cols + c; const v = values[i];
              const text = `${say(i)}: ${v > 0 ? `about Rs ${num(v)}` : 'usually no sales'}`;
              return (
                <span key={h} className="group/tip relative h-5 rounded-[5px] bg-muted/70 sm:h-6">
                  {v > 0 && <span className="absolute inset-0 rounded-[5px] bg-primary" style={{ opacity: 0.1 + 0.9 * (v / max) }} />}
                  {i === peak && <span className="absolute -inset-[2px] rounded-[7px] ring-2 ring-foreground/70" />}
                  <span className="sr-only">{text}</span>
                  <span aria-hidden="true" className={`pointer-events-none absolute bottom-full z-20 mb-1.5 hidden whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-[11.5px] font-medium text-background shadow-lg group-hover/tip:block ${c < cols / 3 ? 'left-0' : c > (cols * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>{text}</span>
                </span>
              );
            }),
          ])}
          <span />
          {hours.map((h, c) => <span key={h} aria-hidden="true" className="relative mt-1 h-4 text-[11px] tabular-nums text-muted-foreground">{c % 2 === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{twelve(h)}<span className="hidden sm:inline"> {half(h)}</span></span>}</span>)}
        </div>
      )}
    </Panel>
  );
}
