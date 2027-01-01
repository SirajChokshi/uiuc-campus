
import { CellBuckets } from '../../core/geo-index.ts';
import { narrow, narrowList } from './hillclimb/mem-wpack-index.ts';
import type { Corner, Junction, Side, Street } from './layout.ts';
import type { Line } from './util.ts';

const FINE = 16, SLACK = 1e-6;
const PAD = 0.5;

export const WALK = 0, DRIVE = 1, RAIL = 2;
export const SEG = 7;
export const ROW = 8;
export const PROF = 1, BRIDGE = 2, SPUR0 = 4, SPUR1 = 8, CURB0 = 16, CURB1 = 32, SHARED = 64;

export class Filed<T> {
  items: T[] = [];
  cells: number[] = [];
  size: number;
  constructor(size: number) { this.size = size; }
  add(t: T, x0: number, z0: number, x1: number, z1: number) {
    const s = this.size, i0 = Math.floor(x0 / s), i1 = Math.floor(x1 / s), j0 = Math.floor(z0 / s), j1 = Math.floor(z1 / s);
    if ((i1 - i0) * (j1 - j0) > 20000) return;
    this.items.push(t); this.cells.push(i0, j0, i1, j1);
  }
}

type Covered = { st: Street; k: number };

export class GroundIndex {
  segs: CellBuckets;
  roads: CellBuckets;
  nodes: CellBuckets;
  f: Float64Array; owner: Int32Array | Uint16Array;
  at: Int32Array;
  streets: Street[]; row: Float64Array; kind: Uint8Array; bits: Uint8Array;
  rings: Junction[]; ringBox: Float64Array; ringAt: Int32Array; ringXY: Float64Array;
  corners: Corner[] = []; cornerBox: Float64Array; cornerAt: Int32Array; cornerSeg: Float64Array; cornerRow: Float64Array;
  s = 0.5; d = 0.5; off = 0.5;
  private ok = true;

  static build(streets: Street[], cov: Filed<Covered>, jn: Filed<Junction>, sideW: (s: Side) => number) { const x = new GroundIndex(streets, cov, jn, sideW); return x.ok ? x : undefined; }

  private constructor(streets: Street[], cov: Filed<Covered>, jn: Filed<Junction>, sideW: (s: Side) => number) {
    const n = cov.items.length, per = cov.size / FINE, rc = cov.cells, N = streets.length;
    this.streets = streets;
    const at = (this.at = new Int32Array(N));
    let used = 0;
    for (let i = 0; i < N; i++) { at[i] = used; used += streets[i].e.cls === 'drive' ? ROW : 1; }
    const row = (this.row = new Float64Array(used));
    this.kind = new Uint8Array(N); this.bits = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const st = streets[i], e = st.e, o = at[i], a = st.side[0], b = st.side[1];
      row[o] = e.line.len;
      if (e.cls === 'drive') {
        row[o + 1] = st.end[0].trim; row[o + 2] = st.end[1].trim; row[o + 3] = 4 + e.rank * 0.1;
        row[o + 4] = sideW(a); row[o + 5] = sideW(b); row[o + 6] = a.verge; row[o + 7] = b.verge;
      }
      this.kind[i] = e.cls === 'drive' ? DRIVE : e.cls === 'rail' ? RAIL : WALK;
      this.bits[i] = (st.prof ? PROF : 0) | (e.bridge ? BRIDGE : 0) | (st.end[0].spur ? SPUR0 : 0) | (st.end[1].spur ? SPUR1 : 0) | (a.curb ? CURB0 : 0) | (b.curb ? CURB1 : 0) | (st.shared ? SHARED : 0);
    }
    const f = (this.f = new Float64Array(n * SEG)), coarse = new Int32Array(n * 4), fine = new Int32Array(n * 4);
    this.owner = narrow(new Int32Array(n), N);
    for (let k = 0; k < n; k++) {
      const c = cov.items[k], st = c.st, si = st.e.i, q = k * 4, o = k * SEG;
      this.owner[k] = si;
      put(f, o, st.e.line, c.k);
      f[o + 6] = st.e.hw;
      const reach = st.e.hw + Math.max(sideW(st.side[0]), sideW(st.side[1])) + PAD;
      for (let m = 0; m < 4; m++) coarse[q + m] = this.kind[si] === DRIVE ? rc[q + m] : m < 2 ? 0 : -1;
      clip(fine, q, rc, q, per, f[o], f[o + 1], f[o] + f[o + 2] * f[o + 4], f[o + 1] + f[o + 3] * f[o + 4], reach);
    }

