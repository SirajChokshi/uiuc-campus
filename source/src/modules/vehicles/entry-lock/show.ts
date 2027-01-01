import { wrapAngle } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { comfort } from '../../player/nsave/calm.ts';
import { heroOf, isVocal, voiceFor } from '../occupant.ts';
import { keepWay } from '../carin/state.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import { Rock } from '../entry-jackfeel/rock.ts';
import { spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { BEATS, type Beats } from './beats.ts';
import { leafOn, planStand, type Placed, type Stand, type Thief } from './plan.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const SWING = 0.36;
const RATTLE = 0.07, STRAIN = 0.13;
const TAKEN = 0.35;
const PRESSED = 1.35;
const KEYS = [0, 0.5, 0.9, 1] as const;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const swung = (t: number) => 0.25 * ease(0, 0.1, t) + 0.75 * ease(0.1, SWING, t);

export const pull = (t: number, s: number, rise = 0.07, fall = 0.13) => ease(s - rise, s + 0.02, t) * (1 - ease(s + 0.03, s + 0.03 + fall, t));

export interface Forced extends Stand {
  ctx: Ctx; v: Car; beats: Beats;
  t: number;
  left: number; how: 'on' | 'in' | 'off';
  sill: number;
  door: number;
}

let live: Forced | null = null;
export const forcing = () => (coverTheftOff() ? null : live);
export const forget = (f: Forced) => { if (live === f) live = null; };

export class Forcing {
  readonly f: Forced;
  private rock = new Rock();
  private grip: DoorGrip | null = null;
  private rate: number;
  private from: V3;
  private to: V3 | null;
  private rng: () => number;

  static plan(ctx: Ctx, j: Placed) { if (coverTheftOff()) return null; const s = planStand(ctx, j); return s && new Forcing(ctx, s, j.v); }

  private constructor(ctx: Ctx, s: Stand, v: Car) {
    this.f = { ...s, ctx, v, beats: BEATS[s.wear], t: 0, left: 0, how: 'on', door: 0, sill: 0.2 };
    const pane = s.wear === 'bare' ? v.glassPane?.(s.side < 0 ? 'left' : 'right') : null;
    if (pane) this.f.sill = clamp(Math.min(...pane.corners.map((c) => c[1])) - s.leaf.handle.y, 0.08, 0.35);
    this.rate = (ctx.services.police?.level ?? 0) > 0 ? PRESSED : 1;
    this.from = { x: 0, y: 0, z: 0 }; this.to = null;
    this.rng = ctx.rng('entry-lock');
  }
  private get P() { return this.f.ctx.services.player as Thief; }
  get given() { return this.f.t >= this.f.beats.gives; }

  begin() {
    if (coverTheftOff()) return;
    const { f } = this, p = this.P.position;
    this.from = { x: p.x, y: p.y, z: p.z };
    f.leaf = leafOn(f.v, f.side) ?? f.leaf;
    const w = (this.to = spot(f.v, f.end.x, 0, f.end.z));
    w.y = this.P.body?.floorAt(w.x, p.y + 0.6, w.z, 1.3)?.y ?? p.y;
    this.pin();
    this.rock.begin(f.v);
    live = f;
  }

  step(dt: number, noticed: () => void) {
    if (coverTheftOff()) { this.drop(); return false; }
    const { f } = this, b = f.beats, was = f.t, t = (f.t += Math.max(dt, 1e-4) * this.rate);
    const at = (s: number) => t >= s && was < s;
    b.tugs.forEach((s, i) => { if (at(s)) this.tug(i); });
    if (at(b.set)) this.sound('body_rustle', 1.3);
    if (at(b.heave)) { this.heave(); noticed(); }
    if (b.gives > b.heave && f.wear === 'whole' && at(b.gives - 0.1)) this.sound('melee_heave', 0.8, 0.9);
    if (at(b.gives)) this.give();

    let door = 0;
    if (t >= b.gives) door = swung(t - b.gives);
    else {
      for (const s of b.tugs) door = Math.max(door, RATTLE * pull(t, s));
      if (f.wear === 'whole') door = Math.max(door, STRAIN * pull(t, b.heave, 0.08, 0.16));
    }
    this.hold(door);
    if (f.wear === 'whole') this.rock.update(dt, f.side, 0.6, pull(t, b.heave, 0.1, 0.2));

    if (t >= b.gives) {
      const k = ease(b.gives, b.end, t), P = this.P;
      if (this.to) P.sidestep?.({ x: this.from.x + (this.to.x - this.from.x) * k, y: this.from.y + (this.to.y - this.from.y) * k, z: this.from.z + (this.to.z - this.from.z) * k });
      (P as { yaw: number }).yaw = wrapAngle(f.v.yaw + f.yaw * (1 - 0.7 * k));
    }
    return t >= b.end;
  }

  private hold(door: number) {
    const { f } = this;
    f.door = door;
    if (this.grip || door <= 0) return;
    const { v, ctx } = f;
    this.grip = v.doors.use({ x: f.side * Math.max(0.3, Math.abs(v.seat.x)), z: v.seat.z }, {
      entering: true, seconds: 1, clip: false, sound: false, keys: KEYS,
      progress: () => {
        if (f.how === 'off') return NaN;
        if (f.how === 'on') return f.door > 0 ? f.door * 0.5 : -0.01;
        const P = this.P, since = ctx.time - f.left;
        if (P.vehicle !== v || P.boarding !== 'enter' || (P.climbSide ?? f.side) !== f.side || (P.climbAt ?? 1) > TAKEN || since > 1.5) return NaN;
        return 0.5 * swung(f.t - f.beats.gives + since);
      },
    });
  }

  handOver() {
    const { f } = this;
    f.how = 'in'; f.left = f.ctx.time;
    this.pin();
    this.rock.end();
  }
  private pin() {
    const { v, side, across } = this.f;
    keepWay(v, { side, across });
  }
  drop() {
    const { f } = this;
    if (f.how !== 'on') return;
    f.how = 'off'; f.left = f.ctx.time;
    this.grip?.release(); this.rock.end();
  }

  private sound(name: string, volume: number, pitch = 1) {
    const S = this.f.ctx.services, o = { volume, pitch: pitch * (0.96 + this.rng() * 0.08), ...(isVocal(name) ? voiceFor(heroOf(S.characters, this.f.ctx.config?.seed ?? 0, S.player?.character)) : {}) };
    S.audio?.play(name, o);
  }
  private buzz(k: number, ms: number) { this.f.ctx.input?.rumble?.(k, ms); }
  private shove(side: number, k: number, sink = 0) {
    const v = this.f.v;
    this.rock.shove(side, k, sink);
    if (!v.roll && v.rollV) v.roll = Math.sign(v.rollV) * 0.002;
  }
  private nudge(k: number) {
    const P = this.P;
    if (!comfort.shake || !P.cameraAccent || P.cameraShotActive) return;
    P.cameraAccent({ side: Math.cos(this.f.v.yaw - P.cameraYaw) * this.f.side * 0.05 * k, nod: -0.008 * k, fov: -0.8 * k, seconds: 0.28 });
  }

  private tug(i: number) {
    this.sound('door_locked', i ? 0.8 : 1, i ? 1.08 : 1);
    this.shove(this.f.side, 0.3);
    this.buzz(0.2, 80);
  }
  private heave() {
    const { wear, side } = this.f;
    if (wear === 'bare') { this.sound('cloth', 1.4); this.shove(side, 0.25, 0.4); return; }
    if (wear !== 'whole') return;
    this.sound('grunt_effort', 0.9);
    this.sound('nudge_body', 0.8, 1.1);
    this.sound('handbrake', 0.7, 1.2);
    this.shove(side, 0.75, 0.5);
    this.buzz(0.3, 100); this.nudge(0.7);
  }
  private give() {
    const { wear, side } = this.f;
    if (wear === 'bare') {
      this.sound('unlock', 1.4, 0.9); this.sound('car_door_open', 0.6);
      this.shove(side, 0.3); this.buzz(0.2, 80);
      return;
    }
    this.sound('gear_shift', 1, 0.85); this.sound('unlock', 1.2, 0.75);
    this.sound('crash_light', 0.45, 1.25);
    this.sound('grunt_effort', 1.1, 0.97);
    this.shove(side, 1, 0.8);
    this.buzz(0.45, 140); this.nudge(1.2);
  }
}
