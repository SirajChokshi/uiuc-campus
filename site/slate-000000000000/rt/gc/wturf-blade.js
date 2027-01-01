// Shaders for grass blades, built from the composed scenery shader. A compute pass drops blades that face away or
// cover no pixel and lights each of the rest once, at its root and at its tip; a light draw then fills them in.

import { WGSL as SWAY } from './ublade.js';
import { read, reach, specialize, rewrite } from '../ultra/ufast-wgsl.js';
import { skipBase } from '../ultra/ufast-base.js';
import { leanAir } from './lean-look.js';
import { redefine, edit, prune, squash, privs, text, flat, body } from './lean-wgsl.js';
import { hasFinal, lawnReads } from './lean-core.js';
import { pick, unwrap } from './lean-shape.js';
import { CALL, PAST, TAKE, movers } from './core-vert.js';

/** Set when blades whose sun lookup is seated on the lawn (rt/ultra/wturf2.js) are taken. */
export const WTURF_SEAT = 1;

const need = (v, what) => { if (!v) throw new Error(what); return v; };

/** Whether a surface hook hands its input back untouched. */
function passes(M, name, depth = 0) {
  const f = M.fns.get(name);
  if (!f || depth > 6 || f.params.length !== 1) return false;
  const alias = new Set([f.params[0].name]);
  let back = false;
  for (const st of f.text.replace(/[{}]/g, ' ').split(';').map((s) => s.trim()).filter(Boolean)) {
    let m;
    if ((m = /^(?:var|let)\s+(\w+)\s*=\s*(\w+)$/.exec(st))) { if (alias.has(m[2])) alias.add(m[1]); continue; }
    if (/^let\s+\w+\s*=\s*\w+\.family(\s*&\s*255u)?$/.test(st)) continue;
    if ((m = /^return\s+(\w+)$/.exec(st))) { if (!alias.has(m[1])) return false; back = true; continue; }
    if ((m = /^return\s+(\w+)\((\w+)\)$/.exec(st))) { if (!alias.has(m[2]) || !passes(M, m[1], depth + 1)) return false; back = true; continue; }
    if ((m = /^(\w+)\s*=\s*(\w+)\((\w+)\)$/.exec(st))) { if (!alias.has(m[1]) || !alias.has(m[3]) || !passes(M, m[2], depth + 1)) return false; continue; }
    if ((m = /^(\w+)\s*=\s*([-\d.]+)$/.exec(st)) && M.privs.has(m[1]) && parseFloat(m[2]) === parseFloat(M.privs.get(m[1]).init ?? '0')) continue;
    return false;
  }
  return back;
}

