// Objects that stand on the tour map but not on the home page's counter: the vendor's truck,
// the electricity meter, the scales, the cash box and the settings board. Same units and
// materials as components/home/models.js. Each returns { group, play(t) }, t running 0..1 as
// the visitor arrives.
import * as THREE from 'three';
import { at, cyl, rbox } from '../home/models';
import { box, cartonTexture, surface, text } from '../home/textures';

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const printed = (map, roughness = 0.6) => new THREE.MeshStandardMaterial({ map, roughness });
const plain = (color, roughness = 0.5, extra) => new THREE.MeshPhysicalMaterial({ color, roughness, ...extra });

/* ── Vendors: a loader with painted boards ────────────────────────────────── */

const PAINT = ['#d4202f', '#f4b41a', '#0c8a5b', '#1262b8', '#e8641b'];

/** Truck art: a row of flowers between scalloped borders. */
function truckArt(w, h, name) {
  const s = surface(w, h);
  const { ctx } = s;
  ctx.fillStyle = '#0e4f9c';
  ctx.fillRect(0, 0, w, h);
  const r = h * 0.075;
  for (let x = r; x < w + r; x += r * 2) {
    [[0, 1], [h, -1]].forEach(([y, up]) => {
      ctx.fillStyle = '#f4b41a';
      ctx.beginPath(); ctx.arc(x, y, r * 1.25, 0, 7); ctx.fill();
      ctx.fillStyle = '#d4202f';
      ctx.beginPath(); ctx.arc(x, y + up * r * 0.1, r * 0.7, 0, 7); ctx.fill();
    });
  }
  const flower = (cx, cy, size, i) => {
    for (let ring = 0; ring < 2; ring++) {
      ctx.fillStyle = ring ? '#fff6dc' : PAINT[i % PAINT.length];
      for (let k = 0; k < 8; k++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((k * Math.PI) / 4 + ring * 0.39);
        ctx.beginPath();
        ctx.ellipse(0, -size * (ring ? 0.36 : 0.6), size * (ring ? 0.12 : 0.23), size * (ring ? 0.24 : 0.4), 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = '#f4b41a';
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.18, 0, 7); ctx.fill();
  };
  if (name) {
    box(ctx, w * 0.23, h * 0.25, w * 0.54, h * 0.5, h * 0.1, '#fff6dc', '#d4202f');
    text(ctx, name, w / 2, h * 0.59, { size: h * 0.25, weight: 800, align: 'center', color: '#b3131f' });
    [0.075, 0.165, 0.835, 0.925].forEach((x, i) => flower(w * x, h / 2, h * 0.26, i));
  } else for (let x = h / 2, i = 0; x < w; x += h * 0.62, i++) flower(x, h / 2, h * 0.28, i);
  return s.texture;
}

export function buildTruck(M) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  body.add(at(rbox(5.3, 0.22, 1.7, 0.06, M.graphite), 0, 0.72, 0));
  // cab, facing right
  const cab = at(new THREE.Group(), 1.95, 0.8, 0);
  cab.add(at(rbox(1.5, 0.95, 2.1, 0.18, M.shell), 0, 0.42, 0));
  cab.add(at(rbox(1.2, 1.05, 2.0, 0.2, M.shell), -0.12, 1.2, 0));
  cab.add(at(rbox(0.06, 0.66, 1.62, 0.03, M.black), 0.48, 1.26, 0));
  [1, -1].forEach((z) => {
    cab.add(at(rbox(0.72, 0.56, 0.05, 0.02, M.black), -0.08, 1.28, z));
    cab.add(at(rbox(0.05, 0.22, 0.36, 0.02, M.cup), 0.75, 0.42, z * 0.7));
  });
  cab.add(at(rbox(0.1, 0.2, 2.1, 0.04, M.graphite), 0.76, 0.06, 0));
  body.add(cab);
  // painted crown over the cab
  const crown = new THREE.Shape();
  crown.moveTo(-1.05, 0); crown.lineTo(1.05, 0); crown.lineTo(1.05, 0.42);
  crown.quadraticCurveTo(0.5, 0.95, 0, 0.98); crown.quadraticCurveTo(-0.5, 0.95, -1.05, 0.42);
  const geo = new THREE.ExtrudeGeometry(crown, { depth: 0.07, bevelEnabled: false });
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 1.05) / 2.1, uv.getY(i));
  const hat = at(new THREE.Mesh(geo, printed(truckArt(512, 256))), 2.16, 2.48, 0);
  hat.rotation.y = Math.PI / 2;
  body.add(hat);
  // bed with painted sides
  body.add(at(rbox(3.5, 0.12, 2.1, 0.04, M.kraftIn), -0.75, 0.9, 0));
  const side = printed(truckArt(1400, 400, 'Noor Traders'));
  [1, -1].forEach((z) => {
    const board = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.0, 0.08), [M.blue, M.blue, M.blue, M.blue, side, side]);
    body.add(at(board, -0.75, 1.42, z * 1.05));
  });
  [-2.47, 0.97].forEach((x) => body.add(at(rbox(0.08, 1.0, 2.06, 0.02, M.blue), x, 1.42, 0)));
  const end = printed(cartonTexture('', '', true), 0.88);
  const load = (label, sub, x, y, z, turn) => {
    const f = printed(cartonTexture(label, sub), 0.88);
    const c = at(new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 1.2), [end, end, M.kraft, M.kraft, f, f]), x, y, z);
    c.rotation.y = turn;
    body.add(c);
  };
  load('Sugar', '10 packs × 2 kg', -1.6, 1.5, 0.2, 0.04);
  load('Cooking oil', '4 tins × 3 L', -0.05, 1.5, 0.1, -0.05);
  load('Basmati rice', '4 bags × 5 kg', -0.85, 2.42, 0.12, 0.08);
  const wheels = [[-1.7, 1], [-1.7, -1], [1.75, 1], [1.75, -1]].map(([x, z]) => {
    const w = at(new THREE.Group(), x, 0.5, z * 0.88);
    const tyre = cyl(0.5, 0.5, 0.36, M.graphite);
    const hub = cyl(0.26, 0.26, 0.38, plain('#f4b41a', 0.4));
    tyre.rotation.x = hub.rotation.x = Math.PI / 2;
    w.add(tyre, hub);
    for (let k = 0; k < 5; k++) {
      const nut = at(cyl(0.035, 0.035, 0.4, M.graphite, 12), Math.cos(k * 1.257) * 0.16, Math.sin(k * 1.257) * 0.16, 0);
      nut.rotation.x = Math.PI / 2;
      w.add(nut);
    }
    group.add(w);
    return [w, x];
  });
  group.rotation.y = -0.16;
  return {
    group,
    play(t) {
      const x = lerp(-3.4, 0, 1 - (1 - t) ** 3);
      body.position.x = x;
      body.rotation.z = 0.035 * Math.sin(Math.PI * smooth(0.7, 1, t)); // settles on its springs
      wheels.forEach(([w, home]) => { w.position.x = home + x; w.rotation.z = -x / 0.5; });
    },
  };
}

