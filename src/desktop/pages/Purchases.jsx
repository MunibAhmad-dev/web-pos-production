import { api } from '../api';
import { useReloadOn } from '../records';
import { useSearchParams } from 'react-router-dom';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useIsMounted } from '../hooks/useIsMounted';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ShoppingBag, Search, Plus, CheckCircle, RefreshCw, Trash2, Package,
  Truck, Receipt, X, Banknote, ShoppingCart, Tag,
  Printer, Monitor, Globe, FileText, MessageCircle,
  History, Eye, Calendar, Layers, Undo2, AlertCircle, ScanLine,
  ChevronDown, ChevronUp, ChevronRight, Paperclip, ImageOff, Sparkles,
  Briefcase, Building2, Wallet } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { parseGs1 } from '../lib/gs1';
import { cn, isDecimalUnit } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';
import { useModules } from '../hooks/useModules';
import { useConfirm } from '../hooks/useConfirm';
import { DatePickerInput, EXPIRY_PRESETS } from '../ui/date-picker-input';

const fmtPKR = (n) => 'Rs ' + Math.round(n ?? 0).toLocaleString('en-PK');

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (i = 0) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.4, delay: i * 0.055, ease: [0.23, 1, 0.32, 1] }
  }),
};

// ─── Decorative sparkline for the light KPI-card header style ───────────────
const SPARKLINE_PATH = 'M0,14 L8,10 L16,16 L24,6 L32,12 L40,4 L48,10 L56,2';
function Sparkline({ color }) {
  return (
    <svg width="56" height="20" viewBox="0 0 56 20" fill="none" className="shrink-0">
      <path d={SPARKLINE_PATH} stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatCard({ icon: Icon, label, value, sub, tint, loading }) {
  return (
    <div className="rounded-[1rem] border border-border/50 bg-card shadow-xs p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className={cn('w-10 h-10 rounded-[0.75rem] flex items-center justify-center shrink-0', tint.bg)}>
          <Icon size={18} className={tint.icon} />
        </div>
        <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      </div>
      {loading ? (
        <div className="h-7 w-24 rounded-[calc(var(--radius)-2px)] bg-muted animate-pulse" />
      ) : (
        <p className="text-2xl font-bold text-foreground tracking-tight">{value}</p>
      )}
      <div className="flex items-center justify-between mt-2">
        <p className="text-xs text-muted-foreground">{sub}</p>
        <Sparkline color={tint.spark} />
      </div>
    </div>
  );
}

// The unfinished delivery is kept per shop: one browser can be used for more than one.
const DRAFT = () => { let s = {}; try { s = JSON.parse(localStorage.getItem('shop_session') || '{}') || {}; } catch { /* signed out */ } return `purchases_cart_draft:${s.instance_id ?? s.store_name ?? ''}`; };

export default function Purchases() {
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);
  const [productOffset, setProductOffset] = useState(0);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [purchaseStats, setPurchaseStats] = useState({ totalPurchasesMonth: 0, totalOrdersMonth: 0, totalVendors: 0, pendingAmount: 0, pendingOrders: 0 });
  const [statsPeriod, setStatsPeriod] = useState('month');
  const [statsLoading, setStatsLoading] = useState(true);

  const loadPurchaseStats = (period) => {
    setStatsLoading(true);
    api.getPurchaseStats?.({ period })
      .then((res) => { if (res?.success && res.data) setPurchaseStats(res.data); })
      .catch(() => {})
      .finally(() => setStatsLoading(false));
  };
  const searchDebounceRef = useRef(null);
  const [vendors, setVendors] = useState([]);
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(DRAFT());
      return saved ? (JSON.parse(saved)) : [];
    } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem(DRAFT(), JSON.stringify(cart)); } catch {}
  }, [cart]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState(() => Number(searchParams.get('vendor_id')) || ''); // "New PO" on a vendor
  const [vendorSearch, setVendorSearch] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [discount, setDiscount] = useState('');
  const [transportCharges, setTransportCharges] = useState('');
  const [taxInput, setTaxInput] = useState('');
  const [taxMode, setTaxMode] = useState('percent');
  const [billNo, setBillNo] = useState('');
  const { addNotification } = useNotifications();
  const { modules } = useModules();
  const { confirm, ConfirmDialog } = useConfirm();

  // History tab
  const [activeTab, setActiveTab] = useState('new');
  const [purchaseHistory, setPurchaseHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all');
  const [historyDateFilter, setHistoryDateFilter] = useState('monthly');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const historyDebounceRef = useRef(null);
  const mounted = useIsMounted();

  // History detail modal
  const [historyDetail, setHistoryDetail] = useState(null);
  const [historyDetailItems, setHistoryDetailItems] = useState([]);
  const [historyDetailLoading, setHistoryDetailLoading] = useState(false);

  // Return modal
  const [returnModal, setReturnModal] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnReason, setReturnReason] = useState('');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  const [purchaseBill, setPurchaseBill] = useState(null);
  const [showBillModal, setShowBillModal] = useState(false);
  const [shopName, setShopName] = useState('My Store');
  const [appSettings, setAppSettings] = useState({});

  // Returns for history detail
  const [historyDetailReturns, setHistoryDetailReturns] = useState([]);
  const [historyDetailReturnsLoading, setHistoryDetailReturnsLoading] = useState(false);
  const [historyDetailPayments, setHistoryDetailPayments] = useState([]);
  const [expandedReturnId, setExpandedReturnId] = useState(null);
  const [returnItemsCache, setReturnItemsCache] = useState({});

  // Quick-add new product modal
  const [showNewProductModal, setShowNewProductModal] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const emptyQuickProduct = () => ({
    name: '', purchase_price: '', price: '', barcode: '', stock: '0', unit: '',
    unit_type: 'piece', product_type: 'general', pta_status: '', is_pharmacy: false,
    brand: '', model_name: '', storage: '', ram: '', color: '', condition: 'New (Box Pack)', imei: '',
  });
  const [quickProduct, setQuickProduct] = useState(emptyQuickProduct);

  useEffect(() => {
    if (activeTab === 'history') loadPurchaseHistory();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'history') loadPurchaseHistory({ dateFilter: historyDateFilter });
  }, [historyDateFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadVendors();
    loadProductsPage(0, false);
    api.getSettings().then((res) => {
      if (res?.success && res.data) {
        setShopName(res.data.shopName || res.data.businessName || res.data.business_name || res.data.shop_name || 'My Store');
        setAppSettings(res.data);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => { loadPurchaseStats(statsPeriod); }, [statsPeriod]);

  // Keep the numbers and lists up to date when something changes here or on another device
  useReloadOn(['purchase', 'vendor_payment', 'purchase_return', 'vendor', 'product', 'account_txn', 'vendor_khata_payment'], () => {
    loadVendors();
    api.getPurchaseStats({ period: statsPeriod }).then((r) => { if (r.success) setPurchaseStats(r.data); });
    api.getAccounts().then((r) => { if (r.success) setAccounts(r.data.accounts); });
    if (!searchTerm.trim()) api.getProductsPage({ limit: Math.max(10, productOffset) }).then((r) => { if (r.success) setProducts(r.data.products); });
    if (activeTab === 'history') api.getPurchases({ search: historySearch.trim() || undefined, limit: Math.max(50, purchaseHistory.length), ...getHistoryDateRange(historyDateFilter, historyDateFrom, historyDateTo) }).then((r) => { if (r.success) { setPurchaseHistory(r.data); setHistoryTotal(r.total); } });
  });

  // Reload (or clear) accounts whenever the accounting module is toggled
  useEffect(() => {
    if (modules.accounting) {
      api.getAccounts?.().then((res) => {
        if (res?.success && res.data?.accounts) setAccounts(res.data.accounts);
      }).catch(() => {});
    } else {
      setAccounts([]);
      setSelectedAccountId('');
    }
  }, [modules.accounting]);

  // Browse mode (no search term) — loads 10 at a time via the same page-IDs-first
  // pattern used elsewhere (Sales, Products), instead of dumping the whole catalog.
  // Was previously empty until the cashier typed something; now shows a small
  // starting page immediately, with "Load more" for the rest.
  const loadProductsPage = async (offset, append) => {
    if (append) setLoadingMoreProducts(true); else setIsLoadingProducts(true);
    try {
      const res = await api.getProductsPage({ limit: 10, offset });
      if (res?.success && res.data) {
        const { products: items, hasMore } = res.data;
        setProducts(prev => append ? [...prev, ...items] : items);
        setProductOffset(offset + items.length);
        setHasMoreProducts(!!hasMore);
      }
    } finally {
      if (append) setLoadingMoreProducts(false); else setIsLoadingProducts(false);
    }
  };

  const searchProducts = async (search) => {
    if (!search.trim()) { loadProductsPage(0, false); return; }
    setIsLoadingProducts(true);
    try {
      const res = await api.getProductsPage({ search: search.trim(), limit: 50 });
      if (res?.success && res.data) { setProducts((res.data).products); setHasMoreProducts(false); }
    } finally { setIsLoadingProducts(false); }
  };

  const loadVendors = async () => {
    const res = await api.getVendors({ limit: 500 });
    if (res.success) setVendors((res.data)?.vendors ?? (Array.isArray(res.data) ? res.data : []));
  };

  const handleProductSearch = (v) => {
    setSearchTerm(v);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (!v.trim()) { loadProductsPage(0, false); return; }
    searchDebounceRef.current = setTimeout(() => searchProducts(v), 300);
  };

  const filteredVendors = useMemo(() => vendors.filter((v) =>
    v.name.toLowerCase().includes(vendorSearch.toLowerCase())
  ), [vendors, vendorSearch]);

  const addProductToCart = (product) => {
    const key = String(product.id);
    const existing = cart.find((i) => i.id === key);
    const isGram = product.unit_type === 'gram';
    // A product with carton_qty is priced per carton and stocked in boxes — the server costs it that way
    // whether or not the Wholesale module is on (e.g. imported from Excel), so the bill must match.
    const isWs = (product.carton_qty ?? 0) > 0;

    if (isWs) {
      const cqty = product.carton_qty ?? 1;
      if (existing) {
        const newCtns = (existing.ws_cartons ?? 0) + 1;
        setCart(cart.map(i => i.id === key ? { ...i, ws_cartons: newCtns, quantity: newCtns * cqty + (existing.ws_boxes ?? 0) } : i));
      } else {
        setCart([...cart, {
          id: key, product_id: product.id, name: product.name,
          purchase_price: product.purchase_price || 0,
          selling_price: product.price || 0,
          quantity: cqty,
          unit_type: product.unit_type,
          stock: product.stock,
          is_pharmacy: product.is_pharmacy || 0,
          ws_carton_qty: cqty,
          ws_box_name: product.box_name || product.unit || 'box',
          ws_cartons: 1,
          ws_boxes: 0,
        }]);
      }
      return;
    }

    if (existing) {
      if (isGram) {
        const unit = existing.entryUnit ?? 'kg';
        const step = unit === 'kg' ? 1 : 100;
        const newEntryQty = (existing.entryQty ?? 1) + step;
        const newQty = unit === 'kg' ? Math.round(newEntryQty * 1000) : Math.round(newEntryQty);
        setCart(cart.map((i) => i.id === key ? { ...i, quantity: newQty, entryQty: newEntryQty } : i));
      } else {
        setCart(cart.map((i) => i.id === key ? { ...i, quantity: i.quantity + 1 } : i));
      }
    } else {
      const defEntryQty = isGram ? 1 : 1;
      const defQty = isGram ? 1000 : 1;
      setCart([...cart, {
        id: key,
        product_id: product.id,
        name: product.name,
        purchase_price: product.purchase_price || 0,
        selling_price: product.price || 0,
        quantity: defQty,
        unit: product.unit,
        unit_type: product.unit_type,
        entryUnit: isGram ? 'kg' : undefined,
        entryQty: isGram ? defEntryQty : undefined,
        stock: product.stock,
        is_pharmacy: product.is_pharmacy || 0,
      }]);
    }
  };

  /** Same medicine, different batch no / expiry in one delivery → its own line. */
  const addAnotherBatch = (id) => {
    setCart(prev => {
      const idx = prev.findIndex(i => i.id === id);
      if (idx < 0) return prev;
      const src = prev[idx];
      const copy = { ...src, id: `${src.product_id}-b${Date.now()}`, quantity: 1, batch_number: '', expiry_date: '', mfg_date: '' };
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
  };

  const updateQty = (id, rawValue) => {
    setCart(prev => prev.map((i) => {
      if (i.id !== id) return i;
      const isGram = i.unit_type === 'gram';
      if (isGram) {
        const entryVal = parseFloat(rawValue.replace(/[^0-9.]/g, '')) || 0;
        const unit = i.entryUnit ?? 'kg';
        const grams = unit === 'kg' ? Math.round(entryVal * 1000) : Math.round(entryVal);
        return { ...i, entryQty: entryVal, quantity: grams };
      }
      if (isDecimalUnit(i.unit_type, i.unit)) {
        const val = parseFloat(rawValue.replace(/[^0-9.]/g, '')) || 0;
        return { ...i, quantity: val };
      }
      return { ...i, quantity: parseInt(rawValue.replace(/[^0-9]/g, '')) || 0 };
    }));
  };

  const toggleGramUnit = (id) => {
    setCart(prev => prev.map((i) => {
      if (i.id !== id || i.unit_type !== 'gram') return i;
      const newUnit = i.entryUnit === 'kg' ? 'g' : 'kg';
      // Convert displayed value
      const currentEntry = i.entryQty ?? (i.entryUnit === 'kg' ? i.quantity / 1000 : i.quantity);
      const newEntry = i.entryUnit === 'kg' ? currentEntry * 1000 : currentEntry / 1000;
      return { ...i, entryUnit: newUnit, entryQty: parseFloat(newEntry.toFixed(3)) };
    }));
  };

  const adjustWsCartons = (id, delta) => {
    setCart(prev => prev.map(i => {
      if (i.id !== id || !i.ws_carton_qty) return i;
      const newCtns = Math.max(0, (i.ws_cartons ?? 0) + delta);
      const boxes = i.ws_boxes ?? 0;
      // If cartons hit 0 and no loose boxes, keep at least 1 carton
      const finalCtns = newCtns === 0 && boxes === 0 ? 1 : newCtns;
      return { ...i, ws_cartons: finalCtns, quantity: finalCtns * i.ws_carton_qty + boxes };
    }));
  };

  const setWsCartons = (id, raw) => {
    const val = parseInt(raw.replace(/[^0-9]/g, '')) || 0;
    setCart(prev => prev.map(i => {
      if (i.id !== id || !i.ws_carton_qty) return i;
      const boxes = i.ws_boxes ?? 0;
      return { ...i, ws_cartons: val, quantity: val * i.ws_carton_qty + boxes };
    }));
  };

  const setWsBoxes = (id, raw) => {
    const val = Math.min(parseInt(raw.replace(/[^0-9]/g, '')) || 0, (cart.find(i => i.id === id)?.ws_carton_qty ?? 999) - 1);
    setCart(prev => prev.map(i => {
      if (i.id !== id || !i.ws_carton_qty) return i;
      const ctns = i.ws_cartons ?? 0;
      return { ...i, ws_boxes: val, quantity: ctns * i.ws_carton_qty + val };
    }));
  };

  const updatePrice = (id, rawValue) => {
    const val = rawValue.replace(/[^0-9.]/g, '');
    const price = parseFloat(val) || 0;
    setCart(prev => prev.map((i) => i.id === id ? { ...i, purchase_price: price } : i));
  };

  // Per-line rounding matches how vendor bills work (each line written as whole rupees).
  const itemLineTotal = (i) => {
    if (i.ws_carton_qty) {
      // purchase_price is per carton; quantity is in boxes
      const ctns  = i.ws_cartons ?? 0;
      const boxes = i.ws_boxes   ?? 0;
      const boxPrice = i.ws_carton_qty > 0 ? i.purchase_price / i.ws_carton_qty : 0;
      return Math.round(ctns * i.purchase_price + boxes * boxPrice);
    }
    return Math.round(i.unit_type === 'gram' ? i.purchase_price * (i.quantity / 1000) : i.purchase_price * i.quantity);
  };
  const itemsSubtotal = cart.reduce((s, i) => s + itemLineTotal(i), 0);
  const discountVal  = parseFloat(discount) || 0;
  const transportVal = parseFloat(transportCharges) || 0;
  const taxVal       = taxMode === 'percent'
    ? (itemsSubtotal - discountVal) * (parseFloat(taxInput) || 0) / 100
    : parseFloat(taxInput) || 0;
  const grandTotal = Math.max(0, itemsSubtotal - discountVal + transportVal + taxVal);

  const processPurchase = async () => {
    if (cart.length === 0 || isProcessing) return;
    if (!selectedVendorId) {
      addNotification('Validation', 'Please select a vendor before processing the purchase.', 'warning');
      return;
    }
    if (modules.accounting && accounts.length > 0 && !selectedAccountId) {
      addNotification('Account Required', 'Please select a payment account (Cash in Hand or Bank) before confirming.', 'warning');
      return;
    }
    if (discountVal > itemsSubtotal) {
      addNotification('Validation', 'Discount cannot exceed the items subtotal.', 'warning');
      return;
    }
    const noExpiry = cart.filter(i => i.is_pharmacy && !i.expiry_date);
    if (noExpiry.length) {
      addNotification('Expiry date needed', `Add the expiry date for: ${noExpiry.map(i => i.name).join(', ')}. Medicines are sold nearest-expiry first.`, 'warning');
      setShowCheckoutModal(false);
      return;
    }
    setIsProcessing(true);
    try {
      const paid = parseFloat(amountPaid) || 0;
      if (paid < 0) { addNotification('Validation', 'Amount paid cannot be negative.', 'warning'); setIsProcessing(false); return; }
      const res = await api.createPurchase({
        vendor_id: Number(selectedVendorId),
        total: itemsSubtotal,
        discount: discountVal,
        transport_charges: transportVal,
        tax_amount: taxVal,
        tax_rate: taxMode === 'percent' ? (parseFloat(taxInput) || 0) : 0,
        amount_paid: paid,
        bill_no: billNo.trim() || undefined,
        account_id: selectedAccountId ? Number(selectedAccountId) : undefined,
        items: cart.map((c) => ({
          product_id: c.product_id,
          product_name: c.name || 'Unknown Product',
          purchase_price: c.purchase_price,
          selling_price: c.selling_price,
          quantity: c.quantity,
          ws_carton_qty: c.ws_carton_qty || null,
          batch_number: c.batch_number || null,
          expiry_date: c.expiry_date || null,
          mfg_date: c.mfg_date || null,
        })),
      });
      if (res.success) {
        const vendor = vendors.find(v => v.id === selectedVendorId);
        setPurchaseBill({
          purchaseId: res.data?.purchaseId ?? 0,
          billNo: billNo.trim() || undefined,
          vendorName: vendor?.name ?? 'Unknown Vendor',
          vendorPhone: vendor?.phone,
          date: new Date().toISOString(),
          items: [...cart],
          subtotal: itemsSubtotal,
          discount: discountVal,
          transport: transportVal,
          tax: taxVal,
          taxRate: taxMode === 'percent' ? (parseFloat(taxInput) || 0) : 0,
          grandTotal,
          amountPaid: parseFloat(amountPaid) || 0,
          shopName,
        });
        setShowCheckoutModal(false);
        setShowBillModal(true);
        setSearchTerm('');
        loadProductsPage(0, false);
        loadPurchaseStats(statsPeriod);
        if (modules.accounting) {
          api.getAccounts?.().then((r) => {
            if (r?.success && r.data?.accounts) setAccounts(r.data.accounts);
          }).catch(() => {});
        }
      } else {
        const errMsg = res.error || 'Failed to process purchase';
        addNotification('Error', errMsg, 'error');
        // If a product was deleted from the system while it was in the cart,
        // clear the stale item so the user can rebuild the cart.
        if (errMsg.includes('Product not found')) {
          const idMatch = errMsg.match(/ID:\s*(\d+)/);
          if (idMatch) {
            const staleId = Number(idMatch[1]);
            setCart((prev) => prev.filter((c) => c.product_id !== staleId));
          }
        }
      }
    } catch (e) {
      addNotification('Error', e.message, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const closeBillModal = () => {
    addNotification('Stock received', 'Stock and costs are updated.', 'success');
    setShowBillModal(false);
    setPurchaseBill(null);
    setCart([]);
    setAmountPaid('');
    setDiscount('');
    setTransportCharges('');
    setTaxInput('');
    setBillNo('');
    setSelectedVendorId('');
    setSelectedAccountId('');
    setVendorSearch('');
  };

  const buildPurchaseBillHtml = (bill, overrideSettings) => {
    const settings = overrideSettings || appSettings;
    const isThermal = settings.invoice_style === 'thermal' || settings.receipt_size === 'thermal';
    const balanceDue = Math.max(0, bill.grandTotal - bill.amountPaid);
    const pkr = (n) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
    const dateStr = new Date(bill.date).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = new Date(bill.date).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });

    if (isThermal) {
      // Returns an HTML fragment — main.ts buildReceiptPdfHtml wraps it with 80mm thermal CSS
      const rows = bill.items.map(item => {
        const isGram = item.unit_type === 'gram';
        const dispQty = isGram ? `${(item.quantity / 1000).toFixed(3)} kg` : String(item.quantity);
        const lineAmt = Math.round(isGram ? item.purchase_price * (item.quantity / 1000) : item.purchase_price * item.quantity);
        const rateLabel = isGram ? `@ ${pkr(item.purchase_price)}/kg` : `@ ${pkr(item.purchase_price)}`;
        return `<tr>
          <td class="r-qty">${dispQty}</td>
          <td class="r-name">${item.urdu_name ? `<div class="r-urdu" dir="rtl" lang="ur">${item.urdu_name}</div>` : ''}<div class="r-eng">${item.name}</div><div class="r-rate">${rateLabel}</div></td>
          <td class="r-amt">${pkr(lineAmt)}</td>
        </tr>`;
      }).join('');
      return `
<h2>${bill.shopName}</h2>
<p class="center sub">Purchase Order</p>
<div class="divider"></div>
<p class="center inv-no">${fmtPoRef(bill.purchaseId, bill.date)}${bill.billNo ? ` · Bill: ${bill.billNo}` : ''}</p>
<p class="center inv-date">${dateStr} ${timeStr}</p>
<div class="meta-line"><span>Vendor:</span> <strong>${bill.vendorName}</strong></div>
${bill.vendorPhone ? `<div class="meta-line"><span>Tel:</span> <strong>${bill.vendorPhone}</strong></div>` : ''}
<table class="r-items">
  <thead><tr><th class="r-qty">QTY</th><th class="r-name">ITEM</th><th class="r-amt">AMT</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="total-row sub-row"><span>Subtotal</span><span>${pkr(bill.subtotal)}</span></div>
${bill.discount > 0 ? `<div class="total-row sub-row"><span>Discount</span><span>− ${pkr(bill.discount)}</span></div>` : ''}
${bill.transport > 0 ? `<div class="total-row sub-row"><span>Transport</span><span>+ ${pkr(bill.transport)}</span></div>` : ''}
${bill.tax > 0 ? `<div class="total-row sub-row"><span>GST / Tax${bill.taxRate > 0 ? ` (${bill.taxRate}%)` : ''}</span><span>+ ${pkr(bill.tax)}</span></div>` : ''}
<div class="total-row grand-row"><span>TOTAL</span><span>${pkr(bill.grandTotal)}</span></div>
<div class="total-row sub-row"><span>Amount Paid</span><span>${pkr(bill.amountPaid)}</span></div>
${balanceDue > 0 ? `<div class="total-row sub-row"><span>Balance Due</span><span>${pkr(balanceDue)}</span></div>` : `<div class="total-row sub-row"><span>Status</span><span>Fully Paid ✓</span></div>`}
${bill.paymentLog && bill.paymentLog.length > 1 ? `
<div class="divider"></div>
<p class="center" style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Payment History</p>
${bill.paymentLog.map((p, i) => {
  const d = new Date(p.date_created).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
  const running = bill.paymentLog.slice(0, i + 1).reduce((s, x) => s + x.amount, 0);
  return `<div class="total-row sub-row"><span>${d}${p.notes ? ' · ' + p.notes : ''}</span><span>${pkr(p.amount)}</span></div>`;
}).join('')}` : ''}
<div class="divider"></div>
<div style="text-align:center;margin-top:6px;">
  <div class="footer-credit">Software by OsaTech POS</div>
</div>`;
    }

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"/>
<title>Purchase ${fmtPoRef(bill.purchaseId, bill.date)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#111;padding:20px}
.hdr{text-align:center;margin-bottom:16px;border-bottom:2px solid #16a34a;padding-bottom:12px}
.hdr h1{font-size:20px;font-weight:800;color:#15803d}
.hdr .sub{font-size:11px;color:#555;margin-top:3px}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
.mb{background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;padding:8px 10px}
.mb .lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#16a34a;margin-bottom:2px}
.mb .val{font-size:12px;font-weight:700}
.mb .sub2{font-size:10px;color:#555;margin-top:2px}
table{width:100%;border-collapse:collapse;margin-bottom:14px}
thead th{background:#15803d;color:#fff;font-size:10px;font-weight:700;text-transform:uppercase;padding:7px 8px;text-align:left}
thead th.r{text-align:right}
tbody td{padding:7px 8px;font-size:11px;border-bottom:1px solid #e5e7eb}
tbody td.r{text-align:right;font-weight:600}
tbody tr:nth-child(even){background:#f9fafb}
.totals{margin-left:auto;width:260px}
.totals table{margin-bottom:0}
.totals td{padding:5px 8px;font-size:12px}
.totals td.r{text-align:right;font-weight:600}
.gr{background:#15803d;color:#fff;font-weight:800;font-size:13px}
.pd{background:#eff6ff;font-weight:700}
.bl{background:#fef3c7;font-weight:700;color:#b45309}
.foot{text-align:center;margin-top:20px;font-size:10px;color:#888;border-top:1px dashed #d1d5db;padding-top:10px}
@media print{body{padding:10mm}}
</style>
</head>
<body>
<div class="hdr">
  <h1>${bill.shopName}</h1>
  <div class="sub">Purchase Order / Goods Received Note</div>
</div>
<div class="meta">
  <div class="mb">
    <div class="lbl">Vendor</div>
    <div class="val">${bill.vendorName}</div>
    ${bill.vendorPhone ? `<div class="sub2">${bill.vendorPhone}</div>` : ''}
  </div>
  <div class="mb">
    <div class="lbl">${fmtPoRef(bill.purchaseId, bill.date)}${bill.billNo ? ` · Bill: ${bill.billNo}` : ''}</div>
    <div class="val">${dateStr}</div>
    <div class="sub2">${timeStr}</div>
  </div>
</div>
<table>
  <thead>
    <tr><th>#</th><th>Product</th><th class="r">Qty</th><th class="r">Unit Cost</th><th class="r">Amount</th></tr>
  </thead>
  <tbody>
    ${bill.items.map((item, i) => {
      const isGram = item.unit_type === 'gram';
      const dispQty = isGram ? `${(item.quantity / 1000).toFixed(3)} kg` : String(item.quantity);
      const lineAmt = Math.round(isGram ? item.purchase_price * (item.quantity / 1000) : item.purchase_price * item.quantity);
      const rateLabel = isGram ? `PKR ${Math.round(item.purchase_price).toLocaleString('en-PK')}/kg` : `PKR ${Math.round(item.purchase_price).toLocaleString('en-PK')}`;
      return `<tr>
      <td style="color:#888">${i + 1}</td>
      <td>${item.urdu_name ? `<div style="font-size:11pt;font-weight:700;color:#047857;direction:rtl;text-align:right;font-family:'Noto Nastaliq Urdu','Arial Unicode MS',serif;line-height:1.3">${item.urdu_name}</div><div style="font-size:7.5pt;color:#6b7280">${item.name}</div>` : `<div>${item.name}</div>`}</td>
      <td class="r">${dispQty}</td>
      <td class="r">${rateLabel}</td>
      <td class="r">PKR ${Math.round(lineAmt).toLocaleString('en-PK')}</td>
    </tr>`;
    }).join('')}
  </tbody>
</table>
<div class="totals">
  <table>
    <tr><td>Subtotal</td><td class="r">PKR ${Math.round(bill.subtotal).toLocaleString('en-PK')}</td></tr>
    ${bill.discount > 0 ? `<tr><td>Discount</td><td class="r" style="color:#16a34a">− PKR ${Math.round(bill.discount).toLocaleString('en-PK')}</td></tr>` : ''}
    ${bill.transport > 0 ? `<tr><td>Transport</td><td class="r" style="color:#b45309">+ PKR ${Math.round(bill.transport).toLocaleString('en-PK')}</td></tr>` : ''}
    ${bill.tax > 0 ? `<tr><td>GST / Tax${bill.taxRate > 0 ? ` (${bill.taxRate}%)` : ''}</td><td class="r" style="color:#7c3aed">+ PKR ${Math.round(bill.tax).toLocaleString('en-PK')}</td></tr>` : ''}
    <tr class="gr"><td>Grand Total</td><td class="r">PKR ${Math.round(bill.grandTotal).toLocaleString('en-PK')}</td></tr>
    <tr class="pd"><td>Amount Paid</td><td class="r">PKR ${Math.round(bill.amountPaid).toLocaleString('en-PK')}</td></tr>
    ${balanceDue > 0 ? `<tr class="bl"><td>Balance Due</td><td class="r">PKR ${Math.round(balanceDue).toLocaleString('en-PK')}</td></tr>` : '<tr style="background:#f0fdf4"><td style="color:#16a34a;font-weight:700">Fully Paid</td><td class="r" style="color:#16a34a">✓</td></tr>'}
  </table>
</div>
${bill.paymentLog && bill.paymentLog.length > 1 ? `
<div style="margin-top:18px">
  <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#15803d;border-bottom:1px solid #bbf7d0;padding-bottom:4px;margin-bottom:8px">Payment History</div>
  <table style="width:100%;border-collapse:collapse">
    <thead><tr><th style="text-align:left;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;padding:4px 6px">#</th><th style="text-align:left;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;padding:4px 6px">Date</th><th style="text-align:left;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;padding:4px 6px">Note</th><th style="text-align:right;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;padding:4px 6px">Amount</th><th style="text-align:right;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;padding:4px 6px">Running Total</th></tr></thead>
    <tbody>
      ${bill.paymentLog.map((p, i) => {
        const d = new Date(p.date_created).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
        const running = bill.paymentLog.slice(0, i + 1).reduce((s, x) => s + x.amount, 0);
        return `<tr style="border-bottom:1px solid #f3f4f6"><td style="padding:5px 6px;font-size:10px;color:#888">${i + 1}</td><td style="padding:5px 6px;font-size:10px">${d}</td><td style="padding:5px 6px;font-size:10px;color:#555">${p.notes || '—'}</td><td style="padding:5px 6px;font-size:10px;text-align:right;font-weight:600;color:#15803d">PKR ${Math.round(p.amount).toLocaleString('en-PK')}</td><td style="padding:5px 6px;font-size:10px;text-align:right;color:#888">PKR ${Math.round(running).toLocaleString('en-PK')}</td></tr>`;
      }).join('')}
    </tbody>
  </table>
</div>` : ''}
<div class="foot">Generated by OsaTech POS · ${bill.shopName}</div>
</body>
</html>`;
  };

  const getHistoryDateRange = (filter = historyDateFilter, customFrom = historyDateFrom, customTo = historyDateTo) => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    if (filter === 'today') {
      const today = localDate(now);
      return { dateFrom: today, dateTo: localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) };
    }
    if (filter === 'weekly') {
      const from = new Date(now); from.setDate(now.getDate() - 6);
      return { dateFrom: localDate(from), dateTo: localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) };
    }
    if (filter === 'monthly') {
      return { dateFrom: `${now.getFullYear()}-${pad(now.getMonth()+1)}-01`, dateTo: localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) };
    }
    if (filter === 'custom' && customFrom && customTo) {
      const toNext = new Date(customTo); toNext.setDate(toNext.getDate() + 1);
      return { dateFrom: customFrom, dateTo: localDate(toNext) };
    }
    return {};
  };

  const loadPurchaseHistory = async (opts = {}) => {
    const { search = historySearch, offset = 0, append = false, dateFilter = historyDateFilter, customFrom = historyDateFrom, customTo = historyDateTo } = opts;
    if (!append) setHistoryLoading(true);
    const { dateFrom, dateTo } = getHistoryDateRange(dateFilter, customFrom, customTo);
    try {
      const res = await api.getPurchases({ search: search.trim() || undefined, limit: 50, offset, dateFrom, dateTo });
      if (!mounted.current) return;
      if (res.success) {
        const items = res.data || [];
        if (append) setPurchaseHistory(prev => [...prev, ...items]);
        else setPurchaseHistory(items);
        setHistoryTotal(res.total || 0);
        setHistoryOffset(res.offset || items.length);
        setHistoryHasMore(res.hasMore || false);
      }
    } finally { if (!append && mounted.current) setHistoryLoading(false); }
  };

  const openHistoryDetail = (purchase) => {
    setHistoryDetail(purchase);
    setHistoryDetailLoading(true);
    setHistoryDetailItems([]);
    setHistoryDetailReturns([]);
    setHistoryDetailPayments([]);
    setExpandedReturnId(null);
    setReturnItemsCache({});
    setTimeout(async () => {
      try {
        const [itemsRes, returnsRes, paymentsRes] = await Promise.all([
          api.getPurchaseItems(purchase.id),
          api.getPurchaseReturns({ purchaseId: purchase.id, limit: 50 }),
          api.getPurchasePayments(purchase.id),
        ]);
        if (itemsRes.success) setHistoryDetailItems(itemsRes.data || []);
        if (returnsRes.success) setHistoryDetailReturns(returnsRes.data || []);
        if (paymentsRes?.success) setHistoryDetailPayments(paymentsRes.data || []);
      } catch {} finally { setHistoryDetailLoading(false); }
    }, 0);
  };

  const toggleReturnExpand = async (returnId) => {
    if (expandedReturnId === returnId) { setExpandedReturnId(null); return; }
    setExpandedReturnId(returnId);
    if (!returnItemsCache[returnId]) {
      setHistoryDetailReturnsLoading(true);
      try {
        const res = await api.getPurchaseReturnItems(returnId);
        if (res.success) setReturnItemsCache(prev => ({ ...prev, [returnId]: res.data || [] }));
      } catch {} finally { setHistoryDetailReturnsLoading(false); }
    }
  };

  const handleCancelPurchase = async (purchaseId) => {
    if (!await confirm('This will mark the purchase as CANCELLED and reverse all stock changes. Proceed?', { title: 'Cancel Purchase', confirmLabel: 'Yes, Cancel It' })) return;
    const res = await api.cancelPurchase(purchaseId);
    if (res.success) {
      addNotification('Cancelled', 'Purchase cancelled and stock reversed.', 'success');
      loadPurchaseHistory();
      if (historyDetail?.id === purchaseId) setHistoryDetail(null);
    } else {
      addNotification('Error', res.error || 'Failed to cancel purchase', 'error');
    }
  };

  const openReturnModal = (purchase, items) => {
    setReturnModal(purchase);
    setReturnItems(items);
    const qtys = {};
    items.forEach((item, idx) => { qtys[String(item.id || item.product_id || idx)] = ''; });
    setReturnQuantities(qtys);
    setReturnReason('');
  };

  const handleReturnSubmit = async () => {
    if (!returnModal) return;
    const itemsToReturn = returnItems
      .map((item, idx) => {
        const key = String(item.id || item.product_id || idx);
        return { ...item, qty: parseInt(returnQuantities[key]) || 0 };
      })
      .filter(i => i.qty > 0)
      .map(i => ({
        // id = the stock batch this line came in on; the server takes the units out of that batch
        // (without it, and with "quantity_returned" instead of "quantity", stock was never reduced).
        id: i.id,
        product_id: i.product_id,
        product_name: i.product_name,
        quantity: i.qty,
        purchase_price: i.purchase_price,
      }));

    if (itemsToReturn.length === 0) {
      addNotification('Validation', 'Enter at least one return quantity.', 'warning');
      return;
    }
    const totalReturned = itemsToReturn.reduce((s, i) => s + i.purchase_price * i.quantity, 0);
    setIsSubmittingReturn(true);
    try {
      const res = await api.createPurchaseReturn({
        purchase_id: returnModal.id,
        items: itemsToReturn,
        total_returned: totalReturned,
        reason: returnReason || 'Purchase Return',
      });
      if (res.success) {
        addNotification('Success', 'Return processed and stock updated.', 'success');
        setReturnModal(null);
        loadPurchaseHistory();
        if (historyDetail?.id === returnModal.id) setHistoryDetail(null);
      } else {
        addNotification('Error', res.error || 'Failed to process return', 'error');
      }
    } catch (e) {
      addNotification('Error', e.message, 'error');
    } finally { setIsSubmittingReturn(false); }
  };

  const handleQuickAddProduct = async () => {
    if (!quickProduct.name.trim()) { addNotification('Validation', 'Product name is required.', 'warning'); return; }
    if (!quickProduct.purchase_price) { addNotification('Validation', 'Purchase price is required.', 'warning'); return; }
    setIsSavingProduct(true);
    try {
      const isMobile = quickProduct.product_type === 'mobile';
      const isGram = quickProduct.unit_type === 'gram';
      const metadata = isMobile ? JSON.stringify({
        brand: quickProduct.brand || undefined,
        model_name: quickProduct.model_name || undefined,
        storage: quickProduct.storage || undefined,
        ram: quickProduct.ram || undefined,
        color: quickProduct.color || undefined,
        condition: quickProduct.condition || undefined,
        imei: quickProduct.imei || undefined,
      }) : undefined;
      const payload = {
        name: quickProduct.name.trim(),
        price: parseFloat(quickProduct.price) || 0,
        purchase_price: parseFloat(quickProduct.purchase_price) || 0,
        barcode: quickProduct.barcode.trim() || null,
        stock: parseInt(quickProduct.stock) || 0,
        unit: quickProduct.unit.trim() || null,
        unit_type: isGram ? 'gram' : quickProduct.unit_type !== 'piece' ? quickProduct.unit_type : null,
        product_type: quickProduct.product_type || 'general',
        is_pharmacy: quickProduct.is_pharmacy ? 1 : 0,
        pta_status: quickProduct.pta_status || null,
        metadata: metadata || null,
      };
      const res = await api.addProduct(payload);
      if (res?.success && res.data?.id) {
        addNotification('Product Added', `"${quickProduct.name}" created and added to purchase order.`, 'success');
        const newProduct = {
          id: res.data.id,
          name: quickProduct.name.trim(),
          price: parseFloat(quickProduct.price) || 0,
          purchase_price: parseFloat(quickProduct.purchase_price) || 0,
          stock: parseInt(quickProduct.stock) || 0,
          unit: quickProduct.unit.trim() || undefined,
          barcode: quickProduct.barcode.trim() || undefined,
          is_pharmacy: quickProduct.is_pharmacy ? 1 : 0,
          unit_type: isGram ? 'gram' : undefined,
        };
        addProductToCart(newProduct);
        setShowNewProductModal(false);
        setQuickProduct(emptyQuickProduct());
      } else {
        addNotification('Error', res?.error || 'Failed to create product.', 'error');
      }
    } catch (e) {
      addNotification('Error', e.message, 'error');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtPoRef = (id, dateStr) => {
    const d = new Date(dateStr);
    const date = isNaN(d.getTime()) ? new Date() : d;
    const year = date.getFullYear();
    const doy = Math.floor((date.getTime() - new Date(year, 0, 0).getTime()) / 86400000);
    const rawId = String(id ?? '').trim();
    const idPart = rawId.length > 6 ? rawId.slice(-6) : rawId;
    return `PO-${year}${doy}-${idPart || '0'}`;
  };

  const handleHistorySearch = (v) => {
    setHistorySearch(v);
    if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current);
    historyDebounceRef.current = setTimeout(() => loadPurchaseHistory({ search: v }), 300);
  };

  const filteredHistory = useMemo(() => purchaseHistory.filter(p => {
    const bal = Math.max(0, Number(p.balance_due) || 0);
    if (historyStatusFilter === 'pending' && bal <= 0.1) return false;
    if (historyStatusFilter === 'paid' && bal > 0.1) return false;
    return true;
  }), [purchaseHistory, historyStatusFilter]);

  const statWord = statsPeriod === 'week' ? 'this week' : 'this month';
  const statTiles = [
    { label: 'Bills received', value: purchaseStats.totalOrdersMonth.toLocaleString('en-PK'), hint: `Deliveries ${statWord}`, icon: Truck, grad: 'from-emerald-400 to-emerald-600' },
    { label: 'Still to pay', value: fmtPKR(purchaseStats.pendingAmount), hint: purchaseStats.pendingVendors != null ? `${purchaseStats.pendingVendors} supplier${purchaseStats.pendingVendors === 1 ? '' : 's'} waiting` : `${purchaseStats.pendingOrders} bills not fully paid`, icon: Wallet, grad: 'from-amber-300 to-orange-500' },
    { label: 'Average bill', value: fmtPKR(purchaseStats.totalOrdersMonth ? purchaseStats.totalPurchasesMonth / purchaseStats.totalOrdersMonth : 0), hint: statWord.charAt(0).toUpperCase() + statWord.slice(1), icon: Receipt, grad: 'from-sky-400 to-blue-600' },
    { label: 'Suppliers', value: purchaseStats.totalVendors.toLocaleString('en-PK'), hint: 'You buy from', icon: Building2, grad: 'from-violet-400 to-violet-600' },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 pb-10 pt-2">
      {ConfirmDialog}

      {/* ── Header ── */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted-foreground">Bought from suppliers {statWord}</p>
          <h1 className="mt-1 text-[42px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
            {statsLoading ? <span className="inline-block h-10 w-52 animate-pulse rounded-[0.75rem] bg-muted align-middle" /> : <><span className="mr-1 text-[0.5em] font-normal opacity-50">Rs</span>{Math.round(purchaseStats.totalPurchasesMonth || 0).toLocaleString('en-PK')}</>}
          </h1>
          <p className="mt-2 text-[14px] text-muted-foreground">Receive stock here — costs, sale prices and medicine batches update by themselves.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted/70 p-0.5">
            {(['week', 'month']).map(p => (
              <button key={p} type="button" onClick={() => setStatsPeriod(p)} className={cn('h-9 rounded-full px-3.5 text-[13px] font-medium transition-all', statsPeriod === p ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>{p === 'week' ? 'This week' : 'This month'}</button>
            ))}
          </div>
          <div className="inline-flex rounded-full bg-foreground/[0.06] p-0.5">
            {([['new', 'New purchase', Plus], ['history', 'History', History]]).map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => setActiveTab(id)}
                className={cn('inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-all', activeTab === id ? 'bg-foreground text-background shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── Tiles ── */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statTiles.map((t, i) => (
          <motion.div key={t.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-4 rounded-[22px] border border-border/60 bg-card px-5 py-4">
            <span className={cn('relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-gradient-to-br text-white shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]', t.grad)}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" /><t.icon size={17} strokeWidth={2.1} className="relative" />
            </span>
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium text-foreground/70">{t.label}</p>
              <p className="text-[19px] font-semibold leading-tight tracking-[-0.02em] tabular-nums">{statsLoading ? <span className="inline-block h-5 w-20 animate-pulse rounded-[0.25rem] bg-muted align-middle" /> : t.value}</p>
              <p className="truncate text-[11.5px] text-muted-foreground">{t.hint}</p>
            </div>
          </motion.div>
        ))}
      </section>

      {/* ── Main Layout ── */}
      {activeTab === 'new' ? (
      <div className="flex flex-col gap-5 lg:h-[calc(100dvh-28rem-var(--notice-h,0px))] lg:min-h-[500px] lg:flex-row">

        {/* Product Selection */}
        <Card className="max-lg:max-h-[60dvh] flex-1 flex flex-col min-w-0 rounded-[24px] shadow-none border-border/60 bg-card overflow-hidden">
          <CardHeader className="p-5 pb-4 border-b border-border/50">
            <div className="flex justify-between items-center mb-2">
              <div>
                <CardTitle className="text-[15px] font-semibold tracking-tight">Products</CardTitle>
                <CardDescription className="text-[12.5px]">Tap a product to put it on this delivery</CardDescription>
              </div>
              <button
                onClick={() => { setQuickProduct(emptyQuickProduct()); setShowNewProductModal(true); }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[12.5px] font-medium hover:bg-muted/60 transition-colors"
                title="Create a new product and add it to this purchase"
              >
                <Plus size={13} /> New Product
              </button>
            </div>
            <div className="relative mt-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
              <Input
                placeholder="Search products by name or barcode..."
                className="pl-10 h-10 rounded-full text-[13px] bg-background"
                value={searchTerm}
                onChange={(e) => handleProductSearch(e.target.value)}
              />
              {searchTerm && (
                <button onClick={() => handleProductSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X size={13} />
                </button>
              )}
            </div>
          </CardHeader>

          <CardContent className="flex-1 overflow-y-auto p-0 custom-scrollbar">
            {/* ── To-Order products — quick-add strip ── */}
            {!searchTerm && products.filter(p => p.purchase_status === 'to_order').length > 0 && (
              <div className="px-3 pt-3 pb-2 border-b border-amber-500/20 bg-amber-500/5">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                  <ShoppingCart size={11} /> Products Marked to Order
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {products.filter(p => p.purchase_status === 'to_order').map(p => (
                    <button
                      key={p.id}
                      onClick={() => addProductToCart(p)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-semibold hover:bg-amber-500/20 transition-colors"
                    >
                      <ShoppingCart size={10} />
                      {p.name}
                      <span className="text-[10px] opacity-70">{fmtPKR(p.purchase_price || 0)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {products.map((product) => {
              const st = Number(product.stock) || 0;
              const inCart = cart.filter(i => i.product_id === product.id).reduce((a, i) => a + (Number(i.quantity) || 0), 0);
              const hue = [...String(product.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
              const exp = product.expiry_date;
              const days = exp ? Math.round((new Date(exp + 'T00:00:00').getTime() - Date.now()) / 86_400_000) : null;
              return (
                <div
                  key={product.id}
                  className="flex items-center gap-3 px-4 py-3 border-b border-border/40 hover:bg-emerald-500/[0.04] cursor-pointer transition-colors group"
                  onClick={() => addProductToCart(product)}
                >
                  <span className="w-10 h-10 rounded-[0.75rem] flex items-center justify-center text-[14px] font-bold text-white shrink-0"
                    style={{ background: product.is_pharmacy ? 'linear-gradient(150deg,#67e8f9,#0891b2)' : `linear-gradient(150deg, hsl(${hue} 70% 62%), hsl(${hue} 65% 45%))` }}>
                    {product.is_pharmacy ? '💊' : String(product.name).trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-[13.5px] font-semibold truncate">{product.name}</h4>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                      <span className={cn('rounded-full px-1.5 py-px font-semibold tabular-nums',
                        st < 0 ? 'bg-red-500/10 text-red-600 dark:text-red-400' : st === 0 ? 'bg-muted text-muted-foreground' : st <= 10 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300')}>
                        {st} in stock{product.unit ? ` ${product.unit}` : ''}
                      </span>
                      {!!product.is_pharmacy && !!exp && (
                        <span className={cn('rounded-full px-1.5 py-px font-semibold', days !== null && days < 0 ? 'bg-red-500/10 text-red-600' : days !== null && days <= 60 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300')}>
                          next exp {new Date(exp + 'T00:00:00').toLocaleDateString('en-PK', { month: 'short', year: '2-digit' })}
                        </span>
                      )}
                      {product.barcode && <span className="font-mono">{product.barcode}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[13.5px] font-semibold tabular-nums">{fmtPKR(product.purchase_price || 0)}</div>
                    <div className="text-[11px] text-muted-foreground">cost</div>
                  </div>
                  <span className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all',
                    inCart > 0 ? 'bg-emerald-600 text-white text-[11px] font-bold' : 'bg-muted text-muted-foreground group-hover:bg-emerald-600 group-hover:text-white')}>
                    {inCart > 0 ? inCart : <Plus size={15} />}
                  </span>
                </div>
              );
            })}
            {isLoadingProducts ? (
              <div className="grid grid-cols-1 gap-2 animate-pulse">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 border border-border/40 rounded-[0.75rem]">
                    <div className="w-9 h-9 rounded-lg bg-muted shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 bg-muted rounded-[calc(var(--radius)-2px)] w-3/5" />
                      <div className="h-2.5 bg-muted rounded-[calc(var(--radius)-2px)] w-2/5" />
                    </div>
                    <div className="h-3 bg-muted rounded-[calc(var(--radius)-2px)] w-14 shrink-0" />
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Package size={36} className="opacity-20 mb-3" />
                <p className="text-sm font-medium">{searchTerm ? 'No products match your search' : 'No products available'}</p>
              </div>
            ) : null}
            {!isLoadingProducts && !searchTerm && hasMoreProducts && (
              <div className="flex items-center justify-center py-3">
                <button
                  onClick={() => loadProductsPage(productOffset, true)}
                  disabled={loadingMoreProducts}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-muted/60 hover:bg-muted text-muted-foreground disabled:opacity-50 transition-colors"
                >
                  {loadingMoreProducts ? 'Loading…' : 'Load 10 more'}
                </button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cart — Incoming Items */}
        <Card className="flex flex-col lg:w-[420px] lg:min-w-[340px] shrink-0 rounded-[24px] border-border/60 shadow-none bg-card max-h-full overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-border/50 flex-row flex justify-between items-center shrink-0">
            <div>
              <CardTitle className="text-[15px] font-semibold tracking-tight flex items-center gap-2">
                Incoming delivery
                {cart.length > 0 && (
                  <span className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold px-2 py-0.5 rounded-full">{cart.length}</span>
                )}
              </CardTitle>
              <p className="text-[11.5px] text-muted-foreground mt-0.5">{cart.length ? (() => { const n = cart.reduce((a, i) => a + (i.unit_type === 'gram' ? 0 : Number(i.quantity) || 0), 0); return `${n.toLocaleString('en-PK')} unit${n === 1 ? '' : 's'} on this bill`; })() : 'Tap products on the left to add them'}</p>
            </div>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setCart([])} className="text-destructive h-7 text-xs">Clear</Button>
            )}
          </CardHeader>

          <CardContent className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
                <span className="w-14 h-14 rounded-[1rem] bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-3"><Package size={26} /></span>
                <p className="text-[14px] font-semibold">Nothing on this delivery yet</p>
                <p className="text-[12px] mt-1 text-muted-foreground">Pick products from the list — set the new cost, sale price and, for medicines, the batch and expiry.</p>
              </div>
            ) : cart.map((item) => {
              const originalProduct = products.find(p => p.id === item.product_id);
              const originalCost = originalProduct?.purchase_price || 0;
              const priceDiff = item.purchase_price - originalCost;
              const sell = Number(item.selling_price) || 0;
              const cost = Number(item.purchase_price) || 0;
              const margin = !item.ws_carton_qty && sell > 0 && cost > 0 ? ((sell - cost) / sell) * 100 : null;
              const isMed = !!item.is_pharmacy;
              const todayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              const expDays = item.expiry_date ? Math.round((new Date(item.expiry_date + 'T00:00:00').getTime() - new Date(todayStr + 'T00:00:00').getTime()) / 86_400_000) : null;
              const hue = [...String(item.name)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 360;
              const lbl = 'text-[11px] font-medium text-muted-foreground';
              const box = 'h-9 rounded-[0.75rem] text-[13.5px] font-semibold tabular-nums';
              const setLine = (patch) => setCart(prev => prev.map(i => i.id === item.id ? { ...i, ...patch } : i));

              return (
                <div key={item.id} className={cn('rounded-[1rem] border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden',
                  isMed ? (item.expiry_date ? 'border-cyan-500/35' : 'border-amber-500/55') : 'border-border/60')}>
                  {/* header */}
                  <div className="flex items-center gap-3 px-3.5 pt-3.5">
                    <span className="w-9 h-9 rounded-[0.75rem] flex items-center justify-center text-[13px] font-bold text-white shrink-0"
                      style={{ background: isMed ? 'linear-gradient(150deg,#67e8f9,#0891b2)' : `linear-gradient(150deg, hsl(${hue} 70% 62%), hsl(${hue} 65% 45%))` }}>
                      {isMed ? '💊' : String(item.name).trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold leading-tight truncate">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                        In stock {Number(item.stock) || 0}{originalCost > 0 ? ` · last cost ${fmtPKR(originalCost)}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[15px] font-semibold tabular-nums leading-tight">{fmtPKR(itemLineTotal(item))}</p>
                      <p className="text-[10.5px] text-muted-foreground">line total</p>
                    </div>
                    <button type="button" title="Remove" className="w-7 h-7 -mr-1 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => setCart(cart.filter(i => i.id !== item.id))}>
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="px-3.5 pt-3 pb-3.5 space-y-3">
                  {item.ws_carton_qty ? (
                    /* ── Wholesale: carton + box counters ── */
                    <>
                      {/* Carton row */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Cartons</label>
                          <div className="flex items-center gap-1">
                            <button onClick={() => adjustWsCartons(item.id, -1)} className="h-8 w-8 rounded-lg border border-border bg-muted/40 hover:bg-muted text-sm font-bold flex items-center justify-center">−</button>
                            <Input
                              type="text" className="h-8 text-sm font-bold text-center bg-muted/20 flex-1"
                              value={item.ws_cartons ?? 0}
                              onChange={e => setWsCartons(item.id, e.target.value)}
                              onFocus={e => e.target.select()}
                            />
                            <button onClick={() => adjustWsCartons(item.id, 1)} className="h-8 w-8 rounded-lg border border-border bg-muted/40 hover:bg-muted text-sm font-bold flex items-center justify-center">+</button>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Loose {item.ws_box_name ?? 'box'}es</label>
                          <div className="flex items-center gap-1">
                            <Input
                              type="text" className="h-8 text-sm font-bold text-center bg-muted/20 flex-1"
                              value={item.ws_boxes ?? 0}
                              onChange={e => setWsBoxes(item.id, e.target.value)}
                              onFocus={e => e.target.select()}
                            />
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">/ {item.ws_carton_qty}</span>
                          </div>
                        </div>
                      </div>
                      {/* Breakdown info strip */}
                      <div className="rounded-[0.75rem] bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground space-y-0.5">
                        {(() => {
                          const ctns    = item.ws_cartons ?? 0;
                          const boxes   = item.ws_boxes   ?? 0;
                          const cqty    = item.ws_carton_qty;
                          const total   = ctns * cqty + boxes;
                          const bpx     = cqty > 0 ? item.purchase_price / cqty : 0;
                          const bn      = item.ws_box_name ?? 'box';
                          return (
                            <>
                              <div className="flex justify-between">
                                <span>1 carton = {cqty} {bn}s</span>
                                <span className="font-semibold text-foreground">Total: {total} {bn}s</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Cost/carton: {Math.round(item.purchase_price).toLocaleString()} · Cost/{bn}: {Math.round(bpx).toLocaleString()}</span>
                                <span className="font-semibold text-foreground">= {fmtPKR(itemLineTotal(item))}</span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                      {/* Cost per carton input */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[11px] font-medium text-muted-foreground">Cost / Carton</label>
                          {priceDiff !== 0 && (
                            <span className={cn('text-[10px] font-bold px-1 rounded-[0.25rem]', priceDiff > 0 ? 'bg-red-500/10 text-red-600' : 'bg-green-500/10 text-green-600')}>
                              {priceDiff > 0 ? '▲' : '▼'} {Math.round(Math.abs(priceDiff))}
                            </span>
                          )}
                        </div>
                        <Input
                          type="text" className={cn('h-8 text-sm font-bold', priceDiff !== 0 ? 'border-amber-500/50 bg-amber-500/5' : 'bg-muted/20')}
                          value={item.purchase_price !== undefined ? Math.round(item.purchase_price) : ''}
                          onChange={e => updatePrice(item.id, e.target.value)}
                          onFocus={e => e.target.select()}
                        />
                      </div>
                    </>
                  ) : (
                    /* ── Normal / Gram: quantity · cost · sale price ── */
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className={lbl}>Quantity</label>
                          {item.unit_type === 'gram' && (
                            <button type="button" onClick={() => toggleGramUnit(item.id)} className="text-[10px] font-bold px-1.5 rounded-[0.25rem] bg-primary/10 text-primary hover:bg-primary/20">{item.entryUnit ?? 'kg'}</button>
                          )}
                        </div>
                        {item.unit_type === 'gram' ? (
                          <Input type="text" className={cn(box, 'bg-muted/30')} value={item.entryQty ?? ''} onChange={(e) => updateQty(item.id, e.target.value)} onFocus={e => e.target.select()} />
                        ) : (
                          <div className="flex items-center h-9 rounded-[0.75rem] border border-input bg-muted/30 overflow-hidden">
                            <button type="button" onClick={() => updateQty(item.id, String(Math.max(1, (Number(item.quantity) || 0) - 1)))} className="w-7 h-full text-[15px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">−</button>
                            <input type="text" inputMode="numeric" className="w-full min-w-0 bg-transparent text-center text-[13.5px] font-semibold tabular-nums outline-hidden"
                              value={item.quantity || ''} onChange={(e) => updateQty(item.id, e.target.value)} onFocus={e => e.target.select()} />
                            <button type="button" onClick={() => updateQty(item.id, String((Number(item.quantity) || 0) + 1))} className="w-7 h-full text-[15px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">+</button>
                          </div>
                        )}
                        {item.unit_type === 'gram' && item.quantity > 0 && <span className="text-[10px] text-muted-foreground">{(item.quantity / 1000).toFixed(2)} kg</span>}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className={lbl}>New cost</label>
                          {priceDiff !== 0 && originalCost > 0 && (
                            <span className={cn('text-[10px] font-bold px-1 rounded-[0.25rem]', priceDiff > 0 ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-600')}>
                              {priceDiff > 0 ? '▲' : '▼'}{Math.round(Math.abs(priceDiff))}
                            </span>
                          )}
                        </div>
                        <Input type="text" className={cn(box, priceDiff !== 0 && originalCost > 0 ? 'border-amber-500/50 bg-amber-500/5' : 'bg-muted/30')}
                          value={item.purchase_price !== undefined ? Math.round(item.purchase_price) : ''} onChange={(e) => updatePrice(item.id, e.target.value)} onFocus={e => e.target.select()} />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <label className={lbl}>Sale price</label>
                          {margin !== null && (
                            <span className={cn('text-[10px] font-bold px-1 rounded-[0.25rem]', margin <= 0 ? 'bg-red-500/10 text-red-600' : margin < 8 ? 'bg-amber-500/10 text-amber-700' : 'bg-emerald-500/10 text-emerald-600')}>{margin.toFixed(0)}%</span>
                          )}
                        </div>
                        <Input type="text" className={cn(box, 'bg-primary/[0.04] border-primary/20')} placeholder={String(Math.round(originalProduct?.price || 0))}
                          value={item.selling_price !== undefined ? Math.round(item.selling_price) : ''}
                          onChange={(e) => { const v = parseFloat(e.target.value.replace(/[^0-9]/g, '')) || 0; setLine({ selling_price: v }); }}
                          onFocus={e => e.target.select()} />
                      </div>
                    </div>
                  )}

                  {!!item.ws_carton_qty && (
                    <div className="flex items-center justify-between gap-2 rounded-[0.75rem] bg-muted/40 px-3 py-2">
                      <div>
                        <p className="text-[11px] font-medium text-muted-foreground">Sale price</p>
                        <p className="text-[10.5px] text-muted-foreground/70">now {fmtPKR(originalProduct?.price || 0)}</p>
                      </div>
                      <Input placeholder="New sale price" className="w-32 h-8 rounded-lg text-[12px] font-semibold border-primary/20 bg-background"
                        value={item.selling_price !== undefined ? Math.round(item.selling_price) : ''}
                        onChange={(e) => { const v = parseFloat(e.target.value.replace(/[^0-9]/g, '')) || 0; setLine({ selling_price: v }); }}
                        onFocus={e => e.target.select()} />
                    </div>
                  )}

                  {/* ── Medicine batch ── */}
                  {isMed && (
                    <div className={cn('rounded-[1rem] border p-3 space-y-2.5', item.expiry_date ? 'border-cyan-500/25 bg-cyan-500/[0.05]' : 'border-amber-500/35 bg-amber-500/[0.06]')}>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold text-cyan-900 dark:text-cyan-100">Batch on this delivery</p>
                        <div className="flex items-center gap-2">
                          {!item.expiry_date
                            ? <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 dark:text-amber-300">Expiry needed</span>
                            : expDays !== null && expDays < 0
                              ? <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10.5px] font-bold text-red-600">Already expired</span>
                              : expDays !== null && expDays <= 90
                                ? <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 dark:text-amber-300">Short expiry · {expDays}d</span>
                                : <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">✓ {expDays !== null ? `${Math.round(expDays / 30)} months` : 'Ready'}</span>}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className={lbl}>Batch no.</label>
                          <div className="relative">
                            <Input
                              type="text"
                              placeholder="Type or scan"
                              className="h-9 rounded-[0.75rem] pr-8 text-[13px] font-semibold bg-background"
                              value={item.batch_number || ''}
                              onChange={(e) => setLine({ batch_number: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault();
                                const g = parseGs1((e.target).value);
                                if (g) setCart(prev => prev.map(i => i.id === item.id ? { ...i, batch_number: g.batch || i.batch_number, expiry_date: i.expiry_date || g.expiry || '', mfg_date: i.mfg_date || g.mfg || '' } : i));
                              }}
                            />
                            <ScanLine size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className={cn(lbl, !item.expiry_date && 'text-amber-700 dark:text-amber-300')}>Expiry date *</label>
                          <DatePickerInput className="h-9 rounded-[0.75rem] text-[13px] font-semibold bg-background"
                            value={item.expiry_date || ''} presets={EXPIRY_PRESETS} placeholder="Pick expiry" onChange={(__dv) => setLine({ expiry_date: __dv })} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className={cn(lbl, 'shrink-0')}>Mfg date</label>
                        <DatePickerInput className="h-8 rounded-lg text-[12px] bg-background flex-1" value={item.mfg_date || ''} max={todayStr} placeholder="Optional" onChange={(__dv) => setLine({ mfg_date: __dv })} />
                        <button type="button" onClick={() => addAnotherBatch(item.id)}
                          className="shrink-0 h-8 px-2.5 rounded-lg text-[11.5px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/10">+ Another batch</button>
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              );
            })}
          </CardContent>

          <CardFooter className="p-4 border-t flex flex-col gap-3 shrink-0">
            <div className="flex justify-between w-full items-end">
              <div>
                <p className="text-[12px] text-muted-foreground">Bill total</p>
                <p className="text-[11px] text-muted-foreground">{cart.length} line{cart.length === 1 ? '' : 's'}{cart.some(i => i.is_pharmacy && !i.expiry_date) ? ' · expiry missing' : ''}</p>
              </div>
              <span className="text-[24px] font-semibold tracking-tight tabular-nums">{fmtPKR(grandTotal)}</span>
            </div>
            <Button
              className="w-full h-11 rounded-full bg-foreground text-[14px] font-semibold text-background hover:bg-foreground/90"
              disabled={cart.length === 0}
              onClick={() => setShowCheckoutModal(true)}
            >
              <CheckCircle size={15} className="mr-2" />
              Receive & pay
            </Button>
          </CardFooter>
        </Card>
      </div>
      ) : (
        /* ── History View ── */
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full bg-muted/70 p-0.5">
                {(['today', 'weekly', 'monthly', 'custom']).map(f => (
                  <button key={f} type="button" onClick={() => setHistoryDateFilter(f)} className={cn('h-9 rounded-full px-3.5 text-[13px] font-medium transition-all', historyDateFilter === f ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
                    {f === 'today' ? 'Today' : f === 'weekly' ? 'This week' : f === 'monthly' ? 'This month' : 'Custom'}
                  </button>
                ))}
              </div>
              {historyDateFilter === 'custom' && (<>
                <DatePickerInput value={historyDateFrom} max={historyDateTo || undefined} onChange={(v) => { setHistoryDateFrom(v); if (v && historyDateTo) loadPurchaseHistory({ customFrom: v, customTo: historyDateTo }); }} className="h-9 w-[140px] rounded-full text-[12.5px]" placeholder="From" />
                <DatePickerInput value={historyDateTo} min={historyDateFrom || undefined} onChange={(v) => { setHistoryDateTo(v); if (historyDateFrom && v) loadPurchaseHistory({ customFrom: historyDateFrom, customTo: v }); }} className="h-9 w-[140px] rounded-full text-[12.5px]" placeholder="To" align="end" />
              </>)}
              <div className="inline-flex rounded-full bg-muted/70 p-0.5">
                {(['all', 'pending', 'paid']).map(f => (
                  <button key={f} type="button" onClick={() => setHistoryStatusFilter(f)} className={cn('h-9 rounded-full px-3.5 text-[13px] font-medium transition-all', historyStatusFilter === f ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
                    {f === 'all' ? 'All' : f === 'pending' ? 'Not paid' : 'Paid'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                <input placeholder="Supplier, PO or bill no" value={historySearch} onChange={(e) => handleHistorySearch(e.target.value)}
                  className="h-10 w-[260px] max-w-full rounded-full border border-border/70 bg-background pl-9 pr-4 text-[13px] outline-hidden focus:border-foreground/30" />
              </div>
              <button type="button" onClick={() => loadPurchaseHistory()} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground hover:text-foreground">
                <RefreshCw size={15} className={historyLoading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-[24px] border border-border/60 bg-card">
            <div className="hidden grid-cols-[minmax(0,1.5fr)_120px_120px_130px_110px_40px] gap-4 border-b border-border/50 bg-muted/30 px-5 py-2.5 text-[11.5px] font-medium text-muted-foreground md:grid">
              <span>Supplier</span><span className="text-right">Bill</span><span className="text-right">Paid</span><span className="text-right">Still to pay</span><span>Status</span><span />
            </div>
            {historyLoading && !purchaseHistory.length ? (
              <div className="divide-y divide-border/40">{[0, 1, 2, 3].map(i => <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4"><div className="h-10 w-10 rounded-full bg-muted" /><div className="space-y-2"><div className="h-3 w-44 rounded-[0.25rem] bg-muted" /><div className="h-2.5 w-28 rounded-[0.25rem] bg-muted" /></div></div>)}</div>
            ) : filteredHistory.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Layers size={20} /></span>
                <p className="mt-3 text-[14px] font-medium">{historySearch ? 'Nothing matches' : 'No purchases in this period'}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">{historySearch ? 'Try another supplier or number.' : 'Deliveries you receive will show up here.'}</p>
              </div>
            ) : (() => {
              const groups = new Map();
              filteredHistory.forEach(p => { const k = String(p.date_created || '').slice(0, 10); groups.set(k, [...(groups.get(k) || []), p]); });
              const t0 = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              const t1 = new Date(Date.now() - 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              return [...groups.entries()].map(([day, list]) => (
                <div key={day}>
                  <div className="flex items-center justify-between border-b border-border/40 bg-muted/20 px-5 py-2 text-[12px]">
                    <span className="font-semibold text-foreground/80">{day === t0 ? 'Today' : day === t1 ? 'Yesterday' : new Date(day + 'T00:00:00').toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                    <span className="tabular-nums text-muted-foreground">{list.length} · {fmtPKR(list.reduce((s2, p) => s2 + Number(p.total || 0), 0))}</span>
                  </div>
                  <div className="divide-y divide-border/40">
                    {list.map((p) => {
                      const bal = Math.max(0, Number(p.balance_due) || 0);
                      const paid = Number(p.amount_paid) || 0;
                      const settled = bal <= 0.1;
                      const name = p.vendor_name || 'Supplier';
                      const hue = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
                      return (
                        <div key={p.id} onClick={() => openHistoryDetail(p)} className="group grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40 md:grid-cols-[minmax(0,1.5fr)_120px_120px_130px_110px_40px]">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-white" style={{ background: `linear-gradient(150deg, hsl(${hue} 65% 62%), hsl(${hue} 60% 45%))` }}>{String(name).trim().charAt(0).toUpperCase()}</span>
                            <div className="min-w-0">
                              <p className="truncate text-[13.5px] font-semibold">{name}</p>
                              <p className="truncate text-[12px] text-muted-foreground">{fmtPoRef(p.id, p.date_created)}{p.bill_no ? ` · their bill ${p.bill_no}` : ''}{p.created_by ? ` · by ${p.created_by}` : ''}</p>
                            </div>
                          </div>
                          <span className="text-right text-[14px] font-semibold tabular-nums">{fmtPKR(p.total)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground md:block">{fmtPKR(paid)}</span>
                          <span className={cn('hidden text-right text-[13px] font-semibold tabular-nums md:block', settled ? 'text-muted-foreground/60' : 'text-amber-700 dark:text-amber-400')}>{settled ? '—' : fmtPKR(bal)}</span>
                          <span className="hidden md:block">
                            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', settled ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-700 dark:text-amber-400')}>
                              <span className={cn('h-1.5 w-1.5 rounded-full', settled ? 'bg-emerald-500' : 'bg-amber-500')} />{settled ? 'Paid' : paid > 0 ? 'Part paid' : 'Not paid'}
                            </span>
                          </span>
                          <div className="hidden justify-end md:flex" onClick={e => e.stopPropagation()}>
                            <button type="button" onClick={() => handleCancelPurchase(p.id)} title="Cancel purchase" aria-label="Cancel purchase" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground opacity-0 [@media(hover:none)]:opacity-100 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100"><X size={14} /></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ));
            })()}
            {filteredHistory.length > 0 && (
              <div className="flex items-center justify-between gap-3 border-t border-border/50 px-5 py-3 text-[12.5px] text-muted-foreground">
                <span>{filteredHistory.length} of {historyTotal || purchaseHistory.length} purchases</span>
                {historyHasMore
                  ? <button type="button" onClick={() => loadPurchaseHistory({ search: historySearch, offset: historyOffset, append: true })} className="h-8 rounded-full border border-border/70 px-4 text-[12.5px] font-medium text-foreground hover:bg-muted/60">Show more</button>
                  : <span>Total <b className="font-semibold text-foreground tabular-nums">{fmtPKR(filteredHistory.reduce((s2, p) => s2 + Number(p.total || 0), 0))}</b></span>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Checkout: receive & pay ── */}
      {showCheckoutModal && createPortal(
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px] animate-in fade-in duration-200"
          onClick={() => !isProcessing && setShowCheckoutModal(false)}>
          <div className="relative flex max-h-[92vh] w-full max-w-[880px] flex-col overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)] animate-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between px-7 pb-4 pt-6">
              <div>
                <h2 className="text-[21px] font-semibold tracking-[-0.02em]">Receive this delivery</h2>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{cart.length} item{cart.length === 1 ? '' : 's'} go into stock. Pay now, or leave the rest on the supplier’s account.</p>
              </div>
              <button type="button" onClick={() => !isProcessing && setShowCheckoutModal(false)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17} /></button>
            </div>

            <div className="grid flex-1 gap-0 overflow-y-auto md:grid-cols-[minmax(0,1fr)_340px]">
              {/* left: who + bill details */}
              <div className="space-y-5 px-7 pb-6">
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">Supplier</p>
                  {selectedVendorId ? (
                    <div className="flex items-center gap-3 rounded-[1rem] border border-border/70 px-3.5 py-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-[13px] font-semibold text-background">{String(vendors.find(v => v.id === selectedVendorId)?.name || '?').trim().charAt(0).toUpperCase()}</span>
                      <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{vendors.find(v => v.id === selectedVendorId)?.name}</p>
                      <button type="button" onClick={() => { setSelectedVendorId(''); setVendorSearch(''); }} className="text-[12px] font-medium text-muted-foreground hover:text-foreground">Change</button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
                      <input autoFocus placeholder="Who sent this stock?" value={vendorSearch}
                        onChange={(e) => { setVendorSearch(e.target.value); if (!e.target.value) setSelectedVendorId(''); }}
                        className="h-11 w-full rounded-[0.75rem] border border-input bg-background pl-10 pr-3 text-[14px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
                      {vendorSearch && (
                        <div className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-56 overflow-y-auto rounded-[1rem] border border-border/70 bg-popover shadow-xl">
                          {filteredVendors.length === 0 ? <p className="px-4 py-4 text-center text-[13px] text-muted-foreground">No supplier with that name.</p>
                            : filteredVendors.map(v => (
                              <button key={v.id} type="button" onClick={() => { setSelectedVendorId(v.id); setVendorSearch(v.name); }} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-muted/60">
                                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-[12px] font-semibold">{String(v.name).trim().charAt(0).toUpperCase()}</span>
                                <span className="truncate text-[13.5px] font-medium">{v.name}</span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block">
                    <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Their bill no. <span className="opacity-60">(optional)</span></span>
                    <input type="text" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="e.g. 4512"
                      className="h-11 w-full rounded-[0.75rem] border border-input bg-background px-3.5 text-[14px] outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
                  </label>
                </div>

                <div className="overflow-hidden rounded-[1rem] border border-border/60">
                  <p className="border-b border-border/50 bg-muted/30 px-4 py-2 text-[11.5px] font-medium text-muted-foreground">Adjustments on their bill</p>
                  {[
                    { label: 'Discount they gave', hint: 'comes off', value: discount, set: (v) => setDiscount(v), effect: discountVal > 0 ? `−${fmtPKR(discountVal)}` : '' },
                    { label: 'Transport / freight', hint: 'added on', value: transportCharges, set: (v) => setTransportCharges(v), effect: transportVal > 0 ? `+${fmtPKR(transportVal)}` : '' },
                  ].map(r => (
                    <div key={r.label} className="flex items-center gap-3 border-b border-border/40 px-4 py-2.5">
                      <div className="min-w-0 flex-1"><p className="text-[13px] font-medium">{r.label}</p><p className="text-[11.5px] text-muted-foreground">{r.hint}</p></div>
                      {r.effect && <span className="text-[12px] font-medium tabular-nums text-muted-foreground">{r.effect}</span>}
                      <div className="relative w-[120px]">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">Rs</span>
                        <input type="text" inputMode="decimal" value={r.value} onChange={(e) => r.set(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0"
                          className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-2.5 text-right text-[13.5px] font-medium tabular-nums outline-hidden focus:border-foreground/30" />
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1"><p className="text-[13px] font-medium">GST / tax</p><p className="text-[11.5px] text-muted-foreground">{taxVal > 0 ? `+${fmtPKR(taxVal)} added on` : 'added on'}</p></div>
                    <div className="inline-flex rounded-full bg-muted/70 p-0.5">
                      {(['percent', 'amount']).map(m => (
                        <button key={m} type="button" onClick={() => { if (taxMode !== m) { setTaxMode(m); setTaxInput(''); } }} className={cn('h-7 rounded-full px-2.5 text-[12px] font-semibold transition', taxMode === m ? 'bg-background shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground')}>{m === 'percent' ? '%' : 'Rs'}</button>
                      ))}
                    </div>
                    <input type="text" inputMode="decimal" value={taxInput} onChange={(e) => setTaxInput(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={taxMode === 'percent' ? '17' : '0'}
                      className="h-9 w-[86px] rounded-lg border border-input bg-background px-2.5 text-right text-[13.5px] font-medium tabular-nums outline-hidden focus:border-foreground/30" />
                  </div>
                </div>
              </div>

              {/* right: money */}
              <div className="flex flex-col gap-4 border-t border-border/50 bg-muted/25 px-6 py-6 md:border-l md:border-t-0">
                <div className="space-y-1.5 text-[13px]">
                  <div className="flex justify-between text-muted-foreground"><span>Items</span><span className="tabular-nums">{fmtPKR(itemsSubtotal)}</span></div>
                  {discountVal > 0 && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular-nums">−{fmtPKR(discountVal)}</span></div>}
                  {transportVal > 0 && <div className="flex justify-between text-muted-foreground"><span>Transport</span><span className="tabular-nums">+{fmtPKR(transportVal)}</span></div>}
                  {taxVal > 0 && <div className="flex justify-between text-muted-foreground"><span>Tax</span><span className="tabular-nums">+{fmtPKR(taxVal)}</span></div>}
                </div>
                <div className="border-t border-border/60 pt-3">
                  <p className="text-[12px] text-muted-foreground">Bill total</p>
                  <p className="text-[34px] font-semibold leading-tight tracking-[-0.03em] tabular-nums"><span className="mr-1 text-[0.5em] font-normal opacity-50">Rs</span>{Math.round(grandTotal).toLocaleString('en-PK')}</p>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Paying now</span>
                  <span className="relative block">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-muted-foreground">Rs</span>
                    <input type="text" inputMode="numeric" value={amountPaid} placeholder="0"
                      onChange={(e) => { const raw = e.target.value.replace(/[^0-9]/g, ''); if (!raw) { setAmountPaid(''); return; } setAmountPaid(String(Math.min(parseInt(raw, 10) || 0, Math.ceil(grandTotal)))); }}
                      className="h-12 w-full rounded-[0.75rem] border border-input bg-background pl-10 pr-3 text-[20px] font-semibold tabular-nums outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]" />
                  </span>
                </label>
                <div className="flex gap-1.5">
                  {[['Pay in full', String(Math.ceil(grandTotal))], ['Half', String(Math.round(grandTotal / 2))], ['Nothing now', '']].map(([l, v]) => (
                    <button key={l} type="button" onClick={() => setAmountPaid(v)} className={cn('h-8 flex-1 rounded-full border px-2 text-[12px] font-medium transition', amountPaid === v ? 'border-foreground bg-foreground text-background' : 'border-border/70 hover:border-foreground/30')}>{l}</button>
                  ))}
                </div>
                {(() => {
                  const paid = parseFloat(amountPaid) || 0; const rest = Math.max(0, grandTotal - paid);
                  return <p className="text-[12.5px] text-muted-foreground">{rest > 0.5 ? <>Rs <b className="font-semibold text-foreground">{Math.round(rest).toLocaleString('en-PK')}</b> goes on {selectedVendorId ? vendors.find(v => v.id === selectedVendorId)?.name : 'the supplier'}’s account.</> : 'Paid in full — nothing owed on this bill.'}</p>;
                })()}

                {modules.accounting && accounts.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">Pay from</p>
                    <div className="space-y-1.5">
                      {accounts.map((acc) => {
                        const on = selectedAccountId === acc.id;
                        const paid = parseFloat(amountPaid) || 0; const bal = Number(acc.current_balance) || 0;
                        return (
                          <button key={acc.id} type="button" onClick={() => { const id = on ? '' : acc.id; setSelectedAccountId(id); if (id && !amountPaid) setAmountPaid(String(Math.ceil(grandTotal))); }}
                            className={cn('flex w-full items-center gap-3 rounded-[1rem] border px-3.5 py-2.5 text-left transition', on ? 'border-foreground bg-background' : 'border-border/70 bg-background/60 hover:border-foreground/30')}>
                            <Wallet size={15} className={on ? 'text-foreground' : 'text-muted-foreground'} />
                            <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{acc.name}</span><span className="block text-[11.5px] tabular-nums text-muted-foreground">{fmtPKR(bal)} now</span></span>
                            {on && paid > 0 && <span className={cn('text-[11.5px] font-medium tabular-nums', paid > bal ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{paid > bal ? `short ${fmtPKR(paid - bal)}` : `${fmtPKR(bal - paid)} left`}</span>}
                            <span className={cn('flex h-4 w-4 items-center justify-center rounded-full border', on ? 'border-foreground bg-foreground' : 'border-border')}>{on && <span className="h-1.5 w-1.5 rounded-full bg-background" />}</span>
                          </button>
                        );
                      })}
                    </div>
                    {!selectedAccountId && <p className="mt-1.5 text-[11.5px] text-amber-600 dark:text-amber-400">Pick the account the money comes from.</p>}
                  </div>
                )}

                <div className="mt-auto flex gap-2 pt-2">
                  <button type="button" onClick={() => setShowCheckoutModal(false)} disabled={isProcessing} className="h-11 flex-1 rounded-full border border-border/70 bg-background text-[13.5px] font-medium disabled:opacity-50">Back</button>
                  <button type="button" onClick={processPurchase}
                    disabled={isProcessing || !selectedVendorId || cart.length === 0 || (modules.accounting && accounts.length > 0 && !selectedAccountId)}
                    className="inline-flex h-11 flex-[1.6] items-center justify-center gap-2 rounded-full bg-foreground text-[13.5px] font-semibold text-background disabled:opacity-40">
                    {isProcessing ? <RefreshCw className="animate-spin" size={15} /> : <CheckCircle size={15} />} Receive stock
                  </button>
                </div>
                {!selectedVendorId && <p className="-mt-2 text-center text-[11.5px] text-muted-foreground">Choose the supplier first.</p>}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Received: receipt + print ── */}
      {showBillModal && purchaseBill && createPortal(
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px] animate-in fade-in duration-200">
          <div className="relative w-full max-w-[440px] overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)] animate-in zoom-in-95 duration-200">
            {(() => {
              const b = purchaseBill;
              const due = Math.max(0, b.grandTotal - b.amountPaid);
              const units = b.items.reduce((t, it) => t + (Number(it.quantity) || 0), 0);
              const ref = fmtPoRef(b.purchaseId, b.date);
              const html = () => buildPurchaseBillHtml(b);
              const run = async (f, okMsg) => { try { const r = await f(); if (r && r.success === false && r.error && !/cancel/i.test(r.error)) addNotification('Print', r.error, 'error'); else if (okMsg && r?.success) addNotification(okMsg, ref, 'success'); } catch { addNotification('Print error', 'Could not open printing.', 'error'); } };
              return (<>
                <div className="flex items-start justify-between px-6 pt-6">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600"><CheckCircle size={24} /></span>
                  <button type="button" onClick={closeBillModal} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={17} /></button>
                </div>
                <div className="px-6 pt-3">
                  <h2 className="text-[21px] font-semibold tracking-[-0.02em]">Stock received</h2>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{ref} · {b.vendorName} · {b.items.length} product{b.items.length === 1 ? '' : 's'}, {units.toLocaleString('en-PK')} unit{units === 1 ? '' : 's'}</p>
                </div>

                <div className="mx-6 mt-5 overflow-hidden rounded-[1rem] border border-border/60">
                  <div className="space-y-1.5 px-4 py-3 text-[13px]">
                    <div className="flex justify-between text-muted-foreground"><span>Items</span><span className="tabular-nums">{fmtPKR(b.subtotal)}</span></div>
                    {b.discount > 0 && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span className="tabular-nums">−{fmtPKR(b.discount)}</span></div>}
                    {b.transport > 0 && <div className="flex justify-between text-muted-foreground"><span>Transport</span><span className="tabular-nums">+{fmtPKR(b.transport)}</span></div>}
                    {b.tax > 0 && <div className="flex justify-between text-muted-foreground"><span>Tax{b.taxRate > 0 ? ` (${b.taxRate}%)` : ''}</span><span className="tabular-nums">+{fmtPKR(b.tax)}</span></div>}
                    {b.billNo && <div className="flex justify-between text-muted-foreground"><span>Their bill no.</span><span className="font-medium text-foreground">{b.billNo}</span></div>}
                  </div>
                  <div className="flex items-end justify-between border-t border-border/60 px-4 py-3">
                    <span className="text-[13px] font-medium text-muted-foreground">Bill total</span>
                    <span className="text-[24px] font-semibold leading-none tracking-[-0.02em] tabular-nums"><span className="mr-0.5 text-[0.55em] font-normal opacity-50">Rs</span>{Math.round(b.grandTotal).toLocaleString('en-PK')}</span>
                  </div>
                  <div className="grid grid-cols-2 border-t border-border/60 text-center">
                    <div className="px-3 py-2.5"><p className="text-[11.5px] text-muted-foreground">Paid now</p><p className="text-[15px] font-semibold tabular-nums">{fmtPKR(b.amountPaid)}</p></div>
                    <div className="border-l border-border/60 px-3 py-2.5"><p className="text-[11.5px] text-muted-foreground">{due > 0 ? 'On their account' : 'Balance'}</p><p className={cn('text-[15px] font-semibold tabular-nums', due > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')}>{due > 0 ? fmtPKR(due) : 'Paid in full'}</p></div>
                  </div>
                </div>

                <div className="px-6 pt-5">
                  <p className="mb-2 text-[12px] font-medium text-muted-foreground">Print or share</p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Print', sub: 'default printer', icon: Printer, go: () => run(() => api.printInvoice(html())) },
                      { label: 'Choose printer', sub: 'print dialog', icon: Monitor, go: () => run(() => api.printViaElectronDialog?.(html())) },
                      { label: 'Browser print', sub: 'preview first', icon: Globe, go: () => run(() => api.printViaBrowser?.(html())) },
                      { label: 'Save as PDF', sub: 'keep a copy', icon: FileText, go: () => run(() => api.saveInvoicePdf(html()), 'PDF saved') },
                    ].map(a => (
                      <button key={a.label} type="button" onClick={a.go} className="flex items-center gap-3 rounded-[1rem] border border-border/70 px-3.5 py-2.5 text-left transition hover:border-foreground/30 hover:bg-muted/40">
                        <a.icon size={16} className="shrink-0 text-muted-foreground" />
                        <span className="min-w-0"><span className="block text-[13px] font-semibold">{a.label}</span><span className="block text-[11.5px] text-muted-foreground">{a.sub}</span></span>
                      </button>
                    ))}
                  </div>
                  {b.vendorPhone && (
                    <button type="button"
                      onClick={() => {
                        const phone = b.vendorPhone.replace(/\D/g, '');
                        const intl = phone.startsWith('92') ? phone : phone.startsWith('0') ? '92' + phone.slice(1) : '92' + phone;
                        const lines = [
                          `Purchase ${ref}`, `Supplier: ${b.vendorName}`, `Date: ${new Date(b.date).toLocaleDateString('en-PK')}`,
                          `Items: ${b.items.length} products (${units} units)`, `Total: Rs ${Math.round(b.grandTotal).toLocaleString('en-PK')}`,
                          `Paid: Rs ${Math.round(b.amountPaid).toLocaleString('en-PK')}`, ...(due > 0 ? [`Balance: Rs ${Math.round(due).toLocaleString('en-PK')}`] : ['Paid in full ✓']), '', 'Thank you for your supply!',
                        ];
                        api.openExternalUrl(`https://wa.me/${intl}?text=${encodeURIComponent(lines.join('\n'))}`);
                      }}
                      className="mt-2 flex w-full items-center justify-center gap-2 rounded-[1rem] border border-emerald-500/30 px-3.5 py-2.5 text-[13px] font-semibold text-emerald-700 transition hover:bg-emerald-500/10 dark:text-emerald-400">
                      <MessageCircle size={15} /> Send to {b.vendorName} on WhatsApp
                    </button>
                  )}
                </div>

                <div className="p-6 pt-5">
                  <button type="button" onClick={closeBillModal} className="h-11 w-full rounded-full bg-foreground text-[14px] font-semibold text-background hover:bg-foreground/90">Done</button>
                </div>
              </>);
            })()}
          </div>
        </div>,
        document.body
      )}
      {/* ── History Detail Modal ── */}
      {historyDetail && createPortal(
        <div
          className="fixed inset-0 z-[9999] overflow-y-auto flex min-h-full items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setHistoryDetail(null)}
        >
          <div className="w-full max-w-lg animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="rounded-[1rem] border border-border/50 bg-card shadow-2xl overflow-hidden">
              <div className="h-[3px] bg-gradient-to-r from-green-500 via-emerald-400 to-teal-400" />

              {/* Header */}
              <div className="px-6 py-5 border-b border-border/40 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-1">
                    <div className="p-2 rounded-[0.75rem] bg-green-500/10 border border-green-500/15">
                      <Package size={15} className="text-green-600" />
                    </div>
                    <h2 className="text-base font-black">{fmtPoRef(historyDetail.id, historyDetail.date_created)}</h2>
                  </div>
                  <div className="flex items-center gap-2 ml-[42px] flex-wrap">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Calendar size={11} />
                      {new Date(historyDetail.date_created).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                    <span className="text-[11px] text-muted-foreground">· {historyDetail.vendor_name}</span>
                    {historyDetail.bill_no && (
                      <span className="text-[11px] font-mono font-bold text-blue-600 bg-blue-500/10 px-1.5 py-0.5 rounded-[calc(var(--radius)-2px)]">Bill #{historyDetail.bill_no}</span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/60 mb-0.5">Grand Total</p>
                  <p className="text-2xl font-black text-primary">{fmtPKR(historyDetail.total)}</p>
                  {Math.max(0, Number(historyDetail.balance_due) || 0) > 0.1 && (
                    <div className="text-[10px] text-amber-600 font-bold mt-0.5">Due: {fmtPKR(historyDetail.balance_due)}</div>
                  )}
                </div>
              </div>

              {/* Items */}
              <div className="max-h-[50vh] overflow-y-auto custom-scrollbar">
                {historyDetailLoading ? (
                  <div className="flex items-center justify-center py-10 gap-3 text-muted-foreground">
                    <RefreshCw size={18} className="animate-spin" />
                    <span className="text-sm">Loading items...</span>
                  </div>
                ) : historyDetailItems.length === 0 ? (
                  <div className="py-10 text-center text-muted-foreground">
                    <Layers size={28} className="mx-auto opacity-15 mb-2" />
                    <p className="text-sm">No item breakdown found.</p>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/30 border-b sticky top-0">
                      <tr>
                        {['#', 'Product', 'Qty', 'Unit Cost', 'Amount'].map((h, i) => (
                          <th key={h} className={cn('py-2.5 px-3 text-[10px] font-bold uppercase text-muted-foreground', i > 1 && 'text-right')}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                      {historyDetailItems.map((item, idx) => {
                        const cqty = Number(item.carton_qty) || 0;
                        const isWs = cqty > 0;
                        const totalBoxes = item.quantity_added;
                        const ctns  = isWs ? Math.floor(totalBoxes / cqty) : 0;
                        const boxes = isWs ? totalBoxes % cqty : 0;
                        // purchase_price in batches is per-box for wholesale (fixed above)
                        const lineAmt = item.purchase_price * totalBoxes;
                        const cartonPrice = isWs ? item.purchase_price * cqty : 0;
                        const bn = item.box_name || 'box';
                        return (
                        <tr key={idx} className="hover:bg-muted/20">
                          <td className="py-2.5 px-3 text-[11px] text-muted-foreground">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[12px]">{item.product_name || 'Unknown'}</p>
                            {isWs && (
                              <p className="text-[10px] text-sky-600 font-medium">
                                {ctns > 0 && boxes > 0 ? `${ctns} ctn × ${cqty} + ${boxes} ${bn}s` :
                                 ctns > 0 ? `${ctns} carton${ctns !== 1 ? 's' : ''} × ${cqty} ${bn}s` :
                                 `${boxes} ${bn}s`}
                                {' = '}{totalBoxes} {bn}s · {fmtPKR(cartonPrice)}/ctn
                              </p>
                            )}
                            {item.batch_number && <p className="text-[10px] text-muted-foreground">Batch: {item.batch_number}</p>}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px]">
                            {isWs ? `${totalBoxes} ${bn}s` : totalBoxes}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[12px] text-muted-foreground">
                            {isWs ? `${fmtPKR(cartonPrice)}/ctn` : fmtPKR(item.purchase_price)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-[12px] text-green-600">{fmtPKR(lineAmt)}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-t-2 bg-muted/20 text-xs">
                      {(Number(historyDetail.discount) > 0 || Number(historyDetail.transport_charges) > 0 || Number(historyDetail.tax_amount) > 0) && (
                        <>
                          <tr className="text-muted-foreground">
                            <td colSpan={4} className="py-1.5 px-3">Subtotal</td>
                            <td className="py-1.5 px-3 text-right font-mono">
                              {fmtPKR(historyDetailItems.reduce((s, i) => s + i.purchase_price * i.quantity_added, 0))}
                            </td>
                          </tr>
                          {Number(historyDetail.discount) > 0 && (
                            <tr className="text-emerald-600">
                              <td colSpan={4} className="py-1 px-3">Discount</td>
                              <td className="py-1 px-3 text-right font-mono">− {fmtPKR(historyDetail.discount)}</td>
                            </tr>
                          )}
                          {Number(historyDetail.transport_charges) > 0 && (
                            <tr className="text-amber-600">
                              <td colSpan={4} className="py-1 px-3">Transport</td>
                              <td className="py-1 px-3 text-right font-mono">+ {fmtPKR(historyDetail.transport_charges)}</td>
                            </tr>
                          )}
                          {Number(historyDetail.tax_amount) > 0 && (
                            <tr className="text-violet-600 dark:text-violet-400">
                              <td colSpan={4} className="py-1 px-3">
                                GST / Tax{Number(historyDetail.tax_rate) > 0 ? ` (${historyDetail.tax_rate}%)` : ''}
                              </td>
                              <td className="py-1 px-3 text-right font-mono">+ {fmtPKR(historyDetail.tax_amount)}</td>
                            </tr>
                          )}
                        </>
                      )}
                      <tr>
                        <td colSpan={4} className="py-3 px-3 font-black text-sm">Grand Total</td>
                        <td className="py-3 px-3 text-right font-black text-base text-primary">{fmtPKR(historyDetail.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>

              {/* Existing returns section */}
              {historyDetailReturns.length > 0 && (
                <div className="px-5 py-3 border-t border-border/40">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 mb-2 flex items-center gap-1.5">
                    <Undo2 size={11} /> Returns ({historyDetailReturns.length})
                  </p>
                  <div className="space-y-1.5">
                    {historyDetailReturns.map(ret => {
                      const isExpanded = expandedReturnId === ret.id;
                      const retItems = returnItemsCache[ret.id] || [];
                      const buildReturnHtml = () => {
                        // Merge split rows for the same product
                        const mergedRetMap = new Map();
                        for (const ri of retItems) {
                          const key = String(ri.product_id ?? ri.product_name ?? Math.random());
                          if (mergedRetMap.has(key)) {
                            mergedRetMap.get(key).quantity = (mergedRetMap.get(key).quantity || 0) + (ri.quantity || 0);
                          } else {
                            mergedRetMap.set(key, { ...ri });
                          }
                        }
                        const mergedRet = Array.from(mergedRetMap.values());
                        const rows = mergedRet.map((ri) =>
                          `<tr><td>${ri.product_name}</td><td style="text-align:right">${ri.quantity}</td><td style="text-align:right">PKR ${Math.round(ri.purchase_price||0).toLocaleString('en-PK')}</td><td style="text-align:right">PKR ${Math.round((ri.purchase_price||0)*ri.quantity).toLocaleString('en-PK')}</td></tr>`
                        ).join('');
                        return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>Purchase Return #${ret.id}</title><style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#111;padding:20px}.hdr{text-align:center;border-bottom:2px solid #f59e0b;padding-bottom:10px;margin-bottom:14px}.hdr h1{font-size:18px;font-weight:800;color:#d97706}table{width:100%;border-collapse:collapse;margin:12px 0}thead th{background:#f59e0b;color:#fff;font-size:10px;font-weight:700;text-transform:uppercase;padding:6px 8px;text-align:left}thead th.r{text-align:right}tbody td{padding:6px 8px;font-size:11px;border-bottom:1px solid #e5e7eb}tbody td.r{text-align:right;font-weight:600}.total{text-align:right;font-weight:800;margin-top:8px;font-size:13px}</style></head><body><div class="hdr"><h1>${shopName}</h1><div>Purchase Return · ${fmtPoRef(historyDetail.id, historyDetail.date_created)} · Return #${ret.id}</div><div style="font-size:11px;color:#666;margin-top:3px">${new Date(ret.date_created).toLocaleDateString('en-PK',{day:'2-digit',month:'short',year:'numeric'})} · Vendor: ${historyDetail.vendor_name}</div>${ret.reason ? `<div style="font-size:11px;color:#666">Reason: ${ret.reason}</div>` : ''}</div><table><thead><tr><th>Product</th><th class="r">Qty</th><th class="r">Unit Price</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="total">Total Returned: PKR ${Math.round(ret.total_returned).toLocaleString('en-PK')}</div></body></html>`;
                      };
                      return (
                        <div key={ret.id} className="rounded-[0.75rem] border border-amber-500/20 bg-amber-500/5 overflow-hidden">
                          <div className="flex items-center justify-between px-3 py-2">
                            <div>
                              <span className="text-[11px] font-bold text-amber-700">Return #{ret.id}</span>
                              <span className="text-[10px] text-muted-foreground ml-2">{new Date(ret.date_created).toLocaleDateString('en-PK',{day:'2-digit',month:'short',year:'numeric'})}</span>
                              {ret.reason && <span className="text-[10px] text-muted-foreground ml-2">· {ret.reason}</span>}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-black text-amber-700">{fmtPKR(ret.total_returned)}</span>
                              <button
                                onClick={() => toggleReturnExpand(ret.id)}
                                className="p-1 rounded-lg hover:bg-amber-500/15 text-amber-600 transition-colors"
                                title="View items"
                              >
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                              <button
                                onClick={() => api.saveInvoicePdf(buildReturnHtml())}
                                className="p-1 rounded-lg hover:bg-green-500/15 text-green-600 transition-colors"
                                title="Export return as PDF"
                              >
                                <FileText size={12} />
                              </button>
                              <button
                                onClick={() => api.printViaBrowser(buildReturnHtml())}
                                className="p-1 rounded-lg hover:bg-blue-500/15 text-blue-600 transition-colors"
                                title="Print return"
                              >
                                <Printer size={12} />
                              </button>
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="border-t border-amber-500/20 px-3 py-2">
                              {historyDetailReturnsLoading && retItems.length === 0 ? (
                                <p className="text-[11px] text-muted-foreground text-center py-2">Loading…</p>
                              ) : retItems.length === 0 ? (
                                <p className="text-[11px] text-muted-foreground text-center py-2">No items found.</p>
                              ) : (
                                <table className="w-full text-[11px]">
                                  <thead><tr className="text-muted-foreground"><th className="text-left pb-1">Product</th><th className="text-right pb-1">Qty</th><th className="text-right pb-1">Amount</th></tr></thead>
                                  <tbody>
                                    {retItems.map((ri, idx) => (
                                      <tr key={idx} className="border-t border-border/20">
                                        <td className="py-1">{ri.product_name}</td>
                                        <td className="text-right py-1 font-mono">{ri.quantity}</td>
                                        <td className="text-right py-1 font-bold text-amber-700">{fmtPKR((ri.purchase_price||0)*ri.quantity)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Payment History */}
              {historyDetailPayments.length > 0 && (
                <div className="px-5 py-3 border-t border-border/40">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2 flex items-center gap-1.5">
                    <Wallet size={11} /> Payment History ({historyDetailPayments.length} installment{historyDetailPayments.length !== 1 ? 's' : ''})
                  </p>
                  <div className="space-y-1.5">
                    {(() => {
                      let running = 0;
                      return historyDetailPayments.map((p, i) => {
                        running += p.amount;
                        return (
                          <div key={p.id} className="flex items-center justify-between text-xs rounded-lg bg-emerald-500/5 border border-emerald-500/15 px-3 py-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 w-4 shrink-0">{i + 1}</span>
                              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span className="text-muted-foreground shrink-0">
                                {new Date(p.date_created).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </span>
                              {p.notes && <span className="text-muted-foreground/60 truncate">· {p.notes}</span>}
                            </div>
                            <div className="flex items-center gap-3 shrink-0 ml-2">
                              <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtPKR(p.amount)}</span>
                              <span className="text-[10px] text-muted-foreground tabular-nums">∑ {fmtPKR(running)}</span>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                  {historyDetailPayments.length > 1 && (
                    <div className="mt-2 flex justify-between text-[11px] font-bold text-muted-foreground border-t border-border/30 pt-2">
                      <span>Total Paid</span>
                      <span className="text-emerald-600">{fmtPKR(historyDetailPayments.reduce((s, p) => s + p.amount, 0))}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Footer with all actions */}
              {(() => {
                const hBill = { purchaseId: historyDetail.id, billNo: historyDetail.bill_no, vendorName: historyDetail.vendor_name, vendorPhone: undefined, date: historyDetail.date_created, items: historyDetailItems.map((i) => ({ ...i, name: i.product_name, quantity: i.quantity_added })), subtotal: historyDetailItems.reduce((s, i) => s + i.purchase_price * i.quantity_added, 0), discount: Number(historyDetail.discount) || 0, transport: Number(historyDetail.transport_charges) || 0, tax: Number(historyDetail.tax_amount) || 0, taxRate: Number(historyDetail.tax_rate) || 0, grandTotal: Number(historyDetail.total), amountPaid: Number(historyDetail.amount_paid) || 0, shopName, paymentLog: historyDetailPayments.length > 0 ? historyDetailPayments : undefined };
                return (
                  <div className="px-5 py-4 border-t border-border/40 bg-card flex flex-col gap-2.5">
                    <div className="flex gap-2.5">
                      <Button variant="outline" className="flex-1 h-9 text-xs rounded-[0.75rem]" onClick={() => setHistoryDetail(null)}>Close</Button>
                      <Button
                        className="flex-1 h-9 text-xs rounded-[0.75rem] gap-1.5 bg-amber-500 hover:bg-amber-600"
                        disabled={historyDetail.status === 'Cancelled' || historyDetailLoading || historyDetailItems.length === 0}
                        onClick={() => openReturnModal(historyDetail, historyDetailItems)}
                      >
                        <Undo2 size={13} /> Return Items
                      </Button>
                      <Button
                        variant="destructive"
                        className="flex-1 h-9 text-xs rounded-[0.75rem] gap-1.5"
                        disabled={historyDetail.status === 'Cancelled'}
                        onClick={() => handleCancelPurchase(historyDetail.id)}
                      >
                        <X size={13} /> Cancel PO
                      </Button>
                    </div>
                    {/* Print / Export options */}
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">Print / Export</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => api.printInvoice(buildPurchaseBillHtml(hBill))}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                      >
                        <Printer size={12} /> Direct Print
                      </button>
                      <button
                        onClick={() => api.printViaElectronDialog?.(buildPurchaseBillHtml(hBill))}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors"
                      >
                        <Monitor size={12} /> System Dialog
                      </button>
                      <button
                        onClick={() => api.printViaBrowser(buildPurchaseBillHtml(hBill))}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-600 text-xs font-semibold hover:bg-purple-500/20 transition-colors"
                      >
                        <Globe size={12} /> Browser
                      </button>
                      <button
                        onClick={() => api.saveInvoicePdf(buildPurchaseBillHtml(hBill))}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/30 text-green-600 text-xs font-semibold hover:bg-green-500/20 transition-colors"
                      >
                        <FileText size={12} /> Export PDF
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Return Modal ── */}
      {returnModal && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !isSubmittingReturn && setReturnModal(null)}
        >
          <div className="w-full max-w-md animate-in zoom-in-95 duration-200 bg-card rounded-[1rem] border border-border/50 shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b bg-amber-500/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-[0.75rem] bg-amber-500/20"><Undo2 size={16} className="text-amber-600" /></div>
                  <div>
                    <h2 className="font-bold text-base">Return Items</h2>
                    <p className="text-xs text-muted-foreground">{fmtPoRef(returnModal.id, returnModal.date_created)} · {returnModal.vendor_name}</p>
                  </div>
                </div>
                <button onClick={() => setReturnModal(null)} className="text-muted-foreground hover:text-foreground"><X size={16} /></button>
              </div>
            </div>

            <div className="p-5 max-h-[50vh] overflow-y-auto space-y-3">
              <p className="text-xs text-muted-foreground">Enter quantities to return (leave blank to skip an item):</p>
              {returnItems.map((item, idx) => {
                const key = String(item.id || item.product_id || idx);
                return (
                  <div key={key} className="flex items-center gap-3 p-3 rounded-[0.75rem] bg-muted/20 border border-border/40">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{item.product_name || 'Unknown'}</p>
                      <p className="text-xs text-muted-foreground">Ordered: {item.quantity_added} · Cost: {fmtPKR(item.purchase_price)}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Return</label>
                      <Input
                        type="text"
                        className="w-20 h-8 text-sm text-center font-bold"
                        placeholder="0"
                        value={returnQuantities[key] || ''}
                        onChange={(e) => {
                          const v = e.target.value.replace(/[^0-9]/g, '');
                          const max = item.quantity_added;
                          const n = Math.min(parseInt(v) || 0, max);
                          setReturnQuantities(q => ({ ...q, [key]: v === '' ? '' : String(n) }));
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Reason</label>
                <Input
                  placeholder="e.g. Damaged goods, Wrong items..."
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              {/* Return summary */}
              {returnItems.some((item, idx) => (parseInt(returnQuantities[String(item.id || item.product_id || idx)]) || 0) > 0) && (
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-[0.75rem] p-3 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-amber-700">Return Summary</p>
                  {returnItems.map((item, idx) => {
                    const key = String(item.id || item.product_id || idx);
                    const qty = parseInt(returnQuantities[key]) || 0;
                    if (!qty) return null;
                    return (
                      <div key={key} className="flex justify-between text-xs">
                        <span>{item.product_name} × {qty}</span>
                        <span className="font-bold">{fmtPKR(item.purchase_price * qty)}</span>
                      </div>
                    );
                  })}
                  <div className="border-t border-amber-500/20 pt-1 flex justify-between text-sm font-bold text-amber-700">
                    <span>Total Return</span>
                    <span>{fmtPKR(returnItems.reduce((s, item, idx) => {
                      const key = String(item.id || item.product_id || idx);
                      return s + item.purchase_price * (parseInt(returnQuantities[key]) || 0);
                    }, 0))}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setReturnModal(null)} disabled={isSubmittingReturn}>Cancel</Button>
              <Button
                onClick={handleReturnSubmit}
                disabled={isSubmittingReturn}
                className="flex-1 bg-amber-500 hover:bg-amber-600 gap-2"
              >
                {isSubmittingReturn ? <RefreshCw className="animate-spin" size={14} /> : <Undo2 size={14} />}
                Process Return
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Quick Add New Product Modal ── */}
      {showNewProductModal && createPortal(
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => !isSavingProduct && setShowNewProductModal(false)}
        >
          <div
            className="w-full max-w-lg bg-card rounded-[1rem] shadow-2xl border border-border/50 overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-[0.75rem] bg-primary/10 flex items-center justify-center">
                  <Sparkles size={17} className="text-primary" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">New Product</h3>
                  <p className="text-[11px] text-muted-foreground">Create a product and add it to this purchase</p>
                </div>
              </div>
              <button onClick={() => setShowNewProductModal(false)} className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground">
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-5 space-y-4 custom-scrollbar">

              {/* Product type selector — shows only enabled module types */}
              {(modules.bakery || modules.pharmacy || modules.mobile || modules.dryFruit || modules.laptop) && (
                <div className="space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Product Type</label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'general',   label: '📦 General',   always: true },
                      { id: 'medicine',  label: '💊 Pharmacy',  show: modules.pharmacy },
                      { id: 'bakery',    label: '🥐 Bakery',    show: modules.bakery },
                      { id: 'dry_fruit', label: '🥜 Dry Fruit', show: modules.dryFruit },
                      { id: 'mobile',    label: '📱 Mobile',    show: modules.mobile },
                      { id: 'laptop',    label: '💻 Laptop',    show: modules.laptop },
                    ].filter(t => t.always || t.show).map(t => (
                      <button
                        key={t.id}
                        onClick={() => setQuickProduct(p => ({ ...p, product_type: t.id, is_pharmacy: t.id === 'medicine' }))}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                          quickProduct.product_type === t.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted'
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Core fields */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Product Name <span className="text-destructive">*</span></label>
                  <Input
                    autoFocus
                    placeholder="e.g. Basmati Rice 5kg"
                    value={quickProduct.name}
                    onChange={e => setQuickProduct(p => ({ ...p, name: e.target.value }))}
                    className="h-9 text-sm"
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Purchase Price <span className="text-destructive">*</span></label>
                    <Input
                      type="number" min="0" placeholder="0"
                      value={quickProduct.purchase_price}
                      onChange={e => setQuickProduct(p => ({ ...p, purchase_price: e.target.value }))}
                      className="h-9 text-sm"
                      onFocus={e => e.target.select()}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Selling Price</label>
                    <Input
                      type="number" min="0" placeholder="0"
                      value={quickProduct.price}
                      onChange={e => setQuickProduct(p => ({ ...p, price: e.target.value }))}
                      className="h-9 text-sm"
                      onFocus={e => e.target.select()}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Barcode</label>
                    <Input
                      placeholder="Scan or type barcode"
                      value={quickProduct.barcode}
                      onChange={e => setQuickProduct(p => ({ ...p, barcode: e.target.value }))}
                      className="h-9 text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Unit Label</label>
                    <Input
                      placeholder="e.g. kg, pcs, box"
                      value={quickProduct.unit}
                      onChange={e => setQuickProduct(p => ({ ...p, unit: e.target.value }))}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Bakery / Dry Fruit — weight-based unit type */}
              {(quickProduct.product_type === 'bakery' || quickProduct.product_type === 'dry_fruit') && (
                <div className="space-y-2 p-3 rounded-[0.75rem] border border-amber-500/20 bg-amber-500/5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                    {quickProduct.product_type === 'bakery' ? '🥐' : '🥜'} Unit Type
                  </label>
                  <div className="flex gap-2">
                    {['piece', 'gram', 'kg', 'litre'].map(u => (
                      <button
                        key={u}
                        onClick={() => setQuickProduct(p => ({ ...p, unit_type: u }))}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                          quickProduct.unit_type === u
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'border-amber-500/30 text-amber-700 hover:bg-amber-500/10'
                        )}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                  {quickProduct.unit_type === 'gram' && (
                    <p className="text-[10px] text-amber-600">Stock will be stored in grams. Prices are per kg.</p>
                  )}
                </div>
              )}

              {/* Pharmacy */}
              {quickProduct.product_type === 'medicine' && (
                <div className="p-3 rounded-[0.75rem] border border-cyan-500/20 bg-cyan-500/5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 flex items-center gap-1.5">
                    💊 Pharmacy Product
                  </p>
                  <p className="text-[10px] text-cyan-600 mt-1">Batch number & expiry date can be entered when adding items to the purchase cart.</p>
                </div>
              )}

              {/* Mobile */}
              {quickProduct.product_type === 'mobile' && (
                <div className="space-y-3 p-3 rounded-[0.75rem] border border-violet-500/20 bg-violet-500/5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-violet-700">📱 Mobile Details</label>

                  {/* PTA Status */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-muted-foreground">PTA Status</label>
                    <div className="flex gap-1.5">
                      {[
                        { v: '',             label: 'Not Set' },
                        { v: 'pta_approved', label: '✅ PTA Approved' },
                        { v: 'grey',         label: '🟡 Grey Import' },
                        { v: 'blocked',      label: '🔴 Blocked' },
                      ].map(opt => (
                        <button
                          key={opt.v}
                          onClick={() => setQuickProduct(p => ({ ...p, pta_status: opt.v }))}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-all',
                            quickProduct.pta_status === opt.v
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'border-border text-muted-foreground hover:bg-muted'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'brand',      label: 'Brand',     ph: 'Samsung, Apple…' },
                      { key: 'model_name', label: 'Model',     ph: 'Galaxy A55…' },
                      { key: 'storage',    label: 'Storage',   ph: '128GB' },
                      { key: 'ram',        label: 'RAM',       ph: '8GB' },
                      { key: 'color',      label: 'Color',     ph: 'Midnight Black' },
                      { key: 'imei',       label: 'IMEI',      ph: '15-digit IMEI' },
                    ].map(f => (
                      <div key={f.key} className="space-y-1">
                        <label className="text-[10px] font-bold uppercase text-muted-foreground">{f.label}</label>
                        <Input
                          placeholder={f.ph}
                          value={quickProduct[f.key]}
                          onChange={e => setQuickProduct(p => ({ ...p, [f.key]: e.target.value }))}
                          className="h-8 text-xs"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Condition */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-muted-foreground">Condition</label>
                    <div className="flex flex-wrap gap-1.5">
                      {['New (Box Pack)', 'New (Open Box)', 'Refurbished – Grade A', 'Refurbished – Grade B', 'Used'].map(c => (
                        <button
                          key={c}
                          onClick={() => setQuickProduct(p => ({ ...p, condition: c }))}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-all',
                            quickProduct.condition === c
                              ? 'bg-violet-500 text-white border-violet-500'
                              : 'border-violet-500/20 text-violet-700 hover:bg-violet-500/10'
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Laptop */}
              {quickProduct.product_type === 'laptop' && (
                <div className="space-y-2 p-3 rounded-[0.75rem] border border-blue-500/20 bg-blue-500/5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-blue-700">💻 Laptop Details</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'brand',   label: 'Brand',     ph: 'Dell, HP, Lenovo…' },
                      { key: 'model_name', label: 'Model',  ph: 'Latitude 5420…' },
                      { key: 'ram',     label: 'RAM',       ph: '16GB' },
                      { key: 'storage', label: 'Storage',   ph: '512GB SSD' },
                      { key: 'color',   label: 'Color',     ph: 'Silver' },
                      { key: 'condition', label: 'Condition', ph: 'New / Used…' },
                    ].map(f => (
                      <div key={f.key} className="space-y-1">
                        <label className="text-[10px] font-bold uppercase text-muted-foreground">{f.label}</label>
                        <Input
                          placeholder={f.ph}
                          value={quickProduct[f.key]}
                          onChange={e => setQuickProduct(p => ({ ...p, [f.key]: e.target.value }))}
                          className="h-8 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t bg-muted/10 flex gap-3 shrink-0">
              <Button variant="outline" className="flex-1" onClick={() => setShowNewProductModal(false)} disabled={isSavingProduct}>
                Cancel
              </Button>
              <Button
                className="flex-1 gap-2"
                onClick={handleQuickAddProduct}
                disabled={isSavingProduct || !quickProduct.name.trim() || !quickProduct.purchase_price}
              >
                {isSavingProduct ? <RefreshCw size={13} className="animate-spin" /> : <Plus size={13} />}
                Create & Add to Order
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
