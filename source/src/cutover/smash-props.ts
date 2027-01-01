
import type { Fallen } from '../modules/world/topple.ts';
import { propKey, type HidingEngine, type Hull } from './hide.ts';
import { links, type Adoption } from './play-links.ts';
import { stats } from './smash-plants.ts';

export const KINDS = new Set(['bus_stop_sign', 'bus_bench']);

const REACH = 3;
interface Parts { part?(key: string, x: number, z: number, r: number): string }

function ownKey(E: HidingEngine, key: string, a: Adoption) {
  const H = E.hiding!, b = H.bounds(key, a.x, a.y, a.z, a.yaw);
  return b && Math.max(-b[0], -b[2], b[3], b[5]) > REACH ? (H as Parts).part?.(key, a.x, a.z, REACH) ?? key : key;
}

export function hullOf(b: readonly number[] | null, post: boolean): Hull | undefined {
  if (!b) return undefined;
  const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, lo = Math.max(0, y0);
  return { x: (x0 + x1) / 2, y: (lo + y1) / 2, z: (z0 + z1) / 2, h: Math.max(0.3, y1 - lo), w: post ? Math.min(w * 0.5, 1) : w * 0.9, d: post ? Math.min(d * 0.5, 1) : d * 0.9 };
}

export function joinAdopted(engine: () => HidingEngine | null) {
  let inner = links.adopt;
  const baked = (E: HidingEngine | null): E is HidingEngine => !!E?.hiding;
  const adopt: NonNullable<typeof links.adopt> = (set, a) => {
    if (!inner) return null;
    if (!KINDS.has(a.kind)) return inner(set, a);
    const whole = propKey(a), E = engine();
    if (baked(E) && !E.hiding!.has(whole)) { stats.fixed++; return null; }
    const take = (p: Parameters<Adoption['take']>[0]): Fallen => {
      const now = engine();
      if (!baked(now)) return a.take(p);
      const key = ownKey(now, whole, a), hull = hullOf(now.hiding!.bounds(key, a.x, a.y, a.z, a.yaw), a.give.post);
      const l = now.carry(key, { x: a.x, y: a.y, z: a.z, yaw: a.yaw, post: a.give.post });
      if (!l) return { restore() {} };
      stats.carried++;
      return { view: l.view, hull: hull ?? l.hull, restore: l.restore };
    };
    return inner(set, { ...a, take });
  };
  Object.defineProperty(links, 'adopt', { configurable: true, enumerable: true, get: () => (inner ? adopt : undefined), set: (f) => { inner = f; } });
}
