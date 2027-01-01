

import * as TSL from 'three/tsl';
import { BED, CARRY, EASE, EASE_TINT, FITTED, GRAZE, STEEP, SUN_BED, SUN_VOL, VEIL, type Fitted, type RGB } from './water-leap-optics.ts';
import { KINDS } from './water-site.ts';
import { SKIN, type WaterSkins } from './water-tex.ts';

type N = any;
const T = TSL as N;
const { If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, clamp, sqrt, floor, fract, atan, sin, cos, select } = T;

const MUD_L = 0.0635, PEBBLE_L = 0.1118;

const lum = (c: N) => dot(c, vec3(0.2126, 0.7152, 0.0722));
const col = (c: RGB) => vec3(c[0], c[1], c[2]);

const held = T.property('float', 'leapFitted');

export function fittedTable(idx: N, spare: N) {
  const table = (f: (o: Fitted) => number[]): N => {
    let v: N = vec4(...f(FITTED.pond));
    for (let i = 1; i < KINDS.length; i++) {
      const k = KINDS[i];
      if (k !== 'pool') v = select(idx.equal(i), vec4(...f(FITTED[k])), v);
    }
    return T.varying(v);
  };
  const rg = table((o) => [o.shade[0], o.shade[1], o.sun[0], o.sun[1]]);
  return { ext: table((o) => [...o.ext, o.running]), shade: vec3(rg.x, rg.y, spare.y), sun: vec3(rg.z, rg.w, spare.z) };
}

export interface ColumnIn {
  fit: ReturnType<typeof fittedTable>;
  caus: N; outBed: N; outVol: N;
  p: N; gx: N; gy: N; V: N; Tr: N; dist: N; depth: N; off: N; hard: N; pool: N;
  murk: N; macro: N; mid: N; slope: N; flow: N; nearK: N; stones: N; weed: N;
  Z: N; W: N; sun: N; light: N; skins: WaterSkins;
}

function combed(Z: N, at: N, gx: N, gy: N, flow: N, running: N) {
  const turn = atan(flow.y, flow.x.add(1e-5)).div(Math.PI / 4).toVar();
  const k = floor(turn).toVar(), w = smoothstep(0.2, 0.8, fract(turn)).toVar();
  const along = mix(1, 0.42, running).toVar();
  const tap = (i: N) => {
    const j = i.sub(floor(i.div(4)).mul(4)), a = j.mul(Math.PI / 4);
    const c = cos(a).toVar(), s = sin(a).toVar();
    const into = (v: N) => vec2(v.x.mul(c).add(v.y.mul(s)).mul(along), v.y.mul(c).sub(v.x.mul(s))).div(6.1);
    return Z.sample(into(at).add(j.mul(0.37))).grad(into(gx), into(gy));
  };
  const n = mix(tap(k), tap(k.add(1)), w);
  return n.sub(0.5).div(sqrt(w.mul(w).add(w.oneMinus().mul(w.oneMinus())))).add(0.5).toVar();
}

export function fittedColumn(o: ColumnIn) {
  const { fit, V, dist, depth, mid, macro, murk } = o;
  const day = smoothstep(0.15, 1.4, lum(o.light).mul(saturate(o.sun.y))).mul(smoothstep(0.1, 0.2, o.sun.y)).mul(o.pool.oneMinus()).toVar();
  const running = fit.ext.w.toVar();
  held.assign(day.mul(running));
  const wander = mix(1.35, 0.72, smoothstep(0.25, 0.75, mid.x.mul(0.65).add(macro.y.mul(0.35)))).toVar();
  const d = depth.mul(wander).toVar();
  const slant = mix(GRAZE, STEEP, smoothstep(0.1, 0.36, V.y)).mul(mix(1, 2.0, smoothstep(13, 38, dist))).toVar();
  const seen = exp(fit.ext.xyz.mul(murk).mul(d).mul(slant).negate()).mul(VEIL).toVar();
  const open = seen.y.greaterThan(0.012).and(day.greaterThan(0));
  return { ...o, day, running, d, slant, seen, open, floorC: vec3(0).toVar(), lift: float(0).toVar() };
}
type Column = ReturnType<typeof fittedColumn>;

