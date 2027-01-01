
import * as TSL from 'three/tsl';
import { lum } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, min, abs, clamp, smoothstep, sin, step } = T;

export const OFF_LID = 1;

const curve = (x: N, y: N, bend: N): N => y.add(bend.mul(x).mul(x));

export function carryLid(lid: N, rim: N): N {
  const p = T.positionGeometry;
  const known = step(1, rim.w);
  const up = mix(float(1).sub(clamp(lid.y.mul(2), 0, 1)).mul(0.8), clamp(p.y.sub(curve(p.x.sub(rim.x), rim.y, rim.z)).mul(rim.w), -0.2, OFF_LID), known);
  return vec2(lid.x, mix(float(OFF_LID), up, smoothstep(0.02, 0.15, lid.y)));
}

export function shutLid(l: N, at: N, shut: N, up: N, rim: N, closed: N, onFace: N, px: N) {
  const x = abs(l.x);
  const near = smoothstep(1.1, 1.8, x).oneMinus().mul(smoothstep(1.8, 3.2, abs(l.y)).oneMinus()).mul(onFace);
  const closing = smoothstep(0.08, 0.6, shut);
  const rides = smoothstep(0.25, 0.85, up).oneMinus().mul(onFace).mul(closing);
  const cover = max(near.mul(closing), rides);
  const dx = at.x.sub(rim.x);
  const edge = mix(curve(dx, rim.y, rim.z), curve(dx, closed.x, closed.y), shut);
  const over = at.y.sub(edge).mul(rim.w);
  const grain = sin(l.x.mul(41).add(0.6)).mul(0.5).add(sin(l.x.mul(17).add(2.1)).mul(0.5));
  const wide = max(float(0.035), px.mul(0.5));
  const lash = smoothstep(wide.mul(0.3), wide.mul(1.3), abs(over.sub(0.04).add(grain.mul(0.006)))).oneMinus().mul(min(float(0.055).div(wide), 1))
    .mul(smoothstep(0.6, 0.95, x).oneMinus()).mul(smoothstep(0.2, 0.6, shut)).mul(onFace).mul(closed.z).mul(grain.mul(0.1).add(0.9));
  return { cover, rides, lash, closing: closing.mul(near) };
}

export function lidColour(alb: N, soft: N, tone: N, lid: ReturnType<typeof shutLid>, pore: N): N {
  const warm = vec3(1, tone.y, tone.z), hue = warm.div(max(lum(warm), 1e-3));
  const even = mix(alb, soft.mul(pore.add(1)), lid.rides.mul(0.5));
  const l = lum(even), skinL = tone.x;
  const target = hue.mul(max(l, skinL.mul(0.95)).mul(pore.add(1)));
  const around = lid.closing.mul(smoothstep(0.35, 0.6, l.div(max(skinL, 1e-3)))).mul(0.5);
  const mended = mix(even, target, max(lid.rides.mul(0.6), around).mul(tone.w));
  const lit = mended.mul(mix(vec3(1), vec3(1.05, 1.01, 0.99), lid.cover));
  return mix(lit, lit.mul(vec3(0.15, 0.11, 0.1)), lid.lash.mul(0.8));
}
