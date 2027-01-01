import type { Physics, V3 } from '../../../../../core/physics.ts';
import type { Prop } from '../../../../propphys/api.ts';

const FREE = 2.5, END = 5.5;
const PACE = 5;

const v = { x: 0, y: 0, z: 0 };

export const allowed = (d: number) => PACE * Math.min(1, Math.max(0, (END - d) / (END - FREE)));

export class Reins {
  private ph: Physics;
  private held = new Map<Prop, { x: number; z: number; on: () => boolean }>();
  constructor(ph: Physics) { this.ph = ph; }

  hold(p: Prop, home: { x: number; z: number }, on: () => boolean) {
    const hooks = this.ph.beforeStep;
    if (!hooks) return;
    this.held.set(p, { x: home.x, z: home.z, on });
    hooks.delete(this.step); hooks.add(this.step);
  }

  private again = false;
  private step = () => {
    if (!this.again) { this.again = true; this.ph.beforeStep.delete(this.step); this.ph.beforeStep.add(this.step); return; }
    this.again = false;
    for (const [p, h] of this.held) {
      const b = p.body;
      if (!p.down || !b?.isValid() || !h.on()) { this.held.delete(p); continue; }
      if (p.asleep || !b.isDynamic()) continue;
      const c = b.worldCom(), dx = c.x - h.x, dz = c.z - h.z, d = Math.hypot(dx, dz);
      if (d < 0.05) continue;
      b.linvel(v);
      const ux = dx / d, uz = dz / d, over = v.x * ux + v.z * uz - allowed(d);
      if (over <= 0) continue;
      v.x -= ux * over; v.z -= uz * over;
      b.setLinvel(v, false);
      const seen = p.velocity as V3;
      seen.x = v.x; seen.z = v.z;
    }
    if (!this.held.size) this.ph.beforeStep.delete(this.step);
  };
}
