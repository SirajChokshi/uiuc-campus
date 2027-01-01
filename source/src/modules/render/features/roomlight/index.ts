import { defineFeature } from '../../features.ts';
import { generatedFloor } from '../../interior.ts';
import { smooth } from '../../weather.ts';
import { L, type Field } from '../interior/bake.ts';
import { metered, moodOf } from '../interior/eye.ts';
import { beyond, beyondFixed, HOLD, leans } from './mood.ts';

const AROUND = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [2.5, 2.5], [-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5]];

export default defineFeature({
  name: 'roomlight',
  order: 29,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const I = h.shared.interior;
    if (!I) return null;
    let held = 0, sent = 0, last: Field | null = null;
    return {
      preRender(f) {
        const graded = metered(h.shared);
        const field: Field | null = I.active() ? I.field() : null;
        let want = 0;
        if (field) {
          const night = 1 - smooth(-0.16, 0.14, h.env.sunDirection.y), g = generatedFloor(h.ctx.scene);
          if (g) {
            const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), p = h.ctx.camera.position, dx = p.x - g.position.x, dz = p.z - g.position.z;
            const x = dx * c - dz * s, z = dx * s + dz * c;
            let here = field.roomAt(x, z);
            const q = h.ctx.services.player?.position;
            if (here < 0 && q) here = field.roomAt((q.x - g.position.x) * c - (q.z - g.position.z) * s, (q.x - g.position.x) * s + (q.z - g.position.z) * c);
            if (here >= 0) {
              let sum = 0, n = 0;
              if (night > 0) for (const [a, b] of AROUND) if (field.roomAt(x + a, z + b) === here) { sum += leans(field.read(L.day, 3, x + a, z + b)); n++; }
              const S = field.plan.rooms[here];
              const hold = n ? (HOLD * night * sum) / n : 0;
              want = graded ? beyond(hold, S.neutral ? 1 : S.level, moodOf(h.ctx.services.interiors)) : beyondFixed(hold, S.neutral ? 1 : S.level);
            }
          }
        }
        held = h.capture || f.snap || !field || field !== last ? want : held + (want - held) * (1 - Math.exp(-f.dt * 1.2));
        last = field;
        if (!graded) { I.expose(held); return; }
        if (Math.abs(held - sent) > 0.005 || (held === 0 && sent !== 0)) { sent = held; h.shared.exposure.bias('roomlight', held); }
      },
    };
  },
});
