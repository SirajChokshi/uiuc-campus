import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { NOISE } from '../../../texels.ts';
import type { NoiseAt } from '../../pack.ts';
import { FINISH } from './finish.ts';

const T: N = TSL;
const { If, float, vec2, vec3, mix, max, smoothstep, select } = T;

export interface JoineryShade { tag: N; uv: N; Ng: N; px: N; nz: N; tint: N; noise: NoiseAt; col: N; rough: N; metal: N; nrm: N; ao: N; aged: boolean }

export function shadeJoinery(g: JoineryShade) {
  If(g.tag.lessThan(FINISH.paint + 0.5).and(g.tag.greaterThan(FINISH.floor - 0.5)), () => {
    const { uv, px } = g;
    const bare = float(select(g.tag.lessThan(FINISH.paint - 0.5).and(g.tag.greaterThan(FINISH.floor + 0.5)), 1, 0)).toVar();
    const streak = g.noise(vec2(uv.y.mul(1.2), uv.x.mul(0.4)), T.log2(max(px.mul(NOISE * 0.6), 1))).b.sub(0.5).toVar();
    const soft = T.min(g.tint, vec3(0.78)), base = mix(vec3(T.luminance(soft)), soft, 0.85);
    const drift = g.aged ? g.nz.r.mul(0.06).add(0.95) : g.nz.r.mul(0.2).add(0.88);
    g.col.assign(base.mul(drift).mul(streak.mul(mix(0.08, 0.4, bare)).add(1)));
    g.rough.assign(mix(0.48, 0.68, bare).add(streak.mul(0.1)));
    g.metal.assign(0);
    g.ao.assign(1);
    g.nrm.assign(g.Ng);
    If(g.tag.lessThan(FINISH.stain - 0.5), () => {
      const c = uv.y.div(0.09).toVar(), f = T.fract(c), w = px.div(0.09).toVar();
      const seen = smoothstep(0.6, 0.15, w).toVar();
      const tone = T.fract(T.sin(T.floor(c).mul(12.9898)).mul(43758.5453)).sub(0.5);
      const hw = max(w.mul(0.6), 0.04);
      const joint = T.saturate(hw.sub(T.min(f, f.oneMinus())).div(max(w, 0.01)).add(0.5)).mul(float(0.05).div(hw).min(1)).mul(seen);
      g.col.mulAssign(tone.mul(0.1).mul(seen).add(1).mul(joint.mul(0.45).oneMinus()).mul(mix(0.97, 1, seen)));
      g.rough.assign(0.55);
    });
  });
}
