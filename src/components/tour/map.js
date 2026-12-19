// The shop tour: a receipt unrolled into a road across a table, with a station for every part
// of the app. The OsaTech ring rolls along it as the page scrolls.
//
// Progress `q` works as on the home page (see ../home/scene.js): chapter i holds in [i, i+0.5]
// and travels in [i+0.5, i+1]. Chapter 0 and the last one look down on the whole map.
import * as THREE from 'three';
import { buildRing } from '../brand/ring';
import { studioEnvironment } from '../home/studio';
import { contactShadow, loadSceneFonts, surface, text } from '../home/textures';
import { BILL_L, Bill, PRINTER_YAW, SLOT, buildKhata, buildPhone, buildStock, buildTill, makeMaterials } from '../home/models';
import { buildCashBox, buildMeter, buildScales, buildSwitches, buildTruck } from './stations';
import { STOPS } from './stops';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ── The road: three straight rows joined by two half circles ─────────────── */

const ROW = 11; // between rows
const COLS = [-11.5, 0, 11.5];
const FRONT = 3.5; // the road runs this far in front of the objects
const HALF = 19; // half the length of a row
const BEND = ROW / 2;
const ARC = Math.PI * BEND;
const LENGTH = HALF * 6 + ARC * 2;
const WIDTH = 2.5;
const WHEEL = 0.92;

/** Point and heading after `s` units of road. */
function road(s) {
  const row = HALF * 2;
  const z = (r) => (r - 1) * ROW + FRONT;
  if (s <= row) return { x: -HALF + s, z: z(0), a: 0 };
  s -= row;
  if (s < ARC) { const t = s / BEND; return { x: HALF + Math.sin(t) * BEND, z: z(0) + BEND - Math.cos(t) * BEND, a: -t }; }
  s -= ARC;
  if (s <= row) return { x: HALF - s, z: z(1), a: -Math.PI };
  s -= row;
  if (s < ARC) { const t = s / BEND; return { x: -HALF - Math.sin(t) * BEND, z: z(1) + BEND - Math.cos(t) * BEND, a: -Math.PI + t }; }
  s -= ARC;
  return { x: -HALF + s, z: z(2), a: 0 };
}

const PLACES = STOPS.map((_, i) => {
  const r = Math.floor(i / 3);
  const c = r === 1 ? 2 - (i % 3) : i % 3;
  return { x: COLS[c], z: (r - 1) * ROW, r };
});
/** Where the ring waits: at the left of the name printed on the road. */
const WAIT = PLACES.map(({ x, r }) => {
  const along = r === 1 ? HALF - (x - 4.3) : x - 4.3 + HALF;
  return r * (HALF * 2 + ARC) + along;
});

const CURL = 0.5; // the first units still curl up the way they came off the roll
const CURLED = 2.2;
const curlUp = (s) => (1 - Math.cos(Math.max(0, CURLED - s) * CURL)) / CURL;

