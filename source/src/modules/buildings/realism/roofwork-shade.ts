import { CAP } from './fvl/scan-tile/lines.ts';
import { shadeCap, shadeSeams } from './fvl/scan-tile/lines-shade.ts';
import * as TSL from 'three/tsl';
import type { NoiseAt } from './pack.ts';
import { SURF } from '../mesh.ts';
import { steadyTilt } from './fvl/scan-tile/courses-shade.ts';
import { BEND, BENDS, FIN, LEAN, LEAN_STEP } from './roofwork-kit.ts';

type N = any;
const T: N = TSL;
const { If, float, int, vec2, vec3, mix, max, fract, floor, step, smoothstep, saturate, normalize, dot } = T;

export interface RoofShade { tag: N; uv: N; du: N; dv: N; P: N; Ng: N; Tg: N; Bg: N; px: N; nz: N; nm: N; tx: N; layer: N; noise: NoiseAt; col: N; rough: N; metal: N; nrm: N; ao: N; lean: N; aged: boolean }

const hash2 = (p: N): N => { const q = fract(vec2(p).mul(vec2(123.34, 456.21))); const r = q.add(dot(q, q.add(45.32))); return fract(r.x.mul(r.y)); };

const line = (c: N, f: N, hw: N): N => {
  const d = T.abs(fract(c.add(0.5)).sub(0.5)).toVar(), w = max(hw, f.mul(0.5)).toVar();
  return saturate(w.sub(d).div(f).add(0.5)).mul(max(hw.div(w), 0.6)).mul(smoothstep(0.45, 0.2, f));
};

export const keepsLayout = (tag: N): N => tag.lessThan(FIN.slope + 0.5).and(tag.greaterThan(FIN.courses - 0.5));

