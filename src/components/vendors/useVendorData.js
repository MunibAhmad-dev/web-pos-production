import { useCallback, useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { buildVendorAccount } from '@/lib/vendorAccount';
import { isCancelled, khataBalances, vendorBalances } from '@/lib/ledger';
import { isLinked, num, ts } from './parts';

const r2 = (v) => Math.round(v * 100) / 100;

/** Everything about vendors, with the desktop's own rules for what is owed. */
export function useVendorData() {
  const { list } = useDataStore();
  const vendors = list('vendor'); const purchases = list('purchase'); const purchaseItems = list('purchase_item'); const batches = list('inventory_batch');
  const products = list('product'); const payments = list('vendor_payment'); const returns = list('purchase_return');
  const khatas = list('vendor_khata'); const khataPayments = list('vendor_khata_payment'); const accounts = list('account'); const accountTxns = list('account_txn');

  const accountOf = useCallback((vendor) => (vendor ? buildVendorAccount({ vendor, purchases, purchaseItems, batches, products, payments, returns, khatas, khataPayments }) : null),
    [purchases, purchaseItems, batches, products, payments, returns, khatas, khataPayments]);

  // Desktop get-vendors: what is left on purchases, plus open custom bills
  const rows = useMemo(() => {
    const pb = vendorBalances({ purchases, vendorPayments: payments, purchaseReturns: returns });
    const kb = khataBalances(khatas, khataPayments, 'vendor_id');
    const agg = new Map(vendors.map((v) => [String(v.id), { purchased: 0, paid: 0, last: 0, bills: 0 }])); const live = new Set();
    for (const p of purchases) { const a = agg.get(String(p.vendor_id)); if (!a || isCancelled(p)) continue; a.last = Math.max(a.last, ts(p.date_created)); live.add(String(p.id)); a.bills += 1; a.purchased += num(p.grand_total ?? p.total); }
    for (const p of payments) { const a = agg.get(String(p.vendor_id)); if (!a || (isLinked(p) && !live.has(String(p.purchase_id)))) continue; a.paid += num(p.amount); }
    return vendors.map((v) => ({ ...v, ...agg.get(String(v.id)), balance: r2((pb.get(String(v.id)) || 0) + (kb.get(String(v.id)) || 0)) }));
  }, [vendors, purchases, payments, returns, khatas, khataPayments]);

  return { vendors, purchases, purchaseItems, batches, products, payments, returns, khatas, khataPayments, accounts, accountTxns, rows, accountOf };
}

/** Only the vendor's own columns, so figures worked out for the screen are never saved with it. */
export function plainVendor(row) {
  const { purchased: _a, paid: _b, last: _c, bills: _d, balance: _e, ...vendor } = row;
  return vendor;
}
