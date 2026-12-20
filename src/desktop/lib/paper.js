// Printing and PDFs for the purchase and vendor papers (what the desktop does with its print windows).
import { printHtml } from '@/utils/receipt';
import { savePdf, saveImage } from '@/lib/pdf';

/** Papers that aren't a whole document are till receipts: the desktop's 80mm frame goes around them. */
export function buildReceiptPdfHtml(content) {
  if (content.trim().toLowerCase().startsWith('<!doctype html')) {
    return content;
  }
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8"/>
    <style>
      /* 80mm = physical thermal paper width. Chrome enforces ~4mm minimum margins per side,
         leaving a 72mm printable area that exactly matches the body width below.
         72mm was tried but Chrome's enforced margins ate into the content → right-side cut-off. */
      @page { margin: 0; size: 80mm auto; }
      * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      html {
        width: 72mm;
        background: #fff;
      }
      body {
        /* NO position:absolute — must be block flow for printToPDF height */
        width: 72mm;
        font-family: 'Segoe UI', 'Arial', 'Helvetica Neue', sans-serif;
        font-size: 13px;
        font-weight: 700;
        line-height: 1.45;
        padding: 4mm 4mm 10mm 4mm;
        background: #fff;
        color: #000;
      }
      /* Receipt class kept for .receipt wrapper compatibility */
      .receipt { width: 100%; }
      h2 { text-align: center; font-size: 20px; font-weight: 800; margin-bottom: 4px; letter-spacing: .3px; }
      p { margin: 2px 0; font-size: 13px; }
      .center { text-align: center; }
      .sub { font-size: 12px; font-weight: 600; }
      .inv-no { font-weight: 800; font-size: 13px; margin-top: 2px; }
      .inv-date { font-size: 12px; font-weight: 700; margin-top: 1px; }
      .meta-line { font-size: 12px; font-weight: 600; margin: 2px 0; }
      .meta-line span { font-weight: 700; }
      .divider {
        border-bottom: 1px solid #000;
        margin: 8px 0;
        width: 100%;
      }
      /* Items table */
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
      .r-items .r-rate { font-size: 11px; font-weight: 700; margin-top: 1px; }
      .r-items .r-urdu { font-size: 13px; font-weight: 700; color: #047857; direction: rtl; text-align: right; font-family: 'Noto Nastaliq Urdu','Jameel Noori Nastaleeq','Arial Unicode MS',serif; line-height: 1.3; }
      .r-items .r-eng  { font-size: 10px; font-weight: 600; color: #000; margin-top: 1px; }
      /* Totals */
      .total-row { display: flex; justify-content: space-between; gap: 8px; font-weight: 800; font-size: 15px; margin-top: 6px; }
      .total-row.sub-row { font-size: 12px; font-weight: 700; margin-top: 3px; }
      .total-row.grand-row {
        font-size: 17px; font-weight: 800; margin-top: 5px;
        border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 4px 0;
      }
      .footer-msg { font-size: 13px; font-weight: 800; }
      .footer-credit { font-size: 10px; font-weight: 600; margin-top: 8px; }
      .item { display: flex; justify-content: space-between; margin: 4px 0; gap: 8px; font-weight: 700; }
      .item span:first-child { flex: 1; word-break: break-word; }
      .footer { text-align: center; margin-top: 16px; font-size: 12px; font-weight: 700; padding-bottom: 10px; }
      img {
        display: block;
        margin: 0 auto 8px;
        max-height: 64px;
        max-width: 300px;
        object-fit: contain;
      }
    </style>
  </head>
  <body><div class="receipt">${content}</div></body>
</html>`;
}
const whole = (html) => /^\s*<!doctype html/i.test(html);
const size = (html) => (whole(html) && !/size:\s*(80|72)mm/.test(html) ? {} : { roll: 72 });
const title = (html) => (/<title>([^<]+)<\/title>/i.exec(html)?.[1] || (whole(html) ? 'statement' : 'purchase-receipt')).trim().replace(/[\\/:*?"<>|]+/g, ' ');

export const print = (html) => { printHtml(buildReceiptPdfHtml(html)); return { success: true }; };
export const savePaper = async (html, name) => { await savePdf(buildReceiptPdfHtml(html), `${name || title(html)}.pdf`, size(html)); return { success: true }; };
export const savePicture = async (html, name) => { await saveImage(buildReceiptPdfHtml(html), `${name}.png`); return { success: true }; };
export const openPaper = (html) => {
  const url = URL.createObjectURL(new Blob([buildReceiptPdfHtml(html)], { type: 'text/html' }));
  window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { success: true };
};
