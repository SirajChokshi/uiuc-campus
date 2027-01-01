import * as TSL from 'three/tsl';
import type { RoofShade } from '../../roofwork-shade.ts';
import { CAP_LAP, PAN } from './lines.ts';

type N = any;
const T: N = TSL;
const { vec2, vec3, float, mix, max, floor, fract, dot, smoothstep, saturate, normalize } = T;

const hash2 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mod(1024).mul(0.1031)).toVar();
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};

function unbake(g: RoofShade) {
  g.col.assign(g.col.div(g.tx.rgb.mul(g.tx.rgb).mul(2.5).max(0.2).mul(mix(1, g.tx.a, 0.2))));
}

const stripe = (d: N, hw: number, f: N, keep: number): N => {
  const w = max(float(hw), f.mul(0.7)).toVar();
  return saturate(w.sub(T.abs(d)).div(f).add(0.5)).mul(float(hw).div(w).max(keep));
};

export function shadeSeams(g: RoofShade, lean: N) {
  unbake(g);
  const fu = T.abs(g.du.x).add(T.abs(g.dv.x)).max(1e-4).toVar(), fv = T.abs(g.du.y).add(T.abs(g.dv.y)).max(1e-4).toVar();
  g.col.mulAssign(mix(1, 0.82, smoothstep(0.2, 0.55, T.luminance(g.col))));
  const c = g.uv.x.div(PAN).toVar(), f = fu.div(PAN).toVar();
  const d = fract(c.add(0.5)).sub(0.5).mul(PAN).toVar();
  const seen = smoothstep(0.5, 0.22, f).toVar();

  const h = hash2(vec2(floor(c), 7)).toVar(), group = hash2(vec2(floor(c.div(5)), 3)).sub(0.5);
  const vary = h.sub(0.5).mul(0.14).mul(seen).add(group.mul(0.08).mul(smoothstep(2.5, 1, f)));
  const wide = g.noise(vec2(g.uv.x.mul(0.02), g.uv.y.mul(0.012)).add(0.4), T.log2(max(g.px.mul(256), 1)).sub(6).max(0)).r;
  g.col.mulAssign(vary.add(mix(0.93, 1.01, smoothstep(0.32, 0.68, wide))));

  const gap = max(float(0.035), fu.mul(0.9)).toVar();
  const dark = stripe(d.sub(gap), 0.03, fu, 0.65).mul(seen).toVar(), crest = stripe(d.add(gap.mul(0.4)), 0.015, fu, 0.5).mul(seen).toVar();
  g.col.mulAssign(float(1).add(seen.mul(0.07)).sub(dark.mul(0.45)).add(crest.mul(0.3)));
  g.ao.assign(float(1).sub(dark.mul(0.3)));

  const lap = g.uv.y.div(18).add(fract(h.mul(13.1)));
  g.col.mulAssign(float(1).sub(stripe(fract(lap.add(0.5)).sub(0.5).mul(18), 0.02, fv, 0.4).mul(seen).mul(0.3)));

  const tilt = fract(h.mul(7.3)).sub(0.5).mul(0.08).mul(seen);
  g.nrm.assign(normalize(g.Ng.add(g.Tg.mul(tilt.add(lean).add(dark.sub(crest).mul(0.35))))));
  g.rough.assign(h.sub(0.5).mul(0.1).mul(seen).add(0.46));
  g.metal.assign(max(g.metal, 0.2));
}

export function shadeCap(g: RoofShade) {
  unbake(g);
  const y = g.uv.y.div(CAP_LAP).toVar(), f = T.abs(g.du.y).add(T.abs(g.dv.y)).div(CAP_LAP).max(0.02).toVar();
  const seen = smoothstep(0.3, 0.12, f).toVar();
  const sum = (x: N): N => floor(x).mul(0.25).add(T.min(fract(x), 0.25));
  const band = sum(y.add(0.25).add(f.mul(0.5))).sub(sum(y.add(0.25).sub(f.mul(0.5)))).div(f).sub(0.25);
  const piece = hash2(vec2(floor(y), 9)).sub(0.5).mul(0.08);
  g.col.mulAssign(piece.sub(band.mul(0.35)).mul(seen).add(1));
  g.nrm.assign(g.Ng);
  g.ao.assign(0.95);
  g.rough.assign(0.92);
}
