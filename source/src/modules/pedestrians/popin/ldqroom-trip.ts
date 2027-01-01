
import { groundStandsAt, onSetOut, tripOut, type TripOut } from '../../../core/ldqroom-trip.ts';
import { refreshQueries } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import type { Sim } from '../sim.ts';
import type { Fill } from './fill.ts';

const SLICE = 6, GAP = 6;
const SAME = 60;
const LONGEST = 20000, PATIENCE = 60000;
const STEP = 1 / 30;

type Phase = 'idle' | 'leaving' | 'moving' | 'filling';

export class TripFill {
  readonly stats = { trips: 0, slices: 0, ms: 0, worst: 0, dropped: 0, dropMs: 0, atLift: 0 };
  private phase: Phase = 'idle';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private until = 0;
  private landed = false;
  private out: TripOut | null = null;
  private solids = -1;
  private emptied = false;
  private last = 0;
  private ctx: Ctx;
  private sim: Sim;
  private fill: Fill;
  private view: { update(sim: Sim, dt: number): void; refresh?(): void; readonly owing?: boolean };
  private sync: (ctx: Ctx) => void;

  constructor(ctx: Ctx, sim: Sim, fill: Fill, view: TripFill['view'], sync: (ctx: Ctx) => void) {
    this.ctx = ctx; this.sim = sim; this.fill = fill; this.view = view; this.sync = sync;
    onSetOut((t) => this.setOut(t));
    ctx.events?.on('player:teleport', () => { if (this.phase !== 'idle') this.landed = true; });
  }

  get active() { return this.phase !== 'idle'; }
  get holds() { return this.phase === 'moving' || this.phase === 'filling'; }
  get hidden() { return this.holds && covered(); }
  get hour() { return this.holds ? this.out?.hour : undefined; }

  private setOut(t: TripOut) {
    if (this.fill.trip !== this || !this.sim.beyond(t.x, t.z)) return;
    this.out = t;
    this.phase = 'leaving';
    this.landed = this.emptied = false;
    this.stats.trips++;
    this.stats.dropped = 0;
    const t0 = performance.now();
    this.sim.leave();
    this.stats.dropMs = performance.now() - t0;
    this.begin();
  }

  private begin() {
    clearTimeout(this.timer);
    this.until = performance.now() + PATIENCE;
    this.next();
  }
  private next() {
    this.timer = setTimeout(() => this.run(), GAP);
    (this.timer as { unref?(): void }).unref?.();
  }

  watch() {
    const { sim } = this;
    if (this.phase === 'idle') {
      if (!covered() || !sim.beyond(sim.focus.x, sim.focus.z)) return;
      this.out = null;
      this.stats.trips++;
      this.stats.dropped = 0;
      this.stats.dropMs = 0;
      this.landed = false;
      this.move();
      this.begin();
    } else if (this.phase === 'leaving') {
      if (sim.beyond(sim.focus.x, sim.focus.z)) this.move();
      else if (covered()) this.empty();
      else if (this.emptied) { this.end(); sim.stay(); }
    } else if (sim.beyond(sim.focus.x, sim.focus.z)) { this.landed = false; this.move(); }
    if (this.holds && !covered()) this.end();
  }

  frame() {
    if (!this.holds || performance.now() - this.last < GAP) return;
    try { this.slice(); } catch (err) { console.warn('pedestrians: filling at the destination', err); this.end(); }
  }

  private empty() {
    const n = this.sim.count;
    this.emptied = true;
    if (!n) return;
    const t0 = performance.now();
    this.sim.dropAll();
    this.stats.dropped = n;
    this.stats.dropMs += performance.now() - t0;
  }

  private move() {
    const { sim, ctx } = this, env = ctx.services.env, t0 = performance.now(), n = sim.count;
    sim.moveOn(this.out?.hour ?? env?.time ?? 12, env?.weather ?? 'clear', ctx.services.vehicles?.all ?? []);
    this.stats.dropped += n;
    this.stats.dropMs += performance.now() - t0;
    this.stats.slices = this.stats.ms = this.stats.worst = 0;
    this.phase = 'moving';
    this.until = performance.now() + PATIENCE;
    this.solids = -1;
  }

  private run() {
    this.timer = undefined;
    if (this.phase === 'idle') return;
    try {
      this.sync(this.ctx);
      this.watch();
      if (this.phase === 'leaving') {
        if (!tripOut()) { this.end(); this.sim.stay(); return; }
      } else if (this.holds) this.slice();
    } catch (err) { console.warn('pedestrians: filling at the destination', err); this.end(); return; }
    if (this.active) this.next();
  }

  private slice() {
    const { sim, ctx } = this, f = sim.focus;
    if (this.phase === 'filling' && !sim.populating && !this.view.owing) { this.until = performance.now() + LONGEST; return; }
    if (performance.now() > this.until) { this.end(); return; }
    if (this.phase === 'moving') {
      if (f.inside) { if (this.landed) this.end(); return; }
      if (ctx.chunks?.settling && !groundStandsAt(f.x, f.z, SAME)) return;
      this.phase = 'filling';
      this.until = performance.now() + LONGEST;
    }
    const t0 = performance.now(), solids = ctx.physics.world.colliders.len();
    if (solids !== this.solids) { this.solids = solids; refreshQueries(ctx.physics); }
    if (sim.populating) {
      sim.fillOn(SLICE, ctx.services.vehicles?.all);
      this.fill.stats.ms += performance.now() - t0;
    }
    this.view.refresh?.();
    this.view.update(sim, STEP);
    this.last = performance.now();
    const ms = this.last - t0;
    this.stats.slices++; this.stats.ms += ms;
    this.stats.worst = Math.max(this.stats.worst, ms);
  }

  private end() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.holds) this.stats.atLift = this.sim.count;
    this.phase = 'idle';
    this.out = null;
    this.fill.anywhere = false;
    if (this.fill.sliced) this.view.refresh?.();
  }
}
