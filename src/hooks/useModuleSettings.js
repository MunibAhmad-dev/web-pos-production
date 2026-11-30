import { useCallback, useMemo, useState } from 'react';
import { useDataStore } from '../store/dataStore';

// Module switches are shop-wide, like on the desktop: they live in the shop's synced settings, so a
// module turned on here appears on every counter PC (and the other way round). The browser copy is
// only a fallback for a shop whose settings haven't synced yet.
const KEY = 'pos_module_settings';
const DEFAULTS = {
  bakery_module_enabled: false,
  dry_fruits_module_enabled: false,
  pharmacy_module_enabled: false,
  electronics_module_enabled: false,
  mobile_module_enabled: false,
  laptop_module_enabled: false,
  accessories_module_enabled: false,
  clothing_module_enabled: false,
  restaurant_module_enabled: false,
  grocery_module_enabled: false,
  paint_module_enabled: false,
  accounting_module_enabled: false,
  wholesale_module_enabled: false,
  warranty_module_enabled: false,
  dms_module_enabled: false,
  urdu_module_enabled: false,
  attendance_module_enabled: false,
  product_images_enabled: false,
};

function loadLocal() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}
const truthy = (v) => v === true || Number(v) === 1;
let lastShop = null; // latest synced settings seen by the hook — for getModuleSettings() outside React
const merge = (local, shop) => {
  const out = { ...local };
  if (shop) for (const k of Object.keys(DEFAULTS)) if (k in shop) out[k] = truthy(shop[k]);
  return out;
};

export function useModuleSettings() {
  const { list, pushEntity } = useDataStore();
  const [local, setLocal] = useState(loadLocal);
  const shop = (() => { try { return list('settings')?.[0] || null; } catch { return null; } })();

  if (shop) lastShop = shop;
  const modules = useMemo(() => merge(local, shop), [local, shop]);

  const set = useCallback((key, value) => {
    setLocal((prev) => { const next = { ...prev, [key]: !!value }; try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ } return next; });
    // Shop-wide: send the change with the shop's settings (the desktop merges module switches from it).
    const row = shop || { id: 1 };
    pushEntity?.('settings', 'update', { ...row, id: row.id ?? 1, [key]: value ? 1 : 0 }).catch(() => {});
  }, [shop, pushEntity]);

  const toggle = useCallback((key) => set(key, !modules[key]), [set, modules]);

  return { modules, toggle, set };
}

export function getModuleSettings() {
  return merge(loadLocal(), lastShop);
}
