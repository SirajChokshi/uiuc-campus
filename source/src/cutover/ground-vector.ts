
import { CellBuckets } from '../core/geo-index.ts';
import type { Terrain } from '../modules/world/terrain.ts';
import type { Columns } from './ground-codec.ts';

export const CM = 100, MM = 1000;
export const ROAD_Y = 0.035, PATH_Y = 0.025, CURB_H = 0.13, CURB_W = 0.3, RAIL_H = 0.22;
export const REACH = 1.5;

export const WALK = 0, DRIVE = 1, RAIL = 2;
export const BRIDGE = 1, SPUR0 = 2, SPUR1 = 4, CURB0 = 8, CURB1 = 16, SOLID = 32, PUBLIC = 64, BOARD = 128;
export const ST = { kind: 0, key: 1, bits: 2, rank: 3, hw: 4, t0: 5, t1: 6, w0: 7, w1: 8, v0: 9, v1: 10, prof: 11, cut0: 12, cut1: 13, gap0: 14, gap1: 15, n: 16 };
export const CO = { wa: 0, wb: 1, va: 2, vb: 3, cut: 4, far: 5, n: 6 };
export const AR = { key: 0, lift: 1, mode: 2, level: 3, n: 4 };
export const LIFT = 0, WATER = 1, SEATED = 2, FLOATS = 3;
export const OVER = 4;
export const JU = { key: 0, raised: 1, y: 2, kind: 3, bits: 4, rank: 5, n: 6 };

const CELL = 16, WIDE = 32;

export function buckets(box: Float64Array, size: number): CellBuckets {
  const c = new Int32Array(box.length);
  for (let i = 0; i < box.length; i++) c[i] = Math.floor(box[i] / size);
  const b = CellBuckets.build(c, size, 4e6);
  if (!b) throw new Error('prebuilt ground reaches too far');
  return b;
}

const metres = (v: Int32Array, k = CM) => Float64Array.from(v, (x) => x / k);
const short = (v: Int32Array, k = CM) => Float32Array.from(v, (x) => x / k);
export function offsets(counts: ArrayLike<number>) {
  const o = new Int32Array(counts.length + 1);
  for (let i = 0; i < counts.length; i++) o[i + 1] = o[i] + counts[i];
  return o;
}

export class Shapes {
  box: Float64Array;
  private xy: Float64Array; private from: Int32Array; private ring: Int32Array;
  readonly rows: (Float64Array[] | undefined)[];
  constructor(rings: Int32Array, sizes: Int32Array, xy: Int32Array) {
    const n = rings.length;
    this.xy = metres(xy); this.from = offsets(sizes); this.ring = offsets(rings);
    this.box = new Float64Array(n * 4); this.rows = new Array(n);
    for (let k = 0; k < n; k++) {
      const a = this.from[this.ring[k]] * 2, e = this.from[this.ring[k] + 1] * 2, p = this.xy;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = a; i < e; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < z0) z0 = p[i + 1]; if (p[i + 1] > z1) z1 = p[i + 1]; }
      this.box.set([x0, z0, x1, z1], k * 4);
      const total = this.from[this.ring[k + 1]] - a / 2;
      if (total > 48) this.rows[k] = this.slice(k, Math.min(256, Math.ceil(total / 6)));
    }
  }
  private slice(k: number, n: number) {
    const z0 = this.box[k * 4 + 1], h = (this.box[k * 4 + 3] - z0) / n || 1, out: number[][] = Array.from({ length: n }, () => []), p = this.xy;
    for (let r = this.ring[k]; r < this.ring[k + 1]; r++) {
      const a = this.from[r] * 2, e = this.from[r + 1] * 2;
      for (let i = a, j = e - 2; i < e; j = i, i += 2) {
        const lo = Math.max(0, Math.floor((Math.min(p[i + 1], p[j + 1]) - z0) / h)), hi = Math.min(n - 1, Math.floor((Math.max(p[i + 1], p[j + 1]) - z0) / h));
        for (let m = lo; m <= hi; m++) out[m].push(p[i], p[i + 1], p[j], p[j + 1]);
      }
    }
    return out.map((o) => Float64Array.from(o));
  }
  has(k: number, x: number, z: number) {
    const b = this.box, q = k * 4;
    if (x < b[q] || x > b[q + 2] || z < b[q + 1] || z > b[q + 3]) return false;
    let inside = false;
    const rows = this.rows[k];
    if (rows) {
      const n = rows.length, e = rows[Math.min(n - 1, Math.floor(((z - b[q + 1]) / ((b[q + 3] - b[q + 1]) || 1)) * n))];
      for (let i = 0; i < e.length; i += 4) {
        const az = e[i + 1], bz = e[i + 3];
        if (az > z !== bz > z && x < ((e[i + 2] - e[i]) * (z - az)) / (bz - az) + e[i]) inside = !inside;
      }
      return inside;
    }
    const p = this.xy;
    for (let r = this.ring[k]; r < this.ring[k + 1]; r++) {
      const a = this.from[r] * 2, e = this.from[r + 1] * 2;
      for (let i = a, j = e - 2; i < e; j = i, i += 2) {
        const az = p[i + 1], bz = p[j + 1];
        if (az > z !== bz > z && x < ((p[j] - p[i]) * (z - az)) / (bz - az) + p[i]) inside = !inside;
      }
    }
    return inside;
  }
}

