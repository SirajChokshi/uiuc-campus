// Ultra additions to the scenery shader: dithered fades, wind, vertex hooks and material access for surface hooks.
import { swap } from './engine-cull.js';

const COMMON = /* wgsl */`
// What a surface hook can learn about the fragment being shaded.
struct UMat { ok: bool, color: vec4f, tint: vec4f, rough: f32, metal: f32, cutoff: f32, emis: vec3f, scale: vec2f, uv: vec2f, dx: vec2f, dy: vec2f,
  n: vec3f, t: vec3f, b: vec3f, px: vec3f, py: vec3f, front: bool, flags: u32, screen: vec2f };
const U_COLOR = 0u; const U_NORMAL = 1u; const U_ORM = 2u; const U_EMIS = 3u;
`;
// Stand-ins for shaders that are not the scenery's, such as actors.
const STUBS = /* wgsl */`//U-BEGIN
fn uMat() -> UMat { var m: UMat; m.color = vec4f(1.0); m.tint = vec4f(1.0); m.scale = vec2f(1.0); m.n = vec3f(0.0, 1.0, 0.0); m.t = vec3f(1.0, 0.0, 0.0); m.b = vec3f(0.0, 0.0, 1.0); m.front = true; return m; }
fn uHas(k: u32) -> bool { return false; }
fn uSize(k: u32) -> f32 { return 1.0; }
fn uRaw(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(1.0); }
//U-END
`;
const HELPERS = /* wgsl */`
fn uLin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
/** Texel of slot k at texture uv; colour slots come back linear. */
fn uTex(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  let t = uRaw(k, uv, dx, dy);
  if (k == U_COLOR || k == U_EMIS) { return vec4f(uLin(t.rgb), t.a); }
  return t;
}
/** Texel at an explicit mip level. */
fn uLod(k: u32, uv: vec2f, lod: f32) -> vec4f { let g = exp2(lod) / uSize(k); return uTex(k, uv, vec2f(g, 0.0), vec2f(0.0, g)); }
/** Tangent-space normal of slot k. */
fn uBump(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  if (!uHas(k)) { return vec3f(0.0, 0.0, 1.0); }
  let xy = uRaw(k, uv, dx, dy).xy * 2.0 - 1.0;
  return vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
}
/** Tangent-space normal to world. */
fn uToWorld(m: UMat, tn: vec3f) -> vec3f { return normalize(m.t * tn.x + m.b * tn.y + m.n * tn.z); }
/** World direction to tangent space, with y along +v of the texture. */
fn uToTex(m: UMat, v: vec3f) -> vec3f { return vec3f(dot(v, m.t), -dot(v, m.b), dot(v, m.n)); }
`;
export const MATERIAL_WGSL = COMMON + STUBS + HELPERS;

const REAL = /* wgsl */`
var<private> uM: UMat;
var<private> uRefs: vec4u;
fn uMat() -> UMat { return uM; }
fn uRef(k: u32) -> vec4u { return slRow(uRefs[min(k, 3u)]); }
fn uHas(k: u32) -> bool { return uRef(k).x != SL_NONE; }
fn uSize(k: u32) -> f32 { return max(f32(uRef(k).z), 1.0); }
fn uRaw(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  let t = uRef(k);
  if (t.x == SL_NONE) { return vec4f(1.0); }
  return slTex(t, (uM.flags & 8u) != 0u, uv, dx, dy);
}
fn uBegin(o: SlO, m: SlM, front: bool, dx: vec2f, dy: vec2f, px: vec3f, py: vec3f) {
  let fl = m.kind >> 8u;
  var n = normalize(o.n);
  if (!front && (m.kind & 255u) != 3u) { n = -n; }
  let p2 = cross(py, n); let p1 = cross(n, px);
  var T = p2 * dx.x + p1 * dy.x; var B = p2 * dx.y + p1 * dy.y;
  let k = max(dot(T, T), dot(B, B));
  if (k > 1e-30) { let inv = inverseSqrt(k) * select(-1.0, 1.0, dot(cross(px, py), n) >= 0.0); T *= inv; B *= -inv; }
  else { T = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9), n)); B = cross(n, T); }
  let em = unpack4x8unorm(m.emis).rgb;
  uRefs = m.tex;
  uM = UMat(true, m.color, o.col, m.pbr.x, m.pbr.y, m.pbr.z, em * em * 16.0, m.uv, o.uv, dx, dy, n, T, B, px, py, front, fl, o.clip.xy);
}
`;

export const stripStubs = (w) => w.replace(/\/\/U-BEGIN[\s\S]*?\/\/U-END/, '');

const famTest = (list) => (list?.length ? list.map((f) => `fam == ${f}u`).join(' || ') : 'false');

