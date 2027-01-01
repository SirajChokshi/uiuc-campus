
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, min, fract, step, smoothstep, saturate, length, abs, dot, normalize, luminance } = T;

const LEVELS = {
  day: 0.06,
  lamp: 0.5,
  shown: 0.5,
  shownPublic: 0.75,
  dim: 0.08,
  tail: 0.08,
};
const L: Record<keyof typeof LEVELS, N> = Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, float(v)])) as Record<keyof typeof LEVELS, N>;

export const farBehind = (sky: N, lamp: N): { day: N; lamp: N } => ({ day: vec3(sky).mul(L.day), lamp: vec3(lamp).mul(L.lamp.mul(0.18)) });

export interface Behind {
  at: N; size: N; px: N;
  id: N; b: N; r1: N; r2: N;
  home: N; coverings: N;
  open?: N;
  sky: N; key: N; sunIn: N; night: N;
  on: N; lamp: N; gain: N;
  steady: N; lowLamp: N;
}

export function lampStrength(s: Pick<Behind, 'id' | 'b' | 'r2' | 'steady' | 'lowLamp'>, open: N): N {
  const pick = fract(s.id.x.mul(0.7549).add(s.id.y.mul(0.5698)).add(s.b.z).add(s.r2.x.mul(0.35)));
  const shown = step(pick, mix(L.shown, L.shownPublic, open));
  return mix(L.dim, mix(0.4, 1.15, saturate(s.steady.sub(0.7).mul(2))).mul(mix(1, 0.65, s.lowLamp)), shown);
}

export function behindGlass(s: Behind): N {
  const u = saturate(s.at.div(s.size).add(0.5)).toVar();
  const open = float(s.open ?? 0);
  const edge = min(min(u.x, u.x.oneMinus()).mul(s.size.x), min(u.y, u.y.oneMinus()).mul(s.size.y));
  const rim = mix(0.7, 1, smoothstep(0, max(s.px.mul(2), 0.3), edge)).toVar();

  const day = vec3(s.sky).mul(L.day).mul(mix(1.35, 0.65, u.y)).mul(mix(0.7, 1.3, s.r1.z)).mul(rim).mul(s.night.mul(0.92).oneMinus());

  const strength = lampStrength(s, open);

  const side = fract(s.r2.y.mul(7.13).add(s.r1.x.mul(3.1)));
  const sx = mix(mix(-0.15, 0.3, side.mul(2)), mix(0.7, 1.15, side.mul(2).sub(1)), step(0.5, side));
  const sy = mix(mix(0.55, 1.1, fract(s.r2.z.mul(5.3))), mix(0.05, 0.4, s.r1.x), s.lowLamp.max(step(0.75, fract(s.r1.y.mul(9.7)))));
  const aspect = s.size.x.div(s.size.y).clamp(0.8, 1.8);
  const d = length(vec2(u.x.sub(sx).mul(aspect), u.y.sub(sy)));
  const reach = mix(1.05, 1.6, fract(s.r1.z.mul(6.1)));
  const near = saturate(d.div(reach).oneMinus()).toVar();
  const fall = mix(L.tail, 1, near.mul(near.mul(0.6).add(0.4)));

  const warm = mix(s.lamp, vec3(1, 0.68, 0.4), mix(0.6, 0.35, open)).toVar();
  const bulb = max(mix(vec3(luminance(warm)), warm, 1.35), vec3(0));
  const facing = abs(dot(normalize(T.cameraPosition.sub(T.positionWorld)), T.normalWorldGeometry));
  const slant = mix(1.9, 1, smoothstep(0.15, 0.7, facing));
  const lamps = bulb.mul(L.lamp).mul(slant).mul(strength).mul(fall).mul(rim).mul(s.on).mul(s.gain);
  return day.add(lamps).toVar();
}
