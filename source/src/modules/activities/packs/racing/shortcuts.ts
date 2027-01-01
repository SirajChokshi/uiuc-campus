import { clearWay } from '../../play-world/racing/grid.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Session } from '../../packs.ts';
import { fitFrame, frameClear, leastGate, lineClear, post, solidProp, span, trunkOf, type Frame } from './clearance.ts';
import { bends, CornerCutter, cutAt, cutYaw, groundOf, onCut, searchBend, skew, swerves, type Cut, type Ground, type Span } from './cuts.ts';
import { segDist, type Course } from './run.ts';
import { clamp } from './track.ts';

export const CUT_COLOR = '#ffd23f';
const MOST = 3;

interface Fitted { gate: Frame; at: number; room: number }
interface Bend { spans: Span[]; from: number; job?: Generator<void, Cut | null>; tries: number; done?: boolean }
interface Live {
  c: Cut; age: number; bend: Bend; took: boolean; paid: boolean; since: number; off?: () => void; shown: XZ[];
  gems: { at: XZ; d: number; got: number }[]; gate: Frame; at: number; room: number; seen: number; mends: number; fixing?: Generator<void>;
}

const cutRoom = (bike: boolean, narrow = false) => (bike ? (narrow ? 0.9 : 1.2) : narrow ? 2.1 : 2.6);
const runOut = (bike: boolean) => (bike ? 14 : 35);

export class Shortcuts {
  list: Live[] = [];
  s = NaN;
  excused = -1;
  astray = 0;
  readonly mark: XZ = [0, 0];
  touched: () => void = () => {};
  private ses: Session;
  private run: Course;
  private bends: Bend[];
  private cutter: CornerCutter;
  private on: Live | null = null;
  private last: XZ = [NaN, NaN];
  private won: (saved: number, marked: boolean) => void;

  constructor(ses: Session, run: Course, won: (saved: number, marked: boolean) => void) {
    this.ses = ses; this.run = run; this.won = won;
    this.cutter = new CornerCutter(run.t);
    this.bends = bends(run.t).map((spans) => ({ spans, from: Math.min(...spans.map((q) => q.a)), tries: 0 }));
  }

  private get bike() { return this.run.t.ch.bike; }
  private get reach() { return this.bike ? 4.5 : 8; }
  private get sc() { return this.run.scenery; }

  private ground(m: number): Ground {
    const S = this.ses.ctx.services, W = S.world, base = groundOf(this.ses.sites, this.run.t), sc = this.sc;
    const memo = new Map<number, boolean>();
    return {
      ...base,
      open: (p, r) => {
        const [x, z] = p, k = Math.round(x * 4) * 1e5 + Math.round(z * 4) + Math.min(r, m) * 1e-3;
        const had = memo.get(k);
        if (had !== undefined) return had;
        const ok = (() => {
          if (!base.open(p, Math.min(r, m))) return false;
          if (W?.polesNear?.(x, z, m).length || W?.parkingStalls?.(x, z, m).length) return false;
          for (const q of S.nature?.treesNear(x, z, m + 1.5) ?? []) if (Math.hypot(q.x - x, q.z - z) < m + trunkOf(q)) return false;
          for (const q of W?.propsNear?.(x, z, m + 3) ?? []) if (solidProp(q) && Math.hypot(q.x - x, q.z - z) < m + Math.min(3, q.radius ?? 0.3)) return false;
          if (sc.crowded(x, z, m)) return false;
          return W?.surfaceAt(x, z) !== 'water' && !S.vehicles.near(x, z, m + 1.5).some((v) => v.driver === 'none');
        })();
        memo.set(k, ok);
        return ok;
      },
    };
  }

  private look(s: number) {
    const see = this.bike ? 160 : 280, live = this.list.length;
    for (const l of this.list) {
      if (l.paid) continue;
      if (++l.age === 1) this.sweep(l);
      if (this.on !== l && s > l.c.b + 30) { this.close(l); continue; }
      if (l.fixing) l.fixing.next();
      else if (l.c.a - s < (this.bike ? 90 : 160)) this.recheck(l, s);
    }
    for (const q of this.bends) {
      if (q.done) continue;
      if (live >= MOST) return;
      if (q.from - s > see) return;
      const prev = this.list.at(-1);
      if (!q.spans.length || (!q.job && s > q.spans[0].a) || (prev && q.spans[0].a < prev.c.b + (this.bike ? 50 : 120))) { q.done = true; continue; }
      if (!q.job) q.job = this.search(q);
      const from = performance.now(), budget = q.tries || q.spans[0].a - s < see * 0.5 ? 2 : 1.2;
      let r = q.job.next();
      while (!r.done && performance.now() - from < budget) r = q.job.next();
      if (r.done) {
        q.done = true; q.job = undefined;
        if (r.value) this.list.push(this.offer(r.value, q));
      }
      return;
    }
  }

