import { T, float, vec2, mix, max, smoothstep, saturate, type N } from '../../tsl.ts';

const SINK = 0.45;

export const ownedMetal = (tag: N, metal: N, rough: N): N =>
  T.step(0.25, tag).mul(T.step(tag, 0.6)).mul(smoothstep(0.3, 0.7, metal)).mul(smoothstep(0.06, 0.16, rough));

export const ownedBlur = (rough: N): N => rough.mul(rough).mul(0.3);

export function ownedChange(seen: N, shown: N, F: N, hit: N, at: N, source: N, deepest: number): N {
  const lum = (c: N): N => T.luminance(c);
  const rec = max(seen, 0).toVar();
  const left = saturate(lum(max(shown, 0)).div(max(lum(rec), 1e-4)));
  const had = rec.mul(left).div(max(F, 0.04)).toVar();
  const level = max(lum(had), 1e-3).toVar();

  const mean = (q: N): N => { const v = source.sample(q).level(deepest).toVar(); return lum(v.rgb).div(max(v.a, 0.05)); };
  const around = max(mean(at).add(mean(mix(at, vec2(0.5), 0.5))).mul(0.5), 1e-3);
  const root = T.sqrt(level.div(around).clamp(0.6, 4)).toVar();
  const got = hit.mul(root.mul(T.sqrt(root))).toVar();
  const gotL = lum(got).toVar();

  const swing = gotL.div(level).sub(1).toVar();
  const rise = max(swing, 0).toVar(), sink = max(swing.negate(), 0).toVar();
  const gain = float(1).add(rise.div(rise.mul(0.25).add(1))).sub(sink.div(sink.div(SINK).add(1)));
  const now = had.mul(gain).toVar();
  const hue = got.div(max(gotL, 1e-3)).min(3);
  const tinted = mix(now, hue.mul(lum(now)), 0.5);
  return max(tinted, 0).sub(had);
}