export function fittedBed(c: Column) {
  const { p, gx, gy, V, Tr, d, slant, off, hard, macro, mid, Z, W, skins, running, floorC } = c;
  If(c.open, () => {
    const lean = mix(V.xz.negate().mul(0.75).div(sqrt(V.y.mul(V.y).mul(0.5625).add(0.4375))), Tr.xz.div(max(Tr.y.negate(), 0.3)), 0.6);
    const at = p.add(lean.mul(mix(0.6, 0.45, running))).toVar();
    const soft = d.mul(slant).mul(2.4).add(1.4).toVar(), bx = gx.mul(soft).toVar(), by = gy.mul(soft).toVar();
    const n = combed(Z, at, gx.mul(soft.mul(0.5)), gy.mul(soft.mul(0.5)), c.flow, running);
    const s1 = skins.inv(SKIN.mud).mul(0.55).toVar();
    const a = skins.color(SKIN.mud, at.mul(s1), bx.mul(s1), by.mul(s1)).toVar();
    const la = mix(1, clamp(lum(a.rgb).div(MUD_L), 0.5, 1.6), 0.45).toVar();
    const turn = (v: N) => vec2(v.x.mul(0.6).sub(v.y.mul(0.8)), v.x.mul(0.8).add(v.y.mul(0.6)));
    const s2 = skins.inv(SKIN.pebbles).mul(0.5).toVar(), crisp = mix(1, soft, 0.7).toVar();
    const b = skins.color(SKIN.pebbles, turn(at).mul(s2), turn(gx).mul(s2).mul(crisp), turn(gy).mul(s2).mul(crisp)).toVar();
    const lb = mix(1, clamp(lum(b.rgb).div(PEBBLE_L), 0.5, 1.5), 0.75);
    const bar = smoothstep(0.3, 0.7, n.x.mul(0.6).add(mid.x.mul(0.4))).toVar();
    floorC.assign(col(BED.silt).mul(la).mul(mix(0.76, 1.24, bar)));
    const stony = c.stones.mul(0.68).add(n.x.sub(0.5).mul(0.9)).add(mid.x.sub(0.5).mul(0.6)).add(b.w.sub(a.w).mul(0.3));
    floorC.assign(mix(floorC, col(BED.gravel).mul(lb), smoothstep(0.45, 0.7, stony).mul(0.8)));
    const wall = smoothstep(0, 1.5, off).oneMinus().mul(hard);
    const weed = mid.y.mul(0.4).add(n.y.mul(0.4)).add(n.w.mul(0.2)).add(a.w.sub(0.5).mul(0.12)).add(wall.mul(0.08)).add(macro.x.sub(0.5).mul(0.3)).add(c.weed.sub(0.35).mul(0.3)).toVar();
    floorC.assign(mix(floorC, col(BED.algae).mul(la), smoothstep(0.41, 0.69, weed).mul(0.75)));
    const keep = smoothstep(0.45, 0.58, mid.y.mul(0.4).add(n.x.mul(0.6)).add(c.stones.sub(0.55).mul(0.8))).mul(smoothstep(14, 30, c.dist).oneMinus()).mul(mix(0.4, 1, running)).toVar();
    If(keep.greaterThan(0.01), () => {
      const RS = 4.6, rq = turn(at).add(n.xy.sub(0.5).mul(0.12)).div(RS).toVar(), rx = turn(gx).mul(crisp).div(RS).toVar(), ry = turn(gy).mul(crisp).div(RS).toVar();
      const rock = W.sample(rq).grad(rx, ry).z.mul(keep).toVar();
      const toward = W.sample(rq.add(turn(c.sun.xz).mul(0.022))).grad(rx, ry).z.mul(keep).toVar();
      const slab = smoothstep(0.2, 0.5, rock.add(a.w.sub(0.5).mul(0.15))).toVar();
      floorC.mulAssign(smoothstep(0.05, 0.5, toward.sub(rock)).mul(0.4).oneMinus());
      const flank = clamp(rock.sub(toward).mul(1.6), -0.4, 0.4).add(1);
      const tone = mix(vec3(0.82, 0.84, 0.86), vec3(1.15, 1.08, 1.0), smoothstep(0.35, 0.65, n.w.mul(0.5).add(mid.x.mul(0.5))));
      const stone = col(BED.stone).mul(tone).mul(la).mul(flank).mul(mix(0.6, 1.05, smoothstep(0.15, 0.8, rock)));
      floorC.assign(mix(floorC, mix(stone, col(BED.algae).mul(flank).mul(1.3), smoothstep(0.5, 0.75, weed).mul(0.5)), slab.mul(0.75)));
      c.lift.assign(slab);
    });
    floorC.mulAssign(mix(col(BED.still), vec3(1), running));
    floorC.assign(mix(floorC, col(BED.shore).mul(la), smoothstep(0, 0.15, c.depth).oneMinus().mul(hard.oneMinus()).mul(0.85)));
  });
}

export function fittedLight(c: Column) {
  const { fit, macro, mid, seen, caus, day, V } = c;
  If(day.greaterThan(0), () => {
    const hue = mix(vec3(1.06, 0.98, 0.96), vec3(0.94, 1.03, 1.03), smoothstep(0.25, 0.75, macro.y.add(mid.y.sub(0.5).mul(0.3))));
    const facet = clamp(dot(c.slope, V.xz).mul(-2.5), -0.15, 0.15).mul(c.nearK).add(1);
    const s = min(seen.mul(smoothstep(0.012, 0.05, seen.y)).mul(c.lift.mul(0.25).add(1)), VEIL).toVar();
    const haze = mix(vec3(1), vec3(1.1, 1.1, 1.02), saturate(s.y.mul(1.6)));
    const body = hue.mul(haze).mul(mix(0.9, 1.12, macro.x)).mul(facet).mul(s.oneMinus()).toVar();
    const under = c.floorC.mul(s).toVar();
    const shade = fit.shade.xyz.mul(body).add(under.mul(col(BED.shade))).toVar();

    const ease = mix(mix(0.45, 0.7, c.running), 1, smoothstep(0.12, mix(0.46, 0.5, c.running), V.y)).mul(mix(mix(1, 0.78, smoothstep(0.45, 0.7, V.y)), 1, c.running));
    const net = mix(float(1), caus, 0.45);
    const lit = fit.sun.xyz.mul(body).mul(ease).add(under.mul(col(BED.sun)).mul(net)).toVar();
    const A = mix(c.outBed.add(c.outVol), shade, day).toVar();
    const B = mix(c.outBed.mul(caus).mul(SUN_BED).add(c.outVol.mul(SUN_VOL)), lit, day);
    const carry = clamp(B.sub(A.mul(SUN_VOL)).div(CARRY - SUN_VOL), vec3(0), A).toVar();
    c.outBed.assign(carry); c.outVol.assign(A.sub(carry));
    caus.assign(CARRY / SUN_BED);
  });
}

export function easedFill(plain: N, fill: N): N {
  const f = fill.toVar();
  const taken = saturate(lum(f).div(max(lum(plain), 1e-6)).oneMinus().mul(2.5)).mul(held);
  return mix(f, plain, held.mul(EASE)).mul(mix(vec3(1), col(EASE_TINT), taken));
}
