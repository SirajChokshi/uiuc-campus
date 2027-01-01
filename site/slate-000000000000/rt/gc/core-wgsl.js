// Texture fetch rewrites of the scenery shader for gc-core.

export const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`core: anchor missing: ${a.slice(0, 70)}`); return s.replace(a, () => b); };

/** [start, end) of the body of function `name`, or null. */
export function span(src, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(src);
  if (!m) return null;
  const a = src.indexOf('{', m.index);
  let i = a + 1, k = 1;
  for (; k && i < src.length; i++) { const c = src.charCodeAt(i); if (c === 123) k++; else if (c === 125) k--; }
  return [a + 1, i - 1];
}
export const get = (src, name) => { const r = span(src, name); if (!r) throw new Error(`core: no ${name}`); return src.slice(r[0], r[1]); };
export const edit = (src, name, f) => { const r = span(src, name); if (!r) throw new Error(`core: no ${name}`); return src.slice(0, r[0]) + f(src.slice(r[0], r[1])) + src.slice(r[1]); };

// ---- textures
export const TEX = 63; // maps 1 2 4 8, clamp 16, unlit 32
export const slotsOf = (src) => (src.match(/var slT\d+: texture_2d_array<f32>;/g) ?? []).length;

/** What one material asks of the texture code. */
export function needs(fl, has) {
  let k = (fl & 8 ? 16 : 0) | (fl & 4 ? 32 : 0);
  for (let i = 0; i < 4; i++) if (has[i]) k |= 1 << i;
  return k;
}

const USE = [
  '  if (t0.x != SL_NONE) { let t = slTex(t0, cl, o.uv, dx, dy); c *= vec4f(slLin(t.rgb), t.a); }\n',
  null,
  '  if (t2.x != SL_NONE) { let t = slTex(t2, cl, o.uv, dx, dy); s.ao *= t.r; s.rough *= t.g; s.metal *= t.b; }\n',
  '  if (t3.x != SL_NONE) { s.emis *= slLin(slTex(t3, cl, o.uv, dx, dy).rgb); }\n',
];
const UNLIT = '  if ((fl & 4u) != 0u) { s.emis = max(s.emis + s.albedo, vec3f(1e-4)); s.albedo = vec3f(0.0); }\n';

/** slTex's mip-range test, comparing squared lengths so that the common path takes no logarithms. */
const RANGE = `
  var dx = dx0; var dy = dy0;
  let hi = t.y >> 8u;
  if (hi < 255u) {
    let lo = t.y & 255u; let e2 = f32(t.z) * f32(t.z);
    let a = dot(dx, dx) * e2; let b = dot(dy, dy) * e2;
    let big = max(a, b); let small = min(a, b);
    let l2 = exp2(2.0 * f32(lo)); let h2 = exp2(2.0 * f32(hi));
    if (small < l2 || big > h2) {
      let k = exp2(clamp(select(log2(max(big, 1e-12)) * 0.5, f32(lo), small < l2), f32(lo), f32(hi))) / f32(t.z);
      dx = vec2f(k, 0.0); dy = vec2f(0.0, k);
    }
  }`;

/**
 * Texture rows are resolved once per vertex into one packed word each, and maps and paths no material of the group
 * uses are left out. Every texture array stays reachable.
 */
