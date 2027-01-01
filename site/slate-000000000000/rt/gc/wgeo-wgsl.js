// Shaders of gc-wgeo. The light leaving a matte decal is a fixed part plus a part in proportion to its albedo:
//   col = fixed + gain * albedo
// `coarse` works both parts out with the composed lighting, once per block of pixels; `fine` reads the decal's own
// colour and opacity at every pixel and applies them.

import { read, reach, specialize, rewrite } from '../ultra/ufast-wgsl.js';
import { skipBase } from '../ultra/ufast-base.js';
import { COMMON, TAG } from '../shade-common.js';
import { plainLoop } from './lean-look.js';
import { redefine, edit, prune, squash, chain, idle, privs, body, flat, text } from './lean-wgsl.js';

/** Set when track decals shaded by rt/ultra/xtrail.js are taken: their code runs in the fine pass. */
export const WGEO_TRAIL = 1;

export const FAMILY = 5;
export const MARK = 64; // cluster info bit
export const ROUGH = 0.6; // least roughness taken
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`anchor missing: ${a.slice(0, 50)}`); return s.replace(a, () => b); };

// The engine projects world positions, or in newer engines offsets from the eye (bringup-depth.js). Decals follow it.
const WORLD = 'V.viewProj * vec4f(p, 1.0)', NEAR = 'buClip(p)';
const VIEW = 'struct View { viewProj: mat4x4f, eye: vec4f };';
const clipOf = (src) => (/o\.clip = buClip\(p\);/.test(src) ? NEAR : WORLD);
/** The frame declarations that the projection of `src` reads. */
export const frameFor = (frame, src) => (clipOf(src) === NEAR && !frame.includes('fn buClip(')
  ? swap(frame, VIEW, 'struct View { viewProj: mat4x4f, eye: vec4f, rel: mat4x4f, origin: vec4f };\nfn buClip(p: vec3f) -> vec4f { return V.rel * vec4f(p - V.origin.xyz, 1.0); }') : frame);

