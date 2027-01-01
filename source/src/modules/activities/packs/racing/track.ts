import type { Road, XZ } from '../../../../core/data.ts';
import type { Path } from '../../graph.ts';
import { isCarRoad, isWalkable, type Sites } from '../../sites.ts';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export interface Chassis {
  bike: boolean;
  halfW: number; halfL: number; wheelbase: number;
  accel: number; brake: number; grip: number; steer: number;
}
export const CAR: Chassis = { bike: false, halfW: 1, halfL: 2.35, wheelbase: 2.7, accel: 8, brake: 10, grip: 13, steer: 0.58 };
export const BIKE: Chassis = { bike: true, halfW: 0.4, halfL: 0.95, wheelbase: 1.14, accel: 3, brake: 5, grip: 8.5, steer: 0.6 };

export const fade = (ch: Chassis, v: number) => 1 - Math.min(0.8, (ch.bike ? 0.6 : 1) * (v / (ch.bike ? 14 : 70)) ** 2);

export interface Form { top: number; grip: number; brake: number; accel: number }
export const REFERENCE: Record<'car' | 'bike', Form> = {
  car: { top: 62, grip: 11, brake: 9, accel: 9 },
  bike: { top: 10.5, grip: 7, brake: 4.5, accel: 3.5 },
};
export const scaled = (f: Form, k: number): Form => {
  const up = Math.max(0, k - 1);
  return { top: f.top * (k - up / 2), grip: f.grip * (k - up * 0.6) ** 2, brake: f.brake * Math.min(1.1, k * k), accel: f.accel * k * k * (1 + 3 * up) };
};

export interface Figures { sprint: number; grip: number; brake: number; topSpeed: number }

export function formOf(f: Figures): Form {
  const R = REFERENCE.car, by = (v: number, ref: number) => (Number.isFinite(v) && v > 0 ? v / ref : 1);
  return {
    top: R.top * by(f.topSpeed, 68) ** 0.8,
    grip: R.grip * by(f.grip, 2.0336) ** 0.6,
    brake: R.brake * by(f.brake, 15.93) ** 0.6,
    accel: R.accel / by(Number.isFinite(f.sprint) ? f.sprint : 20, 3.0567),
  };
}

const GAP = 2;

export interface Spot { x: number; z: number; dx: number; dz: number }

export class Track {
  readonly n: number;
  readonly gap: number;
  readonly length: number;
  readonly ch: Chassis;
  x: Float32Array; z: Float32Array;
  dx: Float32Array; dz: Float32Array;
  k: Float32Array;
  lo: Float32Array; hi: Float32Array;
  width: Float32Array;
  oneway: Uint8Array;
  line: Float32Array;

