import { guardPrompt } from './peaceful-missions/entries.ts';
import type { XZ } from '../../core/data.ts';
import { claimGame } from './keys-games/leave.ts';
import type { Interaction } from '../../core/interactions.ts';
import type { Ctx, GameEvents } from '../../core/types.ts';
import type { Marker } from '../hud/api.ts';
import { errand } from '../hud/nhome/errands.ts';
import { errandPrompt } from '../hud/move-action/fight.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../vehicles/api.ts';
import { ICONS, type Icon } from './icons.ts';
import { signOf } from './nhome/signs.ts';
import type { Medal, Reputation } from './api.ts';
import { Legs } from './missions/career.ts';
import { isSpared } from './nrace/spared.ts';
import { leaveBehind, placeAmong } from './play-world/leftovers.ts';
import { packKinds, type GaugePanel, type PackHost, type Session } from './packs.ts';
import { COLORS, type Activity, type Kind, type Plan } from './plan.ts';
import type { Sites } from './sites.ts';
import type { Economy } from './store.ts';

export const colorOf = (k: Kind) => packKinds.get(k)?.color ?? COLORS[k] ?? '#8fd14f';
export const iconOf = (k: Kind): Icon => signOf(k) ?? packKinds.get(k)?.icon ?? ((ICONS as readonly string[]).includes(k) ? k : 'intro');

export interface Director {
  ctx: Ctx; sites: Sites; eco: Economy;
  here(): XZ; car(): Vehicle | null; indoors(): boolean; active(): Activity | null; list(): readonly Activity[];
  ground(p: XZ, dy?: number): { x: number; y: number; z: number };
  completions(id: string): number;
  say(line: [string, string]): void; hush(): void;
  start(id: string, travel: boolean): void;
  fail(why: string): void; win(): void; jump(i: number): void;
  hold(v: Vehicle): void; keep(v: Vehicle): void;
  reputation(): Reputation; medal(id: string): Medal | undefined; addReputation(points: number, reason: string): void;
}

export class Host implements PackHost {
  d: Director;
  constructor(d: Director) { this.d = d; }
  get ctx() { return this.d.ctx; }
  get sites() { return this.d.sites; }
  get eco() { return this.d.eco; }
  get hud() { return this.d.eco.hud; }
  get here() { return this.d.here(); }
  get car() { return this.d.car(); }
  get indoors() { return this.d.indoors(); }
  get hour() { return this.ctx.services.env?.time ?? 12; }
  get active() { return this.d.active(); }
  get activities() { return this.d.list(); }
  ground(p: XZ, dy = 0) { return this.d.ground(p, dy); }
  completions(id: string) { return this.d.completions(id); }
  say(who: string, text: string) { this.d.say([who, text]); }
  hush() { this.d.hush(); }
  start(id: string, travel = false) { this.d.start(id, travel); }
  get reputation() { return this.d.reputation(); }
  medal(id: string) { return this.d.medal(id); }
  addReputation(points: number, reason: string) { this.d.addReputation(points, reason); }
}

interface RunState { a: Activity; plan: Plan; i: number; time?: number; given: number; elapsed: number; bonus: number; s: number; countdown: number }

const safely = (what: string, fn: () => void) => { try { fn(); } catch (e) { console.error(`[activities] ${what}`, e); } };

export class RunSession extends Host implements Session {
  run: RunState;
  ride: Vehicle | null;
  color: string;
  icon: Icon;
  stepTime = 0;
  note = '';
  data: Record<string, any> = {};
  live = true;
  score: number | undefined;
  award: Medal | null | undefined;
  rep: number | undefined;
  gauges: GaugePanel | null = null;
  retried = false;
  private moves = 0;
  get moving() { return this.moves > 0; }
  reclocked = false;
  legs = new Legs();
private offs = new Set<() => void>();
  private stepOffs = new Set<() => void>();
  private jumpTo = -1;
  broken = false;

  constructor(d: Director, run: RunState, ride: Vehicle | null) {
    super(d); this.run = run; this.ride = ride;
    this.color = run.a.color ?? colorOf(run.a.kind); this.icon = iconOf(run.a.kind);
  }
  get activity() { return this.run.a; }
  get plan() { return this.run.plan; }
  get step() { return this.run.plan.steps[Math.min(this.run.i, this.run.plan.steps.length - 1)]; }
  get elapsed() { return this.run.elapsed; }
  get along() { return this.run.s; }
  get time() { return this.run.time; }
  set time(t: number | undefined) { this.reclocked = true; this.legs.change(this.run.time, t, this.run.given); this.run.given = Math.max(0, this.run.given + (t ?? 0) - (this.run.time ?? 0)); this.run.time = t; }
  get bonus() { return this.run.bonus; }
  set bonus(v: number) { this.run.bonus = v; }
  override say(who: string, text: string) { if (this.live) this.d.say([who, text]); }

