import type { Polygon } from '../../core/data.ts';
import { boundsOf, inPolygon } from '../../core/geo.ts';
import type { P3 } from './meta.ts';
import { atOnce } from './seamless/near-homes-steps.ts';

export interface FieldRoom { id: string; poly: Polygon; home: boolean }
export interface FieldBox { c: P3; s: P3; yaw: number; kind: string }
export interface FieldLamp { x: number; z: number; rgb: P3; range: number; power: number; switchable: boolean }
export interface FieldWindow { x: number; z: number; nx: number; nz: number; w: number; h: number }
export interface FieldSample { x: number; y: number; z: number; w: number; day?: P3; lamp?: P3;   whole?: boolean }

export const LAMP_LEVEL = 0.27, DAY_LEVEL = 0.26;

export function exposureFor(measured: number, day: number, share = 1) {
  const want = 0.54 + 0.18 * Math.min(1, Math.max(0, day)), e = Math.min(2.6, Math.max(0.9, (want / Math.max(0.05, measured)) ** 0.85));
  return share === 1 ? e : e ** share;
}

export function nightLight(day: number, metered: boolean, fill = 1) {
  const t = Math.min(1, Math.max(0, (0.25 - day) / 0.23)), dark = t * t * (3 - 2 * t);
  if (!metered) return { glow: 0.13 * dark, floor: 1 };
  const cut = fill >= 1 ? 0.65 : 1 - Math.min(1, 0.35 / Math.max(fill, 1e-6));
  return { glow: 0.06 * dark, floor: 1 - cut * dark };
}

export class Grid {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number; readonly n: number;
  constructor(x0: number, z0: number, x1: number, z1: number, cells = 60000) {
    this.cell = Math.max(0.25, Math.sqrt(((x1 - x0) * (z1 - z0)) / cells));
    this.x0 = x0 - 1; this.z0 = z0 - 1;
    this.nx = Math.ceil((x1 - x0 + 2) / this.cell); this.nz = Math.ceil((z1 - z0 + 2) / this.cell); this.n = this.nx * this.nz;
  }
  cx(k: number) { return this.x0 + ((k % this.nx) + 0.5) * this.cell; }
  cz(k: number) { return this.z0 + (Math.floor(k / this.nx) + 0.5) * this.cell; }
  at(x: number, z: number) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  rect(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
    const i0 = Math.max(0, Math.floor((x0 - this.x0) / this.cell)), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((z0 - this.z0) / this.cell)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / this.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.nx + i, this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell);
  }
}

function each(G: Grid, b: FieldBox, grow: number, f: (k: number, d: number) => void) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.s[0] / 2, hd = b.s[2] / 2, r = Math.hypot(hw, hd) + grow;
  G.rect(b.c[0] - r, b.c[2] - r, b.c[0] + r, b.c[2] + r, (k, x, z) => {
    const dx = x - b.c[0], dz = z - b.c[2], a = Math.abs(dx * c - dz * s) - hw, q = Math.abs(dx * s + dz * c) - hd;
    const d = Math.hypot(Math.max(a, 0), Math.max(q, 0)) + Math.min(0, Math.max(a, q));
    if (d <= grow) f(k, d);
  });
}

export class FloorField {
  readonly G: Grid;
  readonly room: Int16Array;
  readonly open: Uint8Array;
  private zone!: Int16Array; private zones: number[] = [];
  readonly day: Float32Array; readonly lamp: Float32Array;
  readonly sw: Float32Array;
  readonly flow: Float32Array; readonly shade: Float32Array;
  readonly gainDay: Float32Array; readonly gainLamp: Float32Array;
  balanced = false;
  private glazed: Float32Array; private lit: Float32Array;
  private seen: Record<'day' | 'lamp', Uint8Array>;
  private rooms: FieldRoom[];
  private y: number;

