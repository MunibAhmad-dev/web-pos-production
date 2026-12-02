// Receipt/invoice builders + printer settings — ported from the Electron app
// (src/renderer/pages/Sales.tsx buildReceiptHtml / buildFormalInvoiceHtml and
// src/main/main.ts buildReceiptPdfHtml 72mm wrapper) so web receipts match the
// desktop exactly. Settings are stored in localStorage (no backend changes).

import { buildInvoiceHtml as buildDesktopInvoiceHtml } from './desktopReceipt';

const SETTINGS_KEY = 'osatech_receipt_settings';

// The shop's own settings synced from the desktop (name, address, phone, email, footer, logo, bill style).
// The data store registers them; printed bills use them first so they match the counter's bills.
let shopSettings = null;
export function registerShopSettings(row) { shopSettings = row || null; }

export function getReceiptSettings() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { /* ignore */ }
  return {
    store_name:     stored.store_name     || '',
    store_address:  stored.store_address  || '',
    store_phone:    stored.store_phone    || '',
    receipt_footer: stored.receipt_footer ?? 'Thank you for your purchase!',
    invoice_style:  stored.invoice_style  || 'thermal', // 'thermal' | 'formal'
    invoice_notes:  stored.invoice_notes  || '',
  };
}

export function saveReceiptSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// Manual formatter — matches Electron (en-PK locale is inconsistent on Windows)
export const fmtPKR = (n) => {
  const s = Math.round(Number(n) || 0).toString();
  const formatted = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `PKR ${formatted}`;
};

/**
 * Same invoice number the desktop app prints: INV-<year><day-of-year>-<last 6 digits of the id>.
 * Desktop dates ("YYYY-MM-DD HH:MM:SS" or "DD/MM/YYYY") are read as local time.
 */
// Bill numbers — same rule as the desktop app: a bill's own number (invoice_no) when it has one,
// else the last 6 digits of its id (what older bills already carry on paper).
const invoiceNos = new Map();
export function registerInvoiceNumber(id, invoiceNo) {
  if (id == null || invoiceNo == null || !Number.isFinite(Number(invoiceNo))) return;
  invoiceNos.set(String(id), Number(invoiceNo));
}
const last6 = (id) => { const s = String(id ?? '').trim(); return s.length > 6 ? s.slice(-6) : s; };
/** The number printed on a bill (no prefix): its invoice_no, else the id's last 6 digits. */
export function billNumberOf(saleOrId) {
  if (saleOrId && typeof saleOrId === 'object') {
    if (saleOrId.invoice_no != null) return String(saleOrId.invoice_no);
    saleOrId = saleOrId.id;
  }
  const known = invoiceNos.get(String(saleOrId));
  return known != null ? String(known) : last6(saleOrId);
}
/** Next bill number for a new bill: highest number among the bills we know + 1 (desktop does the same). */
export function nextInvoiceNumber(sales = []) {
  let max = 0;
  for (const s of sales) { const n = Number(billNumberOf(s)); if (Number.isFinite(n) && n > max) max = n; }
  return max + 1;
}

export function formatInvoiceId(id, dateString) {
  let d = null;
  if (typeof dateString === 'string') {
    const dmy = dateString.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    d = dmy ? new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])) : new Date(dateString.replace(' ', 'T'));
  } else if (dateString) {
    d = new Date(dateString);
  }
  const base = d && !isNaN(d.getTime()) ? d : new Date();
  const doy = Math.floor((new Date(base.getFullYear(), base.getMonth(), base.getDate()) - new Date(base.getFullYear(), 0, 0)) / 86400000);
  const numericId = Number(id);
  const raw = Number.isFinite(numericId) ? String(Math.max(0, Math.trunc(numericId))) : String(id ?? '').trim();
  const known = invoiceNos.get(raw);
  const idPart = known != null ? String(known) : raw.length > 6 ? raw.slice(-6) : raw;
  return `INV-${base.getFullYear()}${doy}-${idPart || '0'}`;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Formats qty for a sale item — shows "2 ctn + 3 box" when wholesale data present
function fmtQtyLabel(item) {
  const cqty    = Number(item.cartonQty || item.carton_qty) || 0;
  const cartons = Number(item.ws_cartons ?? item.cartons)   || 0;
  const boxes   = Number(item.ws_boxes  ?? item.boxes)      || 0;
  const pn      = (item.pieceName || item.piece_name || 'pc').toLowerCase();
  if (cqty > 0) {
    const parts = [];
    if (cartons > 0) parts.push(`${cartons} ctn`);
    if (boxes   > 0) parts.push(`${boxes} box`);
    return parts.length > 0 ? parts.join(' + ') : `${item.qty ?? 0} box`;
  }
  return String(item.qty ?? 0);
}

