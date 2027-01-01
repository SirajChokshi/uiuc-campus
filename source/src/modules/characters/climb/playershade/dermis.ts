
import * as TSL from 'three/tsl';
import { INV_PI, fleshy, lum, safeNorm, sat, sq } from '../shade/light.ts';
import { socketHollow } from './socket.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, abs, clamp, dot, smoothstep } = T;

export function daylight(input: N): N {
  const node = input.lightNode;
  if (!node?.light?.isSunLight) return float(0);
  return smoothstep(1.2, 3.5, lum(vec3(node.baseColorNode ?? node.colorNode)));
}

export function creaseShade(open: N, lit: N, sun: N): N {
  const o = sat(open), deep = smoothstep(0.92, 0.55, o).mul(sun);
  const plain = mix(float(1), o, 0.7);
  const eased = mix(vec3(plain), mix(vec3(1), vec3(o), vec3(0.2, 0.3, 0.35)), deep);
  const graze = smoothstep(0.15, 0.55, lit.g).oneMinus().mul(deep);
  return eased.mul(vec3(0.6, 0.45, 0.4).mul(graze).add(1));
}

export function dimForm(fill: N, toward: N, dim: N, day: N): N {
  const shape = toward.mul(0.3).add(1.02);
  return fill.mul(mix(float(1), max(shape, mix(float(0.7), float(1), day)), dim));
}


export function diffuseUnder(x: N, w: N): N {
  const t = x.div(w);
  return w.mul(max(t, 0).add(T.log(T.exp(abs(t).negate()).add(1))));
}

export function bounce(ao: N, alb: N): N {
  const a = alb.mul(2.0404).sub(0.3324), b = alb.mul(-4.7951).add(0.6417), c = alb.mul(2.7552).add(0.6903);
  return max(a.mul(ao).add(b).mul(ao).add(c).mul(ao), vec3(ao));
}

function factors(color: N, from: N): N[] | null {
  if (color === from) return [];
  if (!color?.isOperatorNode || color.op !== '*') return null;
  for (const [inner, k] of [[color.aNode, color.bNode], [color.bNode, color.aNode]]) { const f = factors(inner, from); if (f) return [...f, k]; }
  return null;
}

export function unshaded(input: N): { C: N; vis: N; split: boolean } {
  const l = input.lightNode, f = l?.shadowNode && l.baseColorNode && l.colorNode === l.shadowColorNode ? factors(input.lightColor, l.shadowColorNode) : null;
  if (!f) return { C: input.lightColor, vis: float(1), split: false };
  return { C: vec3(f.reduce((c: N, k: N) => c.mul(k), l.baseColorNode)).toVar(), vis: sat(float(l.shadowNode)).toVar(), split: true };
}

const blob = (f: N, x: number, y: number, sx: number, sy: number, ax: N = f.x): N => T.exp(sq(ax.sub(x).div(sx)).add(sq(f.y.sub(y).div(sy))).negate());

