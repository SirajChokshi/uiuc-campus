
import { accent, type Extra } from './lamps.ts';
import { bakeBeams } from '../roomslamps/field.ts';
import { castShadows, daylightCurve, galleryLights, roofLight, type Grid } from '../roomlight/shape.ts';

export type P2 = [number, number];

export interface Pane {
  x: number; z: number;
  nx: number; nz: number;
  w: number; y0: number; y1: number;
  room: number;
  sky: number;
  sun: number;
  plain?: boolean;
}
export interface Lamp { x: number; z: number; y: number; hw: number; hd: number; room: number;   unseen?: boolean;   round?: boolean }
export interface Gap { x: number; z: number; nx: number; nz: number; w: number; h: number; a: number; b: number; open: boolean }
export interface Block { x: number; z: number; c: number; s: number; hw: number; hd: number; h: number; solid: number }
export interface Space {
  poly: P2[][];
  area: number;
  h: number;
  level: number;
  warm: number;
  tone: number;
  skylit: boolean;
  pool?: number;
  beam?: number;
  neutral?: boolean;
}
export interface Plan { rooms: Space[]; panes: Pane[]; lamps: Lamp[]; gaps: Gap[]; blocks: Block[];   extra?: Extra; beams?: boolean }

export const L = { day: 0, lamp: 1, room: 2, misc: 3, pick: 4, box: 5, table: 6, near: 7, beam: 8, count: 9 } as const;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const EYE = 1.1;

export function toHalf(v: number): number {
  F32[0] = v;
  const x = U32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | Math.min(0x7bff, ((e << 10) | (m >>> 13)) + ((m >>> 12) & 1));
}
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);

export function form(d: number, s: number, hw: number, hh: number, dy: number) {
  const a = Math.atan((s + hw) / d) - Math.atan((s - hw) / d), b = Math.atan((hh - dy) / d) - Math.atan((-hh - dy) / d);
  const off = s * 0.5 + Math.sign(s) * Math.max(0, Math.abs(s) - hw) * 0.5, cos = d / Math.sqrt(d * d + off * off);
  return clamp((a * b * cos) / Math.PI, 0, 1);
}

export class Field {
  readonly N: number;
  readonly cell: number;
  readonly x0: number; readonly z0: number;
  readonly w: number; readonly h: number;
  readonly plan: Plan;
  readonly out: Uint16Array;
  readonly room: Int16Array;
  private src: Int32Array;
  private layers: Float32Array[];
  private open: Uint8Array;
  private tall: Float32Array;
  private clear!: Float32Array;
  private cells: Int32Array[];
  private count: number[];
  private sunScore: Float32Array;
  private sunKey: number[] = [0, 0, 0];
  readonly paned: number;
  readonly lamped: number;
  private firstLamp: number;
  private apart = new Float32Array(0);

  constructor(plan: Plan, N: number, out?: Uint16Array) {
    this.N = N; this.plan = plan;
    this.out = out ?? new Uint16Array(N * N * L.count * 4);
    this.out.fill(0);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of plan.rooms) for (const [x, z] of r.poly[0]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    if (!Number.isFinite(x0 + z0 + x1 + z1)) { x0 = z0 = 0; x1 = z1 = 1; }
    const pad = 3;
    this.cell = Math.max(0.2, Math.max(x1 - x0, z1 - z0) / (N - 2 * pad - 2));
    this.x0 = x0 - pad * this.cell; this.z0 = z0 - pad * this.cell;
    this.w = Math.min(N - 1, Math.ceil((x1 - x0) / this.cell) + 2 * pad);
    this.h = Math.min(N - 1, Math.ceil((z1 - z0) / this.cell) + 2 * pad);
    const n = this.w * this.h;
    this.room = new Int16Array(n).fill(-1);
    const room4 = Math.min(2040, Math.floor((N * N) / 2) - 1);
    this.paned = Math.min(plan.panes.length, room4);
    this.firstLamp = this.paned + 1;
    this.lamped = Math.min(plan.lamps.length, room4 - this.paned);
    this.layers = Array.from({ length: L.table }, () => new Float32Array(n * 4));

    const order = plan.rooms.map((_, i) => i).sort((a, b) => plan.rooms[b].area - plan.rooms[a].area);
    for (const i of order) this.fill(plan.rooms[i].poly, i);
    this.count = plan.rooms.map(() => 0);
    for (let k = 0; k < n; k++) if (this.room[k] >= 0) this.count[this.room[k]]++;
    this.cells = this.count.map((c) => new Int32Array(c));
    const at = this.count.map(() => 0);
    const sp = (this.span = new Int32Array(plan.rooms.length * 4).fill(-1));
    for (let k = 0; k < n; k++) {
      const r = this.room[k];
      if (r < 0) continue;
      this.cells[r][at[r]++] = k;
      const i = k % this.w, j = (k / this.w) | 0, o = r * 4;
      if (sp[o] < 0) { sp[o] = sp[o + 2] = i; sp[o + 1] = j; }
      sp[o] = Math.min(sp[o], i); sp[o + 2] = Math.max(sp[o + 2], i); sp[o + 3] = j;
    }
    this.grain = Math.max(1, Math.round(0.8 / this.cell)); this.gw = Math.ceil(this.w / this.grain);
    this.sight = new Int32Array(this.gw * Math.ceil(this.h / this.grain));

    this.open = new Uint8Array(plan.rooms.length);
    plan.rooms.forEach((r, i) => { this.open[i] = r.poly.length === 1 && convex(r.poly[0]) ? 1 : 0; });
    this.tall = new Float32Array(n);
    this.sunScore = new Float32Array(n);
    this.src = this.dilate();

    this.shape();
    this.daylight();
    this.fixtures();
    this.clear = new Float32Array(0);
    this.spill();
    this.records();
    for (let l = 0; l < L.table; l++) this.store(l);
    if (plan.beams) {
      const b = bakeBeams({ ...this.grid, cells: this.cells, box: this.layers[L.box], x0: this.x0, z0: this.z0, sees: this.sees.bind(this), spread: this.blurRoom.bind(this), lamp: this.layers[L.lamp], day: this.layers[L.day] }, plan);
      this.store(L.lamp, b.lamp); this.store(L.near, b.upper); this.store(L.beam, b.lower);
    }
  }

