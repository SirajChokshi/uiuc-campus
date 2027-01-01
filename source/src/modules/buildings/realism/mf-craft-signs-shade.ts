import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { SIGN_GLOW } from './mf-craft-signs-glow.ts';

const { If, abs, max, min, vec3, float, luminance }: N = TSL;

export function shadeSignGlow(tag: N, tint: N, on: N, col: N, emis: N) {
  If(abs(tag.sub(SIGN_GLOW)).lessThan(0.5), () => {
    const lo = min(tint.r, min(tint.g, tint.b)), hi = max(max(tint.r, max(tint.g, tint.b)), 0.02);
    const hue = max(tint.sub(lo.mul(hi.sub(lo).div(hi)).mul(0.8)), vec3(0));
    const gain = min(float(0.6).div(luminance(hue).add(0.15)), 2);
    emis.assign(hue.mul(gain).mul(on));
    col.assign(min(tint, vec3(0.8)).mul(0.85));
  });
}
