import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import cloudApi from '../../api/cloudClient';
import { setLowStockThreshold, getLowStockThreshold } from '../../utils/constants';
import { getReceiptSettings, saveReceiptSettings, printHtml, printInvoice } from '../../utils/receipt';
import { buildSampleBillHtml } from '../../utils/desktopReceipt';
import {
  Printer, FileText, Database, Download, Upload, FileSpreadsheet, FileJson, Eye, EyeOff, Building2, ShieldCheck,
  Puzzle, MessageSquare, Receipt, Store, Lock, Search, RotateCcw, RefreshCw, ShoppingCart, List as ListIcon,
  LayoutGrid, Check, X, ChevronRight, Save, Loader2, Users, Cloud, KeyRound, User, Phone, Mail, MapPin, Image as ImageIcon,
  Upload as UploadIcon, CheckCircle2, Ruler, Boxes, CalendarCheck, Croissant, Cpu, Headphones, Landmark, Languages, Laptop,
  Nut, PaintBucket, Pill, Shirt, ShoppingBasket, Smartphone, Truck, UtensilsCrossed, UserRound, ArrowRight,
} from 'lucide-react';
import { usePosView, setPosView } from '../../hooks/usePosView';
import { useDataStore, clearDataCache } from '../../store/dataStore';
import { useModuleSettings } from '../../hooks/useModuleSettings';
import { fetchStaff, getCurrentStaff, setCurrentStaff, onStaffChange } from '../../lib/staff';
import { cn } from '@/lib/utils';
import { useSaleRows, num } from '../../components/sales/saleActions';

// Same page as the desktop app's Settings (src/renderer/pages/Settings.tsx): grouped sidebar with coloured
// icon tiles, a header with "Save changes", and the same cards. Bill settings are shop-wide — saving here
// updates the shop's synced settings, so the counter PCs print the same bill.

const WA_TEMPLATE_KEY = 'pos_wa_template';
const POS_PIN_KEY = 'pos_pin';
const FBR_KEY = 'pos_fbr_settings';
const TAB_KEY = 'web_settings_tab';
const DEFAULT_WA_TEMPLATE =
  '*Sale Update — {store}*\n\nHello *{customer}*,\nOrder: #{sale_id}\nTotal: PKR {total}\n*Balance Due: PKR {balance}*\n\nThank you for your business!';
const readLocal = (k, fb) => { try { return localStorage.getItem(k) ?? fb; } catch { return fb; } };
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };

const TABS = [
  { id: 'general',       label: 'General',             icon: Building2,     color: '#2563eb', saves: true, desc: 'Store name, logo and contact details',                keywords: 'business store name logo branding phone mobile address owner email' },
  { id: 'receipt',       label: 'Printing & receipts', icon: Printer,       color: '#0891b2', saves: true, desc: 'How your bill looks, with a live preview',            keywords: 'printer thermal a4 invoice receipt footer notes paper size test print style ceo' },
  { id: 'users',         label: 'Staff & users',       icon: Users,         color: '#7c3aed',              desc: 'Who can sign in and who is working now',              keywords: 'staff cashier user users role permission login account employee switch' },
  { id: 'security',      label: 'Security',            icon: ShieldCheck,   color: '#e11d48', saves: true, desc: 'Sales screen PIN and the low-stock alert level',     keywords: 'pin password lock screen low stock threshold alert' },
  { id: 'modules',       label: 'Modules',             icon: Puzzle,        color: '#c026d3',              desc: 'Switch on the features your kind of shop needs',      keywords: 'module bakery pharmacy wholesale dry fruits paint mobile laptop accessories electronics clothing grocery restaurant accounting dms distribution warranty urdu attendance' },
  { id: 'sales',         label: 'Sales screen',        icon: ShoppingCart,  color: '#ea580c',              desc: 'How products are shown when selling',                 keywords: 'pos sales screen list cards grid product display' },
  { id: 'notifications', label: 'WhatsApp message',    icon: MessageSquare, color: '#16a34a', saves: true, desc: 'The message sent with the WhatsApp button',          keywords: 'whatsapp message template notification sms' },
  { id: 'fbr',           label: 'FBR invoicing',       icon: Receipt,       color: '#15803d', saves: true, desc: 'Send each sale to FBR digital invoicing',            keywords: 'fbr tax digital invoicing ntn strn sandbox production token' },
  { id: 'cloud',         label: 'Cloud & sync',        icon: Cloud,         color: '#0284c7',              desc: 'Your online data and a fresh download',               keywords: 'cloud sync refresh cache reload download history' },
  { id: 'backup',        label: 'Backup & import',     icon: Database,      color: '#059669',              desc: 'Export and import your data',                         keywords: 'backup export import excel json restore file' },
  { id: 'reprint',       label: 'Reprint a bill',      icon: RotateCcw,     color: '#d97706',              desc: 'Find any past sale and print it again',               keywords: 'reprint print old bill invoice receipt' },
  { id: 'license',       label: 'License',             icon: KeyRound,      color: '#0d9488',              desc: 'Your plan, expiry date and account',                  keywords: 'license key plan expiry subscription account instance' },
];
const NAV_GROUPS = [
  { label: 'Your shop', tabs: ['general', 'receipt', 'users', 'security'] },
  { label: 'Features',  tabs: ['modules', 'sales', 'notifications', 'fbr'] },
  { label: 'Your data', tabs: ['cloud', 'backup', 'reprint'] },
  { label: 'System',    tabs: ['license'] },
];