/* ── Expenses: the electricity meter ──────────────────────────────────────── */

export function buildMeter(M) {
  const group = new THREE.Group();
  group.add(at(rbox(3.0, 3.7, 0.16, 0.05, plain('#8a5a33', 0.7)), 0, 1.95, -0.2));
  group.add(at(rbox(3.2, 0.2, 1.3, 0.07, M.graphite), 0, 0.1, 0));
  group.add(at(rbox(1.9, 2.5, 0.62, 0.16, M.shell), 0, 2.3, 0.14));
  group.add(at(rbox(1.5, 0.55, 0.5, 0.08, M.graphite), 0, 0.92, 0.1));
  [-0.45, 0.45].forEach((x) => group.add(at(cyl(0.07, 0.07, 0.6, M.graphite, 20), x, 0.45, 0.1)));
  const s = surface(640, 640);
  let last = -1;
  const draw = (units) => {
    if (units === last) return;
    last = units;
    const { ctx } = s;
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, 640, 640);
    text(ctx, 'Electricity', 320, 150, { size: 50, weight: 750, align: 'center' });
    String(units).padStart(5, '0').split('').forEach((d, i) => {
      box(ctx, 92 + i * 92, 200, 82, 120, 10, i === 4 ? '#c21f2d' : '#12171d');
      text(ctx, d, 133 + i * 92, 290, { size: 84, weight: 700, color: '#fff', align: 'center' });
    });
    text(ctx, 'units', 320, 372, { size: 36, align: 'center', color: '#3a4450' });
    ctx.fillStyle = '#12171d';
    ctx.fillRect(120, 430, 400, 64);
    s.texture.needsUpdate = true;
  };
  draw(4712);
  group.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.82, 64), printed(s.texture, 0.5)), 0, 2.42, 0.462));
  group.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.07, 18, 64), M.steel), 0, 2.42, 0.47));
  // the turning disc, seen edge-on through its slot, with the red mark that goes round
  const disc = at(new THREE.Group(), 0, 2.235, 0.06);
  disc.add(cyl(0.46, 0.46, 0.035, M.steel, 64));
  disc.add(at(rbox(0.2, 0.05, 0.06, 0.01, plain('#d4202f', 0.4)), 0, 0, 0.45));
  group.add(disc);
  group.rotation.y = -0.2;
  return { group, play(t) { disc.rotation.y = t * 15; draw(4712 + Math.round(t * 78)); } };
}

