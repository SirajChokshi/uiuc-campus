// Makes the combined look fit devices with few texture bindings, such as software WebGPU with 16.
// The actors get a shader and layout without scenery-only plugins, and surplus 2D textures move into one storage
// buffer read with the same filtering. Devices with room to spare are untouched. ?pack=0 disables it, ?pack=1 forces it.
// Later writes to a moved texture reach the buffer too (wpack-follow.js).
import { follower, watchGroups } from './wpack-follow.js';

/** Plugins whose hooks touch only their own scenery families. Others may say so with `scenery: true`. */
export const SCENERY = new Set(['furn', 'road', 'facade', 'trees', 'shops']);
const HOT = new Set(['shDfgT', 'shAirT']);
/** Views that stay textures although the packer could move them. */
export const LIVE = new WeakSet();
const ROOM = 4; // bindings kept for the renderer's own arrays

// Storage class per format: 0 rgba8, 1 rgba8 sRGB, 2 rgba16f, 3 rgba32f.
const KIND = { r8unorm: 0, rg8unorm: 0, rgba8unorm: 0, bgra8unorm: 0, 'rgba8unorm-srgb': 1, 'bgra8unorm-srgb': 1, r16float: 2, rg16float: 2, rgba16float: 2, rg11b10ufloat: 2, rgb10a2unorm: 2, rgb9e5ufloat: 2, r32float: 3, rg32float: 3, rgba32float: 3 };
const WORDS = [1, 1, 2, 4];

/** Starts recording textures and samplers. Call before any plugin is created. */
export function watch(d, Q) {
  if (Q.get('pack') === '0') return null;
  // With room to spare only the actors' shader is split off.
  const roomy = d.limits.maxSampledTexturesPerShaderStage > 32 && !Q.has('pack');
  const views = new WeakMap(), samplers = new WeakMap();
  const cv = GPUTexture.prototype.createView, cs = d.createSampler.bind(d);
  GPUTexture.prototype.createView = function (desc) { const v = cv.call(this, desc); views.set(v, { t: this, desc: desc ?? {} }); return v; };
  d.createSampler = (desc = {}) => { const s = cs(desc); samplers.set(s, desc); return s; };
  const W = { d, views, samplers, Q, apply: null, roomy, groups: roomy ? null : watchGroups(d, views) };
  // Innermost, so it sees code that plugins add to other shaders.
  const proto = d.inner ?? GPUDevice.prototype, mk = proto.createShaderModule;
  W.mk = (desc) => mk.call(d, desc);
  proto.createShaderModule = function (desc) { return mk.call(this, W.apply && desc.code?.includes('//mp:') ? { ...desc, code: W.apply(desc.code) } : desc); };
  return W;
}

/** Splits the argument list of the call whose '(' is at i. */
function args(src, i) {
  const out = []; let depth = 0, from = i + 1;
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') { if (--depth === 0) { out.push(src.slice(from, k).trim()); return { out, end: k + 1 }; } }
    else if (c === ',' && depth === 1) { out.push(src.slice(from, k).trim()); from = k + 1; }
  }
  return null;
}

/** Rewrites every use of texture `name`. Returns null when some use is not understood. */
function rewrite(src, name, P, modes) {
  const re = new RegExp(`\\b(texture\\w+)\\s*\\(\\s*${name}\\s*,`, 'g');
  let out = '', at = 0, m;
  while ((m = re.exec(src))) {
    const open = src.indexOf('(', m.index), a = args(src, open);
    if (!a) return null;
    const A = a.out.slice(1), arr = P.array;
    let r;
    if (m[1] === 'textureLoad' && A.length === (arr ? 3 : 2)) r = arr ? `mpLoad${P.i}(vec2i(${A[0]}), i32(${A[1]}), i32(${A[2]}))` : `mpLoad${P.i}(vec2i(${A[0]}), 0, i32(${A[1]}))`;
    else if (m[1] === 'textureSampleLevel' && A.length === (arr ? 4 : 3) && modes[A[0]] !== undefined) r = arr ? `mpTap${P.i}(${modes[A[0]]}u, vec2f(${A[1]}), i32(${A[2]}), f32(${A[3]}))` : `mpTap${P.i}(${modes[A[0]]}u, vec2f(${A[1]}), 0, f32(${A[2]}))`;
    else if (m[1] === 'textureDimensions') r = `vec2u(max(vec2u(${P.w}u, ${P.h}u) >> vec2u(u32(${A[0] ?? 0})), vec2u(1u)))`;
    else return null;
    out += src.slice(at, m.index) + r; at = a.end; re.lastIndex = a.end;
  }
  out += src.slice(at);
  return new RegExp(`\\b${name}\\b`).test(out.replace(/\/\/.*$/gm, '')) ? null : out;
}

