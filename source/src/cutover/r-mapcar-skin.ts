import { T, float, vec3, mix, max, smoothstep, type N } from '../modules/render/tsl.ts';



const lum = (c: N): N => T.luminance(c);

export function daylight(irr: N, keep: N, cool: N, rose: N, w: N): N {
  const l = max(lum(irr), 1e-5).toVar();
  const c = vec3(irr).div(l).toVar();
  const lean = T.clamp(c.b.sub(c.r), -0.6, 0.8).toVar();
  const t = lean.mul(keep).mul(mix(float(0.5), float(1), smoothstep(-0.05, 0.05, lean))).add(cool).toVar();
  const hue = vec3(float(1).sub(t.mul(0.5)), float(1).sub(rose), float(1).add(t.mul(0.5)));
  return mix(irr, hue.div(lum(hue)).mul(l), w);
}
