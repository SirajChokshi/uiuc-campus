import { JETS, T, type N, type WaterU } from './water-surface.ts';

const { If, vec2, max, mix, smoothstep, exp, sin, length, abs, fract, sqrt } = T;

const REACH = 2.7;

export function jetChurn(o: { U: WaterU; jets: N; W: N; Z: N; slopeOf: (t: N) => N; p: N; gx: N; gy: N; mid: N; time: N; foot: N; slope: N; churn: N; froth: N }) {
  const { U, jets, W, Z, slopeOf, p, gx, gy, mid, time, foot, slope, churn, froth } = o;
  If(U.jets.x.greaterThan(0), () => {
    for (let i = 0; i < JETS; i++) {
      const j = jets.element(i), v = p.sub(j.xy).toVar(), r = length(v).add(1e-3).toVar();
      If(j.w.greaterThan(0).and(r.lessThan(REACH * 6)), () => {
        const dir = v.div(r).toVar(), rr = r.div(REACH).toVar();
        const ph = fract(time.mul(0.4)).toVar(), w = abs(ph.mul(2).sub(1)).oneMinus().toVar();
        const even = sqrt(w.mul(w).add(w.oneMinus().mul(w.oneMinus()))).reciprocal().toVar();
        const run = dir.mul(smoothstep(0, 0.5, rr).mul(1.4)).toVar();
        const q0 = p.sub(run.mul(ph)).toVar(), q1 = p.sub(run.mul(fract(ph.add(0.5)))).add(vec2(3.1, 1.7)).toVar();
        const at = (X: N, q: N, sc: number): N => X.sample(q.div(sc)).grad(gx.div(sc), gy.div(sc));
        const chop = slopeOf(at(W, q0, 2.9)).mul(w).add(slopeOf(at(W, q1, 2.9)).mul(w.oneMinus())).mul(even).toVar();
        const k = exp(max(rr.sub(0.9), 0).mul(-0.8)).mul(smoothstep(4.5, 6, rr).oneMinus()).toVar();
        const rings = sin(r.mul(9).sub(time.mul(6.5)).add(mid.y.mul(8))).mul(smoothstep(0.1, 0.4, foot).oneMinus());
        slope.addAssign(dir.mul(rings.mul(0.05)).add(chop.mul(0.07)).mul(k));
        const lace = at(Z, q0, 3.7).z.sub(0.5).mul(w).add(at(Z, q1, 3.7).z.sub(0.5).mul(w.oneMinus())).mul(even).mul(0.6).add(0.62);
        const land = smoothstep(0.3, 1.5, rr.add(mid.y.sub(0.5).mul(0.8))).oneMinus();
        froth.assign(mix(froth, lace, smoothstep(1.2, 1.8, rr).oneMinus()));
        churn.assign(max(churn, land.mul(0.75)));
      });
    }
  });
}
