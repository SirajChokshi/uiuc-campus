import { findLamps } from '../../njam/bikelamps.ts';
import { isShare } from '../../twowheel/ridefeel/share.ts';
import type { Blow } from '../api.ts';
import type { Wreck } from '../state.ts';
import { MOST, T } from './code.ts';
import type { Fit } from './fit.ts';
import { bendOf, buildOf, bursts, clamp01, CRACKS, DEAD, FRONT, gather, hash, lampHarm, ramp, reach, REAR, smooth, type Build, type Cause } from './rules.ts';

export type Told = (part: `lamp:${string}` | `tyre:${string}`, state: 'broken' | 'loose') => void;
const NAME = ['fl', 'rl'];
const CORNER = [FRONT, REAR];

export class Harm {
  readonly w: Wreck;
  readonly build: Build;
  readonly seed: number;
  private lean: number;
  readonly scuff = new Float32Array(2);
  slope = 0;
  fork = 0; aside = 0; twist = 0; droop = 0; stays = 0;
  readonly way = new Float32Array([1, 1]);
  private has: [boolean, boolean];
  held = 0;
  fresh = true;

  constructor(w: Wreck) {
    this.w = w;
    const v = w.car, m = v.model, lamps = m?.lods ? findLamps(m) : null;
    this.has = lamps ? [!!lamps.head, !!lamps.tail] : [true, true];
    this.build = buildOf(v.kind ?? 'bike', v.spec.name ?? '', lamps ? !lamps.pedal : !!m?.electric, !!m && isShare(v), m?.wheelR || v.spec.r || 0.3);
    this.seed = hash(v.id + 0.37);
    this.lean = this.seed < 0.5 ? -1 : 1;
    this.way[0] = this.lean; this.way[1] = -this.lean;
  }

  private hub(i: number) { const a = this.w.car.spec.axles; return a ? a[i ? a.length - 1 : 0] : i ? 0.55 : -0.55; }

  hit(b: Blow, cause: Cause, most: number, tell: Told) {
    const w = this.w, a = b.amount, B = this.build, r = w.car.model?.wheelR || w.car.spec.r || 0.3;
    const side = Math.abs(b.nx) > 0.5 ? Math.sign(b.nx) : 0;
    const push = side ? -side : Math.abs(b.x) > 0.12 ? -Math.sign(b.x) : this.lean;
    let burst = (w.tyres[FRONT] >= 1 ? 1 : 0) + (w.tyres[REAR] >= 1 ? 1 : 0);

    if (cause === 'slide') {
      const i = side > 0 ? 1 : 0;
      if (this.scuff[i] < a) this.slope = (hash(b.time + w.car.id) - 0.5) * 0.5;
      this.scuff[i] = gather(this.scuff[i], a);
      this.turn(ramp(0.3, 1, a) * 0.75 * B.give, side || this.lean);
      this.bend(ramp(0.35, 1, a) * 0.8 * B.give, side || this.lean);
    } else {
      for (let i = 0; i < 2; i++) {
        const c = CORNER[i], share = reach(b, cause, this.hub(i), r), had = w.wheels[c];
        if (share < 0.05) continue;
        const k = bendOf(a, share, cause, B) * (i && cause === 'crash' ? 0.85 : 1);
        if (k > 0.03 && had < 0.1) this.way[i] = cause === 'over' ? -side || this.lean : push;
        w.wheels[c] = gather(had, k);
        if (burst < most && w.tyres[c] < 1 && bursts(a, share, had, cause, B)) { burst++; w.tyres[c] = 1; tell(`tyre:${NAME[i]}`, 'broken'); }
        if (i) this.stays = this.signed(this.stays, ramp(0.4, 1, a * share) * B.give * (cause === 'over' || side ? 1 : 0.3), push);
      }
      const fore = reach(b, cause, this.hub(0), r), k = a * B.give;
      if (cause === 'crash') {
        this.fork = gather(this.fork, ramp(0.2, 0.85, k * smooth(0.35, 0.75, -b.nz)));
        this.aside = this.signed(this.aside, ramp(0.3, 1, k * fore) * (side ? 1 : 0.35), push);
        this.turn(ramp(0.25, 0.95, k * Math.max(fore, 0.5)) * 0.9, side || -push);
        if (side) { const i = side > 0 ? 1 : 0; this.scuff[i] = gather(this.scuff[i], a * 0.45); }
      } else if (cause === 'land') {
        this.fork = gather(this.fork, ramp(0.3, 1, k) * 0.6);
      } else {
        this.aside = this.signed(this.aside, ramp(0.3, 1, k * fore), -side || this.lean);
        this.turn(ramp(0.2, 0.9, k), side || this.lean);
        this.bend(ramp(0.3, 1, k), side || this.lean);
        const i = side > 0 ? 1 : 0;
        this.scuff[i] = gather(this.scuff[i], a * 0.6);
      }
    }
    for (let i = 0; i < 2; i++) if (this.has[i]) {
      const c = CORNER[i];
      this.lamp(i, gather(w.lamps[c], lampHarm(b, cause, !i, B)), tell);
    }
    w.rev++;
  }