// Same groups and wording as the desktop's Settings → Modules (components/settings/ModulesPanel.tsx).
const MODULE_GROUPS = [
  {
    title: 'What you sell', sub: 'Turns on the matching product type in Add Product, with its own fields.',
    items: [
      { key: 'grocery_module_enabled', name: 'Grocery & general store', icon: ShoppingBasket, what: 'Sub-category, brand, weight and shelf life.', adds: ['Grocery product type'] },
      { key: 'clothing_module_enabled', name: 'Clothing', icon: Shirt, what: 'Type, gender, size, fabric and colour.', adds: ['Clothing product type'] },
      { key: 'electronics_module_enabled', name: 'Electronics', icon: Cpu, what: 'AC, TV, fridge, fan — brand, model and warranty.', adds: ['Electronics product type', 'Electronics filter on the sale screen'] },
      { key: 'accessories_module_enabled', name: 'Accessories', icon: Headphones, what: 'Type, compatibility and warranty.', adds: ['Accessories product type'] },
      { key: 'mobile_module_enabled', name: 'Mobile shop', icon: Smartphone, what: 'Brand, storage, RAM, IMEI, PTA status and condition — plus repairs and trade-ins.', adds: ['IMEI search when selling', 'Repairs & Jobs', 'Trade-ins'] },
      { key: 'laptop_module_enabled', name: 'Laptops', icon: Laptop, what: 'Processor, RAM, storage, GPU and display.', adds: ['Laptop product type'] },
      { key: 'paint_module_enabled', name: 'Paint & tinting', icon: PaintBucket, what: 'Colour name, colour code and tinting charge on each sale.', adds: ['Tinting on the sale screen'] },
      { key: 'restaurant_module_enabled', name: 'Restaurant & food', icon: UtensilsCrossed, what: 'Menu category, serving size and spice level.', adds: ['Food product type'] },
      { key: 'bakery_module_enabled', name: 'Bakery & sweets', icon: Croissant, what: 'Production and expiry dates, sale by weight.', adds: ['Expiry & weight fields', 'Bakery dashboard', 'Near-expiry alerts'] },
      { key: 'dry_fruits_module_enabled', name: 'Dry fruits', icon: Nut, what: 'Quality grade, country of origin, sale by weight.', adds: ['Dry fruit fields', 'Dry fruits dashboard'] },
      { key: 'pharmacy_module_enabled', name: 'Pharmacy', icon: Pill, what: 'Medicines in batches with expiry; the nearest expiry sells first.', adds: ['Batch & expiry tracking', 'Generic names & strength', 'Pharmacy dashboard'] },
    ],
  },
  {
    title: 'How you sell', sub: 'Extra ways of selling and delivering.',
    items: [
      { key: 'wholesale_module_enabled', name: 'Wholesale (cartons & boxes)', icon: Boxes, what: 'Sell by carton and box with carton prices.', adds: ['Carton / box quantities', 'Carton price on bills'] },
      { key: 'dms_module_enabled', name: 'Distribution', icon: Truck, what: 'For distributors: orders, route collection and partners.', adds: ['Order Booking', 'Route Recovery', 'Customer Pricing', 'Partnership & Profit'] },
    ],
  },
  {
    title: 'Extras', sub: 'Optional tools for running the shop.',
    items: [
      { key: 'accounting_module_enabled', name: 'Accounts & cash', icon: Landmark, what: 'Choose the cash or bank account on every sale, purchase and expense.', adds: ['Account picker when paying', 'Account balances'] },
      { key: 'attendance_module_enabled', name: 'Staff attendance', icon: CalendarCheck, what: 'Mark daily attendance for employees.', adds: ['Attendance in Employees'] },
      { key: 'urdu_module_enabled', name: 'Urdu product names', icon: Languages, what: 'Give products an Urdu name, shown on bills and lists.', adds: ['Urdu name field', 'Urdu on receipts'] },
      { key: 'product_images_enabled', name: 'Product pictures', icon: ImageIcon, what: 'Add a photo to each product, shown on the sale screen.', adds: ['Photo on products', 'Pictures when selling'] },
      { key: 'warranty_module_enabled', name: 'Warranty claims', icon: ShieldCheck, what: 'Track items customers bring back under warranty.', adds: ['Warranty Claims page'] },
    ],
  },
];

const PAPER = [
  { value: 'thermal', label: 'Thermal roll', sub: '80 mm' },
  { value: 'a5', label: 'A5 page', sub: '148 × 210 mm' },
  { value: 'a4', label: 'A4 page', sub: '210 × 297 mm' },
];

// ── Look (copied from the desktop) ────────────────────────────────────────────
function tint(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; }
function lighten(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * amt));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
function IconTile({ color, icon: Icon, size = 28 }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center text-white"
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.3),
        background: `linear-gradient(150deg, ${lighten(color, 0.22)}, ${color})`,
        boxShadow: `0 ${Math.round(size / 6)}px ${Math.round(size / 2.4)}px -${Math.round(size / 4)}px ${tint(color, 0.75)}, inset 0 1px 0 rgba(255,255,255,.28)`,
      }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.1} />
    </span>
  );
}
function SectionCard({ title, desc, icon: Icon, children }) {
  return (
    <section className="relative overflow-hidden rounded-[24px] border border-border/60 bg-card">
      <header className="flex items-start gap-3 border-b border-border/50 px-6 pb-4 pt-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/70"><Icon size={16} /></span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-snug tracking-tight">{title}</h3>
          {desc && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{desc}</p>}
        </div>
      </header>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}
const inputCls = 'h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm shadow-sm outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
function Label({ children }) { return <label className="text-[12.5px] font-medium text-foreground/75">{children}</label>; }
function Field({ icon: Icon, label, value, onChange, placeholder, type = 'text', required, disabled }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}{required && <span className="ml-0.5 text-destructive">*</span>}</Label>
      <div className="relative">
        {Icon && <Icon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />}
        <input className={cn(inputCls, Icon && 'pl-9')} type={type} value={value ?? ''} placeholder={placeholder} disabled={disabled}
          onChange={(e) => onChange?.(e.target.value)} />
      </div>
    </div>
  );
}
function Toggle({ on, onClick, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} onClick={onClick}
      className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors', on ? 'bg-emerald-500' : 'bg-muted-foreground/25')}>
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </button>
  );
}
function StatusPill({ label, value, tone = 'neutral' }) {
  const dot = { success: 'bg-emerald-500', warning: 'bg-amber-500', danger: 'bg-red-500', neutral: 'bg-muted-foreground/40' }[tone];
  return (
    <div className="rounded-2xl border border-border/50 bg-muted/25 px-3.5 py-3">
      <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-center gap-1.5 text-[15px] font-semibold tabular-nums tracking-tight"><span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />{value}</p>
    </div>
  );
}
const ghostBtn = 'inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-background px-5 text-[13px] font-medium transition-colors hover:bg-muted/60 disabled:opacity-60';

