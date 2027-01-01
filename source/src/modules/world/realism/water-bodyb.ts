
import * as TSL from 'three/tsl';
import type { Kind } from './water-site.ts';
import { SKIN, type WaterSkins } from './water-tex.ts';

type N = any;
type RGB = [number, number, number];
const T = TSL as N;
const { If, vec2, vec3, mix, max, min, smoothstep, saturate, dot, exp, clamp, sqrt } = T;

export const BODY: Record<Exclude<Kind, 'pool'>, { body: RGB; absorb: RGB; stones: number }> = {
  pond: { body: [0.046, 0.052, 0.020], absorb: [2.8, 2.5, 3.8], stones: 0.1 },
  lake: { body: [0.052, 0.058, 0.021], absorb: [2.6, 2.3, 3.6], stones: 0.2 },
  creek: { body: [0.036, 0.042, 0.024], absorb: [1.95, 1.65, 2.7], stones: 0.35 },
  canal: { body: [0.033, 0.041, 0.025], absorb: [1.85, 1.55, 2.5], stones: 0.3 },
  ditch: { body: [0.054, 0.052, 0.028], absorb: [2.4, 2.3, 3.4], stones: 0.2 },
  garden: { body: [0.036, 0.044, 0.021], absorb: [2.5, 2.2, 3.2], stones: 0.2 },
};

export const BED = {
  silt: [0.108, 0.100, 0.064] as RGB,
  gravel: [0.112, 0.107, 0.082] as RGB,
  algae: [0.055, 0.062, 0.030] as RGB,
  shore: [0.048, 0.044, 0.031] as RGB,
  mean: [0.094, 0.090, 0.058] as RGB,
};
const MUD_L = 0.0635, PEBBLE_L = 0.1118;
export const GRAZE = 2.6, STEEP = 0.9;
export const VEIL = 0.75;

export interface BodyIn {
  albedo: N; through: N; deep: N; murk: N; gravel: N; pool: N;
  p: N; gx: N; gy: N; V: N; dist: N; depth: N; full: N; off: N; hard: N;
  macro: N; mid: N; slope: N; crest: N; caus: N; moving: N; nearK: N; Z: N;
  skins: WaterSkins; far: boolean; rich: boolean;
}

const lum = (c: N) => dot(c, vec3(0.2126, 0.7152, 0.0722));
const col = (c: RGB) => vec3(c[0], c[1], c[2]);
const seenThrough = (murk: N, d: N, slant: N) => exp(murk.mul(d).mul(slant).negate()).mul(VEIL);
const column = (body: N, seen: N) => body.mul(mix(vec3(1), vec3(1.12, 1.15, 1.05), saturate(seen.y.mul(1.6))));

export function naturalBody(o: BodyIn) {
  const { albedo, through, deep, murk, gravel, p, gx, gy, V, dist, depth, full, off, hard, macro, mid, slope, crest, caus, moving, nearK, Z, skins, far, rich } = o;
  If(o.pool.lessThan(0.5), () => {
    const hue = smoothstep(0.25, 0.75, macro.y.add(mid.y.sub(0.5).mul(0.3)));
    const body = deep.mul(mix(0.85, 1.2, macro.x)).mul(mix(vec3(1.08, 0.98, 0.94), vec3(0.92, 1.03, 1.04), hue)).toVar();
    const slant = mix(GRAZE, STEEP, smoothstep(0.1, 0.6, V.y)).mul(mix(1, 1.6, smoothstep(14, 45, dist))).toVar();
    if (far) {
      const seen = seenThrough(murk, depth, slant).toVar();
      albedo.assign(mix(column(body, seen), col(BED.mean), seen));
      return;
    }
    const wander = mix(0.65, 1.5, smoothstep(0.2, 0.8, mid.x.add(macro.y.sub(0.5).mul(0.6))));
    const d = max(depth, full.mul(0.85).mul(hard)).mul(wander).toVar();
    const seen = seenThrough(murk, d, slant).toVar();
    through.assign(seen);
    albedo.assign(body);
    If(seen.y.greaterThan(0.015), () => {
      const fade = smoothstep(0.015, 0.06, seen.y).toVar();
      const lean = V.xz.negate().mul(0.75).div(sqrt(V.y.mul(V.y).mul(0.5625).add(0.4375))).add(slope.mul(3.0));
      const at = p.add(lean.mul(min(d, 1.0))).toVar();
      const soft = d.mul(slant).mul(4.0).add(1.5).toVar();
      const s1 = skins.inv(SKIN.mud).mul(0.55).toVar();
      const a = skins.color(SKIN.mud, at.mul(s1), gx.mul(s1).mul(soft), gy.mul(s1).mul(soft)).toVar();
      const la = mix(1, clamp(lum(a.rgb).div(MUD_L), 0.5, 1.6), 0.6).toVar();
      const bed = col(BED.silt).mul(la).mul(mix(0.85, 1.15, mid.y)).toVar();
      const wall = smoothstep(0, 1.5, off).oneMinus().mul(hard);
      let weed: N = mid.y.mul(0.7).add(a.w.mul(0.3));
      if (rich) {
        const turn = (v: N) => vec2(v.x.mul(0.6).sub(v.y.mul(0.8)), v.x.mul(0.8).add(v.y.mul(0.6)));
        const r = turn(at).toVar(), rx = turn(gx).mul(soft).toVar(), ry = turn(gy).mul(soft).toVar();
        const n = Z.sample(r.div(4.3)).grad(rx.div(4.3), ry.div(4.3)).toVar();
        const s2 = skins.inv(SKIN.pebbles).mul(0.8).toVar();
        const b = skins.color(SKIN.pebbles, r.mul(s2), rx.mul(s2), ry.mul(s2)).toVar();
        const lb = mix(1, clamp(lum(b.rgb).div(PEBBLE_L), 0.5, 1.5), 0.5);
        const stony = gravel.add(n.x.sub(0.5).mul(0.8)).add(mid.x.sub(0.5).mul(-0.6)).add(b.w.sub(a.w).mul(0.3));
        bed.assign(mix(bed, col(BED.gravel).mul(lb), smoothstep(0.45, 0.72, stony).mul(0.8)));
        weed = mid.y.mul(0.35).add(n.y.mul(0.35)).add(n.w.mul(0.3)).add(a.w.sub(0.5).mul(0.2));
      } else bed.assign(mix(bed, col(BED.gravel).mul(la), saturate(gravel)));
      const cover = smoothstep(0.42, 0.75, weed.add(wall.mul(0.08)).add(macro.x.sub(0.5).mul(0.3)).add(moving.mul(-0.03))).mul(0.6);
      bed.assign(mix(bed, col(BED.algae).mul(la), cover));
      bed.assign(mix(bed, col(BED.shore).mul(la), smoothstep(0, 0.15, d).oneMinus().mul(hard.oneMinus()).mul(0.85)));
      const c = caus.sub(0.25).mul(0.35).mul(smoothstep(0.03, 0.2, d)).mul(smoothstep(0.6, 1.4, d).oneMinus()).mul(nearK);
      const haze = column(body, seen.mul(fade)).mul(crest.sub(0.5).mul(0.3).mul(fade).add(1));
      albedo.assign(mix(haze, bed.mul(c.add(1)), seen.mul(fade)));
    });
  });
}
