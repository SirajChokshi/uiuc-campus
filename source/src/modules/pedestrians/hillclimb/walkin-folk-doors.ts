
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { depthOf, sideOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Agent } from '../agent.ts';
import type { Door } from '../spots.ts';
import { simOf } from './walkin-folk-bodies.ts';

type Through = { live: Agent[]; mouths: WeakMap<Door, unknown>; drop(a: Agent): void; walkOn(a: Agent): void; exits(list: readonly Door[]): Door[]; comeOut(a: Agent, d: Door, later?: number): void };
type Thresholds = { threshold(d: Door): boolean };

export function shares(p: Passage, x: number, z: number) {
  const a = depthOf(p, x, z), s = Math.abs(sideOf(p, x, z));
  return (a > -2 && a < 8 && s < Math.max(2.5, p.width / 2 + 1.5)) || Math.hypot(x - p.door[0], z - p.door[1]) < 2.5;
}

export function clearDoorway(ctx: Ctx, busy: () => readonly Passage[], H = new Hooks()) {
  const sim = simOf(ctx), D = sim?.classChange?.doors;
  if (!sim || !D) return null;
  const T = D.through as unknown as Through, S = sim as unknown as Thresholds;
  const taken = (x: number, z: number) => { const l = busy(); for (let i = 0; i < l.length; i++) if (shares(l[i], x, z)) return true; return false; };

  const opens = D.opens.bind(D), takes = D.takes.bind(D), goIn = D.goIn.bind(D);
  H.put(D, 'opens', (d, margin) => !taken(d.x, d.z) && opens(d, margin));
  H.put(D, 'takes', (a, d) => !taken(d.x, d.z) && takes(a, d));
  H.put(D, 'goIn', (a, goal) => {
    if (goal && !a.mind?.rider && taken(goal.x, goal.z)) { T.walkOn(a); return; }
    goIn(a, goal);
  });
  const exits = T.exits.bind(T);
  H.put(T, 'exits', (list) => exits(busy().length ? list.filter((d) => !taken(d.x, d.z)) : list));
  const threshold = S.threshold.bind(sim);
  H.put(S, 'threshold', (d) => !(sim.focus.inside && d.building?.id === sim.focus.inside) && threshold(d));

  let t = 0;
  return {
    tick(dt: number) {
      if ((t -= dt) > 0 || !busy().length) return;
      t = 0.2;
      for (const a of [...T.live]) {
        const q = a.passage;
        if (!a.alive || !q || !taken(q.x, q.z)) continue;
        if (q.out) { if (q.alpha <= 0) sim.remove(a); }
        else if (q.t <= 0 && q.alpha >= 1) { T.drop(a); T.walkOn(a); }
      }
      for (const a of sim.agents) {
        const g = a.goal;
        if (g && g.then === 'door' && !a.passage && !a.mind?.rider && a.state === 'walk' && a.dist < 30 && taken(g.x, g.z)) T.walkOn(a);
      }
    },
  };
}
