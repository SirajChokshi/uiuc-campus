import { MASK_H, MASK_W, MOST } from './door-geom.ts';

export const XHEAD = 9;
export const XFLOATS = (XHEAD + MOST * 2) * 4;
export const XB = 8;

const BLOCK =   `
struct XU { sky: vec4f, room: vec4f, span: vec4f, rise: vec4f, k: vec4f, rect: vec4f, more: vec4f, spare: vec4f, tone: vec4f, g: array<vec4f, ${MOST}>, c: array<vec4f, ${MOST}>, bits: array<u32> };
// sky: sheen colour, 1 when this frame adds anything; room: camera - origin, nx; span: a0, a1, s0, s1;
// rise: y0, y1 relative to the camera, nz, 1 when the backing is shaded;
// k: street gain, 1 with a glazing layer, night, share let through; rect: x, y, width, height of the bits;
// more: 1 with bits, 1 with the engine's surfaces, 1 starts the lift afresh; spare: mirror gain, 1 exact cover, least share, most lift.
// tone: 1 when painted light is mapped to live's level, most share of reflection at night, 1 when lifted
// g: glass, pane mode, reflect, through (< 0 default); c: cut where 'auto' finds no glass
`;

const KIND =   `
const X_NONE = 0u; const X_PANE = 1u; const X_CLEAR = 2u; const X_ROOM = 3u;
@group(0) @binding(9) var xG0: texture_2d<f32>;
@group(0) @binding(10) var xG1: texture_2d<f32>;
@group(0) @binding(11) var xGlaze: texture_2d<f32>;
fn xLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn xAt(p: vec2f, n: vec2f) -> vec2i { return vec2i(min(p * u.size.xy * n, n - 1.0)); }
fn xLayer(p: vec2f) -> vec4f {
  if (x.k.y < 0.5) { return vec4f(0.0); }
  return textureLoad(xGlaze, xAt(p, vec2f(textureDimensions(xGlaze))), 0);
}
/** What the engine drew at this pixel: opaque glass, see-through glazing, or a stand-in room behind glazing. */
fn xKind(p: vec2f) -> u32 {
  if (x.more.y < 0.5) { return X_NONE; }
  let q = xAt(p, vec2f(textureDimensions(xG0)));
  let a = textureLoad(xG0, q, 0);
  let f = i32(round(a.w * 255.0)) - 1;
  // Movers drawn into the street stand in front of any glazing.
  if (f == 6 || f == 7) { return X_NONE; }
  if (xLayer(p).a > 0.04) { return X_CLEAR; }
  if (f == 100) { return X_ROOM; }
  let m = textureLoad(xG1, q, 0).a;
  // Painted bars of these families are not metallic.
  if (f == 4 || (f >= 32 && f <= 35) || f == 97 || f == 98) { return select(X_NONE, X_PANE, m > 0.5); }
  if (f == 1 && m > 0.5 && a.z < 0.35) { return X_PANE; }
  return X_NONE;
}
`;

