// The balance sheet on A4, for printing and PDF.
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rs = (n) => `${n < -0.5 ? '−' : ''}Rs ${Math.abs(Math.round(n)).toLocaleString('en-PK')}`;
const row = ([label, value, kind = '']) => `<tr class="${kind}"><td>${esc(label)}</td><td class="r">${rs(value)}</td></tr>`;
const block = (title, rows) => `<h2>${esc(title)}</h2><table>${rows.map(row).join('')}</table>`;

export function balancePaper({ shop, period, printed, note, accounts, cash, data, assets, equity, capital, capitalLabel, gross }) {
  const own = block('What you own', [['Cash and bank', cash], ...accounts.map((a) => [a.name, Number(a.current_balance) || 0, 'sub']), ['Customers owe you', data.receivables], ['Stock, at what you paid', data.inventoryValue], ['Total assets', assets, 'total']]);
  const owe = block('What you owe, and what is yours', [['Owed to vendors', data.payables], ['Profit this period', data.netProfit], [capitalLabel, capital], ['Your equity', equity, 'strong'], ['Liabilities and equity', data.payables + equity, 'total']]);
  const profit = block('Profit and loss', [['Sales, after returns', data.revenue], ['Cost of goods sold', -data.cogs], ['Gross profit', gross, 'strong'], ['Running expenses', -data.expenses], [data.netProfit < 0 ? 'Net loss' : 'Net profit', data.netProfit, 'total']]);
  const paid = data.paymentStats.length ? block('How customers paid', data.paymentStats.map((p) => [`${p.payment_method} (${p.count})`, p.revenue])) : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Balance sheet ${esc(period)}</title><style>
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;width:210mm;padding:14mm;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111}
    h1{font-size:21px;margin:0}.meta{margin:4px 0 0;color:#555}.net{margin:16px 0 4px;padding:12px 14px;border:1px solid #d9d9d9;border-radius:6px;display:flex;justify-content:space-between;align-items:baseline}.net b{font-size:22px}
    .cols{display:flex;gap:10mm}.cols>div{flex:1;min-width:0}h2{font-size:13px;margin:18px 0 4px;padding-bottom:5px;border-bottom:2px solid #111}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #ececec}
    .r{text-align:right;white-space:nowrap}.sub td{color:#666;font-size:11px;padding:3px 0 3px 10px;border:0}.sub .r{padding-left:0}.strong td{font-weight:700}.total td{font-weight:700;font-size:13px;border-top:1px solid #111;border-bottom:0}tr{page-break-inside:avoid}.note{margin-top:18px;color:#666;font-size:10.5px}
  </style></head><body><h1>${esc(shop)}</h1><p class="meta">Balance sheet, ${esc(period)}. Printed ${esc(printed)}.</p>
  <div class="net"><span>Net worth</span><b>${rs(equity)}</b></div><div class="cols"><div>${own}</div><div>${owe}</div></div><div class="cols"><div>${profit}</div><div>${paid}</div></div>${note ? `<p class="note">${esc(note)}</p>` : ''}</body></html>`;
}
