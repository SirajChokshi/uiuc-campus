import * as THREE from 'three/webgpu';
import type { RAPIER } from '../../../core/physics.ts';
import type { Breakable, Breakables } from '../api.ts';
import type { Item, Kind } from '../props.ts';
import type { Fallen, Hull, Piece, Stage, Topple } from '../topple.ts';

export type Like = Extract<Kind, 'cafe_table' | 'picnic' | 'lawn_chair' | 'bench'>;

export interface Guest {
  id: string; like: Like; x: number; y: number; z: number; yaw: number;
  take(): Fallen;
}
export interface Joined {
  hold(c: RAPIER.Collider): void;
  readonly down: boolean;
}

type Inner = Pick<Topple, 'made' | 'of'> & { stage?: Stage };
const guests = new WeakMap<object, Guest>(), opened = new WeakSet<object>();

function open(stage: Stage) {
  if (opened.has(stage)) return;
  opened.add(stage);
  const take = stage.take?.bind(stage);
  stage.take = (p: Piece) => guests.get(p.owner)?.take() ?? take?.(p) ?? { restore() {} };
}

export function join(set: Breakables | undefined, g: Guest): Joined | null {
  const T = set as unknown as Inner | undefined;
  if (!T || typeof T.made !== 'function' || !T.stage) return null;
  open(T.stage);
  const it: Item = { id: g.id, kind: g.like, x: g.x, y: g.y, z: g.z, yaw: g.yaw, inferred: false };
  guests.set(it, g);
  let p: Breakable | undefined;
  return {
    hold(c) { T.made(it, c); p ??= T.of(c); },
    get down() { return !!p?.down; },
  };
}

export interface Cut { g: THREE.BufferGeometry; at: number[]; was: number[] }

export function cutOut(g: THREE.BufferGeometry, mine: (v: number) => boolean): Cut | null {
  const I = g.index?.array;
  if (!I) return null;
  const at: number[] = [], was: number[] = [];
  for (let t = 0; t + 2 < I.length; t += 3) {
    if (!mine(I[t]) || !mine(I[t + 1]) || !mine(I[t + 2])) continue;
    at.push(t); was.push(I[t], I[t + 1], I[t + 2]);
  }
  return at.length ? { g, at, was } : null;
}

export function show({ g, at, was }: Cut, on: boolean) {
  const I = g.index!.array;
  for (let i = 0; i < at.length; i++) for (let k = 0; k < 3; k++) I[at[i] + k] = was[i * 3 + (on ? k : 0)];
  g.index!.clearUpdateRanges();
  g.index!.needsUpdate = true;
}

function copyOf({ g, was }: Cut, inv: THREE.Matrix4) {
  const map = new Map<number, number>(), idx = new Uint32Array(was.length);
  was.forEach((v, i) => { let k = map.get(v); if (k === undefined) map.set(v, (k = map.size)); idx[i] = k; });
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const n = a.itemSize, d = new Float32Array(map.size * n);
    for (const [v, k] of map) for (let j = 0; j < n; j++) d[k * n + j] = a.getComponent(v, j);
    out.setAttribute(name, new THREE.BufferAttribute(d, n));
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.applyMatrix4(inv);
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

const BODY = 1.3;

export function lift(name: string, at: { x: number; y: number; z: number; yaw: number }, parts: { mesh: THREE.Mesh; cut: Cut }[], into: THREE.Object3D, back: () => void): Fallen {
  const view = new THREE.Group(), inv = new THREE.Matrix4().makeRotationY(at.yaw).setPosition(at.x, at.y, at.z).invert();
  const box = new THREE.Box3(), v = new THREE.Vector3();
  view.name = name;
  for (const { mesh, cut } of parts) {
    const g = copyOf(cut, inv), m = new THREE.Mesh(g, mesh.material), P = g.attributes.position;
    m.castShadow = mesh.castShadow; m.receiveShadow = true;
    view.add(m);
    for (let i = 0; i < P.count; i++) if (P.getY(i) <= BODY) box.expandByPoint(v.fromBufferAttribute(P, i));
  }
  into.add(view);
  let hull: Hull | undefined;
  if (!box.isEmpty()) {
    const lo = Math.max(0, box.min.y), s = box.getSize(v), c = box.getCenter(new THREE.Vector3());
    hull = { x: c.x, y: (lo + box.max.y) / 2, z: c.z, w: s.x * 0.85, h: Math.max(0.3, box.max.y - lo), d: s.z * 0.85 };
  }
  return { view, hull, restore: () => {
    view.removeFromParent();
    for (const m of view.children as THREE.Mesh[]) m.geometry.dispose();
    back();
  } };
}