const LIB = /* wgsl */`
fn mpLin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn mpGet(k: u32, o: u32) -> vec4f {
  switch k {
    case 0u: { return unpack4x8unorm(mpBuf[o]); }
    case 1u: { let c = unpack4x8unorm(mpBuf[o]); return vec4f(mpLin(c.rgb), c.a); }
    case 2u: { return vec4f(unpack2x16float(mpBuf[o]), unpack2x16float(mpBuf[o + 1u])); }
    default: { return bitcast<vec4f>(vec4u(mpBuf[o], mpBuf[o + 1u], mpBuf[o + 2u], mpBuf[o + 3u])); }
  }
}
struct MpT { at: u32, w: u32, h: u32, n: u32, mips: u32, k: u32 };
fn mpLevel(t: MpT, l: u32) -> vec3u {
  var o = t.at; var w = t.w; var h = t.h; let s = select(select(1u, 2u, t.k == 2u), 4u, t.k == 3u);
  for (var i = 0u; i < l; i++) { o += w * h * t.n * s; w = max(w >> 1u, 1u); h = max(h >> 1u, 1u); }
  return vec3u(o, w, h);
}
fn mpAt(t: MpT, L: vec3u, p: vec2i, z: i32) -> vec4f {
  let s = select(select(1u, 2u, t.k == 2u), 4u, t.k == 3u);
  let q = vec2u(clamp(p, vec2i(0), vec2i(L.yz) - 1));
  return mpGet(t.k, L.x + ((u32(clamp(z, 0, i32(t.n) - 1)) * L.z + q.y) * L.y + q.x) * s);
}
fn mpWrap(p: vec2i, n: vec2i, mode: u32) -> vec2i {
  let r = ((p % n) + n) % n;
  return vec2i(select(p.x, r.x, (mode & 1u) != 0u), select(p.y, r.y, (mode & 2u) != 0u));
}
fn mpBi(t: MpT, mode: u32, uv: vec2f, z: i32, l: u32) -> vec4f {
  let L = mpLevel(t, l); let n = vec2i(L.yz);
  let f = uv * vec2f(n) - 0.5; let b = vec2i(floor(f)); let w = f - floor(f);
  let a = mix(mpAt(t, L, mpWrap(b, n, mode), z), mpAt(t, L, mpWrap(b + vec2i(1, 0), n, mode), z), w.x);
  let c = mix(mpAt(t, L, mpWrap(b + vec2i(0, 1), n, mode), z), mpAt(t, L, mpWrap(b + vec2i(1, 1), n, mode), z), w.x);
  return mix(a, c, w.y);
}
fn mpSample(t: MpT, mode: u32, uv: vec2f, z: i32, lod: f32) -> vec4f {
  let l = clamp(lod, 0.0, f32(t.mips - 1u)); let i = u32(l); let f = l - f32(i);
  let a = mpBi(t, mode, uv, z, i);
  if (f < 0.01) { return a; }
  return mix(a, mpBi(t, mode, uv, z, min(i + 1u, t.mips - 1u)), f);
}
`;

const DECL = /@group\(2\)\s*@binding\((\d+)\)\s*var\s+(\w+)\s*:\s*([^;]+);/g;

