import * as THREE from 'three/webgpu';
import type { Enclosure } from './enclosure.ts';
import { Enclosed } from './enclosure-view.ts';
import { partsOf, type Part } from './ranges.ts';


const W = 256, H = 128, TW = W / 8, TH = H / 8;
const REACH = 300;
const NEAR = 0.3;
const TIERS = [24, 6, 1.5], TIER_REACH = [REACH, 170, 70];
const CELL = 40;
const BUDGET = 120_000;

interface Cell { b: Float64Array; t: Float32Array; at: Uint32Array; off: Uint8Array; end: number[]; two: boolean; d: number }
interface Source { o: THREE.Mesh; g?: THREE.BufferGeometry; version: number; cells: Cell[] | null; shell?: () => THREE.BufferAttribute; reach: Float64Array; placed: number; parts?: readonly Part[]; byPart?: Map<Part, Cell[]> }

const pending = new Set<Source>();
let sources: Source[] = [];
let dropped = 0, added = 0;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function solid(m: THREE.Material | THREE.Material[]) {
  const a = m as THREE.MeshPhysicalNodeMaterial;
  return !Array.isArray(m) && !a.transparent && !a.alphaTest && !a.alphaHash && a.depthWrite && a.colorWrite && a.visible && a.side !== THREE.BackSide
    && !a.maskNode && !a.opacityNode && !a.positionNode && !a.transmission && !a.transmissionNode && !a.backdropNode && !a.alphaMap && !a.displacementMap;
}

function shown(o: THREE.Object3D) {
  let n = o;
  while (n.parent) { if (!n.visible) return false; n = n.parent; }
  return (n as THREE.Scene).isScene === true;
}

const indexOf = (s: Source, g: THREE.BufferGeometry) => s.shell?.() ?? g.index;

let T = new Float32Array(9 * 1024), I = new Uint32Array(1024), K = new Uint8Array(1024), G = new Int32Array(1024), link = new Int32Array(1024);
const ids = new Map<number, number>(), heads: number[] = [], sizes: number[] = [];

