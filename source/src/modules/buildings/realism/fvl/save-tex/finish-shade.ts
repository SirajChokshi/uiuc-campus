import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';
import { BASE, BITS, LAID, OPEN, SIZES, SPAN } from './finish-tag.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, mix, max, min, abs, fract, floor, select, smoothstep, saturate, dot, normalize, luminance } = T;
const RANGE = 32767 / 128, SKIN = 1, TRIM = 128, DRIP = 512, REVEAL = 1024;

const hash2 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};
const pick = (c: N, a: N | number, b: N | number): N => float(select(c, float(a), float(b)));
const cover = (d: N, hw: N, f: N): N => saturate(min(d.add(f.mul(0.5)), hw).sub(max(d.sub(f.mul(0.5)), hw.negate())).div(f));

export interface FinishIn {
  tag: N; uv: N; dux: N; duy: N; P: N; Ng: N; Tg: N; Bg: N; tint: N; nz: N;
  fit: { a0: N; a1: N; flags: N };
  col: N; rough: N; metal: N; nrm: N; ao: N;
}

const chosen = (tag: N): N => tag.lessThan(0.5 - BASE).and(tag.greaterThan(0.5 - BASE - SPAN));

const codeOf = (tag: N): N => int(tag.negate().sub(BASE).add(0.5));
const fieldOf = (code: N, at: number, mask = 7): N => float(code.shiftRight(int(at)).bitAnd(int(mask))).toVar();
function panelSize(code: N): N {
  const size = (at: number): N => { const k = fieldOf(code, at, 3); return pick(k.lessThan(0.5), SIZES[0], pick(k.lessThan(1.5), SIZES[1], pick(k.lessThan(2.5), SIZES[2], SIZES[3]))); };
  return vec2(size(BITS.width), size(BITS.height)).toVar();
}

const scaleOf = (code: N, laid: N): N => {
  const len = panelSize(code);
  return vec2(pick(laid.lessThan(2.5), len.x, OPEN), pick(abs(laid.sub(LAID.upright)).greaterThan(0.5), len.y, OPEN)).toVar();
};

export function finishScale(tag: N, dux: N, duy: N) {
  If(chosen(tag), () => {
    const code = codeOf(tag).toVar(), laid = fieldOf(code, BITS.laid, 3);
    If(laid.greaterThan(0.5), () => { const k = scaleOf(code, laid); dux.mulAssign(k); duy.mulAssign(k); });
  });
}

export function calmFinish(tx: N, a: N, b: N) {
  If(chosen(T.attribute('aFace', 'vec4').w), () => {
    tx.assign(T.vec4(0.6325, 0.6325, 0.6325, 1));
    a.mulAssign(T.vec4(0.3, 0.3, 0.5, 0.6)); b.mulAssign(T.vec4(0.6, 0.5, 0, 0));
  });
}

