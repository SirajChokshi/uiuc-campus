import type { XZ } from '../../../../core/data.ts';
import type { Figure } from '../../packs/jobs/shift.ts';
import type { FinaleId } from '../../play-jobs/fire/chain/scripts.ts';
import { lower } from '../../play-jobs/fire/hard-play-firesweep/words.ts';
import type { Sim } from '../../play-jobs/fire/sim/sim.ts';

type Stake = 'hazard' | 'stakes' | 'spread' | 'surge';
const ABOUT: Record<FinaleId, { goal?: Stake; tip: Stake[] }[]> = {
  finals: [{ tip: ['spread'] }, { goal: 'hazard', tip: ['stakes', 'hazard'] }, { tip: ['surge'] }],
  dorm: [{ goal: 'spread', tip: ['spread'] }, { goal: 'hazard', tip: ['hazard'] }, { tip: ['spread'] }],
  rush: [{ tip: ['spread'] }, { goal: 'hazard', tip: ['hazard'] }, { goal: 'stakes', tip: ['stakes', 'spread'] }],
  gameday: [{ goal: 'spread', tip: ['spread'] }, { goal: 'hazard', tip: ['hazard'] }, { goal: 'surge', tip: ['surge'] }],
};
const MOP = 'Put out the remaining fires';

const actOf = (sim: Sim, i: number) => Number(sim.cells[i]?.spec.extra?.act ?? 0);

function creeping(sim: Sim, act: number) {
  const C = sim.cells;
  return sim.chains.some((k) => actOf(sim, k.row[0]) === act && k.row.some((i) => C[i]?.lit) && k.row.some((i) => C[i] && !C[i].burned));
}

export function open(sim: Sim, act: number, what: Stake, now = false): boolean {
  const C = sim.cells, mine = (i: number) => actOf(sim, i) === act;
  switch (what) {
    case 'hazard': return sim.hazards.some((h) => mine(h.source) && sim.heating(h));
    case 'stakes': return sim.stakes.some((s) => mine(s.at) && s.state === 'live' && !!C[s.at]?.lit);
    case 'surge': return sim.surges.some((g) => mine(g.at) && !!C[g.at]?.lit);
    case 'spread': return now ? sim.chains.some((k) => k.next >= 0) : creeping(sim, act);
    default: { const never: never = what; return never; }
  }
}

export function waveGoal(sim: Sim, id: FinaleId, act: number, goal: string) {
  const what = ABOUT[id][act]?.goal;
  if (!what || !sim.burning || open(sim, act, what)) return goal;
  return what === 'stakes' && open(sim, act, 'spread') ? 'Stop the fire spreading' : MOP;
}

const hazards = (sim: Sim, act: number) => sim.hazards.filter((h) => actOf(sim, h.source) === act && sim.heating(h));
const cooled = new WeakSet<object>();
export function noteCooled(sim: Sim, at: number) { for (const h of sim.hazards) if (h.at === at) cooled.add(h); }

export function waveTip(sim: Sim, id: FinaleId, act: number, tip: string): string | undefined {
  const about = ABOUT[id][act]?.tip ?? [];
  const hot = hazards(sim, act).find((h) => !cooled.has(h));
  const live = about.filter((w) => (w === 'hazard' ? !!hot : open(sim, act, w, true)));
  if (live.length === about.length) return tip;
  const name = (i: number) => lower(sim.cells[i].label);
  switch (live[0]) {
    case 'hazard': return `Cool the ${name(hot!.at)}`;
    case 'stakes': { const s = sim.stakes.find((q) => actOf(sim, q.at) === act && q.state === 'live'); return s && `Douse the ${name(s.at)} first`; }
    case 'spread': return 'Soak the smoking spot ahead to stop the spread';
    default: return undefined;
  }
}

export const spreadTip = (sim: Sim) => (open(sim, 0, 'spread', true) ? 'Soak the smoking spot ahead to stop the spread' : undefined);

export function cheerOff(fans: readonly Figure[], crew: XZ) {
  fans.forEach((f, n) => {
    f.callOff();
    f.after(0.3 + n * 0.3, () => {
      if (f.moving) return;
      f.face(crew); f.play(n ? 'clap' : 'cheer', 'cheer');
      f.after(6, () => { if (!f.moving) f.play('idle'); });
    });
  });
}
