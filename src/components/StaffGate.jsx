import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchStaff, getCurrentStaff, onStaffChange, staffLogin } from '../lib/staff';
import { cn } from '@/lib/utils';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/**
 * "Who is working?" — shown when the shop has staff accounts and nobody has signed in on this tab.
 * Shops without staff accounts go straight in (the owner), exactly as before.
 */
export default function StaffGate({ children }) {
  const { user: shop } = useAuth();
  const [current, setCurrent] = useState(getCurrentStaff);
  const [staff, setStaff] = useState(null);
  const [selected, setSelected] = useState('owner');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  const inputRef = useRef(null);

  useEffect(() => onStaffChange(setCurrent), []);
  useEffect(() => { fetchStaff().then(setStaff); }, []);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!current) setTimeout(() => inputRef.current?.focus(), 50); }, [current, selected]);

  if (staff === null) return children;                    // still checking — don't block the screen
  if (!staff.users.length || current) return children;    // no staff accounts, or already signed in

  const accounts = [{ key: 'owner', name: staff.owner?.name || shop?.owner_name || 'Owner', role: 'owner' },
    ...staff.users.map((u) => ({ key: u.username, name: u.full_name, role: u.role }))];
  const acc = accounts.find((a) => a.key === selected) || accounts[0];

  const submit = async (e) => {
    e.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true); setError('');
    const r = await staffLogin(acc.key === 'owner' ? { owner: true, password } : { username: acc.key, password });
    setBusy(false);
    if (!r.ok) { setError(r.error); setPassword(''); inputRef.current?.focus(); }
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-background px-4">
      <div className="absolute left-0 right-0 top-6 flex justify-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-1 text-[12px] text-muted-foreground">
          <Lock size={12} /> {shop?.store_name || 'Your shop'} · sign in to continue
        </span>
      </div>
      <p className="text-[14px] text-muted-foreground">{now.toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <p className="mt-1 text-[64px] font-extralight leading-none tracking-tight tabular-nums sm:text-[96px]">
        {now.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]m/i, '')}
        <span className="ml-2 text-[18px] font-normal text-muted-foreground">{now.getHours() < 12 ? 'am' : 'pm'}</span>
      </p>

      <p className="mt-10 text-[13px] text-muted-foreground">Who is working?</p>
      <div role="radiogroup" aria-label="Who is working?" className="mt-4 flex max-w-[560px] flex-wrap justify-center gap-4">
        {accounts.map((a) => {
          const on = a.key === selected;
          return (
            <button key={a.key} type="button" role="radio" aria-checked={on}
              onClick={() => { setSelected(a.key); setPassword(''); setError(''); }}
              className={cn('flex w-[84px] flex-col items-center gap-2 transition-all', on ? 'opacity-100' : 'opacity-60 hover:opacity-90')}>
              <span className={cn('flex h-14 w-14 items-center justify-center rounded-full bg-foreground text-[17px] font-semibold text-background transition-shadow',
                on && 'ring-2 ring-foreground ring-offset-4 ring-offset-background')}>{initials(a.name)}</span>
              <span className={cn('max-w-[84px] truncate text-[12.5px]', on ? 'font-semibold' : 'font-medium')}>{a.name.split(' ')[0]}</span>
              <span className="-mt-1.5 text-[10.5px] capitalize text-muted-foreground">{a.role}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={submit} className="mt-7 flex w-full max-w-[360px] flex-col items-center">
        <p className="mb-3 text-[13px] text-muted-foreground">
          {acc.key === 'owner' ? 'Owner: enter the shop account password' : `Enter ${acc.name.split(' ')[0]}’s password`}
        </p>
        <div className={cn('flex h-[52px] w-full items-center gap-1.5 rounded-full border bg-card pl-5 pr-1.5 transition-colors', error ? 'border-rose-500/60' : 'border-border/80 focus-within:border-foreground/40')}>
          <input ref={inputRef} type="password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }}
            placeholder="Password" autoComplete="current-password" aria-label="Password"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
          <button type="submit" disabled={!password.trim() || busy} aria-label="Sign in"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
          </button>
        </div>
        <p className={cn('mt-3 h-5 text-[12.5px]', error ? 'text-rose-600 dark:text-rose-400' : 'text-transparent')}>{error || '.'}</p>
      </form>
    </div>
  );
}