/* ── Loans: scales that come level ────────────────────────────────────────── */

/** A banded bundle of notes, in a colour only: not a picture of real money. */
function notes(color, M) {
  const g = new THREE.Group();
  g.add(rbox(1.0, 0.2, 0.5, 0.02, plain(color, 0.85)));
  g.add(rbox(0.2, 0.21, 0.51, 0.01, M.cup));
  return g;
}

export function buildScales(M) {
  const group = new THREE.Group();
  const brass = plain('#d09a3c', 0.26, { metalness: 0.9 });
  group.add(at(cyl(0.95, 1.1, 0.18, M.graphite), 0, 0.09, 0), at(cyl(0.5, 0.75, 0.16, brass), 0, 0.26, 0));
  group.add(at(cyl(0.09, 0.14, 3.0, brass), 0, 1.8, 0));
  group.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 20), brass), 0, 3.42, 0));
  const beam = at(new THREE.Group(), 0, 3.1, 0.12);
  beam.add(rbox(4.0, 0.14, 0.1, 0.04, brass));
  const needle = at(cyl(0.015, 0.05, 0.7, plain('#c21f2d', 0.4), 12), 0, -0.36, 0.05);
  needle.rotation.z = Math.PI;
  beam.add(needle);
  group.add(beam);
  const profile = [[0, 0], [0.4, 0.015], [0.72, 0.09], [0.9, 0.22], [0.93, 0.22], [0.75, 0.05], [0.4, -0.03], [0, -0.04]];
  const dish = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 64);
  const dishMat = plain('#d09a3c', 0.26, { metalness: 0.9, side: THREE.DoubleSide });
  const up = new THREE.Vector3(0, 1, 0);
  const pans = [-1, 1].map((side) => {
    const pan = new THREE.Group();
    pan.add(at(new THREE.Mesh(dish, dishMat), 0, -1.85, 0));
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.5;
      const to = new THREE.Vector3(Math.cos(a) * 0.88, -1.63, Math.sin(a) * 0.88);
      const cord = cyl(0.014, 0.014, to.length(), M.graphite, 8);
      cord.position.copy(to).multiplyScalar(0.5);
      cord.quaternion.setFromUnitVectors(up, to.clone().normalize());
      pan.add(cord);
    }
    group.add(pan);
    return { pan, side };
  });
  [[-0.1, 0, 0.1], [0.06, 0.21, -0.12]].forEach(([x, y, r], i) => {
    const b = at(notes(['#5a9a74', '#c9755c'][i], M), x, -1.73 + y, 0);
    b.rotation.y = r;
    pans[0].pan.add(b);
  });
  const paid = ['#7a88b8', '#5a9a74'].map((c, i) => {
    const b = notes(c, M);
    b.rotation.y = i ? 0.14 : -0.1;
    pans[1].pan.add(b);
    return b;
  });
  group.rotation.y = 0.14;
  return {
    group,
    play(t) {
      const drop = [smooth(0.1, 0.45, t), smooth(0.4, 0.75, t)];
      paid.forEach((b, i) => {
        b.position.set(0.02 * i, -1.73 + i * 0.21 + (1 - drop[i]) * 2.2, 0.05);
        b.visible = drop[i] > 0.01;
      });
      const sway = 0.025 * Math.sin(t * 22) * smooth(0.3, 0.5, t) * (1 - t);
      const tip = 0.2 * (1 - smooth(0.3, 0.6, t) * 0.5 - smooth(0.62, 0.9, t) * 0.5) + sway;
      beam.rotation.z = tip;
      pans.forEach(({ pan, side }) => pan.position.set(side * 1.9 * Math.cos(tip), 3.1 + side * 1.9 * Math.sin(tip), 0.12));
    },
  };
}

/* ── Accounts: the cash box ───────────────────────────────────────────────── */