/** A real bill in an iframe. Formal pages are drawn at A4 width and scaled to fit. */
function BillFrame({ html, style, maxHeight, className }) {
  const boxRef = useRef(null);
  const frameRef = useRef(null);
  const [w, setW] = useState(0);
  const [h, setH] = useState(400);
  const pageW = style === 'formal' ? 794 : 300;
  useEffect(() => {
    const el = boxRef.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const scale = w ? Math.min(1, w / pageW) : 1;
  const measure = () => { const d = frameRef.current?.contentDocument; if (d) setH(Math.max(200, d.documentElement.scrollHeight)); };
  const shown = Math.ceil(h * scale);
  return (
    <div ref={boxRef} className={cn('relative overflow-hidden', className)} style={{ height: maxHeight ? Math.min(shown, maxHeight) : shown }}>
      <iframe ref={frameRef} title="Bill preview" scrolling="no" onLoad={measure}
        srcDoc={`${html}<style>@media screen{html{background:#fff!important}html,body{overflow:hidden!important}}</style>`}
        className="absolute left-1/2 top-0 origin-top border-0 bg-white"
        style={{ width: pageW, height: h, transform: `translateX(-50%) scale(${scale})`, pointerEvents: 'none' }} />
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const { user, refreshStatus } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const posView = usePosView();
  const { collections, list, pushEntity, pushBatch, bootstrap, historyLoaded, ensureFullHistory } = useDataStore();
  const { modules, set: setModule } = useModuleSettings();
  const shop = (() => { try { return list('settings')?.[0] || null; } catch { return null; } })();

  const [activeTab, setActiveTab] = useState(() => { const v = readLocal(TAB_KEY, 'general'); return TABS.some((t) => t.id === v) ? v : 'general'; });
  const [navQuery, setNavQuery] = useState('');
  const [saving, setSaving] = useState(false);

  // Shop-wide bill & store settings — the same fields the desktop keeps in its settings table.
  const initial = () => {
    const local = { ...getReceiptSettings(), ...readJson('osatech_receipt_settings') };
    const s = shop || {};
    const pick = (k, fb = '') => (s[k] != null && String(s[k]).trim() !== '' ? s[k] : (local[k] ?? fb));
    return {
      store_name: pick('store_name', user?.store_name || ''), store_phone: pick('store_phone'), store_address: pick('store_address', user?.store_address || ''),
      owner_full_name: pick('owner_full_name', user?.owner_name || ''), owner_email: pick('owner_email'), store_logo: pick('store_logo'),
      receipt_footer: pick('receipt_footer', 'Thank you for visiting!'), invoice_notes: pick('invoice_notes'),
      ceo_name: pick('ceo_name'), show_ceo_on_bill: Number(s.show_ceo_on_bill ?? local.show_ceo_on_bill ?? 0) === 1 || s.show_ceo_on_bill === true,
      invoice_style: pick('invoice_style', 'thermal') === 'formal' ? 'formal' : 'thermal', receipt_size: pick('receipt_size', 'thermal'),
      low_stock_threshold: Number(s.low_stock_threshold ?? getLowStockThreshold()) || 0,
    };
  };
  const [draft, setDraft] = useState(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial()));
  const shopKey = shop ? JSON.stringify(shop) : '';
  const lastShopKey = useRef(shopKey);
  useEffect(() => {
    // Settings changed on a counter PC while this page is open: take them in unless we're mid-edit.
    if (shopKey === lastShopKey.current) return;
    lastShopKey.current = shopKey;
    if (JSON.stringify(draft) === baseline) { const next = initial(); setDraft(next); setBaseline(JSON.stringify(next)); }
  }, [shopKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (k, v) => setDraft((d) => ({ ...d, [k]: v }));

  // Device-only settings (as on the desktop: the PIN belongs to this computer).
  const [posPin, setPosPin] = useState(() => readLocal(POS_PIN_KEY, ''));
  const [showPin, setShowPin] = useState(false);
  const [waTemplate, setWaTemplate] = useState(() => readLocal(WA_TEMPLATE_KEY, DEFAULT_WA_TEMPLATE));
  const fbrInitial = () => ({
    fbr_enabled: false, fbr_environment: 'sandbox', fbr_token: '', fbr_seller_ntncnic: '', fbr_seller_strn: '',
    fbr_seller_business: '', fbr_seller_province: '', fbr_seller_address: '', ...readJson(FBR_KEY),
  });
  const [fbr, setFbr] = useState(fbrInitial);
  const updateFbr = (k, v) => setFbr((f) => ({ ...f, [k]: v }));
  const localSnap = (pin, wa, f) => JSON.stringify({ pin, wa, f });
  const [localBase, setLocalBase] = useState(() => localSnap(readLocal(POS_PIN_KEY, ''), readLocal(WA_TEMPLATE_KEY, DEFAULT_WA_TEMPLATE), fbrInitial()));
  const dirty = JSON.stringify(draft) !== baseline || localSnap(posPin, waTemplate, fbr) !== localBase;

  const logoInputRef = useRef(null);
  const handleLogoChange = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) { showToast('Pick an image under 1 MB', 'error'); return; }
    const reader = new FileReader();
    reader.onload = (ev) => update('store_logo', String(ev.target.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (!String(draft.store_name || '').trim()) { showToast('Enter the store name', 'error'); setActiveTab('general'); return; }
    if (posPin && !/^\d{4,6}$/.test(posPin)) { showToast('The PIN must be 4 to 6 digits', 'error'); return; }
    setSaving(true);
    try {
      // 1) Shop-wide: the shop's synced settings (the counter PCs pick these up).
      const row = shop || { id: 1 };
      const payload = { ...row, id: row.id ?? 1, ...draft, show_ceo_on_bill: draft.show_ceo_on_bill ? 1 : 0, low_stock_threshold: Number(draft.low_stock_threshold) || 0 };
      if (JSON.stringify(draft) !== baseline) await pushEntity('settings', 'update', payload);
      // 2) This browser's copy (used before the shop's settings have loaded).
      saveReceiptSettings({ ...readJson('osatech_receipt_settings'), ...draft });
      setLowStockThreshold(Number(draft.low_stock_threshold) || 0);
      if (posPin) localStorage.setItem(POS_PIN_KEY, posPin); else localStorage.removeItem(POS_PIN_KEY);
      localStorage.setItem(WA_TEMPLATE_KEY, waTemplate);
      localStorage.setItem(FBR_KEY, JSON.stringify(fbr));
      // Store name also shows in the admin panel.
      if (draft.store_name !== user?.store_name) {
        try { await cloudApi.post('/instances/heartbeat', { store_name: draft.store_name }); await refreshStatus(); } catch { /* shown on next sign-in */ }
      }
      setBaseline(JSON.stringify(draft));
      setLocalBase(localSnap(posPin, waTemplate, fbr));
      showToast('Settings saved');
    } catch (err) {
      showToast(err?.message || 'Could not save — check the internet connection', 'error');
    } finally { setSaving(false); }
  };
  const discard = () => {
    const next = initial(); setDraft(next); setBaseline(JSON.stringify(next));
    setPosPin(readLocal(POS_PIN_KEY, '')); setWaTemplate(readLocal(WA_TEMPLATE_KEY, DEFAULT_WA_TEMPLATE));
    setFbr(fbrInitial());
  };

  // Ctrl+S saves, like the desktop.
  const saveRef = useRef(handleSave); saveRef.current = handleSave;
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Staff
  const [staff, setStaff] = useState({ owner: { name: 'Owner' }, users: [] });
  const [current, setCurrent] = useState(getCurrentStaff);
  useEffect(() => onStaffChange(setCurrent), []);
  useEffect(() => { if (activeTab === 'users') fetchStaff({ fresh: true }).then(setStaff); }, [activeTab]);

  // Backup / cloud
  const [importing, setImporting] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const allData = () => { const out = {}; for (const [type, map] of Object.entries(collections)) out[type] = Array.from(map.values()); return out; };
  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const stamp = () => new Date().toISOString().slice(0, 10);
  const exportJson = () => {
    downloadBlob(new Blob([JSON.stringify({ exported_at: new Date().toISOString(), store: draft.store_name, data: allData() }, null, 2)], { type: 'application/json' }), `pos-backup-${stamp()}.json`);
    showToast('JSON backup downloaded');
  };
  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    for (const [type, rows] of Object.entries(allData())) { if (rows.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), type.slice(0, 31)); }
    XLSX.writeFile(wb, `pos-backup-${stamp()}.xlsx`);
    showToast('Excel backup downloaded');
  };
  const IMPORTABLE = ['product', 'customer', 'vendor'];
  const handleImportFile = async (file) => {
    if (!file) return;
    setImporting(true);
    try {
      let tables = {};
      if (file.name.toLowerCase().endsWith('.json')) { const parsed = JSON.parse(await file.text()); tables = parsed.data || parsed; }
      else if (/\.(xlsx|xls)$/i.test(file.name)) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer());
        for (const name of wb.SheetNames) tables[name] = XLSX.utils.sheet_to_json(wb.Sheets[name]);
      } else { showToast('Use a .json or .xlsx file', 'error'); return; }
      const events = [];
      for (const [rawName, rows] of Object.entries(tables)) {
        const type = rawName.endsWith('s') && IMPORTABLE.includes(rawName.slice(0, -1)) ? rawName.slice(0, -1) : rawName;
        if (!IMPORTABLE.includes(type) || !Array.isArray(rows)) continue;
        for (const row of rows) if (row && typeof row === 'object' && row.name) events.push({ entityType: type, operation: 'create', payload: { ...row } });
      }
      if (!events.length) { showToast('No products, customers or vendors found in the file', 'error'); return; }
      for (let i = 0; i < events.length; i += 80) await pushBatch(events.slice(i, i + 80));
      showToast(`Imported ${events.length} records`);
    } catch (err) { showToast(err?.message || 'Import failed', 'error'); }
    finally { setImporting(false); }
  };
  const handleClearCache = async () => {
    setClearingCache(true);
    try { await clearDataCache(); await bootstrap({ force: true }); showToast('Downloaded a fresh copy from the cloud'); }
    catch { showToast('Could not download — check the internet connection', 'error'); }
    finally { setClearingCache(false); }
  };

  // Print studio
  const sampleSettings = useMemo(() => ({ ...draft, show_ceo_on_bill: draft.show_ceo_on_bill ? 1 : 0 }), [draft]);
  const thermalHtml = useMemo(() => (activeTab === 'receipt' ? buildSampleBillHtml(sampleSettings, 'thermal') : ''), [activeTab, sampleSettings]);
  const formalHtml = useMemo(() => (activeTab === 'receipt' ? buildSampleBillHtml(sampleSettings, 'formal') : ''), [activeTab, sampleSettings]);
  const billStyle = draft.invoice_style === 'formal' ? 'formal' : 'thermal';
  const sampleHtml = billStyle === 'formal' ? formalHtml : thermalHtml;
  const checkHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>@page{margin:0;size:80mm auto}body{margin:0;padding:4mm;width:72mm;font-family:Arial,Helvetica,sans-serif;color:#000}</style></head><body>
    <div style="border:2px solid #000;padding:5px;text-align:center;font-weight:900;font-size:14px">PRINTER CHECK</div>
    <div style="display:flex;justify-content:space-between;font-weight:900;font-size:12px;margin:6px 0 2px"><span>|&lt; LEFT</span><span>RIGHT &gt;|</span></div>
    <div style="display:flex;height:10px;border-left:2px solid #000;border-right:2px solid #000">${Array.from({ length: 14 }, (_, i) => `<div style="flex:1;border-right:1px solid #000;height:${i % 2 ? 6 : 10}px"></div>`).join('')}</div>
    <p style="font-size:10px;margin:2px 0 8px;text-align:center">If both edge marks printed, the paper width is right.</p>
    <p style="font-weight:400;font-size:12px;margin:2px 0">Normal text 0123456789</p>
    <p style="font-weight:700;font-size:12px;margin:2px 0">Bold text PKR 1,234,567</p>
    <p style="font-weight:900;font-size:17px;margin:4px 0">TOTAL PKR 99,999</p>
    <p style="font-size:15px;margin:4px 0;text-align:right;font-family:'Noto Nastaliq Urdu','Jameel Noori Nastaleeq',serif" dir="rtl">اردو ٹیسٹ — شکریہ</p>
    <div style="border-top:2px dashed #000;margin-top:6px;padding-top:4px;font-size:10px;text-align:center">${String(draft.store_name || 'Your shop').replace(/[<>&]/g, '')} · ${new Date().toLocaleString('en-PK')}</div></body></html>`;

  // ── Nav ─────────────────────────────────────────────────────────────────────
  const visibleTabs = TABS;
  const meta = TABS.find((t) => t.id === activeTab) || TABS[0];
  const groupOf = (id) => NAV_GROUPS.find((g) => g.tabs.includes(id))?.label || '';
  const q = navQuery.trim().toLowerCase();
  const matches = (t) => !q || `${t.label} ${t.desc} ${t.keywords}`.toLowerCase().includes(q);
  const pickTab = (id) => {
    setActiveTab(id);
    try { localStorage.setItem(TAB_KEY, id); } catch { /* ignore */ }
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const plan = user?.license_plan;
  const planLabel = plan === 'lifetime' ? 'Lifetime license'
    : plan && plan !== 'none' && plan !== 'free' ? `${plan.charAt(0).toUpperCase()}${plan.slice(1)} plan` : 'No license';
  const daysLeft = user?.license_expiry ? Math.ceil((new Date(user.license_expiry).getTime() - Date.now()) / 86400000) : null;
  const licenseWarn = plan !== 'lifetime' && daysLeft != null && daysLeft <= 7;
  const recordCount = useMemo(() => Object.values(collections).reduce((n, m) => n + (m?.size || 0), 0), [collections]);

  return (
    <div className="mx-auto w-full max-w-[1220px] pb-10 pt-2">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">

        {/* ── Sidebar ── */}
        <aside className="shrink-0 rounded-[26px] border border-border/50 bg-muted/35 p-3 dark:bg-muted/20 lg:sticky lg:top-2 lg:max-h-[calc(100vh-5.5rem)] lg:w-[264px] lg:overflow-y-auto [scrollbar-width:thin]">
          <div className="flex items-center gap-3 rounded-[18px] border border-border/50 bg-card p-3 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/60 ring-1 ring-border/50">
              {draft.store_logo ? <img src={draft.store_logo} alt="" className="h-full w-full object-contain p-1" /> : <Store size={20} className="text-muted-foreground/60" />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold tracking-tight">{draft.store_name || 'Your shop'}</p>
              <p className="truncate text-[11.5px] text-muted-foreground">{planLabel} · Web POS</p>
            </div>
          </div>

          <div className="relative mt-3">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
            <input value={navQuery} onChange={(e) => setNavQuery(e.target.value)} placeholder="Search settings"
              onKeyDown={(e) => {
                if (e.key === 'Enter') { const first = visibleTabs.find(matches); if (first) pickTab(first.id); }
                if (e.key === 'Escape') setNavQuery('');
              }}
              className="h-9 w-full rounded-xl border border-border/50 bg-card pl-8 pr-8 text-[13px] outline-none placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-primary/25" />
            {navQuery && (
              <button type="button" onClick={() => setNavQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={12} /></button>
            )}
          </div>

          <nav className="mt-3 space-y-4" aria-label="Settings sections">
            {NAV_GROUPS.map((g) => {
              const items = visibleTabs.filter((t) => g.tabs.includes(t.id) && matches(t));
              if (!items.length) return null;
              return (
                <div key={g.label}>
                  <p className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">{g.label}</p>
                  <div className="grid grid-cols-2 gap-0.5 sm:grid-cols-3 lg:grid-cols-1">
                    {items.map((t) => {
                      const active = t.id === activeTab;
                      const badge = t.id === 'license' && licenseWarn ? `${Math.max(0, daysLeft)}d` : null;
                      return (
                        <button key={t.id} type="button" onClick={() => pickTab(t.id)} aria-current={active ? 'page' : undefined}
                          className={cn('group relative flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-all duration-150',
                            active ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(15,23,42,0.08)] ring-1 ring-border/60' : 'text-foreground/75 hover:bg-foreground/[0.045] hover:text-foreground')}>
                          <IconTile color={t.color} icon={t.icon} size={28} />
                          <span className={cn('min-w-0 flex-1 truncate text-[13.5px]', active ? 'font-semibold' : 'font-medium')}>{t.label}</span>
                          {badge && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">{badge}</span>}
                          {active && !badge && <ChevronRight size={14} className="hidden shrink-0 text-muted-foreground/60 lg:block" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {q && !visibleTabs.some(matches) && <p className="px-2.5 py-6 text-center text-[12.5px] text-muted-foreground">Nothing matches “{navQuery}”</p>}
          </nav>
        </aside>

        {/* ── Content ── (monochrome accents, like the desktop: primary = ink) */}
        <div className="w-full min-w-0 flex-1" style={{ '--primary': 'var(--foreground)', '--primary-foreground': 'var(--background)', '--ring': 'var(--foreground)' }}>
          <div className="mb-6 flex flex-wrap items-end gap-4 px-1 pt-1">
            <IconTile color={meta.color} icon={meta.icon} size={44} />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] text-muted-foreground">{groupOf(meta.id)}</p>
              <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.025em]">{meta.label}</h1>
              <p className="mt-0.5 text-[14px] text-muted-foreground">{meta.desc}</p>
            </div>
            {meta.saves && (
              <div className="flex shrink-0 items-center gap-2">
                {dirty && <button type="button" onClick={discard} className="h-10 rounded-full px-4 text-[13px] font-medium text-muted-foreground hover:bg-muted">Discard</button>}
                <button type="button" onClick={handleSave} disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background transition-transform active:scale-[0.98] disabled:opacity-60">
                  {saving ? <><Loader2 size={15} className="animate-spin" />Saving…</> : <><Save size={15} />Save changes</>}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-5">

            {/* ══ GENERAL ══ */}
            {activeTab === 'general' && (
              <>
                <SectionCard title="Company Branding" desc="Logo shown in the app and on printed bills" icon={ImageIcon}>
                  <div className="flex items-start gap-5">
                    <div onClick={() => logoInputRef.current?.click()}
                      className={cn('group relative flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-muted/20 transition-all',
                        draft.store_logo ? 'border-transparent' : 'border-border/50 hover:border-foreground/30 hover:bg-muted/40')}>
                      {draft.store_logo ? (
                        <>
                          <img src={draft.store_logo} alt="Logo" className="h-full w-full object-contain p-2 transition-opacity group-hover:opacity-30" />
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100"><UploadIcon size={18} /></div>
                        </>
                      ) : <Store size={28} className="text-muted-foreground/30" />}
                    </div>
                    <div className="flex flex-col gap-2">
                      <button type="button" onClick={() => logoInputRef.current?.click()} className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted/60">
                        <Upload size={13} /> Upload Image
                      </button>
                      <p className="text-xs text-muted-foreground">Square PNG or JPG, max 1 MB. Prints on every counter's bills too.</p>
                      {draft.store_logo && <button type="button" onClick={() => update('store_logo', '')} className="w-fit text-left text-[11px] text-destructive hover:underline">Remove logo</button>}
                    </div>
                    <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoChange} />
                  </div>
                </SectionCard>

                <SectionCard title="Business Information" desc="Appears on receipts, statements, and registration" icon={Building2}>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <Field icon={User} label="Owner Full Name" value={draft.owner_full_name} onChange={(v) => update('owner_full_name', v)} placeholder="e.g. Munib Ahmad" />
                      <Field icon={Phone} label="Mobile Number (sign-in)" value={user?.mobile || ''} disabled />
                    </div>
                    <Field icon={Store} label="Store Name" required value={draft.store_name} onChange={(v) => update('store_name', v)} placeholder="e.g. OsaTech Retail Shop" />
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <Field icon={Phone} label="Contact Phone" value={draft.store_phone} onChange={(v) => update('store_phone', v)} placeholder="+92 300 1234567" />
                      <Field icon={Mail} label="Email (Optional)" type="email" value={draft.owner_email} onChange={(v) => update('owner_email', v)} placeholder="owner@example.com" />
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Street Address</Label>
                        <div className="relative">
                          <MapPin size={14} className="absolute left-3 top-3 text-muted-foreground/60" />
                          <textarea value={draft.store_address} rows={2} onChange={(e) => update('store_address', e.target.value)} placeholder="123 Main Street, Karachi"
                            className="w-full resize-none rounded-xl border border-input bg-transparent px-3 py-2 pl-9 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                        </div>
                      </div>
                      <div className="relative rounded-lg border border-dashed border-border/60 bg-muted/10 p-3">
                        <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground/50">Receipt Header Preview</p>
                        <div className="text-center">
                          <p className="text-sm font-bold">{draft.store_name || 'Store Name'}</p>
                          <p className="mt-0.5 text-[10px] text-muted-foreground">{draft.store_address || 'Address'}</p>
                          <p className="text-[10px] text-muted-foreground">{draft.store_phone || 'Phone'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </SectionCard>
              </>
            )}

            {/* ══ PRINTING ══ */}
            {activeTab === 'receipt' && (
              <>
                <SectionCard title="Receipt Footer" desc="Custom message printed at the bottom of every receipt" icon={FileText}>
                  <div className="relative">
                    <FileText size={14} className="absolute left-3 top-3 text-muted-foreground/50" />
                    <textarea value={draft.receipt_footer} rows={2} onChange={(e) => update('receipt_footer', e.target.value)} placeholder="Thank you for visiting!"
                      className="w-full resize-none rounded-lg border border-input bg-transparent px-3 py-2 pl-9 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                  </div>
                </SectionCard>

                <SectionCard title="CEO / Owner Name on Bill" desc="Optionally print the CEO or owner name on invoices" icon={FileText}>
                  <div className="space-y-3">
                    <input type="text" value={draft.ceo_name} onChange={(e) => update('ceo_name', e.target.value)} placeholder="e.g. Muhammad Ali" className={inputCls} />
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Show on bill</p>
                        <p className="text-xs text-muted-foreground">Print CEO name under the authorized signature on formal invoices</p>
                      </div>
                      <Toggle on={draft.show_ceo_on_bill} onClick={() => update('show_ceo_on_bill', !draft.show_ceo_on_bill)} label="Show CEO name on bill" />
                    </div>
                  </div>
                </SectionCard>

                <SectionCard title="Printing" desc="Bill layout and paper size — with a live preview and test prints" icon={Printer}>
                  <div className="space-y-6">
                    <div>
                      <p className="text-[13px] font-semibold">Bill layout</p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">What a customer's bill looks like when you press Print after a sale — the same on every counter.</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {[['thermal', 'Thermal receipt', 'Narrow roll for the counter printer', thermalHtml, Receipt], ['formal', 'Formal invoice', 'Full A4 page with customer details and balance', formalHtml, FileText]].map(([v, label, sub, h, Icon]) => (
                          <button key={v} type="button" onClick={() => update('invoice_style', v)}
                            className={cn('group overflow-hidden rounded-[20px] border text-left transition-all', billStyle === v ? 'border-foreground ring-1 ring-foreground' : 'border-border/70 hover:border-foreground/40')}>
                            <div className="h-44 overflow-hidden bg-muted/40 px-6 pt-4">
                              <div className="mx-auto overflow-hidden rounded-t-md bg-white shadow-sm" style={{ maxWidth: v === 'formal' ? 300 : 150 }}>
                                {h && <BillFrame html={h} style={v} maxHeight={170} />}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 border-t border-border/60 px-4 py-3">
                              <span className={cn('flex h-8 w-8 items-center justify-center rounded-full', billStyle === v ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground')}><Icon size={15} /></span>
                              <div className="min-w-0"><p className="text-[13.5px] font-semibold">{label}</p><p className="truncate text-[12px] text-muted-foreground">{sub}</p></div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-border/50 pt-5">
                      <p className="text-[13px] font-semibold">Paper size</p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">{billStyle === 'formal' ? 'The formal invoice always prints on A4. This size is used by receipts and other prints.' : 'Size of the paper in your receipt printer.'}</p>
                      <div className="mt-3 inline-flex max-w-full flex-wrap rounded-full bg-muted p-1">
                        {PAPER.map((p) => (
                          <button key={p.value} type="button" onClick={() => update('receipt_size', p.value)}
                            className={cn('rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors', (draft.receipt_size || 'thermal') === p.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                            {p.label} <span className="text-muted-foreground">· {p.sub}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-border/50 pt-5">
                      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
                        <div className="rounded-[22px] bg-muted/40 p-5">
                          <div className={cn('mx-auto overflow-hidden rounded-md bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] ring-1 ring-black/[0.04]', billStyle === 'formal' ? 'max-w-[620px]' : 'max-w-[300px]')}>
                            {sampleHtml && <BillFrame key={billStyle} html={sampleHtml} style={billStyle} maxHeight={billStyle === 'formal' ? 900 : 760} />}
                          </div>
                          <p className="mt-3 text-center text-[11.5px] text-muted-foreground">Live preview — exactly what prints, with sample items</p>
                        </div>
                        <div className="space-y-2">
                          <p className="text-[13px] font-semibold">Try it on paper</p>
                          <p className="text-[12px] leading-relaxed text-muted-foreground">Opens the browser's print window — pick your printer there, or <span className="font-medium text-foreground">Save as PDF</span>.</p>
                          <button type="button" onClick={() => printHtml(sampleHtml)} className="flex w-full items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-[13px] font-medium text-background">
                            <Printer size={15} /> Print sample bill
                          </button>
                          <button type="button" onClick={() => printHtml(checkHtml)} className="flex w-full items-center gap-2 rounded-full border border-border px-4 py-2.5 text-[13px] font-medium hover:bg-muted">
                            <Ruler size={15} /> Printer check
                          </button>
                          <p className="px-1 text-[11.5px] leading-relaxed text-muted-foreground">Prints edge marks, bold text and Urdu — shows if the bill is cut off or too faint.</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-border/50 pt-5">
                      <Label>Invoice Notes / Terms</Label>
                      <p className="text-[11px] text-muted-foreground">Printed on every invoice (return policy, warranty, etc.)</p>
                      <textarea value={draft.invoice_notes || ''} rows={3} onChange={(e) => update('invoice_notes', e.target.value)}
                        placeholder={'• Warranty is 3 days only\n• No returns on software\n• Goods once sold cannot be returned'}
                        className="w-full resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                    </div>
                  </div>
                </SectionCard>
              </>
            )}

            {/* ══ STAFF ══ */}
            {activeTab === 'users' && (
              <>
                <SectionCard title="Working now" desc="Every sale and change made here is recorded under this name" icon={UserRound}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground text-[15px] font-semibold text-background">
                        {String(current?.full_name || staff.owner?.name || user?.owner_name || 'O').charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-[15px] font-semibold">{current?.full_name || current?.username || staff.owner?.name || user?.owner_name || 'Owner'}</p>
                        <p className="text-[12.5px] capitalize text-muted-foreground">{current?.role || 'owner'}</p>
                      </div>
                    </div>
                    {staff.users.length > 0 && (
                      <button type="button" onClick={() => setCurrentStaff(null)} className={ghostBtn}><Users size={15} /> Switch person</button>
                    )}
                  </div>
                </SectionCard>
                <SectionCard title="People who can sign in" desc="Cashiers and managers each get their own password" icon={Users}>
                  <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50">
                    {[{ id: 'owner', full_name: staff.owner?.name || user?.owner_name || 'Owner', username: 'owner', role: 'owner' }, ...staff.users].map((u) => (
                      <div key={u.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-[13px] font-semibold">{String(u.full_name || u.username || '?').charAt(0).toUpperCase()}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-medium">{u.full_name || u.username}</p>
                          <p className="truncate text-[12px] text-muted-foreground">{u.role === 'owner' ? 'Signs in with the shop password' : `@${u.username}`}</p>
                        </div>
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11.5px] font-medium capitalize text-muted-foreground">{u.role}</span>
                        {current && String(current.id) === String(u.id === 'owner' ? 0 : u.id) && <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:text-emerald-400">Working now</span>}
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] text-muted-foreground">
                    {staff.users.length
                      ? 'Add people, change passwords or turn someone off on the shop computer (Settings → Staff & users). Changes reach the web POS after the next sync.'
                      : 'No staff accounts yet — only the owner signs in. Add cashiers on the shop computer (Settings → Staff & users); then everyone picks their name and enters their password here.'}
                  </p>
                </SectionCard>
              </>
            )}

            {/* ══ SECURITY ══ */}
            {activeTab === 'security' && (
              <SectionCard title="Security & Access" desc="Sales screen PIN and inventory alert thresholds" icon={ShieldCheck}>
                <div className="space-y-6">
                  <div className="max-w-sm space-y-1.5">
                    <Label>Sales Screen PIN</Label>
                    <div className="relative">
                      <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
                      <input type={showPin ? 'text' : 'password'} value={posPin} onChange={(e) => setPosPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Leave blank for no PIN" className={cn(inputCls, 'pl-8 pr-10 font-mono')} />
                      <button type="button" onClick={() => setShowPin((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground">
                        {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <p className="text-[10px] text-muted-foreground">4 to 6 digits, asked before the Sales screen opens. Kept on this computer only.</p>
                  </div>
                  <div className="max-w-sm space-y-1.5 border-t border-border/50 pt-5">
                    <Label>Low Stock Alert Threshold</Label>
                    <input type="number" min="0" value={draft.low_stock_threshold} onChange={(e) => update('low_stock_threshold', parseInt(e.target.value, 10) || 0)} placeholder="e.g. 10" className={inputCls} />
                    <p className="text-[10px] text-muted-foreground">Items at or below this quantity show as low stock — on every counter too.</p>
                  </div>
                </div>
              </SectionCard>
            )}

            {/* ══ MODULES ══ */}
            {activeTab === 'modules' && <ModulesPanel modules={modules} onToggle={(k, v) => { setModule(k, v); showToast(v ? 'Turned on — every counter gets it' : 'Turned off'); }} />}

            {/* ══ SALES SCREEN ══ */}
            {activeTab === 'sales' && (
              <SectionCard title="Product display" desc="How products appear on the Sales screen" icon={ShoppingCart}>
                <div className="grid max-w-2xl gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Product display">
                  {[
                    { key: 'list', icon: ListIcon, title: 'List', desc: 'One product per row with stock and price columns. Fast to scan through long product lists.' },
                    { key: 'cards', icon: LayoutGrid, title: 'Cards', desc: 'Product cards in a grid. Easy to tap on a touch screen.' },
                  ].map((o) => (
                    <button key={o.key} type="button" role="radio" aria-checked={posView === o.key}
                      onClick={() => { setPosView(o.key); showToast(o.key === 'cards' ? 'Sales screen will show product cards' : 'Sales screen will show a list'); }}
                      className={cn('relative rounded-[20px] border p-4 text-left transition-all', posView === o.key ? 'border-foreground ring-1 ring-foreground' : 'border-border/70 hover:border-foreground/40')}>
                      {posView === o.key && <span className="absolute right-3 top-3 inline-flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background"><Check size={12} /></span>}
                      <span className={cn('flex h-9 w-9 items-center justify-center rounded-full', posView === o.key ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground')}><o.icon size={16} /></span>
                      <p className="mt-2.5 text-[14px] font-semibold">{o.title}</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{o.desc}</p>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[12px] text-muted-foreground">Kept on this computer. Takes effect on the Sales screen straight away.</p>
              </SectionCard>
            )}

            {/* ══ WHATSAPP ══ */}
            {activeTab === 'notifications' && (
              <SectionCard title="WhatsApp Message" desc="The message sent when you tap the WhatsApp button on a sale or purchase" icon={MessageSquare}>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {['{customer}', '{store}', '{total}', '{balance}', '{sale_id}', '{date}'].map((v) => (
                      <button key={v} type="button" onClick={() => setWaTemplate((t) => t + v)}
                        className="h-7 rounded-full border border-border/60 bg-muted px-2.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground">{v}</button>
                    ))}
                    <span className="text-[11px] text-muted-foreground">Tap to add</span>
                  </div>
                  <textarea rows={7} value={waTemplate} onChange={(e) => setWaTemplate(e.target.value)}
                    className="w-full resize-none rounded-xl border border-input bg-transparent p-3 font-mono text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                  <div className="rounded-[20px] bg-muted/40 p-4">
                    <p className="mb-2 text-[12px] font-semibold text-muted-foreground">Preview</p>
                    <p className="whitespace-pre-line text-sm leading-relaxed">
                      {waTemplate.replace('{customer}', 'Ahmed Ali').replace('{store}', draft.store_name || 'My Store').replace('{total}', '5,500')
                        .replace('{balance}', '2,000').replace('{sale_id}', '9012').replace('{date}', new Date().toLocaleDateString('en-PK'))}
                    </p>
                  </div>
                  <button type="button" onClick={() => setWaTemplate(DEFAULT_WA_TEMPLATE)} className={cn(ghostBtn, 'self-start')}>Reset to default</button>
                </div>
              </SectionCard>
            )}

            {/* ══ FBR ══ */}
            {activeTab === 'fbr' && (
              <SectionCard title="FBR Digital Invoicing" desc="Pakistan Federal Board of Revenue — IRIS portal" icon={Receipt}>
                <div className="flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/50 bg-muted/20 p-4">
                    <div>
                      <p className="text-sm font-semibold">Send sales to FBR</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Gives each bill an FBR invoice number from the IRIS portal</p>
                    </div>
                    <Toggle on={fbr.fbr_enabled} onClick={() => updateFbr('fbr_enabled', !fbr.fbr_enabled)} label="Send sales to FBR" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Environment</Label>
                    <div className="flex">
                      <div className="inline-flex rounded-full bg-muted p-1">
                        {[['sandbox', 'Sandbox (testing)'], ['production', 'Production (real)']].map(([env, l]) => (
                          <button key={env} type="button" onClick={() => updateFbr('fbr_environment', env)}
                            className={cn('rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors', fbr.fbr_environment === env ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="FBR API Token" type="password" value={fbr.fbr_token} onChange={(v) => updateFbr('fbr_token', v)} placeholder="Your IRIS API token" />
                    <Field label="NTN / CNIC" value={fbr.fbr_seller_ntncnic} onChange={(v) => updateFbr('fbr_seller_ntncnic', v)} placeholder="0000000-0" />
                    <Field label="STRN (Sales Tax No.)" value={fbr.fbr_seller_strn} onChange={(v) => updateFbr('fbr_seller_strn', v)} placeholder="00-00-0000-000-00" />
                    <Field label="Business Name (as on FBR)" value={fbr.fbr_seller_business} onChange={(v) => updateFbr('fbr_seller_business', v)} placeholder="As registered with FBR" />
                    <Field label="Province" value={fbr.fbr_seller_province} onChange={(v) => updateFbr('fbr_seller_province', v)} placeholder="Punjab / Sindh / KPK…" />
                    <Field label="Business Address (FBR)" value={fbr.fbr_seller_address} onChange={(v) => updateFbr('fbr_seller_address', v)} placeholder="As registered with FBR" />
                  </div>
                  <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300">
                    Use <b>Sandbox</b> for testing — Production bills are real tax invoices. Kept on this computer.
                  </p>
                </div>
              </SectionCard>
            )}

            {/* ══ CLOUD ══ */}
            {activeTab === 'cloud' && (
              <>
                <SectionCard title="Your online data" desc="The web POS works on the same data as the shop's computers" icon={Cloud}>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <StatusPill label="Cloud" value={user?.approval_status === 'approved' ? 'Connected' : (user?.approval_status || 'Unknown')} tone={user?.approval_status === 'approved' ? 'success' : 'warning'} />
                    <StatusPill label="Records on this computer" value={recordCount.toLocaleString('en-PK')} tone="neutral" />
                    <StatusPill label="Old history" value={historyLoaded ? 'All loaded' : 'Last 60 days'} tone={historyLoaded ? 'success' : 'neutral'} />
                  </div>
                  {!historyLoaded && (
                    <button type="button" onClick={() => ensureFullHistory?.()} className={cn(ghostBtn, 'mt-4')}><Download size={15} /> Load all history</button>
                  )}
                </SectionCard>
                <SectionCard title="Download a fresh copy" desc="If something looks out of date, clear this computer's copy and download everything again" icon={RefreshCw}>
                  <p className="mb-3 text-[12.5px] text-muted-foreground">Nothing is deleted from the cloud — this only re-downloads it.</p>
                  <button type="button" onClick={handleClearCache} disabled={clearingCache} className={ghostBtn}>
                    <RefreshCw size={15} className={clearingCache ? 'animate-spin' : ''} /> {clearingCache ? 'Downloading…' : 'Clear & download again'}
                  </button>
                </SectionCard>
              </>
            )}

            {/* ══ BACKUP ══ */}
            {activeTab === 'backup' && (
              <>
                <SectionCard title="Export" desc="Download everything — sales, purchases, products, customers, vendors, payments and more" icon={Download}>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={exportXlsx} className={ghostBtn}><FileSpreadsheet size={15} /> Excel (.xlsx)</button>
                    <button type="button" onClick={exportJson} className={ghostBtn}><FileJson size={15} /> JSON</button>
                  </div>
                </SectionCard>
                <SectionCard title="Import" desc="Add products, customers and vendors from a JSON or Excel file — they reach the shop's computers too" icon={Upload}>
                  <label className={cn(ghostBtn, 'cursor-pointer', importing && 'pointer-events-none opacity-50')}>
                    {importing ? <Loader2 size={15} className="animate-spin" /> : <Database size={15} />} {importing ? 'Importing…' : 'Choose .json / .xlsx file'}
                    <input type="file" accept=".json,.xlsx,.xls" className="hidden" onChange={(e) => { handleImportFile(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  <p className="mt-3 text-[12px] text-muted-foreground">Full backups (sales history and <code className="font-mono">.db</code> files) are restored on the shop computer — Settings → Backup & import there.</p>
                </SectionCard>
              </>
            )}

            {/* ══ REPRINT ══ */}
            {activeTab === 'reprint' && <ReprintPanel />}

            {/* ══ LICENSE ══ */}
            {activeTab === 'license' && (
              <>
                <SectionCard title="Your plan" desc="The same license as the shop's computers" icon={KeyRound}>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <StatusPill label="Plan" value={planLabel} tone={plan && plan !== 'none' ? 'success' : 'warning'} />
                    <StatusPill label="Expires" value={plan === 'lifetime' ? 'Never' : user?.license_expiry ? new Date(user.license_expiry).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} tone={licenseWarn ? 'warning' : 'neutral'} />
                    <StatusPill label="Days left" value={plan === 'lifetime' ? '∞' : daysLeft != null ? String(Math.max(0, daysLeft)) : '—'} tone={licenseWarn ? 'danger' : 'neutral'} />
                  </div>
                  <button type="button" onClick={() => navigate('/subscription')} className={cn(ghostBtn, 'mt-4')}>Plans & renewal <ArrowRight size={15} /></button>
                </SectionCard>
                <SectionCard title="Account" desc="Your cloud account" icon={CheckCircle2}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-border/50 bg-muted/25 px-3.5 py-3">
                      <p className="text-[11.5px] font-medium text-muted-foreground">Shop ID</p>
                      <p className="mt-1 break-all font-mono text-[12.5px]">{user?.instance_id || '—'}</p>
                    </div>
                    <StatusPill label="Approval" value={user?.approval_status ? user.approval_status.charAt(0).toUpperCase() + user.approval_status.slice(1) : '—'} tone={user?.approval_status === 'approved' ? 'success' : user?.approval_status === 'blocked' ? 'danger' : 'warning'} />
                  </div>
                </SectionCard>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

/** Settings → Modules — same as the desktop's panel. Turning a module off only hides it. */
function ModulesPanel({ modules, onToggle }) {
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const all = MODULE_GROUPS.flatMap((g) => g.items);
  const onCount = all.filter((m) => !!modules[m.key]).length;
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    return MODULE_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((m) => (show === 'all' || (show === 'on') === !!modules[m.key]) && (!s || `${m.name} ${m.what} ${m.adds.join(' ')}`.toLowerCase().includes(s))),
    })).filter((g) => g.items.length);
  }, [q, show, modules]);

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] border border-border/60 bg-card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-2 text-[13px] text-muted-foreground"><span className="text-[22px] font-semibold tabular-nums text-foreground">{onCount}</span> of {all.length} on</p>
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a module" className="h-9 w-full rounded-full border border-border/70 bg-background pl-9 pr-3 text-[13px] outline-none focus:border-foreground/30" />
          </div>
          <div className="flex rounded-full bg-muted p-0.5">
            {[['all', 'All'], ['on', 'On'], ['off', 'Off']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setShow(k)} className={cn('h-8 rounded-full px-3.5 text-[12.5px] font-medium', show === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
        </div>
      </div>
      {groups.length === 0 && <p className="py-10 text-center text-[13px] text-muted-foreground">No module matches.</p>}
      {groups.map((g) => (
        <section key={g.title}>
          <div className="mb-2.5 px-1">
            <p className="text-[13.5px] font-semibold">{g.title}</p>
            <p className="text-[12px] text-muted-foreground">{g.sub}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {g.items.map((m) => {
              const on = !!modules[m.key]; const Icon = m.icon;
              return (
                <button key={m.key} type="button" role="switch" aria-checked={on} onClick={() => onToggle(m.key, !on)}
                  className={cn('group flex items-start gap-3.5 rounded-[20px] border p-4 text-left transition-all',
                    on ? 'border-foreground/25 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-foreground/10' : 'border-border/60 bg-card/60 hover:border-foreground/25 hover:bg-card')}>
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] transition-colors', on ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground')}><Icon size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="text-[14px] font-semibold">{m.name}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{m.what}</span>
                    <span className="mt-2 flex flex-wrap gap-1">
                      {m.adds.map((a) => <span key={a} className={cn('rounded-full px-2 py-0.5 text-[11px]', on ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground')}>{a}</span>)}
                    </span>
                  </span>
                  <span className={cn('relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors', on ? 'bg-emerald-500' : 'bg-muted-foreground/25')}>
                    <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-[22px]' : 'translate-x-0.5')} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="px-1 text-[12px] text-muted-foreground">Switches take effect straight away on this web POS and on the shop's computers. Turning a module off only hides it — products, bills and records made with it stay safe.</p>
    </div>
  );
}

/** Reprint — the same bill rows (paid, still owed) and the same printed bill as the Invoices page. */
function ReprintPanel() {
  const rows = useSaleRows();
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('today');
  const shown = useMemo(() => {
    const now = new Date();
    const cutoff = period === 'today' ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : period === 'week' ? new Date(now.getTime() - 7 * 86400000)
      : period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : null;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (!cutoff || new Date(r.date) >= cutoff) && (!q || r.search.includes(q) || String(Math.round(r.total)).includes(q))).slice(0, 100);
  }, [rows, search, period]);
  const print = (r) => printInvoice({
    saleId: r.id, items: r.lines.map((i) => ({ name: i.product_name, qty: num(i.quantity), price: num(i.price), lineTotal: i.view?.amount })),
    subtotal: r.subtotal, discount: r.discount, total: r.total, paymentMethod: r.method || 'cash', settings: getReceiptSettings(),
    date: r.date, dateRaw: r.date, customerName: r.customer?.name, customerPhone: r.customer?.phone, customerAddress: r.customer?.address,
    amountPaid: r.paid, balance: r.remaining,
  });
  const look = { paid: ['Paid', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'], partial: ['Still owed', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'], unpaid: ['Still owed', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'], returned: ['Returned', 'bg-muted text-muted-foreground'], cancelled: ['Cancelled', 'bg-muted text-muted-foreground'] };

  return (
    <SectionCard title="Reprint a bill" desc="Prints the same bill as the counter, in the layout chosen under Printing & receipts" icon={RotateCcw}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-muted p-0.5">
            {[['today', 'Today'], ['week', '7 days'], ['month', 'This month'], ['all', 'All']].map(([v, l]) => (
              <button key={v} type="button" onClick={() => setPeriod(v)}
                className={cn('h-8 rounded-full px-3.5 text-[12.5px] font-medium', period === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Bill number, customer or amount"
              className="h-9 w-full rounded-full border border-border/70 bg-background pl-9 pr-3 text-[13px] outline-none focus:border-foreground/30" />
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <RotateCcw size={28} className="mb-2 text-muted-foreground/30" />
            <p className="text-sm font-medium text-muted-foreground">No bills found</p>
            <p className="mt-0.5 text-xs text-muted-foreground/70">Try another period or search</p>
          </div>
        ) : (
          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50">
            {shown.map((r) => {
              const [label, tone] = look[r.state] || look.paid;
              return (
                <div key={r.key} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/25">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold">{r.no}<span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', tone)}>{label}</span></p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {new Date(r.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })} · {r.party} · {r.lines.length} item{r.lines.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span className="text-[14px] font-semibold tabular-nums">Rs {Math.round(r.total).toLocaleString('en-PK')}</span>
                  <button type="button" onClick={() => print(r)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 px-3 text-[12.5px] font-medium hover:bg-muted">
                    <Printer size={13} /> Print
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
