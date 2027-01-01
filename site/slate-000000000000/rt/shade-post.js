// Exposure metering, local tone mapping, bloom and the display transform, ported from features/grade and post.ts.
import { K } from './shade-calib.js';
import { COMMON } from './shade-common.js';
import { decl, fl, v3 } from './shade-gpu.js';

const g = K.grade, GREY = Math.log2(0.18);
const FS = '@fragment fn fs(i: FsIn)';
const H = COMMON + /* wgsl */`
const GREY = ${fl(GREY)}; const PRIOR = ${fl(g.prior)}; const BASE = ${fl(g.base)};
fn safe(c: vec3f) -> vec3f { return clamp(select(c, vec3f(0.0), c != c), vec3f(0.0), vec3f(6e4)); }
fn lim(v: f32, most: f32) -> f32 { return v * inverseSqrt(v * v / (most * most) + 1.0); }
fn level(c: vec3f) -> f32 { return clamp(log2(max(shLum(c), 1e-5)) - GREY, -6.0, 4.0); }
fn ramp(x: f32, a: f32, b: f32) -> f32 { return saturate((x - a) / (b - a)); }
fn peak(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }
fn low(v: vec3f) -> f32 { return min(v.x, min(v.y, v.z)); }
fn rows(m0: vec3f, m1: vec3f, m2: vec3f, v: vec3f) -> vec3f { return vec3f(dot(v, m0), dot(v, m1), dot(v, m2)); }
fn toRGB(k: vec3f) -> vec3f { return rows(vec3f(4.0767416621, -3.3077115913, 0.2309699292), vec3f(-1.2684380046, 2.6097574011, -0.3413193965), vec3f(-0.0041960863, -0.7034186147, 1.707614701), k * k * k); }
fn reach(o: vec3f, l: f32) -> f32 { let d = o - l; return max(max(peak(d) / max(1.0 - l, 1e-5), -low(d) / max(l, 1e-5)), 1e-5); }
fn toward(d: vec2f, deg: f32) -> f32 { let a = radians(deg); return dot(d, vec2f(cos(a), sin(a))); }
fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }

// Filmic curve on one brightness value, chroma shaped in Oklab (features/grade/transform.ts, tone.ts).
fn display(c: vec3f) -> vec3f {
  let curve = ${v3(g.curve)};
  let rgb = max(c, vec3f(0.0)); let y = shLum(rgb); let top = peak(rgb) - y;
  let t = saturate((log2(max(y + top * 0.12, 1e-6)) - (GREY + 1.8)) / 5.2);
  let fade = pow(max(1.0 - t * t * (3.0 - 2.0 * t), 1e-6), 1.3);
  let n = max(y + top * fade * 0.12, 1e-6);
  let deep = (GREY + ${fl(g.liftFrom)}) - log2(n); let knee = clamp(deep + 1.2, 0.0, 2.4);
  let m = n * exp2(min((knee * knee * (0.25 / 1.2) + max(deep - 1.2, 0.0)) * ${fl(g.lift)}, 2.0));
  let toe = pow(min(m, 21.6), curve.x);
  let gain = min(toe / (pow(toe, 0.99) * curve.y + curve.z), 1.0) / n;
  let lms = pow(max(rows(vec3f(0.4122214708, 0.5363325363, 0.0514459929), vec3f(0.2119034982, 0.6806995451, 0.1073969566), vec3f(0.0883024619, 0.2817188376, 0.6299787005), rgb * gain), vec3f(1e-12)), vec3f(1.0 / 3.0));
  var grey = dot(lms, vec3f(0.2104542553, 0.793617785, -0.0040720468));
  let off = lms - grey;
  let vivid = saturate((peak(off) - low(off)) / max(grey, 1e-3) * 2.5);
  let rich = off * ((${fl(g.sat - 1)} * (1.0 - vivid * 0.5) + 1.0) * fade);
  let ab = vec2f(dot(rich, vec3f(1.9779984951, -2.428592205, 0.4505937099)), dot(rich, vec3f(0.0259040371, 0.7827717662, -0.808675766)));
  let len = sqrt(dot(ab, ab) + 1e-8); let dir = ab / len; let rel = len / max(grey, 0.05);
  let coloured = smoothstep(0.04, 0.095, rel);
  let brick = ramp(toward(dir, 42.0), 0.8, 0.96) * coloured; let leaf = ramp(toward(dir, 128.0), 0.82, 0.95) * coloured;
  let blue = toward(dir, 258.0);
  let sky = smoothstep(0.8, 1.0, blue) * smoothstep(0.55, 0.75, grey) * smoothstep(0.018, 0.048, rel);
  let u = ramp(grey, 0.36, 1.26); let taken = u * (2.0 - u) * (brick * 0.21 + leaf * 0.04);
  let navy = ramp(blue, 0.5, 0.9) * ramp(grey, 0.5, 0.25);
  let cg = 1.0 + brick * 0.06 - leaf * 0.08 + sky * 0.3 - (1.0 - coloured) * (1.0 - sky) * 0.2 - navy * 0.4 - taken;
  let o2 = (ab + vec2f(-ab.y, ab.x) * radians(leaf * 2.0 - sky * 8.0)) * cg;
  let tinted = vec3f(0.3963377774, -0.1055613458, -0.0894841775) * o2.x + vec3f(0.2158037573, -0.0638541728, -1.291485548) * o2.y;
  grey *= 1.0 - taken;
  let L = min(grey, 1.0);
  let r = reach(toRGB(tinted + L), L * L * L); let e = max(r - 0.75, 0.0) / 0.25;
  let o = toRGB(tinted * ((min(r, 0.75) + e / (e + 1.0) * 0.25) / r) + L);
  let l = saturate(shLum(o));
  return srgb(saturate((o - l) / max(reach(o, l), 1.0) + l));
}
fn dither(s: vec3f, p: vec2f) -> vec3f {
  let n = shIgn(p) + shIgn(p.yx + vec2f(47.0, 17.0)) - 1.0;
  return s + min(min(s, 1.0 - s) * 255.0, vec3f(1.0)) * n / 255.0;
}
`;
const Z = 'fn zUV(st: vec2f) -> f32 { return shU.proj.w / (textureLoad(depthT, clamp(vec2i(st * shU.size.xy), vec2i(0), vec2i(shU.size.xy) - 1), 0) + shU.proj.z); }\n';
const U0 = 'u:shU:ShU';

