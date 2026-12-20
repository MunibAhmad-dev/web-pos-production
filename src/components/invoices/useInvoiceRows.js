import { useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useSaleRows, num, r2, rs, ts, qtyFmt } from '@/components/sales/saleActions';

/** Every sale and purchase bill, newest first, with the desktop get-invoices rules. */
export function useInvoiceRows() {
  const { list } = useDataStore();
  const saleRows = useSaleRows();
  const products = list('product');
  const purchases = list('purchase'); const purchaseItems = list('purchase_item'); const batches = list('inventory_batch');
  const vendorPayments = list('vendor_payment'); const purchaseReturns = list('purchase_return'); const vendors = list('vendor');

  return useMemo(() => {
    const byId = (arr) => new Map(arr.map((x) => [String(x.id), x]));
    const vend = byId(vendors); const prod = byId(products);
    const group = (arr, key) => { const m = new Map(); for (const x of arr) { const k = String(x[key]); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
    const sum = (arr, key, f = 'amount') => { const m = new Map(); for (const x of arr) { if (x[key] == null) continue; const k = String(x[key]); m.set(k, (m.get(k) || 0) + num(x[f])); } return m; };

    const pItems = group(purchaseItems, 'purchase_id'); const pBatches = group(batches, 'purchase_id');
    const vPaid = sum(vendorPayments, 'purchase_id'); const pRet = sum(purchaseReturns, 'purchase_id', 'total_returned');
    const purchaseRows = purchases.map((pu) => {
      const k = String(pu.id); const vendor = vend.get(String(pu.vendor_id));
      let embedded = pu.items;
      if (typeof embedded === 'string') { try { embedded = JSON.parse(embedded); } catch { embedded = null; } }
      const src = pItems.get(k) || (Array.isArray(embedded) && embedded.length ? embedded : null) || pBatches.get(k) || [];
      const lines = src.map((it, i) => {
        const product = prod.get(String(it.product_id));
        const quantity = num(it.quantity ?? it.quantity_added); const price = num(it.purchase_price ?? it.unit_cost ?? it.cost_price);
        return { id: it.id ?? `${k}-${i}`, product_name: it.product_name || product?.name || 'Item', quantity, price, view: { qty: qtyFmt(quantity), rate: rs(price), amount: quantity * price } };
      });
      const st = String(pu.status || '').toLowerCase(); const total = num(pu.grand_total ?? pu.total);
      const p = vPaid.get(k) || 0; const returned = pRet.get(k) || 0;
      const remaining = ['cancelled', 'returned'].includes(st) ? 0 : Math.max(0, total - p - returned);
      const state = st === 'cancelled' ? 'cancelled' : st === 'returned' ? 'returned' : remaining <= 0.5 ? 'paid' : (p > 0 || returned > 0) ? 'partial' : 'unpaid';
      return {
        kind: 'purchase', key: `p${k}`, id: pu.id, raw: pu, no: pu.bill_no ? `Bill ${pu.bill_no}` : `PO #${pu.id}`, date: pu.date_created,
        party: vendor?.name || 'Unknown vendor', phone: vendor?.phone || '', total, subtotal: total + num(pu.discount), discount: num(pu.discount),
        paid: p, returned, refunded: 0, writeOff: 0, remaining: r2(remaining), state, method: '', lines,
        search: `po #${pu.id} ${pu.bill_no || ''} ${vendor?.name || ''} ${lines.map((l) => l.product_name).join(' ')}`.toLowerCase(),
      };
    });
    return [...saleRows, ...purchaseRows].sort((a, b) => ts(b.date) - ts(a.date) || num(b.id) - num(a.id));
  }, [saleRows, products, purchases, purchaseItems, batches, vendorPayments, purchaseReturns, vendors]);
}
