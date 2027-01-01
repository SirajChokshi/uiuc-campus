import type { DxPart } from '../core/dx-sim1.ts';
import { uncapped, wayIn } from '../core/hillclimb/walkin-way.ts';
import { INDOOR_JOG, JOG } from '../modules/player/feel/drive.ts';
import { paces, Stride } from '../modules/player/hillclimb/walkin-cam-stride.ts';
import { Walk } from '../modules/player/hillclimb/walkin-cam-walk.ts';
import { IndoorWalk } from '../modules/player/tightrooms/walk.ts';
import type { Any } from './api.ts';
import { clamp, jogs, led, through } from './dxcamb-pace.ts';

export class Doors {
  private ctx: Any; private P: Any; private part: DxPart;
  private X: Any = null; private W: Any = null;
  private stride = new Stride();
  private both = { out: 0, in: 0 };
  private shown = 0; private after = 0; private paced = false; private ledAt = 0;
  private door: { x: number; z: number; y: number; nx: number; nz: number } | null = null;
  private leading = false;
  private wasIn = false; private was = 0; private lag = 0;
  private ms = 0; private n = 0;

  constructor(ctx: Any, part: DxPart) {
    this.ctx = ctx; this.P = ctx.services.player; this.part = part;
    const self = this, P = this.P;
    const K = Walk.prototype as Any, pace = K.pace;
    K.pace = function (this: Any, want: number, dt: number) {
      if (!part.on) return pace.call(this, want, dt);
      if (this.eased > 0) { this.eased = 0; this.after = 0; this.stride.reset(); }
      self.paced = true;
      return self.step(want, dt, !!this.pass?.snug);
    };
    const R = IndoorWalk.prototype as Any, room = R.pace;
    R.pace = function (this: Any, want: number, top: number, sprint: boolean) {
      if (!part.on || !this.slow || !self.jogs()) return room.call(this, want, top, sprint);
      this.slow = false;
      const v = room.call(this, want, top, sprint);
      this.slow = true;
      return v;
    };
    const G = P.gait, step = G.step.bind(G), L = P.legs, ground = L.ground.bind(L);
    G.step = (v: Any, wx: number, wz: number, want: number, yaw: number, tight: boolean, dt: number) => {
      if (part.on) {
        uncapped.way = this.way();
        if (!this.paced && (this.W?.now || this.shown > 0)) want = this.step(want, dt, !this.W?.now || this.W.now.way.side > 0 || P.cam.spacious < 0.6);
        else if (!this.paced && this.X?.now) want = this.step(want, dt, true);
      } else if (this.shown > 0 || uncapped.way) { uncapped.way = null; this.reset(); }
      this.paced = false;
      return step(v, wx, wz, want, yaw, tight, dt);
    };
    const climb = P.tryTraverse.bind(P);
    P.tryTraverse = (sp: number, dt: number) => {
      const w = part.on && P.body.grounded && !(P.jumpBuffer > dt) ? this.way() : null;
      return w && (w.held || w.armed) ? climb(0, dt) : climb(sp, dt);
    };
    L.ground = (want: number, dt: number, quick: boolean) => ground(part.on && this.shown > 0 && want > 0 ? this.shown : want, dt, quick);
  }

  private reset() { this.shown = this.after = 0; this.stride.reset(); }

  private jogs() {
    const kind = this.ctx.services.interiors?.inside?.room?.kind ?? '';
    if (/vestibul/i.test(kind) && !this.ctx.services.homes?.current) return true;
    const d = this.door, f = this.P.body.feet;
    if (!d || Math.abs(f.y - d.y) > 1.5 || Math.hypot(f.x - d.x, f.z - d.z) > 8) return false;
    return jogs((f.x - d.x) * d.nx + (f.z - d.z) * d.nz, kind);
  }

  private way(): Any { const w = wayIn(this.ctx.physics); return w && (w === this.W?.now?.way || w === (this.X?.fit ?? this.X?.tail)?.way) ? w : null; }

