import type { EnvService } from '../../api.ts';
import { defineFeature } from '../../features.ts';
import { KeptLamps } from '../../lightpop/kept.ts';

export default defineFeature({
  name: 'keptlamps',
  order: 41,
  create(h) {
    const kept = new KeptLamps(h.lamps);
    (h.env as EnvService).keepLampsOn = (meshes, lamps) => kept.keep(meshes, lamps);
    h.shared.keptLamps = kept;
    return {
      ambientFinal: (b, model) => kept.light(b, model),
      preRender: (f) => kept.fill(h.ctx.camera.position, f.snap || h.capture),
    };
  },
});
