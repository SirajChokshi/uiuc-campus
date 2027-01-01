
import * as TSL from 'three/tsl';
import type * as THREE from 'three/webgpu';
import type { N } from '../../../material.ts';
import { MODE } from '../../../style.ts';
import { BOW, JOINT, MIRROR, ROUGH, VARY } from './clad-look.ts';
import { CLAD, CLAD_BASE, CLAD_SPAN, LIFT, PANEL, STRIDE } from './clad-tag.ts';
import { shadeTimber, type TimberIn } from './timber-shade.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, ivec2, mix, max, min, abs, fract, floor, select, smoothstep, saturate, dot, normalize } = T;
const SKIN = 256, NOT_WALL = 32768 | 512;

const hash2 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};
const pick = (c: N, a: N | number, b: N | number): N => float(select(c, float(a), float(b)));
const count = (len: N, want: number): N => max(floor(len.div(want).add(0.5)), 1);
const cover = (d: N, hw: N, f: N): N => saturate(min(d.add(f.mul(0.5)), hw).sub(max(d.sub(f.mul(0.5)), hw.negate())).div(f));

export const faceSlots = (aF: N): N => vec3(aF.z, select(aF.w.greaterThanEqual(LIFT), aF.w.sub(LIFT), aF.w), aF.w);

function split(x: N, len: N, n: N, t: N, w: N) {
  const k = len.div(n).toVar();
  w.assign(k); t.assign(x.sub(floor(x.div(k)).clamp(0, n.sub(1)).mul(k)));
}
function fitted(x: N, P: N, a: N, b: N, want: number, paired: boolean, t: N, w: N) {
  const inner = b.sub(a).toVar(), outer = P.sub(inner).toVar();
  If(outer.lessThan(0.35).or(inner.lessThan(0.35)), () => split(x, P, count(P, want), t, w)).Else(() => {
    If(x.greaterThanEqual(a).and(x.lessThan(b)), () => split(x.sub(a), inner, count(inner, want), t, w)).Else(() => {
      const n = paired ? select(outer.greaterThan(want * 1.25), count(outer, want * 2).mul(2), float(1)) : count(outer, want);
      split(select(x.lessThan(a), x.add(P), x).sub(b), outer, float(n), t, w);
    });
  });
}

export interface CladIn extends TimberIn {
  tag: N; sid: N; bay: N; styles: THREE.Texture; uv: N; dux: N; duy: N; P: N; Ng: N; Tg: N; Bg: N; tint: N; nz: N;
  col: N; rough: N; metal: N; nrm: N; ao: N;
}

