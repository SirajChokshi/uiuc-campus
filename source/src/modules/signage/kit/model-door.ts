import type { SpatialHash } from '../../../core/geo.ts';
import type { Storefront } from '../api.ts';
import type { Fixture, Fixtures } from '../fixtures.ts';
import { frontPoint, type Frontage } from '../layout.ts';
import { fitKit, num, shift, sliceX, vec } from './spec.ts';

export interface ModelDoor { x: number; width?: number }

const BEYOND = 6;

export function portalsOf(fx: Fixture): ModelDoor[] {
  const k = fx.kit, list = (fx.entry.extra?.storefront as { portals?: unknown } | undefined)?.portals;
  if (!k || !list) return [];
  const out: ModelDoor[] = [];
  for (const p of (Array.isArray(list) ? list : [list]) as ({ at?: unknown; width?: unknown } | null)[]) {
    if (!p || !vec(p.at, 3)) continue;
    const [x, y, z] = shift(p.at, fx.pivot);
    if (Math.abs(x) <= k.w / 2 + 1 && Math.abs(z) < 6 && y < 2.5) out.push({ x, width: num(p.width) });
  }
  return out;
}

export const declaresDoor = (fx: Fixture) => fx.oneOff && fx.kit?.type === 'storefront' && (fx.kit.doorX !== undefined || portalsOf(fx).length > 0);

export function modelDoor(list: Fixtures, f: Frontage): number | undefined {
  if ((f.mode !== 'full' && f.mode !== 'office') || f.style.scene === 'garage' || (f.back ?? 0.1) >= 1) return;
  const pin = list.pins.get(f)?.find((p) => p.fx.kit?.type === 'storefront');
  if (!pin || !declaresDoor(pin.fx) || !list.kitted(f)) return;
  const k = pin.fx.kit!, W = f.width, c = pin.at ? (pin.at[0] - f.ox) * f.tx + (pin.at[1] - f.oz) * f.tz : W / 2;
  const fit = k.fit ? fitKit(k, W, k.h, true) : undefined, mid = fit ? c - W / 2 + fit.at[0] : c;
  const along = (x: number) => mid - sliceX(k, x, fit?.sx ?? 1);
  if (k.doorX !== undefined) return Math.abs(k.doorX) <= k.w / 2 + BEYOND ? along(k.doorX) : undefined;
  const aim = f.door >= 0 ? f.door : W / 2;
  return portalsOf(pin.fx).map((p) => along(p.x)).sort((a, b) => Math.abs(a - aim) - Math.abs(b - aim))[0];
}

export function followModelDoors(list: Fixtures, published: Iterable<[Frontage, Storefront]>, hash: SpatialHash<Storefront>) {
  for (const [f, s] of published) {
    const u = modelDoor(list, f);
    if (u !== undefined) s.door = frontPoint(f, u, 1);
    hash.insert(s, { minX: s.door[0], maxX: s.door[0], minZ: s.door[1], maxZ: s.door[1] });
  }
}
