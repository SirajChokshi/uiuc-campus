import * as TSL from 'three/tsl';
import { FINISH, FINISH_STEP } from '../../finish.ts';
import { CODE, EDGE, SPOKE } from './rims.ts';

type N = any;
const { abs, attribute, float, floor, length, luminance, max, mix, positionGeometry, smoothstep, sqrt, step } = TSL as N;
const surf: N = attribute('surf', 'vec4'), rig: N = attribute('rig', 'vec4');

const is = (a: N, k: number) => step(abs(a.sub(k)), 0.5);
const within = (a: N, lo: number, hi: number) => step(lo - 0.5, a).mul(step(a, hi + 0.5));

export function wheelSplit(wheel: N) {
  const k = floor(surf.w.sub(FINISH.wheel * FINISH_STEP).div(CODE.unit).add(0.5)).toVar();
  const known = wheel.mul(step(0.5, k)).mul(step(0.15, rig.y)).toVar();
  const whole = is(k, CODE.tyre), rimRebuilt = within(k, CODE.rimRebuilt, CODE.rimRebuilt + CODE.steps - 1);
  const mixed = within(k, CODE.mixed, CODE.mixed + CODE.edges), rebuilt = step(CODE.mixedRebuilt - 0.5, k);
  const both = max(k.sub(CODE.mixedRebuilt), 0), edgeStep = mix(k.sub(CODE.mixed), floor(both.add(0.5).div(CODE.steps)), rebuilt);
  const edge = edgeStep.div(CODE.edges).mul(EDGE.hi - EDGE.lo).add(EDGE.lo).toVar();
  const radial = length(positionGeometry.sub(rig.xyz).yz).div(max(rig.y, 0.2));
  const tyre = max(whole, max(mixed, rebuilt).mul(smoothstep(edge.sub(0.008), edge.add(0.008), radial))).toVar();
  const spokeStep = mix(k.sub(CODE.rimRebuilt), both.sub(edgeStep.mul(CODE.steps)), rebuilt);
  const spoke = spokeStep.div(CODE.steps - 1).mul(SPOKE.hi - SPOKE.lo).add(SPOKE.lo).toVar();
  const rebuild = known.mul(max(rimRebuilt, rebuilt)).mul(tyre.oneMinus()).toVar();
  return {
    known, tyre,
    surface(base: N, rough: N, metal: N) {
      const alloy = smoothstep(spoke.mul(0.55), spoke, sqrt(luminance(base))).toVar();
      const r = mix(mix(rough, mix(float(0.65), float(0.35), alloy), rebuild), max(rough, 0.85), known.mul(tyre));
      const m = mix(mix(metal, mix(float(0.1), float(0.9), alloy), rebuild), float(0), known.mul(tyre));
      return { rough: r, metal: m };
    },
  };
}
