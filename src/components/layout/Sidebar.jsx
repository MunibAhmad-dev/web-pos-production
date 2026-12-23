import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, KeyRound, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { visibleNavGroups } from './navConfig';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { Mark } from '@/components/brand/Logo';

function readSet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return fallback;
}

/** One row. A soft highlight slides to the page you open. */
function NavItem({ to, label, icon: Icon, end, collapsed, active, pillId }) {
  const still = useReducedMotion();
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        'group relative flex items-center rounded-[10px] text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        collapsed ? 'mx-auto h-10 w-10 justify-center' : 'h-[33px] gap-3 px-2.5 max-lg:h-10 lg:short:h-8',
        active ? 'font-semibold text-foreground' : 'font-medium text-foreground/70 hover:bg-foreground/[0.05] hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId={pillId}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
          className="absolute inset-0 rounded-[10px] bg-primary/[0.11] dark:bg-primary/[0.15]"
          aria-hidden="true"
        />
      )}
      <Icon size={17} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true"
        className={cn('relative shrink-0 transition-colors', active ? 'text-primary' : 'text-foreground/55 group-hover:text-foreground')} />
      {!collapsed && <span className="relative truncate">{label}</span>}
    </NavLink>
  );
}

/** How long the license still runs: one quiet line, louder only when it needs renewing. Opens Subscription. */
function LicenseRow({ user, collapsed, active }) {
  const lifetime = String(user?.license_plan || '').toLowerCase() === 'lifetime';
  const days = typeof user?.days_remaining === 'number' ? Math.max(0, user.days_remaining) : null;
  const urgent = !lifetime && days != null && days <= 3;
  const warn = !lifetime && days != null && days <= 14;
  const text = lifetime ? 'Lifetime license' : days == null ? 'Subscription' : days === 0 ? 'License ends today' : `License: ${days} day${days === 1 ? '' : 's'} left`;
  const tone = urgent ? 'bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 dark:text-rose-400'
    : warn ? 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:text-amber-400'
      : active ? 'bg-primary/[0.11] text-foreground dark:bg-primary/[0.15]' : 'text-foreground/70 hover:bg-foreground/[0.05] hover:text-foreground';
  return (
    <Link to="/subscription" title={collapsed ? text : undefined} aria-label={collapsed ? text : undefined} aria-current={active ? 'page' : undefined}
      className={cn('flex items-center rounded-[10px] text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', tone,
        collapsed ? 'mx-auto h-10 w-10 justify-center' : 'h-[33px] gap-3 px-2.5 max-lg:h-10 lg:short:h-8')}>
      <KeyRound size={17} strokeWidth={1.8} aria-hidden="true" className="shrink-0 opacity-80" />
      {!collapsed && <span className="min-w-0 flex-1 truncate tabular-nums">{text}</span>}
      {!collapsed && warn && <span className="text-[12px] font-semibold">Renew</span>}
    </Link>
  );
}

export default function SidebarNav({ className = '', collapsible = false, collapsed: collapsedProp, onToggleCollapsed }) {
  const location = useLocation();
  const { user } = useAuth();
  const features = useStoreFeatures();
  const groups = visibleNavGroups(features);
  const mainGroups = groups.filter((g) => g.placement !== 'footer');
  // The license row opens Subscription, so it needs no row of its own.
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

  // Bring the open page into view when its row sits below the fold.
  const navRef = useRef(null);
  useEffect(() => { navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }); }, [location.pathname]);

  const storeName = user?.store_name || 'My store';

  return (
    <motion.div layoutRoot className={cn('flex h-full flex-col bg-card text-foreground', className)} style={collapsible ? { width: isCollapsed ? 72 : 248 } : undefined}>
      {/* Store */}
      <div className={cn('flex h-16 shrink-0 items-center', isCollapsed ? 'justify-center' : 'gap-3 pl-4 pr-3')}>
        <Link to="/dashboard" className="shrink-0 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${storeName}, open the dashboard`}>
          <span className={cn('relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[11px] bg-gradient-to-br from-sky-400 to-blue-600 text-white')}>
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

      {/* Sections */}
      <motion.nav
        layoutScroll
        ref={navRef}
        aria-label="Main"
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden scroll-py-6 px-3 pb-3 [mask-image:linear-gradient(to_bottom,transparent,#000_10px,#000_calc(100%-14px),transparent)] [scrollbar-width:none]"
      >
        {mainGroups.map((group, gi) => {
          const open = isCollapsed || !closedGroups.has(group.label);
          const { items } = group;
          return (
            <div key={group.label} className={isCollapsed ? (gi > 0 ? 'pt-2' : 'pt-1') : (gi > 0 ? 'pt-2.5 lg:short:pt-1.5' : 'pt-1')}>
              {isCollapsed ? (
                gi > 0 && <div className="mx-auto mb-2 h-px w-6 bg-border" aria-hidden="true" />
              ) : (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  aria-expanded={open}
                  className="group/h flex h-[26px] w-full items-center justify-between rounded-lg px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-[11.5px] font-medium text-muted-foreground transition-colors group-hover/h:text-foreground">{group.label}</span>
                  <ChevronDown size={13} aria-hidden="true" className={cn('text-muted-foreground/70 opacity-0 transition duration-200 group-hover/h:opacity-100', !open && '-rotate-90 opacity-100')} />
                </button>
              )}
              <div className="grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none" style={{ gridTemplateRows: open ? '1fr' : '0fr' }} inert={!open}>
                <div className={cn('min-h-0', !open && 'overflow-hidden')}>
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
      <div className={cn('grid shrink-0 gap-px border-t border-border/70 px-3 pb-3 pt-2', isCollapsed && 'gap-1')}>
        <LicenseRow user={user} collapsed={isCollapsed} active={isActive('/subscription')} />
        {isCollapsed ? (
          <>
            {footerItems.filter((i) => i.to === '/settings').map((item) => <NavItem key={item.to} {...item} collapsed active={isActive(item.to)} pillId={pillId} />)}
            <button type="button" onClick={toggleSidebar} title="Make the menu wide" aria-label="Expand sidebar"
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-[10px] text-foreground/55 transition-colors hover:bg-foreground/[0.05] hover:text-foreground">
              <PanelLeftOpen size={17} />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1">
            {footerItems.map((item) => (item.to === '/settings' ? (
              <div key={item.to} className="min-w-0 flex-1"><NavItem {...item} active={isActive(item.to)} pillId={pillId} /></div>
            ) : (
              <Link key={item.to} to={item.to} title={item.label} aria-label={item.label} aria-current={isActive(item.to) ? 'page' : undefined}
                className={cn('flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] outline-none max-lg:h-10 max-lg:w-10 transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  isActive(item.to) ? 'bg-primary/[0.11] text-primary dark:bg-primary/[0.15]' : 'text-foreground/55 hover:bg-foreground/[0.05] hover:text-foreground')}>
                <item.icon size={17} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            )))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
