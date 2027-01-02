import * as THREE from 'three/webgpu';
import type { Pane } from './hifi-panes.ts';

export const REACH = 9;
const LEAST = 0.02;
const STEP = 0.2, INSET = 0.01;
const SLIVER = 0.004;
const OFF = 0.03;
const STILL = 0.04;
const SLICE = 1;
const LOOSE = /slid|blind|curtain|shade|shadow|screen|rail|grate|grille|mesh|fence|louv|slat|glass|window/i;

type Mat = THREE.MeshStandardNodeMaterial;

export function blocks(m: THREE.Mesh, names: string) {
  const q = m.material as Mat;
  if (!q || Array.isArray(q) || (m as THREE.InstancedMesh).isInstancedMesh || !m.geometry.attributes.position) return false;
  return !q.transparent && q.opacity >= 1 && !(q.alphaTest > 0) && !q.alphaMap && !q.maskNode && !q.opacityNode && q.colorWrite !== false && q.depthWrite !== false && !LOOSE.test(`${q.name} ${names}`);
}

interface Near {
  tris: Float32Array; n: number;
  box: Float32Array;
  over: Int32Array; m: number;
  at: [number, number, number]; seen: boolean;
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E1 = new THREE.Vector3(), E2 = new THREE.Vector3();

const scratch = new Float64Array(18);
let cover = new Float64Array(512);
const NEAR = 0.001, LIMITS = [1, NEAR];

export class MirrorSight {
  private walls: { mesh: THREE.Mesh; toWorld: THREE.Matrix4; box: THREE.Box3; tris?: Float32Array }[];
  private near = new Map<Pane, Near>();
  private read = 0;
  behind: ((p: Pane) => boolean) | null = null;

  constructor(walls: THREE.Mesh[], toWorld: THREE.Matrix4) {
    this.walls = walls.map((mesh) => {
      const g = mesh.geometry, W = new THREE.Matrix4().multiplyMatrices(toWorld, mesh.matrixWorld);
      if (!g.boundingBox) g.computeBoundingBox();
      return { mesh, toWorld: W, box: g.boundingBox!.clone().applyMatrix4(W) };
    });
  }

  warm() {
    if (this.read >= this.walls.length) return true;
    const end = performance.now() + SLICE;
    do this.gather(this.walls[this.read++]); while (this.read < this.walls.length && performance.now() < end);
    return this.read >= this.walls.length;
  }

