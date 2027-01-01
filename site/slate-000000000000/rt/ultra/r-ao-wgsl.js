// WGSL of r-ao: visibility-bitmask occlusion at two scales, edge-aware filtering and the split of indirect light.
import { COMMON, TAG } from '../shade-common.js';
import { decl, fl } from '../shade-gpu.js';
import { MARCH, SHARE } from './r-shade-ao-contact.js';

export const RAO_FAR = 160;
/** Full-resolution pixels per texel of the broad scale. */
export const RAO_WIDE = 6;

const UNI = /* wgsl */`
struct RaoU {
  a: vec4f, // x 1 when occlusion is traced, y 1 with contact shadows, z debug view, w strength on leaves
  b: vec4f, // near radius, near gain, crease gain, power
  c: vec4f, // wide radius, wide gain, share of wide left in deep GI shade, body grounding
  d: vec4f, // bounce, specular strength, share of a body's occlusion kept on the ground, contact strength
  e: vec4f, // thickness, slices, spare for glints, overlap of scales
  f: vec4f, // y gain on the near scale, z strength on cars' own surfaces
  g: vec4f, // shares gi leaves: on scenery, reach of that in metres, under movers, on movers
  h: vec4f, // contact steps, fade start and end
};`;

let GBUF = '';
export const withGbuf = (g) => { GBUF = g; };
const head = (list) => COMMON + TAG + GBUF + UNI + decl(['u:shU:ShU', 'u:raoU:RaoU', ...list]);
const FS = '@fragment fn fs(i: FsIn)';

const VIEW = /* wgsl */`
const RAO_FAR = ${fl(RAO_FAR)};
fn raoLin(d: f32) -> f32 { return shU.proj.w / (d + shU.proj.z); }
fn raoUV(px: vec2i) -> vec2f { return (vec2f(px) + 0.5) * shU.size.zw; }
fn raoPos(st: vec2f, d: f32) -> vec3f { return vec3f((st * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy * d, -d); }
fn raoToUV(p: vec3f) -> vec2f { return p.xy * shU.proj.xy / max(-p.z, 1e-3) * vec2f(0.5, -0.5) + 0.5; }
fn raoDirW(v: vec3f) -> vec3f { return (shU.toWorld * vec4f(v, 0.0)).xyz; }
fn raoDirV(v: vec3f) -> vec3f { return (shU.view * vec4f(v, 0.0)).xyz; }
fn raoMover(f: u32) -> bool { return f == 6u || f == 7u || (f >= 80u && f <= 95u); }
fn raoFace(n: vec3f, V: vec3f) -> vec3f { return normalize(n + V * max(0.1 - dot(n, V), 0.0)); }
/** Open sky light on a surface facing n, from the first two bands. */
fn raoIrr(n: vec3f) -> f32 {
  return max(shLum(shU.sh[0].rgb + shU.sh[1].rgb * n.y + shU.sh[2].rgb * n.z + shU.sh[3].rgb * n.x), 1e-4) * (1.5 - 0.5 * n.y);
}
`;

// Half-resolution depth. Its sign marks vehicles and people.
export const prep = () => head(['d:raoDepth', 't:raoG0']) + VIEW + /* wgsl */`
${FS} -> @location(0) f32 {
  let px = vec2i(i.pos.xy) * 2; let d = min(raoLin(textureLoad(raoDepth, px, 0)), 4000.0);
  let g = uGbuf(textureLoad(raoG0, px, 0), vec4f(0.0), vec4f(0.0));
  return select(d, -d, g.ok && raoMover(g.family));
}`;

