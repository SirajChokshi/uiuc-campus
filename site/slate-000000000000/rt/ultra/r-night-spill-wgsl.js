// Shader of r-night-spill. Each source is one box around the space its light reaches. The vertex stage
// works out the source's light for this hour with the windows part's own choice of lit rooms; the fragment stage
// spreads it over the surfaces inside the box.
import { fl, coreWGSL } from './r-night-windows-wgsl.js';
import { ROWS, CURVES, SPREAD, BEAM } from './r-night-spill-format.js';

/** Irradiance over pi where a fully lit source is brightest, in the game's units. */
export const LOOK = {
  gain: 1.0,
  shop: 0.25,     // shopfronts
  door: 0.15,     // entrances and lobbies
  deck: 0.9,      // balconies, after buildings/fixes/night-spill-shade.ts
  sconce: 0.8,    // gallery lamps, after buildings/lead-facades/gallery-glow.ts
  lawn: 0.1,      // share of street-level spill left on grass; the game lays it on walks
  porch: 1.0,     // gain on light given back inside entrance recesses
  reach: 120,     // metres from the eye
};

export const HEAD = 4;

export const spillWGSL = (W) => /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
// [0..1] occupancy, dusk, landmark occupancy, evening, gain on porches; [2] gain, reach, scale, share kept on lawns;
// [3] gains of shop, door, deck, sconce. Then ${ROWS} rows a source.
@group(0) @binding(1) var<storage, read> rsT: array<vec4f>;
@group(0) @binding(2) var rsDep: texture_depth_2d;
@group(0) @binding(3) var rsG0: texture_2d<f32>;
@group(0) @binding(4) var rsG1: texture_2d<f32>;

fn shHash(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
${coreWGSL(W, (i) => `rsT[${i - 1}]`, true)}

const RS_CURVES = array<vec2f, ${CURVES.length}>(${CURVES.map(([a, b]) => `vec2f(${fl(a)}, ${fl(b)})`).join(', ')});

/** Light of a source against a fully lit one of its kind. */
fn rsLight(S: vec4f, M: vec4f, code: u32) -> vec3f {
  let kind = (code >> 2u) & 3u; let bits = code >> 4u;
  let d = bitcast<u32>(S.w); let dusk = rsT[1].x; let open = M.w;
  let own = unpack4x8unorm(d).rgb * 2.0; let tinted = (bits & 4u) != 0u;
  if (kind == 0u) {
    var w: RnwWin; w.k = min(d, 3u); w.lit = M.y / 200.0;
    let L = rnwLamp(&w, S.yz, S.x);
    return L.rgb * (L.w / ${fl(W.room * 0.8)});
  }
  if (kind == 1u) {
    let h1 = shHash(vec2f(S.x, 3.7));
    var tint = mix(vec3f(1.0, 0.85, 0.7), vec3f(1.0, 0.66, 0.38), 0.5 + 0.3 * h1.y);
    // Live's spill takes the colour of the shop's lamps, cool in some shops.
    if (tinted) { tint = mix(tint / shLum(tint), own, 0.6) * shLum(tint); }
    return tint * (mix(${fl(W.closed)}, 1.0, open) * (0.75 + 0.25 * fract(h1.x * 7.1)) * smoothstep(0.05 + h1.x * 0.15, 0.45 + h1.x * 0.15, dusk) * S.y / max(shLum(tint), 0.1));
  }
  if (kind == 2u) {
    let h1 = shHash(vec2f(S.x, 3.7)); let th = S.y; let fixed = (bits & 3u) != 0u;
    let v = fract(th * 27.5 + 0.37);
    var wake = smoothstep(v * 0.45 + 0.2, v * 0.45 + 0.32, dusk);
    if (fixed) { wake = smoothstep(0.15, 0.8, dusk); }
    if ((bits & 2u) != 0u) { wake = smoothstep(0.0, 0.3, dusk); }
    var bulb = mix(mix(vec3f(1.0, 0.52, 0.22), vec3f(1.0, 0.7, 0.42), saturate(v * 1.3)), vec3f(1.0, 0.93, 0.84), step(0.9, v));
    if (tinted) { bulb = own * shLum(bulb); }
    let on = select(rnwUnder(th, select(rsT[1].y, 1.0, fixed)), 1.0, th <= 0.0) * wake * mix(0.2, 1.0, open);
    return bulb * (on * min(S.z, 1.6) * select(mix(0.7, 1.25, h1.y), 1.0, fixed) / max(shLum(bulb), 0.1));
  }
  var curves = RS_CURVES; let c = curves[min(u32(M.y), ${CURVES.length - 1}u)];
  return own * (S.y * smoothstep(c.x, c.y, dusk) * mix(0.4, 1.0, open));
}

/** How far a G-buffer pixel is lawn, judged as the lamps judge it. */
fn rsLawn(fam: u32, n: vec3f, gb: vec4f) -> f32 {
  if (fam == 3u) { return select(0.0, 1.0, gb.a <= 0.1); }
  if (fam != 2u || n.y <= 0.6) { return 0.0; }
  let a = gb.rgb * gb.rgb; let ik = 1.0 / max(a.g, 0.01);
  return smoothstep(-0.15, 0.1, (a.g - a.r) * ik) * smoothstep(0.1, 0.35, (a.g - a.b) * ik);
}

struct RsV {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) a: vec4f,   // foot of the opening, half width
  @location(1) @interpolate(flat) b: vec4f,   // outward, sill, head
  @location(2) @interpolate(flat) c: vec4f,   // reach, left, right, top
  @location(3) @interpolate(flat) l: vec4f,   // light, shape + 4 for shopfronts
  @location(4) @interpolate(flat) e: vec2f,   // place of a porch lamp
};

