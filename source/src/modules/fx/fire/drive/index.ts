import { fireOf } from '../api.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { applySources, clearSources } from './source.ts';

export { boostFlame } from './boost.ts';
export { ExhaustSmoke } from './exhaust.ts';
export { driveKind, type DriveKind } from './owners.ts';
export { TyreSmoke } from './tyres.ts';

export const order = -10;

export function createLayer(w: FireWorld): FireLayer {
  return {
    step() { applySources(w.fires); },
    sync() {},
    sweep() {},
    clear() { const s = fireOf(w.ctx); if (s) clearSources(s); },
  };
}
