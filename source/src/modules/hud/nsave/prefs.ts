import { settingsText, storedSettings } from '../../../core/peaceful-saves/mode.ts';
import type { Ctx } from '../../../core/types.ts';
import { comfort } from '../../player/nsave/calm.ts';

export interface Prefs { frozen: boolean;   density: number; shake: boolean }
interface Base { persist: boolean; baseScale: number; baseDensity: { traffic: number; peds: number } }

const KEY = 'commons-campus.world.v1';
export const prefs: Prefs = { frozen: false, density: 1, shake: true };

export function readPrefs(): Prefs {
  let o: Partial<Prefs> = {};
  try { o = JSON.parse(storedSettings(KEY) ?? '{}') ?? {}; } catch {   }
  const d = o.density;
  return { frozen: o.frozen === true, density: typeof d === 'number' && d >= 0 && d <= 2 ? Math.round(d * 2) / 2 : 1, shake: o.shake !== false };
}

export function restorePrefs(ctx: Ctx, base: Base) {
  Object.assign(prefs, base.persist ? readPrefs() : { frozen: false, density: 1, shake: true });
  const S = ctx.services, { traffic, peds } = base.baseDensity;
  comfort.shake = prefs.shake;
  if (prefs.frozen && S.env && base.baseScale > 0) S.env.timeScale = 0;
  if (prefs.density !== 1 && S.traffic && traffic > 0) {
    S.traffic.density = traffic * prefs.density;
    if (S.pedestrians) S.pedestrians.density = peds * prefs.density;
  }
}

export function keepPrefs(base: Pick<Base, 'persist'>, change: Partial<Prefs>) {
  Object.assign(prefs, change);
  comfort.shake = prefs.shake;
  if (base.persist) try { localStorage.setItem(KEY, settingsText(prefs)); } catch {   }
}