// ─── Thermal receipt (inner content) ─────────────────────────────────────────
function buildReceiptHtml(data) {
  const itemsHtml = data.items.map((item) => {
    const lineTotal = item.price * item.qty;
    const amtNum = Math.round(lineTotal).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const qtyLabel = fmtQtyLabel(item);
    const cq   = Number(item.cartonQty || item.carton_qty) || 0;
    const ctns = Number(item.ws_cartons ?? item.cartons)   || 0;
    const bxs  = Number(item.ws_boxes  ?? item.boxes)      || 0;
    const boxNote = cq > 0 && (ctns > 0 || bxs > 0)
      ? (() => {
          if (ctns > 0 && bxs > 0)
            return `<div class="r-rate">${ctns}ctn×${cq} + ${bxs}box = ${item.qty}box</div>`;
          if (ctns > 0)
            return `<div class="r-rate">${ctns}ctn × ${cq} = ${item.qty}box</div>`;
          return `<div class="r-rate">${bxs} box</div>`;
        })()
      : '';
    return `<tr>
       <td class="r-qty">${qtyLabel}</td>
       <td class="r-name">${esc(item.name)}${boxNote}<div class="r-rate">@ ${fmtPKR(item.price)}/${cq > 0 ? 'box' : 'pc'}</div></td>
       <td class="r-amt">${amtNum}</td>
     </tr>`;
  }).join('');
  return `
    <h2>${esc(data.settings.store_name)}</h2>
    ${data.settings.store_address ? `<p class="center sub">${esc(data.settings.store_address)}</p>` : ''}
    ${data.settings.store_phone ? `<p class="center sub">Tel: ${esc(data.settings.store_phone)}</p>` : ''}
    <div class="divider"></div>
    <p class="center inv-no">INVOICE: ${formatInvoiceId(data.saleId, data.date)}</p>
    <p class="center inv-date">${esc(data.date)}</p>
    ${data.customerName ? `<div class="meta-line"><span>Customer:</span> <strong>${esc(data.customerName)}</strong></div>${data.customerPhone ? `<div class="meta-line"><span>Tel:</span> <strong>${esc(data.customerPhone)}</strong></div>` : ''}` : ''}
    <table class="r-items">
      <thead>
        <tr><th class="r-qty">QTY</th><th class="r-name">ITEM</th><th class="r-amt">AMOUNT</th></tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div class="total-row sub-row"><span>Subtotal</span><span>${fmtPKR(data.subtotal)}</span></div>
    ${Number(data.discount) > 0 ? `<div class="total-row sub-row"><span>Discount</span><span>- ${fmtPKR(Number(data.discount))}</span></div>` : ''}
    <div class="total-row grand-row"><span>TOTAL</span><span>${fmtPKR(data.total)}</span></div>
    ${data.amountPaid !== undefined ? `<div class="total-row sub-row"><span>Amount Paid</span><span>${fmtPKR(data.amountPaid)}</span></div>` : ''}
    ${data.balance ? `<div class="total-row sub-row"><span>${data.balance > 0 ? 'Remaining Balance' : 'Change Due'}</span><span>${fmtPKR(Math.abs(data.balance))}</span></div>` : ''}
    <div class="total-row sub-row"><span>Payment</span><span>${data.paymentMethod === 'online' ? 'ONLINE PAYMENT' : String(data.paymentMethod || 'CASH').toUpperCase()}</span></div>
    <div class="divider"></div>
    <div style="text-align:center;margin-top:6px;">
      <div class="footer-msg">${esc(data.settings.receipt_footer)}</div>
      <div class="footer-credit">Software by +923298748232</div>
    </div>
  `;
}

