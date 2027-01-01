import type { EnvService } from '../../api.ts';
import { defineFeature } from '../../features.ts';
import type { N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { HomeLampShape } from './shape.ts';

export default defineFeature({
  name: 'homelamps',
  order: 40,
  create(h) {
    const shape = h.lamps.shapeHomes((table) => new HomeLampShape(table));
    shape.wrap(h.lamps.node);
    const street: N = (h.lamps as N).optics;
    if (street) shape.claimed = (i) => {
      if (!street.on || !street.rows?.[street.base + i]) return;
      street.rows[i].set(0, 0, 0, 1); street.rows[street.base + i].set(1, 0, 0, 0);
    };
    const env = h.env as { -readonly [K in keyof EnvService]: EnvService[K] };
    env.openHomeLamps = () => (env.homeLamps = h.shared.homeLamps = shape);
    return {
      preRender: () => shape.fill(shape.list.length ? smooth(0.05, -0.03, h.env.sunDirection.y) : 0),
    };
  },
});
