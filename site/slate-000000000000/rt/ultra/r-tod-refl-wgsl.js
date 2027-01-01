// Joins reflections to tod's light. r-refl's grid already relights its taps for the current sun and sky; this
// gives those taps the ambient, bounce and lamp light of the relit gi volume, lights their windows with rEnv's
// night and blends in with tod.state.away. The generic streets of facade and shops take the same light.

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export const LOOK = {
  /** Share of the volume's light taken over the grid's own estimate. */
  mix: 0.85,
  /** Range of the volume's light over that estimate by day; lamps may exceed it at night. */
  lo: 0.4, hi: 2.5, hiNight: 40,
  /** Sunlight on far glass once the baked value no longer holds. */
  far: 0.6,
};

/**
 * A: x blend (below 0: switched off, the grid's own relighting), y share of the volume, z lit windows, w lamps in the volume.
 * B: rgb gain on the volume's light, w how far the sun has left its baked place.
 */
export function reflWGSL(A, B, open) {
  const F = (i) => v3(open.slice(i * 3, i * 3 + 3));
  const faces = open ? `fn rTodWas(i: i32) -> vec3f {
  if (i < 2) { return select(${F(1)}, ${F(0)}, i == 0); }
  if (i < 4) { return select(${F(3)}, ${F(2)}, i == 2); }
  return select(${F(5)}, ${F(4)}, i == 4);
}` : '';
  return /* wgsl */`
${open ? `/** Irradiance / pi at p toward n from the relit volume, leaving the caller's own lookup in place. */
fn rTodVol(p: vec3f, n: vec3f) -> vec3f {
  let tc = giTc; let w = giIn;
  giLocate(p, n, false);
  let r = giOne(n).rgb;
  giTc = tc; giIn = w;
  return r * ${B}.rgb;
}
${faces}
/** Ambient of a mirrored surface: the volume's, held near the estimate was. One-tap lookups by day take only
 * the change of that facing over the whole volume. */
fn rTodAmb(was: vec3f, a0: vec3f, p: vec3f, n: vec3f, fast: bool) -> vec3f {
  let k = ${A}.y;
  if (k <= 0.0 || !giLive()) { return was; }
  var g: vec3f;
  if (fast && ${A}.w <= 0.0) { let i = i32(giAxes(n).x); g = a0 * giU.cube[6 + i].rgb * giU.k.rgb * ${B}.rgb / max(rTodWas(i), vec3f(1e-3)); }
  else { g = rTodVol(p, n); }
  let top = mix(${f(LOOK.hi)}, ${f(LOOK.hiNight)}, ${A}.w);
  return mix(was, clamp(g, was * ${f(LOOK.lo)}, was * top + vec3f(0.02 * ${A}.w)), k);
}
/** Sky term of a generic street facing n: follows that facing's share of the relit light, plus lamps at p. */
fn rTodFill(sky: vec3f, p: vec3f, n: vec3f) -> vec3f {
  let k = ${A}.y;
  if (k <= 0.0 || !giLive()) { return sky; }
  let i = i32(giAxes(n).x);
  let was = max(rTodWas(i), vec3f(1e-3));
  var now = giU.cube[6 + i].rgb * giU.k.rgb * ${B}.rgb;
  if (${A}.w > 0.0) { now = mix(now, max(now, min(rTodVol(p, n), now * ${f(LOOK.hiNight)})), ${A}.w); }
  return mix(sky, rTodHomeSky * clamp(now / was, vec3f(0.0), vec3f(8.0)), k);
}
` : `fn rTodAmb(was: vec3f, a0: vec3f, p: vec3f, n: vec3f, fast: bool) -> vec3f { return was; }
fn rTodFill(sky: vec3f, p: vec3f, n: vec3f) -> vec3f { return sky; }`}
`;
}

/** Returns { code, hit: [names of what was joined] }. */
export function patchRefl(code, { A, B, open, sky }) {
  const hit = [];
  const swap = (a, b) => { if (!code.includes(a)) return false; code = code.replace(a, () => b); return true; };
  const gi = open && /fn giLocate\(/.test(code) && /fn giOne\(/.test(code) && /var<private> giTc/.test(code) && /var<private> giIn/.test(code);

  // The grid.
  const a1 = 'let a1 = amb * (0.75 * shU.amb.rgb + 0.25 * reflU.a.rgb * min(bounce, vec3f(2.0)));';
  if (code.includes(a1) && code.includes('var r = c.rgb * (e1 / e0);')) {
    swap(a1, `let a1 = rTodAmb(amb * (0.75 * shU.amb.rgb + 0.25 * reflU.a.rgb * min(bounce, vec3f(2.0))), a0, q + n * 1.5, n, fast);`);
    swap('var r = c.rgb * (e1 / e0);', `var r = c.rgb * mix(vec3f(1.0), e1 / e0, select(${A}.x, 1.0, ${A}.x < 0.0));`);
    code = code.replace(/let night = select\((.+?), reflU\.n\.x, reflU\.n\.x >= 0\.0\);/, (_, e) => `let night = select(select(${A}.z, ${e}, ${A}.x < 0.0), reflU.n.x, reflU.n.x >= 0.0);`);
    swap('fn reflMoved() -> bool {', `fn reflMoved() -> bool {\n  if (${A}.x > 0.0) { return true; }`);
    hit.push('grid');
  }
  // Far glass lit by sunlight baked for 15:45.
  if (swap('{ vis = g.baked; }', `{ vis = mix(g.baked, ${f(LOOK.far)}, ${B}.w); }`)) hit.push('glass');

  if (gi) {
    if (code.includes('fn facadeStreet(') && swap('  let sky = shSkyFill();\n  // The front opposite', '  let sky = rTodFill(shSkyFill(), P + N * min(d0 * 0.5, 12.0), -N);\n  // The front opposite')) hit.push('facade');
    if (code.includes('fn shopsOwnStreet(') && swap('  let sky = shSkyFill();\n  // Patches of sun', '  let sky = rTodFill(shSkyFill(), P + N * min(away * 0.5, 12.0), -N);\n  // Patches of sun')) hit.push('shops');
  }
  if (!hit.length) return { code, hit };
  const l = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2], fill = sky.map((v) => l + (v - l) * 0.55);
  return { code: `${code}\nconst rTodHomeSky = ${v3(fill)};\n${reflWGSL(A, B, gi ? open : null)}`, hit };
}