  constructor(G: Grid, y: number, rooms: FieldRoom[], boxes: FieldBox[]) {
    this.G = G; this.y = y; this.rooms = rooms;
    const n = G.n;
    this.room = new Int16Array(n).fill(-1); this.open = new Uint8Array(n);
    this.day = new Float32Array(n * 3); this.lamp = new Float32Array(n * 3); this.sw = new Float32Array(n); this.flow = new Float32Array(n * 2); this.shade = new Float32Array(n).fill(1);
    this.gainDay = new Float32Array(n).fill(1); this.gainLamp = new Float32Array(n).fill(1);
    this.lit = new Float32Array(rooms.length); this.glazed = new Float32Array(rooms.length); this.seen = { day: new Uint8Array(rooms.length), lamp: new Uint8Array(rooms.length) };
    rooms.forEach((r, i) => {
      const b = boundsOf(r.poly[0]);
      G.rect(b.minX, b.minZ, b.maxX, b.maxZ, (k, x, z) => { if (this.room[k] < 0 && inPolygon(r.poly, x, z)) { this.room[k] = i; this.open[k] = 1; this.sw[k] = r.home ? 1 : 0; } });
    });
    const wall = new Uint8Array(n);
    for (const b of boxes) {
      const lo = b.c[1] - b.s[1] / 2 - y, hi = b.c[1] + b.s[1] / 2 - y;
      if (hi < 0.15 || lo > 1.4 || b.kind === 'floor' || b.kind === 'ceiling' || b.kind === 'rail') continue;
      const solid = b.kind !== 'furniture' && hi > 1.7 && lo < 1;
      if (solid) each(G, b, Math.min(b.s[0], b.s[2]) < G.cell ? G.cell * 0.5 : 0, (k) => (wall[k] = 1));
      const depth = solid ? 0.25 : Math.min(0.45, 0.25 + hi * 0.2);
      each(G, b, 0.5, (k, d) => { this.shade[k] = Math.min(this.shade[k], 1 - depth * (1 - Math.max(0, d) / 0.5)); });
    }
    const was = this.room.slice();
    for (let pass = 0, src = was; pass < 2; pass++, src = this.room.slice()) for (let k = G.nx; k < n - G.nx; k++) {
      if (src[k] >= 0 || wall[k]) continue;
      for (const o of [1, -1, G.nx, -G.nx]) if (src[k + o] >= 0 && [2, 3, 4].some((s) => was[k - o * (s - 1)] >= 0)) { this.room[k] = src[k + o]; this.open[k] = 1; this.sw[k] = this.sw[k + o]; break; }
    }
    for (let k = 0; k < n; k++) if (wall[k]) this.open[k] = 0;
    this.join();
  }

  private join() {
    const G = this.G, R = this.rooms.length, into = this.rooms.map((_, i) => i), root = (i: number): number => (into[i] === i ? i : (into[i] = root(into[i])));
    const gap = new Map<number, number>();
    for (let k = G.nx; k < G.n - G.nx; k++) if (this.open[k]) for (let axis = 0; axis < 2; axis++) {
      const q = k + (axis ? G.nx : 1), a = this.room[k], b = this.room[q];
      if (!this.open[q] || a === b || this.rooms[a].home !== this.rooms[b].home) continue;
      const key = (Math.min(a, b) * R + Math.max(a, b)) * 2 + axis;
      gap.set(key, (gap.get(key) ?? 0) + G.cell);
    }
    for (const [key, w] of gap) if (w >= 2) { const pair = key >> 1, a = root(Math.floor(pair / R)), b = root(pair % R); into[Math.max(a, b)] = Math.min(a, b); }
    this.zone = this.room.map((r) => (r < 0 ? -1 : root(r)));
    this.zones = into.map((_, i) => root(i));
  }
  together(id: string): FieldRoom[] { const i = this.rooms.findIndex((r) => r.id === id); return i < 0 ? [] : this.rooms.filter((_, j) => this.zones[j] === this.zones[i]); }

