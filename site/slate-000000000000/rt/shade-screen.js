// Screen-space passes between opaque and blended geometry: occlusion at two scales, contact shadows,
// reflections, and the composite that also draws the sky.
import { K } from './shade-calib.js';
import { COMMON, TAG } from './shade-common.js';
import { SHADOW_COMMON } from './shade-light.js';
import { skyWGSL, ENV_MIPS } from './shade-env.js';
import { decl, fl, v3 } from './shade-gpu.js';

const FAR = 160;
export const SCREEN = /* wgsl */`
fn linZ(d: f32) -> f32 { return shU.proj.w / (d + shU.proj.z); }
fn zAt(px: vec2i) -> f32 { return linZ(textureLoad(depthT, clamp(px, vec2i(0), vec2i(shU.size.xy) - 1), 0)); }
fn zUV(st: vec2f) -> f32 { return zAt(vec2i(floor(st * shU.size.xy))); }
fn vpos(st: vec2f, d: f32) -> vec3f { return vec3f((st * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy * d, -d); }
fn toUV(p: vec3f) -> vec2f { return p.xy * shU.proj.xy / max(-p.z, 1e-3) * vec2f(0.5, -0.5) + 0.5; }
fn uvOf(px: vec2i) -> vec2f { return (vec2f(px) + 0.5) * shU.size.zw; }
fn snap(st: vec2f) -> vec2f { return (floor(st * shU.size.xy) + 0.5) * shU.size.zw; }
fn toW(p: vec3f) -> vec3f { return (shU.toWorld * vec4f(p, 1.0)).xyz; }
fn dirW(v: vec3f) -> vec3f { return (shU.toWorld * vec4f(v, 0.0)).xyz; }
fn dirV(v: vec3f) -> vec3f { return (shU.view * vec4f(v, 0.0)).xyz; }
fn vnorm(px: vec2i, p: vec3f) -> vec3f {
  let r = vpos(uvOf(px + vec2i(1, 0)), zAt(px + vec2i(1, 0))) - p; let l = p - vpos(uvOf(px - vec2i(1, 0)), zAt(px - vec2i(1, 0)));
  let t = vpos(uvOf(px - vec2i(0, 1)), zAt(px - vec2i(0, 1))) - p; let b = p - vpos(uvOf(px + vec2i(0, 1)), zAt(px + vec2i(0, 1)));
  let x = select(l, r, abs(r.z) < abs(l.z)); let y = select(b, t, abs(t.z) < abs(b.z));
  return normalize(cross(x, y) + vec3f(0.0, 0.0, 1e-12));
}
fn faceOut(n: vec3f, V: vec3f) -> vec3f { return normalize(n + V * max(0.1 - dot(n, V), 0.0)); }
`;

const AO = /* wgsl */`
fn bayer(v: vec2f) -> f32 { return fract(v.x * 0.5 + v.y * v.y * 0.75); }
fn pattern(c: vec2f) -> vec2f {
  let p = c % 4.0;
  return vec2f(bayer(floor(p * 0.5)) * 0.25 + bayer(p % 2.0) + 1.0 / 32.0, ((p.x * 3.0 + p.y * 12.0 + p.x * p.y * 8.0) % 16.0 + 0.5) / 16.0);
}
fn below(n: f32) -> u32 { return select(0u, 0xffffffffu >> u32(32.0 - max(n, 1.0)), n >= 1.0); }
fn arc(x: f32, y: f32, inv: f32, m: vec2f, side: f32) -> f32 {
  let along = (x * m.y - y * m.x) * inv; let up = (x * m.x + y * m.y) * inv;
  return select(select(0.0, 1.0, side > 0.0), along * 0.5 + 0.5, up > 0.06);
}
struct Reach { radius: f32, thick: f32, grow: f32, slices: i32, maxPx: f32, minPx: f32, start: f32, edge: bool, bias: f32, fall: f32, tall: f32 };
fn stepAt(k: f32, jr: f32, reach: f32, o: Reach) -> f32 {
  let f = (k + jr) / 5.0;
  return max(reach * (mix(f, f * f, o.bias) * (1.0 - o.start) + o.start), k * 1.25 + o.minPx);
}
// Visibility bitmask (Therrien et al. 2023) as features/ao/passes.ts runs it: five steps a side.
fn bitmask(st: vec2f, p: vec3f, n: vec3f, V: vec3f, j: vec2f, o: Reach) -> vec2f {
  let ppm = max(shU.proj.y * 0.5 * shU.size.y / -p.z, 1e-3);
  let reach = max(min(o.radius * ppm, o.maxPx), o.minPx + 5.0);
  let R = reach / ppm; let invFall = 1.0 / (R * o.fall);
  let jq = fract(j.x * 11.0 + j.y * 0.5 + 0.03);
  var sum = vec3f(0.0);
  for (var s = 0; s < o.slices; s++) {
    let a = (f32(s) + j.x) * SH_PI / f32(o.slices);
    let dir = vec2f(cos(a), sin(a));
    let axis = normalize(cross(vec3f(dir.x, -dir.y, 0.0), V)); let tang = cross(V, axis);
    let mn = vec2f(dot(n, tang), dot(n, V)); let ml = max(length(mn), 1e-3); let m = mn / ml;
    var bits = 0u; var early = 0u;
    let stepUV = dir * shU.size.zw;
    for (var sd = 0; sd < 2; sd++) {
      let side = select(-1.0, 1.0, sd == 0);
      var prevC = select(0.0, 1.0, sd == 0); var prevO = vec3f(0.0);
      var prevR = stepAt(0.0, j.y, reach, o);
      for (var i = 0; i < 5; i++) {
        let r = stepAt(f32(i), j.y, reach, o);
        let stride = max(r - prevR, reach * 0.1) / ppm + 0.005; prevR = r;
        let q = st + stepUV * r * side;
        let qs = snap(clamp(q, vec2f(0.001), vec2f(0.999)));
        let off = vpos(qs, zUV(qs)) - p;
        let l2 = dot(off, off) + 1e-8; let inv = inverseSqrt(l2);
        var l = l2 * inv;
        if (o.tall < 1.0) { let up = max(dot(off, n), 0.0); l = sqrt(max(l2 - up * up * (1.0 - o.tall * o.tall), 0.0)); }
        var w = saturate((R - l) * invFall);
        if (!o.edge) { let e = abs(q - 0.5); w *= 1.0 - smoothstep(0.5, 0.56, max(e.x, e.y)); }
        let x = dot(off, tang); let y = dot(off, V);
        let c0 = arc(x, y, inv, m, side);
        let yb = y - (o.thick + stride * o.grow);
        let c1 = arc(x, yb, inverseSqrt(x * x + yb * yb + 1e-8), m, side);
        let ratio = length(off - prevO) / (stride + o.thick * 0.3);
        let joined = mix(c0, prevC, (1.0 - smoothstep(1.6, 3.0, ratio)) * select(1.0, 0.0, o.start > 0.0 && i == 0));
        prevC = c0; prevO = off;
        let mask = below(floor(mix(c0, max(max(c0, c1), joined), w) * 32.0 + jq)) ^ below(floor(mix(c0, min(min(c0, c1), joined), w) * 32.0 + jq));
        bits |= mask;
        if (i < 2) { early |= mask; }
      }
    }
    sum += vec3f(f32(countOneBits(bits)) / 32.0, f32(countOneBits(early)) / 32.0, 1.0) * ml;
  }
  return sum.xy / max(sum.z, 1e-3);
}
`;

