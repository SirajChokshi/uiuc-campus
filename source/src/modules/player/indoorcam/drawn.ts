import * as THREE from 'three/webgpu';
import type { P3 } from './rig.ts';

const CELL = 0.1, LAYER = 0.1, FROM = 1.4, LAYERS = 8;
const BROAD = 0.45, TALL = 4;

const span = (m: number) => (m ? 32 - Math.clz32(m) - (31 - Math.clz32(m & -m)) : 0);

export class Bulk {
  readonly x0: number; readonly z0: number; readonly y0: number; readonly nx: number; readonly nz: number;
  bits: Uint8Array;

  constructor(x0: number, z0: number, floor: number, w: number, d: number) {
    this.x0 = x0; this.z0 = z0; this.y0 = floor + FROM;
    this.nx = Math.max(1, Math.ceil(w / CELL)); this.nz = Math.max(1, Math.ceil(d / CELL));
    this.bits = new Uint8Array(this.nx * this.nz);
  }
  get top() { return this.y0 + LAYER * LAYERS; }

  mark(x: number, y: number, z: number) {
    const l = Math.floor((y - this.y0) / LAYER), i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    if (l >= 0 && l < LAYERS && i >= 0 && j >= 0 && i < this.nx && j < this.nz) this.bits[j * this.nx + i] |= 1 << l;
  }

  private each(list: BulkBox[], pad: number, fn: (c: number, mask: number) => void) {
    const { nx, nz } = this;
    for (const { c, s, yaw } of list) {
      const lo = c[1] - s[1] / 2 - LAYER / 2, hi = c[1] + s[1] / 2 + LAYER / 2;
      if (hi < this.y0 || lo > this.top) continue;
      let mask = 0;
      for (let l = 0; l < LAYERS; l++) { const y = this.y0 + (l + 0.5) * LAYER; if (y > lo && y < hi) mask |= 1 << l; }
      const co = Math.cos(yaw), si = Math.sin(yaw), hu = s[0] / 2 + pad, hw = s[2] / 2 + pad, ex = Math.abs(co) * hu + Math.abs(si) * hw, ez = Math.abs(si) * hu + Math.abs(co) * hw;
      for (let j = Math.max(0, Math.floor((c[2] - ez - this.z0) / CELL)), J = Math.min(nz - 1, Math.floor((c[2] + ez - this.z0) / CELL)); j <= J; j++)
        for (let i = Math.max(0, Math.floor((c[0] - ex - this.x0) / CELL)), K = Math.min(nx - 1, Math.floor((c[0] + ex - this.x0) / CELL)); i <= K; i++) {
          const dx = this.x0 + (i + 0.5) * CELL - c[0], dz = this.z0 + (j + 0.5) * CELL - c[2];
          if (Math.abs(dx * co - dz * si) <= hu && Math.abs(dx * si + dz * co) <= hw) fn(j * nx + i, mask);
        }
    }
  }

  finish(covered: BulkBox[] = []) {
    const { nx, nz, bits } = this, out = new Uint8Array(bits.length), todo: number[] = [];
    this.each(covered, 0.12, (c, m) => { bits[c] &= ~m; });
    for (let s = 0; s < bits.length; s++) {
      if (!bits[s]) continue;
      todo.length = 0; todo.push(s); out[s] = bits[s]; bits[s] = 0;
      let i0 = nx, i1 = 0, j0 = nz, j1 = 0, all = 0, tall = 0;
      for (let n = 0; n < todo.length; n++) {
        const c = todo[n], i = c % nx, j = (c - i) / nx;
        i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); all |= out[c];
        if (span(out[c]) >= TALL) tall++;
        for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) {
          const q = b * nx + a;
          if (bits[q]) { out[q] = bits[q]; bits[q] = 0; todo.push(q); }
        }
      }
      if (Math.max(i1 - i0, j1 - j0) + 1 < BROAD / CELL - 0.5 || Math.min(i1 - i0, j1 - j0) < 1 || span(all) < TALL || tall < 3) for (const c of todo) out[c] = 0;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const m = out[j * nx + i];
      if (!m) continue;
      const p = (m | (m << 1) | (m >> 1)) & 0xff;
      for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) bits[b * nx + a] |= p;
    }
  }

  cast(o: P3, d: P3, max: number) {
    const ox = (o.x - this.x0) / CELL, oz = (o.z - this.z0) / CELL, oy = (o.y - this.y0) / LAYER;
    const dx = d.x / CELL, dz = d.z / CELL, dy = d.y / LAYER, step = CELL * 0.6;
    let free = false;
    for (let t = 0; ; t += step) {
      const s = Math.min(t, max), i = Math.floor(ox + dx * s), j = Math.floor(oz + dz * s);
      const l = Math.min(LAYERS - 1, Math.max(0, Math.floor(oy + dy * s)));
      if (i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.bits[j * this.nx + i] & (1 << l)) { if (free) return Math.max(0, t - step / 2); }
      else free = true;
      if (s >= max) return max;
    }
  }
}

export interface BulkBox { c: [number, number, number]; s: [number, number, number]; yaw: number }

