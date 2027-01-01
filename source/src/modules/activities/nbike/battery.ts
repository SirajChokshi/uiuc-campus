import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function paint(g: THREE.BufferGeometry, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.deleteAttribute('uv');
  return n;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, r = 0.012) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y, z), hex);
function rod(a: number[], b: number[], hex: number) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(0.011, 0.011, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex);
}
const pack = (x = 0) => [
  box(0.11, 0.13, 0.28, x, 0.065, 0, 0x23282e, 0.02),
  box(0.116, 0.05, 0.2, x, 0.065, 0, 0x1fb5a4, 0.01),
  box(0.06, 0.02, 0.12, x, 0.138, 0, 0x3a4048, 0.008),
  ...[0, 1, 2].map((i) => box(0.014, 0.022, 0.01, x - 0.025 + i * 0.025, 0.07, 0.142, 0x7dffa8, 0.003)),
];

const geos = new Map<string, THREE.BufferGeometry>();
let mat: THREE.MeshStandardNodeMaterial | undefined;
function mesh(key: string, make: () => THREE.BufferGeometry[]) {
  let g = geos.get(key);
  if (!g) { g = mergeGeometries(make())!; g.userData.shared = true; geos.set(key, g); }
  mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });
  const m = new THREE.Mesh(g, mat);
  m.name = `veo.${key}`; m.castShadow = true;
  return m;
}

export const makeBattery = () => mesh('battery', () => pack());
export const makeLoad = () => mesh('load', () => [
  ...pack(-0.08), ...pack(0.08),
  box(0.32, 0.02, 0.32, 0, -0.01, 0, 0x2a2e33, 0.006),
  ...[-1, 1].flatMap((s) => [rod([s * 0.09, -0.4, -0.1], [s * 0.11, -0.01, 0.1], 0x2a2e33), rod([s * 0.09, -0.4, -0.1], [s * 0.11, -0.01, -0.12], 0x2a2e33)]),
]);
