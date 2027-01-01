import type { AssetEntry } from '../../core/assets.ts';
import type { Bounds, XZ } from '../../core/data.ts';
import type { HeroSpec } from '../heroes/api.ts';
import { readSpec } from '../heroes/budget.ts';
import { outlineOf, treatmentsOf } from '../world/grounds.ts';
import { area, bbox, inRing } from '../world/util.ts';

export interface Claim { owner: string; kind: 'ground' | 'cleared'; ring: XZ[]; b: Bounds;   flat: boolean }
export interface Claims { list: Claim[]; heroes: Map<string, { id: string; spec: HeroSpec }> }

export const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const disc = ([x, z]: XZ, r: number, n = 12): XZ[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r]);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function claimsOf(entries: Iterable<AssetEntry>, skip: ReadonlySet<string>): Claims {
  const c: Claims = { list: [], heroes: new Map() };
  const add = (owner: string, kind: Claim['kind'], ring: XZ[], flat = false) => { if (ring.length >= 3 && area(ring)) c.list.push({ owner, kind, ring, b: bbox(ring), flat }); };
  for (const e of entries) {
    if (e.category === 'heroes' && e.extra?.hero) {
      if (skip.has('heroes')) continue;
      const spec = readSpec(e.extra.hero, () => {});
      if (!spec) continue;
      const [ox, , oz] = spec.origin, W = ([a, b]: XZ): XZ => [a + ox, b + oz];
      for (const id of [...(spec.buildings ?? []), ...(spec.landmark ? [spec.landmark] : [])]) if (!c.heroes.has(id)) c.heroes.set(id, { id: e.id, spec });
      for (const k of spec.clear ?? []) {
        const what = k.what?.length ? k.what : ['plants'];
        if (what.some((w) => w === 'all' || w === 'grass' || w === 'plants')) add(e.id, 'cleared', k.polygon && k.polygon.length >= 3 ? k.polygon.map(W) : disc(W(k.at!), k.radius!));
      }
      continue;
    }
    const list = e.extra?.placements;
    if (Array.isArray(list)) for (const q of list as { ground?: unknown; at?: XZ; yaw?: number }[]) {
      if (!q || !(q.ground ?? e.extra!.ground)) continue;
      const at = Array.isArray(q.at) && num(q.at[0]) && num(q.at[1]) ? q.at : undefined;
      for (const t of treatmentsOf(q.ground ?? e.extra!.ground)) add(e.id, 'ground', outlineOf(t, at, num(q.yaw) ? q.yaw : 0), typeof t.surface === 'string' && t.surface !== 'grass');
    }
  }
  return c;
}

const apart = (a: Bounds, b: Bounds) => a.minX >= b.maxX || a.maxX <= b.minX || a.minZ >= b.maxZ || a.maxZ <= b.minZ;

export function share(ring: XZ[], b: Bounds, ...cs: Claim[]): number {
  if (cs.every((c) => apart(b, c.b))) return 0;
  const w = b.maxX - b.minX, h = b.maxZ - b.minZ, s = Math.max(0.25, Math.max(w, h) / 40);
  let all = 0, hit = 0;
  for (let x = b.minX + (w % s) / 2 + s / 2; x < b.maxX; x += s) for (let z = b.minZ + (h % s) / 2 + s / 2; z < b.maxZ; z += s) {
    if (!inRing(ring, x, z)) continue;
    all++;
    if (cs.some((c) => x > c.b.minX && x < c.b.maxX && z > c.b.minZ && z < c.b.maxZ && inRing(c.ring, x, z))) hit++;
  }
  if (hit || !all) return all ? hit / all : 0;
  const c = cs[0], m = c.ring.reduce((o, [x, z]) => [o[0] + x / c.ring.length, o[1] + z / c.ring.length], [0, 0]);
  return inRing(ring, m[0], m[1]) ? 1e-3 : 0;
}
