import type { FloorLight } from '../../hero-daylight.ts';

export interface Fixture { x: number; y: number; z: number; power: number; range: number }
export interface Key { x: number; z: number; lead: number;   run: number;   lit: number }
export const newKey = (): Key => ({ x: 0, z: 1, lead: 0, run: 0.5, lit: 1 });

export const RUN = { window: 0.75, lampLow: 0.6, lampHigh: 0.3, flat: 0.25 };

const lum = (a: Float32Array, k: number) => a[k * 3] * 0.2126 + a[k * 3 + 1] * 0.7152 + a[k * 3 + 2] * 0.0722;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const BIN = 8, FAR = 12;

type Raw = { at?: unknown; y?: unknown; level?: unknown; intensity?: unknown; range?: unknown };

export function fixturesOf(listed: unknown, origin: readonly number[], level: number, y: number, h: number): Fixture[] {
  const out: Fixture[] = [];
  if (!Array.isArray(listed)) return out;
  for (const q of listed as (Raw | null)[]) {
    const at = q?.at, power = fin(q?.intensity) ? q.intensity : 3;
    if (!q || !Array.isArray(at) || at.length < 2 || !at.every(fin) || power <= 0) continue;
    const three = at.length === 3, up = three ? at[1] + origin[1] : fin(q.y) ? q.y + origin[1] : y + 2.6;
    if (fin(q.level) ? q.level !== level : up < y - 0.5 || up > y + h) continue;
    out.push({ x: at[0] + origin[0], y: up, z: at[three ? 2 : 1] + origin[2], power, range: Math.min(FAR, Math.max(4, fin(q.range) ? q.range : 10)) });
  }
  return out;
}

export class Hall {
  readonly f: FloorLight;
  private unit: number; private fill: number;
  private bins = new Map<number, Fixture[]>();
  private g = [0, 0];

  constructor(f: FloorLight, fixtures: Fixture[], unit = 1, fill = 0) {
    this.f = f; this.unit = unit; this.fill = fill;
    for (const p of fixtures) {
      const k = this.bin(Math.floor(p.x / BIN), Math.floor(p.z / BIN)), l = this.bins.get(k);
      if (l) l.push(p); else this.bins.set(k, [p]);
    }
  }
  private bin(i: number, j: number) { return (i + 32768) * 65536 + j + 32768; }

  private seed(x: number, z: number) {
    const G = this.f.G, R = this.f.room, k = G.near(x, z);
    if (R[k] >= 0) return k;
    for (const d of [0.6, 1.2]) for (let i = 0; i < 8; i++) {
      const q = G.at(x + Math.cos(i * 0.785) * d, z + Math.sin(i * 0.785) * d);
      if (q >= 0 && R[q] >= 0) return q;
    }
    return k;
  }

