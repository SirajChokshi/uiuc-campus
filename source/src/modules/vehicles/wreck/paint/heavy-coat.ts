import * as TSL from 'three/tsl';
import { HEAVY } from './heavy-shading.ts';
import { SMEAR } from './shading.ts';

type N = any;
const { abs, float, length, luminance, max, mix, saturate, smoothstep, step, vec3, vec4 } = TSL as N;
const is = (v: N, k: number): N => step(abs(v.sub(k)), 0.5);

interface Traces { hollow: N; scuff: N; gouge: N; chip: N; bare: { mask: N; color: N; rough: N } }

export function heavyCoat(d: Traces, was: N, base: N, po: N): N {
  const col = base.xyz, o = po.y, panel = HEAVY.y, grain = HEAVY.w;
  const scuff = d.scuff.mul(o).toVar(), gouge = d.gouge.mul(o).toVar(), chip = d.chip.mul(o).toVar();
  const lum = luminance(col).toVar();
  const dark = smoothstep(0.08, 0.24, lum).oneMinus().toVar();
  const alu = is(panel, 1).toVar(), fib = is(panel, 2).toVar(), bar = is(panel, 3).toVar(), rubber = is(panel, 4).toVar();
  const peak = max(col.r, max(col.g, col.b)), grey = smoothstep(0.25, 0.1, peak.sub(col.r.min(col.g).min(col.b)).div(max(peak, 0.02)));
  const bare = smoothstep(0.55, 0.8, po.z).mul(grey).mul(rubber.oneMinus()).toVar();
  const trim = smoothstep(0.05, 0.02, lum).mul(po.x.oneMinus()).mul(smoothstep(0.5, 0.7, base.w)).mul(rubber.oneMinus()).toVar();
  const coat = bare.oneMinus().mul(trim.oneMinus()).mul(rubber.oneMinus()).toVar();

  const haze = mix(mix(col.mul(0.45), col.add(0.11), dark), mix(col, vec3(0.42, 0.4, 0.36), 0.45), fib.mul(dark));
  let c: N = mix(col, haze, scuff.mul(0.65).mul(coat));
  c = c.mul(d.hollow.mul(o).mul(0.5).oneMinus());

  const under = mix(mix(mix(vec3(0.08), vec3(0.22, 0.22, 0.23), dark), mix(vec3(0.22, 0.23, 0.24), vec3(0.3, 0.31, 0.32), dark), alu), vec3(0.16, 0.08, 0.05), bar.mul(0.6));
  const fibre = mix(vec3(0.3, 0.27, 0.21), vec3(0.55, 0.52, 0.45), dark).mul(grain.mul(0.25).add(1));
  const rim = max(smoothstep(0.1, 0.6, chip), saturate(gouge.mul(1.1))).mul(coat).toVar();
  c = mix(c, mix(under, fibre, fib), rim.mul(0.88));
  const cut = mix(smoothstep(0.6, 0.9, gouge), max(smoothstep(0.35, 0.8, gouge), smoothstep(0.6, 1, chip).mul(0.8)), max(alu, bar.mul(0.6))).mul(coat).mul(fib.oneMinus()).toVar();
  const steelC = mix(vec3(0.16, 0.16, 0.17), vec3(0.5, 0.5, 0.51), dark);
  const aluC = mix(vec3(0.2, 0.21, 0.23), vec3(0.55, 0.57, 0.6), dark);
  c = mix(c, mix(steelC, aluC, alu), cut.mul(0.85));

  c = mix(c, mix(col.mul(0.55), vec3(0.2), 0.4), saturate(scuff.mul(0.6).add(gouge.mul(0.7))).mul(bare));
  c = mix(c, mix(col, vec3(0.24, 0.235, 0.23), 0.6), saturate(scuff.mul(0.4).add(gouge.mul(0.6))).mul(max(trim, rubber)));

  const grit = step(0.75, HEAVY.z).toVar(), post = step(0.25, HEAVY.z).mul(grit.oneMinus());
  const concrete = mix(vec3(0.14, 0.133, 0.122), vec3(0.22, 0.212, 0.2), dark);
  const like = smoothstep(0.05, 0.25, length(SMEAR.xyz.sub(col))).oneMinus();
  const dulled = mix(mix(SMEAR.xyz, vec3(luminance(SMEAR.xyz)), 0.34), vec3(0.16, 0.155, 0.15), 0.12);
  const foreign = mix(dulled, mix(dulled.mul(0.5), dulled.add(0.1), dark), like);
  const cover = SMEAR.w.mul(o).mul(cut.mul(0.3).oneMinus()).mul(mix(0.88, 0.7, grit)).toVar();
  c = mix(c, mix(mix(foreign, vec3(0.08), post), concrete, grit), cover);

  const worn = saturate(max(max(scuff.mul(0.6), max(gouge, chip)), cover));
  const rough = mix(mix(base.w, max(base.w, 0.66), worn), float(0.42), cut.mul(alu));
  const b = d.bare;
  return mix(was, vec4(mix(c, b.color, b.mask), mix(rough, b.rough, b.mask)), HEAVY.x);
}
