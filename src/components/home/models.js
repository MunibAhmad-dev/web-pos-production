// The objects standing on the home page's 3D counter, modelled in code.
// Units: roughly 10 cm each. Every build* function returns its group plus the parts that move.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  billTexture, counterScreen, khataPage, khataIndex, khataCover,
  cartonTexture, bagLabel, stockTicket, phoneScreen,
} from './textures';

export const KHATA_X = 13;
export const STOCK_X = 27;
export const PHONE_X = 41;

/* ── Materials and small helpers ──────────────────────────────────────────── */

export function makeMaterials() {
  const std = (color, roughness, extra) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0, ...extra });
  return {
    shell: std('#f3f5f7', 0.36, { clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    shellDim: std('#d5dbe1', 0.5),
    graphite: std('#1d232b', 0.42, { clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    black: std('#0a0d11', 0.18, { clearcoat: 1, clearcoatRoughness: 0.08 }),
    steel: std('#c4cad1', 0.28, { metalness: 0.9 }),
    blue: std('#0f74d1', 0.35, { clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    page: std('#f4ecd4', 0.9),
    cloth: std('#8f1420', 0.75),
    kraft: std('#b98249', 0.88),
    kraftIn: std('#9c6b38', 0.95),
    bag: std('#f7f4ea', 0.42, { clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    tea: std('#9b5a2c', 0.18, { clearcoat: 1 }),
    cup: std('#ffffff', 0.22, { clearcoat: 0.8, clearcoatRoughness: 0.12 }),
  };
}

export const rbox = (w, h, d, r, mat) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), mat);
export const cyl = (r1, r2, h, mat, seg = 48) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
export const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

/** Screens are self-lit: no tone mapping and no reflections washing the text out. */
const screenMat = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false });

/** Flat panel with rounded corners and 0..1 uvs. */
function roundedPanel(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 10);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
  return g;
}

/* ── The till ─────────────────────────────────────────────────────────────── */

/** Where paper leaves the printer. */
export const SLOT = new THREE.Vector3(3.05, 1.24, 0.72);
export const PRINTER_YAW = -0.16;

export function buildTill(M) {
  const group = new THREE.Group();

  // cash drawer
  group.add(at(rbox(3.9, 0.74, 3.1, 0.07, M.graphite), 0, 0.4, 0));
  group.add(at(rbox(3.66, 0.5, 0.08, 0.035, M.shellDim), 0, 0.4, 1.55));
  const lock = at(cyl(0.085, 0.085, 0.05, M.steel), 0, 0.4, 1.61);
  lock.rotation.x = Math.PI / 2;
  group.add(lock);

  // monitor
  group.add(at(rbox(1.7, 0.09, 1.25, 0.04, M.shell), 0, 0.83, -0.1));
  const neck = at(rbox(0.5, 1.2, 0.2, 0.08, M.shell), 0, 1.4, -0.42);
  neck.rotation.x = 0.16;
  group.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 2.5, 0);
  head.rotation.x = -0.14;
  head.add(rbox(3.86, 2.46, 0.2, 0.1, M.shell));
  head.add(at(new THREE.Mesh(roundedPanel(3.72, 2.32, 0.07), M.black), 0, 0, 0.102));
  const screen = counterScreen();
  head.add(at(new THREE.Mesh(roundedPanel(3.52, 2.162, 0.03), screenMat(screen.texture)), 0, 0, 0.106));
  group.add(head);

  // thermal printer
  const printer = new THREE.Group();
  printer.position.set(SLOT.x, 0, SLOT.z);
  printer.rotation.y = PRINTER_YAW;
  printer.add(at(rbox(1.56, 1.02, 1.75, 0.14, M.shell), 0, 0.53, 0));
  printer.add(at(rbox(1.5, 0.3, 0.82, 0.12, M.graphite), 0, 1.1, -0.45));
  printer.add(at(rbox(1.5, 0.24, 0.72, 0.1, M.graphite), 0, 1.09, 0.42));
  printer.add(at(rbox(1.2, 0.06, 0.14, 0.02, M.black), 0, 1.16, 0));
  printer.add(at(rbox(1.2, 0.035, 0.05, 0.012, M.steel), 0, 1.2, 0.075));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 20, 12), new THREE.MeshBasicMaterial({ color: '#35e07f', toneMapped: false }));
  led.scale.z = 0.4;
  printer.add(at(led, 0.5, 0.82, 0.88));
  const feed = at(cyl(0.085, 0.085, 0.05, M.blue), 0.5, 0.58, 0.88);
  feed.rotation.x = Math.PI / 2;
  printer.add(feed);
  group.add(printer);

  group.add(buildScanner(M));
  return { group, screen };
}