const UPS = /* wgsl */`
fn upsample(t: texture_2d<f32>, px: vec2f, k: f32, d: f32, tol: f32) -> vec3f {
  let g = px / k; let c = floor(g); let f = g - c; let hi = vec2i(textureDimensions(t)) - 1;
  let inv = 1.0 / (d * tol + tol);
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u);
    let v = textureLoad(t, min(vec2i(c) + o, hi), 0);
    let e = (abs(v.a) - d) * inv;
    let b = select(1.0 - f, f, o == vec2i(1));
    let w = (b.x * b.y + 0.01) / (e * e * 4.0 + 1.0);
    sum += vec4f(v.rgb * w, w);
  }
  return sum.rgb / sum.w;
}
`;

const DENOISE = /* wgsl */`
fn ld(t: texture_2d<f32>, c: vec2i) -> vec4f { return textureLoad(t, clamp(c, vec2i(0), vec2i(textureDimensions(t)) - 1), 0); }
fn denoise(t: texture_2d<f32>, c: vec2i, ax: vec2i) -> vec4f {
  let t0 = ld(t, c); let d = abs(t0.a);
  if (d >= ${fl(FAR)}) { return t0; }
  var tp = array<vec4f, 4>(ld(t, c - ax * 2), ld(t, c - ax), ld(t, c + ax), ld(t, c + ax * 2));
  var at = array<f32, 4>(-2.0, -1.0, 1.0, 2.0);
  var ka = array<f32, 4>(0.5, 1.0, 1.0, 0.5); var kc = array<f32, 4>(0.0, 0.3, 0.3, 0.0); var ks = array<f32, 4>(0.5, 0.85, 0.85, 0.5);
  let L = d - abs(tp[1].a); let R = abs(tp[2].a) - d;
  let gentle = select(R, L, abs(L) < abs(R)); let bend = abs(L - R) < d * 0.012;
  let sl = select(gentle, L, bend); let sr = select(gentle, R, bend);
  let inv = 1.0 / ((d + 1.0) * select(0.01, 0.05, t0.a < 0.0));
  let pen = smoothstep(0.05, 0.6, t0.b);
  var sum = t0.rgb; var w = vec2f(1.0);
  for (var i = 0; i < 4; i++) {
    let e = saturate(1.0 - abs(abs(tp[i].a) - d - select(sr, sl, at[i] < 0.0) * at[i]) * inv);
    let ww = vec2f(ka[i], mix(kc[i], ks[i], pen)) * e;
    sum += tp[i].rgb * ww.xyx; w += ww;
  }
  return vec4f(sum / w.xyx, t0.a);
}
`;

const head = (list) => COMMON + TAG + decl(['u:shU:ShU', ...list]);
const FS = '@fragment fn fs(i: FsIn)';

