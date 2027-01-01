


import { fl } from '../shade-gpu.js';

export const LEE = {
  stops: 0.8,
  turn: 1.15,
  dim: [0.4, 0.8],
  away: [0.1, 0.5],
  open: [0.35, 0.75],
  day: [0.25, 0.6],
};

export default async (ctx, gi) => {
  const { M } = gi, Q = ctx.Q;
  if (!M.calibration || !M.light) return null;
  const k = Q.has('gilee') ? +Q.get('gilee') : 1;
  if (!(k > 0)) return null;
  const sun = 0.2126 * M.light[0] + 0.7152 * M.light[1] + 0.0722 * M.light[2];
  const c = fl(Math.cos(LEE.turn)), s = fl(Math.sin(LEE.turn));
  const ramp = (r, x) => `smoothstep(${fl(r[0])}, ${fl(r[1])}, ${x})`;
  const wgsl =  `
/** Multiplier on the light of a landmark wall. */
fn giLeeLight(n: vec3f, g: vec3f, dist: f32, kind: u32) -> f32 {
  let open = ${ramp(LEE.open, 'giSeen')} * giIn;
  if (open <= 0.0) { return 1.0; }
  let az = normalize(shU.sun.xz + vec2f(1e-5, 0.0));
  let axis = vec2f(az.x * ${c} - az.y * ${s}, az.x * ${s} + az.y * ${c});
  // g.xz shortens as a face tilts, so roofs and soffits keep their light.
  let side = ${ramp(LEE.dim, '-dot(g.xz, axis)')} * ${ramp(LEE.away, '-dot(g.xz, az)')};
  let day = ${ramp(LEE.day, `shLum(shU.light.rgb) * ${fl(1 / sun)}`)};
  return exp2(-${fl(LEE.stops * k)} * open * side * day);
}
`;
  return {
    wgsl, light: 'giLeeLight', order: 'relief',
    takes: (f) => `(${f} >= 160u && ${f} <= 162u) || ${f} == 165u`,
    kind: () => '0u',
  };
};