  private found: Fitted | null = null;
  private *search(q: Bend): Generator<void, Cut | null> {
    const t = this.run.t, i = t.i((q.spans[0].a + q.spans[0].b) / 2);
    yield* this.sc.learnBeds(t.x[i], t.z[i], (q.spans[0].b - q.spans[0].a) * 0.6);
    for (const narrow of [false, true]) {
      yield;
      const room = cutRoom(this.bike, narrow), most = narrow ? 0.45 : 0.3;
      const c = yield* searchBend(t, this.ground(room + (this.bike ? 0.2 : 0.3)), q.spans, (c) => (this.bike || skew(t, c) < most) && !!(this.found = this.fits(c, room)), true);
      if (c) return c;
    }
    return null;
  }

  private offer(c: Cut, bend: Bend): Live {
    const l: Live = { c, age: 0, bend, took: false, paid: false, since: 0, shown: c.pts, gems: [], seen: 1, mends: 0, ...this.found! };
    this.dress(l);
    const out = runOut(this.bike), list = this.run.list, eyes = [0.6, 0.75, 0.88].map((f) => cutAt(c, c.len * f));
    const seen = (f: Frame) => eyes.every((e) => !this.sc.screened(e[0], e[1], f));
    const to = c.b + out + (this.bike ? 2 : 5);
    let first = true;
    list.forEach((g, k) => {
      if (g.s < c.a) return;
      const roomy = to < (list[k + 1]?.s ?? this.run.t.length) - (this.bike ? 35 : 70);
      if (!g.finish && g.home <= c.b + out && roomy) this.run.shift(g, to, seen);
      else if (g.home > c.b + out && first && g.home < c.b + out * 4) {
        if (g.finish) g.seen = seen;
        else this.run.shift(g, g.home, seen);
      }
      if (g.home > c.b + out) first = false;
    });
    return l;
  }

  private dress(l: Live) {
    const c = l.c;
    l.off?.();
    l.off = this.ses.marker({ id: `racing:cut${Math.round(c.a)}`, kind: 'goal', icon: 'target', label: 'Shortcut', color: CUT_COLOR, at: [l.gate.x, l.gate.z] });
    l.shown = c.pts;
    if (!l.gems.length) for (let d = c.len * 0.04; d < c.len * 0.9; d += this.bike ? 7 : 13) l.gems.push({ at: cutAt(c, d), d, got: -1 });
    else for (const g of l.gems) cutAt(c, g.d, g.at);
  }

  private sweep(l: Live) {
    const c = l.c, t = this.run.t, path = [...c.pts];
    if (!this.bike) for (let d = 10; d <= runOut(false); d += 10) { const q = t.at(c.b + d, t.line[t.i(c.b + d)]); path.push([q.x, q.z]); }
    clearWay(this.run.grid, path, this.bike ? 3 : 4);
  }

  private heights(c: Cut) {
    const ys = [this.sc.ground(c.pts[0][0], c.pts[0][1], this.run.ride.position.y)];
    for (let i = 1; i < c.pts.length; i++) {
      const y = this.sc.ground(c.pts[i][0], c.pts[i][1], ys[i - 1]), d = c.along[i] - c.along[i - 1];
      if (Math.abs(y - ys[i - 1]) > Math.max(0.8, d * 0.3)) return null;
      ys.push(y);
    }
    return ys;
  }

  private obstructed(c: Cut, i: number, room: number, y: number) { return this.sc.across(c.pts[i - 1], c.pts[i], room, y); }

