import type { MeshBuf } from '../../../mesh.ts';
import { inMass, type Mass } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import type { RoofPlan } from '../../../roof.ts';
import { untilSpent } from '../../../spent.ts';

type Keep = (x: number, y: number, z: number) => boolean;
const NONE_F = new Float32Array(0), NONE_I = new Uint32Array(0), NONE_C = new Int32Array(0), NONE_S = new Uint8Array(0);

let span = new Int32Array(4 * 4096), pick = new Int32Array(4096);

export class Clutter {
  private f: Float32Array;
  private idx: Uint32Array;
  private i0: number;
  private i1: number;
  private keep: Keep | null;
  private later = false;
  private below = Infinity;
  private minX = -Infinity; private maxX = Infinity; private minZ = -Infinity; private maxZ = Infinity;
  private from: Clutter | null = null;
  private ready = false;
  private x0 = 0; private z0 = 0; private w = 0; private h = 0;
  private start = NONE_C;
  private items = NONE_C;
  private list = NONE_C;
  private state = NONE_S;

  constructor(m: MeshBuf, i0: number, i1: number, keep: Keep) {
    this.f = m.f; this.idx = m.idx; this.i0 = i0; this.i1 = i1; this.keep = keep;
    untilSpent(m, () => { this.f = NONE_F; this.idx = NONE_I; this.start = this.items = this.list = NONE_C; this.state = NONE_S; this.keep = this.from = null; this.w = this.h = 0; this.ready = true; });
  }

  static under(m: MeshBuf, i0: number, i1: number, y: number) {
    const c = new Clutter(m, i0, i1, () => true);
    c.below = y; c.keep = null;
    return c;
  }

  static over(m: MeshBuf, i0: number, i1: number, q: Mass, R: RoofPlan, from?: Clutter) {
    const c = new Clutter(m, i0, i1, (x, y, z) => y > R.heightAt(x, z) + 0.08 && inMass(q, x, z));
    c.later = R.faces.length > 0 || !!R.grid;
    c.minX = q.box.minX; c.maxX = q.box.maxX; c.minZ = q.box.minZ; c.maxZ = q.box.maxZ;
    if (from?.ready && from.keep && from.i0 === i0 && from.i1 <= i1 && (from.i1 - i0) % 3 === 0) { c.from = from; c.later = from.later; }
    return c;
  }

  private sort() {
    this.ready = true;
    const f = this.f, I = this.idx, i0 = this.i0, i1 = this.i1, n = Math.max(0, Math.ceil((i1 - i0) / 3));
    if (pick.length < n) { pick = new Int32Array(n * 2); span = new Int32Array(n * 8); }
    const { below, minX, maxX, minZ, maxZ, later, keep, from } = this;
    let X0 = Infinity, Z0 = Infinity, X1 = -Infinity, Z1 = -Infinity, total = 0, count = 0;
    let old = 0;
    const olds = from ? from.list : NONE_C, resume = from ? from.i1 : i0;
    for (let i = i0; i < i1;) {
      let known = false;
      if (i < resume) {
        if (old < olds.length) { i = olds[old++]; known = true; } else { i = resume; continue; }
      }
      const a = I[i] * 10, b = I[i + 1] * 10, c = I[i + 2] * 10;
      const ax = f[a], bx = f[b], cx = f[c], az = f[a + 2], bz = f[b + 2], cz = f[c + 2];
      const at = i;
      i += 3;
      if (!known) {
        const y = (f[a + 1] + f[b + 1] + f[c + 1]) / 3;
        if (!(y < below)) continue;
        if (keep) {
          const x = (ax + bx + cx) / 3, z = (az + bz + cz) / 3;
          if (!(x >= minX && x <= maxX && z >= minZ && z <= maxZ) || (!later && !keep(x, y, z))) continue;
        }
      }
      const x0 = Math.floor(Math.min(ax, bx, cx) / 2), x1 = Math.floor(Math.max(ax, bx, cx) / 2), z0 = Math.floor(Math.min(az, bz, cz) / 2), z1 = Math.floor(Math.max(az, bz, cz) / 2);
      const cells = (x1 - x0 + 1) * (z1 - z0 + 1);
      if (!(cells <= 400)) continue;
      const k = count * 4;
      span[k] = x0; span[k + 1] = z0; span[k + 2] = x1; span[k + 3] = z1; pick[count++] = at;
      if (x0 < X0) X0 = x0; if (z0 < Z0) Z0 = z0; if (x1 > X1) X1 = x1; if (z1 > Z1) Z1 = z1;
      total += cells;
    }
    this.from = null;
    this.list = pick.slice(0, count);
    if (later) this.state = new Uint8Array(n);
    if (!total) return;
    const w = X1 - X0 + 1, h = Z1 - Z0 + 1, start = new Int32Array(w * h + 1), items = new Int32Array(total);
    for (let t = 0, k = 0; t < count; t++, k += 4) for (let x = span[k]; x <= span[k + 2]; x++) for (let z = span[k + 1]; z <= span[k + 3]; z++) start[(x - X0) * h + z - Z0 + 1]++;
    for (let c = 0; c < w * h; c++) start[c + 1] += start[c];
    for (let t = 0, k = 0; t < count; t++, k += 4) for (let x = span[k]; x <= span[k + 2]; x++) for (let z = span[k + 1]; z <= span[k + 3]; z++) items[start[(x - X0) * h + z - Z0]++] = pick[t];
    for (let c = w * h; c > 0; c--) start[c] = start[c - 1];
    start[0] = 0;
    this.x0 = X0; this.z0 = Z0; this.w = w; this.h = h; this.start = start; this.items = items;
  }

