
import type { Building } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Slicer } from '../ewperf/inslice-pace.ts';
import type { Budget } from '../ewperf/inwalk-budget.ts';
import type { Prep } from '../ewperf/inwalk-draw.ts';
import type { Held, Maker, Owner } from '../ewperf/inwalk-hold.ts';
import type { Gate, Mover } from '../ewperf/inwalk-pick.ts';
import { polyArea } from '../geom.ts';
import type { Exit } from '../plan.ts';
import type { Threshold } from './walkin-api.ts';
import { EntryFirst, MODEL_MB, cullFrom } from './walkin-big-build.ts';
import { Steady, aside, straight } from './walkin-big-intent.ts';
import { Deadline, Learned, floorWork, guessWork } from './walkin-big-pace.ts';
import { goalOf, leadsTo } from './walkin-quick-intent.ts';

const MB = 1048576;

export interface BigLimits {
  from: number;
  far: number; warn: number;
  share: number; most: number;
  mb: number; models: number;
  hold: number;
}

export const BIG: Record<Quality, BigLimits> = {
  low: { from: 1200, far: 34, warn: 8, share: 0.3, most: 12, mb: 64, models: 60, hold: 100 },
  medium: { from: 2500, far: 36, warn: 9, share: 0.3, most: 12, mb: 120, models: 100, hold: 190 },
  high: { from: 4000, far: 40, warn: 10, share: 0.33, most: 14, mb: 160, models: 130, hold: 300 },
  ultra: { from: 4000, far: 40, warn: 10, share: 0.33, most: 14, mb: 180, models: 150, hold: 340 },
};

export const shellMb = (area: number, low: boolean) => (low ? 8 : 24) + area * 0.004;
const WAITS = 16;
const SHARE = 0.4;
const RESTS = 1;
const PREP_LEAST = 300;
const OTHER = 14;

const gateOf = (t: Threshold): Gate => { const [nx, nz] = yawForward(t.e.yaw); return { x: t.at.x, z: t.at.z, nx, nz }; };

export interface Large {
  readonly reach: number;
  far(t: Threshold, far: number, m: Mover): number;
  holds(t: Threshold, most: number, m: Mover): number;
  keep(h: Held, keep: number): number;
  began(h: Held, t: Threshold): void;
  size(h: Held): number | undefined;
  admitted(h: Held): void;
}

export interface Hosted { held: Held | null; budget: Budget; maker?: Maker; idle: number; now: { exit: Exit } | null; release(): void; settled(h: Held): void }

type Floor = { [K in keyof Held]: Held[K] } & {
  prep: Prep; rested: boolean; hurried: boolean; rushed: boolean; eta: number; owns: boolean; sharpened: boolean; took: unknown;
};

interface Job {
  h: Floor; area: number; pace: Deadline; entry: EntryFirst | null;
  limit: { mb: number; models: number };
  usual: number; topped: boolean; look: number; known: boolean; left: boolean;
  aside: boolean;
}

export class BigFloors implements Large {
  L: BigLimits;
  readonly stats = { begun: 0, ready: 0, deferred: 0, dropped: 0 };
  private W: Hosted;
  private O: Owner;
  private areas = new WeakMap<Building, number>();
  private learned = new Learned();
  private job: Job | null = null;
  private low: boolean;
  private ctx: Ctx;
  private steady = new Steady<Threshold>();

  constructor(ctx: Ctx, W: Hosted, O: Owner) {
    this.ctx = ctx; this.W = W; this.O = O;
    this.L = BIG[ctx.config.quality] ?? BIG.medium; this.low = ctx.config.quality === 'low';
  }

  private areaOf(b: Building) {
    let a = this.areas.get(b);
    if (a === undefined) this.areas.set(b, (a = b.polygon ? polyArea(b.polygon) : 0));
    return a;
  }
  private of(h: Held) { return this.job && (this.job.h as unknown) === h ? this.job : null; }
  get reach() { return this.L.far; }

  private reachOf(t: Threshold, far: number, speed: number) {
    const over = this.areaOf(t.b) - this.L.from;
    if (over <= 0) return far;
    const most = this.L.far * Math.min(1, 0.75 + over / 12000);
    return Math.max(far, Math.min(most, Math.max(this.L.far * 0.7, speed * this.L.warn)));
  }
  far(t: Threshold, far: number, m: Mover) {
    const reach = this.reachOf(t, far, Math.hypot(m.vx, m.vz));
    if (reach <= far || Math.hypot(t.at.x - m.x, t.at.z - m.z) <= far) return far;
    return this.steady.holds(t, straight(m, gateOf(t)), this.ctx.time) ? reach : far;
  }
  holds(t: Threshold, most: number, m: Mover) {
    const j = this.job;
    if (j?.h.id === t.b.id) {
      j.aside = aside(m, gateOf(t));
      if (j.aside) { const g = goalOf(this.ctx); if (g && leadsTo(g, t)) j.aside = false; }
    }
    return this.reachOf(t, most, Infinity);
  }
  keep(h: Held, keep: number) { return this.of(h) ? Math.max(keep, this.L.far + 8) : keep; }

