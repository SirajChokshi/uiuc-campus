import { unseen } from '../animplayer/unseen.ts';
import { Between } from './intrude.ts';
import type { JumpState } from '../jumpb/api.ts';
import { KEEP, LOOSE, PLANT, type JumpPoser } from '../jumpb/poser.ts';
import type { Live } from '../live.ts';
import type { Overlaid } from '../locoroot/intent.ts';
import type { Animator } from '../motion.ts';
import type { Rig } from '../rig.ts';

export interface Over {
  readonly free: boolean;
  readonly calm: number;
  readonly absorbs: boolean;
  readonly pushes: number;
  before(a: Animator, reset: boolean, dt: number): void;
}

type Update = Live['update'];
const CUT = { cut: true } as JumpState;

class Cover implements Overlaid {
  inner: JumpPoser | null = null;
  over: Over;
  back = false;
  private held = false;
  private ready = new WeakMap<object, number[]>();
  constructor(over: Over) { this.over = over; }
  get aloft() { return this.over.free || !!this.inner?.aloft; }
  get airborne() { return this.over.free || !!this.inner?.airborne; }
  get landed() { const l = this.inner?.landed ?? -1; return l >= 0 ? l : this.over.calm; }
  before(a: Animator, data: Float32Array, R: Rig, dt: number, reset: boolean) {
    if (this.inner && this.over.absorbs && this.inner.landed >= 0) this.inner.show(CUT);
    this.over.before(a, reset && !this.back, dt);
    if (this.inner && this.over.free && this.over.pushes >= 0 && !this.inner.aloft) this.prime(this.inner, a, this.over.pushes);
    const s = this.inner ? this.inner.before(a, data, R, dt, reset) : KEEP;
    if (reset) this.held = false;
    if (this.over.free) { this.held = true; return LOOSE; }
    if (this.held) { this.held = false; return s === LOOSE ? s : PLANT; }
    return s;
  }
  drop() { this.held = false; }
  private prime(j: JumpPoser, a: Animator, s: number) {
    if (!a.moving || !a.gaits || a.reverse) return;
    let P = this.ready.get(a.cur);
    if (!P) {
      const was = a.phase, best = [9, 9];
      P = [-1, -1];
      for (let i = 0; i < 24; i++) {
        a.phase = i / 24;
        const c = j.choose(Math.max(a.speed, 3));
        if (c && c.push >= 0 && c.windup < best[c.push]) { best[c.push] = c.windup; P[c.push] = a.phase; }
      }
      a.phase = was;
      this.ready.set(a.cur, P);
    }
    if (P[s] >= 0) a.phase = P[s];
  }
  after(a: Animator, data: Float32Array, R: Rig, dt: number, x: number, y: number, z: number, yaw: number) { this.inner?.after(a, data, R, dt, x, y, z, yaw); }
}

export class Under {
  private live: Live | null = null;
  private own: Update | null = null;
  private cover: Cover;
  readonly between = new Between();
  private wrap: Update | null = null;
  constructor(over: Over) { this.cover = new Cover(over); }

  hold(live: Live) {
    if (this.live === live) return;
    this.let();
    const had = Object.prototype.hasOwnProperty.call(live, 'update'), real = live.update, cover = this.cover;
    this.own = had ? real : null;
    const wrap: Update = (a, data, dt, x, y, z, facing, ground) => {
      if (this.wrap !== wrap || (live.jumps as unknown) === cover) return real.call(live, a, data, dt, x, y, z, facing, ground);
      const inner = live.jumps;
      cover.inner = inner; cover.back = unseen(a, dt);
      live.jumps = cover as unknown as JumpPoser;
      try { real.call(live, a, data, dt, x, y, z, facing, ground); } finally { live.jumps = inner; cover.inner = null; }
      this.between.keep(live.rig);
    };
    this.live = live; this.wrap = wrap; live.update = wrap;
  }
  let() {
    const live = this.live;
    if (!live) return;
    this.between.forget(); this.cover.drop();
    if (live.update === this.wrap) { if (this.own) live.update = this.own; else delete (live as { update?: Update }).update; }
    this.live = this.wrap = this.own = null;
  }
}