  cx(k: number) { return this.x0 + ((k % this.w) + 0.5) * this.cell; }
  cz(k: number) { return this.z0 + (((k / this.w) | 0) + 0.5) * this.cell; }
  idx(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  roomAt(x: number, z: number) { const k = this.idx(x, z); return k < 0 ? -1 : this.room[k]; }
  read(layer: number, ch: number, x: number, z: number) {
    const k = this.idx(x, z);
    return k < 0 || this.src[k] < 0 ? 0 : this.layers[layer][this.src[k] * 4 + ch];
  }

  nearBeam(x: number, z: number, r: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (this.read(L.pick, 3, x + i * r, z + j * r) > 0) return true;
    return false;
  }

  private fill(poly: P2[][], id: number) {
    const xs: number[] = [];
    let lo = Infinity, hi = -Infinity;
    for (const p of poly[0]) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const j0 = Math.max(0, Math.floor((lo - this.z0) / this.cell)), j1 = Math.min(this.h - 1, Math.floor((hi - this.z0) / this.cell));
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.cell;
      xs.length = 0;
      for (const r of poly) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const [ax, az] = r[a], [bx, bz] = r[b];
        if ((az > z) !== (bz > z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let e = 0; e + 1 < xs.length; e += 2) {
        const i0 = Math.max(0, Math.ceil((xs[e] - this.x0) / this.cell - 0.5)), i1 = Math.min(this.w - 1, Math.floor((xs[e + 1] - this.x0) / this.cell - 0.5));
        for (let i = i0; i <= i1; i++) this.room[j * this.w + i] = id;
      }
    }
  }

  private dilate() {
    const { w, h, room } = this, src = new Int32Array(w * h).fill(-1);
    let front: number[] = [];
    for (let k = w + 1; k < src.length - w - 1; k++) if (room[k] >= 0) {
      src[k] = k;
      if (room[k - 1] < 0 || room[k + 1] < 0 || room[k - w] < 0 || room[k + w] < 0) front.push(k);
    }
    while (front.length) {
      const next: number[] = [];
      for (const k of front) {
        const i = k % w;
        for (let d = 0; d < 4; d++) {
          const m = d === 0 ? (i > 0 ? k - 1 : -1) : d === 1 ? (i < w - 1 ? k + 1 : -1) : d === 2 ? k - w : k + w;
          if (m >= 0 && m < src.length && src[m] < 0) { src[m] = src[k]; next.push(m); }
        }
      }
      front = next;
    }
    return src;
  }

  private span: Int32Array;
  private sight: Int32Array;
  private stamp = 0;

  private each(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void, r = -1) {
    const c = this.cell, S = this.span;
    let i0 = Math.max(0, Math.floor((x0 - this.x0) / c)), i1 = Math.min(this.w - 1, Math.floor((x1 - this.x0) / c));
    let j0 = Math.max(0, Math.floor((z0 - this.z0) / c)), j1 = Math.min(this.h - 1, Math.floor((z1 - this.z0) / c));
    if (r >= 0) { i0 = Math.max(i0, S[r * 4]); j0 = Math.max(j0, S[r * 4 + 1]); i1 = Math.min(i1, S[r * 4 + 2]); j1 = Math.min(j1, S[r * 4 + 3]); }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * this.w + i;
      if (r < 0 || this.room[k] === r) f(k, this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c);
    }
  }

