import { MIST, WATER, type Air } from './air.ts';
import type { Rgb } from './api.ts';

const FOAM: Rgb = [0.95, 0.97, 1];
import { clamp, ramp } from './kinds.ts';

export interface Jet {
  owner: number;
  x: number; y: number; z: number;
  big: boolean;
  lx: number; lz: number;
  age: number;
  flow: number;
  off: boolean;
  debt: number[];
  soak: number;
}

const HOLD = 26, EASE = 10;
const RATES_BIG = [64, 24, 150, 6, 24], RATES_SMALL = [24, 8, 50, 2, 5];

export function pressure(age: number) {
  const rise = ramp(0, 0.5, age), surge = 1 + 0.12 * Math.exp(-Math.max(0, age - 0.4) * 1.5);
  return rise * surge * (1 - ramp(HOLD, HOLD + EASE, age) * 0.85) * (1 - ramp(HOLD + EASE, HOLD + EASE + 3, age));
}

export class Water {
  readonly jets: Jet[] = [];
  private air: Air;
  private most: number;
  wet: (x: number, y: number, z: number, size: number) => void = () => {};

  constructor(air: Air, most: number) { this.air = air; this.most = most; }

  start(owner: number, x: number, y: number, z: number, big: boolean, dx: number, dz: number) {
    const old = this.jets.find((j) => j.owner === owner && !j.off);
    if (old) return old;
    const on = this.jets.filter((j) => !j.off);
    if (on.length >= this.most) on[0].off = true;
    const lean = big ? 0.35 : 0.8;
    const j: Jet = { owner, x, y, z, big, lx: dx * lean + this.air.sym(0.3), lz: dz * lean + this.air.sym(0.3), age: 0, flow: 0, off: false, debt: [0, 0, 0, 0, 0], soak: 0.6 };
    this.jets.push(j);
    this.air.splash(x, y, z, big ? 1.4 : 0.7);
    return j;
  }
  stop(owner: number) { for (const j of this.jets) if (j.owner === owner) j.off = true; }
  clear() { this.jets.length = 0; }

  update(dt: number, ex: number, ez: number, range: number) {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      j.age += dt;
      j.flow = j.off ? Math.max(0, j.flow - dt * 1.6) : clamp(pressure(j.age), 0, 1.2);
      if ((j.off || j.age > 5) && j.flow <= 0) { this.jets.splice(i, 1); continue; }
      const far = Math.hypot(j.x - ex, j.z - ez);
      if (far > range) { if (j.off || j.age > HOLD) this.jets.splice(i, 1); continue; }
      if ((j.soak -= dt) <= 0 && j.flow > 0.2) {
        j.soak = 2.4;
        this.wet(j.x + j.lx, j.y, j.z + j.lz, (j.big ? 3 : 1.2) + (j.big ? 4 : 1.2) * ramp(0, 12, j.age));
      }
      this.emit(j, dt, far > range * 0.5 ? 0.5 : 1);
    }
  }

  private emit(j: Jet, dt: number, lod: number) {
    const A = this.air, rates = j.big ? RATES_BIG : RATES_SMALL, f = Math.min(1, j.flow);
    const up = (j.big ? 11.5 : 5.5) * Math.sqrt(j.flow) * (1 + 0.05 * Math.sin(j.age * 7.3)), size = j.big ? 1 : 0.32;
    const load = A.density * (A.port?.load() ?? 1) * lod * (0.3 + 0.7 * f);
    const base = j.y + (j.big ? 0.12 : 0.3);
    if (!A.port) {
      if ((j.debt[0] -= dt) <= 0) { j.debt[0] = 0.15; A.fx?.burst('splash', { x: j.x, y: j.y + 0.6, z: j.z }, { count: 10, scale: j.big ? 2 : 1, dir: { x: 0, y: 1, z: 0 }, velocity: { x: 0, y: up * 0.5, z: 0 } }); }
      return;
    }
    const apex = (up * up) / 30;
    for (let c = 0; c < rates.length; c++) {
      j.debt[c] += rates[c] * load * dt;
      const n = Math.floor(j.debt[c]);
      j.debt[c] -= n;
      for (let i = 0; i < n; i++) {
        const a = A.r() * 6.283, ca = Math.cos(a), sa = Math.sin(a);
        switch (c) {
          case 0: {
            const sp = up * A.between(0.85, 1.08), o = A.between(0.1, 1.4) * size, lag = A.r() * dt;
            const s = A.put('spray', j.x + ca * 0.05, base + sp * lag, j.z + sa * 0.05, j.lx + ca * o, sp, j.lz + sa * o, 0.36 * size + 0.04, 1.35 * size * A.between(0.7, 1.2) + 0.05, (up / 10) * A.between(0.8, 1.1), FOAM, 0.75, j.y);
            s.stretch = 2.3; s.drag = 0.35; s.wind = 0.3; A.go(); break;
          }
          case 1: {
            const h = apex * A.between(0.6, 1.05), o = A.between(0.5, 2.3) * size + 0.2;
            const s = A.put('mist', j.x + j.lx * 0.8 + ca * 0.2, base + h, j.z + j.lz * 0.8 + sa * 0.2, j.lx + ca * o, up * A.between(0.15, 0.4), j.lz + sa * o, 0.7 * size + 0.1, 1.9 * size + 0.3, A.between(0.8, 1.4), FOAM, 0.28, j.y);
            s.gravity = 6.5; s.drag = 1.1; A.go(); break;
          }
          case 2: {
            const sp = up * A.between(0.55, 1), o = A.between(0.8, 3) * (j.big ? 1 : 0.5);
            A.put('drop', j.x, base + 0.1, j.z, j.lx + ca * o, sp, j.lz + sa * o, A.between(0.04, 0.075) * (j.big ? 1 : 0.6), 0.035 * size + 0.01, 3.2, FOAM, 0.7, j.y); A.go(); break;
          }
          case 3: {
            const r = A.between(0.5, 3) * (j.big ? 1 : 0.3);
            if (j.age < (up / 6)) break;
            A.put('mist', j.x + ca * r, j.y + 0.3, j.z + sa * r, ca * 0.8, 0.3, sa * 0.8, 0.8 * size + 0.2, 2.6 * size + 0.4, A.between(1.8, 2.8), MIST, 0.12, j.y); A.go(); break;
          }
          default: {
            const r = (i % 3 ? A.between(0.6, 3.2) : 0.15) * (j.big ? 1 : 0.35), x = j.x + j.lx * 1.5 + ca * r, z = j.z + j.lz * 1.5 + sa * r;
            if (i % 3 && j.age < up / 7) break;
            if (i % 4 === 0) { A.put('crown', x, j.y, z, 0, 0, 0, 0.3, (i % 3 ? 0.7 : 1.6) * (j.big ? 1 : 0.5), 0.35, FOAM, 0.5, j.y); A.go(); }
            else { A.put('drop', x, j.y + 0.03, z, A.sym(1.2), A.between(1, 2.4), A.sym(1.2), 0.035, 0.03, 0.6, WATER, 0.5, j.y); A.go(); }
          }
        }
      }
    }
  }
}
