// Shaders of r-env-sky.
import { fl, v3 } from '../shade-gpu.js';

const v2 = (a, b) => `vec2f(${fl(a)}, ${fl(b)})`;

export const BLOCK = /* wgsl */`
struct EsU {
  sun: vec4f,    // xyz, w share of the live sky
  moon: vec4f,   // xyz, w visibility
  key: vec4f,    // slice of the table, slices
  tint: vec4f,   // rgb gain on the table, w share of its gradient kept
  lit: vec4f,    // light on cloud tops, w extra cover
  shade: vec4f,  // light in cloud bases, w opacity of the layer
  nightZ: vec4f, // w stars
  nightH: vec4f, // w forward scattering
  disc: vec4f,   // w glare
  deck: vec4f,   // rgb, w cover
  deckHi: vec4f, // rgb toward the sun, w contrast
  fog: vec4f,    // rgb, w amount
  env: vec4f,    // rgb gain into the cube, w drift of the deck
  ground: vec4f, // w share of the live cube
  air: vec4f,    // gain into the air table, w exposure expected
  flash: vec4f,  // xyz direction, w strength
  more: vec4f,   // x share of exposure offset, y moon halo, z moon lights clouds, w turn of the stars
  band: vec4f,   // warm light rising from the horizon toward the sun, w how far clouds sink into the sky
  heavy: vec4f,  // x weight of the deck, y chroma kept overhead, z share of the graded day sky, w its slice of the table
  dayK: vec4f,   // gain on graded open sky, w how faint clouds are at night
  dayC: vec4f,   // gain on graded cloud
  glow: vec4f,   // light a low sun scatters through the haze, w how far it pales the sky
};
fn esLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn esUV(d: vec3f) -> vec2f { return vec2f(fract(atan2(d.z, d.x + 1e-7) / 6.2831853), 1.0 - asin(saturate(d.y)) / 1.5707963); }
fn esDir(uv: vec2f) -> vec3f { let a = uv.x * 6.2831853; let e = (1.0 - uv.y) * 1.5707963; return vec3f(cos(e) * cos(a), sin(e), cos(e) * sin(a)); }
`;

/**
 * Reads r-sky's panorama in either layout: one image with wrapped margins and rows crowded toward the horizon
 * (`pano`), or the older atlas of a sharp window over a coarser image, of which `low` loads only the latter.
 */
export function atlasWGSL(M, low) {
  const dec = (x) => `${fl(M.code[0])} * (exp2(${x} * ${fl(M.code[1])}) - 1.0)`;
  if (M.pano) {
    const edge = M.pano.pad / M.w, lean = M.pano.lean ?? 0;
    return /* wgsl */`
fn esWhole(uv: vec2f) -> vec3f {
  let e = 1.0 - uv.y;
  return ${dec(`textureSampleLevel(esAtlas, esLin, vec2f(${fl(edge)} + uv.x * ${fl(1 - 2 * edge)}, 1.0 - e * (${fl(1 / (1 - lean))} - ${fl(lean / (1 - lean))} * e * e)), 0.0).rgb`)};
}
fn esFine(uv: vec2f) -> vec3f { return esWhole(uv); }`;
  }
  const B = low ? { ...M.base, x: 0, y: 0 } : M.base, size = low ? v2(B.w, B.h) : v2(M.w, M.h), D = M.detail;
  const whole = `textureSampleLevel(esAtlas, esLin, (${v2(B.x, B.y)} + uv * ${v2(B.w, B.h)}) / ${size}, 0.0).rgb`;
  return /* wgsl */`
fn esWhole(uv: vec2f) -> vec3f { return ${dec(whole)}; }
fn esFine(uv: vec2f) -> vec3f {
${low ? `  return esWhole(uv);` : `  let w = vec2f((uv.x - 0.5) / ${fl(D.span)} + 0.5, 1.0 - (1.0 - uv.y) / ${fl(D.top)});
  let rim = min(min(w.x, 1.0 - w.x) * 2.0, w.y);
  var c: vec3f;
  if (rim > 0.0) {
    c = textureSampleLevel(esAtlas, esLin, (${v2(D.x, D.y)} + w * ${v2(D.w, D.h)}) / ${size}, 0.0).rgb;
    if (rim < 0.06) { c = mix(${whole}, c, rim / 0.06); }
  } else { c = ${whole}; }
  return ${dec('c')};`}
}`;
}