  private fits(c: Cut, room: number, keep?: number): Fitted | null {
    const t = this.run.t, out = runOut(this.bike);
    if (t.length < c.b + out) return null;
    const ys = this.heights(c);
    if (!ys) return null;
    const mid = Math.floor(c.pts.length / 2);
    for (let k = 0; k < c.pts.length * 2; k++) {
      const i = mid + (k % 2 ? (k + 1) / 2 : -k / 2);
      if (i >= 1 && i < c.pts.length && this.obstructed(c, i, room, ys[i])) return null;
    }
    if (!lineClear(this.sc, t, c.b, c.b + out * 0.6, ys[ys.length - 1], span(t.ch) - 0.2)) return null;
    for (let i = 1; i < c.pts.length; i++) if (this.ses.sites.fenced(c.pts[i - 1], c.pts[i])) return null;
    const g = this.gateOn(c, ys, keep);
    return g && { ...g, room };
  }

  private gateOn(c: Cut, ys: number[], keep?: number) {
    const ch = this.run.t.ch, home = keep ?? c.along[c.mid], step = this.bike ? 3 : 6, want = this.bike ? 5.5 : 10;
    for (const floor of this.bike ? [4.5, leastGate(ch)] : [8, leastGate(ch)]) for (const n of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const at = home + n * step;
      if (at < c.len * 0.25 || at > c.len * 0.8) continue;
      const p = cutAt(c, at), yaw = cutYaw(c, at), y = ys[Math.min(ys.length - 1, Math.round((at / c.len) * (ys.length - 1)))];
      const gate = fitFrame(this.sc, p[0], p[1], yaw, want, floor, ch, y);
      if (!gate) continue;
      const reach = ch.halfL * 2, rx = Math.cos(yaw), rz = -Math.sin(yaw), lim = gate.width / 2 - ch.halfW - post(gate.width) / 2 + 0.3;
      if ([at - reach, at + reach].every((d) => { const q = cutAt(c, d); return Math.abs((q[0] - gate.x) * rx + (q[1] - gate.z) * rz) <= lim; })) return { gate, at };
    }
    return null;
  }

  private recheck(l: Live, s: number) {
    const c = l.c, ahead = this.on === l ? ((this.s - c.a) / (c.b - c.a)) * c.len : 0;
    for (let k = 0; k < 2 && !l.fixing; k++) {
      if (l.seen >= c.pts.length || c.along[l.seen] < ahead) {
        if (l.seen >= c.pts.length && !l.took && !frameClear(this.sc, l.gate, this.run.t.ch.halfL)) { l.seen = 1; this.mend(l, l.at, ahead, s); return; }
        l.seen = 1;
        while (l.seen < c.pts.length - 1 && c.along[l.seen] < ahead) l.seen++;
      }
      const i = l.seen++;
      if (this.obstructed(c, i, l.room, this.sc.ground(c.pts[i][0], c.pts[i][1]))) { this.mend(l, c.along[i], ahead, s); return; }
    }
  }

  settle(l: Live) { while (l.fixing) l.fixing.next(); }

  private mend(l: Live, d: number, ahead: number, s: number) {
    l.fixing = this.mending(l, d, ahead, s);
    l.fixing.next();
    if (this.on === l || l.c.a - s < (this.bike ? 20 : 45)) this.settle(l);
  }

  private *mending(l: Live, d: number, ahead: number, s: number): Generator<void> {
    const inside = this.on === l, tight = cutRoom(this.bike, true);
    const take = (c: Cut, f: Fitted | null) => {
      if (l.paid) f = null;
      if (!f) return l.paid;
      Object.assign(l, f, { c, seen: 1, fixing: undefined });
      this.dress(l);
      return true;
    };
    try {
      if (l.mends++ < 4) {
        if (take(l.c, this.fits(l.c, tight, l.at))) return;
        const from = inside ? ahead + 2 : 0;
        let n = 0;
        for (const c of swerves(this.run.t, l.c, d, from)) {
          yield;
          if (!this.squeezes(c, tight) && take(c, this.fits(c, tight, l.at))) return;
          if (++n >= (inside ? 4 : 8)) break;
        }
      }
      if (this.on === l) { this.close(l); return; }
      this.close(l);
      this.list = this.list.filter((o) => o !== l);
      const q = l.bend;
      if (q.tries++ < 1) { q.done = false; q.spans = q.spans.filter((k) => k.a > s + (this.bike ? 25 : 60)); }
    } finally { l.fixing = undefined; }
  }

