import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUB_COLOR } from './cast.ts';

export type PropKind = 'banner' | 'flyer' | 'box' | 'boxes' | 'acorn' | 'rider' | 'cake' | 'guitar' | 'bag' | 'trophy' | 'cards' | 'parcel' | 'suitcase' | 'pennant' | 'arch' | 'cutout' | 'crate' | 'muffins' | 'tuba';

type Part = THREE.BufferGeometry;
const paint = (g: Part, c: string): Part => {
  const n = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), k = n.attributes.position.count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([col.r, col.g, col.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, top = r, seg = 14) => paint(new THREE.CylinderGeometry(top, r, h, seg).translate(x, y, z), c);
const ball = (r: number, x: number, y: number, z: number, c: string, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), c);

const CREAM = '#f1e9d8', INK = '#23304a', STEEL = '#8d939b', WOOD = '#9a6a3f';
const carton = (x: number, y: number, z: number, w = 0.6, h = 0.42, d = 0.45): Part[] => [box(w, h, d, x, y + h / 2, z, '#b88a5a'), box(0.12, h + 0.01, d + 0.01, x, y + h / 2, z, '#e8d3a8'), box(0.22, 0.14, d + 0.015, x + w * 0.25, y + h / 2, z, '#ffffff')];
const mascot = (y: number, k: number): Part[] => [
  ball(0.4, 0, 0.5, 0, '#d49a4a', 1, 1.2, 1), cyl(0.46, 0.22, 0, 0.88, 0, '#7b4a22', 0.3), cyl(0.06, 0.2, 0.02, 1.08, 0, '#5a3418'),
  ball(0.06, -0.14, 0.58, -0.37, '#1b1b1b'), ball(0.06, 0.14, 0.58, -0.37, '#1b1b1b'), paint(new THREE.TorusGeometry(0.1, 0.02, 5, 10, Math.PI).rotateZ(Math.PI).translate(0, 0.45, -0.4), '#1b1b1b'),
  ball(0.09, -0.5, 0.4, 0, CREAM), ball(0.09, 0.5, 0.4, 0, CREAM),
].map((g) => g.scale(k, k, k).translate(0, y, 0));
const legs = (w: number, d: number, h: number) => [-1, 1].flatMap((i) => [-1, 1].map((j) => cyl(0.025, h, (i * w) / 2, h / 2, (j * d) / 2, STEEL, 0.025, 6)));
const table = () => [
  box(1.8, 0.05, 0.75, 0, 0.75, 0, CREAM), ...legs(1.6, 0.6, 0.75),
  box(1.82, 0.6, 0.02, 0, 0.47, -0.39, CLUB_COLOR), box(1.82, 0.08, 0.025, 0, 0.3, -0.39, CREAM),
  box(0.3, 0.06, 0.22, -0.5, 0.8, 0, '#ffffff'), box(0.24, 0.02, 0.32, 0.35, 0.785, -0.05, WOOD), box(0.2, 0.025, 0.26, 0.35, 0.79, -0.04, '#ffffff'),
  box(0.45, 0.28, 0.35, 0.05, 0.92, 0.12, '#b88a5a'), ball(0.09, 0.0, 1.1, 0.1, '#e7b53c'), cyl(0.03, 0.2, 0.16, 1.12, 0.15, '#3f8f6b'),
];
const balloons = (x: number) => [
  cyl(0.006, 1.3, x, 1.35, 0.3, '#dddddd', 0.006, 4),
  ball(0.17, x, 2.1, 0.3, CLUB_COLOR, 1, 1.2, 1), ball(0.17, x - 0.24, 1.95, 0.25, CREAM, 1, 1.2, 1), ball(0.17, x + 0.22, 1.98, 0.4, '#ffb020', 1, 1.2, 1),
];

