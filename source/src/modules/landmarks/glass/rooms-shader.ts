import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { PANE, SURFACES } from '../kit.ts';
import { windowRooms } from '../textures.ts';
import { FACADE_WIN, SHEET_GRID, SHEET_MARK, SPANDREL } from './glass.ts';
import { EYE, SHAPES, seeRoom, type Ops, type Shape } from './room.ts';

type N = any;
const T: N = TSL;
const f = (a: N): N => (typeof a === 'number' ? T.float(a) : a);
const OPS: Ops<N> = {
  add: (a, b) => f(a).add(b), sub: (a, b) => f(a).sub(b), mul: (a, b) => f(a).mul(b), div: (a, b) => f(a).div(b),
  min: (a, b) => T.min(f(a), b), max: (a, b) => T.max(f(a), b), abs: (a) => T.abs(f(a)), floor: (a) => T.floor(f(a)),
  mix: (a, b, t) => T.mix(f(a), f(b), f(t)), step: (e, x) => T.step(f(e), f(x)), sat: (a) => T.saturate(f(a)),
  v: (a) => f(a).toVar(),
};

const NEAR = 0.05, FAR = 0.11;

export function tracedRooms(srf: N, st: N) {
  const { vec2, vec4, float, mix, step, floor, fract, max, min, If, select } = T;
  const all = windowRooms(), kinds = [all.pane, all.facade, all.curtain, all.sheet];
  const table = T.uniformArray(kinds.flatMap((k) => k.rows.map((r) => new THREE.Vector4(...r))), 'vec4');
  const out = vec4(1, 0, 0, 0).toVar('roomOut'), tint = float(0).toVar('roomTint'), tilt = vec2(0).toVar('roomTilt');
  const is = (i: number) => T.abs(srf.x.sub(i)).lessThan(0.5);
  const sheet = is(SURFACES.glass).and(srf.z.greaterThan(SHEET_MARK - 0.5));
  const any = is(PANE).or(is(SURFACES.facade)).or(is(SURFACES.curtain)).or(sheet);

  const run = () => {
    const P = T.positionWorld, q = st.toVar();
    const dx = T.dFdx(P).toVar(), dy = T.dFdy(P).toVar(), ux = T.dFdx(q).toVar(), uy = T.dFdy(q).toVar();
    If(any, () => {
      const pane = is(PANE), wall = is(SURFACES.curtain), far = is(SURFACES.facade);
      const pick = (a: N, b: N, c: N, d: N) => select(pane, f(a), select(far, f(b), select(wall, f(c), f(d)))).toVar();
      const grid = pick(vec2(4, 4), vec2(4, 4), vec2(2, 4), vec2(SHEET_GRID[0], SHEET_GRID[1]));
      const [x0, y0, x1, y1] = FACADE_WIN;
      const open = pick(vec4(0.02, 0.02, 0.96, 0.96), vec4(x0, y0, x1 - x0, y1 - y0), vec4(0, SPANDREL, 1, 1 - SPANDREL), vec4(0, 0, 1, 1));
      const g0 = q.mul(grid).toVar(), row = floor(g0.y).toVar();
      const g = vec2(g0.x.add(select(sheet, T.mod(row, 2).mul(0.5), float(0))), g0.y).toVar(), cell = floor(g).toVar();
      const at = g.sub(cell).sub(open.xy).div(open.zw).toVar();
      const scale = grid.div(open.zw).toVar();
      const aa = max(max(T.length(ux.mul(scale)), T.length(uy.mul(scale))), 0.002).toVar();
      const inside = select(wall, step(0, at.y), float(1));
      const weight = T.smoothstep(NEAR, FAR, aa).oneMinus().mul(inside).toVar();
      If(weight.greaterThan(0), () => {
        const det = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)).toVar(), inv = float(1).div(select(T.abs(det).lessThan(1e-12), float(1e-12), det)).toVar();
        const U = dx.mul(uy.y).sub(dy.mul(ux.y)).mul(inv).div(scale.x).toVar(), V = dy.mul(ux.x).sub(dx.mul(uy.x)).mul(inv).div(scale.y).toVar();
        const w = max(T.length(U), 0.05).toVar(), h = max(T.length(V), 0.05).toVar();
        const n = T.normalWorldGeometry, ray = P.sub(T.cameraPosition).normalize().toVar();
        const into = max(ray.dot(n).negate(), 0.25).toVar();
        const lean = (d: N, e: number, c: N) => mix(d.div(into).mul(h).clamp(-2.5, 2.5), c.sub(e).div(EYE[2]), 0.25).toVar();
        const sx = lean(ray.dot(U).div(w.mul(w)), EYE[0], at.x), sy = lean(ray.dot(V).div(h.mul(h)), EYE[1], at.y);
        const id = T.mod(cell, grid).toVar();
        const first = pick(all.pane.first, all.facade.first, all.curtain.first, all.sheet.first);
        const many = select(pane, floor(w.div(h).mul(0.75).add(0.5)).clamp(1, 4), float(1)).toVar();
        const px = at.x.clamp(0, 0.9999).mul(many).toVar(), part = floor(px).toVar(), lx = px.sub(part).toVar();
        const slot = id.y.mul(grid.x).add(id.x).toVar();
        const own = table.element(T.int(first.add(slot).add(0.5))).toVar();
        const other = table.element(T.int(first.add(select(part.greaterThan(0.5).and(own.w.lessThan(0.5)), T.mod(slot.add(part.mul(5)), 14), slot)).add(0.5))).toVar();
        const r = vec4(own.x, other.y, other.z, own.w).toVar();
        const S = (k: keyof Shape) => pick(...(kinds.map((m) => SHAPES[m.shape][k]) as [number, number, number, number]));
        const split = many.greaterThan(1.5);
        const shape = { side: select(split, float(0.15), S('side')).toVar(), below: S('below'), above: S('above'), deep: S('deep'), bays: S('bays'), bar: S('bar'), rim: S('rim'), aspect: w.div(h.mul(many)).clamp(0.3, 4).toVar() };
        const seen = seeRoom(OPS, shape, lx, at.y.clamp(0, 1).toVar(), sx.mul(many).toVar(), sy, aa, [r.x, r.y, r.z, r.w]);
        const gain = pick(all.pane.gain, all.facade.gain, all.curtain.gain, all.sheet.gain);
        out.assign(vec4(min(seen.day.mul(gain), 3), min(seen.glow, 2), seen.matte, weight));
        tint.assign(seen.warm);
        tilt.assign(vec2(fract(r.z.mul(5.3)), fract(r.z.mul(9.1))).sub(0.5).mul(0.07).mul(weight));
      });
    });
  };
  const within = (color: N): N => T.Fn((b: N) => { if (!b.material.isShadowPassMaterial) run(); return color; })();
  return { within, out, tint, tilt };
}