const FS = '@fragment fn fs(i: FsIn) -> @location(0) vec4f';

/** Once at load: blueness of open sky by direction, and the broad shape of the clouds. */
export const refWGSL = (M, low) => BLOCK + /* wgsl */`
@group(0) @binding(0) var esAtlas: texture_2d<f32>; @group(0) @binding(1) var esLin: sampler;
${atlasWGSL(M, low)}
${FS} {
  var top = 0.0; var sum = 0.0; var n = 0.0; var lo = 9.0;
  for (var k = 0; k < 48; k++) {
    let f = f32(k); let o = vec2f(fract(f * 0.618) - 0.5, fract(f * 0.382 + 0.1) - 0.5);
    let c = esWhole(vec2f(fract(i.uv.x + o.x * 0.5), clamp(i.uv.y + o.y * 0.06, 0.01, 0.995)));
    let l = max(esLum(c), 1e-3); let b = (c.b - c.r) / l;
    top = max(top, b); lo = min(lo, l); sum += b; n += 1.0;
  }
  return vec4f(max(top, 0.3), lo, sum / n, 1.0);
}`;

/** Splits the baked sky into cloud cover and cloud brightness. */
const splitWGSL = (M) => M.split ? `${M.split}
fn esSplit(c: vec3f, d: vec3f, uv: vec2f) -> vec2f { return daySplit(c, d, textureSampleLevel(esRef, esWrap, uv, 0.0).xy); }` : /* wgsl */`
fn esSplit(c: vec3f, d: vec3f, uv: vec2f) -> vec2f {
  let r = textureSampleLevel(esRef, esWrap, uv, 0.0);
  let l = max(esLum(c), 1e-3); let b = (c.b - c.r) / l;
  // Open sky pales around the baked 15:45 sun.
  let g = dot(d, ${v3(M.sun)}); let pale = smoothstep(0.6, 0.97, g) * smoothstep(0.1, 0.3, d.y);
  let x = 1.0 - b / (r.x * (1.0 - 0.5 * pale));
  var cover = smoothstep(0.22, 0.68, x) * (1.0 - smoothstep(0.96, 0.99, g));
  cover *= smoothstep(0.004, 0.04, d.y);
  return vec2f(cover, l / mix(0.62, max(r.y * 2.6, 0.4), 0.35));
}`;

/** Broad cloud cover and brightness, for the cube, the air table and finding edges. */
export const broadWGSL = (M, low) => BLOCK + /* wgsl */`
@group(0) @binding(0) var esAtlas: texture_2d<f32>; @group(0) @binding(1) var esLin: sampler;
@group(0) @binding(2) var esRef: texture_2d<f32>; @group(0) @binding(3) var esWrap: sampler;
${atlasWGSL(M, low)}
${splitWGSL(M)}
${FS} {
  var s = vec2f(0.0);
  for (var k = 0; k < 9; k++) {
    let uv = vec2f(fract(i.uv.x + f32(k % 3 - 1) / 768.0), clamp(i.uv.y + f32(k / 3 - 1) / 192.0, 0.0, 1.0));
    let q = esSplit(esWhole(uv), esDir(uv), uv); s += vec2f(q.x, q.x * q.y);
  }
  return vec4f(s / 9.0, 0.0, 1.0);
}`;

/**
 * The daytime sky as the daylight grade draws r-sky's panorama, carried to other hours by how far the physical sky
 * and the light on clouds have moved since 15:45. `day` is that grade's WGSL, turning `c` toward `d` into what is shown.
 */
