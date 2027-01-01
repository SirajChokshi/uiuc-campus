import { ROAD, BIT } from './glshade-families.ts';
import { If, float, int, vec2, vec3, mix, max, min, clamp, smoothstep, saturate, dot, abs, fract, floor, length, normalize, select, step, grey, v3, fade, peak, low, sq, hash3, line, green, type Frag, type N } from './glshade-tsl.ts';

const foot2 = (F: Frag): N => max(abs(F.dx).add(abs(F.dy)), vec2(0.0008)).toVar();

function grain(F: Frag): N {
  const p = F.P.xz;
  const a = F.noise(p, 1 / 2.3).toVar(), b = F.noise(p.yx.add(17.3), 1 / 13).toVar();
  return vec3(a.b.sub(0.5), a.g.add(b.g).mul(0.5).sub(0.5), b.r.sub(0.5)).toVar();
}

export function road(F: Frag) {
  const conc = F.k[0], lot = F.k[1];
  const g = grain(F);
  const q = F.P.zx.toVar(), fp = max(abs(F.px3.zx).add(abs(F.py3.zx)), vec2(0.0008)).toVar();
  const pitch = float(3.5).toVar(), load = float(0).toVar(), age = float(0.55).toVar(), seed = float(3).toVar(), edge = float(9).toVar(), across = float(0).toVar();
  If(F.row.greaterThan(0).and(lot.lessThan(0.5)), () => {
    const A = F.rec(0), B = F.rec(1), C = F.rec(2);
    q.assign(vec2(F.uv.x.sub(A.x), F.uv.y.sub(A.w))); fp.assign(foot2(F));
    pitch.assign(A.y); age.assign(B.z); seed.assign(B.w.add(1)); across.assign(F.uv.x);
    const ln = floor(q.x.div(A.y));
    const open = int(C.z.add(0.5));
    const ends = select(open.bitAnd(int(1)).notEqual(int(0)), smoothstep(C.x, C.x.add(6), F.uv.y), float(1))
      .mul(select(open.bitAnd(int(2)).notEqual(int(0)), fade(C.y.sub(6), C.y, F.uv.y), float(1)));
    load.assign(select(ln.greaterThanEqual(0).and(ln.lessThan(A.z)), B.y.mul(ends), float(0)));
    edge.assign(select(B.x.greaterThan(0.5), max(B.x.sub(abs(F.uv.x)), 0), float(9)));
  });
  const lane = q.x.div(pitch).toVar(), lf = fract(lane).toVar();
  const tw = abs(abs(lf.sub(0.5)).mul(pitch).sub(min(pitch.mul(0.26), 0.9)));
  const track = smoothstep(0, 1, saturate(float(1.2).sub(tw.mul(1.6)))).mul(load).toVar();
  const oil = fade(0.1, 0.6, abs(lf.sub(0.5)).mul(pitch)).mul(load).mul(saturate(g.y.add(0.5))).toVar();
  const mottle = g.z.mul(0.3).add(g.y.mul(0.12)).toVar();
  const rag = edge.add(g.y.mul(0.8)).add(g.x.mul(0.3)).toVar();
  If(conc.greaterThan(0.5), () => {
    const al = q.y.div(4.57).toVar(), id = floor(vec2(lane, al)).toVar();
    const h = hash3(id.add(seed.mul(31))).toVar(), run = hash3(vec2(id.x, floor(id.y.div(3))).add(seed.mul(7)).add(50)).toVar();
    const seen = fade(1.2, 3.5, fp.y).toVar();
    const tone = h.x.sub(0.5).mul(0.16).add(run.x.sub(0.5).mul(0.16)).mul(seen).add(1).add(float(0.3).sub(age).mul(0.12)).add(mottle);
    const warm = h.y.sub(0.5).mul(1.6).mul(seen);
    const soak = track.mul(age.mul(0.06).add(0.2)).oneMinus().mul(oil.mul(0.2).oneMinus()).mul(fade(0.1, 1, abs(lf.sub(0.5)).mul(2)).mul(load).mul(0.08).oneMinus());
    const c = F.tint.mul(1.14).mul(vec3(0.04, 0, -0.05).mul(warm).add(1)).mul(tone.mul(soak).mul(g.x.mul(0.3).add(1))).toVar();
    c.assign(mix(c, c.mul(vec3(0.58, 0.52, 0.45)), max(fade(0.6, 1.8, rag).mul(0.8), sq(fade(0.5, 3.6, rag)).mul(0.5))));
    const jd = vec2(lane, al).sub(floor(vec2(lane, al).add(0.5))).mul(vec2(pitch, 4.57)).toVar();
    const keep = step(abs(across.sub(jd.x)), across.abs().add(edge).sub(1.2)).max(step(8.9, edge));
    const j = max(line(jd.x, float(0.008), fp.x).mul(keep), line(jd.y, float(0.009), fp.y)).mul(h.z.mul(0.4).add(0.6)).toVar();
    c.mulAssign(fade(0, 0.15, min(abs(jd.x), abs(jd.y))).mul(0.08).oneMinus());
    F.albedo.assign(mix(c, v3(ROAD.seal), j.mul(0.85)));
    F.ao.assign(j.mul(0.4).oneMinus());
    F.sun.assign(0.72);
  }).Else(() => {
    const t = mix(vec3(1), clamp(F.col.rgb.mul(2), vec3(0.7), vec3(1.3)), 0.5);
    const a = clamp(age.add(g.y.mul(0.4)), 0, 1);
    const ga = g.x.mul(0.55).add(g.y.mul(0.15)).add(1).toVar();
    const c = F.tint.mul(t).mul(mix(0.8, 1.2, a).add(mottle.mul(1.3))).mul(ga).mul(track.mul(0.22).add(1)).mul(oil.mul(0.2).oneMinus());
    F.albedo.assign(mix(c, vec3(0.17, 0.155, 0.135).mul(ga), fade(0.2, 1.3, rag).mul(0.5)));
  });
  F.rough.assign(0.88);
}