  perRoom(of: (id: string) => number, rest: number) {
    const N = this.G.nx, n = this.G.n, vals = this.rooms.map((r) => of(r.id));
    let a = Float32Array.from(this.room, (r) => (r < 0 ? NaN : vals[r]));
    const near = (k: number) => { let s = 0, m = 0; for (const q of [k - 1, k + 1, k - N, k + N]) if (q >= 0 && q < n && !Number.isNaN(a[q])) { s += a[q]; m++; } return m ? s / m : NaN; };
    for (let p = 0; p < 4; p++) a = a.map((v, k) => (Number.isNaN(v) ? near(k) : v));
    a = a.map((v) => (Number.isNaN(v) ? rest : v));
    for (let p = 0; p < 2; p++) a = a.map((v, k) => (v + near(k)) / 2);
    return a;
  }

  spaceAt(k: number) { return this.open[k] ? this.zone[k] : -1; }
  measured(k: number, which: 'day' | 'lamp') { return this.zone[k] >= 0 && this.seen[which][this.zone[k]] > 0; }
  roomAt(x: number, z: number) { const k = this.G.at(x, z); return k >= 0 && this.room[k] >= 0 ? this.rooms[this.room[k]] : null; }

  private seed(x: number, z: number) {
    const k = this.G.at(x, z);
    if (k >= 0 && this.open[k]) return k;
    let best = -1, bd = Infinity;
    this.G.rect(x - 1, z - 1, x + 1, z + 1, (q, a, b) => { const d = Math.hypot(a - x, b - z); if (this.open[q] && d < bd) { bd = d; best = q; } });
    return best;
  }

  private sees(a: number, b: number) {
    const N = this.G.nx, ai = a % N, aj = (a / N) | 0, di = (b % N) - ai, dj = ((b / N) | 0) - aj, s = Math.max(Math.abs(di), Math.abs(dj));
    for (let t = 1; t < s; t++) if (!this.open[(aj + Math.round((dj * t) / s)) * N + ai + Math.round((di * t) / s)]) return false;
    return true;
  }

  private spread(k: number, R: number) {
    const N = this.G.nx, dist = new Map<number, number>([[k, 0]]), q = [k], c = this.G.cell;
    for (let h = 0; h < q.length; h++) {
      const a = q[h], d = dist.get(a)!;
      for (const [i, j, l] of STEPS) {
        const b = a + i + j * N;
        if (!this.open[b] || (l > 1 && !this.open[a + i])) continue;
        const e = d + l * c;
        if (e < R && e < (dist.get(b) ?? Infinity) - 1e-4) { dist.set(b, e); q.push(b); }
      }
    }
    return dist;
  }

