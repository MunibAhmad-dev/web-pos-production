import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { openSales, salesLocked } from '@/lib/salesPin';
import { cn } from '@/lib/utils';

/** Asks this computer's PIN before New sale opens, when one is set in Settings → Security. */
export default function PinGate({ children }) {
  const [locked, setLocked] = useState(salesLocked);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const box = useRef(null);
  if (!locked) return children;
  const submit = (e) => {
    e.preventDefault();
    if (openSales(pin)) { setLocked(false); return; }
    setWrong(true); setPin(''); box.current?.focus();
  };
  return (
    <form onSubmit={submit} className="mx-auto mt-[12vh] flex w-full max-w-[360px] flex-col items-center rounded-[28px] border border-border/60 bg-card p-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground/75"><Lock size={19} /></span>
      <h2 className="mt-4 text-[20px] font-semibold tracking-tight">Enter the sales PIN</h2>
      <label htmlFor="sales-pin" className="mt-1 text-[13.5px] text-muted-foreground">This computer asks for it before New sale opens.</label>
      <input id="sales-pin" ref={box} autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} aria-invalid={wrong}
        onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setWrong(false); }}
        className={cn('mt-6 h-14 w-full rounded-2xl border bg-background text-center text-[24px] font-semibold tracking-[0.4em] outline-none focus:ring-4', wrong ? 'border-rose-500 focus:ring-rose-500/10' : 'border-input focus:border-foreground/30 focus:ring-foreground/[0.06]')} />
      {wrong && <p role="alert" className="mt-2.5 text-[13px] font-medium text-rose-600 dark:text-rose-400">That PIN is not right. Try again.</p>}
      <button type="submit" disabled={pin.length < 4} className="mt-5 h-12 w-full rounded-full bg-foreground text-[14px] font-semibold text-background disabled:opacity-40">Open New sale</button>
      <p className="mt-5 text-[12.5px] leading-relaxed text-muted-foreground">Forgotten it? Sign out from the menu at the top, then sign in again with the shop’s password. That removes the PIN.</p>
      <Link to="/dashboard" className="mt-2 text-[13px] font-medium underline underline-offset-4">Back to the dashboard</Link>
    </form>
  );
}