export function walk(F: Frag) {
  const size = vec2(F.k[0], F.k[1]).toVar(), q = F.uv.div(size).toVar(), id = floor(q).toVar(), f = q.sub(id).toVar();
  const h = hash3(id.add(2048)).toVar(), run = hash3(floor(id.div(vec2(4, 3))).add(700)).toVar();
  const g = grain(F), fp = foot2(F);
  const fresh = step(0.92, h.x), old = step(h.x, 0.06);
  const tone = h.y.sub(0.5).mul(0.08).add(run.z.sub(0.5).mul(0.07)).add(fresh.mul(0.15)).sub(old.mul(0.12)).add(0.97)
    .mul(g.x.mul(0.28).add(g.y.mul(0.14)).add(g.z.mul(0.1)).add(1));
  const c = F.tint.mul(mix(vec3(0.975, 1, 1.035), vec3(1.025, 1, 0.965), h.z)).mul(tone).toVar();
  const e = abs(f.sub(0.5)).oneMinus().sub(0.5).mul(size).toVar();
  const j = max(line(e.x, float(0.008), fp.x), line(e.y, float(0.008), fp.y)).toVar();
  F.albedo.assign(mix(c, vec3(0.09, 0.084, 0.076), j.mul(0.9)));
  F.ao.assign(j.mul(0.25).oneMinus());
  F.rough.assign(0.85); F.sun.assign(0.7);
}