function skyBody(L, S) {
  const photo = S ? /* wgsl */`
fn photoUV(az: f32, el: f32) -> vec2f {
  let near = pow(max(cos(az - ${fl(S.map[3])}), 1e-4), 2.0) * ${fl(S.map[2])};
  let g = ${fl(S.shape[0])}; let q = mix(g, ${fl(S.shape[1])}, near);
  let e = select(q + (el - g) * (1.5707963 - q) / (1.5707963 - g), el * q / g, el < g);
  return vec2f(az / 6.2831853 + 0.5 + ${fl(S.map[0])}, (e / 3.14159265 + 0.5 - ${fl(S.map[1])}) / ${fl(1 - S.map[1])});
}
fn bicubic(st: vec2f) -> vec4f {
  let px = vec2f(${fl(1 / S.w)}, ${fl(1 / S.h)});
  let pos = st / px; let c = floor(pos - 0.5) + 0.5; let f = pos - c;
  let w0 = f * (f * (f * -0.5 + 1.0) - 0.5); let w1 = f * f * (f * 1.5 - 2.5) + 1.0; let w2 = f * (f * (f * -1.5 + 2.0) + 0.5); let w3 = f * f * (f * 0.5 - 0.5);
  let w12 = w1 + w2; let t0 = (c - 1.0) * px; let t3 = (c + 2.0) * px; let t12 = (c + w2 / w12) * px;
  let sum = textureSampleLevel(pano, wrap, vec2f(t12.x, t0.y), 0.0) * w12.x * w0.y + textureSampleLevel(pano, wrap, vec2f(t0.x, t12.y), 0.0) * w0.x * w12.y
    + textureSampleLevel(pano, wrap, t12, 0.0) * w12.x * w12.y + textureSampleLevel(pano, wrap, vec2f(t3.x, t12.y), 0.0) * w3.x * w12.y
    + textureSampleLevel(pano, wrap, vec2f(t12.x, t3.y), 0.0) * w12.x * w3.y;
  return max(sum / (w12.x * (w0.y + w12.y + w3.y) + (w0.x + w3.x) * w12.y), vec4f(0.0));
}
// The photograph's clouds carried onto the graded air (features/hdri/dome.ts).
fn clouds(d: vec3f, a: vec3f) -> vec4f {
  let t4 = bicubic(photoUV(atan2(d.z, d.x + 1e-6), asin(clamp(d.y, 0.004, 1.0)))); let t = t4.rgb;
  let deep = smoothstep(0.03, 0.3, d.y);
  let r = max(t4.a, 0.05); let l = max(lum(t), 1e-5); let la = max(lum(a), 1e-5);
  let q = clamp(l / r, 0.25, 20.0); let tone = max(a / la, vec3f(0.0));
  let full = max(${fl(S.clear[1])} * pow(${fl(S.clear[0])} / r, 0.45), 0.4);
  let lit = smoothstep(0.8, 2.5, q);
  let blue = smoothstep(full * 0.2, full, (t.b - t.r) / l) * (1.0 - smoothstep(1.4, 3.2, q)) * mix(0.5, 1.0, smoothstep(0.5, 0.85, q));
  let white = mix(mix(vec3f(1.0), ${v3(S.warm)}, lit * 0.7), clamp(t / l, vec3f(0.8), vec3f(1.3)), 0.2);
  let p = pow(q, ${fl(S.shape[3])}); let over = max(p - 1.0, 0.0); let under = min(p - 1.0, 0.0);
  let lifted = (over + under * 0.5 + 1.0) * mix(1.0, mix(0.97, 0.85, lit), deep);
  let level = mix(lifted, max(over - 0.04, 0.0) * 0.65 + under * 0.15 + 1.0, blue);
  let shade = mix(0.35, 0.05, lit);
  let hue = mix(white, tone, max(min(mix(shade, 1.0, blue), pow(max(level, 1.0), -1.7)), shade));
  let col = hue * la * level; let lc = max(lum(col), 1e-5); let ex = max(lc - 0.7, 0.0);
  return vec4f(col * ((min(lc, 0.7) + ex / (ex / 0.9 + 1.0)) / lc), mix(smoothstep(0.3, 0.8, blue), ${fl(S.open)}, smoothstep(0.95, 0.97, saturate(dot(d, SUN)))));
}` : /* wgsl */`
// Without the photographed sky: a flat layer of fair-weather cumulus.
fn clouds(d: vec3f, a: vec3f) -> vec4f {
  let t = 2.0 / (sqrt(d.y * d.y + 0.02) + d.y); let p = d.xz * t * 0.12;
  let lod = clamp(log2(t * 0.6), 0.0, 6.0);
  let broad = textureSampleLevel(noiseT, rep, p * 0.21 + 0.37, 2.5).b;
  let cov = saturate(0.4 + (broad - 0.5) * 0.43);
  let s = textureSampleLevel(noiseT, rep, p, lod);
  let col = saturate((s.r * 0.7 + s.g * 0.3 - ((1.0 - cov) * 1.05 + 0.03)) / 0.4);
  let s2 = textureSampleLevel(noiseT, rep, p + SUNAZ * 0.03, lod).r;
  let lit = exp(-max(s2 - s.r + 0.15, 0.0) * 6.0);
  let c = ${v3(K.cloudAmb)} * 1.1 + ${v3(K.cloudSun)} * (lit * 0.7 + 0.2);
  let al = saturate(col * 3.0) * smoothstep(0.0, 0.05, d.y);
  return vec4f(mix(a, mix(c, a, exp(d.y * -9.0) * 0.7), al), 1.0 - al);
}`;
  return photo + /* wgsl */`
fn sunDisc(d: vec3f) -> vec3f {
  let cs = dot(d, SUN);
  if (cs < 0.994) { return vec3f(0.0); }
  let ang = sqrt(max((1.0 - cs) * 2.0, 0.0)); let r = ang / 0.0075; let aa = max(shU.eye.w / 0.0075, 0.02);
  let disc = saturate((1.0 - r) / (aa * 1.2) + 0.5);
  let limb = pow(vec3f(max(sqrt(saturate(1.0 - r * r)), 0.02)), vec3f(0.4, 0.5, 0.65));
  let glare = 1.0 / pow(r + 0.3, 2.4) * (1.0 - smoothstep(0.03, 0.1, ang)) * smoothstep(0.0, 0.01, d.y);
  return ${v3(L.disc)} * limb * disc * smoothstep(-0.004, 0.004, d.y) + ${v3(L.aureole)} * glare * (1.0 - disc * 0.8);
}
fn dome(d: vec3f) -> vec3f {
  let a = air(normalize(vec3f(d.x, max(d.y, 0.001), d.z))); let tint = fogTint(d);
  var behind = a; var col = a;
  if (d.y > 0.0) {
    let c = clouds(d, a);
    behind = mix(a, c.rgb, smoothstep(0.0, 0.07, d.y));
    col = behind + sunDisc(d) * c.a;
  }
  col = mix(col, mix(behind, tint, 0.35), skyFog(d));
  col = mix(col, tint, (1.0 - smoothstep(0.0, 0.012, d.y)) * 0.6);
  return mix(col, mix(tint, FOG * vec3f(0.62, 0.62, 0.6), 0.6), 1.0 - smoothstep(-0.2, 0.0, d.y));
}`;
}

