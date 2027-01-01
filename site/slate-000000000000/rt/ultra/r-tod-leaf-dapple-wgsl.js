// Shader side of r-tod-leaf-dapple.js. It keeps the lookup of r-leaf-dapple as written and adds one offset to it:
// the slide that follows the sun between rebuilds is folded into the basis on the CPU. A second map is mixed in
// through the same call while one map replaces another.

/** Words after the table. Per map, 16 words: 0-1 origin, 2-10 basis, 11 share given up, 12 share of the outgoing
 * map, 13 reach left by a full atlas, 14-15 offset of the lookup in metres. Then the outgoing map's grid. */
export const OLD = 16, HEAD = 32;
/** Slot value marking a cell the outgoing map does not hold. */
export const NONE = 0xffffffff;

/**
 * Basis and offset that slide a map composed for basis B by `s` metres per metre behind the crowns, turning about
 * the level plane at height `top`. Writes X and Y into `out` at `at` and returns the offset.
 */
export function slid(B, s, top, out, at) {
  const k = 1 / Math.max(B.Z[1], 0.05), a = s[0] * k, b = s[1] * k;
  out[at] = B.X[0]; out[at + 1] = B.X[1] - a; out[at + 2] = B.X[2];
  out[at + 3] = B.Y[0]; out[at + 4] = B.Y[1] - b; out[at + 5] = B.Y[2];
  return [a * top, b * top];
}

/** Rewrites the body of leafDapUnder for either map. Returns { body, wrap(args) } or null for another shape. */
export function slideWGSL(body, L) {
  const { tail } = L, word = (i, o = '') => `bitcast<f32>(leafDapTab[${tail + i}u${o}])`;
  const cell = /let slot = leafDapTab\[([^\]]+)\];/, fade = /let w = (1\.0 - smoothstep\([^;]*\));/;
  const q = 'let q = vec2f(dot(leafDapX, pos), dot(leafDapY, pos))';
  if (!cell.test(body) || !fade.test(body) || !body.includes(q)) return null;
  const out = body.replace(/leafDapTab\[(\d+)u\]/g, (all, i) => (+i >= tail && +i < tail + 11 ? `leafDapTab[${i}u + todH]` : all))
    .replace(q, () => `let q = (vec2f(dot(leafDapX, pos), dot(leafDapY, pos)) + vec2f(${word(14, ' + todH')}, ${word(15, ' + todH')}))`)
    .replace(cell, `let slot = leafDapTab[u32($1) + todG];\n  if (slot == ${NONE}u) { return vec2f(0.0, -1.0); }`)
    .replace(fade, (_, w) => `var w = ${w};\n  let lim = ${word(13, ' + todH')};\n  if (lim > 0.0) { w *= 1.0 - smoothstep(lim * 0.8, lim, distance(pos, shU.eye.xyz)); }`);
  return {
    sig: 'todH: u32, todG: u32', body: out,
    wrap: (args) => `  let gone = ${word(11)};
  if (gone >= 1.0) { return vec2f(0.0); }
  let old = ${word(12)};
  var s = vec2f(0.0); var was = vec2f(0.0, -1.0);
  // One call site, so that the lookup is compiled once.
  for (var i = select(1, 0, old > 0.0); i < 2; i++) {
    let r = leafDapOne(${args}, select(0u, ${OLD}u, i == 0), select(0u, ${tail + HEAD}u, i == 0));
    if (i == 0) { was = r; } else { s = r; }
  }
  if (was.y >= 0.0) {
    let a = s.y * (1.0 - old); let b = was.y * old; let w = a + b;
    s = vec2f((s.x * a + was.x * b) / max(w, 1e-5), min(w, 1.0));
  }
  return vec2f(rTodShade(s.x), s.y * (1.0 - gone));`,
  };
}
