import type { AssetEntry } from '../../core/assets.ts';
import { GUIDE, ceiling, showcase } from './budget.ts';

const ROW_MB = 600;
const AUTHORED = { hero: { triangles: 1000000, calls: 40 }, major: { triangles: 2000000, calls: 40 } };
export const LISTED_LEAD = 60;

export interface Spend { triangles: number; calls: number; mb: number; dl: number }

export interface UpgradeLimits {
  heroes: number; models: number;
  together: Spend;
  each: number;
  modelMB: number; modelDL: number;
  lightMB: number;
  reach: number; usual: number;
  rowMB: number;
  reserveMB: number;
  perMap: number; dlMap: number;
}

export function limitsFor(): UpgradeLimits {
  const together: Spend = { triangles: 300000, calls: 6, mb: 120, dl: 40 };
  return { heroes: 3, models: 1, together, each: 300000, modelMB: 80, modelDL: 20, lightMB: 48, reach: 80, usual: 50, rowMB: ROW_MB, reserveMB: 64, perMap: 8, dlMap: 1.6 };
}

export interface Ceilings { triangles: number;   adds: number; calls: number; dl: number }

export function ceilingsFor(L: UpgradeLimits, e: Pick<AssetEntry, 'id' | 'extra'>, radius: number): Ceilings {
  const a = ceiling(0, radius, e.id) > GUIDE[0].triangles ? AUTHORED.major : AUTHORED.hero;
  return { triangles: showcase(e) ? Math.max(a.triangles, 1200000) : a.triangles, adds: L.each, calls: a.calls, dl: L.modelDL };
}
