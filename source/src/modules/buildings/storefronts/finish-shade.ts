import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { SURF } from '../mesh.ts';
import type { NoiseAt } from '../realism/pack.ts';
import { BAY_LIGHT, BOARD, FINISH, FINISH_FIRST, FINISH_LAST, SLAB } from './finish.ts';

const T: N = TSL;
const { If, abs, clamp, dot, float, floor, fract, int, max, min, mix, normalize, saturate, smoothstep, vec2, vec3 } = T;

interface FinishShade { tag: N; uv: N; du: N; dv: N; px: N; P: N; Ng: N; Tg: N; Bg: N; tint: N; tx: N; layer: N; noise: NoiseAt; amb: N; on: N; col: N; rough: N; metal: N; nrm: N; ao: N; emis: N }

const hash = (p: N): N => { const q = fract(vec2(p).mul(vec2(123.34, 456.21))); const r = q.add(dot(q, q.add(45.32))); return fract(r.x.mul(r.y)); };

const joint = (c: N, f: N, hw: number): N => {
  const d = abs(fract(c.add(0.5)).sub(0.5)), w = max(f.mul(0.5), hw).toVar();
  return saturate(w.sub(d).div(f).add(0.5)).mul(max(float(hw).div(w), 0.55)).mul(smoothstep(0.5, 0.2, f));
};