  light(lamps: FieldLamp[], windows: FieldWindow[], dayFills: FieldLamp[] = []) { atOnce(this.lightSteps(lamps, windows, dayFills)); }
  *lightSteps(lamps: FieldLamp[], windows: FieldWindow[], dayFills: FieldLamp[] = []): Generator<void, void> {
    const G = this.G, n = G.n, on = new Float32Array(n), all = new Float32Array(n), flowW = new Float32Array(n);
    const { glazed, lit } = this, area = new Float32Array(this.rooms.length);
    for (const l of [...lamps.map((l) => [l, this.lamp] as const), ...dayFills.map((l) => [l, this.day] as const)]) {
      yield;
      const [L, into] = l, s = this.seed(L.x, L.z); if (s < 0) continue;
      const home = this.rooms[this.zone[s]].home;
      const R = Math.min(12, Math.max(3, L.range));
      if (into === this.lamp) lit[this.zone[s]] += L.power;
      for (const [k, path] of this.spread(s, R)) {
        const d = Math.hypot(G.cx(k) - L.x, G.cz(k) - L.z), fade = Math.max(0, 1 - (path / R) ** 2);
        const direct = this.sees(s, k) ? 1.6 / (1 + (d * d) / 3) : 0, v = (direct + 0.9 / (1 + (path * path) / 12)) * fade * L.power;
        for (let c = 0; c < 3; c++) into[k * 3 + c] += v * L.rgb[c];
        if (into === this.lamp && this.rooms[this.zone[k]].home === home) { all[k] += v; if (L.switchable) on[k] += v; }
      }
    }
    for (const w of windows) {
      let s = -1;
      for (let t = 0.2; t < 1.4 && s < 0; t += 0.15) { const k = G.at(w.x + w.nx * t, w.z + w.nz * t); if (k >= 0 && this.open[k]) s = k; }
      if (s < 0) continue;
      const R = 9, size = Math.min(3, (w.w * w.h) / 2);
      glazed[this.zone[s]] += w.w * w.h;
      const parts = Math.max(1, Math.round(w.w / 1.2));
      for (let i = 0; i < parts; i++) {
        yield;
        const off = ((i + 0.5) / parts - 0.5) * w.w, ex = w.x - w.nz * off, ez = w.z + w.nx * off;
        let e = this.seed(ex + w.nx * 0.5, ez + w.nz * 0.5); if (e < 0) e = s;
        for (const [k, path] of this.spread(e, R)) {
          const dx = G.cx(k) - ex, dz = G.cz(k) - ez, d = Math.hypot(dx, dz) || 1e-3, facing = Math.max(0, (dx * w.nx + dz * w.nz) / d);
          const fade = Math.max(0, 1 - (path / R) ** 2), amt = (size / parts) * fade;
          const direct = this.sees(e, k) ? ((amt * 2.2) * (0.35 + 0.65 * facing)) / (1 + (d * d) / 2.5) : 0, v = direct + (amt * 0.5) / (1 + (path * path) / 16);
          addDay(this.day, k, v);
          const pull = direct + v * 0.2;
          this.flow[k * 2] -= (dx / d) * pull; this.flow[k * 2 + 1] -= (dz / d) * pull; flowW[k] += v;
        }
      }
    }
    yield;
    for (let k = 0; k < n; k++) if (this.open[k]) area[this.zone[k]] += G.cell * G.cell;
    for (let k = 0; k < n; k++) {
      if (!this.open[k]) continue;
      const r = this.zone[k];
      const knee = (a: Float32Array, m: number, cap: number) => {
        const L = lum(a, k), f = L > 1e-5 ? (cap * (1 - Math.exp(-(L * m) / cap))) / L : 0;
        for (let c = 0; c < 3; c++) a[k * 3 + c] *= f;
      };
      knee(this.lamp, LAMP_LEVEL * 0.75, LAMP_LEVEL * 1.7);
      knee(this.day, DAY_LEVEL * 0.55, DAY_LEVEL * 2.4);
      if (all[k] > 0) this.sw[k] = on[k] / all[k];
      const fill = LAMP_LEVEL * (lit[r] > 0 ? 0.3 : 0.7);
      this.lamp[k * 3] += fill * 1.08; this.lamp[k * 3 + 1] += fill; this.lamp[k * 3 + 2] += fill * 0.9;
      addDay(this.day, k, DAY_LEVEL * (0.08 + 0.35 * Math.min(1, (glazed[r] / Math.max(4, area[r])) * 5)));
      const f = 1 / Math.max(1e-4, flowW[k] * 1.3, Math.hypot(this.flow[k * 2], this.flow[k * 2 + 1]) * 1.4);
      this.flow[k * 2] *= f; this.flow[k * 2 + 1] *= f;
    }
    yield;
    this.bleed();
  }

  measure(samples: FieldSample[], which: 'day' | 'lamp') { return atOnce(this.measureSteps(samples, which)); }
  *measureSteps(samples: FieldSample[], which: 'day' | 'lamp'): Generator<void, boolean> {
    const G = this.G, acc = new Float32Array(G.n * 4);
    for (const s of samples) {
      const v = s[which]; if (!v || s.y < this.y - 0.2 || s.y > this.y + 2.3) continue;
      const k = G.at(s.x, s.z); if (k < 0 || !this.open[k]) continue;
      for (let c = 0; c < 3; c++) acc[k * 4 + c] += v[c] * s.w;
      acc[k * 4 + 3] += s.w;
    }
    return yield* this.sumSteps(acc, which);
  }