  private squeezes(c: Cut, room: number) { return c.pts.some((p, i) => i > 0 && i < c.pts.length - 1 && this.sc.feet.near(p[0], p[1], room * 0.8)); }

  get inside() { return !!this.on; }
  get taken() { return !!this.on?.took; }
  get now() { return this.on?.c ?? null; }
  get skips() { return this.on ? this.on.c.b + runOut(this.bike) * 0.5 : this.excused; }
  ahead(s: number) { return this.list.find((l) => !l.paid && l.c.b > s)?.c ?? null; }
  reset() { this.cutter.reset(); this.drop(); this.last = [NaN, NaN]; }
  private drop() { const l = this.on; this.on = null; if (l) this.close(l); this.s = NaN; this.excused = -1; }

  tick(car: Vehicle, s: number) {
    const x = car.position.x, z = car.position.z, here: XZ = [x, z], was = Number.isFinite(this.last[0]) && Math.hypot(x - this.last[0], z - this.last[1]) < 30 ? this.last : here;
    this.last = here;
    const now = this.ses.elapsed;
    this.look(s);
    for (const l of this.list) {
      if (l.paid || (this.on !== l && (s < l.c.a - 20 || s > l.c.b + 20))) continue;
      const c = l.c, q = onCut(c, x, z), out = this.cutter.outside(x, z, q.s).out, gone = q.f * c.len;
      if (!l.took && segDist([l.gate.x, l.gate.z], was, here) < Math.max(l.gate.width / 2 + 1, this.reach * 0.6)) { l.took = true; this.touched(); }
      if (!this.on && (l.took || (q.d < this.reach && q.f > 0.04 && q.f < 0.9 && out > 0))) { this.on = l; l.since = now; }
      if (this.on === l) {
        const after = (gone - l.at) / (c.len - l.at);
        if (q.d > this.reach * 2.5 || now - l.since > 20 || (!l.took && out < 0 && q.f > 0.3)) { this.close(l); break; }
        this.s = q.s; this.excused = q.s; this.astray = q.d;
        for (const g of l.gems) if (g.got < 0 && g.d < gone) g.got = now;
        cutAt(c, gone + (this.bike ? 4 : 8) + Math.max(0, car.speed) * 0.5, this.mark);
        if (l.took && (q.f > 0.88 || (out < 0 && (q.f > 0.6 || after > 0.4)))) {
          this.close(l);
          this.excused = c.b;
          this.cutter.reset();
          this.won(c.saves, true);
          return;
        }
      }
    }
    if (this.on) { this.cutter.reset(); return; }
    if (s > this.excused - 5) this.excused = -1;
    const saved = this.cutter.tick(x, z, s, now);
    if (saved) this.won(saved, false);
  }
  private close(l: Live) {
    l.paid = true; l.off?.();
    if (this.on === l) this.drop();
  }

  draw(fx: Markers, s: number) {
    for (const l of this.list) {
      if (l.paid || l.c.a - s > (this.bike ? 90 : 170)) continue;
      const c = l.c, g = l.gate;
      let i = 0;
      if (this.on === l) { const f = clamp((this.s - c.a) / (c.b - c.a), 0, 1) * c.len; while (i < c.pts.length - 2 && c.along[i + 1] < f) i++; l.shown = c.pts.slice(i); }
      const w = Math.min(this.bike ? 1.8 : 4, l.room * 1.6);
      fx.guide(l.shown, CUT_COLOR, w, c.along[i]);
      fx.guide(l.shown, CUT_COLOR, w, c.along[i]);
      for (const m of l.gems) if (m.got < 0 || this.ses.elapsed - m.got < 0.3) fx.token(m.at[0], m.at[1], CUT_COLOR, m.d, m.got < 0 ? -1 : this.ses.elapsed - m.got, this.bike ? 110 : 200);
      if (!l.took) {
        fx.gate(g.x, g.z, g.yaw, g.width, CUT_COLOR, 'next', 0);
        const me = this.run.ride.position, far = Math.hypot(g.x - me.x, g.z - me.z), size = clamp(far * 0.018, this.bike ? 0.7 : 1.2, 4);
        if (far > 8) fx.icon('bolt', g.x, this.run.ground(g.x, g.z) + (g.width > 7.5 ? 8.8 : 5.6) + size, g.z, size);
      }
    }
  }
}
