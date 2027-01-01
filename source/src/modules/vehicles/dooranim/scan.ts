import type * as THREE from 'three';
import type { Part } from '../model.ts';
import { pace, type Steps } from './steps.ts';

export const S = 19;
export const bufOf = (g: THREE.BufferGeometry) => (g.attributes.position as THREE.InterleavedBufferAttribute).data.array as Float32Array;
export const idxOf = (g: THREE.BufferGeometry) => g.index!.array as Uint16Array | Uint32Array;
export const GLAZED = 1, PAINTED = 2;

export class Skin2D {
  readonly nz: number; readonly ny: number;
  readonly d: Float32Array; readonly tag: Uint8Array;
  readonly z0: number; readonly y0: number; readonly c: number;
  readonly near: number[][] = [];
  private scratch: number[] = [];

  private constructor(z0: number, z1: number, y0: number, y1: number, c = 0.025) {
    this.z0 = z0; this.y0 = y0; this.c = c;
    const nz = (this.nz = Math.ceil((z1 - z0) / c)), ny = (this.ny = Math.ceil((y1 - y0) / c));
    this.d = new Float32Array(nz * ny).fill(-1); this.tag = new Uint8Array(nz * ny);
  }

  static *of(parts: Part[], side: number, z0: number, z1: number, y0: number, y1: number, inner: number, accept: (b: Float32Array, o: number) => boolean): Steps<Skin2D> {
    const k = new Skin2D(z0, z1, y0, y1);
    for (const p of parts) {
      const list: number[] = [], N = idxOf(p.geo).length;
      k.near.push(list);
      for (let t = 0; t < N;) { t = k.scan(p, list, t, pace(3000), side, z1, y1, inner, accept); yield; }
    }
    return k;
  }

  private scan(p: Part, list: number[], t: number, budget: number, side: number, z1: number, y1: number, inner: number, accept: (b: Float32Array, o: number) => boolean) {
    const { z0, y0, c, nz, ny } = this, b = bufOf(p.geo), I = idxOf(p.geo);
    for (let work = 0; t < I.length && work < budget; t += 3, work++) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      const az = b[A + 2], bz = b[B + 2], cz = b[C + 2];
      const lo = Math.min(az, bz, cz), hi = Math.max(az, bz, cz);
      if (hi < z0 || lo > z1) continue;
      const ax = b[A] * side, bx = b[B] * side, cx = b[C] * side, far = Math.max(ax, bx, cx);
      if (far < inner) continue;
      const ay = b[A + 1], by = b[B + 1], cy = b[C + 1];
      const ylo = Math.min(ay, by, cy), yhi = Math.max(ay, by, cy);
      if (yhi < y0 || ylo > y1 || !accept(b, A)) continue;
      list.push(t);
      const tag = p.glass || (b[A + 9] < 0.08 && b[A + 11] < 1.5 && b[A + 6] < 0.05 && !p.skin) ? GLAZED : b[A + 11] > 1.5 ? PAINTED : 0;
      const i0 = Math.max(0, Math.floor((lo - z0) / c)), i1 = Math.min(nz - 1, Math.floor((hi - z0) / c));
      const j0 = Math.max(0, Math.floor((ylo - y0) / c)), j1 = Math.min(ny - 1, Math.floor((yhi - y0) / c));
      if (i0 === i1 && j0 === j1) { this.put(j0 * nz + i0, far, tag); continue; }
      const det = (bz - az) * (cy - ay) - (cz - az) * (by - ay);
      if (Math.abs(det) < 1e-10) continue;
      work += (i1 - i0 + 1) * (j1 - j0 + 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const pz = z0 + (i + 0.5) * c - az, py = y0 + (j + 0.5) * c - ay;
        const u = (pz * (cy - ay) - (cz - az) * py) / det, w = ((bz - az) * py - pz * (by - ay)) / det;
        if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
        this.put(j * nz + i, ax + (bx - ax) * u + (cx - ax) * w, tag);
      }
    }
    return t;
  }
  private put(k: number, x: number, tag: number) { if (x > this.d[k]) { this.d[k] = x; this.tag[k] = tag; } }
  private i(z: number) { return Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.c))); }
  private j(y: number) { return Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.y0) / this.c))); }
  at(z: number, y: number) { return this.d[this.j(y) * this.nz + this.i(z)]; }
  bare(z: number, y: number) { const q = this.j(y) * this.nz + this.i(z); return this.d[q] > 0 && !this.tag[q]; }
  glazed(z: number, y: number) { return this.tag[this.j(y) * this.nz + this.i(z)] === GLAZED; }
  row(y: number, za: number, zb: number, q = 0.5) {
    const out = this.scratch, j = this.j(y); let n = 0;
    out.length = 0;
    for (let i = this.i(za); i <= this.i(zb); i++, n++) if (this.d[j * this.nz + i] > 0) out.push(this.d[j * this.nz + i]);
    if (out.length < n / 2) return -1;
    out.sort((a, b) => a - b);
    return out[Math.min(out.length - 1, Math.floor(out.length * q))];
  }
  share(y: number, za: number, zb: number, tag = GLAZED) {
    let k = 0, n = 0; const j = this.j(y);
    for (let i = this.i(za); i <= this.i(zb); i++, n++) if (this.tag[j * this.nz + i] === tag) k++;
    return k / Math.max(1, n);
  }
  column(z: number, ya: number, yb: number) {
    let k = 0, n = 0; const i = this.i(z);
    for (let j = this.j(ya); j <= this.j(yb); j++, n++) if (this.tag[j * this.nz + i] === GLAZED) k++;
    return k / Math.max(1, n);
  }
}