const KNOWN = /^(?:(?:let|var) (?:fam|rel|dist|V|depth|tr|n|alb|blades|L|geo|at|rough|metal|ao|ndv|nl|cls|turf|f0d|f0|diff|dfg|dd|ds|E|leafPlT|leafPlVis|mk)\b|if \(?max\(alb\.r|if \(?nl > 0\.0\)? \{|turf = |matOn = |if \(?matOn\)? \{|dd = uHook_direct\(|ds = vec3f\(0\.0\);$|\{ let kind = shLeafKind\(s\);)/;

/** The composed module specialized to blade materials, with `wtLit` in place of shEval. */
export function light(M0, params, G) {
  const spec = specialize(M0, ['surface', 'light'], [3], params);
  let src = rewrite(M0, spec.bodies);
  try { src = skipBase(src).src; } catch {}
  const M = read(src);

  // Surface hooks must leave blades alone.
  let entry = 'surface';
  const top = squash(need(M.fns.get(entry), 'no surface').text);
  const w = /^var i = s; var o = (\w+)\(i\); return o;$/.exec(top) ?? /^return (\w+)\(s\);$/.exec(top);
  if (w) entry = w[1];
  let base = M.fns.get(entry);
  if (M.fns.has('surfaceBase')) {
    const hook = /^return (\w+)\(surfaceBase\(s\)\);$/.exec(squash(need(base, 'surface').text));
    need(hook && passes(M, hook[1]), 'a surface hook changes blades');
    base = M.fns.get('surfaceBase');
  } else need(entry === 'surface', 'surface has another shape');
  need(/let c = cross\(dx, dy\); let l = length\(c\);[\s\S]*if \(?l > 1e-14\)? \{ let g = c \/ l \* select\(1\.0, -1\.0, dot\(c, n\) < 0\.0\); shGeo = \(?g\)?; shPx = max\(length\(dx\), length\(dy\)\)[^;]*; \}/.test(squash(base.text)), 'surface has another shape');

  const S = flat(need(body(M, 'shEval'), 'shEval not understood')).map((s) => squash(text(M, s)));
  const end = /^\{ let lc = leafPlTurf\(s, n, V, dist, depth, blades, leafPlVis\); return ShOut\(shAir\((lc(?: [+*] [^;]*)?), rel, dist, tr\), shMatte\(SH_TURF, (leafPlShare(?: \* [^;]*)?)\)\); \}$/.exec(S.at(-1) ?? '');
  need(end && lawnReads(M, end[1]) && lawnReads(M, end[2]), 'blades have no turf lighting');
  const fold = (e) => unwrap(e.replace(/select\([^,()]+, ([^,()]+), blades\)/g, '$1').replace(/(?<![.\w])blades\b/g, 'true'));
  const col = fold(end[1]), share = fold(end[2]);
  for (const t of S.slice(0, -1)) need(KNOWN.test(t), `shEval holds ${t.slice(0, 60)}`);
  const all = S.join('\n');
  need(/blades = true; n = vec3f\(0\.0, 1\.0, 0\.0\); \}/.test(all), 'not lit as blades');
  need(/let geo = select\(n, shGeo, shHasGeo\);/.test(all), 'geo');
  // Blades seated on the lawn (wturf2.js) read the sun as the ground beneath them does.
  const seated = /let at = [^;]*leafPlSeat\(/.test(all) && M.fns.has('leafPlSeat');
  // The reach and lift of leafPlSeat; the height comes from the blade itself.
  const seat = seated ? need(/let at = \(?s\.pos \+ vec3f\(leafPlSeat\(V, [^;]*\)\)\)?;/.test(all) && pick(M.fns.get('leafPlSeat').text, 'let up = {up} * h; let run = min(up / max(V.y, {low}), {most}) * {follow}; return vec3f(-V.x * run, {lift} - V.y * run, -V.z * run);'), 'seated lookup has another shape') : null;
  const at = seated ? 'wtSeat' : need(/let at = \(?(s\.pos \+ vec3f\([^)]*\))\)?;/.exec(all), 'at')[1];
  const vis = need(/if \(?nl > 0\.0\)? \{ let vis = shLit \* ([^;]*); leafPlVis = vis;/.exec(all), 'vis')[1];
  const visFn = vis.split('(')[0];
  need(/^[\w.]+\(at, geo, depth, px(, false)?\)$/.test(vis), 'sun lookup has another shape');
  const fin = hasFinal(M);
  const lightName = M.fns.has('uLight') ? 'uLight' : 'light';
  need(/^\s*(?:let o = shEval\(s, px\);|var o = shEval\(s, px\);\s*o\.col = uHook_final\(s, px, o\.col\);)\s*if \(shU\.amb\.w > 0\.5\) \{\s*return shTag\(o\.col, px, o\.tag\);\s*\}\s*return o\.col;\s*$/.test(M.fns.get(lightName).text), 'light has another shape');
  const used = privs(M, ['leafPlTurf', visFn, 'shAir', ...(seated ? ['leafPlSeat'] : []), ...(fin ? ['uHook_final'] : [])].filter((n) => M.fns.has(n)));
  for (const p of privs(M, ['shEval']).w) if (used.r.has(p) && !used.w.has(p) && !['shGeo', 'shHasGeo', 'shLit', 'shPx'].includes(p)) throw new Error(`lighting reads ${p}`);

  if (/,\s*false\)/.test(vis) || /rshShadow\([^;]*, false\)/.test(M.fns.get(visFn)?.text ?? '')) src = src.replace(/if \(?leaf\)? \{\s*return shadeLeaf\(pos, depth\);\s*\}/g, '');
  let extra = '';
  const air = G.air && leanAir(M);
  if (air) extra += air;
  const A = (c) => (air ? `lnAir(${c}, rel, dist)` : `shAir(${c}, rel, dist, tr)`);
  const post = (c) => (fin ? `uHook_final(s, px, ${A(c)})` : A(c));
  // Blade materials carry no emission.
  const out = (l) => (col === 'lc + s.emis' ? l : col.replace(/(?<![.\w])lc\b/g, l));

  // The blade branch of the turf response. What depends on the place alone is worked out once for both ends.
  let [s2] = edit(src, 'leafPlTurf', (b) => b.replace(/(?<![.\w])blade\b/g, 'true'));
  const F = read(s2), folded = specialize(F, ['leafPlTurf'], [3], params).bodies.get('leafPlTurf');
  if (folded) s2 = rewrite(F, new Map([['leafPlTurf', folded]]));
  src = s2;
  const T = read(src), turf = T.fns.get('leafPlTurf');
  let tb = turf.text, k = 0;
  const ground = T.fns.get('leafPlGround');
  const groundFree = ground && [...reach(T, ['leafPlGround'])].every((n) => n !== 'leafPlGround' || !/(?<![.\w])alb\b/.test(ground.text));
  tb = tb.replace(/\b(leafPlGround|leafPlNoise)\(/g, (m, f) => {
    if (f === 'leafPlGround' && !groundFree) return m;
    const g = T.fns.get(f), i = k++;
    extra += `var<private> wtM${i}: ${g.ret}; var<private> wtH${i}: bool;
fn wtK${i}(${g.args}) -> ${g.ret} { if (!wtH${i}) { wtM${i} = ${f}(${g.params.map((p) => p.name).join(', ')}); wtH${i} = true; } return wtM${i}; }\n`;
    return `wtK${i}(`;
  });
  const reset = Array.from({ length: k }, (_, i) => `wtH${i} = false;`).join(' ');

  src += `\n${extra}
fn wtTurf(${turf.args}) -> vec3f {${tb}}
fn wtLit(s0: Surf, px: vec2f, c0: vec4f, c1: vec4f) -> mat2x4f {
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = -rel / max(dist, 1e-4);
  let depth = -(shU.view * vec4f(s.pos, 1.0)).z;
  ${air ? '' : 'let tr = shThrough(rel, dist);'}
  let n = vec3f(0.0, 1.0, 0.0); let geo = ${seated ? 'n' : 'shGeo'}; let at = ${at};
  var sv = 0.0;
  if (dot(n, shU.sun.xyz) > 0.0) { sv = ${vis}; }
  ${reset}
  s.albedo = c0.rgb; s.ao = c0.a;
  let l0 = wtTurf(s, n, V, dist, depth, true, sv); let a = vec4f(${post(out('l0'))}, ${share});
  s.albedo = c1.rgb; s.ao = c1.a;
  let l1 = wtTurf(s, n, V, dist, depth, true, sv); let b = vec4f(${post(out('l1'))}, ${share});
  return mat2x4f(a, b);
}
`;
  return { src: seated ? src + '\nvar<private> wtSeat: vec3f;\n' : src, lightName, wide: M.fns.has('uOut'), seated, seat };
}

const DECL = /@group\((\d)\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s*(\w+)\s*:[^;]*;/g;

/** Bindings the code below `roots` reads, as [{ g, b, name, decl }]. */
export function bindings(src, roots) {
  const M = read(src), ids = new Set();
  for (const n of reach(M, roots)) for (const i of M.fns.get(n).ids) ids.add(i);
  return [...M.t.matchAll(DECL)].filter((m) => ids.has(m[3])).map((m) => ({ g: +m[1], b: +m[2], name: m[3], decl: m[0] }));
}
/** The module with only the functions, bindings, constants and structures `roots` reach. */
function trim(src, roots) {
  const M = read(prune(src, roots).src), ids = new Set();
  const take = (t) => { for (const i of t.match(/[A-Za-z_]\w*/g) ?? []) ids.add(i); };
  let fns = '';
  for (const f of M.fns.values()) { const t = M.t.slice(f.start, f.end + 1); fns += t + '\n'; take(t); }
  const outer = M.outer.replace(DECL, (m, g, b, name) => (ids.has(name) ? m : ''));
  const decls = [];
  const rest = outer.replace(/\b(?:const|override|alias)\s+(\w+)[^;]*;|\bstruct\s+(\w+)\s*\{[^}]*\}\s*;?|\bvar\s*<\s*private\s*>\s*(\w+)[^;]*;/g, (m, a, b, c) => { decls.push({ name: a ?? b ?? c, m, on: false }); return ''; });
  take(rest);
  for (let more = true; more;) {
    more = false;
    for (const D of decls) if (!D.on && ids.has(D.name)) { D.on = more = true; take(D.m); }
  }
  return `${rest.replace(/\n\s*\n+/g, '\n')}\n${decls.filter((D) => D.on).map((D) => D.m).join('\n')}\n${fns}`;
}

/** Words of the work buffer: the group's own draw, the blades' draw, the counter words copied in, the count. */
export const ARG = { rest: 0, draw: 8, group: 16, bin: 20, count: 24, words: 32 };

const XFORM = 'let a = bitcast<vec4f>(slTab[o]); let b = bitcast<vec4f>(slTab[o + 1u]); let d = bitcast<vec4f>(slTab[o + 2u]);';
const WIND = 'let gust = 0.6 + 0.4 * sin(t * 0.7 - dot(root.xz, dir.xz) * 0.08) * sin(t * 0.23 + seed); let sway = (gust + 0.35 * sin(t * 1.9 + seed)) * w * amp; let flutter = sin(t * 7.0 + ph + seed) * w * amp * uE.wind2.x * 0.25; return (dir * sway + v.n * flutter + vec3f(0.0, -0.15 * sway, 0.0)) * (uE.wind.z * fadeK);';

/**
 * o: { cap, motion, windy, sway }
 * Returns { compute, draw, stride } with `stride` the vec4u each lit blade takes.
 */
export function shaders(L, o) {
  const M = read(L.src), vs = need(M.fns.get('slVs'), 'slVs').text;
  const fetch = need(/let v = ([^;]*vi & 1023u[^;]*);/.exec(vs), 'vertex fetch')[1];
  // Newer engines project offsets from the eye (bringup-depth.js).
  const near = vs.includes('o.clip = buClip(p);'), clip = (x) => (near ? `buClip(${x})` : `V.viewProj * vec4f(${x}, 1.0)`);
  need(vs.includes(XFORM) && vs.includes('n = normalize(vec3f(dot(ca, n), dot(cb, n), dot(cc, n)) * sg);') && vs.includes(`o.clip = ${clip('p')};`)
    && vs.includes('col = vec4f(col.rgb * slLin(unpack4x8unorm(slTab[o + 3u].y).rgb), col.a);') && vs.includes('let m = e.a.z + (v.b.w & 0xffffu);'), 'slVs has another shape');
  const get = (i) => fetch.replace('vi & 1023u', `(${i} & 1023u)`);
  let pos = (i) => `bitcast<vec3f>(${get(i)}.a.xyz)`;
  let posFn = '';
  if (M.fns.has('gpVert') && M.fns.has('gpPlain')) {
    posFn = `fn wtPos(at: u32, i: u32) -> vec3f { let b = i * ((gpWords[at] >> 21u) & 511u); return bitcast<vec3f>(vec3u(${[0, 1, 2].map((f) => `gpPlain(at, b, gpWords[at + ${f}u], gpWords[at + ${f + 8}u])`).join(', ')})); }`;
    need(M.fns.get('gpVert').text.includes('let b = i * ((gpWords[at] >> 21u) & 511u);') && M.fns.get('gpVert').text.includes('gpPlain(at, b, gpWords[at + 2u], gpWords[at + 10u])'), 'packed vertices have another shape');
    pos = (i) => `wtPos(e.a.x, ${i} & 1023u)`;
  }

  // What displaces blades: the engine's wind alone.
  let wind = false, model = 0;
  const moves = vs.includes(CALL);
  if (moves) {
    const U = need(movers(L.src), 'displacement has another shape');
    need(!U.hooks.some((h) => h.test === 'true' || /\b3u\b/.test(h.test)), 'a vertex hook moves blades');
    wind = !!U.wind && o.windy;
    if (wind) {
      need(U.wind[1] === '(fl & 64u) != 0u', 'wind has another shape');
      const W = squash(M.fns.get('uWind').text);
      need(W.includes(WIND) && W.includes('amp = select(0.25, max(v.height, 0.3) * 0.03, v.inst);') && W.includes('let seed = fract(sin(dot(floor(root.xz * 4.0), vec2f(12.9898, 78.233))) * 43758.5453) * 6.283;')
        && W.includes('let fadeK = 1.0 - smoothstep(reach * 0.6, reach, dist);'), 'wind has another shape');
      model = +need(/let s = bitcast<vec4f>\(slTab\[(\d+)u \+ slTab\[o \+ 3u\]\.x \* 2u\]\);\s*r\.height = max\(s\.y \+ s\.w \* 0\.6, 0\.1\);/.exec(M.fns.get('uMove').text), 'wind has another shape')[1];
    }
  }
  const motion = wind && o.motion && vs.includes(CALL + PAST + TAKE) && /\buMotion\b/.test(M.fns.get('uOut')?.text ?? '');

  const sway = motion && !!o.sway;

  const slots = L.wide ? [0, 1, 2].filter((i) => M.privs.has(`uG${i}`)) : [];
  need(!L.wide || L.lightName === 'uLight', 'G-buffer has another shape');
  const stride = slots.includes(2) ? 6 : 5;
  const g = (i) => (slots.includes(i) ? `pack4x8unorm(uG${i})` : '0u');
  const src = redefine(L.src, { [L.lightName]: `fn ${L.lightName}(s: Surf, px: vec2f) -> vec3f { return vec3f(0.0); }` });

  // uWind for flagged vertices, its shared terms worked out once per blade.
  const windCode = wind ? /* wgsl */`
struct WtW { amp: f32, seed: f32, sway: f32, t: f32 };
fn wtSeed(root: vec3f) -> f32 { return fract(sin(dot(floor(root.xz * 4.0), vec2f(12.9898, 78.233))) * 43758.5453) * 6.283; }
fn wtSway(root: vec3f, seed: f32, t: f32) -> f32 {
  let gust = 0.6 + 0.4 * sin(t * 0.7 - dot(root.xz, uE.wind.xy) * 0.08) * sin(t * 0.23 + seed);
  return gust + 0.35 * sin(t * 1.9 + seed);
}
fn wtAmp(e: SlE) -> f32 {
  if (e.a.y == SL_NONE) { return 0.25; }
  let s = bitcast<vec4f>(slTab[${model}u + slTab[SL_INST + e.a.y * 4u + 3u].x * 2u]);
  return max(max(s.y + s.w * 0.6, 0.1), 0.3) * 0.03;
}
fn wtWindAt(root: vec3f, amp: f32, time: f32) -> WtW {
  let seed = wtSeed(root); let t = time * uE.wind.w;
  return WtW(amp, seed, wtSway(root, seed, t), t);
}
fn wtBlow(W: WtW, p: vec3f, n: vec3f, x: u32) -> vec3f {
  let w = f32(x & 255u) / 255.0;
  let reach = uE.wind2.z;
  let fadeK = 1.0 - smoothstep(reach * 0.6, reach, distance(p, F.eye.xyz));
  if (w <= 0.0 || fadeK <= 0.0) { return vec3f(0.0); }
  let ph = f32(x >> 8u) / 255.0 * 6.283;
  let k = w * W.amp; let sway = W.sway * k;
  let flutter = sin(W.t * 7.0 + ph + W.seed) * k * uE.wind2.x * 0.25;
  return (vec3f(uE.wind.x, 0.0, uE.wind.y) * sway + n * flutter + vec3f(0.0, -0.15 * sway, 0.0)) * (uE.wind.z * fadeK);
}` : '';

  let cs = src + /* wgsl */`
@group(1) @binding(5) var<storage, read> wtIdx: array<u32>;
@group(1) @binding(6) var<storage, read_write> wtArg: array<atomic<u32>>;
@group(1) @binding(7) var<storage, read_write> wtOut: array<vec4u>;
var<workgroup> wtN: atomic<u32>;
var<workgroup> wtBase: u32;
var<workgroup> wtR: vec2u;
${posFn}${windCode}${sway ? SWAY : ''}
struct WtX { a: vec4f, b: vec4f, c: vec4f };
fn wtX(e: SlE) -> WtX {
  if (e.a.y == SL_NONE) { return WtX(vec4f(1.0, 0.0, 0.0, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(0.0, 0.0, 1.0, 0.0)); }
  let o = SL_INST + e.a.y * 4u;
  return WtX(bitcast<vec4f>(slTab[o]), bitcast<vec4f>(slTab[o + 1u]), bitcast<vec4f>(slTab[o + 2u]));
}
fn wtAt(X: WtX, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(X.a, q), dot(X.b, q), dot(X.c, q)); }
fn wtNrm(X: WtX, w: u32) -> vec3f {
  let n = slOct(w);
  let ca = cross(X.b.xyz, X.c.xyz); let cb = cross(X.c.xyz, X.a.xyz); let cc = cross(X.a.xyz, X.b.xyz);
  return normalize(vec3f(dot(ca, n), dot(cb, n), dot(cc, n)) * select(1.0, -1.0, dot(X.a.xyz, ca) < 0.0));
}
${wind ? `fn wtMove(e: SlE, X: WtX, amp: f32, p: vec3f, n: vec3f, x: u32, time: f32) -> vec3f {
  if ((x & 255u) == 0u) { return vec3f(0.0); }
  return wtBlow(wtWindAt(select(vec3f(X.a.w, X.b.w, X.c.w), p, e.a.y == SL_NONE), amp, time), p, n, x);
}` : ''}
// A negative share marks colour that takes no tag.
fn wtPack(c: vec4f) -> vec2u { let q = clamp(c, vec4f(0.0), vec4f(6e4)); return vec2u(pack2x16float(q.rg), pack2x16float(vec2f(q.b, select(-1.0, q.a, shU.amb.w > 0.5)))); }
fn wtPx(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * F.size.xy; }
// Front faces turn counter-clockwise; the determinant holds behind the eye too.
fn wtTurn(a: vec4f, b: vec4f, c: vec4f) -> f32 { return dot(a.xyw, cross(b.xyw, c.xyw)); }
// First index and triangle count of the blades, which close the group's range.
fn wtRange() -> vec2u {
  let n = atomicLoad(&wtArg[${ARG.group}u]); let lo = atomicLoad(&wtArg[${ARG.group + 2}u]);
  let first = clamp(atomicLoad(&wtArg[${ARG.bin + 1}u]), lo, lo + n);
  return vec2u(first, (lo + n - first) / 3u);
}

struct WtT { id: vec3u, a: vec3f, b: vec3f, c: vec3f, col: vec3u, keep: bool${sway ? ', foot: u32' : ''} };
fn wtTest(at: u32) -> WtT {
  var T: WtT;
  var i0 = wtIdx[at]; var i1 = wtIdx[at + 1u]; var i2 = wtIdx[at + 2u];
  if (i0 == i1 || i0 == i2) { return T; }
  let e = slEnt[i0 >> 10u];
  let X = wtX(e);
  ${wind ? `let amp = wtAmp(e);
  {
    // Blades turned well away stay so in any wind.
    let p0 = wtAt(X, ${pos('i0')}); let p1 = wtAt(X, ${pos('i1')}); let p2 = wtAt(X, ${pos('i2')});
    let f = cross(p1 - p0, p2 - p0); let to = V.eye.xyz - p0;
    let most = amp * abs(uE.wind.z) * (1.4 + 0.25 * abs(uE.wind2.x));
    let side = dot(f, to); let span = length(p1 - p0) + length(p2 - p0) + most;
    if (side < -most * span * length(to)) { return T; }
  }` : ''}
  var v0 = ${get('i0')}; var v1 = ${get('i1')}; var v2 = ${get('i2')};
  // The brightest corner, the tip, goes last.
  let h0 = v0.b.z >> 24u; let h1 = v1.b.z >> 24u; let h2 = v2.b.z >> 24u;
  if (h0 > h2 && h0 >= h1) { let x = v0; v0 = v1; v1 = v2; v2 = x; let y = i0; i0 = i1; i1 = i2; i2 = y; }
  else if (h1 > h2 && h1 > h0) { let x = v1; v1 = v0; v0 = v2; v2 = x; let y = i1; i1 = i0; i0 = i2; i2 = y; }
  var a = wtAt(X, bitcast<vec3f>(v0.a.xyz)); var b = wtAt(X, bitcast<vec3f>(v1.a.xyz)); var c = wtAt(X, bitcast<vec3f>(v2.a.xyz));
  ${wind ? `let x0 = v0.b.w >> 16u; let x1 = v1.b.w >> 16u; let x2 = v2.b.w >> 16u;
  if (((x0 | x1 | x2) & 255u) != 0u) {
    let n = wtNrm(X, v2.a.w);
    if (e.a.y != SL_NONE) {
      let W = wtWindAt(vec3f(X.a.w, X.b.w, X.c.w), amp, uE.misc.x);
      a += wtBlow(W, a, n, x0); b += wtBlow(W, b, n, x1); c += wtBlow(W, c, n, x2);
    } else {
      a += wtMove(e, X, amp, a, n, x0, uE.misc.x); b += wtMove(e, X, amp, b, n, x1, uE.misc.x); c += wtMove(e, X, amp, c, n, x2, uE.misc.x);
    }
  }` : ''}
  let ca = ${clip('a')}; let cb = ${clip('b')}; let cc = ${clip('c')};
  if (wtTurn(ca, cb, cc) <= 0.0) { return T; }
  if (min(ca.w, min(cb.w, cc.w)) > 0.01) {
    let pa = wtPx(ca); let pb = wtPx(cb); let pc = wtPx(cc);
    let lo = max(ceil(min(pa, min(pb, pc)) - 0.52), vec2f(0.0));
    let hi = min(floor(max(pa, max(pb, pc)) - 0.48), F.size.xy - 1.0);
    if (any(lo > hi)) { return T; }
  }
  T.id = vec3u(i0, i1, i2); T.a = a; T.b = b; T.c = c; T.col = vec3u(v0.b.z, v1.b.z, v2.b.z); T.keep = true;${sway ? ' T.foot = x0 | (x1 << 16u);' : ''}
  return T;
}

@compute @workgroup_size(64) fn wtCull(@builtin(local_invocation_index) li: u32, @builtin(num_workgroups) nw: vec3u, @builtin(workgroup_id) wid: vec3u) {
  if (li == 0u) { wtR = wtRange(); }
  let range = workgroupUniformLoad(&wtR);
  for (var t0 = wid.x * 64u; t0 < range.y; t0 += nw.x * 64u) {
    let t = t0 + li;
    var T: WtT; var slot = 0u;
    if (t < range.y) { T = wtTest(range.x + t * 3u); }
    if (T.keep) { slot = atomicAdd(&wtN, 1u); }
    workgroupBarrier();
    if (li == 0u) { let n = atomicExchange(&wtN, 0u); wtBase = 0u; if (n > 0u) { wtBase = atomicAdd(&wtArg[${ARG.count}u], n); } }
    workgroupBarrier();
    let at = wtBase + slot;
    if (T.keep && at < ${o.cap}u) {
      let r = at * ${stride}u;
      wtOut[r] = vec4u(bitcast<vec3u>(T.a), T.col.x); wtOut[r + 1u] = vec4u(bitcast<vec3u>(T.b), T.col.y); wtOut[r + 2u] = vec4u(bitcast<vec3u>(T.c), T.col.z);
      wtOut[r + 3u] = vec4u(T.id, ${sway ? 'T.foot' : '0u'});
    }
    workgroupBarrier();
  }
}

fn wtOne(t: u32) {
  let r = t * ${stride}u;
  let r0 = wtOut[r]; let r1 = wtOut[r + 1u]; let r2 = wtOut[r + 2u]; let id = wtOut[r + 3u];
  let a = bitcast<vec3f>(r0.xyz); let b = bitcast<vec3f>(r1.xyz); let c = bitcast<vec3f>(r2.xyz);
  let e = slEnt[id.z >> 10u];
  let X = wtX(e);
  let v = ${get('id.z')};
  let mb = SL_MAT + (e.a.z + (v.b.w & 0xffffu)) * 4u;
  var mc = bitcast<vec3f>(slTab[mb].xyz);
  if (e.a.y != SL_NONE) { mc *= slLin(unpack4x8unorm(slTab[SL_INST + e.a.y * 4u + 3u].y).rgb); }
  let mk = bitcast<vec2f>(slTab[mb + 1u].xy); let md = slTab[mb + 3u];
  let k0 = unpack4x8unorm(r0.w); let k1 = unpack4x8unorm(r1.w); let k2 = unpack4x8unorm(r2.w);
  let c0 = vec4f(mc * (slLin(k0.rgb) + slLin(k1.rgb)) * 0.5, (k0.a + k1.a) * 0.5); let c1 = vec4f(mc * slLin(k2.rgb), k2.a);
  let ca = ${clip('a')}; let cb = ${clip('b')}; let cc = ${clip('c')};
  wtOut[r] = bitcast<vec4u>(ca); wtOut[r + 1u] = bitcast<vec4u>(cb); wtOut[r + 2u] = bitcast<vec4u>(cc);
  // Most of a blade's pixels lie above its middle; the foot is often buried.
  let mid = (a + b) * 0.5;
  var s: Surf;
  s.pos = mix(mid, c, 0.55);
  s.n = wtNrm(X, v.a.w);
  s.alpha = 1.0; s.rough = mk.x; s.metal = mk.y; s.family = 3u; s.param = md.w; s.extra = v.b.w >> 16u;
  s.uv = bitcast<vec2f>(v.b.xy) * bitcast<vec2f>(md.xy);
  let f = cross(b - a, c - a); let l = length(f);
  shGeo = s.n; shHasGeo = true;
  if (l > 1e-14) { let q = f / l; shGeo = select(q, -q, dot(q, s.n) < 0.0); }
  shPx = length(s.pos - shU.eye.xyz) * shU.eye.w;
  let q = mix((ca + cb) * 0.5, cc, 0.55);
  let px = floor(clamp(wtPx(vec4f(q.xyz, max(q.w, 1e-3))), vec2f(0.0), F.size.xy - 1.0)) + 0.5;
  s.albedo = c0.rgb; s.ao = c0.a;
  ${L.seated ? `// The foot lies 2 cm under the lawn; read the sun where the view ray meets the lawn.
  let rise = max(s.pos.y - mid.y - 0.02, 0.0); let toEye = normalize(shU.eye.xyz - s.pos);
  wtSeat = s.pos - toEye * (min(rise / max(toEye.y, ${L.seat.low}), ${L.seat.most}) * ${L.seat.follow}) + vec3f(0.0, ${L.seat.lift}, 0.0);` : ''}
  let lit = wtLit(s, px, c0, c1);
  wtOut[r + 3u] = vec4u(wtPack(lit[0]), wtPack(lit[1]));
  var mv = vec2f(8.0);
  ${motion ? `if (uE.mv.y > 0.5 && (s.extra & 255u) != 0u) {
    let p = wtAt(X, bitcast<vec3f>(v.a.xyz)); let amp = wtAmp(e);
    let d1 = wtMove(e, X, amp, p, s.n, s.extra, uE.misc.x);
    let d0 = wtMove(e, X, amp, p, s.n, s.extra, uE.misc.x + (uE.mv.x - uE.misc.x));
    ${sway ? '// The sway of the point lit, from the weights of foot and tip.' : '// Halfway up the blade, between the still foot and the tip.'}
    if (any(d1 != d0)) { mv = uMotionOf((uE.now * vec4f(s.pos, 1.0)).xyw, select(vec3f(0.0), (uE.was * vec4f(s.pos + (d0 - d1) * ${sway ? 'ubShare(id.w, s.extra, 0.55)' : '0.55'}, 1.0)).xyw, uE.mv.z > 0.5)); }
  }` : ''}
  ${L.wide ? `_ = light(s, px); let g0 = ${g(0)}; let g1 = ${g(1)}; ${slots.includes(2) ? `wtOut[r + 5u] = vec4u(${g(2)}, 0u, 0u, 0u);` : ''}
  s.albedo = c1.rgb; s.ao = c1.a; _ = light(s, px);
  wtOut[r + 4u] = vec4u(g0, g1, ${g(1)}, pack2x16float(mv));` : ''}
}

@compute @workgroup_size(64) fn wtLight(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let count = atomicLoad(&wtArg[${ARG.count}u]);
  // Too many blades for the buffer: the group's own draw keeps them all.
  let fits = count <= ${o.cap}u;
  if (gid.x == 0u) {
    let lo = atomicLoad(&wtArg[${ARG.group + 2}u]);
    atomicStore(&wtArg[0u], select(atomicLoad(&wtArg[${ARG.group}u]), wtRange().x - lo, fits));
    atomicStore(&wtArg[1u], 1u); atomicStore(&wtArg[2u], lo);
    atomicStore(&wtArg[${ARG.draw}u], select(0u, count * 3u, fits)); atomicStore(&wtArg[${ARG.draw + 1}u], 1u);
  }
  if (!fits) { return; }
  for (var t = gid.x; t < count; t += nw.x * 64u) { wtOne(t); }
}`;
  const roots = ['wtCull', 'wtLight'];
  cs = trim(cs, roots);
  const C = read(cs);
  for (const f of C.fns.values()) need(!/\b(dpd[xy]\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare|discard)\b/.test(f.text), `${f.name} needs derivatives`);
  for (const x of bindings(cs, roots)) {
    need(x.g !== 1 || x.b < 3 || (x.b >= 5 && x.b <= 7), `reads ${x.name}`);
    need(x.g !== 3 || x.b === 0, `reads ${x.name}`);
    need(!/read_write/.test(x.decl) || x.g === 1, `writes ${x.name}`);
  }

  // ---- draw
  const vary = ['@builtin(position) clip: vec4f', '@location(0) lit: vec4f'];
  if (slots.includes(1)) vary.push('@location(1) g1: vec4f');
  if (slots.length) vary.push('@location(2) @interpolate(flat) g: vec3u');
  let ds = L.src + /* wgsl */`
@group(1) @binding(7) var<storage, read> wtIn: array<vec4u>;
struct WtO { ${vary.join(', ')} };
@vertex fn wtVs(@builtin(vertex_index) vi: u32) -> WtO {
  let r = (vi / 3u) * ${stride}u; let k = vi % 3u; let tip = k == 2u;
  var o: WtO;
  o.clip = bitcast<vec4f>(wtIn[r + k]);
  let l = wtIn[r + 3u]; let w = select(l.xy, l.zw, tip);
  o.lit = vec4f(unpack2x16float(w.x), unpack2x16float(w.y));
  ${slots.length ? `let g = wtIn[r + 4u]; o.g = vec3u(g.x, g.w, ${slots.includes(2) ? 'wtIn[r + 5u].x' : '0u'});` : ''}
  ${slots.includes(1) ? 'o.g1 = unpack4x8unorm(select(g.y, g.z, tip));' : ''}
  return o;
}
@fragment fn wtFs(o: WtO) -> ${L.wide ? 'UOut' : '@location(0) vec4f'} {
  ${slots.includes(0) ? 'uG0 = unpack4x8unorm(o.g.x);' : ''}
  ${slots.includes(1) ? 'uG1 = o.g1;' : ''}
  ${slots.includes(2) ? 'uG2 = unpack4x8unorm(o.g.z);' : ''}
  ${motion ? 'uMotion = unpack2x16float(o.g.y);' : ''}
  var c = o.lit.rgb;
  if (o.lit.a >= 0.0) { c = shTag(c, o.clip.xy, shMatte(SH_TURF, o.lit.a)); }
  let r = vec4f(c, 1.0);
  return ${L.wide ? 'uOut(r)' : 'r'};
}`;
  ds = trim(ds, ['wtVs', 'wtFs']);
  for (const x of bindings(ds, ['wtVs', 'wtFs'])) need(x.name === 'wtIn', `output reads ${x.name}`);
  return { compute: cs, draw: ds, stride };
}
