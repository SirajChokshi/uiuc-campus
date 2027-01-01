// Carries the sunlight baked into crowns for 29.7° elevation to any other elevation, without new data.
// The change follows from which way the clump faces, how deep in the crown its sky visibility puts it, and the
// path that leaves through a ball of foliage. Fitted by bake/r-tod-leaf-fit.mjs against the trace of
// bake/r-leaf-light.mjs. Runs per leaf pixel only away from 15:45, so that it follows tod's switch.

/** Elevation the crowns were baked for, in radians. */
export const BAKED = Math.asin(0.4957);

export const CROWN = {
  /** Where in a unit ball a leaf is taken to sit: along its clump's normal, further out the more sky it sees. */
  depth: [0.55, 0.6],
  /** Weights on sqrt(sunlight): change of facing, change of path through the ball, sky seen and offset per radian. */
  face: 0.115, path: -0.425, sky: 0.063, shift: 0.003,
  /** Per radian either way; keeps the mean shaded light where the trace puts it. */
  keep: 0.036,
  skyMid: 0.45,
  /** Furthest from the baked elevation the correction reaches, in radians. */
  most: 0.6,
};

/**
 * Sunlight scattered through crowns under a low sun, after the game's nature/realism/trees-light.ts. A low beam
 * crosses many crowns, and the shadow map then takes nearly all direct light from them.
 */
export const SCATTER = {
  /** Irradiance added, in units of the open sky's. */
  gain: 0.2,
  /** Degrees of sun elevation where it is whole and where it is gone; it also leaves as the sun sets. */
  low: [8, 24], set: [-1, 3],
  /** On masses turned from and toward the sun, in hollows and on exposed leaves. */
  away: 0.7, toward: 1.3, hollow: 0.4, exposed: 1.6,
  /** Share of the sun's colour it carries. */
  hue: 0.5,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Strength of that scattered light for a sun `deg` degrees up and `clear` 0..1 of direct light. */
export const scatterAt = (deg, clear, K = SCATTER) => K.gain * smooth(K.low[1], K.low[0], deg) * smooth(K.set[0], K.set[1], deg) * smooth(0.1, 0.7, clear);

/** Path through a unit ball from q along d. */
export function through(q, d) {
  const b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2], qq = q[0] * q[0] + q[1] * q[1] + q[2] * q[2];
  return Math.max(Math.sqrt(Math.max(b * b - qq + 1, 0)) - b, 0);
}

/** Terms of the correction for a leaf whose clump faces `n`, under light `L`. */
export function terms(n, sky, L, K = CROWN) {
  const hl = Math.hypot(L[0], L[2]) || 1, hx = L[0] / hl, hz = L[2] / hl;
  const de = Math.min(K.most, Math.max(-K.most, Math.asin(Math.min(1, Math.max(-1, L[1]))) - BAKED)), e1 = BAKED + de;
  const L1 = [hx * Math.cos(e1), Math.sin(e1), hz * Math.cos(e1)], L0 = [hx * Math.cos(BAKED), Math.sin(BAKED), hz * Math.cos(BAKED)];
  const q = n.map((v) => v * (K.depth[0] + K.depth[1] * sky));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { face: dot(n, L1) - dot(n, L0), path: through(q, L1) - through(q, L0), sky: de * (sky - K.skyMid), shift: de, keep: Math.abs(de) };
}

/** sqrt(sunlight) under light L from the baked `sun`. */
export function correct(sun, n, sky, L, K = CROWN) {
  const T = terms(n, sky, L, K);
  return Math.min(1, Math.max(0.03, sun + K.face * T.face + K.path * T.path + K.sky * T.sky + K.shift * T.shift + K.keep * T.keep));
}

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

/** `gain`: WGSL f32 scaling the correction; 0 leaves the baked value. `fill`: WGSL f32 strength of scattered light. */
export const crownWGSL = (gain, K = CROWN, fill = '0.0', S = SCATTER) => /* wgsl */`
/** Light scattered through a crown onto a leaf whose clump faces n. albedo is what the leaf returns. */
fn rTodScatter(albedo: vec3f, n: vec3f, seen: f32, L: vec3f) -> vec3f {
  let k = ${fill};
  if (k <= 0.0) { return vec3f(0.0); }
  let side = saturate(dot(n, normalize(L * vec3f(1.0, 0.7, 1.0))) * 0.8 + 0.6);
  let shape = mix(${f(S.away)}, ${f(S.toward)}, side) * mix(${f(S.hollow)}, ${f(S.exposed)}, saturate(seen)) * (1.0 + 0.3 * n.y);
  let sun = clamp(shU.light.rgb / max(shLum(shU.light.rgb), 1e-3), vec3f(0.5), vec3f(1.6));
  return albedo * mix(vec3f(1.0), sun, ${f(S.hue)}) * (shLum(shU.amb.rgb) * k * shape);
}
fn rTodThrough(q: vec3f, d: vec3f) -> f32 {
  let b = dot(q, d);
  return max(sqrt(max(b * b - dot(q, q) + 1.0, 0.0)) - b, 0.0);
}
/** Sunlight reaching a leaf under light L, from that baked at 29.7 degrees. */
fn rTodCrown(sun: f32, n: vec3f, sky: f32, L: vec3f) -> f32 {
  let gain = ${gain};
  if (gain <= 0.0) { return sun; }
  let de = clamp(asin(clamp(L.y, -1.0, 1.0)) - ${f(BAKED)}, ${f(-K.most)}, ${f(K.most)});
  let hz = normalize(L.xz + vec2f(1e-6, 0.0));
  let e1 = ${f(BAKED)} + de; let c1 = cos(e1);
  let L1 = vec3f(hz.x * c1, sin(e1), hz.y * c1);
  let L0 = vec3f(hz.x * ${f(Math.cos(BAKED))}, ${f(Math.sin(BAKED))}, hz.y * ${f(Math.cos(BAKED))});
  let q = n * (${f(K.depth[0])} + ${f(K.depth[1])} * sky);
  let d = ${f(K.face)} * dot(n, L1 - L0) + ${f(K.path)} * (rTodThrough(q, L1) - rTodThrough(q, L0))
    + de * (${f(K.sky)} * (sky - ${f(K.skyMid)}) + ${f(K.shift)}) + ${f(K.keep)} * abs(de);
  let v = clamp(sqrt(sun) + d * gain, 0.03, 1.0);
  return v * v;
}
`;

/** Adds the correction to the leaf shader of r-leaf-light-wgsl.js. Impostors already follow the true light. */
export function patchCrown(code) {
  const site = 'warm = (c.g - 0.5) * 2.0; sun = c.b * c.b; sky = c.a;';
  if (!code.includes(site)) return null;
  const lit = 'treesShare = shLum(D) / max(shLum(D + I), 1e-4);';
  return code.replace(site, `${site} if (mode < 4u) { sun = rTodCrown(sun, nc, sky, L); }`)
    .replace(lit, `I += rTodScatter((R * kf + Ts * kb * 0.6) * tex, nc, open, L);\n  ${lit}`);
}
