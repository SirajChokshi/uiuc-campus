import { search, type Field } from '../actors/grid.ts';
import type { Agent } from '../agent.ts';
import { lengthOf } from '../footing/around.ts';
import { sweep } from '../footing/sweep.ts';
import type { Obstacles } from '../obstacles.ts';
import type { Slot, Spot } from '../spots.ts';

type Goal = NonNullable<Agent['goal']>;
interface Exit { x: number; z: number; pts: number[] }

const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];
const ROOM = 0.27;

export class SeatWays {
  private obs: Obstacles;
  private road: (x: number, z: number) => boolean;
  private now: () => number;
  private asked = -9;
  private known = new WeakMap<Slot, { exit: Exit | null; at: number }>();

  constructor(obs: Obstacles, road: (x: number, z: number) => boolean, now: () => number) { this.obs = obs; this.road = road; this.now = now; }

  private clear(ax: number, az: number, bx: number, bz: number, r: number) {
    const o = this.obs;
    if (sweep(o, ax, az, bx, bz, r)) return false;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
    for (let i = 1; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; if (o.inWater(x, z) || o.buildingAt(x, z) || this.road(x, z)) return false; }
    return true;
  }

  private steps(q: Slot, x: number, z: number) {
    const o = this.obs, n = Math.ceil(Math.hypot(x - q.x, z - q.z) / 0.1);
    let out = !o.hits(q.x, q.z, 0.05);
    for (let i = 1; i <= n; i++) {
      const hit = o.hits(q.x + ((x - q.x) * i) / n, q.z + ((z - q.z) * i) / n, 0.05);
      if (hit && out) return false;
      if (!hit) out = true;
    }
    return true;
  }

  private find(s: Spot, q: Slot): Exit | null {
    const o = this.obs, d = Math.hypot(s.ax - q.x, s.az - q.z);
    if (d > 30) return null;
    const near = (x: number, z: number) => (x - s.ax) ** 2 + (z - s.az) ** 2 < 0.5;
    const field = (r: number): Field => ({
      cost: (x, z) => (near(x, z) ? 1 : o.hits(x, z, r) || o.inWater(x, z) || o.buildingAt(x, z) || this.road(x, z) ? 0 : 1),
      clear: (ax, az, bx, bz) => this.clear(ax, az, bx, bz, r * 0.9),
    });
    const firm = field(ROOM), snug = field(0.2);
    let tries = 0;
    for (const back of [false, true]) for (const turn of TURNS) {
      if ((Math.abs(turn) > 1.2) !== back) continue;
      const yaw = q.yaw + turn, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      for (let k = 0.5; k <= 1.5; k += 0.2) {
        const x = q.x + fx * k, z = q.z + fz * k;
        if (!o.free(x, z, ROOM + 0.02)) continue;
        if (!o.clearLine(q.x, q.z, x, z, 0.2, s.prop) || !this.steps(q, x, z)) break;
        if (this.clear(x, z, s.ax, s.az, 0.22)) return { x, z, pts: [] };
        if (++tries > 2) return null;
        for (const f of [firm, snug]) {
          const pts = search(f, x, z, s.ax, s.az, { cell: d < 12 ? 0.3 : 0.45, margin: 5, limit: 900, weight: 1.5 });
          if (pts && lengthOf(x, z, pts) < d * 2.5 + 10) return { x, z, pts: pts.slice(2) };
        }
        break;
      }
    }
    return null;
  }

  private exit(s: Spot, q: Slot) {
    const now = this.now(), had = this.known.get(q);
    if (had && now - had.at < (had.exit ? 120 : 45) && now >= had.at) return had.exit;
    const exit = this.find(s, q);
    this.known.set(q, { exit, at: now });
    return exit;
  }

  usable(s: Spot, q: Slot) {
    if (s.anchor !== 'seat' || this.obs.buildingAt(q.x, q.z)) return true;
    const had = this.known.get(q), now = this.now();
    if (had) return !!had.exit || now - had.at > 45 || now < had.at;
    if (now - this.asked < 0.5 && now >= this.asked) return true;
    this.asked = now;
    return !!this.exit(s, q);
  }

  leave(s: Spot, q: Slot): Goal | null {
    if (s.anchor !== 'seat' || this.obs.buildingAt(q.x, q.z)) return null;
    const e = this.exit(s, q);
    if (!e) return null;
    const next: Goal = { x: s.ax, z: s.az, then: 'route', way: { pts: e.pts, i: 0 } };
    return { x: e.x, z: e.z, then: 'via', next, free: s.prop, way: { pts: [], i: 0 } };
  }
}
