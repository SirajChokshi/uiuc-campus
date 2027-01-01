
import type { FarCrowd } from '../hillclimb/walkA.ts';
import type { Sim } from '../sim.ts';

const EVERY = 0.1, KEEP = 3, MARGIN = 3;

export class ChaseWatch {
  private wait = 0;

  update(sim: Sim, F: FarCrowd, dt: number) {
    if (sim.wanted <= 0 || !F.n) { this.wait = 0; return; }
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const f = sim.focus, level = Math.min(sim.wanted, 5);
    if (f.inside || !(sim.crowd.out.chasing?.() ?? true)) return;
    const sp = Math.hypot(f.vx, f.vz);
    if (sp >= (f.onFoot ? 3 : 6)) {
      const reach = f.onFoot ? 8 + sp * 2.2 : Math.min(75, 22 + sp * 2.8 + level * 3), wide = (f.onFoot ? 10 : 18) + level * 2;
      F.wakeAhead(f.x, f.z, f.vx / sp, f.vz / sp, reach + MARGIN, wide + MARGIN, KEEP);
    }
    if (f.others) for (const o of f.others) {
      const p = o.position, state = (o as { state?: string }).state;
      if ((state !== undefined && state !== 'chase') || Math.hypot(p.x - f.x, p.z - f.z) > 60 + MARGIN) continue;
      F.wake(p.x, p.z, 18, KEEP);
    }
  }
}
