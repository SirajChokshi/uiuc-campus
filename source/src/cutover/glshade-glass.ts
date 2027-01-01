import { NO_GROUND, WIN } from './glshade-tables.ts';
import { If, float, int, vec2, vec3, mix, max, min, clamp, smoothstep, saturate, dot, abs, fract, floor, length, normalize, select, step, texture, reflect, lum, grey, fade, sq, roll, hash3, unpack, tangent, type Frag, type N } from './glshade-tsl.ts';

const bit = (f: N, b: number): N => f.bitAnd(int(b)).notEqual(int(0));
const on = (f: N, b: number): N => select(bit(f, b), float(1), float(0));
const cov = (d: N, aa: N): N => saturate(float(0.5).sub(d.div(aa)));
const rect = (p: N, x0: N, x1: N, y0: N, y1: N, aa: N): N => cov(max(max(float(x0).sub(p.x), p.x.sub(x1)), max(float(y0).sub(p.y), p.y.sub(y1))), aa);
const fillOf = (F: Frag): N => grey(F.env.amb, 0.3);

function opening(p: N, h: N, shape: N, cont: N): N {
  const ax = abs(p.x).toVar(), side = ax.sub(h.x).sub(cont.mul(100)).toVar(), bot = p.y.negate().sub(h.y).toVar();
  const d = max(side, abs(p.y).sub(h.y)).toVar();
  If(shape.equal(int(1)), () => {
    const rise = min(h.x, h.y.mul(0.9)).toVar(), R = h.x.mul(h.x).add(rise.mul(rise)).div(rise.mul(2)).toVar();
    d.assign(max(max(side, bot), select(p.y.greaterThan(h.y.sub(rise)), length(vec2(p.x, p.y.sub(h.y.sub(R)))).sub(R), float(-100))));
  }).ElseIf(shape.equal(int(2)), () => {
    const R = h.x.mul(1.7).toVar(), sp = max(h.y.sub(h.x.mul(1.55)), 0).toVar();
    d.assign(max(max(side, bot), select(p.y.greaterThan(sp), length(vec2(ax.add(R).sub(h.x), p.y.sub(sp))).sub(R), float(-100))));
  }).ElseIf(shape.equal(int(7)), () => { d.assign(length(p.div(h)).sub(1).mul(min(h.x, h.y))); });
  return d;
}

function mirror(F: Frag, R: N, N: N, Tg: N, ground: N, across: N, tall: N, px: N): N {
  const E = F.env, sky = fillOf(F).toVar();
  const away = select(across.greaterThan(0), mix(30, clamp(across, 12, 60), 0.4), float(30));
  const run = min(away.div(max(dot(R, N), 0.25)), 200).toVar();
  const q = F.P.add(R.mul(run)).toVar(), y = q.y.sub(ground).toVar();
  const k = select(tall.greaterThan(0), mix(1, clamp(tall.div(15), 0.75, 1.6), 0.4), float(1));
  const x = dot(q, Tg).add(dot(N, vec3(37, 0, 91)));
  const lod = clamp(max(px.mul(run.div(max(F.dist, 1)).add(1)).mul(6), 1).log2().add(0.8), 0.8, 4);
  const st = texture(F.street, vec2(fract(x.div(128)), clamp(y.div(k.mul(32)), 0.01, 0.99).oneMinus())).level(lod).toVar();
  const c = st.rgb.div(lum(st.rgb).add(0.62));
  const facing = max(dot(E.sun, N).negate(), 0);
  const lit = sky.mul(1.6).add(min(E.light.mul(facing.mul(0.7 / Math.PI)), sky.mul(4)));
  const wall = grey(c, 0.3).mul(lit).mul(mix(0.8, 1, smoothstep(0, 10, y)));
  const up = mix(sky.mul(2.1), grey(E.amb, 0.8).mul(vec3(0.85, 1, 1.25)).mul(1.6), smoothstep(0.05, 0.7, R.y));
  const floorC = vec3(0.14, 0.135, 0.13).mul(sky.mul(1.4).add(E.light.mul(max(E.sun.y, 0).mul(0.35 / Math.PI))));
  return mix(mix(up, wall, st.a), floorC, fade(-1, 1.2, y));
}

