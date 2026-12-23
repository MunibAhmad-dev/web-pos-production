import PinGate from './components/sales/PinGate';
import { Routes, Route, Navigate } from 'react-router-dom';
import TabTitle from './components/TabTitle';
import DashboardGate from './components/DashboardGate';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/layout/Layout';
import ManufacturingProtectedRoute from './components/manufacturing/ManufacturingProtectedRoute';
import ManufacturingLayout from './components/manufacturing/ManufacturingLayout';

import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import PendingApproval from './pages/auth/PendingApproval';
import Dashboard from './pages/Dashboard';
import ProductsPage from './pages/products/ProductsPage';
import WholesalePricelist from './pages/products/WholesalePricelist';
import GodownPage from './pages/inventory/GodownPage';
import POSPage from './pages/sales/POSPage';
import RouteBookPage from './pages/customers/RouteBookPage';
import PaymentRemindersPage from './pages/customers/PaymentRemindersPage';
import WarrantyPage from './pages/warranty/WarrantyPage';
import Accounts from './desktop/pages/Accounts';
import Expenses from './desktop/pages/Expenses';
import CashRegisterPage from './pages/finance/CashRegisterPage';
import TransactionsHub from './pages/finance/TransactionsHub';
import FbrInvoicingPage from './pages/reports/FbrInvoicingPage';
import SettingsPage from './pages/settings/SettingsPage';
import InvoicesPage from './pages/invoices/InvoicesPage';
import RepairsPage from './pages/repairs/RepairsPage';
import AboutPage from './pages/AboutPage';
import ActivityPage from './pages/ActivityPage';
import SubscriptionPage from './pages/SubscriptionPage';
import ManufacturingLogin from './pages/manufacturing/ManufacturingLogin';
import ManufacturingPendingApproval from './pages/manufacturing/ManufacturingPendingApproval';
import ManufacturingDashboard from './pages/manufacturing/ManufacturingDashboard';
import ManufacturingComingSoon from './pages/manufacturing/ManufacturingComingSoon';
import ManufacturingInvoices from './pages/manufacturing/ManufacturingInvoices';
import ManufacturingReports from './pages/manufacturing/ManufacturingReports';
import ManufacturingSell from './pages/manufacturing/ManufacturingSell';
import ManufacturingBuyStock from './pages/manufacturing/ManufacturingBuyStock';
import ManufacturingPartsInventory from './pages/manufacturing/ManufacturingPartsInventory';
import ManufacturingProducts from './pages/manufacturing/ManufacturingProducts';
import ManufacturingVendors from './pages/manufacturing/ManufacturingVendors';
import ManufacturingCustomers from './pages/manufacturing/ManufacturingCustomers';
import ManufacturingAccounting from './pages/manufacturing/ManufacturingAccounting';
import ManufacturingExpenses from './pages/manufacturing/ManufacturingExpenses';
import ManufacturingSettings from './pages/manufacturing/ManufacturingSettings';
import ManufacturingAbout from './pages/manufacturing/ManufacturingAbout';
import ManufacturingLicense from './pages/manufacturing/ManufacturingLicense';
// The desktop app's own screens, running on this app's records
import DesktopPage from './desktop/DesktopPage';
import Vendors from './desktop/pages/Vendors';
import Customers from './desktop/pages/Customers';
import VendorReports from './desktop/pages/VendorReports';
import Reports from './desktop/pages/Reports';
import BalanceSheet from './desktop/pages/BalanceSheet';
import Purchases from './desktop/pages/Purchases';
import Returns from './desktop/pages/Returns';
import Loans from './desktop/pages/Loans';
import Employees from './desktop/pages/Employees';
import Orders from './desktop/pages/Orders';
import Recovery from './desktop/pages/Recovery';
import CustomerPricing from './desktop/pages/CustomerPricing';
import Partnership from './desktop/pages/Partnership';
import NotFound from './pages/NotFound';

/**
 * Every signed-in screen, plus the sign-in pages. Kept in ONE lazy chunk (see App.jsx) so the
 * public home page does not download the whole app, while a shop that is already working never
 * has to fetch more code mid-day.
 */