const dayWGSL = (M, day) => /* wgsl */`
fn esGraded(c0: vec3f, d: vec3f) -> vec3f {
  var c = c0;
  ${day}
}
fn esDay(d: vec3f, uv: vec2f, q: vec2f) -> vec4f {
  let home = ${v3(M.sun)};
  let was = max(esTable(d, home, esU.heavy.w), vec3f(1e-3));
  let now = max(esTable(d, esU.sun.xyz, esU.key.x), vec3f(1e-3));
  let lw = esLum(was); let ln = esLum(now);
  // Eased, so that the glow the bake holds around its sun leaves no dark patch once the sun has moved on.
  let r = clamp((now / ln) / (was / lw), vec3f(0.9), vec3f(1.1)) * pow(clamp(ln / lw, 0.7, 1.8), 0.35);
  let cover = q.x * esU.shade.w;
  var c = esGlow(esGraded(esFine(uv), d) * mix(r * esU.dayK.rgb, esU.dayC.rgb, cover), d, 1.0 - 0.55 * cover);
  if (esU.lit.w > 0.001) {
    let uv2 = vec2f(fract(1.37 - uv.x), uv.y); let d2 = esDir(uv2); let c2 = esWhole(uv2);
    let k = esU.lit.w * esSplit(c2, d2, uv2).x * (1.0 - cover);
    if (k > 0.002) { c = mix(c, esGraded(c2, d2) * esU.dayC.rgb * 0.9, k); }
    return vec4f(c, cover + k);
  }
  return vec4f(c, cover);
}`;

