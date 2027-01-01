import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { Loan } from '../memcap/borrowed.ts';

const HALF = 4.5, STRAY = 1.2;
const N = 18, CELL = (HALF * 2) / N;
const LEAST = 0.012;
const BLOCK = 48;
const MOST = 6000;

type Arr = ArrayLike<number>;
interface Source { pos: Arr; stride: number; off: number; idx: Arr | null; tris: number; boxes: Float32Array; baked: number; loan?: Loan }

const used = (m: THREE.InstancedMesh) => m.isInstancedMesh || m.name === 'signage-solid' || m.name === 'signage-windows' || m.name === 'buildings-lod0' || m.name === 'buildings-lod1';

export class Drawn {
  count = 0;
  private tri = new Float32Array(MOST * 9);
  private cells: number[][] = Array.from({ length: N * N }, () => []);
  private mark = new Int32Array(MOST);
  private stamp = 0;
  private x0 = 0; private y0 = -Infinity; private z0 = 0; private y1 = Infinity;
  cx = 0; cy = 0; cz = 0;
  filled = false;
  private sources = new WeakMap<object, Source | null>();
  private m = new Float64Array(16);

  begin(at: V3) {
    for (const c of this.cells) c.length = 0;
    this.count = 0; this.filled = true;
    this.cx = at.x; this.cy = at.y; this.cz = at.z;
    this.x0 = at.x - HALF; this.z0 = at.z - HALF; this.y0 = at.y + 0.9; this.y1 = at.y + 4.5;
  }
  stale(at: V3) { return !this.filled || Math.hypot(at.x - this.cx, at.z - this.cz) > STRAY || Math.abs(at.y - this.cy) > 1; }

  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    if (this.count >= MOST) return;
    const lx = Math.min(ax, bx, cx) - this.x0, hx = Math.max(ax, bx, cx) - this.x0, lz = Math.min(az, bz, cz) - this.z0, hz = Math.max(az, bz, cz) - this.z0;
    if (hx < 0 || hz < 0 || lx > HALF * 2 || lz > HALF * 2 || Math.max(ay, by, cy) < this.y0 || Math.min(ay, by, cy) > this.y1) return;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, area = Math.hypot(nx, ny, nz) / 2;
    if (area < LEAST) return;
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(vx - ux, vy - uy, vz - uz));
    if ((2 * area) / longest < 0.04) return;
    const i = this.count++, t = this.tri, o = i * 9;
    t[o] = ax - this.cx; t[o + 1] = ay - this.cy; t[o + 2] = az - this.cz;
    t[o + 3] = ux; t[o + 4] = uy; t[o + 5] = uz; t[o + 6] = vx; t[o + 7] = vy; t[o + 8] = vz;
    const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v / CELL)));
    for (let j = cell(lz); j <= cell(hz); j++) for (let k = cell(lx); k <= cell(hx); k++) this.cells[j * N + k].push(i);
  }

  cast(p: V3, d: V3, dist: number) {
    if (!this.count) return dist;
    const px = p.x - this.cx, py = p.y - this.cy, pz = p.z - this.cz, qx = px + d.x * dist, qz = pz + d.z * dist;
    const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor((v + HALF) / CELL)));
    const i0 = cell(Math.min(px, qx)), i1 = cell(Math.max(px, qx)), j0 = cell(Math.min(pz, qz)), j1 = cell(Math.max(pz, qz));
    const s = ++this.stamp, t = this.tri, dx = d.x, dy = d.y, dz = d.z;
    let best = dist;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const list = this.cells[j * N + i];
      for (let n = 0; n < list.length; n++) {
        const k = list[n];
        if (this.mark[k] === s) continue;
        this.mark[k] = s;
        const o = k * 9, ux = t[o + 3], uy = t[o + 4], uz = t[o + 5], vx = t[o + 6], vy = t[o + 7], vz = t[o + 8];
        const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz;
        if (det > -1e-9 && det < 1e-9) continue;
        const inv = 1 / det, sx = px - t[o], sy = py - t[o + 1], sz = pz - t[o + 2], a = (sx * hx + sy * hy + sz * hz) * inv;
        if (a < -0.001 || a > 1.001) continue;
        const rx = sy * uz - sz * uy, ry = sz * ux - sx * uz, rz = sx * uy - sy * ux, b = (dx * rx + dy * ry + dz * rz) * inv;
        if (b < -0.001 || a + b > 1.001) continue;
        const hit = (vx * rx + vy * ry + vz * rz) * inv;
        if (hit > 0.02 && hit < best) { best = hit; this.last = o; this.behind = det < 0; }
      }
    }
    return best;
  }

  clearOf(at: V3, out: V3) {
    out.x = out.y = out.z = 0;
    if (!this.count) return out;
    const o = this.q, d = this.ray, GAP = 0.12, SUNK = 0.4;
    o.x = at.x; o.y = at.y; o.z = at.z;
    for (let pass = 0; pass < 3; pass++) {
      let best = Infinity, mx = 0, mz = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6; d.x = Math.cos(a); d.y = 0; d.z = Math.sin(a);
        const t = this.cast(o, d, SUNK * 1.5);
        if (t >= SUNK * 1.5) continue;
        const f = this.tri, i = this.last;
        let nx = f[i + 4] * f[i + 8] - f[i + 5] * f[i + 7];
        const ny = f[i + 5] * f[i + 6] - f[i + 3] * f[i + 8];
        let nz = f[i + 3] * f[i + 7] - f[i + 4] * f[i + 6];
        const l = Math.hypot(nx, nz);
        if (l < 0.7 * Math.hypot(l, ny)) continue;
        nx /= l; nz /= l;
        const gap = Math.abs(t * (nx * d.x + nz * d.z));
        const move = this.behind ? (gap < SUNK ? gap + GAP : 0) : GAP - gap;
        const rank = this.behind ? gap - 1 : gap;
        if (move > 0.005 && rank < best) { best = rank; mx = nx * move; mz = nz * move; }
      }
      if (best === Infinity) break;
      const m = Math.hypot(mx, mz); d.x = mx / m; d.z = mz / m;
      let go = m;
      if (best >= 0) go = Math.min(m, Math.max(0, (this.cast(o, d, GAP * 3) - best) / 2));
      else {
        const t = this.cast(o, d, m);
        if (t >= m || !this.behind) break;
        o.x += d.x * (t + 0.01); o.z += d.z * (t + 0.01);
        const beyond = this.cast(o, d, 0.5) < 0.5 && this.behind;
        o.x -= d.x * (t + 0.01); o.z -= d.z * (t + 0.01);
        if (beyond) break;
      }
      if (go < 0.005) break;
      o.x += d.x * go; o.z += d.z * go;
    }
    out.x = o.x - at.x; out.z = o.z - at.z;
    return out;
  }
  private q = { x: 0, y: 0, z: 0 };
  private ray = { x: 0, y: 0, z: 0 };
  private last = 0;
  private behind = false;

  gather(scene: THREE.Object3D, at: V3) {
    this.begin(at);
    this.collect(scene, at);
    const eye = { x: at.x, y: at.y + 1.45, z: at.z };
    let shut = 0;
    for (let i = 0; i < 8 && this.count; i++) if (this.cast(eye, { x: Math.cos(i * 0.785), y: 0, z: Math.sin(i * 0.785) }, 0.25) < 0.25) shut++;
    if (shut >= 5) this.count = 0;
  }

  private collect(scene: THREE.Object3D, at: V3) {
    for (const g of scene.children) {
      const n = g.name;
      if (!(n.startsWith('signage:') || n.startsWith('buildings:')) || !g.visible) continue;
      for (const o of g.children) {
        const mesh = o as THREE.InstancedMesh;
        if (!mesh.isMesh || !mesh.visible || !used(mesh)) continue;
        const geo = mesh.geometry;
        if (!geo?.attributes.position) continue;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const bs = geo.boundingSphere!;
        if (mesh.isInstancedMesh) {
          const group = mesh.boundingSphere;
          if (group && Math.hypot(group.center.x - at.x, group.center.z - at.z) > group.radius + HALF) continue;
          const A = mesh.instanceMatrix.array, c = bs.center;
          for (let i = 0; i < mesh.count; i++) {
            const q = i * 16, x = A[q] * c.x + A[q + 4] * c.y + A[q + 8] * c.z + A[q + 12], z = A[q + 2] * c.x + A[q + 6] * c.y + A[q + 10] * c.z + A[q + 14];
            const r = bs.radius * Math.max(Math.hypot(A[q], A[q + 1], A[q + 2]), Math.hypot(A[q + 4], A[q + 5], A[q + 6]));
            if (r < 0.3 || Math.abs(x - at.x) > r + HALF || Math.abs(z - at.z) > r + HALF) continue;
            const src = this.source(geo, false);
            if (!src) break;
            src.loan?.take(src);
            for (let e = 0; e < 16; e++) this.m[e] = A[q + e];
            this.take(src, 0, src.tris, this.m);
            src.loan?.back(src);
          }
          continue;
        }
        if (Math.abs(bs.center.x - at.x) > bs.radius + HALF || Math.abs(bs.center.z - at.z) > bs.radius + HALF) continue;
        const src = this.source(geo, true);
        if (!src) continue;
        src.loan?.take(src);
        this.bake(src, Infinity);
        const B = src.boxes;
        for (let b = 0; b * 6 < B.length; b++) {
          const o = b * 6;
          if (B[o + 3] < this.x0 || B[o] > this.x0 + HALF * 2 || B[o + 5] < this.z0 || B[o + 2] > this.z0 + HALF * 2 || B[o + 4] < this.y0 || B[o + 1] > this.y1) continue;
          this.take(src, b * BLOCK, Math.min(src.tris, (b + 1) * BLOCK), null);
        }
        src.loan?.back(src);
      }
    }
  }

  private source(geo: THREE.BufferGeometry, bake: boolean): Source | null {
    const had = this.sources.get(geo);
    if (had !== undefined) return had;
    const a = geo.attributes.position as THREE.InterleavedBufferAttribute & THREE.BufferAttribute;
    const pos = a.isInterleavedBufferAttribute ? a.data.array : a.array;
    let src: Source | null = null;
    let flat: Arr | null = pos instanceof Float32Array && !a.normalized ? pos : null;
    if (!flat && pos?.length && !bake && a.count < 60000) {
      const f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
      flat = f;
    }
    if (flat) {
      const idx = geo.index?.array ?? null, count = geo.index ? geo.index.count : a.count;
      const il = flat === pos && a.isInterleavedBufferAttribute;
      src = { pos: flat, stride: flat !== pos ? 3 : il ? a.data.stride : a.itemSize, off: il ? a.offset : 0, idx, tris: Math.floor(count / 3), boxes: new Float32Array(0), baked: 0 };
      if (bake) src.boxes = new Float32Array(Math.ceil(src.tris / BLOCK) * 6);
      if (flat === pos) Loan.lend(src, a.isInterleavedBufferAttribute ? a.data : a, geo.index);
    }
    this.sources.set(geo, src);
    return src;
  }

  private baking: Source | null = null;
  private rest = 0;

  warm(scene: THREE.Object3D, at: V3) {
    if (this.baking && this.baking.baked * 6 < this.baking.boxes.length) { if (this.warmUp(this.baking)) this.baking = null; return; }
    this.baking = null;
    if ((this.rest = (this.rest + 1) % 20) !== 0) return;
    for (const g of scene.children) {
      if (!g.visible || !(g.name.startsWith('signage:') || g.name.startsWith('buildings:'))) continue;
      for (const o of g.children) {
        const mesh = o as THREE.InstancedMesh;
        if (!mesh.isMesh || mesh.isInstancedMesh || !used(mesh)) continue;
        const geo = mesh.geometry;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const bs = geo.boundingSphere!;
        if (Math.abs(bs.center.x - at.x) > bs.radius + 10 || Math.abs(bs.center.z - at.z) > bs.radius + 10) continue;
        const src = this.source(geo, true);
        if (src && src.baked * 6 < src.boxes.length) { this.baking = src; this.warmUp(src); return; }
      }
    }
  }

  private warmUp(src: Source) { src.loan?.take(src); const done = this.bake(src, 40); src.loan?.back(src); return done; }

  private bake(src: Source, blocks: number) {
    const B = src.boxes, pos = src.pos, idx = src.idx, count = src.tris * 3;
    for (let b = src.baked, stop = Math.min(B.length / 6, b + blocks); b < stop; b++, src.baked++) {
      const o = b * 6;
      B[o] = B[o + 1] = B[o + 2] = Infinity; B[o + 3] = B[o + 4] = B[o + 5] = -Infinity;
      for (let k = b * BLOCK * 3, end = Math.min(count, (b + 1) * BLOCK * 3); k < end; k++) {
        const v = (idx ? idx[k] : k) * src.stride + src.off;
        for (let e = 0; e < 3; e++) { const w = pos[v + e]; if (w < B[o + e]) B[o + e] = w; if (w > B[o + 3 + e]) B[o + 3 + e] = w; }
      }
    }
    return src.baked * 6 >= B.length;
  }

  private w = new Float64Array(9);
  private take(s: Source, from: number, to: number, m: Float64Array | null) {
    const P = s.pos, w = this.w, S = s.stride, O = s.off, I = s.idx;
    for (let t = from; t < to; t++) {
      if (!m) {
        const a = (I ? I[t * 3] : t * 3) * S + O, b = (I ? I[t * 3 + 1] : t * 3 + 1) * S + O, c = (I ? I[t * 3 + 2] : t * 3 + 2) * S + O;
        const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
        const x0 = this.x0, x1 = x0 + HALF * 2, z0 = this.z0, z1 = z0 + HALF * 2, y0 = this.y0, y1 = this.y1;
        if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1) || (az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)
          || (ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
        this.add(ax, ay, az, bx, by, bz, cx, cy, cz);
        continue;
      }
      for (let e = 0; e < 3; e++) {
        const v = (s.idx ? s.idx[t * 3 + e] : t * 3 + e) * s.stride + s.off, x = P[v], y = P[v + 1], z = P[v + 2], o = e * 3;
        w[o] = m[0] * x + m[4] * y + m[8] * z + m[12]; w[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; w[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      this.add(w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7], w[8]);
    }
  }
}