const LOOK =   `
@group(0) @binding(${XB}) var<storage, read> x: XU;
var<private> xRow: i32 = -1;
var<private> xT: f32 = 0.0;
var<private> xFace: f32 = 1.0;
var<private> xRay: vec3f;
fn xSafe(v: f32) -> f32 { return select(v, 1e-5, abs(v) < 1e-5); }
/** Rows that refuse this pixel. */
fn xShut(p: vec2f) -> u32 {
  if (x.more.x < 0.5) { return 0u; }
  let q = vec2i(p) - vec2i(x.rect.xy);
  let n = vec2i(x.rect.zw);
  if (any(q < vec2i(0)) || any(q >= n)) { return 0u; }
  let i = u32(q.y * n.x + q.x);
  return (x.bits[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu;
}
fn look(p: vec2f, d0: f32, lo: i32, hi: i32) -> L {
  var o = L(-1.0, -1.0, vec3f(0.0));
  xRow = -1;
  let ndc = ndcOf(p);
  let ray = u.fwd.xyz + u.right.xyz * ndc.x + u.up.xyz * ndc.y;
  xRay = ray;
  let seen = select(u.proj.y / (u.proj.x + d0), 1e9, d0 >= 1.0);
  let slabs = i32(u.size.z);
  if (slabs > 0 && d0 < 1.0) {
    let w = ray * seen;
    for (var i = 0; i < slabs; i++) {
      let b = u.s[i]; let q = w - b.at.xyz;
      let a = dot(q.xz, b.u.xy); let t = dot(q.xz, vec2f(-b.u.y, b.u.x));
      if (a > -b.u.w && a < b.at.w + b.u.w && abs(t) < b.u.w && q.y > -b.u.w && q.y < b.u.z + b.u.w) { return o; }
    }
  }
  let c = floor(p) % 4.0;
  let grain = bayer(floor(c * 0.5)) * 0.25 + bayer(c % 2.0) + 1.0 / 32.0;
  let shut = xShut(p);
  let more = x.sky.w > 0.5;
  for (var i = lo; i < hi; i++) {
    let g = u.g[i];
    let side = vec2f(-g.n.y, g.n.x);
    let e = vec3f(dot(g.at.xz, g.n.xy), dot(g.at.xz, side), g.at.y);
    let raw = vec3f(dot(ray.xz, g.n.xy), dot(ray.xz, side), ray.y);
    if (grain >= g.k.y) { continue; }
    let within = e.x <= 0.0 && e.x > -g.n.w - 0.02 && abs(e.y) < g.at.w + 0.05 && abs(e.z) < g.n.z + 0.05;
    let inward = raw.x < -1e-5;
    let deep = g.n.w > 0.01;
    // From within a passage a ray turned outward may still meet its side.
    if (!inward && !(more && within && deep)) { continue; }
    let d = vec3f(xSafe(raw.x), xSafe(raw.y), xSafe(raw.z));
    var t = 0.0;
    if (!within) {
      if (e.x <= 0.0) { continue; }
      t = -e.x / d.x;
      let hit = e + d * t;
      if (abs(hit.y) >= g.at.w || abs(hit.z) >= g.n.z || seen < (g.k.x - e.x) / d.x) { continue; }
      if ((shut & (1u << u32(i))) != 0u) { continue; }
      if (g.k.w != 0.0) {
        let q = clamp(vec2f(hit.y * g.k.w / g.at.w, hit.z / g.n.z) * 0.5 + 0.5, vec2f(0.0), vec2f(0.9999));
        let cell = vec2i(q * vec2f(${MASK_W}.0, ${MASK_H}.0));
        if (textureLoad(atlas, vec2i(cell.x, cell.y + i * ${MASK_H}), 0).r < 0.5) { continue; }
      }
    }
    let end = max((select(0.0, -g.n.w, inward) - e.x) / d.x, 0.0);
    let ts = (select(-g.at.w, g.at.w, d.y > 0.0) - e.y) / d.y;
    let ty = (select(-g.n.z, g.n.z, d.z > 0.0) - e.z) / d.z;
    let w = min(ts, ty);
    let meets = w < end;
    // Out through the outer face lies the street.
    if (!inward && !meets) { continue; }
    o.gain = g.k.z;
    xRow = i; xT = t; xFace = abs(raw.x) / max(length(raw), 1e-5);
    if (meets && g.l.w > 0.5) {
      o.wall = max(w, t);
      let face = select(select(1.15, 0.6, d.z > 0.0), 0.85, ts < ty);
      o.tone = g.l.rgb * face * mix(1.0, 0.7, clamp((o.wall - t) * 0.8, 0.0, 1.0));
    }
    return o;
  }
  return o;
}
`;

function body(code: string, name: string): [number, number] | null {
  const at = code.search(new RegExp(`\\bfn ${name}\\(`));
  if (at < 0) return null;
  for (let i = code.indexOf('{', at), d = 0; i > 0 && i < code.length; i++) {
    if (code[i] === '{') d++;
    else if (code[i] === '}' && --d === 0) return [at, i + 1];
  }
  return null;
}

export function extend(common: string): string | null {
  const b = body(common, 'look');
  if (!b || !/struct L \{ gain: f32, wall: f32, tone: vec3f \}/.test(common) || !common.includes('fn ndcOf(') || !common.includes('fn bayer(')) return null;
  return common.slice(0, b[0]) + BLOCK + LOOK + common.slice(b[1]);
}

function head(common: string) { return common.slice(0, common.indexOf('struct L')).replace(/@group\(0\) @binding\([12]\)[^\n]*\n/g, ''); }

