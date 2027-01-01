
import * as TSL from 'three/tsl';
import { laid } from '../../drive-shader/gate.ts';
import { eachAround } from '../../drive-shader/loops.ts';
import { FINISH, FINISH_STEP } from '../../finish.ts';
import { L } from '../../mesh.ts';
import type { Shading, Wound } from '../shading.ts';
import { SLOT } from '../state.ts';
import { NO_EXTRA, type Extra } from '../table.ts';
import { CODE, GRID } from './rules.ts';
import { CUT, HEAVY_SLOT, LEVELS, MID, SPLIT } from './wiring.ts';

export const shading: Shading = {};

type N = any;
const { abs, atan, attribute, dFdx, dFdy, dot, float, floor, fract, If, length, luminance, max, min, mix, positionGeometry: p, property, saturate, sin, smoothstep, step, vec2, vec3, vec4 } = TSL as N;

const surf: N = attribute('surf', 'vec4'), col: N = attribute('vcol', 'vec3'), rig: N = attribute('rig', 'vec4');
const LENS = property('vec4', 'lampLens');
const LIGHT = property('vec4', 'lampLight');
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();

const low = (v: N, n: number) => { const k = floor(v.add(0.5).div(n)); return [v.sub(k.mul(n)), k]; };
function unpack(v: N) {
  const [d, k] = low(max(v.sub(1), 0), 64), [o, g] = low(k, 16), [c, k2] = low(g, 128), [half, z] = low(k2, 16);
  const [code, stripped] = low(d, CODE.stripped);
  return { code, stripped, light: o.div(15), c, half, z };
}

export function deadBits(extra: Extra | undefined, plain: N): N {
  if (!extra) return plain;
  const t = extra.read(SLOT.lamps);
  const bit = (v: N, b: number) => step(CODE.dead - 0.5, unpack(v).code).mul(b);
  return mix(plain, bit(t.x, 1).add(bit(t.y, 2)).add(bit(t.z, 4)).add(bit(t.w, 8)), step(0.5, t.x));
}

export const plainLens = (extra: Extra): N => (extra === NO_EXTRA ? float(1) : LIGHT.y.oneMinus());
 
export const deadLens = (plain: N, gone: N): N => mix(plain, max(step(0.999, LENS.w), gone.mul(LIGHT.w)), LIGHT.y);
export const lensLight = (plain: N, gone: N): N => mix(plain, LIGHT.x.mul(gone.mul(LIGHT.w).oneMinus()), LIGHT.y);

const h1 = (v: N): N => fract(sin(v.mul(91.345)).mul(4745.53));
const h2 = (c: N): N => fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))).mul(437.585));

function pieces(q: N) {
  const c = floor(q).toVar(), f = q.sub(c).toVar();
  const d1 = float(8).toVar(), d2 = float(8).toVar(), id = float(0).toVar(), mid = vec2(0).toVar();
  eachAround('shard', (o) => {
    const r = h2(c.add(o)).toVar(), at = o.add(r.mul(0.8)).add(0.1).sub(f).toVar(), d = length(at).toVar();
    If(d.lessThan(d1), () => { d2.assign(d1); d1.assign(d); id.assign(fract(r.x.mul(7.13).add(r.y.mul(3.71)))); mid.assign(at); })
      .Else(() => { d2.assign(min(d2, d)); });
  });
  return { edge: d2.sub(d1).mul(0.5).toVar(), id, mid };
}

const stepOf = (G: { at: number; by: number }, k: N): N => k.mul(G.by).add(G.at);

