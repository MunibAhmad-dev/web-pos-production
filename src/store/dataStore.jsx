import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import cloudApi from '../api/cloudClient';
import { pushEvents, nextId } from '../api/syncClient';
import { registerInvoiceNumber, registerShopSettings } from '../utils/receipt';
import { activityFor } from '@/lib/activity';
import {
  openPosDB, idbPutMany, idbDeleteMany, idbReplaceAll, idbGetAll, idbGetSince, idbGetBefore, idbGetSaleItems,
  idbClearAll, getIdbMeta, setIdbMeta,
  WINDOWED_TYPES, WINDOW_DAYS, idbGetSinceLoose, DB_VERSION } from './idb';

const DataStoreContext = createContext(null);

// Plural export key → singular entity_type (matches POST /api/sync)
const PLURAL_TO_SINGULAR = {
  products:              'product',
  customers:             'customer',
  vendors:               'vendor',
  employees:             'employee',
  employee_advances:     'employee_advance',
  sales:                 'sale',
  sale_items:            'sale_item',
  sale_returns:          'sale_return',
  sale_return_items:     'sale_return_item',
  purchases:             'purchase',
  purchase_items:        'purchase_item',
  inventory_batches:     'inventory_batch',
  purchase_returns:      'purchase_return',
  purchase_return_items: 'purchase_return_item',
  stock_adjustments:     'stock_adjustment',
  customer_payments:     'customer_payment',
  vendor_payments:       'vendor_payment',
  expenses:              'expense',
  accounts:              'account',
  account_txns:          'account_txn',
  registers:             'register',
  financial_transactions:'financial_transaction',
  warranty_claims:       'warranty_claim',
  vendor_khatas:          'vendor_khata',
  vendor_khata_payments:  'vendor_khata_payment',
  customer_khatas:        'customer_khata',
  customer_khata_payments:'customer_khata_payment',
  payment_reminders:      'payment_reminder',
  attendances:            'attendance',
  godown_entries:         'godown_entry',
  repair_jobs:            'repair_job',
  // Shop settings synced from the desktop (module switches, store name…) — pages read list('settings').
  settings:               'settings',
  // Names used by the newer cloud export (desktop table names).
  customer_khata:         'customer_khata',
  vendor_khata:           'vendor_khata',
  product_batches:        'product_batch',
  activity_log:           'activity_log',
  vendor_cheques:         'vendor_cheque',
  customer_locations:        'customer_location',
  customer_location_members: 'customer_location_member',
  entity_history:            'entity_history',
  // Distribution module: orders, route money, partners and customers' own prices.
  dms_companies: 'dms_company', dms_orders: 'dms_order', dms_recoveries: 'dms_recovery', dms_partnerships: 'dms_partnership', dms_partner_drawings: 'dms_partner_drawing',
  customer_product_prices: 'customer_product_price',
};
const ENTITY_TYPES = Object.values(PLURAL_TO_SINGULAR);

const FULL_RESYNC_INTERVAL_MS = 10 * 60 * 1000; // 10 min
const FULL_HISTORY_MAX_SALES = 50_000;            // up to this many bills, all history is kept in memory
const INCREMENTAL_REFRESH_MS  = 45 * 1000;       // 45 s

// ── Helpers ───────────────────────────────────────────────────────────────────

function windowCutoff() {
  return new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
}

function emptyCollections() {
  const s = {};
  for (const t of ENTITY_TYPES) s[t] = new Map();
  return s;
}

/** Migrate and remove any old localStorage cache keys from the previous implementation. */
function cleanLegacyCache() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('pos_cache_v1_') || key.startsWith('pos_cache_ts_v1_')) {
        localStorage.removeItem(key);
      }
    }
  } catch {}
}

// ── Context provider ──────────────────────────────────────────────────────────

