import type { AssetEntry } from '../../../core/assets.ts';
import type { WorldData } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { GroundCut, GroundCuts } from '../api.ts';
import { withCreek } from '../creek/openings.ts';
import { openForExits } from '../hillclimb/walkin-dh-cuts.ts';
import type { Model } from '../model.ts';
import type { Barrier, Item } from '../props.ts';
import { homeStands } from '../../homes/approach.ts';
import { densify } from '../util.ts';
import { buildCuts } from './build.ts';
import { collideGroup, openGround } from './collide.ts';
import { sitesFor, type Declared } from './declare.ts';
import { heroGround, heroesInWorld, restoreHeroGrade } from './hero.ts';
import type { Cuts } from './plan.ts';

export function prepareCuts(ctx: Ctx): Declared[] | undefined {
  openForExits(ctx);
  const d: WorldData = ctx.data, stands = homeStands(d), homes: AssetEntry[] = [];
  for (const e of ctx.assets.find?.('homes') ?? []) if (e.extra?.ground && stands(e.id)) homes.push(e);
  if (!ctx.config.params?.get('skip')?.split(',').includes('heroes')) homes.push(...heroesInWorld(d, (ctx.assets.find?.('heroes') ?? []).filter(heroGround)));
  if (!homes.length) return undefined;
  const sites = sitesFor(d, homes);
  if (!sites.length) return undefined;
  restoreHeroGrade(d.terrain, sites.flatMap((s) => (s.id === s.owner ? s.cuts.map((c) => c.id) : [])));
  const drop = new Set(sites.flatMap((s) => s.drop ?? []));
  if (drop.size) {
    d.areas = d.areas.filter((a) => !drop.has(a.id)); ctx.geo.dropRoads(drop);
    if (d.props?.some((p) => drop.has(p?.id))) d.props = d.props.filter((p) => !drop.has(p?.id));
  }
  return sites;
}

export function serveCuts(ctx: Ctx, C: Cuts): GroundCuts {
  if (C.problems.length) console.info(`[world] cuts: ${C.problems.join('; ')}`);
  if (C.list.length) ctx.geo.openCuts((x, z) => C.floor(x, z));
  const list: GroundCut[] = C.list.map((c) => ({ id: c.id, site: c.site, kind: c.kind, polygon: c.ring, y: c.y, top: c.top, build: c.build, owner: c.owner }));
  return {
    list,
    at(x, z) { const h = C.at(x, z); return h && { cut: list[h.cut.n], y: h.y }; },
    clears: (x, z, m) => C.clears(x, z, m),
  };
}

export function collideCuts(ctx: Ctx, M: Model, C: Cuts) {
  if (!C.list.length) return;
  openGround(ctx.physics, ctx.data.terrain, withCreek(M, C));
  const groups = new Map<number, string>();
  for (const c of C.list) if (c.build === 'floor') groups.set(c.group, c.site);
  for (const [n, site] of groups) collideGroup(ctx.physics, buildCuts(C, n, M.t), site);
}

export const clearsItem = (C: Cuts, it: Item, half = 0) => C.clears(it.x, it.z, Math.min(1.5, 0.6 + half));
export const clearsBarrier = (C: Cuts, b: Barrier) => b.pts.length > 1 && densify(b.pts, 1).some(([x, z]) => C.clears(x, z, 1.2));