  fail(why: string) { if (this.live) this.d.fail(why); }
  win() { if (this.live) this.d.win(); }
  goto(i: number) { if (this.live && this.plan.steps[i]) this.jumpTo = i; }

  private track(set: Set<() => void>, fn: () => void) {
    if (!this.live) { safely(this.activity.id, fn); return () => {}; }
    const off = () => { if (set.delete(off)) safely(this.activity.id, fn); };
    set.add(off);
    return off;
  }
  cleanup(fn: () => void) { this.track(this.offs, fn); }
  cleanupStep(fn: () => void) { this.track(this.stepOffs, fn); }
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void) {
    if (this.live) this.cleanup(this.ctx.events.on(name, (e) => { this.call(() => fn(e)); }));
  }
  prompt(i: Interaction) { i = guardPrompt(this.activity.id, i); return this.live ? this.track(this.offs, this.ctx.interactions.add(errandPrompt({ priority: 6, reach: (i.radius ?? 2.5) <= 8 ? { loose: i.radius ?? 2.5 } : false, mission: this.activity, ...i, run: () => { this.call(i.run); } }))) : () => {}; }
  marker(m: Marker) { return this.live ? this.track(this.offs, errand((q) => this.hud.addMarker(q), { color: this.color, ...m })) : () => {}; }
  spawn(kind: VehicleKind, at: XZ, yaw: number, opts: SpawnOpts = {}) {
    const vs = this.ctx.services.vehicles;
    if (!this.live || !vs) return null;
    try {
      const got = placeAmong(this.ctx, kind, at, yaw, opts, !!opts.kinematic || opts.driver === 'ai'), to = got?.at ?? at;
      const v = got?.v ?? vs.spawn(kind, to[0], to[1], got?.yaw ?? yaw, { owner: 'activities', ...opts, ...(got?.y !== undefined && { y: got.y }) });
      if (v) this.cleanup(() => {
        if (!vs.all.includes(v)) return;
        if (v === this.ctx.services.player.vehicle) { this.d.keep(v); return; }
        if (isSpared(v)) return;
        if (leaveBehind(this.ctx, v, opts)) { if (vs.all.includes(v)) this.d.keep(v); return; }
        this.ctx.services.traffic?.release(v);
        vs.remove(v);
      });
      return v ?? null;
    } catch (e) { console.warn('[activities] spawn', e); return null; }
  }
  hold(v: Vehicle) { this.d.hold(v); }
  async teleport(at: XZ, yaw?: number, y?: number) {
    this.moves++;
    try { await this.ctx.services.player.teleport(at[0], at[1], yaw, y); } finally { this.moves--; }
  }

  call<T>(fn: () => T): T | undefined {
    if (!this.live) return undefined;
    try { return fn(); } catch (e) {
      console.error(`[activities] ${this.activity.id}`, e);
      if (!this.broken) { this.broken = true; this.fail('Something went wrong'); }
      return undefined;
    }
  }

  private inStep = false;
  enterStep() {
    this.inStep = true;
    if (this.run.time !== undefined && this.run.plan.steps[this.run.i]?.time) this.legs.restart(this.run.time);
    this.stepTime = 0;
    this.call(() => this.plan.script?.enter?.(this));
    this.call(() => this.step.script?.enter?.(this));
  }
  leaveStep() {
    if (!this.inStep) return;
    this.inStep = false;
    const sc = this.step.script;
    safely(this.activity.id, () => sc?.exit?.(this));
    for (const off of [...this.stepOffs].reverse()) off();
  }
  tick(dt: number) {
    const i = this.run.i;
    if (this.run.countdown <= 0) this.stepTime += dt;
    this.call(() => this.plan.script?.tick?.(this, dt));
    claimGame(this);
    return this.settle(i);
  }
  settle(i: number) {
    if (this.live && this.jumpTo >= 0) { const j = this.jumpTo; this.jumpTo = -1; this.d.jump(j); return false; }
    return this.live && this.run.i === i;
  }
  close(success: boolean) {
    if (!this.live) return;
    this.leaveStep();
    safely(this.activity.id, () => this.plan.script?.end?.(this, success));
    this.live = false;
    for (const off of [...this.offs].reverse()) off();
  }
}