function heavyLens(w: Wound, H: N, inset: N, rear: N, right: N, ch: N, code: N, light: N) {
  const pair = mix(H.xy, H.zw, rear).sub(1).toVar(), [cells, spare] = low(mix(pair.x, pair.y, right), 32768);
  const [kc, cabin] = low(low(pair.x, 32768)[1], 32), [ks, km] = low(low(pair.y, 32768)[1], 32);
  const cut = stepOf(CUT, kc).toVar(), split = stepOf(SPLIT, ks), mid = cut.add(w.hl.sub(cut).mul(stepOf(MID, km)));
  const inside = max(step(abs(ch.sub(L.cabin)), 0.5), step(abs(ch), 0.5).mul(step(0.001, abs(ch)))).toVar();
  LIGHT.x.assign(cabin.div(8).mul(inside).mul(fall(1.5, min(w.hl, 6.5), inset)).oneMinus());
  const high = step(split, p.y).toVar(), far = step(mid, inset), warn = step(L.emA - 0.5, ch).mul(step(ch, L.always + 0.5));
  const off = max(high, step(cut, inset)).toVar(), lit = step(0.5, ch).mul(inside.oneMinus()).toVar();
  const place = mix(mix(float(1), float(8), far), mix(float(4096), mix(float(64), float(512), far), warn), high);
  const k = floor(cells.add(0.5).div(place)).toVar(), cell = k.sub(floor(k.add(0.5).div(8)).mul(8)).toVar();
  const failing = step(1.5, cell), dead = step(6.5, cell);
  const asCode = mix(mix(cell.mul(4), float(16), failing), float(CODE.dead + 3), dead);
  const glow = failing.oneMinus().mul(LEVELS[0]).add(step(2.5, cell).mul(LEVELS[3])).add(step(3.5, cell).mul(LEVELS[4] - LEVELS[3]))
    .add(step(4.5, cell).mul(LEVELS[5] - LEVELS[4])).add(step(5.5, cell).mul(LEVELS[6] - LEVELS[5])).mul(dead.oneMinus());
  return { code: mix(code, asCode, off).mul(lit), light: mix(light, glow, off), off, high };
}