function extract(s: Source, from = 0, to = Infinity): Cell[] {
  const o = s.o, g = o.geometry, p = g.attributes.position as Attr;
  if (!p || p.normalized) return [];
  const A = 'data' in p ? p.data.array : p.array, S = 'data' in p ? p.data.stride : p.itemSize, O = 'data' in p ? p.offset : 0;
  const ia = indexOf(s, g), idx = ia?.array ?? [];
  const n = Math.min(to, ia ? idx.length : p.count), indexed = !!ia, e = o.matrixWorld.elements, least = 4 * TIERS[2] ** 2;
  const two = (o.material as THREE.Material).side === THREE.DoubleSide;
  let m = 0, groups = 0;
  ids.clear();
  const e0 = e[0], e1 = e[1], e2 = e[2], e4 = e[4], e5 = e[5], e6 = e[6], e8 = e[8], e9 = e[9], e10 = e[10], e12 = e[12], e13 = e[13], e14 = e[14];
  for (let i = from; i + 2 < n; i += 3) {
    const a = (indexed ? idx[i] : i) * S + O, b = (indexed ? idx[i + 1] : i + 1) * S + O, c = (indexed ? idx[i + 2] : i + 2) * S + O;
    const ax = A[a], ay = A[a + 1], az = A[a + 2];
    const ux = A[b] - ax, uy = A[b + 1] - ay, uz = A[b + 2] - az, vx = A[c] - ax, vy = A[c + 1] - ay, vz = A[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
    if (!(q >= least)) continue;
    if (m === I.length) {
      const t2 = new Float32Array(T.length * 2), i2 = new Uint32Array(m * 2), k2 = new Uint8Array(m * 2), g2 = new Int32Array(m * 2), l2 = new Int32Array(m * 2);
      t2.set(T); i2.set(I); k2.set(K); g2.set(G); l2.set(link); T = t2; I = i2; K = k2; G = g2; link = l2;
    }
    const f = m * 9;
    for (let k = 0; k < 9; k += 3) {
      const j = k === 0 ? a : k === 3 ? b : c, x = A[j], y = A[j + 1], z = A[j + 2];
      T[f + k] = e0 * x + e4 * y + e8 * z + e12;
      T[f + k + 1] = e1 * x + e5 * y + e9 * z + e13;
      T[f + k + 2] = e2 * x + e6 * y + e10 * z + e14;
    }
    I[m] = i; K[m] = q >= 4 * TIERS[0] ** 2 ? 0 : q >= 4 * TIERS[1] ** 2 ? 1 : 2;
    const key = Math.floor((T[f] + T[f + 3] + T[f + 6]) / (3 * CELL)) * 65536 + Math.floor((T[f + 2] + T[f + 5] + T[f + 8]) / (3 * CELL));
    let g = ids.get(key);
    if (g === undefined) { ids.set(key, (g = groups++)); heads[g] = -1; sizes[g] = 0; }
    link[m] = heads[g]; heads[g] = m; sizes[g]++; m++;
  }
  const cells: Cell[] = [];
  const allT = new Float32Array(m * 9), allAt = new Uint32Array(m), allOff = new Uint8Array(m), allB = new Float64Array(groups * 6);
  let base = 0;
  for (let g = 0; g < groups; g++) {
    const count = sizes[g];
    for (let w = count - 1, i = heads[g]; i >= 0; i = link[i]) G[w--] = i;
    const t = allT.subarray(base * 9, (base + count) * 9), at = allAt.subarray(base, base + count), off = allOff.subarray(base, base + count), end = [0, 0, 0], b = allB.subarray(g * 6, g * 6 + 6);
    base += count;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, w = 0;
    for (let tier = 0; tier < 3; tier++) {
      for (let j = 0; j < count; j++) {
        const i = G[j];
        if (K[i] !== tier) continue;
        at[w] = I[i];
        for (let k = 0; k < 9; k += 3) {
          const x = T[i * 9 + k], y = T[i * 9 + k + 1], z = T[i * 9 + k + 2], o = w * 9 + k;
          t[o] = x; t[o + 1] = y; t[o + 2] = z;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
        w++;
      }
      end[tier] = w * 9;
    }
    b[0] = x0; b[1] = y0; b[2] = z0; b[3] = x1; b[4] = y1; b[5] = z1;
    cells.push({ b, t, at, off, end, two, d: 0 });
  }
  return cells;
}

function gather(s: Source, parts: readonly Part[]) {
  const was = s.byPart!, now = (s.byPart = new Map<Part, Cell[]>()), out: Cell[] = [];
  s.parts = parts;
  for (const q of parts) {
    const cells = was.get(q) ?? extract(s, q.start, q.end);
    now.set(q, cells);
    for (const c of cells) out.push(c);
  }
  return out;
}

function retire(s: Source) {
  const idx = indexOf(s, s.g!)!.array;
  let changed = false;
  for (const c of s.cells!) for (let i = 0; i < c.at.length; i++) {
    const a = c.at[i], off = idx[a] === idx[a + 1] && idx[a] === idx[a + 2] ? 1 : 0;
    if (off !== c.off[i]) { c.off[i] = off; changed = true; }
  }
  return changed;
}

const box = new THREE.Box3(), vp = new THREE.Matrix4();
function afar(s: Source, g: THREE.BufferGeometry, E: THREE.Vector3) {
  const e = s.o.matrixWorld.elements, B = g.boundingBox!, r = s.reach;
  const key = e[0] + e[1] * 3 + e[2] * 5 + e[5] * 7 + e[10] * 11 + e[12] * 13 + e[13] * 17 + e[14] * 19 + B.min.x * 23 + B.max.y * 29 + B.max.z * 31 + B.max.x * 37 + B.min.y * 41 + B.min.z * 43;
  if (key !== s.placed) {
    box.copy(B).applyMatrix4(s.o.matrixWorld);
    r[0] = box.min.x; r[1] = box.min.y; r[2] = box.min.z; r[3] = box.max.x; r[4] = box.max.y; r[5] = box.max.z;
    s.placed = key;
  }
  const x = E.x < r[0] ? r[0] : E.x > r[3] ? r[3] : E.x, y = E.y < r[1] ? r[1] : E.y > r[4] ? r[4] : E.y, z = E.z < r[2] ? r[2] : E.z > r[5] ? r[5] : E.z;
  const dx = x - E.x, dy = y - E.y, dz = z - E.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) > REACH;
}

export interface Beside {
  readonly revision: number;
  aim(cam: THREE.Camera, eye: THREE.Vector3, frustum: THREE.Frustum): boolean;
  hides(A: Float64Array | Float32Array, o: number): boolean;
  judge(o: THREE.Object3D): number;
}

export class Occlusion {
  enabled = true;
  active = false;
  revision = 0;
  readonly enclosed = new Enclosed();
  private room: Enclosure | null = null;
  beside: Beside | null = null;
  extra: Beside | null = null;
  private extraRev = -1;
  private outdoors = false;
  private extraAt = new THREE.Matrix4();
  readonly frustum = new THREE.Frustum();
  readonly eye = new THREE.Vector3();
  stats = { tris: 0, culled: 0, copies: 0 };

  private order: Cell[] = [];
  private stale = true;
  private dropped = 0;
  allowed: () => boolean = () => true;
  private inv = new Float32Array(W * H);
  private tmp = new Float64Array(80);
  private far = new Float32Array(W * H);
  private tiles = new Float32Array(TW * TH);
  private now = 1;
  private filled = new Int32Array(TW * TH);
  private top = H; private bot = -1;
  private planes = new Float64Array(24);
  witness = -1;
  private pin: (() => boolean) | null = null;
  private pinned = 0;
  private marked = 0;
  private m = new Float64Array(16);
  private last = new THREE.Matrix4();
  private q = new Float64Array(9);
  private P = new Float64Array(12);

  hold(during: (() => boolean) | null) { this.pin = during; this.pinned = added; this.marked = dropped; }

  look(cam: THREE.Camera) {
    if (this.pin !== null && this.enabled && !this.stale && this.pinned === added && this.marked === dropped && this.pin() && vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).equals(this.last) && this.allowed()) return;
    this.update(cam);
  }

  off() { this.stale = true; this.pin = null; this.room = null; this.extra = null; if (this.active) { this.active = false; this.revision++; } }

  update(cam: THREE.Camera) {
    if (this.beside === null && this.extra === null) { this.walls(cam); return; }
    const was = this.extra, rev = this.revision;
    if (was) this.active = this.outdoors;
    this.extra = null;
    this.walls(cam);
    this.outdoors = this.active;
    const B = this.beside;
    if (B && this.enabled && !this.enclosed.occupied && this.allowed()) {
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.eye.setFromMatrixPosition(cam.matrixWorld);
      if (!this.outdoors) { this.aim(cam); this.last.copy(vp); }
      if (B.aim(cam, this.eye, this.frustum)) {
        this.extra = B; this.active = true;
        if (this.revision === rev && (was !== B || B.revision !== this.extraRev || !vp.equals(this.extraAt))) this.revision++;
        this.extraRev = B.revision; this.extraAt.copy(vp);
        return;
      }
    }
    if (was && this.revision === rev) this.revision++;
  }

  private walls(cam: THREE.Camera) {
    if (this.enclosed.occupied) { this.inside(cam); return; }
    if (this.room) this.off();
    if (!this.enabled || !pending.size || !this.allowed()) { this.off(); return; }
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const e = cam.matrixWorld.elements, budget = Math.abs(e[12] - this.eye.x) + Math.abs(e[14] - this.eye.z) > 30 ? Infinity : BUDGET;
    const E = this.eye.setFromMatrixPosition(cam.matrixWorld);
    if (this.stale || !vp.equals(this.last)) this.aim(cam);
    let spent = 0;
    if (dropped !== this.dropped) { this.dropped = dropped; this.stale = true; }
    const S = sources;
    for (let i = 0; i < S.length; i++) {
      const s = S[i], g = s.o.geometry;
      if (!shown(s.o)) { if (s.cells) { s.cells = null; this.stale = true; } continue; }
      if (s.g !== g) { if (s.cells) this.stale = true; s.cells = null; s.g = g; s.placed = NaN; }
      const parts = partsOf.get(g);
      if (s.cells) {
        const v = indexOf(s, g)?.version ?? 0;
        if (parts && parts !== s.parts) { s.cells = gather(s, parts); s.version = -1; this.stale = true; }
        if (s.version !== v) { s.version = v; if (retire(s)) this.stale = true; }
        continue;
      }
      if (spent > budget) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      if (afar(s, g, E)) continue;
      const v = indexOf(s, g)?.version ?? 0;
      s.o.updateWorldMatrix(true, false);
      s.version = v;
      if (parts) { s.byPart = new Map(); s.cells = gather(s, parts); } else s.cells = extract(s);
      spent += g.index?.count ?? g.attributes.position?.count ?? 0;
      this.stale = true;
    }
    if (!this.stale && vp.equals(this.last)) return;
    this.stale = false; this.last.copy(vp); this.revision++;
    for (let i = 0; i < 16; i++) this.m[i] = vp.elements[i];
    this.witness = -1;
    const list = this.order, ex = E.x, ey = E.y, ez = E.z;
    list.length = 0;
    for (let i = 0; i < S.length; i++) {
      const cells = S[i].cells;
      if (!cells || (S[i].o as { _thin?: boolean })._thin) continue;
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k], b = c.b;
        let dx = b[0] - ex > ex - b[3] ? b[0] - ex : ex - b[3];
        if (dx > REACH) continue;
        let dz = b[2] - ez > ez - b[5] ? b[2] - ez : ez - b[5];
        if (dz > REACH) continue;
        let dy = b[1] - ey > ey - b[4] ? b[1] - ey : ey - b[4];
        if (dx < 0) dx = 0; if (dy < 0) dy = 0; if (dz < 0) dz = 0;
        c.d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (c.d > REACH) continue;
        if (!this.outside(b[0], b[1], b[2], b[3], b[4], b[5])) list.push(c);
      }
    }
    this.active = list.length > 0;
    let tris = 0;
    if (this.active) {
      list.sort((a, b) => a.d - b.d);
      if (this.bot >= this.top) this.inv.fill(0, this.top * W, this.bot * W + W);
      this.top = H; this.bot = -1;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], k = c.d < TIER_REACH[2] ? 2 : c.d < TIER_REACH[1] ? 1 : 0, to = c.end[k];
        if (!to || (i > 2 && this.behind(c.b))) continue;
        tris += to / 9;
        this.draw(c, to);
      }
      this.resolve();
    }
    this.stats.tris = tris;
    list.length = 0;
  }

  private aim(cam: THREE.Camera) {
    const F = this.frustum.setFromProjectionMatrix(vp, cam.coordinateSystem, cam.reversedDepth), P = this.planes;
    for (let i = 0; i < 6; i++) { const p = F.planes[i]; P[i * 4] = p.normal.x; P[i * 4 + 1] = p.normal.y; P[i * 4 + 2] = p.normal.z; P[i * 4 + 3] = p.constant; }
  }

  private inside(cam: THREE.Camera) {
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const E = this.eye.setFromMatrixPosition(cam.matrixWorld);
    this.aim(cam);
    const was = this.room, same = was !== null && vp.equals(this.last) && this.enclosed.steady(was);
    if (same && this.enabled) return;
    const room = this.enabled ? this.enclosed.at(E, this.frustum) : null;
    if (!room) { this.off(); this.stats.tris = 0; return; }
    this.room = room; this.active = true; this.stale = true; this.last.copy(vp); this.revision++;
    this.stats.tris = room.shell.tris;
  }

  private behind(b: Float64Array) {
    if (!this.project(b, 0)) return false;
    const r = this.rect, lim = 1 / r[4], inv = this.inv;
    for (let y = r[2]; y <= r[3]; y += 2) for (let x = r[0]; x <= r[1]; x += 2) if (inv[y * W + x] <= lim) return false;
    return true;
  }

  private draw({ t, off, two }: Cell, to: number) {
    const m = this.m, E = this.eye, q = this.q, ex = E.x, ey = E.y, ez = E.z;
    const m0 = m[0], m1 = m[1], m3 = m[3], m4 = m[4], m5 = m[5], m7 = m[7], m8 = m[8], m9 = m[9], m11 = m[11], m12 = m[12], m13 = m[13], m15 = m[15];
    for (let i = 0, k = 0; i < to; i += 9, k++) {
      if (off[k]) continue;
      const ax = t[i], ay = t[i + 1], az = t[i + 2], bx = t[i + 3], by = t[i + 4], bz = t[i + 5], cx = t[i + 6], cy = t[i + 7], cz = t[i + 8];
      if (!two) {
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        if ((uy * vz - uz * vy) * (ex - ax) + (uz * vx - ux * vz) * (ey - ay) + (ux * vy - uy * vx) * (ez - az) <= 0) continue;
      }
      const w0 = m3 * ax + m7 * ay + m11 * az + m15, w1 = m3 * bx + m7 * by + m11 * bz + m15, w2 = m3 * cx + m7 * cy + m11 * cz + m15;
      if (w0 < NEAR && w1 < NEAR && w2 < NEAR) continue;
      const x0 = m0 * ax + m4 * ay + m8 * az + m12, x1 = m0 * bx + m4 * by + m8 * bz + m12, x2 = m0 * cx + m4 * cy + m8 * cz + m12;
      if ((x0 < -w0 && x1 < -w1 && x2 < -w2) || (x0 > w0 && x1 > w1 && x2 > w2)) continue;
      const y0 = m1 * ax + m5 * ay + m9 * az + m13, y1 = m1 * bx + m5 * by + m9 * bz + m13, y2 = m1 * cx + m5 * cy + m9 * cz + m13;
      if ((y0 < -w0 && y1 < -w1 && y2 < -w2) || (y0 > w0 && y1 > w1 && y2 > w2)) continue;
      q[0] = x0; q[1] = y0; q[2] = w0; q[3] = x1; q[4] = y1; q[5] = w1; q[6] = x2; q[7] = y2; q[8] = w2;
      if (w0 >= NEAR && w1 >= NEAR && w2 >= NEAR) { this.raster(q, 3, 6); continue; }
      const P = this.P;
      let n = 0;
      for (let k = 0; k < 3; k++) {
        const a = k * 3, b = ((k + 1) % 3) * 3, ia = q[a + 2] >= NEAR, ib = q[b + 2] >= NEAR;
        if (ia) { P[n++] = q[a]; P[n++] = q[a + 1]; P[n++] = q[a + 2]; }
        if (ia !== ib) { const s = (NEAR - q[a + 2]) / (q[b + 2] - q[a + 2]); P[n++] = q[a] + (q[b] - q[a]) * s; P[n++] = q[a + 1] + (q[b + 1] - q[a + 1]) * s; P[n++] = NEAR; }
      }
      this.raster(P, 3, 6);
      if (n === 12) this.raster(P, 6, 9);
    }
  }

  private raster(q: Float64Array, i: number, j: number) {
    const ax = q[0], ay = q[1], aw = q[2], bx = q[i], by = q[i + 1], bw = q[i + 2], cx = q[j], cy = q[j + 1], cw = q[j + 2];
    let A = 1 / aw, B = 1 / bw, C = 1 / cw;
    let x0 = (ax * A + 1) * (W / 2), y0 = (ay * A + 1) * (H / 2), x1 = (bx * B + 1) * (W / 2), y1 = (by * B + 1) * (H / 2), x2 = (cx * C + 1) * (W / 2), y2 = (cy * C + 1) * (H / 2), s: number;
    const lo = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), hi = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    if (lo > hi) return;
    if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
    if (y2 < y1) { s = x1; x1 = x2; x2 = s; s = y1; y1 = y2; y2 = s; s = B; B = C; C = s; }
    if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
    const top = Math.max(0, Math.ceil(y0 - 0.5)), bot = Math.min(H - 1, Math.floor(y2 - 0.5));
    if (top > bot) return;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1) return;
    const r = 1 / area, gx = ((B - A) * (y2 - y0) - (C - A) * (y1 - y0)) * r, gy = ((C - A) * (x1 - x0) - (B - A) * (x2 - x0)) * r;
    const bias = (Math.abs(gx) + Math.abs(gy)) * 0.6, floor = Math.min(A, B, C);
    const k02 = (x2 - x0) / (y2 - y0), k01 = y1 > y0 ? (x1 - x0) / (y1 - y0) : 0, k12 = y2 > y1 ? (x2 - x1) / (y2 - y1) : 0, inv = this.inv;
    if (top < this.top) this.top = top;
    if (bot > this.bot) this.bot = bot;
    for (let y = top; y <= bot; y++) {
      const py = y + 0.5, xa = x0 + (py - y0) * k02, xb = py < y1 ? x0 + (py - y0) * k01 : x1 + (py - y1) * k12;
      const l = Math.max(lo, Math.ceil((xa < xb ? xa : xb) - 0.5)), h = Math.min(hi, Math.floor((xa < xb ? xb : xa) - 0.5));
      let d = A + gx * (l + 0.5 - x0) + gy * (py - y0) - bias;
      for (let o = y * W + l, end = y * W + h; o <= end; o++, d += gx) { const v = d > floor ? d : floor; if (v > inv[o]) inv[o] = v; }
    }
  }

  private resolve() { this.now++; }

  private fill(k: number) {
    this.filled[k] = this.now;
    const y0 = (k >> 5) * 8, x0 = (k & 31) * 8, o = y0 * W + x0, a = this.inv, t = this.tmp, f = this.far;
    if (y0 + 7 < this.top || y0 > this.bot) {
      for (let r = o; r < o + 8 * W; r += W) f.fill(Infinity, r, r + 8);
      this.tiles[k] = Infinity; return;
    }
    for (let j = 0; j < 10; j++) {
      const y = y0 + j - 1, r = (y < 0 ? 0 : y >= H ? H - 1 : y) * W + x0, q = j * 8;
      let l = a[x0 ? r - 1 : r], v = a[r];
      for (let i = 0; i < 7; i++) { const n = a[r + i + 1], s = v < l ? v : l; t[q + i] = s < n ? s : n; l = v; v = n; }
      const n = a[x0 < W - 8 ? r + 8 : r + 7], s = v < l ? v : l; t[q + 7] = s < n ? s : n;
    }
    let worst = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const q = 8 + j * 8 + i, v = t[q], p = t[q - 8], n = t[q + 8];
      let s = v < p ? v : p; if (n < s) s = n;
      const z = s > 0 ? 1 / s : Infinity;
      f[o + j * W + i] = z;
      if (z > worst) worst = z;
    }
    this.tiles[k] = worst;
  }

  private rect = new Float64Array(5);
  private asked = new Float64Array(6);
  private project(A: Float64Array | Float32Array, o: number) {
    const m = this.m, x0 = A[o], y0 = A[o + 1], z0 = A[o + 2], x1 = A[o + 3], y1 = A[o + 4], z1 = A[o + 5];
    const X = m[0] * x0 + m[4] * y0 + m[8] * z0 + m[12], Y = m[1] * x0 + m[5] * y0 + m[9] * z0 + m[13], Z = m[3] * x0 + m[7] * y0 + m[11] * z0 + m[15];
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const ax = m[0] * dx, ay = m[1] * dx, aw = m[3] * dx, bx = m[4] * dy, by = m[5] * dy, bw = m[7] * dy, cx = m[8] * dz, cy = m[9] * dz, cw = m[11] * dz;
    const x1c = X + ax, y1c = Y + ay, w1 = Z + aw, x2c = X + bx, y2c = Y + by, w2 = Z + bw, x3c = x1c + bx, y3c = y1c + by, w3 = w1 + bw;
    const w4 = Z + cw, w5 = w1 + cw, w6 = w2 + cw, w7 = w3 + cw;
    let near = Z; if (w1 < near) near = w1; if (w2 < near) near = w2; if (w3 < near) near = w3; if (w4 < near) near = w4; if (w5 < near) near = w5; if (w6 < near) near = w6; if (w7 < near) near = w7;
    if (Z < 3 || w1 < 3 || w2 < 3 || w3 < 3 || w4 < 3 || w5 < 3 || w6 < 3 || w7 < 3) return false;
    let k = 1 / Z, l = X * k, r = l, b = Y * k, t = b, sx: number, sy: number;
    k = 1 / w1; sx = x1c * k; sy = y1c * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w2; sx = x2c * k; sy = y2c * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w3; sx = x3c * k; sy = y3c * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w4; sx = (X + cx) * k; sy = (Y + cy) * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w5; sx = (x1c + cx) * k; sy = (y1c + cy) * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w6; sx = (x2c + cx) * k; sy = (y2c + cy) * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    k = 1 / w7; sx = (x3c + cx) * k; sy = (y3c + cy) * k; if (sx < l) l = sx; else if (sx > r) r = sx; if (sy < b) b = sy; else if (sy > t) t = sy;
    const R = this.rect, L = Math.floor((l + 1) * (W / 2)), Q = Math.floor((r + 1) * (W / 2)), B = Math.floor((b + 1) * (H / 2)), U = Math.floor((t + 1) * (H / 2));
    const c0 = (R[0] = L > 0 ? L : 0), c1 = (R[1] = Q < W - 1 ? Q : W - 1), r0 = (R[2] = B > 0 ? B : 0), r1 = (R[3] = U < H - 1 ? U : H - 1);
    R[4] = near - 0.2;
    return c0 <= c1 && r0 <= r1;
  }

  hidesBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (!this.active) return false;
    const A = this.asked;
    A[0] = x0; A[1] = y0; A[2] = z0; A[3] = x1; A[4] = y1; A[5] = z1;
    return this.hidesAt(A, 0, this.witness);
  }

  hidesAt(A: Float64Array | Float32Array, o: number, hint: number) {
    if (this.room) return this.room.hides(A[o], A[o + 1], A[o + 2], A[o + 3], A[o + 4], A[o + 5]);
    if (this.extra !== null) return this.extra.hides(A, o) || (this.outdoors && this.walled(A, o, hint));
    return this.walled(A, o, hint);
  }

  private walled(A: Float64Array | Float32Array, o: number, hint: number) {
    if (!this.active || !this.project(A, o)) return false;
    const R = this.rect, c0 = R[0], c1 = R[1], r0 = R[2], r1 = R[3], near = R[4], T = this.tiles, F = this.filled, now = this.now, f = this.far;
    if (hint >= 0) {
      const x = hint & (W - 1), y = hint >> 8;
      if (x >= c0 && x <= c1 && y >= r0 && y <= r1) {
        const k = (y >> 3) * TW + (x >> 3);
        if (F[k] !== now) this.fill(k);
        if (T[k] >= near && f[hint] >= near) { this.witness = hint; return false; }
      }
    }
    for (let ty = r0 >> 3; ty <= r1 >> 3; ty++) for (let tx = c0 >> 3; tx <= c1 >> 3; tx++) {
      const k = ty * TW + tx;
      if (F[k] !== now) this.fill(k);
      if (T[k] < near) continue;
      const xa = c0 > tx * 8 ? c0 : tx * 8, xb = c1 < tx * 8 + 7 ? c1 : tx * 8 + 7, ya = r0 > ty * 8 ? r0 : ty * 8, yb = r1 < ty * 8 + 7 ? r1 : ty * 8 + 7;
      for (let y = ya; y <= yb; y++) for (let i = y * W + xa, end = y * W + xb; i <= end; i++) if (f[i] >= near) { this.witness = i; return false; }
    }
    return true;
  }

  hides(x: number, y: number, z: number, r: number) { return this.hidesBox(x - r, y - r, z - r, x + r, y + r, z + r); }

  outside(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const P = this.planes;
    for (let i = 0; i < 24; i += 4) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) + z * (z > 0 ? z1 : z0) + P[i + 3] < 0) return true;
    }
    return false;
  }
}