const METER = /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var colT: texture_2d<f32>;
@group(0) @binding(2) var depthT: texture_depth_2d;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var<storage, read_write> ex: vec4f;
${Z}
var<workgroup> part: array<vec4f, 128>;
fn reduce(k: u32, v: vec4f) -> vec4f {
  workgroupBarrier(); part[k] = v; workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (k < s) { part[k] += part[k + s]; } workgroupBarrier(); }
  return part[0];
}
// Daytime metering (features/grade/daymeterpass.ts) over 16x8 tiles, each the mean of 64 taps.
@compute @workgroup_size(128) fn main(@builtin(local_invocation_index) k: u32) {
  let cell = vec2f(f32(k % 16u), f32(k / 16u)); let sz = vec2f(1.0 / 16.0, 1.0 / 8.0);
  var acc = vec2f(0.0);
  for (var j = 0; j < 8; j++) { for (var i = 0; i < 8; i++) {
    let st = (cell + (vec2f(f32(i), f32(j)) + 0.5) / 8.0) * sz;
    acc.x += clamp(log2(max(shLum(safe(textureSampleLevel(colT, lin, st, 0.0).rgb)), 1.0 / 2048.0)), -11.0, 5.0) / 64.0;
    if ((i & 1) == 0 && (j & 1) == 0) { acc.y += step(2500.0, zUV(st)) / 16.0; }
  } }
  let st = (cell + 0.5) * sz; let dc = st - vec2f(0.5, 0.56);
  let w = mix(0.3, 1.0, exp(-dot(dc, dc) / 0.14)) * mix(1.0, 0.6, acc.y);
  let s = reduce(k, vec4f(acc.x, acc.x * acc.x, 1.0, 0.0) * w);
  let mean = s.x / s.z; let dev = clamp(sqrt(max(s.y / s.z - mean * mean, 0.0)), 0.75, 2.5);
  let d = acc.x - mean; let c = clamp(d, -dev * 1.3, dev * 1.5); let stray = abs(d - c) / dev;
  let kw = w * exp2(clamp(c, -2.5, 2.5) * 0.25) / (stray * stray * 2.0 + 1.0);
  let e = clamp(d, -4.0, 4.0); let q = mix(1.0, 0.4, acc.y) * exp2(e * 1.5);
  let kept = reduce(k, vec4f(c * kw, kw, e * q, q));
  if (k != 0u) { return; }
  let now = mean + kept.x / max(kept.y, 1e-4);
  let short = PRIOR + ${fl(g.shift)} - now; let room = PRIOR + 2.15 - (mean + kept.z / max(kept.w, 1e-4));
  let x = max(short - 0.7, 0.0);
  let cc = short * select(0.68, 0.55, short < 0.0) + x * x / (x + 0.6) * 0.3;
  let h = max(0.6 - abs(cc - room), 0.0) / 0.6; let held = min(cc, room) - h * h * 0.15;
  let gg = mix(cc, max(held, min(cc, max(short, 0.0) * 0.62)), 0.8);
  let r = gg / select(2.5, 1.5, gg < 0.0); let r2 = r * r;
  let goal = gg / pow(r2 * r2 * r2 + 1.0, 1.0 / 6.0);
  let old = ex; let gap = goal - old.z; let dt = max(shU.post.x, 0.0);
  let ease = 1.0 - exp(-dt * select(0.9, 1.8, gap < 0.0)); let hold = gap * gap / (gap * gap + 0.0324);
  let stride = max(min(abs(gap) * ease * hold, dt * 1.6), select(0.0, 1.0 / 512.0, dt > 0.0));
  let fix = select(old.z + sign(gap) * min(stride, abs(gap)), goal, shU.post.y > 0.5 || old.w < 0.5);
  ex = vec4f(clamp(BASE + shU.post.z + fix, -3.0, 4.0), now, fix, 1.0);
}`;

function gauss(n, sigma, off = 0, sc = 1) {
  const t = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = x - (n - 1) / 2 + off, b = y - (n - 1) / 2 + off; t.push([a * sc, b * sc, Math.exp(-(a * a + b * b) / (2 * sigma * sigma))]); }
  const s = t.reduce((q, v) => q + v[2], 0);
  return `array<vec3f, ${t.length}>(${t.map(([a, b, w]) => v3([a / 160, b / 90, w / s])).join(', ')})`;
}

export function buildPost(G, ubuf, format, exposure) {
  const meter = G.compute('meter', COMMON + H.slice(COMMON.length, H.indexOf('fn lim')) + METER);
  const EX = 'r:ex:vec4f';
  const cells = G.pass('tone-cells', H + decl([U0, 't:colT', 'd:depthT', 's:lin', EX]) + Z + /* wgsl */`
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
${FS} -> O {
  let e = ex.x - GREY; var sum = vec3f(0.0); var gs = vec2f(0.0);
  for (var k = 0; k < 16; k++) {
    let q = i.uv + (vec2f(f32(k & 3), f32(k >> 2u)) / 4.0 - 0.375) / vec2f(160.0, 90.0);
    let c = safe(textureSampleLevel(colT, lin, q, 0.0).rgb);
    let l = clamp(log2(max(shLum(c), 1e-5)) + e, -6.0, 4.0);
    let gm = max(c.g, 1e-4); let top = max(peak(c), 1e-4);
    sum += vec3f(l, smoothstep(0.08, 0.3, (c.g - (c.r + c.b) * 0.5) / gm) * smoothstep(-0.05, 0.1, (c.g - c.r) / gm), 1.0 - smoothstep(0.15, 0.4, (top - low(c)) / top));
    let on = step(zUV(q), 2500.0); gs += vec2f(l * on, on);
  }
  return O(vec4f(sum / 16.0, 1.0), vec4f(gs / 16.0, 0.0, 1.0));
}`, ['rgba16float', 'rgba16float']);
  const near = G.pass('tone-near', H + decl(['t:a', 't:b', 's:lin']) + /* wgsl */`
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
var<private> T6: array<vec3f, 36> = ${gauss(6, 2)};
var<private> T3: array<vec3f, 9> = ${gauss(3, 1, 0, 1.2)};
${FS} -> O {
  var s = vec3f(0.0); for (var k = 0; k < 36; k++) { s += textureSampleLevel(a, lin, i.uv + T6[k].xy, 0.0).rgb * T6[k].z; }
  var t = vec2f(0.0); for (var k = 0; k < 9; k++) { t += textureSampleLevel(b, lin, i.uv + T3[k].xy, 0.0).xy * T3[k].z; }
  return O(vec4f(s, 1.0), vec4f(t.x / max(t.y, 1e-3), t.y, 0.0, 1.0));
}`, ['rgba16float', 'rgba16float']);
  const map = G.pass('tone-map', H + decl([U0, 't:a', 'd:depthT', 's:lin']) + Z + /* wgsl */`
