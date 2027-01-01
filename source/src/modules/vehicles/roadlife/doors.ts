import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import { leadDoor } from '../bugenter/leaddoor.ts';
import type { DoorSide } from '../api.ts';
import type { DoorGrip, DoorUse } from '../dooranim/api.ts';
import { DoorBank } from '../dooranim/index.ts';
import { cabDoor } from '../../characters/animcarinb/cab.ts';
import type { Car } from '../vehicle.ts';
import { clamp, CLIMB_IN, CLIMB_OUT, doorSwing, ease, MAX_BOARDING } from './rules.ts';
import { frame } from './state.ts';
import { flungOpen } from '../entry-jackfeel/flung.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

interface Climb { v: Car; side: DoorSide; leaving: boolean; led: boolean; over: boolean; t: number; grip: DoorGrip | null;   bare: number }

type Climber = PlayerService & { boarding?: 'enter' | 'exit' | null;   climbAt?: number; climbLength?: number;   climbSide?: number };

export class Doors {
  private ctx: Ctx;
  private mine: Climb | null = null;
  private bank: DoorBank;

  constructor(ctx: Ctx) { this.ctx = ctx; this.bank = new DoorBank(ctx); }
  private get player() { return this.ctx.services.player as Climber; }

  static near(v: Car, p: V3): DoorSide {
    const lx = frame(v, p.x, p.z)[0];
    return (Math.abs(lx) < v.spec.w * 0.3 ? v.model.exit?.[0] || v.seat.x : lx) > 0.05 ? 'right' : 'left';
  }

  walkedTo(v: Car): DoorSide | undefined {
    if (this.player.boarding === undefined || (v.spec.l >= 7 && !cabDoor(v))) return undefined;
    let x = this.player.climbSide ?? this.ctx.services.characters?.clipInfo?.('car_enter')?.door?.x ?? 0;
    if (this.player.climbSide === undefined && v.cabin && Math.abs(v.seat.x) > 0.2 && x * v.seat.x < 0) x = -x;
    return Math.abs(x) > 0.4 ? (x > 0 ? 'right' : 'left') : undefined;
  }

  private beside(v: Car, side: DoorSide) { return { x: (side === 'left' ? -1 : 1) * Math.max(0.3, Math.abs(v.seat.x)), z: v.seat.z }; }

  swing(v: Car, side: DoorSide, dur: number, o: DoorUse = {}) { v.doors.use(this.beside(v, side), { seconds: dur, ...o }); }

  begin(v: Car, leaving: boolean, at: V3) {
    if (!leaving && !coverMayWalk(v)) return;
    this.end();
    const led = this.player.boarding === (leaving ? 'exit' : 'enter');
    const side = (led && !leaving && this.walkedTo(v)) || Doors.near(v, at);
    const c: Climb = (this.mine = { v, side, leaving, led, over: false, t: 0, grip: null, bare: 0 }), seat = this.beside(v, side);
    const sound = v.kind === 'bus';
    c.grip = led
      ? v.doors.use(seat, leadDoor(this.player, { entering: !leaving, seconds: this.player.climbLength ?? 0.65, clip: true, sound, progress: () => this.progress(c) }))
      : v.doors.use(seat, { entering: !leaving, seconds: (leaving ? CLIMB_OUT : CLIMB_IN) + 0.25, sound });
  }

  private progress(c: Climb) {
    const P = this.player;
    if (c.over || P.boarding !== (c.leaving ? 'exit' : 'enter')) return c.grip?.door.open ? 1 : NaN;
    const at = P.climbAt;
    if (at === undefined) {
      const o = P.character.object.position, [lx, lz] = frame(c.v, o.x, o.z), [sx, , sz] = c.v.model.surface;
      return Math.abs(lx - sx) < 1.3 && (lx - sx) * (c.side === 'left' ? -1 : 1) > -0.2 && Math.abs(lz - sz) < 0.9 ? 0.5 : -1;
    }
    return !c.leaving && at > -0.15 ? Math.max(at, 0.05) : at;
  }

  end(v?: Car, natural = false) {
    const c = this.mine;
    if (!c || (v && c.v !== v)) return;
    this.mine = null;
    c.over = true;
    if (!c.grip && !flungOpen(c.v)) c.v.doorOpen[c.side] = 0;
    if (!(c.led || natural) || !this.shown(c)) c.grip?.release();
  }

  boarding(v: Car) { const c = this.mine; return !!c && c.v === v && !c.leaving && !c.over; }

  update(dt: number, current: Car | null) {
    this.bank.update(dt);
    const c = this.mine;
    if (!c) return;
    c.t += dt;
    if (!c.v.alive || c.leaving === (c.v === current)) this.end();
    else if (!c.led && c.t >= (c.leaving ? CLIMB_OUT : CLIMB_IN)) this.end(c.v, true);
    else if (!c.grip) this.mime(c, dt);
    else if (c.led && (this.player.boarding !== (c.leaving ? 'exit' : 'enter') || c.t > MAX_BOARDING)) { c.over = true; if (!this.shown(c)) this.end(); }
  }
  private mime(c: Climb, dt: number) {
    const P = this.player, v = c.v, o = c.led ? P.character.object.position : null;
    if (!o && flungOpen(v)) return;
    if (!o) { v.doorOpen[c.side] = doorSwing(c.t, c.leaving ? CLIMB_OUT : CLIMB_IN); return; }
    if (P.boarding !== (c.leaving ? 'exit' : 'enter') || c.t > MAX_BOARDING) c.over = true;
    const [lx, lz] = frame(v, o.x, o.z), [sx, , sz] = v.model.surface;
    const there = !c.over && Math.abs(lx - sx) < 1.3 && (lx - sx) * (c.side === 'left' ? -1 : 1) > -0.2 && Math.abs(lz - sz) < 0.9;
    c.bare = clamp(c.bare + (there ? 5 : -5) * dt, 0, 1);
    if (c.over && !c.bare) this.end(); else v.doorOpen[c.side] = ease(c.bare);
  }
  private shown(c: Climb) { return (c.grip?.door.open ?? 0) > 0; }
}