  private from(x: number, z: number) { this.stamp += 2; this.fx = x; this.fz = z; }
  private fx = 0; private fz = 0;
  private lit(r: number, k: number, x: number, z: number) {
    if (this.open[r]) return true;
    const i = k % this.w, b = ((((k / this.w) | 0) / this.grain) | 0) * this.gw + ((i / this.grain) | 0), v = this.sight[b];
    if (v === this.stamp || v === this.stamp + 1) return v === this.stamp + 1;
    const ok = this.sees(r, x, z, this.fx, this.fz);
    this.sight[b] = this.stamp + (ok ? 1 : 0);
    return ok;
  }
  private grain = 1; private gw = 1;

  private get grid(): Grid {
    return { cell: this.cell, w: this.w, h: this.h, room: this.room, cx: (k) => this.cx(k), cz: (k) => this.cz(k), idx: (x, z) => this.idx(x, z), each: this.each.bind(this) };
  }

  private sees(r: number, ax: number, az: number, bx: number, bz: number) {
    if (this.open[r]) return true;
    const d = Math.hypot(bx - ax, bz - az), n = Math.floor(d / Math.max(this.cell * 2, 0.6, d / 16));
    for (let s = 1; s < n; s++) {
      const t = s / n;
      if (this.roomAt(ax + (bx - ax) * t, az + (bz - az) * t) !== r) return false;
    }
    return true;
  }

