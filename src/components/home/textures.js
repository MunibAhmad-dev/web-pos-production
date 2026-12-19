// Everything printed, shown or written in the 3D counter is drawn here on canvases, so the
// scene needs no image downloads. All names and amounts are samples; they describe ONE bill
// (INV-1042, Rs. 4,790) and must keep agreeing with each other across the surfaces.
import * as THREE from 'three';

const SANS = '"Archivo Variable", Archivo, Arial, sans-serif';
const URDU = '"OsaTech Urdu", "Noto Nastaliq Urdu", serif';

export const INK = '#0e1b2c';

export async function loadSceneFonts() {
  if (!document.fonts?.load) return;
  const wait = Promise.all([
    document.fonts.load('600 24px "Archivo Variable"', 'Rs 0'),
    document.fonts.load('700 40px "OsaTech Urdu"', 'کھاتہ'),
  ]).catch(() => {});
  // A slow font must never hold the page back.
  await Promise.race([wait, new Promise(r => setTimeout(r, 2500))]);
}

export function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, ctx, texture, w, h };
}

export function text(ctx, str, x, y, { size = 24, weight = 500, color = INK, align = 'left', font = SANS } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

export function box(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

const ITEMS = [
  ['Basmati rice 5 kg', '1', '2,450'],
  ['Cooking oil 3 L', '1', '1,980'],
  ['Sugar 2 kg', '1', '360'],
];

/* ── The bill ─────────────────────────────────────────────────────────────── */

/** Largest size (up to `max`) at which `str` fits in `width`. */
function fit(ctx, str, width, max, weight) {
  ctx.font = `${weight} ${max}px ${SANS}`;
  const wide = ctx.measureText(str).width;
  return wide > width ? Math.max(24, Math.floor((max * width) / wide)) : max;
}

/** The bill. draw({ name, address, number, customer }) reprints it for another shop. */
export function billTexture() {
  const s = surface(640, 1984);
  const { ctx, w, h } = s;
  let last = '';
  const draw = ({ name = 'Al-Madina Store', address = 'Main Bazaar', number = 'INV-1042', customer = 'Bilal Ahmed' } = {}) => {
    const key = [name, address, number, customer].join('|');
    if (key === last) return;
    last = key;
    ctx.fillStyle = '#fdfdfb';
    ctx.fillRect(0, 0, w, h);
    const dash = (y) => {
      ctx.strokeStyle = '#3a4450';
      ctx.setLineDash([12, 9]);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(w - 48, y); ctx.stroke();
      ctx.setLineDash([]);
    };
    text(ctx, name, w / 2, 150, { size: fit(ctx, name, w - 72, 66, 800), weight: 800, align: 'center' });
    text(ctx, address, w / 2, 212, { size: fit(ctx, address, w - 72, 38, 500), align: 'center' });
    dash(268);
    text(ctx, 'Bill', 48, 340, { size: 38 });
    text(ctx, number, w - 48, 340, { size: 38, weight: 700, align: 'right' });
    text(ctx, 'Date', 48, 400, { size: 38 });
    text(ctx, '19 Dec, 6:42 pm', w - 48, 400, { size: 38, align: 'right' });
    text(ctx, 'Customer', 48, 460, { size: 38 });
    text(ctx, customer, w - 48, 460, { size: 38, weight: 700, align: 'right' });
    dash(512);
    ITEMS.forEach(([name, qty, amount], i) => {
      const y = 600 + i * 134;
      text(ctx, name, 48, y, { size: 44, weight: 700 });
      text(ctx, `${qty} × ${amount}`, 48, y + 52, { size: 36, color: '#3a4450' });
      text(ctx, amount, w - 48, y + 52, { size: 42, weight: 600, align: 'right' });
    });
    dash(976);
    text(ctx, 'Total', 48, 1082, { size: 62, weight: 800 });
    text(ctx, 'Rs. 4,790', w - 48, 1082, { size: 62, weight: 800, align: 'right' });
    box(ctx, 48, 1130, w - 96, 88, 8, INK);
    text(ctx, 'Added to khata', w / 2, 1189, { size: 42, weight: 700, color: '#fff', align: 'center' });
    text(ctx, 'Previous balance', 48, 1290, { size: 38 });
    text(ctx, '13,000', w - 48, 1290, { size: 38, align: 'right' });
    text(ctx, 'New balance', 48, 1350, { size: 38, weight: 700 });
    text(ctx, '17,790', w - 48, 1350, { size: 38, weight: 700, align: 'right' });
    dash(1404);
    text(ctx, 'شکریہ', w / 2, 1524, { size: 74, weight: 700, align: 'center', font: URDU });
    // barcode
    let x = 110;
    let seed = 1042;
    while (x < w - 110) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const bar = 3 + (seed >> 8) % 8;
      ctx.fillStyle = INK;
      ctx.fillRect(x, 1612, bar, 170);
      x += bar + 4 + (seed >> 16) % 8;
    }
    text(ctx, number, w / 2, 1838, { size: 34, align: 'center' });
    s.texture.needsUpdate = true;
  };
  draw();
  return { texture: s.texture, draw };
}

/* ── Counter screen ───────────────────────────────────────────────────────── */

export function counterScreen() {
  const s = surface(1400, 860);
  let last = '';
  let shop = 'Al-Madina Store';
  const draw = (offline) => {
    const key = `${offline}|${shop}`;
    if (key === last) return;
    last = key;
    const { ctx, w, h } = s;
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, 96);
    text(ctx, shop, 44, 62, { size: fit(ctx, shop, 880, 36, 700), weight: 700 });
    box(ctx, w - 400, 24, 360, 50, 25, offline ? '#f6c344' : '#dff3e6');
    text(ctx, offline ? 'Offline, still billing' : 'Online', w - 220, 59, {
      size: 27, weight: 700, align: 'center', color: offline ? '#3a2a00' : '#0d6b35',
    });
    // cart
    box(ctx, 36, 128, 836, 696, 18, '#fff');
    text(ctx, 'Item', 76, 192, { size: 25, color: '#5b6776' });
    text(ctx, 'Qty', 610, 192, { size: 25, color: '#5b6776', align: 'right' });
    text(ctx, 'Amount', 832, 192, { size: 25, color: '#5b6776', align: 'right' });
    ITEMS.forEach(([name, qty, amount], i) => {
      const y = 280 + i * 106;
      ctx.fillStyle = '#e3e8ee';
      ctx.fillRect(76, y - 64, 756, 2);
      text(ctx, name, 76, y, { size: 36, weight: 600 });
      text(ctx, qty, 610, y, { size: 36, align: 'right' });
      text(ctx, amount, 832, y, { size: 36, weight: 600, align: 'right' });
    });
    if (offline) {
      box(ctx, 76, 690, 756, 94, 14, '#fff4d6');
      text(ctx, 'Saved on this PC. Uploads when internet returns.', 104, 748, { size: 29, weight: 600, color: '#5a4100' });
    }
    // payment
    box(ctx, 904, 128, 460, 696, 18, '#fff');
    text(ctx, 'Bilal Ahmed', 944, 198, { size: 34, weight: 700 });
    text(ctx, 'Khata balance 13,000', 944, 242, { size: 26, color: '#5b6776' });
    text(ctx, 'Total', 944, 350, { size: 30, color: '#5b6776' });
    text(ctx, 'Rs. 4,790', 944, 426, { size: 72, weight: 800 });
    ['Cash', 'Card', 'Khata'].forEach((label, i) => {
      const on = label === 'Khata';
      box(ctx, 944 + i * 130, 500, 118, 84, 12, on ? '#0b63b5' : '#eef2f6');
      text(ctx, label, 1003 + i * 130, 552, { size: 29, weight: 700, align: 'center', color: on ? '#fff' : INK });
    });
    box(ctx, 944, 676, 378, 108, 14, INK);
    text(ctx, 'Print bill', 1133, 743, { size: 38, weight: 700, align: 'center', color: '#fff' });
    s.texture.needsUpdate = true;
  };
  draw(false);
  return { texture: s.texture, draw, setShop: (name) => { shop = name; } };
}

