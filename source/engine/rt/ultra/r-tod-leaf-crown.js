


export const BAKED = Math.asin(0.4957);

export const CROWN = {
  depth: [0.55, 0.6],
  face: 0.115, path: -0.425, sky: 0.063, shift: 0.003,
  keep: 0.036,
  skyMid: 0.45,
  most: 0.6,
};

export const SCATTER = {
  gain: 0.2,
  low: [8, 24], set: [-1, 3],
  away: 0.7, toward: 1.3, hollow: 0.4, exposed: 1.6,
  hue: 0.5,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const scatterAt = (deg, clear, K = SCATTER) => K.gain * smooth(K.low[1], K.low[0], deg) * smooth(K.set[0], K.set[1], deg) * smooth(0.1, 0.7, clear);

export function through(q, d) {
  const b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2], qq = q[0] * q[0] + q[1] * q[1] + q[2] * q[2];
  return Math.max(Math.sqrt(Math.max(b * b - qq + 1, 0)) - b, 0);
}

export function terms(n, sky, L, K = CROWN) {
  const hl = Math.hypot(L[0], L[2]) || 1, hx = L[0] / hl, hz = L[2] / hl;
  const de = Math.min(K.most, Math.max(-K.most, Math.asin(Math.min(1, Math.max(-1, L[1]))) - BAKED)), e1 = BAKED + de;
  const L1 = [hx * Math.cos(e1), Math.sin(e1), hz * Math.cos(e1)], L0 = [hx * Math.cos(BAKED), Math.sin(BAKED), hz * Math.cos(BAKED)];
  const q = n.map((v) => v * (K.depth[0] + K.depth[1] * sky));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { face: dot(n, L1) - dot(n, L0), path: through(q, L1) - through(q, L0), sky: de * (sky - K.skyMid), shift: de, keep: Math.abs(de) };
}

export function correct(sun, n, sky, L, K = CROWN) {
  const T = terms(n, sky, L, K);
  return Math.min(1, Math.max(0.03, sun + K.face * T.face + K.path * T.path + K.sky * T.sky + K.shift * T.shift + K.keep * T.keep));
}

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

export const crownWGSL = (gain, K = CROWN, fill = '0.0', S = SCATTER) =>  `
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

export function patchCrown(code) {
  const site = 'warm = (c.g - 0.5) * 2.0; sun = c.b * c.b; sky = c.a;';
  if (!code.includes(site)) return null;
  const lit = 'treesShare = shLum(D) / max(shLum(D + I), 1e-4);';
  return code.replace(site, `${site} if (mode < 4u) { sun = rTodCrown(sun, nc, sky, L); }`)
    .replace(lit, `I += rTodScatter((R * kf + Ts * kb * 0.6) * tex, nc, open, L);\n  ${lit}`);
}