  private lamp(i: number, to: number, tell: Told) {
    const L = this.w.lamps, c = CORNER[i], was = L[c];
    L[c] = to;
    if (to >= DEAD && was < DEAD) tell(`lamp:${NAME[i]}`, 'broken');
    else if (to >= CRACKS && was < CRACKS) tell(`lamp:${NAME[i]}`, 'loose');
  }
  private signed(had: number, more: number, way: number) {
    if (more < 0.03) return had;
    const s = Math.abs(had) > 0.1 ? Math.sign(had) : way;
    return s * gather(Math.abs(had), more);
  }
  private turn(k: number, way: number) { this.twist = this.signed(this.twist, k, way); }
  private bend(k: number, way: number) { this.droop = this.signed(this.droop, k, way); }

  wear() {
    const w = this.w, z = w.zones, g = this.build.give;
    const front = Math.max(z[0], z[1]), rear = Math.max(z[2], z[3]), left = Math.max(z[4], z[5]), right = Math.max(z[6], z[7]);
    w.wheels[FRONT] = Math.max(w.wheels[FRONT], ramp(0.1, 0.8, front) * g);
    w.wheels[REAR] = Math.max(w.wheels[REAR], ramp(0.15, 0.85, Math.max(rear, Math.max(left, right) * 0.7)) * g);
    this.fork = Math.max(this.fork, ramp(0.15, 0.8, front) * g);
    const t = ramp(0.15, 0.8, Math.max(front, left, right)) * 0.8 * g;
    if (t > Math.abs(this.twist)) this.twist = (Math.sign(this.twist) || this.lean) * t;
    this.scuff[0] = Math.max(this.scuff[0], clamp01(left * 1.2)); this.scuff[1] = Math.max(this.scuff[1], clamp01(right * 1.2));
    for (let i = 0; i < 2; i++) if (this.has[i]) w.lamps[CORNER[i]] = Math.max(w.lamps[CORNER[i]], clamp01(((i ? rear : front) - 0.15) * 1.5 * (this.build.lamps ? 1 : 0.8)));
    w.rev++;
  }

  mend(k: number) {
    const w = this.w;
    for (let i = 0; i < 4; i++) { w.wheels[i] *= k; w.lamps[i] *= k; w.tyres[i] = w.tyres[i] * k < 0.5 ? 0 : w.tyres[i] * k; }
    this.scuff[0] *= k; this.scuff[1] *= k;
    this.fork *= k; this.aside *= k; this.twist *= k; this.droop *= k; this.stays *= k;
  }

  dead(i: number) { return this.w.lamps[CORNER[i]] >= DEAD - 1e-4; }

  get barTurn() { return this.twist * MOST.twist * (1 - 0.75 * this.held); }

  pack(F: Fit, steer: number, shown: number) {
    const w = this.w, d = w.data, stout = this.build.stout ? 0.6 : 1;
    const flatF = Math.max(w.tyres[0], w.tyres[1]), flatR = Math.max(w.tyres[2], w.tyres[3]);
    put(d, T.hubs, F.fy, F.fz, F.ry, F.rz);
    put(d, T.axis, F.r, F.axis, F.rake, steer);
    put(d, T.wheels, w.wheels[FRONT] * this.way[0] * stout * shown, flatF * shown, w.wheels[REAR] * this.way[1] * stout * shown, flatR * shown);
    const arm = clamp(0.36 / Math.max(0.15, F.crown - F.fy), 0.85, 1.3);
    put(d, T.fork, this.fork * MOST.fork * arm * shown, this.aside * MOST.aside * arm * shown, F.crown, this.stays * MOST.stays * shown);
    const all = this.twist * MOST.twist, bars = this.barTurn;
    put(d, T.bars, bars * shown, (bars - all * (1 - 0.3 * this.held)) * shown, F.barY, F.head);
    put(d, T.scuff, this.scuff[0] * shown, this.scuff[1] * shown, this.seed, this.slope);
    put(d, T.lamps, w.lamps[FRONT], w.lamps[REAR], F.rigged ? 0 : 1, this.droop * MOST.droop * (1 - 0.6 * this.held) * shown);
    for (let i = 0; i < 2; i++) { const l = F.lamps[i]; put(d, T.head + i, l?.x ?? 0, l?.y ?? 0, l?.z ?? 0, l?.size ?? 0.05); }
    put(d, T.size, 0, 0, F.barZ, shown);
    d.set(F.packed, T.spots * 4);
  }
}
const put = (d: Float32Array, t: number, x: number, y: number, z: number, q: number) => { const o = t * 4; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = q; };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
