import { sunDirection, type Dir } from '../modules/render/astro.ts';
import { smooth } from '../modules/render/weather.ts';
import type { Any } from './api.ts';


const sun: Dir = [0, 0, 0];

export function dark(env: Any) {
  if (!env || !Number.isFinite(env.time)) return false;
  sunDirection(env.time, env.lat, env.lon, undefined, sun);
  const night = smooth(0.1, -0.12, sun[1]), w = env.model?.now;
  const lamps = smooth(0.25, 0.7, night + (w?.gloom ?? 0) * 0.35 * smooth(0.6, 1, w?.cover ?? 0));
  return night > 0.001 || lamps > 0.001;
}

export async function settleNear(ctx: Any, app: Any, x: number, z: number, settle: () => Promise<void>) {
  const L = app?.loader;
  if (!L?.near) return settle();
  const lit = () => !app.envlink?.held && dark(ctx?.services.env);
  const job = settle();
  if (lit()) L.lamps?.(x, z);
  await job;
  if (lit()) L.lamps?.(x, z);
  await L.near();
  if (lit()) await L.lamps?.(x, z, true);
  else L.noLamps?.();
}
