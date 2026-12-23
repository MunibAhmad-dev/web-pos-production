import { licenseOf } from '@/lib/license';
import { useState, useEffect, useLayoutEffect } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import PageGuard from './PageGuard';
import CommandPalette from './CommandPalette';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { navGroups } from './navConfig';
import UdharReminderModal, { useUdharReminder } from '../sales/UdharReminderModal';
import { useAuth } from '@/context/AuthContext';
import { AlertTriangle } from 'lucide-react';
import CloudNotices from '@/components/cloud/CloudNotices';

function LicenseBanner({ license }) {
  const { days, ended, revoked } = license; const isRed = ended || revoked || days <= 3;
  return (
    <div
      className="flex shrink-0 items-center gap-3 px-6 py-2.5 text-sm font-medium text-white"
      style={{ background: isRed ? '#DC2626' : '#D97706' }}
    >
      <AlertTriangle size={15} className="shrink-0 opacity-90" />
      <span>
        <strong>{revoked ? 'Your license was stopped.' : ended ? 'Your license date has passed.' : `Your license ends in ${days} day${days === 1 ? '' : 's'}.`}</strong>
        <span className="max-sm:hidden"> {revoked ? 'Message OsaTech to switch it on again.' : ended ? 'Renew it, or tell OsaTech if your counter PC already has a new key.' : 'Renew to keep selling without a break.'}</span>
      </span>
      <a
        href="https://wa.me/923298748232?text=Hi+OsaTech%2C+I+need+to+renew+my+POS+license."
        target="_blank"
        rel="noreferrer"
        className="ml-auto shrink-0 rounded-lg border border-white/30 px-3 py-1 text-xs font-bold hover:bg-white/15 transition-colors"
      >
        {revoked ? 'Message OsaTech' : 'Renew now'}
      </a>
    </div>
  );
}

const titleMap = navGroups
  .flatMap((group) => group.items)
  .reduce((map, item) => ({ ...map, [item.to]: item.label }), {
    '/route-book': 'Route Book',
    '/payment-reminders': 'Payment Reminders',
    '/godown': 'Godown',
    '/wholesale': 'Wholesale Price List',
  });

export default function Layout() {
  const { user } = useAuth();
  const reminder = useUdharReminder();
  const license = licenseOf(user);
  const licenseWarning = license.revoked || license.ended || (license.days != null && license.days <= 14);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const location = useLocation();
  const title = location.pathname === '/sales' ? 'New sale' : location.pathname === '/vendor-reports' ? 'Vendor reports' : titleMap[location.pathname] || titleMap[`/${location.pathname.split('/')[1]}`] || 'Dashboard';

  // Close mobile sidebar whenever the route changes
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // A page opens at its top; going back returns to where it was left
  const how = useNavigationType();
  useLayoutEffect(() => { if (how !== 'POP') window.scrollTo(0, 0); }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-screen overflow-x-clip bg-background">
      <aside
        style={{ width: sidebarCollapsed ? 76 : 248 }}
        className="hidden shrink-0 transition-[width] duration-200 ease-in-out lg:block"
      >
        <Sidebar className="fixed h-screen border-r border-border/50 transition-[width] duration-200 ease-in-out" collapsible collapsed={sidebarCollapsed} onToggleCollapsed={setSidebarCollapsed} />
      </aside>

      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="w-[280px] gap-0 p-0 sm:max-w-[280px]">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <Sidebar />
        </SheetContent>
      </Sheet>

      {/* --notice-h: room the license notice takes, for pages that fill the window (New sale) */}
      <div className="flex min-w-0 flex-1 flex-col" style={licenseWarning ? { '--notice-h': '48px' } : undefined}>
        <Topbar
          onMenuClick={() => setSidebarOpen(true)}
          title={title}
          udharCount={reminder.dueSales?.length || 0}
        />
        {licenseWarning && <LicenseBanner license={license} />}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-screen-2xl">
            <CloudNotices />
            <PageGuard page={location.pathname}><Outlet /></PageGuard>
          </div>
        </main>
      </div>

      <CommandPalette />

      <UdharReminderModal
        dueSales={reminder.dueSales}
        open={reminder.open}
        onClose={() => reminder.setOpen(false)}
        onSnooze={reminder.handleSnooze}
        onExtend={reminder.handleExtend}
        onDismissAll={reminder.handleDismissAll}
      />
    </div>
  );
}
