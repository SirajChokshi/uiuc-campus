import { vec3, mix, max, min, saturate, dot, normalize, type N } from './tsl.ts';

export const LEAF_CEIL = 7;
export const LEAF = [0.32, 0.48, 0.55] as const;
export const SHINE = [0.04, 1] as const, MATTE = [0.012, 0.15] as const;
const LIFT = 1.06;
const SMOOTHEST = 0.12, GLARE = 16;

export function leafAt(e: number, nl: number, back: number) {
  return (LEAF_CEIL / (e + LEAF_CEIL)) * (LEAF[0] + LEAF[1] * Math.max(nl, 0) + LEAF[2] * Math.max(back, 0) ** 3);
}

export function surfaceAt(alb: number, rough: number, nl: number, nv: number, nh: number, vh: number, matte = false): [number, number] {
  const [f0, f90] = matte ? MATTE : SHINE, F = f0 + (f90 - f0) * (1 - vh) ** 5;
  const a = Math.max(rough, SMOOTHEST) ** 2, a2 = a * a, den = 1 - nh * nh * (1 - a2);
  const mask = 2 * nl * nv * (1 - a) + (nl + nv) * a;
  return [(nl * (1 - F) * alb) / Math.PI, Math.min(GLARE, (F * nl * a2 * LIFT * 0.5) / Math.PI / Math.max(den * den * mask, 1e-6))];
}

export function lampResponse(o: { albedo: N; metal: N; rough: N; n: N; v: N; leaf: N; matte: N }) {
  const { n, v, leaf, matte } = o;
  const diff = vec3(0).toVar(), spec = vec3(0).toVar();
  const d0 = mix(SHINE[0], MATTE[0], matte).toVar(), f90 = mix(SHINE[1], MATTE[1], matte).toVar();
  const f0 = mix(vec3(d0), o.albedo, o.metal).toVar(), span = vec3(f90).sub(f0).toVar();
  const r = max(o.rough, SMOOTHEST), a = r.mul(r).toVar(), a2 = a.mul(a).toVar(), open = a2.oneMinus().toVar();
  const nv = saturate(dot(n, v)).toVar();
  const m0 = nv.mul(a).toVar(), m1 = nv.mul(a.oneMinus().mul(2)).add(a).toVar();
  const peak = a2.mul((LIFT * 0.5) / Math.PI).mul(leaf.oneMinus()).toVar();
  const front = mix(d0.oneMinus(), LEAF[1], leaf).toVar(), taken = f90.sub(d0).mul(leaf.oneMinus()).toVar();
  const around = leaf.mul(LEAF[0]).toVar(), behind = leaf.mul(LEAF[2]).toVar();

  const add = (E: N, dir: N) => {
    const nl = saturate(dot(n, dir)).toVar();
    const H = normalize(dir.add(v)).toVar(), nh = saturate(dot(n, H)).toVar();
    const o1 = saturate(dot(v, H)).oneMinus().toVar(), o2 = o1.mul(o1).toVar(), fr = o2.mul(o2).mul(o1).toVar();
    const back = saturate(dot(v, dir).negate()).toVar();
    const cap = max(max(E.r, E.g), E.b).mul(leaf.mul(1 / LEAF_CEIL)).add(1);
    diff.addAssign(E.mul(nl.mul(front.sub(taken.mul(fr))).add(around).add(behind.mul(back.mul(back).mul(back))).div(cap)));
    const den = nh.mul(nh).mul(open).oneMinus().toVar();
    spec.addAssign(E.mul(span.mul(fr).add(f0)).mul(nl.mul(peak).div(max(den.mul(den).mul(nl.mul(m1).add(m0)), 1e-6))));
  };
  return { add, diff, spec: () => min(spec, vec3(GLARE)) };
}