  private gather(w: MirrorSight['walls'][number]) {
    if (w.tris) return w.tris;
    const g = w.mesh.geometry, P = g.attributes.position, I = g.index, side = (w.mesh.material as Mat).side;
    if (!P?.array?.length || (I && !I.array?.length)) return (w.tris = new Float32Array(0));
    const out: number[] = [], put = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const flip = (w.toWorld.determinant() < 0) !== (side === THREE.BackSide), count = I ? I.count : P.count;
    for (let i = 0; i + 2 < count; i += 3) {
      A.fromBufferAttribute(P, I ? I.getX(i) : i); B.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1); C.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2);
      E1.subVectors(B, A).cross(E2.subVectors(C, A));
      const l = E1.length();
      if (l < 2 * LEAST || Math.abs(E1.y) > 0.7 * l) continue;
      A.applyMatrix4(w.toWorld); B.applyMatrix4(w.toWorld); C.applyMatrix4(w.toWorld);
      if (flip) put(A, C, B); else put(A, B, C);
      if (side === THREE.DoubleSide) put(A, C, B);
    }
    return (w.tris = Float32Array.from(out));
  }

  private around(p: Pane): Near {
    let q = this.near.get(p);
    if (q) return q;
    const [cx, cy, cz] = p.c, [nx, , nz] = p.n, keep: number[] = [];
    for (const w of this.walls) {
      const { min, max } = w.box;
      if (max.x < cx - REACH || min.x > cx + REACH || max.z < cz - REACH || min.z > cz + REACH || max.y < cy - 3 || min.y > cy + 3) continue;
      const T = this.gather(w);
      for (let i = 0; i < T.length; i += 9) {
        const x0 = Math.min(T[i], T[i + 3], T[i + 6]), x1 = Math.max(T[i], T[i + 3], T[i + 6]), z0 = Math.min(T[i + 2], T[i + 5], T[i + 8]), z1 = Math.max(T[i + 2], T[i + 5], T[i + 8]);
        if (x1 < cx - REACH || x0 > cx + REACH || z1 < cz - REACH || z0 > cz + REACH) continue;
        if (Math.max(T[i + 1], T[i + 4], T[i + 7]) < cy - 3 || Math.min(T[i + 1], T[i + 4], T[i + 7]) > cy + 3) continue;
        let front = -Infinity;
        for (let k = i; k < i + 9; k += 3) front = Math.max(front, (T[k] - cx) * nx + (T[k + 2] - cz) * nz);
        if (front > OFF) for (let k = i; k < i + 9; k++) keep.push(T[k]);
      }
    }
    const tris = Float32Array.from(keep), n = tris.length / 9, box = new Float32Array(n * 4);
    for (let k = 0, i = 0; k < n; k++, i += 9) {
      box[k * 4] = Math.min(tris[i], tris[i + 3], tris[i + 6]); box[k * 4 + 1] = Math.min(tris[i + 2], tris[i + 5], tris[i + 8]);
      box[k * 4 + 2] = Math.max(tris[i], tris[i + 3], tris[i + 6]); box[k * 4 + 3] = Math.max(tris[i + 2], tris[i + 5], tris[i + 8]);
    }
    this.near.set(p, (q = { tris, n, box, over: new Int32Array(n), m: 0, at: [NaN, NaN, NaN], seen: true }));
    return q;
  }

  private open(q: Near, x: number, y: number, z: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number) {
    const T = q.tris, O = q.over;
    const nx = ly * rz - lz * ry, ny = lz * rx - lx * rz, nz = lx * ry - ly * rx;
    const nn = nx * nx + ny * ny + nz * nz;
    const side = (dx: number, dy: number, dz: number) => (ly * dz - lz * dy) * nx + (lz * dx - lx * dz) * ny + (lx * dy - ly * dx) * nz;
    const fore = (dx: number, dy: number, dz: number) => (dy * rz - dz * ry) * nx + (dz * rx - dx * rz) * ny + (dx * ry - dy * rx) * nz;
    let n = 0;
    for (let j = 0; j < q.m; j++) {
      const i = O[j] * 9;
      const ax = T[i] - x, ay = T[i + 1] - y, az = T[i + 2] - z, bx = T[i + 3] - x, by = T[i + 4] - y, bz = T[i + 5] - z, cx = T[i + 6] - x, cy = T[i + 7] - y, cz = T[i + 8] - z;
      const da = ax * nx + ay * ny + az * nz, db = bx * nx + by * ny + bz * nz, dc = cx * nx + cy * ny + cz * nz;
      if ((da > 0 && db > 0 && dc > 0) || (da <= 0 && db <= 0 && dc <= 0)) continue;
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      if ((e1y * e2z - e1z * e2y) * ax + (e1z * e2x - e1x * e2z) * ay + (e1x * e2y - e1y * e2x) * az >= 0) continue;
      let k = 0;
      if ((da > 0) === (db > 0)) k = 2; else if ((da > 0) === (dc > 0)) k = 1;
      const V = scratch;
      V[0] = ax; V[1] = ay; V[2] = az; V[3] = da; V[4] = bx; V[5] = by; V[6] = bz; V[7] = db; V[8] = cx; V[9] = cy; V[10] = cz; V[11] = dc;
      const o = k * 4;
      for (let s = 0; s < 2; s++) {
        const w = ((k + 1 + s) % 3) * 4, t = V[o + 3] / (V[o + 3] - V[w + 3]);
        V[12 + s * 3] = V[o] + (V[w] - V[o]) * t; V[13 + s * 3] = V[o + 1] + (V[w + 1] - V[o + 1]) * t; V[14 + s * 3] = V[o + 2] + (V[w + 2] - V[o + 2]) * t;
      }
      let px = V[12], py = V[13], pz = V[14], qx = V[15], qy = V[16], qz = V[17];
      let fp = fore(px, py, pz) / nn, fq = fore(qx, qy, qz) / nn;
      if ((fp >= 1 && fq >= 1) || (fp <= NEAR && fq <= NEAR)) continue;
      for (const lim of LIMITS) {
        const inP = lim === 1 ? fp <= 1 : fp >= NEAR, inQ = lim === 1 ? fq <= 1 : fq >= NEAR;
        if (inP && inQ) continue;
        const t = (lim - fp) / (fq - fp), mx = px + (qx - px) * t, my = py + (qy - py) * t, mz = pz + (qz - pz) * t;
        if (inP) { qx = mx; qy = my; qz = mz; fq = lim; } else { px = mx; py = my; pz = mz; fp = lim; }
      }
      const u = side(px, py, pz) / (fp * nn), v = side(qx, qy, qz) / (fq * nn);
      const lo = Math.min(u, v), hi = Math.max(u, v);
      if (hi <= 0 || lo >= 1) continue;
      if (lo <= 0 && hi >= 1) { O[j] = O[0]; O[0] = i / 9; return false; }
      if (n + 2 > cover.length) { const c = new Float64Array(cover.length * 2); c.set(cover); cover = c; }
      cover[n++] = lo; cover[n++] = hi;
    }
    for (let at = 0; at < 1 - SLIVER;) {
      let next = at;
      for (let i = 0; i < n; i += 2) if (cover[i] <= at + SLIVER && cover[i + 1] > next) next = cover[i + 1];
      if (next === at) return true;
      at = next;
    }
    return false;
  }

  sees(p: Pane, x: number, y: number, z: number) {
    return this.walled(p, x, y, z) && !this.behind?.(p);
  }

  private walled(p: Pane, x: number, y: number, z: number) {
    if (p.n[1]) return true;
    const q = this.around(p);
    if (!q.n) return true;
    if (Math.abs(x - q.at[0]) + Math.abs(y - q.at[1]) + Math.abs(z - q.at[2]) < STILL) return q.seen;
    q.at[0] = x; q.at[1] = y; q.at[2] = z;
    const w = p.w - 2 * INSET, h = p.h - 2 * INSET, rows = Math.max(2, Math.ceil(h / STEP));
    const r = w / 2 + OFF, x0 = Math.min(x, p.c[0] - r), x1 = Math.max(x, p.c[0] + r), z0 = Math.min(z, p.c[2] - r), z1 = Math.max(z, p.c[2] + r), X = q.box;
    q.m = 0;
    for (let k = 0; k < q.n; k++) if (X[k * 4] <= x1 && X[k * 4 + 2] >= x0 && X[k * 4 + 1] <= z1 && X[k * 4 + 3] >= z0) q.over[q.m++] = k;
    const [ux, uy, uz] = p.u, [vx, vy, vz] = p.v;
    const ox = p.c[0] + p.n[0] * OFF - x - (ux * w) / 2, oy = p.c[1] - y - (uy * w) / 2, oz = p.c[2] + p.n[2] * OFF - z - (uz * w) / 2;
    const row = (b: number) => this.open(q, x, y, z, ox + vx * b, oy + vy * b, oz + vz * b, ux * w, uy * w, uz * w);
    q.seen = row(0);
    for (let j = 0; j <= rows && !q.seen; j++) q.seen = row((j / rows - 0.5) * h);
    return q.seen;
  }
}

