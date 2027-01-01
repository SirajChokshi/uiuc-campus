import { afterPlanning } from '../../hillclimb/mem-wsub.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';
import { filePoles, planPoles, type Distribution } from './poles.ts';
import { Grounds } from './site.ts';
import { fileMains, rigMains, surveyMains, type Mains } from './towers.ts';
import { fileYard, findYards, layoutYard, type Yard } from './yard.ts';

export interface Grid { G: Grounds; yards: Yard[]; mains: Mains; dist: Distribution }
export const GRIDS = new WeakMap<InfraPlan, Grid>();
afterPlanning<InfraPlan>((p) => GRIDS.get(p)?.G.forget());

export const part: Part = {
  name: 'power',
  layers: [
    { id: 'polewood', scans: ['mat_bark_tree'], key: 'wood', tile: 1.2, recolor: 0x6e5a47, contrast: 0.6, rough: 0.88, vary: 0.5, age: 'grime', bump: 1.2 },
    { id: 'yards', scans: ['infra_mat_ballast', 'mat_gravel'], key: 'gravel', tile: 3, recolor: 0xd0d0d0, contrast: 1, rough: 0.93, vary: 0.9, loose: true, age: 'none', bump: 1.5 },
  ],
  plan(p) {
    const G = new Grounds(p), yards = findYards(G), mains = surveyMains(G, yards);
    for (const it of p.M.F.items) if (!it.fixed && (it.wires || (it.src && mains.used.has(it.src.id)))) p.take(it, 'drop');
    for (const y of yards) layoutYard(G, y);
    rigMains(G, mains);
    for (const l of p.M.F.spans.values()) for (const s of l) if (s.a.wires && s.b.wires) p.took.span.add(s);
    for (const y of yards) fileYard(G, y);
    fileMains(G, mains);
    const dist = planPoles(G, yards, mains.used);
    filePoles(G, dist);
    GRIDS.set(p, { G, yards, mains, dist });
  },
};
