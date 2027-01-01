

export const OLD = 16, HEAD = 32;
export const NONE = 0xffffffff;

export function slid(B, s, top, out, at) {
  const k = 1 / Math.max(B.Z[1], 0.05), a = s[0] * k, b = s[1] * k;
  out[at] = B.X[0]; out[at + 1] = B.X[1] - a; out[at + 2] = B.X[2];
  out[at + 3] = B.Y[0]; out[at + 4] = B.Y[1] - b; out[at + 5] = B.Y[2];
  return [a * top, b * top];
}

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
