import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Shove } from '../carnudge/shove.ts';

const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const THIN = 0.01, WIDEST = 0.68, NEAR = 0.4;
const CORE = 0.1, ID = { x: 0, y: 0, z: 0, w: 1 };

export class Pinch {
  on = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private core = new RAPIER.Capsule(0.6, CORE);
  private m = { x: 0, y: 0, z: 0 };
  private p = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private trail = Array.from({ length: 12 }, () => ({ x: NaN, y: 0, z: 0 }));
  private head = 0;
  private open = { x: NaN, y: 0, z: 0 };

  constructor(physics: Physics, self: RAPIER.Collider, feet: V3, cc: RAPIER.KinematicCharacterController, shove: Shove, skin: number, step: number) {
    this.physics = physics; this.self = self;
    const compute = shove.compute.bind(shove);
    shove.compute = (dx, dy, dz, filter, pred) => {
      compute(dx, dy, dz, filter, pred);
      if (!this.on || dy !== 0) return;
      this.mark(feet);
      const want = Math.hypot(dx, dz);
      if (want < 1e-3) return;
      const m = cc.computedMovement(this.m);
      if (Math.hypot(m.x, m.z) > want * 0.2) return;
      const o = this.open;
      if (Math.hypot(feet.x - o.x, feet.y - o.y, feet.z - o.z) < 0.03) return;
      const a = this.axis(feet);
      if (a === null) { o.x = feet.x; o.y = feet.y; o.z = feet.z; return; }
      const ux = Math.cos(a), uz = Math.sin(a), along = dx * ux + dz * uz;
      if (Math.abs(along) < want * 0.3 || !this.came(feet, ux * Math.sign(along), uz * Math.sign(along))) return;
      const high = cc.autostepMaxHeight() ?? step;
      cc.setOffset(THIN); cc.disableAutostep();
      compute(ux * along, 0, uz * along, filter, pred);
      cc.setOffset(skin); cc.enableAutostep(high, 0.12, false);
    };
  }

  private mark(f: V3) {
    const t = this.trail[this.head], d = Math.hypot(f.x - t.x, f.z - t.z);
    if (d < 0.25) return;
    if (!(d < 2)) for (const q of this.trail) q.x = NaN;
    this.head = (this.head + 1) % this.trail.length;
    const q = this.trail[this.head]; q.x = f.x; q.y = f.y; q.z = f.z;
  }

  private came(f: V3, ux: number, uz: number) {
    for (const q of this.trail) {
      const ox = q.x - f.x, oz = q.z - f.z, fore = ox * ux + oz * uz;
      if (fore > 0.2 && fore < 3 && Math.abs(ox * uz - oz * ux) < 0.8 && Math.abs(q.y - f.y) < 0.5) return true;
    }
    return false;
  }

  private cast(f: V3, ux: number, uz: number) {
    this.p.x = f.x; this.p.y = f.y + 1.0; this.p.z = f.z; this.d.x = ux; this.d.z = uz;
    return this.physics.world.castShape(this.p, ID, this.d, this.core, 0, NEAR - CORE, true, NS, MASK, this.self);
  }

  axis(f: V3): number | null {
    for (let i = 0; i < 8; i++) {
      const hit = this.cast(f, Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4));
      if (!hit) continue;
      let nx = f.x - hit.witness1.x, nz = f.z - hit.witness1.z;
      const d = Math.hypot(nx, nz);
      if (d < 0.05) continue;
      nx /= d; nz /= d;
      const back = this.cast(f, nx, nz);
      if (back && d + CORE + back.time_of_impact < WIDEST) return Math.atan2(nx, -nz);
    }
    return null;
  }
}