/** Hand scanner resting in its stand. The profile is drawn side-on, then extruded. */
function buildScanner(M) {
  const g = new THREE.Group();
  g.position.set(-2.55, 0, 1.0);
  g.rotation.y = -0.75;

  const s = new THREE.Shape();
  s.moveTo(0.62, 0.3);
  s.lineTo(0.7, -0.2);
  s.quadraticCurveTo(0.3, -0.26, 0.04, -0.3);
  s.quadraticCurveTo(-0.16, -0.9, -0.34, -1.42);
  s.quadraticCurveTo(-0.52, -1.56, -0.72, -1.42);
  s.quadraticCurveTo(-0.6, -0.7, -0.66, -0.1);
  s.quadraticCurveTo(-0.68, 0.24, -0.3, 0.3);
  s.quadraticCurveTo(0.2, 0.38, 0.62, 0.3);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 8, curveSegments: 24 });
  geo.translate(0, 0, -0.18);

  const gun = new THREE.Group();
  gun.add(new THREE.Mesh(geo, M.graphite));
  const nose = at(rbox(0.1, 0.46, 0.6, 0.05, M.black), 0.75, 0.05, 0);
  nose.rotation.z = 0.16;
  gun.add(nose);
  const trigger = at(rbox(0.1, 0.3, 0.2, 0.05, M.blue), 0.08, -0.46, 0);
  trigger.rotation.z = -0.2;
  gun.add(trigger);
  gun.position.y = 1.72;
  gun.rotation.z = -0.16;
  g.add(gun);

  g.add(at(cyl(0.62, 0.68, 0.1, M.shell), -0.6, 0.06, 0));
  g.add(at(cyl(0.24, 0.32, 0.42, M.shell), -0.68, 0.3, 0));
  return g;
}

/* ── The bill ─────────────────────────────────────────────────────────────── */

const BILL_W = 1.02;
export const BILL_L = 3.16;
const ROWS = 56;

/** Thermal paper. Row 0 is the shop name, the first thing out of the printer. */
export class Bill {
  constructor() {
    const geo = new THREE.PlaneGeometry(BILL_W, BILL_L, 1, ROWS);
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    // A little self-light keeps thin white paper looking white instead of grey.
    const paper = billTexture();
    const map = paper.texture;
    this.print = paper.draw;
    const front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.62, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3 }));
    const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f5f5f2', roughness: 0.7, side: THREE.BackSide, emissive: '#ffffff', emissiveIntensity: 0.22 }));
    this.paper = [front.material, back.material];
    front.frustumCulled = back.frustumCulled = false;
    this.group = new THREE.Group();
    this.group.add(front, back);
    this.geo = geo;
  }

  /**
   * @param out   length of paper showing above the slot
   * @param curl  how strongly it bends away
   * @param wave  flutter strength
   * @param t     flutter phase
   */
  bend(out, curl, wave, t) {
    const P = this.geo.attributes.position;
    const N = this.geo.attributes.normal;
    const step = BILL_L / ROWS;
    let y = 0;
    let z = 0;
    let angle = 0;
    // Walk up from the slot; the row index counts down towards the free end.
    for (let r = ROWS; r >= 0; r--) {
      const d = out - r * step;
      if (d > 0) {
        const ds = Math.min(step, d);
        angle = curl * d * (0.35 + 0.65 * (d / BILL_L)) + wave * Math.sin(d * 2.1 - t * 2.4) * (d / BILL_L);
        y += Math.cos(angle) * ds;
        z -= Math.sin(angle) * ds;
      }
      for (let c = 0; c < 2; c++) {
        const i = r * 2 + c;
        P.setXYZ(i, (c - 0.5) * BILL_W, y, z);
        N.setXYZ(i, 0, Math.sin(angle), Math.cos(angle));
      }
    }
    P.needsUpdate = true;
    N.needsUpdate = true;
  }
}

/* ── Khata register ───────────────────────────────────────────────────────── */

const PAGE_W = 2.5;
const PAGE_D = 3.28;

/** Pages whose top dips at the spine, the way a real register lies open. dir -1 = left side. */
function pageBlock(thick, dir, M, texture) {
  const g = new THREE.Group();
  const top = (x) => thick * (1 - 0.55 * Math.exp(-x * 5)) - 0.05 * (x / PAGE_W) ** 2;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(dir * PAGE_W, 0);
  for (let i = 30; i >= 0; i--) s.lineTo((dir * PAGE_W * i) / 30, top((PAGE_W * i) / 30));
  const body = new THREE.ExtrudeGeometry(s, { depth: PAGE_D, bevelEnabled: false });
  body.translate(0, 0, -PAGE_D / 2);
  g.add(new THREE.Mesh(body, M.page));
  const sheet = new THREE.PlaneGeometry(PAGE_W, PAGE_D, 40, 1);
  sheet.rotateX(-Math.PI / 2);
  sheet.translate((dir * PAGE_W) / 2, 0, 0);
  const p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, top(Math.abs(p.getX(i))) + 0.004);
  sheet.computeVertexNormals();
  g.add(new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92 })));
  return g;
}