  key(x: number, y: number, z: number, sky: number, out: Key) {
    const f = this.f, G = f.G, k0 = this.seed(x, z), room = f.room[k0], R = Math.max(1.2, G.cell * 1.5);
    const ci = k0 % G.nx, cj = (k0 - ci) / G.nx, n = Math.ceil(R / G.cell);
    let day = 0, lamp = 0, fx = 0, fz = 0, w = 0;
    for (let j = Math.max(0, cj - n); j <= Math.min(G.nz - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(G.nx - 1, ci + n); i++) {
      const k = j * G.nx + i;
      if (f.room[k] !== room) continue;
      const q = Math.max(0, 1 - Math.hypot(G.x(k) - x, G.z(k) - z) / R) + 0.05;
      day += lum(f.day, k) * q; lamp += lum(f.lamps, k) * q; fx += f.flow[k * 2] * q; fz += f.flow[k * 2 + 1] * q; w += q;
    }
    day = (day / w) * sky * this.unit; lamp = (lamp / w) * this.unit; fx /= w; fz /= w;
    let fl = Math.hypot(fx, fz), dayLead = clamp01(fl * 1.5);
    if (fl > 1e-3) { fx /= fl; fz /= fl; }
    if (dayLead < 0.3 && day > 0.02) {
      const [gx, gz] = this.slope(f.day, k0, x, z);
      fl = Math.hypot(gx, gz);
      const lean = Math.min(0.7, fl * 4);
      if (fl > 1e-3 && lean > dayLead) { fx = gx / fl; fz = gz / fl; dayLead = lean; }
    }

    let lx = 0, lz = 0, all = 0, close = 0, top = 0, tx = 0, tz = 0, trun = 0;
    if (lamp > 0.01 && this.bins.size) {
      for (let j = Math.floor((z - FAR) / BIN); j <= Math.floor((z + FAR) / BIN); j++) for (let i = Math.floor((x - FAR) / BIN); i <= Math.floor((x + FAR) / BIN); i++) {
        const list = this.bins.get(this.bin(i, j));
        if (!list) continue;
        for (const p of list) {
          const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), h = p.y - y;
          if (d > p.range || h < 0.5) continue;
          const k = G.at(p.x, p.z);
          if (k < 0 || (f.room[k] !== room && d > 1.5)) continue;
          const e = (p.power * (1 - (d / p.range) ** 2)) / (1 + (d * d + h * h) / 9);
          const ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 0, side = d / Math.hypot(d, h * 0.6);
          const sure = clamp01(1.6 - (d / Math.max(2.5, h)) * 0.6);
          lx += ux * e * side * sure; lz += uz * e * side * sure; all += e; close = Math.max(close, sure);
          if (e > top) { top = e; tx = ux * side * sure; tz = uz * side * sure; trun = d / h; }
        }
      }
    }
    let lampLead = 0, lampRun = 0.5;
    if (all > 0) {
      const own = (top / all) * 0.4;
      lx = (lx / all) * (1 - own) + tx * own; lz = (lz / all) * (1 - own) + tz * own;
      const l = Math.hypot(lx, lz);
      lampLead = clamp01((l - 0.1) * 1.5);
      if (l > 1e-3) { lx /= l; lz /= l; }
      lampRun = Math.min(RUN.lampLow, Math.max(RUN.lampHigh, trun * 0.6));
    }
    if (close < 0.5 && lamp > 0.02) {
      const [gx, gz] = this.slope(f.lamps, k0, x, z), l = Math.hypot(gx, gz);
      const lean = Math.min(0.4, Math.max(0, l - 0.04) * 4);
      if (l > 1e-3 && lean > lampLead) { lx = gx / l; lz = gz / l; lampLead = lean; lampRun = 0.45; }
    }

    const a = (day * dayLead) ** 2, b = (lamp * lampLead) ** 2, sum = a + b, total = day + lamp + this.fill * this.unit;
    out.lit = clamp01((total - 0.03) / 0.25);
    if (sum < 1e-8) { out.lead = 0; out.run = RUN.flat; return out; }
    const vx = (fx * a + lx * b) / sum, vz = (fz * a + lz * b) / sum, v = Math.hypot(vx, vz);
    if (v > 1e-3) { out.x = vx / v; out.z = vz / v; }
    const share = (day * dayLead + lamp * lampLead) / Math.max(1e-4, total);
    out.lead = clamp01(share * 1.4) * (0.4 + 0.6 * v);
    out.run = (RUN.window * a + lampRun * b) / sum;
    return out;
  }

  private slope(A: Float32Array, k0: number, x: number, z: number) {
    const f = this.f, G = f.G, room = f.room[k0], step = Math.max(1.5, G.cell);
    let n = 0, sx = 0, sz = 0, sv = 0, sxx = 0, szz = 0, sxv = 0, szv = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const dx = i * step, dz = j * step, k = G.at(x + dx, z + dz);
      if (k < 0 || f.room[k] !== room) continue;
      const v = lum(A, k);
      n++; sx += dx; sz += dz; sv += v; sxx += dx * dx; szz += dz * dz; sxv += dx * v; szv += dz * v;
    }
    const mean = Math.max(0.05, sv / Math.max(1, n)), vx = sxx - (sx * sx) / (n || 1), vz = szz - (sz * sz) / (n || 1);
    this.g[0] = n >= 6 && vx > 4 ? (sxv - (sx * sv) / n) / vx / mean : 0;
    this.g[1] = n >= 6 && vz > 4 ? (szv - (sz * sv) / n) / vz / mean : 0;
    return this.g;
  }
}