function vertexWGSL(o, L) {
  let at = 1, decl = '', body = '', help = '';
  o.vertex.forEach((v, i) => {
    for (const [d] of v.bindings ?? []) decl += `@group(3) @binding(${at++}) ${d};\n`;
    help += (v.wgsl ?? '') + `\nfn uVert${i}(v: UVert) -> UVert {\n${v.body}\n}\n`;
    const cond = v.families?.length ? famTest(v.families) : v.all ? 'true' : '(fl & 128u) != 0u';
    body += `  if (${cond}) { r = uVert${i}(r); }\n`;
  });
  const W = o.wind;
  return /* wgsl */`
struct UEng { wind: vec4f, wind2: vec4f, misc: vec4f };
@group(3) @binding(0) var<uniform> uE: UEng;
${decl}
struct UVert { pos: vec3f, n: vec3f, local: vec3f, origin: vec3f, height: f32, uv: vec2f, col: vec4f, family: u32, param: u32, extra: u32, flags: u32, time: f32, shadow: bool, inst: bool };
${W ? /* wgsl */`
fn uWind(v: UVert, kind: u32) -> vec3f {
  let dist = distance(v.pos, F.eye.xyz);
  let reach = select(uE.wind2.z, uE.wind2.w, v.shadow);
  let fadeK = 1.0 - smoothstep(reach * 0.6, reach, dist);
  if (fadeK <= 0.0) { return vec3f(0.0); }
  let dir = vec3f(uE.wind.x, 0.0, uE.wind.y);
  let t = v.time * uE.wind.w;
  var w: f32; var ph: f32; var amp: f32;
  let root = select(v.pos, v.origin, v.inst);
  let seed = fract(sin(dot(floor(root.xz * 4.0), vec2f(12.9898, 78.233))) * 43758.5453) * 6.283;
  if ((v.flags & 64u) != 0u) {
    w = f32(v.extra & 255u) / 255.0; ph = f32(v.extra >> 8u) / 255.0 * 6.283;
    amp = select(0.25, max(v.height, 0.3) * 0.03, v.inst);
  } else {
    let h = select(1.0, clamp(v.local.y / max(v.height, 0.1), 0.0, 1.0), v.inst);
    w = h * h; ph = dot(v.pos, vec3f(1.7, 2.3, 1.3));
    amp = select(0.04, max(v.height, 0.3) * select(0.02, 0.12, kind >= 2u), v.inst);
  }
  let gust = 0.6 + 0.4 * sin(t * 0.7 - dot(root.xz, dir.xz) * 0.08) * sin(t * 0.23 + seed);
  let sway = (gust + 0.35 * sin(t * 1.9 + seed)) * w * amp;
  let flutter = sin(t * 7.0 + ph + seed) * w * amp * uE.wind2.x * 0.25;
  return (dir * sway + v.n * flutter + vec3f(0.0, -0.15 * sway, 0.0)) * (uE.wind.z * fadeK);
}` : ''}
${help}
fn uMove(e: SlE, v: SlV, m: u32, p: vec3f, n: vec3f, col: vec4f, shadow: bool) -> UVert {
  let mb = SL_MAT + m * 4u;
  let mk = slTab[mb + 1u]; let md = slTab[mb + 3u];
  let fam = mk.w & 255u; let fl = mk.w >> 8u;
  var r: UVert;
  r.pos = p; r.n = n; r.local = bitcast<vec3f>(v.a.xyz); r.origin = p; r.uv = bitcast<vec2f>(v.b.xy); r.col = col;
  r.family = fam; r.param = md.w; r.extra = v.b.w >> 16u; r.flags = fl; r.time = uE.misc.x; r.shadow = shadow;
  r.inst = e.a.y != SL_NONE;
  if (r.inst) {
    let o = SL_INST + e.a.y * 4u;
    r.origin = vec3f(bitcast<f32>(slTab[o].w), bitcast<f32>(slTab[o + 1u].w), bitcast<f32>(slTab[o + 2u].w));
    let s = bitcast<vec4f>(slTab[${L.model}u + slTab[o + 3u].x * 2u]);
    r.height = max(s.y + s.w * 0.6, 0.1);
  }
${W ? `  if ((fl & 64u) != 0u${W.all ? ' || fam == 3u' : ''}) {
    var kind = md.w & 255u; let rough = bitcast<f32>(mk.x);
    if (kind == 0u) { kind = select(select(2u, 1u, abs(rough - 0.62) < 0.005), 4u, abs(rough - 0.9) < 0.005); if (rough > 0.995) { kind = 3u; } }
    if (kind != 4u || (fl & 64u) != 0u) { r.pos += uWind(r, kind); }
  }` : ''}
${body}  return r;
}
`;
}

