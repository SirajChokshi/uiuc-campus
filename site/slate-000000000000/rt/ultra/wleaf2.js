// Relief on distant tree impostors. The impostor textures hold the normals and occlusion of each clump, which the
// leaf shader of r-leaf-light-wgsl.js leaves unused beyond 60 m, lighting every far crown as one smooth ball.
// This edits that shader in place and reads only what it already holds. Nearer trees are untouched.
// `?trees=w2imp:1,...` tunes it; `?wleaf2=0` turns it off.

export const WLEAF2 = {
  w2imp: 1.0,     // strength of the impostor relief
  w2bump: 0.8,    // share of the impostor's painted normals
  w2grain: 1.2,   // contrast of clumps on impostors
  w2even: 0.7,    // share of the smooth ball shading taken off impostors
  w2mid: 0.018,   // light of a middling impostor crown, as a share of full sun
  w2hold: 0.6,    // how far light above that is drawn in
  w2fill: 0.25,   // how far light below it is drawn in
};

/** Mean luminance of the kit's leaf textures and mean occlusion of its impostors. */
const LEAF_L = 0.085, IMP_AO = 0.37;

const NOISE = /* wgsl */`
fn wleaf2Hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn wleaf2Noise(p: vec2f) -> f32 {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return mix(mix(wleaf2Hash(i), wleaf2Hash(i + vec2f(1.0, 0.0)), t.x), mix(wleaf2Hash(i + vec2f(0.0, 1.0)), wleaf2Hash(i + vec2f(1.0, 1.0)), t.x), t.y);
}
`;

export function wleaf2WGSL(code, k) {
  const steps = [
    ['  let g = select(nl3, -nl3, dot(nl3, V) < 0.0);', `  let w2i = select(0.0, ${k('w2imp')} * leafy, mode == 4u && m.ok);
  var w2r = 1.0;
  if (w2i > 0.0) {
    let w2c = clamp(la / max(max(m.tint.r, 0.02) * 2.0 * ${LEAF_L}, 1e-3), 0.6, 1.6);
    // Clumps a few metres across, fixed on the impostor and gone before they shrink under a few pixels.
    let w2q = m.uv * 1100.0; let w2px = length(m.dx) * 1100.0;
    let w2n = wleaf2Noise(w2q) * 0.65 + wleaf2Noise(w2q * 2.3 + 7.0) * 0.35;
    let w2cl = (w2n - 0.5) * (1.0 - smoothstep(0.25, 0.7, w2px));
    let w2ao = clamp(s.ao / max(sky, 0.05) / ${IMP_AO}, 0.6, 1.6);
    nl3 = normalize(mix(nc, n, w2i * ${k('w2bump')}));
    let w2face = clamp(1.0 + 1.6 * (dot(nl3, L) - dot(nc, L)), 0.6, 1.5);
    w2r = clamp(pow(w2ao * w2c * w2c, ${k('w2grain')}) * (1.0 + 1.6 * w2cl * ${k('w2grain')}), 0.5, 1.6);
    let w2s = mix(sun, 0.06 + 0.8 * sun, ${k('w2even')}) * pow(w2face * w2r, 0.6);
    sun = mix(sun, clamp(w2s, 0.0, 1.0), w2i);
  }
  let g = select(nl3, -nl3, dot(nl3, V) < 0.0);`],
    ['  let tex = mix(1.0, grain, 0.6 + 0.4 * close);', `  var tex = mix(1.0, grain, 0.6 + 0.4 * close);
  if (w2i > 0.0) { tex = mix(1.0, sqrt(w2r), w2i); }`],
    ['  treesShare = shLum(D) / max(shLum(D + I), 1e-4);', `  if (w2i > 0.0) {
    // Sunlit rims come down and shaded cores come up, about the light of a middling crown.
    // Fades out as daylight goes, so dusk and night keep their own balance.
    let w2sun = shLum(shU.light.rgb);
    let w2l = clamp(shLum(D + I) / max(w2sun, 1e-3) / ${k('w2mid')}, 0.1, 10.0);
    let w2g = mix(1.0, pow(w2l, -select(${k('w2fill')}, ${k('w2hold')}, w2l > 1.0)), w2i * smoothstep(1.0, 3.0, w2sun));
    D *= w2g; I *= w2g;
  }
  treesShare = shLum(D) / max(shLum(D + I), 1e-4);`],
    [/let form = mix\(1\.0, (.*), ([^;]*)\);/, (_, a, b) => `let form = mix(1.0, ${a}, ${b} * (1.0 - 0.6 * w2i * ${k('w2even')}));`],
    [/saturate\(mix\(nl, ncl, 0\.5 \+ 0\.5 \* away\)/, () => 'saturate(mix(nl, ncl, (0.5 + 0.5 * away) * (1.0 - 0.7 * w2i))'],
  ];
  const has = (a) => (typeof a === 'string' ? code.includes(a) : a.test(code));
  if (!steps.every(([a]) => has(a))) return code;
  return NOISE + steps.reduce((c, [a, b]) => c.replace(a, typeof b === 'string' ? () => b : b), code);
}
