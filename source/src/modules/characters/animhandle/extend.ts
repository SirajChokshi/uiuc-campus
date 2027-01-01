import { besidePose } from '../climb/carin/beside.ts';
import { reachHandle } from '../climb/carin/handle.ts';
import type { MotionExtension } from '../motionfx/registry.ts';

export default {
  hook: () => (r, f) => {
    const a = f.animator;
    if (!a.hero) return;
    const y = f.y + a.pivot * (1 - a.size);
    reachHandle(a, r, f.dt, f.x, y, f.z, f.yaw);
    besidePose(a, r, f.dt, f.x, y, f.z, f.yaw);
  },
} satisfies MotionExtension;
