import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, LayoutGrid, List as ListIcon, PackagePlus, ScanLine, Search, ShoppingBag, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDataStore } from '../../store/dataStore';
import { nextInvoiceNumber, registerInvoiceNumber } from '../../utils/receipt';
import { useToast } from '../../context/ToastContext';
import { useLowStockThreshold } from '../../hooks/useLowStockThreshold';
import { useStoreFeatures } from '../../hooks/useStoreFeatures';
import { setPosView, usePosView } from '../../hooks/usePosView';
import CustomItemModal from '@/components/sales/CustomItemModal';
import CheckoutModal from '@/components/sales/CheckoutModal';
import ReceiptModal from '../../components/sales/ReceiptModal';
import CustomerFormModal from '../../components/customers/CustomerFormModal';
import OrderPanel, { TILL } from '@/components/sales/pos/OrderPanel';
import ProductList, { ROW } from '@/components/sales/pos/ProductList';
import BatchPicker from '@/components/pharmacy/BatchPicker';
import { addOne, byProduct, makeLine, makeLotLine, rs2, withOwnPrice } from '@/components/sales/pos/lines';
import { daysLeft, expiryDay, expiryState, groupLots, inStock, isExpired, isMedicine, readPack, SOON } from '@/lib/pharmacy';
import { checkDates, readyFor, shelf } from '@/desktop/pharmacy';
import { useDesktopApi } from '@/desktop/records';
import { customerBalances } from '@/lib/customerBalances';
import { cn } from '@/lib/utils';
import { whoAmI } from '@/lib/activity';

const PAGE = 60;
const NO_LOTS = [];
// A phone would open its keyboard over the products.
const hasKeyboard = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches;

/** Local "YYYY-MM-DD HH:MM:SS", the format the desktop app stores and filters on. */
function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
/** Same invoice number the desktop prints: INV-<year><day-of-year>-<bill number>. */
function invoiceNo(no, d = new Date()) {
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  return `INV-${d.getFullYear()}${doy}-${no}`;
}

