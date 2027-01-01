// Deeper shade on the lee walls of landmarks. The game's daylight rebalance leans sky light toward one bearing,
// turned off the sun's, and gives the walls facing away from it the least. Generated facades get that back through
// a lift of their own; landmarks do not. The baked volume lights every wall alike, so a landmark wall that stands
// in its own shadow on that dim side, with open ground before it, reads brighter than in the game.
// This part lowers the light there. Walls in narrow streets, where bounce from across the street fills them, and
// walls on the other sides keep theirs. It follows the sun and eases out at dusk and under cloud.
// No lookup is added. ?gilee= scales it; 1 is the default.
import { fl } from '../shade-gpu.js';

export const LEE = {
  stops: 0.8,          // most taken off
  turn: 1.15,          // radians from the sun's bearing to the bright side of the sky, as in shAmbient
  dim: [0.4, 0.8],     // cosine toward the dim side over which it comes in
  away: [0.1, 0.5],    // cosine away from the sun over which it comes in
  open: [0.35, 0.75],  // sky visibility toward the wall's facing over which it comes in
  day: [0.25, 0.6],    // share of the baked sunlight over which it comes in
};

export default async (ctx, gi) => {
  const { M } = gi, Q = ctx.Q;
  if (!M.calibration || !M.light) return null;
  const k = Q.has('gilee') ? +Q.get('gilee') : 1;
  if (!(k > 0)) return null;
  const sun = 0.2126 * M.light[0] + 0.7152 * M.light[1] + 0.0722 * M.light[2];
  const c = fl(Math.cos(LEE.turn)), s = fl(Math.sin(LEE.turn));
  const ramp = (r, x) => `smoothstep(${fl(r[0])}, ${fl(r[1])}, ${x})`;
  const wgsl = /* wgsl */`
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
    // Masonry, paint and panels of r-mat's landmarks. Awning cloth and signs keep their light.
    takes: (f) => `(${f} >= 160u && ${f} <= 162u) || ${f} == 165u`,
    kind: () => '0u',
  };
};
