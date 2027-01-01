import { T, vec2, vec3, mix, max, min, smoothstep, type N } from '../../tsl.ts';

const RING = [[0.1, 0.08], [-0.12, 0.06], [0.05, -0.12], [-0.06, -0.1]];

export function mirrorChange(hit: N, at: N, aspect: N, mean: (st: N) => N, seen: N, F: N, kd: N): N {
  let sum: N = vec3(0);
  for (const [x, y] of RING) sum = sum.add(mean(at.add(vec2(x, y).mul(vec2(aspect, 1)))));
  const around = sum.mul(1 / RING.length).toVar();
  const level = max(T.luminance(around), 0.01).toVar();
  const tone = mix(vec3(level), around, 0.6);
  const k = T.luminance(F).toVar(), held = max(seen, 0).toVar();
  const strength = mix(T.float(3.2), 1.4, smoothstep(0.25, 0.5, k)).toVar();
  const contrast = hit.sub(tone).toVar();
  const swing = mix(vec3(T.luminance(contrast)), contrast, 0.6).mul(strength).toVar();
  const up = level.mul(strength), down = min(level.mul(strength).mul(0.6), T.luminance(held).mul(0.5).div(max(k, 0.02))).max(1e-3).toVar();
  const lifted = max(swing, 0), sunk = min(swing, 0);
  const ride = lifted.div(lifted.div(up).add(1)).add(sunk.div(T.float(1).sub(sunk.div(down))));
  const had = held.div(max(F, 0.04)).min(8).toVar();
  const swap = max(hit.mul(mix(1, T.luminance(had).div(level).clamp(0.7, 2), 0.5)).sub(had), had.mul(-0.6));
  return mix(ride, swap, smoothstep(0.55, 0.95, k.div(max(kd.add(k), 0.01))));
}