function buildRoad() {
  const steps = 420;
  const pos = [];
  const uv = [];
  const index = [];
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * LENGTH;
    const p = road(s);
    const c = Math.max(0, CURLED - s);
    const back = c - Math.sin(c * CURL) / CURL;
    const nx = Math.sin(p.a);
    const nz = Math.cos(p.a);
    [-1, 1].forEach((side) => {
      pos.push(p.x + back + (nx * side * WIDTH) / 2, 0.02 + curlUp(s), p.z + (nz * side * WIDTH) / 2);
      uv.push(s / WIDTH, side > 0 ? 0 : 1);
    });
    if (i < steps) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  // torn far end
  const last = road(LENGTH);
  const teeth = 8;
  const first = pos.length / 3;
  for (let i = 0; i <= teeth * 2; i++) {
    pos.push(last.x + (i % 2 ? 0.28 : 0), 0.02, last.z + WIDTH / 2 - (WIDTH * i) / (teeth * 2));
    uv.push(0.5, 0.5);
    if (i > 1 && i % 2 === 0) index.push(first + i - 2, first + i - 1, first + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const s = surface(256, 256);
  s.ctx.fillStyle = '#fbfbf8';
  s.ctx.fillRect(0, 0, 256, 256);
  s.ctx.fillStyle = '#3a4450';
  for (let x = 8; x < 256; x += 32) [18, 234].forEach((y) => s.ctx.fillRect(x, y, 18, 4));
  s.texture.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: s.texture, roughness: 0.7, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: s.texture, emissiveIntensity: 0.16,
  }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A stop's name, printed on the road. */
function roadName(name) {
  const s = surface(1024, 256);
  text(s.ctx, name, 8, 178, { size: 168, weight: 780 });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshBasicMaterial({ map: s.texture, transparent: true, toneMapped: false, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/* ── Camera ───────────────────────────────────────────────────────────────── */

const OVER = { pos: V(-5, 50, 34), look: V(0, 0, 2.6), drift: V(3, -1.5, -1), width: 50, fill: 0.88 };
const near = (i, dx, y, dz, look, width) => ({
  pos: V(PLACES[i].x + dx, y, PLACES[i].z + dz),
  look: V(PLACES[i].x + look[0], look[1], PLACES[i].z + look[2]),
  drift: V(-dx * 0.35, -0.25, -0.5),
  width,
  fill: 0.82,
});
const SHOTS = [
  OVER,
  near(0, -2.4, 5.6, 16, [0.5, 1.7, 1.2], 9),
  near(1, 2.6, 5.4, 15, [0.2, 1.5, 1.1], 8.4),
  near(2, -1.6, 8.8, 13, [0.7, 0.4, 1.3], 9.4),
  near(3, 3, 5.2, 14.5, [0, 1.4, 1.2], 8.2),
  near(4, -2.8, 5.8, 15.5, [0.1, 1.8, 1.1], 8.6),
  near(5, 2.4, 5, 15.5, [0.5, 1.7, 1.3], 8.8),
  near(6, -2.4, 5, 15, [0.2, 1.6, 1.2], 8.2),
  near(7, 2.2, 6.8, 13.5, [0, 1.2, 1.2], 7.8),
  near(8, -2.2, 5.2, 14.5, [0, 1.7, 1.2], 8),
  { ...OVER, pos: V(6, 50, 34), drift: V(-3, -1, -1) },
];
const CHAPTERS = SHOTS.length;

/** Up close only the row being visited stands; the rest lie flat so nothing blocks the view. */
const stands = (stop, chapter) => chapter === 0 || chapter === CHAPTERS - 1 || PLACES[chapter - 1].r === PLACES[stop].r;
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);

/** Same calls as createCounterScene, plus pick() and point() for choosing a station by hand. */
export async function createTourScene(canvas, { reduced = false, onReady } = {}) {
  await loadSceneFonts();
  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 1.8);

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.62;
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 400);
  const M = makeMaterials();

  /* stations, in the order of STOPS */
  const phone = buildPhone(M);
  const till = buildTill(M);
  const bill = new Bill();
  bill.group.position.copy(SLOT);
  bill.group.rotation.set(-0.06, PRINTER_YAW, 0);
  till.group.add(bill.group);
  const khata = buildKhata(M);
  khata.hinge.position.y = 0.07;
  const stock = buildStock(M);
  const stations = [
    { group: phone.group, play: (t) => phone.screen.draw(smooth(0.2, 1, t)) },
    { group: till.group, play: (t) => bill.bend(lerp(0.9, BILL_L, smooth(0.1, 1, t)), 0.13, 0, 0) },
    { group: khata.group, play: (t) => khata.page.draw(smooth(0.3, 1, t)) },
    buildTruck(M),
    {
      group: stock.group,
      play(t) {
        const k = smooth(0.2, 0.9, t);
        stock.bag.position.copy(stock.bagRest);
        stock.bag.position.x += k * 0.45;
        stock.bag.position.y += k * 1.6;
        stock.bag.rotation.z = -k * 0.12;
        stock.ticket.draw(k > 0.5 ? 47 : 48);
      },
    },
    buildMeter(M), buildScales(M), buildCashBox(M), buildSwitches(M),
  ];
  const FOOT = [[2.6, 2.2], [7.6, 4.6], [6.8, 4.6], [6.6, 3.2], [6.4, 5], [3.8, 2], [3, 2.8], [4.6, 3.4], [3.8, 2.2]];
  const patch = new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false });
  const hops = stations.map(() => 0);
  const seats = [];
  stations.forEach((s, i) => {
    const { x, z } = PLACES[i];
    s.group.position.set(x, 0, z);
    s.group.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) { o.castShadow = true; o.receiveShadow = true; } });
    const seat = new THREE.Mesh(new THREE.PlaneGeometry(...FOOT[i]), patch);
    seat.rotation.x = -Math.PI / 2;
    seat.position.set(x, 0.004, z);
    seats.push(seat);
    const name = roadName(STOPS[i].road || STOPS[i].name);
    name.position.set(x + 1.2, 0.04, z + FRONT);
    scene.add(s.group, seat, name);
  });
  scene.add(buildRoad());

  const ring = buildRing(new THREE.MeshPhysicalMaterial({ color: '#1583e6', roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide }));
  ring.mesh.scale.setScalar(WHEEL);
  const roller = new THREE.Group();
  roller.add(ring.mesh);
  scene.add(roller);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), new THREE.ShadowMaterial({ opacity: 0.28 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const key = new THREE.DirectionalLight('#fff4e6', 2.5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.04;
  const rim = new THREE.DirectionalLight('#dff0ff', 0.7);
  scene.add(key, key.target, rim, rim.target);

  const pos = V(0, 0, 0);
  const look = V(0, 0, 0);
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let narrow = false;
  let shift = 1; // 0 centres the map, for the poster images
  let q = 0;
  let goal = 0;
  let hover = -1;
  let spread = 0;

  const stopAt = (k) => (k === 0 ? 3.2 : k > STOPS.length ? LENGTH - 2.4 : WAIT[k - 1]);

  function pose() {
    const i = Math.min(Math.floor(q), CHAPTERS - 1);
    const f = q - i;
    const hold = clamp(f * 2);
    const trans = i < CHAPTERS - 1 ? clamp(f * 2 - 1) : 0;
    const e = smooth(0, 1, trans);
    const A = SHOTS[i];
    const B = SHOTS[Math.min(i + 1, CHAPTERS - 1)];

    /* the ring rolls; the camera goes with it */
    const s = lerp(stopAt(i), stopAt(i + 1), e);
    const p = road(s);
    roller.position.set(p.x, WHEEL + 0.03, p.z);
    roller.rotation.y = p.a;
    ring.mesh.rotation.z = -s / WHEEL;
    ring.flex(reduced ? 0.05 : 0.05 + 0.5 * Math.sin(Math.PI * trans) ** 2);

    pos.copy(A.pos).addScaledVector(A.drift, reduced ? 0 : hold);
    look.copy(A.look);
    const fromAbove = i === 0;
    const toAbove = i === CHAPTERS - 2;
    if (trans > 0) {
      pos.lerp(B.pos, e);
      look.lerp(B.look, e);
      if (!fromAbove && !toAbove) { // keep the rolling ring in view, from a little higher
        const on = Math.sin(Math.PI * trans) * 0.55;
        const dx = (p.x - look.x) * on;
        const dz = (p.z - FRONT + 1.2 - look.z) * on;
        pos.x += dx; pos.z += dz;
        look.x += dx; look.z += dz;
        pos.y += Math.sin(Math.PI * trans) * 3.2;
      }
    }
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const need = lerp(A.width, B.width, e) / 2 / (halfTan * camera.aspect * (narrow ? lerp(A.fill, B.fill, e) : 0.56));
    const back = Math.max(1, need / pos.distanceTo(look));
    pos.sub(look).multiplyScalar(back).add(look);
    const sway = pos.distanceTo(look) * 0.045;
    camera.position.set(pos.x + pointer.x * sway, pos.y + pointer.y * sway * 0.5, pos.z);
    camera.lookAt(look);
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.135 * shift, w, h);
    else camera.setViewOffset(w, h, -w * 0.215 * shift, -h * 0.01 * shift, w, h);

    /* light follows what is being looked at, so shadows stay sharp up close */
    const size = lerp(fromAbove || i === CHAPTERS - 1 ? 27 : 13, toAbove || i === CHAPTERS - 1 ? 27 : 13, e);
    if (Math.abs(size - spread) > 0.01) {
      spread = size;
      Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 90 });
      key.shadow.camera.updateProjectionMatrix();
    }
    key.position.set(look.x - 13, 32, look.z + 19);
    key.target.position.copy(look);
    rim.position.set(look.x + 12, 14, look.z - 16);
    rim.target.position.copy(look);

    stations.forEach((st, k) => {
      st.play(reduced ? Number(q >= k + 0.9) : clamp((q - (k + 0.82)) / 0.5));
      st.group.position.y = hops[k];
      const from = Number(stands(k, i));
      const to = Number(stands(k, Math.min(i + 1, CHAPTERS - 1)));
      const t = clamp((trans - (to ? 0.42 : 0.04)) / 0.4);
      const up = trans === 0 || from === to ? from : to ? spring(t) : 1 - smooth(0, 1, t);
      st.group.visible = up > 0.01;
      st.group.scale.setScalar(Math.max(0.01, up));
      seats[k].visible = up > 0.6;
    });
  }

  /* Draw only while something moves; a page at rest costs no battery. */
  let raf = 0;
  let onScreen = true;
  let lastT = 0;
  let restless = 0;
  let slow = 0;
  let shown = false;

  function frame(now) {
    raf = 0;
    const gap = lastT ? now - lastT : 16;
    const dt = Math.min(0.05, gap / 1000);
    lastT = now;
    const before = q;
    q = reduced ? goal : q + (goal - q) * (1 - Math.exp(-dt * 6));
    if (Math.abs(goal - q) < 0.0004) q = goal;
    const ease = 1 - Math.exp(-dt * 4);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;
    let moving = before !== goal || Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.004;
    hops.forEach((v, k) => {
      const to = k === hover && !reduced ? 0.45 : 0;
      hops[k] = Math.abs(to - v) < 0.004 ? to : v + (to - v) * (1 - Math.exp(-dt * 12));
      if (hops[k] !== to) moving = true;
    });
    pose();
    renderer.render(scene, camera);
    if (!shown) { shown = true; onReady?.(); }
    if (gap < 200) slow = gap > 30 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 24 && dpr > 0.85) { slow = 0; dpr = Math.max(0.85, dpr * 0.8); resize(); }
    restless = moving ? 12 : restless - 1;
    if (restless > 0) schedule();
    else lastT = 0;
  }
  function schedule() { if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame); }
  function wake() { restless = 12; schedule(); }
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    narrow = w < 900 || w / h < 1.05;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    wake();
  }

  const onPointer = (e) => {
    if (reduced || e.pointerType === 'touch') return;
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = 1 - (e.clientY / innerHeight) * 2;
    wake();
  };
  const onVisible = () => { lastT = 0; wake(); };
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('visibilitychange', onVisible);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; if (onScreen) onVisible(); });
  io.observe(canvas);

  resize();
  pose(); // at the overview, where every station stands
  scene.updateMatrixWorld(true);
  renderer.compile(scene, camera);

  /* Each station's box, reaching to the name on the road, so near misses still count. */
  const boxes = stations.map((s, i) => {
    const b = new THREE.Box3().setFromObject(s.group);
    b.max.z = PLACES[i].z + FRONT + WIDTH / 2;
    b.min.y = 0;
    return b;
  });
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  const hit = V(0, 0, 0);

  return {
    setProgress(value) { goal = clamp(value, 0, CHAPTERS - 0.5); wake(); },
    /** The stop under a point of the window, or -1. */
    pick(x, y) {
      const r = canvas.getBoundingClientRect();
      spot.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
      ray.setFromCamera(spot, camera);
      let best = -1;
      let far = Infinity;
      boxes.forEach((b, i) => {
        if (!stations[i].group.visible || !ray.ray.intersectBox(b, hit)) return;
        const d = hit.distanceTo(ray.ray.origin);
        if (d < far) { far = d; best = i; }
      });
      return best;
    },
    /** Lift the station under the pointer; -1 for none. */
    point(stop) { if (stop !== hover) { hover = stop; wake(); } },
    renderAt(value, { poster = false } = {}) {
      goal = q = value;
      shift = poster ? 0 : 1;
      pose();
      renderer.render(scene, camera);
    },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, dpr }),
    dispose() {
      cancelAnimationFrame(raf);
      onScreen = false;
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisible);
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); });
      });
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