/** Statements of shEval that keep the result affine in albedo for a dielectric with occlusion 1. */
const KNOWN = [
  /^(let|var) (fam|rel|dist|V|depth|tr|n|alb|blades|L|geo|at|rough|metal|ao|ndv|nl|cls|turf|f0d|f0|diff|dfg|dd|ds|E|amb|r2|R|rad|key|Fd|Fm|id|w|is|lobe|col|share|tag)\b/,
  /^if \(?max\(alb\.r/, /^if \(?nl > 0\.0\)? \{/, /^if \(?\(?fam == 6u/, /^if \(?fam == 7u\)? \{/,
  /^uWeight = w;$/, /^return ShOut\(shAir\(col, rel, dist, tr\), tag\);$/,
  /^matOn = /, /^var mk: MatK;$/, /^dd = uHook_direct\(/, /^ds = vec3f\(0\.0\);$/,
  /^amb\.irr = uHook_ambient\(/, /^rad = uHook_reflect\(/, /^if \(?giNeedsEnv\(s, rough\)\)? \{/,
  /^var reflCoat = /, /^reflWeak = /, /^for \(var reflI = 0;/,
  /^let leafPlT = /, /^var leafPlVis = 0\.0;$/,
];
const LOOP = /var reflCoat = vec3f\(0\.0\);\s*(reflWeak = [^;]+;)\s*for \(var reflI = 0; reflI < select\(1, 2, fam == 7u\); reflI\+\+\) \{[\s\S]*?(refl[BV]) = (\w+)\(s, reflR, reflG, \2\);[\s\S]*?reflCoat = \2;\s*\}\s*\}/;

/** Whether code below `root` leaves every field of the surface alone. */
function untouched(M, root) {
  for (const n of reach(M, [root])) {
    const f = M.fns.get(n), t = f.text;
    if (/\bSurf\s*\(|\bvar\s+\w+\s*:\s*Surf\s*;|\bdiscard\b/.test(t)) return false;
    const names = new Set(f.params.filter((p) => p.type === 'Surf').map((p) => p.name));
    for (const m of t.matchAll(/\b(?:var|let)\s+(\w+)\s*(?::\s*Surf\s*)?=\s*(\w+)\s*;/g)) if (names.has(m[2])) names.add(m[1]);
    for (const v of names) if (new RegExp(`(?<![.\\w])${v}\\s*\\.\\s*\\w+(\\s*\\.\\s*\\w+)?\\s*(?:[-+*/%&|^]|<<|>>)?=(?!=)`).test(t)) return false;
  }
  return true;
}
const live = (M, k) => {
  if (!M.fns.has(`uHook_${k}`)) return [];
  const c = chain(M, `uHook_${k}`);
  if (!c) throw new Error(`uHook_${k} not understood`);
  return c.filter((h) => !idle(M, h.f));
};

/** Whether a hook only hands its input on, or does so under a test. */
function passes(M, name, depth = 0) {
  if (idle(M, name)) return true;
  const f = M.fns.get(name);
  if (!f || depth > 6) return false;
  const last = f.params.at(-1).name;
  const t = squash(f.text.replace(/[{}]/g, ' ').replace(/\blet\s+\w+\s*=\s*[\w.]+\s*(&\s*255u)?\s*;/g, ''));
  const ok = (e) => {
    if (e === last) return true;
    const c = /^(\w+)\s*\(([^()]*)\)$/.exec(e);
    return !!c && c[2].split(',').at(-1).trim() === last && passes(M, c[1], depth + 1);
  };
  const g = /^if \(?[^{;]*?\)? return ([^;]+); return ([^;]+);$/.exec(t);
  if (g) return ok(g[1]) && ok(g[2]);
  const c = chain(M, name);
  return !!c && c.every((h) => passes(M, h.f, depth + 1));
}

/** The composed lighting of decals, cut down to what matte ones run, ending in the two parts. */
export function lighting(src, params) {
  // Track decals change colour and opacity only; the fine pass does that.
  if (src.includes('fn xtrailSurf(')) src = edit(src.replace(/if \(+fam == 5u[^{};]*\{\s*(?:ds|is) \*= xtrailSheen\(s\.extra, dist\);\s*\}/g, ''), 'xtrailSurf', () => ' return s; ')[0];
  const M0 = read(src);
  if (!M0.fns.has('surface') || !M0.fns.has('light') || !M0.fns.has('shEval')) throw new Error('no lighting found');
  const has = (n, ...parts) => { const t = squash(M0.fns.get(n)?.text ?? ''); for (const x of parts) if (!t.includes(x)) throw new Error(`${n} has another shape`); return t; };
  has('slVs', `o.clip = ${clipOf(src)};`, 'o.pos = p; o.n = n; o.col = col;');
  has('slSurf', 'if (t0.x != SL_NONE) { let t = slTex(t0, cl, o.uv, dx, dy); c *= vec4f(slLin(t.rgb), t.a); } s.albedo = c.rgb * o.col.rgb; s.alpha = c.a; s.rough = m.pbr.x; s.metal = m.pbr.y; s.ao = o.col.a;');
  if (!/return vec4f\(light\(s, o\.clip\.xy\), clamp\(s\.alpha, 0\.0, 1\.0\)( \* k)?\);$/.test(has('slBlend', 'let dx = dpdx(o.uv) * uE.misc.z;'))) throw new Error('slBlend has another shape');
  const spec = specialize(M0, ['surface', 'light'], [FAMILY], params);
  let s = rewrite(M0, spec.bodies);
  try { s = skipBase(s).src; } catch { /* the plain form serves */ }
  // r-taa widens roughness only below 0.6.
  s = edit(s, 'rtaaSpec', (b) => (/if \(?s\.rough >= 0\.6\b/.test(b) && !/s\.rough >= 0\.6[^;]*&&/.test(b) ? 'return s;' : b))[0];
  let M = read(s);
  if (M.fns.has('rnwFinal') && /if \(m\.emis > 0xffffffu\) \{ rnwAt = /.test(src) && /if \(rnwSrc\.w < 0\.5\) \{\s*return base;\s*\}/.test(M.fns.get('rnwFinal').text)
      && ![...M.fns].some(([n, f]) => n !== 'rnwFind' && /\brnwSrc\s*=/.test(f.text))) {
    s = edit(s, 'rnwFinal', () => 'return base;')[0];
    M = read(s);
    const glow = / \+ rnGlow \* rnGain\(\);/;
    if (![...reach(M, ['surface', 'light'])].some((n) => /\brnGlow\s*[-+*/]?=/.test(M.fns.get(n).text))) {
      for (const n of reach(M, ['light'])) if (glow.test(M.fns.get(n).text)) s = edit(s, n, (b) => b.replace(glow, ';'))[0];
      M = read(s);
      for (const n of reach(M, ['light'])) if (/^u_final_/.test(n)) s = edit(s, n, (b) => { const q = squash(b.replace(/[{}]/g, ' ')).replace(/r = (\w+)\(s, px, r\); ?/g, (c, f) => (passes(M, f) ? '' : c)); return /^if \(!rnOn\(\)\) return base; var r = base; return r;$/.test(q) ? 'return base;' : b; })[0];
      M = read(s);
    }
  }
  if (!untouched(M, 'surface')) throw new Error('a surface hook changes decals');
  const light = (M.fns.get('uLight') ?? M.fns.get('light')).text;
  if (!/^\s*(?:let o = shEval\(s, px\);|var o = shEval\(s, px\);\s*o\.col = uHook_final\(s, px, o\.col\);)\s*if \(shU\.amb\.w > 0\.5\) \{\s*return shTag\(o\.col, px, o\.tag\);\s*\}\s*return o\.col;\s*$/.test(light)) throw new Error('light has another shape');
  if (/uHook_final/.test(light) && live(M, 'final').some((h) => !passes(M, h.f))) throw new Error('a final hook changes decals');

  const L = body(M, 'shEval');
  if (!L) throw new Error('shEval not understood');
  const S = flat(L).map((q) => squash(text(M, q)));
  for (const t of S) if (!KNOWN.some((k) => k.test(t))) throw new Error(`shEval holds ${t.slice(0, 70)}`);
  const all = S.join('\n');
  const need = (x) => { if (!all.includes(x)) throw new Error(`shEval lacks ${x.slice(0, 50)}`); };
  need('let col = dd + ds + id + is + s.emis;');
  need('var id = amb.irr * shBounce(ao, diff) * diff / SH_PI * (1.0 - Fd);');
  need('dd = E * diff / SH_PI * (1.0 - (f0d * (1.0 - fr) + fr));');
  need('ds = E * spec * (f0 * (1.0 / (dfg.x + dfg.y) - 1.0) + 1.0);');
  need('var is = rad * w;');
  if (/\b(?:dd|id|ds|is)\s*[-+*/]=/.test(all)) throw new Error('shEval scales its terms');
  const share = /let share = shLum\((dd|dd \+ ds|\(dd \+ ds\)|select\(dd, dd \+ ds, [^;]*\))\) \/ max\(shLum\(col\), 1e-4\);/.exec(all);
  if (!share || !/var tag = shMatte\(\(?SH_SOLID\)?, share\);/.test(all)) throw new Error('shEval lacks a known sunlight share');
  if (live(M, 'direct').some((h) => !passes(M, h.f))) throw new Error('a direct hook changes decals');
  // Hooks that read the albedo would bend the result. Those for glossy surfaces never run here.
  const glossy = (h) => { const m = /^\s*if \(?rough >= ([\d.]+)(?: \|\||\)|\s*\{)/.exec(M.fns.get(h.f).text); return !!m && +m[1] <= ROUGH && /^\s*if [^{]*\{\s*return base;\s*\}/.test(M.fns.get(h.f).text); };
  const hooks = [...live(M, 'ambient'), ...live(M, 'reflect').filter((h) => !glossy(h))];
  const amb = /(?:let|var) amb = (\w+)\(/.exec(all)?.[1];
  for (const n of reach(M, [...hooks.map((h) => h.f), ...(amb ? [amb] : [])])) {
    const f = M.fns.get(n);
    for (const p of f.params) if (p.type === 'Surf' && new RegExp(`\\b${p.name}\\.(albedo|alpha|uv)\\b`).test(f.text)) throw new Error(`${n} reads the decal's colour`);
  }

  let ev = M.fns.get('shEval').text;
  const cut = (re, to) => { if (!re.test(ev)) throw new Error(`shEval lacks ${re.source.slice(0, 40)}`); ev = ev.replace(re, to); };
  cut(/if \(?max\(alb\.r[^{]*\{[^{}]*\}/, '');
  // The direct part before a hook folds the highlight into it.
  cut(/(dd = E \* diff \/ SH_PI \* \(1\.0 - \(f0d \* \(1\.0 - fr\) \+ fr\)\);)/, '$1 wgSun = dd;');
  cut(/(ds = E \* spec \* \(f0 \* \(1\.0 \/ \(dfg\.x \+ dfg\.y\) - 1\.0\) \+ 1\.0\);)/, '$1 wgGlint = ds;');
  const loop = LOOP.exec(ev);
  if (loop && !plainLoop(loop[0])) throw new Error('reflection loop has another shape');
  ev = ev.replace(LOOP, '$1 rad = $3(s, R, rough, rad); reflWeak = false;');
  if (/\breflCoat\b/.test(ev) && !/var reflCoat/.test(ev)) throw new Error('reflection loop has another shape');
  const end = ev.indexOf('let col = dd + ds + id + is + s.emis;');
  if (end < 0) throw new Error('shEval lacks col');
  const tr = /\blet tr = /.test(ev) ? 'tr' : 'shThrough(rel, dist)';
  ev = ev.slice(0, end) + `let wgA = shAir(vec3f(0.0), rel, dist, ${tr});
let wgT = shAir(vec3f(1.0), rel, dist, ${tr}) - wgA;
wgGain = (wgSun + id) * wgT;
wgFixed = (wgGlint + is) * wgT + wgA;
wgShare = shLum((${share[1]}) - wgSun * 0.9) / max(shLum(wgGlint + is + (wgSun + id) * 0.1), 1e-4);
`;
  const P = privs(M, ['surface']).w;
  if (P.has('shLit')) throw new Error('a surface hook shades decals');
  const drop = {};
  for (const h of live(M, 'reflect')) if (glossy(h)) drop[h.f] = `fn ${h.f}(${M.fns.get(h.f).args}) -> vec3f { return base; }`;
  s = redefine(s, { ...drop, shEval: `var<private> wgSun: vec3f; var<private> wgGlint: vec3f; var<private> wgGain: vec3f; var<private> wgFixed: vec3f; var<private> wgShare: f32;\nfn wgEval(s: Surf, px: vec2f) {${ev}}` });
  return s;
}

/** Vertex fetch shared by both passes. */
const fetch = (src) => `fn wgVert(vi: u32) -> SlV { let e = slEnt[vi >> 10u]; return ${/\bfn gpVert\(/.test(src) ? 'gpVert(e.a.x, vi & 1023u)' : 'slVerts[e.a.x + (vi & 1023u)]'}; }`;

/** Edge in pixels of the block one lighting sample serves: 4 at 1300 pixels high. `fixed` overrides it. */
export const block = (h, fixed) => fixed || Math.max(2, Math.min(6, Math.floor(h / 325 + 0.5)));
const BLOCK = (fixed) => `fn wgBlock() -> f32 { return ${fixed ? fixed.toFixed(1) : 'clamp(floor(F.size.y / 325.0 + 0.5), 2.0, 6.0)'}; }`;

/** Coarse pass: both parts of the light at the middle of each block. */
export function coarse(lit, fixed = 0) {
  let s = edit(lit, 'surfaceBase', (b) => b.replace(/let dx = dpdx\(s\.pos\);\s*let dy = dpdy\(s\.pos\);/, 'let dx = wgPx; let dy = wgPy;'))[0];
  const M = read(s);
  for (const n of reach(M, ['surface', 'wgEval'])) if (/\b(dpdx|dpdy|fwidth)\w*\(|\btextureSample\(/.test(M.fns.get(n).text)) throw new Error(`${n} takes derivatives`);
  s += /* wgsl */`
var<private> wgPx: vec3f; var<private> wgPy: vec3f;
${fetch(lit)}
${BLOCK(fixed)}
struct WgC { @builtin(position) clip: vec4f, @location(0) pos: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) id: vec3u };
struct WgOut { @location(0) gain: vec4f, @location(1) rest: vec4f };
@vertex fn wgVs(@builtin(vertex_index) vi: u32) -> WgC {
  let e = slEnt[vi >> 10u]; let v = wgVert(vi);
  let p = bitcast<vec3f>(v.a.xyz);
  return WgC(${clipOf(lit)}, p, slOct(v.a.w), vec3u(e.a.z + (v.b.w & 0xffffu), v.b.w >> 16u, ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u));
}
@fragment fn wgFs(o: WgC) -> WgOut {
  let k = wgBlock(); let at = o.clip.xy / F.size.xy * ceil(F.size.xy / k);
  wgPx = dpdx(o.pos) / k; wgPy = dpdy(o.pos) / k;
  slBank = o.id.z;
  let mb = SL_MAT + o.id.x * 4u;
  var s: Surf;
  s.pos = o.pos; s.n = normalize(o.n); s.albedo = vec3f(1.0); s.alpha = 1.0;
  s.rough = bitcast<f32>(slTab[mb + 1u].x); s.metal = 0.0; s.ao = 1.0; s.emis = vec3f(0.0);
  s.family = ${FAMILY}u; s.param = slTab[mb + 3u].w; s.extra = o.id.y; s.uv = vec2f(0.0);
  s = surface(s);
  wgEval(s, o.clip.xy / at);
  return WgOut(vec4f(min(wgGain, vec3f(6e4)), 1.0), vec4f(min(wgFixed, vec3f(6e4)), saturate(wgShare)));
}
`;
  return prune(s, ['wgVs', 'wgFs']);
}

/** Fine pass: colour and opacity per pixel, light from the coarse map. `draw` is the engine's plain draw source. */
export function fine(frame, draw, trail = null) {
  const at = draw.indexOf('struct SlO');
  if (at < 0) throw new Error('draw source has another shape');
  const T = (x) => (trail ? x : '');
  return /* wgsl */`diagnostic(off, derivative_uniformity);
${frame}
${COMMON}
${TAG}
${draw.slice(0, at)}
${fetch(draw)}
struct WgU { map: vec4f, gain: vec4f, rest: vec4f }; // map: 1/frame size, 1/map size
@group(2) @binding(0) var<uniform> wgU: WgU;
@group(2) @binding(1) var wgGainT: texture_2d<f32>;
@group(2) @binding(2) var wgRestT: texture_2d<f32>;
struct WgF { @builtin(position) @invariant clip: vec4f, @location(0) col: vec4f, @location(1) uv: vec2f, @location(2) @interpolate(flat) tex: vec4u, @location(3) @interpolate(flat) cl: u32${T(', @location(4) pos: vec3f, @location(5) @interpolate(flat) tr: vec2u, @location(6) @interpolate(flat) sc: vec2f')} };
@vertex fn wgVs(@builtin(vertex_index) vi: u32) -> WgF {
  let e = slEnt[vi >> 10u]; let v = wgVert(vi);
  let p = bitcast<vec3f>(v.a.xyz);
  let mb = SL_MAT + (e.a.z + (v.b.w & 0xffffu)) * 4u;
  let ma = bitcast<vec4f>(slTab[mb]);
  slBank = ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u;
  var o: WgF;
  o.clip = ${clipOf(draw)};
  o.col = vec4f(ma.rgb * slLin(unpack4x8unorm(v.b.z).rgb), ma.a);
  o.uv = bitcast<vec2f>(v.b.xy) * bitcast<vec2f>(slTab[mb + 3u].xy);
  o.tex = slRow(slTab[mb + 2u].x);
  o.cl = (slTab[mb + 1u].w >> 11u) & 1u;
${T(`  o.pos = p; o.sc = bitcast<vec2f>(slTab[mb + 3u].xy);
  let tp = slTab[mb + 3u].w; o.tr = vec2u(select(0u, tp & 255u, (tp & ${trail?.mask >>> 0}u) == ${trail?.tag >>> 0}u), v.b.w >> 16u);`)}
  return o;
}
${T(`var<private> wgTrailT: vec4u;
fn xtrailScan(uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f { if (wgTrailT.x == SL_NONE) { return vec3f(0.5); } return slLin(slTex(wgTrailT, false, uv, dx, dy).rgb); }
${trail?.wgsl}`)}
@fragment fn wgFs(o: WgF) -> @location(0) vec4f {
  let dx = dpdx(o.uv) * wgU.gain.w; let dy = dpdy(o.uv) * wgU.gain.w;
${T('  let tpx = dpdx(o.pos.xz) * wgU.gain.w; let tpy = dpdy(o.pos.xz) * wgU.gain.w;')}
  var c = o.col;
  if (o.tex.x != SL_NONE) { let t = slTex(o.tex, o.cl != 0u, o.uv, dx, dy); c *= vec4f(slLin(t.rgb), t.a); }
${T('  if (o.tr.x != 0u) { wgTrailT = o.tex; c = xtrailDecal(o.tr.x, o.tr.y, c, o.col, o.uv, o.sc, o.pos, F.eye.xyz, tpx, tpy); }')}
  let a = saturate(c.a);
  if (a < 0.002) { discard; }
  let st = o.clip.xy * wgU.map.xy;
  var g = textureSampleLevel(wgGainT, slClamp, st, 0.0);
  var r = textureSampleLevel(wgRestT, slClamp, st, 0.0);
  if (g.a < 0.004) {
    // A sliver that missed every block centre borrows from around it.
    let d = wgU.map.zw;
    for (var i = 1; i <= 3 && g.a < 0.004; i++) {
      let q = d * f32(i * i);
      for (var j = 0; j < 4; j++) {
        let off = vec2f(select(-q.x, q.x, (j & 1) != 0), select(-q.y, q.y, (j & 2) != 0));
        g += textureSampleLevel(wgGainT, slClamp, st + off, 0.0);
        r += textureSampleLevel(wgRestT, slClamp, st + off, 0.0);
      }
    }
    if (g.a < 0.004) { g = vec4f(wgU.gain.rgb, 1.0); r = wgU.rest; }
  }
${T('  if (o.tr.x != 0u) { r = vec4f(r.rgb * xtrailSheen(o.tr.y, distance(o.pos, F.eye.xyz)), r.a); }')}
  let col = (r.rgb + g.rgb * max(c.rgb, vec3f(0.0))) / g.a;
  return vec4f(shTag(col, o.clip.xy, u32(saturate(r.a / g.a) * 63.0 + 0.5)), a);
}
`;
}

/** Puts marked clusters first among the blended ones and counts their indices in the bucket's spare word. */
export function cull(src) {
  const s = swap(src, 'if (flat_) { hi = who; lo = ', 'if (flat_) { hi = who + 1u; lo = ');
  return swap(s, 'key = 0u; }', `key = 1u;
        if ((c.info & ${MARK}u) != 0u && inst == NONE) { hi = 0u; key = 0u; atomicAdd(&ctr[bucket * 8u + 7u], c.count); } }`);
}

/** Draw arguments of the two parts, from the counters. */
export const SPLIT = /* wgsl */`
@group(0) @binding(0) var<storage, read> ctr: array<u32>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) g: vec3u) {
  let o = g.x * 16u;
  if (o >= arrayLength(&args)) { return; }
  let b = (g.x * 32u + 2u) * 8u;
  let n = ctr[b]; let at = ctr[b + 2u]; let m = min(ctr[b + 7u], n);
  args[o] = m; args[o + 1u] = 1u; args[o + 2u] = at;
  args[o + 8u] = n - m; args[o + 9u] = 1u; args[o + 10u] = at + m;
}
`;