const EDGE = 0.03;
let kept = new Float64Array(32), next = new Float64Array(32);

export function inView(p: Pane, view: THREE.Frustum) {
  const w = p.w / 2 + EDGE, h = p.h / 2 + EDGE;
  kept[0] = -w; kept[1] = -h; kept[2] = w; kept[3] = -h; kept[4] = w; kept[5] = h; kept[6] = -w; kept[7] = h;
  let n = 4;
  for (const { normal, constant } of view.planes) {
    const a = normal.x * p.u[0] + normal.y * p.u[1] + normal.z * p.u[2], b = normal.x * p.v[0] + normal.y * p.v[1] + normal.z * p.v[2];
    const c = normal.x * p.c[0] + normal.y * p.c[1] + normal.z * p.c[2] + constant + EDGE * Math.abs(normal.x * p.n[0] + normal.y * p.n[1] + normal.z * p.n[2]);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = kept[i * 2], y0 = kept[i * 2 + 1], x1 = kept[j * 2], y1 = kept[j * 2 + 1];
      const d0 = a * x0 + b * y0 + c, d1 = a * x1 + b * y1 + c;
      if (d0 >= 0) { next[m * 2] = x0; next[m * 2 + 1] = y0; m++; }
      if ((d0 >= 0) !== (d1 >= 0)) {
        const t = d0 / (d0 - d1);
        next[m * 2] = x0 + (x1 - x0) * t; next[m * 2 + 1] = y0 + (y1 - y0) * t; m++;
      }
    }
    if (!m) return false;
    const swap = kept; kept = next; next = swap; n = m;
  }
  return true;
}