  private shape() {
    const { w, h, cell, room, plan } = this, n = w * h, R = this.layers[L.room], M = this.layers[L.misc], B = this.layers[L.box];

    const gap = new Uint8Array(n);
    for (const g of plan.gaps) {
      if (g.b < 0) continue;
      const e = g.w / 2 + 1;
      this.each(g.x - e, g.z - e, g.x + e, g.z + e, (k, x, z) => {
        const dx = x - g.x, dz = z - g.z;
        if (Math.abs(dx * g.nz - dz * g.nx) < g.w / 2 - cell * 0.5 && Math.abs(dx * g.nx + dz * g.nz) < Math.max(0.6, cell * 2)) gap[k] = g.open ? 2 : Math.max(gap[k], 1);
      });
    }
    const same = (k: number, m: number) => room[m] === room[k] || (gap[k] > 0 && gap[m] > 0 && room[m] >= 0);

    const far = 12, d = (this.clear = new Float32Array(n));
    for (let k = 0; k < n; k++) d[k] = room[k] < 0 ? 0 : far;
    const pull = (k: number, m: number, s: number) => { const v = same(k, m) ? d[m] + s : Math.min(s, cell) / 2; if (v < d[k]) d[k] = v; };
    const dg = cell * Math.SQRT2;
    for (let k = w + 1; k < n - w - 1; k++) if (room[k] >= 0) { pull(k, k - 1, cell); pull(k, k - w, cell); pull(k, k - w - 1, dg); pull(k, k - w + 1, dg); }
    for (let k = n - w - 2; k > w; k--) if (room[k] >= 0) { pull(k, k + 1, cell); pull(k, k + w, cell); pull(k, k + w + 1, dg); pull(k, k + w - 1, dg); }

    const corner = new Float32Array(n);
    plan.rooms.forEach((S, r) => {
      S.poly.forEach((ring, ri) => {
        let area = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
        const sg = (area > 0 ? 1 : -1) * (ri ? -1 : 1), rad = clamp(Math.sqrt(S.area) * 0.25, 0.9, 1.8);
        for (let i = 0; i < ring.length; i++) {
          const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
          const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
          if (l1 < 0.05 || l2 < 0.05) continue;
          const turn = (((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l1 * l2)) * sg;
          const k0 = Math.min(1, turn * 1.3) * clamp(Math.min(l1, l2) / 0.8, 0.3, 1);
          if (k0 < 0.15) continue;
          const R0 = rad + cell;
          this.each(b[0] - R0, b[1] - R0, b[0] + R0, b[1] + R0, (k, x, z) => {
            const q = clamp(1 - Math.max(0, Math.sqrt((x - b[0]) ** 2 + (z - b[1]) ** 2) - cell) / rad, 0, 1);
            if (k0 * q * q > corner[k]) corner[k] = k0 * q * q;
          }, r);
        }
      });
    });

    const shade = new Float32Array(n).fill(1);
    for (const o of plan.blocks) {
      const soft = clamp(0.18 + o.h * 0.16, 0.2, 0.6), E = soft * 2.5 + Math.max(0, cell - o.hw);
      const ex = Math.abs(o.c) * o.hw + Math.abs(o.s) * o.hd + E, ez = Math.abs(o.s) * o.hw + Math.abs(o.c) * o.hd + E;
      this.each(o.x - ex, o.z - ez, o.x + ex, o.z + ez, (k, x, z) => {
        const dx = x - o.x, dz = z - o.z, lx = Math.abs(dx * o.c - dz * o.s) - o.hw, lz = Math.abs(dx * o.s + dz * o.c) - o.hd;
        const v = 1 - o.solid * 0.4 * Math.exp(-Math.sqrt(Math.max(lx, 0) ** 2 + Math.max(lz, 0) ** 2) / (soft * 0.6));
        if (v < shade[k]) shade[k] = v;
        if (lx < cell * 0.25 && lz < cell * 0.25 && o.h > this.tall[k]) this.tall[k] = o.h;
      });
    }

    for (let k = 0; k < n; k++) {
      const r = room[k];
      if (r < 0) continue;
      const S = plan.rooms[r], o = k * 4, size = clamp(Math.sqrt(S.area) * 0.2, 0.6, 1.4);
      const q = 1 - Math.min(1, Math.max(0, d[k] - cell / 2) / size);
      R[o] = S.h; R[o + 1] = S.warm;
      R[o + 2] = (1 - 0.22 * q * q) * (1 - 0.12 * corner[k]);
      R[o + 3] = 1 - 0.26 * corner[k];
      M[o] = shade[k]; M[o + 1] = S.tone; M[o + 2] = 1; M[o + 3] = 0;
    }
    this.soften(R, 2, 1); this.soften(R, 3, 1);

    const pass = (k: number, m: number) => m >= 0 && m < n && room[m] >= 0 && (room[m] === room[k] || (gap[k] === 2 && gap[m] === 2));
    const lim = 40;
    for (let j = 0; j < h; j++) for (let i = 0, a = 0; i < w; i++) {
      const k = j * w + i; if (room[k] < 0) continue;
      if (i === 0 || !pass(k - 1, k)) a = i * cell;
      B[k * 4] = Math.max(a, this.cx(k) - this.x0 - lim);
    }
    for (let j = 0; j < h; j++) for (let i = w - 1, a = 0; i >= 0; i--) {
      const k = j * w + i; if (room[k] < 0) continue;
      if (i === w - 1 || !pass(k + 1, k)) a = (i + 1) * cell;
      B[k * 4 + 2] = Math.min(a, this.cx(k) - this.x0 + lim);
    }
    for (let i = 0; i < w; i++) {
      for (let j = 0, a = 0; j < h; j++) {
        const k = j * w + i; if (room[k] < 0) continue;
        if (j === 0 || !pass(k - w, k)) a = j * cell;
        B[k * 4 + 1] = Math.max(a, this.cz(k) - this.z0 - lim);
      }
      for (let j = h - 1, a = 0; j >= 0; j--) {
        const k = j * w + i; if (room[k] < 0) continue;
        if (j === h - 1 || !pass(k + w, k)) a = (j + 1) * cell;
        B[k * 4 + 3] = Math.min(a, this.cz(k) - this.z0 + lim);
      }
    }
  }

  private soften(A: Float32Array, ch: number, passes: number) {
    const { w, h, room } = this, t = new Float32Array(w * h);
    for (let p = 0; p < passes; p++) {
      for (let k = 0; k < t.length; k++) t[k] = A[k * 4 + ch];
      for (let k = w + 1; k < t.length - w - 1; k++) {
        const r = room[k];
        if (r < 0) continue;
        let s = t[k] * 2, c = 2;
        if (room[k - 1] === r) { s += t[k - 1]; c++; }
        if (room[k + 1] === r) { s += t[k + 1]; c++; }
        if (room[k - w] === r) { s += t[k - w]; c++; }
        if (room[k + w] === r) { s += t[k + w]; c++; }
        A[k * 4 + ch] = s / c;
      }
    }
  }

  private blurRoom(A: Float32Array, metres: number) {
    const { w, h, room } = this, f = this.cell < 0.4 ? 2 : 1, cw = Math.ceil(w / f), ch = Math.ceil(h / f), cn = cw * ch;
    const id = new Int16Array(cn).fill(-1), wt = new Float32Array(cn);
    let a = new Float32Array(cn), b = new Float32Array(cn);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, c = ((j / f) | 0) * cw + ((i / f) | 0);
      if (room[k] < 0) continue;
      if (id[c] < 0) id[c] = room[k];
      if (id[c] === room[k]) { a[c] += A[k]; wt[c]++; }
    }
    for (let c = 0; c < cn; c++) if (wt[c]) a[c] /= wt[c];
    const passes = clamp(Math.round((metres / (this.cell * f)) ** 2), 1, 20);
    for (let p = 0; p < passes; p++) {
      for (let c = cw + 1; c < cn - cw - 1; c++) {
        const r = id[c];
        if (r < 0) continue;
        const v = a[c];
        b[c] = (v * 4 + (id[c - 1] === r ? a[c - 1] : v) + (id[c + 1] === r ? a[c + 1] : v) + (id[c - cw] === r ? a[c - cw] : v) + (id[c + cw] === r ? a[c + cw] : v)) / 8;
      }
      [a, b] = [b, a];
    }
    const out = new Float32Array(w * h);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i, r = room[k];
      if (r < 0) continue;
      const u = Math.max(0, (i + 0.5) / f - 0.5), v = Math.max(0, (j + 0.5) / f - 0.5), ci = Math.min(cw - 2, u | 0), cj = Math.min(ch - 2, v | 0), fu = u - ci, fv = v - cj;
      let s = 0, t = 0;
      for (let q = 0; q < 4; q++) {
        const c = (cj + (q >> 1)) * cw + ci + (q & 1);
        if (id[c] !== r) continue;
        const m = ((q & 1) ? fu : 1 - fu) * ((q >> 1) ? fv : 1 - fv) + 1e-4;
        s += a[c] * m; t += m;
      }
      out[k] = t ? s / t : A[k];
    }
    return out;
  }

  private daylight() {
    const { plan, room } = this, n = room.length, D = this.layers[L.day], P = this.layers[L.pick];
    const G = new Float32Array(n), E = new Float32Array(n), vx = new Float32Array(n), vz = new Float32Array(n), best = new Float32Array(n);
    const total = new Float64Array(plan.rooms.length);
    plan.panes.forEach((p, i) => {
      const S = plan.rooms[p.room];
      if (!S) return;
      const hw = p.w / 2, hh = (p.y1 - p.y0) / 2, mid = (p.y0 + p.y1) / 2, dy = Math.min(EYE, S.h * 0.5) - mid;
      total[p.room] += p.w * hh * 2 * p.sky;
      const deep = Math.sqrt(S.area), span = clamp(Math.min(p.y1 * 1.4, Math.max(2.6, deep * 0.5)), 2.2, 6.5);
      const weight = p.sky * clamp(Math.sqrt((p.w * hh * 2) / 3), 0.55, 1.3);
      const reach = clamp(span * 5, 10, 34);
      const sx = p.x + p.nx * 0.35, sz = p.z + p.nz * 0.35;
      this.from(sx, sz);
      this.each(p.x - reach, p.z - reach, p.x + reach, p.z + reach, (k, x, z) => {
        const dx = x - p.x, dz = z - p.z, d0 = dx * p.nx + dz * p.nz, d = Math.max(0.25, d0), s = dx * p.nz - dz * p.nx, o = Math.max(0, Math.abs(s) - hw);
        const fade = 1 - (d * d + o * o) / (reach * reach);
        if (fade <= 0 || d0 < -1) return;
        const seen = this.lit(p.room, k, x, z), bend = seen ? 1 : 0.25;
        const f = form(d, s, hw, hh, dy) * p.sky * fade * bend;
        const q = Math.sqrt(d * d + 2.2 * o * o) / span;
        G[k] += weight * fade * bend * (Math.exp(-q) + 0.13 / (1 + q * q * 0.3)) * (0.55 + 0.45 * (d / (d + o)));
        const t = clamp(s, -hw * 0.6, hw * 0.6), lx = -(dx - p.nz * t), lz = -(dz + p.nx * t), l = Math.sqrt(lx * lx + lz * lz) || 1;
        E[k] += f; vx[k] += (f * lx) / l; vz[k] += (f * lz) / l;
        if (seen && i < this.paned && f > best[k]) { best[k] = f; P[k * 4 + 1] = i + 1; }
      }, p.room);
    });
    plan.rooms.forEach((S, i) => {
      const c = this.count[i];
      if (!c) return;
      const glass = total[i] / Math.max(S.area, 6), glazed = S.neutral ? 0 : 1 - Math.exp(-glass * 14);
      const curve = daylightCurve(G, this.cells[i], glazed);
      for (const k of this.cells[i]) {
        const o = k * 4, e = E[k];
        D[o] = curve(G[k]);
        if (e > 1e-5) { D[o + 1] = vx[k] / e; D[o + 2] = vz[k] / e; }
      }
      if (S.skylit) roofLight(this.grid, S, this.cells[i], this.clear, D, (A) => this.blurRoom(A, 2.5));
      for (const k of this.cells[i]) {
        const o = k * 4, s = D[o];
        D[o + 3] = S.neutral ? 0.03 : 0.03 + 0.18 * glazed + 0.3 * Math.min(s, 1.2) + (S.skylit ? 0.25 : 0);
      }
    });
    this.spread(D, [0, 1, 2], 1.2);
    const M = this.layers[L.misc], O = new Float32Array(n).fill(1), step = Math.max(this.cell, 0.2);
    for (let k = 0; k < n; k++) {
      const o = k * 4, ax = D[o + 1], az = D[o + 2];
      if (room[k] < 0 || D[o] < 0.02 || ax * ax + az * az < 0.1) continue;
      const x = this.cx(k), z = this.cz(k);
      let hid = 0;
      for (let i = 1; i * step < 3 && hid < 1; i++) {
        const t = i * step, c = this.idx(x + ax * t, z + az * t);
        if (c < 0 || room[c] !== room[k]) break;
        const h = this.tall[c];
        if (h > 0) hid = Math.max(hid, Math.min(1, h / 0.8) * (1 - t / (1.2 + h * 2)));
      }
      O[k] = 1 - 0.6 * hid;
    }
    for (let k = 0; k < n; k++) M[k * 4 + 2] = O[k];
    this.soften(M, 2, 2);
  }

  private fixtures() {
    const { plan, room } = this, n = room.length, A = this.layers[L.lamp], P = this.layers[L.pick];
    const E = new Float32Array(n), vx = new Float32Array(n), vz = new Float32Array(n), near = new Float32Array(n).fill(1e9);
    const lamps = plan.lamps.slice(), byRoom = plan.rooms.map((): number[] => []);
    lamps.forEach((f, i) => byRoom[f.room]?.push(i));
    plan.rooms.forEach((S, r) => {
      if (S.skylit && !S.neutral && this.count[r] && !byRoom[r].length) for (const f of galleryLights(this.grid, S, r, this.cells[r], this.clear)) byRoom[r].push(lamps.push(f) - 1);
    });
    const apart = (this.apart = new Float32Array(lamps.length).fill(8));
    for (const list of byRoom) for (const i of list) for (const j of list) if (i < j) {
      const d = Math.hypot(lamps[i].x - lamps[j].x, lamps[i].z - lamps[j].z);
      apart[i] = Math.min(apart[i], d); apart[j] = Math.min(apart[j], d);
    }
    lamps.forEach((f, i) => {
      const S = plan.rooms[f.room];
      if (!S) return;
      const drop = clamp(f.y - 0.8, 1.5, 12), wide = clamp(Math.max(Math.min(drop * 0.7, 3, apart[i] * 0.5), Math.min(apart[i], 9) * 0.45), 1.3, 5);
      const reach = clamp(wide * 3.2, 6, 14), inv = 1 / (reach * reach), d2h = wide * wide;
      this.from(f.x, f.z);
      this.each(f.x - reach, f.z - reach, f.x + reach, f.z + reach, (k, x, z) => {
        const dx = f.x - x, dz = f.z - z, r2 = dx * dx + dz * dz;
        if (r2 > reach * reach) return;
        const q = d2h / (d2h + r2), e = q * q * (1 - r2 * inv) * (this.lit(f.room, k, x, z) ? 1 : 0.3);
        const l = Math.sqrt(r2 + drop * drop * 0.5);
        E[k] += e; vx[k] += (e * dx) / l; vz[k] += (e * dz) / l;
        if (i < this.lamped && r2 < near[k]) { near[k] = r2; P[k * 4 + 2] = this.firstLamp + i; }
      }, f.room);
    });
    const round = this.blurRoom(E, 5), rels = new Float32Array(n);
    plan.rooms.forEach((S, i) => {
      const c = this.count[i];
      if (!c) return;
      let mean = 0;
      for (const k of this.cells[i]) mean += E[k];
      mean /= c;

      const level = S.level, avg = clamp(6 / Math.max(Math.sqrt(S.area), 1), 0.1, 0.6), pad = clamp(mean * 0.2, 0.06, 0.3);
      const swell = mean > 0 && !S.neutral;
      let sum = 0;
      for (const k of this.cells[i]) sum += rels[k] = swell ? clamp((E[k] + pad) / (round[k] + (mean - round[k]) * avg + pad), 0.4, 2.4) : 1;
      const norm = c / sum;
      let dev = 0, kept = 0;
      for (const k of this.cells[i]) dev += (rels[k] * norm - 1) ** 2;
      const amp = clamp((0.32 * (S.pool ?? 1)) / Math.max(Math.sqrt(dev / c), 0.05), 0.6, 2.6);
      for (const k of this.cells[i]) {
        const x = (rels[k] * norm - 1) * amp;
        kept += rels[k] = 1 + (x < 0 ? 0.42 * Math.tanh(x / 0.42) : 0.75 * Math.tanh(x / 0.75));
      }
      for (const k of this.cells[i]) {
        const o = k * 4, e = E[k], rel = (rels[k] * c) / kept;
        A[o] = level * rel;
        if (e > 1e-6) { A[o + 1] = (vx[k] / e) * 1.5; A[o + 2] = (vz[k] / e) * 1.5; }
        A[o + 3] = level * (0.8 + 0.2 * rel);
      }
    });
    for (let c = 0; c < 3; c++) this.soften(A, c, 2);
    this.spread(A, [1, 2], 1.2);
    if (plan.extra) accent(this.grid, plan.rooms, plan.extra, A, this.layers[L.room], this.from.bind(this), this.lit.bind(this));
    const M = this.layers[L.misc], shade = new Float32Array(n).fill(1);
    castShadows(this.grid, plan.rooms, plan.blocks, byRoom.map((l) => l.map((i) => lamps[i])), shade);
    for (let k = 0; k < n; k++) if (room[k] >= 0) M[k * 4] = Math.min(M[k * 4], shade[k]);
  }

  private spread(A: Float32Array, chs: number[], metres: number) {
    const n = this.room.length, t = new Float32Array(n);
    for (const c of chs) {
      for (let k = 0; k < n; k++) t[k] = A[k * 4 + c];
      const s = this.blurRoom(t, metres);
      for (let k = 0; k < n; k++) if (this.room[k] >= 0) A[k * 4 + c] = s[k];
    }
  }

  private spill() {
    const D = this.layers[L.day], A = this.layers[L.lamp], R = this.layers[L.room];
    const get = (k: number, arr: Float32Array, c: number) => (k < 0 || this.room[k] < 0 ? -1 : arr[k * 4 + c]);
    const moves: [Float32Array, number, number, number][] = [];
    for (const g of this.plan.gaps) {
      if (g.b < 0) continue;
      const off = Math.max(0.8, this.cell * 2.5);
      const ka = this.idx(g.x + g.nx * off, g.z + g.nz * off), kb = this.idx(g.x - g.nx * off, g.z - g.nz * off);
      if (ka < 0 || kb < 0 || this.room[ka] < 0 || this.room[kb] < 0 || this.room[ka] === this.room[kb]) continue;
      const reach = clamp(g.w * (g.open ? 1.1 : 1.6) + 1, 2.2, g.open ? 6 : 3.5), amp = g.open ? 0.5 : 0.4, e = reach + g.w / 2;
      for (const [arr, c] of [[D, 3], [A, 0], [A, 3], [R, 1]] as [Float32Array, number][]) {
        const va = get(ka, arr, c), vb = get(kb, arr, c);
        if (Math.abs(va - vb) < 0.01) continue;
        this.each(g.x - e, g.z - e, g.x + e, g.z + e, (k, x, z) => {
          const r = this.room[k];
          if (r !== this.room[ka] && r !== this.room[kb]) return;
          const dx = x - g.x, dz = z - g.z, d = Math.abs(dx * g.nx + dz * g.nz), s = Math.max(0, Math.abs(dx * g.nz - dz * g.nx) - g.w / 2);
          const q = clamp(1 - Math.hypot(d, s * 1.6) / reach, 0, 1);
          if (q > 0) moves.push([arr, k * 4 + c, r === this.room[ka] ? vb : va, amp * q * q]);
        });
      }
      const da = get(ka, D, 0), db = get(kb, D, 0), lo = this.room[da > db ? kb : ka], amt = Math.abs(da - db) * 0.7;
      if (amt < 0.03) continue;
      const sg = da > db ? -1 : 1;
      this.each(g.x - e, g.z - e, g.x + e, g.z + e, (k, x, z) => {
        if (this.room[k] !== lo) return;
        const dx = x - g.x, dz = z - g.z, d = (dx * g.nx + dz * g.nz) * sg, s = Math.max(0, Math.abs(dx * g.nz - dz * g.nx) - g.w / 2);
        const q = clamp(1 - Math.hypot(Math.max(d, 0), s * 1.6) / reach, 0, 1), add = amt * q * q, o = k * 4;
        if (add <= 0) return;
        const l = Math.hypot(dx, dz) || 1, t = D[o] + add;
        D[o + 1] = (D[o + 1] * D[o] - (dx / l) * add) / t; D[o + 2] = (D[o + 2] * D[o] - (dz / l) * add) / t; D[o] = t;
      });
    }
    for (const [arr, o, v, t] of moves) arr[o] += (v - arr[o]) * t;
  }

  private put(i: number, a: number, b: number, c: number, d: number) {
    const o = (L.table * this.N * this.N + i) * 4, O = this.out;
    O[o] = toHalf(a); O[o + 1] = toHalf(b); O[o + 2] = toHalf(c); O[o + 3] = toHalf(d);
  }

  private records() {
    for (let i = 0; i < this.paned; i++) {
      const p = this.plan.panes[i], x = p.x - this.x0, z = p.z - this.z0, fx = Math.floor(x), fz = Math.floor(z);
      this.put((i + 1) * 2, fx, fz, x - fx, z - fz);
      this.put((i + 1) * 2 + 1, Math.atan2(p.nz, p.nx), (p.plain ? -1 : 1) * Math.max(0.05, p.w / 2), p.y0, p.y1);
    }
    for (let i = 0; i < this.lamped; i++) {
      const f = this.plan.lamps[i], j = (this.firstLamp + i) * 2;
      this.put(j, f.x - this.x0, f.z - this.z0, f.hw, f.hd);
      this.put(j + 1, f.y, this.plan.rooms[f.room]?.level ?? 1, clamp(this.apart[i] / 2, 0.5, 4), 0);
    }
  }

  private store(l: number, A = this.layers[l]) {
    const { w, h, N, src, out } = this, base = l * N * N * 4;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, s = src[k];
      if (s < 0) continue;
      const o = base + (j * N + i) * 4, q = s * 4;
      out[o] = toHalf(A[q]); out[o + 1] = toHalf(A[q + 1]); out[o + 2] = toHalf(A[q + 2]); out[o + 3] = toHalf(A[q + 3]);
    }
  }

  sunlit(lx: number, ly: number, lz: number, force = false) {
    const key = this.sunKey;
    if (!force && lx * key[0] + ly * key[1] + lz * key[2] > 0.99995) return false;
    this.sunKey = [lx, ly, lz];
    const { plan, room } = this, P = this.layers[L.pick], M = this.layers[L.misc], score = this.sunScore, n = room.length;
    const bounce = new Float32Array(n);
    score.fill(0);
    for (let k = 0; k < n; k++) { P[k * 4] = 0; P[k * 4 + 3] = 0; M[k * 4 + 3] = 0; }
    const hl = Math.hypot(lx, lz) || 1, ux = (lx / hl) * this.cell, uz = (lz / hl) * this.cell, climb = Math.max(1e-3, (this.cell * ly) / hl);
    if (ly > 0.05) for (let i = 0; i < this.paned; i++) {
      const p = plan.panes[i], out = -(lx * p.nx + lz * p.nz);
      if (out < 0.12 || p.sun <= 0.01) continue;
      const hw = p.w / 2, gain = p.sun * clamp((out - 0.12) / 0.25, 0, 1);
      const far = Math.min(p.y1 / ly, 30 / Math.max(out, 0.2)), ex = p.x - lx * far, ez = p.z - lz * far;
      const tx = p.nz * hw, tz = -p.nx * hw, m = this.cell * 1.5;
      this.each(Math.min(p.x - Math.abs(tx), ex - Math.abs(tx)) - m, Math.min(p.z - Math.abs(tz), ez - Math.abs(tz)) - m,
        Math.max(p.x + Math.abs(tx), ex + Math.abs(tx)) + m, Math.max(p.z + Math.abs(tz), ez + Math.abs(tz)) + m, (k, x, z) => {
          const dx = x - p.x, dz = z - p.z, d = dx * p.nx + dz * p.nz, t = Math.max(0, d) / out;
          const s = Math.abs((dx + lx * t) * p.nz - (dz + lz * t) * p.nx) - hw;
          if (s > m) return;
          const lift = ly * t;
          const lo = Math.max(0, p.y0 - lift), hi = Math.min(plan.rooms[p.room].h, p.y1 - lift);
          if (hi < lo - m * 2) return;
          const sc = (1 - clamp(s / m, 0, 1)) * (Math.max(0, hi - lo) + 0.3) + 1e-3;
          if (!this.sees(p.room, x, z, x + lx * t + p.nx * 0.45, z + lz * t + p.nz * 0.45)) return;
          let shadow = -0.6;
          const steps = Math.ceil(Math.min((t * hl) / this.cell, 2.6 / climb));
          for (let q = 1; q < steps; q++) {
            const c = this.idx(x + ux * q, z + uz * q);
            if (c < 0) break;
            if (this.tall[c] > 0) shadow = Math.max(shadow, this.tall[c] - q * climb);
          }
          if (lift + m > p.y0 && lift - m < p.y1 && s < this.cell) bounce[k] += gain * (shadow > 0.05 ? 0.4 : 1) * clamp(1 - Math.max(0, p.y0 - lift, lift - p.y1) / this.cell, 0, 1);
          if (sc > score[k]) { score[k] = sc; P[k * 4] = i + 1; P[k * 4 + 3] = gain; }
        }, p.room);
    }
    const soft = this.sunKey[1] > 0.05 ? this.blurRoom(bounce, 2.2) : bounce;
    const total = new Float64Array(plan.rooms.length);
    for (let k = 0; k < n; k++) if (room[k] >= 0) total[room[k]] += bounce[k] * ly;
    for (let k = 0; k < n; k++) {
      const r = room[k];
      if (r < 0) continue;
      const share = total[r] / this.count[r];
      M[k * 4 + 3] = Math.min(1.5, soft[k] * 1.6 * Math.max(ly, 0.3)) + Math.min(0.3, share * 1.2);
    }
    this.store(L.misc); this.store(L.pick);
    return true;
  }
}

function convex(r: P2[]) {
  let sign = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], c = r[(i + 2) % r.length];
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], cr = ux * vz - uz * vx, l = Math.hypot(ux, uz) * Math.hypot(vx, vz);
    if (Math.abs(cr) < 0.02 * l + 1e-6) continue;
    const s = Math.sign(cr);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}
