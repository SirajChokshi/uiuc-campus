import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist, type Path } from '../../graph.ts';
import { doubledBack, sideAfter } from '../../nfollow/about.ts';
import { inLane, offLane } from '../../nfollow/kerb.ts';
import { Patience } from '../../nfollow/patience.ts';
import type { Sites } from '../../sites.ts';
import { clamp } from './rules.ts';

export const slotOf = (i: number, speed: number): [number, number] => {
  const row = Math.floor(i / 2);
  return [2.6 + clamp(speed, 0, 8) * 0.25 + row * 2.2, i % 2 ? -(1.9 - row * 0.3) : 1.9 - row * 0.3];
};

export class Escort {
  readonly aim: XZ = [0, 0];
  readonly glide: XZ = [0, 0];
  pace = 0;
  goal?: () => XZ;
  private ctx: Ctx;
  private sites: Sites;
  private route: (a: XZ, b: XZ) => Path;
  readonly rank: number;
  private flip: number;
  private alone: boolean;
  private hx = 0; private hz = -1;
  private t = 0;
  private way: Path | null = null;
  private replan = 0;
  private toward: XZ | null = null;
  private still = 0;
  private pick = 0;
  private rel: [number, number] | null = null;
  private patience = new Patience();

  constructor(ctx: Ctx, sites: Sites, route: (a: XZ, b: XZ) => Path, i: number, from: XZ, me: XZ, goal?: () => XZ, alone = true) {
    this.ctx = ctx; this.sites = sites; this.route = route; this.rank = i; this.alone = alone; this.goal = goal;
    [this.hx, this.hz] = yawForward(ctx.services.player.cameraYaw);
    const right = (from[0] - me[0]) * -this.hz + (from[1] - me[1]) * this.hx;
    this.flip = alone && (right < 0) === (i % 2 === 0) && Math.abs(right) > 0.5 ? -1 : 1;
    this.aim[0] = from[0]; this.aim[1] = from[1];
    if (dist(from, me) > 6 || !this.framed(from)) this.place(me, from);
    this.glide[0] = this.aim[0]; this.glide[1] = this.aim[1];
  }

  private framed(p: XZ) {
    const c = this.ctx.camera.position, [fx, fz] = yawForward(this.ctx.services.player.cameraYaw), x = p[0] - c.x, z = p[1] - c.z, d = Math.hypot(x, z) || 1;
    const k = (x * fx + z * fz) / d;
    return k > 0.75 && Math.abs(z * fx - x * fz) > 1.1;
  }

  update(dt: number, me: XZ, self: XZ): XZ {
    const v = this.ctx.services.player.velocity, sp = Math.hypot(v.x, v.z);
    this.pace += (sp - this.pace) * Math.min(1, dt * 4);
    this.t -= dt; this.replan -= dt;
    if (sp > 1) {
      this.still = 0;
      const k = Math.min(1, dt * 3);
      if (doubledBack(this.hx, this.hz, v.x / sp, v.z / sp)) {
        this.hx = v.x / sp; this.hz = v.z / sp; this.pick = 0;
        if (this.alone) this.flip = sideAfter(this.flip, slotOf(this.rank, this.pace)[1], this.hx, this.hz, me, self);
      } else {
        this.hx += (v.x / sp - this.hx) * k; this.hz += (v.z / sp - this.hz) * k;
        const l = Math.hypot(this.hx, this.hz) || 1; this.hx /= l; this.hz /= l;
      }
      if (this.pick <= 0 || !this.rel) { this.pick = 0.5; this.place(me, self); }
      else { this.pick -= dt; this.aim[0] = me[0] + this.hx * this.rel[0] - this.hz * this.rel[1]; this.aim[1] = me[1] + this.hz * this.rel[0] + this.hx * this.rel[1]; }
    } else {
      this.still += dt;
      if (this.t <= 0 && this.still > 0.8) {
        this.t = 0.6;
        [this.hx, this.hz] = yawForward(this.ctx.services.player.cameraYaw);
        const back = this.patience.due(this.ctx.services.player.cameraYaw, this.framed(this.aim), 0.6);
        if (dist(this.aim, me) > 6.5 || back || inLane(this.ctx.geo, me, this.aim, 0, 0, false)) this.place(me, self);
      }
    }
    const d = dist(this.glide, this.aim), k = d > 30 ? 1 : Math.min(1, (Math.min(11.5, Math.max(this.pace, 3) + 4) * dt) / (d || 1));
    this.glide[0] += (this.aim[0] - this.glide[0]) * k; this.glide[1] += (this.aim[1] - this.glide[1]) * k;
    return this.aim;
  }

