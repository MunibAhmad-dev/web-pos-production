import {
  ShoppingCart, Pencil, XCircle, Undo2, ArrowDownLeft, ArrowUpRight, Trash2, Truck, Package, Boxes, Receipt, LogIn, Circle, UserPlus, UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// Same actions, colours and wording as the desktop's activity log (components/StaffAvatar.tsx).
const T = {
  green: 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400', amber: 'text-amber-600 bg-amber-500/10 dark:text-amber-400', red: 'text-rose-600 bg-rose-500/10 dark:text-rose-400',
  blue: 'text-sky-600 bg-sky-500/10 dark:text-sky-400', violet: 'text-violet-600 bg-violet-500/10 dark:text-violet-400', plain: 'text-foreground/70 bg-muted',
};
const ACTIONS = {
  'sale.create': [ShoppingCart, T.green, 'made a sale'], 'sale.edit': [Pencil, T.amber, 'edited a bill'], 'sale.cancel': [XCircle, T.red, 'cancelled a bill'],
  'sale.return': [Undo2, T.red, 'took a return'], 'sale.customer': [UserCog, T.amber, 'changed a bill’s customer'],
  'payment.receive': [ArrowDownLeft, T.green, 'received a payment'], 'payment.edit': [Pencil, T.amber, 'changed a payment'], 'payment.delete': [Trash2, T.red, 'deleted a payment'],
  'vendor_payment.create': [ArrowUpRight, T.plain, 'paid a vendor'], 'vendor_payment.edit': [Pencil, T.amber, 'changed a vendor payment'], 'vendor_payment.delete': [Trash2, T.red, 'deleted a vendor payment'],
  'purchase.create': [Truck, T.blue, 'added a purchase'], 'purchase.edit': [Pencil, T.amber, 'edited a purchase'], 'purchase.cancel': [XCircle, T.red, 'cancelled a purchase'], 'purchase.return': [Undo2, T.blue, 'returned stock'],
  'product.create': [Package, T.violet, 'added a product'], 'product.update': [Pencil, T.violet, 'updated a product'], 'product.delete': [Trash2, T.red, 'deleted a product'],
  'stock.adjust': [Boxes, 'text-cyan-600 bg-cyan-500/10 dark:text-cyan-400', 'adjusted stock'],
  'expense.create': [Receipt, 'text-orange-600 bg-orange-500/10 dark:text-orange-400', 'added an expense'], 'expense.delete': [Trash2, T.red, 'deleted an expense'],
  'customer.delete': [Trash2, T.red, 'deleted a customer'], 'vendor.delete': [Trash2, T.red, 'deleted a vendor'],
  'khata.delete': [Trash2, T.red, 'deleted a custom bill'], 'vendor_khata.delete': [Trash2, T.red, 'deleted a vendor custom bill'],
  'auth.login': [LogIn, T.blue, 'signed in'], 'user.create': [UserPlus, T.violet, 'added a staff account'], 'user.update': [UserCog, T.violet, 'changed a staff account'],
};
export const actionMeta = (a) => { const [icon, tone, verb] = ACTIONS[a] || [Circle, 'text-muted-foreground bg-muted', String(a || 'did something').replace(/[._]/g, ' ')]; return { icon, tone, verb }; };

export function relTime(ms) {
  if (!ms) return '';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24); if (d === 1) return 'yesterday';
  return d < 7 ? `${d} days ago` : new Date(ms).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
}

export const parseDetails = (d) => { if (typeof d !== 'string') return d || null; try { return JSON.parse(d); } catch { return null; } };

/** What a bill edit changed, line by line. */
export function EditChanges({ details, className }) {
  const d = parseDetails(details);
  if (!d || d.kind !== 'sale_edit') return null;
  const rs = (n) => `Rs ${Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK')}`;
  const changes = Array.isArray(d.changes) ? d.changes : [];
  return (
    <div className={cn('mt-1.5 space-y-1 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-[12px]', className)}>
      {changes.length === 0 && <p className="text-muted-foreground">No item quantities changed{Math.abs((d.discount_after || 0) - (d.discount_before || 0)) > 0.5 ? `. Discount ${rs(d.discount_before)} → ${rs(d.discount_after)}` : ''}.</p>}
      {changes.map((c, i) => (
        <p key={i} className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate">{c.name} <span className="text-muted-foreground">@ {rs(c.price)}</span> <span className="font-medium tabular-nums">{c.from === 0 ? `added ×${c.to}` : c.to === 0 ? `removed ×${c.from}` : `${c.from} → ${c.to}`}</span></span>
          <span className={cn('shrink-0 font-semibold tabular-nums', c.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>{c.amount < 0 ? '−' : '+'}{rs(c.amount)}</span>
        </p>
      ))}
      {Number(d.credit_created) > 0.5 && <p className="font-medium text-amber-700 dark:text-amber-400">{rs(d.paid)} was already paid on this bill. {rs(d.credit_created)} of it is now the customer’s credit.</p>}
    </div>
  );
}