export function buildKhata(M) {
  const group = new THREE.Group();
  group.position.set(KHATA_X, 0, 0);
  const page = khataPage();

  const coverW = PAGE_W + 0.14;
  const coverD = PAGE_D + 0.18;
  group.add(at(rbox(coverW, 0.07, coverD, 0.03, M.cloth), coverW / 2 - 0.02, 0.035, 0));
  group.add(at(pageBlock(0.32, 1, M, page.texture), 0, 0.07, 0));

  // The left half swings over the spine: modelled open, rotated shut.
  const hinge = new THREE.Group();
  hinge.add(at(rbox(coverW, 0.07, coverD, 0.03, M.cloth), -coverW / 2 + 0.02, -0.035, 0));
  hinge.add(pageBlock(0.14, -1, M, khataIndex()));
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(coverW - 0.06, coverD - 0.06),
    new THREE.MeshStandardMaterial({ map: khataCover(), roughness: 0.72 }),
  );
  // Faces down while open; its left-right flips once the cover turns over.
  art.rotation.set(Math.PI / 2, 0, Math.PI);
  hinge.add(at(art, -coverW / 2 + 0.02, -0.0715, 0));
  group.add(hinge);

  const pen = new THREE.Group();
  pen.add(cyl(0.055, 0.055, 1.7, M.blue, 24));
  pen.add(at(cyl(0.055, 0.012, 0.2, M.steel, 24), 0, -0.95, 0));
  pen.add(at(cyl(0.062, 0.062, 0.5, M.graphite, 24), 0, 0.7, 0));
  pen.add(at(rbox(0.03, 0.46, 0.05, 0.012, M.steel), 0, 0.72, 0.08));
  pen.rotation.set(Math.PI / 2, 0, -1.25);
  group.add(at(pen, 1.45, 0.43, 1.0));
  return { group, page, hinge };
}

/* ── Stock ────────────────────────────────────────────────────────────────── */

