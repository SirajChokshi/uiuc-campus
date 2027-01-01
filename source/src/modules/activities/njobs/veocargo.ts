import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carried } from '../play-real/props/shared.ts';

export type Cargo = 'laptop' | 'pencil' | 'cake' | 'keys';
type G = THREE.BufferGeometry;

function paint(g: G, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.deleteAttribute('uv');
  return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, r = 0.012) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y, z), c);
const rod = (r: number, a: number[], b: number[], c: number) => {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), c);
};
const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, 16, arc);

export const HANG: Record<Cargo, number> = { laptop: 0.34, pencil: 0.1, cake: 0.22, keys: 0.2 };

const SHAPES: Record<Cargo, () => G[]> = {
  laptop: () => [
    box(0.4, 0.28, 0.09, 0, 0.14, 0, 0x2f3a4a, 0.03),
    box(0.3, 0.15, 0.03, 0, 0.11, 0.05, 0x46546a, 0.012),
    box(0.26, 0.012, 0.01, 0, 0.165, 0.066, 0xc9ced6, 0.004),
    box(0.06, 0.03, 0.01, 0.09, 0.07, 0.067, 0xe8641c, 0.004),
    box(0.36, 0.012, 0.014, 0, 0.281, 0, 0xc9ced6, 0.004),
    paint(ring(0.065, 0.012, Math.PI).translate(0, 0.275, 0), 0x1c2028),
  ],
  pencil: () => [
    box(0.3, 0.1, 0.12, 0, 0.05, 0, 0x2f7fd8, 0.045),
    box(0.24, 0.012, 0.016, 0, 0.1, 0, 0xf2f2f2, 0.004),
    rod(0.014, [0.08, 0.08, 0], [0.22, 0.15, 0], 0xf5c518),
    rod(0.015, [0.22, 0.15, 0], [0.245, 0.1625, 0], 0xf08aa0),
    rod(0.0155, [0.212, 0.146, 0], [0.222, 0.151, 0], 0xb8bcc4),
    box(0.05, 0.05, 0.01, -0.06, 0.05, 0.06, 0xf5c518, 0.004),
  ],
  cake: () => [
    box(0.3, 0.2, 0.3, 0, 0.1, 0, 0xf7e6ea, 0.012),
    box(0.312, 0.045, 0.312, 0, 0.185, 0, 0xffffff, 0.01),
    box(0.04, 0.212, 0.318, 0, 0.105, 0, 0xd8507a, 0.004),
    box(0.318, 0.212, 0.04, 0, 0.105, 0, 0xd8507a, 0.004),
    ...[-1, 1].map((s) => paint(ring(0.035, 0.01).scale(1.2, 0.7, 1).rotateZ(s * 0.3).translate(s * 0.04, 0.235, 0), 0xd8507a)),
  ],
  keys: () => [
    paint(ring(0.045, 0.008).translate(0, 0.17, 0), 0xc8ccd2),
    box(0.07, 0.1, 0.025, -0.045, 0.08, 0, 0xe8641c, 0.012),
    box(0.03, 0.03, 0.03, -0.045, 0.09, 0, 0xffffff, 0.006),
    ...[[0.02, 0.005, 0xd8b04a], [0.06, -0.01, 0xb8bcc4]].flatMap(([x, z, c]) => [
      paint(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateX(Math.PI / 2).translate(x, 0.115, z), c),
      box(0.018, 0.1, 0.01, x, 0.05, z, c, 0.003),
      box(0.016, 0.014, 0.01, x + 0.014, 0.02, z, c, 0.003),
      box(0.016, 0.014, 0.01, x + 0.014, 0.05, z, c, 0.003),
    ]),
  ],
};

const rack = (drop: number, ahead: number): G[] => {
  const c = 0x24272c, w = 0.21, l = 0.17, up = 0.07;
  return [
    box(w * 2, 0.02, l * 2, 0, -0.01, 0, c, 0.006),
    ...[-1, 1].flatMap((s) => [
      rod(0.01, [s * w, up, -l], [s * w, up, l], c), rod(0.01, [-w, up, s * l], [w, up, s * l], c),
      ...[-1, 1].map((t) => rod(0.01, [s * w, 0, t * l], [s * w, up, t * l], c)),
      rod(0.012, [s * 0.09, -drop, -ahead], [s * 0.1, -0.01, 0.1], c), rod(0.012, [s * 0.09, -drop, -ahead], [s * 0.1, -0.01, -0.12], c),
    ]),
  ];
};

const geos = new Map<string, G>();
let mat: THREE.MeshStandardNodeMaterial | undefined;
function mesh(key: string, make: () => G[]) {
  let g = geos.get(key);
  if (!g) { g = mergeGeometries(make())!; g.userData.shared = true; geos.set(key, g); }
  mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 });
  const m = new THREE.Mesh(g, mat);
  m.name = `veo.${key}`; m.castShadow = true;
  return carried(m, key);
}
export const makeCargo = (k: Cargo) => mesh(k, SHAPES[k]);
export const makeRack = () => mesh('rack', () => rack(0.4, 0.1));
