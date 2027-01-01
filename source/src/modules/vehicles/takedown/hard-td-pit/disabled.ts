import type { Physics, RAPIER } from '../../../../core/physics.ts';

const CLEAR = 8;

const pace = (rb: RAPIER.RigidBody) => { const l = rb.linvel(); return Math.hypot(l.x, l.z); };

export const dyingPace = (sp: number, own: number, others: number) => Math.max(0, sp - Math.max(own, others));

export function clearShare(ex: number, ez: number, gx: number, gz: number) {
  const g = Math.hypot(gx, gz);
  if (g < 1e-6) return 0;
  return Math.max(0, Math.min(1, (CLEAR - (ex * gx + ez * gz) / g) / g));
}

export class Slowing {
  private left = -1;
  private taken = 0;
  private rb: RAPIER.RigidBody;
  private p: Physics;
  private look = () => { if (this.left >= 0 && this.rb.isValid()) this.taken += Math.max(0, this.left - pace(this.rb)); this.left = -1; };

  constructor(p: Physics, rb: RAPIER.RigidBody) {
    this.p = p; this.rb = rb;
    const rest = [...p.beforeStep];
    p.beforeStep.clear(); p.beforeStep.add(this.look);
    for (const f of rest) p.beforeStep.add(f);
    this.leave();
  }
  leave() { if (this.rb.isValid()) this.left = pace(this.rb); }
  take() { const n = this.taken; this.taken = 0; return n; }
  stop() { this.p.beforeStep.delete(this.look); }
}
