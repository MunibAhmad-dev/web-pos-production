import { useMemo } from 'react';
import { useModuleSettings } from '@/hooks/useModuleSettings';

// The desktop's module names for this shop's switches.
export function useModules() {
  const { modules: m } = useModuleSettings();
  return useMemo(() => ({
    modules: {
      bakery: m.bakery_module_enabled, accounting: m.accounting_module_enabled, dryFruits: m.dry_fruits_module_enabled, pharmacy: m.pharmacy_module_enabled,
      wholesale: m.wholesale_module_enabled, mobile: m.mobile_module_enabled, laptop: m.laptop_module_enabled, clothing: m.clothing_module_enabled,
      electronics: m.electronics_module_enabled, accessories: m.accessories_module_enabled, grocery: m.grocery_module_enabled, paint: m.paint_module_enabled,
      attendance: m.attendance_module_enabled,
    },
  }), [m]);
}
