import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/* The building blocks of the dashboard, in the desktop app's style. */

export const num = (n) => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK');
export const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-PK')} ${n === 1 ? one : many}`;
/** For chart axes only. Everywhere else amounts are written in full. */
export const compact = (n) => {
  const a = Math.abs(Number(n) || 0); const sign = n < 0 ? '−' : '';
  const cut = (v) => v.toFixed(1).replace(/\.0$/, '');
  if (a >= 10_000_000) return `${sign}${cut(a / 10_000_000)} Cr`;
  if (a >= 100_000) return `${sign}${cut(a / 100_000)} L`;
  if (a >= 1_000) return `${sign}${cut(a / 1_000)}k`;
  return sign + Math.round(a);
};

/** "Rs 1,234" with a quieter currency label; negatives get a real minus. */
export function Rs({ value, className }) {
  return (
    <span className={cn('whitespace-nowrap tabular-nums', className)}>
      {Math.round(Number(value) || 0) < 0 && '−'}<span className="mr-[0.22em] text-[max(0.62em,11px)] font-normal opacity-65">Rs</span>{num(value)}
    </span>
  );
}

/** One gentle entrance when the page opens; nothing moves for people who ask for less motion. */
export const rise = 'animate-in fade-in slide-in-from-bottom-3 fill-mode-both duration-500 ease-out motion-reduce:animate-none';
const delay = (i) => ({ animationDelay: `${i * 35}ms` });

/** `better` says which direction is good news: 'up', 'down', or null when neither is. */
export function Delta({ pct, versus, better = 'up' }) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const up = pct >= 0; const Icon = up ? ArrowUpRight : ArrowDownRight;
  const text = `${Math.abs(pct) >= 1000 ? '999+' : Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%`;
  const tone = better == null ? 'bg-muted text-muted-foreground'
    : up === (better === 'up') ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
  const label = `${up ? 'Up' : 'Down'} ${text} on ${versus}`;
  return (
    <span title={label} className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-full py-0.5 pl-1.5 pr-2 text-[11.5px] font-semibold tabular-nums', tone)}>
      <Icon size={12} aria-hidden="true" /><span aria-hidden="true">{text}</span><span className="sr-only">{label}</span>
    </span>
  );
}

const HUE = {
  sky: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', emerald: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-400', amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  rose: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
};
const TONE = { good: 'text-emerald-600 dark:text-emerald-400', bad: 'text-rose-600 dark:text-rose-400', warn: 'text-amber-700 dark:text-amber-400' };

/** The one large figure at the top of a panel. It shrinks with the panel, so long amounts are never cut. */
export function Headline({ label, value, tone, pct, versus, better, hint }) {
  return (
    <div className="@container min-w-[min(100%,250px)] flex-1">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Rs value={value} className={cn('text-[clamp(28px,11cqw,42px)] font-semibold leading-[1.1] tracking-[-0.035em]', TONE[tone])} />
        <Delta pct={pct} versus={versus} better={better} />
      </p>
      {hint && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Four related numbers on one card, split by hairlines. */
export function Strip({ title, sub, children, i = 0 }) {
  return (
    <section aria-label={title} className={rise} style={delay(i)}>
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2 px-1">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <p className="text-[12.5px] text-muted-foreground">{sub}</p>
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[20px] border border-border/60 bg-border/60 shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:grid-cols-4">{children}</div>
    </section>
  );
}

/** One number in a Strip, in plain words. Opens the page behind it. */
export function Stat({ label, hint, value, count = false, icon: Icon, hue = 'sky', tone, to, pct, versus, better }) {
  return (
    <Link to={to} className="group @container flex min-w-0 flex-col bg-card p-4 outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--card),var(--foreground)_3%)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5">
      <span className="flex min-h-7 items-center gap-2.5">
        <span className={cn('hidden h-7 w-7 shrink-0 items-center justify-center rounded-[9px] sm:flex', HUE[hue])}><Icon size={15} strokeWidth={2} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight text-foreground/75">{label}</span>
        <Delta pct={pct} versus={versus} better={better} />
      </span>
      <span className={cn('mt-3 block text-[clamp(17px,12.5cqw,25px)] font-semibold leading-tight tracking-[-0.03em]', TONE[tone])}>
        {count ? <span className="tabular-nums">{Number(value).toLocaleString('en-PK')}</span> : <Rs value={value} />}
      </span>
      <span className="mt-1 block text-[12px] leading-snug text-muted-foreground">{hint}</span>
    </Link>
  );
}

export function Panel({ children, className, i = 12 }) {
  return (
    <section style={delay(i)} className={cn(rise, 'min-w-0 rounded-[20px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]', className)}>
      {children}
    </section>
  );
}

export function PanelHead({ title, sub, to, linkLabel = 'See all', children }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{sub}</p>}
      </div>
      {to && (
        <Link to={to} aria-label={`${linkLabel}: ${title}`} className="-mr-2 inline-flex shrink-0 items-center gap-0.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">
          {linkLabel} <ChevronRight size={14} aria-hidden="true" />
        </Link>
      )}
      {children}
    </div>
  );
}

export function Empty({ icon: Icon, children }) {
  return (
    <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-2 px-4 text-center text-[12.5px] text-muted-foreground">
      <Icon size={22} className="opacity-35" aria-hidden="true" /><p>{children}</p>
    </div>
  );
}

/** A thin bar that slides to its new length when the period changes. */
export function Bar({ share, className }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none', className)} style={{ width: `${Math.max(0, Math.min(1, share || 0)) * 100}%` }} />
    </div>
  );
}

/** A person or supplier with the amount owed. */
export function OwedRow({ to, name, phone, balance }) {
  return (
    <li>
      <Link to={to} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-[12px] font-semibold text-foreground/70">{String(name || '?').trim().charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{name}</span>
          {phone && <span className="block truncate text-[11.5px] tabular-nums text-muted-foreground">{phone}</span>}
        </span>
        <Rs value={balance} className="shrink-0 text-[13px] font-semibold" />
      </Link>
    </li>
  );
}

/* Charts */

const dayText = (key, opts) => new Date(`${key}T00:00:00`).toLocaleDateString('en-PK', opts);
/** A chart key is an hour ("14"), a day ("2026-12-20") or a month ("2026-12"). */
export const keyText = (key, unit, long = false) => {
  if (!key) return '';
  if (unit === 'hour') return `${Number(key) % 12 || 12} ${Number(key) < 12 ? 'am' : 'pm'}`;
  if (unit === 'month') return dayText(`${key}-01`, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
  return dayText(key, long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
};
export const axisTick = { fontSize: 11, fill: 'var(--muted-foreground)' };
export const tipBox = 'rounded-2xl border border-border/60 bg-popover px-3.5 py-2.5 text-[12px] text-popover-foreground shadow-[0_16px_40px_-16px_rgba(0,0,0,0.35)]';
export function TipRow({ label, value, strong }) {
  return (
    <p className="flex items-baseline justify-between gap-6 py-0.5">
      <span className="text-muted-foreground">{label}</span><Rs value={value} className={strong ? 'text-[14px] font-semibold' : 'font-medium'} />
    </p>
  );
}

/* Quantities */

export const qtyText = (q) => Number((Number(q) || 0).toFixed(2)).toLocaleString('en-PK');
/** What is left of a product, as the shop would say it: loose goods in kilos. */
export const stockLeft = (p) => {
  const s = Number(p.stock) || 0;
  return p.unit_type === 'gram' && s >= 1000 ? `${qtyText(s / 1000)} kg` : qtyText(s);
};
