import { Area, hold } from '../../vehicles/drive-hooks/area.ts';
import type { Release, WorldArea } from '../api.ts';
import type { Fleet, LiveBus } from '../fleet.ts';
import { timeAt, type Pattern, type Stop } from '../network.ts';
import { DECEL, pose, type Path } from '../path.ts';
import { driven, type Sim, type Trip } from '../sim.ts';
import type { Paratransit } from '../van.ts';

const WIDE = 1.5;
const SHORT = 4;
const LOOK = 90;
const STEP = 3;
const JOIN = 30;
const PATIENCE = 3;
const HARDEST = 6;

const q = pose();

export interface Host {
  player(): { x: number; z: number };
  fleet: Fleet;
  sim: Sim;
  changed(on: Avoid | null): void;
}

interface Watch { trip: Trip;   through: number; waited: number; look: number }

export class Avoid {
  private areas: Area[] = [];
  private host: Host;
  private cuts = new Map<Path, number[]>();
  private shut = new Map<Pattern, Uint8Array>();
  private watch = new WeakMap<LiveBus, Watch>();

  constructor(host: Host) { this.host = host; }

  add(area: WorldArea): Release {
    const a = new Area(area);
    if (!a.pts.length) return () => {};
    const off = hold(this.areas, a, () => this.reset());
    this.reset();
    return off;
  }

  private reset() {
    this.cuts.clear(); this.shut.clear(); this.watch = new WeakMap();
    for (const b of this.host.fleet.buses) if (!b.trip.dwelling && !b.serve) b.decided = -1;
    this.host.changed(this.areas.length ? this : null);
  }

  has(x: number, z: number, pad = 0) {
    for (const a of this.areas) if (a.has(x, z, pad)) return true;
    return false;
  }

