import type { AssetEntry } from '../../../../core/assets.ts';
import type { Built } from '../../../nature/built.ts';
import type { DressArgs } from '../../../nature/roadside.ts';
import { planOf } from '../../infra/build.ts';
import type { Model } from '../../model.ts';
import { CrownClearer, type Settled } from './clear-crowns.ts';
import { headsOf, surroundingsOf, type Lights } from './open-air.ts';

interface Game { ctx: { assets: { get(id: string): AssetEntry | undefined } }; plans: Record<string, unknown>; args: DressArgs }

export function clearCrowns(game: Game, built: Built, r: Settled & { rows?: unknown[] }, within: (x: number, z: number) => boolean, footing?: { seat(x: number, z: number, y: number): number }) {
  const M = game.plans.world as Model | undefined;
  if (!M) return { line: '', tally: null, rows: [] };
  const took = planOf(M)?.took;
  const heads = headsOf(M.F.items, (id) => game.ctx.assets.get(id), game.plans.furniture as Lights | undefined, (it) => !!took && (took.cleared.has(it) || took.hidden.has(it)));
  const g = game.args.ground, C = new CrownClearer(game.args, built, surroundingsOf(M, heads), footing ? (x, z) => footing.seat(x, z, g(x, z)) : g);
  C.run(r, within);
  const t = C.tally;
  return { tally: t, rows: C.rows, line: `treeclear crowns: ${t.walks} over walks, ${t.heads} on lamps or signs, ${t.stretched} stretched; ${t.raised} raised, ${t.pruned} pruned, ${t.swapped} swapped, ${t.retyped} retyped, ${t.moved} moved, ${t.dropped} dropped, ${t.eased} eased, ${t.left} left` };
}
