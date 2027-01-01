import type { FixedLamp, FixedLamps, FixedLampUse, HomeLamps } from '../api.ts';
import type { LampPool } from '../lamps.ts';
import { eased, easedAt } from '../nearfalloff.ts';
import { T, If, vec3, vec4, max, mix, saturate, type N } from '../tsl.ts';

export function falloff(d2: number, range: number, knee: number) {
  if (d2 >= range * range) return 0;
  const q = d2 / (range * range), w = 1 - q * q;
  return (w * w) / Math.max(easedAt(d2, knee), 0.6);
}

export function fixedLamps(pool: LampPool, level: () => number, homes: () => HomeLamps | undefined): FixedLamps {
  const src = pool.fixed(), one: FixedLamp = { x: 0, y: 0, z: 0, range: 1, r: 0, g: 0, b: 0, knee: 0 };
  return {
    level,
    revision: src.revision,
    falloff,
    around(to, r, each) {
      const shaped = homes();
      src.around(to.x, to.z, r, (l) => {
        const dx = to.x - l.x, dy = to.y - l.y, dz = to.z - l.z;
        const k = src.power(l) * (shaped?.at(l.x, l.y, l.z)?.gain(dx, dy, dz) ?? 1);
        one.x = l.x; one.y = l.y; one.z = l.z; one.range = l.range; one.knee = src.knee(l);
        one.r = l.color.r * k; one.g = l.color.g * k; one.b = l.color.b * k;
        each(one);
      });
    },
    replace(use: (model: object) => FixedLampUse | null) {
      const node = pool.node, setup = node.setup.bind(node);
      node.setup = (b: N) => {
        const { lightingModel: model, reflectedLight } = b.context, u = model && use(model);
        if (!u) return setup(b);
        const diff = reflectedLight.directDiffuse, surf = b.context.positionView || T.positionView;
        const w = T.float(u.weight).toVar('fixedShare');
        If(w.lessThan(0.999), () => {
          const before = vec3(diff).toVar();
          setup(b);
          diff.assign(mix(diff, before, w));
        });
        If(w.greaterThan(0.001), () => {
          const sum = vec3(0).toVar('fixedDiffuse'), spec = vec3(0).toVar('fixedSpecular');
          u.each((at: N, color: N) => {
            const v = T.cameraViewMatrix.mul(vec4(at.xyz, 1)).xyz.sub(surf).toVar(), d2 = T.dot(v, v).toVar();
            If(d2.lessThan(at.w.mul(at.w)), () => {
              const d = T.sqrt(d2).toVar(), c = vec4(color).toVar();
              const fall = saturate(d.div(at.w).pow(4).oneMinus());
              const att = fall.mul(fall).div(max(eased(d2, max(c.w, 0)), 0.6));
              model.direct({ lightDirection: v.div(max(d, 1e-3)).toVar(), lightColor: c.xyz.mul(att).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: sum, directSpecular: spec } }, b);
            });
          });
          diff.addAssign(sum.mul(w));
        });
        return undefined;
      };
    },
  };
}
