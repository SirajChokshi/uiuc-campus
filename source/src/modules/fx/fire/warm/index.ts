import type { FireLayer, FireWorld } from '../layer.ts';
import { FireWarm } from './warm.ts';

export const order = 1000;

export function createLayer(w: FireWorld): FireLayer {
  const warm = new FireWarm(w);
  const layer: FireLayer & { warm: FireWarm } = {
    warm,
    join: (layers) => warm.join(layers, layer),
    prepare: () => warm.prepare(),
    step() {},
    sync: () => warm.sync(),
    clear() {},
  };
  return layer;
}
