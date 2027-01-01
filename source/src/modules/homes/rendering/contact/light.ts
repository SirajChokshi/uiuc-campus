import type { FieldBox, FloorField } from '../../hifi-field.ts';

export interface Levels {
  day: number; lamp: number; on: number; share(x: number, z: number): number;
  ruled?: (k: number) => number; burns?: (p: Fixture) => boolean;
}
export interface Fixture { x: number; y: number; z: number; power: number; range: number; switchable: boolean; room?: string }

export interface Key { x: number; z: number; lead: number;   run: number;   lit: number }
export const newKey = (): Key => ({ x: 0, z: 1, lead: 0, run: 0.6, lit: 1 });

const lum = (a: Float32Array, k: number) => a[k * 3] * 0.2126 + a[k * 3 + 1] * 0.7152 + a[k * 3 + 2] * 0.0722;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const RUN = { window: 0.85, lampLow: 0.75, lampHigh: 0.4 };

export function seedAt(f: FloorField, x: number, z: number, R = 0.8) {
  const G = f.G, k = G.at(x, z);
  if (k >= 0 && f.open[k]) return k;
  let best = -1, bd = Infinity;
  G.rect(x - R, z - R, x + R, z + R, (q, a, b) => { const d = Math.hypot(a - x, b - z); if (f.open[q] && d < bd) { bd = d; best = q; } });
  return best;
}

export function sees(f: FloorField, a: number, b: number) {
  const N = f.G.nx, ai = a % N, aj = (a / N) | 0, di = (b % N) - ai, dj = ((b / N) | 0) - aj, s = Math.max(Math.abs(di), Math.abs(dj));
  for (let t = 1; t < s; t++) if (!f.open[(aj + Math.round((dj * t) / s)) * N + ai + Math.round((di * t) / s)]) return false;
  return true;
}

export class Floor {
  readonly f: FloorField; readonly y: number; readonly fixtures: Fixture[];
  private walls: number[] = [];
  private space: Int16Array;
  private stairs: number[][];

  constructor(f: FloorField, y: number, fixtures: Fixture[], boxes: FieldBox[], stairs: number[][]) {
    this.f = f; this.y = y; this.fixtures = fixtures; this.stairs = stairs;
    const ids = new Map<string, number>();
    this.space = new Int16Array(f.G.n).fill(-1);
    const of = new Map<number, number>();
    for (let k = 0; k < f.G.n; k++) {
      const r = f.room[k]; if (r < 0) continue;
      let s = of.get(r);
      if (s === undefined) {
        const id = f.roomAt(f.G.cx(k), f.G.cz(k))!.id, head = f.together(id)[0]?.id ?? id;
        if (!ids.has(head)) ids.set(head, ids.size);
        of.set(r, (s = ids.get(head)!));
      }
      this.space[k] = s;
    }
    for (const b of boxes) {
      const lo = b.c[1] - b.s[1] / 2 - y, hi = b.c[1] + b.s[1] / 2 - y;
      if (b.kind === 'floor' || b.kind === 'ceiling' || b.kind === 'rail' || b.kind === 'furniture' || hi < 1.2 || lo > 0.6) continue;
      this.walls.push(b.c[0], b.c[2], Math.cos(b.yaw), Math.sin(b.yaw), b.s[0] / 2, b.s[2] / 2);
    }
  }

  onStairs(x: number, z: number, grow = 0) {
    for (const r of this.stairs) if (x > r[0] - grow && z > r[1] - grow && x < r[2] + grow && z < r[3] + grow) return true;
    return false;
  }

