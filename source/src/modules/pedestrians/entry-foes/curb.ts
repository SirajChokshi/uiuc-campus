import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';
import { segT } from '../util.ts';

const EDGE = 0.2;
const FOLLOW = 0.6;

export class Curb {
  private sim: Sim;
  private a: Agent;
  private out = { x: 0, z: 0 };
  constructor(sim: Sim, a: Agent) { this.sim = sim; this.a = a; }

  private get led() { const f = this.sim.focus; return !!this.sim.net.roadAt(f.x, f.z, -FOLLOW); }

  bars(x: number, z: number) {
    const net = this.sim.net, p = this.a.position;
    return !!net.roadAt(x, z, EDGE) && !net.roadAt(p.x, p.z, 0) && !this.led;
  }

  keep(vx: number, vz: number, dt: number) {
    const o = this.out, net = this.sim.net, p = this.a.position, sp = Math.hypot(vx, vz);
    o.x = vx; o.z = vz;
    if (sp < 1e-3 || this.a.state === 'down') return o;
    const ahead = Math.max(sp * dt, 0.05) / sp, s = net.roadAt(p.x + vx * ahead, p.z + vz * ahead, EDGE);
    if (!s || net.roadAt(p.x, p.z, 0) || this.led) return o;
    const t = segT(p.x, p.z, s.ax, s.az, s.bx, s.bz);
    let nx = p.x - (s.ax + (s.bx - s.ax) * t), nz = p.z - (s.az + (s.bz - s.az) * t);
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const into = vx * nx + vz * nz;
    if (into < 0) { o.x = vx - nx * into; o.z = vz - nz * into; }
    return o;
  }
}
