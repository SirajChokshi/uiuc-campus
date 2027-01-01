import * as TSL from 'three/tsl';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import { PANE } from '../../panes.ts';
import type { Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import type { Extra } from '../table.ts';
import { FOCUS, INSET } from './code.ts';
import { drawHeavy, FIRST_HEAVY, heavyWindows } from './heavy-shading.ts';

export const shading: Shading = {};

type N = any;
const { abs, attribute, cos, float, floor, fract, length, max, min, mix, positionGeometry: p, saturate, select, sign, sin, smoothstep, step, vec2, vec3, vec4, If } = TSL as N;

const hash = (x: N) => fract(sin(x.mul(127.1)).mul(4375.8545));
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const field = (v: N, at: number, n: number) => { const k = floor(v.add(0.5).div(at)); return k.sub(floor(k.add(0.5).div(n)).mul(n)); };
const unq = (v: N, at: number, n: number) => field(v, at, n).div(n - 1);
const bi = (v: N, at: number, n: number) => unq(v, at, n).mul(2).sub(1);

const WEB = 5, CRAZE = 6, GONE = 7, INSIDE = 4;
export const FIRST_KIND = WEB - 0.5;

export function windows(extra: Extra | undefined, seed: N, out: N, was: [N, N]): [N, N] {
  if (!extra) return was;
  const pane: N = attribute('vcol', 'vec3'), spot: N = attribute('uv', 'vec2'), tag: N = attribute('surf', 'vec4');
  const t0 = extra.read(SLOT.glass).toVar(), t1 = extra.read(SLOT.glass + 1).toVar();
  const is = (k: number): N => step(abs(pane.x.sub(k)), 0.5);
  const front = is(PANE.front).toVar(), side = is(PANE.side).toVar(), half = pane.yz;
  const tagged = step(0.5, tag.x);

  const mid = p.z.sub(spot.x).toVar(), split = unq(t1.w, 1, 1024).mul(20).sub(10);
  const aft = step(split, mid).mul(tagged.oneMinus()).toVar(), right = step(0, p.x);
  const code = mix(t0.y, mix(mix(t0.z, t0.w, right), mix(t1.x, t1.y, right), aft), side).toVar();
  const focus = field(code, 32768, 128).toVar();
  const meant = max(step(focus, 0.5), step(abs(mid.sub(focus.sub(1).div(126).mul(20).sub(10))), FOCUS));
  const craze = unq(code, 1, 64).mul(meant).toVar(), open = unq(code, 64, 32).mul(meant).toVar();
  const web = unq(t0.x, 1, 128).toVar(), second = field(t0.x, 128, 32), inside = field(t0.x, 4096, 2);

  const own = seed.mul(11).add(floor(mid.mul(side).mul(8).add(0.37)).mul(0.39)).add(sign(p.x).mul(side).mul(1.7)).add(pane.x.mul(5.3)).toVar();
  const r = hash(own.add(4.1)).toVar();

  const a = vec2(bi(t1.z, 1, 32), bi(t1.z, 32, 32)).mul(half).toVar(), b = vec2(bi(t1.z, 1024, 32), bi(t1.z, 32768, 32)).mul(half);
  const size = min(max(half.x.div(0.8), 1), 1.8);
  const web0 = vec4(spot.sub(a), web, inside.mul(INSIDE).add(WEB).mul(step(0.001, web)));
  const web1 = vec4(b.sub(a), r.mul(6.2832), size.add(second.mul(2)));

  const from = vec2(bi(code, 2048, 16), hash(own.add(2.3)).mul(0.7).sub(0.55)).mul(half);
  const craze0 = vec4(spot.sub(from), craze, inside.mul(INSIDE).add(CRAZE).mul(step(0.001, craze)));
  const craze1 = vec4(half, r, 0);

  const v = spot.y.div(half.y).toVar(), up = saturate(v.mul(0.5).add(0.5));
  const inset = (c: N, at: number) => unq(c, at, 16).mul(INSET).mul(aft);
  const lo = mix(inset(t1.w, 1024), inset(t0.x, 8192), up).sub(1), hi = float(1).sub(mix(inset(t1.w, 16384), inset(t0.x, 131072), up));
  const u = mix(spot.x.div(half.x).sub(lo.add(hi).mul(0.5)).div(max(hi.sub(lo).mul(0.5), 0.15)), tag.w, tagged);
  const gone0 = vec4(u, v, open, inside.mul(INSIDE).add(GONE));
  const gone1 = vec4(spot, floor(r.mul(63)), min(half.y, 3.9).add(floor(min(half.x, 7.9).mul(20)).mul(4)));

  const gone = step(0.001, open).toVar();
  const H = heavyWindows(extra, t0, t1, seed, front, side, half, spot, mid, own, (level, within) => [
    vec4(spot.sub(vec2(hash(own.add(6.1)).sub(0.5), hash(own.add(2.3)).mul(0.6).sub(0.6)).mul(half)), level, within.mul(INSIDE).add(CRAZE).mul(step(0.001, level))), craze1]);
  const heavy = H.on.greaterThan(0.5);
  const mine0 = select(heavy, H.v0, select(front.greaterThan(0.5), web0, select(gone.greaterThan(0.5), gone0, craze0)));
  const mine1 = select(heavy, H.v1, select(front.greaterThan(0.5), web1, select(gone.greaterThan(0.5), gone1, craze1)));
  const use = extra.slot.greaterThan(0.5).and(out.lessThan(0.5)).and(pane.x.greaterThan(0.5));
  return [select(use, mine0, was[0]), select(use, mine1, was[1])];
}

const SPAN = 1.0;

export function drawWindows(f: { at: N; hit: N; kind: N; more: N }, gx: N, gy: N, view: (t: N) => N, crack: N, hole: N) {
  If(f.kind.greaterThan(FIRST_HEAVY), () => drawHeavy(f, gx, gy, view, crack, hole)).Else(() => drawCar(f, gx, gy, view, crack, hole));
}

function drawCar(f: { at: N; hit: N; kind: N; more: N }, gx: N, gy: N, view: (t: N) => N, crack: N, hole: N) {
  const d = max(length(gx), length(gy)).toVar();
  const inside = step(WEB + INSIDE - 0.5, f.kind).toVar(), kind = f.kind.sub(inside.mul(INSIDE)).toVar();
  const seen = mix(1, 0.3, inside).toVar();
  If(kind.lessThan(WEB + 0.5), () => {
    const lvl = floor(f.more.w.mul(0.5).add(0.01)).toVar(), R = f.more.w.sub(lvl.mul(2)).mul(SPAN).toVar();
    const one = (o: N, ang: N, reach: N, shown: N, amp: N) => {
      const cs = cos(ang).toVar(), sn = sin(ang).toVar(), k = float(0.5).div(reach).toVar();
      const rot = (q: N) => vec2(q.x.mul(cs).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(cs))).mul(k);
      const q = rot(o).toVar(), rr = length(q).mul(2).toVar(), dir = q.div(max(rr.mul(0.5), 1e-4));
      const lim = shown.mul(float(1).add(dir.x.mul(dir.y).mul(0.5)).add(dir.x.mul(0.12))).toVar();
      const on = fall(lim.mul(0.82), lim.add(0.001), rr).mul(step(rr, 0.98)).mul(amp).toVar();
      const t = readSheet(SHEET.laminate, q.add(0.5), rot(gx).mul(0.6), rot(gy).mul(0.6)).toVar();
      const s = signed(t.yz).toVar();
      return { cover: t.x.mul(on).mul(mix(mix(0.55, 0.2, inside), 1, smoothstep(0.05, 0.3, rr))), tilt: vec2(s.x.mul(cs).add(s.y.mul(sn)), s.y.mul(cs).sub(s.x.mul(sn))).mul(on) };
    };
    const A = one(f.at, f.more.z, R, f.hit.mul(0.95).add(0.14), float(1));
    const two = lvl.div(31);
    const B = one(f.at.sub(f.more.xy), f.more.z.add(2.4), R.mul(0.75), two.mul(0.8).add(0.15), step(0.5, lvl));
    const gain = mix(1.2, 3.6, smoothstep(0.001, 0.008, d));
    const cover = saturate(max(A.cover, B.cover).mul(gain));
    crack.assign(vec4(view(vec3(A.tilt.add(B.tilt).mul(0.4).mul(seen), 0)), cover.mul(seen)));
  }).ElseIf(kind.lessThan(CRAZE + 0.5), () => {
    const half = f.more.xy, T = 1 / 0.4;
    const uv = f.at.mul(T).add(f.more.z.mul(5)).toVar();
    const t = readSheet(SHEET.tempered, uv, gx.mul(T), gy.mul(T)).toVar(), s = signed(t.yz).toVar();
    const K = T * 0.3, big = signed(readSheet(SHEET.tempered, uv.mul(0.3).add(0.37), gx.mul(K * 0.3), gy.mul(K * 0.3)).yz).toVar();
    const o = length(f.at).toVar(), dir = f.at.div(max(o, 1e-3)).toVar();
    const reach = f.hit.mul(1.5).add(0.45).mul(half.x.add(half.y)).toVar();
    const on = fall(reach.mul(0.8), reach, o.add(big.x.mul(0.12))).toVar();
    const far = smoothstep(0.004, 0.012, d).toVar();
    const grid = mix(saturate(t.x.mul(1.4)).mul(0.7).add(0.06), float(0.24), far);
    const rings = smoothstep(0.55, 1, sin(o.mul(34).add(big.y.mul(4)))).mul(fall(0.15, 0.7, o)).mul(0.3);
    const spokes = smoothstep(0.8, 1, sin(dir.x.mul(9).add(dir.y.mul(6)).add(f.more.z.mul(9)).add(big.x))).mul(fall(0.2, 0.9, o)).mul(0.3);
    const heart = fall(0.0, 0.3, o).mul(0.45);
    const dense = f.hit.mul(0.45).add(0.6).add(rings).add(spokes).add(heart).mul(big.x.mul(0.35).add(s.y.mul(0.6)).add(1));
    crack.assign(vec4(view(vec3(s.mul(on).mul(0.16).mul(seen), 0)), saturate(grid.mul(dense).mul(on)).mul(0.85).mul(seen)));
  }).Else(() => {
    const m = f.more.xy, T = 1 / 0.3, r = f.more.z.div(63).toVar();
    const m1 = gx.mul(T).toVar(), m2 = gy.mul(T).toVar(), uv = m.mul(T).add(r.mul(7)).toVar();
    const fine = readSheet(SHEET.tempered, uv, m1, m2).toVar(), coarse = signed(readSheet(SHEET.tempered, uv.mul(0.23), m1.mul(0.23), m2.mul(0.23)).yz).toVar();
    const wide = floor(f.more.w.mul(0.25).add(0.002)).toVar(), hw = wide.div(20), hh = f.more.w.sub(wide.mul(4));
    const ex = float(1).sub(abs(f.at.x)).mul(hw), ey = float(1).sub(abs(f.at.y)).mul(hh);
    const e = min(ex, ey).sub(max(float(0.07).sub(length(vec2(max(ex, 0), max(ey, 0)))), 0)).toVar();
    const along = select(ex.lessThan(ey), m.y.add(sign(m.x).mul(7)), m.x.add(sign(m.y).mul(3))).add(r.mul(20)).toVar();
    const tooth = (k: number, s: number) => {
      const q = along.mul(k).add(s).toVar(), n = floor(q), h = hash(n.add(s)).toVar(), t = fract(q), tip = fract(h.mul(7.3)).mul(0.6).add(0.2);
      return select(t.lessThan(tip), t.div(tip), t.oneMinus().div(tip.oneMinus())).mul(h.mul(0.7).add(0.3).mul(h));
    };
    const patch = sin(along.mul(5.3)).mul(sin(along.mul(2.1).add(1))).mul(0.5).add(0.6);
    const teeth = tooth(13, 0.3).mul(0.055).add(tooth(31, 1.7).mul(0.02)).mul(patch);
    const sill = mix(1.5, 0.75, smoothstep(-0.8, 0.2, f.at.y));
    const depth = float(0.022).add(teeth).add(max(coarse.x, 0).mul(0.025)).mul(sill).mul(min(hh.div(0.2), 1.2)).toVar();
    const left = f.hit.oneMinus();
    const cling = step(f.hit.mul(1.3), coarse.y.mul(0.5).add(0.55).sub(f.at.y.mul(0.3))).mul(step(0.02, left));
    const rim = max(step(e, depth), cling).toVar();
    hole.assign(rim.oneMinus());
    const grit = mix(saturate(fine.x.mul(1.2)).mul(0.5).add(0.16), float(0.36), smoothstep(0.003, 0.009, d));
    const lip = smoothstep(depth.sub(0.012), depth, e).mul(0.25);
    crack.assign(vec4(view(vec3(signed(fine.yz).mul(0.2).mul(rim), 0)), rim.mul(saturate(grit.add(lip))).mul(mix(1, 0.6, inside))));
  });
}