/* ── Khata register ───────────────────────────────────────────────────────── */

const KHATA_ROWS = [
  ['12 Dec', 'Bill 1031', '18,500', '', '18,500'],
  ['14 Dec', 'Cash paid', '', '10,000', '8,500'],
  ['15 Dec', 'Bill 1038', '6,200', '', '14,700'],
  ['17 Dec', 'Return', '', '1,700', '13,000'],
];

function ruledPage(ctx, w, h) {
  ctx.fillStyle = '#fbf6e6';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(70,110,160,.32)';
  ctx.lineWidth = 2;
  for (let y = 236; y < h - 60; y += 82) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
}

function columns(ctx, xs, h) {
  ctx.strokeStyle = 'rgba(178,28,42,.6)';
  ctx.lineWidth = 2.5;
  xs.forEach(x => [0, 7].forEach(o => {
    ctx.beginPath(); ctx.moveTo(x + o, 154); ctx.lineTo(x + o, h); ctx.stroke();
  }));
}

/** Right page. `written` 0..1 writes the new bill into the next empty row. */
export function khataPage() {
  const s = surface(1024, 1340);
  let last = -1;
  const steps = 26;
  const draw = (written) => {
    const step = Math.round(written * steps);
    if (step === last) return;
    last = step;
    const { ctx, w, h } = s;
    ruledPage(ctx, w, h);
    columns(ctx, [196, 520, 686, 846], h);
    text(ctx, 'Bilal Ahmed', 48, 108, { size: 62, weight: 800 });
    ['Date', 'Detail', 'Bill', 'Paid', 'Balance'].forEach((c, i) => {
      text(ctx, c, [48, 222, 674, 834, 996][i], 212, { size: 29, weight: 600, color: '#8c1a26', align: i > 1 ? 'right' : 'left' });
    });
    const row = ([d, t, dr, cr, bal], i, color = INK, weight = 600) => {
      const y = 302 + i * 82;
      text(ctx, d, 48, y, { size: 34, color, weight });
      text(ctx, t, 222, y, { size: 36, color, weight });
      text(ctx, dr, 674, y, { size: 36, color, weight, align: 'right' });
      text(ctx, cr, 834, y, { size: 36, color: '#0d6b35', weight, align: 'right' });
      text(ctx, bal, 996, y, { size: 36, color, weight: 700, align: 'right' });
    };
    KHATA_ROWS.forEach((r, i) => row(r, i));
    if (step > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 236 + 4 * 82, (w * step) / steps, 82);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,205,70,.5)';
      ctx.fillRect(0, 238 + 4 * 82, w, 79);
      row(['19 Dec', 'Bill 1042', '4,790', '', '17,790'], 4, '#9a1420', 700);
      ctx.restore();
    }
    s.texture.needsUpdate = true;
  };
  draw(0);
  return { texture: s.texture, draw };
}