${FS} -> @location(0) vec4f {
  let cell = textureSampleLevel(a, lin, i.uv, 0.0).rgb; let here = cell.x;
  var acc = vec3f(here * 0.5, 0.5, 0.0); let px = vec2f(1.0 / 160.0, 1.0 / 90.0);
  for (var k = 0; k < 24; k++) {
    let f = f32(k) + 0.5; let o = vec2f(cos(f * 2.39996), sin(f * 2.39996)) * sqrt(f / 24.0) * 13.0 * px;
    let v = textureSampleLevel(a, lin, i.uv + o, 0.0).r; let d = (v - here) / 1.3; let q = d * d + 1.0; let w = 1.0 / (q * q);
    acc += vec3f(v * w, w, v);
  }
  let same = acc.x / acc.y; let d = here - same; let d2 = d * d;
  let broad = lim(d * d2 / (d2 + 0.0169) * 1.5, 0.55) * (1.0 - cell.y * 0.75) * (1.0 - cell.z * 0.5);
  var cover = 0.0;
  for (var k = 0; k < 4; k++) { cover += step(zUV(i.uv + (vec2f(f32(k & 1), f32(k >> 1u)) - 0.5) * 0.5 * px), 5800.0) * 0.25; }
  return vec4f(broad * cover, mix(0.8, mix(acc.z / 24.0, same, 0.5), cover), cell.y, 1.0);
}`, ['rgba16float']);
  const grid = G.pass('tone-grid', H + decl(['t:b', 's:lin']) + /* wgsl */`