  constructor(path: Path, ch: Chassis, road?: (at: XZ, dx: number, dz: number, fallback: number) => Stretch) {
    this.ch = ch;
    this.length = path.length;
    const n = (this.n = Math.max(3, Math.round(path.length / GAP) + 1));
    this.gap = path.length / (n - 1) || GAP;
    const f = () => new Float32Array(n);
    this.x = f(); this.z = f(); this.dx = f(); this.dz = f(); this.k = f(); this.lo = f(); this.hi = f(); this.width = f(); this.line = f();
    this.oneway = new Uint8Array(n);
    const ox = f(), oz = f();
    let info: Stretch = { width: 8, oneway: false };
    const cutL = f(), cutR = f();
    for (let i = 0; i < n; i++) {
      const c = path.sample(i * this.gap + (i === n - 1 ? -0.01 : 0.01));
      const p = path.sample(i * this.gap).at;
      ox[i] = this.x[i] = p[0]; oz[i] = this.z[i] = p[1];
      if (i % 3 === 0) info = road ? road(p, c.dx, c.dz, c.width) : { width: c.width, oneway: false };
      this.width[i] = info.width; this.oneway[i] = info.oneway ? 1 : 0;
      cutL[i] = -(info.left ?? 0); cutR[i] = -(info.right ?? 0);
    }
    const L = this.erode(cutL, 4), R = this.erode(cutR, 4);
    this.width = this.erode(this.width, 2);
    const half = (i: number) => Math.max(0, Math.min(ch.bike ? 2.2 : 5.5, this.width[i] / 2 - ch.halfW - (ch.bike ? 0.35 : 0.9)));
    this.headings();
    const nx = f(), nz = f();
    for (let i = 0; i < n; i++) { nx[i] = -this.dz[i]; nz[i] = this.dx[i]; }
    const reach = (i: number) => Math.min(Math.max(0, half(i) + Math.min(L[i], R[i])) * 0.75 + 0.25, ch.bike ? 1 : 3.2);
    const span = ch.bike ? 2 : 4;
    for (let it = 0; it < 40; it++) for (let j = 1; j < n - 1; j++) {
      const i = it % 2 ? n - 1 - j : j, a = Math.max(0, i - span), b = Math.min(n - 1, i + span);
      let mx = (this.x[a] + this.x[b]) / 2 - ox[i], mz = (this.z[a] + this.z[b]) / 2 - oz[i];
      const l = Math.hypot(mx, mz), r = reach(i) * Math.min(1, i / 4, (n - 1 - i) / 4);
      if (l > r) { mx *= r / l; mz *= r / l; }
      this.x[i] += (ox[i] + mx - this.x[i]) * 0.5; this.z[i] += (oz[i] + mz - this.z[i]) * 0.5;
    }
    this.headings();
    const lo = f(), hi = f();
    for (let i = 0; i < n; i++) {
      const off = (this.x[i] - ox[i]) * nx[i] + (this.z[i] - oz[i]) * nz[i], h = half(i);
      lo[i] = Math.min(h + off, Math.max(Math.min(h, 0.8), h + L[i]) + off); hi[i] = Math.min(h - off, Math.max(Math.min(h, 0.8), h + R[i]) - off);
      if (lo[i] + hi[i] < 0) { lo[i] = off; hi[i] = -off; }
    }
    const a = this.erode(lo, 3), b = this.erode(hi, 3);
    for (let i = 0; i < n; i++) {
      if (a[i] + b[i] < 0) { a[i] = lo[i]; b[i] = hi[i]; }
      this.lo[i] = -a[i]; this.hi[i] = b[i]; this.line[i] = clamp(0, this.lo[i], this.hi[i]);
    }
    this.taper();
  }

  private taper() {
    const { lo, hi, n } = this, d = this.ch.bike ? 0.5 : 0.35;
    const fix = (i: number, j: number) => {
      const l = Math.max(lo[i], lo[j] - d), h = Math.min(hi[i], hi[j] + d);
      if (l <= h) { lo[i] = l; hi[i] = h; }
    };
    for (let i = 1; i < n; i++) fix(i, i - 1);
    for (let i = n - 2; i >= 0; i--) fix(i, i + 1);
    for (let i = 0; i < n; i++) this.line[i] = clamp(this.line[i], lo[i], hi[i]);
  }

