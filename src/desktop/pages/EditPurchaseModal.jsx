import { api } from '../api';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Minus, Trash2, Search, Save, Loader2, AlertTriangle, Truck } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { cn } from '../lib/utils';
import { useNotifications } from '../hooks/useNotifications';

const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');

const formatPoRef = (id, dateString) => {
  const d = dateString ? new Date(dateString) : new Date();
  const date = isNaN(d.getTime()) ? new Date() : d;
  const year = date.getFullYear();
  const doy = Math.floor((date.getTime() - new Date(year, 0, 0).getTime()) / 86400000);
  const rawId = String(id ?? '').trim();
  const idPart = rawId.length > 6 ? rawId.slice(-6) : rawId;
  return `PO-${year}${doy}-${idPart || '0'}`;
};

export default function EditPurchaseModal({
  purchase,
  onClose,
  onSaved,
}) {
  const { addNotification } = useNotifications();
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState(String(Math.round(Number(purchase.discount) || 0)));
  const [transport, setTransport] = useState(String(Math.round(Number(purchase.transport_charges) || 0)));
  const [saving, setSaving] = useState(false);
  const [blockedReason, setBlockedReason] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTimerRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.getPurchaseItems(purchase.id);
        if (!mounted) return;
        if (res?.success) {
          const rows = res.data || [];
          const totalReturned = rows.reduce((acc, r) => acc + (Number(r.quantity_returned) || 0), 0);
          if (totalReturned > 0) {
            setBlockedReason('This purchase has items returned — edit via the Return flow instead.');
          }
          const byProduct = new Map();
          for (const r of rows) {
            const existing = byProduct.get(r.product_id);
            if (existing) {
              existing.quantity_added += Number(r.quantity_added) || 0;
            } else {
              byProduct.set(r.product_id, {
                key: `p_${r.product_id}`,
                product_id: r.product_id,
                product_name: r.product_name || 'Unknown',
                quantity_added: Number(r.quantity_added) || 0,
                purchase_price: Number(r.purchase_price) || 0,
                selling_price: Number(r.selling_price) || 0,
              });
            }
          }
          setLines([...byProduct.values()]);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [purchase.id]);

  const subtotal = useMemo(() => lines.reduce((acc, l) => acc + l.purchase_price * l.quantity_added, 0), [lines]);
  const discountNum = Math.max(0, parseFloat(discount) || 0);
  const transportNum = Math.max(0, parseFloat(transport) || 0);
  const total = Math.max(0, subtotal - discountNum + transportNum + (Number(purchase.tax_amount) || 0));

  const runSearch = (v) => {
    setSearchTerm(v);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (!v.trim()) { setSearchResults([]); setSearchOpen(false); return; }
    searchTimerRef.current = setTimeout(async () => {
      const res = await api.getProductsPage({ search: v.trim(), limit: 8 });
      if (res?.success) {
        setSearchResults((res.data)?.products || []);
        setSearchOpen(true);
      }
    }, 250);
  };

  const addProduct = (p) => {
    setLines(prev => {
      const existing = prev.find(l => l.product_id === p.id);
      if (existing) {
        return prev.map(l => l.product_id === p.id ? { ...l, quantity_added: l.quantity_added + 1 } : l);
      }
      // Lines are edited in batch units (per gram / per box), like the rows loaded from inventory_batches.
      const factor = p.unit_type === 'gram' ? 1000 : (Number(p.carton_qty) > 0 ? Number(p.carton_qty) : 1);
      return [...prev, {
        key: `p_${p.id}`,
        product_id: p.id,
        product_name: p.name,
        quantity_added: 1,
        purchase_price: (Number(p.purchase_price) || 0) / factor,
        selling_price: Number(p.price) || 0,
      }];
    });
    setSearchTerm('');
    setSearchResults([]);
    setSearchOpen(false);
  };

  const updateQty = (key, delta) => {
    setLines(prev => prev.map(l => l.key !== key ? l : { ...l, quantity_added: Math.max(1, l.quantity_added + delta) }));
  };

  const updateQtyDirect = (key, val) => {
    const n = parseInt(val) || 1;
    setLines(prev => prev.map(l => l.key !== key ? l : { ...l, quantity_added: Math.max(1, n) }));
  };

  const updatePurchasePrice = (key, val) => {
    const n = parseFloat(val) || 0;
    setLines(prev => prev.map(l => l.key !== key ? l : { ...l, purchase_price: Math.max(0, n) }));
  };

  const updateSellingPrice = (key, val) => {
    const n = parseFloat(val) || 0;
    setLines(prev => prev.map(l => l.key !== key ? l : { ...l, selling_price: Math.max(0, n) }));
  };

  const removeLine = (key) => {
    setLines(prev => prev.filter(l => l.key !== key));
  };

  const handleSave = async () => {
    if (lines.length === 0) {
      addNotification('Validation', 'A purchase must have at least one item — cancel the whole PO instead.', 'warning');
      return;
    }
    if (discountNum > subtotal) {
      addNotification('Validation', 'Discount cannot exceed the subtotal.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await api.editPurchaseItems({
        purchase_id: purchase.id,
        items: lines.map(l => ({
          product_id: l.product_id,
          product_name: l.product_name,
          quantity_added: l.quantity_added,
          purchase_price: l.purchase_price,
          selling_price: l.selling_price,
        })),
        discount: discountNum,
        transport_charges: transportNum,
      });
      if (res?.success) {
        addNotification('Purchase Updated', 'Items, prices and stock have been adjusted.', 'success');
        onSaved();
        onClose();
      } else {
        addNotification('Error', res?.error || 'Failed to update purchase', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const poRef = formatPoRef(purchase.id, purchase.date_created);

  /* ── price input helper ── */
  const PriceInput = ({ value, onChange, accent }) => (
    <div className="relative">
      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground font-bold">PKR</span>
      <input
        type="number" min="0" step="1"
        value={value}
        onChange={e => onChange(e.target.value)}
        onFocus={e => e.currentTarget.select()}
        className={cn(
          'w-full pl-8 h-7 rounded-lg border bg-muted/20 text-xs text-right font-semibold focus:outline-hidden focus:ring-1 focus:ring-ring tabular-nums',
          accent ? 'border-emerald-400/60 dark:border-emerald-600/40' : 'border-border/60'
        )}
      />
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative bg-background border border-border rounded-[1rem] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-150 overflow-hidden">

        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-black">Edit Purchase — {poRef}</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">Adjust items, quantities, cost price, selling price, discount and transport</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-[0.75rem] bg-muted/70 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center py-20">
            <Loader2 size={22} className="animate-spin text-muted-foreground" />
          </div>
        ) : blockedReason ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-20 px-8 text-center">
            <AlertTriangle size={32} className="text-amber-500" />
            <p className="text-sm font-semibold text-foreground">Can't edit this purchase</p>
            <p className="text-xs text-muted-foreground max-w-sm">{blockedReason}</p>
            <Button variant="outline" size="sm" onClick={onClose} className="mt-2">Close</Button>
          </div>
        ) : (
          <>
            {/* Add product search */}
            <div className="px-6 pt-4 pb-2 shrink-0 relative">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                <Input
                  placeholder="Search product to add..."
                  value={searchTerm}
                  onChange={e => runSearch(e.target.value)}
                  onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-6 right-6 mt-1 z-20 bg-popover border border-border rounded-[0.75rem] shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => addProduct(p)}
                      className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-muted/50 transition-colors text-sm"
                    >
                      <span className="truncate font-medium">{p.name}</span>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground shrink-0 ml-3">
                        <span>Cost: {fmtPKR(p.purchase_price)}</span>
                        <span>Sell: {fmtPKR(p.price)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Column headers */}
            <div className="px-6 pb-1 shrink-0">
              <div className="grid grid-cols-[1fr_76px_108px_108px_76px_32px] gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60 px-3">
                <span>Product</span>
                <span className="text-center">Qty</span>
                <span className="text-right">Cost Price</span>
                <span className="text-right text-emerald-600 dark:text-emerald-400">Sell Price</span>
                <span className="text-right">Amount</span>
                <span />
              </div>
            </div>

            {/* Item lines */}
            <div className="flex-1 overflow-y-auto px-6 py-1 space-y-1.5">
              {lines.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">No items — search for a product above to add.</div>
              ) : lines.map(l => (
                <div key={l.key} className="rounded-[0.75rem] border border-border/60 px-3 py-2.5">
                  <div className="grid grid-cols-[1fr_76px_108px_108px_76px_32px] gap-2 items-center">
                    <p className="text-sm font-semibold truncate">{l.product_name}</p>

                    {/* Qty controls */}
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => updateQty(l.key, -1)}
                        disabled={l.quantity_added <= 1}
                        className="w-5 h-5 rounded-[0.25rem] bg-muted flex items-center justify-center text-muted-foreground hover:bg-muted/70 disabled:opacity-30 transition-colors shrink-0"
                      >
                        <Minus size={9} />
                      </button>
                      <input
                        type="number" min="1"
                        value={l.quantity_added}
                        onChange={e => updateQtyDirect(l.key, e.target.value)}
                        onFocus={e => e.currentTarget.select()}
                        className="w-10 text-center text-xs font-bold bg-transparent border-0 focus:outline-hidden tabular-nums"
                      />
                      <button
                        onClick={() => updateQty(l.key, 1)}
                        className="w-5 h-5 rounded-[0.25rem] bg-muted flex items-center justify-center text-muted-foreground hover:bg-muted/70 transition-colors shrink-0"
                      >
                        <Plus size={9} />
                      </button>
                    </div>

                    {/* Cost price */}
                    <PriceInput value={l.purchase_price} onChange={v => updatePurchasePrice(l.key, v)} />

                    {/* Selling price */}
                    <PriceInput value={l.selling_price} onChange={v => updateSellingPrice(l.key, v)} accent />

                    <p className="text-xs font-bold text-right tabular-nums">{fmtPKR(l.purchase_price * l.quantity_added)}</p>

                    <button
                      onClick={() => removeLine(l.key)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Totals footer */}
            <div className="px-6 py-4 border-t border-border shrink-0 space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Subtotal (cost)</span>
                <span className="font-semibold tabular-nums">{fmtPKR(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">Discount</span>
                <div className="relative w-32">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">PKR</span>
                  <Input type="number" min="0" value={discount} onChange={e => setDiscount(e.target.value)} className="pl-9 h-8 text-sm text-right" />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground flex items-center gap-1.5"><Truck size={13} className="text-muted-foreground/60" /> Transport / Charges</span>
                <div className="relative w-32">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">PKR</span>
                  <Input type="number" min="0" value={transport} onChange={e => setTransport(e.target.value)} className="pl-9 h-8 text-sm text-right" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border/40">
                <span className="text-sm font-bold">New Total</span>
                <span className="text-lg font-black text-primary tabular-nums">{fmtPKR(total)}</span>
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="outline" className="flex-1" onClick={onClose} disabled={saving}>Cancel</Button>
                <Button className="flex-1 gap-2" onClick={handleSave} disabled={saving || lines.length === 0}>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Changes
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