${FS} -> @location(0) vec4f {
  let lv = vec4f(-2.2, -0.8, 0.6, 2.0); var sum = lv * 0.1; var wt = vec4f(0.1);
  for (var k = 0; k < 24; k++) {
    let f = f32(k) + 0.5; let r = f / 24.0;
    let v = textureSampleLevel(b, lin, i.uv + vec2f(cos(f * 2.39996), sin(f * 2.39996)) * sqrt(r) * 12.0 / vec2f(160.0, 90.0), 0.0).xy;
    let d = lv - v.x; let q = d * d * 0.25 + 1.0; let q2 = q * q; let w = (1.0 - r * 0.8) * v.y / (q2 * q2);
    sum += w * v.x; wt += w;
  }
  return sum / wt;
}`, ['rgba16float']);

  // Bloom as three.js's BloomNode: threshold at the game's fixed exposure of 0.9, five blurred octaves.
  const bright = G.pass('bloom-bright', H + decl(['t:src', 's:lin']) + `${FS} -> @location(0) vec4f {
  let c = min(safe(textureSampleLevel(src, lin, i.uv, 0.0).rgb) * 0.9, vec3f(24.0));
  return vec4f(c * smoothstep(1.6, 2.4, shLum(c)), 1.0);
}`, ['rgba16float']);
  const blurs = [6, 10, 14, 18, 22].map((R) => {
    const co = Array.from({ length: R }, (_, i) => (0.39894 * Math.exp((-0.5 * i * i) / (R / 3) ** 2)) / (R / 3)), t = [];
    for (let i = 1; i < R; i += 2) { const a = co[i], b = co[i + 1] ?? 0; t.push([(i * a + (i + 1) * b) / (a + b), a + b]); }
    return [[1, 0], [0, 1]].map(([x, y]) => G.pass(`bloom-${R}${x ? 'x' : 'y'}`, decl(['t:src', 's:lin']) + /* wgsl */`
${FS} -> @location(0) vec4f {
  let px = vec2f(${fl(x)}, ${fl(y)}) * abs(vec2f(dpdx(i.uv.x), dpdy(i.uv.y)));
  var s = textureSampleLevel(src, lin, i.uv, 0.0).rgb * ${fl(co[0])};
  ${t.map(([o, w]) => `{ let o = px * ${fl(o)}; s += (textureSampleLevel(src, lin, i.uv + o, 0.0).rgb + textureSampleLevel(src, lin, i.uv - o, 0.0).rgb) * ${fl(w)}; }`).join('\n  ')}
  return vec4f(s, 1.0);
}`, ['rgba16float']));
  });
  const glow = G.pass('bloom-sum', decl(['t:b0', 't:b1', 't:b2', 't:b3', 't:b4', 's:lin']) + `${FS} -> @location(0) vec4f {
  return vec4f((${[1, 0.8, 0.6, 0.4, 0.2].map((f, i) => `textureSampleLevel(b${i}, lin, i.uv, 0.0).rgb * ${fl(((f + (1.2 - f - f) * 0.55) * 0.18) / 0.9)}`).join(' + ')}), 1.0);
}`, ['rgba16float']);

  const grade = G.pass('grade', H + decl([U0, 't:colT', 'd:depthT', 's:lin', EX, 't:glowT', 't:mapT', 't:gridT']) + Z + /* wgsl */`