  private erode(a: Float32Array, w: number) {
    const o = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) { let m = a[i]; for (let j = Math.max(0, i - w); j <= Math.min(a.length - 1, i + w); j++) if (a[j] < m) m = a[j]; o[i] = m; }
    return o;
  }

  private headings() {
    const { n, x, z } = this;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
      this.dx[i] = (x[b] - x[a]) / l; this.dz[i] = (z[b] - z[a]) / l;
    }
    const w = this.ch.bike ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
      const ang = Math.atan2(this.dx[a] * this.dz[b] - this.dz[a] * this.dx[b], this.dx[a] * this.dx[b] + this.dz[a] * this.dz[b]);
      let len = 0;
      for (let j = a; j < b; j++) len += Math.hypot(x[j + 1] - x[j], z[j + 1] - z[j]);
      this.k[i] = ang / Math.max(1, len);
    }
  }

  i(s: number) { return clamp(Math.round(s / this.gap), 0, this.n - 1); }

  at(s: number, o = 0, out: Spot = { x: 0, z: 0, dx: 0, dz: -1 }) {
    const c = clamp(s, 0, this.length), u = c / this.gap, i = Math.min(this.n - 2, Math.floor(u)), t = u - i;
    let dx = this.dx[i] + (this.dx[i + 1] - this.dx[i]) * t, dz = this.dz[i] + (this.dz[i + 1] - this.dz[i]) * t;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const e = s - c;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + dx * e - dz * o;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t + dz * e + dx * o;
    out.dx = dx; out.dz = dz;
    return out;
  }

  project(px: number, pz: number, s: number, back = 16, ahead = 30, out = { s: 0, o: 0, d: 0 }) {
    const { x, z, n } = this;
    let best = Infinity, bi = 0, bt = 0;
    const i0 = Math.min(n - 2, this.i(s - back)), i1 = clamp(this.i(s + ahead), i0, n - 2);
    for (let i = i0; i <= i1; i++) {
      const ex = x[i + 1] - x[i], ez = z[i + 1] - z[i], l2 = ex * ex + ez * ez || 1e-6;
      const t = clamp(((px - x[i]) * ex + (pz - z[i]) * ez) / l2, 0, 1), qx = x[i] + ex * t - px, qz = z[i] + ez * t - pz, d = qx * qx + qz * qz;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    const qx = px - (x[bi] + (x[bi + 1] - x[bi]) * bt), qz = pz - (z[bi] + (z[bi + 1] - z[bi]) * bt);
    const dx = this.dx[bi], dz = this.dz[bi];
    out.o = qz * dx - qx * dz; out.d = Math.sqrt(best); out.s = (bi + bt) * this.gap;
    const along = qx * dx + qz * dz;
    if ((bi === n - 2 && bt >= 1 && along > 0) || (bi === 0 && bt <= 0 && along < 0)) { out.s += clamp(along, -back, ahead); out.d = Math.abs(out.o); }
    return out;
  }

  yaw(s: number) { const i = this.i(s); return Math.atan2(-this.dx[i], -this.dz[i]); }

  block(px: number, pz: number, r: number, s: number, len = r, solid = false) {
    const p = this.project(px, pz, s, 14, 14);
    if (p.d > 12) return;
    const c = this.i(p.s), w = Math.ceil((len + this.ch.halfL) / this.gap), clear = r + this.ch.halfW + (solid ? 0.5 : 0.4);
    for (let i = Math.max(0, c - w); i <= Math.min(this.n - 1, c + w); i++) {
      const left = p.o - clear, right = p.o + clear, lo = this.lo[i], hi = this.hi[i];
      if (left >= hi || right <= lo) continue;
      const over = Math.abs(p.o) < 0.01 ? 0 : Math.sign(p.o), slack = (this.ch.bike ? 0.8 : 1) + (solid ? 2 : 0);
      if (left - lo > hi - right || (left - lo === hi - right && over >= 0)) { this.hi[i] = Math.max(left, lo - slack); this.lo[i] = Math.min(lo, this.hi[i]); }
      else { this.lo[i] = Math.min(right, hi + slack); this.hi[i] = Math.max(hi, this.lo[i]); }
      this.line[i] = clamp(this.line[i], this.lo[i], this.hi[i]);
    }
  }
  settle() {
    this.taper();
    const { line, n } = this, d = this.ch.bike ? 0.35 : 0.3;
    for (let i = 1; i < n; i++) line[i] = clamp(clamp(line[i], line[i - 1] - d * this.gap, line[i - 1] + d * this.gap), this.lo[i], this.hi[i]);
    for (let i = n - 2; i >= 0; i--) line[i] = clamp(clamp(line[i], line[i + 1] - d * this.gap, line[i + 1] + d * this.gap), this.lo[i], this.hi[i]);
  }

  profile(top: number, lat: number, brake = this.ch.brake * 0.65, acc = 0, falloff = false, open = false) {
    const { n } = this, v = new Float32Array(n), floor = this.ch.bike ? 3 : 6.5;
    for (let i = 0; i < n; i++) {
      let k = Math.abs(this.k[i]);
      k = Math.max(k, Math.abs(this.k[Math.min(n - 1, i + 1)]) * 0.9);
      const cap = this.ch.bike || open ? top : top * (0.55 + 0.45 * clamp((this.hi[i] - this.lo[i] - 1.5) / 4, 0, 1));
      v[i] = Math.min(cap, Math.max(floor, Math.sqrt(lat / Math.max(1e-4, k))));
    }
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * this.gap));
    if (acc > 0) {
      if (falloff) v[0] = 0.5;
      for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * (falloff ? fade(this.ch, v[i - 1]) : 1) * this.gap));
    }
    return v;
  }
  ceiling(f: Form) { return this.profile(f.top, f.grip, f.brake); }
  lap(f: Form) { return this.timeOf(this.profile(f.top, f.grip, f.brake, f.accel, true)); }
  fit(base: Form, ratio: number): Form {
    const want = this.lap(base) * ratio;
    let lo = 0.4, hi = 2;
    for (let i = 0; i < 16; i++) { const k = (lo + hi) / 2; if (this.lap(scaled(base, k)) > want) lo = k; else hi = k; }
    return scaled(base, (lo + hi) / 2);
  }

  openLap(f: Form) { return this.timeOf(this.profile(f.top, f.grip, f.brake, f.accel, true, true)); }
  clock(f: Form) {
    const v = this.profile(f.top, f.grip, f.brake, f.accel, true), c = new Float32Array(this.n);
    for (let i = 0; i < this.n - 1; i++) c[i + 1] = c[i] + (2 * this.gap) / (v[i] + v[i + 1]);
    return c;
  }
  timeOf(v: Float32Array) { let t = 0; for (let i = 0; i < this.n - 1; i++) t += (2 * this.gap) / (v[i] + v[i + 1]); return t; }
}

