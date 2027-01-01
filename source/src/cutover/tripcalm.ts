import type { Any } from './api.ts';
import type { WayOut } from './tripcalm-hooks.ts';




export const FAR = 60;
const MOST = 40000;
const TURN = 10, SOON = 8, IDLE = 100, LOOK = 400;
const LAST = 400;
export const LEAVING = 15;
const AWAY = 40, BACK = 3;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const within = (p: Promise<unknown>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => {}), new Promise<void>((ok) => { t = setTimeout(ok, Math.max(0, ms)); })]).finally(() => clearTimeout(t));
};

export interface Parts {
  hidden(): boolean;
  within(): boolean;
  home(): Any;
  way(): WayOut | undefined;
  indoor(x: number, z: number): boolean;
  also?(home: Any, way: WayOut): boolean;
  extra(rank: number): boolean;
  begun?(x: number, z: number): void;
  now?(): number;
}

interface Trip { since: number; looked: number; landed: boolean; paying: boolean; over: boolean }

export class TripCalm {
  readonly stats = { trips: 0, turns: 0, spared: 0 };
  private P: Parts;
  private now: () => number;
  private from = { x: NaN, z: NaN };
  private trip: Trip | null = null;
  private left: { home: Any; t: number } | null = null;
  private was: Any = null;

  constructor(parts: Parts) { this.P = parts; this.now = parts.now ?? (() => performance.now()); }

  get widens() { return this.drives && !this.trip!.landed; }

  get drives() { return !!this.trip && this.P.hidden(); }

  settle(x: number, z: number) {
    if (this.trip || !this.P.hidden() || !(Math.hypot(x - this.from.x, z - this.from.z) >= FAR) || !this.P.indoor(x, z)) return;
    const t = (this.trip = { since: this.now(), looked: -Infinity, landed: false, paying: false, over: false });
    this.stats.trips++;
    this.was = null; this.left = null;
    this.P.begun?.(x, z);
    void this.run(t).catch((e) => { console.warn('[tripcalm]', e); this.end(t); });
  }

  private end(t: Trip) {
    if (t.over) return;
    t.over = true;
    if (this.trip === t) this.trip = null;
    this.P.way()?.drop(this.P.extra);
  }

  private live(t: Trip) { return !t.over && this.P.hidden() && this.now() - t.since < MOST; }

  private step(t: Trip, way: WayOut) {
    const home = this.P.within() ? this.P.home() : null;
    if (!home) return false;
    const more = !t.landed && (this.P.also?.(home, way) ?? false);
    if (way.busy) { t.looked = -Infinity; return true; }
    const now = this.now();
    if (now - t.looked >= LOOK && way.look()) t.looked = now;
    way.push(TURN);
    this.stats.turns++;
    return more || way.owes();
  }

  private async run(t: Trip) {
    while (this.live(t)) {
      const way = this.P.way();
      if (!way || t.paying) { await nap(SOON * 4); continue; }
      await nap(this.step(t, way) ? SOON : IDLE);
    }
    this.end(t);
  }

  landed(pay: () => Promise<void> | undefined): Promise<void> | undefined {
    const t = this.trip;
    if (!t || t.landed) return pay();
    t.landed = true;
    const way = this.P.way();
    way?.drop(this.P.extra);
    const flying = way?.flying;
    const go = () => {
      const job = pay();
      if (!job) return job;
      t.paying = true;
      return job.finally(() => { t.paying = false; });
    };
    if (!flying) return go();
    t.paying = true;
    return within(flying, LAST).then(() => { t.paying = false; return go(); });
  }

  leave(usual: () => Promise<void> | undefined): Promise<void> | undefined {
    if (this.trip) this.end(this.trip);
    return usual();
  }

  tick(dt: number, x: number, z: number, busy: boolean) {
    const t = this.trip;
    if (t && !this.live(t)) this.end(t);
    if (!this.trip && !busy) { this.from.x = x; this.from.z = z; }
    const home = this.P.home();
    if (home) {
      this.was = home;
      this.left = null;
    } else if (this.was) { this.left = { home: this.was, t: 0 }; this.was = null; }
    else if (this.left && (this.left.t += dt) > LEAVING) this.left = null;
  }

  get gone(): Any { return this.left?.home ?? null; }

  leaving(home: Any, d: number, back: boolean) {
    const l = this.left;
    if (!l || l.home !== home) return false;
    if (d > AWAY || (back && l.t > BACK)) { this.left = null; return false; }
    this.stats.spared++;
    return true;
  }
}
