import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from '../../../core/assets.ts';
import { levelWithin } from '../../../core/hifi.ts';
import type { Fare } from './fare.ts';

type G = THREE.BufferGeometry;
function paint(g: G, hex: number, x = 0, y = 0, z = 0) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.deleteAttribute('uv');
  return n.translate(x, y, z);
}
const cyl = (top: number, bot: number, h: number, c: number, x = 0, y = 0, z = 0, seg = 14) => paint(new THREE.CylinderGeometry(top, bot, h, seg), c, x, y, z);
const ball = (rx: number, ry: number, rz: number, c: number, x = 0, y = 0, z = 0) => paint(new THREE.SphereGeometry(1, 12, 8).scale(rx, ry, rz), c, x, y, z);
const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d), c, x, y, z);
const straw = (c: number, r = 0.004) => cyl(r, r, 0.09, c, 0.006, 0.1, 0, 6);
const BUN = 0xc98a45, CRUST = 0xb8742f, PAPER = 0xf1ece2;

const SHAPES: Record<Fare, () => G[]> = {
  coffee: () => [cyl(0.042, 0.031, 0.13, 0xe6e1d6), cyl(0.04, 0.036, 0.045, 0x8a5a3a), cyl(0.045, 0.045, 0.014, 0x2a2a2c, 0, 0.07)],
  iced: () => [cyl(0.043, 0.032, 0.14, 0xe2574c), cyl(0.041, 0.038, 0.035, PAPER, 0, 0.01), cyl(0.046, 0.046, 0.01, PAPER, 0, 0.074), straw(0xd83a34)],
  boba: () => [cyl(0.043, 0.033, 0.14, 0xd2ad84), cyl(0.036, 0.0335, 0.035, 0x2b1d17, 0, -0.052), cyl(0.045, 0.045, 0.006, PAPER, 0, 0.072), straw(0xe86a92, 0.007)],
  bottle: () => [cyl(0.032, 0.032, 0.14, 0x9cc8e8), cyl(0.033, 0.033, 0.05, 0x2f6fb5, 0, -0.01), cyl(0.014, 0.032, 0.035, 0x9cc8e8, 0, 0.087), cyl(0.015, 0.015, 0.016, 0x2f6fb5, 0, 0.112)],
  can: () => [cyl(0.03, 0.03, 0.13, 0x2f9e6a), cyl(0.031, 0.031, 0.04, 0xf2c230, 0, 0.005), cyl(0.026, 0.03, 0.01, 0xc8ccd0, 0, 0.07)],
  burger: () => [cyl(0.05, 0.046, 0.018, BUN, 0, -0.025), cyl(0.052, 0.052, 0.018, 0x5a3322, 0, -0.008), box(0.085, 0.005, 0.085, 0xf0b429, 0, 0.003), cyl(0.055, 0.053, 0.008, 0x6aa84f, 0, 0.009), ball(0.052, 0.03, 0.052, BUN, 0, 0.018)],
  sub: () => [ball(0.035, 0.018, 0.1, BUN, 0, -0.018), ball(0.037, 0.01, 0.098, 0xc9605a, 0, 0), ball(0.039, 0.006, 0.1, 0x6aa84f, 0, 0.009), ball(0.035, 0.022, 0.1, BUN, 0, 0.02)],
  wrap: () => [paint(new THREE.CylinderGeometry(0.034, 0.03, 0.1, 12).rotateX(Math.PI / 2), 0xc9ccd1, 0, 0, -0.03), paint(new THREE.CylinderGeometry(0.031, 0.032, 0.07, 12).rotateX(Math.PI / 2), 0xe3c48f, 0, 0, 0.05), ball(0.026, 0.026, 0.012, 0x7a4a2a, 0, 0, 0.085), ball(0.012, 0.012, 0.01, 0x6aa84f, 0.01, 0.01, 0.092)],
  slice: () => [paint(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 6, 1, false, Math.PI - 0.35, 0.7), 0xf0c04a, 0, 0, 0.11), box(0.11, 0.024, 0.022, CRUST, 0, 0.003, -0.045), ...[[0, 0.04], [-0.02, -0.005], [0.022, -0.012]].map(([x, z]) => cyl(0.014, 0.014, 0.004, 0xa8322a, x, 0.007, z, 8))],
  fries: () => [box(0.09, 0.1, 0.05, 0xc8322b, 0, -0.01), box(0.04, 0.03, 0.052, 0xf2c230, 0, -0.01), ...[-3, -2, -1, 0, 1, 2, 3].map((i) => box(0.011, 0.07, 0.011, 0xe8b04a, i * 0.012, 0.055 + ((i * 7) & 3) * 0.006, (i % 2) * 0.012))],
  chicken: () => [box(0.1, 0.05, 0.07, 0xc8322b, 0, -0.02), box(0.104, 0.012, 0.074, PAPER, 0, 0.004), ...[-1, 0, 1].map((i) => paint(new THREE.CapsuleGeometry(0.014, 0.06, 3, 8).rotateZ(i * -0.25).rotateX(0.2), 0xc98432, i * 0.028, 0.035, 0))],
  box: () => [paint(new THREE.CylinderGeometry(0.075, 0.05, 0.085, 4).rotateY(Math.PI / 4), PAPER), paint(new THREE.CylinderGeometry(0.064, 0.061, 0.02, 4).rotateY(Math.PI / 4), 0xc8322b, 0, -0.005), ball(0.045, 0.018, 0.045, 0xd9a55a, 0, 0.042), ball(0.015, 0.01, 0.015, 0x6aa84f, 0.015, 0.056), paint(new THREE.BoxGeometry(0.005, 0.005, 0.16).rotateX(0.5), 0xa87c4c, -0.01, 0.07, 0.02), paint(new THREE.BoxGeometry(0.005, 0.005, 0.16).rotateX(0.5), 0xa87c4c, 0.005, 0.07, 0.02)],
  donut: () => [paint(new THREE.TorusGeometry(0.032, 0.018, 8, 16), BUN), paint(new THREE.TorusGeometry(0.032, 0.016, 8, 16), 0xee9ab4, 0, 0, 0.007)],
  cookie: () => [paint(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 14).rotateX(Math.PI / 2), 0xc48d52), ...[[0.015, 0.02], [-0.02, 0.005], [0.01, -0.02], [-0.005, 0.028]].flatMap(([x, y]) => [ball(0.007, 0.007, 0.004, 0x4a2c1a, x, y, 0.007), ball(0.007, 0.007, 0.004, 0x4a2c1a, x, y, -0.007)])],
  cone: () => [cyl(0.034, 0.004, 0.11, 0xc9954f, 0, -0.02), ball(0.038, 0.036, 0.038, 0xf0a6b8, 0, 0.05)],
  apple: () => [ball(0.038, 0.035, 0.038, 0xb3262a), cyl(0.003, 0.003, 0.02, 0x5a3a20, 0, 0.04, 0, 5)],
  bar: () => [box(0.036, 0.016, 0.06, 0x3f7f5f, 0, 0, -0.02), box(0.032, 0.013, 0.05, 0xb98a4e, 0, 0, 0.035)],
};

