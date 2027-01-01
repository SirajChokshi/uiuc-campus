import * as THREE from 'three/webgpu';
import { T, If, float, vec3, max, mix, smoothstep, dot, normalize, type N } from './tsl.ts';

const NEAR = 0.875, FAR = 1.4;
const RISE_FROM = 25, RISE_TO = 90, FADE = 130, REACH = 200;
const SIDE = [0.22, 0.75], UP = [0.3, 0.7];
const ENTER = [0.35, 0.8];
const ASIDE = [3, 8];

export interface Beam { at: N; dir: N; up: N; col: N; on: N; dip: number }

export function returnLight(b: N, beam: Beam) {
  const mask = b.material?.sheeting;
  if (!mask?.isNode || b.context.uber || !(b.context.lightingModel instanceof THREE.PhysicalLightingModel)) return;
  const surf = b.context.positionView || T.positionView, back = vec3(0).toVar('sheetBack');
  const share = float(mask).toVar(), nrm = T.normalViewGeometry, albedo = T.diffuseColor.rgb.toVar();
  nrm.toStack();
  If(beam.on.mul(share).greaterThan(0), () => {
    const v = surf.sub(beam.at).toVar(), d = max(T.length(v), 0.01).toVar();
    const ahead = normalize(beam.dir.add(beam.up.mul(beam.dip))), level = normalize(beam.up.sub(beam.dir.mul(beam.dip)));
    const along = max(dot(v, ahead), 0.01).toVar(), rise = dot(v, level).toVar();
    const side = T.sqrt(max(d.mul(d).sub(along.mul(along)).sub(rise.mul(rise)), 0)).div(along);
    const spread = smoothstep(SIDE[0], SIDE[1], side).oneMinus().mul(smoothstep(UP[0], UP[1], T.abs(rise).div(along)).oneMinus());
    const carry = mix(NEAR, FAR, smoothstep(RISE_FROM, RISE_TO, d)).mul(smoothstep(FADE, REACH, d).oneMinus()).mul(smoothstep(2, 6, along));
    const L = v.div(d).negate().toVar(), V = normalize(surf).negate().toVar();
    const enter = smoothstep(ENTER[0], ENTER[1], dot(nrm, L));
    const seen = smoothstep(ASIDE[0], ASIDE[1], T.length(T.cross(beam.at, V))).oneMinus().mul(T.step(0, dot(L, V)));
    const peak = max(albedo.r, max(albedo.g, albedo.b)).toVar(), hue = albedo.div(max(peak, 0.001));
    const tint = mix(hue, hue.mul(hue), 0.6).mul(peak.mul(1.4).div(peak.add(0.4))).mul(smoothstep(0.02, 0.08, peak));
    const lamp = mix(vec3(max(beam.col.r, max(beam.col.g, beam.col.b))), beam.col, 0.5);
    back.assign(tint.mul(lamp).mul(spread.mul(carry).mul(enter).mul(seen).mul(share)));
  });
  b.context.reflectedLight.directDiffuse.addAssign(back);
}