export function complexion(src: N, c: N, tone: N, f: N, eye: N): N {
  const a = max(src, 1e-4), l = lum(a), rel = l.div(tone.x);
  const gr = a.g.div(a.r).div(tone.y), br = a.b.div(a.r).div(tone.z);
  const face = smoothstep(0.06, 0.1, f.z).oneMinus().mul(smoothstep(-0.13, -0.09, f.y)).mul(smoothstep(0.12, 0.16, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
  const lips = blob(f, 0, -0.032, 0.026, 0.009);
  const own = smoothstep(0.4, 0.65, rel).mul(smoothstep(1.8, 2.4, rel).oneMinus()).mul(tone.w).mul(face).mul(lips.oneMinus());
  const warm = vec3(1, tone.y, tone.z), hue = warm.div(lum(warm));
  const socket = socketHollow(eye);
  const stray = smoothstep(1.05, 1.3, max(gr, br));
  const ruddy = smoothstep(0.9, 0.75, gr);
  const level = mix(l, max(l, tone.x.mul(0.85)), socket.mul(0.4));
  const k = max(max(stray.mul(0.6), ruddy.mul(0.35)), socket.mul(0.35)).mul(own);
  return c.mul(mix(a, hue.mul(level), k).div(a));
}

export function fleshTerms(n: N, V: N, alb: N, soft: N, form: N, scatter: N, thin: N, open: N, tone: N) {
  const al = lum(alb).toVar(), pale = smoothstep(0.06, 0.4, mix(al, tone.x, tone.w)).toVar(), flesh = fleshy(alb).toVar();
  const g = T.normalViewGeometry, p = T.positionView;
  const curve = sat(T.length(g.dFdx()).add(T.length(g.dFdy())).div(T.length(p.dFdx()).add(T.length(p.dFdy())).add(1e-5)).div(90));
  const sc = min(scatter, 1.6).mul(flesh.mul(0.7).add(0.3)).toVar();
  return {
    n, V, alb, al, soft, pale, flesh, sc, open,
    w: vec3(0.24, 0.08, 0.055).mul(curve.mul(0.6).add(0.75)).mul(sc).mul(pale.mul(0.4).add(0.6)).add(0.02).toVar(),
    rich: max(mix(vec3(al), alb, 1.04), 0).toVar(),
    mid: safeNorm(mix(n, soft, 0.5)).toVar(),
    deep: safeNorm(mix(soft, form, 0.4)).toVar(),
    nv: clamp(dot(n, V), 0.03, 1).toVar(),
    glow: vec3(1, 0.3, 0.16).mul(min(alb.r, 0.6).add(0.06)).mul(thin.mul(sc).mul(1.3 * INV_PI)).toVar(),
    day: float(0).toVar(), seen: float(0).toVar(),
  };
}
export type Flesh = ReturnType<typeof fleshTerms>;

export function fleshDirect(s: Flesh, L: N, vis: N, own: N, sun: N): N {
  const nl = dot(s.n, L), nm = dot(s.mid, L).toVar(), nd = dot(s.deep, L).toVar();
  const w = s.w.mul(sun.mul(0.35).add(0.65));
  const l0 = diffuseUnder(vec3(mix(nm, nd, 0.8), nm, mix(nl, nm, 0.5)), w).toVar();
  const lit = vec3(max(l0.r, l0.g.mul(1.02)), l0.g, min(l0.b, l0.g)).toVar();
  const v = min(vis, own).toVar();
  const shade = mix(vec3(v), vec3(mix(v, v.sqrt(), 0.7), v, v.mul(v.mul(0.3).add(0.7))), sat(s.sc));
  const deep = mix(s.rich, s.rich.mul(vec3(1, 0.86, 0.8)), sat(lit.g.mul(1.5)).oneMinus().mul(s.flesh));
  const turn = mix(float(1), T.pow(max(lit.g, 0.02).div(0.7), 0.5), sun.mul(smoothstep(0, 0.3, lit.g)));
  const hold = turn.mul(0.8).div(max(s.al.mul(lit.g).sub(0.1), 0).mul(1.2).mul(sun).add(1));
  const cav = mix(vec3(1), bounce(s.open, s.alb), 0.8);
  const back = sat(dot(s.V, L.add(s.soft.mul(0.35)).negate()));
  const thru = s.glow.mul(sat(nd.negate().add(0.5)).mul(back.mul(0.7).add(0.3))).mul(vis);
  return deep.mul(lit).mul(shade).mul(cav).mul(hold.mul(INV_PI)).add(thru);
}

export function fleshLamp(s: Flesh, L: N): N {
  const nm = dot(s.mid, L);
  return s.alb.mul(diffuseUnder(vec3(dot(s.soft, L), nm, nm), s.w.mul(0.7))).mul(0.9 * INV_PI);
}

export function fleshFill(s: Flesh, irr: N, ao: N, up: N, toward: N, inside: N, lit: N): N {
  const l = max(lum(irr), 0).toVar();
  const cast = max(sat(irr.b.sub(irr.r).div(l.add(1e-4)).mul(1.6)), sat(irr.g.sub(max(irr.r, irr.b)).div(l.add(1e-4)).mul(4))).mul(float(inside).oneMinus());
  const warm = mix(irr, vec3(l).mul(vec3(1.1, 0.99, 0.86)), cast.mul(0.85));
  const k = lit.oneMinus(), d = mix(up, toward, 0.45);
  const shape = max(vec3(d).mul(vec3(0.75, 0.9, 0.95)).mul(mix(float(0.5), float(0.9), k)).add(mix(float(1), float(1.1), k)), 0.4);
  const lift = mix(mix(float(1.55), float(1.1), s.pale).mul(mix(float(1), float(0.92), inside)), float(0.6), lit);
  const o = sat(ao), occ = min(bounce(o, s.alb).add(vec3(0.12, 0.04, 0.02).mul(o.oneMinus())), 1);
  return warm.mul(mix(s.alb, s.rich, 0.6)).mul(occ).mul(shape).mul(lift.mul(INV_PI));
}