/** Left page: the index of customers. */
export function khataIndex() {
  const s = surface(1024, 1340);
  const { ctx, w, h } = s;
  ruledPage(ctx, w, h);
  columns(ctx, [720], h);
  text(ctx, 'Customers', 48, 108, { size: 62, weight: 800 });
  text(ctx, 'Name', 48, 212, { size: 29, weight: 600, color: '#8c1a26' });
  text(ctx, 'Balance', 976, 212, { size: 29, weight: 600, color: '#8c1a26', align: 'right' });
  [
    ['Adnan Bakers', '42,300'], ['Bilal Ahmed', '13,000'], ['City Canteen', '8,150'],
    ['Haji Rafiq', '2,400'], ['Kashif Traders', '61,900'], ['Noor Hotel', '27,650'],
    ['Rana General Store', '32,000'], ['Saleem & Sons', '5,200'],
  ].forEach(([n, b], i) => {
    const y = 302 + i * 82;
    text(ctx, n, 48, y, { size: 36, weight: 500 });
    text(ctx, b, 976, y, { size: 36, weight: 600, align: 'right' });
  });
  s.texture.needsUpdate = true;
  return s.texture;
}

export function khataCover() {
  const s = surface(1024, 1340);
  const { ctx, w, h } = s;
  ctx.fillStyle = '#8f1420';
  ctx.fillRect(0, 0, w, h);
  // cloth weave
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)';
    ctx.fillRect(Math.random() * w, Math.random() * h, i % 3 ? 12 : 2, i % 3 ? 2 : 12);
  }
  ctx.strokeStyle = '#e8b54a';
  ctx.lineWidth = 8;
  ctx.strokeRect(70, 70, w - 140, h - 140);
  ctx.lineWidth = 3;
  ctx.strokeRect(92, 92, w - 184, h - 184);
  text(ctx, 'کھاتہ', w / 2, 690, { size: 280, weight: 700, color: '#f0c35c', align: 'center', font: URDU });
  s.texture.needsUpdate = true;
  return s.texture;
}

