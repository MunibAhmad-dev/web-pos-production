// The 3D shop counter behind the home page. One bill (INV-1042) is printed at the till and
// then carried along the counter: khata register, carton stock, owner's phone.
//
// Scroll drives a single number `q`. Chapter i holds while q is in [i, i+0.5] and travels to
// the next one while q is in [i+0.5, i+1]. Everything on the set is a pure function of q, so
// scrolling back simply plays it backwards.
import * as THREE from 'three';
import { loadSceneFonts, contactShadow } from './textures';
import { studioEnvironment } from './studio';
import {
  makeMaterials, buildTill, buildKhata, buildStock, buildPhone, Bill, BILL_L,
  SLOT, PRINTER_YAW, KHATA_X, STOCK_X, PHONE_X,
} from './models';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* Camera stops, one per chapter: where it stands, what it looks at, how far it creeps while
   the chapter holds (so a pinned scene never feels frozen), the width that must fit, and which
   side of a wide screen it sits on (1 = right, -1 = left; the words take the other side). */
const SHOTS = [
  { pos: V(-3.2, 3.3, 13.4), look: V(0.45, 1.85, 0), drift: V(0.9, -0.2, -0.6), width: 8.2, side: 1 },
  { pos: V(5.1, 3.1, 10.4), look: V(2.75, 2.55, 0.5), drift: V(-0.7, 0.3, 0.2), width: 4.6, side: -1 },
  { pos: V(-1.6, 2.7, 11), look: V(0.45, 1.95, 0.2), drift: V(0.7, 0.1, -0.3), width: 8, side: 1 },
  { pos: V(KHATA_X - 0.9, 9.4, 5.4), look: V(KHATA_X + 0.05, 0.1, 0.05), drift: V(0.7, -0.5, -0.2), width: 5.9, side: 1 },
  { pos: V(STOCK_X - 3.6, 3.7, 12.4), look: V(STOCK_X + 0.1, 1.75, 0), drift: V(0.9, -0.2, -0.4), width: 7.4, side: 1 },
  { pos: V(PHONE_X + 2.6, 3.0, 10.6), look: V(PHONE_X - 0.35, 2.2, 0), drift: V(-0.8, 0, -0.5), width: 5, side: 1 },
];
const CHAPTERS = SHOTS.length;

/* Closer framings for the sign-in and sign-up pages, where the set fills its own panel. */
export const PORTRAITS = {
  phone: { q: 5.45, pos: V(PHONE_X + 1.7, 2.9, 11), look: V(PHONE_X - 0.55, 2.05, 0), width: 4.5 },
  printer: { q: 1.5, pos: V(4.6, 3.2, 10), look: V(2.75, 2.75, 0.5), width: 4.1 },
};

/**
 * @param canvas         target canvas
 * @param opts.reduced   visitor asked for less motion: no idle movement, no printing on arrival
 * @param opts.portrait  a PORTRAITS name: hold that view, centred, instead of following scroll
 * @param opts.onReady   called once the first frame is on screen
 */
