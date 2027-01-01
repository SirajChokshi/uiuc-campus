
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { onWay, type Way } from '../../../core/hillclimb/walkin-way.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import { INDOOR_JOG, JOG, type Drive } from '../feel/drive.ts';
import type { Legs } from '../feel/legs.ts';
import { indoorPace } from '../tightrooms/walk.ts';
import { lerp, ramp, type Frame } from './walkin-cam-gate.ts';
import { paces, shelter, Stride } from './walkin-cam-stride.ts';

export interface Walker {
  position: V3; velocity: V3;
  body: Body; gait: Drive; legs: Legs;
  wishX: number; wishZ: number; wishSpeed: number; sprintLatch: boolean;
  swing: number; sinceSwing: number; sinceHurt: number;
  rooms?: { meant: number; busy: boolean };
  cam: { spacious: number };
  tryTraverse(sp: number, dt: number): boolean;
}

export interface Passage {
  f: Frame; way: Way; inside: boolean;
  slow: boolean; snug: boolean;
}

export interface Leader { lead: number; steer(dt: number): void; fit?: { way: Way; turn?: number } | null }

export class Walk {
  pass: Passage | null = null;
  dir = 0;
  private ctx: Ctx;
  private P: Walker;
  private core: Leader;
  private stride = new Stride();
  private both = { out: 0, in: 0 };
  private hush = false;
  private sprint = false;
  private eased = 0;
  private after = 0;

  private hooks = new Hooks();

  constructor(ctx: Ctx, P: Walker, core: Leader) { this.ctx = ctx; this.P = P; this.core = core; }

  private hook() {
    const { P, core, hooks: H } = this;
    if (H.on) return;
    const own = core.steer.bind(core);
    H.put(core, 'steer', (dt) => {
      const x = P.wishX, z = P.wishZ, v = P.wishSpeed;
      own(dt);
      if (this.pass) this.watch(x, z, v);
    });
    const G = P.gait, step = G.step.bind(G);
    H.put(G, 'step', (v, wx, wz, want, yaw, tight, dt) => step(v, wx, wz, this.pass || this.after > 0 ? this.pace(want, dt) : want, yaw, tight, dt));
    const L = P.legs, ground = L.ground.bind(L);
    H.put(L, 'ground', (want, dt, quick) => ground(want > 0 && this.eased > 0 ? this.eased : want, dt, quick));
    const B = P.body, move = B.step.bind(B);
    H.put(B, 'step', (dt) => {
      if (this.hush) { B.assist = true; this.hush = false; }
      move(dt);
    });
    const climb = P.tryTraverse.bind(P);
    H.put(P, 'tryTraverse', (sp, dt) => {
      if (climb(sp, dt)) return true;
      if (this.pass && B.assist && this.near()) { B.assist = false; this.hush = true; }
      return false;
    });
  }

  get leading() { return !!this.pass && !!this.core.lead; }

  begin(p: Passage) { this.hook(); this.pass = p; this.dir = this.after = 0; }

  end() {
    this.pass = null; this.dir = 0;
    if (this.eased > 0) this.after = 2; else this.stride.reset();
  }

  rest() {
    this.pass = null; this.dir = this.after = this.eased = 0; this.stride.reset();
    if (this.hush) { this.P.body.assist = true; this.hush = false; }
    this.hooks.off();
  }

  private near() {
    const { way } = this.pass!, F = this.P.body.feet;
    if (way.held || this.leading) return true;
    const q = onWay(way, F.x, F.z);
    return (this.dir !== 0 || !!way.armed) && q.t < way.out + 2.5 && q.t > -way.in - 1.5;
  }

  private hurried() {
    const S = this.ctx.services, P = this.P;
    return Math.min(P.sinceSwing, P.sinceHurt) < 4 || (S.police?.level ?? 0) > 0 || S.activities?.objective?.timeLeft !== undefined;
  }

  private watch(x: number, z: number, v: number) {
    const p = this.pass!, P = this.P, { f, way } = p, inp = this.ctx.input;
    const mine = v > 0, va = f.da(x, z), toward = p.inside ? 1 : -1;
    this.sprint = mine && (inp.held('sprint') || P.sprintLatch) && !inp.held('walk');
    if (this.core.lead) this.dir = this.core.lead;
    else if (!mine || P.swing >= 0) this.dir = 0;
    else if (way.held) this.dir = Math.abs(va) > 0.2 ? Math.sign(va) : this.dir;
    else if (way.armed && va * toward > 0.2) this.dir = toward;
    else {
      const a = f.along(P.position.x, P.position.z);
      if (!(this.dir === -toward && va * this.dir > 0.2 && a * this.dir < (this.dir < 0 ? way.in : way.out) + 0.5)) this.dir = 0;
    }
  }

  private pace(want: number, dt: number) {
    const p = this.pass, P = this.P, asked = P.wishSpeed;
    if (want <= 0 || asked <= 0 || P.swing >= 0 || this.leading) {
      this.stride.reset(); this.eased = this.after = 0;
      return want;
    }
    const speed = Math.hypot(P.body.vel.x, P.body.vel.z), inp = this.ctx.input;
    const key = `${this.sprint}${inp.held('walk')}${inp.usingPad ? Math.round(Math.min(1, Math.hypot(inp.axis('left', 'right'), inp.axis('back', 'forward'))) * 4) : 0}`;
    const F = P.body.feet, a = p ? p.f.along(F.x, F.z) : 0, s = p ? p.f.aside(F.x, F.z) : 0;
    const zone = !!p && (this.dir !== 0 || !!p.way.held || (a > -3.5 && a < 4 && Math.abs(s) < p.way.half + 1.5 && this.eased > 0));
    if (!p || !zone) {
      if (this.eased <= 0) return want;
      const v = this.stride.step(want, key, speed, dt);
      if (!p) this.after -= dt;
      if (Math.abs(v - want) < 0.05 || (!p && this.after <= 0)) { this.eased = this.after = 0; this.stride.reset(); return want; }
      return (this.eased = v);
    }
    const inside = p.inside, snug = inside ? P.cam.spacious < 0.6 : p.snug;
    const { out, in: inn } = paces(asked, inside, snug, this.sprint, this.both);
    const top = snug ? INDOOR_JOG : JOG;
    const room = p.slow && !this.hurried() ? indoorPace(inn, top, inn > top + 0.1) : inn;
    const R = P.rooms, meant = inside && R?.busy && R.meant > 0 ? R.meant : asked, own = Math.min(1, want / meant);
    const indoors = inside ? lerp(meant, room, 1 - ramp(1.8, 3.2, -a)) : room;
    let goal = lerp(out, indoors, shelter(a, Math.max(speed, 2))) * own;
    if (p.way.pace) goal = Math.min(goal, p.way.pace + Math.max(0, (a > 0 ? a - p.way.out : -a - p.way.in) - 0.6) * 1.5);
    return (this.eased = this.stride.step(goal, key, speed, dt));
  }
}
