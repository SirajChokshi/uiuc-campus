import type { Ctx } from '../core/types.ts';
import type { AlleyFurniture, TreeGrates, WorldService } from '../modules/world/api.ts';
import { baked, cut, type Any, type StandIn } from './api.ts';
import { NAMES, unpackGround, type Ground } from './ground-baked.ts';
import { hider, propKey } from './hide.ts';
import { BakedBreakables, type BakedPiece } from './ground-breakables.ts';
import { unpackExtras } from './ground-extras.ts';
import { looseGoals, watchFixtures, type Goals } from './ground-goals.ts';
import { editMap, holdRacks } from './ground-map.ts';
import { unzip } from './ground-zip.ts';
import { conceal } from './questworld.ts';
import { givePanels } from './smash-fences.ts';

function count(name: string) { const m = (cut.notes.missing ??= {}), key = `world.${name}`; m[key] = (m[key] ?? 0) + 1; }
const missing = <T>(name: string, answer: () => T): ((...a: Any[]) => T) => () => { count(name); return answer(); };

export function groundService(g: Ground, world: Any = {}): WorldService {
  for (const k of NAMES) if (g[k] !== undefined) world[k] = g[k];
  world.route ??= missing('route', () => []);
  world.streetName ??= missing('streetName', () => undefined);
  world.signal ??= missing('signal', () => 'none');
  const none: readonly never[] = [], alleys: AlleyFurniture = { fences: [], taken: [], bins: [] };
  world.structures = [];
  Object.defineProperty(world, 'patches', { enumerable: true, configurable: true, get: missing('patches', () => none) });
  world.treeless = missing('treeless', () => false);
  world.sunk = missing('sunk', () => 0);
  world.dressGround = missing('dressGround', () => undefined);
  world.lendBins = missing('lendBins', () => undefined);
  world.alleys = missing('alleys', () => alleys);
  world.grates = { spot: missing('grates', () => null), claim: missing('grates', () => undefined), has: missing('grates', () => false) } satisfies TreeGrates;
  return world;
}

let loose: BakedBreakables | undefined, goals: Goals | undefined, fixtures: ReturnType<typeof watchFixtures> | undefined;

export const ground: Record<string, StandIn> = {
  world: {
    async init(ctx: Ctx) {
      const world: Any = ((ctx.services as Any).world ??= {});
      const t0 = performance.now();
      const load = async (f: string) => unzip(await (await baked(ctx, `ground/${f}`)).arrayBuffer());
      const [buf, more] = await Promise.all([load('ground.bin'), load('extras.bin')]);
      const g = unpackGround(buf), x = unpackExtras(new Uint8Array(more));
      editMap(ctx.data, ctx.geo, x.map);
      holdRacks(g.walkways, x.racks);
      groundService(g, world);
      ctx.geo.openCuts(g.floorAt);
      world.breakables = loose = new BakedBreakables(ctx, x.pieces, x.alike);
      givePanels(x.pieces);
      loose.take = (p) => { const l = hider()?.carry(propKey(p), p) ?? null; return l && p.box ? { view: l.view, restore: l.restore } : l; };
      loose.conceal = conceal;
      goals = looseGoals(ctx, x.goals, (px, pz) => g.surface.t.at(px, pz), (px, py, pz) => loose!.seen(px, py, pz));
      if (x.fixtures.length) fixtures = watchFixtures(ctx.physics, x.fixtures, (f, off) => { if (f.key) hider()?.hide(propKey({ id: f.key }), off); });
      cut.notes.ground = { ms: Math.round(performance.now() - t0), mb: +(g.bytes / 1e6).toFixed(1), breakables: x.pieces.length, racks: x.racks.length, goals: x.goals.length };
    },
    update(dt, ctx) { const p = ctx.services.player?.position ?? ctx.chunks.focus; goals?.update(p.x, p.z); loose?.update(dt, p.x, p.z); },
    lateUpdate(_dt, ctx) { fixtures?.(ctx.services.activities); },
  },
};
