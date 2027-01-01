import * as TSL from 'three/tsl';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import type { Extra } from '../table.ts';
import { A_STEP, B_STEP, CELLS, HEAVY_TEXEL, PITCH_FROM, PITCH_STEP, Z_FROM, Z_STEP } from './heavy-code.ts';

type N = any;
const { abs, atan, cos, exp2, float, floor, fract, length, max, min, mix, positionGeometry: p, saturate, select, sign, sin, smoothstep, step, vec2, vec3, vec4, If } = TSL as N;

const hash = (x: N) => fract(sin(x.mul(127.1)).mul(4375.8545));
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const field = (v: N, at: number, n: number) => { const k = floor(v.add(0.5).div(at)); return k.sub(floor(k.add(0.5).div(n)).mul(n)); };

export const HEAVY_WEB = 13, HEAVY_GONE = 14, HEAVY_INSIDE = 4;
export const FIRST_HEAVY = HEAVY_WEB - 0.5;

function cutEdge(cut: N, q: N, half: N) {
  const corner = field(cut, 1, 4).toVar(), i = field(cut, 4, 32).toVar(), j = field(cut, 128, 32).toVar();
  const sx = field(corner, 1, 2).mul(2).sub(1), sy = field(corner, 2, 2).mul(2).sub(1);
  const a = max(i.mul(A_STEP), 0.01).mul(half.x).toVar(), b = max(min(j, 20).mul(B_STEP).add(max(j.sub(20), 0).mul(0.4)), 0.01).mul(half.y).toVar();
  const dx = half.x.sub(q.x.mul(sx)), dy = half.y.sub(q.y.mul(sy));
  const d = dx.mul(b).add(dy.mul(a)).sub(a.mul(b)).div(length(vec2(a, b)));
  return select(i.greaterThan(0.5), d, float(9));
}

export function heavyWindows(extra: Extra, t0: N, t1: N, seed: N, front: N, side: N, half: N, spot: N, mid: N, own: N, craze: (level: N, inside: N) => [N, N]) {
  const t2 = extra.read(HEAVY_TEXEL).toVar();
  const on = field(t2.x, 1, 2), inside = field(t2.x, 2, 2).toVar();
  const z0 = field(t2.x, 4, 2048).mul(Z_STEP).add(Z_FROM), pitch = field(t2.x, 8192, 1024).mul(PITCH_STEP).add(PITCH_FROM);
  const cell = min(max(floor(mid.sub(z0).div(pitch)), 0), CELLS - 1).toVar(), right = step(0, p.x).toVar();
  const upper = step(6.5, cell).toVar();
  const word = mix(mix(t0.x, t0.y, upper), mix(t0.z, t0.w, upper), right);
  const scale = floor(exp2(cell.sub(upper.mul(7)).mul(3)).add(0.5)).toVar();
  const k = floor(word.add(0.5).div(scale)).toVar();
  const head = t1.x;
  const state = mix(field(head, 256, 8), k.sub(floor(k.add(0.5).div(8)).mul(8)), side).toVar();
  const r = hash(own.add(4.1)).toVar();

  const wq = floor(min(half.x, 1.57).div(0.025).add(0.5)).toVar(), hq = floor(min(half.y, 1.25).div(0.02).add(0.5)).toVar();
  const lo3 = (v: N) => field(v, 1, 8).mul(2048), hi3 = (v: N) => field(v, 8, 8).mul(2048);
  const any = max(max(field(t1.y, 1, 16), field(t1.y, 2048, 16)), max(field(t1.z, 1, 16), field(t1.z, 2048, 16)));
  const web0 = vec4(spot, field(head, 1, 256).add(floor(r.mul(15)).mul(256)), inside.mul(HEAVY_INSIDE).add(HEAVY_WEB).mul(step(0.5, any)));
  const web1 = vec4(field(t1.y, 1, 2048).add(lo3(wq)), field(t1.y, 2048, 2048).add(hi3(wq)), field(t1.z, 1, 2048).add(lo3(hq)), field(t1.z, 2048, 2048).add(hi3(hq)));

  const rearCut = field(head, 2048, 2048).mul(2).toVar();
  let c1: N = rearCut.mul(side.oneMinus()).toVar(), c2: N = float(0);
  for (const rec of [t1.w, t2.y, t2.z, t2.w]) {
    const flanks = field(rec, 65536, 4).toVar();
    const hit = step(abs(field(rec, 4096, 16).sub(cell)), 0.5).mul(mix(field(flanks, 1, 2), step(1.5, flanks), right)).mul(side);
    const c = field(rec, 1, 4096).mul(hit).toVar(), free = step(c1, 0.5).toVar();
    c2 = c2.add(c.mul(free.oneMinus()).mul(step(c2, 0.5))).toVar();
    c1 = c1.add(c.mul(free)).toVar();
  }
  const open = state.sub(3).div(4);
  const gone0 = vec4(spot, open, inside.mul(HEAVY_INSIDE).add(HEAVY_GONE));
  const gone1 = vec4(cutEdge(c1, spot, half), cutEdge(c2, spot, half), floor(r.mul(63)), min(half.y, 3.9).add(floor(min(half.x, 7.9).mul(20)).mul(4)));
  const [k0, k1] = craze(select(state.greaterThan(0.5), state.mul(0.25).add(0.15), float(0)), inside);
  const gone = state.greaterThan(3.5), isFront = front.greaterThan(0.5);
  return { on, v0: select(isFront, web0, select(gone, gone0, k0)), v1: select(isFront, web1, select(gone, gone1, k1)) };
}

