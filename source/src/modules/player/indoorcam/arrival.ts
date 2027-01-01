
import * as THREE from 'three/webgpu';
import { movedHome } from '../../../core/moved-home.ts';
import type { Ctx } from '../../../core/types.ts';
import { gapTo, leafHit } from './leaves.ts';
import { wrap, type Clear, type P3 } from './rig.ts';

const CELL = 0.05;
const NEAR = 1, FORE = 1.5;
const LEAF_REACH = 3;
const CROWDED = 0.04, BROAD = 0.17, LEAFY = 0.035;
const KEPT = new Set(['home_healey']);
const OPENS = 2.6;
const SHORTEST = 1.1;
const GW = 32, GH = 18;
const SOLID = 1, FLAT = 2;

export class Drawn {
  readonly x0: number; readonly y0: number; readonly z0: number;
  readonly nx: number; readonly ny: number; readonly nz: number;
  private cells: Uint8Array;

  constructor(at: P3, reach: number, floor = at.y) {
    this.x0 = at.x - reach; this.y0 = floor + 0.5; this.z0 = at.z - reach;
    this.nx = this.nz = Math.ceil((2 * reach) / CELL); this.ny = Math.ceil(3 / CELL);
    this.cells = new Uint8Array(this.nx * this.ny * this.nz);
  }

  private mark(x: number, y: number, z: number, v: number) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return;
    const c = (j * this.nz + k) * this.nx + i;
    if (v === SOLID || !this.cells[c]) this.cells[c] = v;
  }

  private full(x: number, y: number, z: number) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz || this.cells[(j * this.nz + k) * this.nx + i] === SOLID;
  }

  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const X = (ax - this.x0) / CELL, Y = (ay - this.y0) / CELL, Z = (az - this.z0) / CELL;
    if (Math.abs(ux) + Math.abs(uy) + Math.abs(uz) < CELL * 0.5 && Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < CELL * 0.5 && this.full(X, Y, Z)) return;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n = Math.hypot(nx, ny, nz);
    if (n < 1e-10) return;
    const v = Math.abs(ny) > 0.8 * n ? FLAT : SOLID;
    const long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / CELL;
    if (long < 6) {
      const s = Math.max(1, Math.ceil(long * 1.5)), f = 1 / (CELL * s);
      for (let i = 0; i <= s; i++) for (let j = 0; i + j <= s; j++) this.mark(X + (ux * i + vx * j) * f, Y + (uy * i + vy * j) * f, Z + (uz * i + vz * j) * f, v);
      return;
    }
    const p = [X, Y, Z], e1 = [ux / CELL, uy / CELL, uz / CELL], e2 = [vx / CELL, vy / CELL, vz / CELL], N = [nx, ny, nz], size = [this.nx, this.ny, this.nz];
    const w = Math.abs(nx) > Math.abs(ny) ? (Math.abs(nx) > Math.abs(nz) ? 0 : 2) : Math.abs(ny) > Math.abs(nz) ? 1 : 2, a = (w + 1) % 3, b = (w + 2) % 3;
    const det = e1[a] * e2[b] - e2[a] * e1[b];
    const lo = (k: number) => Math.max(0, Math.floor(p[k] + Math.min(0, e1[k], e2[k]))), hi = (k: number) => Math.min(size[k] - 1, Math.floor(p[k] + Math.max(0, e1[k], e2[k])));
    const q = [0, 0, 0], slack = 0.6 / Math.sqrt(Math.abs(det));
    for (let j = lo(b), J = hi(b); j <= J; j++) for (let i = lo(a), I = hi(a); i <= I; i++) {
      const da = i + 0.5 - p[a], db = j + 0.5 - p[b];
      const s = (da * e2[b] - e2[a] * db) / det, t = (e1[a] * db - da * e1[b]) / det;
      if (s < -slack || t < -slack || s + t > 1 + slack) continue;
      q[a] = i; q[b] = j; q[w] = p[w] - (N[a] * da + N[b] * db) / N[w];
      this.mark(q[0], q[1], q[2], v);
    }
  }

  cast(o: P3, dx: number, dy: number, dz: number, max: number) {
    const x = (o.x - this.x0) / CELL, y = (o.y - this.y0) / CELL, z = (o.z - this.z0) / CELL, { nx, ny, nz } = this;
    for (let t = 0; t <= max; t += CELL * 0.7) {
      const s = t / CELL, i = Math.floor(x + dx * s), j = Math.floor(y + dy * s), k = Math.floor(z + dz * s);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return max;
      const c = this.cells[(j * nz + k) * nx + i];
      if (c === SOLID || (c === FLAT && dy < 0)) return t;
    }
    return max;
  }
}

