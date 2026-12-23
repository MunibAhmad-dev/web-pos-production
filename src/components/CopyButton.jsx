import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function CopyButton({ value, label = 'Copy', className }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" disabled={!value} onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the number is on screen */ } }}
      className={cn('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[12.5px] font-medium transition-colors hover:bg-muted disabled:opacity-40', done && 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400', className)}>
      {done ? <Check size={13} /> : <Copy size={13} />}{done ? 'Copied' : label}
    </button>
  );
}