export function addOccluder(o: THREE.Mesh, shell?: () => THREE.BufferAttribute) {
  if ((o as THREE.InstancedMesh).isInstancedMesh || (o.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || !solid(o.material)) return;
  const s: Source = { o, version: -1, cells: null, shell, reach: new Float64Array(6), placed: NaN }, g = o.geometry;
  const drop = () => { g.removeEventListener('dispose', drop); if (pending.delete(s)) { sources = sources.filter((q) => q !== s); if (s.cells) dropped++; } };
  pending.add(s); sources.push(s); added++; occluders.add(o);
  g.addEventListener('dispose', drop);
}

const occluders = new WeakSet<THREE.Object3D>();
export function thinOccluder(o: THREE.Object3D, on: boolean) {
  const t = o as THREE.Object3D & { _thin?: boolean };
  if (!occluders.has(o) || !!t._thin === on) return;
  t._thin = on; dropped++;
}

const views = new WeakMap<THREE.Camera, Occlusion>();
export const bindOcclusion = (cam: THREE.Camera, o: Occlusion) => void views.set(cam, o);

export function hideBeside(camera: THREE.Camera, walls: Beside | null, was?: Beside) {
  const o = views.get(camera);
  if (!o || (!walls && was && o.beside !== was)) return;
  o.beside = walls; o.hold(null);
}

export function occlusion(cam: THREE.Camera): Occlusion | null {
  const o = views.get(cam);
  if (!o) return null;
  o.look(cam);
  return o.active ? o : null;
}
