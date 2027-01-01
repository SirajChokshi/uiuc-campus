import type { XZ } from '../../../core/data.ts';
import type { Routes } from '../cabby-core/parts.ts';
import type { Sites } from '../sites.ts';
import { Curbs } from './curbs.ts';
import { Hotspots } from './hotspots.ts';
import { Net } from './net.ts';
import { Paths } from './paths.ts';
import { Places } from './places.ts';
import { Planner } from './planner.ts';
import { Job, spend, type Steps } from './slices.ts';

const finite = (p: XZ) => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export function createRoutes(sites: Sites): Routes {
  let hot: Hotspots | undefined, netJob: Job<Net> | undefined, planJob: Job<Planner> | undefined, warming: Job<void> | undefined;
  const busy = () => (hot ??= new Hotspots(sites.data));
  const nets = () => {
    if (!netJob || netJob.failed) { const g = sites.graph('legal'); netJob = new Job(new Net(g, true).build(g)); }
    return netJob;
  };
  const network = () => nets().get();
  const paths = new Paths(network);
  function* build(): Steps<Planner> {
    const net = network(), curbs = new Curbs(sites, net);
    const places = yield* new Places(sites, net, curbs, true).build();
    yield;
    return new Planner(sites, net, busy(), paths, curbs, places);
  }
  const plans = () => (planJob && !planJob.failed ? planJob : (planJob = new Job(build())));
  function* warmUp(): Steps {
    busy();
    yield;
    while (!nets().step()) yield;
    if (network().empty) return;
    while (!plans().step()) yield;
    yield* plans().get().prepare(sites.spawn);
  }
  return {
    trip: (ask) => (network().empty ? null : plans().get().trip(ask)),
    metres: (a, b) => (finite(a) && finite(b) ? paths.metres(a, b) : 0),
    path: (a, b) => (finite(a) && finite(b) ? paths.path(a, b) : []),
    hotspots: (hour) => busy().at(hour).map((h) => ({ ...h, at: [h.at[0], h.at[1]] as XZ })),
    surge: (at, hour) => (finite(at) ? busy().surge(at, hour) : 1),
    warm: (budgetMs) => spend((warming ??= new Job(warmUp())), Math.max(0, budgetMs || 0) * 0.75),
  };
}
