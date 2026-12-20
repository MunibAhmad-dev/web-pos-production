import { rs2 } from '@/components/sales/pos/lines';
import { localStamp, parseDate } from '@/lib/customerAccount';
import { savePdf } from '@/lib/pdf';
import { getReceiptSettings, printHtml } from '@/utils/receipt';

/* Papers for a vendor: a purchase bill, a custom bill, and lists. One look for all of them. */

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (raw) => { const d = raw instanceof Date ? raw : parseDate(raw); return d && !isNaN(d) ? d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const CSS = `*{box-sizing:border-box;margin:0}body{font-family:Arial,sans-serif;font-size:12px;color:#0c1730;background:#fff}.sheet{padding:38px 38px 30px;width:100%}@page{margin:0}
  header{display:flex;justify-content:space-between;gap:24px;padding-bottom:16px;border-bottom:2px solid #0c1730;margin-bottom:18px}h1{font-size:20px}h2{font-size:15px;text-align:right}.mute{color:#5b6475;margin-top:3px;line-height:1.5}.right{text-align:right}
  table{width:100%;border-collapse:collapse;margin-top:14px}th{text-align:left;font-size:11px;padding:8px;border-bottom:1px solid #0c1730}td{padding:8px;border-bottom:1px solid #e3e7ee;vertical-align:top}tr{page-break-inside:avoid}.r{text-align:right;white-space:nowrap}
  .sums{margin:16px 0 0 auto;width:270px}.sums div{display:flex;justify-content:space-between;padding:5px 8px}.sums .big{border-top:2px solid #0c1730;font-size:15px;font-weight:700;margin-top:4px;padding-top:9px}h3{font-size:13px;margin-top:26px}`;

const signedIn = () => { try { return JSON.parse(localStorage.getItem('shop_session') || 'null')?.store_name; } catch { return ''; } };
export const shopName = (settings) => getReceiptSettings().store_name || settings?.store_name || signedIn() || 'My store';
function sheet({ shop, title, meta, who, body }) {
  const s = getReceiptSettings();
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body><div class="sheet"><header><div><h1>${esc(shop)}</h1><p class="mute">${[s.store_address, s.store_phone].filter(Boolean).map(esc).join('<br>')}</p></div>
    <div class="right"><h2>${esc(title)}</h2><p class="mute">${esc(meta)}</p></div></header>${who ? `<p class="mute">Vendor</p><p style="font-size:14px;font-weight:700;margin-top:2px">${esc(who.name)}</p><p class="mute">${[who.phone, who.address].filter(Boolean).map(esc).join('<br>')}</p>` : ''}${body}</div></body></html>`;
}
const sums = (rows) => `<div class="sums">${rows.filter(Boolean).map(([l, v, big]) => `<div class="${big ? 'big' : ''}"><span>${esc(l)}</span><span>${esc(v)}</span></div>`).join('')}</div>`;

export const purchasePaper = ({ shop, vendor, bill, lines, credit }) => sheet({
  shop, who: vendor, title: `Purchase ${bill.no}`, meta: `${day(bill.date_created)}${bill.cancelled ? ', cancelled' : ''}`,
  body: `<table><thead><tr><th>Item</th><th class="r">Quantity</th><th class="r">Cost</th><th class="r">Amount</th></tr></thead><tbody>${lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${esc(l.qty)}</td><td class="r">${esc(l.rate)}</td><td class="r">${rs2(l.amount)}</td></tr>`).join('')}</tbody></table>
    ${sums([['Total', rs2(bill.total), true], bill.returned > 0 && ['Returned', `− ${rs2(bill.returned)}`], ['Paid', rs2(bill.paid)], credit > 0.5 && ['Paid from advance', rs2(credit)], ['Left to pay', rs2(bill.remaining), true]])}`,
});

export const customBillPaper = ({ shop, vendor, bill, payments }) => sheet({
  shop, who: vendor, title: 'Custom bill', meta: day(bill.date_created || bill.created_at),
  body: `<table><thead><tr><th>For</th><th class="r">Amount</th></tr></thead><tbody><tr><td><b>${esc(bill.title || 'Custom bill')}</b>${bill.notes ? `<br>${esc(bill.notes)}` : ''}</td><td class="r">${rs2(bill.total_amount)}</td></tr></tbody></table>
    ${sums([['Total', rs2(bill.total_amount)], ['Paid', rs2(bill.paid)], bill.credit > 0.5 && ['Paid from advance', rs2(bill.credit)], ['Left to pay', rs2(bill.remaining), true]])}
    ${payments.length ? `<h3>Payments</h3><table><thead><tr><th>Date</th><th>Note</th><th class="r">Amount</th></tr></thead><tbody>${payments.map((p) => `<tr><td>${day(p.date_created)}</td><td>${esc(p.note)}</td><td class="r">${rs2(p.amount)}</td></tr>`).join('')}</tbody></table>` : ''}`,
});

export const customBillsPaper = ({ shop, rows, title }) => sheet({
  shop, title, meta: day(new Date()),
  body: `<table><thead><tr><th>Vendor</th><th>For</th><th>Date</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Left to pay</th></tr></thead><tbody>${rows.map((k) => `<tr><td><b>${esc(k.vendor.name)}</b></td><td>${esc(k.title)}</td><td>${day(k.date_created || k.created_at)}</td><td class="r">${rs2(k.total_amount)}</td><td class="r">${rs2(k.paid + k.credit)}</td><td class="r"><b>${rs2(k.remaining)}</b></td></tr>`).join('')}</tbody></table>
    ${sums([['Bills', rows.length.toLocaleString('en-PK')], ['Left to pay', rs2(rows.reduce((s, k) => s + k.remaining, 0)), true]])}`,
});

export const vendorsPaper = ({ shop, rows }) => {
  const owed = rows.filter((v) => v.balance > 0.5);
  return sheet({
    shop, title: 'Vendors', meta: day(new Date()),
    body: `<table><thead><tr><th>Vendor</th><th>Phone</th><th>Address</th><th class="r">Bought so far</th><th class="r">You owe</th></tr></thead><tbody>${rows.map((v) => `<tr><td><b>${esc(v.name)}</b></td><td>${esc(v.phone)}</td><td>${esc(v.address)}</td><td class="r">${rs2(v.purchased)}</td><td class="r">${Math.abs(v.balance) <= 0.5 ? 'Nothing' : v.balance > 0 ? `<b>${rs2(v.balance)}</b>` : `${rs2(-v.balance)} ahead`}</td></tr>`).join('')}</tbody></table>
      ${sums([['Vendors', rows.length.toLocaleString('en-PK')], ['Waiting for payment', owed.length.toLocaleString('en-PK')], ['You owe in all', rs2(owed.reduce((s, v) => s + v.balance, 0)), true]])}`,
  });
};

export const printPaper = (html) => printHtml(html);
export const savePaper = (html, name) => savePdf(html, `${String(name).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-${localStamp().slice(0, 10)}.pdf`);

/** Open WhatsApp with a message to this number (0300… becomes 92300…). */
export function whatsApp(phone, lines) {
  let p = String(phone || '').replace(/\D/g, ''); if (p.startsWith('0')) p = `92${p.slice(1)}`;
  window.open(`https://wa.me/${p}?text=${encodeURIComponent(lines.filter((l) => l != null && l !== false).join('\n'))}`, '_blank', 'noopener');
}
