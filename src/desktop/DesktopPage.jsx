import { useDesktopApi, all } from './records';

/**
 * Frame for a screen that is the same as in the desktop app: connects it to this shop's records.
 * `fill` screens take the window's height and scroll inside, as they do on the counter PC.
 */
export default function DesktopPage({ fill, children }) {
  useDesktopApi();
  // The desktop's papers print window.__storeName; the counter app never sets it, so they said "Store".
  try { const s = all('settings')[0]; window.__storeName = s?.store_name || s?.business_name || JSON.parse(localStorage.getItem('shop_session') || 'null')?.store_name || undefined; } catch { /* records not ready */ }
  return <div className={fill ? 'lg:-my-3 h-[calc(100dvh-6rem-var(--notice-h,0px))] lg:h-[calc(100dvh-6.5rem-var(--notice-h,0px))]' : undefined}>{children}</div>;
}