export async function createCounterScene(canvas, { reduced = false, portrait, onReady } = {}) {
  await loadSceneFonts();

  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 1.8);

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 80);
  const M = makeMaterials();

  const till = buildTill(M);
  const khata = buildKhata(M);
  const stock = buildStock(M);
  const phone = buildPhone(M);
  const bill = new Bill();
  scene.add(till.group, khata.group, stock.group, phone.group, bill.group);
  scene.traverse((o) => {
    if (o.isMesh && !o.material.isMeshBasicMaterial) { o.castShadow = true; o.receiveShadow = true; }
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), new THREE.ShadowMaterial({ opacity: 0.26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.x = 20;
  floor.receiveShadow = true;
  scene.add(floor);

  // soft patches that seat each object on the counter: x, z, width, depth
  const patch = new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, opacity: 0.6, toneMapped: false });
  const seat = (parent, list) => list.forEach(([x, z, w, d]) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), patch);
    b.rotation.x = -Math.PI / 2;
    b.position.set(x, 0.003, z);
    parent.add(b);
  });
  seat(till.group, [[0, 0, 5.2, 4.4], [SLOT.x, SLOT.z, 2.5, 2.7], [-3.0, 0.6, 2, 2]]);
  seat(khata.group, [[0, 0, 6.8, 4.6]]);
  seat(stock.group, [[-0.2, -1.4, 6, 2.9], [-0.95, 0.95, 3.2, 2.7], [2.15, 1.5, 2.4, 1.2]]);
  seat(phone.group, [[0, 0.08, 2.4, 2], [-2.05, 0.9, 1.9, 1.9]]);

  const key = new THREE.DirectionalLight('#fff4e6', 2.5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 34 });
  key.shadow.radius = 7;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#cfe4ff', 0.8);
  // the screen lights the counter once the shop goes dark
  const glow = new THREE.PointLight('#bcd8ff', 0, 9, 1.6);
  glow.position.set(0.4, 2.3, 1.9);
  scene.add(key, key.target, rim, rim.target, glow);

  /* Where the bill rests at each stop. */
  const turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const REST = {
    printer: { p: SLOT.clone(), r: turn(-0.06, PRINTER_YAW, 0), curl: 0.13, s: 1 },
    khata: { p: V(KHATA_X - 1.45, 0.24, 1.75), r: turn(-Math.PI / 2, 0, 0.1), curl: -0.04, s: 0.88 },
    stock: { p: V(STOCK_X + 0.72, 0.03, 1.02), r: turn(-0.3, -0.06, 0), curl: 0.1, s: 0.86 },
    phone: { p: V(PHONE_X - 0.02, 2.0, 0.2), r: turn(-0.12, 0.14, 0), curl: 0, s: 0.12 },
  };
  const spin = new THREE.Quaternion();
  const tilt = new THREE.Euler();
  const fly = (A, B, t, phase, height = 2.1) => {
    const e = smooth(0, 1, t);
    const air = Math.sin(Math.PI * clamp(t));
    bill.group.position.lerpVectors(A.p, B.p, e);
    bill.group.position.y += air * height;
    bill.group.position.z += air * 2.4;
    bill.group.quaternion.slerpQuaternions(A.r, B.r, e);
    bill.group.quaternion.multiply(spin.setFromEuler(tilt.set(-0.5 * air, 0.35 * air, -0.27 * Math.sin(Math.PI * 2 * t))));
    bill.group.scale.setScalar(lerp(A.s, B.s, smooth(0.55, 1, t)));
    bill.bend(BILL_L, lerp(A.curl, B.curl, e) + 0.16 * air, 0.42 * air, phase);
  };

  const pos = V(0, 0, 0);
  const look = V(0, 0, 0);
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const size = { w: 1, h: 1 };
  let narrow = false;
  const frameOf = portrait ? PORTRAITS[portrait] : null;
  let shift = frameOf ? 0 : 1; // 0 centres the subject
  let q = frameOf ? frameOf.q : 0;
  let goal = q;
  let paper = null; // overrides how much of the bill has printed, 0..1
  let paperNow = 0.3;
  let intro = reduced ? 1 : 0;
  let clock = 0;
  let lean = 0.55; // how far the camera swings with the mouse, or further with a tilted phone
  let shaking = 0; // 1 fading to 0

  function pose() {
    const i = Math.min(Math.floor(q), CHAPTERS - 1);
    const f = q - i;
    const hold = clamp(f * 2);
    const trans = i < CHAPTERS - 1 ? clamp(f * 2 - 1) : 0;
    const e = smooth(0, 1, trans);

    /* camera */
    const A = SHOTS[i];
    const B = SHOTS[Math.min(i + 1, CHAPTERS - 1)];
    pos.copy(A.pos).addScaledVector(A.drift, reduced ? 0 : hold);
    look.copy(A.look);
    if (frameOf) { pos.copy(frameOf.pos); look.copy(frameOf.look); pos.z += 1.6 * (1 - intro) ** 3; }
    if (trans > 0) { pos.lerp(B.pos, e); look.lerp(B.look, e); }
    // narrow screens stand further back so the subject still fits across
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const need = (frameOf ? frameOf.width : lerp(A.width, B.width, e)) / 2 / (halfTan * camera.aspect * (narrow || frameOf ? 0.96 : 0.56));
    const back = Math.max(1, need / pos.distanceTo(look));
    pos.sub(look).multiplyScalar(back).add(look);
    pos.y += Math.sin(Math.PI * trans) * 0.8;
    camera.position.set(pos.x + pointer.x * lean * back + Math.sin(shaking * 26) * shaking * 0.5, pos.y + pointer.y * lean * 0.55 * back, pos.z);
    camera.lookAt(look);
    // keep the subject clear of the words: to one side on wide screens, up on narrow ones
    const { w, h } = size;
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.215 * shift, w, h);
    else camera.setViewOffset(w, h, -w * 0.215 * lerp(A.side, B.side, e) * shift, -h * 0.01 * shift, w, h);

    /* light: the shop goes dark for the offline chapter */
    const night = i === 1 ? smooth(0.3, 0.75, trans) : i === 2 ? 1 - smooth(0.2, 0.6, trans) : 0;
    key.intensity = lerp(2.5, 0.22, night);
    rim.intensity = lerp(0.8, 1.5, night);
    scene.environmentIntensity = lerp(0.62, 0.1, night);
    glow.intensity = night * 16;
    const flat = smooth(2.6, 3, q) * (1 - smooth(3.6, 4, q)); // lying face up, it catches all the light
    bill.paper[0].emissiveIntensity = lerp(0.3, 0.1, Math.max(night, flat));
    bill.paper[1].emissiveIntensity = lerp(0.22, 0.05, night);
    floor.material.opacity = lerp(0.27, 0.45, night);
    key.position.set(look.x - 4.2, 10.5, 6.4);
    key.target.position.set(look.x, 0.6, 0);
    rim.position.set(look.x + 6, 5, -7);
    rim.target.position.set(look.x, 1.4, 0);
    till.screen.draw((i === 1 && trans > 0.5) || (i === 2 && trans < 0.5));

    /* bill */
    if (i < 2 || (i === 2 && trans === 0)) {
      let printed = BILL_L;
      if (i === 0) printed = lerp(0.98, 1.72, smooth(0.25, 1, intro)) + hold * 0.1 + trans * 0.3;
      else if (i === 1) printed = lerp(2.12, BILL_L, clamp(hold * 1.15));
      if (paper !== null) printed = lerp(0.5, BILL_L, paperNow);
      bill.group.position.copy(REST.printer.p);
      bill.group.quaternion.copy(REST.printer.r);
      bill.group.scale.setScalar(1);
      bill.bend(printed, REST.printer.curl, reduced ? 0 : 0.035, clock);
    } else if (i === 2) fly(REST.printer, REST.khata, trans, clock);
    else if (i === 3) fly(REST.khata, REST.stock, trans, clock);
    else if (i === 4) fly(REST.stock, REST.phone, clamp(trans * 1.12), clock, 0.9);
    bill.group.visible = !(i === 5 || (i === 4 && trans > 0.89));

    /* register */
    const opened = i < 2 ? 0 : i === 2 ? smooth(0.66, 0.98, trans) : 1;
    khata.hinge.rotation.z = -(1 - opened) * Math.PI;
    khata.hinge.position.y = lerp(0.53, 0.07, opened);
    khata.page.draw(i < 3 ? 0 : i === 3 ? smooth(0.2, 0.8, hold) : 1);

    /* stock: one bag leaves the carton and the count follows */
    const lift = i < 4 ? 0 : i === 4 ? smooth(0.12, 0.75, hold) : 1;
    stock.bag.position.copy(stock.bagRest);
    stock.bag.position.x += lift * 0.45;
    stock.bag.position.y += lift * 1.6;
    stock.bag.position.z += lift * 0.35;
    stock.bag.rotation.set(0, 0.05 + lift * 0.3, -lift * 0.12);
    stock.ticket.draw(lift > 0.5 ? 47 : 48);

    /* phone: the bill lands and today's total moves */
    phone.screen.draw(i < 4 ? 0 : i === 4 ? smooth(0.85, 1, trans) * 0.3 : lerp(0.3, 1, smooth(0, 0.6, hold)));

    // only draw the sets the camera can see
    till.group.visible = q < 3.2;
    khata.group.visible = q > 2.3 && q < 4.2;
    stock.group.visible = q > 3.3 && q < 5.2;
    phone.group.visible = q > 4.3;
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    narrow = w < 900 || w / h < 1.05;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    size.w = w;
    size.h = h;
    wake();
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
    if (intro < 1) intro = Math.min(1, intro + dt / 1.9);
    const before = q;
    const feeding = paper !== null && Math.abs(paper - paperNow) > 0.001;
    if (feeding) paperNow = reduced ? paper : paperNow + (paper - paperNow) * (1 - Math.exp(-dt * 5));
    q = reduced ? goal : q + (goal - q) * (1 - Math.exp(-dt * 8));
    if (Math.abs(goal - q) < 0.0004) q = goal;
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 4));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 4));
    if (shaking) shaking = Math.max(0, shaking - dt / 0.7);
    const moving = intro < 1 || feeding || shaking > 0 || before !== goal || Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.004;
    clock += dt;
    pose();
    renderer.render(scene, camera);
    if (!shown) { shown = true; onReady?.(); }

    // step the resolution down on machines that cannot keep up
    if (gap < 200) slow = gap > 30 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 24 && dpr > 0.85) { slow = 0; dpr = Math.max(0.85, dpr * 0.8); resize(); }

    restless = moving ? 12 : restless - 1;
    if (restless > 0) schedule();
    else lastT = 0;
  }
  function schedule() { if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame); }
  function wake() { restless = 12; schedule(); }

  const onPointer = (e) => {
    if (reduced || e.pointerType === 'touch') return;
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = 1 - (e.clientY / innerHeight) * 2;
    wake();
  };
  // On a phone, tilting it plays the part of the mouse. The way it is being held when the page
  // opens counts as straight. (iPhones only allow this after a permission pop-up, so not there.)
  let held = null;
  const onTilt = (e) => {
    if (reduced || e.gamma === null || !onScreen) return;
    if (!held) { held = { x: e.gamma, y: e.beta }; lean = 2.4; }
    const x = clamp((e.gamma - held.x) / 22, -1, 1);
    const y = clamp((e.beta - held.y) / 22, -1, 1);
    // drift towards how it is held now, so a change of grip is not a permanent lean
    held.x += (e.gamma - held.x) * 0.01;
    held.y += (e.beta - held.y) * 0.01;
    if (Math.abs(x - pointer.tx) + Math.abs(y - pointer.ty) < 0.05) return;
    pointer.tx = x;
    pointer.ty = y;
    wake();
  };
  const onVisible = () => { lastT = 0; wake(); };
  window.addEventListener('pointermove', onPointer, { passive: true });
  if (matchMedia('(pointer: coarse)').matches) window.addEventListener('deviceorientation', onTilt);
  document.addEventListener('visibilitychange', onVisible);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) onVisible();
  });
  io.observe(canvas);

  // compile every material up front so the first scroll does not hitch
  pose();
  const groups = [till.group, khata.group, stock.group, phone.group, bill.group];
  groups.forEach((g) => { g.visible = true; });
  renderer.compile(scene, camera);
  resize();

  return {
    setProgress(value) { goal = clamp(value, 0, CHAPTERS - 0.5); wake(); },
    /** Put a shop's own details on the bill and the till screen. */
    setShop(shop) { bill.print(shop); till.screen.setShop(shop.name); wake(); },
    /** Feed the bill out of the printer: 0 = only the shop name, 1 = all of it. */
    setPaper(amount) { paper = clamp(amount); wake(); },
    /** A quick no-no shake, for a wrong password. */
    shake() { if (!reduced) { shaking = 1; wake(); } },
    /** Draw one exact frame now; used to check the set and to make the poster images. */
    renderAt(value, { poster = false } = {}) {
      goal = q = value;
      intro = poster ? 0 : 1;
      shift = poster || frameOf ? 0 : 1;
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
      window.removeEventListener('deviceorientation', onTilt);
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
