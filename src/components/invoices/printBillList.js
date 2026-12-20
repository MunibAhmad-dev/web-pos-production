import { printHtml } from '@/utils/receipt';
import { netOf, stateWord } from './parts';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const money = (n) => Math.round(n).toLocaleString('en-PK');
/** What the shop kept: payments without the cash given back on returns. */
const paidOf = (r) => Math.max(0, r.paid - r.refunded);
const day = (raw) => String(raw || '').slice(0, 10);

/** The listed bills on A4, same columns as the desktop's PDF list. The browser's print window can also save it as a PDF. */
export function printBillList(rows, { storeName, label }) {
  const live = rows.filter((r) => r.state !== 'cancelled' && r.state !== 'returned');
  const sum = (a, f) => money(a.reduce((t, r) => t + f(r), 0));
  printHtml(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bills</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:10.5px;color:#111;margin:0}h1{font-size:17px;margin:0}.sub{color:#555;margin:3px 0 12px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e5e5e5;padding:5px;text-align:left}th{background:#f4f4f5;font-size:10px}tr{break-inside:avoid}.r{text-align:right;white-space:nowrap}.total td{font-weight:700;border-top:2px solid #111}</style></head><body>
    <h1>${esc(storeName)}</h1><div class="sub">${esc(label)}, ${rows.length.toLocaleString('en-PK')} bill${rows.length === 1 ? '' : 's'}. Printed ${esc(new Date().toLocaleString('en-PK'))}</div>
    <table><thead><tr><th>Date</th><th>Bill</th><th>Customer or supplier</th><th>Status</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Still owed</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(day(r.date))}</td><td>${esc(r.no)}</td><td>${esc(r.party)}</td><td>${esc(stateWord(r.state))}</td><td class="r">${money(netOf(r))}</td><td class="r">${money(paidOf(r))}</td><td class="r">${money(r.remaining)}</td></tr>`).join('')}
    <tr class="total"><td colspan="4">Total, without cancelled and returned bills</td><td class="r">${sum(live, netOf)}</td><td class="r">${sum(live, paidOf)}</td><td class="r">${sum(rows, (r) => r.remaining)}</td></tr>
    </tbody></table></body></html>`);
}
