import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Figure } from '../../packs/jobs/shift.ts';
import { RANGE } from '../../play-jobs/fire/api.ts';
import type { Sim } from '../../play-jobs/fire/sim/sim.ts';

const WON = 1;

export function keepWon(s: { time?: number }, sim: Sim) {
  if (s.time !== undefined && s.time < WON && sim.cells.length && sim.over) s.time = WON;
}

export function nearlyOut(sim: Sim) {
  let left = 0;
  for (const c of sim.cells) {
    if (c.pending || c.held) return false;
    if (c.lit && (left += sim.cost(c.i)) > 3) return false;
  }
  return true;
}

export const opens = (spraying: boolean, spots: readonly { i: number; dist: number }[], sim: Sim) =>
  spraying && spots.some((f) => f.dist <= RANGE && sim.targetable(f.i));

export const seekTap = (toTap: boolean, filling: boolean, here: XZ, hookup: XZ) => toTap && !filling && dist(here, hookup) >= 9;

export function settleDown(f: Figure, after = 6) {
  f.after(after, () => { if (!f.moving && (f.anim === 'cheer' || f.anim === 'clap')) f.play('idle'); });
}