/** The trace, specialised for one scale. `take` of its `steps` are traced, nearest first. */
const trace = ({ steps, take = steps, wide, grow, fall, start = 0, bias = 1, tall = 1, minPx, cars, hint = false }) => /* wgsl */`
const RAO_N = ${take};
fn raoBayer(v: vec2f) -> f32 { return fract(v.x * 0.5 + v.y * v.y * 0.75); }
fn raoPattern(c: vec2f) -> vec2f {
  let p = c % 4.0;
  return vec2f(raoBayer(floor(p * 0.5)) * 0.25 + raoBayer(p % 2.0) + 1.0 / 32.0, ((p.x * 3.0 + p.y * 12.0 + p.x * p.y * 8.0) % 16.0 + 0.5) / 16.0);
}
fn raoBelow(n: f32) -> u32 { return select(0u, 0xffffffffu >> u32(32.0 - max(n, 1.0)), n >= 1.0); }
fn raoArc(x: f32, y: f32, m: vec2f, rim: f32) -> f32 {
  let inv = inverseSqrt(x * x + y * y + 1e-8);
  return select(rim, (x * m.y - y * m.x) * inv * 0.5 + 0.5, (x * m.x + y * m.y) * inv > 0.05);
}
fn raoH(c: vec2i) -> f32 { return abs(textureLoad(raoHZT, clamp(c, vec2i(0), vec2i(textureDimensions(raoHZT)) - 1), 0).x); }
fn raoHP(c: vec2i) -> vec3f { return raoPos(raoUV(c * 2), raoH(c)); }
/** Normal of the shape from the half-resolution depth. */
fn raoGeo(c: vec2i, p: vec3f) -> vec3f {
  let r = raoHP(c + vec2i(1, 0)) - p; let l = p - raoHP(c - vec2i(1, 0));
  let t = raoHP(c - vec2i(0, 1)) - p; let u = p - raoHP(c + vec2i(0, 1));
  return normalize(cross(select(l, r, abs(r.z) < abs(l.z)), select(u, t, abs(t.z) < abs(u.z))) + vec3f(0.0, 0.0, 1e-12));
}

// ground > 0 lets bodies shade the ground beneath them; held scales what bodies occlude; lobe is the half width of the reflected lobe.
struct RaoR { radius: f32, thick: f32, slices: i32, ground: f32, lobe: f32, held: f32 };
${hint ? `/** Occluding weight gathered from movers and from everything, for splitting what gi leaves of each. */
var<private> shadeFrom: vec2f;` : ''}

/** Occlusion over the whole reach, over its first steps, around the reflected direction, and closeness of a body standing over the ground. */
fn raoTrace(c: vec2i, p: vec3f, n: vec3f, V: vec3f, R: vec3f, j: vec2f, o: RaoR) -> vec4f {
  // Distances here are in half-resolution texels.
  let ppm = max(shU.proj.y * 0.25 * shU.size.y / -p.z, 1e-3);
  let reach = max(min(o.radius * ppm, shU.size.y * ${fl((wide ? 500 : 180) / 2160)}), ${fl(minPx + steps)});
  let Rm = reach / ppm; let invFall = 1.0 / (Rm * ${fl(fall)});
  let jq = fract(j.x * 11.0 + j.y * 0.5 + 0.03);
  let hmax = vec2f(textureDimensions(raoHZT)) - 1.0; let c0p = vec2f(c) + 0.5;
  let ray = vec2f(4.0, -4.0) * shU.size.zw / shU.proj.xy; let ray0 = (shU.size.zw * vec2f(1.0, -1.0) + vec2f(-1.0, 1.0)) / shU.proj.xy;
  let least = reach * ${fl(0.5 / steps)};
  var sum = vec3f(0.0); var spec = vec2f(0.0); var under = 0.0;
  for (var s = 0; s < o.slices; s++) {
    let a = (f32(s) + j.x) * SH_PI / f32(o.slices);
    let dir = vec2f(cos(a), sin(a));
    let axis = normalize(cross(vec3f(dir.x, -dir.y, 0.0), V)); let tang = cross(V, axis);
    let mn = vec2f(dot(n, tang), dot(n, V)); let ml = max(length(mn), 1e-3); let m = mn / ml;
    var bits = 0u; var early = 0u;
    for (var sd = 0; sd < 2; sd++) {
      let rim = select(0.0, 1.0, sd == 0); let way = select(-dir, dir, sd == 0);
      var prevC = rim; var prevO = vec3f(0.0); var prevR = 0.0; var close = 0.0;
      for (var k = 0; k < RAO_N; k++) {
        let fk = f32(k); let f = (fk + j.y) * ${fl(1 / steps)};
        let r = max(reach * ${wide ? `(mix(f, f * f, ${fl(bias)}) * ${fl(1 - start)} + ${fl(start)})` : 'f * f'}, fk + ${fl(minPx)});
        let stride = max(r - prevR, least) / ppm + 0.005; prevR = r;
        let q = c0p + way * r; let hc = clamp(floor(q), vec2f(0.0), hmax);
        let hz = textureLoad(raoHZT, vec2i(hc), 0).x; let z = abs(hz);
        let off = vec3f((hc * ray + ray0) * z, -z) - p;
        let l2 = dot(off, off) + 1e-8; let up = dot(off, n);
        let l = ${wide ? `sqrt(max(l2 - max(up, 0.0) * max(up, 0.0) * ${fl(1 - tall * tall)}, 0.0))` : 'sqrt(l2)'};
        var w = saturate((Rm - l) * invFall);
        ${wide ? '' : 'let e = abs(q - hc - 0.5) / hmax; w *= saturate(1.0 - max(e.x, e.y) * 16.0);'}
        ${hint ? 'let fw = w * saturate(up * 4.0 / (l + 1e-3)); shadeFrom += vec2f(select(0.0, fw, hz < 0.0), fw);' : ''}
        let x = dot(off, tang); let y = dot(off, V);
        var yb = y - (o.thick + stride * ${fl(grow)});
        ${cars ? 'w *= select(1.0, o.held, hz < 0.0);' : `// A vehicle's body goes on behind its skin and stands over the road.
        let g = select(0.0, o.ground * saturate(2.2 - up), hz < 0.0 && up > 0.0);
        yb -= g;
        ${wide ? '' : 'let q2 = saturate(1.0 - (l2 - up * up * 0.5) / 0.7) * g; close = max(close, q2 * q2);'}`}
        let c0 = raoArc(x, y, m, rim); let c1 = raoArc(x, yb, m, rim);
        let ratio = length(off - prevO) / (stride + o.thick * 0.3);
        let joined = mix(c0, prevC, saturate((2.6 - ratio) * 0.9)${wide ? ' * min(fk, 1.0)' : ''});
        prevC = c0; prevO = off;
        let mask = raoBelow(floor(mix(c0, max(max(c0, c1), joined), w) * 32.0 + jq)) ^ raoBelow(floor(mix(c0, min(min(c0, c1), joined), w) * 32.0 + jq));
        bits |= mask;
        ${wide ? '' : 'if (k < 2) { early |= mask; }'}
      }
      under += close;
    }
    sum += vec3f(f32(countOneBits(bits)) / 32.0, f32(countOneBits(early)) / 32.0, 1.0) * ml;
    ${wide ? '' : `if (o.lobe > 0.0) {
      let rx = dot(R, tang); let ry = dot(R, V); let rl = inverseSqrt(rx * rx + ry * ry + 1e-6);
      let rc = saturate((rx * m.y - ry * m.x) * rl * 0.5 + 0.5);
      let win = raoBelow(floor(saturate(rc + o.lobe) * 32.0 + 0.5)) ^ raoBelow(floor(saturate(rc - o.lobe) * 32.0 + 0.5));
      let off2 = dot(R, axis); let ws = saturate(1.0 - off2 * off2 / (o.lobe * o.lobe * 6.0 + 0.03));
      spec += vec2f(f32(countOneBits(bits & win)) / max(f32(countOneBits(win)), 1.0), 1.0) * ws;
    }`}
  }
  let res = sum.xy / max(sum.z, 1e-3);
  return vec4f(res, (spec.x + res.x * 0.15) / (spec.y + 0.15), under / f32(o.slices));
}
`;