export function shadeFinish(g: FinishShade) {
  const { tag, uv, P, Ng, tint, tx, col, nrm } = g;
  If(tag.lessThan(FINISH_FIRST + 0.5).and(tag.greaterThan(FINISH_LAST - 0.5)), () => {
    const is = (f: number): N => abs(tag.sub(f)).lessThan(0.5);
    const foot = abs(g.du).add(abs(g.dv)).max(1e-4).toVar();
    const lod = T.log2(max(g.px.mul(256), 1)).toVar();
    const noise = (p: N, s: number): N => g.noise(p, lod.add(Math.log2(s)).max(0));
    const mottle = tx.rgb.mul(tx.rgb).mul(2.5).toVar();
    const lit = is(FINISH.lit).or(is(FINISH.walk));

    If(is(FINISH.masonry).or(is(FINISH.lit).and(g.layer.notEqual(int(SURF.plain))).and(g.layer.notEqual(int(SURF.louver))).and(g.layer.notEqual(int(SURF.metal)))), () => {
      col.assign(col.div(max(mottle, vec3(0.2))).mul(mix(vec3(1), mottle, 0.45)));
      nrm.assign(normalize(mix(Ng, nrm, 0.3)));
      g.ao.assign(mix(float(1), g.ao, 0.6));
    }).ElseIf(is(FINISH.boards), () => {
      const c = uv.x.div(BOARD).toVar(), i = floor(c).toVar(), f = foot.x.div(BOARD).toVar(), seen = smoothstep(0.6, 0.2, f).toVar();
      const h = hash(vec2(i, 3.7)).toVar(), h2 = hash(vec2(i, 11.3)).toVar();
      const q = uv.add(vec2(h.mul(7.1), h2.mul(5.3))).toVar();
      const grain = noise(q.mul(vec2(3.2, 0.3)), 1.5).toVar(), broad = noise(q.mul(vec2(0.7, 0.09)), 0.4).r.toVar();
      const each = mix(vec3(1), mix(vec3(0.9, 0.86, 0.84), vec3(1.05, 1.08, 1.06), h), seen);
      const streak = mix(vec3(0.88, 0.83, 0.8), vec3(1.06, 1.09, 1.06), smoothstep(0.34, 0.66, grain.b.mul(0.5).add(grain.g.mul(0.5))));
      const wood = min(tint.mul(each).mul(streak).mul(broad.sub(0.5).mul(0.6).add(1)), vec3(0.85)).toVar();
      const groove = joint(c, f, 0.05).toVar(), x = fract(c).sub(0.5);
      const lean = smoothstep(0.36, 0.5, abs(x)).mul(T.sign(x)).mul(0.5).mul(seen);
      const soil = smoothstep(0.9, 0.1, uv.y).mul(0.25).oneMinus();
      col.assign(wood.mul(mix(vec3(1), vec3(0.58, 0.5, 0.45), groove)).mul(soil));
      nrm.assign(normalize(Ng.add(g.Tg.mul(lean.add(grain.g.sub(0.5).mul(0.15))))));
      g.rough.assign(grain.r.mul(0.12).add(0.62)); g.metal.assign(0); g.ao.assign(1);
      g.emis.assign(col.mul(vec3(1.0, 0.86, 0.6)).mul(T.luminance(g.amb).mul(0.3)).mul(g.on.oneMinus()));
    }).ElseIf(is(FINISH.walk), () => {
      const c = uv.x.div(SLAB).toVar(), f = foot.x.div(SLAB).toVar();
      const h = hash(vec2(floor(c), 5.1));
      const broad = noise(uv.mul(0.35), 0.35).toVar(), fine = noise(uv.mul(3.7).add(0.37), 3.7).toVar(), grit = noise(uv.mul(9.3).add(0.71), 9.3).toVar();
      const broom = noise(vec2(uv.x.mul(5), uv.y.mul(0.3)), 3).b;
      const k = h.mul(0.06).add(0.97).mul(broad.r.sub(0.5).mul(0.2).add(1)).mul(fine.g.sub(0.5).mul(0.22).add(1)).mul(grit.g.sub(0.5).mul(0.6).add(1)).mul(broom.sub(0.5).mul(0.08).add(1));
      const stain = smoothstep(0.6, 0.72, noise(uv.mul(0.8).add(0.53), 0.8).r).mul(0.14);
      const edge = smoothstep(0.5, -0.1, uv.y).mul(0.14);
      const cut = joint(c, f, 0.006 / SLAB).mul(smoothstep(-0.1, 0.0, uv.y)).mul(0.45);
      col.assign(tint.mul(mix(vec3(1), mottle, 0.5)).mul(k).mul(stain.oneMinus()).mul(edge.oneMinus()).mul(cut.oneMinus()));
      nrm.assign(normalize(Ng.add(g.Tg.mul(grit.r.sub(0.5).mul(0.5))).add(g.Bg.mul(fine.r.sub(0.5).mul(0.35)))));
      g.rough.assign(0.9); g.metal.assign(0); g.ao.assign(1);
    });

    If(lit.and(g.on.greaterThan(0.001)), () => {
      const { at, out, half, mouth, drop } = BAY_LIGHT;
      const rel = P.sub(vec3(...at)).toVar(), o = vec2(...out), a = vec2(-out[1], out[0]);
      const x = dot(rel.xz, o).toVar(), z = dot(rel.xz, a).toVar();
      const to = vec3(o.x.mul(float(0.35).sub(x)).add(a.x.mul(clamp(z, -half, half).sub(z))), rel.y.negate().sub(0.25), o.y.mul(float(0.35).sub(x)).add(a.y.mul(clamp(z, -half, half).sub(z)))).toVar();
      const d2 = dot(to, to).toVar(), face = saturate(dot(Ng, to.div(T.sqrt(max(d2, 1e-3)))).mul(0.75).add(0.25));
      const spill = smoothstep(mouth + 2.2, mouth, x).mul(mix(float(1), smoothstep(2.05, 1.0, abs(z)), smoothstep(mouth - 0.2, mouth + 0.6, x)));
      const high = saturate(rel.y.div(drop).add(1));
      const e = face.mul(1.3).div(d2.add(1.6)).add(high.mul(0.08).add(0.07)).mul(spill);
      g.emis.addAssign(col.mul(vec3(1.0, 0.84, 0.64)).mul(e).mul(g.on));
    });
  });
}
