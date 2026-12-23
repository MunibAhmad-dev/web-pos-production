import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw, Store, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import CopyButton from '@/components/CopyButton';
import { licenseOf } from '@/lib/license';
import { waLink } from './auth/authUtils';
import { cn } from '@/lib/utils';

// The desktop's Subscription screen (src/renderer/pages/Subscription.tsx). Keys are typed at the counter PC; the web follows the
// plan OsaTech sets for the shop.
const SUPPORT = { whatsapp: '0329-8748232', email: 'munibahmad4735@gmail.com', jazzcash: '0329-8748232' };
const PLAN_DAYS = { weekly: 7, monthly: 30, yearly: 365 };
const longDate = (d) => d.toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const R = 92; const C = 2 * Math.PI * R;
const card = 'flex flex-col rounded-[22px] border border-border/60 bg-card p-6';

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((until - now) / 1000));
  return (
    <div className="mt-7 flex gap-6" aria-hidden="true">
      {[[Math.floor(s / 86400), 'days'], [Math.floor(s / 3600) % 24, 'hours'], [Math.floor(s / 60) % 60, 'minutes'], [s % 60, 'seconds']].map(([n, l]) => (
        <div key={l}><p className="text-[26px] font-light leading-none tracking-tight tabular-nums">{String(n).padStart(2, '0')}</p><p className="mt-1.5 text-[12px] text-muted-foreground">{l}</p></div>
      ))}
    </div>
  );
}

