import { formatInvoiceId } from "./receipt";
function isWeightBased(p) {
  if (p.unit && !["feet", "ft", "kg", "g", "gram"].includes(String(p.unit).toLowerCase().trim()) && !p.is_bakery && !p.is_dry_fruit) {
    return false;
  }
  return (p.unit_type === "kg" || p.unit_type === "gram" || p.unit_type === "feet" || p.unit === "feet" || p.unit === "ft") && !!p.auto_price_by_weight && !!p.price_per_kg;
}
const fmtPKR = (n) => {
  const s = Math.round(n).toString();
  const formatted = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return "PKR " + formatted;
};
function consolidateReceiptItems(items) {
  const map = /* @__PURE__ */ new Map();
  const order = [];
  items.forEach((item) => {
    const wb = isWeightBased(item);
    const isWs = !!(item.ws_carton_qty && item.ws_carton_qty > 0);
    if (wb || isWs) {
      const ukey = `__${order.length}`;
      order.push(ukey);
      map.set(ukey, { ...item });
    } else {
      const key = `${item.name}||${item.price}`;
      if (map.has(key)) {
        map.get(key).quantity = (map.get(key).quantity || 0) + (item.quantity || 0);
      } else {
        order.push(key);
        map.set(key, { ...item });
      }
    }
  });
  return order.map((k) => map.get(k));
}
function buildReceiptHtml(data) {
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const itemsHtml = consolidateReceiptItems(data.items).map((item) => {
    const wb = isWeightBased(item);
    const isWs = !!(item.ws_carton_qty && item.ws_carton_qty > 0);
    let lineTotal, qtyLabel, rateLabel, subLine = "";
    if (isWs) {
      const cartons = item.ws_cartons ?? 0;
      const boxes = item.ws_boxes ?? 0;
      const cqty = item.ws_carton_qty;
      const bn = item.ws_box_name || "box";
      const boxPx = item.price;
      const totalBoxes = item.quantity;
      lineTotal = boxPx * totalBoxes;
      qtyLabel = fmtWsQty2(cartons, boxes, bn);
      rateLabel = `@ ${fmtPKR(boxPx)}/${bn}`;
      if (cartons > 0 && boxes > 0) {
        subLine = `<div class="r-rate">${cartons}ctn\xD7${cqty}${bn} + ${boxes}${bn} = ${totalBoxes}${bn}</div>`;
      } else if (cartons > 0) {
        subLine = `<div class="r-rate">${cartons}ctn \xD7 ${cqty}${bn} = ${totalBoxes}${bn}</div>`;
      }
    } else if (wb) {
      lineTotal = item.price;
      qtyLabel = `${item.quantity}${item.unit_type === "gram" ? "g" : item.unit_type === "feet" || item.unit === "feet" || item.unit === "ft" ? "ft" : "kg"}`;
      rateLabel = `@ ${fmtPKR(item.price_per_kg)}/${item.unit_type === "feet" || item.unit === "feet" || item.unit === "ft" ? "ft" : item.unit_type === "gram" ? "100g" : "kg"}`;
    } else {
      lineTotal = item.price * item.quantity;
      qtyLabel = String(item.quantity);
      rateLabel = `@ ${fmtPKR(item.price)}`;
    }
    const amtNum = Math.round(lineTotal).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `<tr>
       <td class="r-qty">${qtyLabel}</td>
       <td class="r-name">${item.urdu_name ? `<div class="r-urdu" dir="rtl" lang="ur">${esc(item.urdu_name)}</div><div class="r-eng">${esc(item.name)}</div>` : `<div>${esc(item.name)}</div>`}${subLine}<div class="r-rate">${rateLabel}</div></td>
       <td class="r-amt">${amtNum}</td>
     </tr>`;
  }).join("");
  const body = `
    ${data.settings.store_logo ? `<img src="${data.settings.store_logo}" style="max-height:52px;display:block;margin:0 auto 4px"/>` : ""}
    <h2>${esc(data.settings.store_name)}</h2>
    ${data.settings.store_address ? `<p class="center sub">${esc(data.settings.store_address)}</p>` : ""}
    ${data.settings.store_phone ? `<p class="center sub">Tel: ${esc(data.settings.store_phone)}</p>` : ""}
    ${data.settings.owner_email ? `<p class="center sub">${esc(data.settings.owner_email)}</p>` : ""}
    <div class="divider"></div>
    <p class="center inv-no">INVOICE: ${formatInvoiceId(data.saleId, data.date)}</p>
    <p class="center inv-date">${esc(data.date)}</p>
    ${data.customerName ? `<div class="meta-line"><span>Customer:</span> <strong>${esc(data.customerName)}</strong></div>${data.customerPhone ? `<div class="meta-line"><span>Tel:</span> <strong>${esc(data.customerPhone)}</strong></div>` : ""}` : ""}
    <table class="r-items">
      <thead>
        <tr><th class="r-qty">QTY</th><th class="r-name">ITEM</th><th class="r-amt">AMOUNT</th></tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div class="total-row sub-row"><span>Subtotal</span><span>${fmtPKR(data.subtotal)}</span></div>
    ${Number(data.discount) > 0 ? `<div class="total-row sub-row"><span>Discount</span><span>- ${fmtPKR(Number(data.discount))}</span></div>` : ""}
    <div class="total-row grand-row"><span>TOTAL</span><span>${fmtPKR(data.total)}</span></div>
    ${data.amountPaid !== void 0 ? `<div class="total-row sub-row"><span>Amount Paid</span><span>${fmtPKR(data.amountPaid)}</span></div>` : ""}
    ${data.balance !== void 0 && data.balance !== 0 ? `<div class="total-row sub-row"><span>${data.balance < 0 ? "Remaining Balance" : "Change Due"}</span><span>${fmtPKR(Math.abs(data.balance))}</span></div>` : ""}
    ${(() => {
    const prevDue = (data.previousDues ?? 0) + (data.khataBalance ?? 0);
    const curDue = Math.max(0, -(data.balance ?? 0));
    if (!data.customerName || prevDue === 0 && curDue === 0) return "";
    const grandTotal = prevDue + curDue;
    return `<div class="divider"></div>
        ${prevDue > 0 ? `<div class="total-row sub-row" style="color:#b91c1c"><span>Previous Balance</span><span>${fmtPKR(prevDue)}</span></div>` : ""}
        ${curDue > 0 ? `<div class="total-row sub-row" style="color:#b91c1c"><span>This Bill Due</span><span>${fmtPKR(curDue)}</span></div>` : ""}
        <div class="total-row sub-row" style="color:#7f1d1d;font-weight:700"><span>Total Outstanding</span><span>${fmtPKR(grandTotal)}</span></div>`;
  })()}
    <div class="total-row sub-row"><span>Payment</span><span>${data.paymentMethod === "online" ? "ONLINE PAYMENT" : data.paymentMethod.toUpperCase()}</span></div>
    <div class="divider"></div>
    <div style="text-align:center;margin-top:6px;">
      <div class="footer-msg">${esc(data.settings.receipt_footer)}</div>
      ${data.settings.show_ceo_on_bill && data.settings.ceo_name ? `<div style="font-size:10px;font-weight:700;margin-top:4px">${esc(data.settings.ceo_name)}</div><div style="font-size:9px;color:#555">CEO / Owner</div>` : ""}
      <div class="footer-credit">Software by +923298748232</div>
    </div>
  `;
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
  <style>
    @page{margin:0;padding:0;size:72mm auto}
    *{box-sizing:border-box;margin:0;padding:0}
    html{width:72mm;margin:0;padding:0}
    body{font-family:'Segoe UI','Arial','Helvetica Neue',sans-serif;font-size:12px;font-weight:600;line-height:1.45;width:72mm;margin:0;padding:4px 8px 20px 8px;background:#fff;color:#000}
    @media screen{html{width:100%;height:fit-content;background:#e8e8e8;padding:12px 0}body{margin:0 auto}}
    h2{text-align:center;font-size:15px;font-weight:800;margin-bottom:2px;letter-spacing:.3px}
    p{margin:1px 0}.center{text-align:center}.sub{font-size:11px;font-weight:600}
    .inv-no{font-weight:800;font-size:13px;margin-top:2px}.inv-date{font-size:11px;font-weight:700;margin-top:1px}
    .meta-line{font-size:11px;font-weight:600;margin:2px 0}.meta-line span{font-weight:700}
    .divider{display:block;border-bottom:1px solid #000;margin:4px 0;width:100%}
    .r-items{width:100%;border-collapse:collapse;table-layout:fixed;margin:4px 0 2px}
    .r-items th{font-size:12px;font-weight:800;text-transform:uppercase;text-align:left;padding:3px 2px;border-top:2px solid #000;border-bottom:2px solid #000}
    .r-items td{font-size:13px;font-weight:700;padding:4px 2px;vertical-align:top;border-bottom:1px dashed #000}
    .r-items .r-qty{width:28px;text-align:center;font-weight:800}
    .r-items .r-amt{width:70px;text-align:right;white-space:nowrap;overflow:hidden}
    .r-items .r-name{word-break:break-word;overflow:hidden}
    .r-items .r-rate{font-size:11px;font-weight:600;margin-top:1px}
    .r-items .r-urdu{font-size:14px;font-weight:700;color:#047857;direction:rtl;text-align:right;font-family:'Noto Nastaliq Urdu','Arial Unicode MS',serif;line-height:1.3}
    .r-items .r-eng{font-size:10px;color:#6b7280;margin-top:1px}
    .total-row{display:flex;justify-content:space-between;gap:4px;font-weight:800;font-size:14px;margin-top:3px}
    .total-row>span:last-child{white-space:nowrap}
    .total-row.sub-row{font-size:12px;font-weight:700;margin-top:2px}
    .total-row.grand-row{font-size:15px;font-weight:800;margin-top:4px;border-top:2px solid #000;border-bottom:2px solid #000;padding:3px 0}
    .footer-msg{font-size:13px;font-weight:800}.footer-credit{font-size:10px;font-weight:600;margin-top:6px}
    img{max-width:100%;height:auto}
  </style></head><body>${body}</body></html>`;
}
function buildFormalInvoiceHtml(data) {
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pkrNum = (n) => Math.round(n).toLocaleString("en-PK");
  const paidAmt = data.amountPaid !== void 0 ? data.amountPaid : data.total;
  const balAmt = data.balance !== void 0 ? data.balance : 0;
  let balanceRow = "";
  if (balAmt < 0) balanceRow = `<tr><td class="label">REMAINING BALANCE</td><td class="value">PKR ${pkrNum(Math.abs(balAmt))}</td></tr>`;
  else if (balAmt > 0) balanceRow = `<tr><td class="label">CHANGE DUE</td><td class="value">PKR ${pkrNum(balAmt)}</td></tr>`;
  else balanceRow = `<tr><td class="label">BALANCE</td><td class="value">PKR 0</td></tr>`;
  const prevDues = (Number(data.previousDues) || 0) + (Number(data.khataBalance) || 0);
  const curDueFml = Math.max(0, -balAmt);
  const prevDuesRows = data.customerName && (prevDues > 0 || curDueFml > 0) ? (() => {
    const grandOutstanding = prevDues + curDueFml;
    return `
    ${prevDues > 0 ? `<tr style="background:#fff5f5"><td class="label" style="color:#991b1b;font-weight:700">PREVIOUS BALANCE</td><td class="value" style="color:#991b1b">PKR ${pkrNum(prevDues)}</td></tr>` : ""}
    ${curDueFml > 0 ? `<tr style="background:#fff5f5"><td class="label" style="color:#991b1b;font-weight:700">THIS BILL DUE</td><td class="value" style="color:#991b1b">PKR ${pkrNum(curDueFml)}</td></tr>` : ""}
    <tr style="background:#fee2e2"><td class="label" style="color:#7f1d1d;font-weight:800">TOTAL OUTSTANDING</td><td class="value" style="color:#7f1d1d;font-weight:800">PKR ${pkrNum(grandOutstanding)}</td></tr>`;
  })() : "";
  const rowsHtml = consolidateReceiptItems(data.items).map((item, idx) => {
    const wb = isWeightBased(item);
    const isWs = !!(item.ws_carton_qty && item.ws_carton_qty > 0);
    let lineTotal, qtyLabel, rateLabel, wsSubLine = "";
    if (isWs) {
      const cartons = item.ws_cartons ?? 0;
      const boxes = item.ws_boxes ?? 0;
      const cqty = item.ws_carton_qty;
      const bn = item.ws_box_name || "box";
      const boxPx = item.price;
      const totalBoxes = item.quantity;
      lineTotal = boxPx * totalBoxes;
      qtyLabel = fmtWsQty2(cartons, boxes, bn);
      rateLabel = `PKR ${pkrNum(boxPx)}/${bn}`;
      if (cartons > 0 && boxes > 0) {
        wsSubLine = `<div style="font-size:7.5pt;color:#666;font-style:italic;margin-top:2px">${cartons} ctn \xD7 ${cqty} ${bn} + ${boxes} ${bn} = ${totalBoxes} ${bn}</div>`;
      } else if (cartons > 0) {
        wsSubLine = `<div style="font-size:7.5pt;color:#666;font-style:italic;margin-top:2px">${cartons} ctn \xD7 ${cqty} ${bn} = ${totalBoxes} ${bn}</div>`;
      }
    } else if (wb) {
      lineTotal = item.price;
      qtyLabel = `${item.quantity}${item.unit_type === "gram" ? "g" : item.unit_type === "feet" || item.unit === "feet" || item.unit === "ft" ? "ft" : "kg"}`;
      rateLabel = `PKR ${pkrNum(item.price_per_kg)}/${item.unit_type === "feet" || item.unit === "feet" || item.unit === "ft" ? "ft" : item.unit_type === "gram" ? "100g" : "kg"}`;
    } else {
      lineTotal = item.price * item.quantity;
      qtyLabel = String(item.quantity);
      rateLabel = `PKR ${pkrNum(item.price)}`;
    }
    const colorParts = [];
    if (item.color_name) colorParts.push(item.color_name);
    if (item.print_color_code && item.color_code) colorParts.push(item.color_code);
    const colorSubLine = colorParts.length ? `<div style="font-size:7.5pt;color:#666;font-style:italic;margin-top:2px">${colorParts.join(" \xB7 ")}</div>` : "";
    return `
    <tr class="item-row">
      <td class="center">${idx + 1}</td>
      <td>${item.urdu_name ? `<div style="font-size:11pt;font-weight:700;color:#047857;direction:rtl;text-align:right;font-family:'Noto Nastaliq Urdu','Arial Unicode MS',serif;line-height:1.3">${esc(item.urdu_name)}</div><div style="font-size:7.5pt;color:#6b7280;margin-bottom:1px">${esc(item.name)}</div>` : `<div>${esc(item.name)}</div>`}${wsSubLine}${colorSubLine}</td>
      <td class="center">${qtyLabel}</td>
      <td class="right">${rateLabel}</td>
      <td class="right amount-col">PKR ${pkrNum(lineTotal)}</td>
    </tr>`;
  }).join("");
  const notesLines = (data.settings.invoice_notes || data.settings.receipt_footer || "").split("\n").filter(Boolean).map((l) => `<div class="note-line">${l.replace(/^[•\-]\s*/, "")}</div>`).join("");
  const logoHtml = data.settings.store_logo ? `<img src="${data.settings.store_logo}" class="logo" alt="logo"/>` : "";
  const storeName = data.settings.store_name || "Store Name";
  const storeAddr = data.settings.store_address || "";
  const storePhone = data.settings.store_phone || "";
  const storeEmail = data.settings.owner_email || "";
  const customerName = data.customerName || "Walk-in Customer";
  const invoiceNo = formatInvoiceId(data.saleId, data.date);
  const ceoName = data.settings.ceo_name || "";
  const showCeo = !!data.settings.show_ceo_on_bill && !!ceoName;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<title>Invoice ${invoiceNo}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  @page{size:A4;margin:0}
  html,body{background:#fff;color:#1a1a1a;font-family:Arial,Helvetica,sans-serif;font-size:10pt}
  .page{max-width:210mm;width:100%;padding:10mm 12mm 8mm;background:#fff}
  @media screen {
    html,body{background:#fff;margin:0;padding:0}
    .page{width:100%;max-width:210mm;padding:12px 14px}
  }
  @media print {
    html,body{background:#fff;display:block;padding:0}
    .page{width:210mm;box-shadow:none}
  }

  /* Header */
  .hdr{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:7px;border-bottom:3px solid #cc0000;margin-bottom:7px}
  .brand{display:flex;align-items:center;gap:9px}
  .logo{height:48px;object-fit:contain}
  .store-name{font-size:18pt;font-weight:900;color:#cc0000;line-height:1.1}
  .store-sub{font-size:7.5pt;color:#555;margin-top:2px;line-height:1.5}
  .inv-meta{text-align:right}
  .inv-title{font-size:16pt;font-weight:900;color:#1a1a1a;letter-spacing:2px}
  .meta-row{font-size:8.5pt;color:#333;margin-top:3px}
  .meta-row span{font-weight:bold}

  /* Bill-to bar */
  .bill-bar{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:7px;padding:5px 9px;background:#fafafa;border:1px solid #e8e8e8;border-radius:3px}
  .bill-section{flex:1}
  .bill-section.right{text-align:right}
  .bill-lbl{font-size:6.5pt;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.5px}
  .bill-name{font-size:10pt;font-weight:800;color:#1a1a1a;margin-top:2px}
  .bill-sub{font-size:7.5pt;color:#555;margin-top:1px;line-height:1.4}

  /* Items table */
  table{width:100%;border-collapse:collapse}
  thead tr{background:#cc0000;color:#fff}
  thead th{padding:5px 5px;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.5px;border:1px solid #aaa;white-space:nowrap}
  .item-row td{border:1px solid #ccc;padding:4px 5px;font-size:9pt;vertical-align:middle}
  .item-row:nth-child(even){background:#fafafa}
  .empty-row td{height:18px}
  .center{text-align:center}.right{text-align:right}.amount-col{font-weight:700}

  /* Bottom */
  .bottom{display:flex;justify-content:space-between;gap:14px;margin-top:7px;align-items:flex-start}
  .notes-box{flex:1;border:1px solid #e0e0e0;border-radius:4px;padding:6px 10px;background:#fffbf8}
  .notes-title{font-size:7.5pt;font-weight:700;color:#cc0000;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px}
  .note-line{font-size:7.5pt;color:#c00;line-height:1.6;padding-left:8px;position:relative}
  .note-line::before{content:"\u2022";position:absolute;left:0}
  .summary{min-width:190px}
  .summary table{width:100%}
  .summary td{border:1px solid #ccc;padding:4px 8px;font-size:9pt}
  .summary .label{color:#333}.summary .value{text-align:right;font-weight:600}
  .summary .discount-row td{color:#cc0000}
  .summary .grand-row td{font-weight:800;font-size:10pt;background:#f5f5f5}

  /* Footer \u2014 sits directly below summary with fixed spacing */
  .footer{margin-top:14px;padding-top:7px;border-top:2px solid #cc0000;display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;font-size:7.5pt;color:#555}
  .sign-block{display:flex;flex-direction:column;align-items:center;text-align:center}
  .sign-block.right-align{align-items:flex-end;text-align:right}
  .sign-lbl{font-size:7pt;color:#888;margin-bottom:14px;white-space:nowrap}
  .sign-line{border-bottom:1px solid #999;width:100%;margin-bottom:3px}
  .sign-name{font-size:7.5pt;font-weight:700;color:#333}

  @media print{html,body{width:210mm}.page{padding:8mm 10mm 6mm}}
</style>
</head><body><div class="page">

  <div class="hdr">
    <div class="brand">${logoHtml}<div><div class="store-name">${storeName}</div><div class="store-sub">${storeAddr ? storeAddr + "<br/>" : ""}${storePhone ? "Tel: " + storePhone : ""}${storeEmail ? (storePhone || storeAddr ? "<br/>" : "") + storeEmail : ""}</div></div></div>
    <div class="inv-meta"><div class="inv-title">INVOICE</div><div class="meta-row"><span>No:</span> ${invoiceNo}</div><div class="meta-row"><span>Date:</span> ${data.date}</div></div>
  </div>

  <div class="bill-bar">
    <div class="bill-section">
      <div class="bill-lbl">Bill To</div>
      <div class="bill-name">${esc(customerName)}</div>
      ${data.customerPhone || data.customerAddress ? `<div class="bill-sub">${data.customerPhone ? "Tel: " + esc(data.customerPhone) : ""}${data.customerPhone && data.customerAddress ? "<br/>" : ""}${data.customerAddress ? esc(data.customerAddress) : ""}</div>` : ""}
    </div>
    <div class="bill-section right">
      <div class="bill-lbl">From (Seller)</div>
      <div class="bill-name">${storeName}</div>
      <div class="bill-sub">${storeAddr}${storePhone ? "<br/>Tel: " + storePhone : ""}${storeEmail ? "<br/>" + storeEmail : ""}</div>
    </div>
  </div>

  <table>
    <thead><tr><th style="width:30px">S.No</th><th style="text-align:left">Description</th><th style="width:34px">Qty</th><th style="width:86px">Unit Price</th><th style="width:96px">Amount</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="bottom">
    <div class="notes-box"><div class="notes-title">Terms &amp; Notes</div>${notesLines || '<div class="note-line" style="color:#aaa;padding-left:0">No notes set.</div>'}</div>
    <div class="summary"><table>
      <tr><td class="label">AMOUNT</td><td class="value">PKR ${pkrNum(data.subtotal)}</td></tr>
      <tr class="discount-row"><td class="label">DISCOUNT</td><td class="value">${Number(data.discount) > 0 ? "- PKR " + pkrNum(Number(data.discount)) : "\u2014"}</td></tr>
      <tr class="grand-row"><td class="label">GRAND TOTAL</td><td class="value">PKR ${pkrNum(data.total)}</td></tr>
      <tr><td class="label">PAID</td><td class="value">PKR ${pkrNum(paidAmt)}</td></tr>
      ${balanceRow}
      ${prevDuesRows}
    </table></div>
  </div>

  <div class="footer">
    <div class="sign-block">
      <div class="sign-lbl">Customer Signature</div>
      <div class="sign-line"></div>
      <div class="sign-name">${customerName}</div>
    </div>
    <div class="sign-block">
      <div class="sign-lbl">Prepared By</div>
      <div class="sign-line"></div>
      <div class="sign-name">${storeName}</div>
    </div>
    <div class="sign-block right-align">
      <div class="sign-lbl">Authorized Signature</div>
      <div class="sign-line"></div>
      <div class="sign-name">${showCeo ? ceoName : storeName}</div>
      ${showCeo ? `<div style="font-size:6.5pt;color:#888;margin-top:1px">CEO / Owner</div>` : ""}
    </div>
  </div>

</div></body></html>`;
}
function buildInvoiceHtml(data) {
  return data.settings.invoice_style === "formal" ? buildFormalInvoiceHtml(data) : buildReceiptHtml(data);
}
function buildBillHtml(data) {
  return buildInvoiceHtml(data);
}
function buildSampleBillHtml(settings, style) {
  const mk = (id, name, price, quantity) => ({ id, product_id: null, name, price, quantity, is_custom: false });
  const items = [mk("s1", "Basmati Rice 5kg", 1450, 2), mk("s2", "Cooking Oil 1L", 620, 3), mk("s3", "Tea Leaves 950g", 1180, 1), mk("s4", "Sugar 1kg", 165, 4)];
  const subtotal = items.reduce((t, i) => t + i.price * i.quantity, 0);
  const discount = 100, total = subtotal - discount, paid = 4e3;
  return buildInvoiceHtml({
    saleId: 1795000000123456,
    items,
    subtotal,
    discount,
    total,
    paymentMethod: "credit",
    settings: { store_name: "", store_phone: "", store_address: "", receipt_footer: "Thank you!", store_logo: "", ...settings, invoice_style: style },
    date: (/* @__PURE__ */ new Date()).toLocaleString("en-PK", { day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }),
    customerName: "Sample Customer",
    customerPhone: "0300 1234567",
    customerAddress: "Shop 4, Main Bazar",
    amountPaid: paid,
    balance: paid - total,
    previousDues: 1500
  });
}
export {
  buildBillHtml,
  buildInvoiceHtml,
  buildSampleBillHtml
};
