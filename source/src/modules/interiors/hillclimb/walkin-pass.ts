
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../activities/api.ts';
import { inPoly } from '../geom.ts';

export const RUNS = 5.5;
const EASES = 0.75, FORGETS = 1;
const INTO = 0.45, HIT = 2.5, SPREAD = 0.15;
const MARKED = 12;
const SOON = 0.15;

interface Door { b: Building; e: Entrance; at: V3 }
interface Runner { position: V3; velocity?: V3; wishX?: number; wishZ?: number; wishSpeed?: number; vehicle?: unknown }

export class PassBy {
  every = 0.5;
  private ctx: Ctx;
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  private top = 0; private t = -Infinity;
  private running = false;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  read() {
    const P = this.ctx.services.player as unknown as Runner, t = this.ctx.time ?? 0;
    const steered = typeof P.wishSpeed === 'number' && Number.isFinite(P.wishX! + P.wishZ!);
    const mx = steered ? P.wishX! : P.velocity?.x ?? 0, mz = steered ? P.wishZ! : P.velocity?.z ?? 0, n = Math.hypot(mx, mz);
    const speed = n > 1e-3 && !P.vehicle ? (steered ? P.wishSpeed! : n) : 0;
    this.x = P.position.x; this.z = P.position.z;
    if (speed > 0) { this.vx = mx / n; this.vz = mz / n; }
    this.top = Math.max(speed, this.top - Math.min(2, Math.max(0, t - this.t)) * FORGETS);
    this.t = t;
    this.running = speed >= RUNS && speed >= this.top * EASES;
    this.every = this.running ? SOON : 0.5;
  }

  toward(d: Door) {
    if (!Number.isFinite(d.e.yaw)) return false;
    const [fx, fz] = yawForward(d.e.yaw), dx = d.at.x - this.x, dz = d.at.z - this.z, into = -(this.vx * fx + this.vz * fz);
    if (into < INTO) return false;
    const front = Math.max(0, -(dx * fx + dz * fz)), run = front / into;
    return Math.abs((dx - this.vx * run) * fz - (dz - this.vz * run) * fx) < HIT + front * SPREAD;
  }

  passes(d: Door) { return this.running && !this.toward(d) && !this.marked(d); }

  private marked(d: Door) {
    const o = this.ctx.services.activities?.objective;
    const at = (q: XZ | null | undefined) => !!q && (Math.hypot(q[0] - d.at.x, q[1] - d.at.z) < MARKED || (!!d.b.polygon?.[0]?.length && inPoly(d.b.polygon, q[0], q[1])));
    if (o && !o.course?.length && (o.buildingId ? o.buildingId === d.b.id : at(o.target))) return true;
    return at(this.ctx.state?.waypoint);
  }
}

export const passBy = (ctx: Ctx): PassBy | null => (ctx.config?.capture ? null : new PassBy(ctx));
