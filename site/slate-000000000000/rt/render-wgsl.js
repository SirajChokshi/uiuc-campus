// Vertex pulling and material evaluation for static scenery.

export function drawWGSL(L, slots) {
  return L.signals ? L.signals(plainWGSL(L, slots)) : plainWGSL(L, slots);
}

function plainWGSL(L, slots) {
  let decl = '', pick = '';
  for (let i = 0; i < slots; i++) {
    decl += `@group(1) @binding(${8 + i}) var slT${i}: texture_2d_array<f32>;\n`;
    pick += `    case ${i}u: { return textureSampleGrad(slT${i}, s, uv, l, dx, dy); }\n`;
  }
  return /* wgsl */`
const SL_MAT = ${L.mat}u; const SL_INST = ${L.inst}u; const SL_PER = ${L.perClass}u; const SL_NONE = 0xffffffffu;
struct SlV { a: vec4u, b: vec4u };
struct SlE { a: vec4u, b: vec4u };
@group(1) @binding(0) var<storage, read> slVerts: array<SlV>;
@group(1) @binding(1) var<storage, read> slEnt: array<SlE>;
@group(1) @binding(2) var<storage, read> slTab: array<vec4u>;
@group(1) @binding(3) var slRep: sampler;
@group(1) @binding(4) var slClamp: sampler;
${decl}
struct SlM { color: vec4f, pbr: vec3f, kind: u32, tex: vec4u, uv: vec2f, emis: u32, param: u32 };
fn slMat(i: u32) -> SlM {
  let o = SL_MAT + i * 4u;
  let a = slTab[o]; let b = slTab[o + 1u]; let c = slTab[o + 2u]; let d = slTab[o + 3u];
  return SlM(bitcast<vec4f>(a), bitcast<vec3f>(b.xyz), b.w, c, bitcast<vec2f>(d.xy), d.z, d.w);
}
fn slLin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn slOct(w: u32) -> vec3f {
  let e = unpack2x16snorm(w);
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
fn slPick(k: u32, s: sampler, uv: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  switch k {
${pick}    default: { return vec4f(1.0); }
  }
}
var<private> slBank: u32;
fn slRow(r: u32) -> vec4u {
  if (r == SL_NONE) { return vec4u(SL_NONE, 0u, 0u, 0u); }
  let c = r >> 16u; let l = r & 0xffffu;
  if (c >= 4u || l >= SL_PER) { return vec4u(SL_NONE, 0u, 0u, 0u); }
  return slTab[slBank + c * SL_PER + l];
}
fn slTex(t: vec4u, cl: bool, uv: vec2f, dx0: vec2f, dy0: vec2f) -> vec4f {
  var dx = dx0; var dy = dy0;
  let hi = f32(t.y >> 8u);
  if (hi < 255.0) {
    // Only some levels hold texels: keep the footprint inside them.
    let lo = f32(t.y & 255u);
    let lx = length(dx) * f32(t.z); let ly = length(dy) * f32(t.z);
    let big = log2(max(max(lx, ly), 1e-6)); let small = log2(max(min(lx, ly), 1e-6));
    if (small < lo || big > hi) {
      let k = exp2(clamp(select(big, lo, small < lo), lo, hi)) / f32(t.z);
      dx = vec2f(k, 0.0); dy = vec2f(0.0, k);
    }
  }
  let l = i32(t.x >> 8u);
  if (cl) { return slPick(t.x & 255u, slClamp, uv, l, dx, dy); }
  return slPick(t.x & 255u, slRep, uv, l, dx, dy);
}

struct SlO {
  @builtin(position) @invariant clip: vec4f,
  @location(0) pos: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) col: vec4f,
  @location(4) @interpolate(flat) id: vec3u,
};

fn slWorld(e: SlE, p: vec3f) -> vec3f {
  if (e.a.y == SL_NONE) { return p; }
  let o = SL_INST + e.a.y * 4u; let q = vec4f(p, 1.0);
  return vec3f(dot(bitcast<vec4f>(slTab[o]), q), dot(bitcast<vec4f>(slTab[o + 1u]), q), dot(bitcast<vec4f>(slTab[o + 2u]), q));
}

@vertex fn slVs(@builtin(vertex_index) vi: u32) -> SlO {
  let e = slEnt[vi >> 10u];
  let v = slVerts[e.a.x + (vi & 1023u)];
  var p = bitcast<vec3f>(v.a.xyz);
  var n = slOct(v.a.w);
  let c = unpack4x8unorm(v.b.z);
  var col = vec4f(slLin(c.rgb), c.a);
  if (e.a.y != SL_NONE) {
    let o = SL_INST + e.a.y * 4u; let q = vec4f(p, 1.0);
    let a = bitcast<vec4f>(slTab[o]); let b = bitcast<vec4f>(slTab[o + 1u]); let d = bitcast<vec4f>(slTab[o + 2u]);
    p = vec3f(dot(a, q), dot(b, q), dot(d, q));
    let ca = cross(b.xyz, d.xyz); let cb = cross(d.xyz, a.xyz); let cc = cross(a.xyz, b.xyz);
    let sg = select(1.0, -1.0, dot(a.xyz, ca) < 0.0);
    n = normalize(vec3f(dot(ca, n), dot(cb, n), dot(cc, n)) * sg);
    col = vec4f(col.rgb * slLin(unpack4x8unorm(slTab[o + 3u].y).rgb), col.a);
  }
  let m = e.a.z + (v.b.w & 0xffffu);
  var o: SlO;
  o.clip = V.viewProj * vec4f(p, 1.0);
  o.pos = p; o.n = n; o.col = col;
  o.uv = bitcast<vec2f>(v.b.xy) * bitcast<vec2f>(slTab[SL_MAT + m * 4u + 3u].xy);
  o.id = vec3u(m, v.b.w >> 16u, (e.b.z >> 5u) * SL_PER * 4u);
  return o;
}

fn slSurf(o: SlO, front: bool, dx: vec2f, dy: vec2f, px: vec3f, py: vec3f) -> Surf {
  slBank = o.id.z;
  let m = slMat(o.id.x);
  let fl = m.kind >> 8u; let fam = m.kind & 255u; let cl = (fl & 8u) != 0u;
  var s: Surf;
  var c = m.color;
  let t0 = slRow(m.tex.x);
  if (t0.x != SL_NONE) { let t = slTex(t0, cl, o.uv, dx, dy); c *= vec4f(slLin(t.rgb), t.a); }
  s.albedo = c.rgb * o.col.rgb; s.alpha = c.a;
  s.rough = m.pbr.x; s.metal = m.pbr.y; s.ao = o.col.a;
  let t2 = slRow(m.tex.z);
  if (t2.x != SL_NONE) { let t = slTex(t2, cl, o.uv, dx, dy); s.ao *= t.r; s.rough *= t.g; s.metal *= t.b; }
  let em = unpack4x8unorm(m.emis).rgb;
  s.emis = em * em * 16.0;
  let t3 = slRow(m.tex.w);
  if (t3.x != SL_NONE) { s.emis *= slLin(slTex(t3, cl, o.uv, dx, dy).rgb); }
  var n = normalize(o.n);
  if (!front && fam != 3u) { n = -n; }
  let t1 = slRow(m.tex.y);
  if (t1.x != SL_NONE) {
    let xy = slTex(t1, cl, o.uv, dx, dy).xy * 2.0 - 1.0;
    let tn = vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
    let p2 = cross(py, n); let p1 = cross(n, px);
    let T = p2 * dx.x + p1 * dy.x; let B = p2 * dx.y + p1 * dy.y;
    let k = max(dot(T, T), dot(B, B));
    if (k > 1e-30) {
      let inv = inverseSqrt(k) * select(-1.0, 1.0, dot(cross(px, py), n) >= 0.0);
      n = normalize(T * (inv * tn.x) - B * (inv * tn.y) + n * tn.z);
    }
  }
  s.pos = o.pos; s.n = n; s.family = fam; s.param = m.param; s.extra = o.id.y; s.uv = select(o.uv, o.uv / m.uv, fam == 1u);
  s = surface(s);
  // Lighting reads zero albedo with some emission as unlit.
  if ((fl & 4u) != 0u) { s.emis = max(s.emis + s.albedo, vec3f(1e-4)); s.albedo = vec3f(0.0); }
  return s;
}

@fragment fn slOpaque(o: SlO, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  let dx = dpdx(o.uv); let dy = dpdy(o.uv); let px = dpdx(o.pos); let py = dpdy(o.pos);
  return vec4f(light(slSurf(o, f, dx, dy, px, py), o.clip.xy), 1.0);
}
fn slAlpha(id: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> bool {
  let b = SL_MAT + id * 4u;
  let pbr = slTab[b + 1u];
  var a = bitcast<f32>(slTab[b].w);
  let t0 = slRow(slTab[b + 2u].x);
  if (t0.x != SL_NONE) { a *= slTex(t0, ((pbr.w >> 8u) & 8u) != 0u, uv, dx, dy).a; }
  return a >= bitcast<f32>(pbr.z);
}
@fragment fn slCut(o: SlO, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  let dx = dpdx(o.uv); let dy = dpdy(o.uv); let px = dpdx(o.pos); let py = dpdy(o.pos);
  let s = slSurf(o, f, dx, dy, px, py);
  if (s.alpha < bitcast<f32>(slTab[SL_MAT + o.id.x * 4u + 1u].z)) { discard; }
  return vec4f(light(s, o.clip.xy), 1.0);
}
@fragment fn slBlend(o: SlO, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  let dx = dpdx(o.uv); let dy = dpdy(o.uv); let px = dpdx(o.pos); let py = dpdy(o.pos);
  // Bakers double the faces of blended surfaces that show both sides.
  if (!f && (slTab[SL_MAT + o.id.x * 4u + 1u].w & 256u) == 0u) { discard; }
  let s = slSurf(o, f, dx, dy, px, py);
  return vec4f(light(s, o.clip.xy), clamp(s.alpha, 0.0, 1.0));
}

@vertex fn slVsDepth(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let e = slEnt[vi >> 10u];
  return V.viewProj * vec4f(slWorld(e, bitcast<vec3f>(slVerts[e.a.x + (vi & 1023u)].a.xyz)), 1.0);
}
struct SlD { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) id: vec2u };
@vertex fn slVsDepthCut(@builtin(vertex_index) vi: u32) -> SlD {
  let e = slEnt[vi >> 10u];
  let v = slVerts[e.a.x + (vi & 1023u)];
  let m = e.a.z + (v.b.w & 0xffffu);
  return SlD(V.viewProj * vec4f(slWorld(e, bitcast<vec3f>(v.a.xyz)), 1.0), bitcast<vec2f>(v.b.xy) * bitcast<vec2f>(slTab[SL_MAT + m * 4u + 3u].xy), vec2u(m, (e.b.z >> 5u) * SL_PER * 4u));
}
@fragment fn slDepthCut(o: SlD) {
  let dx = dpdx(o.uv); let dy = dpdy(o.uv);
  slBank = o.id.y;
  if (!slAlpha(o.id.x, o.uv, dx, dy)) { discard; }
}
`;
}