// Sixth resolution: x broad occlusion, y light seen over open sky light, w depth.
export const wide = (cars) => head(['t:raoHZT', 't:raoCol', 't:raoG0', 't:raoG1']) + VIEW + trace({ steps: 4, wide: true, grow: 1.0, fall: 0.8, start: 0.06, bias: 0.5, tall: 0.6, minPx: 2, cars }) + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let px = c * ${RAO_WIDE}; let h = c * ${RAO_WIDE / 2}; let hz = textureLoad(raoHZT, h, 0).x; let d = abs(hz);
  if (d >= RAO_FAR) { return vec4f(0.0, 1.0, 0.0, min(d, 1000.0)); }
  let col = max(textureLoad(raoCol, px, 0).rgb, vec3f(0.0)); let tag = shRead(col, px);
  if (tag.kind == SH_UNLIT) { return vec4f(0.0, 1.0, 0.0, d); }
  let g = uGbuf(textureLoad(raoG0, px, 0), textureLoad(raoG1, px, 0), vec4f(0.0));
  let p = raoPos(raoUV(px), d); let V = normalize(-p);
  let leaf = tag.kind == SH_LEAF; let body = hz < 0.0;
  var n = raoFace(raoDirV(g.n), V);
  if (!g.ok) { n = raoFace(raoGeo(h, p), V); }
  let wn = raoDirW(n);
  // How much of the open sky's light arrives here tells how far baked light already shaded the place.
  var seen = 1.0;
  if (g.ok && tag.ok && tag.sun < 0.6 && !leaf) {
    let refl = shLum(g.albedo) + 0.04 * (1.0 - g.metal);
    seen = mix(1.0, clamp(shLum(col) * (1.0 - tag.sun) / max(refl * raoIrr(wn), 1e-4), 0.0, 3.0), smoothstep(0.06, 0.12, refl));
  }
  let r = raoU.c.x * mix(1.0, 1.8, smoothstep(30.0, 120.0, d));
  let up = smoothstep(0.6, 0.9, wn.y) * select(1.0, 0.0, body);
  let o = raoTrace(h, p, n, V, n, raoPattern(vec2f(c)), RaoR(r, r * 0.2, 1, raoU.c.w * up * 0.6, 0.0, mix(1.0, raoU.d.z, up)));
  return vec4f(o.x * raoU.c.y * select(1.0, 0.6, leaf), seen, 0.0, d);
}`;

const FILTER = /* wgsl */`
fn raoLd(t: texture_2d<f32>, c: vec2i) -> vec4f { return textureLoad(t, clamp(c, vec2i(0), vec2i(textureDimensions(t)) - 1), 0); }
`;

export const wideBlur = () => UNI + decl(['u:raoU:RaoU', 't:raoSrc']) + FILTER + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let t0 = raoLd(raoSrc, c); let d = t0.a;
  if (d >= ${fl(RAO_FAR)}) { return vec4f(0.0, 1.0, 0.0, d); }
  let L = d - raoLd(raoSrc, c - vec2i(1, 0)).a; let R = raoLd(raoSrc, c + vec2i(1, 0)).a - d;
  let T = d - raoLd(raoSrc, c - vec2i(0, 1)).a; let B = raoLd(raoSrc, c + vec2i(0, 1)).a - d;
  let gx = select(R, L, abs(L) < abs(R)); let gy = select(B, T, abs(T) < abs(B));
  let bx = abs(L - R) < d * 0.036; let by = abs(T - B) < d * 0.036;
  let inv = 1.0 / ((d + 1.0) * 0.045); var sum = vec3f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let t = raoLd(raoSrc, c + vec2i(x, y));
    let ex = select(gx, select(R, L, x < 0), bx) * f32(x); let ey = select(gy, select(B, T, y < 0), by) * f32(y);
    let e = saturate(1.0 - abs(t.a - d - ex - ey) * inv) * select(1.0, 0.5, abs(x) == 2) * select(1.0, 0.5, abs(y) == 2);
    sum += vec3f(t.xy * e, e);
  } }
  let v = sum.xy / sum.z;
  let open = mix(raoU.c.z, 1.0, smoothstep(0.35, 1.1, v.y));
  return vec4f(v.x * open, v.y, 0.0, d);
}`;

