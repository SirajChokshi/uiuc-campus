import type { Events } from '../../../core/events.ts';
import type { Breakable, PropBroken } from '../../world/api.ts';
import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Spot } from '../spots.ts';

type Fallen = Pick<Breakable, 'id' | 'x' | 'z' | 'down'>;
interface Closed { prop: Fallen; spots: Spot[] }

const REACH = 8;

export class FallenSeats {
  private c: Crowd;
  private closed = new Map<string, Closed>();

  constructor(c: Crowd) { this.c = c; }

  listen(events: Events) { events.on('world:prop-broken', (e) => this.close(e)); }

  close({ prop, vx, vz }: Pick<PropBroken, 'vx' | 'vz'> & { prop: Fallen }) {
    if (!prop.down || this.closed.has(prop.id)) return;
    const spots = this.c.sim.spots.near(prop.x, prop.z, REACH).spots.filter((s) => s.prop === prop.id);
    if (!spots.length) return;
    this.closed.set(prop.id, { prop, spots });
    const sp = Math.hypot(vx, vz) || 1;
    this.c.sim.far.wakeWhere((a) => !!a.spot && spots.includes(a.spot));
    for (const a of this.c.sim.agents.slice()) {
      if (!a.spot || !spots.includes(a.spot)) continue;
      this.send(a, a.goal ? null : { x: prop.x - (vx / sp) * 3, z: prop.z - (vz / sp) * 3 });
    }
    for (const s of spots) for (const q of s.slots) q.taken = true;
  }

  update() {
    if (!this.closed.size) return;
    for (const [id, { prop, spots }] of this.closed) {
      const open = !prop.down;
      for (const s of spots) for (const q of s.slots) q.taken = !open;
      if (open) this.closed.delete(id);
    }
  }

  private send(a: Agent, from: { x: number; z: number } | null) {
    const c = this.c, s = a.spot!;
    if (a.mind?.act) c.end(a);
    c.host.release(a);
    if (a.state === 'hit' || a.state === 'down' || a.state === 'dodge' || a.state === 'flee' || a.state === 'cower') return;
    a.gx = 1e9; a.stuck = 0; a.avoid = a.veer = 0;
    if (from) { c.host.flee(a, from.x, from.z, 3 + c.rng() * 2); return; }
    a.state = 'walk'; a.timer = 20 + c.rng() * 20;
    a.goal = { x: s.ax, z: s.az, then: 'route', free: s.prop };
  }
}
