import * as THREE from 'three/webgpu';
import { memcap } from '../../../core/memcap/index.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Crowds } from '../crowds/index.ts';
import type { Roster } from '../roster.ts';
import type { Horde, Single } from '../views.ts';
import { LooksCap } from './looks.ts';

const at = new THREE.Vector3(), eye = new THREE.Vector3();

export function capLooks(ctx: Ctx, R: Roster, C: Crowds, singles: ReadonlySet<Single>, hordes: ReadonlySet<Horde>) {
  const cap = new LooksCap(memcap, C.close.stock, () => C.close.clock, C.budget.close.at(-1)?.[0] ?? 20, {
    each(f) {
      ctx.camera.getWorldPosition(eye);
      const hero = R.wardrobe.hero?.model;
      if (hero) { const m = R.wardrobe.named({ model: hero }); if (m) f(m, 0, true); }
      for (const c of singles) {
        const m = c.member.model;
        if (!m) continue;
        if (c.hero) f(m, 0, true);
        else if (c.object.parent) f(m, c.object.getWorldPosition(at).distanceTo(eye), false);
      }
      for (const h of hordes) {
        if (!h.object.parent) continue;
        for (const w of h.walkers) if (w?.m.model && !Number.isNaN(w.d)) f(w.m.model, at.set(w.x, w.y, w.z).applyMatrix4(h.object.matrixWorld).distanceTo(eye), !!w.m.guise, true);
      }
    },
    shows(m, l) { for (const c of singles) if (c.wears(m, l)) return true; return false; },
  }, ctx.renderer);
  cap.join();
  return cap;
}
