// One rule for stock levels, used by the Dashboard and Inventory so their counts always agree:
//   out of stock = nothing left to sell (0, or below 0 = oversold — counted inside "out")
//   low          = 1 up to the shop's low-stock level (inclusive — "at or below N")
export const stockLevel = (p, threshold) => {
  const s = Number(p?.stock) || 0;
  if (s <= 0) return 'out';
  if (s <= threshold) return 'low';
  return 'ok';
};
export function countStockLevels(products = [], threshold = 5) {
  let low = 0, out = 0, oversold = 0;
  for (const p of products) {
    const lv = stockLevel(p, threshold);
    if (lv === 'low') low++;
    else if (lv === 'out') { out++; if ((Number(p?.stock) || 0) < 0) oversold++; }
  }
  return { low, out, oversold };
}
