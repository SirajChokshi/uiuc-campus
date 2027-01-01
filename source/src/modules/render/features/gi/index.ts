import { defineFeature } from '../../features.ts';
import { T, vec3, type N } from '../../tsl.ts';
import { Palette } from './albedo.ts';
import { Field } from './field.ts';
import { drive, sunFor } from './light.ts';
import { Lookup } from './lookup.ts';
import { Recovery } from './recover.ts';

export default defineFeature({
  name: 'gi',
  order: 20,
  create(h) {
    const { ctx } = h;
    const pal = new Palette((key) => {
      const m = ctx.services.materials;
      if (!m?.resolve?.(key)) return null;
      const c = m.info(key).color;
      return [c.r, c.g, c.b];
    });
    const field = new Field(ctx.geo, ctx.data, pal, () => ctx.services.nature), look = new Lookup(field.atlas);
    h.shared.giMaps = { field, look };
    h.shared.skyVis = (p: N, n: N) => look.probe(p, n).hidden.oneMinus();
    const lent = { read: (p: N, n: N, irr: N, leaf: N) => look.read(p, n, irr, T.float(leaf).mul(0.4).oneMinus().toVar()), dim: look.dim, taken: (_b: N): boolean => false };
    h.shared.giField = lent;

    const back = new Recovery();
    return {
      solve(s) {
        const snow = h.env.snow ?? 0, k = 0.34 + 0.25 * snow;
        look.shade(1 - 0.55 * s.night, k * 1.03, k, k * (0.97 + 0.04 * snow));
      },
      preRender(f) {
        const c = ctx.camera.position;
        field.follow(c.x, c.z, sunFor(h), f.snap || h.capture, h.state.fast);
        look.follow(c.x, c.z);
        drive(h, field, look, (want) => back.step(want, f.dt, f.snap || h.capture));
      },
      ambient(b, model) {
        if (lent.taken(b)) return;
        const c = b.context;
        const leaf = c.lcProbe?.any ? c.lcProbe.any.leaf.mul(0.4).oneMinus().toVar() : b.material.leaf?.isNode ? b.material.leaf.mul(0.4).oneMinus().toVar() : null;
        const { light, hide } = look.read(vec3(c.lcProbe?.p ?? T.positionWorld).toVar(), vec3(c.lcProbe?.n ?? T.normalWorld).toVar(), c.irradiance, leaf);
        c.irradiance.assign(light);
        if (c.lcProbe) c.lcProbe.hide = hide;
        const dim = hide.mul(0.6).oneMinus();
        c.radiance.mulAssign(dim);
        model.clearcoatRadiance?.mulAssign(dim);
      },
    };
  },
});
