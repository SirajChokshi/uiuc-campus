import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);

const REACH = 0.7;
const YIELD = 0.3;
const OPEN = 0.25;

interface Still { position: V3; state: string }

export class Slide {
  private physics: Physics;
  private self: RAPIER.Collider;
  private shape = new RAPIER.Capsule(0.32, 0.26);
  private p = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private who: Still | null = null;
  private side = 0;
  private held = 0;
  private given = false;
  private ux = 0; private uz = 0;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  reset() { this.who = null; this.side = this.held = 0; this.given = false; }

  private free(f: V3, dx: number, dz: number, max: number) {
    this.p.x = f.x; this.p.y = f.y + 1.08; this.p.z = f.z; this.d.x = dx; this.d.z = dz;
    return this.physics.world.castShape(this.p, ID, this.d, this.shape, 0, max, false, NS, MASK, this.self)?.time_of_impact ?? max;
  }

  step(f: V3, v: V3, wx: number, wz: number, list: readonly Still[] | undefined, dt: number) {
    if (this.who) {
      const d = Math.hypot(this.who.position.x - f.x, this.who.position.z - f.z);
      if (d > 1.1 || wx * this.ux + wz * this.uz < 0.3) this.reset();
      else {
          this.held += dt;
        if (this.held > YIELD) this.given = true;
      }
    }
    if (!list || this.given) return;
    for (const q of list) {
      if ((q.state !== 'npc' && q.state !== 'sit') || Math.abs(q.position.y - f.y) > 1.5) continue;
      const dx = q.position.x - f.x, dz = q.position.z - f.z, d = Math.hypot(dx, dz);
      if (d < 1e-3 || d > REACH) continue;
      const nx = dx / d, nz = dz / d, into = v.x * nx + v.z * nz;
      if (into <= 0) continue;
      let s = v.x * -nz + v.z * nx < 0 ? -1 : 1;
      if (!this.who) {
        this.who = q; this.ux = wx; this.uz = wz;
        const here = this.free(f, -nz * s, nx * s, 0.6);
        if (here < 0.6) {
          const there = this.free(f, nz * s, -nx * s, 0.6);
          if (Math.max(here, there) < OPEN) { this.given = true; return; }
          if (there > here + 0.1) s = -s;
        }
        this.side = s;
      } else if (q === this.who) s = this.side;
      v.x += -nz * s * into * 0.8 - nx * into;
      v.z += nx * s * into * 0.8 - nz * into;
      const on = v.x * wx + v.z * wz;
      if (on < 0) { v.x -= wx * on; v.z -= wz * on; }
    }
  }
}
