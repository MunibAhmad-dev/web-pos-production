// The desktop's renderer/lib/utils: same names, so the desktop screens read the same here.
export { cn } from '@/lib/utils';
export { formatInvoiceId } from '@/utils/receipt';

const DECIMAL_UNITS = new Set(['kg', 'g', 'gram', 'feet', 'ft', 'litre', 'liter', 'l', 'ml', 'metre', 'meter', 'm']);
const isDecimal = (u) => !!u && DECIMAL_UNITS.has(String(u).toLowerCase().trim());
/** True when a product can be bought in parts of a unit (kg, feet, litre…). */
export const isDecimalUnit = (unitType, unit) => isDecimal(unitType) || isDecimal(unit);

export function formatPurchaseRef(id, dateString) {
  const d = dateString ? new Date(dateString) : new Date();
  const date = Number.isNaN(d.getTime()) ? new Date() : d;
  const year = date.getFullYear();
  const dayOfYear = Math.floor((date.getTime() - new Date(year, 0, 0).getTime()) / 86400000);
  const n = Number(id); const raw = Number.isFinite(n) ? String(Math.max(0, Math.trunc(n))) : String(id ?? '').trim();
  return `PO-${year}${dayOfYear}-${(raw.length > 6 ? raw.slice(-6) : raw) || '0'}`;
}
