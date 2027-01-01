
import { isSlat, shadeSlats } from '../cladding/slat-shade.ts';
import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { SURF } from '../../../mesh.ts';
import type { NoiseAt } from '../../pack.ts';
import { FIELD, JOINERY_STEP, KIND, MEMBER_STEP, TONES, SEED_STEP, SIZE0, SIZE_STEP, TAG_BASE, TAG_SPAN, TURNS, type Field } from './timber-tag.ts';
import { AGED, GAP, GREY, JOINERY, SHADED, SHEEN_BACK, SPREAD } from './timber-look.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, mix, max, min, abs, fract, floor, select, smoothstep, saturate, dot, normalize } = T;

const hash2 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};
const pick = (c: N, a: N | number, b: N | number): N => float(select(c, float(a), float(b)));
const pulses = (x: N, d: N): N => floor(x).mul(d).add(min(fract(x), d));
const train = (x: N, d: N | number, f: N): N => { const D = float(d).toVar(), F = max(f, 1e-3).toVar(); return saturate(pulses(x.add(F.mul(0.5)), D).sub(pulses(x.sub(F.mul(0.5)), D)).div(F)); };
const shaped = (h: N): N => { const x = h.mul(2).sub(1).toVar(); return x.mul(x.abs().mul(0.25).add(0.75)).mul(0.5); };
const steps = (a: N, s: number[]): N => mix(mix(mix(float(s[0]), float(s[1]), saturate(a)), float(s[2]), saturate(a.sub(1))), float(s[3]), saturate(a.sub(2)));

export interface TimberIn {
  tag: N; uv: N; dux: N; duy: N; sun: N; Ng: N; Tg: N; Bg: N; tint: N; layer: N; tx: N; nz: N; noise: NoiseAt;
  col: N; rough: N; metal: N; nrm: N; ao: N;
}