  measureSums(acc: Float32Array, which: 'day' | 'lamp') { return atOnce(this.sumSteps(acc, which)); }
  *sumSteps(acc: Float32Array, which: 'day' | 'lamp'): Generator<void, boolean> {
    const G = this.G, n = G.n, into = this[which];
    let any = false;
    const val = new Float32Array(n * 3), has = new Uint8Array(n);
    for (let k = 0; k < n; k++) if (acc[k * 4 + 3] > 0) { any = true; has[k] = 1; for (let c = 0; c < 3; c++) val[k * 3 + c] = acc[k * 4 + c] / acc[k * 4 + 3]; }
    if (!any) return false;
    const roomSum = new Float64Array(this.rooms.length * 4);
    for (let k = 0; k < n; k++) if (has[k]) { const r = this.zone[k] * 4; for (let c = 0; c < 3; c++) roomSum[r + c] += val[k * 3 + c]; roomSum[r + 3]++; }
    this.rooms.forEach((_, r) => { if (roomSum[r * 4 + 3] > 0) this.seen[which][r] = 1; });
    const touched = (k: number) => this.zone[k] >= 0 && roomSum[this.zone[k] * 4 + 3] > 0;
    for (let pass = 0; pass < 24; pass++) {
      yield;
      const next = has.slice(); let grew = false;
      for (let k = G.nx + 1; k < n - G.nx - 1; k++) {
        if (has[k] || !this.open[k] || !touched(k)) continue;
        let m = 0;
        for (const o of [1, -1, G.nx, -G.nx]) if (has[k + o] && this.zone[k + o] === this.zone[k]) { m++; for (let c = 0; c < 3; c++) val[k * 3 + c] += val[(k + o) * 3 + c]; }
        if (m) { for (let c = 0; c < 3; c++) val[k * 3 + c] /= m; next[k] = 1; grew = true; }
      }
      has.set(next); if (!grew) break;
    }
    for (let k = 0; k < n; k++) if (!has[k] && touched(k)) for (let c = 0; c < 3; c++) val[k * 3 + c] = roomSum[this.zone[k] * 4 + c] / roomSum[this.zone[k] * 4 + 3];
    const R = 3;
    for (const stride of [1, G.nx]) {
      yield;
      const src = val.slice();
      for (let k = 0; k < n; k++) {
        if (!this.open[k] || !touched(k)) continue;
        let a = 0, b = 0, c = 0, m = 0;
        for (let t = -R; t <= R; t++) { const q = k + t * stride; if (q >= 0 && q < n && this.open[q] && this.zone[q] === this.zone[k]) { a += src[q * 3]; b += src[q * 3 + 1]; c += src[q * 3 + 2]; m++; } }
        val[k * 3] = a / m; val[k * 3 + 1] = b / m; val[k * 3 + 2] = c / m;
      }
    }
    for (let k = 0; k < n; k++) if (touched(k)) for (let c = 0; c < 3; c++) into[k * 3 + c] = val[k * 3 + c];
    yield;
    this.bleed();
    return true;
  }