export function shadeClad(g: CladIn) {
  shadeTimber(g);
  const { uv, P, Ng, Tg, Bg } = g;
  If(g.tag.lessThan(0.5 - CLAD_BASE).and(g.tag.greaterThan(0.5 - CLAD_BASE - CLAD_SPAN)).or(g.tag.greaterThanEqual(LIFT)), () => {
    const win = g.tag.greaterThanEqual(LIFT).toVar();
    const code = int(select(win, float(CLAD.panels), g.tag.negate().sub(CLAD_BASE)).add(0.5)).toVar();
    const kind = code.bitAnd(int(7)).toVar();
    const fu = abs(g.dux.x).add(abs(g.duy.x)).max(5e-4).toVar(), fv = abs(g.dux.y).add(abs(g.duy.y)).max(5e-4).toVar();
    const tx = float(0).toVar(), wx = float(PANEL[0]).toVar(), ty = float(0).toVar(), wy = float(PANEL[1]).toVar();
    const on = float(1).toVar(), jointed = pick(kind.lessThan(int(CLAD.skin)), 1, 0).toVar();
    const shiny = pick(kind.bitAnd(int(1)).equal(int(1)), 1, 0).toVar(), apart = pick(kind.lessThan(int(CLAD.even)), 1, 0).toVar();
    const cell = vec2(0).toVar();

    If(win, () => {
      const id = g.sid, row = id.div(128).toVar(), c0 = id.sub(row.mul(128)).mul(8).toVar();
      const S = (k: number): N => T.textureLoad(g.styles, ivec2(c0.add(k), row)).toVar();
      const s0 = S(0), s1 = S(1), s2 = S(2), s4 = S(4), s5 = S(5), s6 = S(6);
      const mode = int(s1.x.add(0.5)).toVar(), bits = int(s2.w.add(0.5)).toVar();
      const ok = bits.bitAnd(int(NOT_WALL)).equal(int(0)).and(s0.x.greaterThan(0.5)).and(g.bay.greaterThan(0.3)).and(s6.w.lessThan(0.01))
        .and(mode.equal(int(MODE.punched)).or(mode.equal(int(MODE.ribbon))));
      If(ok, () => {
        const size = vec2(g.bay, s0.x).toVar(), q = uv.sub(floor(uv.div(size)).mul(size)).toVar();
        const flare = pick(bits.bitAnd(int(SKIN)).notEqual(int(0)), s4.w, 0).toVar();
        const a = g.bay.sub(s0.y).mul(0.5).add(pick(s5.w.greaterThan(1.5), 0.12, 0)).sub(flare).toVar();
        If(mode.equal(int(MODE.ribbon)), () => split(q.x, g.bay, count(g.bay, PANEL[0]), tx, wx)).Else(() => fitted(q.x, g.bay, a, g.bay.sub(a), PANEL[0], true, tx, wx));
        fitted(q.y, s0.x, s0.w.sub(flare), s0.w.add(s0.z).add(flare), PANEL[1], false, ty, wy);
        const w = vec2(dot(P, Tg), P.y).sub(uv);
        cell.assign(floor(uv.sub(vec2(tx, ty)).add(vec2(wx, wy).mul(0.5)).mul(4).add(0.37)).add(floor(w.mul(2).add(0.37)).mul(3.1)));
      }).Else(() => { on.assign(0); });
    }).Else(() => {
      const n = vec2(float(code.shiftRight(int(3)).bitAnd(int(127))), float(code.shiftRight(int(10)).bitAnd(int(127)))).toVar();
      const seed = floor(uv.x.add(32).div(STRIDE)).toVar(), at = vec2(uv.x.sub(seed.mul(STRIDE)), uv.y).toVar();
      const size = vec2(PANEL[0], PANEL[1]), i = floor(at.div(size)).clamp(vec2(0), n.sub(1)).toVar(), t = at.sub(i.mul(size)).toVar();
      tx.assign(t.x); ty.assign(t.y);
      cell.assign(i.add(vec2(seed.mul(131), n.x.mul(7).add(n.y.mul(3)))));
    });

    If(on.greaterThan(0.5), () => {
      const soft = min(g.tint, vec3(0.78)).toVar();
      const base = mix(vec3(T.luminance(soft)), soft, 0.85).mul(g.nz.r.mul(0.08).add(0.94)).toVar();
      const grey = min(base.r, min(base.g, base.b)).div(max(base.r, max(base.g, base.b)).max(1e-3)).toVar();
      const neutral = smoothstep(0.1, 0.5, grey).toVar(), calm = mix(0.55, 1, neutral).toVar();
      const wall = floor(Ng.x.mul(4).add(Ng.z.mul(9)).add(0.5)).mul(17).toVar();
      const id = cell.add(vec2(wall, wall.mul(0.37))).toVar();
      const h1 = hash2(id).toVar(), h2 = hash2(id.add(vec2(31.7, 11.3))).toVar(), h3 = hash2(id.add(vec2(7.1, 53.9))).toVar();
      const seen = smoothstep(0.6, 0.2, max(fu.div(wx), fv.div(wy))).mul(apart).toVar();

      const hw = float(JOINT.half);
      const wideOf = (f: N): N => max(hw, min(f.mul(0.5), JOINT.far));
      const keepOf = (wide: N): N => max(hw.div(wide), JOINT.keep);
      const fadeOf = (len: N, f: N): N => smoothstep(0.4, 0.12, f.div(len));
      const ux = wideOf(fu).toVar(), uy = wideOf(fv).toVar();
      const kx = keepOf(ux).mul(fadeOf(wx, fu)).toVar(), ky = keepOf(uy).mul(fadeOf(wy, fv)).toVar();
      const gap = max(cover(min(tx, wx.sub(tx)), ux, fu).mul(kx), cover(min(ty, wy.sub(ty)), uy, fv).mul(ky)).mul(jointed).mul(mix(0.8, 1, neutral)).toVar();
      const lost = min(ux.mul(kx).div(wx).add(uy.mul(ky).div(wy)).mul(2), 0.2).mul(JOINT.dark).mul(jointed).mul(mix(0.8, 1, neutral));

      const p = vec2(tx.div(wx), ty.div(wy)).mul(2).sub(1).clamp(-1, 1).toVar();
      const V = normalize(P.sub(T.cameraPosition)).toVar();
      const shift = T.sin(dot(V, Tg).mul(5).add(dot(V, Bg).mul(4)).add(h2.mul(6.2832))).mul(0.6).add(h3.sub(0.5).mul(0.8));
      const bow = p.y.mul(h3.sub(0.5)).add(p.x.mul(h1.sub(0.5)).mul(0.6)).mul(BOW * 2);
      const spread = h1.add(fract(h3.mul(7.13))).sub(1).mul(0.75);
      const tone = spread.mul(mix(float(VARY.matte), float(VARY.metal), shiny)).add(shift.mul(MIRROR).add(bow).mul(mix(0.35, 1, shiny)))
        .mul(seen).mul(calm).add(1).div(lost.oneMinus());

      const flake = smoothstep(0.5, 0.85, grey).mul(smoothstep(0.6, 0.3, T.luminance(base)));
      g.col.assign(mix(base.mul(tone), base.mul(1 - JOINT.dark).add(0.003), gap));
      g.rough.assign(mix(mix(float(ROUGH.matte), mix(0.7, ROUGH.metal, neutral), shiny).add(h2.sub(0.5).mul(0.1).mul(seen)), 0.85, gap));
      g.metal.assign(mix(float(0.03), float(0.15), flake).mul(shiny).mul(neutral).mul(gap.oneMinus()));
      g.ao.assign(gap.mul(0.4).oneMinus());
      g.nrm.assign(Ng);
    });
  });
}
