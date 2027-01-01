import { type Animator, isGait } from '../motion.ts';
import type { Rig } from '../rig.ts';
import type { Crossing, TraversePose } from './api.ts';
import { Fit } from './crossing.ts';
import { Library, type Take } from './library.ts';
import { StatedFit, statedHeight } from './stated.ts';

export class Poser implements TraversePose {
  private joints: ArrayLike<number>;
  private who: () => Animator;
  private own: Library | undefined;
  private crossing: Fit | null = null; private fitted: StatedFit | null = null; private across = '';
  private take: Take | null = null;
  private clock: (() => number | null) | null = null;
  private u = 0;
  flipped = false;

  constructor(joints: ArrayLike<number>, who: () => Animator, library?: Library) { this.joints = joints; this.who = who; this.own = library; }
  private get L() { return this.own ?? Library.now; }

  get loaded() { return this.L.names; }
  get seconds() { return this.who().shotLength; }
  get showing() {
    if (this.fitted?.on) return this.fitted.holding ? `${this.across}:held` : this.across;
    if (this.crossing?.on) return this.crossing.holding ? `${this.across}:held` : this.across;
    return null;
  }
  get tracked() { return !!this.clock && this.who().clock === this.clock; }
  get leaving() { return !!this.clock && !this.tracked; }
  get progress() { const a = this.who(); return this.tracked ? this.u : (a.rowB - a.cur.start) / a.cur.frames; }

  madeFor(name: string, over: boolean) { return this.who().hero ? statedHeight(this.L.get(name)?.clip, over) : 0; }

  cross(c: Crossing) {
    const a = this.who(), S = a.size || 1, take = this.L.get(c.clip);
    this.drop();
    this.across = c.clip;
    if (c.now && take && a.shown !== a.anim && this.madeFor(c.clip, c.over)) {
      const clip = take.clip, enter = clip.course.enter;
      const flipped = enter !== undefined && clip.exit !== undefined && isGait(a.anim) && a.speed > 2 && Math.abs(((a.phase - enter + 1.5) % 1) - 0.5) > 0.27;
      if ((this.fitted ??= new StatedFit(this.joints)).begin(c, clip, S, flipped)) {
        this.take = take; this.flipped = flipped; this.u = 0; this.clock = c.now;
        a.track(c.now, clip.exit === undefined ? undefined : (clip.exit + (flipped ? 0.5 : 0)) % 1);
        return;
      }
    }
    const stock = a.cur.clip;
    if (a.shown !== a.anim && stock.name === (c.over ? 'vault' : 'mantle')) { this.across = stock.name; (this.crossing ??= new Fit(this.joints)).begin(c, stock, S); }
  }

  drop() { this.crossing?.drop(); this.fitted?.drop(); }

  sample(a: Animator, N: Rig) {
    if (!this.clock || a.clock !== this.clock || !this.take) return false;
    this.u = Math.min(1, Math.max(0, this.clock() ?? 1));
    this.take.pose(N, this.u, this.flipped);
    return true;
  }

  after(R: Rig, a: Animator, dt: number, x: number, y: number, z: number, face: number) {
    if (dt > 0.5 && !this.tracked) this.drop();
    if (!this.tracked) this.clock = null;
    const S = a.size || 1;
    if (this.fitted?.on) this.fitted.apply(R, this.tracked ? this.u : null, dt, x, y, z, face, S);
    if (this.crossing?.on) this.crossing.apply(R, a.cur.clip.name === this.across ? this.progress : null, dt, x, y, z, face, S);
  }
}
