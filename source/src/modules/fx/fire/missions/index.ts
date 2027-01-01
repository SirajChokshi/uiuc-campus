import { fireOf, type FireService } from '../api.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { clearMissions, driveMissions, emberLayer, overFire, startMission, stepMissions, type MissionBurn, type MissionFire } from './burn.ts';

export { heatOf, spreadOf, type MissionBurn, type MissionFire } from './burn.ts';
export { FORMS, formPatches, type MissionForm } from './forms.ts';

export function missionFire(fire: FireService, m: MissionFire): MissionBurn {
  return startMission(fire, m);
}

export const order = -10;

export function createLayer(w: FireWorld): FireLayer {
  return {
    join(layers) {
      const f = fireOf(w.ctx), e = layers.find((l) => l.burst && l.meshes?.some((m) => m.name.includes('ember')));
      if (!f) return;
      driveMissions(f);
      emberLayer(f, e && ((at, o) => e.burst!(at, o, w)));
      overFire(f, Math.max(0, ...layers.flatMap((l) => l.meshes ?? []).map((m) => m.renderOrder)) + 1);
    },
    step(dt) { const f = fireOf(w.ctx); if (f) stepMissions(f, dt); },
    sync() {},
    sweep() {},
    clear() { const f = fireOf(w.ctx); if (f) clearMissions(f); },
  };
}