export class VectorGround {
  y = 0.5; key = 0;
  road = false;
  layered = false;
  way = false;

  private t: Terrain;
  private grass: number; private concrete: number; private walk: number; private gravel: number;
  private si: Int32Array; private sf: Float32Array; private len: Float64Array;
  private seg: Float64Array; private owner: Int32Array; private segs: CellBuckets;
  private runAt: Int32Array; private run: Float32Array;
  private ju: Int32Array; private jShapes: Shapes; private js: CellBuckets;
  private co: Float32Array; private ci: Int32Array; private cxy: Float64Array; private cAt: Int32Array; private cs: Float64Array; private cBox: Float64Array; private corners: CellBuckets;
  private ar: Int32Array; private aShapes: Shapes; private areas: CellBuckets; private over: number[] = [];

  private g = 0.5; private pri = -0.5; private lowSt = -1;
  private nHigh = 0; private hy = new Float64Array(16); private hk = new Int32Array(16); private hs = new Int32Array(16);
  private s = 0.5; private d = 0.5; private off = 0.5;

  constructor({ cols: c, head }: Columns, t: Terrain) {
    this.t = t;
    const keys = head.keys as string[], k = (s: string) => keys.indexOf(s);
    this.grass = k('grass'); this.concrete = k('concrete'); this.walk = k('sidewalk'); this.gravel = k('gravel');
    const n = c.stN.length, si = (this.si = new Int32Array((n + c.juN.length) * ST.n).fill(-1));
    si.set(c.st);
    for (let k = 0; k < c.juN.length; k++) { const o = (n + k) * ST.n, j = k * JU.n; si[o] = c.ju[j + JU.kind]; si[o + ST.bits] = c.ju[j + JU.bits]; si[o + ST.rank] = c.ju[j + JU.rank]; }
    this.sf = short(c.st); this.runAt = offsets(c.runN); this.run = short(c.run);
    const xy = metres(c.stXY), at = offsets(c.stN), segs = xy.length / 2 - n;
    this.len = new Float64Array(n); this.seg = new Float64Array(segs * 6); this.owner = new Int32Array(segs);
    const box = new Float64Array(segs * 4);
    for (let i = 0, m = 0; i < n; i++) {
      const o = i * ST.n, reach = this.sf[o + ST.hw] + Math.max(this.sf[o + ST.w0], this.sf[o + ST.w1]);
      let s = 0;
      for (let p = at[i]; p + 1 < at[i + 1]; p++, m++) {
        const ax = xy[p * 2], az = xy[p * 2 + 1], bx = xy[p * 2 + 2], bz = xy[p * 2 + 3], l = Math.hypot(bx - ax, bz - az) || 1e-9, f = m * 6;
        this.seg[f] = ax; this.seg[f + 1] = az; this.seg[f + 2] = (bx - ax) / l; this.seg[f + 3] = (bz - az) / l; this.seg[f + 4] = l; this.seg[f + 5] = s;
        this.owner[m] = i; s += l;
        box[m * 4] = Math.min(ax, bx) - reach; box[m * 4 + 1] = Math.min(az, bz) - reach; box[m * 4 + 2] = Math.max(ax, bx) + reach; box[m * 4 + 3] = Math.max(az, bz) + reach;
      }
      this.len[i] = s;
    }
    this.segs = buckets(box, CELL);
    this.ju = c.ju;
    this.jShapes = new Shapes(new Int32Array(c.juN.length).fill(1), c.juN, c.juXY); this.js = buckets(this.jShapes.box, WIDE);
    this.ci = c.co; this.co = short(c.co); this.cxy = metres(c.coXY); this.cAt = offsets(c.coN); this.cs = new Float64Array(this.cxy.length / 2);
    this.cBox = new Float64Array(c.coN.length * 4);
    for (let i = 0; i < c.coN.length; i++) {
      const w = Math.max(this.co[i * CO.n], this.co[i * CO.n + 1]);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let p = this.cAt[i]; p < this.cAt[i + 1]; p++) {
        const x = this.cxy[p * 2], z = this.cxy[p * 2 + 1];
        if (p > this.cAt[i]) this.cs[p] = this.cs[p - 1] + Math.hypot(x - this.cxy[p * 2 - 2], z - this.cxy[p * 2 - 1]);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      this.cBox.set([x0 - w, z0 - w, x1 + w, z1 + w], i * 4);
    }
    this.corners = buckets(this.cBox, WIDE);
    this.ar = c.ar;
    this.aShapes = new Shapes(c.arR, c.arN, c.arXY); this.areas = buckets(this.aShapes.box, WIDE);
    for (let i = 0; i + 1 < this.areas.start.length; i++) this.areas.list.subarray(this.areas.start[i], this.areas.start[i + 1]).sort((a, b) => c.arO[a] - c.arO[b] || a - b);
    for (let i = 0; i < c.arR.length; i++) if (c.ar[i * AR.n + 2] & OVER) this.over.push(i);
  }