function runners(o: N, n: number, reach: N, seed: N, px: N) {
  const r = length(o).toVar();
  const turn = atan(o.y, o.x).mul(n / (2 * Math.PI)).add(n).toVar();
  const i = floor(turn).toVar(), h = hash(i.add(seed)).toVar(), g = hash(i.mul(1.7).add(seed).add(3.3)).toVar();
  const kink = (f: number, o2: N) => abs(fract(r.mul(f).add(o2)).sub(0.5)).sub(0.25);
  const wander = kink(1.7, h.mul(9)).mul(0.3).add(kink(6.1, g.mul(9)).mul(0.08));
  const c = h.mul(0.5).add(0.25).add(wander);
  const off = abs(fract(turn).sub(c)).mul((2 * Math.PI) / n).mul(r);
  const len = reach.mul(g.mul(g).mul(1.1).add(0.2)).toVar();
  const width = max(px.mul(0.6), 0.0018);
  return fall(width.mul(0.4), width.mul(1.3), off).mul(fall(len.mul(0.7), len, r)).mul(saturate(float(0.004).div(max(px, 0.001))).mul(0.55).add(0.45));
}

export function drawHeavy(f: { at: N; hit: N; kind: N; more: N }, gx: N, gy: N, view: (t: N) => N, crack: N, hole: N) {
  const d = max(length(gx), length(gy)).toVar();
  const inside = step(HEAVY_WEB + HEAVY_INSIDE - 0.5, f.kind).toVar(), kind = f.kind.sub(inside.mul(HEAVY_INSIDE));
  const seen = mix(1, 0.3, inside).toVar();
  If(kind.lessThan(HEAVY_WEB + 0.5), () => {
    const m = floor(f.more.add(0.5)).toVar(), info = floor(f.hit.add(0.5)).toVar();
    const parts = field(info, 1, 4).toVar(), bar = field(info, 4, 64).div(63).toVar(), seed = field(info, 256, 16).mul(7.1).toVar();
    const top = floor(m.add(0.5).div(2048)).toVar(), webs = m.sub(top.mul(2048)).toVar();
    const hw = max(top.x.add(top.y.mul(8)).mul(0.025), 0.1).toVar(), hh = max(top.z.add(top.w.mul(8)).mul(0.02), 0.1).toVar();
    const u = f.at.x.div(hw).toVar();
    const split = step(0.5, parts).toVar(), four = step(1.5, parts).toVar(), right = step(0, u).toVar();
    const outer = step(bar, abs(u)).mul(four).toVar();
    const inner = mix(float(0), bar, outer), rim = mix(mix(float(1), bar, four), float(1), outer);
    const lo = mix(float(-1), mix(rim.negate(), inner, right), split).mul(hw).toVar(), hi = mix(float(1), mix(inner.negate(), rim, right), split).mul(hw).toVar();
    const quad = mix(mix(webs.y, webs.x, outer), mix(webs.z, webs.w, outer), right);
    const A = mix(mix(webs.x, mix(webs.x, webs.y, right), split), quad, four).toVar();
    const B = webs.y.mul(split.oneMinus()).toVar();
    const cx = lo.add(hi).mul(0.5), pw = hi.sub(lo).mul(0.5).toVar();
    const id = seed.add(right.mul(split).mul(3.7)).add(outer.mul(5.3)).toVar();

    const one = (code: N, s: N, size: number) => {
      const lvl = field(code, 1, 16).div(15).toVar(), amp = step(0.01, lvl).toVar();
      const at = vec2(cx.add(field(code, 16, 16).div(15).mul(2).sub(1).mul(pw)), field(code, 256, 8).div(7).mul(2).sub(1).mul(hh));
      const o = f.at.sub(at).toVar(), ang = hash(s).mul(6.2832).toVar();
      const R = min(max(min(pw, hh).mul(1.5), 0.6), 0.95).mul(size).toVar();
      const cs = cos(ang).toVar(), sn = sin(ang).toVar(), k = float(0.5).div(R).toVar();
      const rot = (q: N) => vec2(q.x.mul(cs).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(cs))).mul(k);
      const q = rot(o).toVar(), rr = length(q).mul(2).toVar();
      const lim = lvl.mul(0.9).add(0.2).toVar();
      const on = fall(lim.mul(0.8), lim.add(0.001), rr).mul(step(rr, 0.98)).mul(amp).toVar();
      const t = readSheet(SHEET.laminate, q.add(0.5), rot(gx).mul(0.6), rot(gy).mul(0.6)).toVar(), sl = signed(t.yz).toVar();
      const gain = mix(1.2, 3.4, smoothstep(0.001, 0.008, d));
      const web = saturate(t.x.mul(on).mul(mix(mix(0.42, 0.2, inside), 1, smoothstep(0.05, 0.3, rr))).mul(gain));
      const reach = lvl.mul(1.5).add(0.15).mul(min(max(pw.add(hh), 0.7), 1.3)).mul(size).toVar();
      const lines = max(runners(o, 7, reach, s, d), runners(o, 4, reach.mul(0.9), s.add(11.3), d).mul(smoothstep(0.5, 0.75, lvl))).mul(amp);
      return { cover: max(web, lines.mul(0.7)), tilt: vec2(sl.x.mul(cs).add(sl.y.mul(sn)), sl.y.mul(cs).sub(sl.x.mul(sn))).mul(on) };
    };
    const a = one(A, id, 1), b = one(B, id.add(17.9), 0.8);
    const edge = mix(float(1), smoothstep(0.0, 0.03, min(f.at.x.sub(lo), hi.sub(f.at.x))), split).toVar();
    crack.assign(vec4(view(vec3(a.tilt.add(b.tilt).mul(0.4).mul(seen).mul(edge), 0)), saturate(max(a.cover, b.cover)).mul(seen).mul(edge)));
  }).Else(() => {
    const m = f.at, T = 1 / 0.3, r = f.more.z.div(63).toVar();
    const m1 = gx.mul(T).toVar(), m2 = gy.mul(T).toVar(), uv = m.mul(T).add(r.mul(7)).toVar();
    const fine = readSheet(SHEET.tempered, uv, m1, m2).toVar(), coarse = signed(readSheet(SHEET.tempered, uv.mul(0.23), m1.mul(0.23), m2.mul(0.23)).yz).toVar();
    const wide = floor(f.more.w.mul(0.25).add(0.002)).toVar(), hw = wide.div(20).toVar(), hh = f.more.w.sub(wide.mul(4)).toVar();
    const ex = hw.sub(abs(m.x)).toVar(), ey = hh.sub(abs(m.y)).toVar(), ec = min(f.more.x, f.more.y).toVar();
    const e = min(min(ex, ey), ec).sub(max(float(0.06).sub(length(vec2(max(ex, 0), max(ey, 0)))), 0)).toVar();
    const along = select(ec.lessThan(min(ex, ey)), m.x.add(m.y).mul(0.7).add(11), select(ex.lessThan(ey), m.y.add(sign(m.x).mul(7)), m.x.add(sign(m.y).mul(3)))).add(r.mul(20)).toVar();
    const tooth = (k: number, s: number) => {
      const q = along.mul(k).add(s).toVar(), n = floor(q), h = hash(n.add(s)).toVar(), t = fract(q), tip = fract(h.mul(7.3)).mul(0.6).add(0.2);
      return select(t.lessThan(tip), t.div(tip), t.oneMinus().div(tip.oneMinus())).mul(h.mul(0.7).add(0.3).mul(h));
    };
    const v = m.y.div(hh).toVar();
    const patch = sin(along.mul(5.3)).mul(sin(along.mul(2.1).add(1))).mul(0.5).add(0.6);
    const big = min(max(min(hw, hh).div(0.3), 0.7), 1.6).toVar();
    const teeth = tooth(11, 0.3).mul(0.06).add(tooth(29, 1.7).mul(0.02)).mul(patch).mul(big);
    const sill = mix(1.7, 0.7, smoothstep(-0.9, 0.1, v));
    const depth = min(float(0.016).mul(big).add(teeth).add(max(coarse.x, 0).mul(0.025)).mul(sill), min(hw, hh).mul(0.45)).toVar();
    const cling = step(f.hit.mul(1.3), coarse.y.mul(0.5).add(0.55).sub(v.mul(0.3))).mul(step(0.02, f.hit.oneMinus()));
    const rim = max(step(e, depth), cling).toVar();
    hole.assign(rim.oneMinus());
    const grit = mix(saturate(fine.x.mul(1.2)).mul(0.5).add(0.16), float(0.4), smoothstep(0.003, 0.009, d));
    const lip = smoothstep(depth.sub(0.012), depth, e).mul(0.25);
    crack.assign(vec4(view(vec3(signed(fine.yz).mul(0.2).mul(rim), 0)), rim.mul(saturate(grit.add(lip))).mul(mix(1, 0.6, inside))));
  });
}
