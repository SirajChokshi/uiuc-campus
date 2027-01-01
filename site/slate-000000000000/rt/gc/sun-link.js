// Puts gc-sun's lookup into the composed shader and into the shaders gc-lean builds from it.

import { pick as tuned } from './lean-shape.js';

/** The function `name` in src: { at, open, end, params, args, body } or null. */
export function fnAt(src, name) {
  const m = new RegExp(`\\bfn ${name}\\s*\\(([^)]*)\\)\\s*->\\s*\\w+\\s*\\{`).exec(src);
  if (!m) return null;
  const open = m.index + m[0].length;
  let d = 1, k = open;
  for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) break; }
  if (k >= src.length) return null;
  return { at: m.index, open, end: k, params: m[1], args: m[1].split(',').map((a) => a.split(':')[0].trim()).join(', '), body: src.slice(open, k) };
}
const squash = (s) => s.replace(/\s+/g, ' ').trim();

/** Whether the composed filter is the one gc-sun stands in for. Returns what it needs from it, or a reason. */
export function inspect(src) {
  const outer = fnAt(src, 'rshShadow');
  if (!outer) return { why: 'no r-shadow filter' };
  let inner = 'rshShadow';
  const w = /^return rTodShade\((\w+)\([^()]*\)\);$/.exec(squash(outer.body));
  if (w) inner = w[1];
  else if (outer.body.length < 200) return { why: 'unknown wrapper around rshShadow' };
  const F = fnAt(src, inner), S = fnAt(src, 'shadeSurface'), P = fnAt(src, 'rshPen'), L = fnAt(src, 'shadeLeafKernel');
  if (!F || !S || !P || !L || !fnAt(src, 'shadeLeafAt') || !src.includes('struct RshR { st: vec2f, z: f32, g: vec2f, inv: f32, c: i32, lim: f32 }')) return { why: 'unknown shadow filter' };
  if (S.args !== 'c, pos, nrm, depth, px, lead' || L.args !== 'c, pos, depth, lead') return { why: 'unknown shadow filter' };
  if ((F.body.match(/\bshadeSurface\(/g) ?? []).length !== 1) return { why: 'rshShadow calls its filter in an unknown way' };
  const pen = /^return gap \* (RSH_ANGLE|\(RSH_ANGLE \* \(1\.0 \+ shU\.env\[\d+\]\.y\)\)) \+ [\d.]+ \* \(1\.0 - exp\(-gap \/ [\d.]+\)\);$/.exec(squash(P.body));
  if (!pen) return { why: 'unknown penumbra curve' };
  // Environment code inside the filter would be lost with it.
  const rest = (S.body + L.body + F.body).replaceAll(pen[1], '');
  if (/shU\.env\b|\benvU\b|\brEnv\w*\(|\brTod\w*\(/.test(rest)) return { why: 'the shadow filter reads the environment' };
  // The width of the leaf kernel, which gcsLeaf takes over. Another shape keeps the original kernel.
  const head = squash(L.body).replaceAll(pen[1], 'RSH_ANGLE').replace(/min\(c \+ 1, \d+\)/, 'min(c + 1, 4)').split(' * vec2f(length(')[0];
  const leaf = tuned(head.replace(/\* [\d.]+\), smoothstep\(D\.y \* [\d.]+,/, '* 2.04), smoothstep(D.y * 0.65,'), 'let D = shU.csm[c * 4 + 3]; let texel = D.z; let t = shadeLeafAt(c, pos); var lo = texel * {lo}; if (lead) { lo = mix(lo, max(lo, shU.csm[min(c + 1, 4) * 4 + 3].z * 2.04), smoothstep(D.y * 0.65, D.y, depth)); } lo = max(max(lo, min(depth * shU.eye.w * {px}, texel * {pxMost})), min({least}, texel * {leastMost})); let q = clamp(RSH_ANGLE * {gap}, lo, max(lo, texel * {most}))');
  return { inner, angle: pen[1], leaf };
}

const pick = (name, params, args, call, was, when) => `fn ${name}(${params}) -> f32 { ${when ? `if (${when}) { return ${call}(${args}); } return ${was}(${args});` : `return ${call}(${args});`} }\n`;

/**
 * Reroutes the calls. `shadeSurface` keeps its body, which gc-lean reads to build its own filter.
 * `when(part)` is a WGSL bool, '' for always or null for never.
 */
export function link(src, I, when, code) {
  let s = src;
  const f = when('filter'), l = when('leaf');
  if (f !== null) {
    const F = fnAt(s, I.inner), S = fnAt(s, 'shadeSurface');
    s = s.slice(0, F.open) + F.body.replace(/\bshadeSurface\(/, 'gcsPick(') + s.slice(F.end);
    s += '\n' + pick('gcsPick', S.params, S.args, 'gcsSurface', 'shadeSurface', f);
  }
  if (l !== null) {
    const L = fnAt(s, 'shadeLeafKernel');
    s = s.slice(0, L.at) + pick('shadeLeafKernel', L.params, L.args, 'gcsLeaf', 'shadeLeafKernelWas', l)
      + (l ? `fn shadeLeafKernelWas(${L.params}) -> f32 {${L.body}}` : '') + s.slice(L.end + 1);
  }
  return s + code;
}

/**
 * A gc-lean shader with gc-sun's lookup behind lean's choice of cascade. Returns the new source, the same source
 * when there is nothing to change, or null when lean's filter has another shape.
 */
export function intoLean(src, when, code, decls) {
  const name = fnAt(src, 'lnSunRaw') ? 'lnSunRaw' : 'lnSun', F = fnAt(src, name);
  if (!F) return src;
  const cut = F.body.search(/\blet texel = D\.z;/);
  if (cut < 0 || F.args !== 'pos, nrm, depth, px, leaf' || !/var fade = 0\.0;/.test(F.body) || !/var c = shadeCascade\(pos, depth\);/.test(F.body)) return null;
  if (!['rshPen', 'rshTap'].every((n) => fnAt(src, n)) || !/struct RshR\b/.test(src)) return null;
  const mine = 'return saturate(fade + (1.0 - fade) * gcsSurface(c, pos, nrm, depth, px, true));';
  const body = F.body.slice(0, cut) + (when ? `if (${when}) { ${mine} }\n  ${F.body.slice(cut)}` : `${mine}\n`);
  let extra = '';
  for (const [n, decl] of decls) if (!new RegExp(`var(<uniform>)?\\s+${n}\\s*:`).test(src)) extra += decl;
  // Helpers the leaf lookup kept alive are replaced whole.
  let s = src.slice(0, F.open) + body + src.slice(F.end);
  for (const [, n] of code.matchAll(/\bfn (gcs\w+)\(/g)) { const g = fnAt(s, n); if (g) s = s.slice(0, g.at) + s.slice(g.end + 1); }
  return extra + s + code;
}