// Half resolution: x occlusion, y contact shadow (-1 where none was traced), z occlusion around the reflection, |w| depth (negative on foliage).
// `alone`: no broad scale follows, so the trace reaches a little further. `hint`: gi says how much occlusion it leaves.
export const near = (steps, alone, cars, hint = false, take = steps) => head(['d:raoDepth', 't:raoHZT', 't:raoCol', 't:raoG0']) + VIEW + trace({ steps, take, wide: false, grow: 0.8, fall: 0.75, minPx: 1, cars, hint }) + MARCH + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let px = c * 2; let st = raoUV(px); let hz = textureLoad(raoHZT, c, 0).x; let d = abs(hz);
  if (d >= RAO_FAR) { return vec4f(0.0, -1.0, 0.0, min(d, 1000.0)); }
  let src = textureLoad(raoCol, px, 0); let tag = shRead(src.rgb, px);
  if (tag.kind == SH_UNLIT) { return vec4f(0.0, -1.0, 0.0, d); }
  let g = uGbuf(textureLoad(raoG0, px, 0), vec4f(0.0), vec4f(0.0)); let known = g.ok;
  let p = raoPos(st, d); let V = normalize(-p);
  let leaf = tag.kind == SH_LEAF; let blades = select(0.0, 1.0, tag.kind == SH_TURF); let soft = select(blades, 1.0, leaf);
  let body = hz < 0.0;
  var ns = raoFace(raoDirV(g.n), V); var n = ns; var plane = ns;
  if (leaf) { n = normalize(mix(ns, raoDirV(vec3f(0.0, 1.0, 0.0)) + V, 0.5)); }
  else if (blades > 0.5) { n = raoFace(raoDirV(vec3f(0.0, 1.0, 0.0)), V); plane = n; }
  else if (!body) {
    // Smooth bodies trace from their own normals; on walls the shape leads, so normal maps do not speckle.
    let geo = raoFace(raoGeo(c, p), V);
    if (!known) { ns = geo; }
    let agree = smoothstep(0.6, 0.9, dot(geo, ns));
    n = normalize(mix(geo, ns, 0.5 * agree));
    plane = normalize(mix(ns, geo, agree));
  }
  let j = raoPattern(vec2f(c));
  var out = vec4f(0.0, -1.0, 0.0, select(d, -d, soft > 0.5));
  if (raoU.a.x > 0.5) {
    let r = raoU.b.x * ${alone ? '1.25' : '1.0'} * mix(1.0, 2.2, smoothstep(12.0, 80.0, d));
    let up = smoothstep(0.6, 0.9, raoDirW(n).y) * select(1.0, 0.0, body);
    let rough = select(1.0, g.rough, known);
    let R = reflect(-V, ns);
    let lobe = select(0.0, mix(0.12, 0.4, saturate(rough * 1.5)), rough < 0.6 && soft < 0.5);
    let o = raoTrace(c, p, n, V, R, j, RaoR(r, r * raoU.e.x * mix(1.0, 0.4, soft), select(i32(raoU.e.y), 1, leaf), raoU.c.w * up, lobe, mix(1.0, raoU.d.z, up)));
    let ease = mix(1.0, select(0.4, raoU.a.w, leaf), soft) * raoU.f.y * select(1.0, raoU.f.z, known && g.family >= 80u && g.family <= 95u);
    var occ = min(max(max(o.x * raoU.b.y, o.y * raoU.b.z), o.w * 0.8), 0.95);
    ${hint ? `// gi bakes part of this occlusion and says how much of each kind is still wanted.
    let still = mix(raoU.g.x, 1.0, smoothstep(raoU.g.y * 0.75, max(raoU.g.y, 1e-3), length(p)));
    let left = select(mix(still, raoU.g.z, shadeFrom.x / max(shadeFrom.y, 1e-4)), raoU.g.w, body);
    occ = max(min(max(o.x * raoU.b.y, o.y * raoU.b.z), 0.95) * left, min(o.w * 0.8, 0.95) * raoU.g.z);` : 'let left = 1.0;'}
    out.x = occ * ease;
    out.z = select(out.x, min(o.z * raoU.b.y, 0.95) * ease * left, lobe > 0.0);
  }
  if (raoU.a.y > 0.5 && shU.light.w > 0.5 && d < raoU.h.z && shadeShare(tag, src.a) >= 0.03) {
    let L = raoDirV(shU.sun.xyz); let ndl = dot(plane, L);
    if (ndl >= 0.06) { out.y = shadeContact(st, p, d, plane, L, ndl, blades, j.y) * raoU.d.w; }
  }
  return out;
}`;

const DENOISE = FILTER + /* wgsl */`
fn raoW(t: vec4f, want: f32, inv: f32) -> f32 { return saturate(1.0 - abs(abs(t.a) - want) * inv); }
fn raoBlur(t: texture_2d<f32>, c: vec2i, ax: vec2i) -> vec4f {
  let t0 = raoLd(t, c); let d = abs(t0.a);
  if (d >= ${fl(RAO_FAR)}) { return t0; }
  let l2 = raoLd(t, c - ax * 2); let l1 = raoLd(t, c - ax); let r1 = raoLd(t, c + ax); let r2 = raoLd(t, c + ax * 2);
  let L = d - abs(l1.a); let R = abs(r1.a) - d;
  let gentle = select(R, L, abs(L) < abs(R)); let bend = abs(L - R) < d * 0.012;
  let sl = select(gentle, L, bend); let sr = select(gentle, R, bend);
  let inv = 1.0 / ((d + 1.0) * select(0.012, 0.05, t0.a < 0.0));
  let a = raoW(l2, d - 2.0 * sl, inv); let b = raoW(l1, d - sl, inv); let e = raoW(r1, d + sr, inv); let f = raoW(r2, d + 2.0 * sr, inv);
  let outer = (l2.xz * a + r2.xz * f); let inner = l1.xz * b + r1.xz * e;
  let xz = (t0.xz + inner + outer * 0.5) / (1.0 + b + e + (a + f) * 0.5);
  // Texels that traced no contact shadow, such as those already in shade, carry no vote.
  let y = vec4f(l2.y, l1.y, r1.y, r2.y);
  let v = vec4f(a * 0.15, b * 0.6, e * 0.6, f * 0.15) * step(vec4f(0.0), y);
  let own = step(0.0, t0.y); let votes = dot(v, vec4f(1.0)) + own;
  let hit = select(-1.0, (dot(v, y) + t0.y * own) / max(votes, 1e-4), votes > 0.05);
  return vec4f(xz.x, hit, xz.y, t0.a);
}`;

export const across = () => decl(['t:raoSrc']) + DENOISE + `${FS} -> @location(0) vec4f { return raoBlur(raoSrc, vec2i(i.pos.xy), vec2i(1, 0)); }`;

const UPS = /* wgsl */`
fn raoUp(t: texture_2d<f32>, px: vec2f, k: f32, d: f32, tol: f32) -> vec3f {
  let g = px / k; let c = floor(g); let f = g - c; let hi = vec2i(textureDimensions(t)) - 1;
  let inv = 1.0 / (d * tol + tol);
  var sum = vec4f(0.0);
  for (var q = 0; q < 4; q++) {
    let o = vec2i(q & 1, q >> 1u);
    let v = textureLoad(t, min(vec2i(c) + o, hi), 0);
    let e = (abs(v.a) - d) * inv;
    let b = select(1.0 - f, f, o == vec2i(1));
    let w = (b.x * b.y + 0.01) / (e * e * 4.0 + 1.0);
    sum += vec4f(v.rgb * w, w);
  }
  return sum.rgb / sum.w;
}`;

// Half resolution: rgb factor on the pixel's colour, w depth.
export const resolve = (alone) => head(['t:raoSrc', ...(alone ? [] : ['t:raoWide']), 't:raoCol', 't:raoG0', 't:raoG1']) + VIEW + DENOISE + UPS + SHARE + /* wgsl */`
fn raoKept(px: vec2i, d: f32, o: vec4f, wd: f32, both: f32, ind: f32, leaf: bool) -> vec3f {
  let fade = 1.0 - smoothstep(${fl(RAO_FAR * 0.65)}, RAO_FAR, d);
  let vis = max(mix(1.0, pow(1.0 - both, raoU.b.w), fade), 0.03);
  let g = uGbuf(textureLoad(raoG0, px, 0), textureLoad(raoG1, px, 0), vec4f(0.0));
  if (!g.ok) { return min(shBounce(vis, vec3f(0.2)), vec3f(1.0)); }
  let diff = g.albedo * (1.0 - g.metal);
  var k = min(shBounce(vis, saturate(diff * raoU.d.x)), vec3f(1.0));
  if (leaf) { return k; }
  let D = shLum(diff); var S = 0.03;
  if (g.rough < 0.8 || g.metal > 0.1) {
    let ndv = saturate(dot(raoDirV(g.n), normalize(-raoPos(raoUV(px), d))));
    let rough = clamp(g.rough, 0.045, 1.0);
    let sb = min(max(o.z, wd * 0.8) + min(o.z, wd) * 0.4, 0.95);
    let vs = max(mix(1.0, pow(1.0 - sb, raoU.b.w * 0.8), fade), 0.03);
    let ks = mix(mix(vs, shSpecOcc(ndv, vis, rough), 0.4), vis, smoothstep(0.5, 0.8, rough));
    // Mirror-like lobes are mostly replaced by traced reflections, and what they mirror is lit street.
    // Vehicles, facades and shops of other plugins bake their own reflections.
    let own = (g.family >= 80u && g.family <= 111u) || (g.family >= 32u && g.family <= 35u);
    let kspec = mix(1.0, ks, raoU.d.y * mix(0.55, 1.0, smoothstep(0.15, 0.6, rough)) * select(1.0, 0.6, own));
    // Split indirect light into its diffuse and specular parts (Karis' fit of the split-sum term).
    let rr = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
    let ab = vec2f(-1.04, 1.04) * (min(rr.x * rr.x, exp2(-9.28 * ndv)) * rr.x + rr.y) + rr.zw;
    S = max(mix(0.04, shLum(g.albedo), g.metal) * ab.x + ab.y, 0.0) + select(0.0, 0.05, g.family == 7u || g.family == 80u);
    k = mix(k, vec3f(kspec), S / max(D + S, 1e-4));
  }
  // Light far beyond what the sky could give is a glint of the sun or emission.
  let most = raoIrr(g.n) * (D + S) + 0.004;
  return mix(k, vec3f(1.0), smoothstep(raoU.e.z, raoU.e.z * 2.5, ind / most));
}
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let o = raoBlur(raoSrc, c, vec2i(0, 1)); let d = abs(o.a);
  if (d >= RAO_FAR) { return vec4f(1.0, 1.0, 1.0, o.a); }
  let px = c * 2; let wd = ${alone ? 'vec3f(0.0, 1.0, 0.0)' : `select(vec3f(0.0, 1.0, 0.0), raoUp(raoWide, vec2f(px), ${fl(RAO_WIDE)}, d, 0.08), raoU.a.x > 0.5)`};
  if (raoU.a.z == 3.0) { return vec4f(vec3f(wd.y * 0.5), o.a); }
  let both = min(max(o.x, wd.x) + min(o.x, wd.x) * raoU.e.w, 0.95);
  if (raoU.a.z == 2.0) { return vec4f(vec3f(pow(1.0 - both, raoU.b.w)), o.a); }
  if (raoU.a.z == 4.0) { return vec4f(vec3f(1.0 - saturate(o.y)), o.a); }
  let lit = both > 0.002 || o.z > 0.002;
  if (!lit && o.y <= 0.002) { return vec4f(1.0, 1.0, 1.0, o.a); }
  let src = textureLoad(raoCol, px, 0); let col = max(src.rgb, vec3f(0.0)); let tag = shRead(col, px);
  if (tag.kind == SH_UNLIT) { return vec4f(1.0, 1.0, 1.0, o.a); }
  let sun = select(0.3, tag.sun, tag.ok);
  var k = vec3f(1.0);
  if (lit) { k = raoKept(px, d, o, wd.x, both, shLum(col) * (1.0 - sun), tag.kind == SH_LEAF); }
  return vec4f((1.0 - saturate((1.0 - sun) * (1.0 - k))) * (1.0 - saturate(shadeShare(tag, src.a) * saturate(o.y))), o.a);
}`;

// Each half-resolution texel stands on an even pixel, so a pixel needs one, two or four of them.
const factor = (t) => /* wgsl */`
fn shadeTap(at: vec2i, d: f32, inv: f32) -> vec4f {
  let v = textureLoad(${t}, at, 0); let e = (abs(v.a) - d) * inv; let w = 1.0 / (e * e * 4.0 + 1.0);
  return vec4f(v.rgb * w, w);
}
fn shadeFactor(px: vec2i, d: f32) -> vec3f {
  if (d >= ${fl(RAO_FAR)}) { return vec3f(1.0); }
  let hi = vec2i(textureDimensions(${t})) - 1; let c = min(px >> vec2u(1u), hi); let odd = px & vec2i(1);
  if (odd.x + odd.y == 0) { return textureLoad(${t}, c, 0).rgb; }
  let inv = 1.0 / (d * 0.03 + 0.03); let c1 = min(c + odd, hi);
  var s = shadeTap(c, d, inv) + shadeTap(c1, d, inv);
  if (odd.x + odd.y == 2) { s += shadeTap(vec2i(c1.x, c.y), d, inv) + shadeTap(vec2i(c.x, c1.y), d, inv); }
  return s.rgb / s.w;
}`;
/** The factor as the baseline composite reads it. */
export const MIX = factor('aoT');

export const apply = (debug) => head(['d:raoDepth', 't:raoK']) + VIEW + factor('raoK') + /* wgsl */`
${FS} -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let d = raoLin(textureLoad(raoDepth, px, 0));
  ${debug ? 'if (d >= RAO_FAR) { return vec4f(0.5, 0.5, 0.5, 1.0); } return vec4f(shadeFactor(px, d) * 0.5, 1.0);' : 'return vec4f(shadeFactor(px, d), 1.0);'}
}`;