export function curb(F: Frag) {
  const kind = F.k[0], u = F.uv.x, v = F.uv.y, wear = F.col.a;
  const g = grain(F);
  const h = hash3(vec2(floor(u.div(3)), 31)).toVar();
  const tone = g.x.mul(0.3).add(g.y.mul(0.12)).add(h.x.sub(0.5).mul(0.07)).add(1).toVar();
  const c = F.tint.mul(tone).toVar();
  F.ao.assign(1); F.rough.assign(0.85); F.sun.assign(0.72);
  If(kind.lessThan(1.5), () => {
    If(kind.greaterThan(0.5), () => {
      const flow = fade(0.03, 0.26, v.add(g.y.mul(0.08))).mul(wear).toVar();
      c.assign(mix(c.mul(flow.mul(0.25).oneMinus()), v3(ROAD.grit).mul(tone), max(flow.mul(0.5), wear.mul(0.2))));
      F.ao.assign(mix(0.6, 1, max(smoothstep(0, 0.14, v), wear.oneMinus())));
    }).Else(() => {
      const face = fade(0.08, 0.12, v).mul(wear), nose = fade(0.02, F.foot.add(0.07), abs(v.sub(0.145))).mul(wear);
      c.mulAssign(mix(1, 0.85, face).mul(nose.mul(0.12).add(1)));
      c.assign(mix(c, v3(ROAD.grit).mul(1.2), fade(0, 0.06, v.add(g.y.mul(0.05))).mul(wear).mul(0.4)));
      F.ao.assign(mix(1, 0.65, fade(0, 0.08, v).mul(wear)));
    });
    const j = line(fract(u.div(3).add(0.5)).sub(0.5).mul(3), float(0.005), max(abs(F.dx.x).add(abs(F.dy.x)), 0.0008));
    c.assign(mix(c, vec3(0.06, 0.056, 0.052), j.mul(0.8)));
  }).ElseIf(kind.lessThan(2.5), () => {
    const d = length(fract(F.uv.div(0.06)).sub(0.5)).mul(0.06);
    const dome = mix(fade(0.008, 0.016, d), float(0.35), smoothstep(0.008, 0.025, F.px));
    c.assign(mix(grey(c, wear.mul(0.25).add(0.05).oneMinus()), vec3(0.2, 0.17, 0.14), 0.12).mul(dome.mul(0.5).add(0.8)));
    F.rough.assign(0.72);
  });
  F.albedo.assign(c);
}

export function paint(F: Frag) {
  const t = F.col.rgb.div(max(peak(F.col.rgb), 1e-3)).toVar();
  const ex = int(F.extra.add(0.5)).toVar(), reach = ex.bitAnd(int(7)).toVar();
  const age = float(ex.shiftRight(int(3)).bitAnd(int(7))).div(7).mul(0.7).add(0.3).toVar();
  const under = select(ex.bitAnd(int(64)).notEqual(int(0)), v3(ROAD.concrete), v3(ROAD.asphalt));
  const base = select(low(t).lessThan(0.7), t.mul(0.35), v3(ROAD.white));
  const pc = select(t.b.lessThan(0.45).and(t.r.greaterThan(0.9)).and(t.g.greaterThan(0.3)), v3(ROAD.yellow),
    select(t.g.greaterThan(0.9).and(t.r.lessThan(0.6)), v3(ROAD.green), base)).toVar();
  const r = float(reach);
  const hw = select(r.lessThan(0.5), float(0.06), select(r.lessThan(1.5), float(0.1), select(r.lessThan(2.5), float(0.15), select(r.lessThan(3.5), float(0.25), float(0.3))))).toVar();
  const g = grain(F);
  const shape = F.k[0];
  const loss = select(shape.lessThan(0.5), age.mul(0.06).add(0.04), age.mul(0.08).add(0.1)).sub(step(1.5, shape).mul(0.08)).toVar();
  const ev = saturate(g.x.mul(0.8).add(g.y.mul(0.5)).add(0.5));
  const soft = clamp(F.px.mul(5).add(0.1), 0.1, 0.5);
  const keep = mix(smoothstep(loss.sub(soft), loss.add(soft), ev), loss.oneMinus(), smoothstep(0.03, 0.2, F.px));
  const fpv = max(abs(F.dx.y).add(abs(F.dy.y)), 0.006).toVar();
  const cover = select(r.lessThan(int(5)), mix(saturate(hw.sub(abs(F.uv.y)).sub(0.004).div(fpv).add(0.3)), float(1), smoothstep(0.1, 0.5, fpv.div(hw))), float(1));
  const worn = grey(pc, age.mul(0.08).oneMinus()).mul(g.x.mul(0.25).add(1));
  F.albedo.assign(mix(under, worn, keep.mul(cover).mul(0.92)));
  F.ao.assign(1); F.rough.assign(0.75);
}