/** The live sky. Needs esU, esTab, esRef, esBroad, esDeckT, esLin, esWrap, esRep. */
export const skyWGSL = (M, low, day = null) => /* wgsl */`
${atlasWGSL(M, low)}
${splitWGSL(M)}
fn esTable(d: vec3f, sun: vec3f, key: f32) -> vec3f {
  let hz = normalize(d.xz + vec2f(1e-5, 0.0)); let sz = normalize(sun.xz + vec2f(1e-5, 0.0));
  let az = sqrt(acos(clamp(dot(hz, sz), -1.0, 1.0)) / 3.14159265); let el = sqrt(asin(saturate(d.y)) / 1.5707963);
  let st = (vec2f(az, el) * 31.0 + 0.5) / 32.0;
  let k0 = floor(key); let f = key - k0; let n = esU.key.y;
  let a = textureSampleLevel(esTab, esLin, vec2f(st.x, (k0 + st.y) / n), 0.0).rgb;
  let b = textureSampleLevel(esTab, esLin, vec2f(st.x, (min(k0 + 1.0, n - 1.0) + st.y) / n), 0.0).rgb;
  return mix(a, b, f);
}
/** Broad glow of a low sun in hazy air, reaching high on the sun's side. */
fn esGlow(c: vec3f, d: vec3f, k: f32) -> vec3f {
  let g = esLum(esU.glow.rgb);
  if (g <= 0.0) { return c; }
  let s = normalize(vec3f(esU.sun.x, max(esU.sun.y, 0.0) * 0.7, esU.sun.z));
  let m = saturate(dot(d, s) * 0.5 + 0.5); let m2 = m * m; let m4 = m2 * m2;
  let low = exp(-max(d.y, 0.0) * 1.8);
  let w = (0.2 + 0.8 * m4) * (0.3 + 0.7 * low) + 0.3 * m4 * m4 * m4;
  let l = esLum(c);
  let pale = mix(c, vec3f(l), esU.glow.w * saturate(w) * k);
  return pale + esU.glow.rgb * w * k;
}
fn esClear(d: vec3f) -> vec3f {
  let hz = normalize(d.xz + vec2f(1e-5, 0.0)); let sz = normalize(esU.sun.xz + vec2f(1e-5, 0.0));
  let t = esTable(d, esU.sun.xyz, esU.key.x); let l = max(esLum(t), 1e-4);
  let g = pow(l, esU.tint.w); let o = max(g - 2.5, 0.0);
  let hue = mix(t / l, vec3f(1.0), (1.0 - esU.heavy.y) * smoothstep(0.15, 0.8, d.y));
  var c = hue * (min(g, 2.5) + o / (1.0 + o / 4.0)) * esU.tint.rgb;
  // A broad warm band climbing from the horizon on the sun's side.
  let side = 0.5 + 0.5 * dot(hz, sz); let y = max(d.y, 0.0);
  let reach = mix(0.05, 0.16, side * side);
  let s4 = side * side * side * side;
  let band = exp(-y / reach) * (0.1 + 0.9 * s4 * side);
  c = c * (1.0 - 0.5 * saturate(band * esLum(esU.band.rgb) / max(esLum(c), 1e-4))) + esU.band.rgb * band;
  c = esGlow(c, d, 1.0);
  c += mix(esU.nightH.rgb, esU.nightZ.rgb, 1.0 - exp(-max(d.y, 0.0) * 5.0));
  let m = saturate(dot(d, esU.moon.xyz));
  return c + vec3f(0.5, 0.65, 1.0) * esU.more.y * (pow(m, 40.0) * 0.05 + pow(m, 6.0) * 0.008);
}
fn esBroadAt(uv: vec2f) -> vec2f { let s = textureSampleLevel(esBroad, esWrap, uv, 0.0).xy; return vec2f(s.x, s.y / max(s.x, 0.02)); }
fn esCloud(q: vec2f, d: vec3f, uv: vec2f, clear: vec3f, fine: bool) -> vec4f {
  let sink = esU.band.w; let faint = esU.dayK.w;
  var cover = q.x; var rel = q.y;
  let near = esBroadAt(uv).x;
  if (fine && (q.x > 0.0 || near > 0.01) && !(q.x > 0.98 && near > 0.9 && faint < 0.5)) {
    // Edges feather into the sky, more widely after sunset.
    let soft = 0.35 + 0.4 * sink + 0.25 * faint;
    let o = vec2f(0.0007, 0.0028) * (1.0 + sink + faint);
    let u1 = vec2f(fract(uv.x + o.x), clamp(uv.y - o.y * 0.6, 0.0, 1.0)); let u2 = vec2f(fract(uv.x - o.x), clamp(uv.y + o.y * 0.6, 0.0, 1.0));
    let a1 = esSplit(esFine(u1), d, u1); let a2 = esSplit(esFine(u2), d, u2);
    let wsum = q.x + a1.x + a2.x;
    cover = mix(cover, wsum / 3.0, soft);
    if (wsum > 0.01) { rel = mix(rel, (q.x * q.y + a1.x * a1.y + a2.x * a2.y) / wsum, soft); }
  }
  let extra = esU.lit.w;
  if (extra > 0.001) {
    // More cover borrows clouds from the other side of the panorama.
    let uv2 = vec2f(fract(1.37 - uv.x), uv.y);
    var q2 = esBroadAt(uv2);
    if (fine) { q2 = esSplit(esWhole(uv2), esDir(uv2), uv2); }
    let k = extra * q2.x * (1.0 - cover);
    let both = cover + k;
    rel = (rel * cover + q2.y * 0.9 * k) / max(both, 1e-3); cover = both;
  }
  cover *= esU.shade.w;
  if (cover <= 0.002) { return vec4f(0.0); }
  // One light for the whole cloud: nothing here depends on how thin the cover is.
  let toL = normalize(mix(esU.sun.xyz, esU.moon.xyz, esU.more.z));
  let cs = saturate(dot(d, toL));
  let fwd = 1.0 + esU.nightH.w * (pow(cs, 8.0) * 1.2 + pow(cs, 60.0) * 1.5) * 0.7;
  rel = mix(rel, 1.0, 0.6 * faint);
  var c = esU.shade.rgb * (0.6 + 0.5 * min(rel, 1.6)) + esU.lit.rgb * (pow(max(rel - 0.3, 0.0), 1.2) * fwd);
  c = esGlow(c, d, 0.45);
  // Under a low sun and after it, cloud and sky share more light.
  c = mix(c, clear, min(sink * 0.2 + faint * 0.4 + (1.0 - smoothstep(0.01, 0.16, d.y)) * 0.3, 0.9));
  return vec4f(c, cover * (1.0 - 0.1 * sink - 0.25 * faint));
}
fn esDeck(d: vec3f) -> vec3f {
  let y = max(d.y, 0.0);
  let uv = esUV(d);
  let n = (textureSampleLevel(esDeckT, esWrap, vec2f(uv.x + esU.env.w, uv.y), 0.0).r - 0.5) * 4.0 * smoothstep(0.0, 0.12, y);
  let a = saturate(0.5 + n);
  // CIE overcast: three times brighter overhead than at the horizon, eased.
  let grad = mix(0.85, 1.2, sqrt(y));
  let toward = pow(saturate(dot(d, esU.sun.xyz)), 4.0);
  // Heavier weather: a second, larger layer of dark masses.
  let m = (textureSampleLevel(esDeckT, esWrap, vec2f(0.61 - uv.x + esU.env.w * 0.6, 0.25 + uv.y * 0.6), 0.0).r - 0.5) * 4.0 * smoothstep(0.0, 0.12, y);
  let w = n + m * esU.heavy.x * 1.2;
  let relief = exp2(clamp(w * esU.deckHi.w, -2.5, 1.5));
  var c = esU.deck.rgb * grad * relief + esU.deckHi.rgb * toward * (1.0 + n);
  let fl = esU.flash.w * (0.25 + pow(saturate(dot(d, esU.flash.xyz)), 6.0) * 2.0);
  return c + vec3f(0.75, 0.82, 1.0) * fl * (0.6 + a);
}
${day ? dayWGSL(M, day) : ''}
/** Sky without discs and stars. q is cover and brightness of cloud. Returns colour and what shows through. */
fn esSky(d: vec3f, uv: vec2f, q: vec2f, fine: bool) -> vec4f {
  let up = normalize(vec3f(d.x, max(d.y, 0.002), d.z));
  let clear = esClear(up);
  var c = clear; var open = 1.0;
  ${day ? `let w = esU.heavy.z;
  if (esU.deck.w < 0.999 && w < 0.999) { let k = esCloud(q, up, uv, clear, fine); c = mix(clear, k.rgb, k.a); open = 1.0 - k.a; }
  if (esU.deck.w < 0.999 && w > 0.001) { let k = esDay(up, uv, q); c = mix(c, k.rgb, w); open = mix(open, 1.0 - k.a, w); }`
    : 'if (esU.deck.w < 0.999) { let k = esCloud(q, up, uv, clear, fine); c = mix(clear, k.rgb, k.a); open = 1.0 - k.a; }'}
  if (esU.deck.w > 0.001) { c = mix(c, esDeck(up), esU.deck.w); open *= 1.0 - esU.deck.w; }
  c = mix(c, esU.fog.rgb, esU.fog.w * (1.0 - 0.6 * smoothstep(0.0, 0.6, up.y)));
  return vec4f(c, open * (1.0 - esU.fog.w));
}
`;