/* ── Stock ────────────────────────────────────────────────────────────────── */

export function cartonTexture(label, sub, side = false) {
  const s = surface(640, 480);
  const { ctx, w, h } = s;
  ctx.fillStyle = '#c48f56';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,235,200,.07)' : 'rgba(80,45,10,.06)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 30 + Math.random() * 70, 1.5);
  }
  ctx.fillStyle = 'rgba(236,208,160,.75)';
  ctx.fillRect(0, 0, w, 54);
  const ink = '#4a2a0c';
  if (side) {
    // "this way up" arrows
    [230, 410].forEach(x => {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(x, 150); ctx.lineTo(x + 52, 220); ctx.lineTo(x + 18, 220); ctx.lineTo(x + 18, 340);
      ctx.lineTo(x - 18, 340); ctx.lineTo(x - 18, 220); ctx.lineTo(x - 52, 220);
      ctx.closePath(); ctx.fill();
    });
    ctx.fillRect(150, 366, 340, 12);
  } else {
    text(ctx, label, 48, 190, { size: 76, weight: 800, color: ink });
    text(ctx, sub, 48, 258, { size: 44, weight: 600, color: ink });
    box(ctx, 48, 320, 210, 96, 4, '#f7efe0');
    for (let x = 62, i = 0; x < 244; i++) {
      const b = 3 + ((i * 7) % 5);
      ctx.fillStyle = ink;
      ctx.fillRect(x, 334, b, 68);
      x += b + 4 + ((i * 3) % 4);
    }
  }
  s.texture.needsUpdate = true;
  return s.texture;
}

export function bagLabel() {
  const s = surface(512, 720);
  const { ctx, w, h } = s;
  ctx.fillStyle = '#f7f4ea';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0f7a43';
  ctx.fillRect(0, 150, w, 330);
  text(ctx, 'Basmati', w / 2, 300, { size: 104, weight: 800, color: '#fff', align: 'center' });
  text(ctx, 'rice', w / 2, 396, { size: 84, weight: 600, color: '#ffe08a', align: 'center' });
  text(ctx, '5 kg', w / 2, 600, { size: 92, weight: 800, color: '#0f7a43', align: 'center' });
  s.texture.needsUpdate = true;
  return s.texture;
}