export function fillLens(w: Wound) {
  if (w.extra === NO_EXTRA) return;
  LENS.assign(vec4(0)); LIGHT.assign(vec4(1, 0, 0, 0));
  const px = length(dFdx(p)).add(length(dFdy(p))).mul(0.5).toVar();
  If(w.extra.slot.greaterThan(0.5), () => {
    const t = w.extra.read(SLOT.lamps).toVar();
    If(t.x.greaterThan(0.5), () => {
      LIGHT.y.assign(1);
      const inset = w.hl.sub(abs(p.z)).toVar(), rear = step(0, p.z).toVar(), right = step(0, p.x).toVar();
      const pair = mix(t.xy, t.zw, rear).toVar(), me = unpack(mix(pair.x, pair.y, right)), code = me.code.toVar();
      LIGHT.w.assign(me.stripped);
      const H = w.extra.read(HEAVY_SLOT).toVar(), shine = me.light.toVar(), heavy = step(0.5, H.x).toVar(), off = float(0).toVar(), aloft = float(0).toVar();
      const fin = floor(surf.w.add(0.5).div(FINISH_STEP)).toVar(), ch = surf.w.sub(fin.mul(FINISH_STEP)).toVar();
      If(heavy.greaterThan(0.5), () => {
        const c = heavyLens(w, H, inset, rear, right, ch, code, shine);
        const now = vec4(c.code, c.light, c.off, c.high).toVar();
        code.assign(now.x); shine.assign(now.y); off.assign(now.z); aloft.assign(now.w);
      });
      If(code.greaterThan(0.5).and(inset.lessThan(mix(float(1.8), float(99), heavy))), () => {
        const A = unpack(pair.x), B = unpack(pair.y);
        const cx = A.c.mul(GRID.x).toVar(), cy = B.c.mul(GRID.y).add(GRID.y0).toVar();
        const hw = max(A.half.mul(GRID.w), 0.05).toVar(), hh = max(B.half.mul(GRID.h), 0.035).toVar();
        const back = inset.sub(A.z.add(B.z.mul(4)).mul(GRID.z)).toVar(), ax = abs(p.x).toVar();
        const is = (k: number) => step(abs(ch.sub(k)), 0.5);
        const rel = vec2(ax.sub(cx), p.y.sub(cy)).toVar(), e = abs(rel).div(vec2(hw, hh)).toVar();
        const road = step(0.5, ch).mul(max(step(ch, L.right + 0.5), step(L.drl - 0.5, ch))).mul(step(back, 0.75)).mul(step(p.y, max(1.8, cy.add(0.45))));
        const beside = is(L.emA).add(is(L.emB)).mul(step(p.y, cy.add(0.3))).mul(step(0.1, ax)).mul(step(back, 0.6));
        const high = is(L.brake).mul(step(ax, 0.25)).mul(step(cy.add(0.12), p.y));
        const housing = step(abs(fin.sub(FINISH.trim)), 0.5).mul(step(ch, 0.5)).mul(step(rig.w, 0.5))
          .mul(step(max(e.x, e.y), 1.02)).mul(step(-0.08, back)).mul(step(back, 0.32));
        If(heavy.greaterThan(0.5), () => {
          const away = max(off, step(1.6, max(e.x, e.y))).toVar(), tile = vec2(0.16, 0.11);
          rel.assign(mix(rel, fract(vec2(ax.add(p.z), p.y).div(tile.mul(2))).sub(0.5).mul(tile.mul(1.3)), away));
          hw.assign(mix(hw, tile.x, away)); hh.assign(mix(hh, tile.y, away)); back.assign(mix(back, float(0), away));
        });
        If(mix(max(max(road, beside).sub(high), housing), float(1), heavy).greaterThan(0.5), () => {
          const seed = fract(w.seed.mul(5.31).add(right.mul(0.37)).add(rear.mul(0.61))).toVar();
          const failing = step(CODE.failing - 0.5, code).toVar(), dead = step(CODE.dead - 0.5, code).toVar();
          const bad = saturate(code.div(CODE.dead)).toVar();
          const q = vec2(rel.x.add(max(back, 0).mul(0.5)).sub(seed.sub(0.5).mul(hw).mul(0.8)), rel.y.sub(fract(seed.mul(7)).sub(0.5).mul(hh).mul(0.6))).toVar();
          const size = vec2(hw.mul(1.3), hh.mul(1.4)), r = length(q.div(size)).toVar();
          const C = 0.05, P = pieces(q.div(vec2(C * 1.4, C)).add(seed.mul(40)));
          const wide = max(px.mul(0.7), 0.0018).toVar();
          const line = (d: N, k: number) => fall(wide.mul(0.5 * k), wide.mul(1.2 * k).add(0.002), d);

          const n = 7, kink = abs(fract(r.mul(3.1).add(seed)).sub(0.5)).mul(0.03).add(sin(atan(q.y, q.x).mul(3).add(seed.mul(20))).mul(0.04));
          const turn = atan(q.y, q.x).div(6.2832).add(seed).add(kink).mul(n).toVar();
          const spoke = floor(turn).sub(floor(floor(turn).div(n)).mul(n)).toVar(), rnd = h1(spoke.add(seed.mul(13))).toVar();
          const off = abs(fract(turn).sub(rnd.mul(0.5).add(0.25))).mul(6.2832 / n).mul(length(q)).toVar();
          const len = rnd.mul(1.4).add(0.4).mul(bad.mul(1.5).add(0.8));
          const ray = fall(len.mul(0.6), len, r).mul(step(0.15, rnd)).toVar();
          const edge = P.edge.mul(C).toVar();
          const webOn = max(step(r.add(P.id), bad.mul(1.8).add(0.1)), failing.mul(step(0.35, fract(P.id.mul(5.3))))).mul(fract(P.id.mul(3.7)).mul(0.6).add(0.4)).toVar();

          const pm = rel.add(P.mid.mul(vec2(C * 1.4, C))).div(vec2(hw, hh)).toVar();
          const rim = max(abs(pm.x), abs(pm.y)).toVar();
          const lost = mix(failing.mul(step(rim.mul(0.6).add(P.id), bad.mul(0.9))), step(length(P.mid.mul(vec2(C * 1.4, C)).add(q).div(size)).mul(0.6).add(rim.mul(0.2)).add(P.id.mul(0.7)), code.sub(CODE.dead).mul(0.015).add(0.68)), dead).toVar();
          const sharp = fall(0.015, 0.045, px).toVar();
          const crack = mix(bad.mul(0.35).add(0.2), max(line(off, 1.1).mul(ray), line(edge, 1).mul(webOn)), sharp).mul(lost.oneMinus());
          const lip = max(line(off, 2.4).mul(ray), line(edge, 2).mul(webOn)).mul(sharp).mul(lost.oneMinus());
          const tall = step(hw, hh).toVar(), R = max(min(hw, hh), 0.03).toVar(), along = mix(rel, rel.yx, tall).toVar();
          const cell = R.mul(2.3), u = along.x.add(cell.mul(0.5).mul(step(R.mul(1.6), max(hw, hh)))).toVar();
          const nth = floor(u.div(cell).add(0.5)).toVar(), off2 = vec2(u.sub(nth.mul(cell)), along.y).div(R).toVar();
          const o = length(off2).toVar(), down = mix(off2.y, off2.x, tall).negate();
          const facet = h1(floor(atan(off2.y, off2.x).mul(1.6)).add(nth.mul(7.1)).add(floor(o.mul(3)).mul(3.3)).add(seed.mul(11)));
          const bowl = fall(0.8, 0.95, o).mul(smoothstep(0.22, 0.32, o)).mul(saturate(down.mul(0.6).add(0.5)).mul(0.6).add(0.25)).mul(facet.mul(0.6).add(0.6));
          const lipIn = fall(0.03, 0.1, abs(o.sub(0.9))).mul(0.35);
          const ring = saturate(bowl.add(lipIn).add(fall(0.1, 0.16, o).mul(0.45)).add(saturate(rel.y.div(hh).negate()).mul(0.12)));
          LENS.assign(vec4(saturate(crack), lost, mix(P.id, ring, lost), mix(bad.mul(0.9).add(0.05), float(1), dead)));
          const even = mix(float(1), P.id.mul(0.9).add(0.45), failing.mul(0.8));
          LIGHT.x.assign(shine.mul(even).mul(crack.mul(0.7).oneMinus()).mul(lost.mul(0.75).oneMinus()));
          LIGHT.z.assign(lip);
          If(aloft.greaterThan(0.5), () => { LENS.assign(vec4(LENS.x.mul(0.6), 0, P.id, LENS.w.min(0.5))); LIGHT.z.assign(LIGHT.z.mul(0.6)); });
        });
      });
    });
  });
}

