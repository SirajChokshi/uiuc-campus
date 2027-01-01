import { T, vec2, vec3, mix, max, smoothstep, type N } from '../../tsl.ts';

const STAND_IN = 0.3;
const SINK = 0.55;

export const ownedSheen = (tag: N, metal: N): N => T.step(0.25, tag).mul(T.step(tag, 0.6)).mul(smoothstep(0.3, 0.7, metal).oneMinus());

export const sheenShows = (rough: N, up: N): N => {
  const from = mix(0.15, 0.42, smoothstep(0.8, 0.95, up)).toVar();
  return smoothstep(from, from.add(0.14), rough).oneMinus();
};

export function sheenChange(seen: N, albedo: N, F: N, hit: N, at: N, source: N, deepest: number): N {
  const lum = (c: N): N => T.luminance(c);
  const f = lum(F).toVar();
  const falls = lum(max(seen, 0)).div(max(lum(albedo).mul(f.oneMinus()).add(f.mul(STAND_IN)), 0.08));
  const level = max(falls.mul(STAND_IN), 1e-3).toVar();

  const mean = (q: N): N => { const v = source.sample(q).level(deepest).toVar(); return v.rgb.div(max(v.a, 0.05)); };
  const around = mean(at).add(mean(mix(at, vec2(0.5), 0.5))).mul(0.5).toVar();
  const aroundL = max(lum(around), 1e-3).toVar();
  const ref = T.sqrt(T.sqrt(aroundL.mul(level)).mul(aroundL)).clamp(level.mul(0.4), level.mul(2.5)).toVar();

  const hitL = lum(hit).toVar(), swing = hitL.div(ref).sub(1).toVar();
  const rise = max(swing, 0).toVar(), sink = max(swing.negate(), 0).toVar();
  const gain = rise.div(rise.div(6).add(1)).sub(sink.div(sink.div(SINK).add(1)));
  const hue = hit.sub(hitL).sub(around.sub(aroundL).mul(hitL.div(aroundL))).div(ref).clamp(-1, 2);
  return vec3(gain).add(hue.mul(0.3)).mul(level.mul(1.8));
}
