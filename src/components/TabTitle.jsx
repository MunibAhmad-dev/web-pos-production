import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { turnTabIcon } from './brand/tabIcon';
import { navGroups } from './layout/navConfig';

const TITLES = {
  '/login': 'Sign in',
  '/register': 'Register your store',
  '/pending-approval': 'Waiting for approval',
  '/wholesale': 'Wholesale price list',
  '/godown': 'Godown',
  '/route-book': 'Route book',
  '/payment-reminders': 'Payment reminders',
  '/vendor-reports': 'Vendor reports',
};
navGroups.forEach(g => g.items.forEach(i => { TITLES[i.to] = i.label; }));

/** Names the browser tab after the open page, so several tabs can be told apart. */
export default function TabTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const factory = pathname.startsWith('/manufacturing');
    const name = TITLES[pathname] || TITLES[`/${pathname.split('/')[1]}`];
    document.title = factory ? 'Factory ERP | OsaTech' : name ? `${name} | OsaTech` : 'OsaTech POS';
    turnTabIcon(factory ? '#2b3947' : '#0b63b5');
  }, [pathname]);
  return null;
}