export function shadeRoof(g: RoofShade) {
  const { tag, uv, P, Ng, Tg, Bg, px, nz, nm, tx, layer, aged } = g;
  const share = aged ? 0.6 : 1;
  If(tag.lessThan(-7099.5).and(tag.greaterThan(-7100.5 - BEND - BENDS)), () => {
    const id = tag.negate().sub(7100).toVar();
    const is = (f: number) => id.sub(-f - 7100).abs().lessThan(0.5);
    const near = smoothstep(0.06, 0.012, px).toVar();
    const vertical = float(1).sub(smoothstep(0.5, 0.8, Ng.y.abs())).toVar();
    If(id.lessThan(4.5), () => {
      const lod = T.log2(max(px.mul(256), 1)).toVar();
      const fine = g.noise(uv.mul(vec2(0.9, 0.35)), lod).toVar();
      const streak = g.noise(vec2(uv.x.mul(1.7), uv.y.mul(0.25)), max(lod, 1)).b.toVar();
      const dirt = smoothstep(0.55, 0.9, streak).mul(vertical).mul(0.12).toVar();
      If(is(FIN.enamel), () => {
        g.col.mulAssign(mix(vec3(1), vec3(0.93, 0.9, 0.86), dirt.mul(3).min(1)).mul(fine.g.mul(0.08).add(0.96)));
        g.rough.assign(fine.r.mul(0.2).add(0.46).add(dirt));
        g.metal.assign(0.05);
      }).ElseIf(is(FIN.zinc), () => {
        const sp = hash2(floor(uv.mul(38))).toVar();
        g.col.assign(mix(g.col, T.luminance(g.col).mul(vec3(0.98, 1, 1.02)), 0.6).mul(fine.r.mul(0.12).add(1.0)).mul(mix(1, sp.mul(0.05).add(0.975), smoothstep(0.01, 0.004, px))).mul(float(1).sub(dirt)));
        g.rough.assign(fine.g.mul(0.15).add(0.42).add(dirt));
        g.metal.assign(0.45);
      }).ElseIf(is(FIN.coil), () => {
        const fin = mix(0.85, fract(uv.x.mul(70)).mul(0.5).add(0.6), smoothstep(0.006, 0.002, px));
        const rows = mix(0.9, smoothstep(0.0, 0.5, fract(uv.y.mul(30))).mul(0.3).add(0.75), smoothstep(0.01, 0.004, px));
        g.col.assign(vec3(0.16, 0.165, 0.17).mul(fin).mul(rows).mul(fine.g.mul(0.4).add(0.8)).mul(tx.g.mul(1.6)));
        g.rough.assign(0.5); g.metal.assign(0.6); g.ao.assign(0.7);
      }).Else(() => {
        g.col.mulAssign(0.8); g.rough.assign(0.9); g.metal.assign(0); g.ao.assign(0.35);
      });
    }).ElseIf(id.greaterThan(BEND - 0.5), () => {
      const ang = id.sub(BEND).mul(Math.PI / BENDS).toVar();
      const along = vec2(T.cos(ang), T.sin(ang)).toVar(), across = vec2(along.y.negate(), along.x).toVar();
      const turn = (v: N): N => vec2(dot(v, across), dot(v, along));
      const flatG = (v: N): N => turn(vec2(v.x, v.y.negate()));
      const w = P.xz, r = turn(w).toVar();
      const foot = T.abs(flatG(g.du)).add(T.abs(flatG(g.dv))).max(1e-4).toVar();
      const lod = T.log2(max(mix(T.min(foot.x, foot.y), px, 0.4).mul(256), 1)).toVar();
      const at = (s: number, o: number, a: number): N => g.noise(vec2(w.x.mul(Math.cos(a)).sub(w.y.mul(Math.sin(a))), w.x.mul(Math.sin(a)).add(w.y.mul(Math.cos(a)))).mul(s).add(o), lod.add(Math.log2(s)).max(0));
      const soft = at(0.0045, 0.71, 0.5).toVar(), big = at(0.014, 0.31, 1.9).toVar(), mid = at(0.06, 0.13, 2.7).toVar();
      const of = (s: number): N => layer.equal(int(s));
      const slab = of(SURF.concrete).or(of(SURF.concrete_precast)).or(of(SURF.concrete_board));
      const metal = of(SURF.seam).or(of(SURF.metal_corrugated));
      If(Ng.y.greaterThan(0.99), () => {
        const lum = T.luminance(g.col).toVar(), bright = smoothstep(0.25, 0.6, lum).toVar(), pale = smoothstep(0.1, 0.3, lum).toVar();
        g.col.mulAssign(mix(1, 0.85, bright));
        const drift = soft.r.mul(0.55).add(big.r.mul(0.45));
        g.col.mulAssign(mix(1 - 0.22 * share, 1 + 0.1 * share, smoothstep(0.38, 0.62, drift)).mul(mid.g.mul(0.16 * share).add(1 - 0.085 * share)));
        const depth = big.g.mul(0.6).add(soft.g.mul(0.25)).add(mid.r.mul(0.15)).toVar();
        const lay = float(T.select(metal, float(0.4), T.select(slab, float(0.6), float(1)))).toVar();
        const pond = smoothstep(0.575, 0.625, depth).mul(lay).toVar(), tide = pond.mul(smoothstep(0.68, 0.62, depth)).toVar();
        g.col.mulAssign(mix(vec3(1), mix(vec3(0.9, 0.9, 0.92), vec3(0.78, 0.755, 0.71), pale), pond));
        g.col.mulAssign(mix(float(1), mix(float(1.12), float(0.88), pale), tide));
        g.rough.assign(mix(g.rough, max(g.rough.sub(0.18), 0.5), pond.mul(0.6)));

        If(of(SURF.gravel).not(), () => {
          const sx = float(T.select(slab, float(5.4), T.select(metal, float(1.6), float(3.05)))).toVar();
          const sy = float(T.select(slab, float(8.1), T.select(metal, float(12), float(24)))).toVar();
          const cx = r.x.div(sx).toVar(), off = float(T.select(slab.or(metal), float(0), hash2(vec2(floor(cx), 3.1)).mul(sy)));
          const cy = r.y.add(off).div(sy).toVar(), h = hash2(floor(vec2(cx, cy)).add(0.5)).toVar();
          const fx = foot.x.div(sx).toVar(), fy = foot.y.div(sy).toVar();
          const hw = float(T.select(slab, float(0.02), float(0.022))).toVar();
          const laps = max(line(cx, fx, hw.div(sx)), line(cy, fy, hw.div(sy))).toVar();
          const halo = (c: N, s: N, f: N): N => smoothstep(0.35, 0.0, T.abs(fract(c.add(0.5)).sub(0.5)).mul(s)).mul(smoothstep(0.4, 0.15, f));
          const grit = max(halo(cx, sx, fx), halo(cy, sy, fy)).mul(mid.r.mul(1.2).add(0.4)).toVar();
          g.col.mulAssign(float(1).sub(grit.mul(mix(float(0.04), float(0.16), pale))));
          const tone = float(T.select(slab, float(0.55), mix(float(1.5), float(0.6), pale)));
          g.col.mulAssign(mix(float(1), h.mul(0.1).add(0.95), smoothstep(0.6, 0.25, fx)));
          g.col.mulAssign(mix(float(1), tone, laps));
          g.rough.subAssign(laps.mul(0.12));
          if (!aged) If(metal.not(), () => {
            const pc = r.div(vec2(6.1, 4.5)).toVar(), ph = hash2(floor(pc).add(11.5)).toVar(), pq = T.abs(fract(pc).sub(0.5)).toVar();
            const hw = fract(ph.mul(13.7)).mul(0.2).add(0.1), hh = fract(ph.mul(31.3)).mul(0.2).add(0.08);
            const inside = smoothstep(hw.add(0.01), hw, pq.x).mul(smoothstep(hh.add(0.015), hh, pq.y)).mul(step(0.9, ph));
            g.col.mulAssign(mix(float(1), mix(float(0.85), float(1.12), step(0.5, fract(ph.mul(57)))), inside));
          });
        });
      }).Else(() => { g.col.mulAssign(mid.g.mul(0.14).add(0.9)); });
    }).Else(() => {
      const lod = T.log2(max(px.mul(256), 1)).toVar();
      const st = g.noise(vec2(uv.x.mul(0.33), uv.y.mul(0.05)), lod.sub(1.5).max(0)).toVar();
      const st2 = g.noise(vec2(uv.x.mul(1.1), uv.y.mul(0.12)), max(lod, 1)).toVar();
      const algae = smoothstep(0.5, 0.85, st.b.mul(0.6).add(st2.b.mul(0.45))).mul(smoothstep(0.35, 0.6, nz.g)).toVar();
      g.col.mulAssign(float(1).sub(algae.mul(0.2 * share)).mul(st.g.mul(0.14 * share).add(1 - 0.07 * share)));
      g.col.mulAssign(mix(1, tx.a, 0.2));
      const gain = mix(1.0, 1.15, near), tilt = vec2(0).toVar();
      If(is(FIN.courses).and(g.lean.lessThan(0.5 - LEAN)), () => {
        const k = g.lean.negate().sub(LEAN).add(0.5).floor().toVar(), u = floor(k.add(0.5).div(256)).toVar();
        tilt.assign(vec2(u, k.sub(u.mul(256))).sub(128).mul(LEAN_STEP));
        tilt.y.mulAssign(steadyTilt(g.du, g.dv));
      });
      g.nrm.assign(normalize(Ng.add(Tg.mul(nm.x.mul(gain).add(tilt.x))).add(Bg.mul(nm.y.mul(gain).add(tilt.y)))));
      If(layer.equal(int(SURF.seam)), () => { shadeSeams(g, tilt.x); }).ElseIf(layer.equal(int(SURF.metal_corrugated)), () => {
        const fu = T.abs(g.du.x).add(T.abs(g.dv.x)).max(1e-4).toVar(), fv = T.abs(g.du.y).add(T.abs(g.dv.y)).max(1e-4).toVar();
        const pale = smoothstep(0.2, 0.55, T.luminance(g.col)).toVar();
        g.col.mulAssign(mix(1, 0.82, pale));
        const cx = uv.x.div(1.6256).toVar(), cy = uv.y.div(9).toVar(), ph = hash2(vec2(floor(cx), floor(cy)).add(7.5)).toVar();
        const seen = smoothstep(0.9, 0.3, fu).toVar();
        const wide = g.noise(vec2(uv.x.mul(0.02), uv.y.mul(0.012)).add(0.4), lod.sub(6).max(0)).toVar();
        const run = g.noise(vec2(uv.x.mul(0.05), uv.y.mul(0.004)), lod.sub(4.5).max(0)).b.toVar();
        g.col.mulAssign(mix(float(0.96), ph.mul(0.12).add(0.9), seen));
        g.col.mulAssign(mix(1 - 0.18 * share, 1 + 0.06 * share, smoothstep(0.32, 0.68, wide.r)).mul(run.mul(0.16 * share).add(1 - 0.09 * share)));
        g.nrm.assign(normalize(g.nrm.add(Tg.mul(fract(ph.mul(7.3)).sub(0.5).mul(0.05).mul(seen)))));
        g.col.mulAssign(float(1).sub(max(line(cy, fv.div(9), float(0.008)), line(cx, fu.div(1.6256), float(0.03)).mul(0.8)).mul(0.35)));
      }).Else(() => {
        If(g.lean.lessThan(CAP + 4), () => { shadeCap(g); });
        const north = saturate(Ng.z.negate().mul(1.6));
        const moss = smoothstep(0.62, 0.75, st.r.mul(0.6).add(g.noise(uv.mul(0.8), max(lod, 1)).r.mul(0.45))).mul(north).mul(T.select(layer.equal(int(SURF.shingle)), float(0.5), float(0.2)));
        g.col.assign(mix(g.col, vec3(T.luminance(g.col)).mul(vec3(0.85, 1.05, 0.6)), moss));
        If(layer.equal(int(SURF.slate)), () => { g.rough.assign(mix(g.rough, 0.55, 0.6).add(algae.mul(0.1))); });
      });
    });
  });
}
