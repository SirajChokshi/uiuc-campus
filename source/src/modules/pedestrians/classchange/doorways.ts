import { shielded } from '../actors/cover.ts';
import { fitsDoor } from '../people-pdata9/members.ts';
import type { Agent } from '../agent.ts';
import { Passages } from '../bugpeds/through.ts';
import type { Sim } from '../sim.ts';
import type { Door } from '../spots.ts';

export type Sight = (x: number, y: number, z: number, margin?: number) => boolean;

export const RANGE = 50;
const LEAD = 3;

export class Doorways {
  sight: Sight | null = null;
  private sim: Sim;
  readonly ground: (x: number, z: number) => number;
  readonly through: Passages;

  constructor(sim: Sim, ground: (x: number, z: number) => number) { this.sim = sim; this.ground = ground; this.through = new Passages(sim, this); }

  watched(x: number, y: number, z: number, margin = 0) {
    const f = this.sim.focus, dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
    if (d > RANGE + margin) return false;
    if (this.sight) return this.sight(x, y, z, margin);
    return (d < 6 || (dx * f.fx + dz * f.fz + margin) / d > 0.4) && !shielded(this.sim, f.x, f.z, x, z);
  }
  private near(x: number, z: number, r = RANGE) { const f = this.sim.focus; return (x - f.x) ** 2 + (z - f.z) ** 2 <= r * r; }

  opens(d: Door, margin = 0.5) {
    if (!this.near(d.x, d.z, RANGE + margin) || !this.watched(d.x, this.ground(d.x, d.z), d.z, margin)) return true;
    return this.through.seen(d) && this.through.opens(d);
  }

  takes(a: Agent, d: Door) {
    if (!fitsDoor(a, d)) return false;
    if (!this.near(d.x, d.z, RANGE + LEAD)) return true;
    const p = a.position, dx = d.x - p.x, dz = d.z - p.z, l = Math.hypot(dx, dz) || 1, v = Math.hypot(a.velocity.x, a.velocity.z);
    if (!this.wet && v > 0.5 && l > 1.5 && (dx * a.velocity.x + dz * a.velocity.z) / (l * v) < -0.3) return false;
    if (!this.watched(d.x, this.ground(d.x, d.z), d.z, LEAD)) return true;
    return this.through.takes(a, d);
  }

  goIn(a: Agent, goal?: Agent['goal']) {
    const p = a.position;
    if (a.mind?.rider || !this.watched(p.x, p.y, p.z)) { this.sim.remove(a); return; }
    if (goal && this.through.goIn(a, goal)) return;
    a.goal = null; a.edge = null; a.timer = 30;
    this.sim.crowd.host.rejoin(a);
  }

  private get wet() { const w = this.sim.crowd.host.weather; return w === 'rain' || w === 'storm' || this.sim.demand.customs.shelter; }
}