const TAPS = [[0, 0.5, 0.8], [0, -0.5, 0.8], [0, 1, 0.4], [0, -1, 0.4], [0.85, 0, 0.6], [-0.85, 0, 0.6], [0.6, 0.55, 0.45], [-0.6, 0.55, 0.45], [0.6, -0.55, 0.45], [-0.6, -0.55, 0.45]];
const SSR = /* wgsl */`
fn pick(c: vec2i) -> vec2i {
  let hi = vec2i(shU.size.xy) - 1; let a = min(c * 2, hi); let b = min(a + 1, hi);
  let ta = shRead(textureLoad(colT, a, 0).rgb, a); let tb = shRead(textureLoad(colT, b, 0).rgb, b);
  return select(a, b, tb.glossy && (!ta.glossy || tb.rough + 0.12 < ta.rough));
}`;

export function buildScreen(G, L, R) {
  const skyList = ['t:skyT', 's:lin', ...(R.pano ? ['t:pano', 's:wrap'] : ['t:noiseT', 's:rep'])];
  const skyRes = [R.env.sky, G.lin, ...(R.pano ? [R.pano, G.wrapU] : [R.env.noise, G.rep])];
  const sky = skyWGSL(L.sun, L.fog, L.fogSun) + skyBody(L, R.pano ? R.skyMeta : null);
  const gi = ['A:shCsm', 'c:shCmp', 'a:shGi', 's:shLin'];
  const giRes = [R.csm, R.cmp, R.gi, G.lin];

  const wide = G.pass('ao-wide', head(['d:depthT', 't:colT', ...gi]) + SCREEN + SHADOW_COMMON + AO + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let px = c * 4; let st = uvOf(px); let d = zAt(px);
  if (d >= ${fl(FAR)}) { return vec4f(1.0, 0.0, 0.0, min(d, 1000.0)); }
  let tag = shRead(textureLoad(colT, px, 0).rgb, px);
  if (tag.kind == SH_UNLIT) { return vec4f(1.0, 0.0, 0.0, d); }
  let p = vpos(st, d); let V = normalize(-p); let n = faceOut(vnorm(px, p), V);
  let r = 5.0 * mix(1.0, 1.8, smoothstep(30.0, 120.0, d));
  let occ = bitmask(st, p, n, V, pattern(vec2f(c)), Reach(r, r * 0.2, 1.2, 2, shU.size.y / 1080.0 * 600.0, 4.0, 0.04, true, 0.5, 0.8, 0.6)).x;
  var gain = 0.85 * 1.1 * select(1.0, 0.65, tag.kind == SH_LEAF);
  let wn = dirW(n); let wp = toW(p); let xz = wp.xz + wn.xz * 1.2; let g = (xz - shU.gi.xy) * shU.gi.zw; let fade = shGiFade(xz, g);
  if (fade > 0.0) {
    let s = shGiAt(0, g); let q = shGiAt(1, g); let k = shFall(saturate((wp.y - q.x) / max(q.y, 1.0)), q.zw); let f = saturate(dot(wn.xz, wn.xz));
    gain *= mix(0.45, 1.0, 1.0 - min(s.x * (1.0 - f) * k.x + max(s.y * f + dot(s.zw, wn.xz), 0.0) * k.y, 0.95) * fade);
  }
  return vec4f(1.0 - occ * gain, 0.0, 0.0, d);
}`, ['rgba16float']);

  const near = G.pass('ao-near', head(['d:depthT', 't:colT']) + SCREEN + AO + /* wgsl */`
fn contact(st: vec2f, p: vec3f, d: f32, plane: vec3f, blades: f32, jr: f32, L: vec3f) -> vec2f {
  let mpp = d * shU.eye.w; let res = shU.size.y / 1080.0;
  var len = (${fl(L.rayLen)} + d * 0.03) * mix(1.0, 0.6, blades);
  len *= min(1.0, res * 288.0 / max(length((toUV(p + L * len) - st) * shU.size.xy), 1.0));
  let bias = mpp * 1.5 + mix(0.005, 0.025, blades);
  let o = p + plane * bias; let slab = d * 0.008 + 0.14;
  let pr = shU.proj.xy * vec2f(0.5, -0.5);
  let o0 = o.xy * pr; let o1 = L.xy * pr; let h0 = dot(o, plane); let h1 = dot(L, plane);
  var hit = 0.0; var at = 1.0; var prev = 0.0;
  for (var k = 0; k < 16; k++) {
    let fi = f32(k); let f0 = (fi + mix(0.5, jr, saturate(fi * 0.5))) / 16.0; let f = f0 * (f0 * 0.7 + 0.3);
    let t = len * f + mpp * 1.5; let zq = -(o.z + L.z * t); let iz = 1.0 / max(zq, 1e-3);
    let s = (o0 + o1 * t) * iz + 0.5; let e = min(s, 1.0 - s); let rim = min(e.x, e.y);
    if (zq < 0.1 || rim < 0.0) { break; }
    let zs = zUV(s); let gap = zq - zs;
    if (gap > 0.0) {
      let back = slab + (t - prev) * abs(L.z) + t * 0.2; let low = bias * 0.6 + t * 0.02;
      let up = (h0 + h1 * t) * (zs * iz) - h0 + bias;
      let cov = saturate(gap / low) * saturate((back - gap) / (back * 0.4 + t * 0.1) + 1.0) * saturate((up - low) / low) * saturate(rim * 25.0) * (1.0 - smoothstep(0.4, 1.0, f));
      if (cov > hit) { hit = cov; at = f; }
    }
    prev = t;
    if (hit > 0.95) { break; }
  }
  return vec2f(hit, at);
}
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let px = c * 2; let st = uvOf(px); let d = zAt(px);
  if (d >= ${fl(FAR)}) { return vec4f(1.0, 0.0, 1.0, min(d, 1000.0)); }
  let tag = shRead(textureLoad(colT, px, 0).rgb, px);
  if (tag.kind == SH_UNLIT) { return vec4f(1.0, 0.0, 1.0, d); }
  let p = vpos(st, d); let V = normalize(-p);
  let leaf = tag.kind == SH_LEAF; let blades = select(0.0, 1.0, tag.kind == SH_TURF); let soft = select(blades, 1.0, leaf);
  var n = faceOut(vnorm(px, p), V);
  if (leaf) { n = normalize(mix(n, dirV(vec3f(0.0, 1.0, 0.0)) + V, 0.7)); }
  let j = pattern(vec2f(c));
  let r = 1.2 * mix(1.0, 2.2, smoothstep(12.0, 80.0, d));
  let o = bitmask(st, p, n, V, j, Reach(r, r * 0.3 * mix(1.0, 0.4, soft), 0.8, select(2, 1, leaf), shU.size.y / 1080.0 * 180.0, 1.5, 0.0, false, 1.0, 0.75, 1.0));
  var out = vec4f(1.0 - min(max(o.x * 1.15, o.y * 1.25), 0.95) * mix(1.0, select(0.4, 0.5, leaf), soft), 0.0, 1.0, select(d, -d, soft > 0.5));
  let L = dirV(shU.sun.xyz); let ndl = dot(n, L);
  if (shU.light.w > 0.5 && d < 55.0 && ndl > 0.04 && tag.sun > 0.03 && !leaf) {
    let h = contact(st, p, d, n, blades, j.y, L);
    out.y = h.x * (1.0 - smoothstep(35.75, 55.0, d)) * smoothstep(0.04, 0.16, ndl) * mix(1.0, 0.6, blades); out.z = h.y;
  }
  return out;
}`, ['rgba16float']);

  const across = G.pass('ao-across', COMMON + decl(['u:shU:ShU', 't:src']) + DENOISE + `${FS} -> @location(0) vec4f { return denoise(src, vec2i(i.pos.xy), vec2i(1, 0)); }`, ['rgba16float']);
  const blur2 = G.pass('ao-wide-blur', COMMON + decl(['u:shU:ShU', 't:src']) + DENOISE + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let t0 = ld(src, c); let d = t0.a;
  if (d >= ${fl(FAR)}) { return t0; }
  let L = d - ld(src, c - vec2i(1, 0)).a; let R = ld(src, c + vec2i(1, 0)).a - d; let T = d - ld(src, c - vec2i(0, 1)).a; let B = ld(src, c + vec2i(0, 1)).a - d;
  let gx = select(R, L, abs(L) < abs(R)); let gy = select(B, T, abs(T) < abs(B));
  let bx = abs(L - R) < d * 0.024; let by = abs(T - B) < d * 0.024;
  let inv = 1.0 / ((d + 1.0) * 0.03); var sum = vec2f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let t = ld(src, c + vec2i(x, y));
    let ex = select(select(gx, select(R, L, x < 0), bx), 0.0, x == 0) * f32(x); let ey = select(select(gy, select(B, T, y < 0), by), 0.0, y == 0) * f32(y);
    let e = saturate(1.0 - abs(t.a - d - ex - ey) * inv) * select(1.0, 0.5, abs(x) == 2) * select(1.0, 0.5, abs(y) == 2);
    sum += vec2f(t.x * e, e);
  } }
  return vec4f(sum.x / sum.y, 0.0, 0.0, d);
}`, ['rgba16float']);

  const resolve = G.pass('ao-resolve', head(['d:depthT', 't:colT', 't:src', 't:wideT', ...gi]) + SCREEN + SHADOW_COMMON + DENOISE + UPS + /* wgsl */`
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let o = denoise(src, c, vec2i(0, 1)); let d = abs(o.a);
  if (d >= ${fl(FAR)}) { return vec4f(1.0, 1.0, 1.0, o.a); }
  let px = c * 2; let o1 = 1.0 - o.x; let o2 = 1.0 - upsample(wideT, vec2f(px), 4.0, d, 0.06).x;
  let both = min(max(o1, o2) + min(o1, o2) * 0.6, 0.95);
  let vis = mix(pow(1.0 - both, ${fl(1.7 * 1.4)}), 1.0, smoothstep(${fl(FAR * 0.65)}, ${fl(FAR)}, d));
  if (vis >= 0.998 && o.y <= 0.002) { return vec4f(1.0, 1.0, 1.0, o.a); }
  let v = max(vis, 0.02);
  let col = max(textureLoad(colT, px, 0).rgb, vec3f(0.0));
  let tag = shRead(col, px);
  let p = vpos(uvOf(px), d); let V = normalize(-p); let n = vnorm(px, p);
  let rel = dirW(p); let veil = smoothstep(0.35, 0.92, shThrough(rel, length(rel)));
  let sunE = shLum(shU.light.rgb) / SH_PI; let ambE = shLum(shU.amb.rgb);
  var sun = tag.sun;
  if (!tag.ok) { let e = sunE * saturate(dot(dirW(n), shU.sun.xyz)) * shVis(toW(p) + dirW(n) * 0.05, d); sun = e / (e + ambE); }
  // No albedo is stored: read it back from the light that left the surface.
  let alb = saturate(col / (sunE * max(dot(dirW(n), shU.sun.xyz), 0.2) * sun + ambE * (1.0 - sun)));
  var k = shBounce(v, alb * 0.85);
  if (tag.glossy) { k = mix(k, vec3f(mix(shSpecOcc(saturate(dot(n, V)), v, tag.rough), v, 0.4)), saturate(tag.spec * 2.0)); }
  k = min(k, vec3f(1.0));
  let lost = ((1.0 - sun) * (1.0 - k) + sun * saturate(o.y)) * veil;
  return vec4f(1.0 - saturate(lost), o.a);
}`, ['rgba16float']);

  // ---- reflections
  const source = G.pass('ssr-source', head(['d:depthT', 't:colT', 's:lin']) + SCREEN + /* wgsl */`
${FS} -> @location(0) vec4f {
  let v = clamp(textureSampleLevel(colT, lin, i.uv, 0.0).rgb, vec3f(0.0), vec3f(96.0)); let l = shLum(v); let over = max(l - 12.0, 0.0);
  let geo = step(zUV(i.uv), 5000.0);
  return vec4f(v * ((min(l, 12.0) + over / (over / 12.0 + 1.0)) / max(l, 1e-4)) * geo, geo);
}`, ['rgba16float']);
  const down = G.pass('down', decl(['t:src', 's:lin']) + `${FS} -> @location(0) vec4f { return textureSampleLevel(src, lin, i.uv, 0.0); }`, ['rgba16float']);

  const trace = G.pass('ssr-trace', head(['d:depthT', 't:colT', 't:srcT', 's:lin', 'b:envT']) + SCREEN + SSR + /* wgsl */`
fn thick(z: f32) -> f32 { return 0.7 + z * 0.04; }
${FS} -> @location(0) vec4f {
  let px = pick(vec2i(i.pos.xy)); let tag = shRead(textureLoad(colT, px, 0).rgb, px);
  if (!tag.glossy) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let d = zAt(px);
  if (d >= 240.0) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let p = vpos(uvOf(px), d); let I = normalize(p);
  // Depth normals of curved bodies are faceted; average a few neighbours on the same surface.
  var n = vnorm(px, p); var acc = n;
  for (var k = 0; k < 4; k++) {
    let q = px + vec2i(select(-3, 3, (k & 1) == 1), select(-3, 3, k > 1)); let zq = zAt(q);
    let m = vnorm(q, vpos(uvOf(q), zq));
    acc += m * smoothstep(0.85, 0.96, dot(m, n)) * step(abs(zq - d), d * 0.05);
  }
  n = faceOut(normalize(acc), -I);
  let spread = tag.rough * tag.rough * 0.6;
  var out = vec4f(0.0, 0.0, 0.0, min(spread * 0.25, 0.08));
  let R = reflect(I, n); let ahead = 1.0 - smoothstep(0.2, 0.8, R.z);
  if (ahead <= 0.01) { return out; }
  let o = p + n * (d * 0.003 + 0.01);
  let len = select(320.0, min(320.0, (-o.z - 0.15) / max(R.z, 1e-3)), R.z > 1e-3);
  let e = o + R * max(len, 0.0);
  let a = toUV(o); let full = toUV(e) - a;
  let ex = select(a, 1.0 - a, full > vec2f(0.0)) / max(abs(full), vec2f(1e-6));
  let cl = saturate(min(ex.x, ex.y)); let seg = full * cl;
  let w0 = 1.0 / -o.z; let dw = (1.0 / -e.z - w0) * cl;
  let ext = abs(seg * shU.size.xy); let pix = 1.0 / max(max(ext.x, ext.y), 1.0);
  let first = min(pix * 2.5, 0.25); let reachPx = shU.size.y * 1.15;
  var prevT = 0.0; var front = true; var hitT = -1.0; var hitZ = 0.0; var tries = 0;
  for (var k = 0; k < 44; k++) {
    let f = f32(k + 1) / 44.0; let t = min(f * (f * 0.8 + 0.2) * reachPx * pix + first, 1.0);
    let z = 1.0 / (w0 + dw * t); let zs = zUV(a + seg * t);
    if (z > zs && zs < 5000.0 && (front || z - zs < thick(zs))) {
      var lo = prevT; var hi = t; var hz = zs;
      for (var b = 0; b < 5; b++) {
        let m = (lo + hi) * 0.5; let zm = zUV(a + seg * m);
        if (1.0 / (w0 + dw * m) > zm) { hi = m; hz = zm; } else { lo = m; }
      }
      let slope = min(abs(zUV(a + seg * (hi + pix * 2.0)) - hz) * max((hi - lo) / pix, 1.0) * 0.75, thick(zs) * 3.0);
      if (1.0 / (w0 + dw * hi) - hz < thick(hz) + slope) { hitT = hi; hitZ = hz; break; }
      tries++; if (tries > 3) { break; }
    }
    prevT = t; front = z <= zs;
    if (t >= 1.0) { break; }
  }
  if (hitT < 0.0) { return out; }
  let q = a + seg * hitT; let hp = vpos(q, hitZ); let trav = length(vpos(q, 1.0 / (w0 + dw * hitT)) - o);
  let hn = vnorm(vec2i(q * shU.size.xy), hp);
  let edge = min(q, 1.0 - q); let lift = dot(hp - p, n);
  let low = trav * 0.05 + hitZ * shU.eye.w * 2.0;
  let conf = (1.0 - smoothstep(0.05, 0.3, dot(hn, R))) * ahead * smoothstep(-0.02, 0.05, dot(hn, -normalize(hp)))
    * (1.0 - smoothstep(0.93, 0.99, dot(hn, n)) * (1.0 - smoothstep(low * 0.5, low, lift)))
    * smoothstep(0.0, 0.1, edge.x) * smoothstep(0.0, 0.12, edge.y) * (1.0 - smoothstep(224.0, 320.0, trav)) * smoothstep(d * 0.001, d * 0.006 + 0.01, lift);
  if (conf <= 0.001) { return out; }
  let radius = min(spread * trav / (d + trav) * shU.proj.y * 0.5, 0.08);
  let foot = max(radius * mix(0.25, 0.7, saturate(-dot(n, I))) * shU.size.y * 0.5, 1.6);
  let got = textureSampleLevel(srcT, lin, q, min(log2(foot), 5.0));
  let r2 = tag.rough * tag.rough;
  let E = textureSampleLevel(envT, lin, dirW(normalize(mix(R, n, r2 * r2))), tag.rough * ${fl(ENV_MIPS - 1)}).rgb * 0.8;
  return vec4f((got.rgb / max(got.a, 0.15) - E) * conf, radius);
}`, ['rgba16float']);
  const wideS = G.pass('ssr-wide', decl(['t:src']) + /* wgsl */`
${FS} -> @location(0) vec4f {
  var s = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let v = textureLoad(src, min(vec2i(i.pos.xy) * 2 + vec2i(k & 1, k >> 1u), vec2i(textureDimensions(src)) - 1), 0);
    if (v.a >= 0.0) { s += vec4f(v.rgb, 1.0) * 0.25; }
  }
  return s;
}`, ['rgba16float']);
  const filter = G.pass('ssr-filter', head(['d:depthT', 't:colT', 't:traced', 't:wideT', 's:lin']) + SCREEN + SSR + /* wgsl */`
const TAPS = array<vec3f, 10>(${TAPS.map(v3).join(', ')});
${FS} -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let c0 = textureLoad(traced, c, 0);
  if (c0.a < 0.0) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let px = pick(c); let d = zAt(px); let dim = vec2i(textureDimensions(traced)) - 1;
  var acc = vec4f(c0.rgb, c0.a) * 2.0; var ws = 2.0;
  var nb = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  for (var k = 0; k < 4; k++) { let v = textureLoad(traced, clamp(c + nb[k], vec2i(0), dim), 0); if (v.a >= 0.0) { acc += v; ws += 1.0; } }
  acc /= ws;
  var res = mix(c0.rgb, acc.rgb, 0.75);
  let quarter = 4.0 * shU.size.w; let rq = acc.a / quarter;
  if (rq > 0.4) {
    let n = vnorm(px, vpos(uvOf(px), d)); let ax = n.xy + vec2f(1e-4, 0.0); let tilt = length(ax);
    let along = ax / tilt * vec2f(1.0, -1.0); let across = vec2f(-along.y, along.x);
    let g = pow(saturate(tilt), 4.0);
    let ar = min(acc.a * (g * 1.3 + 0.9), 0.144); let cr = max(acc.a * (1.0 - g * 0.5) * 0.9, ar * 0.3);
    let asp = vec2f(shU.size.y * shU.size.z, 1.0);
    let lod = min(log2(max(max(cr * 1.1, ar * 0.6) / quarter, 1.0)), 5.0);
    var s = textureSampleLevel(wideT, lin, i.uv, lod);
    for (var k = 0; k < 10; k++) { s += textureSampleLevel(wideT, lin, i.uv + (across * cr * TAPS[k].x + along * ar * TAPS[k].y) * asp, lod) * TAPS[k].z; }
    res = mix(res, s.rgb / max(s.a, 1e-3), smoothstep(0.4, 1.6, rq));
  }
  return vec4f(res, d);
}`, ['rgba16float']);

  const comp = G.pass('composite', head(['d:depthT', 't:colT', 't:aoT', 't:ssrT', ...skyList]) + SCREEN + UPS + sky + /* wgsl */`
${FS} -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let raw = textureLoad(depthT, px, 0);
  if (raw >= 1.0) { return vec4f(dome(normalize(dirW(vpos(i.uv, 1.0)))), 1.0); }
  let d = linZ(raw); let src = textureLoad(colT, px, 0).rgb; var col = max(src, vec3f(0.0));
  if (shU.post.w == 2.0) { let t = shRead(src, px); return vec4f(select(vec3f(t.sun, f32(t.kind) * 0.3, 0.1), vec3f(1.0, 0.0, 0.0), !t.ok) * 0.5 + select(vec3f(0.0), vec3f(0.0, 0.0, 0.5), t.glossy), 1.0); }
  if (shU.post.w == 3.0) { col = vec3f(0.1); }
  if (shU.misc.z > 0.5 && d < ${fl(FAR)}) {
    let k = upsample(aoT, vec2f(px), 2.0, d, 0.03);
    if (shU.post.w == 1.0) { return vec4f(k * 0.5, 1.0); }
    if (shU.post.w != 3.0) { col *= k; }
  }
  if (shU.misc.w > 0.5 && d < 240.0) {
    let tag = shRead(src, px);
    if (tag.glossy) {
      let hc = vec2f(px) * 0.5 - 0.25; let h0 = floor(hc); let f = hc - h0; let hi = vec2i(textureDimensions(ssrT)) - 1;
      var s = vec4f(0.0);
      for (var k = 0; k < 4; k++) {
        let o = vec2i(k & 1, k >> 1u); let v = textureLoad(ssrT, clamp(vec2i(h0) + o, vec2i(0), hi), 0);
        let b = select(1.0 - f, f, o == vec2i(1));
        let w = b.x * b.y * step(0.0, v.a) * max(saturate(1.0 - abs(v.a - d) / (d * 0.03 + 0.03)), 0.03);
        s += vec4f(v.rgb * w, w);
      }
      col = max(col + s.rgb / max(s.w, 1e-5) * tag.spec, vec3f(0.0));
    }
  }
  return vec4f(col, 1.0);
}`, ['rgba16float']);

  // Sky alone, drawn in place where nothing else is composited.
  const only = G.pass('sky', head(skyList) + sky + /* wgsl */`
@vertex fn vsFar(@builtin(vertex_index) i: u32) -> FsIn {
  let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0;
  return FsIn(vec4f(p * 2.0 - 1.0, 1.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
${FS} -> @location(0) vec4f {
  let v = vec3f((i.uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy, -1.0);
  return vec4f(dome(normalize((shU.toWorld * vec4f(v, 0.0)).xyz)), 1.0);
}`, ['rgba16float'], { vertex: { entryPoint: 'vsFar' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' } });

  const chain = (t) => Array.from({ length: t.mips - 1 }, (_, m) => G.draw(down, t.level(m + 1), [t.level(m), G.lin]));
  const mips = (w, h) => Math.max(1, Math.min(6, Math.floor(Math.log2(Math.max(2, Math.min(w, h))))));

  return (w, h, color, depth, out) => {
    const u = R.ubuf, T = (n, k, m = 1) => G.tex(n, w / k, h / k, 'rgba16float', { mips: m });
    const a0 = T('ao0', 2), a1 = T('ao1', 2), a2 = T('ao2', 2), w0 = T('w0', 4), w1 = T('w1', 4);
    const ao = [G.draw(wide, w0, [u, depth, color, null, null, ...giRes.slice(2)]), G.draw(near, a0, [u, depth, color]), G.draw(blur2, w1, [null, w0]), G.draw(across, a1, [null, a0]), G.draw(resolve, a2, [u, depth, color, a1, w1, ...giRes.slice(0, 2)])];
    const src = T('ssr-src', 2, mips(w / 2, h / 2)), tr = T('ssr', 2), wd = T('ssr-wide', 4, mips(w / 4, h / 4)), fl_ = T('ssr-out', 2);
    const ssr = [G.draw(source, src.level(0), [u, depth, color, G.lin]), ...chain(src), G.draw(trace, tr, [u, depth, color, src, G.lin, R.env.cube]),
      G.draw(wideS, wd.level(0), [tr]), ...chain(wd), G.draw(filter, fl_, [u, depth, color, tr, wd, G.lin])];
    const mix = G.draw(comp, out, [u, depth, color, a2, fl_, ...skyRes]);
    const skyOnly = G.draw(only, color, [u, ...skyRes], { load: true, depth: { view: depth.view, depthReadOnly: true } });
    return { ao, ssr, mix, skyOnly };
  };
}
