
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';

const CELL = 0.2;
const LOWEST = 1.95, HIGHEST = 3.2;
const REACHED = 2.5;
const MOST = 400000;
const BROAD = 0.55;
const NAME = /ceil/i, SKIP = /exterior|furn|inst|trim|shadow/i;
const SLIGHT = /casters|shadow|proxy|noshadow|emissive|glow|light|lamp|pendant|plant|foliage|leaf|leaves|glass|window|sign|decal|clutter|detail|bottle|bulb|fx_|wire|cord|chain/i;

export class Lid {
  private x0: number; private z0: number; private nx: number; private nz: number;
  private y: Float32Array;
  constructor(x0: number, z0: number, x1: number, z1: number) {
    this.x0 = x0; this.z0 = z0; this.nx = Math.ceil((x1 - x0) / CELL) + 1; this.nz = Math.ceil((z1 - z0) / CELL) + 1;
    this.y = new Float32Array(this.nx * this.nz).fill(Infinity);
  }

  private mark(i: number, j: number, y: number) {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return;
    const c = j * this.nx + i;
    if (y < this.y[c]) this.y[c] = y;
  }

  add(q: ArrayLike<number>, lo: number, hi: number, edges = false) {
    const ax = q[0], ay = q[1], az = q[2], ux = q[3] - ax, uy = q[4] - ay, uz = q[5] - az, vx = q[6] - ax, vy = q[7] - ay, vz = q[8] - az;
    if (edges) for (let e = 0; e < 3; e++) {
      const a = e * 3, b = ((e + 1) % 3) * 3, dx = q[b] - q[a], dy = q[b + 1] - q[a + 1], dz = q[b + 2] - q[a + 2], L = Math.hypot(dx, dz);
      if (L < 1e-3 || Math.abs(dy) > L) continue;
      const n = Math.min(1500, Math.ceil(L / (CELL * 0.7)));
      for (let k = 0; k <= n; k++) { const t = k / n, y = q[a + 1] + dy * t; if (y >= lo && y <= hi) this.mark(Math.floor((q[a] + dx * t - this.x0) / CELL), Math.floor((q[a + 2] + dz * t - this.z0) / CELL), y); }
    }
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 0.02) return;
    const i0 = Math.max(0, Math.floor((ax + Math.min(0, ux, vx) - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((ax + Math.max(0, ux, vx) - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((az + Math.min(0, uz, vz) - this.z0) / CELL)), j1 = Math.min(this.nz - 1, Math.floor((az + Math.max(0, uz, vz) - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.x0 + (i + 0.5) * CELL - ax, pz = this.z0 + (j + 0.5) * CELL - az;
      const s = (px * vz - pz * vx) / det, t = (ux * pz - uz * px) / det;
      if (s < -0.02 || t < -0.02 || s + t > 1.02) continue;
      const y = ay + uy * s + vy * t;
      if (y >= lo && y <= hi) this.mark(i, j, y);
    }
  }

  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    let y = Infinity;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < this.nx && b < this.nz && this.y[b * this.nx + a] < y) y = this.y[b * this.nx + a];
    return y;
  }
}

const ALL = new THREE.Box3(), BOX = new THREE.Box3();

export class Overhead {
  lid: Lid | null = null;
  done = true;
  private parts: THREE.Mesh[] = [];
  private at = 0; private k = 0;
  private lo: number; private hi: number; private all: boolean;
  private q = new Float64Array(9);

  constructor(root: THREE.Object3D | null, floor: number, all = false) {
    this.lo = floor + LOWEST; this.hi = floor + (all ? REACHED : HIGHEST); this.all = all;
    if (!root) return;
    ALL.makeEmpty();
    root.updateWorldMatrix(true, true);
    const walk = (o: THREE.Object3D) => {
      if (all && (!o.visible || SLIGHT.test(o.name))) return;
      const m = o as THREE.Mesh, mat = m?.material as THREE.Material | undefined;
      if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as THREE.BatchedMesh).isBatchedMesh && mat && !Array.isArray(mat) && m.geometry?.attributes.position?.array?.length && (!m.geometry.index || m.geometry.index.array?.length)) {
        const name = mat.name ?? '';
        const use = all ? !SLIGHT.test(name) && !mat.transparent && !(mat.alphaTest > 0) && mat.visible !== false && mat.colorWrite !== false
          : (NAME.test(m.name) || NAME.test(name) || NAME.test(m.parent?.name ?? '')) && !SKIP.test(m.name) && !SKIP.test(name);
        if (use) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          BOX.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
          if (BOX.max.y >= this.lo && BOX.min.y <= this.hi && BOX.max.x - BOX.min.x < 300 && BOX.max.z - BOX.min.z < 300) { this.parts.push(m); ALL.union(BOX); }
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(root);
    if (!this.parts.length || ((ALL.max.x - ALL.min.x) * (ALL.max.z - ALL.min.z)) / (CELL * CELL) > MOST) { this.parts = []; return; }
    this.lid = new Lid(ALL.min.x, ALL.min.z, ALL.max.x, ALL.max.z);
    this.done = false;
  }

  work(ms: number) {
    const end = performance.now() + ms, q = this.q, lo = this.lo, hi = this.hi;
    while (!this.done) {
      const m = this.parts[this.at];
      if (!m) { this.done = true; this.parts = []; break; }
      const pos = m.geometry.attributes.position, idx = m.geometry.index, e = m.matrixWorld.elements;
      const count = pos?.array?.length && (!idx || idx.array?.length) ? (idx ?? pos).count - 2 : 0, stop = Math.min(count, this.k + 3 * 3000);
      let k = this.k;
      for (; k < stop; k += 3) {
        let low = Infinity, high = -Infinity;
        for (let v = 0; v < 3; v++) {
          const i = idx ? idx.getX(k + v) : k + v, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), Y = e[1] * x + e[5] * y + e[9] * z + e[13];
          if (this.all && Y < lo) { low = -Infinity; break; }
          q[v * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; q[v * 3 + 1] = Y; q[v * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (Y < low) low = Y; if (Y > high) high = Y;
        }
        if (high < lo || low > hi) continue;
        if (this.all && Math.max(Math.max(q[0], q[3], q[6]) - Math.min(q[0], q[3], q[6]), Math.max(q[2], q[5], q[8]) - Math.min(q[2], q[5], q[8])) < BROAD) continue;
        this.lid!.add(q, lo, hi, this.all);
      }
      this.k = k;
      if (k >= count) { this.at++; this.k = 0; }
      if (performance.now() > end) break;
    }
    return this.done;
  }
}

export function surveyLid(root: THREE.Object3D, floor: number): Lid | null {
  const s = new Overhead(root, floor);
  s.work(Infinity);
  return s.lid;
}

export class Ceilings {
  private ctx: Ctx;
  private id = ''; private level = NaN; private root: THREE.Object3D | null = null; private wait = 0;
  private lid: Lid | null = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  update(id: string, level: number, floor: number, at: { x: number; z: number }, dt: number) {
    if (!id) { if (this.id) this.drop('', NaN); return null; }
    if (id !== this.id || level !== this.level) this.drop(id, level);
    if ((this.wait -= dt) > 0) return this.lid;
    this.wait = 1;
    let root: THREE.Object3D | null = null, best = 150;
    for (const o of this.ctx.scene.children) {
      if (!o.name.startsWith('home:')) continue;
      const x = this.ctx.assets?.entries.get(o.name.slice(5))?.extra as { buildingId?: string } | undefined;
      const d = x?.buildingId === id ? 0 : Math.hypot(o.position.x - at.x, o.position.z - at.z);
      if (d < best) { best = d; root = o.children.find((c) => c.visible) ?? null; }
    }
    if (root !== this.root) { this.root = root; this.lid = root ? surveyLid(root, floor) : null; }
    return this.lid;
  }

  private drop(id: string, level: number) { this.id = id; this.level = level; this.root = this.lid = null; this.wait = 0; }
}
