import type { Agent } from '../agent.ts';
import { HIGHEST, LOWEST } from '../levels.ts';
import type { WEdge } from '../network.ts';
import type { Act } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import type { Sample } from '../util.ts';

const PAST = 0.9;
const EVERY = 0.3;
const STRIDE = 0.4, STEP = 0.4;
const AGREE = 0.5;

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export class OffSteps {
  private sim: Sim;
  private a: Agent;
  private wait = 0;
  constructor(sim: Sim, a: Agent) { this.sim = sim; this.a = a; }

  leaves(e: WEdge, room: number, act: Act, dt: number) {
    if (e.kind !== 'steps' || e.deck || e.bridge || e.passage || this.a.state === 'down') return false;
    if ((this.wait -= dt) > 0) return false;
    this.wait = EVERY;
    const f = this.sim.focus, p = this.a.position, c = this.sim.crowd;
    e.line.sample(e.line.project(f.x, f.z), q);
    if (!f.onFoot || Math.hypot(q.x - f.x, q.z - f.z) < room + PAST) return false;
    if (!this.open()) return false;
    c.loosen(this.a); act.loose = true;
    return true;
  }

  private open() {
    const { obs, focus: f } = this.sim, { world, levels } = this.sim.host(), p = this.a.position;
    const ground = (x: number, z: number) => obs.lift(x, z, world.groundY(x, z, LOWEST));
    if (obs.buildingAt(p.x, p.z) || obs.inWater(p.x, p.z)) return false;
    if (obs.crossesWall(p.x, p.z, f.x, f.z) || obs.rails.crosses(p.x, p.z, f.x, f.z, p.y)) return false;
    let y = ground(p.x, p.z);
    if (Math.abs(y - p.y) > AGREE) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(f.x - p.x, f.z - p.z) / STRIDE));
    for (let i = 1; i <= n; i++) {
      const x = p.x + ((f.x - p.x) * i) / n, z = p.z + ((f.z - p.z) * i) / n, next = ground(x, z);
      if (Math.abs(next - y) > STEP || !obs.free(x, z, 0.25)) return false;
      if (levels.near(x, z) && world.groundY(x, z, HIGHEST) - world.groundY(x, z, LOWEST) > AGREE) return false;
      y = next;
    }
    return Math.abs(y - f.y) <= AGREE;
  }
}