export const classify = (common: string) => `${head(common)}${BLOCK}
@group(0) @binding(${XB}) var<storage, read_write> x: XU;
${KIND}
@group(0) @binding(12) var xZ: texture_depth_2d;
@group(0) @binding(13) var<storage, read_write> tally: array<atomic<u32>>;
var<workgroup> hits: atomic<u32>;
fn seenAt(p: vec2f) -> f32 {
  let z = textureLoad(xZ, xAt(p, vec2f(textureDimensions(xZ))), 0);
  return select(u.proj.y / (u.proj.x + z), 1e9, z >= 1.0);
}
@compute @workgroup_size(64) fn count(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = wg.x;
  if (li == 0u) { atomicStore(&hits, 0u); }
  workgroupBarrier();
  let g = u.g[i];
  if (x.g[i].y > 1.5) {
    let n = vec3f(g.n.x, 0.0, g.n.y); let s = vec3f(-g.n.y, 0.0, g.n.x);
    let f = normalize(u.fwd.xyz); let r = u.right.xyz; let v = u.up.xyz;
    let ea = dot(g.at.xyz, n);
    for (var j = li; j < 256u; j += 64u) {
      let q = (vec2f(f32(j % 16u), f32(j / 16u)) + 0.5) / 8.0 - 1.0;
      let w = -g.at.xyz + s * (q.x * g.at.w) + vec3f(0.0, q.y * g.n.z, 0.0);
      let t = dot(w, f);
      if (t <= 0.01) { continue; }
      let ndc = vec2f(dot(w / t, r) / dot(r, r), dot(w / t, v) / dot(v, v)) + vec2f(u.right.w, u.up.w);
      if (any(abs(ndc) >= vec2f(1.0))) { continue; }
      let p = (ndc * vec2f(0.5, -0.5) + 0.5) / u.size.xy;
      if (seenAt(p) < (g.k.x - ea) / min(dot(w / t, n), -1e-4)) { continue; }
      if (xKind(p) != X_NONE) { atomicAdd(&hits, 1u); }
    }
  }
  workgroupBarrier();
  if (li == 0u) { atomicStore(&tally[i], select(0u, 1u, atomicLoad(&hits) >= 3u)); }
}
fn refuse(i: u32) -> u32 {
  let n = u32(x.rect.z);
  if (i >= n * u32(x.rect.w)) { return 0u; }
  let p = vec2f(f32(i % n), f32(i / n)) + x.rect.xy + 0.5;
  let ndc = ndcOf(p);
  let ray = u.fwd.xyz + u.right.xyz * ndc.x + u.up.xyz * ndc.y;
  let glass = xKind(p) != X_NONE;
  let seen = seenAt(p);
  var out = 0u;
  for (var k = 0; k < i32(u.fwd.w); k++) {
    let mode = x.g[k].y;
    if (mode < 0.5) { continue; }
    var no = !glass;
    if (mode > 1.5 && atomicLoad(&tally[k]) == 0u) {
      let g = u.g[k];
      no = seen < (x.c[k].x - dot(g.at.xz, g.n.xy)) / min(dot(ray.xz, g.n.xy), -1e-5);
    }
    if (no) { out |= 1u << u32(k); }
  }
  return out;
}
@compute @workgroup_size(64) fn mark(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let w = id.x + id.y * nw.x * 64u;
  if (w * 2u >= u32(x.rect.z) * u32(x.rect.w)) { return; }
  x.bits[w] = refuse(w * 2u) | (refuse(w * 2u + 1u) << 16u);
}`;

const TONE =   `
@group(0) @binding(15) var<storage, read> xK: array<f32, 4>;
/** Scale that shows painted light as bright as live shows it. */
fn xTone(gain: f32) -> f32 {
  if (x.tone.x < 0.5) { return 1.0; }
  return clamp(xK[0] / max(gain, 0.05), 0.02, 50.0);
}
`;

export const shade = (common: string) => `${common}${TONE}
@group(0) @binding(12) var xNow: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  let gap = textureLoad(xNow, q, 0) >= 1.0;
  if (!gap && x.tone.x < 0.5) { discard; }
  let l = any_(p.xy, textureLoad(kept, q, 0));
  if (l.gain < 0.0) { discard; }
  let k = xTone(l.gain);
  if (l.wall >= 0.0) {
    if (x.tone.x < 0.5) { discard; }
    return vec4f(vec3f(k), 1.0);
  }
  if (!gap) { discard; }
  if (x.rise.w < 0.5) { return vec4f(vec3f(k), 1.0); }
  let n = vec2f(x.room.w, x.rise.z); let s = vec2f(-n.y, n.x);
  let e = vec3f(dot(x.room.xz, n), dot(x.room.xz, s), 0.0);
  let d = vec3f(xSafe(dot(xRay.xz, n)), xSafe(dot(xRay.xz, s)), xSafe(xRay.y));
  let lo = vec3f(x.span.x, x.span.z, x.rise.x); let hi = vec3f(x.span.y, x.span.w, x.rise.y);
  let ex = (mix(lo, hi, step(vec3f(0.0), d)) - e) / d;
  let tb = max(min(ex.x, min(ex.y, ex.z)), xT + 0.5);
  let hgt = clamp((d.z * tb - x.rise.x) / max(x.rise.y - x.rise.x, 0.5), 0.0, 1.0);
  var tone = select(0.62, 0.75, ex.x < ex.y) * mix(0.7, 1.05, hgt);
  if (ex.z <= min(ex.x, ex.y)) { tone = select(0.8, 0.55, d.z < 0.0); }
  return vec4f(vec3f(tone * k), 1.0);
}`;