// Corners: bit 0 along, bit 1 out, bit 2 up. Faces wind counterclockwise seen from inside.
const RS_BOX = array<u32, 36>(${[[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).map((k) => k + 'u').join(', ')});

@vertex fn rsVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RsV {
  var o: RsV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let id = ${HEAD}u + ii * ${ROWS}u;
  let A = rsT[id]; let G = rsT[2];
  let away = length(A.xyz - shU.eye.xyz);
  if (away >= G.y) { return o; }
  let M = rsT[id + 4u];
  if (M.z <= 0.0) { return o; }
  let code = u32(M.x) & 255u; let shape = code & 3u;
  let B = rsT[id + 1u]; let C = rsT[id + 2u];
  let n = vec3f(B.x, 0.0, B.y); let t = vec3f(B.y, 0.0, -B.x);
  let drop = f32(u32(M.x) >> 8u) * 0.05;
  let lo = -max(drop, 0.15); let back = select(-0.1, -0.35, shape != 0u);
  let gains = rsT[3];
  var g = select(select(gains.y, gains.x, (code & 128u) != 0u), select(gains.z, gains.w, shape == 2u), shape != 0u);
  let S = rsT[id + 3u];
  if (shape == 3u) { g = rsT[1].w; o.e = S.xz; }
  let air = exp(-(away * away / (away + 60.0)) * max(rEnvFogDensity(), 0.0003));
  let L = rsLight(S, M, code) * (g * M.z * G.x * air * (1.0 - smoothstep(G.y * 0.7, G.y, away)));
  if (max(max(L.r, L.g), L.b) < 0.004) { return o; }
  // Back faces of the box, so that it still covers its pixels with the eye inside.
  var cube = RS_BOX; let k = cube[vi];
  let p = A.xyz + t * select(-C.y - 0.3, C.z + 0.3, (k & 1u) != 0u) + n * select(back, C.x + 0.3, (k & 2u) != 0u) + vec3f(0.0, select(lo, C.w + 0.15, (k & 4u) != 0u), 0.0);
  let v = (shU.view * vec4f(p, 1.0)).xyz;
  o.pos = vec4f(v.xy * shU.proj.xy, -v.z * 0.5, -v.z);
  o.a = A; o.b = B; o.c = C; o.l = vec4f(L, f32(shape + select(0u, 4u, (code & 128u) != 0u) + 8u * (u32(M.x) >> 8u)));
  return o;
}

/** Light of the beam at w out from the glass and y over the floor, before facing. 1 at its brightest on the floor. */
fn rsBeam(w: f32, y: f32) -> f32 {
  let v = vec2f(w - ${fl(BEAM.out)}, y - ${fl(BEAM.up)}); let d2 = max(dot(v, v), 0.05);
  let b = smoothstep(0.0, ${fl(BEAM.soft)}, dot(v, vec2f(${fl(Math.cos(BEAM.dip))}, ${fl(-Math.sin(BEAM.dip))})) * inverseSqrt(d2) - ${fl(BEAM.cone)});
  let q = saturate(d2 / ${fl(BEAM.range ** 2)}); let f = 1.0 - q * q;
  return b * f * f * 18.0 / sqrt(d2 * d2 + ${fl(BEAM.ease ** 2)});
}

@fragment fn rsFs(i: RsV) -> @location(0) vec4f {
  let px = min(vec2i(i.pos.xy) * i32(rsT[2].z), vec2i(shU.size.xy) - 1);
  let z = textureLoad(rsDep, px, 0);
  if (z >= 0.99999) { discard; }
  let p = rnWorld((vec2f(px) + 0.5) * shU.size.zw, rnDepth(z));
  let r = p - i.a.xyz; let n = i.b.xy; let t = vec2f(n.y, -n.x);
  let u = dot(r.xz, t); let w = dot(r.xz, n); let y = r.y;
  let code = u32(i.l.w); let shape = code & 3u; let shop = (code & 4u) != 0u; let drop = max(f32(code >> 3u) * 0.05, 0.15); let hw = i.a.w; let reach = i.c.x;
  let side = select(i.c.y, i.c.z, u > 0.0);
  if (w < -0.35 || w > reach + 0.3 || abs(u) > side + 0.3 || y > i.c.w + 0.15 || y < -drop) { discard; }
  let ga = textureLoad(rsG0, px, 0);
  if (ga.w <= 0.0) { discard; }
  let N = uUnoct(ga.xy); let fam = u32(round(ga.w * 255.0)) - 1u;
  let gb = textureLoad(rsG1, px, 0);
  let leaf = (fam == 3u && gb.a > 0.1) || (fam >= 128u && fam < 144u);
  if (!leaf && gb.a > 0.5 && (fam == 4u || (fam >= 32u && fam <= 35u) || fam == 97u || fam == 98u)) { discard; }
  let bound = 1.0 - smoothstep(side - select(select(0.0, 0.6, shape == 2u), 2.0, shape == 3u), side + 0.3, abs(u));
  let sill = i.b.z; let head = i.b.w;
  var k = 0.0;
  if (shape == 0u) {
    if (w <= 0.0) { discard; }
    // Neighbouring stretches of one front add up to an even wash; a lone door keeps a pool of its own.
    let s = ${fl(SPREAD.side)} + ${fl(SPREAD.fan)} * w; let e = max(hw, 0.8);
    let across = smoothstep(-e - s, -e + s, u) - smoothstep(e - s, e + s, u);
    let du = clamp(u, -hw * 0.7, hw * 0.7) - u;
    let to = t * du + n * (${fl(BEAM.out)} - w); let L = normalize(vec3f(to.x, ${fl(BEAM.up)} - y, to.y));
    let facing = saturate(dot(N, L));
    var lit = rsBeam(w, y) * facing;
    // Faces turned the way the light goes, the wall and its glass among them, stay dark.
    lit *= 1.0 - smoothstep(0.5, 0.9, dot(N.xz, n)) * (1.0 - smoothstep(0.6, 1.5, w));
    if (leaf) { lit = rsBeam(w, y) * 0.4; }
    else if (!shop) {
      // The cheeks of a recessed entrance catch some of it.
      let cheek = saturate(1.0 - abs(dot(N.xz, n)) * 2.0) * saturate(1.0 - w / 3.0) * (1.0 - smoothstep(head * 0.8, head + 0.5, y));
      lit = max(lit, 0.5 * cheek);
    }
    k = across * lit * (1.0 - smoothstep(reach * 0.55, reach, w)) * smoothstep(-drop, -drop * 0.5, y);
  } else if (shape == 1u) {
    let c = vec2f(u, y - (sill + head) * 0.5); let hs = vec2f(hw, (head - sill) * 0.5) * 0.6;
    let gap = vec3f(c - clamp(c, -hs, hs), max(w, 0.0));
    let close = saturate(1.0 - length(gap * vec3f(1.2, 1.1, 1.0)) / reach);
    let to = t * gap.x + n * (gap.z + 0.6);
    let facing = saturate(-dot(N, normalize(vec3f(to.x, gap.y, to.y))) * 0.8 + 0.2);
    // The wall beside the opening gets bounced light alone.
    k = close * close * mix(0.22, facing * 0.65 + 0.35, smoothstep(0.02, 0.35, gap.z)) * (1.0 - smoothstep(reach - 0.8, reach, w));
  } else if (shape == 3u) {
    let v = vec3f(i.e.x - u, head - y, i.e.y - w); let d2 = dot(v, v) + 1.0;
    let to = t * v.x + n * v.z;
    let facing = saturate(dot(N, vec3f(to.x, v.y, to.y)) * inverseSqrt(d2) * 0.8 + 0.2);
    // Only behind the lamp, where its baked occlusion cut it off.
    k = facing / (d2 * SH_PI) * (1.0 - smoothstep(i.e.y - 1.0, i.e.y + 0.3, w)) * (1.0 - smoothstep(i.c.w - 2.0, i.c.w, y)) * smoothstep(-1.6, -0.8, y);
    if (leaf) { k *= 0.3; }
  } else {
    let v = vec3f(-u, sill - y, 0.6 - w); let d = max(length(v), 0.01);
    let to = t * v.x + n * v.z;
    let fall = saturate(1.0 - d / 3.8);
    k = fall * fall * saturate(dot(N, vec3f(to.x, v.y, to.y)) / d * 0.6 + 0.4) * (1.0 - smoothstep(reach - 0.8, reach, w)) * (1.0 - smoothstep(i.c.w - 0.1, i.c.w + 0.15, y));
  }
  k *= bound;
  if (k <= 0.002) { discard; }
  if (leaf && shape != 3u) { k *= 0.5; }
  if (shape == 0u) { k *= mix(1.0, rsT[2].w, rsLawn(fam, N, gb)); }
  // Carriageways keep next to none of it.
  if (fam == 16u || fam == 19u || fam == 174u || fam == 175u) { k *= 0.15; }
  return vec4f(i.l.rgb * k, 0.0);
}
`;
