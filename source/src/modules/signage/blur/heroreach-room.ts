

import * as THREE from 'three/webgpu';
import type { Fixture, Spot } from '../fixtures.ts';
import { copies } from '../kit/model.ts';
import { num, sliceX, sliceY, slid, type Pane as Face } from '../kit/spec.ts';

type V3 = [number, number, number];

export const ROOM_NODE = /^emissive_room([._]?\d+)?$/i;
const DEEPEST = 30;
export const MOST_DAY = 2, MOST_REFLECT = 0.5;

const specOf = (fx: Fixture) => (fx.entry.extra?.storefront ?? {}) as { room?: { depth?: unknown; sealed?: unknown; share?: unknown; day?: unknown; reflect?: unknown } };
const depths = new WeakMap<Fixture, number>();
export function roomDepth(fx: Fixture): number {
  let d = depths.get(fx);
  if (d === undefined) {
    const v = fx.kit?.type === 'storefront' && fx.kit.glass.length ? num(specOf(fx).room?.depth) ?? 0 : 0;
    depths.set(fx, (d = v > 0 ? Math.min(v, DEEPEST) : 0));
  }
  return d;
}

export function inRoom(o: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (ROOM_NODE.test(n.name)) return true;
  return false;
}

function leadsOut(o: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n && !ROOM_NODE.test(n.name); n = n.parent) if (/^room_outdoors/i.test(n.name)) return true;
  return false;
}

export interface Room { pos: Float32Array; col: Float32Array; idx: Uint32Array; box: THREE.Box3; sides: V3[]; depth: number; sealed?: boolean; share?: string; out?: Uint8Array; day?: number; reflect?: number }

const WHITE = new THREE.Color(1, 1, 1);

export class RoomParts {
  private list: { m: THREE.Mesh; at: THREE.Matrix4 }[] = [];
  private depth: number;
  private sealed: boolean; private share: string; private look: Pick<Room, 'day' | 'reflect'> = {};
  constructor(fx: Fixture) {
    this.depth = roomDepth(fx);
    const q = this.depth ? specOf(fx).room! : {};
    this.sealed = q.sealed === true; this.share = typeof q.share === 'string' ? q.share : '';
    const day = num(q.day), reflect = num(q.reflect);
    if (day !== undefined && day >= 0) this.look.day = Math.min(day, MOST_DAY);
    if (reflect !== undefined && reflect >= 0) this.look.reflect = Math.min(reflect, MOST_REFLECT);
  }
  take(m: THREE.Mesh, at: THREE.Matrix4) {
    if (!this.depth || !inRoom(m)) return false;
    for (const k of copies(m, at)) this.list.push({ m, at: k });
    return true;
  }
  build(): Room | undefined {
    let nv = 0, ni = 0;
    const whole = (m: THREE.Mesh) => { const n = m.geometry.index?.count ?? m.geometry.attributes.position.count; return n - (n % 3); };
    for (const { m } of this.list) { nv += m.geometry.attributes.position.count; ni += whole(m); }
    if (ni < 3) return;
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni), box = new THREE.Box3(), p = new THREE.Vector3();
    let v = 0, t = 0, out: Uint8Array | undefined;
    for (const { m, at } of this.list) {
      const g = m.geometry, P = g.attributes.position, C = g.attributes.color, mat = m.material as THREE.MeshStandardMaterial;
      let k = mat.color ?? WHITE, gain = 1;
      if (mat.emissive && k.r + k.g + k.b < 0.03 && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.03) { k = mat.emissive; gain = Math.min(mat.emissiveIntensity ?? 1, 4); }
      if (leadsOut(m)) (out ??= new Uint8Array(nv)).fill(1, v, v + P.count);
      for (let i = 0; i < P.count; i++) {
        const o = (v + i) * 3;
        p.fromBufferAttribute(P, i).applyMatrix4(at).toArray(pos, o);
        col[o] = (C ? C.getX(i) : 1) * k.r * gain; col[o + 1] = (C ? C.getY(i) : 1) * k.g * gain; col[o + 2] = (C ? C.getZ(i) : 1) * k.b * gain;
      }
      const I = g.index, n = whole(m), from = t;
      for (let i = 0; i < n; i++) idx[t++] = v + (I ? I.getX(i) : i);
      if (this.sealed && at.determinant() < 0) for (let i = from; i < t; i += 3) { const b = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = b; }
      v += P.count;
    }
    for (let i = 0; i < ni; i++) box.expandByPoint(p.fromArray(pos, idx[i] * 3));
    return { pos, col, idx, box, sides: sidesOf(pos, col, out ? idx.filter((i) => !out[i]) : idx, box), depth: this.depth, ...(out && { out }), ...(this.sealed && { sealed: true }), ...(this.share && { share: this.share }), ...this.look };
  }
}