  balance(which: 'day' | 'lamp') {
    const n = this.G.n, R = this.rooms.length, into = this[which], gain = which === 'day' ? this.gainDay : this.gainLamp;
    const sum = new Float64Array(R), cnt = new Float64Array(R), live = which === 'day' ? this.glazed : this.lit;
    let all = 0, cells = 0;
    for (let k = 0; k < n; k++) {
      const r = this.zone[k]; if (!this.open[k] || !this.seen[which][r]) continue;
      const L = lum(into, k); sum[r] += L; cnt[r]++;
      if (live[r] > 0) { all += L; cells++; }
    }
    if (!cells || all <= 0) return;
    const ref = all / cells, [power, lo, hi] = which === 'day' ? [0.5, 0.8, 1.6] : [0.8, 0.75, 3];
    const g = Float32Array.from(sum, (s, r) => {
      if (!cnt[r] || live[r] <= 0) return 1;
      const ratio = ref / Math.max(1e-5, s / cnt[r]);
      return ratio > 12 ? 1 : Math.min(hi, Math.max(lo, ratio ** power));
    });
    for (let k = 0; k < n; k++) if (this.open[k]) { const f = g[this.zone[k]]; gain[k] = f; for (let c = 0; c < 3; c++) into[k * 3 + c] *= f; }
    this.balanced = true;
    this.bleed();
  }

  follow() {
    for (let k = 0; k < this.G.n; k++) { this.gainDay[k] = this.gainLamp[k]; for (let c = 0; c < 3; c++) this.day[k * 3 + c] *= this.gainLamp[k]; }
  }

  dayShare(x: number, z: number) {
    const k = this.G.at(x, z); if (k < 0) return 0.1;
    const t = Math.min(1, Math.max(0, (lum(this.day, k) / DAY_LEVEL - 0.15) / 0.75));
    return 0.08 + 0.52 * t;
  }

  meter(x: number, z: number, R = 3.5): { day: number; lamp: number } | null {
    const k0 = this.seed(x, z); if (k0 < 0) return null;
    let d = 0, l = 0, w = 0;
    this.G.rect(x - R, z - R, x + R, z + R, (k, a, b) => {
      if (!this.open[k] || this.zone[k] !== this.zone[k0]) return;
      const q = Math.max(0, 1 - Math.hypot(a - x, b - z) / R) + 0.05;
      d += lum(this.day, k) * q; l += lum(this.lamp, k) * q; w += q;
    });
    return w > 0 ? { day: d / w, lamp: l / w } : null;
  }

  private bleed() {
    const G = this.G, n = G.n;
    let has = Uint8Array.from(this.open);
    for (let pass = 0; pass < 4; pass++) {
      const next = has.slice();
      for (let k = G.nx + 1; k < n - G.nx - 1; k++) {
        if (has[k]) continue;
        let m = 0; const acc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        for (const o of [1, -1, G.nx, -G.nx]) {
          const q = k + o; if (!has[q]) continue; m++;
          for (let c = 0; c < 3; c++) { acc[c] += this.day[q * 3 + c]; acc[c + 3] += this.lamp[q * 3 + c]; }
          acc[6] += this.sw[q]; acc[7] += this.flow[q * 2]; acc[8] += this.flow[q * 2 + 1]; acc[9] += this.gainDay[q]; acc[10] += this.gainLamp[q];
        }
        if (!m) continue;
        for (let c = 0; c < 3; c++) { this.day[k * 3 + c] = acc[c] / m; this.lamp[k * 3 + c] = acc[c + 3] / m; }
        this.sw[k] = acc[6] / m; this.flow[k * 2] = acc[7] / m; this.flow[k * 2 + 1] = acc[8] / m;
        this.gainDay[k] = acc[9] / m; this.gainLamp[k] = acc[10] / m;
        next[k] = 1;
      }
      has = next;
    }
    for (let k = 0; k < n; k++) if (!has[k]) { this.lamp.set([0.2, 0.19, 0.17], k * 3); this.day.set([0.05, 0.05, 0.05], k * 3); }
  }
}

const lum = (a: Float32Array, k: number) => a[k * 3] * 0.2126 + a[k * 3 + 1] * 0.7152 + a[k * 3 + 2] * 0.0722;
const addDay = (a: Float32Array, k: number, v: number) => { a[k * 3] += v * 0.93; a[k * 3 + 1] += v; a[k * 3 + 2] += v * 1.1; };
const D = Math.SQRT2;
const STEPS: P3[] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, D], [-1, 1, D], [1, -1, D], [-1, -1, D]];