export function drawPatch(src, o, L) {
  let s = src;
  const S = (a, b) => { s = swap(s, a, b); };
  const moves = o.moves;
  if (!moves) S('fn slWorld(', `struct UEng { wind: vec4f, wind2: vec4f, misc: vec4f };\n@group(3) @binding(0) var<uniform> uE: UEng;\nfn slWorld(`);
  else S('@vertex fn slVs(', vertexWGSL(o, L) + '@vertex fn slVs(');
  S('@location(4) @interpolate(flat) id: vec3u,', '@location(4) @interpolate(flat) id: vec4u,');
  S('o.id = vec3u(m, v.b.w >> 16u, (e.b.z >> 5u) * SL_PER * 4u);', 'o.id = vec4u(m, v.b.w >> 16u, ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u, e.b.z >> 16u);');
  S('vec2u(m, (e.b.z >> 5u) * SL_PER * 4u)', 'vec2u(m, ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u)');
  if (moves) {
    S('  var o: SlO;\n  o.clip', '  let mv = uMove(e, v, m, p, n, col, false); p = mv.pos; n = mv.n; col = mv.col;\n  var o: SlO;\n  o.clip');
    S('o.uv = bitcast<vec2f>(v.b.xy) *', 'o.uv = mv.uv *');
    const i = s.indexOf('@vertex fn slVsDepth('), j = s.indexOf('@fragment fn slDepthCut');
    s = s.slice(0, i) + /* wgsl */`fn uShadowVert(e: SlE, v: SlV, m: u32) -> UVert {
  var n = slOct(v.a.w);
  if (e.a.y != SL_NONE) { let o = SL_INST + e.a.y * 4u; n = normalize(vec3f(dot(bitcast<vec3f>(slTab[o].xyz), n), dot(bitcast<vec3f>(slTab[o + 1u].xyz), n), dot(bitcast<vec3f>(slTab[o + 2u].xyz), n))); }
  let c = unpack4x8unorm(v.b.z);
  return uMove(e, v, m, slWorld(e, bitcast<vec3f>(v.a.xyz)), n, vec4f(slLin(c.rgb), c.a), true);
}
@vertex fn slVsDepth(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let e = slEnt[vi >> 10u];
  let v = slVerts[e.a.x + (vi & 1023u)];
  return V.viewProj * vec4f(uShadowVert(e, v, e.a.z + (v.b.w & 0xffffu)).pos, 1.0);
}
struct SlD { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) id: vec2u };
@vertex fn slVsDepthCut(@builtin(vertex_index) vi: u32) -> SlD {
  let e = slEnt[vi >> 10u];
  let v = slVerts[e.a.x + (vi & 1023u)];
  let m = e.a.z + (v.b.w & 0xffffu);
  let mv = uShadowVert(e, v, m);
  return SlD(V.viewProj * vec4f(mv.pos, 1.0), mv.uv * bitcast<vec2f>(slTab[SL_MAT + m * 4u + 3u].xy), vec2u(m, ((e.b.z & 0xffffu) >> 5u) * SL_PER * 4u));
}
` + s.slice(j);
  }
  if (o.material) {
    S('fn slSurf(', REAL + 'fn slSurf(');
    S('  var s: Surf;\n  var c = m.color;', '  uBegin(o, m, front, dx, dy, px, py);\n  var s: Surf;\n  var c = m.color;');
  }
  S('@fragment fn slOpaque(', /* wgsl */`fn uKeep(code: u32, px: vec2f) -> bool {
  if (code == 0u) { return true; }
  let q = floor(px) + 5.588238 * uE.misc.y;
  let z = fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
  let t = f32(code & 127u) / 128.0;
  return select((z < t), (z >= t), (code >= 128u));
}
@fragment fn slFade(o: SlO, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  let dx = dpdx(o.uv); let dy = dpdy(o.uv); let px = dpdx(o.pos); let py = dpdy(o.pos);
  if (!uKeep(o.id.w, o.clip.xy)) { discard; }
  return vec4f(light(slSurf(o, f, dx, dy, px, py), o.clip.xy), 1.0);
}
@fragment fn slOpaque(`);
  if (o.fade) {
    S('  let s = slSurf(o, f, dx, dy, px, py);\n  if (s.alpha <', '  if (!uKeep(o.id.w, o.clip.xy)) { discard; }\n  let s = slSurf(o, f, dx, dy, px, py);\n  if (s.alpha <');
    S('  let s = slSurf(o, f, dx, dy, px, py);\n  return vec4f(light(s, o.clip.xy), clamp(s.alpha, 0.0, 1.0));',
      '  let s = slSurf(o, f, dx, dy, px, py);\n  let k = select(1.0, select(f32(o.id.w & 127u), 128.0 - f32(o.id.w & 127u), o.id.w >= 128u) / 128.0, o.id.w != 0u);\n  return vec4f(light(s, o.clip.xy), clamp(s.alpha, 0.0, 1.0) * k);');
  }
  // Global mip bias.
  s = s.replaceAll('let dx = dpdx(o.uv); let dy = dpdy(o.uv); let px', 'let dx = dpdx(o.uv) * uE.misc.z; let dy = dpdy(o.uv) * uE.misc.z; let px');
  return s;
}
