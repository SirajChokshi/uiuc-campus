import { characterOf, type Character } from '../drive/balance.ts';
import { clamp, ease, follow, mix, ramp } from '../drive/tune.ts';
import { TUNES, type Tune } from '../handling/profiles.ts';

interface Manner {
  swing: number;
  line: number;
  come: number;
  settle: number;
}

const m = (deg: number, line: number, come: number, settle: number): Manner => ({ swing: (deg * Math.PI) / 180, line, come, settle });


const TABLE: [Tune, Manner][] = [
  [TUNES.pickup, m(7.5, 0.06, 8, 6)],
  [TUNES.taxi, m(7, 0.06, 9, 6.5)],
  [TUNES.sports, m(6.5, 0.12, 12, 10)],
  [TUNES.hatchback, m(4.5, 0.05, 11, 9)],
  [TUNES.sedan, m(3.2, 0, 9, 8)],
  [TUNES.police, m(2.5, 0.03, 9, 9)],
  [TUNES.suv, m(1, -0.03, 7, 7)],
  [TUNES.van, m(0, -0.1, 7, 7)],
  [TUNES.ambulance, m(0, -0.08, 7, 7)],
  ...[TUNES.truck, TUNES.firetruck, TUNES.bus, TUNES.cart].map((u): [Tune, Manner] => [u, m(0, 0, 7, 7)]),
];
const OTHER = { rear: m(5, 0.04, 8, 6.5), front: m(2.5, 0, 8, 7), all: m(1.5, 0, 8, 8) };

const MOST = 0.15, FASTEST = 0.45;

const room = (v: number, road: number) => ramp(v, 7, 12) * mix(1, 0.4, ramp(v, 24, 36)) * (1 - ramp(1 - road, 0.03, 0.15));

export class Trail {
  rate = 0;
  private readonly body = { x: 0, v: 0 };
  private of: Character | null = null;
  private manner = OTHER.front;
  private braked = 0; private shift = 0;
  private x = 0; private wrote = 0;

  private mannerOf(k: Character) {
    if (k !== this.of) { this.of = k; this.manner = TABLE.find(([u]) => characterOf(u) === k)?.[1] ?? OTHER[k.drive]; }
    return this.manner;
  }

  grip(dt: number, k: Character, brake: number, demand: number, v: number, road: number, grounded: boolean) {
    if (!grounded) this.reset();
    if (!brake && !this.braked && !this.shift) return 0;
    const M = this.mannerOf(k);
    this.braked = follow(this.braked, grounded ? brake : 0, brake > this.braked ? 12 : 6, dt);
    const want = M.line * this.braked * ramp(demand, 0.4, 0.9) * room(v, road);
    this.shift = follow(this.shift, want, 14, dt);
    if (this.braked < 1e-3 && !brake) this.braked = 0;
    if (Math.abs(this.shift) < 1e-4 && !want) this.shift = 0;
    return this.shift;
  }

  apart(whole: number) {
    if (whole !== this.wrote) this.drop();
    return whole - this.x;
  }

  join(dt: number, k: Character, rest: number, bend: number, use: number, v: number, road: number, on: boolean) {
    if (!this.braked && !this.x) { this.rate = 0; return (this.wrote = rest); }
    const M = this.mannerOf(k), S = this.body;
    const side = Math.sign(bend);
    const ask = on ? M.swing * this.braked * ramp(use, 0.35, 0.75) * room(v, road) : 0;
    const want = side * Math.min(ask, Math.max(0, MOST - Math.max(0, rest * side)));
    const back = Math.abs(want) < Math.abs(this.x) || want * this.x < 0;
    S.x = this.x;
    ease(S, want, back ? M.settle : M.come, dt);
    let moved = clamp(S.x - this.x, -FASTEST * dt, FASTEST * dt);
    S.v = clamp(S.v, -FASTEST, FASTEST);
    this.x += moved;
    if (!want && Math.abs(this.x) < 5e-4) { moved -= this.x; this.drop(); }
    this.rate = moved / dt;
    return (this.wrote = rest + this.x);
  }

  private drop() { this.x = this.body.x = this.body.v = 0; }
  reset() { this.drop(); this.braked = this.shift = this.wrote = this.rate = 0; }
}