export default function SubscriptionPage() {
  const { user, refreshStatus } = useAuth();
  const [checking, setChecking] = useState(false); const [note, setNote] = useState('');
  const check = useCallback(async (said) => {
    setChecking(true);
    try { await refreshStatus(); if (said) setNote('Up to date.'); } catch { if (said) setNote('Can’t reach the server. Showing what was last known.'); } finally { setChecking(false); }
  }, [refreshStatus]);
  useEffect(() => { check(false); }, [check]);

  const L = licenseOf(user); const { lifetime, ended, none, revoked, days } = L;
  const urgent = !lifetime && !ended && !none && days <= 7; const stopped = ended || revoked;
  const share = lifetime ? 1 : none || stopped ? 0 : Math.max(0.03, Math.min(1, days / Math.max(PLAN_DAYS[L.plan] || 30, days)));
  const [status, dot] = revoked ? ['Stopped', 'bg-rose-500'] : lifetime ? ['Lifetime license', 'bg-emerald-500'] : none ? ['No license yet', 'bg-amber-500'] : ended ? ['Ended', 'bg-rose-500'] : urgent ? ['Renew soon', 'bg-amber-500'] : ['Active', 'bg-emerald-500'];
  const shopId = String(user?.instance_id || '');

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-12 pb-16 pt-2">
      <section className="grid items-center gap-10 md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-1 text-[12.5px] font-medium"><i className={cn('h-2 w-2 rounded-full', dot)} />{status}</span>
            {user?.store_name && <span className="text-[13px] text-muted-foreground">{user.store_name}</span>}
          </div>
          <h1 className="mt-6 text-balance text-[38px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[48px]">
            {revoked ? 'Your license was stopped.' : lifetime ? 'Yours for good.' : none ? 'No license on this shop yet.' : ended ? 'Your license date has passed.' : urgent ? `${days} day${days === 1 ? '' : 's'} left. Time to renew.` : 'You’re all set.'}
          </h1>
          <p className="mt-3 max-w-[480px] text-[14.5px] leading-relaxed text-muted-foreground">
            {revoked ? 'Message OsaTech to find out why and switch it on again. Your data is safe.'
              : lifetime ? 'This shop has a lifetime license. No renewals, ever.'
                : none ? 'Ask OsaTech for a plan. It shows here and on your counter PCs once it is set.'
                  : ended ? `The date we have is ${longDate(L.expiry)}. If you already typed a new key at the counter PC, message OsaTech and we’ll update it here. Your data is safe.`
                    : `${L.label}, until ${longDate(L.expiry)}. Renewing early never loses days.`}
          </p>
          {urgent && !stopped && <Countdown until={L.expiry.getTime()} />}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => check(true)} disabled={checking} className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 px-4 text-[13px] font-medium hover:bg-muted disabled:opacity-60"><RefreshCw size={14} className={checking ? 'animate-spin' : ''} /> Check again</button>
            <span role="status" className="text-[13px] text-muted-foreground">{checking ? '' : note}</span>
          </div>
        </div>
        <div className="relative mx-auto h-[228px] w-[228px]">
          <svg viewBox="0 0 228 228" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="114" cy="114" r={R} fill="none" strokeWidth="10" className="stroke-muted" />
            {share > 0 && <circle cx="114" cy="114" r={R} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - share)} className={urgent ? 'stroke-amber-500' : 'stroke-foreground'} />}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-[64px] font-light leading-none tracking-[-0.04em] tabular-nums">{lifetime ? '∞' : days ?? 0}</p>
            <p className="mt-2 text-[13px] font-medium text-muted-foreground">{lifetime ? 'lifetime' : days === 1 ? 'day left' : 'days left'}</p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-[20px] font-semibold tracking-tight">{lifetime ? 'Need help?' : none ? 'How to get a license' : 'How to renew'}</h2>
        {!lifetime && <p dir="rtl" lang="ur" className="mt-2 text-right text-[15px] leading-[2] text-muted-foreground">ادائیگی کر کے اس کی تصویر اور شاپ نمبر اوسا ٹیک کو واٹس ایپ پر بھیج دیں۔ تصدیق کے بعد نئی تاریخ یہاں اور سب کمپیوٹرز پر آ جائے گی۔</p>}
        <div className={cn('mt-4 grid gap-4', lifetime ? 'md:grid-cols-2' : 'md:grid-cols-3')}>
          {!lifetime && (
            <div className={card}>
              <p className="flex items-center gap-2 text-[15px] font-semibold"><Wallet size={16} className="text-muted-foreground" /> 1. Send the payment</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Ask on WhatsApp for the price or an Easypaisa number.</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/50 px-4 py-3"><div><p className="text-[12.5px] text-muted-foreground">JazzCash</p><p className="text-[15px] font-semibold tabular-nums">{SUPPORT.jazzcash}</p></div><CopyButton value={SUPPORT.jazzcash.replace(/-/g, '')} /></div>
            </div>
          )}
          <div className={card}>
            <p className="flex items-center gap-2 text-[15px] font-semibold"><Store size={16} className="text-muted-foreground" /> {lifetime ? 'Your shop ID' : '2. Send your shop ID'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{lifetime ? 'OsaTech may ask for it when helping you.' : 'With a picture of the payment, so it goes to the right shop.'}</p>
            <p className="mt-4 select-all break-all rounded-2xl bg-muted/50 px-4 py-3 text-[13px] leading-relaxed tabular-nums">{shopId || 'Not known yet'}</p>
            <CopyButton value={shopId} label="Copy shop ID" className="mt-3 self-start" />
          </div>
          <div className={card}>
            <p className="flex items-center gap-2 text-[15px] font-semibold"><MessageCircle size={16} className="text-muted-foreground" /> {lifetime ? 'Talk to us' : '3. We switch it on'}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{lifetime ? 'Usually a reply within a few hours, Monday to Saturday.' : 'The new date shows here and on every counter PC. Usually within a few hours, Monday to Saturday.'}</p>
            <a target="_blank" rel="noopener noreferrer" href={waLink(lifetime ? `Assalam o Alaikum, I need help with ${user?.store_name || 'my shop'}.` : `Assalam o Alaikum, I want to renew the license of ${user?.store_name || 'my shop'}. Shop ID: ${shopId}`)}
              className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background"><MessageCircle size={15} /> WhatsApp {SUPPORT.whatsapp}</a>
            <p className="mt-3 break-all text-[12.5px] text-muted-foreground">{SUPPORT.email}</p>
          </div>
        </div>
      </section>
      <p className="text-center text-[12.5px] text-muted-foreground">Your shop data stays safe in the cloud and on your counter PCs, even if a license ends.</p>
    </div>
  );
}
