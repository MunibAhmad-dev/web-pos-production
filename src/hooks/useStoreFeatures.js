import { useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useModuleSettings } from './useModuleSettings';

/**
 * Which optional modules this shop uses. Read from the settings the desktop app syncs, so the
 * web sidebar shows the same module sections as the counter PC; the browser's own module
 * toggles (Settings → Modules on the web) can switch a module on as well.
 */
function localFbrEnabled() {
  try { return !!JSON.parse(localStorage.getItem('pos_fbr_settings') || '{}').fbr_enabled; } catch { return false; }
}

export function useStoreFeatures() {
  const { list } = useDataStore();
  const { modules } = useModuleSettings();
  return useMemo(() => {
    let s = {};
    try { s = list('settings')?.[0] || {}; } catch { s = {}; }
    // modules already prefers the shop's synced switches over the browser copy
    const on = (key) => (key in modules ? !!modules[key] : (Number(s[key]) === 1 || s[key] === true));
    return {
      wholesale: on('wholesale_module_enabled'),
      mobile: on('mobile_module_enabled'),
      pharmacy: on('pharmacy_module_enabled'),
      dms: on('dms_module_enabled'),
      warranty: on('warranty_module_enabled'),
      fbr: on('fbr_enabled') || localFbrEnabled(),
    };
  }, [list, modules]);
}
