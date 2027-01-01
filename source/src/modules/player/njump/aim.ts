import type { V3 } from '../../../core/physics.ts';
import { TurnOn } from '../entry-stance/turnon.ts';
import type { Foe } from '../melee/foe.ts';
import { pick, wrap, yawOf, type Mark } from '../melee/rules.ts';

export interface Aimed extends Mark { foe?: Foe }
export interface Intent {
  me: V3;
  aim: number;
  body: number;
  view: number;
  steered: boolean;
  raw?: number;
  byView: boolean;
  guarding: boolean;
  going: boolean;
  held: object | null;
  foes: readonly Foe[];
  now: number;
}

const FLURRY = 0.7;
const EARLY = 0.4;

export type Choice<T> = { mark: T | null; aim: number } | 'skip' | 'wait';

const gap = (me: V3, t: { x: number; z: number }) => Math.hypot(t.x - me.x, t.z - me.z);
const off = (me: V3, t: { x: number; z: number }, aim: number) => Math.abs(wrap(yawOf(t.x - me.x, t.z - me.z) - aim));

export class Aim {
  private until = -1;
  private fought = false;
  readonly turn = new TurnOn();

  floored(now: number, fought: boolean) { this.until = now + FLURRY; this.fought = fought; }
  clear() { this.until = -1; }

  choose<T extends Aimed>(o: Intent, marks: readonly T[], seen: (t: Mark) => boolean): Choice<T> {
    const { me, aim, steered, guarding } = o, flurry = o.now < this.until;
    if (guarding || (flurry && this.fought)) {
      const foes = marks.filter((t) => t.foe && !t.foe.timid);
      const cop = guarding && steered ? this.turn.pick(me, aim, o.raw ?? aim, o.now, marks, seen) : null;
      if (cop) { this.until = -1; return { mark: cop, aim }; }
      const mark = (steered && !o.going ? pick(me, aim, foes, o.held, true, seen) : null) ?? pick(me, aim, foes, o.held, false, seen);
      if (mark) { this.until = -1; return { mark, aim }; }
      const near = o.foes.filter((f) => !f.timid && !f.ended && f.dist < 7 && Math.abs(f.position.y - me.y) < 2.5);
      const far = near.filter((f) => f.up).sort((x, y) => x.dist - y.dist)[0];
      if (far) return { mark: null, aim: yawOf(far.position.x - me.x, far.position.z - me.z) };
      if (near.some((f) => f.state === 'rising' && f.left < EARLY)) return 'wait';
      if (flurry || near.length) return 'skip';
    }
    if (flurry) return 'skip';
    let mark = pick(me, aim, marks, o.held, steered && !o.going, seen);
    if (!mark && !steered) mark = o.byView ? this.ahead(o, marks, seen) : pick(me, o.view, marks, null, false, seen);
    return { mark, aim };
  }

  private ahead<T extends Aimed>(o: Intent, marks: readonly T[], seen: (t: Mark) => boolean) {
    return pick(o.me, o.body, marks.filter((t) => t.hostile || (gap(o.me, t) < 2.2 && off(o.me, t, o.body) < 0.8)), null, false, seen);
  }
}
