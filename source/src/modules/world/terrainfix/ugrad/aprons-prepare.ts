import type { AssetEntry } from '../../../../core/assets.ts';
import type { Bounds, WorldData, XZ } from '../../../../core/data.ts';
import { homeApproach, homeStands } from '../../../homes/approach.ts';
import { claimsOf } from '../../../sitecampus/claims.ts';
import { shapeOf, sitesFor } from '../../cuts/declare.ts';
import { heroGround, heroesInWorld } from '../../cuts/hero.ts';
import { replacedBy } from '../../models.ts';
import { Grid, bbox, dist, edgeDist, inRing } from '../../util.ts';
import type { Apron, WithAprons } from './aprons.ts';
import { APRONS } from './aprons-table.ts';

export function prepareAprons(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams, plan: readonly Apron[] = APRONS) {
  const skip = new Set((params.get('skip') ?? '').split(','));
  if (!data.manifest || data.manifest.fixture || !data.buildings || params.has('raw') || skip.has('world') || skip.has('buildings')) return;
  const all = [...(entries ?? [])], { list, heroes } = claimsOf(all, skip), taken = new Set<string>();
  for (const e of all) for (const id of replacedBy(e)) taken.add(id);
  const stands = homeStands(data), home = homeApproach(data);
  const cuts = sitesFor(data, [...all.filter((e) => e.category === 'homes' && e.extra?.ground && stands(e.id)), ...(skip.has('heroes') ? [] : heroesInWorld(data, all.filter((e) => e.category === 'heroes' && heroGround(e))))]);
  const kept = new Grid<{ r: XZ[]; b: Bounds }>(64);
  for (const r of [...list.map((c) => c.ring), ...cuts.flatMap((s) => s.cuts.map(shapeOf))]) if (r.length >= 3) { const b = bbox(r); kept.addB({ r, b }, b); }
  const byId = new Map(data.buildings.map((b) => [b.id, b]));
  (data as WithAprons).garageAprons = plan.filter(([id, door, , ring, more]) => {
    const b = byId.get(id);
    const need = more?.needs;
    if (!b || b.landmark || heroes.has(id) || taken.has(id) || (need && !b.entrances?.some((e) => e?.at && (e.kind === 'garage' || e.door === 'overhead') && dist(e.at, need) < 1.5) && !b.openings?.some((o) => o?.at && o.kind !== 'passage' && dist(o.at, need) < 1.5)) || (more?.site ? edgeDist(b.polygon, door[0], door[1]) > 8 : !b.entrances?.some((e) => e?.at && dist(e.at, door) < 1.5))) return false;
    let cx = 0, cz = 0;
    for (const [x, z] of ring) { cx += x / ring.length; cz += z / ring.length; }
    const o = bbox(ring), near = kept.box(o.minX, o.minZ, o.maxX, o.maxZ);
    const held = (x: number, z: number) => home(x, z, 1) || near.some(({ r, b: q }) => x > q.minX && x < q.maxX && z > q.minZ && z < q.maxZ && inRing(r, x, z));
    return !held(cx, cz) && !ring.some(([x, z]) => held(x, z));
  });
}
