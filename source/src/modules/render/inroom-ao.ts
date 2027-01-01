import type { Reach } from './features/ao/passes.ts';
import type { Screen } from './screen.ts';
import { T, If, Loop, float, vec2, vec3, mix, max, min, smoothstep, saturate, dot, abs, fract, floor, normalize, type N } from './tsl.ts';
import { inroomPost } from './inroom-post.ts';



const { uint } = T;
const ALL: N = T.bitNot(uint(0));
const below = (n: N): N => ALL.shiftRight(uint(float(32).sub(max(n, 1)))).mul(uint(min(n, 1)));

export function leanBitmask(S: Screen, st: N, p: N, n: N, V: N, ja: N, jr: N, o: Reach): { occ: N; crease: N } {
  const sum = float(0).toVar(), near = float(0).toVar(), wsum = float(0).toVar();
  const px = max(S.toUV(p.add(vec3(0, 1, 0))).sub(st).y.abs().div(S.texel.y), 1e-3).toVar();
  const reach = max(min(o.radius.mul(px), o.maxPx), o.minPx + o.steps).toVar();
  const R = reach.div(px).toVar(), invFall = float(1).div(R.mul(o.fall ?? 0.75)).toVar();
  const from = o.from ?? 0, jq = fract(ja.mul(16 * 0.6875).add(jr.mul(0.5)).add(0.03)).toVar();
  const least = reach.div(o.steps).mul(0.5).toVar();
  const live = inroomPost.live.ao.greaterThan(0.5);
  Loop(o.slices, ({ i: s }: N) => {
    const a = float(s).add(ja).mul(typeof o.slices === 'number' ? Math.PI / o.slices : float(Math.PI).div(o.slices)).toVar();
    const dir = vec2(T.cos(a), T.sin(a)).toVar();
    const axis = normalize(T.cross(vec3(dir.x, dir.y.negate(), 0), V));
    const tang = T.cross(V, axis).toVar();
    const mn = vec2(dot(n, tang), dot(n, V)).toVar();
    const ml = max(mn.length(), 1e-3).toVar();
    const m = mn.div(ml).toVar();
    const bits = uint(0).toVar(), early = uint(0).toVar();
    const stepUV = dir.mul(S.texel).toVar();
    const at = (k: N) => { const f = k.add(jr).div(o.steps); return max(reach.mul((o.bias ? mix(f, f.mul(f), o.bias) : f.mul(f)).mul(1 - from).add(from)), k.mul(1.25).add(o.minPx)); };
    const first = at(float(0)).toVar();
    for (const side of [1, -1]) {
      const end = side > 0 ? 1 : 0;
      const prevC = float(end).toVar(), prevO = vec3(0).toVar(), prevR = float(first).toVar();
      Loop(o.steps, ({ i }: N) => {
        const fi = float(i);
        const r = at(fi).toVar();
        const q = st.add(stepUV.mul(r.mul(side))).toVar();
        const off = S.at(S.snap(q.clamp(0.001, 0.999))).sub(p).toVar();
        const l2 = dot(off, off).add(1e-8).toVar(), inv = T.inverseSqrt(l2).toVar();
        let l: N = l2.mul(inv);
        if (o.tall) { const up = max(dot(off, n), 0).toVar(); l = T.sqrt(max(l2.sub(up.mul(up).mul(1 - (1 - o.tall) ** 2)), 0)); }
        let w: N = saturate(R.sub(l).mul(invFall));
        if (!o.clampEdge) { const e = max(abs(q.x.sub(0.5)), abs(q.y.sub(0.5))); w = w.mul(smoothstep(0.5, 0.56, e).oneMinus()); }
        if (o.skip) w = w.mul(smoothstep(o.skip, o.skip.mul(2).add(1e-4), l));
        w = w.toVar();
        const x = dot(off, tang).toVar(), y = dot(off, V).toVar();
        const along = x.mul(m.y).sub(y.mul(m.x)).mul(inv).toVar(), up = x.mul(m.x).add(y.mul(m.y)).mul(inv).toVar();
        const c0 = up.greaterThan(0.06).select(along.mul(0.5).add(0.5), float(end)).toVar();

        const idle = w.lessThanEqual(0).or(up.lessThanEqual(0.06).and(prevC.equal(end)).and(m.y.greaterThan(0)).and(x.mul(m.x).lessThanEqual(0)));
        If(idle.and(live).not(), () => {
          const stride = max(r.sub(prevR), least).div(px).add(0.005).toVar();
          const yb = y.sub(o.thick.add(stride.mul(o.grow))).toVar();
          const ib = T.inverseSqrt(x.mul(x).add(yb.mul(yb)).add(1e-8)).toVar();
          const c1 = x.mul(m.x).add(yb.mul(m.y)).mul(ib).greaterThan(0.06).select(x.mul(m.y).sub(yb.mul(m.x)).mul(ib).mul(0.5).add(0.5), float(end)).toVar();
          const ratio = off.sub(prevO).length().div(stride.add(o.thick.mul(0.3)));
          const joined = mix(c0, prevC, smoothstep(1.6, 3, ratio).oneMinus().mul(from > 0 ? T.step(0.5, fi) : 1)).toVar();
          const lo = min(min(c0, c1), joined).toVar(), hi = max(max(c0, c1), joined).toVar();
          const keep = (c: N) => floor(mix(c0, c, w).mul(32).add(jq)).toVar();
          const mask = below(keep(hi)).bitXor(below(keep(lo))).toVar();
          bits.assign(bits.bitOr(mask));
          if (o.inner) If(fi.lessThan(o.inner), () => { early.assign(early.bitOr(mask)); });
        });
        prevC.assign(c0); prevO.assign(off); prevR.assign(r);
      });
    }
    sum.addAssign(float(T.countOneBits(bits)).mul(1 / 32).mul(ml));
    if (o.inner) near.addAssign(float(T.countOneBits(early)).mul(1 / 32).mul(ml));
    wsum.addAssign(ml);
  });
  const k = float(1).div(max(wsum, 1e-3));
  return { occ: sum.mul(k), crease: near.mul(k) };
}