export function buildCashBox(M) {
  const group = new THREE.Group();
  const paint = plain('#1262b8', 0.35, { clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const W = 3.6;
  const D = 2.4;
  const H = 1.15;
  const wall = (w, h, d, x, y, z) => group.add(at(rbox(w, h, d, 0.03, paint), x, y, z));
  wall(W, 0.1, D, 0, 0.05, 0);
  wall(W, H, 0.1, 0, H / 2, D / 2 - 0.05);
  wall(W, H, 0.1, 0, H / 2, -D / 2 + 0.05);
  wall(0.1, H, D, -W / 2 + 0.05, H / 2, 0);
  wall(0.1, H, D, W / 2 - 0.05, H / 2, 0);
  const lock = at(cyl(0.14, 0.14, 0.08, M.steel), 0, 0.72, D / 2 + 0.02);
  lock.rotation.x = Math.PI / 2;
  group.add(lock);
  group.add(at(rbox(W - 0.2, 0.06, D - 0.2, 0.02, M.graphite), 0, 0.62, 0));
  ['#5a9a74', '#c9755c', '#7a88b8'].forEach((c, i) => {
    const b = at(new THREE.Group(), -1.15 + i * 0.78, 0.76, -0.42);
    for (let k = 0; k < (i === 1 ? 2 : 3); k++) b.add(at(notes(c, M), 0, k * 0.205, 0));
    b.rotation.y = Math.PI / 2;
    group.add(b);
  });
  const brass = plain('#d8aa4e', 0.3, { metalness: 0.85 });
  [[-1.2, 0.62, 5], [-0.75, 0.7, 3], [-0.28, 0.62, 6], [0.2, 0.7, 2], [1.2, 0.5, 7], [1.2, -0.1, 4]].forEach(([x, z, n], i) => {
    for (let k = 0; k < n; k++) group.add(at(cyl(0.18, 0.18, 0.052, i % 2 ? M.steel : brass, 32), x + Math.sin(k * 5) * 0.012, 0.68 + k * 0.056, z));
  });
  const lid = at(new THREE.Group(), 0, H, -D / 2);
  lid.add(at(rbox(W + 0.06, 0.16, D + 0.06, 0.06, paint), 0, 0.08, D / 2));
  lid.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 14, 32, Math.PI), M.steel), 0, 0.16, D / 2));
  group.add(lid);
  group.rotation.y = -0.22;
  return { group, play(t) { lid.rotation.x = -1.85 * smooth(0.1, 0.85, t); } };
}

/* ── Settings: a board of switches ────────────────────────────────────────── */

export function buildSwitches(M) {
  const group = new THREE.Group();
  const names = ['Pharmacy', 'Wholesale', 'Warranty', 'Attendance'];
  const s = surface(960, 800);
  s.ctx.fillStyle = '#f7f9fb';
  s.ctx.fillRect(0, 0, 960, 800);
  names.forEach((n, i) => {
    text(s.ctx, n, 64, 138 + i * 188, { size: 80, weight: 700 });
    if (i) { s.ctx.fillStyle = '#d4dde6'; s.ctx.fillRect(64, 18 + i * 188, 832, 4); }
  });
  const board = at(new THREE.Group(), 0, 2.0, 0);
  board.rotation.x = -0.16;
  board.add(rbox(4.3, 3.6, 0.22, 0.12, M.shell));
  board.add(at(new THREE.Mesh(new THREE.PlaneGeometry(4.08, 3.4), printed(s.texture, 0.5)), 0, 0, 0.112));
  const off = new THREE.Color('#aab6c2');
  const on = new THREE.Color('#1f9d5b');
  const rows = names.map((_, i) => {
    const y = 1.7 - (112 + i * 188) * (3.4 / 800);
    const slot = at(rbox(0.96, 0.5, 0.1, 0.05, plain('#aab6c2', 0.45)), 1.36, y, 0.13);
    const knob = at(cyl(0.2, 0.2, 0.16, M.cup, 40), 1.13, y, 0.2);
    knob.rotation.x = Math.PI / 2;
    board.add(slot, knob);
    return { slot, knob };
  });
  group.add(board, at(rbox(3.0, 0.2, 1.5, 0.08, M.graphite), 0, 0.1, -0.1));
  group.rotation.y = -0.16;
  return {
    group,
    play(t) {
      rows.forEach(({ slot, knob }, i) => {
        const k = i === 2 ? 0 : smooth(0.15 + i * 0.18, 0.35 + i * 0.18, t); // one stays off: you choose
        knob.position.x = lerp(1.13, 1.59, k);
        slot.material.color.lerpColors(off, on, k);
      });
    },
  };
}
