import * as XLSX from 'xlsx';
import { localStamp } from '@/lib/customerAccount';

export const IMPORT_FIELDS = [
  ['name', 'Product name'], ['price', 'Selling price'], ['purchase_price', 'Cost price'], ['stock', 'Stock'],
  ['category', 'Category'], ['barcode', 'Barcode'], ['unit', 'Unit (pcs, kg…)'],
  ['carton_qty', 'Boxes in a carton'], ['box_qty', 'Pieces in a box'], ['piece_name', 'Name of one piece'], ['wholesale_price', 'Wholesale price'],
];

const ALIASES = {
  name: ['name', 'product name', 'item name', 'product', 'title', 'item', 'naam', 'item description', 'description', 'article'],
  price: ['price', 'selling price', 'sale price', 'retail price', 'mrp', 'rate', 'sp', 'retail', 'sell price', 'sale rate', 'selling rate', 's price', 'retail rate'],
  purchase_price: ['purchase price', 'cost', 'cost price', 'buy price', 'purchase', 'cp', 'buying price', 'pp', 'p price', 'landed price', 'net price', 'purchase rate', 'cost rate', 'purchase cost price'],
  stock: ['stock', 'quantity', 'qty', 'inventory', 'units', 'pieces', 'pcs', 'count', 'available', 'opening stock', 'opening qty', 'on hand', 'balance'],
  category: ['category', 'cat', 'type', 'group', 'department', 'section', 'product category', 'item category'],
  barcode: ['barcode', 'sku', 'code', 'product code', 'item code', 'upc', 'ean', 'barcode/sku', 'article code'],
  unit: ['unit', 'uom', 'unit of measure', 'measure', 'pack', 'packing', 'unit type'],
  carton_qty: ['carton qty', 'boxes per carton', 'carton size', 'carton quantity', 'pcs per carton', 'pieces per carton', 'units per carton', 'ctn qty', 'boxes per ctn', 'per carton'],
  box_qty: ['box qty', 'pieces per box', 'pcs per box', 'box quantity', 'box size', 'per box', 'units per box', 'pcs in box'],
  piece_name: ['piece name', 'unit name', 'individual unit', 'individual unit name', 'piece type', 'smallest unit', 'piece label', 'unit label'],
  wholesale_price: ['wholesale price', 'wholesale', 'carton price', 'ws price', 'bulk price', 'trade price', 'trader price', 'dealer price', 'case price', 'wholesale rate'],
};

/**
 * Matches a file's columns to ours, the desktop app's way: every column is scored against every
 * field and the best matches are handed out first. Going column by column sent our own export's
 * "Cost Price (PKR)" to the selling price, so importing an export back set every price to its cost.
 */