const party = [CLUB_COLOR, CREAM, '#ffb020', '#8a5cd6'];
const tuba = (x: number, y: number, z: number): Part[] => [cyl(0.07, 0.5, x, y + 0.25, z, '#e0a93a', 0.09), cyl(0.09, 0.25, x, y + 0.62, z, '#e0a93a', 0.3), cyl(0.26, 0.02, x, y + 0.75, z, '#8a6418'), paint(new THREE.TorusGeometry(0.2, 0.05, 6, 14).translate(x - 0.12, y + 0.15, z), '#d19a30')];

const NAVY = '#2f6fd0', BRASS = '#ffcf33', SKIN = '#e9b48a';
const SHAPES: Record<PropKind, () => Part[]> = {
  cutout: () => [
    box(0.5, 0.8, 0.06, 0, -0.6, 0, '#3b4252'), box(0.66, 0.72, 0.06, 0, 0.15, 0, '#3d82e8'), box(0.1, 0.5, 0.09, 0, 0.2, 0, BRASS),
    box(0.45, 0.16, 0.06, 0.5, 0.4, 0, '#3d82e8'), box(0.16, 0.4, 0.06, 0.68, 0.62, 0, '#3d82e8'), ball(0.12, 0.68, 0.9, 0, SKIN, 1, 1, 0.3),
    paint(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 16).rotateX(Math.PI / 2).translate(0, 0.78, 0), SKIN),
    box(0.54, 0.17, 0.09, 0.02, 1.01, 0, '#5a3a1e'), box(0.4, 0.1, 0.1, 0, 0.82, 0, '#15171c'), box(0.24, 0.06, 0.1, 0, 0.66, 0, '#ffffff'),
  ],
  crate: () => [box(1.1, 0.8, 0.9, 0, 0, 0, NAVY), box(1.13, 0.14, 0.93, 0, 0.1, 0, BRASS), box(0.14, 0.83, 0.93, 0.25, 0, 0, BRASS)],
  banner: () => [...table(), cyl(0.03, 2.6, -1.3, 1.3, 0.6, WOOD), cyl(0.03, 2.6, 1.3, 1.3, 0.6, WOOD), box(2.6, 0.95, 0.04, 0, 2.1, 0.6, INK), box(2.66, 0.08, 0.05, 0, 2.6, 0.6, CLUB_COLOR), box(2.66, 0.08, 0.05, 0, 1.6, 0.6, CLUB_COLOR), ...balloons(-1.75), ...balloons(1.75)],
  flyer: () => [paint(new THREE.BoxGeometry(0.42, 0.02, 0.56).rotateX(-0.5).translate(0, 0.45, 0), '#fff7ea'), paint(new THREE.BoxGeometry(0.34, 0.03, 0.16).translate(0, 0, -0.14).rotateX(-0.5).translate(0, 0.45, 0), CLUB_COLOR)],
  cards: () => [0, 1, 2].map((i) => paint(new THREE.BoxGeometry(0.42, 0.03, 0.26).rotateX(-0.9).rotateY(i * 2.1).translate(Math.cos(i * 2.1) * 0.12, 0.4 + i * 0.12, Math.sin(i * 2.1) * 0.12), i === 1 ? '#e7b53c' : '#ffffff')),
  box: () => carton(0, 0, 0),
  parcel: () => [box(1, 0.75, 0.8, 0, 0.375, 0, '#c8965f'), box(0.2, 0.77, 0.82, 0, 0.375, 0, CLUB_COLOR), box(1.02, 0.77, 0.2, 0, 0.375, 0, CLUB_COLOR), box(0.3, 0.2, 0.83, 0.3, 0.45, 0, '#ffffff'), ball(0.12, -0.13, 0.82, 0, CLUB_COLOR, 1.3, 0.7, 0.8), ball(0.12, 0.13, 0.82, 0, CLUB_COLOR, 1.3, 0.7, 0.8)],
  suitcase: () => [box(0.8, 0.95, 0.45, 0, 0.58, 0, '#2fb5c9'), box(0.82, 0.12, 0.47, 0, 0.6, 0, '#ffb020'), ...[-1, 1].flatMap((i) => [ball(0.1, i * 0.28, 0.1, 0, '#22252b'), cyl(0.025, 0.35, i * 0.18, 1.2, 0.15, STEEL, 0.025, 6)]), box(0.42, 0.05, 0.06, 0, 1.38, 0.15, '#22252b'), box(0.2, 0.16, 0.02, 0.2, 0.85, -0.23, '#ffffff')],
  pennant: () => [cyl(0.05, 0.08, 0, 0.02, 0, '#33363d', 0.04, 8), cyl(0.015, 0.75, 0, 0.4, 0, STEEL, 0.015, 6), ...[0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((j) => box(0.13, 0.12, 0.02, 0.07 + i * 0.13, 0.5 + j * 0.12, 0, (i + j) % 2 ? '#1d1f25' : '#ffffff').rotateY(-1.0)))],
  arch: () => [
    ...Array.from({ length: 25 }, (_, i): Part => { const a = (i / 24) * Math.PI; return ball(0.42, Math.cos(a) * 4.6, 1.1 + Math.sin(a) * 3.1, (i % 2) * 0.2, party[i % 4], 1, 1.1, 1); }),
    ...[-1, 1].flatMap((i) => [ball(0.45, i * 4.6, 0.42, 0, INK), ball(0.42, i * 4.6, 0.95, 0.25, party[1])]),
    cyl(0.4, 0.5, -5.5, 0.25, 0.2, INK), ...tuba(-5.4, 0.6, 0.2),
  ],
  boxes: () => [...carton(-0.32, 0, -0.24), ...carton(0.32, 0, -0.24), ...carton(-0.3, 0, 0.26), ...carton(0.32, 0, 0.26), ...carton(-0.05, 0.42, 0.05, 0.7, 0.45, 0.55)],
  rider: () => [box(1.0, 0.1, 0.08, 0, 0.03, -0.3, '#3a3d44'), box(1.0, 0.1, 0.08, 0, 0.03, 0.3, '#3a3d44'), ...mascot(0.04, 0.8)],
  bag: () => [box(0.4, 0.42, 0.28, 0, 0.21, 0, '#c9a27a'), box(0.41, 0.1, 0.29, 0, 0.25, 0, CLUB_COLOR), paint(new THREE.TorusGeometry(0.1, 0.015, 5, 10, Math.PI).translate(0, 0.42, 0), '#7a5a3a')],
  cake: () => [box(0.7, 0.06, 0.7, 0, 0.5, 0, CREAM), ...legs(0.55, 0.55, 0.5), cyl(0.3, 0.18, 0, 0.62, 0, '#f6c6d8'), cyl(0.22, 0.18, 0, 0.8, 0, '#fff1f5'), cyl(0.14, 0.16, 0, 0.97, 0, CLUB_COLOR), ...[0, 1, 2, 3, 4].map((i) => cyl(0.012, 0.1, Math.cos(i * 1.26) * 0.08, 1.1, Math.sin(i * 1.26) * 0.08, '#ffb020', 0.012, 5))],
  guitar: () => [box(0.4, 0.08, 0.3, 0, 0.04, 0, '#2b2b30'), ball(0.22, 0, 0.3, -0.04, '#c7863f', 1, 1, 0.3), ball(0.16, 0, 0.55, -0.04, '#c7863f', 1, 1, 0.35), box(0.06, 0.5, 0.04, 0, 0.9, -0.06, WOOD), ball(0.06, 0, 0.38, -0.1, '#2b1a10', 1, 1, 0.2)],
  trophy: () => [cyl(0.45, 0.8, 0, 0.4, 0, INK), cyl(0.47, 0.06, 0, 0.8, 0, CLUB_COLOR), ...mascot(0.8, 1)],
  muffins: () => [
    cyl(0.62, 0.05, 0, 0.78, 0, CREAM, 0.62, 20), cyl(0.64, 0.3, 0, 0.62, 0, NAVY, 0.63, 20), cyl(0.645, 0.06, 0, 0.6, 0, BRASS, 0.645, 20), ...legs(0.7, 0.7, 0.5),
    box(0.86, 0.08, 0.56, 0, 0.845, -0.06, '#d9b48a'), paint(new THREE.BoxGeometry(0.86, 0.03, 0.4).rotateX(0.5).translate(0, 0.98, 0.4), '#d9b48a'),
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const x = ((i % 3) - 1) * 0.27, z = i < 3 ? -0.19 : 0.07; return [cyl(0.075, 0.14, x, 0.95, z, i % 2 ? '#f2d16b' : '#e98a6a', 0.1, 10), ball(0.125, x, 1.05, z, i % 2 ? '#8f5524' : '#b97a38', 1, 0.8, 1), ball(0.03, x + 0.04, 1.14, z - 0.04, '#3b3f8f'), ball(0.03, x - 0.06, 1.12, z, '#3b3f8f')]; }),
  ],
  tuba: () => [
    cyl(0.3, 0.06, 0, 0.03, 0, INK), paint(new THREE.TorusGeometry(0.26, 0.08, 8, 18).scale(0.85, 1.35, 1).translate(-0.08, 0.5, 0), '#d19a30'),
    paint(new THREE.TorusGeometry(0.13, 0.04, 6, 14).translate(-0.1, 0.52, -0.06), '#e0a93a'),
    cyl(0.1, 0.95, 0.14, 0.62, 0, '#e0a93a', 0.14), cyl(0.14, 0.36, 0.14, 1.27, 0, '#e8b443', 0.4, 20), cyl(0.35, 0.02, 0.14, 1.455, 0, '#7a5512', 0.35, 20),
    ...[0, 1, 2].map((i) => cyl(0.03, 0.3, -0.16 + i * 0.08, 0.82, -0.08, '#c9ccd2', 0.03, 6)),
  ],
  acorn: () => [ball(0.17, 0, 0.5, 0, '#d49a4a', 1, 1.2, 1), cyl(0.19, 0.1, 0, 0.66, 0, '#7b4a22', 0.12), cyl(0.025, 0.08, 0, 0.75, 0, '#5a3418')],
};