export interface Slab { ax: number; az: number; bx: number; bz: number; lo: number; hi: number }

function slabHit(l: Slab, o: P3, dx: number, dy: number, dz: number, max: number) {
  const sx = l.bx - l.ax, sz = l.bz - l.az, den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-6) return max;
  const ox = l.ax - o.x, oz = l.az - o.z, t = (ox * sz - oz * sx) / den, u = (ox * dz - oz * dx) / den;
  if (t <= 0 || t >= max || u < 0 || u > 1) return max;
  const y = o.y + dy * t;
  return y > l.lo && y < l.hi ? t : max;
}

export interface Crowd { near: number; fore: number; leaf: number }

export function crowd(drawn: Drawn, leaves: Slab[], eye: P3, yaw: number, pitch: number, tx: number, ty: number): Crowd {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const fx = -sy * cp, fy = -sp, fz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
  let near = 0, leaf = 0, fore = 0;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const a = (((i + 0.5) / GW) * 2 - 1) * tx, b = (1 - ((j + 0.5) / GH) * 2) * ty;
    let dx = fx + rx * a + ux * b, dy = fy + uy * b, dz = fz + rz * a + uz * b;
    const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
    const hit = drawn.cast(eye, dx, dy, dz, FORE);
    let l = LEAF_REACH;
    for (const s of leaves) l = slabHit(s, eye, dx, dy, dz, l);
    if (l < LEAF_REACH && (hit >= FORE || l < hit)) leaf++;
    const t = Math.min(hit, l);
    if (t < NEAR) near++;
    if (t < FORE) fore++;
  }
  const n = GW * GH;
  return { near: near / n, fore: fore / n, leaf: leaf / n };
}

export interface Spot { a: number; len: number; k: number }
export interface Usual extends Spot {
  o: P3; yaw: number; aspect: number; full: number; bound: number; clear: Clear;
  viewAt(s: Spot | null): { yaw: number; pitch: number; fov: number };
}

const eyeOf = (o: P3, yaw: number, s: Spot): P3 => ({ x: o.x + Math.sin(yaw + s.a) * s.len, y: o.y + s.k * s.len, z: o.z + Math.cos(yaw + s.a) * s.len });
function see(drawn: Drawn, leaves: Slab[], o: P3, yaw: number, s: Spot, v: { yaw: number; pitch: number; fov: number }, aspect: number) {
  const ty = Math.tan((v.fov * Math.PI) / 360), eye = eyeOf(o, yaw, s);
  let hid = 0;
  for (const side of [-0.2, 0, 0.2]) for (const up of [0.05, -0.4, -0.85]) {
    const dx = o.x + Math.cos(yaw) * side - eye.x, dy = o.y + up - eye.y, dz = o.z - Math.sin(yaw) * side - eye.z, L = Math.hypot(dx, dy, dz), far = L - 0.3;
    if (far > 0 && (drawn.cast(eye, dx / L, dy / L, dz / L, far) < far || leaves.some((l) => slabHit(l, eye, dx / L, dy / L, dz / L, far) < far))) hid += 1 / 9;
  }
  return { ...crowd(drawn, leaves, eye, v.yaw, v.pitch, ty * aspect, ty), hid, toe: Math.abs(wrap(v.yaw - yaw)) };
}
const crowded = (c: Crowd) => c.near > CROWDED || c.fore > BROAD || c.leaf > LEAFY;
const cost = (c: Crowd & { hid: number }) => c.near * 10 + Math.max(0, c.fore - 0.08) * 6 + c.leaf * 10 + c.hid * 4;