  private kept(i: number) {
    if (!this.later) return true;
    const t = (i - this.i0) / 3, s = this.state[t];
    if (s) return s === 1;
    const f = this.f, I = this.idx, a = I[i] * 10, b = I[i + 1] * 10, c = I[i + 2] * 10;
    const yes = this.keep!((f[a] + f[b] + f[c]) / 3, (f[a + 1] + f[b + 1] + f[c + 1]) / 3, (f[a + 2] + f[b + 2] + f[c + 2]) / 3);
    this.state[t] = yes ? 1 : 2;
    return yes;
  }

  covers(x: number, z: number, r: number) {
    if (!this.ready) this.sort();
    if (!this.w) return false;
    const f = this.f, I = this.idx, S = this.start, T = this.items, h = this.h;
    const cx0 = Math.max(Math.floor((x - r) / 2), this.x0), cx1 = Math.min(Math.floor((x + r) / 2), this.x0 + this.w - 1);
    const cz0 = Math.max(Math.floor((z - r) / 2), this.z0), cz1 = Math.min(Math.floor((z + r) / 2), this.z0 + h - 1);
    if (!(cz0 <= cz1)) return false;
    for (let gx = cx0; gx <= cx1; gx++) {
      const col = (gx - this.x0) * h - this.z0;
      for (let p = S[col + cz0], end = S[col + cz1 + 1]; p < end; p++) {
        const i = T[p], a = I[i] * 10, b = I[i + 1] * 10, c = I[i + 2] * 10;
        const ax = f[a], az = f[a + 2], bx = f[b], bz = f[b + 2], cx = f[c], cz = f[c + 2];
        if (x + r < Math.min(ax, bx, cx) || x - r > Math.max(ax, bx, cx) || z + r < Math.min(az, bz, cz) || z - r > Math.max(az, bz, cz)) continue;
        const c1 = (bx - ax) * (z - az) - (bz - az) * (x - ax), c2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), c3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
        if (((c1 > 0 && c2 > 0 && c3 > 0) || (c1 < 0 && c2 < 0 && c3 < 0) || seg(x, z, ax, az, bx, bz) < r * r || seg(x, z, bx, bz, cx, cz) < r * r || seg(x, z, cx, cz, ax, az) < r * r) && this.kept(i)) return true;
      }
    }
    return false;
  }

  blocks(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.ready) this.sort();
    if (!this.w) return false;
    const f = this.f, I = this.idx, S = this.start, T = this.items, h = this.h, ex = e.a[0], ez = e.a[1];
    const xa = ex + e.tx * s0, xb = ex + e.tx * s1, xc = xa + e.nx * o1, xd = xb + e.nx * o1;
    const za = ez + e.tz * s0, zb = ez + e.tz * s1, zc = za + e.nz * o1, zd = zb + e.nz * o1;
    const cx0 = Math.max(Math.floor(Math.min(xa, xb, xc, xd) / 2), this.x0), cx1 = Math.min(Math.floor(Math.max(xa, xb, xc, xd) / 2), this.x0 + this.w - 1);
    const cz0 = Math.max(Math.floor(Math.min(za, zb, zc, zd) / 2), this.z0), cz1 = Math.min(Math.floor(Math.max(za, zb, zc, zd) / 2), this.z0 + h - 1);
    if (!(cz0 <= cz1)) return false;
    for (let gx = cx0; gx <= cx1; gx++) {
      const col = (gx - this.x0) * h - this.z0;
      for (let p = S[col + cz0], end = S[col + cz1 + 1]; p < end; p++) {
        const i = T[p], a = I[i] * 10, b = I[i + 1] * 10, c = I[i + 2] * 10;
        const ya = f[a + 1], yb = f[b + 1], yc = f[c + 1];
        if (!(Math.max(ya, yb, yc) > y0 && Math.min(ya, yb, yc) < y1)) continue;
        const dxa = f[a] - ex, dza = f[a + 2] - ez, dxb = f[b] - ex, dzb = f[b + 2] - ez, dxc = f[c] - ex, dzc = f[c + 2] - ez;
        const oa = dxa * e.nx + dza * e.nz, ob = dxb * e.nx + dzb * e.nz, oc = dxc * e.nx + dzc * e.nz;
        if (!(Math.max(oa, ob, oc) > o0 && Math.min(oa, ob, oc) < o1)) continue;
        const sa = dxa * e.tx + dza * e.tz, sb = dxb * e.tx + dzb * e.tz, sc = dxc * e.tx + dzc * e.tz;
        if (Math.max(sa, sb, sc) > s0 && Math.min(sa, sb, sc) < s1 && this.kept(i)) return true;
      }
    }
    return false;
  }
}

function seg(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
}
