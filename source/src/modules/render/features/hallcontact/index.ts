
import { HallContact } from '../../../interiors/rendering/contact/index.ts';
import type { SceneGraph } from '../../../interiors/rendering/contact/pass.ts';
import { BUDGETS } from '../../../interiors/rendering/contact/shape.ts';
import { defineFeature } from '../../features.ts';

export default defineFeature({
  name: 'hallcontact', order: 41, on: ['medium', 'high', 'ultra'],
  create(h) {
    const q = h.ctx.config.params.get('hallcontact'), B = BUDGETS[h.quality];
    if (!B || q === 'off' || q === '0') return null;
    let one: HallContact | null = null;
    return {
      pre(color, g) {
        if (!g.buf.indirect || !g.buf.normal || !h.shared.contactLayer) return color;
        one?.enter(null);
        h.shared.hallcontact = one = new HallContact(h.ctx, h, g as SceneGraph, h.shared.contactLayer, B);
        return color;
      },
      preRender() { one?.follow(); },
    };
  },
});
