
import { pace, type Steps } from '../dooranim/steps.ts';

const S = 19, G = 0.015, NONE = -9;
const LID = 1, GAP = 2, NOTCH = 3;

interface Mesh { b: Float32Array; I: ArrayLike<number> }
interface Patch { k: number; tris: number[]; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; area: number }

class Gaps {
  readonly nx: number; readonly nz: number; readonly x0: number; readonly z0: number;
  readonly h: Float32Array; readonly kind: Uint8Array;
  constructor(p: Patch) {
    this.x0 = p.x0 - G; this.z0 = p.z0 - G;
    this.nx = Math.ceil((p.x1 - p.x0) / G) + 2; this.nz = Math.ceil((p.z1 - p.z0) / G) + 2;
    this.h = new Float32Array(this.nx * this.nz).fill(NONE); this.kind = new Uint8Array(this.nx * this.nz);
  }
  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / G), j = Math.floor((z - this.z0) / G);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  add(b: Float32Array, A: number, B: number, C: number) {
    const { nx, nz, h, kind } = this;
    const ax = (b[A] - this.x0) / G, bx = (b[B] - this.x0) / G, cx = (b[C] - this.x0) / G;
    const az = (b[A + 2] - this.z0) / G, bz = (b[B + 2] - this.z0) / G, cz = (b[C + 2] - this.z0) / G;
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx)));
    const j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5 - ax, pz = j + 0.5 - az, u = (px * (cz - az) - (cx - ax) * pz) / det, w = ((bx - ax) * pz - px * (bz - az)) / det;
      if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
      const y = b[A + 1] + (b[B + 1] - b[A + 1]) * u + (b[C + 1] - b[A + 1]) * w, q = j * nx + i;
      if (y > h[q]) { h[q] = y; kind[q] = LID; }
    }
  }
  bridge(end: number) {
    const { nx, nz, h, kind } = this, N = nx * nz;
    const fore = new Int32Array(N).fill(-1), aft = new Int32Array(N).fill(-1);
    for (let i = 0; i < nx; i++) {
      let last = -1;
      for (let j = 0; j < nz; j++) { const q = j * nx + i; fore[q] = last; if (kind[q]) last = q; }
      last = -1;
      for (let j = nz - 1; j >= 0; j--) { const q = j * nx + i; aft[q] = last; if (kind[q]) last = q; }
    }
    const wide = nx * 0.4;
    let n = 0;
    for (let j = 0; j < nz; j++) {
      let left = -1;
      for (let i = 0; i < nx; i++) {
        const q = j * nx + i;
        if (kind[q]) { left = q; continue; }
        if (left < 0) continue;
        let right = q + 1;
        while (right < (j + 1) * nx && !kind[right]) right++;
        if (right === (j + 1) * nx) break;
        for (let c = q; c < right; c++, i++) {
          const out = end > 0 ? fore[c] : aft[c], inn = end > 0 ? aft[c] : fore[c];
          if (out < 0 || (inn < 0 && right - left > wide)) continue;
          let y = h[left] + ((h[right] - h[left]) * (c - left)) / (right - left);
          if (inn >= 0) y = (y + h[fore[c]] + ((h[aft[c]] - h[fore[c]]) * (c - fore[c])) / (aft[c] - fore[c])) / 2;
          h[c] = y; kind[c] = inn < 0 ? NOTCH : GAP; n++;
        }
        i--;
      }
    }
    return n;
  }
}

export function* fillLid<P extends Patch>(meshes: Mesh[], lid: P, all: P[][], extra: P[], end: number): Steps {
  const mine = new Set(lid.tris), taken = new Set(extra), cands: P[] = [];
  for (const list of all) for (const p of list) {
    if (p.x0 < lid.x0 - 0.02 || p.x1 > lid.x1 + 0.02 || p.z0 < lid.z0 - 0.02 || p.z1 > lid.z1 + 0.02) continue;
    if (p.y1 < lid.y0 - 0.05 || p.y0 > lid.y1 + 0.1 || p.area > lid.area * 0.5) continue;
    if (taken.has(p) || (p.k === lid.k && mine.has(p.tris[0]))) continue;
    cands.push(p);
  }
  if (!cands.length) return;
  const g = new Gaps(lid), M = meshes[lid.k];
  for (let n = 0; n < lid.tris.length;) {
    const e = Math.min(lid.tris.length, n + pace(3000));
    for (; n < e; n++) { const t = lid.tris[n]; g.add(M.b, M.I[t] * S, M.I[t + 1] * S, M.I[t + 2] * S); }
    yield;
  }
  if (g.bridge(end) < 4) return;
  yield;
  let work = 0;
  for (const p of cands) {
    const { b, I } = meshes[p.k], stride = Math.max(1, Math.floor(p.tris.length / 80));
    const deep = p.z1 - p.z0 > p.x1 - p.x0;
    let total = 0, level = 0, gap = 0;
    for (let n = 0; n < p.tris.length; n += stride) {
      const t = p.tris[n], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      const ux = b[B] - b[A], uy = b[B + 1] - b[A + 1], uz = b[B + 2] - b[A + 2], vx = b[C] - b[A], vy = b[C + 1] - b[A + 1], vz = b[C + 2] - b[A + 2];
      const a = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      const q = g.cell(b[A] + (ux + vx) / 3, b[A + 2] + (uz + vz) / 3);
      total += a;
      if (q < 0 || !g.kind[q]) continue;
      const d = b[A + 1] + (uy + vy) / 3 - g.h[q];
      if (d < -0.1 || d > 0.12) continue;
      level += a;
      if (g.kind[q] === GAP || (deep && g.kind[q] === NOTCH)) gap += a;
    }
    if (level > total * 0.75 && gap > total * 0.25) extra.push(p);
    if ((work += Math.min(80, p.tris.length)) > pace(3000)) { work = 0; yield; }
  }
}