/** Shelf ticket with the live count. */
export function stockTicket() {
  const s = surface(900, 560);
  let last = null;
  const draw = (count) => {
    if (count === last) return;
    last = count;
    const { ctx, w, h } = s;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0b63b5';
    ctx.fillRect(0, 0, w, 120);
    text(ctx, 'Basmati rice 5 kg', 44, 80, { size: 54, weight: 700, color: '#fff' });
    text(ctx, String(count), 44, 400, { size: 270, weight: 800 });
    text(ctx, 'bags in stock', 400, 330, { size: 52, weight: 600, color: '#3a4450' });
    text(ctx, `${Math.floor(count / 4)} cartons, ${count % 4} loose`, 400, 396, { size: 44, color: '#3a4450' });
    text(ctx, 'Rs. 2,450', 44, 506, { size: 54, weight: 700 });
    s.texture.needsUpdate = true;
  };
  draw(48);
  return { texture: s.texture, draw };
}

/* ── Owner's phone ────────────────────────────────────────────────────────── */

export function phoneScreen() {
  const s = surface(720, 1480);
  const bars = [42, 58, 47, 66, 54, 78, 61, 72, 69, 88];
  let last = null;
  const draw = (arrive) => {
    const step = Math.round(arrive * 24);
    if (step === last) return;
    last = step;
    const t = step / 24;
    const { ctx, w, h } = s;
    ctx.fillStyle = '#f2f5f8';
    ctx.fillRect(0, 0, w, h);
    text(ctx, '6:42', 56, 76, { size: 32, weight: 700 });
    text(ctx, 'Al-Madina Store', 48, 186, { size: 48, weight: 800 });
    ctx.fillStyle = '#18a558';
    ctx.beginPath(); ctx.arc(60, 232, 9, 0, 7); ctx.fill();
    text(ctx, 'Synced just now', 82, 242, { size: 30, color: '#3a4450' });

    box(ctx, 40, 284, w - 80, 262, 30, '#0b63b5');
    text(ctx, 'Today’s sales', 80, 352, { size: 34, weight: 500, color: '#fff' });
    const sales = Math.round(79410 + 4790 * t);
    text(ctx, `Rs. ${sales.toLocaleString('en-US')}`, 80, 456, { size: 88, weight: 800, color: '#fff' });
    text(ctx, `${t > 0.5 ? 38 : 37} bills`, 80, 510, { size: 32, color: '#fff' });

    box(ctx, 40, 574, w - 80, 330, 30, '#fff');
    text(ctx, 'Last 10 days', 80, 638, { size: 32, weight: 700 });
    bars.forEach((b, i) => {
      const isToday = i === bars.length - 1;
      const bh = (isToday ? 80 + 14 * t : b) * 2;
      box(ctx, 80 + i * 57, 870 - bh, 40, bh, [8, 8, 0, 0], isToday ? '#0b63b5' : '#c6d9ec');
    });

    text(ctx, 'Latest bills', 48, 980, { size: 36, weight: 700 });
    const rows = [['Noor Hotel', 'Cash', '12,400'], ['Walk-in', 'Cash', '1,850'], ['Kashif Traders', 'Khata', '32,000']];
    // the new bill pushes the others down
    const slide = 122 * t;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 1006, w, h - 1006); ctx.clip();
    const line = ([n, how, amt], y, hot) => {
      box(ctx, 40, y, w - 80, 108, 24, hot ? '#fff0c2' : '#fff');
      text(ctx, n, 76, y + 50, { size: 34, weight: 700 });
      text(ctx, how, 76, y + 88, { size: 27, color: '#3a4450' });
      text(ctx, amt, w - 76, y + 66, { size: 38, weight: 700, align: 'right' });
    };
    if (t > 0) line(['Bilal Ahmed', 'Khata', '4,790'], 1010 - 122 + slide, true);
    rows.forEach((r, i) => line(r, 1010 + slide + i * 122, false));
    ctx.restore();
    s.texture.needsUpdate = true;
  };
  draw(0);
  return { texture: s.texture, draw };
}

/** Soft dark patch that seats an object on the counter. */
export function contactShadow() {
  const s = surface(256, 256);
  const { ctx } = s;
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,.62)');
  g.addColorStop(0.45, 'rgba(0,0,0,.36)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  s.texture.needsUpdate = true;
  return s.texture;
}
