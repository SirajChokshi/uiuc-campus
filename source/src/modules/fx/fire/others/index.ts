import { Props } from '../../../activities/packs/explore/props.ts';
import { Sprites } from '../../../homes/int-homes/play/sprites.ts';
import { Hero } from '../../../interiors/hero.ts';
import { Instances } from '../../../interiors/instances.ts';
import { Surfaces } from '../../../interiors/surfaces.ts';
import { fireOf } from '../api.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { watchFixtures, watchGlow } from './fixtures.ts';
import { clearIndoor, stepIndoor } from './indoor.ts';
import { clearLanterns, stepLanterns, watchLanterns } from './lanterns.ts';
import { stepTongues } from './light.ts';
import { watchCopies } from './models.ts';
import { FlameScan, watchAuthored } from './scan.ts';
import { SceneryFires } from './scenery.ts';
import { clearSteam, stepSteam, watchSteam } from './steam.ts';
import { shrinkPuffs } from './wisps.ts';

export { otherFire, type OtherAt, type OtherOpts } from './light.ts';
export { KINDS, otherLook, otherPatches, shapeOf, type OtherKind, type OtherSize } from './kinds.ts';
export { indoorFires } from './indoor.ts';
export { roadFlares } from './flares.ts';
export { crashSmoke, hoodSmoke, impactSmoke } from './puffs.ts';

export { emberPickup, gustEmbers } from './lanterns.ts';
export { hobSteam } from './steam.ts';

export const order = -10;

watchFixtures();
watchGlow(Surfaces.prototype);
watchCopies(Instances.prototype);
watchAuthored(Hero.prototype);
watchLanterns(Props.prototype);
watchSteam(Sprites.prototype);

export function createLayer(w: FireWorld): FireLayer {
  const scan = new FlameScan();
  let scenery: SceneryFires | null = null, layers: readonly FireLayer[] = [];
  return {
    step(dt) {
      const f = fireOf(w.ctx);
      if (!f) return;
      const scene = w.ctx.scene ?? w.root.parent ?? w.root;
      scenery ??= new SceneryFires();
      scan.step(scene, dt, w.indoors);
      stepIndoor(f, w, scene, dt);
      stepLanterns(f, scene, w.cam, dt);
      scenery.step(f, w, scene);
      stepSteam(f);
      stepTongues(w.time);
    },
    join(all) { layers = all; },
    sync() { shrinkPuffs(layers); },
    sweep() {},
    clear() { clearIndoor(); clearLanterns(); scenery?.clear(); clearSteam(); },
  };
}