const BIND = (o) => `@group(0) @binding(${o}) var<uniform> esU: EsU;
@group(0) @binding(${o + 1}) var esAtlas: texture_2d<f32>; @group(0) @binding(${o + 2}) var esLin: sampler;
@group(0) @binding(${o + 3}) var esRef: texture_2d<f32>; @group(0) @binding(${o + 4}) var esWrap: sampler;
@group(0) @binding(${o + 5}) var esBroad: texture_2d<f32>; @group(0) @binding(${o + 6}) var esTab: texture_2d<f32>;
@group(0) @binding(${o + 7}) var esDeckT: texture_2d<f32>;\n`;

export const domeWGSL = (COMMON, M, low, day = null) => COMMON + BLOCK + `@group(0) @binding(0) var<uniform> shU: ShU;\n` + BIND(1) + /* wgsl */`
@group(0) @binding(9) var<storage, read> esEv: vec4f;
${skyWGSL(M, low, day)}
@vertex fn vsFar(@builtin(vertex_index) i: u32) -> FsIn {
  let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0;
  return FsIn(vec4f(p * 2.0 - 1.0, 1.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
fn esHash(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn esStars(d: vec3f) -> vec3f {
  // Turned with the hour about the celestial pole.
  let pole = vec3f(0.0, 0.6441, -0.7649); let a = esU.more.w; let ca = cos(a); let sa = sin(a);
  let r = d * ca + cross(pole, d) * sa + pole * dot(pole, d) * (1.0 - ca);
  let p = r * 90.0; let cell = floor(p); let h = esHash(cell);
  if (h.x < 0.975) { return vec3f(0.0); }
  let at = normalize(cell + 0.25 + 0.5 * esHash(cell + 17.0));
  let px = max(shU.eye.w, 0.0006); let dist = length(at - r) / px;
  let mag = (pow(h.y, 14.0) * 4.0 + 0.08 + 0.2 * h.y * h.y) * 0.6;
  let tint = mix(vec3f(1.0, 0.82, 0.65), vec3f(0.75, 0.85, 1.0), h.z);
  return tint * mag * exp(-dist * dist * 2.4) * smoothstep(0.02, 0.3, d.y);
}
fn esSun(d: vec3f) -> vec3f {
  let cs = dot(d, esU.sun.xyz);
  if (cs < 0.97 || esU.disc.w <= 0.0) { return vec3f(0.0); }
  let ang = length(cross(d, esU.sun.xyz)); let r = ang / 0.0061; let aa = max(shU.eye.w / 0.0061, 0.03);
  let cover = saturate((1.0 - r) / (aa * 1.5) + 0.5);
  let limb = pow(vec3f(max(sqrt(saturate(1.0 - r * r)), 0.05)), vec3f(0.45, 0.55, 0.7));
  let glare = (1.4 / (1.0 + r * r * 0.5) + 0.06 / (1.0 + r * r * 0.015)) * (1.0 - smoothstep(0.1, 0.24, ang));
  return esU.disc.rgb * (limb * cover * smoothstep(-0.004, 0.004, d.y) + glare * 0.033 * esU.disc.w);
}
fn esMoon(d: vec3f) -> vec3f {
  let M = esU.moon.xyz;
  if (esU.moon.w <= 0.0 || dot(d, M) < 0.9995) { return vec3f(0.0); }
  let R = 0.0085; let t = normalize(cross(vec3f(0.0, 1.0, 0.0), M)); let b = cross(M, t);
  let p = vec2f(dot(d, t), dot(d, b)) / R; let r2 = dot(p, p);
  let aa = max(shU.eye.w / R, 0.03); let cover = saturate((1.0 - sqrt(r2)) / aa + 0.5);
  let n = t * p.x + b * p.y - M * sqrt(saturate(1.0 - r2));
  let lit = smoothstep(-0.05, 0.25, dot(n, esU.sun.xyz));
  let mare = saturate(0.5 + (textureSampleLevel(esDeckT, esLin, p * 0.08 + vec2f(0.4, 0.6), 0.0).r - 0.5) * 4.0);
  return vec3f(1.0, 0.96, 0.9) * (lit * (0.55 + 0.9 * mare) + 0.02) * cover * esU.moon.w * smoothstep(-0.004, 0.01, d.y);
}
${FS} {
  let v = vec3f((i.uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy, -1.0);
  let d = normalize((shU.toWorld * vec4f(v, 0.0)).xyz);
  let up = normalize(vec3f(d.x, max(d.y, 0.002), d.z)); let uv = esUV(up);
  var q = vec2f(0.0);
  if (esU.deck.w < 0.999 && d.y > 0.0) { q = esSplit(esFine(uv), up, uv); }
  let s = esSky(d, uv, q, true);
  // As r-sky: give back most of what auto exposure opens, measured from what this light expects.
  var o = 0.0;
  if (esEv.w > 0.5) { let x = (0.7 + esU.air.w - (esEv.x - shU.post.z)) * (0.85 / 3.6); let x2 = x * x; o = 3.6 * x * inverseSqrt(sqrt(1.0 + x2 * x2)); }
  var c = s.rgb * exp2(o * esU.more.x);
  c = mix(c, c * vec3f(0.6, 0.62, 0.64), 1.0 - smoothstep(-0.25, 0.0, d.y));
  if (esU.nightZ.w > 0.0 && s.a > 0.05) { c += esStars(d) * esU.nightZ.w * s.a; }
  c += esSun(d) * mix(s.a, 1.0, 0.15 * (1.0 - esU.deck.w)) + esMoon(d) * s.a * s.a;
  return vec4f(c, esU.sun.w);
}`;

