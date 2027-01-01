import * as TSL from 'three/tsl';
import { ALONG_REACH, BAR_REACH, CELL, CROSS_BASE, HALVES, LADDER, LINE, LINE_REACH, MID_LOW, MID_STEPS, RAIL, REACH_IN, RUNG, WIDTHS } from './crosswalk-pack.ts';

type N = any;
const T = TSL as N;
const { If, float, vec2, vec3, vec4, mix, max, min, abs, floor, fract, clamp, saturate, smoothstep, dot, length, step } = T;
type Lookup = (p: N, x: N, y: N) => N;

const split = (c: N, n: number): [N, N] => { const hi = floor(c.add(0.5).div(n)).toVar(); return [floor(c.sub(hi.mul(n)).add(0.5)), hi]; };
const pick = (i: N, v: number[]): N => v.slice(1).reduce<N>((acc, r, k) => acc.add(step(k + 0.5, i).mul(r - v[k])), float(v[0]));
const hash = (p: N): N => { const a = fract(p.mul(vec2(0.1031, 0.103))), b = a.add(dot(a, a.yx.add(33.33))); return fract(b.x.add(b.y).mul(b.x)); };

export const isCrosswalk = (uv: N): N => uv.x.greaterThan(CROSS_BASE - 100);
const marked = (uv: N): N => step(CROSS_BASE - 100, uv.x);

export function unpackCrosswalk(uv: N, paint: N = float(1)): N {
  const q = uv.sub(CROSS_BASE).div(CELL), code = floor(q), at = q.sub(code).sub(0.5).mul(CELL);
  const [mid, rest] = split(code.x, 1024);
  const [kind] = split(code.y, 8);
  const lw = pick(split(floor(code.y.add(0.5).div(1024)), 4)[0], WIDTHS);
  const across = at.x.mul(mix(BAR_REACH / REACH_IN, LINE_REACH / REACH_IN, step(LINE - 0.5, kind)));
  return vec4(across, at.y.mul(ALONG_REACH / REACH_IN), mid.div(MID_STEPS).add(MID_LOW).add(across.div(lw)), code.y.add(rest.mul(16384))).mul(marked(uv).mul(paint));
}

export function eitherPaint(is: N, mine: () => [N, N], other: () => [N, N]): [N, N] {
  const col = vec3(0).toVar(), keep = float(1).toVar();
  If(is, () => { const [c, k] = mine(); col.assign(c); keep.assign(k); }).Else(() => { const [c, k] = other(); col.assign(c); keep.assign(k); });
  return [col, keep];
}

