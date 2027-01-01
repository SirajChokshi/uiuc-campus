
import * as TSL from 'three/tsl';
import { SLOPE_RANGE } from './water-leap-waves.ts';
import type { N, WaterU } from './water-surface.ts';

const T: N = TSL;
const { If, float, vec2, vec3, dot, mix, max, min, smoothstep, abs, fract, floor, sin, cos, length, inverseSqrt } = T;

const CYCLE = 3.6;
const PACE = 2;
const RUN = 2.8;

export interface Reach { speed: N; off: N; hard: N; breeze: N; authored: N; given: N }

export function reachOf(c: Reach) {
  const { speed, off, hard, breeze, authored, given } = c;
  const riffle = mix(smoothstep(0.4, 0.8, speed), smoothstep(0.9, 2.2, given), authored).toVar();
  const open = mix(mix(0.55, 0.8, hard), 1, smoothstep(0, 1.8, off));
  const told = mix(given.mul(0.65), given.mul(0.8), riffle);
  const run = mix(mix(0.65, 1.5, riffle), told, authored).mul(breeze.mul(0.3).add(0.73)).mul(open);
  return { riffle, run };
}

export interface Current {
  U: WaterU; W: N; Z: N;
  p: N; gx: N; gy: N; foot: N; flow: N; moving: N; macro: N; mid: N;
  riffle: N; sigma: N; slope: N; lost: N; froth: N;
}

const slopeOf = (t: N): N => t.xy.mul(255).sub(128).mul(SLOPE_RANGE / 127);
const even = (w: N): N => inverseSqrt(w.mul(w).mul(2).sub(w.mul(2)).add(1));

const hash2 = (c: N): N => {
  const q = fract(vec3(c.x, c.y, c.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy)).mul(2).sub(1);
};

function swellNoise(q: N): N {
  const i = floor(q).toVar(), f = q.sub(i).toVar();
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const du = f.mul(f).mul(f.mul(f.sub(2)).add(1)).mul(30).toVar();
  const ga = hash2(i).toVar(), gb = hash2(i.add(vec2(1, 0))).toVar(), gc = hash2(i.add(vec2(0, 1))).toVar(), gd = hash2(i.add(vec2(1, 1))).toVar();
  const va = dot(ga, f).toVar(), vb = dot(gb, f.sub(vec2(1, 0))).toVar(), vc = dot(gc, f.sub(vec2(0, 1))).toVar(), vd = dot(gd, f.sub(1)).toVar();
  const k = va.sub(vb).sub(vc).add(vd).toVar();
  const v = va.add(u.x.mul(vb.sub(va))).add(u.y.mul(vc.sub(va))).add(u.x.mul(u.y).mul(k));
  const g = ga.add(u.x.mul(gb.sub(ga))).add(u.y.mul(gc.sub(ga))).add(u.x.mul(u.y).mul(ga.sub(gb).sub(gc).add(gd)))
    .add(du.mul(u.yx.mul(k).add(vec2(vb, vc).sub(va))));
  return vec3(g, v);
}

