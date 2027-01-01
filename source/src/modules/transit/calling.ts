import type { XZ } from '../../core/data.ts';
import type { Fleet, LiveBus } from './fleet.ts';
import { timeAt, type Pattern, type Stop } from './network.ts';
import { pose } from './path.ts';
import type { Arrival, Sim, Trip } from './sim.ts';
import { makeWay, recall } from './ntransit/yield.ts';

const SOON = 18;
const LEAD = 10, HURRY = 7, NEAREST = 25, FARTHEST = 220;
const OVERDUE = 20;
const RETRIES = 2;
const AGAIN = 40;

const q = pose();

function approach(p: Pattern, d: number, i: number) {
  const { path } = p, end = p.calls[i].s;
  let t = 4;
  for (let k = 0; k < d; k += 10) t += Math.min(10, d - k) / Math.max(3, path.limit(path.wrap(end - d + k)));
  for (const j of path.junctions) {
    const left = path.wrap(end - (j.s - j.back - 8));
    if (left > 12 && left <= d) t += j.kind === 'stop' ? 5 : 25;
  }
  return t;
}

const USEFUL = 6;
const useful = ({ pattern: p, i }: Arrival) => p.path.loop || p.calls.length - 1 - i >= USEFUL;

interface Call { stop: Stop; bus: LiveBus; trip: Trip; i: number; since: number; chosen: boolean; tries: number }

export class Dispatcher {
  private sim: Sim;
  private fleet: Fleet;
  private call: Call | null = null;
  private rest = new Map<Stop, number>();
  private asked: { stop: Stop; goal: XZ } | null = null;

  constructor(sim: Sim, fleet: Fleet) { this.sim = sim; this.fleet = fleet; }

  tend(stop: Stop, list: Arrival[], goal: XZ | null = null, goes: (a: Arrival) => boolean = () => false) {
    const now = this.sim.now, was = this.asked;
    let c = this.call;
    if (c && c.stop !== stop) { this.quit(); c = null; }
    if (!goal) this.asked = null;
    else if (was?.stop !== stop || Math.hypot(goal[0] - was.goal[0], goal[1] - was.goal[1]) > 50) {
      this.asked = { stop, goal: [goal[0], goal[1]] };
      if (list.some(goes) && !c?.chosen && !(c && goes({ pattern: c.trip.pattern, trip: c.trip, i: c.i, eta: 0 }))) {
        const old = c;
        this.quit(); c = null; this.rest.delete(stop);
        if (old) { this.tend(stop, list, goal, goes); const n = this.current(); if (n) makeWay(this.fleet, old.bus, old.i, n.bus, n.i, now); return; }
      }
    }
    if (!c) {
      if (!list.length || (this.rest.get(stop) ?? -1) > now) return;
      const aimed = goal ? list.filter(goes) : [], good = aimed.length ? aimed : list.some(useful) ? list.filter(useful) : list;
      this.send(good.find((a) => this.inbound(a)) ?? this.quickest(good), LEAD, false, 0);
      return;
    }
    const b = c.bus, alive = b.called === c.i && b.trip === c.trip && this.fleet.buses.includes(b);
    if (alive && c.trip.i === c.i && c.trip.dwelling) { this.served(stop); return; }
    if (alive) {
      const first = list[0];
      if (!c.chosen && first?.eta === 0 && first.trip.live && (!goal || goes(first)) && this.fleet.buses.some((o) => o.trip === first.trip && o.trip.dwelling && o.trip.i === first.i)) { this.served(stop); return; }
      const o = b.blocker;
      if (o && o !== 'person' && 'trip' in o && o.trip.dwelling && o.held > 4 && b.toCall(c.i) < 80) { o.held = 99; o.dwell = Math.min(o.dwell, 0.5); }
      if (now - c.since < OVERDUE || c.tries >= RETRIES || b.toCall(c.i) < 45 || this.fleet.seen(b.x, b.z, b.half)) return;
      this.fleet.drop(b);
      c.trip.holdUntil = now + 30;
    }
    const same = list.find((a) => a.pattern === c.trip.pattern && a.i === c.i);
    this.quit();
    if (same && c.tries < RETRIES) this.send(same, HURRY, c.chosen, c.tries + 1);
    else this.rest.set(stop, now + AGAIN);
  }

