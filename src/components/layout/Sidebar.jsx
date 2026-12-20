import { useEffect, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, KeyRound, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { visibleNavGroups } from './navConfig';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { Mark } from '@/components/brand/Logo';

const PLAN_DAYS = { weekly: 7, monthly: 30, yearly: 365 };
// The same lit blue as the dashboard's icon tiles: it always means "you are here" or "start here".
const LIT = 'bg-gradient-to-br from-sky-400 to-blue-600 text-white';

function readSet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return fallback;
}

/** One row. The raised card slides to the page you open, and its icon lights up. */
function NavItem({ to, label, icon: Icon, end, collapsed, active, pillId }) {
  const still = useReducedMotion();
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        'group relative flex items-center rounded-[12px] text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        collapsed ? 'mx-auto h-10 w-10 justify-center' : 'h-9 gap-2.5 px-1.5',
        active ? 'font-semibold text-foreground' : 'font-medium text-foreground/65 hover:bg-foreground/[0.045] hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId={pillId}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
          className="absolute inset-0 rounded-[12px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_20px_-12px_rgba(15,23,42,0.25)] dark:border-white/10"
          aria-hidden="true"
        />
      )}
      <span className={cn('relative flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[8px] transition-colors',
        active ? cn(LIT, 'shadow-[0_4px_10px_-4px_rgba(37,99,235,0.8)]') : 'text-foreground/55 group-hover:text-foreground')}>
        <Icon size={active ? 15 : 17} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
      </span>
      {!collapsed && <span className="relative truncate">{label}</span>}
    </NavLink>
  );
}

/** How long the license still runs. Opens the Subscription page. */
function LicenseCard({ user, collapsed, active }) {
  const plan = String(user?.license_plan || '').toLowerCase();
  const lifetime = plan === 'lifetime';
  const days = typeof user?.days_remaining === 'number' ? Math.max(0, user.days_remaining) : null;
  const urgent = !lifetime && days != null && days <= 3;
  const warn = !lifetime && days != null && days <= 14;
  const text = lifetime ? 'Lifetime license' : days == null ? 'Subscription' : days === 0 ? 'License ends today' : `${days} day${days === 1 ? '' : 's'} left`;
  const share = Math.max(0.03, Math.min(1, (days || 0) / Math.max(PLAN_DAYS[plan] || 365, days || 1)));
  const dot = urgent ? 'bg-rose-500' : warn ? 'bg-amber-500' : 'bg-emerald-500';

  if (collapsed) {
    return (
      <Link to="/subscription" title={text} aria-label={`Subscription: ${text}`}
        className={cn('relative mx-auto flex h-10 w-10 items-center justify-center rounded-[12px] transition-colors hover:bg-foreground/[0.045]',
          urgent ? 'text-rose-600 dark:text-rose-400' : warn ? 'text-amber-600 dark:text-amber-400' : 'text-foreground/55 hover:text-foreground')}>
        <KeyRound size={17} strokeWidth={1.8} />
        <span className={cn('absolute right-2 top-2 h-1.5 w-1.5 rounded-full', dot)} />
      </Link>
    );
  }
  return (
    <Link to="/subscription"
      className={cn('block rounded-[16px] border px-3.5 py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        urgent ? 'border-rose-500/30 bg-rose-500/[0.07] hover:bg-rose-500/[0.11]'
          : warn ? 'border-amber-500/35 bg-amber-500/[0.08] hover:bg-amber-500/[0.13]'
            : cn('border-border/70 bg-card/70 hover:border-foreground/15 hover:bg-card', active && 'border-foreground/20 bg-card'))}>
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[12.5px] font-semibold"><span className={cn('h-1.5 w-1.5 rounded-full', dot)} />{text}</span>
        {!lifetime && (
          <span className={cn('text-[12px] font-medium', urgent ? 'text-rose-700 dark:text-rose-400' : warn ? 'text-amber-800 dark:text-amber-400' : 'text-muted-foreground')}>
            {warn ? 'Renew' : 'License'}
          </span>
        )}
      </span>
      {!lifetime && days != null && (
        <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-foreground/[0.08]">
          <span className={cn('block h-full rounded-full', urgent ? 'bg-rose-500' : warn ? 'bg-amber-500' : 'bg-gradient-to-r from-sky-400 to-blue-600')} style={{ width: `${share * 100}%` }} />
        </span>
      )}
    </Link>
  );
}

