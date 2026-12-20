import { cn } from '@/lib/utils';

const GRADS = [
  'linear-gradient(135deg,#60a5fa,#4f46e5)', 'linear-gradient(135deg,#34d399,#059669)', 'linear-gradient(135deg,#fbbf24,#ea580c)',
  'linear-gradient(135deg,#f472b6,#db2777)', 'linear-gradient(135deg,#a78bfa,#7c3aed)', 'linear-gradient(135deg,#22d3ee,#0284c7)',
];
const gradient = (name) => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return GRADS[h % GRADS.length]; };
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

/** Round initials with a stable colour per person. */
export function StaffAvatar({ name, size = 28, className }) {
  const n = (name || '').trim() || '?';
  return (
    <span aria-hidden className={cn('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white', className)}
      style={{ width: size, height: size, background: gradient(n), fontSize: Math.max(9, Math.round(size * 0.38)), boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.18)' }}>
      {initials(n)}
    </span>
  );
}
