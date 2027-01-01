
import type { Grid } from '../../../hifi-field.ts';

export type RGB = [number, number, number];

export interface Opening { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }
export interface Floor { G: Grid; open: Uint8Array; room: Int16Array; day: Float32Array;   space: ArrayLike<number> }
export interface Pane extends Opening { zone: number; area: number }

export const STRIDE = 6;
const lumAt = (a: Float32Array, k: number) => a[k * 3] * 0.2126 + a[k * 3 + 1] * 0.7152 + a[k * 3 + 2] * 0.0722;

const BLEND = 2.5;

export class SkyFloor {
  readonly panes: Pane[] = [];
  readonly zones: number;
  readonly zone: Int16Array;
  readonly other: Int16Array; readonly blend: Float32Array;
  readonly depth: Float32Array;
  readonly day: Float32Array;
  private mixOf: Float32Array;
  readonly out: Float32Array;

  constructor(f: Floor, openings: Opening[]) {
    const G = f.G, n = G.n, R = f.space.length;
    const found: (Pane & { room: number })[] = [];
    for (const o of openings) {
      if (o.w <= 0 || o.h <= 0) continue;
      for (let t = 0.2; t < 1.6; t += 0.15) {
        const k = G.at(o.x + o.nx * t, o.z + o.nz * t);
        if (k >= 0 && f.open[k] && f.room[k] >= 0) { found.push({ ...o, room: f.room[k], zone: f.space[f.room[k]], area: Math.min(8, o.w * o.h) }); break; }
      }
    }
    const mixed = new Set(found.filter((p) => found.some((q) => q.zone === p.zone && q.room !== p.room && p.nx * q.nx + p.nz * q.nz < 0.7)).map((p) => p.zone));
    const part = Int16Array.from(f.space, (s, r) => (mixed.has(s) ? r : s));
    const Z = (this.zones = R);
    this.panes.push(...found.map(({ room, ...p }) => ({ ...p, zone: part[room] })));

    const zone = (this.zone = new Int16Array(n).fill(-1)), count = new Float32Array(Z), edge: number[] = [];
    const cx = new Float64Array(Z), cz = new Float64Array(Z), whole = new Int16Array(Z).fill(-1);
    this.out = new Float32Array(Z * STRIDE); this.day = new Float32Array(Z);
    for (let k = 0; k < n; k++) if (f.open[k] && f.room[k] >= 0) {
      const z = (zone[k] = part[f.room[k]]);
      whole[z] = f.space[f.room[k]];
      this.day[z] += lumAt(f.day, k); count[z]++; cx[z] += G.cx(k); cz[z] += G.cz(k); edge.push(k);
    }
    for (let z = 0; z < Z; z++) if (count[z]) { this.day[z] /= count[z]; cx[z] /= count[z]; cz[z] /= count[z]; }

    const P = this.panes.length, M = (this.mixOf = new Float32Array(Z * P));
    let known = new Uint8Array(Z);
    for (let z = 0; z < Z; z++) {
      if (!count[z]) continue;
      let t = 0;
      this.panes.forEach((p, i) => {
        if (whole[p.zone] !== whole[z]) return;
        const w = mixed.has(whole[z]) ? p.area / (1 + ((p.x - cx[z]) ** 2 + (p.z - cz[z]) ** 2) / 16) : p.area;
        M[z * P + i] = w; t += w;
      });
      if (t) { for (let i = 0; i < P; i++) M[z * P + i] /= t; known[z] = 1; }
    }

    const link = new Float32Array(Z * Z), seam: number[] = [];
    for (const k of edge) for (const o of [1, G.nx]) {
      const a = zone[k], b = k + o < n ? zone[k + o] : -1;
      if (b < 0 || a === b) continue;
      link[a * Z + b]++; link[b * Z + a]++;
      if (whole[a] === whole[b]) seam.push(k, k + o);
    }
    for (let hop = 0; hop < 3; hop++) {
      const next = known.slice();
      for (let z = 0; z < Z; z++) {
        if (known[z]) continue;
        let w = 0;
        for (let q = 0; q < Z; q++) if (known[q] && link[z * Z + q]) { const l = link[z * Z + q]; w += l; for (let i = 0; i < P; i++) M[z * P + i] += M[q * P + i] * l; }
        if (w) { for (let i = 0; i < P; i++) M[z * P + i] /= w; next[z] = 1; }
      }
      known = next;
    }

    this.other = new Int16Array(n).fill(-1); this.blend = new Float32Array(n);
    const steps = Math.max(1, Math.round(BLEND / G.cell));
    let front: number[] = [];
    for (let j = 0; j < seam.length; j += 2) { const a = seam[j], b = seam[j + 1]; this.other[a] = zone[b]; this.other[b] = zone[a]; front.push(a, b); }
    for (let d = 0; d < steps && front.length; d++) {
      const next: number[] = [];
      for (const k of front) {
        this.blend[k] = 0.5 * (1 - (d + 0.5) / steps);
        for (const o of [1, -1, G.nx, -G.nx]) { const q = k + o; if (q >= 0 && q < n && zone[q] === zone[k] && this.other[q] < 0) { this.other[q] = this.other[k]; next.push(q); } }
      }
      front = next;
    }

    this.depth = new Float32Array(n);
    const mid = new Float64Array(Z), lit = new Float64Array(Z);
    for (const k of edge) {
      const w = whole[zone[k]], x = G.cx(k), y = G.cz(k);
      let near = 0;
      for (const p of found) {
        if (p.zone !== w) continue;
        const dx = x - p.x, dz = y - p.z, along = Math.max(0, Math.abs(dz * p.nx - dx * p.nz) - p.w / 2), off = dx * p.nx + dz * p.nz;
        const reach = 2.2 + 0.6 * Math.sqrt(p.area);
        near = Math.max(near, 1 / (1 + (along * along + off * off) / (reach * reach)));
      }
      if (near > 0) { this.depth[k] = near; mid[w] += near * lumAt(f.day, k); lit[w] += lumAt(f.day, k); }
    }
    for (const k of edge) {
      const w = whole[zone[k]];
      if (this.depth[k] > 0 && lit[w] > 0) this.depth[k] = Math.max(-1, Math.min(1, (mid[w] / lit[w] - this.depth[k]) * 4));
      else this.depth[k] = 0;
    }

    front = edge;
    for (let pass = 0; pass < 6 && front.length; pass++) {
      const next: number[] = [];
      for (const k of front) for (const o of [1, -1, G.nx, -G.nx]) {
        const q = k + o;
        if (q >= 0 && q < n && zone[q] < 0) { zone[q] = zone[k]; this.other[q] = this.other[k]; this.blend[q] = this.blend[k]; this.depth[q] = this.depth[k]; next.push(q); }
      }
      front = next;
    }
  }

  relight(sky: RGB[], sunny: ArrayLike<number>, rest: RGB) {
    const P = this.panes.length, O = this.out;
    O.fill(0);
    for (let z = 0; z < this.zones; z++) {
      const o = z * STRIDE;
      let t = 0, all = 0;
      for (let i = 0; i < P; i++) {
        const w = this.mixOf[z * P + i]; if (!w) continue;
        t += w;
        for (let c = 0; c < 3; c++) O[o + c] += sky[i][c] * w;
        const k = w * (1 + 2 * sunny[i]);
        O[o + 3] -= this.panes[i].nx * k; O[o + 4] -= this.panes[i].nz * k; all += k;
        O[o + 5] += sunny[i] * w;
      }
      if (t < 0.5) { O.set(rest, o); O[o + 3] = O[o + 4] = 0; }
      else { O[o + 3] /= all; O[o + 4] /= all; }
    }
  }
}
