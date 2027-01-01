import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { WeightedDrive } from '../../characters/climb/motion/drive.ts';
import type { Jumps, Wish } from '../jumpb/control.ts';
import type { Climber } from '../moves/climber.ts';
import type { Traversal } from '../moves/parkour.ts';
import { EyeAim } from './move-aim.ts';
import { EyeAir, EyeDrive, offView, outdoorPace, runsAhead } from './move-gait.ts';

interface Host {
  cam: { yaw: number; firstPerson: boolean; director: { active: boolean }; comeAround?: { frame(view: number, r: number, f: number, dt: number): number; reset(): void }; outdoorView?: { step?: { update(...a: never[]): void } } };
  body: { vel: V3; grounded: boolean };
  gait: WeightedDrive; jumps: Jumps; climber: Climber;
  melee?: { hostile?: readonly unknown[]; target?: unknown };
  agility?: { face(): number | null };
  active: boolean; indoors: boolean; sprinting: boolean; yaw: number; turnVel: number;
  rest: number; swing: number; mount: unknown; doors: { seq: unknown };
  wading: { deep: boolean; swimming: boolean };
  turn(to: number, time: number, max: number, dt: number): void;
}
interface Flight { wait: number; homing: boolean; lifting: boolean; stretched: boolean; state: { id: number; v0: number; windup: number; steer: number; fell: boolean } }

const GATHER = 3 / 60;
const CLIMB_CONE = 1.1;
const STRAIGHT = 0.3;

type Any = (...a: any[]) => any;

function around<T extends object>(o: T | undefined, k: string, wrap: (inner: Any) => Any) {
  const m = o as Record<string, Any> | undefined;
  if (m && typeof m[k] === 'function') m[k] = wrap(m[k].bind(o));
}

export class OutdoorEyes {
  on = false;
  private ctx: Ctx;
  private h: Host;
  private drive = new EyeDrive();
  private air = new EyeAir();
  private aim = new EyeAim();
  private drove = false;
  private inner = false;
  private breath = 0;
  private rested = 0;
  private sparing = false;

  constructor(ctx: Ctx, h: Host) {
    this.ctx = ctx; this.h = h;
    const G = h.gait, J = h.jumps, C = h.climber, F = J as unknown as Flight;

    around(G, 'step', (step) => (v: V3, wx: number, wz: number, want: number, yaw: number, tight: boolean, dt: number) => {
      this.drove = this.on && !G.afloat && !h.mount && !h.doors?.seq;
      if (!this.drove) return step(v, wx, wz, want, yaw, tight, dt);
      this.drive.step(v, wx, wz, want, dt);
      G.speed = Math.hypot(v.x, v.z);
      if (G.speed > 0.2) G.course = yawFromDir(v.x, v.z);
      G.aim = null; G.rate = 0; G.planting = false; G.style = 'run';
      return false;
    });
    around(G, 'reach', (reach) => (sp: number) => (this.on && this.drove ? (sp > G.speed * 0.8 ? Math.max(sp, this.drive.reach) : sp) : reach(sp)));

    around(J, 'press', (press) => (...a: unknown[]) => {
      const now = press(...a);
      if (this.on && !now && F.wait > GATHER) F.wait = F.state.windup = GATHER;
      return now;
    });
    around(J, 'fly', (fly) => (b: { vel: V3 }, w: Wish, dt: number) => {
      const v = b.vel, x = v.x, z = v.z;
      fly(b, w, dt);
      if (!this.on || !J.flying || w.speed <= 0 || F.homing || F.stretched || F.lifting) return;
      v.x = x; v.z = z;
      this.air.step(v, w.x, w.z, w.speed, F.state.id, F.state.v0, dt);
    });

    around(C, 'start', (start) => (b: unknown, dx: number, dz: number, speed: number, air: boolean, onlyVault = false): Traversal | null => {
      if (!this.aims()) return start(b, dx, dz, speed, air, onlyVault);
      return this.seek(dx, dz, !onlyVault && !air, (x, z) => start(b, x, z, speed, air, onlyVault));
    });
    around(C, 'scan', (scan) => (b: unknown, dx: number, dz: number, speed: number, air: boolean, dt: number) => {
      if (!this.aims()) return scan(b, dx, dz, speed, air, dt);
      if (Math.abs(offView(dx, dz, h.cam.yaw)) > CLIMB_CONE) return null;
      const [x, z] = this.toward(dx, dz);
      return this.within(() => scan(b, x, z, speed, air, dt));
    });
    around(C, 'scanFrom', (scan) => (b: unknown, high: V3, dx: number, dz: number, speed: number) => (this.aims() ? this.seek(dx, dz, false, (x, z) => scan(b, high, x, z, speed)) : scan(b, high, dx, dz, speed)));
    around(C, 'follow', (follow) => (b: unknown, from: number | null, dx: number, dz: number, ...rest: unknown[]) => (this.aims() ? this.seek(dx, dz, false, (x, z) => follow(b, from, x, z, ...rest)) : follow(b, from, dx, dz, ...rest)));
    around(C, 'awaits', (awaits) => (b: unknown, dx: number, dz: number, far: number) => (this.aims() ? !!this.seek(dx, dz, false, (x, z) => awaits(b, x, z, far) || null) : awaits(b, dx, dz, far)));
    around(C, 'peek', (peek) => (b: unknown, dx: number, dz: number, speed: number) => (this.aims() ? this.seek(dx, dz, false, (x, z) => peek(b, x, z, speed)) : peek(b, dx, dz, speed)));

    around(h, 'turn', (turn) => (to: number, time: number, max: number, dt: number) => {
      if (!C.move || !this.viewing()) return turn(to, time, max, dt);
      const d = wrapAngle(h.cam.yaw - h.yaw), most = 30 * dt;
      h.yaw = wrapAngle(Math.abs(d) <= most ? h.cam.yaw : h.yaw + Math.sign(d) * most); h.turnVel = 0;
    });
    around(h.agility, 'face', (face) => () => (this.on ? null : face()));
    const R = h.cam.comeAround;
    around(R, 'frame', (frame) => (view: number, r: number, f: number, dt: number) => { if (!this.viewing()) return frame(view, r, f, dt); R!.reset(); return view; });
    around(h.cam.outdoorView?.step, 'update', (update) => (dt: number, at: V3, yaw: number, turned: number, room: number, may: boolean, ...rest: unknown[]) => update(dt, at, yaw, turned, room, may && !this.viewing(), ...rest));

    around(ctx.interactions?.facing ?? undefined, 'choose', (choose) => (items, best, me, judge) => {
      if (this.viewing() && !ctx.services.player?.cameraFocused) { this.aim.choose(items, best, me, h.cam.yaw, judge); return; }
      this.aim.drop();
      choose(items, best, me, judge);
    });
  }