export function shadeTimber(g: TimberIn) {
  shadeSlats(g);
  If(g.tag.lessThan(0.5 - TAG_BASE).and(g.tag.greaterThan(0.5 - TAG_BASE - TAG_SPAN)).and(isSlat(g.tag).not()), () => {
    const code = int(g.tag.negate().sub(TAG_BASE).add(0.5)).toVar();
    const field = (k: Field): N => code.shiftRight(int(FIELD[k][0])).bitAnd(int((1 << FIELD[k][1]) - 1));
    const kind = field('kind').toVar(), is = (k: number): N => kind.equal(int(k));
    const turn = float(field('turn')).mul(Math.PI / TURNS).toVar(), cs = T.cos(turn).toVar(), sn = T.sin(turn).toVar();
    const size = float(field('size')).mul(SIZE_STEP).add(SIZE0).toVar();
    const age = float(field('age')).toVar();
    const grey = steps(age, GREY).toVar();

    const fu = abs(g.dux.x).add(abs(g.duy.x)).max(5e-4).toVar(), fv = abs(g.dux.y).add(abs(g.duy.y)).max(5e-4).toVar();
    const seed = floor(g.uv.y.div(SEED_STEP)).toVar(), v = g.uv.y.sub(seed.mul(SEED_STEP)).toVar();
    const soft = min(g.tint, vec3(0.78)).toVar();
    const plain = mix(vec3(T.luminance(soft)), soft, 0.85).mul(g.nz.r.mul(0.08).add(0.94)).toVar();
    const texel = T.luminance(g.tx.rgb.mul(g.tx.rgb).mul(2.5)).toVar();
    const kept = T.luminance(g.col).div(T.luminance(plain).mul(texel).max(1e-4)).clamp(0.5, 1.2).toVar();
    const base = plain.mul(SHEEN_BACK).toVar();

    const spread = steps(age, AGED).mul(mix(float(SHADED), float(1), smoothstep(0, 0.35, dot(g.sun, g.Ng)))).toVar();

    const lum = float(0).toVar(), broad = float(0).toVar(), hue = float(0).toVar(), gain = float(1).toVar(), tilt = float(0).toVar();
    const occ = float(1).toVar(), gloss = float(0).toVar(), at = vec2(0).toVar(), gap = float(0).toVar();

    const joined = is(KIND.joinery).toVar(), figure = float(0).toVar();
    If(joined, () => {
      const k = floor(g.uv.x.div(JOINERY_STEP).add(0.5)).toVar(), u = g.uv.x.sub(k.mul(JOINERY_STEP)).toVar();
      const id = vec2(k.add(11.3), seed.add(5.1)).toVar(), h1 = k.add(0.5).div(TONES).sub(0.5).toVar();
      const h2 = hash2(id).toVar(), h3 = hash2(id.add(vec2(23.9, 61.7))).toVar();
      lum.assign(h1.mul(JOINERY.spread));
      hue.assign(h1.mul(0.25));
      gloss.assign(h2.sub(0.5).mul(0.4));
      at.assign(vec2(u, v).add(vec2(h2.mul(17), h3.mul(23))));
      const crisp = smoothstep(0.012, 0.003, fu).toVar();
      If(crisp.greaterThan(0), () => {
        const l = T.log2(max(fu.mul(256), 1)).toVar();
        const bend = g.noise(vec2(at.x.mul(0.35), at.y.mul(0.05)), l.sub(1.5)).g.sub(0.5);
        const heart = u.add(h3.sub(0.5).mul(0.3)).add(bend.mul(0.05));
        const deep = h2.mul(0.08).add(0.03).add(fract(at.y.mul(0.21)).sub(0.5).abs().mul(0.12));
        const ring = T.length(vec2(heart, deep)).mul(110).toVar();
        const late = smoothstep(0.55, 0.9, fract(ring)).mul(smoothstep(1, 0.93, fract(ring)));
        const pores = g.noise(vec2(at.x.mul(5), at.y.mul(0.25)), l.add(2.3)).b.sub(0.5);
        figure.assign(float(0.24).sub(late).mul(0.6).add(pores.mul(1.6)).mul(JOINERY.grain).mul(crisp));
      });
    }).ElseIf(is(KIND.member), () => {
      const k = floor(g.uv.x.div(MEMBER_STEP).add(0.5)).toVar(), u = g.uv.x.sub(k.mul(MEMBER_STEP)).toVar();
      const id = vec2(k.add(3.1), seed.add(17.7)).toVar();
      const h1 = k.add(0.5).div(TONES).sub(0.5).toVar();
      lum.assign(h1.mul(SPREAD.member));
      hue.assign(h1.mul(0.6).add(hash2(id.add(vec2(41.3, 9.1))).sub(0.5).mul(0.4)));
      gloss.assign(hash2(id.add(vec2(5.9, 27.2))).sub(0.5));
      at.assign(vec2(u, v).add(vec2(k.mul(0.37), seed.mul(1.3))));
      tilt.assign(u.div(size.mul(0.5)).clamp(-1, 1).mul(0.08).add(gloss.mul(0.06)));
    }).Else(() => {
      const x = g.uv.x.div(size).toVar(), i = floor(x).toVar(), f = x.sub(i).toVar(), ff = fu.div(size).toVar();
      const seen = smoothstep(0.8, 0.35, ff).toVar();
      const id = vec2(i, seed).toVar();
      const h1 = hash2(id).toVar(), h2 = hash2(id.add(vec2(31.7, 11.3))).toVar(), h3 = hash2(id.add(vec2(7.1, 53.9))).toVar();
      const side = pick(f.lessThan(0.5), -1, 1), near = saturate(float(0.5).sub(min(f, f.oneMinus()).div(ff))).toVar();
      const other = hash2(vec2(i.add(side), seed));
      const own = shaped(mix(h1, other, near)).toVar();
      const grp = i.add(0.5).mul(size).div(0.9).add(seed.mul(0.37)).toVar(), gi = floor(grp).toVar();
      const together = mix(hash2(vec2(gi, seed.add(5))), hash2(vec2(gi.add(1), seed.add(5))), smoothstep(0, 1, grp.sub(gi))).sub(0.5);
      const far = smoothstep(0.6, 0.2, fu);
      lum.assign(own.mul(SPREAD.board).mul(seen));
      broad.assign(together.mul(SPREAD.group).mul(far));
      hue.assign(own.mul(0.6).add(h2.sub(0.5).mul(0.4)).mul(seen));
      gloss.assign(h3.sub(0.5).mul(seen));
      at.assign(vec2(f.mul(size), v).add(vec2(h1.mul(13), h2.mul(29))));

      const d = float(GAP.half * 2).div(size).toVar();
      const wide = max(d, min(ff.mul(0.6), 0.3)).toVar(), deep = d.mul(GAP.dark).div(wide).toVar();
      const held = max(deep, seen.mul(GAP.dark * 0.65)).toVar();
      gap.assign(train(x.add(wide.mul(0.5)), wide, ff));
      const lipW = 0.3, lipD = 0.18, eased = train(x.add(lipW / 2), lipW, max(ff, 0.08));
      gain.assign(gap.mul(held).oneMinus().mul(eased.mul(lipD).oneMinus()).div(wide.mul(held).add(lipW * lipD).sub(wide.mul(held).mul(lipD)).oneMinus()));
      occ.assign(gap.mul(0.5).oneMinus());
      const e = f.mul(2).sub(1);
      tilt.assign(e.mul(0.08).add(h3.sub(0.5).mul(0.06)).mul(seen));
    });

    const lod = T.log2(max(max(fu, fv).mul(256), 1)).toVar();
    const drift = g.noise(vec2(at.x.mul(0.05), at.y.mul(0.04)), lod.sub(3.5)).g.sub(0.5);
    const across = g.Tg.mul(cs).add(g.Bg.mul(sn));
    const fine = smoothstep(0.02, 0.006, fu).toVar();
    const grain = float(0).toVar();
    If(fine.greaterThan(0).and(joined.not()), () => {
      If(g.layer.equal(int(SURF.wood)), () => { grain.assign(texel.sub(1).clamp(-0.3, 0.3).mul(0.4)); })
        .Else(() => { grain.assign(g.noise(vec2(at.x.mul(1.6), at.y.mul(0.12)), lod.add(0.2)).b.sub(0.5).mul(0.3)); });
    });
    const stops = lum.add(broad).add(drift.mul(pick(joined, 0.08, SPREAD.along * 2.5))).mul(spread).clamp(-0.7, 0.7);
    const tone = T.exp(stops.sub(spread.mul(spread).mul(pick(joined, 0, 0.03)))).add(grain.mul(fine)).add(figure);

    const w = hue.mul(2).mul(spread).clamp(-1.2, 1.2).toVar();
    const c = mix(base, vec3(T.luminance(base)), w.mul(grey));
    g.col.assign(max(c, vec3(0)).mul(tone).mul(gain).mul(kept));

    const rough = float(select(joined, age.mul(0.04).add(JOINERY.rough), mix(float(0.6), float(0.7), age.div(3)))).add(gloss.mul(0.12)).sub(w.mul(0.03));
    g.rough.assign(mix(rough, 0.9, gap).clamp(0.3, 1));
    g.metal.assign(0);
    g.ao.assign(occ);
    g.nrm.assign(normalize(g.Ng.add(across.mul(tilt))));
  });
}
