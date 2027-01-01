
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { MODE, TRIM } from '../style.ts';

const T: N = TSL;
const { If, float, int, vec2, mix, max, min, floor, select, smoothstep, saturate, dot, length } = T;

export const SOFT = 1.15;
export const FADE = [0.25, 0.5] as const;
export const REACH = [260, 420] as const;
export const SETTLE = [20, 50] as const;

export interface Ops<X> {
  add(a: X, b: X): X; sub(a: X, b: X): X; mul(a: X, b: X): X; div(a: X, b: X): X;
  min(a: X, b: X): X; max(a: X, b: X): X; floor(a: X): X; num(v: number): X;
}

const tsl: Ops<N> = {
  add: (a, b) => a.add(b).toVar(), sub: (a, b) => a.sub(b).toVar(), mul: (a, b) => a.mul(b).toVar(), div: (a, b) => a.div(b).toVar(),
  min: (a, b) => min(a, b).toVar(), max: (a, b) => max(a, b).toVar(), floor: (a) => floor(a).toVar(), num: (v) => float(v),
};

export interface Row<X> { period: X; pitch: X; count: X; from: X; width: X }

export function coverage<X>(o: Ops<X>, r: Row<X>, x: X, f: X): X {
  const zero = o.num(0), clamp = (v: X, hi: X) => o.min(o.max(v, zero), hi);
  const each = o.mul(r.width, r.count), span = o.mul(r.pitch, r.count), last = o.sub(r.count, o.num(1));
  const sum = (at: X) => {
    const k = o.floor(o.div(at, r.period)), t = clamp(o.sub(at, o.mul(k, r.period)), span), j = o.min(o.floor(o.div(t, r.pitch)), last);
    return o.add(o.mul(k, each), o.add(o.mul(j, r.width), clamp(o.sub(o.sub(t, o.mul(j, r.pitch)), r.from), r.width)));
  };
  const h = o.mul(f, o.num(0.5));
  return clamp(o.div(o.sub(sum(o.add(x, h)), sum(o.sub(x, h))), f), o.num(1));
}

export function seenThrough<X>(o: Ops<X>, r: Row<X>, shift: X): Row<X> {
  const zero = o.num(0), back = o.max(o.sub(zero, shift), zero), cut = o.add(back, o.max(shift, zero));
  return { ...r, from: o.add(r.from, back), width: o.max(o.sub(r.width, cut), zero) };
}

export interface GridCell {
  dx: N; dy: N; P: N; N: N; T: N; B: N;
  mode: N; bits: N; carved: N; q: N; bay: N; fh: N; ww: N; wh: N; sill: N; grp: N; gap: N; cont: N; lift: N;
  recess: N;
  modelled: boolean;
  matched?: N;
}

export function matchGrid(o: GridCell) {
  const is = (m: number): N => o.mode.equal(int(m));
  const has = (b: number): N => o.bits.bitAnd(int(b)).notEqual(int(0));
  const run = o.cont.greaterThan(0.5), curved = is(MODE.arched).or(is(MODE.pointed)).or(is(MODE.round));
  const painted = o.carved.not().and(o.lift.lessThan(0.01));
  const weight = float(0).toVar(), open = float(0).toVar(), seen = float(1).toVar(), side = float(0).toVar();
  const later = float(1).toVar(), like = float(0).toVar();

  If(painted, () => {
    const foot = vec2(length(vec2(o.dx.x, o.dy.x)), length(vec2(o.dx.y, o.dy.y))).max(1e-4).toVar();
    const cell = vec2(o.bay, o.fh).max(0.05).toVar(), span = foot.div(cell).toVar();
    const f = min(foot.mul(mix(vec2(SOFT), vec2(2), smoothstep(vec2(0.25), vec2(0.5), span))), cell).toVar();
    const gw = max(o.ww.div(o.grp), 0.02).toVar(), light = max(gw.sub(o.gap.mul(2)), 0.01).toVar();
    const V = o.P.sub(T.cameraPosition).toVar(), dist = max(length(V), 1e-3).toVar();

    if (o.modelled) {
      const glassWall = is(MODE.curtain).and(o.lift.greaterThan(-0.5)).and(has(TRIM.spandrel).not());
      const carves = glassWall.not().and(run.or(o.bay.greaterThanEqual(o.ww.add(0.08)))).and(light.greaterThanEqual(0.3)).and(o.wh.greaterThanEqual(0.3))
        .and(o.sill.greaterThanEqual(0.04)).and(o.fh.sub(o.sill).sub(o.wh).greaterThanEqual(0.04));
      like.assign(select(carves, smoothstep(SETTLE[0], SETTLE[1], dist), 0));
      const deep = select(is(MODE.parking), min(0.6, o.recess.mul(1.2)), select(is(MODE.curtain), max(0.14, o.recess), o.recess.add(0.02).clamp(0.16, 0.6)));
      o.recess.assign(mix(o.recess, o.matched ? select(o.matched, o.recess, deep) : deep, like));
    }
    const shift = vec2(dot(V, o.T), dot(V, o.B)).div(max(dot(V, o.N).negate(), dist.mul(0.08))).mul(o.recess).toVar();

    const across: Row<N> = { period: cell.x, pitch: gw, count: o.grp, from: o.gap, width: light };
    const up: Row<N> = { period: cell.y, pitch: cell.y, count: float(1), from: float(0), width: o.wh };
    const x = o.q.x.sub(o.bay.sub(o.ww).mul(0.5)).toVar(), y = o.q.y.sub(o.sill).toVar();
    const alongX = (r: Row<N>): N => float(select(run, 1, coverage(tsl, r, x, f.x))).toVar();
    const ax = alongX(across), ay = coverage(tsl, up, y, f.y).toVar();
    const bx = alongX(seenThrough(tsl, across, shift.x)), by = coverage(tsl, seenThrough(tsl, up, shift.y), y, f.y).toVar();
    const hw = light.mul(0.5);
    const fill = select(is(MODE.round), 0.785, select(is(MODE.arched), min(hw, o.wh.mul(0.45)).mul(0.215).div(o.wh).oneMinus(),
      select(is(MODE.pointed), min(hw.mul(1.55), o.wh.mul(0.5)).mul(0.3).div(o.wh).oneMinus(), 1)));
    open.assign(ax.mul(ay).mul(fill));
    seen.assign(saturate(bx.mul(by).div(max(ax.mul(ay), 1e-4))));
    const jamb = ax.sub(bx).mul(ay).toVar(), head = ay.sub(by).mul(bx);
    side.assign(saturate(jamb.div(max(jamb.add(head), 1e-4))));
    weight.assign(select(curved, smoothstep(0.08, 0.25, max(foot.x.div(gw), foot.y.div(o.wh))), 1));
    const coarse = max(select(run, foot.x.div(max(o.bay, 4)), span.x), span.y);
    later.assign(max(smoothstep(FADE[0], FADE[1], coarse), smoothstep(REACH[0], REACH[1], dist)));
  });

  return {
    open: (old: N): N => mix(old, open, weight),
    glass: (old: N): N => mix(old, seen, weight),
    side: (old: N): N => mix(old, side, weight),
    far: (old: N): N => min(old, later),
    avg: (old: N): N => mix(old, open.mul(seen), weight.mul(smoothstep(REACH[0], REACH[1], length(o.P.sub(T.cameraPosition))).oneMinus())),
    occlude(col: N, ao: N, emis: N) {
      if (!o.modelled) return;
      col.mulAssign(mix(1, 0.91, like)); ao.mulAssign(mix(1, 0.85, like)); emis.mulAssign(mix(1, 0.96, like));
    },
  };
}
