import { useEffect, useRef } from 'react';
import { Banknote, BookOpen, FileCheck, ScanBarcode, Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import CartLine from './CartLine';
import CustomerPicker from './CustomerPicker';
import { rs2 } from './lines';

const METHODS = [['cash', 'Cash', Banknote], ['online', 'Online', Smartphone], ['check', 'Cheque', FileCheck], ['udhaar', 'Udhaar', BookOpen]];

/** The dark face of a till: the one number both sides of the counter look at. */
export const TILL = 'bg-[radial-gradient(120%_140%_at_100%_0%,#2b4f96_0%,#16284f_45%,#0c1730_100%)] text-white';

/** Same figure as checkout: paisa show when there are any. */
const n0 = (n) => rs2(n).slice(3);

export default function OrderPanel({
  cart, lastTouched, onChangeLine, onRemoveLine, onClear,
  customers, balances, customerId, onCustomer, onNewCustomer,
  discount, onDiscount, discountType, onDiscountType,
  payMethod, onPayMethod, subtotal, discountAmount, total, onPay,
}) {
  const listRef = useRef(null);
  // Keep the line you just added or changed in sight on a long bill.
  useEffect(() => {
    if (!lastTouched) return;
    const box = listRef.current; const el = box?.querySelector(`[data-line="${CSS.escape(lastTouched.key)}"]`);
    if (!el || !box.clientHeight) return;
    const top = el.offsetTop - box.offsetTop; const bottom = top + el.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 8;
  }, [lastTouched]);

  const empty = cart.length === 0;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between px-5 pb-2.5 pt-4">
        <p className="text-[15px] font-semibold tracking-tight">
          Current sale{!empty && <span className="ml-2 text-[13px] font-normal text-muted-foreground">{cart.length} {cart.length === 1 ? 'product' : 'products'}</span>}
        </p>
        {!empty && (
          <button type="button" onClick={onClear} className="-mr-2 h-8 rounded-full px-3 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-400">Clear</button>
        )}
      </div>
      <div className="shrink-0 px-4 pb-2">
        <CustomerPicker customers={customers} balances={balances} value={customerId} onChange={onCustomer} onNew={onNewCustomer} needed={payMethod === 'udhaar'} />
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3.5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        {empty ? (
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center py-6 text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-[18px] bg-muted text-muted-foreground"><ScanBarcode size={24} strokeWidth={1.7} /></span>
            <p className="text-[14.5px] font-semibold">Start the sale</p>
            <p className="mt-1 max-w-[220px] text-[13px] text-muted-foreground">Tap a product or scan its barcode.</p>
          </div>
        ) : (
          <ul>{cart.map((l) => <CartLine key={l.key} line={l} onChange={onChangeLine} onRemove={onRemoveLine} />)}</ul>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 border-t border-border/60 p-3 short:space-y-2 short:p-2.5">
        {!empty && (
          <div className="flex items-center gap-2 pl-2">
            <span className="text-[13px] font-medium text-foreground/75">Discount</span>
            <div className="ml-auto inline-flex rounded-full bg-muted p-0.5">
              {[['percent', '%'], ['fixed', 'Rs']].map(([k, label]) => (
                <button key={k} type="button" aria-pressed={discountType === k} onClick={() => onDiscountType(k)}
                  className={cn('h-7 min-w-8 rounded-full px-2.5 text-[12px] font-semibold transition-colors', discountType === k ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.12)]' : 'text-muted-foreground hover:text-foreground')}>{label}</button>
              ))}
            </div>
            <input inputMode="decimal" value={discount} placeholder="0" aria-label="Discount"
              onChange={(e) => onDiscount(e.target.value.replace(/[^0-9.]/g, ''))}
              className="h-8 w-[88px] rounded-full border border-border bg-background px-3 text-right text-[13.5px] font-medium tabular-nums outline-none focus:border-primary" />
          </div>
        )}

        <div className="grid grid-cols-4 gap-1 rounded-[14px] bg-muted p-1" role="radiogroup" aria-label="Payment method">
          {METHODS.map(([key, label, Icon]) => {
            const on = payMethod === key;
            return (
              <button key={key} type="button" role="radio" aria-checked={on} onClick={() => onPayMethod(key)}
                className={cn('flex h-9 items-center justify-center gap-1.5 rounded-[11px] text-[12.5px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  on ? (key === 'udhaar' ? 'bg-amber-500 text-amber-950 shadow-[0_1px_3px_rgba(0,0,0,0.15)]' : 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.14)]') : 'text-muted-foreground hover:text-foreground')}>
                <Icon size={14} className="hidden xl:block" aria-hidden="true" />{label}
              </button>
            );
          })}
        </div>

        <div className={cn('rounded-[20px] p-3.5 short:p-2.5 shadow-[0_20px_40px_-24px_rgba(12,23,48,0.9)] ring-1 ring-inset ring-white/10', TILL)}>
          {discountAmount > 0 && (
            <div className="mb-2 space-y-1 border-b border-white/10 px-1.5 pb-2 text-[13px] text-white/70">
              <p className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">Rs {n0(subtotal)}</span></p>
              <p className="flex justify-between"><span>Discount{discountType === 'percent' && ` ${Math.min(100, Number(discount) || 0)}%`}</span><span className="tabular-nums">−Rs {n0(discountAmount)}</span></p>
            </div>
          )}
          <div className="flex flex-col gap-3 short:flex-row short:items-center">
            <div className="flex items-end justify-between gap-3 px-1.5 pt-0.5 short:pt-0">
              <span className="pb-1 short:sr-only text-[13.5px] font-medium text-white/75">Total</span>
              <span className={cn('min-w-0 truncate text-[clamp(28px,2.6vw,38px)] short:text-[27px] font-semibold leading-none tracking-[-0.035em] tabular-nums', empty && 'text-white/45')}><span className="mr-1 text-[0.42em] font-normal tracking-normal text-white/65">Rs</span>{n0(total)}</span>
            </div>
            <button type="button" onClick={onPay} disabled={empty}
              className="flex h-12 w-full min-w-0 items-center justify-center gap-2 rounded-[14px] bg-white text-[15px] short:h-11 short:flex-1 font-semibold text-[#0c1730] outline-none transition-colors hover:bg-sky-50 focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16284f] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/60">
              {empty ? 'Add products' : <>Take payment<kbd className="hidden rounded-md bg-[#0c1730]/[0.08] px-1.5 py-0.5 font-sans text-[11.5px] font-medium text-[#0c1730]/70 lg:inline">F12</kbd></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