function sidesOf(P: Float32Array, C: Float32Array, I: Uint32Array, b: THREE.Box3): V3[] {
  const planes: [number, number][] = [[1, b.min.y], [1, b.max.y], [0, b.min.x], [0, b.max.x], [2, b.max.z]];
  const sum = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = I[i] * 3, c = I[i + 1] * 3, d = I[i + 2] * 3;
    const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const add = (s: number[]) => { for (let k = 0; k < 3; k++) s[k] += ((C[a + k] + C[c + k] + C[d + k]) / 3) * w; s[3] += w; };
    add(sum[5]);
    for (let j = 0; j < 5; j++) { const [ax, at] = planes[j]; if (Math.abs(P[a + ax] - at) < 0.05 && Math.abs(P[c + ax] - at) < 0.05 && Math.abs(P[d + ax] - at) < 0.05) add(sum[j]); }
  }
  return sum.slice(0, 5).map((s) => { const q = s[3] > 0 ? s : sum[5], w = q[3] || 1; return [q[0] / w, q[1] / w, q[2] / w] as V3; });
}

const held = new WeakMap<object, Room>();
export function holdRoom(level: object, r: Room | undefined) { if (r) held.set(level, r); }
export const roomOf = (level: object) => held.get(level);

export interface Pane { c: V3; nx: number; nz: number; hw: number; hh: number;   from: number; count: number;   tri: number[] }
export interface Glazed { g: THREE.BufferGeometry; panes: Pane[] }

const NEAR = 0.02;
const along = (q: Pane, x: number, z: number) => (x - q.c[0]) * q.nz - (z - q.c[2]) * q.nx;
export const ahead = (q: Pane, x: number, z: number) => (x - q.c[0]) * q.nx + (z - q.c[2]) * q.nz;

export function expected(s: Spot): Pane[] {
  const k = s.fx.kit!, [sx, sy] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const Y = (y: number) => s.y + slid(k, sy, sliceY(k, y, sy), s.slide);
  return (k.glass as (Face & { yaw?: number })[]).map((g) => {
    const [gx, gy, gz] = g.center, [w, h] = g.size, y0 = Y(gy - h / 2), y1 = Y(gy + h / 2);
    const x0 = sliceX(k, gx - w / 2, sx), x1 = sliceX(k, gx + w / 2, sx), x = g.yaw ? sliceX(k, gx, sx) : (x0 + x1) / 2, a = s.yaw + (g.yaw ?? 0);
    return { c: [s.x + x * co + gz * si, (y0 + y1) / 2, s.z - x * si + gz * co], nx: -Math.sin(a), nz: -Math.cos(a), hw: g.yaw ? w / 2 : (x1 - x0) / 2, hh: (y1 - y0) / 2, from: 0, count: 0, tri: [] };
  });
}

export function findPanes(s: Spot, g: THREE.BufferGeometry): Pane[] {
  const P = g.attributes.position, N = g.attributes.normal, I = g.index;
  if (!P || !N || !I) return [];
  const ix = (g.userData.saved as ArrayLike<number> | undefined) ?? I.array, out: Pane[] = [], near: number[] = [];
  const reach = s.fx.kit!.w * s.scale[0] + 4;
  for (let i = 0; i + 2 < ix.length; i += 3) { const a = ix[i]; if (Math.abs(P.getX(a) - s.x) < reach && Math.abs(P.getZ(a) - s.z) < reach) near.push(i); }
  const A = [0, 0, 0], H = [0, 0, 0];
  for (const q of expected(s)) {
    let from = -1, end = -1, area = 0, a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of near) {
      if (from >= 0 && i !== end) break;
      const v = ix[i];
      let j = N.getX(v) * q.nx + N.getZ(v) * q.nz < 0.99 ? 9 : 0;
      for (; j < 3; j++) {
        const w = ix[i + j], x = P.getX(w), z = P.getZ(w);
        A[j] = along(q, x, z); H[j] = P.getY(w) - q.c[1];
        if (Math.abs(ahead(q, x, z)) > NEAR || Math.abs(A[j]) > q.hw + NEAR || Math.abs(H[j]) > q.hh + NEAR) { j = 9; break; }
      }
      if (j > 3) { if (from >= 0) break; continue; }
      if (from < 0) from = i;
      end = i + 3;
      area += Math.abs((A[1] - A[0]) * (H[2] - H[0]) - (A[2] - A[0]) * (H[1] - H[0])) / 2;
      a0 = Math.min(a0, ...A); a1 = Math.max(a1, ...A); y0 = Math.min(y0, ...H); y1 = Math.max(y1, ...H);
    }
    const full = (a1 - a0) * (y1 - y0);
    if (from < 0 || !(full > 1e-4) || Math.abs(area - full) > full * 0.02) continue;
    const m = (a0 + a1) / 2, tri: number[] = [];
    for (let i = from; i < end; i++) tri.push(P.getX(ix[i]), P.getY(ix[i]), P.getZ(ix[i]));
    out.push({ ...q, c: [q.c[0] + q.nz * m, q.c[1] + (y0 + y1) / 2, q.c[2] - q.nx * m], hw: (a1 - a0) / 2, hh: (y1 - y0) / 2, from, count: end - from, tri });
  }
  return out;
}

