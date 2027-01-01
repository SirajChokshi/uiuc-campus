import type { Clip } from '../anims.ts';
import type { RideFit } from '../api.ts';

export function crankAt(fit: RideFit) {
  const c = fit.crank, f = fit.foot;
  if (!c || !f || Math.hypot(f[1] - c[1], f[2] - c[2]) < 0.03) return 0.25;
  return (1.5 + Math.atan2(c[2] - f[2], f[1] - c[1]) / (Math.PI * 2)) % 1;
}

export function stillCranks(clip: Clip, fit: RideFit): Clip {
  if (!fit.still || !fit.crank) return clip;
  const at = crankAt(fit);
  return { ...clip, frames: 1, pose: (r) => clip.pose(r, at) };
}
