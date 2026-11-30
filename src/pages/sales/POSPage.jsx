import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, RefreshCw, ScanLine, Tag,
  Search, ScanBarcode, Plus, Minus, X, Trash2, ShoppingCart, Sparkles, History, Package,
  UserRound, ChevronDown, Check, Scale, ArrowRight, Keyboard,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDataStore } from '../../store/dataStore';
import { nextInvoiceNumber, registerInvoiceNumber } from '../../utils/receipt';
import { useToast } from '../../context/ToastContext';
import { useLowStockThreshold } from '../../hooks/useLowStockThreshold';
import { useStoreFeatures } from '../../hooks/useStoreFeatures';
import { usePosView } from '../../hooks/usePosView';
import CustomItemModal from '@/components/sales/CustomItemModal';
import CheckoutModal from '@/components/sales/CheckoutModal';
import ReceiptModal from '../../components/sales/ReceiptModal';
import CustomerFormModal from '../../components/customers/CustomerFormModal';
import { cn } from '@/lib/utils';
import { whoAmI } from '@/lib/activity';

/* ══════════════════════════════════════════════════════════════════════════
   Sale lines follow the desktop app's conventions so both apps agree:
   - unit items:      qty in pieces,       price & cost per piece
   - weighed (gram):  qty in grams,        price & cost per gram   (product price/cost are per kg)
   - weighed (kg):    qty in kg (decimal), price & cost per kg
   - wholesale:       qty in boxes,        price & cost per box    (product price/cost are per carton)
   ══════════════════════════════════════════════════════════════════════════ */

