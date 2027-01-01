import * as THREE from 'three/webgpu';
import { authoredFires, type AuthoredFire } from './authored.ts';
import { keptPatches } from './kinds.ts';
import { pieces, type Attr } from './pieces.ts';

interface Model { id: string; min: [number, number, number]; max: [number, number, number]; kind: 'candle' | 'oven' | 'stove'; at: [number, number, number]; width: number; length: number; tall: number }

const MODELS: Model[] = [
  { id: 'furn_com_altar', min: [-0.79, 1.14, -0.23], max: [0.79, 1.49, 0.09], kind: 'candle', at: [0, 0, 0], width: 0, length: 0, tall: 0 },
  { id: 'furn_com_pizza_oven', min: [-0.82, 0.95, -0.82], max: [0.82, 1.65, 0.98], kind: 'oven', at: [0, 1.03, -0.35], width: 0.55, length: 0.2, tall: 0.25 },
  { id: 'furn_hd_chain_potbelly_stove', min: [-0.24, 0.92, -0.14], max: [0.24, 1.19, 0.28], kind: 'stove', at: [0, 0.98, 0], width: 0.28, length: 0.14, tall: 0.17 },
];
const named = new WeakMap<THREE.Mesh, string>();
const box = new THREE.Box3(), one = new THREE.Matrix4();

interface Draw { im: THREE.InstancedMesh }
interface Copies { draws(s: { m: { c: { e?: { id: string } } } }, i: number): Draw[] }

export function watchCopies(kit: object) {
  const k = kit as Copies, draws = k.draws;
  k.draws = function (s, i) {
    const list = draws.call(this, s, i), id = s.m.c.e?.id;
    if (id) for (const d of list) named.set(d.im, id);
    return list;
  };
}

export const isModelLight = (name: string) => name === 'emissive_light';

function modelOf(m: THREE.Mesh) {
  const id = named.get(m);
  if (id) return MODELS.find((q) => q.id === id) ?? null;
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  const near = (a: THREE.Vector3, c: number[]) => Math.abs(a.x - c[0]) < 0.04 && Math.abs(a.y - c[1]) < 0.04 && Math.abs(a.z - c[2]) < 0.04;
  return MODELS.find((q) => near(b.min, q.min) && near(b.max, q.max)) ?? null;
}

export const burns = (m: THREE.Mesh) => !!modelOf(m);

export function modelFires(m: THREE.Mesh, g: THREE.BufferGeometry, M: THREE.Matrix4): AuthoredFire[] {
  const q = modelOf(m);
  if (!q) return [];
  if (q.kind === 'candle') return authoredFires(g, M, null);
  const P = g.attributes.position as Attr, ix = g.index, count = ix ? ix.count : P.count, gone = new Set<number>(), v = new THREE.Vector3(), size = new THREE.Vector3();
  for (const vs of pieces(g)) {
    box.makeEmpty();
    for (const i of vs) box.expandByPoint(v.fromBufferAttribute(P, i));
    box.getSize(size);
    const flame = q.kind === 'oven' ? size.x < 0.16 && size.z < 0.16 && size.y > 0.12 && box.max.y > 1.15 : vs.length === 6;
    if (flame) for (const i of vs) gone.add(i);
  }
  const tris: number[] = [];
  for (let i = 0; i + 2 < count; i += 3) if (gone.has(ix ? ix.getX(i) : i)) tris.push(i);
  const k = M.getMaxScaleOnAxis(), width = q.width * k, length = q.length * k, tall = q.tall * k, yaw = Math.atan2(M.elements[8], M.elements[10]);
  v.set(q.at[0], q.at[1], q.at[2]).applyMatrix4(one.copy(M));
  return [{ kind: q.kind, at: { x: v.x, y: v.y, z: v.z }, yaw, tall, tris, patches: keptPatches('hearth', width, length, tall) }];
}
