import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';
import { Lineside, type Gear } from './lineside.ts';
import { Net, type Grade } from './net.ts';
import { jointBar, registerTies, type TieKind } from './ties.ts';
import { drawDiamond, drawTrack, drawTurnout } from './track.ts';

export interface RailPlan { net: Net; gear: Gear[] }

const TIES_OF: Record<Grade, TieKind[]> = { main: ['clip', 'clip2', 'concrete'], branch: ['spike', 'old'], siding: ['spike', 'old'], dead: ['old', 'spike'] };

export function planRail(p: InfraPlan): RailPlan | null {
  const M = p.M, net = new Net(M, true, p.took);
  if (!net.tracks.length) return null;
  const kinds = new Set<TieKind>();
  for (const t of net.tracks) {
    p.took.track.add(t.st); p.took.crossing.add(t.st);
    if (t.bare) p.took.fill.add(t.st);
    for (const k of TIES_OF[t.look.grade]) kinds.add(k);
    p.along(t.len, (s) => t.line.pt(s), 32, (o, s0, s1) => drawTrack(M, o, t, s0, s1));
  }
  for (const c of M.L.railX) p.took.crossing.add(c.st);
  if (p.quality !== 'low') {
    registerTies(p, kinds, net.tracks.some((t) => !t.look.welded));
    if (net.tracks.some((t) => t.look.welded)) p.proto('rail.splice', { reach: 50, build: (k) => jointBar(k, 6, true) });
  }
  for (const T of net.turnouts) p.add(T.x, T.z, (o) => drawTurnout(M, o, T));
  for (const D of net.diamonds) p.add(D.x, D.z, (o) => drawDiamond(M, o, D));
  return { net, gear: new Lineside(p, net).gear };
}

export const nets = new WeakMap<InfraPlan, Net>();

export const part: Part = {
  name: 'rail',
  layers: [
    { id: 'rail_head', key: 'steel', tile: 2, recolor: 0xb0b0b0, contrast: 0.05, rough: 0.36, metal: 0.85, vary: 0.1, age: 'none', bump: 0.1 },
    { id: 'rail_iron', key: 'steel', tile: 1, recolor: 0x533c30, contrast: 0.25, rough: 0.82, metal: 0, vary: 0.4, age: 'none', bump: 0.4 },
  ],
  plan(p) { const r = planRail(p); if (r) nets.set(p, r.net); },
};
