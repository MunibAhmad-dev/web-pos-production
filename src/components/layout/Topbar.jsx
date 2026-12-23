import { licenseOf } from '@/lib/license';
import { localStamp } from '@/lib/customerAccount';
import { useState, useMemo, useRef, useEffect } from 'react';
import { Menu, LogOut, Settings, Search, Bell, Package, AlertTriangle, BellRing, Sun, Moon, Info, Clock, ListChecks, UserRoundCog } from 'lucide-react';
import { getCurrentStaff, onStaffChange, setCurrentStaff } from '@/lib/staff';
import { useTheme } from 'next-themes';
import { Link } from 'react-router-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useDataStore } from '@/store/dataStore';
import { daysLeft, expiryWords, groupLots, inStock, isMedicine, SOON } from '@/lib/pharmacy';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { useLowStockThreshold } from '@/hooks/useLowStockThreshold';
import { StaffAvatar } from '@/desktop/components/StaffAvatar';
import Calculator from './Calculator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { navGroups } from './navConfig';
import { cn } from '@/lib/utils';

function NotificationBell({ udharCount = 0 }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const { list } = useDataStore();
  const threshold = useLowStockThreshold();

  const lowStockItems = useMemo(() => {
    const products = list('product');
    return products
      .filter((p) => Number(p.stock ?? 0) >= 0 && Number(p.stock ?? 0) <= threshold)
      .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0))
      .slice(0, 8);
  }, [list, threshold]);

  // Medicines past their date, or close to it (shops with the pharmacy module)
  const { pharmacy } = useStoreFeatures();
  const expiring = useMemo(() => {
    if (!pharmacy) return [];
    const lots = groupLots(list('product_batch')); const rows = [];
    for (const p of list('product')) {
      if (!isMedicine(p) || !(Number(p.stock) > 0)) continue;
      const mine = inStock(lots.get(String(p.id)));
      for (const l of mine.length ? mine : [p]) { const days = daysLeft(l.expiry_date); if (days != null && days <= SOON) rows.push({ key: `${p.id}-${l.id}`, p, no: l.batch_no, days }); }
    }
    return rows.sort((a, b) => a.days - b.days);
  }, [list, pharmacy]);

  const today = localStamp().slice(0, 10);
  const overdueReminders = useMemo(() => {
    return list('payment_reminder').filter(
      (r) => (r.status === 'pending' || !r.status) && r.due_date && r.due_date < today
    );
  }, [list, today]);

  const totalCount = lowStockItems.length + udharCount + overdueReminders.length + expiring.length;

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={totalCount ? `Notifications, ${totalCount}` : 'Notifications'}
        aria-expanded={open}
        className={TOOL}
      >
        <Bell size={15} />
        {totalCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {totalCount > 99 ? '99+' : totalCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Notifications</p>
            {totalCount > 0 && (
              <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-bold text-red-500">
                {totalCount} alert{totalCount !== 1 ? 's' : ''}
              </span>
            )}
          </div>

          <div className="max-h-[420px] overflow-y-auto">
            {totalCount === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <div className="rounded-xl bg-emerald-500/10 p-3">
                  <Bell size={18} className="text-emerald-500" />
                </div>
                <p className="text-sm font-medium text-foreground">All good</p>
                <p className="text-xs text-muted-foreground">No alerts right now</p>
              </div>
            ) : (
              <>
                {expiring.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 bg-rose-500/5 px-4 py-2">
                      <AlertTriangle size={11} className="text-rose-500" />
                      <p className="text-[12px] font-semibold text-rose-700 dark:text-rose-400">Medicines to check: {expiring.length}</p>
                    </div>
                    {expiring.slice(0, 6).map((r) => (
                      <Link key={r.key} to={`/products?product=${r.p.id}`} onClick={() => setOpen(false)} className="flex items-center justify-between gap-3 border-b border-border/30 px-4 py-2.5 transition-colors last:border-0 hover:bg-accent/50">
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-foreground">{r.p.name}</span>{r.no && <span className="block truncate text-xs text-muted-foreground">Batch {r.no}</span>}</span>
                        <span className={cn('shrink-0 text-xs font-semibold', r.days < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400')}>{expiryWords(r.days)}</span>
                      </Link>
                    ))}
                    {expiring.length > 6 && <Link to={`/products?stock=${expiring[0].days < 0 ? 'expired' : 'soon'}`} onClick={() => setOpen(false)} className="block px-4 py-2 text-center text-xs text-primary hover:underline">See all {expiring.length}</Link>}
                  </div>
                )}
                {lowStockItems.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 bg-amber-500/5 px-4 py-2">
                      <AlertTriangle size={11} className="text-amber-500" />
                      <p className="text-[12px] font-semibold text-amber-600">
                        Low stock: {lowStockItems.length}
                      </p>
                    </div>
                    {lowStockItems.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 border-b border-border/30 px-4 py-2.5 last:border-0 hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
                          <Package size={13} className="text-amber-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
                          <p className={cn('text-xs font-semibold', Number(p.stock) <= 0 ? 'text-red-500' : 'text-amber-500')}>
                            {Number(p.stock) <= 0 ? 'Out of stock' : `${p.stock} ${p.unit || 'units'} left`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {udharCount > 0 && (
                  <div>
                    <div className="flex items-center gap-2 bg-red-500/5 px-4 py-2">
                      <AlertTriangle size={11} className="text-red-500" />
                      <p className="text-[12px] font-semibold text-red-600">
                        Udhar due: {udharCount} customer{udharCount !== 1 ? 's' : ''}
                      </p>
                    </div>
                    <div className="px-4 py-3 text-sm text-muted-foreground">
                      {udharCount} customer{udharCount !== 1 ? 's have' : ' has'} overdue payments.
                    </div>
                  </div>
                )}

                {overdueReminders.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 bg-orange-500/5 px-4 py-2">
                      <BellRing size={11} className="text-orange-500" />
                      <p className="text-[12px] font-semibold text-orange-600">
                        Payment reminders: {overdueReminders.length} overdue
                      </p>
                    </div>
                    {overdueReminders.slice(0, 4).map((r) => (
                      <div key={r.id} className="flex items-center gap-3 border-b border-border/30 px-4 py-2.5 last:border-0 hover:bg-accent/50 transition-colors">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/10">
                          <BellRing size={13} className="text-orange-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{r.title}</p>
                          {r.amount > 0 && (
                            <p className="text-xs font-semibold text-orange-600">PKR {Math.round(r.amount).toLocaleString('en-PK')} due</p>
                          )}
                        </div>
                      </div>
                    ))}
                    {overdueReminders.length > 4 && (
                      <Link to="/payment-reminders" onClick={() => setOpen(false)} className="block px-4 py-2 text-xs text-center text-primary hover:underline">
                        View all {overdueReminders.length} reminders →
                      </Link>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const TOOL = 'relative flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground max-sm:h-9 max-sm:w-9';

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const label = dark ? 'Light theme' : 'Dark theme';
  return <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={label} title={label} className={cn(TOOL, 'max-sm:hidden')}>{dark ? <Sun size={15} /> : <Moon size={15} />}</button>;
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const [staff, setStaff] = useState(getCurrentStaff);
  useEffect(() => onStaffChange(setStaff), []);
  const name = staff?.full_name || user?.owner_name || user?.store_name || 'Account';
  const { days } = licenseOf(user);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="Account menu"
            className="flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card py-[3px] pl-[3px] pr-3 text-[12.5px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:border-foreground/20 max-lg:pr-[3px]"
          >
            <StaffAvatar name={name} size={28} />
            <span className="hidden max-w-[110px] truncate lg:inline">{staff ? name.split(' ')[0] : name}</span>
          </button>
        }
      />
      <DropdownMenuContent align="end" sideOffset={10} className="w-64 rounded-[18px] border-border/60 p-1.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3 px-2 py-2.5">
          <StaffAvatar name={name} size={40} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{staff ? <span className="capitalize">{staff.role} · </span> : null}{user?.store_name}</p>
            {user?.mobile && <p className="truncate text-xs text-muted-foreground tabular-nums">{user.mobile}</p>}
          </div>
        </div>
        {days !== null && (
          <div className={cn(
            'mx-1.5 mb-1.5 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs',
            days <= 14 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-muted text-muted-foreground'
          )}>
            <Clock size={13} className="shrink-0" />
            {days > 0 ? `License: ${days} day${days === 1 ? '' : 's'} left` : 'License ended'}
          </div>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate('/settings')} className="h-9 gap-2.5 rounded-xl px-2.5">
          <Settings /> Settings
        </DropdownMenuItem>
        {/* Phones have no room for the theme button in the bar */}
        <DropdownMenuItem onClick={() => setTheme(dark ? 'light' : 'dark')} className="h-9 gap-2.5 rounded-xl px-2.5 sm:hidden">
          {dark ? <Sun /> : <Moon />} {dark ? 'Light theme' : 'Dark theme'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/about')} className="h-9 gap-2.5 rounded-xl px-2.5">
          <Info /> About OsaTech
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/activity')} className="h-9 gap-2.5 rounded-xl px-2.5">
          <ListChecks /> Activity log
        </DropdownMenuItem>
        {staff && (
          <DropdownMenuItem onClick={() => setCurrentStaff(null)} className="h-9 gap-2.5 rounded-xl px-2.5">
            <UserRoundCog /> Switch user
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} variant="destructive" className="h-9 gap-2.5 rounded-xl px-2.5">
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const pill = 'rounded-full border border-border/70 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

export default function Topbar({ onMenuClick, title, udharCount = 0 }) {
  const location = useLocation();
  const { user } = useAuth();
  const isMac = typeof navigator !== 'undefined' && navigator.platform?.toUpperCase().includes('MAC');
  const activeGroup = navGroups.find((g) => g.items.some((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`)));
  const openSearch = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true }));
  const { days } = licenseOf(user);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border/50 bg-background/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={onMenuClick} aria-label="Open menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 text-muted-foreground transition-colors hover:text-foreground lg:hidden">
          <Menu size={17} />
        </button>
        <div className="min-w-0">
          {activeGroup && <p className="hidden text-[11.5px] leading-tight text-muted-foreground sm:block">{activeGroup.label}</p>}
          <h1 className="truncate text-[17px] font-semibold leading-tight tracking-tight text-foreground">{title}</h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <span className="hidden whitespace-nowrap text-[12.5px] font-medium tabular-nums text-muted-foreground xl:block">
          {new Date().toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
        {days != null && days <= 15 && (
          <Link to="/subscription" title="Renew your subscription"
            className={cn('hidden h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors md:flex',
              days <= 7 ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 dark:text-rose-400' : 'border-amber-500/35 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:text-amber-400')}>
            <i className={cn('h-1.5 w-1.5 rounded-full', days <= 7 ? 'bg-rose-500' : 'bg-amber-500')} aria-hidden="true" />
            {days ? `${days} day${days === 1 ? '' : 's'} left` : 'License ended'}
          </Link>
        )}
        <button type="button" onClick={openSearch} aria-label="Search"
          className={cn(pill, 'flex h-9 items-center gap-2.5 text-[12.5px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground max-md:w-9 max-md:justify-center md:pl-3.5 md:pr-1.5')}>
          <Search size={14} />
          <span className="hidden w-[92px] text-left md:inline">Search…</span>
          <kbd className="hidden h-6 items-center rounded-full bg-muted px-2 font-sans text-[10.5px] font-semibold md:inline-flex">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <ProfileMenu />
        <div className={cn(pill, 'flex items-center gap-0.5 p-[3px] max-sm:p-0')}>
          <Calculator className={cn(TOOL, 'max-sm:hidden')} />
          <ThemeButton />
          <NotificationBell udharCount={udharCount} />
        </div>
      </div>
    </header>
  );
}