function clearer(drawn: Drawn, leaves: Slab[], u: Usual): Spot | null {
  const d = { x: 0, y: 0, z: 0 }, o = u.o;
  const look = (s: Spot | null) => see(drawn, leaves, o, u.yaw, s ?? u, u.viewAt(s), u.aspect);
  const first = look(null);
  if (!crowded(first)) return null;
  const stops = leaves.filter((l) => gapTo({ ...l, on: true }, o.x, o.z) > 0.5).map((l) => ({ ...l, on: true }));
  const reach = (a: number, len: number, k: number) => {
    const L = Math.hypot(1, k); d.x = Math.sin(u.yaw + a) / L; d.y = k / L; d.z = Math.cos(u.yaw + a) / L;
    let r = u.clear(o, d, len * L);
    for (const l of stops) r = leafHit(l, o, d, r);
    return r / L;
  };
  let best: Spot | null = null, low = cost(first) * 0.6;
  const tries: { s: Spot; c: number }[] = [];
  const wide = Math.min(u.bound, 1.05), least = Math.min(SHORTEST, u.len);
  for (let i = -7; i <= 7; i++) {
    const a = i * 0.15;
    if (Math.abs(a) > wide + 0.01) continue;
    for (const k of u.k > 0.08 ? [u.k, 0] : [u.k]) {
      const r = reach(a, Math.max(u.len, Math.min(u.full, 2.1)), k);
      for (const len of r > 2.4 ? [r, r * 0.8, r * 0.62, r * 0.48] : [r, r * 0.8, r * 0.62]) {
        if (len < least) continue;
        const c = Math.abs(a - u.a) * 0.4 + Math.max(0, u.len - len) * 0.4 + (k !== u.k ? 0.15 : 0);
        if (c < low) tries.push({ s: { a, len, k }, c });
      }
    }
  }
  tries.sort((m, n) => m.c - n.c);
  for (const { s, c } of tries) {
    if (c >= low) break;
    const v = look(s), total = c + cost(v) + Math.max(0, v.toe - first.toe) * 1.5;
    if (total < low && v.near <= Math.max(CROWDED, first.near * 0.5) && v.hid <= Math.max(0.12, first.hid)) { low = total; best = s; }
  }
  u.viewAt(best);
  return best;
}

interface Hinged { node?: string; closedYaw?: number; openYaw?: number }
interface Extra { buildingId?: string; doors?: Hinged[]; floors?: { node?: string; level?: number }[] }

const Q = new Float64Array(9), M = new THREE.Matrix4(), I = new THREE.Matrix4(), BOX = new THREE.Box3(), ALL = new THREE.Box3(), V = new THREE.Vector3();

