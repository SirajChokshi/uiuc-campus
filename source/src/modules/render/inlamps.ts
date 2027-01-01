import { indoorSun } from '../../core/inlamps-sun.ts';
import type { Ctx } from '../../core/types.ts';
import { QUALITY } from './quality.ts';
import type { N } from './tsl.ts';


export function tellIndoorSun(env: N) {
  const ctx: Ctx = env.host.ctx;
  const coming = () => !!env.offer || !!env.indoor;
  indoorSun.casts = () => {
    if (env.indoor) return !!env.indoor.rig.sun.light.castShadow;
    if (!coming()) return undefined;
    return !!ctx.renderer.shadowMap.enabled && (QUALITY[ctx.config.quality] ?? QUALITY.high).cascades.length > 0;
  };
  indoorSun.cascades = () => env.indoor?.rig.sun.cascades;
}

export function offerMirror(shared: Record<string, N>) {
  if (shared.domeTone) return;
  const later = { strength: 0, mirror: (dir: N, env: N, gain: N): N => {
    const now = shared.domeTone;
    return now && now !== later && typeof now.mirror === 'function' ? now.mirror(dir, env, gain) : env;
  } };
  shared.domeTone = later;
}

export function withdrawMirror(shared: Record<string, N>) { delete shared.domeTone; }
