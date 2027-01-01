import { mark } from '../../play-real/sweep/encounters.ts';
import * as THREE from 'three/webgpu';

const badges = new Map<string, THREE.SpriteNodeMaterial>();
export function badge(color: string) {
  let m = badges.get(color);
  if (!m) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.beginPath(); g.roundRect(14, 10, 100, 86, 30); g.moveTo(50, 95); g.lineTo(64, 118); g.lineTo(78, 95);
    g.fillStyle = 'rgba(12,16,26,0.9)'; g.fill();
    g.strokeStyle = color; g.lineWidth = 8; g.lineJoin = 'round';
    g.beginPath(); g.roundRect(14, 10, 100, 86, 30); g.stroke();
    g.fillStyle = '#fff';
    g.beginPath(); g.roundRect(57, 26, 14, 36, 6); g.fill();
    g.beginPath(); g.arc(64, 76, 8, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.SpriteNodeMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    badges.set(color, m);
  }
  return new THREE.Sprite(m);
}

const mats = new Map<string, THREE.MeshStandardNodeMaterial>();
function mat(color: string, rough = 0.7, glow = 0) {
  const key = `${color}${rough}${glow}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardNodeMaterial({ color, roughness: rough, metalness: 0 });
    if (glow) { m.emissive.set(color); m.emissiveIntensity = glow; }
    m.userData.weather = 'moving';
    mats.set(key, m);
  }
  return m;
}
let cube: THREE.BoxGeometry | undefined, cone: THREE.ConeGeometry | undefined;
const part = (g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, size: [number, number, number], at: [number, number, number]) => {
  const mesh = new THREE.Mesh(geo, m);
  mesh.scale.set(...size); mesh.position.set(...at);
  g.add(mesh);
  return mesh;
};
const box = () => (cube ??= shared(new THREE.BoxGeometry(1, 1, 1)));
function shared<T extends THREE.BufferGeometry>(g: T) { g.userData.shared = true; return g; }

export function triangle() {
  const g = new THREE.Group(), red = mat('#ff3b1f', 0.4, 0.6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2, m = part(g, box(), red, [0.46, 0.05, 0.02], [Math.sin(a) * 0.13, 0.2 - Math.cos(a) * 0.13, 0]);
    m.rotation.z = a;
  }
  part(g, box(), mat('#222'), [0.3, 0.03, 0.25], [0, 0.015, 0]);
  return mark(g, 'sign', 'warning triangle');
}

export function trafficCone() {
  const g = new THREE.Group();
  cone ??= shared(new THREE.ConeGeometry(0.16, 0.55, 12));
  part(g, cone, mat('#f2661b', 0.6), [1, 1, 1], [0, 0.29, 0]);
  part(g, box(), mat('#1c1c1c'), [0.36, 0.03, 0.36], [0, 0.015, 0]);
  return mark(g, 'cone');
}

export function toolbox() {
  const g = new THREE.Group();
  part(g, box(), mat('#c8321e', 0.45, 0.12), [0.5, 0.26, 0.26], [0, 0.13, 0]);
  part(g, box(), mat('#e8e8e8', 0.5, 0.1), [0.51, 0.05, 0.27], [0, 0.17, 0]);
  part(g, box(), mat('#222'), [0.24, 0.04, 0.05], [0, 0.3, 0]);
  return g;
}

let tube: THREE.CylinderGeometry | undefined;
const cyl = () => (tube ??= shared(new THREE.CylinderGeometry(0.5, 0.5, 1, 10)));

export function leftBehind(kind: 'lunch' | 'tube' | 'duffel' | 'books') {
  const g = new THREE.Group();
  switch (kind) {
    case 'lunch':
      part(g, box(), mat('#3f7f5f', 0.8, 0.08), [0.32, 0.26, 0.22], [0, 0.13, 0]);
      part(g, box(), mat('#f2b134'), [0.33, 0.04, 0.23], [0, 0.2, 0]);
      part(g, box(), mat('#222'), [0.16, 0.05, 0.04], [0, 0.3, 0]);
      break;
    case 'tube':
      part(g, cyl(), mat('#2f5fa8', 0.5, 0.1), [0.13, 0.95, 0.13], [0, 0.065, 0]).rotation.z = Math.PI / 2;
      for (const x of [-0.48, 0.48]) part(g, cyl(), mat('#f4f1e8', 0.6), [0.15, 0.06, 0.15], [x, 0.075, 0]).rotation.z = Math.PI / 2;
      break;
    case 'duffel':
      part(g, cyl(), mat('#e8651c', 0.8, 0.08), [0.32, 0.6, 0.32], [0, 0.16, 0]).rotation.z = Math.PI / 2;
      for (const x of [-0.14, 0.14]) part(g, cyl(), mat('#13294b'), [0.34, 0.05, 0.34], [x, 0.16, 0]).rotation.z = Math.PI / 2;
      part(g, box(), mat('#13294b'), [0.3, 0.04, 0.05], [0, 0.38, 0]);
      break;
    case 'books':
      ['#b5483a', '#3f6e8c', '#d8a93c'].forEach((c, i) => { part(g, box(), mat(c, 0.7, 0.08), [0.3, 0.07, 0.38], [0, 0.04 + i * 0.075, 0]).rotation.y = i * 0.3; });
      break;
    default: { const never: never = kind; void never; }
  }
  return g;
}

export function lostThing(kind: 'phone' | 'case' | 'keys') {
  const g = new THREE.Group();
  if (kind === 'phone') {
    part(g, box(), mat('#1d2026', 0.4), [0.2, 0.03, 0.4], [0, 0.06, 0]);
    part(g, box(), mat('#7fd4ff', 0.3, 1.2), [0.17, 0.01, 0.35], [0, 0.08, 0]);
  } else if (kind === 'case') {
    part(g, cyl(), mat('#f6f6f6', 0.3, 0.6), [0.26, 0.14, 0.16], [0, 0.12, 0]);
    part(g, box(), mat('#5dffa0', 0.3, 1.5), [0.05, 0.05, 0.18], [0, 0.12, 0]);
  } else {
    part(g, cyl(), mat('#ffb020', 0.4, 1), [0.2, 0.06, 0.2], [0, 0.08, 0]);
    part(g, box(), mat('#d9dde3', 0.3, 0.5), [0.06, 0.03, 0.28], [0.08, 0.07, 0.2]);
    part(g, box(), mat('#c9a54a', 0.3, 0.5), [0.06, 0.03, 0.26], [-0.08, 0.07, 0.2]).rotation.y = -0.4;
  }
  return g;
}

export function spilled(kind: 'notes' | 'snack' | 'bottle') {
  const g = new THREE.Group();
  switch (kind) {
    case 'notes':
      for (let i = 0; i < 3; i++) part(g, box(), mat(i === 1 ? '#ffe680' : '#ffffff', 0.8, 0.6), [0.42, 0.03, 0.32], [0, i * 0.08, 0]).rotation.set(0.9, i * 0.5, 0);
      break;
    case 'snack':
      part(g, box(), mat('#ff8a1f', 0.5, 0.7), [0.3, 0.4, 0.12], [0, 0, 0]);
      part(g, box(), mat('#fff2c4', 0.5, 0.6), [0.32, 0.1, 0.14], [0, 0.04, 0]);
      break;
    case 'bottle':
      part(g, cyl(), mat('#27c6ff', 0.3, 0.7), [0.2, 0.46, 0.2], [0, 0, 0]);
      part(g, cyl(), mat('#ffffff', 0.4, 0.5), [0.14, 0.1, 0.14], [0, 0.28, 0]);
      break;
    default: { const never: never = kind; void never; }
  }
  for (const m of g.children) { m.scale.multiplyScalar(1.5); m.position.multiplyScalar(1.5); }
  return g;
}