  private free(me: XZ, q: XZ) {
    const s = this.sites;
    return !s.blocked(q, 0.5) && s.clearLine(me, q) && !s.fenced(me, q) && !this.ctx.services.vehicles?.near(q[0], q[1], 2.4).length;
  }

  private place(me: XZ, self: XZ) {
    const [ahead, side] = slotOf(this.rank, this.pace), g = this.goal?.();
    let hx = this.hx, hz = this.hz, lead = ahead;
    if (g && this.pace > 1) {
      const d = dist(me, g);
      if (d < 7) lead = Math.min(lead, Math.max(0.5, d - 1));
      else {
        if (this.replan <= 0 && (!this.way || !this.toward || dist(this.toward, g) > 6 || this.way.project(me).d > 5)) { this.replan = 1.5; this.toward = [g[0], g[1]]; this.way = this.route(me, g); }
        if (this.way && dist(this.toward!, g) <= 6) {
          const n = this.way.sample(this.way.project(me).s + 7).at, l = dist(n, me);
          if (l > 2) { const ux = (n[0] - me[0]) / l, uz = (n[1] - me[1]) / l; if (ux * hx + uz * hz > 0.3) { hx = (hx + ux) / 2; hz = (hz + uz) / 2; const m = Math.hypot(hx, hz) || 1; hx /= m; hz /= m; } }
        }
      }
    }
    if (this.pace < 1) lead = Math.min(lead, 2.4 + Math.floor(this.rank / 2) * 1.6);
    const o = side * this.flip;
    const at = (f: number, w: number): XZ => [me[0] + hx * f - hz * w, me[1] + hz * f + hx * w];
    if (this.alone && !this.sites.onRoadway(me) && this.sites.onRoadway(at(lead, o)) && !this.sites.onRoadway(at(lead, -o)) && this.free(me, at(lead, -o))) this.flip = -this.flip;
    const side0 = side * this.flip;
    const lane = (q: XZ) => inLane(this.ctx.geo, me, q, hx, hz, this.pace > 1);
    const usual = [[lead, side0], [lead, side0 * 0.7], [lead * 0.6, side0 * 0.9], [lead * 0.6, -side0], [lead, -side0], [lead + 1.5, side0 * 0.5]];
    const kerbed = lane(at(lead, side0));
    for (const [f, w] of kerbed ? [...(this.alone ? [[lead, -side0], [lead * 0.6, -side0]] : []), ...offLane(lead, side0), ...usual] : usual) {
      const q = at(f, w);
      if (dist(me, q) > 2 && this.free(me, q) && !(kerbed && lane(q))) {
        const x = q[0] - me[0], z = q[1] - me[1];
        this.rel = [x * this.hx + z * this.hz, z * this.hx - x * this.hz];
        this.aim[0] = q[0]; this.aim[1] = q[1];
        return;
      }
    }
    const d = dist(me, self);
    this.rel = null;
    if (d > 3) { this.aim[0] = me[0] + ((self[0] - me[0]) / d) * 2; this.aim[1] = me[1] + ((self[1] - me[1]) / d) * 2; }
    else { this.aim[0] = self[0]; this.aim[1] = self[1]; }
  }
}