  key(x: number, z: number, L: Levels, out: Key): boolean {
    const f = this.f, G = f.G, k0 = seedAt(f, x, z);
    if (k0 < 0) return false;
    const sp = this.space[k0], R = Math.max(1, G.cell * 1.5), gate = L.lamp * L.share(x, z);
    let day = 0, lamp = 0, fx = 0, fz = 0, w = 0;
    G.rect(x - R, z - R, x + R, z + R, (k, a, b) => {
      if (!f.open[k] || this.space[k] !== sp) return;
      const q = Math.max(0, 1 - Math.hypot(a - x, b - z) / R) + 0.05;
      day += lum(f.day, k) * q; lamp += lum(f.lamp, k) * (1 - (L.ruled ? L.ruled(k) : f.sw[k]) * (1 - L.on)) * q;
      fx += f.flow[k * 2] * q; fz += f.flow[k * 2 + 1] * q; w += q;
    });
    if (w <= 0) return false;
    day = (day / w) * L.day; lamp = (lamp / w) * gate; fx /= w; fz /= w;
    let fl = Math.hypot(fx, fz), dayLead = clamp01(fl * 1.8);
    if (fl > 1e-3) { fx /= fl; fz /= fl; }
    if (dayLead < 0.3 && day > 0.01) {
      const [gx, gz] = this.slope(f.day, k0, x, z);
      fl = Math.hypot(gx, gz);
      if (fl > 1e-3 && clamp01(fl * 3) > dayLead) { fx = gx / fl; fz = gz / fl; dayLead = clamp01(fl * 3); }
    }

    let lx = 0, lz = 0, all = 0, top = 0, tx = 0, tz = 0, trun = 0;
    if (lamp > 0.005) for (const p of this.fixtures) {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), reach = Math.min(10, Math.max(3, p.range));
      if (d > reach) continue;
      const on = p.switchable ? (L.burns ? +L.burns(p) : L.on) : 1;
      if (on <= 0) continue;
      const k = seedAt(f, p.x, p.z, 0.6);
      if (k < 0 || !sees(f, k0, k)) continue;
      const h = Math.max(0.6, p.y - this.y);
      const e = (p.power * on * (h < 1.7 ? 0.6 : 1) * (1 - (d / reach) ** 2)) / (1 + (d * d + h * h) / 3);
      const ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 0, side = d / Math.hypot(d, h * 0.6);
      lx += ux * e * side; lz += uz * e * side; all += e;
      if (e > top) { top = e; tx = ux * side; tz = uz * side; trun = d / h; }
    }
    let lampLead = 0, lampRun = 0.55;
    if (all > 0) {
      lx = lx / all * 0.6 + tx * 0.4; lz = lz / all * 0.6 + tz * 0.4;
      const l = Math.hypot(lx, lz);
      lampLead = clamp01(l * 1.5);
      if (l > 1e-3) { lx /= l; lz /= l; }
      lampRun = Math.min(RUN.lampLow, Math.max(RUN.lampHigh, trun * 0.7));
    } else if (lamp > 0.01) {
      const [gx, gz] = this.slope(f.lamp, k0, x, z), l = Math.hypot(gx, gz);
      if (l > 1e-3) { lx = gx / l; lz = gz / l; lampLead = clamp01(l * 3); }
    }

    const a = (day * dayLead) ** 2, b = (lamp * lampLead) ** 2, sum = a + b;
    out.lit = clamp01((day + lamp - 0.02) / 0.12);
    if (sum < 1e-8) { out.lead = 0; out.run = 0.5; return true; }
    const vx = (fx * a + lx * b) / sum, vz = (fz * a + lz * b) / sum, v = Math.hypot(vx, vz);
    if (v > 1e-3) { out.x = vx / v; out.z = vz / v; }
    const share = (day * dayLead + lamp * lampLead) / Math.max(1e-4, day + lamp);
    out.lead = clamp01(share * 1.25) * (0.4 + 0.6 * v);
    out.run = (RUN.window * a + lampRun * b) / sum;
    return true;
  }

  private slope(A: Float32Array, k0: number, x: number, z: number): [number, number] {
    const f = this.f, G = f.G, sp = this.space[k0], here = Math.max(0.03, lum(A, k0)), out: [number, number] = [0, 0];
    for (let axis = 0; axis < 2; axis++) {
      let hi = here, lo = here, span = 0;
      for (const s of [1, -1]) {
        let val = here, far = 0;
        for (let d = 0.5; d <= 2.5; d += 0.5) {
          const k = G.at(x + (axis ? 0 : d * s), z + (axis ? d * s : 0));
          if (k < 0 || !f.open[k] || this.space[k] !== sp) break;
          val = lum(A, k); far = d;
        }
        if (s > 0) hi = val; else lo = val;
        span += far;
      }
      out[axis] = span >= 1 ? (hi - lo) / span / here : 0;
    }
    return out;
  }

  clear(x: number, z: number, dx: number, dz: number, most: number) {
    const W = this.walls;
    let best = most;
    for (let i = 0; i < W.length; i += 6) {
      const ox = x - W[i], oz = z - W[i + 1], hw = W[i + 4], hd = W[i + 5], lim = hw + hd + best;
      if (Math.abs(ox) > lim || Math.abs(oz) > lim) continue;
      const c = W[i + 2], s = W[i + 3];
      const px = ox * c - oz * s, pz = ox * s + oz * c, vx = dx * c - dz * s, vz = dx * s + dz * c;
      if (Math.abs(px) < hw && Math.abs(pz) < hd) continue;
      let t0 = 0, t1 = best;
      if (Math.abs(vx) < 1e-6) { if (Math.abs(px) > hw) continue; } else {
        const a = (-hw - px) / vx, b = (hw - px) / vx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (Math.abs(vz) < 1e-6) { if (Math.abs(pz) > hd) continue; } else {
        const a = (-hd - pz) / vz, b = (hd - pz) / vz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (t0 <= t1) best = t0;
    }
    return best;
  }

  reach(x: number, z: number, most: number, out: Float32Array, o = 0, n = out.length - o, turn = 0) {
    const f = this.f, G = f.G, stair = this.onStairs(x, z, 0.3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + turn, dx = Math.cos(a), dz = Math.sin(a);
      let r = this.clear(x, z, dx, dz, most);
      if (!stair) for (let t = 0.45; t < r; t += G.cell * 0.75) {
        const px = x + dx * t, pz = z + dz * t, k = G.at(px, pz);
        if (k >= 0 && f.open[k]) continue;
        if (this.onStairs(px, pz)) continue;
        if (r < t + G.cell * 1.5) break;
        r = t + G.cell * 0.5; break;
      }
      out[o + i] = Math.min(most, r);
    }
  }
}
