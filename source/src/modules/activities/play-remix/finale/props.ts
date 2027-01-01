import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUB_COLOR } from '../../packs/story/cast.ts';
import { makeProp } from '../../packs/story/props.ts';

type Part = THREE.BufferGeometry;
const paint = (g: Part, c: string): Part => {
  const n = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), k = n.attributes.position.count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([col.r, col.g, col.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
};
const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, top = r, seg = 16) => paint(new THREE.CylinderGeometry(top, r, h, seg).translate(x, y, z), c);
const ball = (r: number, x: number, y: number, z: number, c: string, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), c);

const CREAM = '#f1e9d8', INK = '#23304a', SHELL = '#d49a4a', CAP = '#7b4a22', STEM = '#5a3418';

export const CAP_AT = new THREE.Vector3(0, 0.88, 0), HAND_AT = new THREE.Vector3(0.52, 0.42, 0);
export const PLINTH = 0.8;

const mitten = (side: number): Part[] => [
  ball(0.1, 0, 0, 0, CREAM, 1, 1.1, 0.6),
  ...[-1, 0, 1].map((i) => ball(0.036, i * 0.055, 0.11 - Math.abs(i) * 0.015, 0, CREAM, 1, 1.7, 1.1)),
  paint(new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1.6, 1).rotateZ(side * 0.9).translate(-side * 0.11, 0.01, 0), CREAM),
  cyl(0.075, 0.06, 0, -0.11, 0, CLUB_COLOR, 0.07, 12),
];
const cap = (): Part[] => [
  cyl(0.46, 0.22, 0, 0, 0, CAP, 0.3), cyl(0.3, 0.07, 0, 0.14, 0, CAP, 0.14), cyl(0.475, 0.07, 0, -0.08, 0, CLUB_COLOR, 0.46),
  cyl(0.06, 0.2, 0.02, 0.24, 0, STEM),
  ...Array.from({ length: 10 }, (_, i) => ball(0.05, Math.cos(i * 0.628) * 0.4, 0.01, Math.sin(i * 0.628) * 0.4, '#8c5a2c', 1, 0.8, 1)),
];

const SHAPES = {
  plinth: () => [cyl(0.45, 0.8, 0, 0.4, 0, INK), cyl(0.47, 0.06, 0, 0.8, 0, CLUB_COLOR)],
  body: () => [
    ball(0.4, 0, 0.5, 0, SHELL, 1, 1.2, 1),
    ball(0.06, -0.14, 0.58, -0.37, '#1b1b1b'), ball(0.06, 0.14, 0.58, -0.37, '#1b1b1b'),
    paint(new THREE.TorusGeometry(0.1, 0.02, 5, 10, Math.PI).rotateZ(Math.PI).translate(0, 0.45, -0.4), '#1b1b1b'),
    ...mitten(-1).map((g) => g.translate(-HAND_AT.x, HAND_AT.y, 0)),
  ],
  cap,
  hand: () => mitten(1),
  balloons: () => [
    ...[[0, 0.95, 0, CLUB_COLOR], [-0.26, 0.78, 0.05, CREAM], [0.25, 0.82, 0.1, '#ffb020']].flatMap(([x, y, z, c]) => {
      const [bx, by, bz] = [x as number, y as number, z as number], len = Math.hypot(bx, by, bz);
      const line = new THREE.CylinderGeometry(0.008, 0.008, len, 4).translate(0, len / 2, 0);
      line.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx, by, bz).normalize()));
      return [paint(line, '#dddddd'), ball(0.19, bx, by + 0.18, bz, c as string, 1, 1.2, 1)];
    }),
  ],
  muffin: () => [cyl(0.11, 0.2, 0, -0.08, 0, '#f2d16b', 0.15, 10), ball(0.19, 0, 0.06, 0, '#b97a38', 1, 0.75, 1),
    ...[0, 1, 2, 3, 4].map((i) => ball(0.04, Math.cos(i * 1.3) * 0.11, 0.17, Math.sin(i * 1.3) * 0.11, '#3b3f8f'))],
  ledger: () => [paint(new THREE.BoxGeometry(0.62, 0.46, 0.1), '#2f6b4f'), paint(new THREE.BoxGeometry(0.58, 0.42, 0.12).translate(0.03, 0, 0), CREAM),
    paint(new THREE.BoxGeometry(0.62, 0.46, 0.03).translate(0, 0, 0.07), '#2f6b4f'),
    paint(new THREE.BoxGeometry(0.62, 0.46, 0.03).translate(0, 0, -0.07), '#2f6b4f'), paint(new THREE.BoxGeometry(0.3, 0.12, 0.18), '#e7b53c'),
    paint(new THREE.BoxGeometry(0.05, 0.62, 0.03).translate(0.15, -0.1, 0), CLUB_COLOR)],
} satisfies Record<string, () => Part[]>;
export type Piece = keyof typeof SHAPES;

const geos = new Map<Piece, THREE.BufferGeometry>();
let mat: THREE.Material | undefined;

export function piece(kind: Piece): THREE.Mesh {
  let g = geos.get(kind);
  if (!g) { g = mergeGeometries(SHAPES[kind]())!; g.userData.shared = true; geos.set(kind, g); }
  mat ??= (makeProp('acorn').children[0] as THREE.Mesh).material as THREE.Material;
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export class Mascot {
  readonly o = new THREE.Group();
  readonly cap = piece('cap');
  readonly hand = piece('hand');
  private party: THREE.Mesh | null = null;
  constructor() {
    this.o.name = 'sir-acorn';
    this.cap.position.copy(CAP_AT); this.hand.position.copy(HAND_AT);
    this.o.add(piece('body'), this.cap, this.hand);
  }
  mend(party: boolean) {
    this.cap.position.copy(CAP_AT); this.cap.rotation.set(0, 0, 0);
    this.hand.position.copy(HAND_AT); this.hand.rotation.set(0, 0, 0);
    if (party) this.balloons(); else { this.party?.removeFromParent(); this.party = null; }
  }
  balloons() {
    if (this.party) return;
    this.party = piece('balloons'); this.party.position.set(-HAND_AT.x, HAND_AT.y + 0.1, 0); this.party.castShadow = false;
    this.o.add(this.party);
  }
}