  expect(b: LiveBus | null, i: number) {
    const old = this.call;
    this.quit();
    if (b) this.take(b, i, true, 0);
    if (old) makeWay(this.fleet, old.bus, old.i, b, i, this.sim.now);
  }

  served(stop: Stop) { this.rest.set(stop, this.sim.now + AGAIN); this.quit(); }

  private current(): Call | null { return this.call; }

  quit() {
    if (this.call) this.call.bus.called = undefined;
    this.call = null;
  }

  private take(bus: LiveBus, i: number, chosen: boolean, tries: number) {
    bus.pinned = true; bus.called = i; recall(bus);
    this.call = { stop: bus.pattern.calls[i].stop, bus, trip: bus.trip, i, since: this.sim.now, chosen, tries };
  }

  private inbound(a: Arrival) {
    if (!a.trip.live || a.eta > 60) return undefined;
    const b = this.fleet.buses.find((o) => o.trip === a.trip);
    if (!b) return undefined;
    const next = b.trip.i === a.i;
    if (next && b.trip.dwelling) return b;
    const d = b.toCall(a.i);
    return d >= 0 && d < 300 && !b.hold && approach(a.pattern, d, a.i) <= SOON && ((next && b.serve) || (b.v * b.v) / 6 < d) ? b : undefined;
  }

  private quickest(list: Arrival[]) {
    let best = list[0], low = Infinity;
    for (const a of list.slice(0, 4)) {
      const t = this.start(a.pattern, a.i, LEAD, false).t;
      if (t < SOON) return a;
      if (t < low) { low = t; best = a; }
    }
    return best;
  }

  private send(a: Arrival, lead: number, chosen: boolean, tries: number) {
    const { pattern: p, i } = a;
    if (!tries) {
      const o = this.inbound(a);
      if (o) { this.take(o, i, chosen, tries); return; }
    }
    const free = (t: Trip) => t.pattern === p && !t.live && !t.extra && t.holdUntil <= this.sim.now;
    const old = free(a.trip) ? a.trip : this.sim.trips.find(free);
    const tr = old ?? this.sim.addExtra(p, 0);
    const { s, long } = this.start(p, i, lead, tr.long);
    let k = p.calls.findIndex((c) => c.s >= s);
    if (k < 0) k = p.calls.length;
    Object.assign(tr, { s, t: Math.min(timeAt(p, s, k), p.duration - 0.01), i: k % p.calls.length, dwelling: false, delay: 0, holdUntil: 0, long });
    const b = this.fleet.spawn(tr, true);
    if (b) { b.v = Math.min(b.v, Math.sqrt(2.4 * Math.max(0, b.toCall(i)))); this.take(b, i, chosen, tries); return; }
    if (tr.extra) this.sim.removeExtra(tr);
    this.rest.set(p.calls[i].stop, this.sim.now + 5);
  }

  private start(p: Pattern, i: number, lead: number, long: boolean) {
    const c = p.calls[i], most = p.path.loop ? Math.min(FARTHEST, p.path.length / 2) : Math.min(FARTHEST, c.s);
    let best = { s: c.s, long: false, t: 0 }, low = Infinity;
    for (let d = Math.min(most, NEAREST); d <= most; d += 10) {
      const s = p.path.wrap(c.s - d), t = approach(p, d, i);
      p.path.at(s, q);
      const big = long && this.fleet.canAppear(p, s, true), fits = big || this.fleet.canAppear(p, s, false);
      const seen = this.fleet.seen(q.x, q.z, 8) ? 6 + Math.max(0, 140 - d) / 25 : 0;
      const cost = Math.abs(t - lead) + Math.max(0, t - lead) * 2 + seen + (fits ? 0 : 500);
      if (cost < low) { low = cost; best = { s, long: big, t }; }
    }
    return best;
  }
}