export function shadeFinish(g: FinishIn) {
  If(chosen(g.tag), () => {
    const { P, Ng, Tg, Bg } = g;
    const code = codeOf(g.tag).toVar();
    const field = (at: number, mask = 7): N => fieldOf(code, at, mask);
    const sheen = field(BITS.sheen).div(7).toVar(), laid = field(BITS.laid, 3);

    const soft = min(g.tint, vec3(0.78)).toVar();
    const kept = luminance(g.col).div(luminance(soft).mul(g.nz.r.mul(0.08).add(0.94)).max(1e-4)).clamp(0.5, 1.1).toVar(), shaded = g.ao.toVar();
    const hi = max(soft.r, max(soft.g, soft.b)).max(1e-3).toVar();
    const grey = min(soft.r, min(soft.g, soft.b)).div(hi).toVar();
    const neutral = smoothstep(0.12, 0.55, grey).toVar();
    const base = mix(vec3(luminance(soft)), soft, mix(1, 0.9, neutral)).mul(0.98).toVar();

    const across = vec2(0).toVar(), known = float(0).toVar(), rim = float(0).toVar();
    const fit = g.fit;
    const fl = int(fit.flags.add(0.5)).toVar(), on = (b: number): N => fl.bitAnd(int(b)).notEqual(int(0));
    If(on(TRIM).and(on(DRIP | REVEAL).not()), () => {
      const L = fit.a0.z.mul(RANGE).toVar(), R = fit.a0.w.mul(RANGE).toVar(), B = fit.a1.x.mul(RANGE).toVar(), U = fit.a1.y.mul(RANGE).toVar();
      const W = max(L.add(R), 0.02), H = max(B.add(U), 0.02);
      across.assign(vec2(L.sub(R).div(W), B.sub(U).div(H)).clamp(-1, 1));
      known.assign(1);
      const e = min(min(L, R), min(B, U)).toVar(), px = max(T.length(P.sub(T.cameraPosition)).mul(0.0015), 0.002).toVar();
      rim.assign(cover(e.sub(0.012), float(0.008), max(px, 0.008)).mul(smoothstep(0.06, 0.015, px)).mul(pick(U.lessThan(min(B, min(L, R))), 1, -0.6)));
    }).ElseIf(on(SKIN), () => {
      const L = fit.a0.z.mul(RANGE), R = fit.a0.w.mul(RANGE);
      across.assign(vec2(L.sub(R).div(max(L.add(R), 0.1)), 0).clamp(-1, 1));
    });

    const tone = float(1).toVar(), gap = float(0).toVar(), gloss = float(0).toVar(), set = vec2(0).toVar();
    const calm = mix(0.8, 1, neutral).toVar();
    If(laid.greaterThan(0.5), () => {
      const len = panelSize(code);
      const cut = vec2(pick(laid.lessThan(2.5), 1, 0), pick(abs(laid.sub(LAID.upright)).greaterThan(0.5), 1, 0)).toVar();
      const joint = field(BITS.joint).div(7).toVar(), vary = field(BITS.vary).div(7).toVar();
      const row = floor(g.uv.y).toVar();
      const at = vec2(g.uv.x.add(fract(row.mul(0.5)).mul(field(BITS.stagger, 1))), g.uv.y).toVar();
      const id = floor(at).toVar(), t = at.sub(id).toVar();
      const f = max(abs(g.dux).add(abs(g.duy)).div(scaleOf(code, laid)), vec2(2e-4)).toVar();
      const seen = smoothstep(0.6, 0.2, max(f.x.mul(cut.x), f.y.mul(cut.y))).toVar();
      const wall = floor(Ng.x.mul(4).add(Ng.z.mul(9)).add(Ng.y.mul(3)).add(0.5)).mul(17).toVar();
      const cell = id.add(vec2(wall, wall.mul(0.37))).toVar();
      const h1 = hash2(cell).toVar(), h2 = hash2(cell.add(vec2(31.7, 11.3))).toVar(), h3 = hash2(cell.add(vec2(7.1, 53.9))).toVar();

      const hw = mix(0.004, 0.011, joint).toVar(), dark = joint.mul(0.8).toVar();
      const line = (x: N, l: N, fx: N, c: N): N => {
        const m = fx.mul(l).toVar(), wide = max(hw, min(m.mul(0.45), 0.04)).toVar();
        return cover(min(x, x.oneMinus()).mul(l), wide, m).mul(max(hw.div(wide), 0.6)).mul(smoothstep(0.45, 0.12, fx)).mul(c);
      };
      gap.assign(max(line(t.x, len.x, f.x, cut.x), line(t.y, len.y, f.y, cut.y)));
      const lost = min(hw.mul(2).mul(cut.x.div(len.x).add(cut.y.div(len.y))), 0.15).mul(dark);
      const spread = h1.add(fract(h3.mul(7.13))).sub(1);
      tone.assign(spread.mul(vary).mul(0.3).mul(seen).add(1).div(lost.oneMinus()));
      gap.mulAssign(dark);
      gloss.assign(h2.sub(0.5).mul(seen));
      set.assign(vec2(h2, h3).sub(0.5).mul(seen));
      rim.mulAssign(0.5);
    });

    const V = normalize(P.sub(T.cameraPosition)).toVar();
    const lean = vec2(dot(V, Tg), dot(V, Bg)).toVar();
    const phase = floor(Ng.x.mul(4).add(Ng.z.mul(9)).add(0.5)).mul(2.4);
    const sweep = T.sin(lean.x.mul(3.4).add(lean.y.mul(4.2)).add(phase).add(set.x.mul(1.6)).add(set.y.mul(1.2)).add(across.x.mul(0.9)).add(across.y.mul(0.7)));
    const rise = across.y.mul(known);
    const mirror = sweep.mul(0.2).add(rise.mul(0.22)).add(set.x.add(set.y).mul(0.1)).mul(sheen).mul(calm);
    tone.mulAssign(mirror.add(rim.mul(0.4).mul(sheen)).add(1));

    const flake = smoothstep(0.5, 0.85, grey).mul(smoothstep(0.75, 0.35, luminance(base)));
    const bloom = saturate(sweep.mul(0.6).add(rise.mul(0.6))).mul(sheen).mul(0.1);
    g.col.assign(mix(base, vec3(luminance(base).add(0.25)), bloom).mul(tone).mul(gap.oneMinus()).mul(kept));
    g.rough.assign(mix(mix(0.85, mix(0.5, 0.4, neutral), sheen).add(gloss.mul(0.08)), 0.85, gap));
    g.metal.assign(mix(0.05, 0.28, flake).mul(sheen).mul(neutral).mul(gap.oneMinus()));
    g.ao.assign(gap.mul(0.4).oneMinus().mul(shaded));
    g.nrm.assign(normalize(Ng.add(Tg.mul(set.x.mul(0.03).mul(sheen))).add(Bg.mul(set.y.mul(0.03).add(across.y.mul(known).mul(0.05)).mul(sheen)))));
  });
}