interface Skin { color: N; rough: N; metal: N; coat: N; ao: N }

export function marLensAlone<S extends Skin>(s: S, coat: boolean): S {
  return laid('lampLaid', LENS.w.greaterThan(0), s, [], marLens, { ao: true, coat });
}

export function marLens<S extends Skin>(s: S): S {
  const on = step(0.01, LENS.w).toVar(), crack = LENS.x, hole = LENS.y, hurt = LENS.w, lip = LIGHT.z;
  const peak = max(max(col.r, col.g), max(col.b, 0.03)), hue = col.div(peak);
  const frost = mix(vec3(0.72, 0.74, 0.76), hue.mul(0.7), 0.4);
  const bright = smoothstep(0.25, 0.6, luminance(s.color));
  const dead = step(0.999, hurt).toVar();
  const kept = mix(mix(s.color.mul(mix(float(1), LENS.z.mul(0.8).add(mix(0.45, 0.75, dead)), hurt)).mul(lip.mul(mix(0.75, 0.4, dead)).oneMinus()), frost, hurt.mul(0.15).mul(dead.oneMinus())), mix(frost, vec3(0.03), bright.mul(0.8)), crack.mul(mix(0.85, 0.35, dead)));
  const chrome = mix(vec3(0.32, 0.315, 0.31), s.color.mul(1.2).add(0.08), 0.15);
  const hollow = mix(vec3(0.022, 0.021, 0.022), chrome, LENS.z);
  return {
    ...s,
    color: mix(s.color, mix(kept, hollow, hole), on),
    rough: mix(mix(s.rough, float(0.6), max(crack, hurt.mul(mix(0.5, 0.25, dead)))), mix(0.8, 0.45, LENS.z), hole),
    metal: mix(s.metal.mul(crack.oneMinus()), LENS.z.mul(0.35), hole),
    coat: s.coat.mul(max(max(hole, crack), hurt.mul(mix(0.7, 0.5, dead))).oneMinus()),
    ao: mix(s.ao, max(s.ao, 0.7).mul(0.8), hole),
  };
}
