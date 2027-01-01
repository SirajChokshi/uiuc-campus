import type { XZ } from '../../../../core/data.ts';
import type { Gazetteer } from '../../packs/explore/gazetteer.ts';
import { outingPlan, type Beat } from '../../packs/explore/outing.ts';
import { Attempts } from '../../play-world/explore/again.ts';
import { inWorld } from '../../play-world/explore/grounds.ts';
import { TREASURE_REWARD } from '../../packs/explore/treasure.ts';
import type { Plan } from '../../plan.ts';
import { KINDS, layHunt, lengthOf, switches, type Site } from './layout.ts';
import { stageHunt, TreasureRun } from './run.ts';
import { GOAL, HOST } from './words.ts';

export { canDig, TREASURE_REWARD, treasureHome } from '../../packs/explore/treasure.ts';

const attempts = new Attempts<Site[]>();

export function treasurePlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const sw = switches(), sites = attempts.lay(start, rng, sw.kinds.join(), (r) => layHunt(G, start, r, sw.kinds));
  if (!sites) return null;
  const par = (lengthOf(start, sites) * 1.25) / 4.6 + 50;
  const beats: Beat<TreasureRun>[] = sites.map((s, i) => ({ text: GOAL[s.kind], enter(o) { o.s.step.progress = `${i}/${sites.length}`; o.begin(i); } }));
  const plan = outingPlan(start, TREASURE_REWARD, beats, (s) => new TreasureRun(s, G, sites, par, n > 0, sw));
  inWorld(plan, { key: 'explore:treasure', path: [start, ...sites.flatMap((s) => [s.posts[0], s.posts[1], s.at])], stage: (w) => stageHunt(w, sites) });
  plan.finale = [HOST, 'Textbook triangulation. My class could learn from you.'];
  return plan;
}

if (typeof window !== 'undefined') {
  const w = window as unknown as { treasure?: string; treasureDebug?: unknown; game?: { ctx?: { services: { activities?: { active?: unknown; abandon(): void; start(id: string): void } } } } };
  w.treasureDebug = {
    kinds: KINDS,
    start(what = '') {
      const A = w.game?.ctx?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      w.treasure = what;
      A.start('explore-treasure');
    },
  };
}