export default function SidebarNav({ className = '', collapsible = false, collapsed: collapsedProp, onToggleCollapsed }) {
  const location = useLocation();
  const { user } = useAuth();
  const features = useStoreFeatures();
  const groups = visibleNavGroups(features);
  const mainGroups = groups.filter((g) => g.placement !== 'footer');
  // The license card opens Subscription, so it needs no row of its own.
  const footerItems = groups.filter((g) => g.placement === 'footer').flatMap((g) => g.items).filter((i) => i.to !== '/subscription');
  const isCollapsed = collapsible && !!collapsedProp;
  const pillId = collapsible ? 'nav-here' : 'nav-here-phone';

  const toggleSidebar = () => {
    const next = !isCollapsed;
    try { localStorage.setItem('sidebar_collapsed', String(next)); } catch { /* ignore */ }
    onToggleCollapsed?.(next);
  };

  // Which sections are folded away (default: none), remembered per browser.
  const [closedGroups, setClosedGroups] = useState(() => readSet('pos_nav_closed_groups', new Set()));
  const toggleGroup = (label) => {
    setClosedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label); else next.add(label);
      try { localStorage.setItem('pos_nav_closed_groups', JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  };

  const isActive = (to) => location.pathname === to || location.pathname.startsWith(`${to}/`); // /vendors/12 is still Vendors
  // Navigating into a folded section opens it.
  useEffect(() => {
    const active = mainGroups.find((g) => g.items.some((i) => isActive(i.to)));
    if (active && closedGroups.has(active.label)) toggleGroup(active.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const storeName = user?.store_name || 'My store';

  return (
    <motion.div layoutRoot className={cn('flex h-full flex-col bg-background text-foreground', className)} style={collapsible ? { width: isCollapsed ? 72 : 248 } : undefined}>
      {/* Store */}
      <div className={cn('flex h-16 shrink-0 items-center', isCollapsed ? 'justify-center' : 'gap-3 pl-4 pr-3')}>
        <Link to="/dashboard" className="shrink-0 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${storeName}, open the dashboard`}>
          <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[12px] shadow-[0_8px_18px_-8px_rgba(37,99,235,0.8)]', LIT)}>
            <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
            <Mark size={20} className="relative" />
          </span>
        </Link>
        {!isCollapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold leading-tight tracking-tight">{storeName}</p>
            <p className="mt-0.5 truncate text-[12px] leading-tight text-muted-foreground">OsaTech POS</p>
          </div>
        )}
        {!isCollapsed && collapsible && (
          <button type="button" onClick={toggleSidebar} title="Make the menu narrow" aria-label="Collapse sidebar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>

      {/* New sale */}
      <div className={cn('shrink-0 pb-3 pt-1.5', isCollapsed ? 'px-3' : 'px-3.5')}>
        <Link
          to="/sales"
          title={isCollapsed ? 'New sale' : undefined}
          aria-label="New sale"
          aria-current={isActive('/sales') ? 'page' : undefined}
          className={cn(
            'relative flex items-center justify-center gap-2 overflow-hidden text-[14px] font-semibold outline-none transition-[filter,box-shadow] hover:brightness-[1.07] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            LIT, 'shadow-[0_10px_22px_-12px_rgba(37,99,235,0.9)]',
            isCollapsed ? 'mx-auto h-10 w-10 rounded-[12px]' : 'h-11 w-full rounded-[14px]'
          )}
        >
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
          <Plus size={17} strokeWidth={2.5} className="relative" />
          {!isCollapsed && <span className="relative">New sale</span>}
        </Link>
      </div>

      {/* Sections */}
      <motion.nav
        layoutScroll
        aria-label="Main"
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-5 [mask-image:linear-gradient(to_bottom,transparent,#000_10px,#000_calc(100%-22px),transparent)] [scrollbar-color:transparent_transparent] [scrollbar-width:thin] hover:[scrollbar-color:var(--border)_transparent]"
      >
        {mainGroups.map((group, gi) => {
          const open = isCollapsed || !closedGroups.has(group.label);
          const items = group.items.filter((i) => !i.primary);
          return (
            <div key={group.label} className={isCollapsed ? (gi > 0 ? 'pt-2' : 'pt-2.5') : 'pt-2.5'}>
              {isCollapsed ? (
                gi > 0 && <div className="mx-auto mb-2 h-px w-6 bg-border" aria-hidden="true" />
              ) : (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  aria-expanded={open}
                  className="group/h mb-0.5 flex h-7 w-full items-center justify-between rounded-lg px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-[12px] font-medium text-muted-foreground transition-colors group-hover/h:text-foreground">{group.label}</span>
                  <ChevronDown size={13} aria-hidden="true" className={cn('text-muted-foreground/70 opacity-0 transition duration-200 group-hover/h:opacity-100', !open && '-rotate-90 opacity-100')} />
                </button>
              )}
              <div className="grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none" style={{ gridTemplateRows: open ? '1fr' : '0fr' }} inert={!open}>
                {/* The small side padding keeps the raised card's shadow from being cut. */}
                <div className={cn('-mx-1 min-h-0 px-1', open ? 'pb-0.5' : 'overflow-hidden')}>
                  <div className={cn('grid', isCollapsed ? 'gap-1' : 'gap-px')}>
                    {items.map((item) => (
                      <NavItem key={item.to} {...item} collapsed={isCollapsed} active={isActive(item.to)} pillId={pillId} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </motion.nav>

      {/* License, settings */}
      <div className={cn('shrink-0 px-3 pb-3', isCollapsed && 'grid gap-1 border-t border-border/70 pt-2')}>
        <LicenseCard user={user} collapsed={isCollapsed} active={isActive('/subscription')} />
        {isCollapsed ? (
          <>
            {footerItems.filter((i) => i.to === '/settings').map((item) => <NavItem key={item.to} {...item} collapsed active={isActive(item.to)} pillId={pillId} />)}
            <button type="button" onClick={toggleSidebar} title="Make the menu wide" aria-label="Expand sidebar"
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-[12px] text-foreground/55 transition-colors hover:bg-foreground/[0.045] hover:text-foreground">
              <PanelLeftOpen size={17} />
            </button>
          </>
        ) : (
          <div className="mt-2 flex items-center gap-1">
            {footerItems.map((item) => (item.to === '/settings' ? (
              <div key={item.to} className="min-w-0 flex-1"><NavItem {...item} active={isActive(item.to)} pillId={pillId} /></div>
            ) : (
              <Link key={item.to} to={item.to} title={item.label} aria-label={item.label} aria-current={isActive(item.to) ? 'page' : undefined}
                className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  isActive(item.to) ? 'border border-border/60 bg-card text-primary shadow-[0_1px_2px_rgba(15,23,42,0.06)]' : 'text-foreground/55 hover:bg-foreground/[0.045] hover:text-foreground')}>
                <item.icon size={17} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            )))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