interface Pane { c: N; h: N; id: N; seed: N; f0: N; flags: N; ground: N; across: N; tall: N; sill: N; lamp: N; room: N; wall: N; N: N; Tg: N; px: N; shop: N; upper: N }

function glaze(F: Frag, g: Pane): N {
  const E = F.env, V = F.V.negate().toVar();
  const so = fract(vec2(g.seed.mul(0.1371), g.seed.mul(0.2913))).mul(97).toVar();
  const r1 = hash3(g.id.add(so)).toVar(), r2 = hash3(g.id.mul(1.37).add(so.yx).add(23.7)).toVar();
  const coat = on(g.flags, WIN.coat).toVar(), home = on(g.flags, WIN.home).toVar(), calm = on(g.flags, WIN.calm).toVar();
  const shop = max(on(g.flags, WIN.shop), g.shop).mul(g.upper.oneMinus()).toVar();
  const detail = fade(0.1, 0.3, g.px.div(max(min(g.h.x, g.h.y).mul(2), 0.5))).toVar();
  const pn = normalize(g.N.add(g.Tg.mul(r2.x.sub(0.5).mul(0.02).mul(detail))).add(vec3(0, r2.y.sub(0.5).mul(0.02).mul(detail), 0))).toVar();
  const cosv = saturate(dot(V, pn).negate()).toVar(), u = cosv.oneMinus(), u4 = sq(sq(u)).toVar();
  const fr = min(g.f0.add(g.f0.oneMinus().mul(u4.mul(1.3).div(u4.mul(0.5).add(1)))), vec3(0.7)).toVar();
  const R0 = reflect(V, pn).toVar();
  const R = normalize(R0.add(g.N.mul(max(float(0.03).sub(dot(R0, g.N)), 0)))).toVar();
  const rad = grey(mirror(F, R, g.N, g.Tg, g.ground, g.across, g.tall, g.px), mix(1, 0.4, calm));
  const sky = fillOf(F).toVar();
  const refl = roll(rad.mul(fr), lum(sky).mul(0.9).add(0.01));

  const nl = max(dot(E.sun, g.N), 0).toVar();
  const day = sky.mul(0.9).toVar(), S = E.light.mul(nl.mul(0.6 / Math.PI)).toVar();
  const fill = day.add(S.mul(0.5)).toVar();
  const lampOn = max(shop, step(r1.y, g.lamp.mul(mix(0.8, 0.3, home)))).toVar();
  const lamp = vec3(1, 0.86, 0.7).mul(lampOn.mul(mix(0.008, 0.022, shop))).toVar();
  const wallC = mix(vec3(1), min(g.wall.div(max(lum(g.wall), 0.05)), vec3(1.6)), 0.4).toVar();
  const flatC = wallC.mul(fill).mul(0.09).add(lamp).toVar();
  const inside = flatC.mul(r1.z.mul(0.5).add(0.75)).toVar();
  const share = mix(mix(mix(0.5, 0.8, home), 0.1, shop), 0.12, coat).toVar();
  const cloth = vec3(0.62, 0.6, 0.56).mul(day.mul(0.7).add(S.mul(0.4))).add(lamp).toVar();

  If(detail.greaterThan(0.01), () => {
    const d = vec3(dot(V, g.Tg), V.y, max(cosv, 0.15)).toVar();
    const sl = d.xy.div(d.z).toVar();
    const W = max(g.room.y, g.h.x.add(0.3)).toVar(), lo = g.h.y.negate().sub(g.sill).toVar(), hi = max(g.h.y.add(0.35), lo.add(2.7)).toVar();
    const deep = mix(3.5, 6.5, r1.x).add(shop.mul(3)).toVar();
    const s2 = select(abs(sl.x).lessThan(1e-3), vec2(1e-3, sl.y), sl).toVar();
    s2.y.assign(select(abs(s2.y).lessThan(1e-3), float(1e-3), s2.y));
    const ox = clamp(g.room.x, W.negate(), W).toVar();
    const tx = select(s2.x.greaterThan(0), W, W.negate()).sub(ox).div(s2.x).toVar();
    const ty = select(s2.y.greaterThan(0), hi, lo).sub(g.c.y).div(s2.y).toVar();
    const tz = deep;
    const t = max(min(min(tx, ty), tz), 0).toVar();
    const hit = vec2(ox, g.c.y).add(sl.mul(t)).toVar();
    const face = float(1).toVar();
    If(t.equal(ty), () => { face.assign(select(s2.y.greaterThan(0), float(0.85), float(1.2))); })
      .ElseIf(t.equal(tx), () => { face.assign(0.85); })
      .Else(() => {
        const up = hit.y.sub(lo).toVar();
        const m = fade(0.5, 1.3, abs(hit.x.sub(r2.y.sub(0.5).mul(W)))).mul(fade(0.7, 1.1, up));
        const bay = floor(vec2(hit.x.div(1.2), up.div(0.45))).toVar(), sh = hash3(bay.add(so)).toVar();
        const shelf = mix(1, sh.x.mul(0.9).add(0.55), shop.mul(fade(1.8, 2.1, up)).mul(fade(0.03, 0.12, g.px)));
        face.assign(m.mul(0.4).oneMinus().mul(shelf));
      });
    const fall = float(1.6).div(t.mul(0.45).add(1));
    const box = wallC.mul(fill).mul(fall.mul(face).mul(0.09).mul(r1.z.mul(0.5).add(0.75))).toVar();
    const gl = abs(fract(vec2(hit.x, t).div(1.8)).sub(0.5)).mul(1.8).toVar();
    const panel = select(t.equal(ty).and(s2.y.greaterThan(0)), fade(0.2, g.px.mul(4).add(0.35), max(gl.x, gl.y)).mul(5).add(0.8), smoothstep(lo, hi, hit.y).mul(0.8).add(0.6));
    box.addAssign(lamp.mul(mix(float(1), panel, shop)));
    If(r2.z.lessThan(share), () => {
      const aa = g.px.mul(1.5).add(0.01).toVar(), drop = r1.x.mul(0.75).add(0.15);
      const side = home.greaterThan(0.5).and(r1.y.lessThan(0.45));
      const m = select(side, cov(g.h.x.sub(abs(g.c.x)).sub(g.h.x.mul(drop.mul(0.6))), aa), cov(g.h.y.sub(g.c.y).sub(g.h.y.mul(2).mul(drop)), aa));
      box.assign(mix(box, cloth.mul(r2.x.mul(0.4).add(0.7)), m.mul(0.92)));
    });
    inside.assign(mix(mix(inside, cloth, share.mul(0.4)), box, detail));
  }).Else(() => { inside.assign(mix(inside, cloth, share.mul(0.4))); });

  const edge = min(g.h.x.sub(abs(g.c.x)), g.h.y.sub(abs(g.c.y)));
  const occ = mix(0.8, 1, smoothstep(0, 0.25, edge));
  const pass = mix(vec3(0.8, 0.84, 0.83), vec3(0.4), coat).mul(lum(fr).oneMinus());
  return refl.add(inside.mul(pass).mul(occ));
}