  static of(ctx: Ctx, p: object | undefined) {
    const h = p as Host | undefined;
    return h?.cam && h.gait && h.jumps && h.climber && h.body ? new OutdoorEyes(ctx, h) : null;
  }

  private viewing() { const h = this.h; return h.cam.firstPerson && !h.indoors && !h.cam.director.active; }
  private aims() { return this.on && !this.inner && !this.h.wading?.deep; }
  private within<T>(f: () => T) { this.inner = true; try { return f(); } finally { this.inner = false; } }

  private toward(dx: number, dz: number): [number, number] {
    const view = this.h.cam.yaw;
    return Math.abs(offView(dx, dz, view)) < STRAIGHT ? yawForward(view) : [dx, dz];
  }

  private seek<T>(dx: number, dz: number, asked: boolean, find: (x: number, z: number) => T | null): T | null {
    const view = this.h.cam.yaw, off = Math.abs(offView(dx, dz, view));
    if (off > CLIMB_CONE) return null;
    const [fx, fz] = yawForward(view);
    return this.within(() => {
      if (off < STRAIGHT) return find(fx, fz) ?? (off > 0.05 ? find(dx, dz) : null);
      return find(dx, dz) ?? (asked ? find(fx, fz) : null);
    });
  }

  private exempt() { const h = this.h; return !!h.melee?.hostile?.length || !!h.melee?.target || !!h.wading?.swimming; }

  private breathe(spared: boolean, dt: number) {
    const h = this.h, st = this.ctx.state;
    this.sparing = spared && (h.sprinting || this.sparing);
    if (this.sparing && st) {
      h.sprinting = false;
      const spent = this.breath - st.stamina;
      if (spent > 0 && spent < 1.5) st.stamina = this.breath;
      this.rested += dt;
      if (this.rested > 1) st.stamina = Math.min(100, st.stamina + 12 * dt);
    } else this.rested = Math.max(h.rest ?? 0, spared ? this.rested : 0);
    this.breath = st?.stamina ?? 0;
  }

  pace(free: boolean, view: number, w: Wish, pace: number) {
    const h = this.h;
    this.on = free && !h.indoors;
    this.drove = false;
    const off = this.on && w.speed > 0 && !this.exempt() ? offView(w.x, w.z, view) : null;
    this.breathe(off !== null && !runsAhead(off), 1 / 60);
    if (!this.on) return null;
    if (off === null) return pace;
    const S = this.ctx.services;
    const pressed = (S.police?.level ?? 0) > 0 || S.activities?.objective?.timeLeft !== undefined;
    const asked = Math.max(pace, w.speed), cap = outdoorPace(asked, off, pressed);
    if (cap >= asked) return pace;
    w.speed = Math.min(w.speed, cap);
    return Math.min(pace, cap);
  }
}
