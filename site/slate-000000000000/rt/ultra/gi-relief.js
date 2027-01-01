// Form in flat shade. Modelled relief from a hand to a storey (sills, cornices, awnings, pilasters, reveals, kerbs,
// signs, props) reads lighter on faces turned toward the open sky and darker on faces turned away.
// The direction comes from the traced volume, lifted toward the sky. Each face is judged against the prevailing
// facing of its surroundings (bake/gi-relief.mjs), so the main fronts keep their level.
// One lookup into spare texels of giVol. gi.tune({ relief }) or ?girelief= scales it; 1 is the default.
import { fl } from '../shade-gpu.js';
import { RANGE, room, vacant, fill, facings } from './gi-relief-field.js';

export const LOOK = {
  stops: 3.36,         // stops per unit of facing along the direction
  lift: 0.3,           // added upward share of the direction
  range: [1.4, 0.4],   // asymptotes of darkening and brightening, in stops
  level: 0.13,         // makes up for the side faces and undersides that the street sees
  kerb: 0.35,          // share on kerbs, whose tops stay level with the paving
  bump: 0.4,           // share left on normal-mapped relief, a little over its traced strength
  // Lips of roof courses that their model shades as the slope above them. Where the cosine between the face's
  // plane and its shading normal falls through `turned`, and that normal points up past `over`, the shading normal
  // carries the form.
  turned: [0.5, 0.3], over: [0.5, 0.65],
  // Metres per pixel at 1080 lines over which it fades: about 50-75 m and 25-38 m from the driving camera.
  reach: [0.05, 0.076], low: [0.025, 0.038],
};

const unit = (v, least) => { const k = 1 / Math.max(Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), least); v[0] *= k; v[1] *= k; v[2] *= k; return v; };
/** The direction the form is lit from, given the traced one. */
export const shape = (d) => { d[1] = Math.max(d[1], 0) + LOOK.lift; return unit(d, 0.4); };
/** The facing that keeps its level. Where facings cancel, as on a free-standing post, it stays short. */
export const facing = (r) => unit(r, 0.3);

export default async (ctx, gi) => {
  const { M, vol } = gi, Q = ctx.Q, t0 = M.tiers[0];
  const R = M.win ? { top: M.win.relief } : room(M);
  if (M.win && !R.top) return null;
  if (!R || (!M.win && !vacant(M, vol, R))) { console.warn('gi-relief: no room in the volume'); return null; }
  let face, J;
  if (M.win) J = M.relief;
  else try {
    J = await (await gi.get('relief.json')).json();
    if (!J.grid.every((v, i) => Math.abs(v - [t0.x0, t0.z0, t0.step, ...t0.n][i]) < 1e-3)) throw new Error('baked for another grid');
    const res = await gi.get(J.file);
    face = facings(new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), t0.n[0]);
  } catch (e) { console.warn('gi-relief: off', e); return null; }
  if (!M.win) fill(M, vol, R, face, shape, facing);
  const K = gi.slot('relief', Q.has('girelief') ? +Q.get('girelief') : 1, LOOK.stops);

  const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;
  const wgsl = /* wgsl */`
/** Multiplier on the light of a face. kind: 0 built surface, 1 kerb, 2 rounded prop. */
fn giReliefLight(n: vec3f, g: vec3f, dist: f32, kind: u32) -> f32 {
  let far = select(${v2(LOOK.low)}, ${v2(LOOK.reach)}, ${gi.high});
  let px = dist * shU.eye.w * shU.size.y * ${fl(1 / 1080)};
  if (px >= far.y || giTc.w != GI_F0) { return 1.0; }
${M.win ? `  let at = giTc.xyz / GI_INV + vec3f(0.0, 0.0, ${fl(R.top)});` : `  let c = giTc.xyz / GI_INV - vec3f(0.5, 0.5, ${fl(t0.slab + 0.5)});
  let q = min(floor(c.x * ${fl(1 / R.span)}), ${fl(R.pieces - 1)});
  let at = vec3f(c.x + ${fl(R.left + 0.5)} - q * ${fl(R.span)}, c.y + 0.5, c.z + ${fl(R.top + 0.5)} + q * ${fl(R.ny)});`}
  // xyz direction the form is lit from, w how far the prevailing facing leans into it.
  let F = (textureSampleLevel(giVol, giS, at * GI_INV, 0.0) * 2.0 - 1.0) * ${fl(RANGE)};
  // The face's own plane carries the form, with a share of mapped relief. Rounded props keep their smooth normal.
  let lip = (1.0 - smoothstep(${fl(LOOK.turned[1])}, ${fl(LOOK.turned[0])}, dot(g, n))) * smoothstep(${fl(LOOK.over[0])}, ${fl(LOOK.over[1])}, n.y);
  let along = dot(select(mix(g, n, mix(${fl(LOOK.bump)}, 1.0, lip)), n, kind == 2u), F.xyz);
  var s = select(along - F.w + ${fl(LOOK.level)} * dot(F.xyz, F.xyz), (along - F.y) * ${fl(LOOK.kerb)}, kind == 1u) * ${K};
  let lim = select(${fl(LOOK.range[0])}, ${fl(LOOK.range[1])}, s > 0.0);
  s = lim * s * inverseSqrt(lim * lim + s * s);
  return exp2(s * (1.0 - smoothstep(far.x, far.y, px)));
}
`;
  return {
    wgsl, light: 'giReliefLight', order: 'relief',
    // Built surfaces, kerbs and props. Level ground, glass, foliage, interiors and movers keep their light.
    takes: (f) => `!(${f} == 2u || ${f} == 3u || ${f} == 4u || ${f} == 6u || ${f} == 7u || ${f} == 16u || ${f} == 17u || ${f} == 19u || ${f} == 33u || (${f} >= 80u && ${f} <= 95u) || (${f} >= 97u && ${f} <= 100u) || (${f} >= 120u && ${f} <= 143u) || (${f} >= 174u && ${f} <= 191u) || (${f} == 18u && s.param >= 2u))`,
    // Family 18 holds kerbs and gutters, then tactile panels. 112-119 and 168-173 are street furniture.
    kind: (f) => `select(select(0u, 2u, (${f} >= 112u && ${f} <= 119u) || (${f} >= 168u && ${f} <= 173u)), 1u, ${f} == 18u)`,
    stats: () => ({ mb: +((J.bytes ?? 0) / 1e6).toFixed(2) }),
  };
};
