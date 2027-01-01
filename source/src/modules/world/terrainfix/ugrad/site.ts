
import type { AssetEntry } from '../../../../core/assets.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { shapeOf, type Declared } from '../../cuts/declare.ts';

export const SITE = 'ugrad-standin', COURT = 'ugrad-standin-court';
const HERO = 'hero_underground_library', HOST = 'osm:way/137475336', PLAZA = 'osm:way/898048146';

export const BOX = [-9.2, 299, 12.4, 320.6] as const;
export const FLOOR = -3, RIM = 6.8, RAIL = 1.1;
export const CENTRE: XZ = [(BOX[0] + BOX[2]) / 2, (BOX[1] + BOX[3]) / 2];
export const ring = (grow = 0): XZ[] => {
  const [x0, z0, x1, z1] = [BOX[0] - grow, BOX[1] - grow, BOX[2] + grow, BOX[3] + grow];
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
};

const LEVEL = [-34, 286, 18, 338];
export const MEET: XZ = [1.6, 287];

const OUTLINE: XZ[] = [
  [-19.6, 269.2], [21.5, 269.2], [21.5, 277], [25.1, 277], [25.1, 294.4], [44.5, 294.4], [44.5, 320], [25.1, 320],
  [25.1, 342.7], [12, 342.7], [12, 352], [-10.3, 352], [-10.3, 342.7], [-23.1, 342.7], [-23.1, 322.2], [-44.3, 322.2],
  [-44.3, 294.4], [-23.1, 294.4], [-23.1, 277], [-19.6, 277],
];

const DROP = new Set([
  'osm:way/1206979602', 'osm:relation/12219435#0', 'osm:relation/12219435#1',
  'osm:way/560790542', 'osm:way/560790543', 'osm:way/560790545', 'osm:way/560782695',
  'osm:way/562578201#1', 'osm:way/562578201#2', 'osm:way/643461207#0', 'osm:way/643461208#0', 'osm:way/643461209#0',
  'link:walk7', 'link:walk39',
]);

const near = (x: number, z: number, m: number) => x > BOX[0] - m && x < BOX[2] + m && z > BOX[1] - m && z < BOX[3] + m;

function taken(heroes: readonly AssetEntry[], sites: readonly Declared[]) {
  if (heroes.some((e) => e.id === HERO || [(e.extra?.hero as { buildings?: unknown } | undefined)?.buildings].flat().includes(HOST))) return true;
  return sites.some((s) => s.cuts.some((c) => c.id?.startsWith('ugrad') || shapeOf(c).some(([x, z]) => near(x, z, 30))));
}

export function withStandIn(ctx: Pick<Ctx, 'data' | 'geo' | 'assets' | 'config'>, sites: Declared[] | undefined): Declared[] | undefined {
  const d = ctx.data, t = d.terrain;
  if (!d.manifest || d.manifest.fixture || !d.areas?.some((a) => a.id === PLAZA) || !d.buildings?.some((b) => b.id === HOST)) return sites;
  const heroes = ctx.config.params?.get('skip')?.split(',').includes('heroes') ? [] : ctx.assets.find?.('heroes') ?? [];
  if (taken(heroes, sites ?? [])) return sites;

  for (let r = Math.ceil((LEVEL[1] - t.minZ) / t.cell); r < t.rows && t.minZ + r * t.cell <= LEVEL[3]; r++)
    for (let c = Math.ceil((LEVEL[0] - t.minX) / t.cell); c < t.cols && t.minX + c * t.cell <= LEVEL[2]; c++) t.heights[r * t.cols + c] = RIM;

  d.areas = d.areas.filter((a) => !DROP.has(a.id)).map((a) => (a.id === PLAZA ? { ...a, polygon: [OUTLINE] } : a));
  ctx.geo.dropRoads(DROP);
  const edge = ring();
  d.props = [...(d.props ?? []).filter((p) => !(p?.at && near(p.at[0], p.at[1], 0))), { id: `${COURT}:rail`, kind: 'fence', at: edge[0], points: [...edge, edge[0]], height: RAIL }];
  for (const p of [...(d.places ?? []), ...(d.flavor ?? [])]) if (p.at && near(p.at[0], p.at[1], 3)) p.at = [...MEET];

  return [...(sites ?? []), { id: SITE, cuts: [{ id: COURT, kind: 'pit', polygon: ring(), y: FLOOR, build: 'model', surface: 'brick' }] }];
}
