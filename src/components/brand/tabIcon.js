// The browser-tab icon, drawn live: the ring on a tile. It turns once when the page opens and
// takes the colour of the chapter being read. Browsers that ignore icon changes (Safari) keep
// the still icon from index.html.
import { TEETH_PATH } from './mark';

const SIZE = 64;
const TURN_MS = 900;
let link = null;
let ctx = null;
let timer = 0;
let shown = '';
let marked = false;
let plainTitle = null;

function draw(color, turn) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(0, 0, SIZE, SIZE, 15);
  ctx.fill();
  const light = isLight(color);
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.rotate(turn * Math.PI * 2);
  ctx.scale(0.46, 0.46);
  ctx.translate(-50, -50);
  const ink = light ? '14 27 44' : '255 255 255';
  const strip = ctx.createConicGradient((-36 * Math.PI) / 180, 50, 50);
  strip.addColorStop(0, `rgb(${ink} / .4)`);
  strip.addColorStop(0.34, `rgb(${ink} / .8)`);
  strip.addColorStop(0.62, `rgb(${ink} / 1)`);
  strip.addColorStop(1, `rgb(${ink} / 1)`);
  ctx.strokeStyle = strip;
  ctx.lineWidth = 25;
  ctx.beginPath();
  ctx.arc(50, 50, 37, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgb(${ink})`;
  ctx.fill(new Path2D(TEETH_PATH));
  ctx.restore();
  if (marked) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(48, 16, 16, 0, 7); ctx.fill();
    ctx.fillStyle = '#e0202f';
    ctx.beginPath(); ctx.arc(48, 16, 12, 0, 7); ctx.fill();
  }
  link.href = ctx.canvas.toDataURL('image/png');
}

function isLight(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 > 150;
}

/** Turn the tab icon once, ending on `color` (#rrggbb). Does nothing if it is already there. */
export function turnTabIcon(color, { force = false } = {}) {
  if (shown === color && !force) return;
  try {
    if (!ctx) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      // kept in ordinary memory: reading it back from the graphics card stalls the 3D page
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      document.querySelectorAll('link[rel="icon"]').forEach(l => l.remove());
      link = Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/png' });
      document.head.append(link);
    }
    shown = color;
    clearInterval(timer);
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(color, 0); return; }
    const start = performance.now();
    timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / TURN_MS);
      draw(color, 1 - (1 - t) ** 3);
      if (t === 1) clearInterval(timer);
    }, 50);
  } catch { /* the still icon stays */ }
}

/** A red dot on the tab and "New reply" in its title, until the chat is read. */
export function markTab(on) {
  if (on === marked) return;
  marked = on;
  if (on) {
    plainTitle = document.title;
    document.title = 'New reply from OsaTech';
  } else if (document.title === 'New reply from OsaTech') document.title = plainTitle;
  turnTabIcon(shown || '#0b63b5', { force: true });
}
