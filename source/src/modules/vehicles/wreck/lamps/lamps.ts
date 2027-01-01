import { Matrix4 } from 'three';
import type { Dents } from '../../dents.ts';
import type { P3 } from '../../mesh.ts';
import type { Blow } from '../api.ts';
import { isHeavy } from '../kinds.ts';
import { SLOT, type Wreck } from '../state.ts';
import type { Model } from '../../model.ts';
import { BAND_AT } from '../debris/bits.ts';
import { fitOf, guess, shareIn, type Fit } from './fit.ts';
import { HeavyLamps } from './heavy.ts';
import { FAILS, DEAD, gapTo, harm, hash, output, packBox, packLamp, stageOf, worsen, wornHarm } from './rules.ts';

export interface Aim {
  x: number;
  yaw: number; pitch: number;
  width: number;
}

const byCar = new WeakMap<object, Lamps>();
export const driven: { lamps: Lamps | null } = { lamps: null };

export const lampsOf = (d: Dents | null | undefined): Lamps | undefined => d?.wreck?.own.lamps;
export const lampsOn = (car: object): Lamps | undefined => byCar.get(car);
export const cornerOf = (front: boolean, side: number) => (front ? 0 : 2) + (side < 0 ? 0 : 1);

const hold = (a: number) => { const s = stageOf(a); return s > 2 ? 0 : s < 2 ? 1 : 0.6 - 0.8 * (a - FAILS); };
const skew = (a: number) => (stageOf(a) === 2 ? 0.7 + 0.3 * Math.min(1, (a - FAILS) / (DEAD - FAILS)) : 0);

const guessHead: P3 = [0, 0, 0], guessTail: P3 = [0, 0, 0];

export class Lamps {
  readonly w: Wreck;
  readonly light = new Float32Array([1, 1, 1, 1]);
  private seen = new Float32Array(4);
  private give = new Float32Array(4);
  private yaw = new Float32Array(2);
  private pitch = new Float32Array(2);
  private seed: number;
  private bare = 0;
  private bare2 = 0;
  private kept = new Float32Array(4);
  private restored = false;
  private fresh = false;
  private at = NaN;
  private box = new Uint16Array(4);
  private fitted: Model | null | undefined;
  private aimNow: Aim = { x: 0, yaw: 0, pitch: 0, width: 1 };
  readonly heavy: HeavyLamps | null = null;
  broke?: (l: Lamps, i: number, stage: number) => void;

  constructor(w: Wreck) {
    this.w = w; this.seed = hash((w.car.id ?? 0) + 0.5) * 50;
    for (let i = 0; i < 4; i++) this.give[i] = 0.94 + 0.12 * hash(this.seed + i * 3.1);
    if (isHeavy(w.car)) this.heavy = new HeavyLamps(w, this.seed);
    w.own.lamps = this; byCar.set(w.car, this);
  }

  drop() { this.heavy?.drop(); byCar.delete(this.w.car); if (driven.lamps === this) driven.lamps = null; }

  spot(front: boolean): P3 {
    const { model, spec } = this.w.car, at = front ? model?.head : model?.tail;
    if (at) return at;
    const g = front ? guessHead : guessTail;
    g[0] = spec.w * 0.36; g[1] = 0.7; g[2] = (front ? -1 : 1) * spec.l * 0.47;
    return g;
  }

  wear() {
    this.fresh = !!this.w.own.restoring || this.restored || this.given();
    this.restored = false;
    this.follow();
    this.at = NaN;
  }

  private given() { for (let i = 0; i < 4; i++) if (this.w.lamps[i] !== this.kept[i]) return true; return false; }
  private keep() { for (let i = 0; i < 4; i++) this.kept[i] = this.w.lamps[i]; }

  follow() {
    const z = this.w.zones, L = this.w.lamps;
    if (this.given() || this.w.own.restoring) { this.fresh = true; this.at = NaN; }
    this.restored = false;
    for (let i = 0; i < 4; i++) {
      if (z[i] > this.seen[i] + 1e-4 && !this.fresh) {
        const a = wornHarm(z[i]);
        if (a > L[i]) { L[i] = a; this.knock(i, 0); this.at = NaN; }
      }
      this.seen[i] = z[i];
    }
    if (this.heavy) {
      if (this.heavy.refit()) this.at = NaN;
      if (this.fresh) this.heavy.given(); else this.heavy.follow();
      this.at = NaN;
    }
    this.fresh = false;
    const b1 = this.w.dents.bare, b2 = Math.floor((this.w.data[SLOT.debris * 4] + 0.5) / BAND_AT);
    if (b1 !== this.bare) this.strip((this.bare = b1));
    if (b2 !== this.bare2) this.strip((this.bare2 = b2));
    this.keep();
  }

  private strip(code: number) {
    if (!code) return;
    const c = code - 1, k = c >> 1, front = !(c & 1), high = ((k & 31) + ((k >> 5) & 15) + 8) * 0.02, deep = (k >> 9) * 0.02;
    if (shareIn(this.fit(front), high, deep, this.w.car.spec.l / 2) < 0.6) return;
    const i = front ? 0 : 2;
    this.w.lamps[i] = this.w.lamps[i + 1] = 1; this.at = NaN;
  }