export function crosswalkWear(noise: Lookup, G: N[], col: N, P: N, gx: N, gy: N): [N, N] {
  const [cv, rest] = split(floor(P.w.add(0.5)), 16384);
  const [lanes, ground] = split(rest, 8), slab = step(abs(ground.sub(1)), 0.5).toVar();
  const [kind, c1] = split(cv, 8), [ageN, c2] = split(c1, 8), [seedN, c3] = split(c2, 16), [widthN, shared] = split(c3, 4);
  const age = ageN.div(7).toVar(), seed = seedN.toVar(), lw = pick(widthN, WIDTHS).toVar();
  const own = (k: number): N => fract(seed.mul(k).add(0.137 * k));
  const r1 = own(0.618034).toVar(), r2 = own(0.754878).toVar(), r3 = own(0.56984).toVar();

  const lane = P.z.toVar(), U = vec2(lane.mul(lw), P.y).add(vec2(r1.mul(37), r2.mul(23))).toVar();
  const look = (sx: N | number, sy: N | number, o: number): N => { const s = vec2(sx, sy); return noise(U.mul(s).add(o), gx.mul(s), gy.mul(s)).toVar(); };
  const lx = length(gx), ly = length(gy), px = T.sqrt(lx.mul(ly)).max(1e-4).toVar(), deep = max(lx, ly).toVar();
  const drift = look(0.16, 0.13, 0.21);
  const streak = look(r3.mul(0.3).add(0.55), r2.mul(0.15).add(0.22), 0.53);
  const grain = look(1.1, 0.95, 0.77);

  const idx = floor(lane).toVar();
  const driven = step(0, lane).mul(step(lane, lanes)).mul(step(0.5, abs(idx.sub(shared))).max(step(shared, 0.5)));
  const beside = smoothstep(0.1, -0.25, min(lane, lanes.sub(lane))).toVar();
  const h = hash(vec2(seed.add(3), idx.add(20))).toVar();
  const x = fract(lane).sub(0.5).mul(lw).sub(h.sub(0.5).mul(0.3)).sub(drift.r.sub(0.5).mul(0.25)).toVar();
  const gauge = mix(min(float(0.82), lw.mul(0.26)), min(float(0.92), lw.mul(0.27)), slab);
  const wd = abs(x).sub(gauge).add(drift.g.sub(0.5).mul(0.3)).toVar(), spread = r1.mul(0.12).add(age.mul(0.1)).add(0.3).add(slab.mul(0.06));
  const side = hash(vec2(idx.add(step(0, x).mul(9)).add(40), seed.add(17)));
  const pull = h.mul(0.25).add(0.85).mul(side.mul(0.3).add(0.85));
  const band = T.exp(wd.mul(wd).div(spread.mul(spread)).negate()).mul(driven).mul(pull).toVar();
  const halo = T.exp(wd.mul(wd).mul(-1.4)).mul(driven).mul(smoothstep(0.5, 0.4, abs(fract(lane).sub(0.5)))).toVar();

  const hx = pick(kind, HALVES.map((e) => e[0])), hy = pick(kind, HALVES.map((e) => e[1]));
  const ex = hx.sub(abs(P.x)).add(step(abs(kind.sub(RUNG)), 0.5).mul(step(RAIL - 0.15, abs(P.y)))).toVar(), ladder = step(LADDER - 0.5, kind);
  const y = abs(P.y).sub(step(abs(kind.sub(LINE)), 0.5).add(ladder).mul(RAIL)).toVar();
  const ey = hy.sub(mix(abs(y), y, ladder)).toVar();
  const round = 0.05, cx = max(float(round).sub(ex), 0), cy = max(float(round).sub(ey), 0);
  const d = float(round).sub(length(vec2(cx, cy))).add(max(min(ex, ey).sub(round), 0)).toVar();
  const fx = abs(gx.x).add(abs(gy.x)), fy = abs(gx.y).add(abs(gy.y));
  const fw = max(mix(fy, fx, step(ex, ey)), 0.0015).toVar();
  const close = smoothstep(0.06, 0.012, fw).toVar();

  const chipN = drift.a.mul(0.45).add(grain.r.mul(0.3)).add(grain.b.mul(0.25)).sub(0.5).mul(1.6).add(0.5).toVar();
  const bite = smoothstep(0.7, 0.86, chipN.add(age.mul(0.14)).add(band.mul(0.12)).add(drift.r.sub(0.5).mul(0.3)).sub(0.06));
  const depth = drift.b.mul(0.7).add(0.3).mul(age.mul(0.045).add(0.018)).mul(band.mul(0.7).add(0.9)).mul(mix(1, 0.4, slab));
  const inset = grain.a.mul(0.006).add(0.003).add(bite.mul(depth)).mul(close).toVar();
  const edge = mix(float(1), saturate(d.sub(inset).div(fw).add(0.5)), close).toVar();

  const rim = smoothstep(0.04, 0, d.sub(inset)).mul(age.mul(0.14).add(0.04));
  const scuff = smoothstep(0.55, 0.95, drift.g).mul(age.mul(0.22)).mul(beside);
  const body = age.mul(0.07).sub(0.06).add(drift.r.sub(0.5).mul(age.mul(0.16)));
  const scrub = band.mul(age.mul(0.55).add(0.2)).add(halo.mul(age.mul(0.1))).add(scuff);
  const loss = min(body.add(scrub.mul(drift.r.mul(0.8).add(0.6))).add(rim), 0.8).mul(mix(1, 0.6, slab)).toVar();

  const flake = r3.mul(0.2).add(0.15).toVar();
  const ev = grain.a.mul(float(0.55).sub(flake)).add(grain.b.mul(flake)).add(streak.a.mul(0.25)).add(streak.g.mul(0.2)).sub(0.5).mul(1.6).add(0.5).toVar();
  const soft = clamp(px.mul(12), 0.04, 0.5).toVar();
  const far = smoothstep(0.02, 0.08, px.mul(0.6).add(deep.mul(0.4))).toVar();
  const cover = mix(smoothstep(loss.sub(soft), loss.add(soft), ev), saturate(loss).oneMinus(), far).toVar();
  const film = cover.mul(0.88).add(0.12);
  const keep = film.mul(edge).toVar();

  const under = mix(G[0], mix(G[1], G[2], step(1.5, ground)), step(0.5, ground)).mul(grain.a.sub(0.5).mul(mix(0.7, 0.2, far)).add(0.95));
  const thin = mix(0.75, 1, saturate(ev.sub(loss).mul(3)));
  const grime = float(0.9).sub(age.mul(0.1)).add(drift.g.sub(0.5).mul(0.14)).add(streak.r.sub(0.5).mul(0.1))
    .sub(band.mul(age.mul(0.2).add(0.12))).sub(streak.b.mul(halo).mul(0.12)).sub(beside.mul(drift.b.mul(0.1).add(0.02)));
  const faded = mix(col, vec3(T.luminance(col)), age.mul(0.18).add(0.06));
  const worn = faded.mul(saturate(grime)).mul(mix(thin, 0.93, far)).mul(vec3(1, 0.985, 0.95)).mul(grain.a.sub(0.5).mul(0.3).add(1));
  const pale = vec3(0.99, 1, 1.02).mul(T.luminance(G[1]).mul(2.1)).mul(streak.g.mul(0.1).add(grain.a.sub(0.5).mul(0.26)).add(0.95).sub(band.mul(0.14)).sub(age.mul(0.05)));
  const paint = mix(worn, pale, slab);
  return [mix(under, paint, keep), keep];
}
