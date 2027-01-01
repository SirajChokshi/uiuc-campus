
import { lampAt } from './islands.ts';

const S = 19;
export const G = 0.03;
export const SHEET = 1, OTHER = 2, LIGHT = 3, GLASS = 4;

export class Plan {
  readonly nx: number; readonly nz: number; readonly d: Float32Array; readonly tag: Uint8Array; readonly x0: number; readonly z0: number;
  private c0 = 0; private c1: number; private s0 = 1; private s1 = 0;

  constructor(x0: number, x1: number, z0: number, z1: number) {
    this.x0 = x0; this.z0 = z0; this.nx = Math.ceil((x1 - x0) / G); this.nz = Math.ceil((z1 - z0) / G);
    this.d = new Float32Array(this.nx * this.nz).fill(-9); this.tag = new Uint8Array(this.nx * this.nz);
    this.c1 = this.nx - 1;
  }
  col(x: number) { return Math.floor((x - this.x0) / G); }
  only(c0: number, c1: number) { this.c0 = Math.max(0, c0); this.c1 = Math.min(this.nx - 1, c1); this.s0 = 1; this.s1 = 0; }
  except(c0: number, c1: number) { this.c0 = 0; this.c1 = this.nx - 1; this.s0 = c0; this.s1 = c1; }

  kind(x: number, z: number) {
    const i = Math.floor((x - this.x0) / G), j = Math.floor((z - this.z0) / G);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? 0 : this.tag[j * this.nx + i];
  }
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / G), j = Math.floor((z - this.z0) / G);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -9 : this.d[j * this.nx + i];
  }

  addAll(b: Float32Array, I: ArrayLike<number>, tris: number[], from = 0, to = tris.length) {
    for (let n = from; n < to; n++) { const t = tris[n]; this.add(b, I[t] * S, I[t + 1] * S, I[t + 2] * S, 0); }
  }
  addBody(b: Float32Array, I: ArrayLike<number>, tri: Int32Array, from: number, to: number) {
    const xa = this.x0 + this.c0 * G - 1e-6, xb = this.x0 + (this.c1 + 1) * G + 1e-6;
    for (let n = from; n < to; n++) {
      const t = tri[n], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S, x = b[A];
      if (x < xa) { if (b[B] < xa && b[C] < xa) continue; } else if (x > xb && b[B] > xb && b[C] > xb) continue;
      this.add(b, A, B, C, lampAt(b, A) ? LIGHT : b[A + 11] > 0.5 ? SHEET : OTHER);
    }
  }
  addGlass(b: Float32Array, I: ArrayLike<number>, foot: number, sg: number) {
    for (let t = 0; t < I.length; t += 3) { const A = I[t] * S; if ((b[A + 2] - foot) * sg > -0.2) this.add(b, A, I[t + 1] * S, I[t + 2] * S, GLASS); }
  }

  private add(b: Float32Array, A: number, B: number, C: number, tag: number) {
    const { nx, nz, d, x0, z0, s0, s1 } = this, tags = this.tag;
    const ax = (b[A] - x0) / G, bx = (b[B] - x0) / G, cx = (b[C] - x0) / G, az = (b[A + 2] - z0) / G, bz = (b[B + 2] - z0) / G, cz = (b[C + 2] - z0) / G;
    const ex = bx - ax, ez = bz - az, fx = cx - ax, fz = cz - az, det = ex * fz - fx * ez;
    if (Math.abs(det) < 1e-9) return;
    let i0 = Math.max(this.c0, Math.floor(Math.min(ax, bx, cx)));
    const i1 = Math.min(this.c1, Math.floor(Math.max(ax, bx, cx)));
    if (i0 >= s0 && i0 <= s1) i0 = s1 + 1;
    if (i0 > i1) return;
    const j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    const ay = b[A + 1], ey = b[B + 1] - ay, fy = b[C + 1] - ay;
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= j1; j++) {
      const pz = j + 0.5 - az, pu = fx * pz, pw = ex * pz, row = j * nx;
      for (let i = i0; i <= i1; i++) {
        if (i === s0 && s0 <= s1) { i = s1; continue; }
        const px = i + 0.5 - ax, u = (px * fz - pu) / det;
        if (u < -0.02) continue;
        const w = (pw - px * ez) / det;
        if (w < -0.02 || u + w > 1.02) continue;
        const y = ay + ey * u + fy * w;
        if (y > d[row + i]) { d[row + i] = y; tags[row + i] = tag; }
      }
    }
  }
}