const num3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === 'number' && Number.isFinite(n));
export const boxesIn = (v: unknown): BulkBox[] => (Array.isArray(v) ? v : [])
  .flatMap((b: { center?: unknown; size?: unknown; yaw?: unknown } | null) => (b && num3(b.center) && num3(b.size) && b.size.every((n) => n > 0) ? [{ c: b.center, s: b.size, yaw: typeof b.yaw === 'number' ? b.yaw : 0 }] : []));

const I = new THREE.Matrix4(), BOX = new THREE.Box3(), ALL = new THREE.Box3(), V = new THREE.Vector3();

const plain = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined) => (a && (a as THREE.BufferAttribute).isBufferAttribute && !a.normalized ? (a.array as ArrayLike<number>) : null);

interface Piece { mesh: THREE.Mesh; m: THREE.Matrix4 }

function furniture(level: THREE.Object3D) {
  const out: Piece[] = [];
  const walk = (o: THREE.Object3D, on: boolean) => {
    on ||= /_furniture/.test(o.name);
    const m = o as THREE.InstancedMesh, mat = m.material as THREE.Material | undefined;
    if (on && m.isMesh && !Array.isArray(mat) && mat && !mat.transparent && !(mat.alphaTest > 0) && mat.colorWrite !== false && !/curtain|blind|plant|foliage/i.test(mat.name) && m.geometry.attributes.position?.array?.length) {
      if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, I); out.push({ mesh: m, m: new THREE.Matrix4().multiplyMatrices(m.matrixWorld, I) }); }
      else if (!(m as unknown as THREE.BatchedMesh).isBatchedMesh) out.push({ mesh: m, m: m.matrixWorld.clone() });
    }
    for (const c of o.children) walk(c, on);
  };
  walk(level, false);
  return out;
}

export class Survey {
  bulk: Bulk | null = null;
  done = false;
  private pieces: Piece[] = [];
  private at = 0;
  private k = 0;
  private covered: BulkBox[];
  private q = new Float32Array(9);

  constructor(level: THREE.Object3D | null, floor: number, covered: BulkBox[] = []) {
    this.covered = covered;
    const lo = floor + FROM, hi = lo + LAYER * LAYERS;
    ALL.makeEmpty();
    if (level) {
      level.updateWorldMatrix(true, true);
      this.pieces = furniture(level).filter((p) => {
        const g = p.mesh.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        BOX.copy(g.boundingBox!).applyMatrix4(p.m);
        if (BOX.max.y <= lo || BOX.min.y >= hi) return false;
        ALL.union(BOX);
        return true;
      });
    }
    if (ALL.isEmpty() || ALL.max.x - ALL.min.x > 200 || ALL.max.z - ALL.min.z > 200) { this.end(); return; }
    this.bulk = new Bulk(ALL.min.x - 0.3, ALL.min.z - 0.3, floor, ALL.max.x - ALL.min.x + 0.6, ALL.max.z - ALL.min.z + 0.6);
  }

  private end() { this.done = true; this.pieces = []; this.covered = []; }

  work(ms: number) {
    const end = performance.now() + ms, B = this.bulk, q = this.q;
    while (!this.done && B) {
      const p = this.pieces[this.at];
      if (!p) { B.finish(this.covered); this.end(); break; }
      const g = p.mesh.geometry, pos = g.attributes.position, idx = g.index, e = p.m.elements, lo = B.y0, hi = B.top;
      const count = pos?.array?.length && (!idx || idx.array?.length) ? (idx ?? pos).count - 2 : 0, stop = Math.min(count, this.k + 3 * 1000);
      const raw = plain(pos), ids = idx && plain(idx) ? idx.array : null, size = pos?.itemSize ?? 3;
      let k = this.k;
      for (; k < stop; k += 3) {
        for (let v = 0; v < 3; v++) {
          const i = ids ? ids[k + v] : idx ? idx.getX(k + v) : k + v;
          const x = raw ? raw[i * size] : pos.getX(i), y = raw ? raw[i * size + 1] : pos.getY(i), z = raw ? raw[i * size + 2] : pos.getZ(i);
          q[v * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; q[v * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; q[v * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const ax = q[0], ay = q[1], az = q[2], by = q[4], cy = q[7];
        if ((ay < lo && by < lo && cy < lo) || (ay > hi && by > hi && cy > hi)) continue;
        const ux = q[3] - ax, uy = by - ay, uz = q[5] - az, vx = q[6] - ax, vy = cy - ay, vz = q[8] - az;
        const L = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2));
        const n = Math.min(160, Math.ceil(L / (CELL * 0.7)));
        if (n <= 1) { B.mark(ax, ay, az); B.mark(q[3], by, q[5]); B.mark(q[6], cy, q[8]); continue; }
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) B.mark(ax + (ux * i + vx * j) / n, ay + (uy * i + vy * j) / n, az + (uz * i + vz * j) / n);
      }
      this.k = k;
      if (k >= count) { this.at++; this.k = 0; }
      if (performance.now() > end) break;
    }
    return this.done;
  }
}
