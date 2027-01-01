import type { GameState } from '../../../core/state.ts';
import type { Ctx } from '../../../core/types.ts';

const HOUR = 'hud.hour', SKY = 'hud.weather';
const KEPT = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog'];

export function savedSky(ctx: Pick<Ctx, 'state' | 'config'>): { hour?: number; weather?: string } {
  const f: GameState['flags'] | undefined = ctx.state?.flags, q = ctx.config?.params;
  if (!f || ctx.config?.capture) return {};
  const h = f[HOUR], w = f[SKY];
  return {
    hour: !q?.has('time') && typeof h === 'number' && h >= 0 && h < 24 ? h : undefined,
    weather: !q?.has('weather') && typeof w === 'string' && KEPT.includes(w) ? w : undefined,
  };
}

export function keepSky(ctx: Pick<Ctx, 'state' | 'services'>) {
  const env = ctx.services?.env, f = ctx.state?.flags;
  if (!env || !f) return;
  if (Number.isFinite(env.time)) f[HOUR] = Math.round(env.time * 1000) / 1000 % 24;
  if (KEPT.includes(env.weather)) f[SKY] = env.weather;
}