const PAGE = 60;
const rs = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
const rs2 = (n) => {
  const v = Number(n) || 0;
  return 'Rs. ' + (Math.abs(v - Math.round(v)) > 0.004 ? v.toLocaleString('en-PK', { maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('en-PK'));
};
const TILE_TONES = [
  'bg-sky-500/12 text-sky-700 dark:text-sky-300', 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:text-rose-300', 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
];
const toneOf = (s = '') => TILE_TONES[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % TILE_TONES.length];
const initials = (s = '') => String(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const plural = (word, n) => (Number(n) === 1 ? word : /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`);

/** Local "YYYY-MM-DD HH:MM:SS" — the format the desktop app stores and filters on. */
const CARD_GRADIENTS = [
  { from: '#7c3aed', to: '#6d28d9' }, { from: '#0d9488', to: '#0891b2' }, { from: '#db2777', to: '#be185d' },
  { from: '#1d4ed8', to: '#2563eb' }, { from: '#059669', to: '#047857' }, { from: '#b45309', to: '#92400e' },
];
const colorForProduct = (p) => CARD_GRADIENTS[Math.abs(Number(p.id) | 0) % CARD_GRADIENTS.length] || CARD_GRADIENTS[0];

function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
/** Same invoice number the desktop prints: INV-<year><day-of-year>-<bill number>. */
function invoiceNo(no, d = new Date()) {
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  return `INV-${d.getFullYear()}${doy}-${no}`;
}

function lineMode(p, wholesaleOn) {
  if (wholesaleOn && Number(p.carton_qty) > 0) return 'wholesale';
  if (p.unit_type === 'gram') return 'gram';
  if (p.unit_type === 'kg') return 'kg';
  return 'unit';
}

function makeLine(p, wholesaleOn) {
  const mode = lineMode(p, wholesaleOn);
  const price = Number(p.price) || 0;
  const cost = Number(p.purchase_price) || 0;
  const base = { key: String(p.id), productId: p.id, name: p.name, mode, stock: Number(p.stock) || 0, unit: p.unit || 'pcs' };
  if (mode === 'wholesale') {
    const cq = Number(p.carton_qty);
    return { ...base, cartonQty: cq, cartons: 1, boxes: 0, qty: cq, unitPrice: price / cq, unitCost: cost / cq,
      boxName: p.box_name || 'box', pieceName: p.piece_name || 'piece', pcsPerBox: Number(p.box_qty) || 0 };
  }
  if (mode === 'gram') return { ...base, qty: 1000, unitPrice: price / 1000, unitCost: cost / 1000 };
  return { ...base, qty: 1, unitPrice: price, unitCost: cost };
}

/* ── Customer picker ──────────────────────────────────────────────────────── */

function CustomerPicker({ customers, value, onChange, onNew }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const selected = customers.find((c) => String(c.id) === String(value));
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? customers.filter((c) => c.name?.toLowerCase().includes(s) || String(c.phone || '').includes(s)) : customers;
    return list.slice(0, 40);
  }, [customers, q]);
  const owes = Number(selected?.outstanding_balance) || 0;

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="w-full flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 text-left hover:border-foreground/20 transition-colors">
        <span className={cn('h-8 w-8 rounded-full inline-flex items-center justify-center text-[11px] font-semibold shrink-0',
          selected ? toneOf(selected.name) : 'bg-muted text-muted-foreground')}>
          {selected ? initials(selected.name) : <UserRound size={15} />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-foreground truncate">{selected ? selected.name : 'Walk-in customer'}</span>
          <span className={cn('block text-xs truncate', owes > 0.5 ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>
            {selected ? (owes > 0.5 ? `Already owes ${rs(owes)}` : owes < -0.5 ? `Has ${rs(-owes)} credit` : selected.phone || 'No balance') : 'Tap to choose a customer'}
          </span>
        </span>
        {selected ? (
          <span role="button" tabIndex={0} aria-label="Remove customer" onClick={(e) => { e.stopPropagation(); onChange(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onChange(''); } }}
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground">
            <X size={14} />
          </span>
        ) : <ChevronDown size={15} className="text-muted-foreground" />}
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-border bg-popover shadow-xl overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or phone"
                className="w-full h-9 rounded-lg bg-muted/60 pl-8 pr-2 text-sm outline-none focus:ring-2 focus:ring-primary/25" />
            </div>
          </div>
          <ul className="max-h-64 overflow-y-auto py-1">
            <li>
              <button type="button" onClick={() => { onChange(''); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-muted">
                <UserRound size={15} className="text-muted-foreground" /> Walk-in customer
                {!selected && <Check size={14} className="ml-auto text-primary" />}
              </button>
            </li>
            {rows.map((c) => {
              const b = Number(c.outstanding_balance) || 0;
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => { onChange(String(c.id)); setOpen(false); setQ(''); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-muted">
                    <span className={cn('h-7 w-7 rounded-full inline-flex items-center justify-center text-[10px] font-semibold shrink-0', toneOf(c.name))}>{initials(c.name)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-foreground truncate">{c.name}</span>
                      {c.phone && <span className="block text-[11px] text-muted-foreground tabular-nums">{c.phone}</span>}
                    </span>
                    {b > 0.5 && <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 tabular-nums">{rs(b)}</span>}
                    {String(c.id) === String(value) && <Check size={14} className="text-primary" />}
                  </button>
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">No customer found</li>}
          </ul>
          <button type="button" onClick={() => { setOpen(false); onNew(); }}
            className="w-full flex items-center gap-2 border-t border-border px-3 py-2.5 text-sm font-medium text-primary hover:bg-muted">
            <Plus size={15} /> New customer
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Cart line ────────────────────────────────────────────────────────────── */

function Stepper({ value, onDec, onInc, onSet, decimal = false, label }) {
  const [draft, setDraft] = useState(null);
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-background">
      <button type="button" onClick={onDec} aria-label={`Less ${label}`} className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground"><Minus size={14} /></button>
      <input
        aria-label={label}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={draft ?? String(value)}
        onFocus={(e) => { setDraft(String(value)); e.target.select(); }}
        onChange={(e) => { const raw = e.target.value.replace(decimal ? /[^0-9.]/g : /\D/g, ''); setDraft(raw); if (raw !== '' && !raw.endsWith('.')) onSet(Number(raw)); }}
        onBlur={() => setDraft(null)}
        className="w-11 h-8 bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
      />
      <button type="button" onClick={onInc} aria-label={`More ${label}`} className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:text-foreground"><Plus size={14} /></button>
    </div>
  );
}

function PriceInput({ value, onChange, suffix }) {
  const [draft, setDraft] = useState(null);
  const shown = Math.round(value * 100) / 100;
  return (
    <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <span>@</span>
      <input
        inputMode="decimal"
        value={draft ?? String(shown)}
        onFocus={(e) => { setDraft(String(shown)); e.target.select(); }}
        onChange={(e) => { const raw = e.target.value.replace(/[^0-9.]/g, ''); setDraft(raw); if (raw !== '' && !raw.endsWith('.')) onChange(Number(raw)); }}
        onBlur={() => setDraft(null)}
        className="w-20 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs font-medium text-foreground tabular-nums hover:border-border focus:border-primary focus:bg-background outline-none"
        aria-label="Price"
      />
      <span>{suffix}</span>
    </label>
  );
}

function CartLine({ line, onChange, onRemove }) {
  const set = (patch) => onChange(line.key, patch);
  const remaining = line.isCustom ? null : line.stock - line.qty;
  const short = remaining != null && remaining < 0;
  const total = line.unitPrice * line.qty;

  let qtyControl = null;
  let priceSuffix = `/ ${line.unit}`;
  let detail = null;
  if (line.mode === 'wholesale') {
    const cq = line.cartonQty;
    const setParts = (cartons, boxes) => {
      let c = Math.max(0, cartons); let b = Math.max(0, boxes);
      if (b >= cq) { c += Math.floor(b / cq); b %= cq; }
      if (c === 0 && b === 0) return onRemove(line.key);
      set({ cartons: c, boxes: b, qty: c * cq + b });
    };
    priceSuffix = `/ ${line.boxName}`;
    qtyControl = (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-muted-foreground w-10">Carton</span>
        <Stepper label="cartons" value={line.cartons} onDec={() => setParts(line.cartons - 1, line.boxes)} onInc={() => setParts(line.cartons + 1, line.boxes)} onSet={(n) => setParts(n, line.boxes)} />
        <span className="text-[11px] font-medium text-muted-foreground w-10 text-right capitalize">{line.boxName}</span>
        <Stepper label={line.boxName} value={line.boxes}
          onDec={() => (line.boxes > 0 ? setParts(line.cartons, line.boxes - 1) : line.cartons > 0 && setParts(line.cartons - 1, cq - 1))}
          onInc={() => setParts(line.cartons, line.boxes + 1)} onSet={(n) => setParts(line.cartons, n)} />
      </div>
    );
    detail = `${line.qty} ${plural(line.boxName, line.qty)} · ${cq} per carton${line.pcsPerBox ? ` · ${line.pcsPerBox} ${line.pieceName}/${line.boxName}` : ''}`;
  } else if (line.mode === 'gram' || line.mode === 'kg') {
    const kg = line.mode === 'gram' ? line.qty / 1000 : line.qty;
    const setKg = (v) => { const n = Math.max(0, Math.round(v * 1000) / 1000); if (n <= 0) return; set({ qty: line.mode === 'gram' ? Math.round(n * 1000) : n }); };
    priceSuffix = line.mode === 'gram' ? '/ g' : '/ kg';
    qtyControl = (
      <div className="flex items-center gap-2">
        <Scale size={13} className="text-muted-foreground" />
        <Stepper label="kilograms" decimal value={Math.round(kg * 1000) / 1000} onDec={() => setKg(kg - 0.25)} onInc={() => setKg(kg + 0.25)} onSet={setKg} />
        <span className="text-xs text-muted-foreground">kg</span>
        <span className="text-[11px] text-muted-foreground">({rs(line.mode === 'gram' ? line.unitPrice * 1000 : line.unitPrice)}/kg)</span>
      </div>
    );
  } else {
    qtyControl = (
      <Stepper label="quantity" value={line.qty}
        onDec={() => (line.qty > 1 ? set({ qty: line.qty - 1 }) : onRemove(line.key))}
        onInc={() => set({ qty: line.qty + 1 })} onSet={(n) => (n > 0 ? set({ qty: n }) : null)} />
    );
  }

  return (
    <li className={cn('group rounded-2xl border p-3 transition-all', line.isCustom ? 'border-violet-500/25 bg-violet-500/[0.04]' : 'border-border/60 bg-background hover:border-foreground/20')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground truncate">
            {line.name}
            {line.isCustom && <span className="ml-1.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400">custom</span>}
          </p>
          <div className="flex flex-wrap items-center gap-x-2">
            <PriceInput value={line.mode === 'gram' ? line.unitPrice * 1000 : line.unitPrice}
              onChange={(v) => set({ unitPrice: line.mode === 'gram' ? v / 1000 : v })}
              suffix={line.mode === 'gram' ? '/ kg' : priceSuffix} />
            {detail && <span className="text-[11px] text-muted-foreground">{detail}</span>}
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold tabular-nums text-foreground">{rs2(total)}</p>
          <button type="button" onClick={() => onRemove(line.key)} aria-label={`Remove ${line.name}`}
            className="mt-0.5 text-muted-foreground/60 hover:text-rose-600 transition-colors opacity-70 group-hover:opacity-100">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {qtyControl}
        {short && (
          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
            Only {line.mode === 'gram' ? `${(line.stock / 1000).toLocaleString('en-PK')} kg` : `${Math.max(0, line.stock)} ${line.mode === 'wholesale' ? plural(line.boxName, Math.max(0, line.stock)) : line.unit}`} in stock
          </span>
        )}
      </div>
    </li>
  );
}

/* ══════════════════════════════════════════════════════════════════════════ */

export default function POSPage() {
  const { user } = useAuth();
  const { list, pushBatch, pushEntity, nextId } = useDataStore();
  const { showToast } = useToast();
  const lowAt = useLowStockThreshold();
  const { wholesale: wholesaleOn } = useStoreFeatures();
  const searchRef = useRef(null);

  const products = list('product');
  const customers = list('customer');
  const accounts = list('account');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [shown, setShown] = useState(PAGE);
  // Products show as a list by default; Settings → Sales screen switches to desktop-style cards.
  const view = usePosView();
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('');
  const [discountType, setDiscountType] = useState('fixed');
  const [customerId, setCustomerId] = useState('');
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = category === 'all' ? products : products.filter((p) => (p.category || '') === category);
    if (q) {
      rows = rows.filter((p) => p.name?.toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)
        || String(p.barcode2 || '').toLowerCase().includes(q) || String(p.category || '').toLowerCase().includes(q));
      // Exact and prefix matches first
      rows = [...rows].sort((a, b) => {
        const sa = a.name?.toLowerCase().startsWith(q) ? 0 : 1; const sb = b.name?.toLowerCase().startsWith(q) ? 0 : 1;
        return sa - sb || String(a.name).localeCompare(String(b.name));
      });
    }
    return rows;
  }, [products, category, search]);
  useEffect(() => setShown(PAGE), [search, category]);

  const inCart = useMemo(() => new Map(cart.map((l) => [l.key, l])), [cart]);

  const addProduct = useCallback((p) => {
    setCart((prev) => {
      const ex = prev.find((l) => l.key === String(p.id));
      if (!ex) return [...prev, makeLine(p, wholesaleOn)];
      return prev.map((l) => {
        if (l !== ex) return l;
        if (l.mode === 'wholesale') return { ...l, cartons: l.cartons + 1, qty: (l.cartons + 1) * l.cartonQty + l.boxes };
        if (l.mode === 'gram') return { ...l, qty: l.qty + 250 };
        if (l.mode === 'kg') return { ...l, qty: Math.round((l.qty + 0.25) * 1000) / 1000 };
        return { ...l, qty: l.qty + 1 };
      });
    });
    if ((Number(p.stock) || 0) <= 0) showToast(`${p.name} is out of stock — stock will go negative`, 'warning');
  }, [wholesaleOn, showToast]);

  const changeLine = useCallback((key, patch) => setCart((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l))), []);
  const removeLine = useCallback((key) => setCart((prev) => prev.filter((l) => l.key !== key)), []);
  const addCustom = ({ name, unitPrice, qty }) => setCart((prev) => [...prev, {
    key: `custom-${Date.now()}`, isCustom: true, name, mode: 'unit', unit: 'pcs', unitPrice: Number(unitPrice) || 0, unitCost: 0, qty: Number(qty) || 1, stock: Infinity,
  }]);

  const onSearchKey = (e) => {
    if (e.key === 'Escape') { setSearch(''); return; }
    if (e.key !== 'Enter') return;
    const v = search.trim().toLowerCase();
    if (!v) return;
    const byCode = products.find((p) => String(p.barcode || '').toLowerCase() === v || String(p.barcode2 || '').toLowerCase() === v);
    const pick = byCode || (filtered.length === 1 ? filtered[0] : null);
    if (pick) { addProduct(pick); setSearch(''); }
    else showToast(filtered.length ? 'Several products match — tap the one you want' : 'No product with that barcode or name', 'error');
  };

  // Money
  const subtotal = useMemo(() => cart.reduce((s, l) => s + l.unitPrice * l.qty, 0), [cart]);
  const discountAmount = useMemo(() => {
    const raw = Math.max(0, Number(discount) || 0);
    return discountType === 'percent' ? Math.min(subtotal, (subtotal * Math.min(raw, 100)) / 100) : Math.min(raw, subtotal);
  }, [discount, discountType, subtotal]);
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const itemCount = cart.length;

  const resetSale = () => { setCart([]); setDiscount(''); setDiscountType('fixed'); setCustomerId(''); };

  // Keyboard: "/" focuses search, Ctrl+Enter opens checkout
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && cart.length) { e.preventDefault(); setCheckoutOpen(true); }
      if (e.key === 'F12' && cart.length) { e.preventDefault(); setCheckoutOpen(true); } // same key as the desktop
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cart.length]);

  const handleConfirmCheckout = async ({ paymentMethod, customerId: cid, amountPaid, dueDate, accountId }) => {
    const nowDate = new Date();
    const now = localStamp(nowDate);
    const saleId = nextId();
    // One numbering for desktop and web: the next bill number after the highest one we know.
    const billNo = nextInvoiceNumber(list('sale'));
    registerInvoiceNumber(saleId, billNo);
    const paid = Math.min(Math.max(0, amountPaid), total);
    const due = Math.max(0, Math.round((total - paid) * 100) / 100);

    const items = cart.map((l) => ({
      id: nextId(),
      sale_id: saleId,
      product_id: l.isCustom ? null : l.productId,
      product_name: l.name,
      quantity: l.qty,
      price: l.unitPrice,
      purchase_price: l.unitCost,
      is_custom: l.isCustom ? 1 : 0,
      date_created: now,
      created_at: now,
      // Desktop column names, so a reprint on the counter PC shows the carton breakdown
      carton_qty: l.cartonQty || 0,
      cartons: l.cartons || 0,
      boxes: l.boxes || 0,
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
    for (const l of cart) {
      if (l.isCustom) continue;
      const p = products.find((x) => String(x.id) === String(l.productId));
      if (!p) continue;
      const stock = Math.round(((Number(p.stock) || 0) - l.qty) * 1000) / 1000;
      events.push({ entityType: 'product', operation: 'update', payload: { ...p, stock, updated_at: now } });
    }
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
      items: items.map((p, i) => {
        const l = cart[i];
        return {
          product: p.product_id,
          name: p.product_name,
          qty: l.mode === 'gram' ? `${(l.qty / 1000).toLocaleString('en-PK')} kg` : p.quantity,
          price: l.mode === 'gram' ? l.unitPrice * 1000 : p.price,
          lineTotal: p.price * p.quantity,
          cartonQty: p.carton_qty || 0, pieceName: p.box_name || 'box', ws_cartons: p.cartons || 0, ws_boxes: p.boxes || 0,
        };
      }),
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

  /* ── Order panel (shared by desktop column and mobile sheet) ───────────── */
  const lineCount = cart.length;
  const takePayment = () => { if (cart.length) setCheckoutOpen(true); };
  const orderPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-4">
        <div>
          <p className="text-[15px] font-semibold tracking-tight">Current sale</p>
          <p className="text-[12px] text-muted-foreground">{lineCount ? `${lineCount} line${lineCount !== 1 ? 's' : ''} · ${itemCount} item${itemCount !== 1 ? 's' : ''}` : 'Nothing added yet'}</p>
        </div>
        {lineCount > 0 && (
          <button type="button" onClick={resetSale} className="h-8 rounded-full px-3 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600">Clear</button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {cart.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-muted"><ShoppingCart size={22} className="text-muted-foreground" /></div>
            <p className="text-[14px] font-medium">Start the sale</p>
            <p className="mt-1 max-w-[220px] text-[12.5px] text-muted-foreground">Tap a product or scan its barcode. <kbd className="rounded bg-muted px-1 font-mono text-[10.5px]">F12</kbd> takes payment.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {cart.map((l) => <CartLine key={l.key} line={l} onChange={changeLine} onRemove={removeLine} />)}
          </ul>
        )}
      </div>

      <div className="shrink-0 space-y-3 border-t border-border/60 px-4 pb-4 pt-3">
        {cart.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground"><Tag size={13} /> Discount</span>
            <div className="ml-auto inline-flex rounded-full bg-muted/70 p-0.5">
              {[['percent', '%'], ['fixed', 'Rs']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => setDiscountType(k)}
                  className={cn('h-7 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors', discountType === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground')}>{label}</button>
              ))}
            </div>
            <input inputMode="decimal" value={discount} placeholder="0" aria-label="Discount"
              onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))}
              className="h-8 w-[90px] rounded-full border border-border bg-background px-3 text-right text-[13px] tabular-nums outline-none focus:border-foreground/30" />
          </div>
        )}

        <div className="grid grid-cols-4 gap-1 rounded-full bg-muted/70 p-1" role="radiogroup" aria-label="Payment method">
          {[['cash', 'Cash'], ['online', 'Online'], ['check', 'Cheque']].map(([m, l]) => (
            <button key={m} type="button" role="radio" aria-checked={payMethod === m} onClick={() => setPayMethod(m)}
              className={cn('h-8 rounded-full text-[12px] font-semibold transition-all', payMethod === m ? 'bg-background text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.12)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
          ))}
          <button type="button" role="radio" aria-checked={payMethod === 'udhaar'} onClick={() => setPayMethod('udhaar')}
            className={cn('h-8 rounded-full text-[12px] font-semibold transition-all', payMethod === 'udhaar' ? 'bg-rose-600 text-white shadow-[0_1px_3px_rgba(0,0,0,0.15)]' : 'text-rose-600 hover:bg-rose-500/10 dark:text-rose-400')}>Udhaar</button>
        </div>

        <div className="space-y-1 px-1">
          <div className="flex justify-between text-[13px] text-muted-foreground"><span>Subtotal</span><span className="tabular-nums">Rs {Math.round(subtotal).toLocaleString('en-PK')}</span></div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-[13px] text-rose-600 dark:text-rose-400">
              <span>Discount {discountType === 'percent' && `(${Math.min(100, Number(discount) || 0)}%)`}</span>
              <span className="font-medium tabular-nums">−Rs {Math.round(discountAmount).toLocaleString('en-PK')}</span>
            </div>
          )}
          <div className="flex items-end justify-between pt-1.5">
            <span className="pb-1 text-[13px] font-medium text-foreground/80">Total</span>
            <span className="text-[32px] font-semibold leading-none tracking-[-0.03em] tabular-nums"><span className="mr-1 text-[0.45em] font-normal text-muted-foreground">Rs</span>{Math.round(total).toLocaleString('en-PK')}</span>
          </div>
        </div>

        <button type="button" onClick={takePayment} disabled={cart.length === 0}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[14.5px] font-semibold text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-35">
          {cart.length === 0 ? 'Add items to take payment' : <>Take payment<kbd className="ml-1 rounded-md bg-background/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium">F12</kbd></>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col pb-24 lg:h-[calc(100dvh-8.5rem)] lg:pb-0">
      {/* Header — same as the desktop sale screen */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 pb-5">
        <div>
          <p className="text-[12.5px] text-muted-foreground">{new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em]">New sale</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => window.open('/sales', '_blank', 'noopener')} title="Open another sale window (serve two customers at once)"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition-colors hover:text-foreground"><ExternalLink size={15} /></button>
          <label title={scanner ? 'Barcode mode on — Enter adds the scanned product' : 'Turn on to add products straight from the scanner'}
            className={cn('inline-flex h-10 cursor-pointer select-none items-center gap-2.5 rounded-full border px-4 text-[13px] font-medium transition-all',
              scanner ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'border-border/70 bg-card text-muted-foreground hover:text-foreground')}>
            <ScanLine size={15} /> Scanner
            <button type="button" role="switch" aria-checked={scanner}
              onClick={() => { const v = !scanner; setScanner(v); try { localStorage.setItem('osatech_barcode_mode', String(v)); } catch { /* ignore */ } if (v) setTimeout(() => searchRef.current?.focus(), 50); }}
              className={cn('relative inline-flex h-5 w-9 items-center rounded-full transition-colors', scanner ? 'bg-emerald-500' : 'bg-muted-foreground/30')}>
              <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', scanner ? 'translate-x-[18px]' : 'translate-x-0.5')} />
            </button>
          </label>
          <button type="button" onClick={() => setCustomOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-dashed border-border bg-card px-4 text-[13px] font-medium text-foreground/80 transition-colors hover:border-foreground/40 hover:text-foreground">
            <Sparkles size={15} /> Custom item
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Left: product catalog */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[26px] border border-border/60 bg-card">
          <div className="shrink-0 px-4 pb-3 pt-4">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} />
              {search && <button type="button" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Clear search" className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X size={14} /></button>}
              <input ref={searchRef} autoFocus value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onSearchKey}
                placeholder={scanner ? 'Scan barcode — Enter auto-adds to cart…' : 'Search by name, category or barcode…'} aria-label="Search products"
                className={cn('h-12 w-full rounded-full border border-transparent bg-muted/50 pl-11 pr-11 text-[14px] outline-none focus:border-border focus:bg-background',
                  scanner && 'border-emerald-500/50 bg-emerald-500/[0.04] ring-1 ring-emerald-500/20')} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/50 px-4 pb-3 [scrollbar-width:none]">
            {['all', ...categories].map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)}
                className={cn('h-8 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition-all',
                  category === c ? 'bg-foreground text-background shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground')}>
                {c === 'all' ? 'All' : c}
              </button>
            ))}
          </div>
          <div className="hidden shrink-0 grid-cols-[1fr_80px_68px_96px_68px] border-b border-border/40 px-5 py-2 text-[11.5px] font-medium text-muted-foreground sm:grid">
            <span>Product</span><span className="text-center">Category</span><span className="text-center">In stock</span><span className="text-right">Price</span><span />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-16 text-muted-foreground">
                <Package size={40} className="mb-3 opacity-10" />
                <p className="text-sm font-medium">No products found</p>
                <p className="mt-1 text-xs opacity-60">Try adjusting your search or category</p>
              </div>
            ) : (
              <>
                {filtered.slice(0, shown).map((p) => {
                  const line = inCart.get(String(p.id));
                  const mode = lineMode(p, wholesaleOn);
                  const st = Number(p.stock) || 0;
                  const cq = Math.max(1, Number(p.carton_qty) || 1);
                  const isWs = mode === 'wholesale';
                  const ctns = isWs ? Math.trunc(st / cq) : st; const bx = isWs ? Math.abs(st) % cq : 0;
                  const neg = st < 0; const zero = st === 0;
                  const low = !zero && !neg && (isWs ? ctns < 3 : st < 10);
                  const label = zero ? 'OUT' : isWs ? (bx === 0 ? `${neg ? '-' : ''}${Math.abs(ctns)}` : Math.abs(ctns) === 0 ? `${neg ? '-' : ''}${bx}b` : `${neg ? '-' : ''}${Math.abs(ctns)}c${bx}b`)
                    : mode === 'gram' ? (st / 1000).toLocaleString('en-PK', { maximumFractionDigits: 1 }) : String(st % 1 === 0 ? st : st.toFixed(1));
                  const unit = isWs ? (ctns !== 0 || zero ? 'ctn' : 'box') : mode === 'gram' ? 'kg' : mode === 'kg' ? 'kg' : '';
                  const col = colorForProduct(p);
                  const qtyText = line ? (line.mode === 'wholesale' ? `${line.cartons}c${line.boxes ? `${line.boxes}b` : ''}` : line.mode === 'gram' ? `${(line.qty / 1000).toLocaleString('en-PK')}kg` : line.qty) : null;
                  return (
                    <div key={p.id} onClick={() => addProduct(p)}
                      className={cn('group/row grid cursor-pointer grid-cols-[1fr_auto] items-center border-b border-border/30 px-5 py-2.5 transition-colors duration-100 hover:bg-muted/50 sm:grid-cols-[1fr_80px_68px_96px_68px]', line && 'bg-emerald-500/[0.05]')}>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-white" style={{ background: `linear-gradient(135deg, ${col.from}, ${col.to})` }}>{String(p.name || '?')[0]?.toUpperCase()}</div>
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-semibold leading-tight text-foreground">
                            {p.name}
                            {qtyText != null && <span className="ml-1.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">×{qtyText}</span>}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden">
                            {Number(p.purchase_price) > 0 && <span className="shrink-0 text-[10px] font-semibold text-muted-foreground/30 transition-colors group-hover/row:text-muted-foreground/70">Cost: Rs {Math.round(Number(p.purchase_price)).toLocaleString('en-PK')}</span>}
                            {p.barcode && <span className="shrink-0 rounded bg-muted/60 px-1 font-mono text-[10px] text-muted-foreground">{p.barcode}</span>}
                            {p.unit && <span className="shrink-0 text-[10px] font-bold text-foreground/60">{p.unit}</span>}
                            {isWs && <span className="shrink-0 rounded-full border border-sky-500/20 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400">📦 {p.carton_qty}{Number(p.box_qty) > 0 ? `×${p.box_qty}` : ''}{p.piece_name ? ` ${p.piece_name}` : ' pc'}/ctn</span>}
                          </div>
                        </div>
                      </div>
                      <div className="hidden justify-center sm:flex"><span className="max-w-[70px] truncate rounded-md bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{p.category || '—'}</span></div>
                      <div className="hidden justify-center sm:flex">
                        <div className={cn('flex h-6 min-w-[40px] items-center justify-center gap-0.5 rounded-full px-2.5 text-[11.5px] font-semibold tabular-nums',
                          neg ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' : zero ? 'bg-muted text-muted-foreground' : low ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-muted/70 text-foreground/75')}>
                          {label}{unit && <span className="ml-0.5 text-[7px] font-semibold opacity-80">{unit}</span>}
                        </div>
                      </div>
                      <div className="hidden text-right sm:block">
                        <span className="text-[14px] font-semibold tabular-nums text-foreground"><span className="mr-0.5 text-[10.5px] font-normal text-muted-foreground">Rs</span>{Math.round(Number(p.price) || 0).toLocaleString('en-PK')}</span>
                        {(mode === 'gram' || mode === 'kg') && <p className="mt-0.5 text-[10px] font-semibold leading-none text-orange-500">per kg</p>}
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-right text-[13px] font-semibold tabular-nums sm:hidden">Rs {Math.round(Number(p.price) || 0).toLocaleString('en-PK')}</span>
                        <button type="button" onClick={(e) => { e.stopPropagation(); addProduct(p); }} aria-label={`Add ${p.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-background text-foreground transition-all group-hover/row:border-foreground group-hover/row:bg-foreground group-hover/row:text-background"><Plus size={14} /></button>
                      </div>
                    </div>
                  );
                })}
                {filtered.length > shown && (
                  <div className="flex items-center justify-center border-t border-border/20 py-3">
                    <button type="button" onClick={() => setShown((n) => n + PAGE)} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-semibold hover:bg-muted"><RefreshCw size={12} /> Load more</button>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="shrink-0 border-t border-border/40 px-5 py-2.5 text-[12px] text-muted-foreground">
            Showing <strong className="text-foreground">{Math.min(shown, filtered.length)}</strong>{filtered.length > shown && <span className="text-muted-foreground/60"> — more available</span>}
          </div>
        </section>

        {/* Right: cart */}
        <aside className="hidden w-[300px] min-w-[270px] max-w-[390px] shrink-0 flex-col overflow-hidden rounded-[26px] border border-border/60 bg-card lg:flex xl:w-[380px]">{orderPanel}</aside>
      </div>

      {/* ── Order (phones & tablets) ─────────────────────────────────────── */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => setMobileCart(true)}
          className="w-full h-12 rounded-xl bg-primary text-primary-foreground font-semibold inline-flex items-center gap-3 px-4">
          <ShoppingCart size={18} />
          <span className="flex-1 text-left">{itemCount ? `${itemCount} item${itemCount === 1 ? '' : 's'}` : 'Cart is empty'}</span>
          <span className="tabular-nums">{rs2(total)}</span>
        </button>
      </div>
      {mobileCart && (
        <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Current sale">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileCart(false)} />
          <div className="absolute inset-x-0 bottom-0 top-[8vh] rounded-t-2xl bg-card shadow-2xl flex flex-col">
            <div className="flex justify-center pt-2"><span className="h-1 w-10 rounded-full bg-muted-foreground/30" /></div>
            <button type="button" onClick={() => setMobileCart(false)} aria-label="Close" className="absolute right-3 top-3 h-8 w-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:bg-muted"><X size={17} /></button>
            <div className="flex-1 min-h-0">{orderPanel}</div>
          </div>
        </div>
      )}

      <CustomItemModal open={customOpen} onClose={() => setCustomOpen(false)} onAdd={addCustom} />
      <CustomerFormModal open={customerModalOpen} onClose={() => setCustomerModalOpen(false)} onSubmit={handleAddCustomer} />
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onConfirm={handleConfirmCheckout}
        total={total}
        itemCount={itemCount}
        customers={customers}
        accounts={accounts}
        initialCustomerId={customerId}
        initialMethod={payMethod}
        onAddCustomer={() => setCustomerModalOpen(true)}
      />
      <ReceiptModal open={Boolean(receiptSale)} onClose={() => setReceiptSale(null)} sale={receiptSale} businessName={user?.store_name} currency="PKR" />
    </div>
  );
}
