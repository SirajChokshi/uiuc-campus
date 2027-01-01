import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { vec3, mix, floor, smoothstep } = T;

export function beyond(V: N, amb: N, key: N, night: N): N {
  const { fract, step, max, sin } = T;
  const TAU = Math.PI * 2, BLOCKS = 36;
  const run = T.atan(V.z, V.x.add(1e-5)).mul(BLOCKS / TAU).add(BLOCKS);
  const cell = floor(run), u = fract(run), id = T.mod(cell, BLOCKS);
  const hue = T.hash(id.add(97)), roof = T.hash(id.add(311)).mul(0.16).add(0.08), base = -0.06;
  const wall = smoothstep(roof.add(0.02), roof.sub(0.02), V.y), ground = smoothstep(base + 0.01, base - 0.015, V.y);
  const fx = fract(u.mul(6)), fy = fract(V.y.mul(22));
  const pane = smoothstep(0.1, 0.4, fx).mul(smoothstep(0.9, 0.6, fx)).mul(smoothstep(0.1, 0.4, fy)).mul(smoothstep(0.9, 0.6, fy)).mul(smoothstep(0.03, 0.05, V.y));
  const shop = smoothstep(0.03, 0.0, V.y).mul(smoothstep(0.02, 0.15, u)).mul(smoothstep(0.98, 0.85, u));
  const brick = mix(mix(vec3(0.3, 0.2, 0.17), vec3(0.36, 0.33, 0.29), smoothstep(0.25, 0.5, hue)), vec3(0.27, 0.28, 0.3), smoothstep(0.6, 0.8, hue));
  const face = mix(brick, vec3(0.13, 0.14, 0.16), max(pane.mul(0.6), shop.mul(0.7)));
  const road = smoothstep(-0.1, -0.13, V.y).mul(smoothstep(-0.42, -0.34, V.y));
  const grain = sin(run.mul(TAU / 3)).mul(sin(V.y.mul(40))).mul(0.06).add(1);
  const pave = mix(vec3(0.3, 0.28, 0.26), vec3(0.17, 0.17, 0.18), road).mul(grain);
  const lum = T.luminance(amb);
  const light = mix(vec3(lum), amb, 0.5).mul(0.8).add(vec3(key).mul(0.04));
  const sky = mix(vec3(lum), amb, 0.8).mul(vec3(0.85, 0.95, 1.15)).mul(1.15);
  const day = mix(mix(sky, face.mul(light), wall), pave.mul(light), ground);
  const lit = step(0.7, T.hash(id.mul(7).add(floor(u.mul(6))).add(floor(V.y.mul(22)).mul(13)).add(500)));
  const glow = vec3(1, 0.7, 0.4).mul(shop.mul(step(0.45, hue)).mul(0.06).add(pane.mul(lit).mul(0.05))).mul(wall);
  const dark = mix(mix(vec3(0.01, 0.014, 0.024), vec3(0.016, 0.016, 0.02), wall).add(glow), vec3(0.022, 0.02, 0.019), ground);
  return mix(day, dark, night);
}