fn localShift(c: vec3f, st: vec2f, green: f32) -> f32 {
  let far = zUV(st);
  if (far >= 2500.0) { return 0.0; }
  let g = textureSampleLevel(gridT, lin, st, 0.0);
  let y = max(shLum(c), 1e-6); let l = log2(y) - GREY; let t = (l + 2.2) / 1.4;
  let a = mix(mix(mix(g.x, g.y, saturate(t)), g.z, saturate(t - 1.0)), g.w, saturate(t - 2.0)); let d = l - a;
  let dir = normalize((shU.toWorld * vec4f((st * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy, -1.0, 0.0)).xyz);
  let veil = smoothstep(0.65, 0.97, dot(dir, shU.sun.xyz)) * smoothstep(20.0, 100.0, far);
  let hold = lim(max(mix(a, l, 0.3) - 0.7, 0.0) * 0.55, 0.8);
  let shade = 1.0 - smoothstep(-0.6, 0.5, a); let high = smoothstep(0.1, 1.1, a);
  let gain = (shade * 0.6 + high * 0.4 + veil * 0.4) * (1.0 - green * 0.5);
  let lean = select(smoothstep(-4.0, -2.0, l) * 0.6 + 0.4, (1.0 - shade * 0.2) * (1.0 - high * 0.5), d >= 0.0);
  let e = d / 2.5; let e2 = e * e;
  return lim(d * gain * lean, 0.6) / (e2 * e2 + 1.0) - hold - lim(log2(veil * 0.06 / y + 1.0), 0.7);
}
${FS} -> @location(0) vec4f {
  let k = exp2(ex.x);
  var lit = max((safe(textureLoad(colT, vec2i(i.pos.xy), 0).rgb) + textureSampleLevel(glowT, lin, i.uv, 0.0).rgb) * k, vec3f(0.0));
  let v = (i.uv - 0.5) * vec2f(1.6, 1.2);
  let m = textureSampleLevel(mapT, lin, i.uv, 0.0).xyz;
  let a = mix(m.y, level(lit), 0.4);
  let shift = m.x + (lim(max(-0.8 - a, 0.0) * 0.5, 1.0) - lim(max(a - 0.6, 0.0) * 0.25, 0.5)) * (1.0 - m.z * 0.4) + localShift(lit, i.uv, m.z);
  lit *= exp2(shift - dot(v, v) * ${fl(g.vignette)});
  return vec4f(dither(display(lit), i.pos.xy), 1.0);
}`, ['rgba8unorm']);
  // With post off: the same curve at the nominal exposure, straight to the canvas.
  const plain = G.pass('plain', H + decl(['t:colT']) + `${FS} -> @location(0) vec4f { return vec4f(display(safe(textureLoad(colT, vec2i(i.pos.xy), 0).rgb) * exp2(BASE)), 1.0); }`, [format]);

  const T = (n, w, h) => G.tex(n, w, h, 'rgba16float', { keep: true });
  const c0 = T('c0', 160, 90), c1 = T('c1', 160, 90), n0 = T('n0', 160, 90), n1 = T('n1', 160, 90), mp = T('map', 160, 90), gr = T('grid', 80, 45);
  let fixed;

  return (w, h, depth, sources) => {
    fixed ??= [G.draw(near, [n0, n1], [c0, c1, G.lin]), G.draw(grid, gr, [n1, G.lin])];
    const br = G.tex('bright', w / 2, h / 2, 'rgba16float'), mips = [];
    let bw = Math.floor(w / 2), bh = Math.floor(h / 2), prev = br; const chain = [];
    for (let i = 0; i < 5; i++) {
      const a = G.tex('bh', bw, bh, 'rgba16float'), b = G.tex('bv', bw, bh, 'rgba16float');
      chain.push(G.draw(blurs[i][0], a, [prev, G.lin]), G.draw(blurs[i][1], b, [a, G.lin]));
      mips.push(b); prev = b; bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    }
    chain.push(G.draw(glow, br, [...mips, G.lin]));
    const ldr = G.tex('ldr', w, h, 'rgba8unorm');
    return {
      ldr,
      per: sources.map((s) => ({
        meter: G.bind(meter, [ubuf, s, depth, G.lin, exposure]), meterPipe: meter.pipe,
        passes: [G.draw(cells, [c0, c1], [ubuf, s, depth, G.lin, exposure]), ...fixed, G.draw(map, mp, [ubuf, n0, depth, G.lin]), G.draw(bright, br, [s, G.lin]), ...chain,
          G.draw(grade, ldr, [ubuf, s, depth, G.lin, exposure, br, mp, gr])],
        plain: G.draw(plain, ldr, [s]),
      })),
    };
  };
}