  private step(want: number, dt: number, snug: boolean) {
    const t0 = performance.now(), P = this.P, asked = P.wishSpeed, w = this.way();
    if (want <= 0 || asked <= 0 || P.swing >= 0) { this.reset(); return want; }
    const inp = this.ctx.input, sprint = (inp.held('sprint') || P.sprintLatch) && !inp.held('walk');
    const key = `${sprint}${inp.held('walk')}${inp.usingPad ? Math.round(Math.min(1, Math.hypot(inp.axis('left', 'right'), inp.axis('back', 'forward'))) * 4) : 0}`;
    const f = P.body.feet, speed = Math.hypot(P.body.vel.x, P.body.vel.z);
    let a = 0, inside = false, bound = false;
    if (w) {
      inside = (w.side ?? 1) < 0;
      const l = w.guide?.leg(inside);
      a = l ? ((f.x - l.x) * l.nx + (f.z - l.z) * l.nz) * (inside ? -1 : 1) : (f.x - w.m.x) * w.nx + (f.z - w.m.z) * w.nz;
      bound = !!w.held || !!w.armed;
    }
    const leading = !!(this.X?.lead || this.X?.tailLead || this.W?.lead);
    if (inside !== this.wasIn) { this.wasIn = inside; this.lag = asked === this.was ? 0.1 : 0; }
    else this.lag = asked === this.was ? this.lag - dt : 0;
    this.was = asked;
    const read = this.lag > 0 && w && !leading ? !inside : inside;
    if (!w || (!bound && (a > 3.5 || a < -3.5 || !this.shown)) || (inside && !w.held && !this.jogs())) {
      if (!this.shown) return want;
      this.after -= dt;
      const v = this.stride.step(want, key, speed, dt);
      if (Math.abs(v - want) < 0.05 || this.after <= 0) { this.reset(); return want; }
      return (this.shown = v);
    }
    const out = paces(asked, read && P.cam.spacious < 0.6, true, sprint, this.both).out;
    const inn = paces(out, false, snug && (!inside || a > -1.5 || P.cam.spacious < 0.6), sprint, this.both).in;
    const R = P.rooms, meant = inside && R?.busy && R.meant > 0 ? R.meant : asked;
    const own = clamp(want / meant, 0.3, 1);
    const least = inside && read && (a <= -1.5 || P.cam.spacious < 0.6) ? want : 0, goal = Math.max(least, (bound || inside ? through(out, inn, a) : out) * own);
    this.after = 1.5;
    this.shown = this.stride.step(goal, leading ? 'led' : key, speed, dt);
    if (this.shown < goal && !inside) this.shown = this.stride.now = Math.min(goal, this.shown + 6 * dt);
    if (this.shown < least) this.shown = this.stride.now = least;
    this.ms += performance.now() - t0; this.n++;
    return this.shown;
  }

  tick() {
    if (!this.X && this.ctx.services.interiors?.walkIn) this.joinAuthored(this.ctx.services.interiors.walkIn);
    const W = (globalThis as Any).__inwalk;
    if (W && W !== this.W) this.joinGenerated(W);
    const w = this.way();
    uncapped.way = this.part.on ? w : null;
    if (w) {
      const l = w.guide?.in;
      const d = (this.door ??= { x: 0, z: 0, y: 0, nx: 0, nz: 0 });
      if (l) { d.x = l.x; d.z = l.z; d.y = l.endY; d.nx = -l.nx; d.nz = -l.nz; }
      else { d.x = w.m.x; d.z = w.m.z; d.y = w.b.y; d.nx = w.nx; d.nz = w.nz; }
    } else if (this.door && (!this.ctx.services.interiors?.inside || Math.hypot(this.P.position.x - this.door.x, this.P.position.z - this.door.z) > 8)) this.door = null;
    this.part.stats.ms = this.n ? Math.round((this.ms / this.n) * 1000) / 1000 : 0;
  }

  private lead(asked: number, inside: boolean) {
    if (this.ctx.input.held('walk')) return;
    const P = this.P, jog = inside && P.cam.spacious < 0.6 ? INDOOR_JOG : JOG;
    this.ledAt = Math.max(this.ledAt, Math.min(asked, jog));
    P.wishSpeed = led(asked, this.ledAt, jog);
  }

  private joinAuthored(X: Any) {
    this.X = X;
    const own = X.own.bind(X);
    X.own = (dt: number) => {
      const was = !!X.lead;
      if (was && X.leadFor === 0) this.ledAt = 0;
      own(dt);
      if (this.part.on && (X.lead || (X.tailLead && X.tail)) && this.P.wishSpeed > 0) this.lead(X.wish.speed, !!X.now?.inside);
    };
  }

  private joinGenerated(W: Any) {
    this.W = W;
    const steer = W.steer.bind(W);
    W.steer = (dt: number) => {
      const asked = this.P.wishSpeed;
      if (W.lead && !this.leading) this.ledAt = 0;
      steer(dt);
      this.leading = !!W.lead;
      if (this.part.on && W.lead && this.P.wishSpeed > 0) this.lead(asked, W.now?.way.side < 0);
    };
  }
}
