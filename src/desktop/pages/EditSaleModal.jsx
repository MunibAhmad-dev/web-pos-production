import { api } from '../api';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Minus, Trash2, Search, Save, Loader2, AlertTriangle } from 'lucide-react';
import { cn, formatInvoiceId, isDecimalUnit } from '../lib/utils';
import { useModules } from '../hooks/useModules';
import { useNotifications } from '../hooks/useNotifications';

const fmtPKR = (n) => 'PKR ' + (Math.round(Number(n) || 0)).toLocaleString('en-PK');

export default function EditSaleModal({
  sale,
  onClose,
  onSaved,
}) {
  const saleId = sale.id;
  const { addNotification } = useNotifications();
  const { modules } = useModules();
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState(String(Math.round(sale.discount || 0)));
  const [saving, setSaving] = useState(false);
  const [initialTotal, setInitialTotal] = useState(null);
  // The bill as saved (its own total, what was paid on it, customer) — the lines can disagree with it.
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    let live = true;
    api.getActivityDetail?.({ entity_type: 'sale', entity_id: saleId }).then((r) => {
      const d = r?.success ? r.data : null;
      if (!live || !d?.sale) return;
      const paid = (d.payments || []).reduce((t, p) => t + (Number(p.amount) || 0), 0);
      setSaved({ total: Number(d.sale.total) || 0, paid, customer: !!d.sale.customer_id });
    }).catch(() => {});
    return () => { live = false; };
  }, [saleId]);
  const [blockedReason, setBlockedReason] = useState('');
  // Below-cost guard: units already on the bill keep the cost they were sold at; extra units take
  // the next stock cost (estimate-sale-cost, stock untouched); custom lines keep their typed cost.
  const [origCost, setOrigCost] = useState(new Map());
  const [customCost, setCustomCost] = useState(new Map());
  const [extraCost, setExtraCost] = useState(0);
  const [lossConfirm, setLossConfirm] = useState(false);
  const [creditConfirm, setCreditConfirm] = useState(false);   // second click when a payment turns into credit
  // Raw text while a qty/price box is being typed in, so "1." or "450." isn't snapped back.
  const [drafts, setDrafts] = useState({});
  const draftProps = (id, shown, apply) => ({
    value: drafts[id] ?? String(shown),
    onChange: (e) => { const raw = e.target.value; setDrafts(d => ({ ...d, [id]: raw })); apply(raw); },
    onBlur: () => setDrafts(d => { const n = { ...d }; delete n[id]; return n; }),
    onFocus: (e) => e.currentTarget.select(),
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTimerRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const itemsRes = await api.getSaleItems(saleId);
        if (!mounted) return;
        if (itemsRes?.success) {
          const rows = itemsRes.data || [];
          const totalReturned = rows.reduce((acc, r) => acc + (Number(r.quantity_returned) || 0), 0);
          if (totalReturned > 0) {
            setBlockedReason('This sale already has items returned against it — edit via the Return flow instead.');
          }
          // Aggregate product-linked rows by product_id (a cart line may be split
          // across several sale_items rows, one per stock batch consumed).
          const byProduct = new Map();
          const customLines = [];
          const oc = new Map();
          const cc = new Map();
          for (const r of rows) {
            const unitCost = Math.min(Number(r.purchase_price) || 0, 1000000);
            if (r.product_id && !r.is_custom) {
              const o = oc.get(String(r.product_id)) || { qty: 0, cost: 0 };
              o.qty += Number(r.quantity) || 0; o.cost += (Number(r.quantity) || 0) * unitCost;
              oc.set(String(r.product_id), o);
            } else cc.set(`c_${r.id}`, unitCost);
          }
          setOrigCost(oc); setCustomCost(cc);
          for (const r of rows) {
            if (r.product_id && !r.is_custom) {
              const k = `p_${r.product_id}_${r.price}`;
              const existing = byProduct.get(k);
              if (existing) {
                existing.quantity = +(existing.quantity + r.quantity).toFixed(3);
              } else byProduct.set(k, {
                key: k,
                product_id: r.product_id,
                product_name: r.product_name || 'Unknown',
                price: r.price,
                quantity: r.quantity,
                is_custom: false,
                dec: isDecimalUnit(r.unit_type, r.unit) || !Number.isInteger(Number(r.quantity)),
                ws_carton_qty: r.carton_qty || undefined,
                ws_box_name: r.box_name || undefined,
                ws_cartons: r.cartons ?? undefined,
                ws_boxes: r.boxes ?? undefined,
              });
            } else {
              customLines.push({
                key: `c_${r.id}`,
                product_name: r.product_name || 'Custom item',
                price: r.price,
                quantity: r.quantity,
                is_custom: true,
                dec: !Number.isInteger(Number(r.quantity)),
              });
            }
          }
          // Batch-split rows each repeat the line's carton counts, so derive them from the summed quantity.
          for (const l of byProduct.values()) {
            if (l.ws_carton_qty) {
              l.ws_cartons = Math.floor(l.quantity / l.ws_carton_qty);
              l.ws_boxes = l.quantity - l.ws_cartons * l.ws_carton_qty;
            }
          }
          setLines([...byProduct.values(), ...customLines]);
          const loaded = [...byProduct.values(), ...customLines];
          setInitialTotal(Math.max(0, loaded.reduce((t, l) => t + l.price * l.quantity, 0) - (Number(sale.discount) || 0) + (Number(sale.tax) || 0)));
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [saleId]);

  const subtotal = useMemo(() => lines.reduce((acc, l) => acc + l.price * l.quantity, 0), [lines]);
  const discountNum = Math.max(0, parseFloat(discount) || 0);
  const total = Math.max(0, subtotal - discountNum + (Number(sale.tax) || 0));

  const qtyByProduct = useMemo(() => {
    const m = new Map();
    for (const l of lines) if (l.product_id && !l.is_custom) m.set(String(l.product_id), (m.get(String(l.product_id)) || 0) + l.quantity);
    return m;
  }, [lines]);
  useEffect(() => {
    const extra = [...qtyByProduct.entries()]
      .map(([pid, q]) => ({ product_id: Number(pid), quantity: q - Math.min(q, origCost.get(pid)?.qty || 0) }))
      .filter(x => x.quantity > 0);
    if (!extra.length) { setExtraCost(0); return; }
    let live = true;
    const t = setTimeout(async () => {
      try { const r = await api.estimateSaleCost?.(extra); if (live && r?.success) setExtraCost(Number(r.data?.cost) || 0); } catch { /* best-effort */ }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [qtyByProduct, origCost]);
  const billCost = useMemo(() => {
    let c = extraCost;
    for (const [pid, q] of qtyByProduct) {
      const o = origCost.get(pid);
      if (o && o.qty > 0) c += Math.min(q, o.qty) * (o.cost / o.qty);
    }
    for (const l of lines) if (l.is_custom) c += l.quantity * (customCost.get(l.key) || 0);
    return c;
  }, [qtyByProduct, origCost, customCost, extraCost, lines]);
  const editLoss = billCost > 0 ? Math.max(0, Math.round(billCost - (subtotal - discountNum))) : 0;
  useEffect(() => { setLossConfirm(false); }, [editLoss]);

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
    const cqty = modules.wholesale && Number(p.carton_qty) > 0 ? Number(p.carton_qty) : 0;
    const price = cqty ? Number(p.price) / cqty : Number(p.price);
    setLines(prev => {
      const existing = prev.find(l => l.product_id === p.id && Math.abs(l.price - price) < 0.005);
      if (existing) {
        return prev.map(l => {
          if (l !== existing) return l;
          if (l.ws_carton_qty) {
            const ctns = (l.ws_cartons ?? 0) + 1;
            return { ...l, ws_cartons: ctns, quantity: ctns * l.ws_carton_qty + (l.ws_boxes ?? 0) };
          }
          return { ...l, quantity: +(l.quantity + 1).toFixed(3) };
        });
      }
      return [...prev, {
        key: `p_${p.id}_${price}_${Date.now()}`,
        product_id: p.id,
        product_name: p.name,
        price,
        quantity: cqty || 1,
        is_custom: false,
        stock: p.stock,
        dec: !cqty && isDecimalUnit(p.unit_type, p.unit),
        ...(cqty ? { ws_carton_qty: cqty, ws_box_name: p.box_name || 'box', ws_cartons: 1, ws_boxes: 0 } : {}),
      }];
    });
    setSearchTerm('');
    setSearchResults([]);
    setSearchOpen(false);
  };

  const updateQty = (key, delta) => {
    setLines(prev => prev.map(l => {
      if (l.key !== key) return l;
      if (l.ws_carton_qty) {
        // For wholesale, +/- adjusts cartons
        const cqty = l.ws_carton_qty;
        const newCtns = Math.max(0, (l.ws_cartons ?? 0) + delta);
        const finalCtns = newCtns === 0 && (l.ws_boxes ?? 0) === 0 ? 1 : newCtns;
        return { ...l, ws_cartons: finalCtns, quantity: finalCtns * cqty + (l.ws_boxes ?? 0) };
      }
      return { ...l, quantity: Math.max(l.dec ? 0.001 : 1, +(l.quantity + delta).toFixed(3)) };
    }));
  };

  const setWsBoxes = (key, raw) => {
    setLines(prev => prev.map(l => {
      if (l.key !== key || !l.ws_carton_qty) return l;
      const val = Math.min(parseInt(raw.replace(/[^0-9]/g, '')) || 0, l.ws_carton_qty - 1);
      return { ...l, ws_boxes: val, quantity: (l.ws_cartons ?? 0) * l.ws_carton_qty + val };
    }));
  };

  const setQty = (key, raw) => {
    setLines(prev => prev.map(l => {
      if (l.key !== key) return l;
      if (l.ws_carton_qty) {
        const ctns = Math.max(0, parseInt(raw.replace(/[^0-9]/g, '')) || 0);
        const finalCtns = ctns === 0 && (l.ws_boxes ?? 0) === 0 ? 1 : ctns;
        return { ...l, ws_cartons: finalCtns, quantity: finalCtns * l.ws_carton_qty + (l.ws_boxes ?? 0) };
      }
      const n = l.dec ? Math.round((parseFloat(raw.replace(/[^0-9.]/g, '')) || 0) * 1000) / 1000 : (parseInt(raw.replace(/[^0-9]/g, '')) || 0);
      return { ...l, quantity: n };
    }));
  };

  const setPrice = (key, raw) => {
    const n = Math.max(0, parseFloat(raw.replace(/[^0-9.]/g, '')) || 0);
    setLines(prev => prev.map(l => l.key === key ? { ...l, price: n } : l));
  };

  const removeLine = (key) => {
    setLines(prev => prev.filter(l => l.key !== key));
  };

  const creditAfterNow = () => (saved && saved.customer && saved.paid > total + 0.5 ? saved.paid - total : 0);
  useEffect(() => { setCreditConfirm(false); }, [total]);
  const handleSave = async () => {
    if (lines.length === 0) {
      addNotification('Validation', 'A sale must have at least one item — remove the whole transaction from Transactions instead.', 'warning');
      return;
    }
    if (lines.some(l => !(l.quantity > 0))) {
      addNotification('Validation', 'Every item needs a quantity above zero — remove the line instead.', 'warning');
      return;
    }
    if (discountNum > subtotal) {
      addNotification('Validation', 'Discount cannot exceed the subtotal.', 'warning');
      return;
    }
    if (editLoss > 0 && !lossConfirm) { setLossConfirm(true); return; }
    // The new total is below what was already paid on this bill → the difference becomes the customer's
    // credit. Make that a deliberate choice (Sadam Rabat: repeated edits silently turned Rs 42,890 into credit).
    if (creditAfterNow() > 0.5 && !creditConfirm) { setCreditConfirm(true); return; }
    setSaving(true);
    try {
      const res = await api.editSaleItems({
        sale_id: saleId,
        items: lines.map(l => ({
          product_id: l.product_id,
          product_name: l.product_name,
          price: l.price,
          quantity: l.quantity,
          is_custom: l.is_custom,
          ws_carton_qty: l.ws_carton_qty ?? 0,
          ws_box_name: l.ws_box_name ?? null,
          ws_cartons: l.ws_cartons ?? 0,
          ws_boxes: l.ws_boxes ?? 0,
        })),
        discount: discountNum,
      });
      if (res?.success) {
        addNotification('Sale Updated', 'Items and stock have been adjusted.', 'success');
        onSaved();
        onClose();
      } else {
        addNotification('Error', res?.error || 'Failed to update sale', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !saving) { if (searchOpen) setSearchOpen(false); else onClose(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [saving, searchOpen, onClose]);

  const rs = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
  // "Was" = the bill's saved total (not the lines' sum — on a bill with copied lines that was the doubled amount).
  const wasTotal = saved ? saved.total : initialTotal;
  const changed = wasTotal !== null && Math.round(total) !== Math.round(wasTotal);
  const linesOff = saved && initialTotal !== null && Math.abs(initialTotal - saved.total) > 1;
  const creditAfter = saved && saved.customer && saved.paid > total + 0.5 ? saved.paid - total : 0;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[6px] animate-in fade-in duration-200" onClick={() => !saving && onClose()} />
      <div role="dialog" aria-label="Edit bill"
        className="relative flex max-h-[90vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)] animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-300">

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-7 pt-7">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Edit bill</p>
            <p className="mt-1 truncate font-mono text-[18px] font-semibold">{sale.date_created ? formatInvoiceId(saleId, sale.date_created) : `#${saleId}`}</p>
            <p className="text-[12.5px] text-muted-foreground">Change quantities or prices, add or remove items. Stock is adjusted when you save.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <X size={17} />
          </button>
        </div>

        {loading ? (
          <div className="space-y-3 px-7 py-8">
            {[0, 1, 2].map(i => <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted/60" />)}
          </div>
        ) : blockedReason ? (
          <div className="flex flex-col items-center px-8 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-600"><AlertTriangle size={22} /></span>
            <p className="mt-4 text-[15px] font-semibold">This bill can’t be edited</p>
            <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{blockedReason}</p>
            <button type="button" onClick={onClose} className="mt-6 h-10 rounded-full border border-border/70 px-5 text-[13px] font-medium hover:bg-muted">Close</button>
          </div>
        ) : (
          <>
            {/* Add product */}
            <div className="relative px-7 pt-5">
              <div className="relative">
                <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input placeholder="Add a product — search by name or barcode" value={searchTerm}
                  onChange={e => runSearch(e.target.value)} onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                  className="h-11 w-full rounded-full border border-border/70 bg-background pl-10 pr-4 text-[13.5px] outline-none focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]" />
              </div>
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-7 right-7 z-20 mt-2 max-h-64 overflow-y-auto rounded-2xl border border-border/60 bg-popover p-1.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]">
                  {searchResults.map(p => (
                    <button key={p.id} type="button" onClick={() => addProduct(p)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-muted">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Plus size={14} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                        <span className="block text-[11.5px] text-muted-foreground">{p.stock != null ? `${p.stock} in stock` : 'Product'}</span>
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums">Rs {rs(p.price)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Lines */}
            <div className="min-h-0 flex-1 overflow-y-auto px-7 py-4">
              {lines.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13px] text-muted-foreground">No items left — add a product above.</div>
              ) : (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/60">
                  {lines.map(l => {
                    const isWs = !!l.ws_carton_qty;
                    const bn = l.ws_box_name || 'box';
                    const cqty = l.ws_carton_qty ?? 1;
                    return (
                      <div key={l.key} className="group px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-[13.5px] font-medium">
                              {l.product_name}
                              {l.is_custom && <span className="rounded-full bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">Custom</span>}
                            </p>
                            {isWs ? (
                              <p className="mt-0.5 text-[11.5px] text-muted-foreground tabular-nums">{l.ws_cartons ?? 0} ctn × {cqty} + {l.ws_boxes ?? 0} {bn} = {l.quantity} {bn} · Rs {rs(l.price)}/{bn}</p>
                            ) : (
                              <label className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                                Rs
                                <input type="text" inputMode="decimal" title="Price each"
                                  className="w-20 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[12px] font-medium tabular-nums text-foreground outline-none transition hover:border-border focus:border-foreground/30 focus:bg-background"
                                  {...draftProps(`pr_${l.key}`, Math.round(l.price * 100) / 100, raw => setPrice(l.key, raw))} />
                                each
                              </label>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center rounded-full border border-border/70 p-0.5">
                            <button type="button" onClick={() => updateQty(l.key, -1)} aria-label="Less"
                              disabled={isWs ? (l.ws_cartons ?? 0) <= (l.ws_boxes ? 0 : 1) : l.quantity <= 1}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30"><Minus size={14} /></button>
                            <input type="text" inputMode={l.dec ? 'decimal' : 'numeric'} title={isWs ? 'Cartons' : 'Quantity'}
                              className="h-8 w-12 bg-transparent text-center text-[13.5px] font-semibold tabular-nums outline-none"
                              {...draftProps(`q_${l.key}`, isWs ? (l.ws_cartons ?? 0) : l.quantity, raw => setQty(l.key, raw))} />
                            <button type="button" onClick={() => updateQty(l.key, 1)} aria-label="More"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><Plus size={14} /></button>
                          </div>
                          {isWs && <span className="-ml-1 text-[11px] text-muted-foreground">ctn</span>}
                          <p className="w-24 shrink-0 text-right text-[13.5px] font-semibold tabular-nums">Rs {rs(l.price * l.quantity)}</p>
                          <button type="button" onClick={() => removeLine(l.key)} aria-label={`Remove ${l.product_name}`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground/50 transition hover:bg-rose-500/10 hover:text-rose-600">
                            <Trash2 size={14} />
                          </button>
                        </div>
                        {isWs && (
                          <div className="mt-2 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                            Loose {bn}s
                            <input type="text" value={l.ws_boxes ?? 0} onChange={e => setWsBoxes(l.key, e.target.value)} onFocus={e => e.currentTarget.select()}
                              className="h-7 w-12 rounded-lg border border-border/70 bg-background text-center text-[12px] font-semibold outline-none focus:border-foreground/30" />
                            of {cqty}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {editLoss > 0 && (
                <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-[12.5px]">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-rose-600" />
                  <div className="min-w-0 leading-relaxed">
                    <p className="font-semibold text-rose-700 dark:text-rose-400">This bill would lose Rs {rs(editLoss)}</p>
                    <p className="text-muted-foreground">{discountNum > 0 ? `Keep the discount at Rs ${rs(Math.max(0, Math.floor(discountNum - editLoss)))} or less to avoid a loss.` : 'These prices are lower than what the stock cost.'}</p>
                    {lossConfirm && <p className="mt-1 font-medium text-rose-700 dark:text-rose-400">Press “Save anyway” to keep it.</p>}
                  </div>
                </div>
              )}
            </div>

            {(linesOff || creditAfter > 0) && (
              <div className="space-y-2 px-7 pb-4">
                {linesOff && (
                  <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 text-[12.5px]">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                    <p className="leading-relaxed"><span className="font-semibold">The items add up to Rs {rs(initialTotal || 0)}, but this bill was saved as Rs {rs(saved.total)}.</span>{' '}
                      Some lines may be copies. Check each quantity against the real bill before saving — every change is recorded in the Activity log.</p>
                  </div>
                )}
                {creditAfter > 0 && (
                  <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 text-[12.5px]">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                    <p className="leading-relaxed"><span className="font-semibold">Rs {rs(saved.paid)} was already paid on this bill.</span>{' '}
                      With the new total, <span className="font-semibold">Rs {rs(creditAfter)}</span> becomes the customer's credit and comes off their next bill.
                      {creditConfirm && <span className="font-semibold"> Press save again if that is right.</span>}</p>
                  </div>
                )}
              </div>
            )}

            {/* Totals */}
            <div className="border-t border-border/50 px-7 py-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1.5 text-[13px]">
                  <div className="flex items-center gap-6"><span className="w-20 text-muted-foreground">Subtotal</span><span className="font-medium tabular-nums">Rs {rs(subtotal)}</span></div>
                  <label className="flex items-center gap-6">
                    <span className="w-20 text-muted-foreground">Discount</span>
                    <span className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11.5px] text-muted-foreground">Rs</span>
                      <input type="text" inputMode="decimal" value={discount} onChange={e => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))} onFocus={e => e.currentTarget.select()}
                        className="h-9 w-32 rounded-full border border-border/70 bg-background pl-8 pr-3 text-right text-[13px] font-medium tabular-nums outline-hidden focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.05]" />
                    </span>
                  </label>
                </div>
                <div className="text-right">
                  <p className="text-[12px] text-muted-foreground">{changed ? <>Was <span className="line-through tabular-nums">Rs {rs(wasTotal || 0)}</span></> : 'New total'}</p>
                  <p className="text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums"><span className="mr-1 text-[16px] font-normal opacity-50">Rs</span>{rs(total)}</p>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button type="button" onClick={onClose} disabled={saving} className="h-11 rounded-full px-5 text-[14px] font-medium text-muted-foreground hover:bg-muted">Cancel</button>
                <button type="button" onClick={handleSave} disabled={saving || lines.length === 0}
                  className={cn('inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-semibold transition active:scale-[0.98] disabled:opacity-40',
                    lossConfirm && editLoss > 0 ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-foreground text-background')}>
                  {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  {lossConfirm && editLoss > 0 ? 'Save anyway' : creditConfirm && creditAfter > 0 ? `Save — Rs ${rs(creditAfter)} becomes credit` : 'Save changes'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
