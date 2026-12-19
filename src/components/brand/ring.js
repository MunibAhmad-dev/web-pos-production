// The OsaTech mark in 3D: a till receipt curled into an O, its torn end resting over its start.
// `flex` opens and closes it like a spring.
import * as THREE from 'three';
import { studioEnvironment } from '../home/studio';

const R0 = 0.5;
const R1 = 1;
const TEETH = 3;
const TOOTH = 0.16; // radians
const START = Math.PI * 0.2;
const SWEEP = Math.PI * 2 + 0.3;
const THICK = 0.16;
const STEPS = 200;

/** Cross-section: a flat strip with softened edges. [radius 0..1, height -1..1] */
function section() {
  const top = [];
  const n = TEETH * 2 * 3;
  for (let i = 0; i <= n; i++) top.push([i / n, 1]);
  const pts = top.map(([r, z]) => [0.03 + r * 0.94, z]);
  return [
    ...pts,
    [0.99, 0.7], [1, 0], [0.99, -0.7],
    ...[...pts].reverse().map(([r]) => [r, -1]),
    [0.01, -0.7], [0, 0], [0.01, 0.7],
  ];
}

export function buildRing(material) {
  const S = section();
  const cols = S.length;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((STEPS + 1) * cols * 3);
  const index = [];
  for (let i = 0; i < STEPS; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * cols + j;
      const b = i * cols + ((j + 1) % cols);
      index.push(a, b, a + cols, b, b + cols, a + cols);
    }
  }
  // both ends: stitch the top row of points to the bottom row
  const half = TEETH * 2 * 3;
  [0, STEPS].forEach((row) => {
    for (let j = 0; j < half; j++) {
      const t0 = row * cols + j;
      const t1 = t0 + 1;
      const b0 = row * cols + (half * 2 + 4 - j);
      const b1 = b0 - 1;
      if (row) index.push(t0, t1, b0, t1, b1, b0);
      else index.push(t0, b0, t1, t1, b0, b1);
    }
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(index);

  const flex = (pitch) => {
    let k = 0;
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      const z = (u - 0.5) * (THICK + 0.05 + pitch);
      const tear = THREE.MathUtils.smoothstep(u, 0.94, 1);
      // opening the spring also loosens it a little
      const loose = 1 + pitch * 0.05 * (u - 0.5);
      for (let j = 0; j < cols; j++) {
        const [r, h] = S[j];
        const saw = Math.abs(((r * TEETH) % 1) - 0.5) * 2;
        const a = START - u * SWEEP + tear * saw * TOOTH;
        const rad = (R0 + (R1 - R0) * r) * loose;
        pos[k++] = Math.cos(a) * rad;
        pos[k++] = Math.sin(a) * rad;
        pos[k++] = z + (h * THICK) / 2;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  flex(0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, flex };
}

/** A small stage holding only the ring. Used live on the home page and to render the app icons. */
export function createRingScene(canvas, { color = '#0f74d1', reduced = false, exposure = 1 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.95;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 30);
  camera.position.set(0, 0, 7.4);
  const ring = buildRing(new THREE.MeshPhysicalMaterial({
    color, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide,
  }));
  const body = new THREE.Group();
  body.add(ring.mesh);
  scene.add(body);
  const key = new THREE.DirectionalLight('#fff6ea', 2.4);
  key.position.set(-2.6, 3.6, 5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 1, far: 12 });
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  // one spring drives everything: how far the coil is open, and how far it has turned
  const now = { pitch: 0, x: 0, y: 0 };
  const speed = { pitch: 0, x: 0, y: 0 };
  const want = { pitch: 0.12, x: 0.2, y: -0.3 };
  let raf = 0;
  let last = 0;
  let onScreen = false;

  let live = false; // until the graphics card has its programs; waiting for them would stall the page
  const draw = () => {
    if (!live) return;
    ring.flex(Math.max(0, now.pitch));
    body.rotation.set(now.x, now.y, 0);
    renderer.render(scene, camera);
  };
  const tick = (t) => {
    raf = 0;
    const dt = Math.min(0.032, last ? (t - last) / 1000 : 0.016);
    last = t;
    let busy = false;
    Object.keys(now).forEach((k) => {
      speed[k] += ((want[k] - now[k]) * 70 - speed[k] * 7) * dt;
      now[k] += speed[k] * dt;
      if (Math.abs(speed[k]) > 0.002 || Math.abs(want[k] - now[k]) > 0.002) busy = true;
    });
    draw();
    if (busy) wake(); else last = 0;
  };
  function wake() { if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(tick); }

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen) { last = 0; wake(); }
  });
  io.observe(canvas);
  if (reduced) Object.assign(now, want);

  let gone = false;
  const ready = renderer.compileAsync(scene, camera).then(() => {
    if (gone) return;
    live = true;
    draw();
  });

  return {
    ready,
    /** Point the ring somewhere and open it. The spring does the rest. */
    aim({ pitch = want.pitch, x = want.x, y = want.y }) { Object.assign(want, { pitch, x, y }); if (reduced) { Object.assign(now, want); draw(); } else wake(); },
    kick(v) { if (!reduced) { speed.pitch += v; wake(); } },
    still(pose) { Object.assign(now, pose); draw(); },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      onScreen = false;
      ro.disconnect();
      io.disconnect();
      ring.mesh.geometry.dispose();
      ring.mesh.material.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
