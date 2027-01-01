import type { Building, Facade } from '../../../core/data.ts';

const SHARED = 3000;
export const MAX_STYLES = 65536;

const obj = <T extends object>(v: T | undefined) => (v && typeof v === 'object' ? v : undefined);
const count = (v: unknown[] | undefined) => (Array.isArray(v) ? v.length : 0);
const zones = (f: Partial<Facade> | undefined, under?: Partial<Facade>) => 1 + (f?.ground || under?.ground ? 1 : 0) + (f?.top || under?.top ? 1 : 0);
const faces = (f: Partial<Facade> | undefined, sides = obj(f?.sides)) => Object.values(sides ?? {}).reduce((n, s) => n + zones(obj(s), f), zones(f));

export function styleCapacity(buildings: readonly Building[]) {
  let n = 0;
  for (const b of buildings) {
    const f = obj(b.facade), parts = Array.isArray(b.parts) ? b.parts : [];
    if (!parts.length) n += faces(f);
    for (const p of parts) {
      const own = obj(p?.facade), whole = own ? { ...f, ...own } : f;
      n += faces(whole, obj(own?.sides) ?? obj(f?.sides));
    }
    n += count(b.panels) + count(b.gables) + 2 * count(b.dormers) + 3 * count(b.bayWindows);
  }
  return Math.min(MAX_STYLES, n + SHARED);
}