  began(held: Held, t: Threshold) {
    this.job?.entry?.stop(); this.job = null;
    const area = this.areaOf(t.b), L = this.L;
    if (area <= L.from) return;
    const h = held as unknown as Floor;
    const pace = new Deadline(guessWork(area), { least: this.W.budget.limits.slice, share: L.share, most: L.most }, this.learned.scale);
    const j: Job = (this.job = { h, area, pace, entry: null, limit: { mb: L.mb, models: L.models }, usual: h.slicer.budget, topped: false, look: 0, known: false, left: false, aside: false });
    this.stats.begun++;

    const near = h.near.bind(h), tick = h.tick.bind(h), hurry = h.hurry.bind(h), dispose = h.dispose.bind(h);
    const covers = h.covers.bind(h), need = h.need.bind(h), take = h.take.bind(h), park = h.park.bind(h);
    if (h.quick) h.quick.paced = {
      get rests() { return j.aside && !h.hurried; },
      slice: (ms, waiting) => (waiting ? Math.max(ms, WAITS) : j.aside ? RESTS : Math.max(ms, this.pace(j))),
      left: () => (pace.left(this.stage(h), h.slicer.stats.ms) / 1000) / SHARE,
    };
    h.near = (eta) => { near(eta); if (!h.hurried) j.usual = h.slicer.budget; this.pace(j); };
    h.hurry = () => { hurry(); if (h.hurried && !h.over && h.state !== 'inside') h.slicer.budget = Math.max(h.slicer.budget, WAITS); };
    h.tick = (dt) => {
      this.tick(j, dt);
      if (j.pace.behind && !j.aside && !h.over && h.state !== 'ready' && h.state !== 'inside') h.rested = true;
      tick(dt);
    };
    h.dispose = (as) => { j.entry?.stop(); dispose(as); };
    h.covers = (x: Exit) => (j.entry?.build ? x === h.exit || j.entry.covers(...h.inside(x), OTHER) : covers(x));
    h.need = (x: Exit) => { if (!j.entry?.build) need(x); else if (!h.covers(x)) void j.entry.need(...h.inside(x), OTHER).catch(() => {}); };
    h.take = () => { j.left = false; const live = take(); if (h.exit) cullFrom(live.built, h.inside(h.exit), this.low); return live; };
    h.park = () => { park(); j.left = true; j.look = 0; };

    const P = h.prep, run = P.run.bind(P);
    P.run = (root, S: Slicer, most, stop) => {
      if (h.state !== 'preparing') return run(root, S, most, stop);
      const cap = h.hurried ? Infinity : Math.max(PREP_LEAST, (h.eta - 0.6) * 1000);
      return run(root, S, () => (P.vital ? most() : Math.min(most(), cap)), stop);
    };
    void h.done.then((ok) => {
      if (!ok) return;
      this.stats.ready++;
      if (!h.rushed && !h.took) this.learned.note(pace.total, h.slicer.stats.ms);
    });
  }

  private room() { return Math.min(this.L.hold, this.W.budget.shared.room('near') / MB); }

  size(held: Held) {
    const j = this.of(held);
    if (!j) return undefined;
    const h = j.h, plan = h.st.plan, L = this.L;
    j.area = plan.rooms.reduce((s, r) => s + (r.area || 0), 0) || j.area; j.known = true;
    j.pace.expect(floorWork(plan.rooms.length, j.area, plan.items.length));
    const shell = shellMb(j.area, this.low), models = new Set<string>();
    for (const it of plan.items) if (it.model) models.add(it.model);
    j.limit = { mb: Math.max(20, Math.min(L.mb, this.room() - shell)), models: h.eta < 2.5 && !h.hurried ? Math.round(L.models * 0.6) : L.models };
    return shell + Math.min(j.limit.mb, Math.min(models.size, j.limit.models) * MODEL_MB);
  }

  admitted(held: Held) {
    const j = this.of(held), h = j?.h, x = h?.exit;
    if (!j || !h || !x || this.W.maker) return;
    const plan = h.st.plan, d = x.door, at = h.inside(x), to = plan.frame.toWorld(d.at[0] + d.n[0] * 5, d.at[1] + d.n[1] * 5);
    const entry = (j.entry = new EntryFirst(this.O.lib, plan, at, [plan.frame.toWorld(...x.spot)], yawFromDir(to[0] - at[0], to[1] - at[1]), this.low, () => j.limit));
    h.maker = (o, s) => entry.make(o, s);
    queueMicrotask(() => {
      if (h.over || !h.owns) return;
      void entry.start((s) => h.slicer.all(s)).then((c) => { if (c) this.stats.deferred += c.later.length; });
    });
  }

  private stage(h: Floor) {
    return h.state === 'building' && (h.build as { marks?: { built: number } } | null)?.marks?.built ? 'built' : h.state;
  }

  private pace(j: Job) {
    const h = j.h;
    if (h.over || h.hurried || h.rushed || h.state === 'ready' || h.state === 'inside') return 0;
    return (h.slicer.budget = j.aside ? RESTS : j.pace.slice(this.stage(h), h.slicer.stats.ms, h.eta, j.usual));
  }

  private tick(j: Job, dt: number) {
    const h = j.h;
    if (h.over) return;
    j.pace.frame(h.slicer.stats.ms);
    if (!j.known && h.f) { j.known = true; j.pace.expect(floorWork(h.f.rooms?.length ?? 0, j.area)); }
    if (h.state !== 'ready') { if (!h.quick) this.pace(j); return; }
    if ((j.look -= dt) > 0) return;
    j.look = 0.5;
    const W = this.W, B = W.budget;
    W.settled(h as unknown as Held);
    const held = B.stats.mb, spare = Math.min(this.L.hold - held, B.shared.room('near') / MB);
    if (j.left && held > this.L.hold && W.idle > 3 && !W.now) { this.stats.dropped++; W.release(); return; }
    if (spare <= 8) { h.sharpened = true; return; }
    if (!j.topped && !j.left && j.entry?.chosen?.later.length && !B.shared.tight()) {
      j.topped = true;
      void j.entry.topUp(() => spare - 8, () => h.state !== 'ready').catch(() => {});
    }
  }
}