  hit(b: Blow) {
    const L = this.w.lamps;
    let nearest = -1, best = Infinity;
    for (let i = 0; i < 4; i++) {
      const at = this.spot(i < 2), g = gapTo(b, (i & 1 ? 1 : -1) * at[0], at[2]);
      if (g < best - 0.02) { best = g; nearest = i; }
    }
    this.heavy?.refit();
    for (let i = 0; i < 4; i++) {
      const at = this.spot(i < 2), x = (i & 1 ? 1 : -1) * at[0];
      const give = this.give[i] * (i === nearest ? 1.1 : 0.9);
      const add = this.heavy ? this.heavy.corner(b, i, this.fit(i < 2), give) : harm(b, x, at[1], at[2], give);
      const was = L[i], now = worsen(was, add);
      if (now <= was) continue;
      L[i] = now;
      this.knock(i, Math.abs(b.nx) > Math.abs(b.nz) ? -1 : 1); this.at = NaN;
      const s = stageOf(L[i]);
      if (s > stageOf(was)) this.broke?.(this, i, s);
    }
    if (this.heavy) { this.heavy.hit(b); this.at = NaN; }
    for (let i = 0; i < 4; i++) this.seen[i] = this.w.zones[i];
    this.fresh = true;
    if (this.w.own.restoring) this.restored = true;
    this.keep();
  }

  mend(k: number) {
    const L = this.w.lamps;
    for (let i = 0; i < 4; i++) { L[i] *= k; this.seen[i] = this.w.zones[i]; }
    this.heavy?.mend(k);
    this.keep();
    this.at = NaN;
  }

  private knock(i: number, way: number) {
    if (i > 1 || this.yaw[i]) return;
    const out = i ? 1 : -1, r = hash(this.seed + i * 5.7 + 1), q = hash(this.seed + i * 5.7 + 2);
    this.yaw[i] = out * (way || (r < 0.7 ? 1 : -1)) * (0.14 + 0.1 * r);
    this.pitch[i] = (q < 0.5 ? -1 : 1) * (0.03 + 0.05 * hash(this.seed + i + 9.1));
  }

  tick(t: number) {
    if (t === this.at && !this.given()) return;
    this.at = t;
    for (let i = 0; i < 4; i++) this.light[i] = output(this.w.lamps[i], t, this.seed + i * 1.9);
    this.heavy?.tick(t);
  }

  share(front: boolean) { const i = front ? 0 : 2; return (this.light[i] + this.light[i + 1]) / 2; }

  lean(front: boolean) {
    const i = front ? 0 : 2, l = this.light[i], r = this.light[i + 1];
    return l + r > 0 ? (r - l) / (l + r) : 0;
  }

  aim(): Aim | null {
    const L = this.w.lamps;
    if (stageOf(L[0]) < 2 && stageOf(L[1]) < 2) return null;
    this.knock(0, 0); this.knock(1, 0);
    const l = hold(L[0]), r = hold(L[1]), sum = l + r;
    if (sum <= 0) return null;
    const lean = (r - l) / sum, A = this.aimNow, kl = Math.min(1, (1.6 * l) / sum) * skew(L[0]), kr = Math.min(1, (1.6 * r) / sum) * skew(L[1]);
    A.x = lean * this.spot(true)[0];
    A.yaw = lean * 0.06 * Math.min(1, Math.abs(lean) * 1.2) + kl * this.yaw[0] + kr * this.yaw[1];
    A.pitch = kl * this.pitch[0] + kr * this.pitch[1];
    A.width = 1 - 0.4 * Math.abs(lean);
    return A;
  }

  fit(front: boolean): Fit { const m = this.w.car.model; return m?.head && m.tail ? fitOf(m)[front ? 0 : 1] : guess(this.spot(front)); }

  pack() {
    const D = this.w.data, L = this.w.lamps, o = SLOT.lamps * 4, m = this.w.car.model ?? null;
    if (m !== this.fitted) {
      this.fitted = m;
      for (let e = 0; e < 2; e++) { const f = this.fit(!e); packBox(f.x0, f.x1, f.y0, f.y1, this.w.car.spec.l / 2 - Math.abs(f.z), this.box, e * 2); }
    }
    const gone = (this.bare ? 1 << ((this.bare - 1) & 1) : 0) | (this.bare2 ? 1 << ((this.bare2 - 1) & 1) : 0);
    for (let i = 0; i < 4; i++) D[o + i] = packLamp(L[i], this.light[i], this.box[i], !!(gone & (1 << (i >> 1))));
    this.heavy?.pack();
  }
}

export function haloMask(d: Dents, mask: number) {
  if (!(mask & (EM_A | EM_B))) return mask;
  const l = lampsOf(d), h = l?.heavy;
  if (!l || !h) return mask;
  const work = l.w.car.model?.work;
  for (let s = 0; s < 2; s++) {
    const bit = s ? EM_B : EM_A;
    if (!(mask & bit)) continue;
    let on = false;
    if (work) { for (let i = 0; i < work.lamps.length && !on; i++) { const q = work.lamps[i]; if ((q[0] > work.split) === !!s) on = !beaconOut(d, q, !s); } }
    else on = h.of(h.W.halo[s], l.light) > 0;
    if (!on) mask &= ~bit;
  }
  return mask;
}
export function beaconOut(d: Dents, q: P3, left: boolean) {
  const l = lampsOf(d);
  return !!l?.heavy && l.heavy.beacon(q[0], q[1], q[2], left, l.light) <= 0;
}
const EM_A = 64, EM_B = 128;

const turned = new Matrix4(), spin = new Matrix4();
export function aimed(base: Matrix4, a: Aim, nose: number) {
  turned.makeTranslation(a.x, 0, -nose).premultiply(base);
  turned.multiply(spin.makeRotationY(-a.yaw));
  return turned.multiply(spin.makeTranslation(0, 0, nose));
}