export function gather(drawn: Drawn, root: THREE.Object3D, skip: Set<THREE.Object3D>, open: Set<THREE.Object3D>) {
  ALL.min.set(drawn.x0, drawn.y0, drawn.z0); ALL.max.set(drawn.x0 + drawn.nx * CELL, drawn.y0 + drawn.ny * CELL, drawn.z0 + drawn.nz * CELL);
  const lo = ALL.min, hi = ALL.max;
  const lay = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    BOX.copy(g.boundingBox!).applyMatrix4(m);
    if (!BOX.intersectsBox(ALL)) return;
    const pos = g.attributes.position, idx = g.index, e = m.elements, n = (idx ?? pos).count - 2, q = Q;
    const raw = (pos as THREE.BufferAttribute).isBufferAttribute && !pos.normalized && pos.itemSize === 3 ? pos.array : null, ix = idx?.array;
    for (let k = 0; k < n; k += 3) {
      for (let v = 0; v < 3; v++) {
        const i = ix ? ix[k + v] : k + v, x = raw ? raw[i * 3] : pos.getX(i), y = raw ? raw[i * 3 + 1] : pos.getY(i), z = raw ? raw[i * 3 + 2] : pos.getZ(i);
        q[v * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; q[v * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; q[v * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      if ((q[0] < lo.x && q[3] < lo.x && q[6] < lo.x) || (q[0] > hi.x && q[3] > hi.x && q[6] > hi.x) || (q[2] < lo.z && q[5] < lo.z && q[8] < lo.z)
        || (q[2] > hi.z && q[5] > hi.z && q[8] > hi.z) || (q[1] < lo.y && q[4] < lo.y && q[7] < lo.y) || (q[1] > hi.y && q[4] > hi.y && q[7] > hi.y)) continue;
      drawn.add(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8]);
    }
  };
  const walk = (o: THREE.Object3D) => {
    if (skip.has(o) || (!o.visible && !open.has(o))) return;
    const m = o as THREE.InstancedMesh & { _standIn?: boolean; _castOnly?: boolean }, g = m.geometry, mat = m.material as THREE.MeshPhysicalMaterial | undefined;
    if (m.isMesh && m.count !== 0 && !m._standIn && !m._castOnly && g && mat && !Array.isArray(mat) && !(m as unknown as THREE.BatchedMesh).isBatchedMesh && !(g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry
      && !mat.transparent && !(mat.transmission > 0) && mat.visible !== false && mat.colorWrite !== false && g.attributes.position?.array?.length && (!g.index || g.index.array?.length)) {
      if (!g.boundingBox) g.computeBoundingBox();
      if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, I); lay(g, M.multiplyMatrices(m.matrixWorld, I)); }
      else lay(g, m.matrixWorld);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
}

function opened(node: THREE.Object3D, yaw: number): Slab | null {
  if (!node.parent) return null;
  const inv = node.matrixWorld.clone().invert();
  let x0 = Infinity, x1 = -Infinity, top = 0;
  node.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    BOX.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld));
    x0 = Math.min(x0, BOX.min.x); x1 = Math.max(x1, BOX.max.x); top = Math.max(top, BOX.max.y);
  });
  if (x1 - x0 < 0.3 || top < 1) return null;
  const at = (x: number) => V.set(Math.cos(yaw) * x, 0, -Math.sin(yaw) * x).add(node.position).applyMatrix4(node.parent!.matrixWorld).clone();
  const a = at(x0), b = at(x1);
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, lo: a.y, hi: a.y + top };
}

function around(ctx: Ctx, building: string, at: P3, level: number) {
  const skip = new Set<THREE.Object3D>(), open = new Set<THREE.Object3D>(), leaves: Slab[] = [];
  const hero = ctx.services.interiors?.heroInteriors?.find((h) => h.active && h.object);
  if (hero) return { root: hero.object!, skip, open, leaves };
  let group: THREE.Object3D | null = null, extra: Extra = {}, best = 150;
  for (const o of ctx.scene.children) {
    if (!o.name.startsWith('home:')) continue;
    const x = ctx.assets?.entries.get(o.name.slice(5))?.extra as Extra | undefined, d = x?.buildingId === building ? 0 : Math.hypot(o.position.x - at.x, o.position.z - at.z);
    if (x && d < best) { best = d; extra = x; group = o; }
  }
  const root = group?.children.find((c) => c.visible);
  if (!group || !root || (KEPT.has(group.name.slice(5)) && !movedHome(extra))) return null;
  root.updateMatrixWorld(true);
  for (const f of Array.isArray(extra.floors) ? extra.floors : []) {
    const n = f?.node && Math.abs((f.level ?? 0) - level) <= 1 ? root.getObjectByName(f.node) : undefined;
    if (n) open.add(n);
  }
  for (const d of Array.isArray(extra.doors) ? extra.doors : []) {
    const n = d?.node && typeof d.openYaw === 'number' && Math.abs(wrap(d.openYaw - (d.closedYaw ?? 0))) > 0.3 ? root.getObjectByName(d.node) : undefined;
    if (!n) continue;
    n.getWorldPosition(V);
    if (Math.abs(V.y - at.y) >= 1.5 || Math.hypot(V.x - at.x, V.z - at.z) >= OPENS) continue;
    const s = opened(n, d.openYaw ?? 0);
    if (s) { leaves.push(s); skip.add(n); }
  }
  return { root, skip, open, leaves };
}

