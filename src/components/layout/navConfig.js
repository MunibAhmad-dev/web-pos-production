import {
  LayoutGrid,
  ShoppingCart,
  History,
  Package,
  Truck,
  ClipboardList,
  Undo2,
  ShieldAlert,
  Users,
  UserCog,
  Wallet,
    Banknote,
    CreditCard,
  Receipt,
  BarChart3,
  TrendingUp,
  Settings,
  Scale,
  FileText,
  Shield,
  Info,
  Wrench,
  ListChecks,
  KeyRound,
  PackageCheck,
  HandCoins,
  Tag,
  Handshake,
} from 'lucide-react';

// Pages that live inside another screen (Inventory and Wholesale price list → Products, Vendor reports → Vendors,
// Route book and Payment reminders → Customers) are opened from there, like on the desktop.
// Sidebar sections — same groups, order and names as the desktop app so staff who use both
// find things in the same place. `when` hides an item/group unless that module or setting is on
// (read from the shop's synced settings — see useStoreFeatures).
export const navGroups = [
  {
    label: 'Core',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid, end: true },
      { to: '/sales', label: 'Sales', icon: ShoppingCart, end: true, keywords: 'new sale bill pos till' },
      { to: '/invoices', label: 'Invoices', icon: FileText },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { to: '/products', label: 'Products', icon: Package, keywords: 'inventory stock adjust low out of stock report' },
      { to: '/vendors', label: 'Vendors', icon: Truck, keywords: 'supplier custom bills khata vendor reports owe' },
      { to: '/purchases', label: 'Purchases / POs', icon: ClipboardList },
      { to: '/returns', label: 'Returns', icon: Undo2 },
      { to: '/warranty', label: 'Warranty Claims', icon: ShieldAlert, when: 'warranty' },
    ],
  },
  {
    label: 'Mobile Shop',
    when: 'mobile',
    items: [
      { to: '/repairs', label: 'Repairs & Jobs', icon: Wrench },
    ],
  },
  {
    label: 'Distribution',
    when: 'dms',
    items: [
      { to: '/orders', label: 'Order Booking', icon: PackageCheck, keywords: 'dms order salesman booking' },
      { to: '/recovery', label: 'Route Recovery', icon: HandCoins, keywords: 'dms recovery collect cash route' },
      { to: '/customer-pricing', label: 'Customer Pricing', icon: Tag, keywords: 'special price fixed rate customer' },
      { to: '/partnership', label: 'Partnership & Profit', icon: Handshake, keywords: 'partner share drawings profit' },
    ],
  },
  {
    label: 'People',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/loans', label: 'Loans (AP/AR)', icon: Scale },
      { to: '/employees', label: 'Employees', icon: UserCog },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/accounts', label: 'Accounts & Cash', icon: Banknote },
      { to: '/expenses', label: 'Expenses', icon: Receipt },
      // Bills + Payments in & out (the old Payment Ledger), like the desktop
      { to: '/transactions', label: 'Transactions', icon: CreditCard, keywords: 'payment ledger payments in out received paid refunds' },
      // Today (shift + daily close) and History, like the desktop
      { to: '/cash-register', label: 'Cash Register', icon: Wallet, keywords: 'daily close register history shift drawer' },
    ],
  },
  {
    label: 'Reports',
    items: [
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/balance-sheet', label: 'Balance Sheet', icon: TrendingUp },
      { to: '/fbr', label: 'FBR Invoicing', icon: Shield, when: 'fbr' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/activity', label: 'Activity log', icon: ListChecks },
      { to: '/subscription', label: 'Subscription', icon: KeyRound },
      { to: '/about', label: 'About', icon: Info },
    ],
  },
];

/** Groups and items visible for this shop's enabled modules/settings. */
export function visibleNavGroups(features = {}) {
  return navGroups
    .filter((g) => !g.when || features[g.when])
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.when || features[i.when]) }))
    .filter((g) => g.items.length > 0);
}