export interface GridSlot { s: number; o: number }

export function gridSlots(t: Track, count: number): GridSlot[] {
  const bike = t.ch.bike, row = bike ? 3.4 : 9;
  let lo = -Infinity, hi = Infinity;
  for (let s = 0; s <= row * count; s += 2) { const i = t.i(s); lo = Math.max(lo, t.lo[i]); hi = Math.min(hi, t.hi[i]); }
  if (lo > hi) lo = hi = t.line[0];
  const mid = (lo + hi) / 2, room = hi - lo, sep = bike ? 1.3 : 3.1;
  const out: GridSlot[] = [];
  if (room >= sep) {
    const d = Math.min(room / 2, bike ? 0.9 : 1.8);
    const pitch = bike ? 4.4 : 12, stagger = bike ? 1.4 : 4;
    for (let j = count - 1; j >= 0; j--) {
      const k = count - 1 - j, r = Math.floor(k / 2), lead = k % 2;
      out.unshift({ s: r * pitch + lead * stagger, o: mid + (lead ? -d : d) });
    }
  } else {
    const d = room / 2;
    for (let j = 0; j < count; j++) out.push({ s: (count - 1 - j) * row, o: mid + (j % 2 ? d : -d) });
  }
  return out;
}

export interface Stretch { width: number; oneway: boolean;   left?: number; right?: number }

function parking(r: Road, side: number) {
  const t = r.tags ?? {}, n = side > 0 ? 'right' : 'left';
  if (r.bridge || t.junction || !/primary|secondary|tertiary|residential/.test(r.kind)) return 0;
  const tag = t[`parking:${n}`] ?? t['parking:both'] ?? t[`parking:lane:${n}`] ?? t['parking:lane:both'];
  const lanes = Math.max(1, Math.round(r.lanes || 2));
  if (tag === undefined ? r.kind === 'primary' || (!r.oneway && lanes % 2) || r.bikeLane || Number(t['lanes:both_ways']) > 0 : /^(no|separate|fire_lane)|diagonal|perpendicular/.test(tag)) return 0;
  const k = r.oneway ? lanes : Math.max(1, Math.floor(lanes / 2)), w = clamp((r.oneway ? r.width : r.width / 2) / k, 2.7, 3.5);
  const outer = r.oneway ? ((k - 1) / 2) * w : (k - 0.5) * w;
  return r.width / 2 - 2.05 >= outer + (tag === undefined ? 1.5 : 1.25) ? 1.9 : 0;
}

export function roadWidths(sites: Sites, bike: boolean) {
  const ok = (r: Road) => (bike ? isWalkable(r) && r.kind !== 'steps' : isCarRoad(r));
  return (at: XZ, dx: number, dz: number, fallback: number): Stretch => {
    let best: Road | undefined, score = Infinity, dir = 1;
    for (const h of sites.geo.roadsNear(at[0], at[1], 4, ok)) {
      const dot = h.dx * dx + h.dz * dz, align = Math.abs(dot);
      const c = h.dist + (1 - align) * 6 + (h.road.kind === 'service' ? 2 : 0);
      if (align > 0.7 && c < score) { score = c; best = h.road; dir = dot > 0 ? 1 : -1; }
    }
    if (!best) return { width: fallback, oneway: false };
    return { width: best.width || fallback, oneway: !!best.oneway, left: parking(best, -dir), right: parking(best, dir) };
  };
}