/** One mip of the cube, blended over the baked one. */
export const cubeWGSL = (M, low) => BLOCK + BIND(0) + /* wgsl */`
@group(0) @binding(8) var esWas: texture_2d_array<f32>;
@group(0) @binding(9) var esDst: texture_storage_2d_array<rgba16float, write>;
${skyWGSL(M, low)}
fn esCube(f: u32, uv: vec2f) -> vec3f {
  let p = uv * 2.0 - 1.0;
  switch f {
    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }
    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }
    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }
    case 3u: { return normalize(vec3f(p.x, -1.0, p.y)); }
    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }
    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }
  }
}
fn esAt(d: vec3f) -> vec3f {
  let up = normalize(vec3f(d.x, max(d.y, 0.002), d.z)); let uv = esUV(up);
  let c = esSky(up, uv, esBroadAt(uv), false).rgb * esU.env.rgb;
  return mix(c, esU.ground.rgb, 1.0 - smoothstep(-0.04, 0.16, d.y));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(esDst).x;
  if (g.x >= size || g.y >= size) { return; }
  let n = esCube(g.z, (vec2f(g.xy) + 0.5) / f32(size));
  let was = textureLoad(esWas, g.xy, g.z, 0).rgb;
  var c = was;
  if (esU.ground.w > 0.0) {
    let rough = log2(${fl(M.cube)} / f32(size)) / 5.0; let a = rough * rough; let N = select(20u, 6u, rough < 0.3);
    var s = esAt(n);
    if (rough > 0.0) {
      let t = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.99), n)); let b = cross(n, t);
      s = vec3f(0.0); var w = 0.0;
      for (var i = 0u; i < N; i++) {
        let u = (f32(i) + 0.5) / f32(N) * 0.9; let phi = f32(i) * 2.39996;
        let ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)); let st = sqrt(1.0 - ct * ct);
        let l = reflect(-n, t * (st * cos(phi)) + b * (st * sin(phi)) + n * ct); let nl = max(dot(n, l), 0.0);
        s += esAt(l) * nl; w += nl;
      }
      s /= max(w, 1e-4);
    }
    c = mix(was, s, esU.ground.w);
  }
  textureStore(esDst, g.xy, g.z, vec4f(c, 1.0));
}`;

