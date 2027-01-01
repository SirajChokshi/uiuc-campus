import { theftAllowed } from '../peaceful-entry/keys.ts';
import type { V3 } from '../../../core/physics.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../api.ts';
import { arrivedAt } from '../entry-cover/reach.ts';
import { stranded, willWait } from '../entry-cover/wait.ts';
import { grabbable } from '../roadlife/rules.ts';
import { spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'vehicle:approach': { vehicle: Vehicle; seconds: number; held: boolean };
  }
}

const NEAR = 0.45;
const REACH = 0.05;
const DASH = 9.5;
const PATIENCE = 3;

interface Way { readonly side?: number; readonly phase: string; readonly progress: number; readonly pace: number; readonly at: { x: number; y: number; z: number; yaw: number }; update(dt: number): boolean }
interface Planner { seq: Way | null; board(v: Vehicle, from: V3, yaw: number): boolean; boardEither?(v: Vehicle, from: V3, yaw: number): boolean; end(): void }
type Thief = PlayerService & { sidestep?(p: V3): void; wayTo?(): Planner | null };

interface Trip { v: Car; way: Way; t: number; carried: boolean; dash: boolean }

export class Approach {
  private ctx: Ctx;
  private kept: (v: Car) => boolean;
  private enter: (v: Car) => void;
  private trip: Trip | null = null;
  private arrived = false;

  constructor(ctx: Ctx, kept: (v: Car) => boolean, enter: (v: Car) => void) { this.ctx = ctx; this.kept = kept; this.enter = enter; }

  private get P() { return this.ctx.services.player as Thief; }
  private get gas() { return Math.abs(this.ctx.input.axis('back', 'forward')) > 0.1; }

  get car() { return this.trip?.v.alive ? this.trip.v : null; }
  get side() { return (this.trip?.way as { side?: number } | undefined)?.side ?? 0; }

  board(v: Car) {
    if (!theftAllowed()) return false;
    if (this.trip) { this.stop(); return true; }
    const P = this.P, S = this.ctx.services;
    if (this.arrived || v.owner !== 'traffic' || v.driver !== 'ai' || v.unoccupied || v.spec.two || v.kind === 'police' || !grabbable(v.speed, true)) return false;
    if (!P?.wayTo || !P.sidestep || !P.perform || !P.asKeyed || S.activities?.active || this.kept(v)) return false;
    const doors = P.wayTo();
    const shown = P.character.object.visible;
    if (!doors || !(doors.boardEither ? doors.boardEither(v, P.position, P.yaw) : doors.board(v, P.position, P.yaw))) return false;
    const way = doors.seq!;
    doors.end();
    P.character.object.visible = shown;
    if (way.phase !== 'walk' || -way.progress < NEAR) return false;
    const e = { vehicle: v as Vehicle, seconds: -way.progress + 0.5, held: false };
    this.ctx.events.emit('vehicle:approach', e);
    if (!e.held && !stranded(this.ctx, v)) return false;
    void P.perform('idle', PATIENCE + 1, { hold: true });
    if (P.performing !== 'idle') { this.free(v); return false; }
    this.trip = { v, way, t: 0, carried: this.gas, dash: false };
    return true;
  }

  private free(v: Car) { this.ctx.events.emit('vehicle:approach', { vehicle: v, seconds: 0, held: false }); }

  private stop() {
    const t = this.trip;
    if (!t) return;
    this.trip = null;
    this.free(t.v);
    if (this.P.performing === 'idle') void this.P.perform!('idle', 0);
  }

  update(dt: number) {
    if (coverTheftOff()) { if (this.trip) this.stop(); return; }
    const t = this.trip;
    if (!t) return;
    const { v, way } = t, P = this.P, gas = this.gas;
    t.t += dt;
    if (!v.alive || v.driver !== 'ai' || v.disabled || inTransit(this.ctx) || P.mode !== 'foot' || P.dead || P.performing !== 'idle' || !grabbable(v.speed, true) || this.kept(v) || t.t > PATIENCE) { this.stop(); return; }
    if (!gas) t.carried = false; else if (!t.carried) t.dash = true;
    const k = t.dash && way.pace > 0 ? Math.max(1.5, DASH / way.pace) : 1, step = dt * k;
    if (way.phase !== 'walk' || -way.progress <= REACH + step) {
      this.stop();
      this.arrived = true; arrivedAt(this.ctx, v, way.side);
      try { P.asKeyed!(() => this.enter(v)); } finally { this.arrived = false; }
      return;
    }
    way.update(step);
    P.sidestep!(spot(v, way.at.x, way.at.y, way.at.z));
    (P as { yaw: number }).yaw = v.yaw + way.at.yaw;
    const pace = way.pace * (t.dash ? 1.5 : 1);
    P.character.play(pace > 5.8 ? 'sprint' : pace > 2.4 ? 'run' : 'walk', pace);
  }
}

export function waitForThief(ctx: Ctx, now: () => number, of: (v: Vehicle) => Parameters<typeof willWait>[1] | undefined) {
  const mine = new WeakMap<object, { was: number; set: number }>();
  ctx.events.on('vehicle:approach', (e) => {
    if (coverTheftOff()) return;
    const a = of(e.vehicle);
    if (!a || !willWait(e.vehicle, a)) return;
    const m = mine.get(a);
    if (e.seconds > 0) {
      const was = a.halt, set = Math.max(was, now() + e.seconds);
      a.halt = set; mine.set(a, { was, set }); e.held = true;
    } else if (m) {
      if (a.halt === m.set) a.halt = m.was;
      mine.delete(a);
    }
  });
}