const geos = new Map<PropKind, THREE.BufferGeometry>();
let mat: THREE.MeshStandardNodeMaterial | undefined;
let sign: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardNodeMaterial } | undefined;

function signage() {
  if (sign) return sign;
  const c = document.createElement('canvas'); c.width = 512; c.height = 180;
  const g = c.getContext('2d')!;
  g.fillStyle = INK; g.fillRect(0, 0, 512, 180);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = CREAM; g.font = '800 62px system-ui, sans-serif'; g.fillText('LOST & FOUND', 256, 72, 480);
  g.fillStyle = CLUB_COLOR; g.font = '700 44px system-ui, sans-serif'; g.fillText('CLUB', 256, 135);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = mergeGeometries([new THREE.PlaneGeometry(2.5, 0.88).rotateY(Math.PI).translate(0, 2.1, 0.57), new THREE.PlaneGeometry(2.5, 0.88).translate(0, 2.1, 0.63)])!;
  geo.userData.shared = true;
  return (sign = { geo, mat: new THREE.MeshStandardNodeMaterial({ map: t, roughness: 0.8 }) });
}

export function makeProp(kind: PropKind): THREE.Object3D {
  let g = geos.get(kind);
  if (!g) { g = mergeGeometries(SHAPES[kind]())!; g.userData.shared = true; geos.set(kind, g); }
  mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05 });
  const root = new THREE.Group(), m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  root.add(m);
  if (kind === 'banner') { const s = signage(); root.add(new THREE.Mesh(s.geo, s.mat)); }
  return root;
}
