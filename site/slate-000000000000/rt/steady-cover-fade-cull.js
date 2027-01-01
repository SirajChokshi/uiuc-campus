// The handover fade in culling. Fades under way are listed in spare rows of the material table, so no band, count
// or flag of a cluster or instance is written and what hide.js hid stays hidden.

export const HANDS = 256, HEAD = 2, MAGIC = 0x636f7666;
export const WAIT = 0, DITHER = 1, SWAP = 2;
/** Bits of a hand. */
export const IN_CASTS = 1, OUT_CASTS = 2, KEEP_OUT = 4;
/** Bits of an entry. */
export const OUT = 1, KEEP = 2;

/** Fade codes of the level coming in and the one going out at share t. They keep opposite pixels. */
export function codes(t) {
  const q = Math.max(1, Math.min(127, Math.round(t * 128)));
  return [q, 128 + q];
}

/** The code of a cluster that had `was`, at q. Mirrors cfMix. */
export function mix(was, q, out) {
  if (was === 255) return 255;
  if (was === 0 || was === 128) return out ? 128 + q : q;
  const upper = was > 128, k = was & 127;
  if (!out) {
    if (!upper) return Math.min(k, q);
    return k < q ? was : 255;
  }
  if (upper) return 128 + Math.max(k, q);
  return k > q ? was : 255;
}

/** Whether a pixel of noise z / 128 is kept by `code`. Mirrors uKeep. */
export const keeps = (code, z) => code === 0 || (code >= 128 ? z >= (code & 127) : z < code);

const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`cover fade: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };

export function cullWGSL(src, row) {
  const head = /* wgsl */`fn cfFind(at: u32, n: u32, i: u32) -> vec4u {
  var a = 0u; var b = n;
  for (var s = 0u; s < 13u && a < b; s++) {
    let m = (a + b) / 2u;
    let e = tab[${row + HEAD + HANDS}u + at + m];
    if (i < e.x) { b = m; } else if (i >= e.y) { a = m + 1u; } else { return e; }
  }
  return vec4u(0u);
}
fn cfCluster(i: u32) -> vec4u {
  let h = tab[${row}u];
  if (h.x == 0u || i < h.z || i >= h.w) { return vec4u(0u); }
  return cfFind(0u, h.x, i);
}
fn cfInst(i: u32) -> vec4u {
  let h = tab[${row}u]; let g = tab[${row + 1}u];
  if (h.y == 0u || i < g.x || i >= g.y) { return vec4u(0u); }
  return cfFind(h.x, h.y, i);
}
fn cfOf(ci: u32, inst: u32) -> vec4u {
  if (tab[${row + 1}u].z != ${MAGIC}u) { return vec4u(0u); }
  if (inst != NONE) {
    let e = cfInst(inst);
    if (e.y != 0u) { return e; }
  }
  return cfCluster(ci);
}
// Never keeps less than the overlap of both codes.
fn cfMix(was: u32, q: u32, out_: bool) -> u32 {
  if (was == 0u || was == 128u) { return select(q, 128u + q, out_); }
  let k = was & 127u;
  if (!out_) {
    if (was < 128u) { return min(k, q); }
    return select(255u, was, k < q);
  }
  if (was > 128u) { return 128u + max(k, q); }
  return select(255u, was, k > q);
}
fn cfCode(e: vec4u, was: u32) -> u32 {
  let h = tab[${row + HEAD}u + e.z];
  let out_ = (e.w & ${OUT}u) != 0u;
  if (h.y == ${WAIT}u) { return select(255u, was, out_); }
  if (h.y == ${SWAP}u) { return select(was, 255u, out_); }
  if (out_ && ((h.z & ${KEEP_OUT}u) != 0u || (e.w & ${KEEP}u) != 0u)) { return was; }
  return cfMix(was, h.x, out_);
}
fn cfCasts(e: vec4u) -> bool {
  if (e.y == 0u) { return true; }
  let h = tab[${row + HEAD}u + e.z];
  return (h.z & select(${IN_CASTS}u, ${OUT_CASTS}u, (e.w & ${OUT}u) != 0u)) != 0u;
}
var<private> cfCast: bool = true;
`;
  const main = 'fn mainTest(ci: u32, c: Cl, p: vec3f, e: vec3f, inst: u32) {\n  let pass_ = c.info & 3u;\n';
  let s = swap(src, main, `${head}${main}  let cfE = cfOf(ci, inst);\n  if (cfE.y != 0u) {\n    uFade = cfCode(cfE, uFade);\n    if (uFade == 255u) { return; }\n  }\n`);
  s = swap(s, 'fn shadowTest(c: Cl, p: vec3f, r: f32, inst: u32, mask: u32) {\n', 'fn shadowTest(c: Cl, p: vec3f, r: f32, inst: u32, mask: u32) {\n  if (!cfCast) { return; }\n');
  s = swap(s, '  let pass_ = c.info & 3u; let pad = uPad(c); let r = c.s.w + pad;\n', '  cfCast = cfCasts(cfOf(i, NONE));\n  let pass_ = c.info & 3u; let pad = uPad(c); let r = c.s.w + pad;\n');
  return swap(s, '    let pad = uPad(c);\n    let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x) + pad;\n', '    cfCast = cfCasts(cfOf(ci, inst));\n    let pad = uPad(c);\n    let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x) + pad;\n');
}