export default function POSPage() {
  const { user } = useAuth();
  const { list, pushBatch, pushEntity, nextId, historyLoaded, collections } = useDataStore();
  const { showToast } = useToast();
  const lowAt = useLowStockThreshold();
  const { wholesale: wholesaleOn, pharmacy: pharmacyOn } = useStoreFeatures();
  useDesktopApi(); // checkout takes stock by the counter app's rules
  const searchRef = useRef(null);

  // A to Z, so a product is always in the same place.
  const products = useMemo(() => [...(collections.product?.values() || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' })), [collections.product]);
  // Medicines: their batches in the order they sell, and which ones have expired or are close to it
  const lots = list('product_batch');
  const lotsOf = useMemo(() => (pharmacyOn ? groupLots(lots) : new Map()), [pharmacyOn, lots]);
  const medicines = useMemo(() => new Map(pharmacyOn ? products.filter(isMedicine).map((p) => [String(p.id), expiryState(p, lotsOf.get(String(p.id)))]) : []), [pharmacyOn, products, lotsOf]);
  const customers = list('customer');
  const accounts = list('account');
  // What each customer owes, custom bills included. For showing only: the saved balance is never taken from here.
  const balances = useMemo(() => new Map(customerBalances({
    customers: list('customer'), sales: list('sale'), payments: list('customer_payment'), returns: list('sale_return'),
    khatas: list('customer_khata'), khataPayments: list('customer_khata_payment'), accountTxns: list('account_txn'), historyLoaded,
  }).map((c) => [String(c.id), c.balance])), [list, historyLoaded]);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [shown, setShown] = useState(PAGE);
  // List or cards: the switch here and Settings → Sales screen are the same setting.
  const view = usePosView();
  const [cart, setCart] = useState([]);
  const cartRef = useRef(cart);
  useLayoutEffect(() => { cartRef.current = cart; }, [cart]);
  const [picking, setPicking] = useState(null); // the bill line whose batch is being changed
  const [lastTouched, setLastTouched] = useState(null);
  const [discount, setDiscount] = useState('');
  const [discountType, setDiscountType] = useState('fixed');
  const [customerId, setCustomerId] = useState('');
  // The chosen customer's own prices (Customer pricing), used instead of the normal ones
  const priceRows = list('customer_product_price');
  const ownPrices = useMemo(() => new Map(priceRows.filter((x) => customerId && String(x.customer_id) === String(customerId) && Number(x.price) > 0).map((x) => [String(x.product_id), Number(x.price)])), [priceRows, customerId]);
  const ownLast = useRef(ownPrices);
  useEffect(() => {
    if (ownLast.current === ownPrices) return;
    ownLast.current = ownPrices;
    setCart((prev) => {
      const next = prev.map((l) => {
        const price = l.isCustom ? undefined : ownPrices.get(String(l.productId));
        if (price != null) return withOwnPrice(l, price);
        return l.ownPrice ? { ...l, unitPrice: l.normalPrice, ownPrice: false } : l; // back to the normal price for anyone else
      });
      return next.some((l, i) => l !== prev[i]) ? next : prev;
    });
  }, [ownPrices]);
  const priced = useCallback((line) => { const own = ownPrices.get(String(line.productId)); return own == null ? line : withOwnPrice(line, own); }, [ownPrices]);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState(null);
  const [mobileCart, setMobileCart] = useState(false);
  const [payMethod, setPayMethod] = useState('cash');
  const [scanner, setScanner] = useState(() => { try { return localStorage.getItem('osatech_barcode_mode') === 'true'; } catch { return false; } });

  const categories = useMemo(() => {
    const counts = new Map();
    for (const p of products) if (p.category) counts.set(p.category, (counts.get(p.category) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [products]);

  const find = useCallback((text) => {
    const q = text.trim().toLowerCase();
    let rows = category === 'all' ? products : products.filter((p) => (p.category || '') === category);
    if (q) {
      rows = rows.filter((p) => p.name?.toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)
        || String(p.barcode2 || '').toLowerCase().includes(q) || String(p.category || '').toLowerCase().includes(q)
        || (pharmacyOn && String(p.generic_name || '').toLowerCase().includes(q)));
      // Names that start with the search come first
      rows = [...rows].sort((a, b) => {
        const sa = a.name?.toLowerCase().startsWith(q) ? 0 : 1; const sb = b.name?.toLowerCase().startsWith(q) ? 0 : 1;
        return sa - sb;
      });
    }
    return rows;
  }, [products, category, pharmacyOn]);
  // The list may lag a keystroke behind in a big shop; typing and scanning never wait for it.
  const listSearch = useDeferredValue(search);
  const filtered = useMemo(() => find(listSearch), [find, listSearch]);
  useEffect(() => setShown(PAGE), [listSearch, category]);

  const inCart = useMemo(() => byProduct(cart), [cart]);

  /** One of a medicine from a given batch. Expired ones never get onto the bill. */
  const addLot = useCallback((p, lot) => {
    if (isExpired(lot)) { showToast(`${p.name}: batch ${lot.batch_no || ''} expired on ${expiryDay(lot.expiry_date)}. Don’t sell it.`, 'error'); return; }
    const line = priced(makeLotLine(p, lot, wholesaleOn)); const had = cartRef.current.some((l) => l.key === line.key);
    setCart((prev) => (prev.some((l) => l.key === line.key) ? prev.map((l) => (l.key === line.key ? addOne(l) : l)) : [...prev, line]));
    setLastTouched({ key: line.key });
    const d = daysLeft(lot.expiry_date);
    if (!had && d != null && d <= SOON) showToast(`${p.name}: batch ${lot.batch_no || ''} expires ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}. Selling this one first.`, 'warning');
  }, [wholesaleOn, showToast, priced]);

  const addProduct = useCallback((p) => {
    const mine = pharmacyOn && isMedicine(p) ? inStock(lotsOf.get(String(p.id))) : NO_LOTS;
    if (mine.length) {
      // Nearest expiry first; when what is on the bill already uses a batch up, the next one
      const good = mine.filter((l) => !isExpired(l));
      if (!good.length) { showToast(`Every batch of ${p.name} has expired. Take it off the shelf, it can’t be sold.`, 'error'); return; }
      const onBill = (l) => cartRef.current.reduce((s, x) => s + (String(x.batchId) === String(l.id) ? x.qty : 0), 0);
      addLot(p, good.find((l) => onBill(l) < Number(l.stock)) || good[0]);
      return;
    }
    if (pharmacyOn && isMedicine(p) && Number(p.stock) > 0 && isExpired(p)) showToast(`${p.name} is marked as expired on ${expiryDay(p.expiry_date)}. Check the pack before you sell it.`, 'warning');
    const key = String(p.id);
    setCart((prev) => (prev.some((l) => l.key === key) ? prev.map((l) => (l.key === key ? addOne(l) : l)) : [...prev, priced(makeLine(p, wholesaleOn))]));
    setLastTouched({ key });
    if ((Number(p.stock) || 0) <= 0) showToast(`${p.name} is out of stock. Its stock will go below zero.`, 'warning');
  }, [wholesaleOn, showToast, pharmacyOn, lotsOf, addLot, priced]);

  /** Moves a line to another batch, with that batch's price. */
  const changeBatch = (lot) => {
    const line = picking; setPicking(null);
    if (!line || String(lot.id) === String(line.batchId)) return;
    const p = products.find((x) => String(x.id) === String(line.productId)); if (!p) return;
    const next = priced(makeLotLine(p, lot, wholesaleOn));
    setCart((prev) => {
      const now = prev.find((l) => l.key === line.key); if (!now) return prev;
      const same = prev.find((l) => l.key === next.key); const qty = now.qty + (same?.qty || 0);
      const moved = { ...next, qty, ...(next.mode === 'wholesale' && { cartons: Math.floor(qty / next.cartonQty), boxes: qty % next.cartonQty }) };
      return prev.filter((l) => l !== same).map((l) => (l === now ? moved : l));
    });
    setLastTouched({ key: next.key });
  };

  const changeLine = useCallback((key, patch) => setCart((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l))), []);
  const removeLine = useCallback((key) => setCart((prev) => prev.filter((l) => l.key !== key)), []);
  const addCustom = ({ name, unitPrice, qty }) => {
    const key = `custom-${Date.now()}`;
    setCart((prev) => [...prev, {
      key, isCustom: true, name, mode: 'unit', unit: 'pcs', unitPrice: Number(unitPrice) || 0, unitCost: 0, qty: Number(qty) || 1, stock: Infinity,
    }]);
    setLastTouched({ key });
  };

  const onSearchKey = (e) => {
    if (e.key === 'Escape') { setSearch(''); return; }
    if (e.key !== 'Enter') return;
    const v = search.trim().toLowerCase();
    if (!v) return;
    const byCode = products.find((p) => String(p.barcode || '').toLowerCase() === v || String(p.barcode2 || '').toLowerCase() === v);
    const pack = !byCode && pharmacyOn ? readPack(search, products, lots) : null;
    if (pack) {
      if (!pack.product) { showToast('This medicine isn’t in your products yet', 'error'); return; }
      if (pack.lot && Number(pack.lot.stock) > 0) addLot(pack.product, pack.lot);
      else if (pack.pack?.expiry && isExpired({ expiry_date: pack.pack.expiry })) showToast(`${pack.product.name}: this pack expired on ${expiryDay(pack.pack.expiry)}. Don’t sell it.`, 'error');
      else {
        if (pack.pack?.batch) showToast(`Batch ${pack.pack.batch} isn’t in your stock, so the next batch to expire is used.`, 'warning');
        addProduct(pack.product);
      }
      setSearch(''); return;
    }
    const matches = byCode ? [byCode] : find(search);
    if (matches.length === 1) { addProduct(matches[0]); setSearch(''); }
    else showToast(matches.length ? 'Several products match. Tap the one you want.' : 'No product with that barcode or name', 'error');
  };
  const toggleScanner = () => {
    const v = !scanner; setScanner(v);
    try { localStorage.setItem('osatech_barcode_mode', String(v)); } catch { /* ignore */ }
    if (v) setTimeout(() => searchRef.current?.focus(), 50);
  };

  // Money
  const subtotal = useMemo(() => cart.reduce((s, l) => s + l.unitPrice * l.qty, 0), [cart]);
  const discountAmount = useMemo(() => {
    const raw = Math.max(0, Number(discount) || 0);
    return discountType === 'percent' ? Math.min(subtotal, (subtotal * Math.min(raw, 100)) / 100) : Math.min(raw, subtotal);
  }, [discount, discountType, subtotal]);
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const itemCount = useMemo(() => inCart.size + cart.filter((l) => l.isCustom).length, [inCart, cart]);

  // Every sale starts on Cash, like the desktop, so an udhaar bill never carries over to the next customer.
  const resetSale = () => { setCart([]); setDiscount(''); setDiscountType('fixed'); setCustomerId(''); setPayMethod('cash'); };

  // Keyboard: "/" focuses search, Ctrl+Enter or F12 (the desktop's key) takes payment
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
      if (((e.key === 'Enter' && (e.ctrlKey || e.metaKey)) || e.key === 'F12') && cart.length) { e.preventDefault(); setCheckoutOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cart.length]);

  const handleConfirmCheckout = async ({ paymentMethod, customerId: cid, amountPaid, dueDate, accountId }) => {
    // Goods leave the shelf by the counter app's rules: medicines batch by batch, everything else by its stock
    const goods = cart.filter((l) => !l.isCustom && products.some((p) => String(p.id) === String(l.productId)));
    checkDates(goods.map((l) => ({ name: l.name, batch_id: l.batchId })));
    await readyFor(goods.map((l) => l.productId));
    const nowDate = new Date();
    const now = localStamp(nowDate);
    const stock = shelf(now);
    const taken = stock.take(goods.map((l) => ({ product_id: l.productId, qty: l.qty, batch_id: l.batchId, cost: l.unitCost })));
    const saleId = nextId();
    // One numbering for desktop and web: the next bill number after the highest one we know.
    const billNo = nextInvoiceNumber(list('sale'));
    registerInvoiceNumber(saleId, billNo);
    const paid = Math.min(Math.max(0, amountPaid), total);
    const due = Math.max(0, Math.round((total - paid) * 100) / 100);

    // A line that came out of two batches is saved as two, so each batch can be put right later
    const parts = cart.flatMap((l) => (goods.includes(l) ? taken[goods.indexOf(l)] : [{ qty: l.qty, cost: l.unitCost }]).map((part) => ({ l, part })));
    const items = parts.map(({ l, part }) => ({
      id: nextId(),
      sale_id: saleId,
      product_id: l.isCustom ? null : l.productId,
      product_name: l.name,
      quantity: part.qty,
      price: l.unitPrice,
      purchase_price: part.cost,
      ...(part.batch_id != null && { batch_id: part.batch_id, batch_no: part.batch_no }),
      is_custom: l.isCustom ? 1 : 0,
      date_created: now,
      created_at: now,
      // Desktop column names, so a reprint on the counter PC shows the carton breakdown
      carton_qty: l.cartonQty || 0,
      cartons: part.qty === l.qty ? l.cartons || 0 : Math.floor(part.qty / (l.cartonQty || Infinity)),
      boxes: part.qty === l.qty ? l.boxes || 0 : part.qty % (l.cartonQty || Infinity),
      box_qty: l.pcsPerBox || 0,
      box_name: l.mode === 'wholesale' ? l.boxName : null,
      piece_name: l.mode === 'wholesale' ? l.pieceName : null,
    }));

    const sale = {
      id: saleId,
      invoice_no: billNo,
      created_by: whoAmI().name,
      customer_id: cid ? Number(cid) : null,
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discountAmount * 100) / 100,
      tax: 0,
      total,
      date_created: now,
      payment_method: paymentMethod,
      payment_status: paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
      status: 'Completed',
      notes: '',
      due_amount: due,
      due_date: dueDate || null,
    };

    const events = [
      { entityType: 'sale', operation: 'create', payload: sale },
      ...items.map((p) => ({ entityType: 'sale_item', operation: 'create', payload: p })),
    ];

    // Money actually received goes into the chosen cash/bank account, like the desktop's
    // "Sale payment received" entry — otherwise web sales never show in cash balances.
    if (paid > 0 && accountId) {
      events.push({ entityType: 'account_txn', operation: 'create', payload: {
        id: nextId(), account_id: Number(accountId), type: 'in', amount: paid, category: 'sale',
        note: `Sale payment received — Sale #${saleId}`, date_created: now, // refunds find this entry by its 'Sale #id' ending
      } });
    }
    if (cid && paid > 0) {
      events.push({ entityType: 'customer_payment', operation: 'create', payload: {
        id: nextId(), customer_id: Number(cid), amount: paid, sale_id: saleId,
        notes: `Payment for ${invoiceNo(billNo, nowDate)}`, payment_method: paymentMethod, date_added: now,
      } });
    }
    events.push(...stock.events());
    if (cid && due > 0.01) {
      const c = customers.find((x) => String(x.id) === String(cid));
      if (c) events.push({ entityType: 'customer', operation: 'update', payload: { ...c, outstanding_balance: (Number(c.outstanding_balance) || 0) + due, updated_at: now } });
    }

    await pushBatch(events);

    const c = cid ? customers.find((x) => String(x.id) === String(cid)) : null;
    setReceiptSale({
      saleId,
      invoiceNo: invoiceNo(billNo, nowDate),
      createdAt: nowDate.toISOString(),
      items: cart.map((l) => ({
        product: l.isCustom ? null : l.productId,
        name: l.name,
        qty: l.mode === 'gram' ? `${(l.qty / 1000).toLocaleString('en-PK')} kg` : l.qty,
        price: l.mode === 'gram' ? l.unitPrice * 1000 : l.unitPrice,
        lineTotal: l.unitPrice * l.qty,
        cartonQty: l.cartonQty || 0, pieceName: (l.mode === 'wholesale' && l.boxName) || 'box', ws_cartons: l.cartons || 0, ws_boxes: l.boxes || 0,
      })),
      subtotal: sale.subtotal, discount: sale.discount, tax: 0, total,
      paymentMethod, amountPaid: paid, dueAmount: due,
      customerName: c?.name, customerPhone: c?.phone,
    });
    resetSale();
    setMobileCart(false);
  };

  const handleAddCustomer = async (payload) => {
    const now = localStamp();
    const created = await pushEntity('customer', 'create', {
      name: payload.name, phone: payload.phone || '', email: payload.email || '', address: payload.address || '',
      outstanding_balance: 0, created_at: now, updated_at: now,
    });
    if (created?.id != null) setCustomerId(String(created.id));
    showToast('Customer added');
    return created;
  };

  const orderPanel = (
    <OrderPanel
      cart={cart} lastTouched={lastTouched} onChangeLine={changeLine} onRemoveLine={removeLine} onBatch={setPicking} onClear={resetSale}
      customers={customers} balances={balances} customerId={customerId} onCustomer={setCustomerId} onNewCustomer={() => setCustomerModalOpen(true)}
      discount={discount} onDiscount={setDiscount} discountType={discountType} onDiscountType={setDiscountType}
      payMethod={payMethod} onPayMethod={setPayMethod} itemCount={itemCount}
      subtotal={subtotal} discountAmount={discountAmount} total={total} onPay={() => { if (cart.length) setCheckoutOpen(true); }}
    />
  );
  const tool = 'inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[16px] border border-border/70 bg-card text-[13.5px] font-semibold outline-none transition-colors hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="flex flex-col pb-24 lg:-my-3 lg:h-[calc(100dvh-6.5rem-var(--notice-h,0px))] lg:pb-0">
      <div className="flex min-h-0 flex-1 gap-4">
        {/* Products */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          <div className="flex shrink-0 gap-2">
            <div className={cn('flex h-12 min-w-0 flex-1 items-center rounded-[16px] border bg-card pl-4 pr-2 transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/15',
              scanner ? 'border-emerald-500/60' : 'border-border/70')}>
              {scanner ? <ScanLine size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" /> : <Search size={18} className="shrink-0 text-muted-foreground" />}
              <input ref={searchRef} autoFocus={hasKeyboard} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onSearchKey}
                placeholder={scanner ? 'Ready to scan' : pharmacyOn ? 'Search name, generic name or barcode' : 'Search name, category or barcode'} aria-label="Search products"
                className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ellipsis placeholder:text-muted-foreground" />
              {search && <button type="button" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Clear search" className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={15} /></button>}
              <button type="button" role="switch" aria-label="Scanner" aria-checked={scanner} onClick={toggleScanner}
                title={scanner ? 'Scanner on. Every scan goes straight onto the bill.' : 'Turn on to keep the search ready for your barcode scanner'}
                className={cn('hidden h-8 shrink-0 items-center gap-2 rounded-full pl-3 pr-1.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:flex',
                  scanner ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                <ScanLine size={15} className="hidden lg:block xl:hidden" aria-hidden="true" /><span className="lg:hidden xl:inline">Scanner</span>
                <span className={cn('flex h-5 w-9 items-center rounded-full px-0.5 transition-colors', scanner ? 'bg-emerald-500' : 'bg-foreground/20')}>
                  <span className={cn('h-4 w-4 rounded-full bg-white shadow transition-transform', scanner && 'translate-x-4')} />
                </span>
              </button>
            </div>
            <button type="button" onClick={() => setCustomOpen(true)} title="Sell something that is not in your products" aria-label="Custom item" className={cn(tool, 'w-12 xl:w-auto xl:px-4')}>
              <PackagePlus size={17} /><span className="hidden xl:inline">Custom item</span>
            </button>
            <button type="button" onClick={() => window.open('/sales', '_blank', 'noopener')} title="Open another sale window, to serve two customers at once" aria-label="Open another sale window"
              className={cn(tool, 'hidden w-12 text-muted-foreground hover:text-foreground lg:inline-flex')}><ExternalLink size={16} /></button>
          </div>

          <section aria-label="Products" className="@container flex min-h-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex shrink-0 items-center gap-3 border-b border-border/60 py-2.5 pl-3 pr-3">
              <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)] [scrollbar-width:none]">
                {['all', ...categories].map((c) => (
                  <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                    className={cn('h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-medium outline-none transition-colors last:mr-6 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      category === c ? 'bg-foreground text-background' : 'text-foreground/65 hover:bg-muted hover:text-foreground')}>
                    {c === 'all' ? 'All' : c}
                  </button>
                ))}
              </div>
              <div className="flex shrink-0 rounded-[12px] bg-muted p-1" role="radiogroup" aria-label="Show products as">
                {[['list', 'List', ListIcon], ['cards', 'Cards', LayoutGrid]].map(([k, label, Icon]) => (
                  <button key={k} type="button" role="radio" aria-checked={view === k} aria-label={label} title={label} onClick={() => setPosView(k)}
                    className={cn('flex h-7 w-9 items-center justify-center rounded-[9px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', view === k ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.14)]' : 'text-muted-foreground hover:text-foreground')}><Icon size={15} /></button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
              {view === 'list' && filtered.length > 0 && (
                <div className="sticky top-0 z-10 hidden bg-card/95 px-2 pt-1 backdrop-blur-sm @[560px]:block">
                  <div className={cn(ROW, 'border-b border-border/60 px-3 py-2 text-[12px] text-muted-foreground')}>
                    <span>Product</span><span className="hidden @[700px]:block">Category</span><span>Stock</span><span className="text-right">Price</span><span />
                  </div>
                </div>
              )}
              <ProductList products={filtered.slice(0, shown)} view={view} inCart={inCart} wholesaleOn={wholesaleOn} threshold={lowAt} onAdd={addProduct} hasAny={products.length > 0} search={listSearch.trim()} medicines={medicines} />
              {filtered.length > shown && (
                <div className="flex items-center justify-center gap-3 pb-4 pt-2 text-[13px] text-muted-foreground">
                  Showing {shown} of {filtered.length.toLocaleString('en-PK')}
                  <button type="button" onClick={() => setShown((n) => n + PAGE)} className="h-9 rounded-full border border-border px-4 font-semibold text-foreground hover:bg-muted">Show more</button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* The bill */}
        <aside aria-label="Current sale" className="hidden w-[320px] shrink-0 flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:flex xl:w-[388px]">{orderPanel}</aside>
      </div>

      {/* The bill on phones and tablets */}
      <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-background via-background/90 to-transparent px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-6 lg:hidden">
        <button type="button" onClick={() => setMobileCart(true)}
          className={cn('flex h-14 w-full items-center gap-3 rounded-[18px] px-5 text-[15px] font-semibold shadow-[0_18px_36px_-16px_rgba(12,23,48,0.9)] ring-1 ring-inset ring-white/10', TILL)}>
          <ShoppingBag size={18} aria-hidden="true" />
          <span className="flex-1 text-left">{itemCount ? `${itemCount} ${itemCount === 1 ? 'product' : 'products'}` : 'Nothing added yet'}</span>
          <span className="text-[18px] tabular-nums">{rs2(total)}</span>
        </button>
      </div>
      {mobileCart && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Current sale">
          <div className="absolute inset-0 bg-black/50 animate-in fade-in duration-200" onClick={() => setMobileCart(false)} />
          <div className="absolute inset-x-0 bottom-0 top-[6vh] flex flex-col rounded-t-[26px] bg-card shadow-2xl animate-in slide-in-from-bottom-8 fade-in duration-200 motion-reduce:animate-none">
            <button type="button" onClick={() => setMobileCart(false)} aria-label="Close the bill" className="flex shrink-0 justify-center pb-0.5 pt-2.5"><span className="h-1.5 w-11 rounded-full bg-foreground/20" /></button>
            <div className="min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]">{orderPanel}</div>
          </div>
        </div>
      )}

      <BatchPicker product={picking && products.find((p) => String(p.id) === String(picking.productId))} lots={picking ? lotsOf.get(String(picking.productId)) : NO_LOTS} current={picking?.batchId} onPick={changeBatch} onClose={() => setPicking(null)} />
      <CustomItemModal open={customOpen} onClose={() => setCustomOpen(false)} onAdd={addCustom} />
      <CustomerFormModal open={customerModalOpen} onClose={() => setCustomerModalOpen(false)} onSubmit={handleAddCustomer} />
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onConfirm={handleConfirmCheckout}
        total={total}
        itemCount={itemCount}
        customers={customers}
        balances={balances}
        accounts={accounts}
        initialCustomerId={customerId}
        onCustomer={setCustomerId}
        initialMethod={payMethod}
        onAddCustomer={() => setCustomerModalOpen(true)}
      />
      <ReceiptModal open={Boolean(receiptSale)} onClose={() => setReceiptSale(null)} sale={receiptSale} businessName={user?.store_name} currency="PKR" />
    </div>
  );
}
