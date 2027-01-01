// What facade glass mirrors where no baked reflection source covers it, and the lookup that joins the two.
// The generic street is placed per window from the table: G = ground height, distance to what stands opposite,
// its height, sunlight. It works for walls facing any way.

export const streetWGSL = /* wgsl */`
fn facadeSky(R: vec3f) -> vec3f { return textureSampleLevel(shEnv, shLin, vec3f(R.x, max(R.y, 0.02), R.z), 0.5).rgb; }

/** Radiance arriving at P from R off a generic street standing G.y metres in front of the wall. */
fn facadeStreet(P: vec3f, R: vec3f, N: vec3f, G: vec4f, px: f32, dist: f32) -> vec3f {
  let T = shTangent(N);
  let d0 = select(40.0, clamp(G.y, 8.0, 80.0), G.y > 0.0);
  let t = min(d0 / max(dot(R, N), 0.25), 200.0);
  let q = P + R * t;
  let sky = shSkyFill();
  // The front opposite faces back toward this wall.
  let sun = max(-dot(shU.sun.xyz, N), 0.0);
  let E = sky * 1.8 + min(shU.light.rgb * (sun / SH_PI) * 0.8, sky * 4.0);
  let y = q.y - G.x;
  // The stock street's roofs stand near 15 m. Stretching it far smears its windows.
  let tall = select(1.0, clamp(G.z / 15.0, 0.75, 1.35), G.z > 0.0);
  let foot = px * (1.0 + t / max(dist, 1.0));
  let st = shStreet(dot(q, T) + dot(N, vec3f(37.0, 0.0, 91.0)), max(y, 0.5), tall, clamp(log2(max(foot * 12.0, 1.0)) + 0.5, 0.5, 4.0));
  let c = st.rgb / max(st.a, 0.05);
  let wall = mix(vec3f(shLum(c)), c, 0.55) * E * mix(0.8, 1.0, smoothstep(0.0, 10.0, y));
  let ground = vec3f(0.14, 0.135, 0.13) * (sky * 1.4 + shU.light.rgb * (max(shU.sun.y, 0.0) / SH_PI) * 0.35);
  let g = 1.0 - smoothstep(-1.5, 1.0, y);
  return mix(mix(facadeSky(R), wall, st.a), ground, g);
}
`;

/** facadeMirror(P, R, N, G, px, dist, spread, far): the shared source inside its coverage, the generic street outside. */
export const mirrorWGSL = ({ refl, either }) => /* wgsl */`
fn facadeMirror(P: vec3f, R: vec3f, N: vec3f, G: vec4f, px: f32, dist: f32, spread: f32, far: bool) -> vec3f {
${refl ? `  var k = 0.0; var rad = vec3f(0.0);
  if (reflOn()) {
    k = reflCover(P);
    if (k > 0.0) { rad = ${either ? 'reflEither(P, R, select(0.0, 0.05, far), spread, far).rad' : 'reflTrace(P, R, 0.0, spread).rad'}; }
    if (k >= 1.0) { return rad; }
  }
  return mix(facadeStreet(P, R, N, G, px, dist), rad, k);` : '  return facadeStreet(P, R, N, G, px, dist);'}
}
`;