  private along(path: Path) {
    let out = this.cuts.get(path);
    if (out) return out;
    this.cuts.set(path, (out = []));
    const { xs, zs, ss } = path;
    let from = -1, last = -1;
    const close = () => { if (from >= 0) out!.push(from, last); from = -1; };
    for (let i = 0; i + 1 < xs.length; i++) {
      const ax = xs[i], az = zs[i], bx = xs[i + 1], bz = zs[i + 1], len = ss[i + 1] - ss[i];
      let near = false;
      for (const a of this.areas) if (a.near(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), WIDE)) { near = true; break; }
      if (!near) continue;
      const n = Math.max(1, Math.ceil(len / STEP));
      for (let k = 0; k <= n; k++) {
        const f = k / n;
        if (!this.has(ax + (bx - ax) * f, az + (bz - az) * f, WIDE)) continue;
        const s = ss[i] + len * f;
        if (from >= 0 && s - last > JOIN) close();
        if (from < 0) from = Math.max(0, s - len / n);
        last = Math.min(path.length, s + len / n);
      }
    }
    close();
    return out;
  }

  private next(path: Path, s: number) {
    const C = this.along(path);
    for (let k = 0; k < C.length; k += 2) if (C[k + 1] > s) return k;
    return path.loop && C.length ? C.length : -1;
  }

  bars(path: Path, s: number, long = false) {
    const C = this.along(path);
    if (!C.length) return false;
    const nose = s + 6.5 + SHORT, tail = s - (long ? 13 : 6.5);
    for (let k = 0; k < C.length; k += 2) {
      if (C[k] < nose && C[k + 1] > tail) return true;
      if (path.loop && (C[k] + path.length < nose || C[k + 1] - path.length > tail)) return true;
    }
    return false;
  }

  skips(p: Pattern, i: number) {
    let S = this.shut.get(p);
    if (!S) {
      S = new Uint8Array(p.calls.length);
      p.calls.forEach((c, k) => {
        const [x, z] = c.stop.data.at;
        p.path.at(c.s, q);
        if (this.has(x, z) || this.has(q.x, q.z) || this.touches(p.path, c.s)) S![k] = 1;
      });
      this.shut.set(p, S);
    }
    return S[i] === 1;
  }
  private touches(path: Path, s: number) {
    const C = this.along(path);
    for (let k = 0; k < C.length; k += 2) if (C[k] < s + 6.5 + SHORT && C[k + 1] > s - 6.5) return true;
    return false;
  }

  closed(stop: Stop) { return stop.calls.every((c) => this.skips(c.pattern, c.i)); }

  after(b: LiveBus, i: number) {
    const d = b.toCall(i);
    return b.ahead().find((k) => b.toCall(k) > d) ?? -1;
  }

  van(V: Paratransit) {
    const v = V.van;
    if (!v) return true;
    const { x, z } = v.position;
    if (this.has(x, z, 40) && !this.host.fleet.seen(x, z, 5)) { V.remove(); return true; }
    return false;
  }

  leave(b: LiveBus) {
    if (this.skips(b.pattern, b.trip.i) && b.dwell > 0.5) { b.dwell = 0.5; b.held = Math.max(b.held, 30); }
  }

  gap(b: LiveBus, dt: number, ridden: boolean): number {
    if (ridden) return Infinity;
    const tr = b.trip, path = driven(tr), C = this.along(path);
    if (!C.length) return Infinity;
    const nose = tr.s + b.half - b.back, tail = tr.s - b.half - b.back;
    const k = this.next(path, tail);
    if (k < 0) return Infinity;
    const j = k % C.length, lap = k >= C.length ? path.length : 0, enter = C[j] + lap, exit = C[j + 1] + lap;
    const d = enter - nose;
    if (d > LOOK) return Infinity;
    let w = this.watch.get(b);
    if (!w || w.trip !== tr) this.watch.set(b, (w = { trip: tr, through: -1, waited: 0, look: 0 }));
    if (w.through === j) return Infinity;
    if (d <= 0 || (w.waited === 0 && b.v > 1 && (b.v * b.v) / (2 * HARDEST) > d)) { w.through = j; return Infinity; }
    w.through = -1;
    const left = Math.max(0, d - SHORT);
    if (left < 30 || b.v < 0.5) w.waited += dt;
    if (w.waited > PATIENCE && (w.look -= dt) <= 0) {
      w.look = 0.5;
      if (!this.host.fleet.seen(b.x, b.z, b.half)) { this.pass(b, exit); return Infinity; }
    }
    return left;
  }

  brake(b: LiveBus, d: number) { return Math.min(HARDEST, Math.max(DECEL, (b.v * b.v) / (2 * Math.max(d, 1)) - 0.2)); }

  private pass(b: LiveBus, exit: number) {
    const { fleet, sim } = this.host, tr = b.trip, p = tr.pattern, path = p.path, me = this.host.player();
    if (!tr.way && !tr.leaving) for (let more = 0; more <= 60; more += 15) {
      const s = exit + b.half + b.back + 8 + more;
      if (!path.loop && s > p.calls[p.calls.length - 1].s - 20) break;
      const at = path.wrap(s);
      if (this.bars(path, at, tr.long) || this.bars(path, path.wrap(at + 30), tr.long)) break;
      path.at(at, q);
      if (Math.hypot(q.x - me.x, q.z - me.z) > 400) break;
      if (fleet.seen(q.x, q.z, b.half) || !fleet.clear(q.x, q.z, b.half + 12, b.vehicle) || (tr.long && Math.abs(path.turn(at - 14, at + 6)) > 0.3)) continue;
      let i = p.calls.findIndex((c) => c.s > at);
      if (i < 0) i = p.calls.length;
      tr.t = timeAt(p, at, i); tr.delay = 0;
      tr.s = at; tr.i = i % p.calls.length; tr.dwelling = false;
      b.called = undefined; b.pinned = false; b.decided = -1; b.serve = false; b.blocker = null;
      fleet.park(b, 0);
      b.v = path.limit(at) * 0.6;
      fleet.place(b);
      this.watch.delete(b);
      return;
    }
    tr.holdUntil = sim.now + 40;
    b.done = true;
  }
}
