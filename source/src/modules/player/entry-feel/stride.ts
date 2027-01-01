import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import { Bound, type Evasive } from '../entry-defend/recorded.ts';
import { clamp, ease, mix } from '../entry-recoil/body.ts';
import type { Spot } from '../entry-stance/feet.ts';
import { lungeOf, type Lunge } from './shapes.ts';

type Feet = readonly { x: number; z: number; up: number; hx?: number; hz?: number }[];

const SRC = { dur: 1 } as Take;
const arc = (u: number) => Math.sin(Math.PI * clamp(u));

class Reach implements Evasive {
  src = SRC; steps = []; glide: { far: number; over: number }; clock = (t: number) => t;
  l: Lunge;
  constructor(l: Lunge) { this.l = l; this.glide = { far: l.far, over: l.over + 0.12 }; }
}

const made = new WeakMap<BrawlMove, Reach>();
export function lungeStep(m: BrawlMove | null): Evasive | undefined {
  const l = lungeOf(m);
  if (!m || !l) return undefined;
  let r = made.get(m);
  if (!r) made.set(m, (r = new Reach(l)));
  return r;
}

export class Strides extends Bound {
  private o: Spot;
  private gx0 = 0; private gz0 = 0;
  private tx0 = 0; private tz0 = 0;
  private sx = [0, 0]; private sz = [0, 0]; private s0 = [0, 0];
  private lead = 0;
  private legs = 1;
  constructor(o: Spot) { super(); this.o = o; }

  override begin(e: Evasive, f: Feet) {
    super.begin(e, f);
    if (!(e instanceof Reach)) return;
    const { l } = e, o = this.o;
    this.gx0 = this.gz0 = 0; this.tx0 = l.x * l.far; this.tz0 = l.z * l.far;
    for (let s = 0; s < 2; s++) {
      this.sx[s] = f[s].x; this.sz[s] = f[s].z; this.s0[s] = f[s].up;
      this.hx0[s] = f[s].hx === undefined ? 0 : o.wx(f[s].hx!, f[s].hz!) - f[s].x;
      this.hz0[s] = f[s].hx === undefined ? 0 : o.wz(f[s].hx!, f[s].hz!) - f[s].z;
    }
    this.lead = (this.sx[0] - this.sx[1]) * l.x + (this.sz[0] - this.sz[1]) * l.z >= 0 ? 0 : 1;
    this.legs = clamp(Math.round(l.far / (l.leap ? 1.6 : 0.9)), 1, 3);
  }
  private hx0 = [0, 0]; private hz0 = [0, 0];

  override run(t: number, dx: number, dz: number) {
    const e = this.on;
    if (!(e instanceof Reach)) { super.run(t, dx, dz); return; }
    const { over, leap } = e.l;
    this.hx = this.hz = 0;
    if (t <= over + 0.05) {
      this.gx0 += dx; this.gz0 += dz;
      const gone = Math.hypot(this.gx0, this.gz0), all = Math.hypot(this.tx0, this.tz0);
      if (gone > all && gone > 0.01) { this.tx0 = this.gx0; this.tz0 = this.gz0; }
    }
    const n = this.legs, span = over / n;
    for (let s = 0; s < 2; s++) {
      const first = s === this.lead;
      let share = 0, up = 0;
      for (let i = 0; i < n; i++) {
        const a = i * span + (first ? 0 : span * 0.3), b = i * span + (first ? span * 0.9 : span + (i === n - 1 ? 0.06 : span * 0.1));
        const u = clamp((t - a) / (b - a));
        share += ease(0, 1, u) / n;
        if (u > 0 && u < 1) up = arc(u) * (leap ? (first ? 0.2 : 0.16) : first ? 0.1 : 0.07) * clamp(e.l.far / 0.8, 0.5, 1);
      }
      const k = ease(over, over + 0.12, t), ex = mix(this.tx0, this.gx0, k), ez = mix(this.tz0, this.gz0, k);
      this.x[s] = this.sx[s] + (ex + this.hx0[s]) * share; this.z[s] = this.sz[s] + (ez + this.hz0[s]) * share;
      const ox = this.x[s] - (this.sx[s] + this.hx0[s] + this.gx0), oz = this.z[s] - (this.sz[s] + this.hz0[s] + this.gz0), off = Math.hypot(ox, oz), most = 0.32 * this.o.S;
      if (off > most) { this.x[s] -= ox * (1 - most / off); this.z[s] -= oz * (1 - most / off); }
      this.up[s] = up + this.s0[s] * (1 - ease(0, 0.1, t));
    }
  }
}
