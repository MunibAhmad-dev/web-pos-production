import { licenseOf } from '@/lib/license';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, KeyRound, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { visibleNavGroups } from './navConfig';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { useDataStore } from '@/store/dataStore';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { Mark } from '@/components/brand/Logo';

/* The desktop app's sidebar: same sizes, order and quiet grey highlight. */

function readSet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return fallback;
}

function NavItem({ to, label, icon: Icon, end, collapsed, active, pillId }) {
  const still = useReducedMotion();
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        'group relative flex h-9 items-center rounded-[10px] text-[13px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11 max-lg:text-[14px]',
        collapsed ? 'justify-center' : 'gap-3 px-2.5',
        active ? 'font-semibold text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId={pillId}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
          className="absolute inset-0 rounded-[10px] bg-foreground/[0.065] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--border)_60%,transparent)] dark:bg-white/[0.08]"
          aria-hidden="true"
        />
      )}
      <Icon size={17} strokeWidth={active ? 2.1 : 1.75} aria-hidden="true" className="relative shrink-0" />
      {!collapsed && <span className="relative truncate">{label}</span>}
    </NavLink>
  );
}

const PLAN_DAYS = { weekly: 7, monthly: 30, yearly: 365 };

/** How long the license still runs. Opens Subscription. */
function LicenseCard({ user, collapsed }) {
  const { plan, lifetime, days, ended, revoked } = licenseOf(user);
  const urgent = revoked || (!lifetime && days != null && days <= 7);
  const warn = !lifetime && !urgent && days != null && days <= 15;
  const text = revoked ? 'License stopped' : lifetime ? 'Lifetime license' : days == null ? 'Subscription' : ended ? 'License ended' : `${days} day${days === 1 ? '' : 's'} left`;
  if (collapsed) {
    return (
      <Link to="/subscription" title={text} aria-label={text}
        className={cn('flex h-9 w-9 items-center justify-center rounded-[10px] transition-colors',
          urgent ? 'bg-rose-500/10 text-rose-600' : warn ? 'bg-amber-500/10 text-amber-600' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
        <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    );
  }
  const share = days == null ? 0 : Math.max(0.02, Math.min(1, days / (PLAN_DAYS[plan] || Math.max(30, days))));
  return (
    <Link to="/subscription"
      className={cn('block rounded-[14px] border px-3.5 py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        urgent ? 'border-rose-500/30 bg-rose-500/[0.06] hover:bg-rose-500/10' : warn ? 'border-amber-500/30 bg-amber-500/[0.06] hover:bg-amber-500/10' : 'border-border/60 hover:bg-muted/50')}>
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[12.5px] font-semibold">
          <i className={cn('h-1.5 w-1.5 shrink-0 rounded-full', urgent ? 'bg-rose-500' : warn ? 'bg-amber-500' : 'bg-emerald-500')} aria-hidden="true" />
          <span className="truncate tabular-nums">{text}</span>
        </span>
        {!lifetime && (
          <span className={cn('text-[11.5px] font-medium', urgent ? 'text-rose-700 dark:text-rose-400' : warn ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>
            {urgent || warn ? 'Renew' : 'Manage'}
          </span>
        )}
      </span>
      {!lifetime && days != null && (
        <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <span className={cn('block h-full rounded-full', urgent ? 'bg-rose-500' : warn ? 'bg-amber-500' : 'bg-foreground/70')} style={{ width: `${share * 100}%` }} />
        </span>
      )}
    </Link>
  );
}

export default function SidebarNav({ className = '', collapsible = false, collapsed: collapsedProp, onToggleCollapsed }) {
  const location = useLocation();
  const { user } = useAuth();
  const { list } = useDataStore();
  const groups = visibleNavGroups(useStoreFeatures());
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
    const active = groups.find((g) => g.items.some((i) => isActive(i.to)));
    if (active && closedGroups.has(active.label)) toggleGroup(active.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Bring the open page into view when its row sits below the fold.
  const navRef = useRef(null);
  useEffect(() => { navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }); }, [location.pathname]);

  const storeName = user?.store_name || 'My store';
  const logo = list('settings')?.[0]?.store_logo;

  return (
    <motion.div layoutRoot className={cn('flex h-full flex-col bg-card text-foreground', className)} style={collapsible ? { width: isCollapsed ? 76 : 248 } : undefined}>
      <div className={cn('flex h-16 shrink-0 items-center', isCollapsed ? 'justify-center px-3' : 'gap-3 px-4')}>
        <Link to="/dashboard" aria-label={`${storeName}, open the dashboard`}
          className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-border/70 bg-background shadow-[0_1px_2px_rgba(0,0,0,0.05)] outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {logo ? <img src={logo} alt="" className="h-[22px] w-[22px] object-contain" /> : <Mark size={20} className="text-primary" />}
        </Link>
        {!isCollapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold leading-tight tracking-tight">OsaTech POS</p>
            <p className="mt-0.5 truncate text-[11.5px] leading-tight text-muted-foreground">{storeName}</p>
          </div>
        )}
        {!isCollapsed && collapsible && (
          <button type="button" onClick={toggleSidebar} title="Collapse sidebar" aria-label="Collapse sidebar"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <PanelLeftClose size={15} />
          </button>
        )}
      </div>

      <motion.nav layoutScroll ref={navRef} aria-label="Main" className="min-h-0 flex-1 scroll-py-4 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1 [mask-image:linear-gradient(to_bottom,transparent,#000_8px,#000_calc(100%-16px),transparent)] [scrollbar-width:none]">
        {groups.map((group, gi) => {
          const open = isCollapsed || !closedGroups.has(group.label);
          const here = group.items.some((i) => isActive(i.to));
          return (
            <div key={group.label} className={cn(gi > 0 && (isCollapsed ? 'mt-2' : 'mt-4 lg:short:mt-2.5'))}>
              {isCollapsed ? (
                gi > 0 && <div className="mx-3 mb-2 h-px bg-border/50" aria-hidden="true" />
              ) : (
                <button type="button" onClick={() => toggleGroup(group.label)} aria-expanded={open}
                  className="group/h flex h-7 w-full select-none items-center justify-between rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className={cn('text-[11.5px] font-medium tracking-[0.01em] transition-colors', here ? 'text-foreground/80' : 'text-muted-foreground group-hover/h:text-foreground')}>{group.label}</span>
                  <ChevronDown size={12} aria-hidden="true" className={cn('text-muted-foreground opacity-0 transition-all duration-200 group-hover/h:opacity-100', !open && '-rotate-90 opacity-100')} />
                </button>
              )}
              <div className="grid transition-[grid-template-rows] duration-200 ease-in-out motion-reduce:transition-none" style={{ gridTemplateRows: open ? '1fr' : '0fr' }} inert={!open}>
                <div className={cn('min-h-0 space-y-px', !open && 'overflow-hidden')}>
                  {group.items.map((item) => <NavItem key={item.to} {...item} collapsed={isCollapsed} active={isActive(item.to)} pillId={pillId} />)}
                </div>
              </div>
            </div>
          );
        })}
      </motion.nav>

      <div className="shrink-0 border-t border-border/50 p-3">
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <LicenseCard user={user} collapsed />
            <button type="button" onClick={toggleSidebar} title="Expand sidebar" aria-label="Expand sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <PanelLeftOpen size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <LicenseCard user={user} />
        )}
      </div>
    </motion.div>
  );
}
