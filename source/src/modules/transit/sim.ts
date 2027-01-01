import { inService } from './schedule.ts';
import type { Approach } from './terminus.ts';
import { dueIn } from './ntransit/due.ts';
import { locate, timeAt, type Network, type Pattern, type Period, type Stop } from './network.ts';

export interface Trip {
  id: number;
  pattern: Pattern;
  t: number;
  delay: number;
  s: number;
  i: number;
  dwelling: boolean;
  live: boolean;
  extra: boolean;
  holdUntil: number;
  long: boolean;
  way?: Approach;
  leaving?: boolean;
}

export const driven = (tr: Pick<Trip, 'pattern' | 'way'>) => tr.way ?? tr.pattern.path;

export interface Arrival { pattern: Pattern; trip: Trip; i: number; eta: number }

export class Sim {
  net: Network;
  trips: Trip[] = [];
  period: Period;
  hour?: number;
  now = 0;
  private nextId = 1;
  private byPattern = new Map<Pattern, Trip[]>();

  constructor(net: Network, period: Period) {
    this.net = net; this.period = period;
    for (const p of net.patterns) {
      const list: Trip[] = [];
      for (let k = 0; k < p.fleet; k++) list.push(this.make(p, (p.phase + k * p.headway) % p.cycle, false, Math.floor((k + 1) * p.articulated + 0.5) > Math.floor(k * p.articulated + 0.5)));
      this.byPattern.set(p, list);
      this.trips.push(...list);
    }
  }

  private make(pattern: Pattern, t: number, extra: boolean, long: boolean): Trip {
    const tr: Trip = { long, id: this.nextId++, pattern, t, delay: 0, s: 0, i: 0, dwelling: false, live: false, extra, holdUntil: 0 };
    locate(pattern, Math.min(t, pattern.duration), tr);
    return tr;
  }

  active(p: Pattern) { return p.hours && this.hour !== undefined ? inService(p.hours, this.hour) : p.periods.has(this.period); }
  running(tr: Trip) { return tr.live || (!tr.extra && tr.t < tr.pattern.duration && this.active(tr.pattern)); }

  addExtra(p: Pattern, t: number) {
    const tr = this.make(p, t, true, ((this.nextId * 0.618034) % 1) < p.articulated);
    this.trips.push(tr);
    return tr;
  }
  removeExtra(tr: Trip) { const i = this.trips.indexOf(tr); if (i >= 0) this.trips.splice(i, 1); }

  update(dt: number) {
    this.now += dt;
    for (const tr of this.trips) {
      if (tr.live) continue;
      let step = dt;
      if (tr.delay > 0) { const r = Math.min(tr.delay, dt * 0.25); tr.delay -= r; step += r; }
      else if (tr.delay < 0) { const r = Math.min(-tr.delay, dt * 0.25); tr.delay += r; step -= r; }
      this.advance(tr, step);
    }
  }

  advance(tr: Trip, dt: number) {
    const p = tr.pattern;
    tr.t = (((tr.t + dt) % p.cycle) + p.cycle) % p.cycle;
    if (tr.t < p.duration) locate(p, tr.t, tr);
  }

  sync(tr: Trip, t: number, dt: number) {
    tr.delay += dt - (t - tr.t);
    tr.t = t;
  }

  fastForward(sec: number) { for (const tr of this.trips) if (!tr.live) this.advance(tr, sec); }

  arrivals(stop: Stop): Arrival[] {
    const out: Arrival[] = [];
    for (const { pattern: p, i } of stop.calls) {
      if (!boardable(p, i)) continue;
      let best: Arrival | null = null;
      const consider = (tr: Trip) => {
        const eta = this.eta(tr, i);
        if (eta < (best?.eta ?? Infinity)) best = { pattern: p, trip: tr, i, eta };
      };
      if (this.active(p)) this.byPattern.get(p)!.forEach(consider);
      for (const tr of this.trips) if (tr.extra && tr.pattern === p && !tr.leaving) consider(tr);
      if (best) out.push(best);
    }
    return out.sort((a, b) => a.eta - b.eta);
  }

  eta(tr: Trip, i: number): number {
    const p = tr.pattern, c = p.calls[i];
    if (tr.live && tr.i === i && tr.dwelling) return 0;
    if (tr.live && tr.i > i) return tr.extra ? Infinity : p.cycle - tr.t + c.arrive;
    if (!tr.live && tr.t >= c.arrive && tr.t < c.depart) return 0;
    const d = c.arrive - tr.t;
    if (tr.live && (d >= 0 || p.path.loop)) return dueIn(tr, i, d >= 0 ? d : d + p.cycle);
    if (d >= 0) return d;
    return tr.extra ? Infinity : d + p.cycle;
  }
}

export const boardable = (p: Pattern, i: number) => p.path.loop || i < p.calls.length - 1;

export function rideTime(tr: Trip, i: number) {
  const d = tr.pattern.calls[i].arrive - timeAt(tr.pattern, tr.s, tr.i);
  return d < 0 && tr.pattern.path.loop ? d + tr.pattern.cycle : Math.max(0, d);
}