const MIRROR =   `
@group(0) @binding(12) var xStreet: texture_2d<f32>;
/** The engine's reflection at this pixel in game units; w < 0 where it drew no glass. */
fn xMirror(p: vec2f, rise: f32) -> vec4f {
  let kind = xKind(p);
  if (kind == X_CLEAR) { return vec4f(max(xLayer(p).rgb, vec3f(0.0)) * x.k.x, xLayer(p).a); }
  if (kind != X_PANE) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let S = max(textureLoad(xStreet, xAt(p, vec2f(textureDimensions(xStreet))), 0).rgb, vec3f(0.0));
  // Opaque panes hold reflection and a dim stand-in room together. What exceeds that room's usual light is taken
  // for reflection; after dark most of it is the room's lamps.
  let share = clamp(1.0 - 0.006 * (1.0 - rise) / max(xLum(S), 1e-5), 0.4, 1.0);
  return vec4f(S * x.k.x * share * mix(1.0, 0.15, x.k.z), 2.0);
}
fn xRise(face: f32) -> f32 { let u1 = 1.0 - clamp(face, 0.0, 1.0); let u2 = u1 * u1; return u2 * u2; }
`;

export const level = (common: string) => `${common}${KIND}${MIRROR}
@group(0) @binding(13) var xScene: texture_2d<f32>;
@group(0) @binding(14) var<storage, read_write> xLevel: array<f32>;
var<workgroup> sumA: array<f32, 64>; var<workgroup> sumB: array<f32, 64>; var<workgroup> sumN: array<f32, 64>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  var a = 0.0; var b = 0.0; var n = 0.0;
  for (var j = li; j < 1024u; j += 64u) {
    let p = floor(x.rect.xy + (vec2f(f32(j % 32u), f32(j / 32u)) + 0.5) / 32.0 * x.rect.zw) + 0.5;
    let q = vec2i(p);
    if (any_(p, textureLoad(kept, q, 0)).gain < 0.0 || x.g[xRow].z <= 0.0) { continue; }
    let m = xMirror(p, xRise(xFace));
    if (m.w < 0.0) { continue; }
    // Square roots keep single lamps from deciding.
    a += sqrt(min(xLum(max(textureLoad(xScene, q, 0).rgb, vec3f(0.0))), 16.0));
    b += sqrt(min(xLum(m.rgb), 16.0)); n += 1.0;
  }
  sumA[li] = a; sumB[li] = b; sumN[li] = n;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { sumA[li] += sumA[li + s]; sumB[li] += sumB[li + s]; sumN[li] += sumN[li + s]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    var k = 1.0;
    if (sumN[0] >= 4.0) { let r = sumA[0] / max(sumB[0], 1e-4); k = clamp(x.spare.z * r * r, 1.0, x.spare.w); }
    k = mix(k, 1.0, x.k.z);
    // After dark a lit room shows through nearly clear glass.
    if (sumN[0] >= 4.0) { let r = sumA[0] / max(sumB[0], 1e-4); k = mix(k, min(1.0, x.tone.y * r * r), x.k.z); }
    let was = xLevel[0];
    xLevel[0] = select(mix(was, k, 0.15), k, was <= 0.0 || x.more.z > 0.5);
  }
}`;

export const sheen = (common: string) => `${common}${KIND}${MIRROR}${TONE}
@group(0) @binding(14) var<storage, read> xLevel: array<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let l = any_(p.xy, textureLoad(kept, vec2i(p.xy), 0));
  if (l.gain < 0.0) { discard; }
  let G = x.g[xRow];
  let u1 = 1.0 - clamp(xFace, 0.0, 1.0);
  var c = vec3f(0.0); var a = 0.0; var own = false;
  if (G.z > 0.0) {
    let rise = xRise(xFace);
    let m = xMirror(p.xy, rise);
    if (m.w >= 0.0) {
      let base = 1.0 - select(mix(x.k.w, max(x.k.w, 0.92), x.k.z), G.w, G.w >= 0.0);
      let cover = clamp(base + (1.0 - base) * rise, 0.0, 0.95);
      c = m.rgb * x.spare.x * select(1.0, xLevel[0], x.tone.z > 0.5) * G.z;
      // After dark the engine lets more through its glazing; follow it down.
      a = select(cover, select(mix(cover, min(cover, m.w), x.k.z), m.w, x.spare.y > 0.5), m.w <= 1.0) * G.z;
      own = true;
    }
  }
  if (!own && G.x > 0.0) {
    let F = (0.06 + u1 * u1 * u1 * 0.6) * G.x;
    c = x.sky.rgb * F * xTone(l.gain); a = min(F + G.x * 0.12, 0.9);
  }
  if (a < 0.004 && max(c.r, max(c.g, c.b)) <= 0.0) { discard; }
  return vec4f(c, a);
}`;
