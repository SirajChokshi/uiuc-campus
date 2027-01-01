import type { Zone } from '../../areas.ts';
import type { Model } from '../../model.ts';
import { B_SOFT } from '../../build-roads.ts';
import { L } from '../../surfaces.ts';
import { noise } from '../../util.ts';
import type { Sink } from '../types.ts';
import { COVER, FRINGE, MIX_RIPRAP, vert } from './shared.ts';

export const grassTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

const F = 12, UP = [0, 1, 0];
const LOOSE = new Set([L.grass, L.gravel, L.dirt]);

export class Sheet {
  rows: number; cols: number;
  d: Float64Array;
  raised = 0;
  constructor(rows: number, cols: number) {
    this.rows = rows; this.cols = cols;
    this.d = new Float64Array(rows * cols * F);
  }
  set(i: number, j: number, x: number, y: number, z: number, u: number, v: number, a: number, b: number, cover: number, light: number, tx = 0, tz = 0, settle = 1) {
    const o = (i * this.cols + j) * F, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = u; d[o + 4] = v; d[o + 5] = a; d[o + 6] = b;
    d[o + 7] = Math.max(cover, Math.min(1, Math.max(a, b) * 1.15)); d[o + 8] = light; d[o + 9] = tx; d[o + 10] = tz; d[o + 11] = settle;
  }

  emit(o: Sink, M: Model, mix: number, r0: number, r1: number, toward: (i: number) => ArrayLike<number>) {
    const { d, cols, rows } = this, N = rows * cols, nor = new Float32Array(N * 3);
    for (let i = Math.max(0, r0); i <= Math.min(rows - 1, r1); i++) {
      const T = toward(i);
      for (let j = 0; j < cols; j++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(rows - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(cols - 1, j + 1);
        const A = (i0 * cols + j) * F, B = (i1 * cols + j) * F, C = (i * cols + j0) * F, D = (i * cols + j1) * F;
        const ux = d[B] - d[A], uy = d[B + 1] - d[A + 1], uz = d[B + 2] - d[A + 2], vx = d[D] - d[C], vy = d[D + 1] - d[C + 1], vz = d[D + 2] - d[C + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-8) { nx = 0; ny = 1; nz = 0; l = 1; }
        if (nx * T[0] + ny * T[1] + nz * T[2] < 0) l = -l;
        nx /= l; ny /= l; nz /= l;
        const n = i * cols + j, k = n * F, rim = d[k + 11];
        if (rim > 0) { const t = M.t.flat ? UP : M.t.normal(d[k], d[k + 2]); nx += (t[0] - nx) * rim; ny += (t[1] - ny) * rim; nz += (t[2] - nz) * rim; }
        nx += d[k + 9]; nz += d[k + 10];
        l = Math.hypot(nx, ny, nz) || 1;
        nor[n * 3] = nx / l; nor[n * 3 + 1] = ny / l; nor[n * 3 + 2] = nz / l;
      }
    }
    const core = o.own(COVER), g = o.world.g, mixed = o.lod === 0 && o.quality !== 'low';
    const made = [new Int32Array(N).fill(-1), new Int32Array(N).fill(-1)];
    const under = new Int32Array(N).fill(-1), underCode = new Float64Array(N);
    const at = (which: number, k: number) => {
      if (made[which][k] >= 0) return made[which][k];
      const p = k * F, q = k * 3;
      return (made[which][k] = vert(which ? o.own(FRINGE) : core, d[p], d[p + 1], d[p + 2], nor[q], nor[q + 1], nor[q + 2], d[p + 3], d[p + 4], mix, d[p + 5], d[p + 6], d[p + 7], d[p + 8]));
    };
    const base = (layer: number, tint: number, k: number) => {
      const code = layer * 16777216 + tint;
      if (under[k] >= 0 && underCode[k] === code) return under[k];
      const p = k * F, q = k * 3, x = d[p], z = d[p + 2];
      g.use(layer, tint, Math.min(1.15, d[p + 8]), B_SOFT);
      underCode[k] = code;
      return (under[k] = g.v(x, d[p + 1], z, nor[q], nor[q + 1], nor[q + 2], x, z));
    };
    let zone: Zone | undefined, row = -1;
    for (let i = r0; i < r1; i++) {
      const T = toward(i);
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j, b = a + cols, c = b + 1, e = a + 1;
        const A = a * F, B = b * F, C = c * F, E = e * F;
        const ux = d[C] - d[A], uy = d[C + 1] - d[A + 1], uz = d[C + 2] - d[A + 2], vx = d[E] - d[B], vy = d[E + 1] - d[B + 1], vz = d[E + 2] - d[B + 2];
        const s = (uy * vz - uz * vy) * T[0] + (uz * vx - ux * vz) * T[1] + (ux * vy - uy * vx) * T[2];
        if (Math.abs(s) < 1e-9) continue;
        const quad = (m: { idx: number[] }, w: number, x: number, y: number, z: number) => { if (s > 0) m.idx.push(w, x, y, w, y, z); else m.idx.push(w, y, x, w, z, y); };
        const mine = (which: number) => quad(which ? o.own(FRINGE) : core, at(which, a), at(which, b), at(which, c), at(which, e));
        const sum = (f: number) => (d[A + f] + d[B + f] + d[C + f] + d[E + f]) / 4;
        const ground = (layer = -1) => {
          let tint = 0xffffff;
          if (layer < 0 || layer === L.grass) {
            if (row !== i) { row = i; const f = (i * cols + Math.max(0, this.raised)) * F; zone = M.zones.at(d[f], d[f + 2]); }
            const own = zone && !zone.water && LOOSE.has(zone.s.layer) ? zone.s : undefined;
            if (layer < 0) { layer = own?.layer ?? L.grass; tint = own?.tint ?? 0xffffff; } else if (own?.layer === layer) tint = own.tint;
          }
          quad(g, base(layer, tint, a), base(layer, tint, b), base(layer, tint, c), base(layer, tint, e));
        };
        const up = j < this.raised;
        if (o.quality === 'low') {
          if (!up) continue;
          const gravel = mix === MIX_RIPRAP ? Math.max(sum(5), sum(6)) : sum(6);
          ground(gravel > 0.5 ? L.gravel : mix !== MIX_RIPRAP && sum(5) > 0.55 ? L.dirt : -1);
          continue;
        }
        const lo = Math.min(d[A + 7], d[B + 7], d[C + 7], d[E + 7]);
        if (!mixed) { if (sum(7) >= 0.5) mine(0); else if (up) ground(); continue; }
        if (lo >= 0.999) { mine(0); continue; }
        if (up) ground();
        if (Math.max(d[A + 7], d[B + 7], d[C + 7], d[E + 7]) > 0.1) mine(1);
      }
    }
  }
}
