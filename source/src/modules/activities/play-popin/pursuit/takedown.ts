import { patrolAllows } from '../../peaceful-missions/jobs/patrol.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Takedown, Vehicle } from '../../../vehicles/api.ts';
import { clamp } from '../../packs/jobs/rules.ts';
import type { StopHow } from './api.ts';
import type { Driver, Grip } from './contract.ts';

export interface GripOpts {
  name?: string;
  attackers: () => readonly Vehicle[];
  toughness: number;
    worn: number;
    ease?: number;
    rammer?: () => Vehicle | null;
}

const TOUGH = 1;

export const RAM = { hit: 0.025, push: 0.025, lean: 0.012 };

export function ramming(v: Vehicle, a: Vehicle): 'push' | 'lean' | null {
  const dx = a.position.x - v.position.x, dz = a.position.z - v.position.z;
  if (dx * dx + dz * dz > 100 || Math.max(v.speed, a.speed) < 4) return null;
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw), f = -dx * s - dz * c, r = Math.abs(dx * c - dz * s);
  const L = (v.size.z + a.size.z) / 2, W = (v.size.x + a.size.x) / 2;
  if (f > L * 0.5 || Math.cos(a.yaw - v.yaw) < 0.6) return null;
  if (f > -L - 0.8 && r < W + 0.5) return 'push';
  return f < 0 && f > -L - 3.5 && r < W && a.speed > v.speed - 1 ? 'lean' : null;
}

class Real implements Grip {
  private scale = TOUGH;
  private o: GripOpts; private v: Vehicle; private owed = 0; private rest = 0;
  private td: Takedown; private extra: Vehicle[] = []; private all: Vehicle[] = []; private why: StopHow | null = null; private lastPit = false; private off: () => void;
  constructor(ctx: Ctx, d: Driver, o: GripOpts) {
    this.o = o; this.v = d.v;
    this.td = ctx.services.takedown!.engage(d.v, {
      attackers: () => { this.all.length = 0; this.all.push(...o.attackers(), ...this.extra); return this.all; },
      toughness: o.toughness * TOUGH, pitEase: o.ease ?? 1, tag: 'pursuit', name: o.name,
      onSeize: () => { d.hold(true); ctx.services.traffic?.release(d.v); },
      onResume: () => d.hold(false),
    });
    this.off = ctx.events.on('takedown:hit', (e) => {
      if (e.takedown !== this.td) return;
      this.lastPit = e.kind === 'pit';
      if (e.kind === 'rear' && this.rest <= 0 && e.by && e.by === o.rammer?.()) { this.owed += RAM.hit; this.rest = 1.5; }
    });
    for (let w = clamp(o.worn, 0, 0.9); w > 1e-6; w -= 0.025) this.hurt(Math.min(w, 0.025) * o.toughness);
  }
  get integrity() { return this.td.integrity; }
  get disabled() { return this.td.down || this.why !== null; }
  get how(): StopHow | null {
    if (this.why) return this.why;
    const c = this.td.cause;
    if (!c) return null;
    return c === 'surrender' ? 'caught' : c === 'wreck' && this.lastPit ? 'pit' : c;
  }
  get holding() { return this.td.hold; }
  get holdKind() { return this.td.holdKind; }
  get busy() { return this.td.seized; }
  get pace() { return this.td.pace; }
  get pitReady() { return this.td.pitReady?.by ?? null; }
  hurt(a: number) { if (this.why) return; this.lastPit = false; this.td.hurt(a * this.scale); }
  stop(how: StopHow) {
    if (this.disabled) return;
    this.why = how;
    if (how === 'pit' || how === 'pin' || how === 'box' || how === 'wreck') this.td.finish(how);
    else if (this.td.seized) this.td.finish('surrender');
    else this.release();
  }
  attackers(list: Vehicle[]) { this.extra = list; }
  tick(dt: number) {
    const a = this.o.rammer?.();
    this.rest -= dt;
    if (!a || this.disabled || this.td.seized) return;
    const how = ramming(this.v, a);
    if (how) this.owed += RAM[how] * dt;
    for (; this.owed >= 0.02; this.owed -= 0.02) { this.lastPit = false; this.td.hurt(0.02 * TOUGH * Math.sqrt(Math.max(1, this.o.toughness)), a); }
  }
  release() { this.off(); this.td.release(); }
}

class Absent implements Grip {
  integrity: number; how: StopHow | null = null; holding = 0; holdKind = null; busy = false; pace = 1; pitReady = null;
  constructor(o: GripOpts) { this.integrity = 1 - o.worn; }
  get disabled() { return this.how !== null; }
  hurt(a: number) { if (this.how) return; this.integrity = clamp(this.integrity - a); if (this.integrity <= 0) this.how = 'wreck'; }
  stop(how: StopHow) { this.how ??= how; }
  attackers() {}
  tick() {}
  release() {}
}

export const gripFor = (ctx: Ctx, d: Driver, o: GripOpts): Grip => (ctx.services.takedown && patrolAllows('takedown') ? new Real(ctx, d, o) : new Absent(o));
