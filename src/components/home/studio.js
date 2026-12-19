import * as THREE from 'three';

/** A photographer's studio: dim room, big overhead softbox, a strip light each side. */
export function studioEnvironment(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.46, 0.49, 0.53), side: THREE.BackSide }),
  ));
  const light = (w, h, x, y, z, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  light(20, 14, -4, 20, 6, 5);
  light(5, 22, -22, 7, 6, 4.5);
  light(4, 18, 22, 6, -2, 3.2);
  light(40, 5, 0, 5, 26, 0.9);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.03);
  pm.dispose();
  return rt.texture;
}
