
import { L } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import type { Blow } from '../api.ts';
import type { Wreck } from '../state.ts';
import type { Fit } from './fit.ts';
import { FAILS, hash, output, stageOf, worsen, wornHarm } from './rules.ts';
import { Signage, type Panel } from './signage.ts';
import { BAR_A, CABIN, CIRCUITS, circuitAt, packWiring, PER, SIDE_A, SIDE_B, TOP, wiringOf, type Bulb, type Wiring } from './wiring.ts';

type Hit = Pick<Blow, 'x' | 'y' | 'z' | 'nx' | 'nz' | 'spread' | 'amount'> & Partial<Pick<Blow, 'force' | 'cost'>>;
const clamp01 = (x: number) => (x > 0 ? Math.min(1, x) : 0);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function gap(b: Hit, x: number, z: number, half: number, set: number) {
  const n = Math.hypot(b.nx, b.nz) || 1, nx = b.nx / n, nz = b.nz / n, dx = x - b.x, dz = z - b.z;
  const across = Math.max(0, Math.abs(dx * nz - dz * nx) - Math.max(0, b.spread) - half);
  const deep = Math.max(0, Math.abs(dx * nx + dz * nz) - set);
  return Math.hypot(across, deep * 1.3);
}

export function struck(b: Hit, x: number, y: number, z: number, set = 0.5) {
  if (!(b.amount > 0.08)) return 0;
  const near = 1 - smooth(0, 0.4 + 1.2 * b.amount, gap(b, x, z, 0.16, set));
  const over = 1 - smooth(1.2, 1.8, y - Math.max(b.y, 0.6));
  return clamp01(b.amount * 1.1 * near * over);
}

export function jolted(b: Hit, x: number, z: number, set: number, gain = 0.64) {
  const jolt = smooth(0.5, 0.8, b.amount);
  if (jolt <= 0) return 0;
  const n = Math.hypot(b.nx, b.nz) || 1, nx = b.nx / n, nz = b.nz / n, dx = x - b.x, dz = z - b.z;
  const across = Math.max(0, Math.abs(dx * nz - dz * nx) - Math.min(0.6, Math.max(0, b.spread)));
  const deep = Math.max(0, Math.abs(dx * nx + dz * nz) - set);
  return gain * jolt * (1 - smooth(0.3, 1.3, across)) * (1 - smooth(0, 1.6, deep));
}

export function felt(b: Hit, tough = 1) {
  const a = b.amount, cost = b.cost ?? 0, force = b.force ?? 0;
  if (!(tough < 1) || !(cost > 0.5) || !(a > 0)) return a;
  if (Math.abs(force - (4 + 40 * a * a)) < 0.1) return a;
  const dent = (c: number) => Math.sqrt(clamp01((c - 0.5) / 46));
  if (a > dent(cost) + 0.01) return a;
  return clamp01((a / Math.max(dent(cost), 1e-3)) * dent(cost / Math.max(tough, 0.3)));
}
const blow: Hit = { x: 0, y: 0, z: 0, nx: 0, nz: 0, spread: 0, amount: 0 };

const SHAKEN = 0.55;
const shaken = (was: number, add: number) => (was >= SHAKEN ? was : Math.min(SHAKEN, worsen(was, add)));

export class HeavyLamps {
  readonly w: Wreck;
  W: Wiring;
  readonly hurt = new Float32Array(CIRCUITS);
  readonly light = new Float32Array(CIRCUITS).fill(1);
  sign: Signage | null = null;
  signHurt = new Float32Array(0);
  signLight = new Float32Array(0);
  private model: Model | null | undefined;
  private seed: number;
  private seen = new Float32Array(8);
  private blown = false;
  broke?: (corner: number, stage: number, at: Bulb | Panel, burst: boolean) => void;

  constructor(w: Wreck, seed: number) {
    this.w = w; this.seed = seed;
    this.W = this.wire();
  }

  private wire() {
    const { model, spec } = this.w.car, hl = spec.l / 2, hw = spec.w / 2;
    this.model = model;
    this.sign?.clear();
    this.sign = model?.sign?.geo ? new Signage(model.sign.geo) : null;
    const n = this.sign?.panels.length ?? 0;
    this.signHurt = new Float32Array(n); this.signLight = new Float32Array(n).fill(1);
    return wiringOf(model, hl, hw, [spec.w * 0.36, 0.9, -hl], [spec.w * 0.36, 0.9, hl]);
  }

  refit() {
    if (this.w.car.model === this.model) return false;
    this.W = this.wire(); this.hurt.fill(0); this.seen.fill(0);
    const told = this.broke; this.broke = undefined;
    for (const b of this.w.blows) this.hit(b);
    this.broke = told;
    if (this.w.blows.length) this.seen.set(this.w.zones); else this.follow();
    return true;
  }

  private set(b: Hit) { return 0.5 + (Math.abs(b.nz) > Math.abs(b.nx) ? this.W.ends[b.nz < 0 ? 0 : 1].inset : 0); }

  private as(b: Hit) {
    blow.x = b.x; blow.y = b.y; blow.z = b.z; blow.nx = b.nx; blow.nz = b.nz; blow.spread = b.spread;
    blow.amount = felt(b, this.w.car.spec.tough ?? 1);
    return blow;
  }