export function turf(F: Frag) {
  const isB = F.has(BIT.blade);
  const alb = F.albedo;
  const h = float(0.6).toVar();
  If(isB, () => {
    h.assign(select(F.has(BIT.own), saturate(F.col.a), saturate(F.col.a.sub(0.85).mul(6.67))));
    If(F.k[3].greaterThan(0.5), () => {
      const mean = vec3(F.k[0], F.k[1], F.k[2]).toVar();
      alb.assign(mean.add(clamp(alb.sub(mean), mean.mul(-0.5), mean.mul(0.6)).mul(mix(0.6, 1, smoothstep(0.004, 0.015, F.foot)).mul(0.6).oneMinus())));
    });
  });
  const b = select(isB, float(1), float(0)).toVar();
  const gr = max(green(alb), b.mul(0.5)).toVar();
  const gap = max(alb.g.sub(alb.r), 0).toVar();
  alb.r.addAssign(mix(gap, min(max(alb.g.sub(alb.b), 0).mul(0.55), gap.mul(1.6)), 0.5).mul(gr).mul(0.42));
  const p = F.P.xz;
  const broad = F.noise(p, 1 / 9).r.sub(0.5).toVar(), clump = F.noise(vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8))), 1 / 5).g.sub(0.5).toVar();
  const dry = smoothstep(0.05, 0.4, broad.add(clump.mul(0.4)));
  alb.mulAssign(mix(vec3(1), mix(vec3(0.98, 1.02, 0.97), vec3(1.12, 1.03, 0.97), dry).mul(clump.mul(0.2).sub(broad.mul(0.1)).add(1)), gr));
  alb.assign(grey(alb, mix(1, 0.92, gr)));
  const k = fade(0.005, 0.016, F.foot).mul(0.35).mul(b).mul(h.sub(0.6)).toVar();
  const d = F.V.xz.negate(), L = F.env.sun;
  const az = dot(d, normalize(L.xz.add(vec2(1e-5, 0)))).div(max(length(d), 0.05)).toVar();
  const fw = saturate(az), f3 = fw.mul(fw).mul(fw).toVar();
  alb.mulAssign(mix(vec3(1), vec3(1.25, 1.1, 0.55).mul(f3.mul(0.25)).add(1), gr));
  const dirK = mix(1, saturate(az.negate()).mul(0.18).add(0.95), gr);
  F.sun.assign(k.add(1).mul(smoothstep(8, 60, F.dist).mul(0.18).mul(gr).oneMinus()).mul(mix(0.95, 0.6, gr)).mul(dirK));
  F.fill.assign(k.mul(0.6).add(1).mul(1.3));
  F.ao.assign(mix(mix(1, F.ao, 0.8), float(1), b));
  F.normal.assign(normalize(mix(vec3(0, 1, 0), F.N, b.oneMinus().mul(0.6))));
  F.rough.assign(1); F.metal.assign(0); F.spec.assign(0.3); F.foliage.assign(gr.mul(0.5));
}

export function water(F: Frag) {
  const p = F.P.xz, t = F.env.time;
  const q = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).toVar();
  const a = F.noise(vec2(q.x.mul(0.4).add(t.mul(0.08)), q.y.add(t.mul(0.35))), 1 / 5).toVar();
  const b = F.noise(vec2(q.x.mul(0.6).sub(t.mul(0.1)), q.y.mul(1.3).sub(t.mul(0.25))), 1 / 3).toVar();
  const calm = fade(8, 120, F.dist).mul(0.8).add(0.2);
  const w = vec2(a.b.sub(0.5).add(b.g.sub(0.5).mul(0.5)), b.b.sub(0.5).add(a.g.sub(0.5).mul(0.6))).mul(calm.mul(0.035)).toVar();
  const n = normalize(vec3(w.x, 1, w.y)).toVar();
  const foam = saturate(F.col.r.mul(4).sub(1).div(3)).toVar();
  F.albedo.assign(mix(F.tint.mul(0.25), vec3(0.5), foam.mul(0.6)));
  F.normal.assign(n); F.rough.assign(mix(0.1, 0.4, foam)); F.metal.assign(0); F.ao.assign(1); F.sun.assign(0.8);
}
