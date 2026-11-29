import { useEffect, useState } from 'react';
import { Infinity as InfinityIcon, RefreshCw, Copy, Check } from 'lucide-react';
import { fetchInstanceStatus, getSession } from '../api/cloudAuth';
import { cn } from '@/lib/utils';

const WHATSAPP = '0329-8748232';
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

/** License status — same plan / expiry the admin sets and the desktop app shows. */
export default function SubscriptionPage() {
  const s0 = getSession() || {};
  const [st, setSt] = useState({ plan: s0.license_plan || '', expiry: s0.license_expiry || null, approval: s0.approval_status, store: s0.store_name });
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const d = await fetchInstanceStatus();
      setSt({ plan: d.license_plan || '', expiry: d.license_expiry || null, approval: d.approval_status, store: d.store_name, revoked: !!d.license_revoked });
    } catch { /* offline — keep the last known status */ } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const lifetime = String(st.plan || '').toLowerCase() === 'lifetime' || (!st.expiry && st.approval === 'approved');
  const ms = st.expiry ? new Date(st.expiry).getTime() - Date.now() : null;
  const days = ms != null ? Math.max(0, Math.ceil(ms / 864e5)) : null;
  const ended = ms != null && ms <= 0;
  const urgent = !lifetime && !ended && days != null && days <= 7;
  const planDays = { weekly: 7, monthly: 30, yearly: 365 }[String(st.plan || '').toLowerCase()] || 30;
  const share = lifetime ? 1 : ended ? 0 : Math.max(0.03, Math.min(1, (days || 0) / Math.max(planDays, days || 1)));
  const R = 70, C = 2 * Math.PI * R;
  const status = st.revoked ? ['Blocked', 'bg-rose-500'] : lifetime ? ['Lifetime license', 'bg-emerald-500'] : ended ? ['Ended', 'bg-rose-500'] : urgent ? ['Renew soon', 'bg-amber-500'] : ['Active', 'bg-emerald-500'];

  const copy = async () => {
    try { await navigator.clipboard.writeText(WHATSAPP.replace(/-/g, '')); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-8 pb-12">
      <div className="grid items-center gap-8 rounded-[28px] border border-border/70 bg-card p-7 md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-1 text-[13px] font-medium">
              <span className={cn('h-2 w-2 rounded-full', status[1])} /> {status[0]}
            </span>
            {st.store && <span className="text-[13px] text-muted-foreground">{st.store}</span>}
          </div>
          <h1 className="mt-4 text-[34px] font-semibold leading-tight tracking-tight">
            {lifetime ? 'Yours for good.' : ended ? 'Your license has ended.' : `${days} day${days === 1 ? '' : 's'} left`}
          </h1>
          <p className="mt-2 text-[14px] text-muted-foreground">
            {lifetime ? 'This shop has a lifetime license. No renewals, ever.'
              : ended ? 'Renew to keep selling. Your data is safe and comes back as soon as the license is renewed.'
                : `Plan: ${st.plan || '—'} · ends ${fmtDate(st.expiry)}`}
          </p>
          <button type="button" onClick={load} disabled={loading}
            className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 px-4 text-[13px] font-medium hover:bg-muted disabled:opacity-60">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Check again
          </button>
        </div>
        <div className="relative mx-auto h-[170px] w-[170px]">
          <svg viewBox="0 0 170 170" className="h-full w-full -rotate-90">
            <circle cx="85" cy="85" r={R} fill="none" strokeWidth="10" className="stroke-muted" />
            <circle cx="85" cy="85" r={R} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - share)}
              className={cn(lifetime ? 'stroke-foreground' : ended ? 'stroke-rose-500' : urgent ? 'stroke-amber-500' : 'stroke-foreground')} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {lifetime ? <InfinityIcon size={34} /> : <span className="text-[38px] font-semibold tabular-nums">{ended ? 0 : days ?? '—'}</span>}
            <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{lifetime ? 'Lifetime' : 'Days left'}</span>
          </div>
        </div>
      </div>

      {!lifetime && (
        <div className={cn('rounded-[24px] border p-6', urgent || ended ? 'border-amber-500/40 bg-amber-500/[0.06]' : 'border-border/70 bg-card')}>
          <p className="text-[15px] font-semibold">How to renew</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">Send the payment and its screenshot to OsaTech on WhatsApp. The new date shows here and on every counter PC as soon as it is confirmed.</p>
          <p dir="rtl" className="mt-2 text-right text-[14px] text-muted-foreground">ادائیگی کر کے اس کی تصویر اوسا ٹیک کو واٹس ایپ پر بھیج دیں۔ تصدیق کے بعد نئی تاریخ یہاں اور سب کمپیوٹرز پر آ جائے گی۔</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-muted px-4 py-2 text-[14px] font-semibold tabular-nums">WhatsApp {WHATSAPP}</span>
            <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/80 px-3.5 text-[13px] font-medium hover:bg-muted">
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy number'}
            </button>
          </div>
        </div>
      )}
      <p className="text-center text-[12.5px] text-muted-foreground">Your shop data stays safe in the cloud and on your counter PCs, even if a license ends.</p>
    </div>
  );
}