const SETTLING = 2.5;

export class Arrival {
  private ctx: Ctx;
  private from = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 0 };
  private held: Spot | null = null;
  private seen: { drawn: Drawn; leaves: Slab[]; wide: boolean; read: (eye?: P3) => Drawn } | null = null;
  private judged: Spot = { a: 0, len: 0, k: 0 };
  private left = 0;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  choose(building: string, at: P3, level: number, u: Usual | null, pitch: number, zoom: number) {
    this.held = this.seen = null;
    const w = building && u ? around(this.ctx, building, at, level) : null;
    if (!w || !u) return null;
    w.root.updateMatrixWorld(true);
    this.from = { x: at.x, y: at.y, z: at.z, yaw: u.yaw, pitch, zoom };
    const read = (eye?: P3) => { const d = eye ? new Drawn(eye, FORE + 0.1, this.from.y) : new Drawn(this.from, Math.min(u.full, 3.6) + FORE); gather(d, w.root, w.skip, w.open); return d; };
    this.seen = { drawn: read(eyeOf(u.o, u.yaw, u)), leaves: w.leaves, wide: false, read };
    this.left = SETTLING;
    return this.judge(u, true);
  }

  judge(u: Usual, first = false) {
    const S = this.seen;
    if (!S) return null;
    this.held = null;
    if (!first || crowded(see(S.drawn, S.leaves, u.o, u.yaw, u, u.viewAt(null), u.aspect))) {
      if (!S.wide) { S.drawn = S.read(); S.wide = true; }
      this.held = clearer(S.drawn, S.leaves, u);
    }
    this.judged = this.held ?? { a: u.a, len: u.len, k: u.k };
    return this.held;
  }

  keep(dt: number, at: P3, yaw: number, pitch: number, zoom: number, free: boolean) {
    if (!this.held && !this.seen) return null;
    const f = this.from;
    if ((this.left -= dt) <= 0) this.seen = null;
    if (!free || zoom !== f.zoom || Math.hypot(at.x - f.x, at.z - f.z) > 0.15 || Math.abs(at.y - f.y) > 0.4 || Math.abs(wrap(yaw - f.yaw)) + Math.abs(pitch - f.pitch) > 0.05) this.held = this.seen = null;
    return this.held;
  }

  spoiled(s: (Spot & { o: P3 }) | null, v: { yaw: number; pitch: number; fov: number }, aspect: number) {
    const j = this.judged;
    if (!this.seen || !s || (Math.abs(s.a - j.a) < 0.05 && Math.abs(s.len - j.len) < 0.1 && Math.abs(s.k - j.k) * s.len < 0.08)) return false;
    this.judged = { a: s.a, len: s.len, k: s.k };
    if (!this.seen.wide) this.seen.drawn = this.seen.read(eyeOf(s.o, this.from.yaw, s));
    return crowded(see(this.seen.drawn, this.seen.leaves, s.o, this.from.yaw, s, v, aspect));
  }
  get settling() { return !!this.seen; }
  drop() { this.held = this.seen = null; }
}
