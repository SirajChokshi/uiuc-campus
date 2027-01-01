import type { AssetEntry } from '../../../../core/assets.ts';
import { groundsOf } from '../../../../core/building-grounds.ts';
import type { Bounds, WorldData, XZ } from '../../../../core/data.ts';
import { homeApproach } from '../../../homes/approach.ts';
import { claimsOf } from '../../../sitecampus/claims.ts';
import { replacedBy } from '../../models.ts';
import { Grid, bbox, edgeDist, inRing, lerp } from '../../util.ts';
import { fillRing, pairs, spot, type FillPlan, type WithFills } from './fills.ts';
import { FILLS, UNDER } from './fills-table.ts';

export function heldGround(data: WorldData, entries: Iterable<AssetEntry> | undefined, skip: Set<string>) {
  const all = [...(entries ?? [])], { list, heroes } = claimsOf(all, skip), taken = new Set<string>(heroes.keys());
  for (const e of all) for (const id of replacedBy(e)) taken.add(id);
  const home = homeApproach(data), G = groundsOf(data), kept = new Grid<{ r: XZ[]; b: Bounds }>(64);
  for (const r of [...list.map((c) => c.ring), ...(G?.covers ?? []).map((c) => c.ring), ...(G?.clearings ?? []).map((c) => c.ring)]) if (r.length >= 3) { const b = bbox(r); kept.addB({ r, b }, b); }
  for (const id of G?.reports.map((r) => r.building) ?? []) taken.add(id);
  const at = (x: number, z: number) => home(x, z, 1) || !!G?.homeAt(x, z) || kept.at(x, z).some(({ r, b }) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && inRing(r, x, z));
  const held = (r: XZ[]) => {
    let cx = 0, cz = 0;
    for (const [x, z] of r) { cx += x / r.length; cz += z / r.length; }
    return at(cx, cz) || r.some(([x, z]) => at(lerp(x, cx, 0.1), lerp(z, cz, 0.1)));
  };
  return { taken, held, at };
}

export function prepareFills(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams, plan: FillPlan = { fills: FILLS, under: UNDER }) {
  const skip = new Set((params.get('skip') ?? '').split(','));
  if (!data.manifest || data.manifest.fixture || !data.buildings || params.has('raw') || skip.has('world')) return;
  const { taken, held } = heldGround(data, entries, skip), byId = new Map(data.buildings.map((b) => [b.id, b]));
  const host = (id: string) => { const b = byId.get(id); return b && !b.landmark && !taken.has(id) && b.polygon?.[0]?.length >= 3 ? b : undefined; };
  (data as WithFills).wallFills = {
    fills: plan.fills.filter((f) => {
      const b = host(f[0]), r = f[6];
      return !!b && edgeDist(b.polygon, ...spot(f, (r[0] + r[r.length - 3]) / 2, 0)) < 0.6 && !held(fillRing(f));
    }),
    under: plan.under.filter(([id, , r]) => !!host(id) && !held(pairs(r))),
  };
}
