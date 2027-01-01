import type { AssetEntry } from '../../../core/assets.ts';
import type { Fixture, Fixtures } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { parseColor } from '../util.ts';

const said = (e: AssetEntry) => (e.extra?.storefront ?? {}) as { own_lights?: unknown; seat?: unknown; spill_color?: unknown };

export const onSurface = (fx: Fixture) => fx.oneOff && said(fx.entry).seat === 'surface';
export const ownsLamps = (fx: Fixture) => said(fx.entry).own_lights === true;

export function spillOf(f: Frontage, L: { list: Fixtures; cost: (fx: Fixture, lod: number) => number } | undefined, lod: number): string | undefined {
  if (!L) return;
  for (const { fx } of [...(L.list.pins.get(f) ?? []), ...(L.list.kin.get(f) ?? [])]) {
    const c = parseColor(said(fx.entry).spill_color);
    if (c && L.cost(fx, lod) > 0) return c;
  }
}

interface Placed { at: { x: number; y?: number; z: number }; intensity: number; range: number; authored?: boolean; model?: object }
const power = (l: Placed) => l.intensity * l.range * l.range;
export function lampOrder<L extends Placed>(l: L[]): L[] {
  return l.some((q) => q.authored) ? [...l.filter((q) => q.authored).sort((a, b) => power(b) - power(a)), ...l.filter((q) => !q.authored)] : l;
}
const apart = (a: Placed, b: Placed) => Math.hypot(a.at.x - b.at.x, (a.at.y ?? 0) - (b.at.y ?? 0), a.at.z - b.at.z);
export const crowded = (a: Placed, b: Placed) => (a.authored && b.authored ? apart(a, b) < 3 : Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) < 7);

const SHORT = 3, CLOSE = 0.5;

export function thinLamps<L extends Placed>(l: L[]): L[] {
  const kept: L[] = [], later: L[] = [], extras: L[] = [], served = new Set<object>();
  const order = lampOrder(l), free = (k: L) => !kept.some((p) => crowded(p, k));
  for (const k of order) {
    if (!k.authored) break;
    if (free(k)) kept.push(k); else if (k.model && k.range <= SHORT && k.intensity > 0) later.push(k);
  }
  for (const k of later) {
    if (served.has(k.model!) || kept.some((p) => crowded(p, k) && (p.model !== k.model || apart(p, k) < CLOSE))) continue;
    served.add(k.model!); extras.push(k);
  }
  for (const k of order) if (!k.authored && free(k)) kept.push(k);
  return extras.length ? [...kept, ...extras] : kept;
}