// 72mm thermal wrapper — same CSS as the Electron PDF/print wrapper
function wrapThermal(content) {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8"/>
    <style>
      @page { margin: 0; size: 72mm auto; }
      * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      html { width: 72mm; background: #fff; }
      body {
        width: 72mm;
        font-family: 'Segoe UI', 'Arial', 'Helvetica Neue', sans-serif;
        font-size: 13px; font-weight: 600; line-height: 1.45;
        padding: 4mm 4mm 10mm 4mm; background: #fff; color: #000;
      }
      .receipt { width: 100%; }
      h2 { text-align: center; font-size: 20px; font-weight: 800; margin-bottom: 4px; letter-spacing: .3px; }
      p { margin: 2px 0; font-size: 13px; }
      .center { text-align: center; }
      .sub { font-size: 12px; font-weight: 600; }
      .inv-no { font-weight: 800; font-size: 13px; margin-top: 2px; }
      .inv-date { font-size: 12px; font-weight: 700; margin-top: 1px; }
      .meta-line { font-size: 12px; font-weight: 600; margin: 2px 0; }
      .meta-line span { font-weight: 700; }
      .divider { border-bottom: 1px solid #000; margin: 8px 0; width: 100%; }
      .r-items { width: 100%; border-collapse: collapse; margin: 6px 0 2px; }
      .r-items th {
        font-size: 12px; font-weight: 800; text-transform: uppercase;
        text-align: left; padding: 4px 2px; border-top: 2px solid #000; border-bottom: 2px solid #000;
      }
      .r-items td {
        font-size: 13px; font-weight: 700; padding: 5px 2px; vertical-align: top;
        border-bottom: 1px dashed #000;
      }
      .r-items .r-qty { width: 34px; text-align: center; font-weight: 800; }
      .r-items .r-amt { width: 74px; text-align: right; white-space: nowrap; }
      .r-items .r-name { word-break: break-word; }
      .r-items .r-rate { font-size: 11px; font-weight: 600; margin-top: 1px; }
      .total-row { display: flex; justify-content: space-between; gap: 8px; font-weight: 800; font-size: 15px; margin-top: 6px; }
      .total-row.sub-row { font-size: 12px; font-weight: 700; margin-top: 3px; }
      .total-row.grand-row {
        font-size: 17px; font-weight: 800; margin-top: 5px;
        border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 4px 0;
      }
      .footer-msg { font-size: 13px; font-weight: 800; }
      .footer-credit { font-size: 10px; font-weight: 600; margin-top: 8px; }
      @media screen {
        html, body { width: auto; background: #f1f1f1; }
        body { display: flex; justify-content: center; padding: 24px 0; }
        .receipt { width: 72mm; background: #fff; padding: 4mm; box-shadow: 0 4px 24px rgba(0,0,0,.18); }
      }
    </style>
  </head>
  <body><div class="receipt">${content}</div></body>
</html>`;
}

// ─── Formal A4 invoice — same layout as the Electron formal invoice ──────────
function buildFormalInvoiceHtml(data) {
  const pkrNum = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
  const paidAmt = data.amountPaid !== undefined ? data.amountPaid : data.total;
  const balAmt  = data.balance !== undefined ? data.balance : 0;
  let balanceRow = '';
  if      (balAmt > 0) balanceRow = `<tr><td class="label">BALANCE (CREDIT)</td><td class="value">PKR ${pkrNum(balAmt)}</td></tr>`;
  else if (balAmt < 0) balanceRow = `<tr><td class="label">CHANGE DUE</td><td class="value">PKR ${pkrNum(Math.abs(balAmt))}</td></tr>`;
  else                 balanceRow = `<tr><td class="label">BALANCE</td><td class="value">PKR 0</td></tr>`;

  const rowsHtml = data.items.map((item, idx) => {
    const qtyLabel = fmtQtyLabel(item);
    const cq2   = Number(item.cartonQty || item.carton_qty) || 0;
    const ctns2 = Number(item.ws_cartons ?? item.cartons)   || 0;
    const bxs2  = Number(item.ws_boxes  ?? item.boxes)      || 0;
    const boxNote = cq2 > 0 && (ctns2 > 0 || bxs2 > 0)
      ? (() => {
          if (ctns2 > 0 && bxs2 > 0)
            return `<div style="font-size:7pt;color:#888;margin-top:2px">${ctns2}ctn×${cq2} + ${bxs2}box = ${item.qty}box</div>`;
          if (ctns2 > 0)
            return `<div style="font-size:7pt;color:#888;margin-top:2px">${ctns2}ctn × ${cq2} = ${item.qty}box</div>`;
          return `<div style="font-size:7pt;color:#888;margin-top:2px">${bxs2} box</div>`;
        })()
      : '';
    return `<tr class="item-row">
      <td class="center">${idx + 1}</td>
      <td>${esc(item.name)}${boxNote}</td>
      <td class="center warranty-cell">—</td>
      <td class="center">${qtyLabel}</td>
      <td class="right">PKR ${pkrNum(item.price)}</td>
      <td class="right amount-col">PKR ${pkrNum(item.price * item.qty)}</td>
    </tr>`;
  }).join('');

  const emptyCount    = Math.max(0, 7 - data.items.length);
  const emptyRowsHtml = Array(emptyCount).fill('<tr class="item-row empty-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>').join('');

  const notesLines = (data.settings.invoice_notes || data.settings.receipt_footer || '')
    .split('\n').filter(Boolean)
    .map((l) => `<div class="note-line">${esc(l.replace(/^[•-]\s*/, ''))}</div>`).join('');

  const storeName    = data.settings.store_name    || 'Store Name';
  const storeAddr    = data.settings.store_address || '';
  const storePhone   = data.settings.store_phone   || '';
  const customerName = data.customerName           || 'Walk-in Customer';
  const invoiceNo    = formatInvoiceId(data.saleId, data.date);

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<title>Invoice ${invoiceNo}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  @page{size:A4;margin:0}
  html,body{background:#fff;color:#1a1a1a;font-family:Arial,Helvetica,sans-serif;font-size:10pt}
  .page{width:210mm;min-height:297mm;padding:10mm 12mm 8mm;display:flex;flex-direction:column;background:#fff}
  @media screen {
    html,body{background:#e8e8e8;display:flex;flex-direction:column;align-items:center;padding:24px 0 40px;min-height:100vh}
    .page{box-shadow:0 4px 24px rgba(0,0,0,0.18);border-radius:2px}
  }
  @media print {
    html,body{background:#fff;display:block;padding:0}
    .page{box-shadow:none}
  }
  .hdr{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:7px;border-bottom:3px solid #cc0000;margin-bottom:7px}
  .brand{display:flex;align-items:center;gap:9px}
  .store-name{font-size:18pt;font-weight:900;color:#cc0000;line-height:1.1}
  .store-sub{font-size:7.5pt;color:#555;margin-top:2px;line-height:1.5}
  .inv-meta{text-align:right}
  .inv-title{font-size:16pt;font-weight:900;color:#1a1a1a;letter-spacing:2px}
  .meta-row{font-size:8.5pt;color:#333;margin-top:3px}
  .meta-row span{font-weight:bold}
  .bill-bar{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:7px;padding:5px 9px;background:#fafafa;border:1px solid #e8e8e8;border-radius:3px}
  .bill-section{flex:1}
  .bill-section.right{text-align:right}
  .bill-lbl{font-size:6.5pt;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.5px}
  .bill-name{font-size:10pt;font-weight:800;color:#1a1a1a;margin-top:2px}
  .bill-sub{font-size:7.5pt;color:#555;margin-top:1px;line-height:1.4}
  table{width:100%;border-collapse:collapse}
  thead tr{background:#cc0000;color:#fff}
  thead th{padding:5px 5px;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.5px;border:1px solid #aaa;white-space:nowrap}
  .item-row td{border:1px solid #ccc;padding:4px 5px;font-size:9pt;vertical-align:middle}
  .item-row:nth-child(even){background:#fafafa}
  .empty-row td{height:18px}
  .center{text-align:center}.right{text-align:right}.amount-col{font-weight:700}
  .warranty-cell{color:#888;font-size:7.5pt}
  .bottom{display:flex;justify-content:space-between;gap:14px;margin-top:7px;align-items:flex-start}
  .notes-box{flex:1;border:1px solid #e0e0e0;border-radius:4px;padding:6px 10px;background:#fffbf8}
  .notes-title{font-size:7.5pt;font-weight:700;color:#cc0000;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px}
  .note-line{font-size:7.5pt;color:#c00;line-height:1.6;padding-left:8px;position:relative}
  .note-line::before{content:"•";position:absolute;left:0}
  .summary{min-width:190px}
  .summary table{width:100%}
  .summary td{border:1px solid #ccc;padding:4px 8px;font-size:9pt}
  .summary .label{color:#333}.summary .value{text-align:right;font-weight:600}
  .summary .discount-row td{color:#cc0000}
  .summary .grand-row td{font-weight:800;font-size:10pt;background:#f5f5f5}
  .footer{margin-top:auto;padding-top:7px;border-top:2px solid #cc0000;display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;font-size:7.5pt;color:#555}
  .sign-block{display:flex;flex-direction:column;align-items:center;text-align:center}
  .sign-block.right-align{align-items:flex-end;text-align:right}
  .sign-lbl{font-size:7pt;color:#888;margin-bottom:14px;white-space:nowrap}
  .sign-line{border-bottom:1px solid #999;width:100%;margin-bottom:3px}
  .sign-name{font-size:7.5pt;font-weight:700;color:#333}
  @media print{html,body{width:210mm}.page{padding:8mm 10mm 6mm}}
</style>
</head><body><div class="page">
  <div class="hdr">
    <div class="brand"><div><div class="store-name">${esc(storeName)}</div><div class="store-sub">${storeAddr ? esc(storeAddr) + '<br/>' : ''}${storePhone ? 'Tel: ' + esc(storePhone) : ''}</div></div></div>
    <div class="inv-meta"><div class="inv-title">INVOICE</div><div class="meta-row"><span>No:</span> ${invoiceNo}</div><div class="meta-row"><span>Date:</span> ${esc(data.date)}</div></div>
  </div>
  <div class="bill-bar">
    <div class="bill-section">
      <div class="bill-lbl">Bill To</div>
      <div class="bill-name">${esc(customerName)}</div>
    </div>
    <div class="bill-section right">
      <div class="bill-lbl">From (Seller)</div>
      <div class="bill-name">${esc(storeName)}</div>
      <div class="bill-sub">${esc(storeAddr)}${storePhone ? '<br/>Tel: ' + esc(storePhone) : ''}</div>
    </div>
  </div>
  <table>
    <thead><tr><th style="width:30px">S.No</th><th style="text-align:left">Description</th><th style="width:60px">Warranty</th><th style="width:34px">Qty</th><th style="width:86px">Unit Price</th><th style="width:96px">Amount</th></tr></thead>
    <tbody>${rowsHtml}${emptyRowsHtml}</tbody>
  </table>
  <div class="bottom">
    <div class="notes-box"><div class="notes-title">Terms &amp; Notes</div>${notesLines || '<div class="note-line" style="color:#aaa;padding-left:0">No notes set.</div>'}</div>
    <div class="summary"><table>
      <tr><td class="label">AMOUNT</td><td class="value">PKR ${pkrNum(data.subtotal)}</td></tr>
      <tr class="discount-row"><td class="label">DISCOUNT</td><td class="value">${Number(data.discount) > 0 ? '- PKR ' + pkrNum(Number(data.discount)) : '—'}</td></tr>
      <tr class="grand-row"><td class="label">GRAND TOTAL</td><td class="value">PKR ${pkrNum(data.total)}</td></tr>
      <tr><td class="label">PAID</td><td class="value">PKR ${pkrNum(paidAmt)}</td></tr>
      ${balanceRow}
    </table></div>
  </div>
  <div class="footer">
    <div class="sign-block">
      <div class="sign-lbl">Customer Signature</div>
      <div class="sign-line"></div>
      <div class="sign-name">${esc(customerName)}</div>
    </div>
    <div class="sign-block">
      <div class="sign-lbl">Prepared By</div>
      <div class="sign-line"></div>
      <div class="sign-name">${esc(storeName)}</div>
    </div>
    <div class="sign-block right-align">
      <div class="sign-lbl">Authorized Signature</div>
      <div class="sign-line"></div>
      <div class="sign-name">${esc(storeName)}</div>
    </div>
  </div>
</div></body></html>`;
}

const two = (n) => String(n).padStart(2, '0');
/** Desktop bill date format: DD/MM/YYYY, h:mm AM/PM. */
function desktopDate(raw) {
  if (!raw) return '';
  if (typeof raw === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}/.test(raw)) return raw;
  const d = raw instanceof Date ? raw : new Date(String(raw).replace(' ', 'T'));
  if (isNaN(d)) return String(raw);
  const h = d.getHours() % 12 || 12;
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}, ${h}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** Web bill data → the shape the desktop's receipt builders take (pages/Sales.tsx ReceiptData). */
export function toDesktopReceipt(data) {
  let explicitStyle = null;
  try { explicitStyle = (JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}).invoice_style || null; } catch { /* ignore */ }
  const local = data.settings || getReceiptSettings();
  const shop = shopSettings || {};
  const pick = (k) => (shop[k] != null && String(shop[k]).trim() !== '' ? shop[k] : local[k]);
  const style = shop.invoice_style || explicitStyle || local.invoice_style || 'thermal'; // shop-wide, like the desktop
  const settings = {
    ...local, ...shop,
    store_name: pick('store_name'), store_address: pick('store_address'), store_phone: pick('store_phone'),
    owner_email: pick('owner_email'), receipt_footer: pick('receipt_footer'), invoice_notes: pick('invoice_notes'),
    store_logo: pick('store_logo') || '', invoice_style: style, receipt_size: style,
  };
  const total = Number(data.total) || 0;
  const paid = data.amountPaid != null ? Number(data.amountPaid) : total;
  return {
    saleId: data.saleId,
    items: (data.items || []).map((i) => ({
      id: i.id, product_id: i.product ?? i.product_id ?? null, name: i.name, urdu_name: i.urdu_name,
      quantity: Number(i.qty ?? i.quantity) || 0, price: Number(i.price) || 0, is_custom: !!i.is_custom, unit_type: i.unit_type, unit: i.unit,
      ws_carton_qty: i.ws_carton_qty ?? i.cartonQty ?? 0, ws_box_name: i.ws_box_name ?? i.boxName, ws_piece_name: i.ws_piece_name ?? i.pieceName,
      ws_pcs_per_box: i.ws_pcs_per_box ?? i.pcsPerBox, ws_cartons: i.ws_cartons ?? i.cartons, ws_boxes: i.ws_boxes ?? i.boxes,
    })),
    subtotal: Number(data.subtotal) || 0, discount: Number(data.discount) || 0, total,
    paymentMethod: data.paymentMethod || 'cash', settings,
    date: desktopDate(data.dateRaw || data.createdAt || data.date),
    customerName: data.customerName, customerPhone: data.customerPhone, customerAddress: data.customerAddress,
    amountPaid: paid, balance: paid - total,           // desktop: negative = still to pay
    previousDues: data.previousDues, khataBalance: data.khataBalance,
  };
}

/** Full printable invoice HTML — the desktop's own builders, so web and counter bills are identical. */
export function buildInvoiceHtml(data) {
  return buildDesktopInvoiceHtml(toDesktopReceipt(data));
}

/**
 * Open the invoice in a hidden iframe and trigger the browser print dialog.
 * The user picks their thermal or A4 printer there — or "Save as PDF" to
 * download. This is the browser equivalent of Electron's print paths.
 */
export function printInvoice(data, opts) {
  return printHtml(buildInvoiceHtml(data), opts);
}

/** Print any bill HTML through a hidden iframe (the browser's print dialog). */
export function printHtml(html, { autoPrint = true } = {}) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  if (autoPrint) {
    iframe.onload = () => {
      setTimeout(() => {
        try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch { /* frame already gone */ }
        setTimeout(() => iframe.remove(), 60_000);
      }, 150);
    };
    // Some browsers fire load before onload is attached
    setTimeout(() => {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch { /* already printed */ }
    }, 400);
  }
  return iframe;
}

/**
 * Directly download the invoice as a PDF file (no print dialog).
 * Renders the invoice HTML off-screen and converts it with html2pdf.js —
 * thermal gets a 72mm-wide page with auto height, formal gets A4.
 */
export async function downloadInvoicePdf(data) {
  const { default: html2pdf } = await import('html2pdf.js');
  const html = buildInvoiceHtml(data);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1400px;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  await new Promise((r) => setTimeout(r, 350)); // let styles/layout settle
  const isThermal = data.settings.invoice_style !== 'formal';
  // Target the invoice element itself, not body — body carries screen-view
  // chrome (grey background, centering) that shouldn't be in the PDF.
  const el = doc.querySelector(isThermal ? '.receipt' : '.page') || doc.body;
  const filename = `${formatInvoiceId(data.saleId, data.date)}.pdf`;
  const heightMm = Math.max(80, (el.scrollHeight * 25.4) / 96 + 6);
  const opt = {
    margin: 0,
    filename,
    image: { type: 'jpeg', quality: 0.97 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
    jsPDF: isThermal
      ? { unit: 'mm', format: [72, heightMm], orientation: 'portrait' }
      : { unit: 'mm', format: 'a4', orientation: 'portrait' },
  };
  try {
    await html2pdf().set(opt).from(el).save();
  } finally {
    document.body.removeChild(iframe);
  }
}

/** Open the invoice in a new browser tab (view + print from there). */
export function openInvoiceInTab(data) {
  const html = buildInvoiceHtml(data);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/** Build the bilingual WhatsApp message + wa.me link — same as Electron. */
export function buildWhatsAppLink(data) {
  if (!data.customerPhone) return null;
  const paidAmt = data.amountPaid ?? data.total;
  const balance = data.balance ?? 0;
  const storeName = data.settings.store_name || 'Store';
  const invoiceId = formatInvoiceId(data.saleId, data.date);
  let msg = `🧾 *Invoice: ${invoiceId}*\n*${storeName}*\n`;
  msg += `📅 ${data.date}\n───────────────────\n`;
  data.items.forEach((i) => { msg += `▪ ${i.name} x${i.qty} = ${fmtPKR(i.price * i.qty)}\n`; });
  msg += `───────────────────\n`;
  if (data.discount > 0) msg += `🏷️ Discount: -${fmtPKR(data.discount)}\n`;
  msg += `💰 *Total: ${fmtPKR(data.total)}*\n✅ *Paid: ${fmtPKR(paidAmt)}*\n`;
  if (balance > 0) msg += `🔴 *Remaining Balance: ${fmtPKR(balance)}*\n`;
  else if (balance < 0) msg += `🟢 *Change Due: ${fmtPKR(Math.abs(balance))}*\n`;
  else msg += `🟢 *Fully Paid*\n`;
  msg += `\n━━━━━━━━━━━━━━━━━━━\n🧾 *بل نمبر: ${invoiceId}*\n🏪 *${storeName}*\n━━━━━━━━━━━━━━━━━━━\n`;
  data.items.forEach((i) => { msg += `▪ ${i.name} × ${i.qty} = ${fmtPKR(i.price * i.qty)}\n`; });
  msg += `━━━━━━━━━━━━━━━━━━━\n`;
  if (data.discount > 0) msg += `🏷️ رعایت: -${fmtPKR(data.discount)}\n`;
  msg += `💰 *کل رقم: ${fmtPKR(data.total)}*\n✅ *ادا شدہ: ${fmtPKR(paidAmt)}*\n`;
  if (balance > 0) msg += `🔴 *باقی رقم (ادھار): ${fmtPKR(balance)}*\n`;
  else if (balance < 0) msg += `🟢 *واپسی: ${fmtPKR(Math.abs(balance))}*\n`;
  else msg += `🟢 *مکمل ادائیگی ہو گئی*\n`;
  msg += `\n🙏 شکریہ! آپ کا دوبارہ خیرمقدم ہے۔`;
  let phone = String(data.customerPhone).replace(/\D/g, '');
  if (phone.startsWith('0')) phone = '92' + phone.substring(1);
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

// ─── Account Statement ────────────────────────────────────────────────────────
/**
 * Build an A4 account statement HTML.
 * @param {{ name, phone, address, type: 'customer'|'vendor', ledger: Array, totals, settings }} params
 *   ledger rows: { date: Date|string, type: string, desc: string, debit: number, credit: number }
 *   totals:      { invoiced, paid, returned, balance }
 */
export function buildAccountStatementHtml({ name, phone, address, type = 'customer', ledger = [], totals = {}, settings = {} }) {
  const pkr = (n) => 'PKR ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
  const fmtD = (d) => new Date(d).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
  const today = new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' });
  const storeName = settings.store_name || 'OsaTech POS';
  const isVendor = type === 'vendor';

  // Build rows with running balance (ledger must be oldest-first)
  let running = 0;
  const rows = ledger.map((row) => {
    const debit  = Number(row.debit  || 0);
    const credit = Number(row.credit || 0);
    running += debit - credit;
    const isDebit = debit > 0;
    const typeCols = {
      'Sale':          { color: '#dc2626', prefix: '+' },
      'Custom Bill':   { color: '#ea580c', prefix: '+' },
      'Purchase':      { color: '#dc2626', prefix: '+' },
      'Payment':       { color: '#16a34a', prefix: '−' },
      'Khata Payment': { color: '#16a34a', prefix: '−' },
      'Return':        { color: '#d97706', prefix: '−' },
    };
    const col = typeCols[row.type] || { color: '#6b7280', prefix: isDebit ? '+' : '−' };
    const rtColor = running > 0.5 ? '#dc2626' : running < -0.5 ? '#16a34a' : '#6b7280';
    const rtLabel = running > 0.5 ? `${pkr(running)} DR` : running < -0.5 ? `${pkr(Math.abs(running))} CR` : 'NIL';
    return `<tr>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;white-space:nowrap">${fmtD(row.date)}</td>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;font-weight:700;color:${col.color}">${esc(row.type)}</td>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;max-width:220px">${esc(row.desc)}</td>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;text-align:right;font-weight:700;color:#dc2626">${debit > 0.5 ? pkr(debit) : '—'}</td>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;text-align:right;font-weight:700;color:#16a34a">${credit > 0.5 ? pkr(credit) : '—'}</td>
      <td style="padding:6px 9px;border-bottom:1px solid #f3f4f6;font-size:10.5px;text-align:right;font-weight:800;color:${rtColor}">${rtLabel}</td>
    </tr>`;
  }).join('');

  const { invoiced = 0, paid = 0, returned = 0, balance = 0 } = totals;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<title>${isVendor ? 'Vendor' : 'Customer'} Statement – ${esc(name)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
@page{size:A4;margin:0}
html,body{background:#fff;color:#1a1a1a;font-family:Arial,Helvetica,sans-serif;font-size:11pt}
body{padding:14mm 16mm 12mm}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:9px;border-bottom:3px solid #cc0000;margin-bottom:14px}
.store-name{font-size:19pt;font-weight:900;color:#cc0000;line-height:1.1}
.store-sub{font-size:8pt;color:#555;margin-top:3px}
.stmt-title{font-size:15pt;font-weight:900;letter-spacing:2px;text-align:right}
.stmt-meta{font-size:8pt;color:#666;text-align:right;margin-top:3px}
.entity-bar{background:#fafafa;border:1px solid #e8e8e8;border-radius:4px;padding:9px 13px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-start}
.entity-name{font-size:12pt;font-weight:800}
.entity-sub{font-size:8pt;color:#555;margin-top:2px}
.kpis{display:flex;gap:10px;margin-bottom:16px}
.kpi{flex:1;border:1px solid #e5e7eb;border-radius:8px;padding:11px;text-align:center}
.kpi-lbl{font-size:7.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#9ca3af;margin-bottom:5px}
.kpi-val{font-size:14pt;font-weight:900}
table{width:100%;border-collapse:collapse}
thead tr{background:#cc0000;color:#fff}
thead th{padding:7px 9px;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:left}
thead th.r{text-align:right}
tbody tr:nth-child(even){background:#fafafa}
.footer{margin-top:16px;padding-top:10px;border-top:2px solid #e5e7eb;font-size:8pt;color:#9ca3af;display:flex;justify-content:space-between}
</style>
</head><body>
<div class="hdr">
  <div>
    <div class="store-name">${esc(storeName)}</div>
    <div class="store-sub">${settings.store_address ? esc(settings.store_address) : ''}${settings.store_phone ? (settings.store_address ? ' · ' : '') + 'Tel: ' + esc(settings.store_phone) : ''}</div>
  </div>
  <div>
    <div class="stmt-title">${isVendor ? 'VENDOR STATEMENT' : 'ACCOUNT STATEMENT'}</div>
    <div class="stmt-meta">Generated: ${today}</div>
  </div>
</div>
<div class="entity-bar">
  <div>
    <div class="entity-name">${esc(name)}</div>
    ${phone ? `<div class="entity-sub">📞 ${esc(phone)}</div>` : ''}
    ${address ? `<div class="entity-sub">📍 ${esc(address)}</div>` : ''}
  </div>
  <div style="text-align:right">
    <div style="font-size:8pt;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:.06em">Balance Due</div>
    <div style="font-size:17pt;font-weight:900;color:${balance > 0 ? '#dc2626' : '#16a34a'}">${pkr(balance)}</div>
  </div>
</div>
<div class="kpis">
  <div class="kpi"><div class="kpi-lbl">Total ${isVendor ? 'Purchased' : 'Invoiced'}</div><div class="kpi-val" style="color:#dc2626">${pkr(invoiced)}</div></div>
  <div class="kpi"><div class="kpi-lbl">Total Paid</div><div class="kpi-val" style="color:#16a34a">${pkr(paid)}</div></div>
  ${returned > 0 ? `<div class="kpi"><div class="kpi-lbl">Total Returned</div><div class="kpi-val" style="color:#d97706">${pkr(returned)}</div></div>` : ''}
</div>
<table>
  <thead><tr><th>Date</th><th>Type</th><th>Description</th><th class="r">Debit (DR)</th><th class="r">Credit (CR)</th><th class="r">Balance</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="6" style="padding:14px;text-align:center;color:#9ca3af">No transactions found.</td></tr>'}</tbody>
</table>
<div class="footer">
  <span>Generated by ${esc(storeName)}${settings.store_phone ? ' · ' + esc(settings.store_phone) : ''}</span>
  <span>${ledger.length} transactions · Balance Due: ${pkr(balance)}</span>
</div>
</body></html>`;
}

/**
 * Download account statement as an A4 PDF.
 * @param {string} html - output of buildAccountStatementHtml
 * @param {string} filename - e.g. "statement-Ali.pdf"
 */
export async function downloadStatementPdf(html, filename) {
  const { default: html2pdf } = await import('html2pdf.js');
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1400px;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  await new Promise((r) => setTimeout(r, 350));
  const el = doc.body;
  const opt = { margin: 0, filename, image: { type: 'jpeg', quality: 0.97 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } };
  try { await html2pdf().set(opt).from(el).save(); }
  finally { document.body.removeChild(iframe); }
}

/**
 * Generate statement PDF and share via WhatsApp.
 * On mobile: tries Web Share API (native picker, user picks WhatsApp).
 * On desktop / fallback: downloads PDF + opens wa.me link with a text message.
 * @returns {'shared'|'downloaded'} how it was sent
 */
export async function shareStatementViaWhatsApp(html, { name, phone, balance, filename }) {
  const { default: html2pdf } = await import('html2pdf.js');
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1400px;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  await new Promise((r) => setTimeout(r, 350));
  const opt = { margin: 0, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } };
  let blob;
  try {
    blob = await html2pdf().set(opt).from(doc.body).output('blob');
  } finally {
    document.body.removeChild(iframe);
  }

  const fname = filename || `statement-${name}.pdf`;
  const file = new File([blob], fname, { type: 'application/pdf' });

  // Try Web Share API (Android/iOS mobile)
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Account Statement – ${name}` });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }

  // Fallback: download the PDF + open WhatsApp with a text prompt
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fname; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  if (phone) {
    const pkr = (n) => 'PKR ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
    let p = String(phone).replace(/\D/g, '');
    if (p.startsWith('0')) p = '92' + p.substring(1);
    const msg = `📊 *Account Statement*\n*${name}*\n━━━━━━━━━━━━━━━━━━━\n💰 *Balance Due: ${pkr(balance)}*\n\nStatement PDF saved — please attach it in WhatsApp.`;
    window.open(`https://wa.me/${p}?text=${encodeURIComponent(msg)}`, '_blank');
  }
  return 'downloaded';
}
