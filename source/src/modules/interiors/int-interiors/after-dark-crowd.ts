
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { due, isNight, stampFolk, type When } from './after-dark.ts';

interface Who { p: { when?: When }; off: (() => void) | null }
interface Floor<T extends Who> { all: T[]; on: T[]; away: T[] }
interface Held<T> { every: T[];   others: Set<T> | null; given: T[] }
export interface Hands<T extends Who, F extends Floor<T>> {
  go(f: F, o: T): void;
  free(o: T): boolean;
  look(): void;
  afresh(): void;
  wake(floors: F[]): void;
}

const JUMP = 0.5;
const EVERY = 0.5;

export class Roster<T extends Who, F extends Floor<T>> {
  private ctx: Ctx;
  private held = new Map<F, Held<T>>();
  private night: boolean;
  private hour: number;
  private t = 0;
  private pending = false;

  private hands: Hands<T, F>;

  static of<T extends Who, F extends Floor<T>>(ctx: Ctx, spec: HeroSpec, hands: Hands<T, F>) { return stampFolk(spec) ? new Roster<T, F>(ctx, hands) : null; }
  private constructor(ctx: Ctx, hands: Hands<T, F>) { this.ctx = ctx; this.hands = hands; this.night = isNight(ctx.services.env); this.hour = this.now(); }
  private now() { return this.ctx.services.env?.time ?? 13; }

  ready(f: F, open: boolean, idle: boolean) {
    if (idle) this.arrive();
    let h = this.held.get(f);
    if (!h) this.held.set(f, (h = { every: f.all, others: null, given: f.all }));
    if (!open) { h.others = null; f.all = h.given = h.every; }
  }

  only(f: F, every: T[]) {
    const h = this.held.get(f);
    if (!h) { f.all = every; return; }
    if (f.all !== h.given) h.others = new Set(f.all);
    if (h.others) { const had = new Set(h.every); for (const o of every) if (!had.has(o)) h.others.add(o); }
    h.every = every;
    f.all = h.given = every;
  }

  muster(floors: Iterable<F>, hold = this.pending) {
    for (const f of floors) {
      const h = this.held.get(f);
      if (!h) continue;
      if (f.all !== h.given) h.others = new Set(f.all);
      f.all = h.given = h.every.filter((o) => (o.p.when ? due(o.p.when, this.night) || (hold && !!o.off) : !h.others || h.others.has(o)));
    }
  }

  arrive() { this.night = isNight(this.ctx.services.env); this.hour = this.now(); this.pending = false; }

  update(dt: number, open: Map<number, F>) {
    const hands = this.hands;
    const hour = this.now(), gap = Math.abs(hour - this.hour) % 24, night = isNight(this.ctx.services.env);
    this.hour = hour;
    if (night !== this.night) {
      this.night = night;
      if (Math.min(gap, 24 - gap) > JUMP) {
        this.pending = false;
        for (const f of open.values()) { for (const o of [...f.on]) if (!due(o.p.when, night)) hands.go(f, o); f.away = []; }
        hands.afresh();
        return true;
      }
      this.pending = true; this.t = 0;
    }
    if (!this.pending || (this.t -= dt) > 0) return false;
    this.t = EVERY;
    hands.look();
    let left = false;
    const floors = [...open.values()];
    for (const f of floors) for (const o of [...f.on]) {
      if (due(o.p.when, night)) continue;
      if (hands.free(o)) hands.go(f, o); else left = true;
    }
    this.pending = left;
    hands.wake(floors);
    return false;
  }
}