  get bytes() {
    let n = 0;
    const add = (o: object) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) n += v.byteLength; };
    add(this);
    for (const o of [this.segs, this.js, this.corners, this.areas, this.jShapes, this.aShapes]) add(o);
    for (const s of [this.jShapes, this.aShapes]) for (const r of s.rows) if (r) for (const v of r) n += v.byteLength;
    return n;
  }

  private along(r: number, s: number) {
    const v = this.run, a = this.runAt[r] * 2, e = this.runAt[r + 1] * 2;
    if (s <= v[a]) return v[a + 1];
    if (s >= v[e - 2]) return v[e - 1];
    let lo = a >> 1, hi = (e >> 1) - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (v[m * 2] <= s) lo = m; else hi = m; }
    const i = lo * 2, w = v[i + 2] - v[i];
    return w > 0 ? v[i + 1] + ((v[i + 3] - v[i + 1]) * (s - v[i])) / w : v[i + 3];
  }
  private cut(r: number, s: number) { return r < 0 ? 0 : this.along(r, s); }
  private gap(r: number, s: number) {
    if (r < 0) return false;
    for (let i = this.runAt[r] * 2, e = this.runAt[r + 1] * 2; i < e; i += 2) if (s > this.run[i] && s < this.run[i + 1]) return true;
    return false;
  }

  private probe(k: number, x: number, z: number, r: number) {
    const f = this.seg, o = k * 6, px = x - f[o], pz = z - f[o + 1], dx = f[o + 2], dz = f[o + 3], l = f[o + 4];
    const side = pz * dx - px * dz;
    if (side > r || side < -r) return false;
    let t = px * dx + pz * dz;
    if (t < -r || t > l + r) return false;
    t = t < 0 ? 0 : t > l ? l : t;
    const ex = px - dx * t, ez = pz - dz * t;
    this.s = f[o + 5] + t; this.off = ez * dx - ex * dz; this.d = Math.sqrt(ex * ex + ez * ez);
    return this.d <= r;
  }

  private offer(y: number, key: number, pri: number, st: number) {
    if (y - this.g > 0.8) {
      if (this.nHigh < 16) { const i = this.nHigh++; this.hy[i] = y; this.hk[i] = key; this.hs[i] = st; }
    } else if (pri > this.pri) { this.pri = pri; this.y = y; this.key = key; this.lowSt = st; }
  }

  private side(w: number, verge: number) { return w < CURB_W ? this.concrete : w < CURB_W + verge ? this.grass : this.walk; }

  private band(c: number, x: number, z: number) {
    const si = this.si, sf = this.sf, B = this.segs;
    if (c >= 0) for (let m = B.start[c], e = B.start[c + 1]; m < e; m++) {
      const k = B.list[m], i = this.owner[k], o = i * ST.n, bits = si[o + ST.bits];
      if (!(bits & (CURB0 | CURB1)) || !this.probe(k, x, z, sf[o + ST.hw] + Math.max(sf[o + ST.w0], sf[o + ST.w1]))) continue;
      const s = this.s, d = this.d;
      if (s < sf[o + ST.t0] || s > this.len[i] - sf[o + ST.t1] || Math.abs(Math.abs(this.off) - d) > 0.05) continue;
      const q = this.off > 0 ? 1 : 0, w = d - sf[o + ST.hw];
      if (!(bits & (q ? CURB1 : CURB0)) || w < 0 || w > sf[o + ST.w0 + q] || this.gap(si[o + ST.gap0 + q], s)) continue;
      const key = this.side(w, sf[o + ST.v0 + q]), prof = si[o + ST.prof];
      this.offer((prof >= 0 ? this.along(prof, s) : this.g) + ROAD_Y + CURB_H * (1 - this.cut(si[o + ST.cut0 + q], s)), key, key === this.grass ? 2.5 : 3.5, i);
      return;
    }
    const C = this.corners, n = C.cell(x, z), p = this.cxy, b = this.cBox;
    if (n < 0) return;
    for (let m = C.start[n], e = C.start[n + 1]; m < e; m++) {
      const k = C.list[m], q = k * 4;
      if (x < b[q] || x > b[q + 2] || z < b[q + 1] || z > b[q + 3]) continue;
      let best = Infinity, bs = 0, bo = 0;
      const end = this.cAt[k + 1] - 1;
      for (let j = this.cAt[k]; j < end; j++) {
        const ax = p[j * 2], az = p[j * 2 + 1], l = this.cs[j + 1] - this.cs[j] || 1e-9, dx = (p[j * 2 + 2] - ax) / l, dz = (p[j * 2 + 3] - az) / l;
        let t = (x - ax) * dx + (z - az) * dz;
        t = t < 0 ? 0 : t > l ? l : t;
        const ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.sqrt(ex * ex + ez * ez);
        if (d < best) { best = d; bs = this.cs[j] + t; bo = ez * dx - ex * dz; }
      }
      const len = this.cs[end];
      if (bo >= 0 || bs <= 0 || bs >= len) continue;
      const u = bs / len, o = k * CO.n, f = this.co;
      if (best > f[o] + (f[o + 1] - f[o]) * u) continue;
      const key = this.side(best, f[o + 2] + (f[o + 3] - f[o + 2]) * u), cut = best < 4 ? this.cut(this.ci[o + CO.cut], bs) : f[o + CO.far];
      this.offer(this.g + ROAD_Y + CURB_H * (1 - cut), key, key === this.grass ? 2.5 : 3.5, -1);
      return;
    }
  }

  at(x: number, z: number, near?: number) {
    const g = (this.g = this.t.at(x, z)), si = this.si, sf = this.sf;
    this.pri = -1; this.nHigh = 0;
    let B = this.js, c = B.cell(x, z);
    if (c >= 0) for (let m = B.start[c], e = B.start[c + 1]; m < e; m++) {
      const k = B.list[m];
      if (this.jShapes.has(k, x, z)) { const o = k * JU.n; this.offer((this.ju[o + 1] ? this.ju[o + 2] / MM : g) + ROAD_Y, this.ju[o], 5, this.len.length + k); }
    }
    B = this.segs; c = B.cell(x, z);
    if (this.pri < 5 && c >= 0) for (let m = B.start[c], e = B.start[c + 1]; m < e; m++) {
      const k = B.list[m], i = this.owner[k], o = i * ST.n;
      if (!this.probe(k, x, z, sf[o + ST.hw])) continue;
      const s = this.s, bits = si[o + ST.bits], prof = si[o + ST.prof], kind = si[o];
      let y = g;
      if (prof >= 0 && !(bits & SOLID)) {
        if (Math.abs(Math.abs(this.off) - this.d) > 0.02 && (s <= 0 || s >= this.len[i])) continue;
        y = this.along(prof, s);
      }
      if (kind === DRIVE) {
        if ((bits & SPUR0 && s < sf[o + ST.t0]) || (bits & SPUR1 && s > this.len[i] - sf[o + ST.t1])) continue;
        this.offer(y + ROAD_Y, si[o + 1], 4 + si[o + ST.rank] * 0.1, i);
      } else if (kind === RAIL) this.offer(y + (this.d < 1.6 ? RAIL_H : RAIL_H * 0.4), this.gravel, 2, i);
      else this.offer(y + PATH_Y, si[o + 1], bits & BOARD ? 3.1 : 3, i);
    }
    if (this.pri < 4) this.band(c, x, z);
    if (this.pri < 0) {
      this.y = g; this.key = this.grass; this.lowSt = -2;
      B = this.areas; c = B.cell(x, z);
      if (c >= 0) for (let m = B.start[c + 1] - 1, e = B.start[c]; m >= e; m--) {
        const k = B.list[m];
        if (!this.aShapes.has(k, x, z)) continue;
        const o = k * AR.n, mode = this.ar[o + 2] & 3;
        this.key = this.ar[o];
        this.y = mode === LIFT ? g + this.ar[o + 1] / MM : mode === SEATED ? this.ar[o + 3] / MM : mode === FLOATS ? g + 0.08 : Math.max(this.ar[o + 3] / MM, g + 0.04);
        break;
      }
    }
    this.layered = this.nHigh > 0; this.way = this.lowSt !== -2;
    if (this.over.length && this.pri >= 0) {
      const o = this.lowSt * ST.n;
      if (this.pri < 4 || (this.lowSt >= 0 && si[o + ST.rank] === 1 && si[o + ST.prof] < 0)) for (let i = 0; i < this.over.length; i++) {
        const k = this.over[i];
        if (this.aShapes.has(k, x, z)) { this.y = Math.max(this.y, g + this.ar[k * AR.n + 1] / MM); this.key = this.ar[k * AR.n]; break; }
      }
    }
    this.road = this.pri >= 4 && this.key === this.concrete && this.lowSt >= 0 && (si[this.lowSt * ST.n + ST.bits] & PUBLIC) !== 0;
    if (!this.nHigh) return this.y;
    let pick = -1, py = this.y;
    if (near === undefined) {
      for (let i = 0; i < this.nHigh; i++) if (this.hy[i] > py) { pick = i; py = this.hy[i]; }
      if (pick >= 0 && this.lowSt >= 0 && this.hs[pick] >= 0) {
        const u = this.hs[pick] * ST.n, d = this.lowSt * ST.n;
        if (si[d] === DRIVE && si[u + ST.bits] & BRIDGE && (si[u] !== DRIVE || (si[u + ST.rank] < 3 && si[d + ST.rank] >= 3))) pick = -1;
      }
    } else {
      let best = this.y <= near + REACH ? -1 : -2, by = this.y;
      for (let i = 0; i < this.nHigh; i++) {
        const y = this.hy[i];
        if (y <= near + REACH && (best === -2 || y > by)) { best = i; by = y; }
        if (y < py) { pick = i; py = y; }
      }
      if (best !== -2) pick = best;
    }
    if (pick >= 0) { this.y = this.hy[pick]; this.key = this.hk[pick]; this.road = false; this.way = true; }
    return this.y;
  }
}