const glazed = new WeakMap<Spot, Glazed>();
export function glazeRooms(spots: readonly Spot[], meshes: readonly THREE.Mesh[]) {
  let g: THREE.BufferGeometry | undefined;
  for (const s of spots) {
    if (s.far || !roomDepth(s.fx)) continue;
    g ??= meshes.find((m) => m.name === 'signage-windows')?.geometry;
    if (!g) return;
    const panes = findPanes(s, g);
    if (panes.length) glazed.set(s, { g, panes });
  }
}
export const glazingOf = (s: Spot) => glazed.get(s);

export function local(s: Spot, p: V3): V3 {
  const co = Math.cos(s.yaw), si = Math.sin(s.yaw), dx = p[0] - s.x, dz = p[2] - s.z;
  return [dx * co - dz * si, p[1] - s.y, dx * si + dz * co];
}

function extent(s: Spot, r: Room) {
  const k = s.fx.kit!, [sx, sy, sz] = s.scale, b = r.box;
  return { x0: sliceX(k, b.min.x, sx), x1: sliceX(k, b.max.x, sx), y0: sliceY(k, b.min.y, sy), y1: sliceY(k, b.max.y, sy), z0: b.min.z * sz, z1: b.max.z * sz };
}

const ASIDE = 0.5;

export function backed(s: Spot, r: Room, panes: Pane[]) {
  const { x0, x1, y0, y1, z0, z1 } = extent(s, r), pad = 0.1, co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const fits = (at: number, d: number, lo: number, hi: number, ahead: boolean) => {
    const out = pad + ASIDE * Math.abs(d);
    if (d > 0) return at < hi - 0.2 * d && (ahead || at > lo - out);
    if (d < 0) return at > lo - 0.2 * d && at < hi + out;
    return at > lo - pad && at < hi + pad;
  };
  return panes.filter((q) => {
    const [x, y, z] = local(s, q.c);
    let ix = -(q.nx * co - q.nz * si), iz = -(q.nx * si + q.nz * co);
    if (Math.abs(ix) < 0.01) ix = 0;
    if (Math.abs(iz) < 0.01) iz = 0;
    return y > y0 - pad && y < y1 + pad && fits(x, ix, x0, x1, false) && fits(z, iz, z0, z1, true);
  });
}

export function lining(s: Spot, r: Room, panes: readonly Pane[]): V3[][] {
  let { x0, x1, y0, y1, z0, z1 } = extent(s, r);
  const take = (p: V3) => {
    const [x, y, z] = local(s, p);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  };
  for (const q of panes) for (let i = 0; i < q.tri.length; i += 3) take([q.tri[i], q.tri[i + 1], q.tri[i + 2]]);
  const e = 0.03;
  x0 -= e; x1 += e; y0 -= e; y1 += e; z0 -= e; z1 += e;
  return [
    [[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]],
    [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]],
  ];
}

export function hidePanes(g: THREE.BufferGeometry, panes: readonly Pane[], hide: boolean) {
  const I = g.index;
  if (!I?.array) return;
  const arr = I.array as Uint16Array | Uint32Array, orig = (g.userData.saved ??= arr.slice()) as typeof arr;
  for (const q of panes) for (let i = q.from; i < q.from + q.count; i++) arr[i] = hide ? orig[q.from] : orig[i];
  I.needsUpdate = true;
}