export default function AppRoutes() {
  return (
    <>
    <TabTitle />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/pending-approval" element={<PendingApproval />} />
      <Route path="/manufacturing/login" element={<ManufacturingLogin />} />
      {/* Sign-up is closed while Factory ERP is being built; ManufacturingRegister.jsx is kept for the launch. */}
      <Route path="/manufacturing/register" element={<Navigate to="/manufacturing/login" replace />} />
      <Route path="/manufacturing/pending" element={<ManufacturingPendingApproval />} />

      {/* Manufacturing protected routes */}
      <Route element={<ManufacturingProtectedRoute />}>
        <Route element={<ManufacturingLayout />}>
          <Route path="/manufacturing/dashboard" element={<ManufacturingDashboard />} />
          <Route path="/manufacturing/sales"     element={<ManufacturingSell />} />
          <Route path="/manufacturing/purchases" element={<ManufacturingBuyStock />} />
          <Route path="/manufacturing/parts"     element={<ManufacturingPartsInventory />} />
          <Route path="/manufacturing/products"  element={<ManufacturingProducts />} />
          <Route path="/manufacturing/vendors"   element={<ManufacturingVendors />} />
          <Route path="/manufacturing/customers" element={<ManufacturingCustomers />} />
          <Route path="/manufacturing/invoices"  element={<ManufacturingInvoices />} />
          <Route path="/manufacturing/accounting" element={<ManufacturingAccounting />} />
          <Route path="/manufacturing/expenses"  element={<ManufacturingExpenses />} />
          <Route path="/manufacturing/reports"   element={<ManufacturingReports />} />
          <Route path="/manufacturing/settings"  element={<ManufacturingSettings />} />
          <Route path="/manufacturing/license"   element={<ManufacturingLicense />} />
          <Route path="/manufacturing/about"     element={<ManufacturingAbout />} />
        </Route>
      </Route>

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardGate><Dashboard /></DashboardGate>} />
        <Route path="/sales" element={<PinGate><POSPage /></PinGate>} />
        <Route path="/sales/history" element={<Navigate to="/transactions" replace />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/wholesale" element={<WholesalePricelist />} />
        {/* Inventory is a view of Products */}
        <Route path="/inventory" element={<Navigate to="/products?view=inventory" replace />} />
        <Route path="/godown" element={<GodownPage />} />
        <Route path="/vendors" element={<DesktopPage fill><Vendors /></DesktopPage>} />
        <Route path="/vendors/:id" element={<DesktopPage fill><Vendors /></DesktopPage>} />
        <Route path="/purchases" element={<DesktopPage><Purchases /></DesktopPage>} />
        <Route path="/returns" element={<DesktopPage><Returns /></DesktopPage>} />
        <Route path="/warranty" element={<WarrantyPage />} />
        <Route path="/customers" element={<DesktopPage fill><Customers /></DesktopPage>} />
        <Route path="/customers/:id" element={<DesktopPage fill><Customers /></DesktopPage>} />
        <Route path="/route-book" element={<RouteBookPage />} />
        <Route path="/payment-reminders" element={<PaymentRemindersPage />} />
        <Route path="/employees" element={<DesktopPage><Employees /></DesktopPage>} />
        <Route path="/accounts" element={<DesktopPage><Accounts /></DesktopPage>} />
        <Route path="/expenses" element={<DesktopPage><Expenses /></DesktopPage>} />
        <Route path="/cash-register" element={<CashRegisterPage />} />
        {/* Like the desktop: Daily Close and Register History live inside Cash register,
            the Payment Ledger is "Payments in & out" inside Transactions. */}
        <Route path="/daily-close" element={<Navigate to="/cash-register" replace />} />
        <Route path="/payment-ledger" element={<Navigate to="/transactions?tab=payments" replace />} />
        <Route path="/payments" element={<Navigate to="/transactions?tab=payments" replace />} />
        <Route path="/transactions" element={<TransactionsHub />} />
        <Route path="/loans" element={<DesktopPage><Loans /></DesktopPage>} />
        <Route path="/reports" element={<DesktopPage><Reports /></DesktopPage>} />
        <Route path="/balance-sheet" element={<DesktopPage><BalanceSheet /></DesktopPage>} />
        <Route path="/fbr" element={<FbrInvoicingPage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/register-history" element={<Navigate to="/cash-register?tab=history" replace />} />
        <Route path="/vendor-reports" element={<DesktopPage><VendorReports /></DesktopPage>} />
        <Route path="/orders" element={<DesktopPage><Orders /></DesktopPage>} />
        <Route path="/recovery" element={<DesktopPage><Recovery /></DesktopPage>} />
        <Route path="/customer-pricing" element={<DesktopPage fill><CustomerPricing /></DesktopPage>} />
        <Route path="/partnership" element={<DesktopPage><Partnership /></DesktopPage>} />
        <Route path="/repairs" element={<RepairsPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/subscription" element={<SubscriptionPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
    </>
  );
}
