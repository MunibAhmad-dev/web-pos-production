import { useEffect, useMemo } from 'react';
import { buildSaleLookups, computeWindow } from '@/lib/salesMath';
import { useDataStore } from '@/store/dataStore';
import { WINDOW_DAYS } from '@/store/idb';

/** What each product sold after returns, by product id: { qty, revenue, profit }. Periods count today. */
export function useSold(period) {
  const { list, historyLoaded, ensureFullHistory } = useDataStore();
  const needsMore = !historyLoaded && (period === 'all' || Number(period) > WINDOW_DAYS);
  useEffect(() => { if (needsMore) ensureFullHistory?.(); }, [needsMore, ensureFullHistory]);
  const sales = list('sale'); const items = list('sale_item'); const returns = list('sale_return'); const returnItems = list('sale_return_item');
  const sold = useMemo(() => {
    const end = new Date(); const start = period === 'all' ? new Date(0) : new Date(end.getFullYear(), end.getMonth(), end.getDate() - Number(period) + 1);
    return computeWindow({ start, end, sales, expenses: [], byHour: false, ...buildSaleLookups(items, returns, returnItems) }).productSales;
  }, [period, sales, items, returns, returnItems]);
  return { sold, needsMore };
}
