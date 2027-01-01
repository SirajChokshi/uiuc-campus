import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Model } from '../model.ts';
import { L } from '../surfaces.ts';
import { JOINT } from './roadwear-plan.ts';
import { BAND, GUTTER, PAN, POUR, TACTILE, TAG } from './curbs-mesh.ts';
import { HOOKS, T, type GroundShading, type N } from './ground-shader.ts';

const { If, float, vec2, vec3, mix, max, min, abs, fract, floor, step, smoothstep, saturate, length, sign, texture } = T;

const rgb = (hex: number) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const hash = (x: N): N => { const a = fract(x.mul(0.1031)), b = a.mul(a.add(33.33)); return fract(b.mul(b)); };
const cover = (d: N, w: N | number, px: N): N => { const e = max(float(w), px.mul(0.5)); return saturate(e.add(px.mul(0.5)).sub(abs(d)).div(px)).mul(float(w).div(e)); };

function curbShading(s: GroundShading) {
  const { color, roughness, ao, bump, height, dist } = s;
  const isTagged = float(s.layer).sub(L.concrete).abs().lessThan(0.5).and(s.uv.y.greaterThan(TAG - BAND / 2)).and(s.uv.y.lessThan(TAG + BAND * 4 - BAND / 2));
  If(isTagged, () => {
    const tint = T.attribute('wcol', 'vec4').rgb.mul(255 / 128).toVar(), ratio = tint.b.div(max(tint.r, 0.05)).toVar();
    const p = saturate(float(1).sub(ratio.oneMinus().mul(4))).toVar();
    const k = floor(s.uv.y.sub(TAG).div(BAND).add(0.5)).toVar(), uv = vec2(s.uv.x, s.uv.y.sub(k.mul(BAND).add(TAG))).toVar();
    const pan = step(PAN - 1, uv.y).mul(step(abs(k.sub(GUTTER)), 0.5)).toVar(), v = uv.y.sub(pan.mul(PAN)).toVar(), near = float(1).sub(smoothstep(14, 45, dist)).toVar();
    const fp = max(abs(s.dx).add(abs(s.dy)), vec2(5e-4)).toVar();
    const nz = (q: N, sc: [number, number]) => { const c = vec2(...sc); return texture(s.noise, q.mul(c)).grad(s.dx.mul(c), s.dy.mul(c)); };

    If(k.lessThan(GUTTER + 0.5), () => {
      color.mulAssign(vec3(1, 1, float(1).div(ratio)));
      const pour = mix(float(POUR), float(JOINT), pan).toVar();
      const sect = floor(uv.x.div(pour)).toVar();
      const sd = fract(uv.x.div(pour).add(0.5)).sub(0.5).mul(pour).toVar();
      const h1 = hash(sect.add(0.37)).toVar();
      const streak = nz(uv.add(vec2(0, h1.mul(0.3))), [0.07, 0.9]).toVar(), grit = nz(uv, [0.9, 0.9]).toVar();
      const deep = saturate(float(0.6).sub(height).mul(2.5)).toVar();
      color.mulAssign(h1.sub(0.5).mul(mix(0.12, 0.04, pan)).add(1));

      If(k.lessThan(0.5), () => {
        const face = smoothstep(0.115, 0.1, v).mul(p).toVar();
        const foot = smoothstep(streak.r.mul(0.06).add(0.03), 0.0, v).mul(mix(0.3, 1, p)).toVar();
        color.mulAssign(mix(vec3(1), vec3(0.88, 0.87, 0.85), face.mul(0.8)));
        color.assign(mix(color, color.mul(vec3(0.45, 0.42, 0.38)), foot.mul(0.85)));
        ao.mulAssign(mix(1, 0.55, smoothstep(0.09, -0.01, v).mul(p)));
        const scuff = smoothstep(0.82, 0.97, nz(uv, [0.11, 2.5]).g).mul(smoothstep(0.03, 0.05, v)).mul(smoothstep(0.12, 0.09, v)).mul(p);
        color.mulAssign(float(1).sub(scuff.mul(0.4)));
        const nose = smoothstep(0.05, 0.0, abs(v.sub(0.13))).toVar();
        const chipT = nz(uv.add(vec2(h1.mul(9), 0)), [0.23, 0.8]).b.mul(0.7).add(grit.a.mul(0.15)).add(nose.mul(0.35)).add(s.mid.r.mul(0.2)).sub(h1.mul(0.15)).toVar();
        const chip = smoothstep(1.12, 1.16, chipT).mul(p).toVar(), rim = smoothstep(1.07, 1.12, chipT).mul(chip.oneMinus()).mul(p);
        color.mulAssign(float(1).add(nose.mul(p).mul(0.08)).sub(rim.mul(0.2)));
        color.assign(mix(color, color.mul(mix(0.72, 1.05, grit.a)), chip));
        bump.mulAssign(chip.mul(1.5).add(1));
        roughness.assign(mix(roughness, 0.95, chip).sub(nose.mul(0.1)));
      }).Else(() => {
        const edge = streak.g.mul(0.2).add(s.mid.b.mul(0.14)).add(grit.a.sub(0.5).mul(0.06)).add(deep.mul(0.04)).toVar();
        const clean = mix(1, 0.25, pan).toVar(), reach = edge.mul(clean).toVar();
        const silt = smoothstep(reach, reach.mul(0.35), v).mul(p.mul(0.6).add(0.4)).toVar();
        color.mulAssign(mix(vec3(1), vec3(0.98, 1, 1.06), pan));
        color.mulAssign(float(1).sub(smoothstep(0.3, 0.0, v).mul(streak.b.mul(0.2).add(0.1)).mul(clean)));
        color.assign(mix(color, rgb(0x6e6453).mul(grit.a.mul(0.4).add(deep.mul(-0.3)).add(0.85)), silt.mul(0.75)));
        ao.mulAssign(mix(0.6, 1, max(smoothstep(0.0, 0.12, v), p.oneMinus())));
        roughness.assign(mix(roughness.sub(0.06), 0.97, silt)); bump.mulAssign(float(1).sub(silt.mul(0.5)));
      });

      const wide = step(fract(floor(uv.x.div(pour).add(0.5)).div(4)).add(0.01), 0.1).mul(pan.oneMinus());
      const jc = cover(sd, mix(0.004, 0.008, wide), fp.x).toVar();
      color.assign(mix(color, vec3(0.07, 0.064, 0.056), jc.mul(0.85)));
      ao.mulAssign(float(1).sub(jc.mul(0.5)));
      bump.addAssign(vec2(sign(sd).negate().mul(smoothstep(0.0, fp.x.mul(0.5).add(0.014), abs(sd)).oneMinus()).mul(near.mul(0.5)), 0));
    }).Else(() => {
      const red = mix(rgb(0x93392a), rgb(0xa65a45), p.mul(0.7)).mul(s.fine.a.mul(0.2).add(0.9)).toVar();
      If(k.greaterThan(TACTILE + 0.5), () => {
        color.assign(rgb(0x93392a).mul(0.6)); bump.assign(vec2(0)); ao.assign(0.8); roughness.assign(0.75);
      }).Else(() => {
        const pw = 0.61, pitch = 0.061, x = fract(uv.x.div(pw)).mul(pw);
        const edge = min(min(x, float(pw).sub(x)), min(v, float(pw).sub(v))).toVar();
        const c = fract(uv.div(pitch)).sub(0.5).mul(pitch).toVar(), r = length(c).toVar();
        const f1 = length(fp).mul(0.6).toVar(), sharp = smoothstep(0.05, 0.015, f1).mul(step(0.02, edge)).toVar();
        const dome = smoothstep(0.0125, 0.0075, r).toVar();
        color.assign(red.mul(mix(0.93, mix(0.72, 1.3, dome), sharp)));
        const grit = smoothstep(0.5, 0.95, nz(uv, [0.7, 0.7]).g.mul(0.7).add(s.fine.g.mul(0.4))).mul(mix(0.3, dome.oneMinus(), sharp));
        color.assign(mix(color, rgb(0x6a5a4a), grit.mul(0.4)));
        bump.assign(c.div(max(r, 1e-4)).mul(smoothstep(0.006, 0.009, r).mul(smoothstep(0.0135, 0.0115, r)).mul(0.9)).mul(sharp));
        ao.assign(mix(0.9, mix(0.7, 1, dome), sharp)); roughness.assign(mix(0.7, mix(0.78, 0.55, dome), sharp));
        color.mulAssign(float(1).sub(cover(edge, 0.004, f1).mul(0.7)));
        height.assign(mix(0.5, dome, sharp));
      });
    });
  });
}

HOOKS.push(curbShading);

export const withCurbs = <G>(ctx: Ctx, M: Model, ground: G | null) => { if (ground && ctx.config.params.get('curbs') !== 'plain') M.planKerbs(); return ground; };
