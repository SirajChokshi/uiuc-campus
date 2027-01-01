import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carried } from '../play-real/props/shared.ts';

export type PropKind = 'pack' | 'goldPack' | 'bag' | 'pizza' | 'cake';

function paint(g: THREE.BufferGeometry, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.deleteAttribute('uv');
  return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

const pack = (body: number, trim: number) => [
  box(0.4, 0.42, 0.3, 0, 0, 0, body),
  box(0.415, 0.05, 0.315, 0, 0.2, 0, trim),
  box(0.41, 0.035, 0.31, 0, -0.12, 0, 0xdfe3e8),
  box(0.2, 0.13, 0.01, 0, 0.03, 0.153, 0xf6f1e6),
  box(0.12, 0.025, 0.012, 0, 0.05, 0.156, trim),
  box(0.08, 0.025, 0.012, 0, 0.01, 0.156, body),
  box(0.14, 0.03, 0.03, 0, 0.245, 0, trim),
  ...[-1, 1].map((s) => box(0.06, 0.36, 0.03, s * 0.11, 0.01, -0.16, 0x24262b)),
];

const SHAPES: Record<PropKind, () => THREE.BufferGeometry[]> = {
  pack: () => pack(0xe8641c, 0x1d2b48),
  goldPack: () => pack(0x1c1e24, 0xe0b040),
  bag: () => [
    box(0.26, 0.3, 0.16, 0, 0.15, 0, 0xc49a68), box(0.264, 0.05, 0.164, 0, 0.275, 0, 0xa87c4c),
    box(0.08, 0.1, 0.006, 0, 0.17, 0.082, 0xffffff),
    paint(new THREE.TorusGeometry(0.06, 0.01, 4, 8, Math.PI).translate(0, 0.3, 0), 0x8a6440),
  ],
  pizza: () => [0, 1].flatMap((i) => [box(0.4, 0.05, 0.4, 0, 0.03 + i * 0.058, 0, 0xe9dcc4), box(0.404, 0.012, 0.404, 0, 0.03 + i * 0.058, 0, 0xc0392b)]),
  cake: () => [
    box(0.34, 0.26, 0.34, 0, 0.13, 0, 0xf8f4ee), box(0.05, 0.266, 0.346, 0, 0.13, 0, 0xe0607e), box(0.346, 0.266, 0.05, 0, 0.13, 0, 0xe0607e),
  ],
};

const geos = new Map<PropKind, THREE.BufferGeometry>();
let mat: THREE.MeshStandardNodeMaterial | undefined;

export function makeProp(kind: PropKind) {
  let g = geos.get(kind);
  if (!g) { g = mergeGeometries(SHAPES[kind]())!; g.userData.shared = true; geos.set(kind, g); }
  mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  const m = new THREE.Mesh(g, mat);
  m.name = `activities.${kind}`;
  m.castShadow = true;
  m.rotation.order = 'YXZ';
  return carried(m, kind);
}

export const orderProp = (shop: string | undefined, fragile: boolean): PropKind => (shop === 'pizza' ? 'pizza' : fragile && shop === 'bakery' ? 'cake' : 'bag');
