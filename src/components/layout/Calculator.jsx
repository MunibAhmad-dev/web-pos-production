import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator as CalculatorIcon, Delete } from 'lucide-react';
import { cn } from '@/lib/utils';

const START = { shown: '0', first: null, op: null, fresh: true, note: '' };
const KEYS = [['C', 'clear'], ['±', 'negate'], ['%', 'percent'], ['÷', 'op'], ['7'], ['8'], ['9'], ['×', 'op'], ['4'], ['5'], ['6'], ['−', 'op'], ['1'], ['2'], ['3'], ['+', 'op'], ['0'], ['.'], ['⌫', 'back'], ['=', 'equals']];
const FROM_KEYBOARD = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', c: 'C', C: 'C' };
const work = (a, op, b) => ({ '+': a + b, '−': a - b, '×': a * b, '÷': b === 0 ? NaN : a / b })[op];
const tidy = (n) => (Number.isFinite(n) ? String(Number(n.toPrecision(12))) : 'Error');
const pretty = (s) => {
  if (s === 'Error' || s.includes('e')) return s;
  const [whole, part] = s.split('.');
  return (whole === '-' || whole === '-0' ? whole : Number(whole).toLocaleString('en-PK')) + (part === undefined ? '' : `.${part}`);
};

export function press(s, key) {
  if (key === 'C' || s.shown === 'Error') return /\d/.test(key) ? { ...START, shown: key, fresh: false } : START;
  if (/^\d$/.test(key)) {
    if (s.fresh || s.shown === '0') return { ...s, shown: key, fresh: false };
    return s.shown.replace(/\D/g, '').length >= 12 ? s : { ...s, shown: s.shown + key };
  }
  if (key === '.') return s.fresh ? { ...s, shown: '0.', fresh: false } : s.shown.includes('.') ? s : { ...s, shown: `${s.shown}.` };
  if (key === '⌫') return s.fresh ? s : { ...s, shown: s.shown.length > 1 && s.shown !== '-0' ? s.shown.slice(0, -1).replace(/^-$/, '0') : '0' };
  if (key === '±') return { ...s, shown: tidy(-Number(s.shown)) };
  // "500 + 10 %" adds 10% of 500, as a shop calculator does
  if (key === '%') return { ...s, shown: tidy((s.first != null && (s.op === '+' || s.op === '−') ? s.first : 1) * Number(s.shown) / 100), fresh: true, ready: true };
  const now = Number(s.shown);
  const waiting = s.op && s.first != null && (!s.fresh || s.ready || key === '=');
  const result = waiting ? work(s.first, s.op, now) : now;
  if (key === '=') return s.op ? { shown: tidy(result), first: null, op: null, fresh: true, note: `${pretty(tidy(s.first))} ${s.op} ${pretty(s.shown)} =` } : s;
  return { shown: tidy(result), first: result, op: key, fresh: true, note: `${pretty(tidy(result))} ${key}` };
}

/** The calculator button in the top bar, as on the counter PC. */
export default function Calculator({ className }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(START);
  const box = useRef(null);
  const tap = useCallback((k) => setState((s) => press(s, k)), []);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const typed = (e) => {
      if (e.key === 'Escape') { setOpen(false); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      const k = FROM_KEYBOARD[e.key] || e.key;
      if (KEYS.some(([label]) => label === k)) { e.preventDefault(); tap(k); }
    };
    document.addEventListener('mousedown', outside); window.addEventListener('keydown', typed);
    return () => { document.removeEventListener('mousedown', outside); window.removeEventListener('keydown', typed); };
  }, [open, tap]);
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Calculator" title="Calculator" aria-expanded={open} className={className}><CalculatorIcon size={15} /></button>
      {open && (
        <div role="dialog" aria-label="Calculator" className="absolute right-0 top-11 z-50 w-[272px] rounded-[22px] border border-border/60 bg-card p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]">
          <div className="px-2 pb-3 pt-1 text-right tabular-nums">
            <p className="h-4 truncate text-[12px] text-muted-foreground">{state.note}</p>
            <p aria-live="polite" className={cn('truncate font-semibold tracking-tight', state.shown.length > 11 ? 'text-[22px]' : 'text-[32px]')}>{pretty(state.shown)}</p>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {KEYS.map(([label, kind]) => (
              <button key={label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tap(label)} aria-label={{ back: 'Delete', clear: 'Clear', negate: 'Change sign' }[kind] || label}
                className={cn('flex h-12 items-center justify-center rounded-[14px] text-[17px] font-medium tabular-nums transition active:scale-95',
                  kind === 'equals' ? 'bg-foreground text-background' : kind === 'op' ? 'bg-primary/12 text-primary' : kind ? 'bg-muted text-muted-foreground' : 'bg-muted/50 hover:bg-muted',
                  kind === 'op' && state.op === label && state.fresh && 'bg-primary text-primary-foreground')}>
                {kind === 'back' ? <Delete size={17} /> : label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