export function texWGSL(src, { need = TEX } = {}) {
  const slots = slotsOf(src);
  if (!slots || slots > 32) throw new Error('core: texture arrays');
  const old = get(src, 'slTex');
  if (!/log2\(max\(max\(lx, ly\), 1e-6\)\)/.test(old) || !/clamp\(select\(big, lo, small < lo\), lo, hi\)/.test(old)) throw new Error('core: slTex has another shape');
  let s = src;
  s = edit(s, 'slTex', () => `${RANGE}
  let l = i32(t.x >> 8u);
${need & 16 ? '  if (cl) { return slPick(t.x & 255u, slClamp, uv, l, dx, dy); }\n' : ''}  return slPick(t.x & 255u, slRep, uv, l, dx, dy);
`);
  // Back faces of opaque geometry are culled.
  if (span(s, 'slOpaque')) s = edit(s, 'slOpaque', (b) => b.replace('slSurf(o, f,', 'slSurf(o, true,'));

  const maps = need & 15;
  let word;
  if (maps) {
    const so = /struct SlO \{([^}]*)\}/.exec(s);
    if (!so) throw new Error('core: no SlO');
    const loc = 1 + Math.max(...[...so[1].matchAll(/@location\((\d+)\)/g)].map((m) => +m[1]));
    if (loc > 15) throw new Error('core: no free varying');
    // One word for each map the group uses.
    const used = [0, 1, 2, 3].filter((i) => maps & (1 << i)), type = used.length > 1 ? `vec${used.length}u` : 'u32';
    const at = (i) => (used.length > 1 ? `o.gcT.${'xyzw'[used.indexOf(i)]}` : 'o.gcT');
    word = (i) => (maps & (1 << i) ? at(i) : 'SL_NONE');
    s = swap(s, so[0], `// array 5 bits, layer 11, mip range 4+4, log2 edge 4
fn gcPack(r: u32) -> u32 {
  let t = slRow(r);
  if (t.x == SL_NONE) { return SL_NONE; }
  let hi = t.y >> 8u;
  return (t.x & 31u) | ((t.x >> 8u) << 5u) | ((t.y & 15u) << 16u) | (select(hi, 15u, hi > 14u) << 20u) | (firstLeadingBit(max(t.z, 1u)) << 24u);
}
fn gcRow(w: u32) -> vec4u {
  if (w == SL_NONE) { return vec4u(SL_NONE, 0u, 0u, 0u); }
  let h = (w >> 20u) & 15u;
  return vec4u((w & 31u) | (((w >> 5u) & 2047u) << 8u), ((w >> 16u) & 15u) | (select(h, 255u, h == 15u) << 8u), 1u << ((w >> 24u) & 15u), 0u);
}
struct SlO {${so[1]}  @location(${loc}) @interpolate(flat) gcT: ${type},\n}`);
    const ch = `${type}(${used.map((i) => `gcPack(gcR.${'xyzw'[i]})`).join(', ')})`;
    s = edit(s, 'slVs', (b) => swap(b, '  return o;\n', `  slBank = o.id.z; let gcR = slTab[SL_MAT + m * 4u + 2u];\n  o.gcT = ${ch};\n  return o;\n`));
  }
  s = edit(s, 'slSurf', (b) => {
    ['x', 'y', 'z', 'w'].forEach((c, i) => {
      const decl = `  let t${i} = slRow(m.tex.${c});\n`;
      if (maps & (1 << i)) { b = swap(b, decl, `  let t${i} = gcRow(${word(i)});\n`); return; }
      if (USE[i]) { b = swap(b, decl + USE[i], ''); return; }
      const a = b.indexOf(decl), e = b.indexOf('  s.pos = o.pos;', a);
      if (a < 0 || e < 0) throw new Error('core: normal map block');
      b = b.slice(0, a) + b.slice(e);
    });
    return need & 32 ? b : swap(b, UNLIT, '');
  });
  // Plugin hooks read the same rows.
  if (maps && span(s, 'uRef')) {
    s = swap(s, 'fn uRef(', 'var<private> gcRefs: vec4u;\nfn uRef(');
    s = edit(s, 'uRef', () => '\n  return gcRow(gcRefs[min(k, 3u)]);\n');
    s = edit(s, 'uBegin', (b) => swap(b, 'uRefs = m.tex;', `uRefs = m.tex; gcRefs = ${maps === 15 ? 'o.gcT' : `vec4u(${[0, 1, 2, 3].map(word).join(', ')})`};`));
  }
  return s;
}