const made = new Map<Fare, THREE.Object3D>();
let mat: THREE.MeshStandardNodeMaterial | undefined;

function holder(f: Fare, inner: THREE.Object3D) {
  const g = new THREE.Group();
  g.name = `activities.fare.${f}`;
  g.add(inner);
  inner.traverse((o) => { o.castShadow = false; o.raycast = () => {}; });
  return g;
}

export function fareProp(f: Fare): THREE.Object3D {
  let o = made.get(f);
  if (!o) {
    const g = mergeGeometries(SHAPES[f]())!;
    g.userData.shared = true;
    mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
    made.set(f, (o = holder(f, new THREE.Mesh(g, mat))));
  }
  return o;
}

let mitt: THREE.Object3D | undefined;
export function viewHand(): THREE.Object3D {
  if (!mitt) {
    fareProp('coffee');
    mat ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
    const skin = 0xc99a7c;
    const g = mergeGeometries([
      ball(0.022, 0.04, 0.042, skin, 0.05, -0.03, 0.01),
      ...[0, 1, 2].map((i) => paint(new THREE.CapsuleGeometry(0.011, 0.05, 3, 8).rotateZ(Math.PI / 2), skin, 0.018, -0.055 + i * 0.022, -0.04)),
      paint(new THREE.CapsuleGeometry(0.012, 0.04, 3, 8).rotateZ(1.1), skin, 0.035, 0.0, 0.045),
      paint(new THREE.CylinderGeometry(0.04, 0.05, 0.4, 12).rotateX(-0.9).rotateY(0.5), 0x3c4a3a, 0.15, -0.17, 0.15),
    ])!;
    g.userData.shared = true;
    g.translate(-0.012, 0.01, 0); mitt = new THREE.Mesh(g, mat); mitt.raycast = () => {};
  }
  return mitt;
}

export async function loadCup(assets: Assets | undefined) {
  for (const e of assets?.entries?.values() ?? []) {
    const spec = e.extra?.held_item as string | { kind?: string } | undefined;
    if ((typeof spec === 'string' ? spec : spec?.kind) !== 'cup' || !/\.(glb|gltf)$/i.test(e.path ?? '')) continue;
    const levels = e.lods?.filter((l) => l.path).map((l) => l.level).sort((a, b) => a - b) ?? [0];
    const g = await assets!.gltf(e.id, levelWithin(e, 4000, levels[Math.min(1, levels.length - 1)] ?? 0));
    if (!g || g.scene.getObjectByName('grip')) return;
    const old = made.get('coffee');
    if (old?.parent) return;
    made.set('coffee', holder('coffee', g.scene.clone()));
    return;
  }
}