    this.rings = jn.items;
    const R = this.rings.length, jc = jn.cells, unit = jn.size / FINE;
    this.ringBox = new Float64Array(R * 4); this.ringAt = new Int32Array(R + 1);
    let pts = 0, cs = 0;
    const from: number[] = [];
    for (let k = 0; k < R; k++) {
      this.ringAt[k] = pts; pts += this.rings[k].ring.length;
      box(this.rings[k].ring, this.ringBox, k * 4);
      for (const c of this.rings[k].corners) if (c.sa.curb || c.sb.curb) { this.corners.push(c); from.push(k); cs += Math.max(0, c.line.p.length - 1); }
    }
    this.ringAt[R] = pts;
    this.ringXY = new Float64Array(pts * 2);
    const C = this.corners.length, cells = new Int32Array((R + C) * 4), b = this.ringBox;
    for (let k = 0; k < R; k++) {
      const r = this.rings[k].ring, a0 = this.ringAt[k] * 2;
      for (let i = 0; i < r.length; i++) { this.ringXY[a0 + i * 2] = r[i][0]; this.ringXY[a0 + i * 2 + 1] = r[i][1]; }
      if (r.length) clip(cells, k * 4, jc, k * 4, unit, b[k * 4], b[k * 4 + 1], b[k * 4 + 2], b[k * 4 + 3], PAD);
      else cells.set([0, 0, -1, -1], k * 4);
    }
    this.cornerBox = new Float64Array(C * 4);
    this.cornerAt = new Int32Array(C + 1); this.cornerSeg = new Float64Array(cs * 6); this.cornerRow = new Float64Array(C * 6);
    let s = 0;
    for (let k = 0; k < C; k++) {
      const c = this.corners[k], wa = sideW(c.sa), wb = sideW(c.sb), w = Math.max(wa, wb) + PAD, cb = this.cornerBox, q = k * 4;
      box(c.line.p, cb, q);
      clip(cells, (R + k) * 4, jc, from[k] * 4, unit, cb[q], cb[q + 1], cb[q + 2], cb[q + 3], w);
      cb[q] -= w; cb[q + 1] -= w; cb[q + 2] += w; cb[q + 3] += w;
      this.cornerAt[k] = s;
      for (let i = 0; i < c.line.p.length - 1; i++) put(this.cornerSeg, s++ * 6, c.line, i);
      this.cornerRow.set([c.line.len, wa, wb, c.sa.verge, c.sb.verge, c.a.end === 0 ? 0 : c.a.st.e.line.len - 0], k * 6);
    }
    this.cornerAt[C] = s;
    const segs = CellBuckets.build(fine, FINE), roads = CellBuckets.build(coarse, cov.size), nodes = CellBuckets.build(cells, FINE);
    if (!segs || !roads || !nodes) this.ok = false;
    this.segs = narrowList(segs, n)!; this.roads = narrowList(roads, n)!; this.nodes = narrowList(nodes, R + C)!;
  }

  probe(k: number, x: number, z: number) {
    const f = this.f, o = k * SEG, ax = f[o], az = f[o + 1], dx = f[o + 2], dz = f[o + 3], l = f[o + 4];
    let t = (x - ax) * dx + (z - az) * dz;
    t = t < 0 ? 0 : t > l ? l : t;
    const ex = x - (ax + dx * t), ez = z - (az + dz * t);
    this.s = f[o + 5] + t; this.off = -ex * dz + ez * dx;
    return (this.d = Math.sqrt(ex * ex + ez * ez));
  }

  far(k: number, x: number, z: number, r: number) {
    const f = this.f, o = k * SEG, px = x - f[o], pz = z - f[o + 1], dx = f[o + 2], dz = f[o + 3], l = f[o + 4];
    const side = pz * dx - px * dz;
    r += SLACK;
    if (side > r || side < -r) return true;
    const t = px * dx + pz * dz;
    return t < -r || t > l + r;
  }

  inRing(k: number, x: number, z: number) {
    const b = this.ringBox, o = k * 4;
    if (x < b[o] || x > b[o + 2] || z < b[o + 1] || z > b[o + 3]) return false;
    const p = this.ringXY, a0 = this.ringAt[k] * 2, a1 = this.ringAt[k + 1] * 2;
    let inside = false, bx = p[a1 - 2], bz = p[a1 - 1];
    for (let i = a0; i < a1; i += 2) {
      const ax = p[i], az = p[i + 1];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
      bx = ax; bz = az;
    }
    return inside;
  }

  corner(k: number, x: number, z: number) {
    const b = this.cornerBox, q = k * 4;
    if (x < b[q] || x > b[q + 2] || z < b[q + 1] || z > b[q + 3]) return false;
    const f = this.cornerSeg;
    let best = Infinity, bs = 0, bo = 0;
    for (let o = this.cornerAt[k] * 6, e = this.cornerAt[k + 1] * 6; o < e; o += 6) {
      const ax = f[o], az = f[o + 1], dx = f[o + 2], dz = f[o + 3], l = f[o + 4];
      let t = (x - ax) * dx + (z - az) * dz;
      t = t < 0 ? 0 : t > l ? l : t;
      const ex = x - (ax + dx * t), ez = z - (az + dz * t), d = Math.sqrt(ex * ex + ez * ez);
      if (d < best) { best = d; bs = f[o + 5] + t; bo = -ex * dz + ez * dx; }
    }
    this.s = bs; this.d = best; this.off = bo;
    return true;
  }
}

function put(f: Float64Array, o: number, L: Line, k: number) {
  const a = L.p[k], b = L.p[k + 1], l = L.s[k + 1] - L.s[k] || 1e-9;
  f[o] = a[0]; f[o + 1] = a[1]; f[o + 2] = (b[0] - a[0]) / l; f[o + 3] = (b[1] - a[1]) / l; f[o + 4] = l; f[o + 5] = L.s[k];
}

function box(p: readonly (readonly number[])[], out: Float64Array, o: number) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < z0) z0 = q[1]; if (q[1] > z1) z1 = q[1]; }
  out[o] = x0; out[o + 1] = z0; out[o + 2] = x1; out[o + 3] = z1;
}

function clip(out: Int32Array, o: number, rc: number[], r: number, per: number, ax: number, az: number, bx: number, bz: number, pad: number) {
  out[o] = Math.max(rc[r] * per, Math.floor((Math.min(ax, bx) - pad) / FINE));
  out[o + 1] = Math.max(rc[r + 1] * per, Math.floor((Math.min(az, bz) - pad) / FINE));
  out[o + 2] = Math.min((rc[r + 2] + 1) * per - 1, Math.floor((Math.max(ax, bx) + pad) / FINE));
  out[o + 3] = Math.min((rc[r + 3] + 1) * per - 1, Math.floor((Math.max(az, bz) + pad) / FINE));
}
