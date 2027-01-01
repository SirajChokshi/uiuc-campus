
import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import type { TimberIn } from '../save-tex/timber-shade.ts';
import { FIELD, SEED_STEP, SIZE0, SIZE_STEP, TAG_BASE, TAG_SPAN, TURNS, type Field } from '../save-tex/timber-tag.ts';
import { SHEEN_BACK } from '../save-tex/timber-look.ts';
import { SLAT, SLAT_KIND, SLAT_LOSS } from './slats.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, mix, max, min, abs, fract, floor, smoothstep, saturate, dot, normalize } = T;

const hash2 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};
const pulses = (x: N, d: number): N => floor(x).mul(d).add(min(fract(x), d));
const train = (x: N, d: number, f: N): N => saturate(pulses(x.add(f.mul(0.5)), d).sub(pulses(x.sub(f.mul(0.5)), d)).div(f));

export const isSlat = (tag: N): N => int(tag.negate().sub(TAG_BASE).add(0.5)).bitAnd(int((1 << FIELD.kind[1]) - 1)).equal(int(SLAT_KIND));

export function shadeSlats(g: TimberIn) {
  If(g.tag.lessThan(0.5 - TAG_BASE).and(g.tag.greaterThan(0.5 - TAG_BASE - TAG_SPAN)).and(isSlat(g.tag)), () => {
    const code = int(g.tag.negate().sub(TAG_BASE).add(0.5)).toVar();
    const field = (k: Field): N => float(code.shiftRight(int(FIELD[k][0])).bitAnd(int((1 << FIELD[k][1]) - 1)));
    const turn = field('turn').mul(Math.PI / TURNS).toVar();
    const size = field('size').mul(SIZE_STEP).add(SIZE0).toVar();
    const fu = abs(g.dux.x).add(abs(g.duy.x)).max(5e-4).toVar();
    const seed = floor(g.uv.y.div(SEED_STEP)).toVar(), v = g.uv.y.sub(seed.mul(SEED_STEP));

    const soft = min(g.tint, vec3(0.78)).toVar();
    const plain = mix(vec3(T.luminance(soft)), soft, 0.85).mul(g.nz.r.mul(0.08).add(0.94)).toVar();
    const texel = T.luminance(g.tx.rgb.mul(g.tx.rgb).mul(2.5));
    const kept = T.luminance(g.col).div(T.luminance(plain).mul(texel).max(1e-4)).clamp(0.5, 1.2);

    const x = g.uv.x.div(size).toVar(), i = floor(x).toVar(), f = x.sub(i).toVar();
    const ff = max(fu.div(size).mul(1.2), 0.004).toVar();
    const seen = smoothstep(0.7, 0.3, ff).toVar();
    const gap = train(x.add(SLAT.gap / 2), SLAT.gap, ff).toVar();
    const lip = train(x.add(SLAT.lip / 2), SLAT.lip, max(ff, 0.06));
    const flank = 0.1, edge = SLAT.gap / 2;
    const tilt = train(x.add(edge + flank), flank, ff).sub(train(x.sub(edge), flank, ff)).mul(SLAT.tilt).mul(seen);

    const h1 = hash2(vec2(i, seed.add(3.7))).toVar(), h2 = hash2(vec2(i.add(19.3), seed.add(41.1))).toVar();
    const own = h1.sub(0.5).mul(SLAT.spread).mul(seen);
    const fine = smoothstep(0.02, 0.006, fu).toVar(), grain = float(0).toVar();
    If(fine.greaterThan(0), () => {
      const lod = T.log2(max(fu.mul(256 * 1.6), 1));
      grain.assign(g.noise(vec2(f.mul(size).mul(1.6).add(h1.mul(13)), v.mul(0.1).add(h2.mul(29))), lod).b.sub(0.5).mul(SLAT.grain).mul(fine));
    });
    const gain = gap.mul(SLAT.dark).oneMinus().mul(lip.mul(SLAT.lipDark).oneMinus()).div(1 - SLAT_LOSS);
    g.col.assign(plain.mul(SHEEN_BACK).mul(T.exp(own).add(grain)).mul(gain).mul(kept));
    g.rough.assign(mix(float(SLAT.rough).add(h2.sub(0.5).mul(0.06).mul(seen)), 0.9, gap));
    g.metal.assign(0);
    g.ao.assign(1);
    const across = g.Tg.mul(T.cos(turn)).add(g.Bg.mul(T.sin(turn)));
    g.nrm.assign(normalize(g.Ng.add(across.mul(tilt))));
  });
}