export function current(c: Current) {
  const { U, W, Z, p, gx, gy, foot, flow, moving, macro, mid, riffle, sigma } = c;
  const time = U.time;

  const ph = time.div(CYCLE).add(macro.y.mul(3)).toVar();
  const go = flow.mul(CYCLE * PACE).toVar();
  go.mulAssign(min(float(RUN).div(max(length(go), 1e-3)), 1));
  const phase = (o: number) => {
    const x = ph.add(o).toVar(), f = fract(x).toVar(), n = floor(x).mod(64);
    return { f, jump: fract(vec2(n.mul(0.7548777), n.mul(0.5698403)).add(o * 0.61)).toVar(), q: p.sub(go.mul(f.sub(0.5))).toVar() };
  };
  const A = phase(0), B = phase(0.5);
  const w = smoothstep(0, 1, abs(A.f.mul(2).sub(1)).oneMinus()).toVar(), kw = even(w).toVar();
  const both = (s: (a: typeof A) => N): N => mix(s(B), s(A), w).mul(kw);

  const ang = T.atan(flow.y, flow.x).div(Math.PI / 4).add(8).toVar(), ax = floor(ang).toVar(), blend = smoothstep(0.25, 0.75, ang.sub(ax)).toVar();
  const frame = (i: N) => { const th = fract(i.div(4)).mul(Math.PI); return { c: cos(th).toVar(), s: sin(th).toVar(), o: fract(i.div(4)).mul(1.48).toVar() }; };
  const F0 = frame(ax), F1 = frame(ax.add(1));
  type Fr = typeof F0;
  const into = (f: Fr, v: N, along: number, wide: number): N => vec2(v.x.mul(f.c).add(v.y.mul(f.s)).div(along), v.y.mul(f.c).sub(v.x.mul(f.s)).div(wide));
  const lined = (f: Fr, q: N, along: number, wide: number, g: number): N => {
    const m = (v: N) => into(f, v, along, wide);
    const s = slopeOf(W.sample(m(q).add(f.o)).grad(m(gx).mul(g), m(gy).mul(g))).toVar();
    return vec2(s.x.mul(f.c).sub(s.y.mul(f.s)), s.x.mul(f.s).add(s.y.mul(f.c)));
  };
  const aligned = (fn: (f: Fr) => N): N => {
    const out = vec2(0).toVar();
    If(blend.lessThanEqual(0), () => { out.assign(fn(F0)); })
      .ElseIf(blend.greaterThanEqual(1), () => { out.assign(fn(F1)); })
      .Else(() => { out.assign(mix(fn(F0), fn(F1), blend).mul(even(blend))); });
    return out;
  };

  const seam = (f: Fr, a: typeof A) => Z.sample(into(f, a.q, 16, 3.2).add(f.o).add(a.jump)).grad(into(f, gx, 16, 3.2), into(f, gy, 16, 3.2)).y;
  const lines = aligned((f) => vec2(both((a) => seam(f, a).sub(0.5)), 0)).x.add(0.5);

  const dir = flow.div(max(length(flow), 1e-3)).toVar();
  const boil = both((a) => {
    const r = a.q.add(a.jump.mul(97)).toVar();
    const n1 = swellNoise(vec2(r.x.mul(0.8).sub(r.y.mul(0.6)), r.x.mul(0.6).add(r.y.mul(0.8))).mul(0.9)).toVar();
    const n2 = swellNoise(vec2(r.x.mul(0.28).add(r.y.mul(0.96)), r.y.mul(0.28).sub(r.x.mul(0.96))).mul(2.1)).toVar();
    const g1 = vec2(n1.x.mul(0.8).add(n1.y.mul(0.6)), n1.y.mul(0.8).sub(n1.x.mul(0.6)));
    const g2 = vec2(n2.x.mul(0.28).sub(n2.y.mul(0.96)), n2.x.mul(0.96).add(n2.y.mul(0.28)));
    return g1.mul(mix(1, 0.6, smoothstep(0.1, 0.6, foot))).add(g2.mul(mix(0.6, 0.1, smoothstep(0.05, 0.3, foot))));
  }).toVar();
  const swell = boil.sub(dir.mul(dot(boil, dir)).mul(0.35)).mul(1.6).toVar();
  const fineG = max(float(0.04).div(max(foot, 1e-4)), 1.5).toVar();
  const chop = both((a) => slopeOf(W.sample(a.q.div(4.3).add(a.jump)).grad(gx.mul(fineG).div(4.3), gy.mul(fineG).div(4.3))));
  const s = swell.mul(mix(0.9, 0.6, riffle)).add(chop.mul(mix(0.4, 0.8, riffle))).toVar();

  If(riffle.greaterThan(0.02), () => {
    const q = p.add(swell.mul(0.06)).add(mid.xy.sub(0.5).mul(0.6)).toVar();
    const st = aligned((f) => lined(f, q, 5.5, 8, 1.3));
    s.addAssign(st.mul(riffle).mul(0.9));
  });

  const k = sigma.mul(moving).mul(mix(0.6, 1.35, smoothstep(0.3, 0.7, lines)));
  c.slope.addAssign(s.mul(k));
  c.lost.addAssign(smoothstep(0.05, 0.4, foot).mul(mix(0.2, 0.4, riffle)).mul(moving));
  const lace = (a: typeof A) => Z.sample(a.q.div(4.7).add(a.jump)).grad(gx.div(4.7), gy.div(4.7)).z;
  c.froth.assign(mix(c.froth, mix(lace(B), lace(A), w), moving));
}