export function guessColumns(headers) {
  const norm = (h) => String(h).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[-_/]/g, ' ').replace(/\s+/g, ' ').trim();
  const pairs = [];
  for (const header of headers) {
    const n = norm(header);
    if (!n || /^margin\b|^profit\b|^%/.test(n)) continue; // worked-out columns from our own export
    for (const [field, aliases] of Object.entries(ALIASES)) {
      let best = 0;
      for (const a of aliases) {
        const al = a.replace(/[-_/]/g, ' ');
        if (n === al) best = Math.max(best, 1000);
        else if (new RegExp(`(^| )${al.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(n)) best = Math.max(best, 500 + al.length);
        else if (n.length >= 3 && al.includes(n)) best = Math.max(best, 100 + n.length);
      }
      if (best) pairs.push({ header, field, score: best });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const result = Object.fromEntries(headers.map((h) => [h, '__skip__']));
  const fields = new Set(); const used = new Set();
  for (const { header, field } of pairs) {
    if (fields.has(field) || used.has(header)) continue;
    result[header] = field; fields.add(field); used.add(header);
  }
  return result;
}

/** "Rs 1,250.50" and 1250.5 both read as 1250.5. */
export const readNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const m = String(v ?? '').replace(/,/g, '').match(/-?\d*\.?\d+/);
  return m ? Number(m[0]) : 0;
};

/** An Excel file's bytes, or the text of a .csv (read as text so Urdu names survive). */
export function readWorkbook(content) {
  const wb = XLSX.read(content, { type: typeof content === 'string' ? 'string' : 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  return { rows, headers: rows.length ? Object.keys(rows[0]) : [] };
}

/** Rows ready to look over before anything is saved. */
export function readRows(rawRows, columns, products) {
  const byBarcode = new Map(); const byName = new Map();
  for (const p of products) {
    for (const code of [p.barcode, p.barcode2]) { const c = String(code || '').trim(); if (c && !byBarcode.has(c)) byBarcode.set(c, p); }
    const n = String(p.name || '').trim().toLowerCase(); if (n && !byName.has(n)) byName.set(n, p);
  }
  const text = (v) => String(v ?? '').trim();
  const inFile = new Set();
  return rawRows.map((raw, i) => {
    const m = {};
    for (const [header, field] of Object.entries(columns)) if (field !== '__skip__') m[field] = raw[header];
    const row = {
      key: i, name: text(m.name), price: readNumber(m.price), purchase_price: readNumber(m.purchase_price), stock: readNumber(m.stock), hasStock: text(m.stock) !== '',
      category: text(m.category), barcode: text(m.barcode), unit: text(m.unit), carton_qty: Math.trunc(readNumber(m.carton_qty)), box_qty: Math.trunc(readNumber(m.box_qty)),
      piece_name: text(m.piece_name).toLowerCase(), wholesale_price: readNumber(m.wholesale_price),
    };
    const existing = (row.barcode && byBarcode.get(row.barcode)) || byName.get(row.name.toLowerCase()) || null;
    const id = row.barcode ? `b:${row.barcode}` : `n:${row.name.toLowerCase()}`;
    const repeat = row.name && inFile.has(id); inFile.add(id);
    return { ...row, existing, problem: !row.name ? 'No name' : row.price <= 0 ? 'No selling price' : repeat ? 'Twice in this file' : null };
  }).filter((r) => r.name || r.barcode || r.price > 0);
}

function save(rows, sheet, filename, widths) {
  const ws = XLSX.utils.json_to_sheet(rows);
  if (widths) ws['!cols'] = widths.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  const blob = new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export function exportProducts(products, wholesaleOn) {
  save(products.map((p) => ({
    Name: p.name, Category: p.category || '', 'Barcode/SKU': p.barcode || '', Unit: p.unit || '',
    'Cost Price (PKR)': p.purchase_price || 0, 'Selling Price (PKR)': p.price, Stock: p.stock ?? 0,
    'Margin (%)': p.purchase_price > 0 && p.price > 0 ? Number((((p.price - p.purchase_price) / p.price) * 100).toFixed(1)) : '',
    ...(wholesaleOn && { 'Boxes Per Carton': p.carton_qty || '', 'Pieces Per Box': p.box_qty || '', 'Individual Unit Name': p.piece_name || 'piece', 'Carton Price (PKR)': p.wholesale_price || '' }),
  })), 'Products', `products_${localStamp().slice(0, 10)}.xlsx`, [30, 15, 15, 10, 18, 20, 10, 12, ...(wholesaleOn ? [16, 16, 24, 18] : [])]);
}

export function downloadTemplate(wholesaleOn) {
  save([{
    Name: 'Sample product', 'Cost price': 100, 'Selling price': 150, Stock: 50, Category: 'General', Barcode: '1234567890', Unit: 'pcs',
    ...(wholesaleOn && { 'Boxes per carton': 10, 'Pieces per box': 24, 'Individual unit name': 'piece', 'Wholesale price': 3000 }),
  }], 'Import template', 'products_import_template.xlsx');
}
