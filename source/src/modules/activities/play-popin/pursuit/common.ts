import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import { along } from '../../play-world/patrol/keeper.ts';
import type { CaseRun, Place, Scene, Suspect } from './contract.ts';

export const wayOut = (sc: Scene, place: Place = sc.spec.place, len = 700): Path | null => sc.routes.escape(place.stop.center, place.stop.yaw, sc.me, sc.spec.style, len, sc.rng, { toward: sc.sh.c.start.center });

export function placeOn(sc: Scene, path: Path | null, place: Place = sc.spec.place, who: 'main' | 'partner' = 'main', s = 0): Suspect | null {
  const spot = path ? sc.routes.laneOn(path, along(sc.sh, sc.routes, path, s, who)) : { at: place.stop.lane, yaw: place.stop.yaw };
  return sc.suspect(spot.at, spot.yaw, who);
}

export function plainChase(sc: Scene, begin: (s: Suspect) => void = (s) => sc.pursue(s)): CaseRun {
  let s: Suspect | null = null, on = false;
  const to: XZ = sc.spec.place.stop.center;
  return {
    start() {
      s = placeOn(sc, wayOut(sc));
      if (!s) { sc.finish({ caught: false, why: 'The driver slipped away' }); return; }
      sc.goal(`Find ${s.who.name} at ${sc.spec.place.name}`, to);
    },
    tick() {
      if (!s || on) return;
      sc.aim(s.at);
      if (dist(sc.me, s.at) < 75) { on = true; begin(s); }
    },
    hint: () => sc.spec.tip,
  };
}