function buildBag(M, label) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.92, 1.3, 0.5, 16, 22, 10);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.46;
    const y = p.getY(i) / 0.65;
    const z = p.getZ(i) / 0.25;
    const puff = Math.sqrt(Math.max(0, 1 - Math.abs(y) ** 4)) * Math.sqrt(Math.max(0.02, 1 - 0.75 * x ** 4));
    p.setXYZ(i, x * 0.46 * (0.93 + 0.07 * puff), y * 0.65, z * 0.25 * (0.12 + 0.88 * puff) + 0.012 * Math.sin(x * 9 + y * 7) * puff);
  }
  geo.computeVertexNormals();
  const front = new THREE.MeshPhysicalMaterial({ map: label, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  g.add(new THREE.Mesh(geo, [M.bag, M.bag, M.bag, M.bag, front, M.bag]));
  g.add(at(rbox(0.88, 0.1, 0.05, 0.02, M.bag), 0, 0.68, 0));
  return g;
}

const CW = 2.1;
const CH = 1.5;
const CD = 1.6;

export function buildStock(M) {
  const group = new THREE.Group();
  group.position.set(STOCK_X, 0, 0);
  const printed = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.88 });
  const end = printed(cartonTexture('', '', true));
  const faces = (label, sub) => {
    const f = printed(cartonTexture(label, sub));
    return [end, end, M.kraft, M.kraft, f, f];
  };
  const rice = faces('Basmati rice', '4 bags × 5 kg');
  const oil = faces('Cooking oil', '4 tins × 3 L');
  const sugar = faces('Sugar', '10 packs × 2 kg');

  const carton = (mats, x, level, z, turn) => {
    const c = new THREE.Group();
    c.add(new THREE.Mesh(new THREE.BoxGeometry(CW, CH, CD), mats));
    c.add(at(rbox(CW * 1.002, 0.012, 0.2, 0.004, M.page), 0, CH / 2 + 0.004, 0));
    c.position.set(x, (level + 0.5) * CH, z);
    c.rotation.y = turn;
    group.add(c);
  };
  carton(oil, -1.35, 0, -1.35, 0.05);
  carton(rice, 0.95, 0, -1.5, -0.04);
  carton(sugar, -1.2, 1, -1.4, -0.07);
  carton(rice, 0.95, 1, -1.45, 0.06);
  carton(oil, -0.25, 2, -1.42, 0.03);

  // the open carton, flaps folded out
  const open = new THREE.Group();
  open.position.set(-0.95, 0, 0.95);
  open.rotation.y = 0.16;
  const T = 0.05;
  const K = M.kraft;
  const wall = (w, h, d, mats) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  open.add(at(wall(CW, CH, T, [K, K, K, K, rice[4], M.kraftIn]), 0, CH / 2, CD / 2));
  open.add(at(wall(CW, CH, T, M.kraftIn), 0, CH / 2, -CD / 2));
  open.add(at(wall(T, CH, CD, [M.kraftIn, end, K, K, K, K]), -CW / 2, CH / 2, 0));
  open.add(at(wall(T, CH, CD, [end, M.kraftIn, K, K, K, K]), CW / 2, CH / 2, 0));
  open.add(at(wall(CW, T, CD, M.kraftIn), 0, T / 2, 0));
  const flap = (w, d, x, z, rx, rz, ox, oz) => {
    const h = new THREE.Group();
    h.position.set(x, CH, z);
    h.rotation.set(rx, 0, rz);
    h.add(at(wall(w, T * 0.8, d, K), ox, 0, oz));
    open.add(h);
  };
  flap(CW, 0.5, 0, CD / 2, 0.3, 0, 0, 0.25);
  flap(CW, 0.78, 0, -CD / 2, 0.9, 0, 0, -0.39);
  flap(0.7, CD, -CW / 2, 0, 0, 0.5, -0.35, 0);
  flap(0.7, CD, CW / 2, 0, 0, -0.6, 0.35, 0);
  const label = bagLabel();
  const bags = [[-0.5, 0.36], [0.5, 0.36], [-0.5, -0.34], [0.5, -0.34]].map(([x, z], i) => {
    const b = at(buildBag(M, label), x, 1.02, z);
    b.rotation.y = (i % 2 ? 1 : -1) * 0.05;
    open.add(b);
    return b;
  });
  group.add(open);

  // shelf ticket with the live count
  const ticket = stockTicket();
  const card = new THREE.Group();
  card.position.set(2.15, 0, 1.5);
  card.rotation.y = -0.3;
  const board = new THREE.Group();
  board.position.y = 0.95;
  board.rotation.x = -0.12;
  board.add(rbox(2.2, 1.4, 0.07, 0.03, M.shell));
  board.add(at(new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.307), new THREE.MeshStandardMaterial({ map: ticket.texture, roughness: 0.55 })), 0, 0, 0.037));
  card.add(board);
  card.add(at(rbox(1.5, 0.12, 0.6, 0.05, M.graphite), 0, 0.07, 0.02));
  card.add(at(rbox(0.16, 0.5, 0.08, 0.03, M.graphite), 0, 0.3, -0.1));
  group.add(card);
  return { group, ticket, bag: bags[1], bagRest: bags[1].position.clone() };
}

/* ── Owner's phone, and the tea beside it ─────────────────────────────────── */

function buildTea(M) {
  const g = new THREE.Group();
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 64);
  g.add(at(new THREE.Mesh(lathe([[0, 0.04], [0.26, 0.04], [0.3, 0], [0.33, 0.04], [0.4, 0.3], [0.45, 0.62], [0.46, 0.66], [0.43, 0.66], [0.41, 0.6], [0.36, 0.3], [0.28, 0.1], [0, 0.1]]), M.cup), 0, 0.07, 0));
  g.add(new THREE.Mesh(lathe([[0, 0], [0.36, 0], [0.66, 0.08], [0.72, 0.12], [0.7, 0.135], [0.4, 0.06], [0, 0.05]]), M.cup));
  const tea = at(new THREE.Mesh(new THREE.CircleGeometry(0.415, 48), M.tea), 0, 0.64, 0);
  tea.rotation.x = -Math.PI / 2;
  g.add(tea);
  const handle = at(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 14, 32, Math.PI * 1.1), M.cup), 0.43, 0.42, 0);
  handle.rotation.z = -Math.PI * 0.55;
  g.add(handle);
  return g;
}

export function buildPhone(M) {
  const group = new THREE.Group();
  group.position.set(PHONE_X, 0, 0);
  const body = new THREE.Group();
  body.position.set(0, 2.2, 0);
  body.rotation.set(-0.12, 0.14, 0);
  body.add(rbox(1.96, 3.92, 0.2, 0.1, M.steel));
  body.add(at(rbox(1.92, 3.88, 0.2, 0.1, M.black), 0, 0, 0.012));
  const screen = phoneScreen();
  body.add(at(new THREE.Mesh(roundedPanel(1.8, 3.7, 0.16), screenMat(screen.texture)), 0, 0, 0.114));
  group.add(body);
  group.add(at(rbox(1.5, 0.2, 1.2, 0.09, M.graphite), 0, 0.11, 0.08));
  const tea = at(buildTea(M), -2.05, 0, 0.9);
  tea.rotation.y = 3.6;
  group.add(tea);
  return { group, screen };
}