/**
 * list: [{ name, decl, at, entry, res }] of group 2.
 * Returns { wgsl, actorWgsl, keep, actorKeep, entry, res, fill, ... } or null when nothing changes.
 */
export function pack(W, list, wgsl, sideCode = null) {
  if (!W) return null;
  const { d } = W, limit = d.limits.maxSampledTexturesPerShaderStage;
  const modes = {};
  for (const e of list) if (e.entry.sampler && e.entry.sampler.type !== 'comparison') {
    const s = W.samplers.get(e.res) ?? {};
    modes[e.name] = (s.addressModeU === 'repeat' ? 1 : 0) | (s.addressModeV === 'repeat' ? 2 : 0);
  }
  const strip = (c) => c.replace(/@group\(2\)[^;]*;/g, '').replace(/\/\/.*$/gm, '');
  const body = strip(wgsl), other = sideCode ? strip(sideCode) : body;
  const used = (e, c) => new RegExp(`\\b${e.name}\\b`).test(c);
  const own = list.filter((e) => e.plugin && (e.entry.texture || e.entry.buffer?.type === 'read-only-storage'));
  // Plugin bindings the scenery never reads belong to the actors' shader.
  const idle = new Set(own.filter((e) => !used(e, body)).map((e) => e.at));
  // Bindings of scenery-only plugins are absent from the actors' code.
  const away = new Set(sideCode ? list.filter((e) => e.plugin && !sideCode.includes(`@group(2) @binding(${e.at}) `)).map((e) => e.at) : []);
  const split = idle.size > 0 || !!sideCode;
  const texs = list.filter((e) => e.entry.texture);
  const cand = [];
  for (const e of W.roomy ? [] : texs) {
    const m = /^texture_2d(_array)?<f32>$/.exec(e.decl.split(':')[1].trim()), v = W.views.get(e.res);
    if (!m || !v || KIND[v.t.format] === undefined || v.desc.baseMipLevel || v.desc.baseArrayLayer || v.desc.mipLevelCount || v.desc.arrayLayerCount) continue;
    if (LIVE.has(e.res)) continue;
    const t = v.t, k = KIND[t.format];
    let words = 0;
    for (let l = 0; l < t.mipLevelCount; l++) words += Math.max(1, t.width >> l) * Math.max(1, t.height >> l) * t.depthOrArrayLayers * WORDS[k];
    const P = { e, t, k, w: t.width, h: t.height, n: t.depthOrArrayLayers, mips: t.mipLevelCount, array: !!m[1], words, i: 0 };
    if (rewrite(body, e.name, P, modes) === null || rewrite(other, e.name, P, modes) === null) continue;
    P.table = k === 3 && !idle.has(e.at) && !new RegExp(`textureSample\\w*\\s*\\(\\s*${e.name}\\b`).test(body);
    // Tables first, then textures few pixels read; those every pixel reads go last.
    P.cost = (P.table ? 0 : HOT.has(e.name) ? 2e12 : 1e12) + words;
    cand.push(P);
  }
  cand.sort((a, b) => a.cost - b.cost);
  const most = Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize ?? Infinity, 384e6) / 4;
  const all = []; let total = 0;
  const take = (P) => { if (P.at !== undefined) return true; if (total + P.words > most) return false; P.i = all.length; P.at = total; total += P.words; all.push(P); return true; };
  const choose = (skip, room) => {
    const set = new Set(cand.filter((P) => P.table && take(P)));
    let over = texs.filter((e) => !skip.has(e.at)).length - set.size + room - limit;
    if (+W.Q.get('pack') > 1) over = +W.Q.get('pack') - set.size;
    for (const P of cand) { if (over <= 0) break; if (set.has(P) || skip.has(P.e.at)) continue; if (take(P)) { set.add(P); over--; } }
    if (over > 0 && !(+W.Q.get('pack') > 1)) console.warn(`merge-pack: ${over} textures over the device's limit could not be moved`);
    return [...set];
  };
  const main = choose(idle, ROOM), side = split ? choose(away, 1) : main;
  if (!all.length && !split) return null;

  const buf = all.length ? d.createBuffer({ label: 'merge-pack', size: Math.max(16, total * 4), usage: 0x80 }) : null;
  const slot = Math.max(...list.map((e) => e.at)) + 1;
  const variant = (tag, moved, skip, code) => {
    const gone = new Set([...skip, ...moved.map((P) => P.e.at)]);
    const lib = !moved.length ? '' : `@group(2) @binding(${slot}) var<storage, read> mpBuf: array<u32>;\n${LIB}` + moved.map((P) => {
      const T = `MpT(${P.at}u, ${P.w}u, ${P.h}u, ${P.n}u, ${P.mips}u, ${P.k}u)`;
      return `fn mpLoad${P.i}(p: vec2i, z: i32, l: i32) -> vec4f { let t = ${T}; return mpAt(t, mpLevel(t, u32(clamp(l, 0, ${P.mips - 1}))), p, z); }
fn mpTap${P.i}(mode: u32, uv: vec2f, z: i32, lod: f32) -> vec4f { return mpSample(${T}, mode, uv, z, lod); }\n`;
    }).join('');
    const apply = (src) => {
      let s = src.replace(DECL, (x, at) => (gone.has(+at) ? '' : x));
      for (const P of moved) { const r = rewrite(s, P.e.name, P, modes); if (r === null) throw new Error(`merge: cannot move ${P.e.name} to a buffer`); s = r; }
      return s;
    };
    return { tag, apply, moved, wgsl: `//mp:${tag}\n` + apply(code) + '\n' + lib, keep: (at) => !gone.has(at) && (at !== slot || moved.length > 0) };
  };
  const A = variant('main', main, idle, wgsl), B = split ? variant('side', side, away, sideCode ?? wgsl) : A;
  W.apply = (src) => (src.includes('//mp:side') ? B : A).apply(src);

  const followed = { writes: 0, copies: 0, texels: 0, names: [] };
  const fill = () => { if (all.length) follower(W, all, buf, followed).fill(); };
  const count = (V) => texs.filter((e) => V.keep(e.at)).length;
  return {
    wgsl: A.wgsl, keep: A.keep, fill,
    side: B === A ? null : { wgsl: B.wgsl, keep: B.keep },
    info: { before: texs.length, after: count(A), actors: count(B), moved: all.map((P) => P.e.name), mb: +((total * 4) / 1e6).toFixed(1),
      ...(all.length && { most: +(most / 250000).toFixed(1), all: +(cand.reduce((n, P) => n + P.words, 0) / 250000).toFixed(1), sizes: Object.fromEntries(cand.map((P) => [P.e.name, +(P.words / 250000).toFixed(2)])), followed }) },
    entry: buf ? [{ binding: slot, visibility: 2, buffer: { type: 'read-only-storage' } }] : [],
    res: buf ? [{ binding: slot, resource: { buffer: buf } }] : [],
  };
}

/** Signature of function `fn`, to forward to its replacement later. */
export function signature(src, fn) {
  const m = new RegExp(`fn ${fn}\\(([^)]*)\\)\\s*(->\\s*[^{]+?)?\\s*\\{`).exec(src);
  return m && { fn, params: m[1], ret: m[2] ?? '' };
}

/**
 * Keeps replaced functions callable under their own names, for code in other plugins and code appended after
 * composition. Skipped where a plugin already defined the name again.
 */
export function forward(src, list) {
  for (const { fn, params, ret, mine } of list) {
    if (new RegExp(`\\bfn\\s+${fn}\\s*\\(`).test(src)) continue;
    const names = params.split(',').map((a) => a.split(':')[0].trim()).filter(Boolean).join(', ');
    src += `\nfn ${fn}(${params}) ${ret} { ${ret ? 'return ' : ''}${mine}(${names}); }\n`;
  }
  return src;
}
