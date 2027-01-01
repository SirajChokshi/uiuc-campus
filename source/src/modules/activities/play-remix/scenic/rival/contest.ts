import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { dist } from '../../../graph.ts';
import { relative } from '../../../packs/roadtrips/routes.ts';
import type { Hint, Reaction, Stop, Surprise, Tag, Tour } from '../api.ts';
import { Patience, ramp, Voice } from '../../../play-patience/patience.ts';
import { VOICES } from '../cast.ts';
import type { Guide } from './guides.ts';
import { Van } from './van.ts';

export const GOOD = '#6fdc9a', BAD = '#ff6b6b', CALM = '#8fd3ff';
const GRACE = 5;
const ROUGH = 90;
export const scuff = (strain: number) => ramp(strain, 10, ROUGH, 0, 0.3);

export const go = (s: Stop): Hint => ({ to: s.stop.at, stop: s });
export const free = (t: Tour) => t.unvisited.filter((s) => !t.claimed(s) && s !== t.at);
export const open = (s: Stop) => !s.seen && !s.shut;

export function roads(t: Tour) {
  const known = new Map<string, number>(), me = t.here;
  return (to: Stop, from?: Stop) => {
    const key = `${from?.site.id ?? ''}>${to.site.id}`;
    let m = known.get(key);
    if (m === undefined) {
      const r = t.route(from?.stop.at ?? me, to.stop.at);
      known.set(key, (m = r && r.length > 20 ? r.length : t.way(to.stop.at, from?.stop.at)));
    }
    return m;
  };
}

export abstract class Contest implements Surprise {
  readonly kind = 'rival' as const;
  abstract readonly variant: string;
  abstract readonly what: string;
  over = false;
  readonly busy = true;
  readonly van: Van;
  readonly temper: Patience;
  result = -1;
  protected t: Tour;
  protected g: Guide;
  protected age = 0;
  private off: () => void;
  private chat = 14;
  private honked = -99;
  private bumped = -99;
  private late = 0;
  private waiting = 0;
  private held = 0;
  private said = new Map<readonly string[], number>();
  private speed = 0;

  private yelp: Voice;

  constructor(t: Tour, g: Guide, start: XZ) {
    this.t = t; this.g = g; this.temper = new Patience(g.temper); this.yelp = new Voice(t.dice);
    this.van = new Van(t, g, start);
    this.off = t.flag('rival', () => this.van.at, g.name, g.color, 'rival');
  }

  protected get who() { return this.t.riders[0].guest.name; }
  protected get voice() { return VOICES[this.who]; }
  protected get calm() { return !this.t.riders[0].guest.thrill; }
  protected one(l: readonly string[]) {
    const i = this.said.get(l) ?? 0;
    this.said.set(l, i + 1);
    return l[i % l.length];
  }
  protected shout(l: readonly string[], to = '', now = false) { this.t.say(this.t.fill(this.one(l), to), this.g.name, now); }
  protected guest(l: string, to = '', now = false) { this.t.say(this.t.fill(l, to), this.who, now); }

  tick(dt: number) {
    this.age += dt;
    this.speed = Math.max(this.t.trip.car.speed, this.speed - 10 * dt);
    this.van.tick(dt);
    this.held = this.van.blocked ? this.held + dt : Math.max(0, this.held - dt * 0.5);
    if ((this.chat -= dt) <= 0 && dist(this.van.at, this.t.here) < 90) {
      this.chat = 24;
      if (this.t.trip.talk?.quiet ?? true) { this.van.honk(); this.shout(this.g.heckle); }
    }
    this.step(dt);
  }
  protected abstract step(dt: number): void;

  protected due(time: number, s: Stop | null, dt: number, grace = GRACE) {
    if (time > 0) { this.late = this.waiting = 0; return false; }
    if (s && this.t.at === s && (this.waiting += dt) < 10) return false;
    this.late += dt;
    return this.van.there || this.held > 1.5 || this.late > grace * ramp(this.temper.strain(this.age), 20, 70, 1, 0);
  }

  protected take(s: Stop) {
    if (this.t.shut(s)) return true;
    if (this.t.unvisited.length > this.t.left) return false;
    const k = this.t.big ? 1 : 0.6;
    return !!this.t.more(150 * k, 900 * k) && this.t.shut(s);
  }

  protected settle(got: number, stay = 0, via?: XZ) {
    if (this.over) return;
    this.over = true;
    this.docked = scuff(this.temper.strain(this.age));
    this.result = Math.max(0, got - this.docked);
    this.t.score(this.what, this.result);
    this.off();
    this.van.leave(stay, via);
    this.cleanup();
    this.t.refresh();
  }
  private docked = 0;
  protected cleanup() {}

  protected win(s: Stop, note: string, tip = 2, got = 1): Reaction {
    this.settle(got);
    this.t.cheer(0.08); this.t.reward(tip);
    this.t.trip.pop(s.stop.at, this.g.color);
    return { note: this.docked > 0.05 ? `${note} · ${this.g.short} is still fuming about the bumps` : note, color: GOOD, who: this.who, line: this.voice.beat };
  }

  foul(force: number, square = 1) {
    if (force < 3 || this.age - this.bumped < 2.5) return;
    this.bumped = this.age;
    const cost = ramp(force, 3, 16, 6, 50) * (0.5 + 0.5 * square);
    const f = this.temper.note(cost, this.age, 1, ROUGH);
    this.t.cheer(-ramp(cost, 3, 50, 0.005, 0.05));
    this.t.say(this.yelp.say(this.g.bump[f.mood]), this.g.name, f.mood !== 'easy');
  }
  crashed(force: number, other?: Vehicle) {
    if (!other || other !== this.van.car) return;
    const car = this.t.trip.car, [f, r] = relative(this.t.here, car.yaw, [other.position.x, other.position.z]);
    if (f > 1 && Math.abs(r) < f && this.speed > 4) this.foul(force, ramp(Math.abs(r) / f, 0.2, 1, 1, 0));
  }

  horn() {
    if (dist(this.van.at, this.t.here) > 70 || this.age - this.honked < 12) return false;
    this.honked = this.age; this.chat = Math.max(this.chat, 10);
    this.van.honk(); this.shout(this.g.honk, '', true);
    return true;
  }

  paint(fx: Markers) {
    const v = this.van.car;
    if (!v) return;
    const d = dist(this.van.at, this.t.here);
    if (d < 160) fx.icon('street_race', v.position.x, v.position.y + v.size.y + 1.1, v.position.z, Math.min(1.6, 0.45 + d * 0.012));
  }

  protected abstract unfinished(): number;
  end(won: boolean) {
    if (this.over) return;
    if (won) { this.settle(this.unfinished()); return; }
    this.over = true; this.off(); this.van.leave(); this.cleanup();
  }

  abstract tag(s: Stop): Tag | undefined;
  abstract visited(s: Stop): Reaction | void;
  abstract hint(): Hint | undefined;
}
