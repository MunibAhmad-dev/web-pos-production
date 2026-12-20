import { rs2 } from '@/components/sales/pos/lines';
import { localStamp } from '@/lib/customerAccount';
import { savePdf } from '@/lib/pdf';
import { amountText, perUnit, pnum, stockCost, stockState } from './info';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COLOR = { ok: '#166534', low: '#92400e', out: '#b91c1c', oversold: '#b91c1c' };

export function stockReportHtml(rows, { storeName, threshold, title }) {
  const st = rows.map((p) => stockState(p, threshold));
  const count = (k) => st.filter((s) => s.state === k).length.toLocaleString('en-PK');
  const body = rows.map((p, i) => `<tr><td class="n">${i + 1}</td><td>${esc(p.name) || 'No name'}</td><td>${esc(p.category)}</td><td>${esc(p.barcode)}</td>
    <td class="r" style="color:${COLOR[st[i].state]};font-weight:700">${st[i].state === 'oversold' ? esc(st[i].text) : esc(amountText(p, p.stock))}</td>
    <td class="r">${pnum(p.purchase_price) > 0 ? `${rs2(p.purchase_price)} <i>${perUnit(p)}</i>` : ''}</td><td class="r">${rs2(p.price)} <i>${perUnit(p)}</i></td><td class="r">${rs2(Math.round(stockCost(p)))}</td><td class="count"></td></tr>`).join('');
  return `<!DOCTYPE html><meta charset="utf-8"><style>*{box-sizing:border-box}.sr{padding:34px 38px 24px;font-family:Arial,sans-serif;font-size:10.5px;color:#0c1730}.sr h1{font-size:18px;margin:0}.sr p{margin:3px 0 14px;color:#5b6475}.sr table{width:100%;border-collapse:collapse}
    .sr th{text-align:left;padding:7px 8px;border-bottom:2px solid #0c1730;font-size:10px}.sr td{padding:6px 8px;border-bottom:1px solid #e3e7ee}.sr tr{page-break-inside:avoid}.sr .r{text-align:right;white-space:nowrap}.sr .n{color:#8a93a5}.sr i{font-style:normal;color:#8a93a5}
    .sr .count{width:70px;border-left:1px solid #e3e7ee}.sr .sum{display:flex;gap:30px;margin:0 0 14px}.sr .sum b{display:block;font-size:15px;margin-top:2px}</style>
    <div class="sr"><h1>${esc(storeName)}</h1><p>${esc(title)}, ${new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    <div class="sum"><span>Products<b>${rows.length.toLocaleString('en-PK')}</b></span><span>Running low<b>${count('low')}</b></span><span>Out of stock<b>${(st.filter((s) => s.state === 'out' || s.state === 'oversold').length).toLocaleString('en-PK')}</b></span><span>Stock at cost<b>${rs2(Math.round(rows.reduce((s, p) => s + stockCost(p), 0)))}</b></span></div>
    <table><thead><tr><th></th><th>Product</th><th>Category</th><th>Barcode</th><th class="r">Stock</th><th class="r">Cost</th><th class="r">Price</th><th class="r">Worth</th><th>Counted</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export const downloadStockReport = (rows, opts) => savePdf(stockReportHtml(rows, opts), `Stock-${localStamp().slice(0, 10)}.pdf`, { landscape: true });