export function DataStoreProvider({ children }) {
  const [collections, setCollections] = useState(emptyCollections);
  const collectionsRef = useRef(emptyCollections());
  useEffect(() => { collectionsRef.current = collections; }, [collections]);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [loading, setLoading]           = useState(false);
  const lastSyncRef = useRef(null);
  const persistRef = useRef(null);   // background save of the full export into IDB
  const historyRef = useRef(null);   // ensureFullHistory() in flight / done
  const ensureFullHistoryRef = useRef(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Clean up legacy localStorage cache on first mount
  useEffect(() => { cleanLegacyCache(); }, []);

  // ── Apply helpers ─────────────────────────────────────────────────────────

  /**
   * Hydrate React state from a raw export payload.
   * Catalog types: load fully.
   * Windowed types: only load records within the recent time window.
   */
  const applyExportWindowed = useCallback((exportData) => {
    const cutoff = windowCutoff();
    setCollections(() => {
      const next = emptyCollections();
      for (const [plural, singular] of Object.entries(PLURAL_TO_SINGULAR)) {
        const rows = exportData[plural];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          if (row?.id == null) continue;
          if (WINDOWED_TYPES.has(singular) && row.date_created && row.date_created < cutoff) continue;
          next[singular].set(String(row.id), row);
        }
      }
      return next;
    });
  }, []);

  /** Merge incremental pull-data changes (upserts + deletes) into React state. */
  const applyIncoming = useCallback((byEntityType, deletedByType) => {
    if (!byEntityType && !deletedByType) return;
    setCollections((prev) => {
      const next = { ...prev };
      for (const [entityType, ids] of Object.entries(deletedByType || {})) {
        if (!ENTITY_TYPES.includes(entityType) || !Array.isArray(ids)) continue;
        const map = new Map(next[entityType]);
        for (const id of ids) map.delete(String(id));
        next[entityType] = map;
      }
      for (const [entityType, rows] of Object.entries(byEntityType || {})) {
        if (!ENTITY_TYPES.includes(entityType) || !Array.isArray(rows)) continue;
        const map = new Map(next[entityType]);
        for (const row of rows) {
          if (row?.id == null) continue;
          map.set(String(row.id), row);
        }
        next[entityType] = map;
      }
      return next;
    });
  }, []);

  /** Load windowed slice from IDB into React state (used on cached startup). */
  const hydrateFromIdb = useCallback(async (db) => {
    const cutoff = windowCutoff();
    const next   = emptyCollections();
    await Promise.all(
      Object.entries(PLURAL_TO_SINGULAR).map(async ([, singular]) => {
        if (singular === 'sale_item') return; // loaded below, by the windowed sales' ids
        try {
          const rows = !WINDOWED_TYPES.has(singular) ? await idbGetAll(db, singular)
            : singular === 'sale' ? await idbGetSince(db, singular, cutoff)
              : await idbGetSinceLoose(db, singular, cutoff);
          for (const row of rows) {
            if (row?.id == null) continue;
            next[singular].set(String(row.id), row);
          }
        } catch {} // skip store on error
      })
    );
    // Items belong to their sale: desktop rows carry created_at (not date_created), so a date
    // filter dropped them all after a reload — load every item of the sales in the window.
    try {
      const items = await idbGetSaleItems(db, new Set(next.sale.keys()));
      for (const row of items) if (row?.id != null) next.sale_item.set(String(row.id), row);
    } catch {} // skip on error
    setCollections(next);
  }, []);

  /** Write a full export payload to IDB in the background. */
  const persistExportToIdb = useCallback(async (exportData) => {
    try {
      const db = await openPosDB();
      for (const [plural, singular] of Object.entries(PLURAL_TO_SINGULAR)) {
        const rows = exportData[plural];
        if (!Array.isArray(rows)) continue;
        await idbReplaceAll(db, singular, rows.filter(r => r?.id != null)).catch(() => {});
      }
    } catch {} // IDB unavailable (e.g. private browsing) — continue
  }, []);

  /** Write incremental changes (upserts + deletes) to IDB in the background. */
  const persistIncomingToIdb = useCallback(async (byEntityType, deletedByType) => {
    try {
      const db = await openPosDB();
      for (const [entityType, ids] of Object.entries(deletedByType || {})) {
        if (!ENTITY_TYPES.includes(entityType) || !Array.isArray(ids) || !ids.length) continue;
        await idbDeleteMany(db, entityType, ids).catch(() => {});
      }
      for (const [entityType, rows] of Object.entries(byEntityType || {})) {
        if (!ENTITY_TYPES.includes(entityType) || !Array.isArray(rows) || !rows.length) continue;
        await idbPutMany(db, entityType, rows.map(r => ({ ...r, id: String(r.id) }))).catch(() => {});
      }
    } catch {}
  }, []);

  /**
   * Pull every change since the cursor. The server caps a page at 3000 events and
   * signals hasMore — jumping straight to "now" after one page silently dropped the rest.
   */
  const pullSince = useCallback(async (meta) => {
    let params = meta?.lastId != null ? { sinceId: meta.lastId } : { since: meta?.savedAt };
    let lastId = meta?.lastId ?? null;
    let pulledAt = null;
    for (let page = 0; page < 200; page++) {
      const { data } = await cloudApi.get('/instances/pull-data', { params });
      if (data?.data || data?.deleted) {
        applyIncoming(data.data, data.deleted);
        void persistIncomingToIdb(data.data, data.deleted);
      }
      pulledAt = pulledAt || data?.pulled_at || new Date().toISOString();
      // An empty date-based page reports lastId 0 — adopting it would make the next pull re-fetch all history.
      if (Number(data?.lastId) > Number(lastId || 0)) lastId = Number(data.lastId);
      if (!data?.hasMore || data?.lastId == null) break;
      params = { sinceId: data.lastId };
    }
    const next = { savedAt: pulledAt || new Date().toISOString(), lastId, schema: meta?.schema ?? lastSyncRef.current?.schema, salesCount: meta?.salesCount ?? lastSyncRef.current?.salesCount };
    lastSyncRef.current = next;
    setIdbMeta(next);
  }, [applyIncoming, persistIncomingToIdb]);

  // ── bootstrap ─────────────────────────────────────────────────────────────
  //   force=false (default): try IDB cache first
  //   force=true:  full network export (periodic resync, ignores cache)

  const bootstrap = useCallback(async ({ force = false } = {}) => {
    setLoading(true);
    try {
      // ── 1. Try IDB cache (skip on forced resync) ──
      if (!force) {
        const meta = getIdbMeta();
        // A saved copy made by an older version lacks the record types added since (e.g. the activity
        // log) — download fresh once instead of starting from it.
        if (meta?.savedAt && Number(meta.schema || 0) >= DB_VERSION) {
          try {
            const db = await openPosDB();
            await hydrateFromIdb(db);
            lastSyncRef.current = meta;
            setBootstrapped(true);
            setLoading(false);
            // Shops of normal size get every old record in memory too, so all-time numbers (invoices,
            // customer histories, balance sheet) match the desktop. Very large shops keep the 60-day window.
            if (Number(meta.salesCount ?? Infinity) <= FULL_HISTORY_MAX_SALES) setTimeout(() => { ensureFullHistoryRef.current?.(); }, 1500);

            // Background catch-up — fire and forget
            void pullSince(meta).catch(() => {});
            return;
          } catch {} // IDB read failed — fall through to network
        }
      }

      // ── 2. Full network export ──
      const { data: exportData } = await cloudApi.get('/instances/export');
      const savedAt = exportData.exported_at || new Date().toISOString();

      applyExportWindowed(exportData);
      const salesCount = Array.isArray(exportData.sales) ? exportData.sales.length : null;
      lastSyncRef.current = { savedAt, lastId: null, schema: DB_VERSION, salesCount };
      setIdbMeta({ savedAt, lastId: null, schema: DB_VERSION, salesCount });
      setBootstrapped(true);

      // Write everything to IDB in background (doesn't block the UI)
      persistRef.current = persistExportToIdb(exportData);
      historyRef.current = null; setHistoryLoaded(false);
      if (salesCount != null && salesCount <= FULL_HISTORY_MAX_SALES) setTimeout(() => { ensureFullHistoryRef.current?.(); }, 1500);

    } finally {
      setLoading(false);
    }
  }, [applyExportWindowed, hydrateFromIdb, persistExportToIdb, pullSince]);

  // ── incremental refresh ── every 45 s + window focus
  const refresh = useCallback(async () => {
    if (!lastSyncRef.current) return;
    await pullSince(lastSyncRef.current);
  }, [pullSince]);

  useEffect(() => {
    if (!bootstrapped) return undefined;
    const incTimer  = setInterval(() => refresh().catch(() => {}), INCREMENTAL_REFRESH_MS);
    const fullTimer = setInterval(() => bootstrap({ force: true }).catch(() => {}), FULL_RESYNC_INTERVAL_MS);
    const onFocus   = () => refresh().catch(() => {});
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(incTimer);
      clearInterval(fullTimer);
      window.removeEventListener('focus', onFocus);
    };
  }, [bootstrapped, refresh, bootstrap]);

  // ── on-demand older records ───────────────────────────────────────────────

  /**
   * Load up to `limit` sales (and their items) created before `before` from IDB,
   * and merge them into the in-memory store.
   * Returns the count of sales loaded (0 = no more older records).
   */
  const loadOlderSales = useCallback(async (before, limit = 100) => {
    try {
      const db         = await openPosDB();
      const olderSales = await idbGetBefore(db, 'sale', before, limit);
      if (!olderSales.length) return 0;

      const saleIds   = new Set(olderSales.map(s => String(s.id)));
      const olderItems = await idbGetSaleItems(db, saleIds);

      setCollections(prev => {
        const saleMap = new Map(prev.sale);
        const itemMap = new Map(prev.sale_item);
        for (const s of olderSales) saleMap.set(String(s.id), s);
        for (const i of olderItems) itemMap.set(String(i.id), i);
        return { ...prev, sale: saleMap, sale_item: itemMap };
      });

      return olderSales.length;
    } catch { return 0; }
  }, []);

  /**
   * Bring every older record (bills, lines, returns, expenses… beyond the 60-day window kept in
   * memory) into the store, for pages that show all-time or long-period totals — Balance Sheet,
   * Reports for a year / custom range. Reads the browser's saved copy (IDB); records already in
   * memory are newer and are never overwritten. Falls back to a fresh download if IDB is empty.
   */
  const ensureFullHistory = useCallback(() => {
    if (historyRef.current) return historyRef.current;
    historyRef.current = (async () => {
      try { await persistRef.current; } catch { /* ignore */ }
      const loaded = {};
      try {
        const db = await openPosDB();
        for (const t of WINDOWED_TYPES) loaded[t] = await idbGetAll(db, t).catch(() => []);
      } catch { /* IDB unavailable */ }
      if (!Object.values(loaded).some((rows) => rows?.length)) {
        try {
          const { data } = await cloudApi.get('/instances/export');
          for (const [plural, singular] of Object.entries(PLURAL_TO_SINGULAR)) if (WINDOWED_TYPES.has(singular) && Array.isArray(data[plural])) loaded[singular] = data[plural];
        } catch { /* offline — keep what we have */ }
      }
      setCollections((prev) => {
        const next = { ...prev };
        for (const [t, rows] of Object.entries(loaded)) {
          if (!rows?.length) continue;
          const m = new Map(prev[t]);
          for (const r of rows) if (r?.id != null && !m.has(String(r.id))) m.set(String(r.id), r);
          next[t] = m;
        }
        return next;
      });
      setHistoryLoaded(true);
    })();
    return historyRef.current;
  }, []);
  ensureFullHistoryRef.current = ensureFullHistory;

  // ── local optimistic mutations ────────────────────────────────────────────

  const applyLocal = useCallback((entityType, operation, payload) => {
    setCollections((prev) => {
      const map = new Map(prev[entityType]);
      const key = String(payload.id);
      if (operation === 'delete') map.delete(key);
      else map.set(key, payload);
      return { ...prev, [entityType]: map };
    });
  }, []);

  // Record what was just done here in the shared activity log (fire-and-forget — never blocks or undoes the change).
  const logActivity = useCallback((changes) => {
    try {
      const rows = activityFor(changes, (t, id) => collectionsRef.current[t]?.get(String(id)), nextId);
      if (!rows.length) return;
      for (const r of rows) applyLocal('activity_log', 'create', r);
      void pushEvents(rows.map(r => ({ entity_type: 'activity_log', operation: 'create', payload: r, local_id: r.id }))).catch(() => {});
      void openPosDB().then(db => idbPutMany(db, 'activity_log', rows.map(r => ({ ...r, id: String(r.id) })))).catch(() => {});
    } catch { /* logging must never break the user's action */ }
  }, [applyLocal]);

  const pushEntity = useCallback(
    async (entityType, operation, payload) => {
      const final = payload.id != null ? payload : { ...payload, id: nextId() };
      const snapshot = collectionsRef.current[entityType]?.get(String(final.id));
      applyLocal(entityType, operation, final);
      try {
        const res = await pushEvents([{ entity_type: entityType, operation, payload: final, local_id: final.id }]);
        const itemErr = res?.results?.find?.(r => r && r.success === false);
        if (itemErr) throw new Error(itemErr.error || 'Cloud rejected the change');
        // Persist to IDB so it survives a refresh (a delete must be removed, not re-stored)
        void openPosDB().then(db => operation === 'delete'
          ? idbDeleteMany(db, entityType, [final.id])
          : idbPutMany(db, entityType, [{ ...final, id: String(final.id) }])).catch(() => {});
        logActivity([{ entityType, operation, payload: final, before: snapshot }]);
      } catch (err) {
        // Restore previous state on error — don't delete entities that already existed
        if (snapshot != null) applyLocal(entityType, 'update', snapshot);
        else applyLocal(entityType, 'delete', final);
        throw err;
      }
      return final;
    },
    [applyLocal, logActivity]
  );

  const pushBatch = useCallback(
    async (events) => {
      const prepared = events.map(e => ({
        entityType: e.entityType,
        operation:  e.operation,
        payload:    e.payload.id != null ? e.payload : { ...e.payload, id: nextId() },
      }));
      const snapshots = prepared.map(e => collectionsRef.current[e.entityType]?.get(String(e.payload.id)));
      for (const e of prepared) applyLocal(e.entityType, e.operation, e.payload);
      try {
        const res = await pushEvents(
          prepared.map(e => ({ entity_type: e.entityType, operation: e.operation, payload: e.payload, local_id: e.payload.id }))
        );
        const itemErr = res?.results?.find?.(r => r && r.success === false);
        if (itemErr) throw new Error(itemErr.error || 'Cloud rejected part of the change');
        void openPosDB().then(db =>
          Promise.all(prepared.map(e => (e.operation === 'delete'
            ? idbDeleteMany(db, e.entityType, [e.payload.id])
            : idbPutMany(db, e.entityType, [{ ...e.payload, id: String(e.payload.id) }])).catch(() => {})))
        ).catch(() => {});
        logActivity(prepared.map((e, i) => ({ ...e, before: snapshots[i] })));
      } catch (err) {
        for (let i = 0; i < prepared.length; i++) {
          const snapshot = snapshots[i];
          if (snapshot != null) applyLocal(prepared[i].entityType, 'update', snapshot);
          else applyLocal(prepared[i].entityType, 'delete', prepared[i].payload);
        }
        throw err;
      }
      return prepared.map(e => e.payload);
    },
    [applyLocal, logActivity]
  );

  const list = useCallback((entityType) => listOf(collections[entityType]), [collections]);
  // Bill numbers for formatInvoiceId everywhere (bills made on any PC or here). Done while rendering, before the
  // pages draw: in an effect they came one step late, and pages kept showing the record's id as the bill number.
  useMemo(() => {
    for (const s of collections.sale?.values() || []) if (s?.invoice_no != null) registerInvoiceNumber(s.id, s.invoice_no);
  }, [collections.sale]);
  // Shop settings for printed bills (name, address, footer, logo… as set on the desktop).
  useMemo(() => { registerShopSettings([...(collections.settings?.values() || [])][0] || null); }, [collections.settings]);
  const get  = useCallback((entityType, id) => collections[entityType]?.get(String(id)), [collections]);

  return (
    <DataStoreContext.Provider value={{
      collections, bootstrapped, loading,
      bootstrap, refresh,
      pushEntity, pushBatch,
      list, get, nextId,
      loadOlderSales, ensureFullHistory, historyLoaded,
    }}>
      {children}
    </DataStoreContext.Provider>
  );
}

/**
 * The rows of one collection. The same array comes back until that collection changes, so a page's
 * useMemo really is skipped while typing or opening a window. Never sort or push to it: copy it first.
 */
const NONE = [];
const arrays = new WeakMap();
function listOf(map) {
  if (!map) return NONE;
  if (!arrays.has(map)) arrays.set(map, Array.from(map.values()));
  return arrays.get(map);
}

export function useDataStore() {
  const ctx = useContext(DataStoreContext);
  if (!ctx) throw new Error('useDataStore must be used within DataStoreProvider');
  return ctx;
}

/** Called on logout — wipes IDB and the sync cursor. */
export async function clearDataCache() {
  await idbClearAll();
}