export const airWGSL = (M, low) => BLOCK + BIND(0) + /* wgsl */`
@group(0) @binding(8) var esWas: texture_2d<f32>;
@group(0) @binding(9) var esDst: texture_storage_2d<rgba16float, write>;
${skyWGSL(M, low)}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(esDst);
  if (g.x >= size.x || g.y >= size.y) { return; }
  let was = textureLoad(esWas, g.xy, 0);
  var c = was.rgb;
  if (esU.ground.w > 0.0) {
    let az = ((f32(g.x) + 0.5) / f32(size.x) - 0.5) * 6.2831853; let v = f32(g.y) / f32(size.y - 1u);
    let el = clamp(v * v * 1.5707963, 0.045, 0.35);
    var s = vec3f(0.0);
    for (var k = -2; k <= 2; k++) {
      let a = az + f32(k) * 0.12; let e = el + abs(f32(k)) * 0.03;
      let d = vec3f(cos(e) * cos(a), sin(e), cos(e) * sin(a)); let uv = esUV(d);
      s += esSky(d, uv, esBroadAt(uv), false).rgb;
    }
    c = mix(was.rgb, s / 5.0 * esU.air.rgb, esU.ground.w);
  }
  textureStore(esDst, g.xy, vec4f(c, was.a));
}`;
