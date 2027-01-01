
import type { AssetEntry } from '../../core/assets.ts';
import type { Area, WorldData, XZ } from '../../core/data.ts';
import { readSpec } from '../heroes/budget.ts';
import { outlineOf, treatmentsOf } from './grounds.ts';
import { HERO_WALKS, type HeroWalk } from './hero-walks-known.ts';
import { carry } from './sitecampus.ts';
import { bbox, dist, inRing } from './util.ts';

const SAME = 1;

const lay = (id: string, ring: XZ[]): Area => carry(id, [ring], 'sidewalk', 2);

function asked(raw: unknown, [ox, , oz]: number[]): XZ[][] {
  return treatmentsOf(raw).flatMap((t) => {
    const g = t as { kind?: string; polygon?: XZ[] };
    if (g.kind !== 'grade' || !Array.isArray(g.polygon)) return [];
    const r = outlineOf({ polygon: g.polygon.filter((p) => Array.isArray(p)).map(([x, z]): XZ => [ox + x, oz + z]) });
    return r.length > 2 ? [r] : [];
  });
}

export function heroWalks(data: WorldData, entries: Iterable<AssetEntry>, table: Record<string, HeroWalk[]> = HERO_WALKS): Area[] {
  const out: Area[] = [];
  let known: Set<string> | undefined;
  for (const e of entries) {
    const walks = e?.category === 'heroes' ? table[e.id] : undefined;
    if (!Array.isArray(walks)) continue;
    const spec = readSpec(e.extra?.hero, () => {});
    if (!spec?.doors?.length) continue;
    known ??= new Set((data.buildings ?? []).map((b) => b?.id));
    if (!spec.buildings?.some((id) => known!.has(id))) continue;
    const [ox, , oz] = spec.origin, doors = spec.doors.map((d): XZ => [ox + d.at[0], oz + d.at[d.at.length - 1]]);
    const own = asked((e.extra!.hero as { ground?: unknown }).ground, spec.origin);
    walks.forEach((w, i) => {
      if (!doors.some((d) => dist(d, w.door) < SAME)) return;
      const ring = outlineOf('ring' in w ? { polygon: w.ring } : { path: w.path, width: w.width });
      if (ring.length < 3) return;
      const b = bbox(ring), mid: XZ = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
      if (own.some((r) => inRing(r, ...mid))) return;
      out.push(lay(`herowalk:${e.id}/${i}`, ring));
    });
  }
  return out;
}

export function prepareHeroWalks(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  if (!entries || data.manifest?.fixture || params.has('raw') || params.get('skip')?.split(',').includes('heroes')) return;
  const laid = heroWalks(data, entries);
  if (laid.length) data.areas = [...(data.areas ?? []), ...laid];
}
