import type { XZ } from '../../../../core/data.ts';
import type { Gazetteer } from '../../packs/explore/gazetteer.ts';
import { isDark, LANTERN_REWARD } from '../../packs/explore/lantern.ts';
import { Attempts } from '../../play-world/explore/again.ts';
import { inWorld } from '../../play-world/explore/grounds.ts';
import { outingPlan, type Beat } from '../../packs/explore/outing.ts';
import type { Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { expose, forced } from './debug.ts';
import { layNight, remember, type Walk } from './layout.ts';
import { CLOSERS } from './nights.ts';
import { HOST, stageWalk, WalkRun } from './run.ts';

export { canWalk, isDark, LANTERN_REWARD, lanternHome } from '../../packs/explore/lantern.ts';
expose();
const attempts = new Attempts<{ walk: Walk; seed: number }>();

export function lanternPlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const ask = forced(), laid = attempts.lay(start, rng, `${ask.night}:${ask.deed}`, (r) => { const walk = layNight(G, start, r, ask); return walk && { walk, seed: r() }; });
  if (!laid) return null;
  const { walk, seed } = laid, last = walk.legs.length - 1;
  const beats: Beat<WalkRun>[] = [{ text: 'Wait for nightfall', enter() {}, tick: (o) => o.ready },
    ...walk.legs.map((l, i): Beat<WalkRun> => ({
      text: i === last ? 'Follow the fireflies to the great lantern' : 'Follow the fireflies to the next lantern',
      lore: l.stop.f?.lore ? [l.stop.f.lore] : undefined,
      enter(o) { o.s.step.progress = `${i}/${walk.legs.length}`; o.open(i); },
    }))];
  const plan = outingPlan(start, LANTERN_REWARD, beats, (s) => { if (!s.retried) remember(walk); return new WalkRun(s, walk, rngFrom(`walk${seed}`), n > 0, ask.style ?? 'wise'); }, { crowd: 0.4, traffic: 0.6 }, true);
  inWorld(plan, {
    key: 'explore:lantern', path: [start, ...walk.legs.map((l) => l.stop.g.at)], stage: (w) => stageWalk(w, walk, start, seed),
    veiled: (h) => !!h.ctx.services.env && !isDark(h.ctx.services.env.time),
    covered: (h) => { const env = h.ctx.services.env; if (env && !isDark(env.time)) env.setTime(21.5); },
  });
  plan.finale = [HOST, CLOSERS[Math.floor(seed * CLOSERS.length)]];
  return plan;
}