  corner(given: Hit, i: number, f: Fit, give: number) {
    const b = this.as(given);
    const x = ((i & 1 ? 1 : -1) * (f.x0 + f.x1)) / 2;
    return clamp01(struck(b, x, Math.min(f.y0 + 0.1, 1.5), f.z, this.set(b)) * give);
  }

  private give(c: number) { return 0.9 + 0.2 * hash(this.seed + c * 2.3 + 11); }

  hit(given: Hit) {
    const b = this.as(given);
    this.blown = true;
    this.seen.set(this.w.zones);
    const end = Math.abs(b.nz) > Math.abs(b.nx), set = this.set(b);
    const reach = end ? Math.min(set + 2.1, this.W.hl * 0.8) : 1.0;
    for (let c = 0; c < CABIN; c++) {
      const list = this.W.bulbs[c];
      if (!list.length) continue;
      const k = c % PER, g = this.give(c), was = this.hurt[c];
      let hit = 0, shake = 0, at = list[0];
      for (const q of list) {
        const s = struck(b, q.x, q.y, q.z, set) * g;
        const j = k < BAR_A ? 0 : jolted(b, q.x, q.z, reach, k === TOP ? 0.32 : 0.64) * g;
        if (Math.max(s, j) > Math.max(hit, shake)) at = q;
        if (s > hit) hit = s;
        if (j > shake) shake = j;
      }
      const now = k === TOP ? Math.max(worsen(was, hit), shaken(was, shake)) : worsen(was, Math.max(hit, shake));
      if (now <= was) continue;
      this.hurt[c] = now;
      const st = stageOf(now);
      if (st > 1 && st > stageOf(was)) this.broke?.(Math.floor(c / PER), st, at, hit >= shake);
    }
    for (let e = 0; e < 2; e++) {
      if (!this.W.bulbs[CABIN + e].length || (b.z < 0) !== !e) continue;
      const c = CABIN + e, far = this.W.hl - Math.abs(b.z);
      this.hurt[c] = shaken(this.hurt[c], 0.5 * smooth(0.65, 0.95, b.amount) * (1 - smooth(2, 5, far)));
    }
    const panels = this.sign?.panels ?? [];
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i], was = this.signHurt[i], g = this.give(40 + i);
      const x = Math.min(p.x1, Math.max(p.x0, b.x)), z = Math.min(p.z1, Math.max(p.z0, b.z));
      const now = worsen(was, Math.max(struck(b, x, p.y0, z, set), jolted(b, x, z, end ? set + 0.4 : 0.8)) * g);
      if (now <= was) continue;
      this.signHurt[i] = now;
      const st = stageOf(now);
      if (st > 1 && st > stageOf(was)) this.broke?.((z < 0 ? 0 : 2) + (b.x < 0 ? 0 : 1), st, p, false);
    }
  }

  follow() {
    const z = this.w.zones;
    for (let i = 0; i < 8; i++) {
      if (z[i] > this.seen[i] + 1e-4) {
        if (i < 4) this.worn(i, z[i]);
        else {
          const c = ((i & 1) * 2 + (i >> 1 & 1)) * PER, a = wornHarm(z[i]);
          this.raise(c + SIDE_A, a); this.raise(c + SIDE_B, a * 0.8);
        }
      }
      this.seen[i] = z[i];
    }
  }

  given() { if (!this.blown) for (let i = 0; i < 4; i++) this.worn(i, this.w.lamps[i] * 0.85); }

  private worn(i: number, zone: number) {
    const a = clamp01((zone - 0.45) * 1.3) * this.give(i * PER + BAR_A);
    this.raise(i * PER + BAR_A, a);
    const panels = this.sign?.panels ?? [];
    for (let k = 0; k < panels.length; k++) if ((panels[k].z0 < 0) === i < 2 && a > this.signHurt[k]) this.signHurt[k] = a;
  }

  private raise(c: number, a: number) { if (this.W.bulbs[c].length && a > this.hurt[c]) this.hurt[c] = a; }

  mend(k: number) {
    for (let c = 0; c < CIRCUITS; c++) this.hurt[c] *= k;
    for (let i = 0; i < this.signHurt.length; i++) this.signHurt[i] *= k;
    this.seen.set(this.w.zones);
    this.sign?.clear();
  }

  tick(t: number) {
    for (let c = 0; c < CABIN; c++) this.light[c] = this.hurt[c] > 0 ? output(this.hurt[c], t, this.seed + 7 + c * 1.3) : 1;
    for (let c = CABIN; c < CIRCUITS; c++) this.light[c] = stageOf(this.hurt[c]) < 2 ? 1 : Math.min(1, 0.4 + 0.7 * output(this.hurt[c], t * 0.7, this.seed + c));
    for (let i = 0; i < this.signHurt.length; i++) this.signLight[i] = output(this.signHurt[i], t, this.seed + 50 + i * 2.1);
  }

  of(c: number, corners: Float32Array) { return c < 0 ? corners[-1 - c] : this.light[c]; }

  beacon(x: number, y: number, z: number, left: boolean, corners: Float32Array) { return this.of(circuitAt(this.W, x, y, z, left ? L.emA : L.emB), corners); }

  pack() {
    packWiring(this.W, this.hurt, this.light, this.w.data);
    this.sign?.show(this.w.car.sign, this.signHurt, this.signLight, FAILS);
  }

  drop() { this.sign?.clear(); }
}
