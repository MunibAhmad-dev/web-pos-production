import { cn } from '@/lib/utils';
import { daysLeft, expiryWords, SOON } from '@/lib/pharmacy';

export const EXPIRY_TONE = { expired: 'bg-rose-500/12 text-rose-800 dark:text-rose-300', soon: 'bg-amber-500/15 text-amber-900 dark:text-amber-300', ok: 'bg-muted text-muted-foreground' };
export const toneOfDays = (d) => (d == null ? 'ok' : d < 0 ? 'expired' : d <= SOON ? 'soon' : 'ok');

/** "Expired" or "Expires in 12 days", coloured by how urgent it is. */
export default function ExpiryMark({ date, days = daysLeft(date), className }) {
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium leading-4 tabular-nums', EXPIRY_TONE[toneOfDays(days)], className)}>{expiryWords(days)}</span>;
}
