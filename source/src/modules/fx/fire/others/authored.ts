import * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { FirePatch } from '../api.ts';
import { heightFor, keptPatches, type OtherKind } from './kinds.ts';
import { pieces, type Attr } from './pieces.ts';

export function isChandelier(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (/chand/i.test(p.name) || p.name === 'authored:int_main_library') return true;
  return false;
}

export interface AuthoredFire {
  kind: OtherKind;
  at: V3;
  yaw: number;
  patches: FirePatch[];
  tall: number;
  tris: number[];
  anchor?: number;
  anchored?: V3;
}

interface Piece { tris: number[]; pts: THREE.Vector3[]; box: THREE.Box3; flat: boolean }

const JOIN = 0.12, CANDLES = 0.8;
const MOST_CANDLES = 24;

function read(g: THREE.BufferGeometry, M: THREE.Matrix4, U: Attr | null): Piece[] {
  const P = g.attributes.position as Attr, ix = g.index, count = ix ? ix.count : P.count;
  const of = new Int32Array(P.count).fill(-1);
  const list = pieces(g, U ?? undefined).map((vs, k) => {
    const box = new THREE.Box3(), pts: THREE.Vector3[] = [];
    for (const v of new Set(vs)) { of[v] = k; const p = new THREE.Vector3().fromBufferAttribute(P, v).applyMatrix4(M); box.expandByPoint(p); pts.push(p); }
    return { tris: [] as number[], pts, box, flat: false };
  });
  for (let i = 0; i + 2 < count; i += 3) {
    const k = of[ix ? ix.getX(i) : i];
    if (k >= 0) list[k].tris.push(i);
  }
  const s = new THREE.Vector3();
  for (const p of list) { p.box.getSize(s); p.flat = s.y < Math.max(s.x, s.z) * 0.08; }
  return list;
}

function join(list: Piece[], gap: number, rise: number, most: number) {
  const up = list.map((_, i) => i), n = list.map(() => 1);
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const reach = new THREE.Box3();
  for (let i = 0; i < list.length; i++) {
    reach.copy(list[i].box).expandByVector(new THREE.Vector3(gap, rise, gap));
    for (let j = i + 1; j < list.length; j++) {
      if (!reach.intersectsBox(list[j].box)) continue;
      const a = root(i), b = root(j);
      if (a === b || n[a] + n[b] > most) continue;
      up[b] = a; n[a] += n[b];
    }
  }
  const out = new Map<number, Piece[]>();
  list.forEach((p, i) => { const r = root(i), l = out.get(r); if (l) l.push(p); else out.set(r, [p]); });
  return [...out.values()];
}

const size = new THREE.Vector3(), mid = new THREE.Vector3();
const isCandle = (p: Piece) => { p.box.getSize(size); return size.y <= 0.15 && Math.max(size.x, size.z) < 0.1; };
const isBulb = (p: Piece) => { p.box.getSize(size); return size.y > 0.15 && Math.max(size.x, size.z) < size.y * 0.6; };

function candles(list: Piece[]): AuthoredFire {
  const box = new THREE.Box3();
  for (const p of list) box.union(p.box);
  box.getCenter(mid);
  const at = { x: mid.x, y: box.min.y, z: mid.z }, c = new THREE.Vector3();
  const patches = list.map((p): FirePatch => {
    p.box.getCenter(c); p.box.getSize(size);
    const w = Math.max(0.02, Math.max(size.x, size.z) * 0.5);
    return { at: { x: c.x - at.x, y: p.box.min.y - at.y, z: c.z - at.z }, width: w, length: w, shape: 'point', height: heightFor('candle', 'point', w, w, Math.max(size.y * 1.6, w * 3)) };
  });
  return { kind: 'candle', at, yaw: 0, patches, tall: box.max.y - box.min.y, tris: list.flatMap((p) => p.tris) };
}

function hearth(list: Piece[], bed: Piece[]): AuthoredFire {
  let x = 0, z = 0, n = 0;
  for (const p of list) for (const q of p.pts) { x += q.x; z += q.z; n++; }
  x /= n; z /= n;
  let xx = 0, zz = 0, xz = 0;
  for (const p of list) for (const q of p.pts) { xx += (q.x - x) ** 2; zz += (q.z - z) ** 2; xz += (q.x - x) * (q.z - z); }
  const a = 0.5 * Math.atan2(2 * xz, xx - zz), c = Math.cos(a), s = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of [...list, ...bed]) for (const q of p.pts) {
    const u = (q.x - x) * c + (q.z - z) * s, v = (q.z - z) * c - (q.x - x) * s;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
  }
  const w = Math.max(0.1, u1 - u0), l = Math.max(0.08, v1 - v0), tall = y1 - y0, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  const patches = keptPatches('hearth', w, l, tall * 1.05);
  return { kind: 'fireplace', at: { x: x + u * c - v * s, y: y0, z: z + u * s + v * c }, yaw: -a, patches, tall, tris: list.flatMap((p) => p.tris) };
}

export function authoredFires(g: THREE.BufferGeometry, M: THREE.Matrix4, painted: Attr | null): AuthoredFire[] {
  const all = read(g, M, painted), flames = all.filter((p) => !p.flat), beds = all.filter((p) => p.flat);
  const fires: AuthoredFire[] = [], lone: Piece[] = [];
  const close = join(painted ? [...flames, ...beds] : flames, painted ? JOIN : 0.05, 0.1, 200);
  for (const all of close) {
    const group = all.filter((p) => !p.flat);
    if (!group.length) continue;
    if (group.every(isCandle)) { lone.push(...group); continue; }
    if (!painted && group.every(isBulb)) continue;
    const box = new THREE.Box3();
    for (const p of group) box.union(p.box);
    box.expandByScalar(JOIN);
    fires.push(hearth(group, beds.filter((b) => box.intersectsBox(b.box))));
  }
  for (const group of join(lone, CANDLES, 0.6, MOST_CANDLES)) fires.push(candles(group));
  return fires;
}
