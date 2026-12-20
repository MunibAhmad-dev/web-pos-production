import { useDesktopApi } from './records';

/**
 * Frame for a screen that is the same as in the desktop app: connects it to this shop's records.
 * `fill` screens take the window's height and scroll inside, as they do on the counter PC.
 */
export default function DesktopPage({ fill, children }) {
  useDesktopApi();
  return <div className={fill ? 'lg:-my-3 h-[calc(100dvh-6rem-var(--notice-h,0px))] lg:h-[calc(100dvh-6.5rem-var(--notice-h,0px))]' : undefined}>{children}</div>;
}