function bars(c: N, h: N, dg: N, grid: N, fw: N, flags: N, cont: N, aa: N): N {
  const inner = c.add(h).div(h.mul(2));
  const l = abs(fract(inner.mul(grid).add(0.5)).sub(0.5)).mul(h.mul(2)).div(grid).toVar();
  const bar = select(cont.greaterThan(0.5), fw, select(grid.x.mul(grid.y).greaterThan(6), fw.mul(0.35), fw.mul(0.6))).mul(0.6).toVar();
  const fd = min(select(bit(flags, WIN.noOuter), float(10), dg.negate().sub(fw.mul(1.3))), l.x.sub(bar)).toVar();
  fd.assign(min(fd, select(grid.y.greaterThan(1.5), l.y.sub(bar), float(10))));
  fd.assign(min(fd, select(bit(flags, WIN.rail), abs(c.y).sub(fw.mul(0.7)), float(10))));
  fd.assign(min(fd, select(bit(flags, WIN.transom), abs(c.y.sub(h.y.sub(min(h.y.mul(0.5), 0.6)))).sub(fw.mul(0.7)), float(10))));
  return cov(fd, aa);
}

export function windows(F: Frag, painted: boolean, calmWall: (k: N) => void) {
  const A = F.rec(0), B = F.rec(1), C = F.rec(2), D = F.rec(3), G = F.rec(4), H = F.rec(5);
  const flags = int(D.w.add(0.5)).toVar();
  const grid = vec2(fract(H.x.div(16)).mul(16), floor(H.x.div(16))).toVar();
  const N = F.N, Tg = tangent(N).toVar();
  const px = max(F.foot.div(max(abs(dot(F.V, N)), 0.1).sqrt()), 1e-4).toVar(), aa = px.mul(1.4).toVar();
  const cell = A.xy.toVar(), size = A.zw.toVar(), mid = B.xy.toVar(), grp = B.z.toVar(), fw = C.w.toVar();
  const f0 = D.rgb.toVar(), uv = F.uv.toVar(), trim = int(0).toVar();
  const src = F.k[0];
  if (painted) {
    cell.assign(vec2(F.k[0], F.k[1])); size.assign(vec2(F.k[2], F.k[3])); mid.assign(cell.mul(0.5));
    const code = int(F.k[4].add(0.5)).toVar(), kind = code.bitAnd(int(7)).toVar();
    trim.assign(code.shiftRight(int(3)));
    const run = kind.equal(int(3)).or(kind.equal(int(4)));
    const cont = select(F.row.greaterThan(0), bit(flags, WIN.cont).or(run.and(flags.bitAnd(int(7)).notEqual(kind))), run);
    flags.assign(flags.bitAnd(int(~(7 | WIN.cont | WIN.coat))).bitOr(kind).bitOr(select(cont, int(WIN.cont), int(0))).bitOr(select(kind.equal(int(4)), int(WIN.coat), int(0))));
    If(F.row.equal(0), () => { fw.assign(0.05); grid.assign(vec2(clamp(floor(size.x.div(0.8).add(0.5)), 1, 4), select(size.y.greaterThan(1.3), float(2), float(1)))); });
    fw.assign(abs(fw));
    If(run, () => { grp.assign(1); }).ElseIf(grp.greaterThan(1.5), () => { size.x.assign(min(size.x.add(grp.mul(0.24)), cell.x)); });
    If(kind.equal(int(4)).and(F.row.equal(0)), () => { f0.assign(vec3(0.12, 0.16, 0.22)); });
    If(F.k[5].greaterThan(0.5), () => calmWall(F.k[5].sub(1)));
  } else {
    fw.assign(max(fw, 0));
    If(src.lessThan(0.5), () => {
      f0.assign(clamp(F.albedo, vec3(0.08), vec3(0.3)));
      If(uv.x.equal(0).and(uv.y.equal(0)), () => { uv.assign(vec2(dot(F.P, Tg), F.P.y)); });
    }).ElseIf(src.greaterThan(2.5), () => { f0.assign(F.tint); });
  }
  const single = cell.x.lessThan(0.01).toVar();
  const safe = max(cell, vec2(0.3)).toVar();
  const id = select(single, vec2(0), floor(uv.div(safe))).toVar();
  const gc = uv.sub(id.mul(safe)).sub(mid).toVar();
  const cont = on(flags, WIN.cont).toVar(), shape = flags.bitAnd(int(7)).toVar();
  If(cont.greaterThan(0.5), () => { grp.assign(1); });
  const gw = size.x.div(grp).toVar(), gx = gc.x.add(size.x.mul(0.5)).toVar();
  const gi = clamp(floor(gx.div(gw)), 0, grp.sub(1)).toVar();
  const h = vec2(max(gw.mul(0.5).sub(select(grp.greaterThan(1.5), float(0.12), float(0))), 0.05), size.y.mul(0.5)).toVar();
  const c = vec2(gx.sub(gi.add(0.5).mul(gw)), gc.y).toVar();
  if (!painted) c.assign(vec2(select(cont.greaterThan(0.5), c.x, clamp(c.x, h.x.negate(), h.x)), clamp(c.y, h.y.negate(), h.y)));
  const dg = opening(c, h, shape, cont).toVar();
  const park = painted ? shape.equal(int(6)) : null;

  const near = fade(0.06, 0.25, px).toVar();
  const farK = painted ? smoothstep(0.15, 0.45, px.div(min(gw, size.y))).toVar() : float(0);
  const open = painted ? cov(dg, aa).toVar() : float(1);

  if (painted) {
    const ghw = size.x.mul(0.5).add(cont.mul(100)).toVar(), room = cell.y.sub(size.y).mul(0.5).toVar();
    const trimC = min(unpack(H.z), vec3(0.72)).toVar(), acc = unpack(H.w).toVar();
    const paint = (m: N, col: N) => { const k = m.mul(farK.oneMinus()).toVar(); F.albedo.assign(mix(F.albedo, col, k)); F.metal.mulAssign(k.oneMinus()); F.rough.assign(mix(F.rough, 0.85, k)); };
    If(farK.lessThan(0.99), () => {
      If(bit(trim, 32), () => paint(cov(abs(gc.x).sub(ghw), aa), acc));
      If(bit(trim, 16), () => {
        const sw = min(min(ghw.mul(0.9), 0.5), cell.x.sub(size.x).mul(0.5).sub(0.15)).toVar();
        If(sw.greaterThan(0.05), () => paint(rect(vec2(abs(gc.x), gc.y), ghw.add(0.11), ghw.add(0.11).add(sw), h.y.negate(), h.y, aa), acc));
      });
      If(bit(trim, 8), () => paint(cov(dg.sub(select(shape.equal(int(0)), float(0.11), float(0.2))), aa), trimC));
      If(bit(trim, 2), () => paint(rect(gc, ghw.add(0.1).negate(), ghw.add(0.1), h.y.add(0.02), h.y.add(min(room, 0.24)), aa), trimC));
      If(bit(trim, 1), () => paint(rect(gc, ghw.add(0.1).negate(), ghw.add(0.1), h.y.negate().sub(0.13), h.y.negate(), aa), trimC));
      If(shape.equal(int(5)), () => {
        paint(rect(gc, ghw.negate(), ghw, cell.y.mul(-0.5), h.y.negate(), aa), acc);
        paint(rect(gc, ghw.negate(), ghw, h.y.add(0.12), min(cell.y.mul(0.5).sub(0.05), h.y.add(1.12)), aa), acc.mul(0.9));
      });
    });
  }

  const ground = select(G.y.greaterThan(NO_GROUND + 1), G.y, F.env.ground).toVar();
  const span = max(floor(float(4).div(safe.x).add(0.5)), 1).toVar(), sw = safe.x.mul(span).toVar(), sx = floor(uv.x.div(sw)).toVar();
  const rid = select(single, vec2(0), vec2(sx, id.y)).toVar();
  const inRun = select(single, c.x, uv.x.sub(sx.add(0.5).mul(sw))).toVar();
  const joined = cont.greaterThan(0.5).or(span.greaterThan(1.5));
  const at = vec2(select(cont.greaterThan(0.5), inRun, c.x), c.y).toVar(), half = vec2(select(cont.greaterThan(0.5), sw.mul(0.5), h.x), h.y).toVar();
  const isRoom = painted ? float(0) : step(2.5, src), upper = painted ? float(0) : step(3.5, src);

  const frame = float(0).toVar();
  if (!painted) If(single, () => {
    If(F.k[1].greaterThan(0.5), () => {
      const bw = size.x.div(F.k[1]).toVar(), f = c.x.add(h.x).div(bw);
      const e = min(h.x.sub(abs(c.x)), h.y.sub(abs(c.y)));
      frame.assign(fade(float(0.025).sub(px), px.add(0.025), min(abs(fract(f.add(0.5)).sub(0.5)).mul(bw), e)));
    });
  }).Else(() => { If(fw.greaterThan(0), () => { frame.assign(bars(c, h, dg, grid, fw, flags, cont, aa).mul(mix(0.4, 1, near))); }); });
  else If(fw.greaterThan(0).and(park!.not()), () => { frame.assign(bars(c, h, dg, grid, fw, flags, cont, aa).mul(mix(0.4, 1, near))); });

  const col = vec3(0).toVar();
  If(painted ? open.greaterThan(0.001).and(farK.lessThan(0.999)) : frame.lessThan(0.999), () => {
    col.assign(glaze(F, {
      c: at, h: half, id: rid, seed: G.x, f0, flags, ground, across: G.z, tall: G.w, sill: B.w, lamp: H.y,
      room: vec2(select(joined, inRun, c.x), select(single, h.x.add(0.5), select(joined, sw.mul(0.5), h.x.add(0.8)))),
      wall: painted ? vec3(1) : select(single, unpack(H.z), vec3(1)), N, Tg, px, shop: float(isRoom).mul(float(upper).oneMinus()), upper: float(upper),
    }));
  });
  F.cell.assign(rid);
  const frameC = C.rgb;
  if (painted) {
    const avg = mix(size.x.div(cell.x), float(1), cont).mul(size.y.div(cell.y));
    const m = mix(open, avg, farK).toVar();
    const farC = fillOf(F).mul(f0.mul(1.6).add(0.05));
    If(park!, () => {
      F.albedo.assign(mix(F.albedo, vec3(0.03), m)); F.ao.assign(mix(F.ao, 0.3, m)); F.sun.assign(mix(1, 0.2, m)); F.metal.mulAssign(m.oneMinus());
    }).Else(() => {
      const fm = frame.mul(farK.oneMinus()).toVar();
      F.albedo.assign(mix(F.albedo, frameC.mul(fm), m));
      F.emissive.addAssign(mix(col.mul(frame.oneMinus()), farC, farK).mul(m));
      F.rough.assign(mix(F.rough, 0.6, m)); F.metal.mulAssign(m.oneMinus()); F.spec.assign(m.mul(fm.oneMinus()).oneMinus());
      F.glass.assign(m.mul(fm.oneMinus()));
    });
  } else {
    F.albedo.assign(frameC.mul(frame)); F.emissive.assign(col.mul(frame.oneMinus()));
    F.rough.assign(0.6); F.metal.assign(0); F.ao.assign(1); F.spec.assign(frame); F.glass.assign(frame.oneMinus());
  }
}

