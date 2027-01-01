
import * as TSL from 'three/tsl';
import { heavyCoat } from './heavy-coat.ts';
import { HEAVY } from './heavy-shading.ts';
import { MODE, SMEAR } from './shading.ts';

type N = any;
const { abs, float, length, luminance, max, mix, saturate, smoothstep, step, vec3, vec4, Fn, If } = TSL as N;

interface Finish { color: N; rough: N; metal: N; coat: N; gloss: N; ao: N }
interface Traces { hollow: N; scuff: N; gouge: N; chip: N; fold: N; bare: { mask: N; color: N; rough: N; metal: N; ao: N } }

export function coat(d: Traces, s: Finish, old: Finish, paint: N, open: N): Finish {
  const was = vec4(old.color, old.rough).toVar();
  const base = vec4(s.color, s.rough).toVar(), po = vec3(paint, open, s.metal).toVar();
  const F = Fn(() => {
    const C = vec4(was).toVar();
    If(MODE.x.greaterThan(0), () => {
      const col = base.xyz, on = MODE.x, o = po.y;
      const scuff = d.scuff.mul(o).toVar(), gouge = d.gouge.mul(o).toVar(), chip = d.chip.mul(o).toVar();
      const lum = luminance(col).toVar();
      const dark = smoothstep(0.08, 0.24, lum).oneMinus().toVar();
      const sheet = po.x.mul(MODE.y.oneMinus()).toVar(), moulded = po.x.mul(MODE.y).toVar(), trim = po.x.oneMinus().toVar();
      const chrome = trim.mul(smoothstep(0.5, 0.8, po.z)).toVar();

      const haze = mix(col.mul(0.45), col.add(0.1), dark);
      let c: N = mix(col, haze, scuff.mul(0.6).mul(po.x));
      c = c.mul(d.hollow.mul(o).mul(0.55).oneMinus());

      const primer = mix(vec3(0.08, 0.08, 0.08), vec3(0.24, 0.24, 0.25), dark);
      const primed = max(smoothstep(0.1, 0.6, chip), saturate(gouge.mul(1.1))).mul(sheet).toVar();
      const steel = smoothstep(0.6, 0.9, gouge).mul(sheet).toVar();
      c = mix(c, primer, primed.mul(0.85));
      c = mix(c, mix(vec3(0.16, 0.16, 0.17), vec3(0.5, 0.5, 0.51), dark), steel.mul(0.8));

      const whitened = mix(col.mul(0.5), mix(col, vec3(0.4, 0.4, 0.39), 0.4), dark);
      const raw = mix(vec3(0.07, 0.07, 0.07), vec3(0.32, 0.315, 0.31), dark);
      c = mix(c, whitened, saturate(scuff.mul(0.55).add(chip.mul(0.5))).mul(moulded));
      c = mix(c, raw, saturate(max(gouge.mul(1.2), chip.mul(0.4))).mul(moulded).mul(0.85));
      const bareTrim = trim.mul(chrome.oneMinus());
      c = mix(c, mix(col, vec3(0.25, 0.245, 0.24), 0.6), saturate(scuff.mul(0.3).add(gouge.mul(0.5))).mul(bareTrim));

      const grit = step(0.75, MODE.z).toVar(), post = step(0.25, MODE.z).mul(grit.oneMinus());
      const concrete = mix(vec3(0.14, 0.133, 0.122), vec3(0.2, 0.193, 0.183), dark);
      const like = smoothstep(0.05, 0.25, length(SMEAR.xyz.sub(col))).oneMinus();
      const dulled = mix(mix(SMEAR.xyz, vec3(luminance(SMEAR.xyz)), 0.32).mul(0.95), vec3(0.16, 0.155, 0.15), 0.15);
      const foreign = mix(dulled, mix(dulled.mul(0.5), dulled.add(0.08), dark), like);
      const left = mix(mix(foreign, vec3(0.08), post), concrete, grit);
      const cover = SMEAR.w.mul(o).mul(steel.mul(0.3).oneMinus()).mul(mix(0.85, 0.7, grit)).mul(mix(0.4, 1, po.x)).toVar();
      c = mix(c, left, cover);

      const worn = saturate(max(max(scuff.mul(0.6), max(gouge, chip)), cover)).toVar();
      const rough: N = mix(mix(base.w, float(0.64), worn), float(0.62), steel);

      const b = d.bare;
      C.assign(mix(C, vec4(mix(c, b.color, b.mask), mix(rough, b.rough, b.mask)), on));
    });
    If(HEAVY.x.greaterThan(0), () => { C.assign(heavyCoat(d, C, base, po)); });
    return C;
  })().toVar();

  const o = open, worn = saturate(max(max(d.scuff.mul(0.6), max(d.gouge, d.chip)), SMEAR.w)).mul(o).toVar();
  const steel = smoothstep(0.6, 0.9, d.gouge).mul(o).mul(paint).mul(MODE.y.oneMinus());
  const b = d.bare, on = MODE.x;
  const metal = mix(mix(mix(s.metal, s.metal.mul(0.4), worn.mul(paint)), float(0.35), steel), b.metal, b.mask);
  const shine = step(abs(HEAVY.y.sub(1)), 0.5).mul(smoothstep(0.35, 0.8, d.gouge)).mul(0.5);
  const worn2 = mix(mix(s.metal, shine, worn), b.metal, b.mask);
  return {
    color: F.xyz, rough: F.w, metal: mix(mix(old.metal, metal, on), worn2, HEAVY.x), coat: mix(old.coat, s.coat.mul(max(worn, b.mask).oneMinus()), max(on, HEAVY.x)),
    gloss: old.gloss, ao: old.ao,
  };
}
