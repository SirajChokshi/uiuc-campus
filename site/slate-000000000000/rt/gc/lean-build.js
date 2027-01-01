// Builds the shader of one lean class from the composed scenery shader.

import { read, reach, specialize, rewrite } from '../ultra/ufast-wgsl.js';
import { skipBase } from '../ultra/ufast-base.js';
import { AT } from '../shade-common.js';
import { repack } from '../gatefix-lean.js';
import { survey, core, isLawn, surveyLawn, lawn, hasFinal } from './lean-core.js';
import { leanSun, leanAir, inPlace } from './lean-look.js';
import { redefine, edit, prune, squash, privs, chain, idle, logic } from './lean-wgsl.js';
import { forClass, unfit } from './lean-env.js';

const C4 = 'xyzw';

/** Compiles the live cost switches and gi's steady flags into the source. */
export function freeze(src, U, gi, used = new Set()) {
  const word = new Map([...src.matchAll(/fn (rCostW\d+)\(\) -> u32 \{\s*return u32\(shU\.cost\[(\d+)\]\[(\d)\]\);\s*\}/g)].map((m) => [m[1], AT.cost + +m[2] * 4 + +m[3]]));
  const bit = (at, b) => { used.add(at); return ((U[at] >>> 0) & +b) === 0 ? 'true' : 'false'; };
  let s = src.replace(/\(\(u32\(shU\.sh\[(\d)\]\.w\) & (\d+)u\) == 0u\)/g, (_, i, b) => bit(AT.sh + +i * 4 + 3, b))
    .replace(/\(\(u32\(shU\.cost\[(\d+)\]\[(\d)\]\) & (\d+)u\) == 0u\)/g, (_, i, j, b) => bit(AT.cost + +i * 4 + +j, b))
    .replace(/\(\((rCostW\d+)\(\) & (\d+)u\) == 0u\)/g, (m, f, b) => (word.has(f) ? bit(word.get(f), b) : m));
  if (gi) {
    const G = /struct GiU \{ k: vec4f, m: vec4f, r: vec4f, s: vec4f/.test(s);
    if (G) s = s.replace(/\bgiU\.([kms])\.([xyzw]) (>|<=) 0\.0\b/g, (_, f, c, op) => {
      const v = gi['kmrs'.indexOf(f) * 4 + C4.indexOf(c)];
      return String(op === '>' ? v > 0 : v <= 0);
    });
  }
  return settle(s);
}

/** Inlines parameterless predicates that became constant. */
function settle(s) {
  for (let round = 0; round < 4; round++) {
    s = logic(s);
    const known = new Map([...s.matchAll(/fn (\w+)\(\) -> bool \{\s*return (true|false);\s*\}/g)].map((m) => [m[1], m[2]]));
    if (!known.size) break;
    const next = s.replace(/(?<!fn )(?<![.\w])(\w+)\(\)/g, (m, f) => known.get(f) ?? m);
    if (next === s) break;
    s = next;
  }
  return s;
}

/** The values `freeze` relied on. */
export function stamp(U, gi, used) {
  const a = used.map((i) => U[i]);
  if (gi) for (const i of [3, 4, 5, 6, 7, 12, 13, 14, 15]) a.push(gi[i] > 0 ? 1 : 0);
  return a;
}

// ---------------------------------------------------------------- trims of plugin surface code

/** Each returns the edited body or null. They only drop work that doesn't show, or trade a costly read for a cheaper one. */
const TRIMS = {
  matRoadSurface: (b, o) => (o.roadOn ? b.replace(/let sw = roadB\[\d+u\];/, 'let sw = vec4f(1.0);') : b),
  // Wear is broad; one filtered read holds it.
  matRoadTap: (b) => b.replace(/if \(?F\.hi && F\.c\.dist < 120\.0\)? \{\s*return textureSampleGrad\([^;]*;\s*\}/, '').replace(/\+ 0\.5, 0\.0\)/, ', 0.0)'),
  // The coarser grain layer adds nothing up close.
  matRoadGround: (b) => b.replace(/big = \((textureSampleGrad\([^;]*?\))\.z - 0\.5\) \* near \* smoothstep\(0\.002, 0\.015, F\.c\.px\);/, 'if (F.c.px > 0.002) { big = ($1.z - 0.5) * near * smoothstep(0.002, 0.015, F.c.px); }'),
  // Walks and curbs: the road's own shading is only run to be thrown away.
  // r-dayroad moves that entry to drNext.
  drNext: (b, o) => TRIMS.surface(b, o),
  surface: (b, o) => (o.K.walk && /^\s*var i = s;\s*\{\s*i = matWalkRaw\(s\);\s*\}\s*var o = matWalkNext\(i\);\s*\{\s*(?:if \(?matWalkOn\(\)\)? )?\{\s*o = matWalkSurface\(s\);\s*\}\s*\}\s*return o;\s*$/.test(b)
    ? '\nshGeo = uMat().n; shHasGeo = true;\nreturn matWalkSurface(s);\n' : b),
};

/** Whether every surface hook walks pass through is one whose result matWalkSurface discards. */
function walkOnly(M) {
  const known = /^return (matRoadSurface|roadSurface|matSurface|furnSurf|rtaaSpec)\(s\);$/;
  const ok = (name) => {
    if (idle(M, name)) return true;
    const t = squash(M.fns.get(name).text);
    if (known.test(t)) return true;
    const c = chain(M, name);
    return !!c && c.every((h) => ok(h.f));
  };
  return /^return uHook_surface\(surfaceBase\(s\)\);$/.test(squash(M.fns.get('matWalkNext')?.text ?? '')) && /^return true;$/.test(squash(M.fns.get('matWalkOn')?.text ?? '')) && ok('uHook_surface');
}

function trim(src, o, live) {
  const done = [];
  if (o.K.walk && !walkOnly(read(src))) o = { ...o, K: { ...o.K, walk: false } };
  for (const [name, fn] of Object.entries(TRIMS)) {
    if (!live.has(name)) continue;
    const [s, ch] = edit(src, name, (b) => fn(b, o));
    if (ch) { src = s; done.push(name); }
  }
  return { src, done };
}

// ---------------------------------------------------------------- fetch

const PACK = /* wgsl */`
// A texture slot in one word: array 5 bits, layer 11, lowest and highest level 4 each, log2 of the edge 4, 1 when limited.
fn lnPack(r: u32) -> u32 {
  let t = slRow(r);
  if (t.x == SL_NONE) { return SL_NONE; }
  let hi = t.y >> 8u; let lim = hi < 255u;
  return (t.x & 31u) | (((t.x >> 8u) & 2047u) << 5u) | ((t.y & 15u) << 16u) | (select(0u, hi & 15u, lim) << 20u) | (firstTrailingBit(max(t.z, 1u)) << 24u) | select(0u, 1u << 28u, lim);
}
fn lnEdge(t: u32) -> f32 { return f32(1u << ((t >> 24u) & 15u)); }
`;
const texFn = (clamp) => /* wgsl */`
fn lnTex(t: u32, uv: vec2f, dx0: vec2f, dy0: vec2f) -> vec4f {
  var dx = dx0; var dy = dy0;
  if ((t & (1u << 28u)) != 0u) {
    let lo = f32((t >> 16u) & 15u); let hi = f32((t >> 20u) & 15u); let e = lnEdge(t);
    let lx = length(dx) * e; let ly = length(dy) * e;
    let big = log2(max(max(lx, ly), 1e-6)); let small = log2(max(min(lx, ly), 1e-6));
    if (small < lo || big > hi) { let k = exp2(clamp(select(big, lo, small < lo), lo, hi)) / e; dx = vec2f(k, 0.0); dy = vec2f(0.0, k); }
  }
  ${clamp === 2 ? 'if (lnClamp) { return slPick(t & 31u, slClamp, uv, i32((t >> 5u) & 2047u), dx, dy); }\n  ' : ''}return slPick(t & 31u, ${clamp === 1 ? 'slClamp' : 'slRep'}, uv, i32((t >> 5u) & 2047u), dx, dy);
}`;

/**
 * K: { fams, params, maps: [c,n,o,e], clamp: 0|1|2, moves, emis, ...core options }
 * G: { sun, lite, amb, trim, air, temporal, roadOn }
 */
export function build(frozen, K, G) {
  const M0 = frozen.M;
  const params = K.params && K.params.length <= 64 ? K.params : null;
  let spec = specialize(M0, ['surface', 'light'], K.fams, params);
  let src = rewrite(M0, spec.bodies);
  if (G.env) src = forClass(src, K.fams);
  const notes = [];
  if (G.trim) { const r = trim(src, { ...G, K }, spec.live); src = r.src; notes.push(...r.done); }
  try { src = skipBase(src).src; } catch {}
  const M = read(src);

  const grass = K.lawn && isLawn(M);
  const mixed = !!K.lawn && !grass && !!params && params.some((p) => (p & 255) === 1) && /leafPlT\)? \{/.test(M.fns.get('shEval')?.text ?? '');
  const S = grass ? surveyLawn(M) : survey(M, mixed);
  if (S.mat) {
    const on = S.mat.replace(/!matSkip && /, '').replace(/turf <= 0\.0 && /, '');
    if (!/^(true && )*(true|matMine\(s\))$/.test(on) && !/^\(?true\)?$/.test(on)) throw new Error(`response gate ${S.mat}`);
    if (/matMine/.test(on)) {
      const mine = squash(M.fns.get('matMine').text);
      const ground = K.fams.length === 1 && K.fams[0] === 2 && params && /^(let f = s\.family & 255u; )?\{? ?let c = s\.param & 255u; return c != 1u && c != 7u; ?\}?$/.test(mine) && params.every((p) => (mixed || (p & 255) !== 1) && (p & 255) !== 7);
      if (!ground && !/^(let f = s\.family & 255u; )?\{? ?return true; ?\}?$/.test(mine)) throw new Error('response varies per pixel');
    }
    if (/matSkip = (?!false)/.test([...reach(M, ['surface'])].map((n) => M.fns.get(n).text).join('\n'))) throw new Error('surface skips the response');
  }
  // Private state the surface leaves for lighting that the core doesn't carry.
  const fin = hasFinal(M) ? ['uHook_final'] : [];
  const sw = privs(M, ['surface']).w, lr = privs(M, [...(grass ? ['leafPlTurf', S.vis.split('(')[0]].filter((n) => M.fns.has(n)) : ['shEval']), ...fin]).r;
  if (fin.length) {
    // The final hook may read what the surface left, but not what only the replaced lighting leaves.
    const fr = privs(M, fin).r, lw = privs(M, ['shEval']).w;
    for (const p of fr) if (lw.has(p) && !['shGeo', 'shHasGeo', 'shLit', 'shPx', 'uM'].includes(p)) throw new Error(`final hook reads ${p}`);
  }
  const carried = new Set([...(S.lacquer ? ['furnSheen', 'furnCoat'] : []), 'shGeo', 'shHasGeo', 'shLit', 'shPx', 'matClass', 'matF0', 'matCoat', 'matCoatRough', 'matSheen', 'matCavity', 'matSkip', 'reflSkipped', 'uM', 'uRefs', 'slBank']);
  for (const p of sw) if (lr.has(p) && !carried.has(p)) {
    const sets = [...reach(M, ['surface'])].flatMap((n) => [...M.fns.get(n).text.matchAll(new RegExp(`(?<![.\\w])${p}\\s*=\\s*([^;]+);`, 'g'))].map((m) => m[1].trim()));
    const init = M.privs.get(p).init ?? '0';
    const same = (v) => v === init || (parseFloat(v) === 0 && parseFloat(init) === 0) || v === 'false';
    if (!sets.every(same)) throw new Error(`surface passes ${p} to lighting`);
  }

  // Occlusion is left out only where the surface code pins it to 1.
  const aos = K.open ? [...reach(M, ['surface'])].flatMap((n) => [...M.fns.get(n).text.matchAll(/\.ao\s*([-+*/]?)=\s*([^;]+);/g)].map((m) => m[1] + m[2].trim())) : [];
  const open = aos.length > 0 && aos.every((v) => v === '1.0');
  const C = (grass ? lawn : core)(M, S, { ...K, open, sun: G.sun ? leanSun(M, G.temporal) : null, air: G.air ? leanAir(M) : null, lite: G.lite, amb: G.amb, weight: /uWeight \//.test(src) });
  notes.push(...C.notes);
  const lost = [...C.lost];
  if (G.sun && !C.notes.includes('sun') && !lost.includes('sun') && M.fns.has('shadeSurface')) lost.push('sun');
  if (G.air && !C.notes.includes('air')) lost.push('air');

  // ---- what the surface code reads of the material
  const below = [...reach(M, ['surface'])].map((n) => M.fns.get(n).text).join('\n') + C.code;
  const usesMat = /\buMat\(\)/.test(below) || /\buM\b/.test(below);
  const usesRaw = /\bu(Raw|Tex|Lod|Bump|Has|Size)\(/.test(below);
  const field = (f) => usesMat && new RegExp(`(\\b\\w+\\.|uMat\\(\\)\\.)${f}\\b`).test(below.replace(/\bs0?\.\w+/g, ''));
  const lightName = M.fns.has('uLight') ? 'uLight' : 'light';
  const wide = M.fns.has('uOut');
  const vs = M.fns.get('slVs');
  if (!vs || !/return o;\s*$/.test(vs.text) || !/o\.id = vec4u\(m, v\.b\.w >> 16u, /.test(vs.text)) throw new Error('slVs has another shape');
  const motion = /uMotion = uMotionOf/.test(M.fns.get('slSurf').text);

  const maps = K.maps, any = maps.some(Boolean) || usesRaw;
  const needUv = any || /\.uv\b/.test(below);
  const needFrame = field('t') || field('b') || /\buTo(World|Tex)\(/.test(below);
  const own = usesMat; // keep material colour and tint apart
  const X = 'xyzw';

  let loc = 0; const L = () => `@location(${loc++})`;
  const vary = [
    '@builtin(position) @invariant clip: vec4f', `${L()} pos: vec3f`, `${L()} n: vec3f`, `${L()} col: vec4f`,
    needUv && `${L()} uv: vec2f`,
    `${L()} @interpolate(flat) id: vec4u`, // family|flags, extra, param, emission
    `${L()} @interpolate(flat) pbr: vec4f`, // rough, metal, cutoff, -
    any && `${L()} @interpolate(flat) tex: vec4u`,
    own && `${L()} @interpolate(flat) mc: vec4f`,
    own && `${L()} @interpolate(flat) sc: vec2f`,
    motion && `${L()} mA: vec3f`, motion && `${L()} mB: vec3f`,
  ].filter(Boolean);

  const vbody = vs.text.replace(/return o;\s*$/, `
  var q: LnO;
  let mb = SL_MAT + m * 4u;
  let ma = bitcast<vec4f>(slTab[mb]); let mk = slTab[mb + 1u]; let md = slTab[mb + 3u];
  q.clip = o.clip; q.pos = o.pos; q.n = o.n;
  ${own ? 'q.col = o.col; q.mc = ma; q.sc = bitcast<vec2f>(md.xy);' : 'q.col = vec4f(ma.rgb * o.col.rgb, o.col.a);'}
  ${needUv ? 'q.uv = o.uv;' : ''}
  q.id = vec4u(mk.w, o.id.y, md.w, md.z);
  q.pbr = vec4f(bitcast<vec3f>(mk.xyz), 0.0);
  ${any ? `slBank = o.id.z; let mt = slTab[mb + 2u];\n  q.tex = vec4u(${[0, 1, 2, 3].map((i) => (maps[i] || usesRaw ? `lnPack(mt.${X[i]})` : 'SL_NONE')).join(', ')});` : ''}
  ${motion ? 'q.mA = o.uMvA; q.mB = o.uMvB;' : ''}
  return q;
`);

  const has = (i, code) => (!maps[i] ? '' : `if (o.tex.${X[i]} != SL_NONE) { ${code} }`);
  const fam = K.fams.length === 1 ? `${K.fams[0]}u` : '(o.id.x & 255u)';
  const fetch = /* wgsl */`
struct LnO { ${vary.join(', ')} };
${PACK}
${texFn(K.clamp)}
@vertex fn lnVs(@builtin(vertex_index) vi: u32) -> LnO {${vbody}}
@fragment fn lnFs(o: LnO) -> ${wide ? 'UOut' : '@location(0) vec4f'} {
  let px = dpdx(o.pos); let py = dpdy(o.pos);${K.clamp === 2 ? ' lnClamp = (o.id.x & 2048u) != 0u;' : ''}
  ${needUv ? 'let dx = dpdx(o.uv) * uE.misc.z; let dy = dpdy(o.uv) * uE.misc.z;' : 'let dx = vec2f(0.0); let dy = vec2f(0.0);'}
  ${motion ? 'uMotion = uMotionOf(o.mA, o.mB);' : ''}
  let gn = normalize(o.n);
  var n = gn;
  ${maps[1] || needFrame ? `let p2 = cross(py, gn); let p1 = cross(gn, px);
  var T = p2 * dx.x + p1 * dy.x; var B = p2 * dx.y + p1 * dy.y;
  let tk = max(dot(T, T), dot(B, B));
  if (tk > 1e-30) { let inv = inverseSqrt(tk) * select(-1.0, 1.0, dot(cross(px, py), gn) >= 0.0); T *= inv; B *= -inv; }
  else { T = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(gn.y) > 0.9), gn)); B = cross(gn, T); }` : ''}
  var s: Surf;
  ${K.emis || maps[3] || field('emis') ? 'let em = unpack4x8unorm(o.id.w).rgb; let emc = em * em * 16.0;' : 'let emc = vec3f(0.0);'}
  ${own ? `uM.ok = true; uM.color = o.mc; uM.tint = o.col; uM.rough = o.pbr.x; uM.metal = o.pbr.y; uM.cutoff = o.pbr.z; uM.emis = emc; uM.scale = o.sc;
  uM.uv = ${needUv ? 'o.uv' : 'vec2f(0.0)'}; uM.dx = dx; uM.dy = dy; uM.n = gn; ${needFrame ? 'uM.t = T; uM.b = B;' : ''}
  uM.px = px; uM.py = py; uM.front = true; uM.flags = o.id.x >> 8u; uM.screen = o.clip.xy;` : ''}
  ${usesRaw ? 'uRefs = o.tex;' : ''}
  s.albedo = ${own ? 'o.mc.rgb * o.col.rgb' : 'o.col.rgb'}; s.alpha = ${own ? 'o.mc.a' : '1.0'};
  s.rough = o.pbr.x; s.metal = o.pbr.y; s.ao = o.col.a; s.emis = emc;
  ${has(0, 'let t = lnTex(o.tex.x, o.uv, dx, dy); s.albedo *= slLin(t.rgb); s.alpha *= t.a;')}
  ${has(2, 'let t = lnTex(o.tex.z, o.uv, dx, dy); s.ao *= t.r; s.rough *= t.g; s.metal *= t.b;')}
  ${has(3, 's.emis *= slLin(lnTex(o.tex.w, o.uv, dx, dy).rgb);')}
  ${has(1, 'let xy = lnTex(o.tex.y, o.uv, dx, dy).xy * 2.0 - 1.0; if (tk > 1e-30) { n = normalize(T * xy.x + B * xy.y + gn * sqrt(max(1.0 - dot(xy, xy), 0.0))); }')}
  s.pos = o.pos; s.n = n; s.family = ${fam}; s.param = o.id.z; s.extra = o.id.y;
  s.uv = ${needUv ? 'o.uv' : 'vec2f(0.0)'};
  s = surface(s);
  let c = vec4f(light(s, o.clip.xy), 1.0);
  return ${wide ? 'uOut(c)' : 'c'};
}
`;
  // Outside lnEval, so that every exit of it passes through the final hook.
  const swap = { [lightName]: `fn ${lightName}(s: Surf, px: vec2f) -> vec3f { let o = lnEval(s, px); return shTag(${fin.length ? 'uHook_final(s, px, o.col)' : 'o.col'}, px, o.tag); }` };
  if (usesRaw) {
    swap.uHas = 'fn uHas(k: u32) -> bool { return uRefs[min(k, 3u)] != SL_NONE; }';
    swap.uSize = 'fn uSize(k: u32) -> f32 { let t = uRefs[min(k, 3u)]; return select(lnEdge(t), 1.0, t == SL_NONE); }';
    swap.uRaw = 'fn uRaw(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { let t = uRefs[min(k, 3u)]; if (t == SL_NONE) { return vec4f(1.0); } return lnTex(t, uv, dx, dy); }';
  }
  // The face plane comes from the gradients already taken.
  let out = redefine(src, swap);
  if (grass || mixed) {
    // The lawn's lighting with its blade branch folded away, and one face of the volume as on level ground.
    out = edit(out, 'leafPlTurf', (b) => b.replace(/(?<![.\w])blade\b/g, 'false'))[0];
    const F0 = read(out);
    const folded = specialize(F0, ['surface', 'leafPlTurf'], K.fams, params).bodies.get('leafPlTurf');
    if (folded) out = rewrite(F0, new Map([['leafPlTurf', folded]]));
    if (G.amb && F0.fns.has('giOne')) {
      const [o2, ch] = edit(out, 'giFetch', (b) => b.replace(/giRead\(n, [^;]*\);/, 'giOne(n);'));
      if (ch) { out = o2; if (!notes.includes('amb')) notes.push('amb'); }
    }
  }
  // Vertex hooks none of the class's materials run.
  out = edit(out, 'uMove', (b) => (K.moves ? b : b.replace(/  if \(\(fl & 64u\) != 0u[^\n]*\n[\s\S]*?r\.pos \+= uWind\(r, kind\); \}\n  \}/, '')
    .replace(/  if \(\(fl & 128u\) != 0u\) \{ r = uVert\d+\(r\); \}\n/g, ''))
    .replace(/  if \(((?:fam == \d+u(?: \|\| )?)+)\) \{ r = uVert\d+\(r\); \}\n/g, (m, c) => ([...c.matchAll(/(\d+)u/g)].some((x) => K.fams.includes(+x[1])) ? m : '')))[0];
  out = edit(out, 'surfaceBase', (b) => b.replace(/let dx = dpdx\(s\.pos\);\s*let dy = dpdy\(s\.pos\);/, 'let dx = lnPx; let dy = lnPy;'))[0];
  out += `\nvar<private> lnClamp: bool; var<private> lnPx: vec3f; var<private> lnPy: vec3f;\n${C.code}${fetch.replace('let px = dpdx(o.pos); let py = dpdy(o.pos);', 'let px = dpdx(o.pos); let py = dpdy(o.pos); lnPx = px; lnPy = py;')}`;
  const P = prune(repack(out, G), ['lnVs', 'lnFs']);
  // Counted as ufast counts its groups: surface and lighting.
  const F = read(P.src); let size = 0;
  for (const n of reach(F, ['surface', 'light'])) size += F.fns.get(n).text.length;
  return { src: P.src, size, notes, lost, away: G.env ? unfit(M, P.src) : '' };
}

/** A ufast group shader that keeps its own lighting, with the cheaper lookups inside. */
export function buildRest(code, fams, U, gi, G) {
  const r = inPlace(freeze(code, U, gi), fams, G);
  if (r?.src) r.src = repack(r.src, G);
  return r;
}