export function clear(F: Frag) {
  const N = select(dot(F.N, F.V).lessThan(0), F.N.negate(), F.N).toVar(), Tg = tangent(N).toVar();
  const cosv = saturate(dot(F.V, N)).toVar(), u4 = sq(sq(cosv.oneMinus())).toVar();
  const fr = min(F.k[0].add(F.k[0].oneMinus().mul(u4).mul(0.7)), 0.7).toVar();
  const R = reflect(F.V.negate(), N).toVar();
  const sky = fillOf(F);
  const rad = mirror(F, R, N, Tg, F.env.ground, float(0), float(0), F.px);
  const a = saturate(F.alpha.oneMinus().mul(fr.oneMinus()).oneMinus()).toVar();
  F.emissive.assign(roll(grey(rad, 0.5).mul(fr), lum(sky).mul(0.5).add(0.01)).div(max(a, 0.05)));
  F.alpha.assign(a); F.albedo.assign(vec3(0)); F.metal.assign(0); F.rough.assign(0.5); F.spec.assign(0); F.ao.assign(1); F.glass.assign(1);
}

export function inside(F: Frag) {
  const lampC = mix(vec3(0.95, 0.97, 1), vec3(1, 0.88, 0.76), F.k[1]);
  const shape = F.N.y.mul(0.25).add(F.N.x.mul(0.1)).add(0.75);
  const lit = F.albedo.mul(lampC.mul(F.k[0].mul(shape)).add(fillOf(F).mul(0.25)));
  F.emissive.assign(roll(F.emissive.mul(0.8).add(lit.mul(0.5)).mul(0.6), 0.09));
  F.metal.assign(0); F.rough.assign(1); F.spec.assign(0); F.ao.assign(0); F.sun.assign(0);
}
