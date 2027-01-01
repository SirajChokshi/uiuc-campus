import * as THREE from 'three/webgpu';

const geos = new Map<string, THREE.BufferGeometry>(), mats = new Map<string, THREE.Material>();
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) { g = make(); g.userData.shared = true; geos.set(key, g); }
  return g;
}
function mat(color: string, glow: number, opacity = 1) {
  const key = `${color}${glow}${opacity}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardNodeMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.5, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}) });
    m.userData.weather = 'moving'; mats.set(key, m);
  }
  return m;
}
const group = (name: string, ...parts: THREE.Mesh[]) => { const g = new THREE.Group(); g.name = `veo.${name}`; g.add(...parts); return g; };

export function coin() {
  return group('coin',
    new THREE.Mesh(geo('rim', () => new THREE.CylinderGeometry(0.62, 0.62, 0.16, 20).rotateX(Math.PI / 2)), mat('#f59a00', 0.35)),
    new THREE.Mesh(geo('face', () => new THREE.CylinderGeometry(0.4, 0.4, 0.22, 20).rotateX(Math.PI / 2)), mat('#ffd23a', 0.45)));
}

export function puddle(r: number) {
  const wet = new THREE.Mesh(geo('wet', () => new THREE.CylinderGeometry(1, 1, 0.04, 28)), mat('#1f7fff', 0.6, 0.8));
  wet.scale.set(r, 1, r); wet.position.y = 0.2;
  const head = new THREE.Mesh(geo('head', () => new THREE.CylinderGeometry(0.08, 0.14, 0.3, 10)), mat('#2f6b3a', 0));
  head.position.y = 0.15;
  return group('puddle', wet, head);
}

export function bump(w: number) {
  const g = geo('bump', () => new THREE.BoxGeometry(1, 0.16, 1.4)), n = Math.round(w);
  return group('bump', ...Array.from({ length: n }, (_, i) => {
    const m = new THREE.Mesh(g, i % 2 ? mat('#23262b', 0) : mat('#ffc21a', 0.3));
    m.scale.x = w / n; m.position.set(-w / 2 + (w / n) * (i + 0.5), 0.08, 0);
    return m;
  }));
}

export function sprinkler(r: number) {
  const j = jets(r * 0.8), g = new THREE.Group();
  g.name = 'veo.puddle'; j.userData.spin = true;
  g.add(puddle(r * 0.85), j);
  return g;
}

export function jets(r: number) {
  const g = geo('jet', () => new THREE.CylinderGeometry(0.16, 0.03, 1, 8, 1, true).translate(0, 0.5, 0)), m = mat('#7cc4ff', 0.6, 0.5);
  return group('jets', ...Array.from({ length: 6 }, (_, i) => {
    const j = new THREE.Mesh(g, m), a = (i / 6) * Math.PI * 2;
    j.scale.set(1.1, r * 1.5, 1.1); j.position.y = 0.25;
    j.rotation.set(0, a, 0.6, 'YXZ');
    return j;
  }));
}
