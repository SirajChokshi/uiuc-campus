// Compute culling, instance expansion, depth pyramid and index compaction.

export const MAXV = 12;     // main view + shadow views
// Main buckets: 0 opaque, 1 cutout, 2 blend, 3 late opaque, 4 late cutout. Shadow view v: 8 + 2(v-1), +1.
// Each texture bank repeats the 32 buckets.
export const SHADOW0 = 8;
export const NB = 32;
export const CHUNK = 16;
export const BINS = [64, 64, 256, 32, 32];
export const SORTN = 1024; // blended clusters sorted exactly; more fall back to bins
export const BIN0 = BINS.map((_, i) => BINS.slice(0, i).reduce((a, b) => a + b, 0));
const NBIN = BINS.reduce((a, b) => a + b, 0);
// Counter layout in u32. 8 per bucket: 5 draw args, entries, indices, unused.
export const G = { entries: 0, chunks: 1, overflow: 2, culled: 3, cand: 4, idx: 5, early: 6, used: 7, culledIdx: 8, sorted: 16 };
export const NG = 32;
export function counters(banks) {
  const g = NB * 8 * banks, bin = g + NG;
  return { g, bin, size: bin + NBIN * 2 * banks };
}
export const MODE = { prev: 1, two: 2, nocull: 4 };
export const CU_HEAD = 12 + 16 + 16 + 4 + 4;
export const CU_VIEW = 28;
export const CU_N = CU_HEAD + MAXV * CU_VIEW;

/** Pyramid size for a screen: powers of two near a quarter of the resolution. */
export function pyrSize(w, h) {
  const p2 = (v) => Math.max(16, Math.min(512, 2 ** Math.round(Math.log2(Math.max(1, v / 4)))));
  const W = p2(w), H = p2(h), levels = Math.log2(Math.min(W, H)) + 1;
  let n = 0; for (let l = 0; l < levels; l++) n += (W >> l) * (H >> l);
  return { w: W, h: H, levels, n };
}

export const cullWGSL = (L) => { const { g: C_G, bin: C_BIN, size: C_SIZE } = counters(L.banks); return /* wgsl */`
const NB = ${NB}u; const CHUNK = ${CHUNK}u; const BANKS = ${L.banks}u; const NBIN = ${NBIN}u;
const CG = ${C_G}u; const CBIN = ${C_BIN}u;
const T_MAT = ${L.mat}u; const T_INST = ${L.inst}u; const T_MODEL = ${L.model}u; const T_LEVEL = ${L.level}u;
const NONE = 0xffffffffu;

struct CV { planes: array<vec4f, 6>, lim: vec4f }; // lim.x: smallest radius of an instanced caster
struct CU {
  eye: vec4f,
  n: vec4u,      // clusters, instances, views, mode
  cap: vec4u,    // entries, indices, chunks, candidates
  vp: mat4x4f,
  prev: mat4x4f,
  pyr: vec4u,    // width, height, levels, offset in work
  scr: vec4u,    // screen width, height, candidate offset, sort list offset
  views: array<CV, ${MAXV}>,
};
struct Cl { s: vec4f, first: u32, count: u32, base: u32, mat: u32, band: vec4f, matBase: u32, info: u32, ext: u32, spare: u32 };
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };

@group(0) @binding(0) var<uniform> U: CU;
@group(0) @binding(1) var<storage, read> cl: array<Cl>;
@group(0) @binding(2) var<storage, read> tab: array<vec4u>;
@group(0) @binding(3) var<storage, read> src: array<u32>;
@group(0) @binding(4) var<storage, read_write> ent: array<E>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var<storage, read_write> ctr: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> work: array<u32>;
@group(1) @binding(0) var depthTex: texture_depth_2d;

fn mode(m: u32) -> bool { return (U.n.w & m) != 0u; }
fn inView(v: u32, c: vec3f, r: f32) -> bool {
  if (mode(${MODE.nocull}u)) { return true; }
  for (var i = 0u; i < 6u; i++) {
    let p = U.views[v].planes[i];
    if (dot(p.xyz, c) + p.w < -r) { return false; }
  }
  return true;
}
fn casts(mat: u32) -> bool { return (tab[T_MAT + mat * 4u + 1u].w & ${2 << 8}u) == 0u; }
fn extOf(c: Cl) -> vec3f { return unpack4x8unorm(c.ext).xyz * c.s.w; }

// ---- depth pyramid: level l is (w >> l) x (h >> l), stored back to back.
fn pyrOff(l: u32) -> u32 {
  // Sum of a geometric series: total(0..l) = area * 4/3 * (1 - 4^-l).
  let a = U.pyr.x * U.pyr.y;
  return U.pyr.w + (a * 4u - ((a * 4u) >> (2u * l))) / 3u;
}

// True when the box lies behind everything in the pyramid.
fn hidden(m: mat4x4f, c: vec3f, e: vec3f, strict: bool) -> bool {
  let o = m * vec4f(c, 1.0);
  let ax = m[0] * e.x; let ay = m[1] * e.y; let az = m[2] * e.z;
  // Nearest possible w.
  let wmin = o.w - abs(ax.w) - abs(ay.w) - abs(az.w);
  if (wmin <= 0.05) { return false; }
  var lo = vec3f(1e9); var hi = vec3f(-1e9);
  for (var i = 0u; i < 8u; i++) {
    let s = vec3f(select(-1.0, 1.0, (i & 1u) != 0u), select(-1.0, 1.0, (i & 2u) != 0u), select(-1.0, 1.0, (i & 4u) != 0u));
    let q = o + ax * s.x + ay * s.y + az * s.z;
    let p = q.xyz / q.w;
    lo = min(lo, p); hi = max(hi, p);
  }
  if (lo.z <= 0.0) { return false; }
  var a = vec2f(lo.x, -hi.y) * 0.5 + 0.5; var b = vec2f(hi.x, -lo.y) * 0.5 + 0.5;
  if (strict && (any(a < vec2f(0.0)) || any(b > vec2f(1.0)))) { return false; }
  let size = vec2f(U.pyr.xy);
  // One screen pixel of slack for rasterisation rules.
  let pad = size / vec2f(U.scr.xy);
  let t0 = clamp(a * size - pad, vec2f(0.0), size - 0.001); let t1 = clamp(b * size + pad, vec2f(0.0), size - 0.001);
  let span = max(t1.x - t0.x, t1.y - t0.y);
  // The guess from last frame may be coarse; the final test reads up to about 7 x 7 texels.
  let l = min(u32(max(ceil(log2(max(span, 1.0) / select(6.0, 3.0, strict))), 0.0)), U.pyr.z - 1u);
  let i0 = vec2u(t0) >> vec2u(l); let i1 = vec2u(t1) >> vec2u(l);
  let w = U.pyr.x >> l; let base = pyrOff(l);
  for (var y = i0.y; y <= i1.y; y++) {
    for (var x = i0.x; x <= i1.x; x++) {
      if (bitcast<f32>(work[base + y * w + x]) >= lo.z) { return false; }
    }
  }
  return true;
}

var<workgroup> tile: array<f32, 64>;
@compute @workgroup_size(8, 8) fn pyr0(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let S = vec2f(U.scr.xy); let P = vec2f(U.pyr.xy);
  let a = vec2u(floor(vec2f(g.xy) * S / P)); let b = min(vec2u(ceil(vec2f(g.xy + 1u) * S / P)), U.scr.xy);
  var d = 0.0;
  for (var y = a.y; y < b.y; y++) { for (var x = a.x; x < b.x; x++) { d = max(d, textureLoad(depthTex, vec2u(x, y), 0)); } }
  let k = li.y * 8u + li.x;
  tile[k] = d;
  work[pyrOff(0u) + g.y * U.pyr.x + g.x] = bitcast<u32>(d);
  for (var l = 1u; l < 4u; l++) {
    workgroupBarrier();
    let st = 1u << l; let h = st >> 1u;
    let on = (li.x % st) == 0u && (li.y % st) == 0u;
    if (on) {
      d = max(max(tile[k], tile[k + h]), max(tile[k + h * 8u], tile[k + h * 9u]));
      tile[k] = d;
      work[pyrOff(l) + (g.y >> l) * (U.pyr.x >> l) + (g.x >> l)] = bitcast<u32>(d);
    }
  }
}
@compute @workgroup_size(256) fn pyr1(@builtin(local_invocation_index) i: u32) {
  for (var l = 4u; l < U.pyr.z; l++) {
    let w = U.pyr.x >> l; let h = U.pyr.y >> l;
    let o = pyrOff(l); let po = pyrOff(l - 1u); let pw = w * 2u;
    for (var k = i; k < w * h; k += 256u) {
      let s = po + (k / w) * 2u * pw + (k % w) * 2u;
      work[o + k] = max(max(work[s], work[s + 1u]), max(work[s + pw], work[s + pw + 1u]));
    }
    storageBarrier();
  }
}

// ---- output lists
fn binBase(b: u32) -> u32 { switch b { ${BIN0.map((v, i) => `case ${i}u: { return ${v}u; }`).join(' ')} default: { return 0u; } } }
fn binCount(b: u32) -> u32 { switch b { ${BINS.map((v, i) => `case ${i}u: { return ${v}u; }`).join(' ')} default: { return 1u; } } }

fn emit(c: Cl, inst: u32, kind: u32, p: vec3f) {
  let i = atomicAdd(&ctr[CG], 1u);
  if (i >= U.cap.x) { atomicAdd(&ctr[CG + ${G.overflow}u], 1u); return; }
  // Opaque shadow casters read no texture and share the first bank.
  let bank = select(c.info >> 8u, 0u, kind >= ${SHADOW0}u && (kind & 1u) == 0u);
  let bucket = bank * NB + kind;
  atomicAdd(&ctr[bucket * 8u + 5u], 1u);
  var o = atomicAdd(&ctr[bucket * 8u + 6u], c.count);
  var key = 0u;
  if (kind < 5u) {
    let n = binCount(kind);
    let dist = distance(p, U.eye.xyz);
    let k = clamp(log2(max(dist, 0.5) * 2.0) / 13.5, 0.0, 0.9999);
    key = u32(k * f32(n));
    if (kind == 2u) {
      // Decals first, in the order they were baked; the rest back to front.
      let fam = tab[T_MAT + c.mat * 4u + 1u].w & 255u;
      let flat_ = fam == 5u || fam == 2u;
      let who = select(inst + 1u, 0u, inst == NONE);
      var hi = 0x80000000u | (0x7fffffffu - min(bitcast<u32>(dist), 0x7fffffffu));
      var lo = c.first ^ (who * 0x9e3779b9u);
      key = n - 1u - u32(k * f32(n - 16u));
      if (flat_) { hi = who; lo = c.first; key = 0u; }
      let j = atomicAdd(&ctr[CG + ${G.sorted}u + bank], 1u);
      if (j < ${SORTN}u) { let w = U.scr.w + (bank * ${SORTN}u + j) * 4u; work[w] = hi; work[w + 1u] = lo; work[w + 2u] = i; work[w + 3u] = c.count; }
    }
    key += bank * NBIN + binBase(kind);
    o = atomicAdd(&ctr[CBIN + key * 2u], c.count);
  }
  ent[i] = E(c.base, inst, c.matBase, c.first, c.count, o, bucket, key);
}

fn defer(ci: u32, inst: u32) -> bool {
  let i = atomicAdd(&ctr[CG + ${G.cand}u], 1u);
  if (i >= U.cap.w) { return false; }
  work[U.scr.z + i * 2u] = ci; work[U.scr.z + i * 2u + 1u] = inst;
  return true;
}
fn drop(c: Cl) { atomicAdd(&ctr[CG + ${G.culled}u], 1u); atomicAdd(&ctr[CG + ${G.culledIdx}u], c.count); }

fn mainTest(ci: u32, c: Cl, p: vec3f, e: vec3f, inst: u32) {
  let pass_ = c.info & 3u;
  if (mode(${MODE.two}u)) {
    if (pass_ == 2u) { if (!defer(ci, inst)) { atomicAdd(&ctr[CG + ${G.overflow}u], 1u); } return; }
    if (mode(${MODE.prev}u) && hidden(U.prev, p, e, true) && defer(ci, inst)) { return; }
  } else if (mode(${MODE.prev}u) && hidden(U.prev, p, e, true)) { drop(c); return; }
  emit(c, inst, pass_, p);
}

fn shadowTest(c: Cl, p: vec3f, r: f32, inst: u32, mask: u32) {
  let pass_ = c.info & 3u;
  if (mask <= 1u || pass_ == 2u) { return; }
  var ok = pass_ == 3u; var known = ok;
  for (var v = 1u; v < U.n.z; v++) {
    if ((mask & (1u << v)) == 0u || !inView(v, p, r)) { continue; }
    if (!known) { ok = casts(c.mat); known = true; }
    if (!ok) { break; }
    emit(c, inst, ${SHADOW0}u + (v - 1u) * 2u + select(0u, 1u, pass_ == 1u), p);
  }
}

fn lin(g: vec3u, n: vec3u) -> u32 { return g.x + g.y * n.x * 64u; }

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < ${C_SIZE}u) { atomicStore(&ctr[g.x], 0u); }
}

@compute @workgroup_size(64) fn cullStatic(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let i = lin(g, n);
  if (i >= U.n.x) { return; }
  let c = cl[i];
  if (c.count == 0u || (c.info & 4u) != 0u) { return; }
  let d = distance(U.eye.xz, c.band.zw);
  if (d < c.band.x || d >= c.band.y) { return; }
  let pass_ = c.info & 3u;
  if (pass_ < 3u && inView(0u, c.s.xyz, c.s.w)) { mainTest(i, c, c.s.xyz, extOf(c), NONE); }
  shadowTest(c, c.s.xyz, c.s.w, NONE, (1u << U.n.z) - 1u);
}

struct X { a: vec4f, b: vec4f, c: vec4f };
fn xf(i: u32) -> X {
  let o = T_INST + i * 4u;
  return X(bitcast<vec4f>(tab[o]), bitcast<vec4f>(tab[o + 1u]), bitcast<vec4f>(tab[o + 2u]));
}
fn apply(x: X, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(x.a, q), dot(x.b, q), dot(x.c, q)); }
fn boxOf(x: X, e: vec3f) -> vec3f { return vec3f(dot(abs(x.a.xyz), e), dot(abs(x.b.xyz), e), dot(abs(x.c.xyz), e)); }
fn scales(x: X) -> vec3f { return sqrt(vec3f(dot(vec3f(x.a.x, x.b.x, x.c.x), vec3f(x.a.x, x.b.x, x.c.x)), dot(vec3f(x.a.y, x.b.y, x.c.y), vec3f(x.a.y, x.b.y, x.c.y)), dot(vec3f(x.a.z, x.b.z, x.c.z), vec3f(x.a.z, x.b.z, x.c.z)))); }
fn scaleOf(x: X) -> f32 { let s = scales(x); return max(s.x, max(s.y, s.z)); }

@compute @workgroup_size(64) fn cullInst(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let i = lin(g, n);
  if (i >= U.n.y) { return; }
  let m = tab[T_INST + i * 4u + 3u];
  if (m.x >= ${L.models}u) { return; }
  let x = xf(i);
  let band = bitcast<vec2f>(m.zw);
  var ownD: f32;
  {
  let d = distance(U.eye.xz, vec2f(x.a.w, x.c.w));
  ownD = d;
  }
  var d = ownD;
  // A negative model near marks fittings that switch with their chunk, whose centre is in their clusters.
  let shM = tab[T_MODEL + m.x * 2u + 1u];
  let shK = -bitcast<f32>(shM.z);
  let shQ = shK > 5000.0;
  let shR = select(shK, shK - 10000.0, shQ);
  if (shR > 0.0 && shM.y > 0u && band.y > shR - 1.0 && band.y < 1e8) {
    var shG = cl[tab[T_LEVEL + shM.x].x].band.zw;
    if (shQ) { shG += select(vec2f(64.0), vec2f(-64.0), vec2f(x.a.w, x.c.w) < shG); }
    d = distance(U.eye.xz, shG);
  }
  if (d < band.x || d >= band.y) { return; }
  let h = tab[T_MODEL + m.x * 2u + 1u];
  if (h.y == 0u) { return; }
  let hb = bitcast<vec2f>(h.zw);
  if (d < hb.x || d >= hb.y) { return; }
  let s = bitcast<vec4f>(tab[T_MODEL + m.x * 2u]);
  let p = apply(x, s.xyz); let r = s.w * scaleOf(x);
  var mask = 0u;
  for (var v = 0u; v < U.n.z; v++) { if (r >= U.views[v].lim.x && inView(v, p, r)) { mask |= 1u << v; } }
  if (mask == 0u) { return; }
  for (var k = 0u; k < h.y; k++) {
    let l = tab[T_LEVEL + h.x + k];
    let lb = bitcast<vec2f>(l.zw);
    if (d < lb.x || d >= lb.y) { continue; }
    let nc = (l.y + CHUNK - 1u) / CHUNK;
    let at = atomicAdd(&ctr[CG + ${G.chunks}u], nc);
    if (at + nc > U.cap.z) { atomicAdd(&ctr[CG + ${G.overflow}u], 1u); }
    for (var j = 0u; j < nc && at + j < U.cap.z; j++) {
      let o = (at + j) * 4u;
      work[o] = i; work[o + 1u] = l.x + j * CHUNK; work[o + 2u] = min(CHUNK, l.y - j * CHUNK) | (mask << 8u); work[o + 3u] = bitcast<u32>(d);
    }
  }
}

@compute @workgroup_size(64) fn expand(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let total = min(atomicLoad(&ctr[CG + ${G.chunks}u]), U.cap.z) * CHUNK;
  for (var i = g.x; i < total; i += n.x * 64u) {
    let o = (i / CHUNK) * 4u; let k = i % CHUNK; let w = work[o + 2u];
    if (k >= (w & 255u)) { continue; }
    let ci = work[o + 1u] + k; let inst = work[o];
    let c = cl[ci];
    let d = bitcast<f32>(work[o + 3u]);
    if (d < c.band.x || d >= c.band.y) { continue; }
    let x = xf(inst);
    let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x);
    let mask = w >> 8u;
    if ((mask & 1u) != 0u && (c.info & 3u) < 3u && inView(0u, p, r)) { mainTest(ci, c, p, boxOf(x, extOf(c)), inst); }
    shadowTest(c, p, r, inst, mask);
  }
}

fn layout_(b0: u32, b1: u32, start: u32) -> u32 {
  var at = start;
  for (var k = 0u; k < BANKS; k++) { at = layout1(k, b0, b1, at); }
  return at;
}
fn layout1(bank: u32, b0: u32, b1: u32, start: u32) -> u32 {
  var at = start; var want = 0u;
  for (var b = b0; b < b1; b++) {
    let o = (bank * NB + b) * 8u;
    var n = atomicLoad(&ctr[o + 6u]);
    want += n;
    if (at + n > U.cap.y) { n = (max(U.cap.y, at) - at) / 3u * 3u; atomicAdd(&ctr[CG + ${G.overflow}u], 1u); }
    atomicStore(&ctr[o], n);
    atomicStore(&ctr[o + 1u], 1u);
    atomicStore(&ctr[o + 2u], at);
    if (b < 5u) {
      var q = at; let k0 = bank * NBIN + binBase(b);
      for (var i = 0u; i < binCount(b); i++) { atomicStore(&ctr[CBIN + (k0 + i) * 2u + 1u], q); q += atomicLoad(&ctr[CBIN + (k0 + i) * 2u]); }
    }
    at += n;
  }
  atomicAdd(&ctr[CG + ${G.idx}u], want);
  return at;
}

@compute @workgroup_size(1) fn finish() {
  var at = layout_(0u, select(3u, 2u, mode(${MODE.two}u)), 0u);
  at = layout_(${SHADOW0}u, ${SHADOW0}u + (U.n.z - 1u) * 2u, at);
  atomicStore(&ctr[CG + ${G.used}u], at);
  atomicStore(&ctr[CG + ${G.early}u], min(atomicLoad(&ctr[CG]), U.cap.x));
}
@compute @workgroup_size(1) fn finishLate() {
  atomicStore(&ctr[CG + ${G.used}u], layout_(2u, 5u, atomicLoad(&ctr[CG + ${G.used}u])));
}

@compute @workgroup_size(64) fn cullLate(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let total = min(atomicLoad(&ctr[CG + ${G.cand}u]), U.cap.w);
  for (var i = g.x; i < total; i += n.x * 64u) {
    let c = cl[work[U.scr.z + i * 2u]]; let inst = work[U.scr.z + i * 2u + 1u];
    var p = c.s.xyz; var e = extOf(c);
    if (inst != NONE) { let x = xf(inst); p = apply(x, p); e = boxOf(x, e); }
    if (hidden(U.vp, p, e, false)) { drop(c); continue; }
    let pass_ = c.info & 3u;
    emit(c, inst, select(3u + pass_, 2u, pass_ == 2u), p);
  }
}

var<workgroup> sk: array<vec2u, ${SORTN}>;
var<workgroup> sv: array<u32, ${SORTN}>;
var<workgroup> sn: u32;
var<workgroup> ssum: array<u32, 256>;
fn before(a: vec2u, b: vec2u) -> bool { return a.x < b.x || (a.x == b.x && a.y < b.y); }

// Exact order of blended clusters: bitonic sort, then prefix sum, in one workgroup.
@compute @workgroup_size(256) fn sortBlend(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let bank = wg.x;
  if (t == 0u) { sn = select(0u, atomicLoad(&ctr[CG + ${G.sorted}u + bank]), atomicLoad(&ctr[bank * NB * 8u + 16u]) > 0u); }
  let n = workgroupUniformLoad(&sn);
  if (n == 0u || n > ${SORTN}u) { return; }
  var m = 2u; while (m < n) { m <<= 1u; }
  for (var i = t; i < m; i += 256u) {
    if (i < n) { let w = U.scr.w + (bank * ${SORTN}u + i) * 4u; sk[i] = vec2u(work[w], work[w + 1u]); sv[i] = (work[w + 2u] << 10u) | work[w + 3u]; }
    else { sk[i] = vec2u(NONE); sv[i] = 0u; }
  }
  workgroupBarrier();
  for (var k = 2u; k <= m; k <<= 1u) {
    for (var j = k >> 1u; j > 0u; j >>= 1u) {
      for (var i = t; i < m; i += 256u) {
        let o = i ^ j;
        if (o > i) {
          let a = sk[i]; let b = sk[o];
          if (select(before(a, b), before(b, a), (i & k) == 0u)) { sk[i] = b; sk[o] = a; let v = sv[i]; sv[i] = sv[o]; sv[o] = v; }
        }
      }
      workgroupBarrier();
    }
  }
  let per = (m + 255u) / 256u;
  var sum = 0u;
  for (var i = t * per; i < min(m, (t + 1u) * per); i++) { sum += sv[i] & 1023u; }
  ssum[t] = sum;
  workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var v = 0u; if (t >= d) { v = ssum[t - d]; }
    workgroupBarrier();
    ssum[t] += v;
    workgroupBarrier();
  }
  var at = ssum[t] - sum;
  for (var i = t * per; i < min(n, (t + 1u) * per); i++) {
    let e = sv[i] >> 10u;
    ent[e].out = at; ent[e].key = NONE; // relative to the bucket start
    at += sv[i] & 1023u;
  }
}

// Marks the end of the frame for timing.
@compute @workgroup_size(1) fn mark() { atomicStore(&ctr[CG + 15u], 1u); }

fn srcAt(i: u32) -> u32 { return (src[i >> 1u] >> ((i & 1u) * 16u)) & 0xffffu; }

// 16 lanes per entry, striding over the list.
fn fillRange(g: u32, groups: u32, from_: u32) {
  let total = min(atomicLoad(&ctr[CG]), U.cap.x);
  let lane = g & 15u;
  for (var i = from_ + (g >> 4u); i < total; i += groups * 4u) {
    let e = ent[i];
    let b0 = atomicLoad(&ctr[e.bucket * 8u + 2u]);
    var o = e.out;
    if ((e.bucket % NB) < 5u && e.key != NONE) { o += atomicLoad(&ctr[CBIN + e.key * 2u + 1u]); } else { o += b0; }
    let end = b0 + atomicLoad(&ctr[e.bucket * 8u]);
    if (o >= end) { continue; }
    let tag = i << 10u;
    var flip = false;
    if (e.inst != NONE) { let x = xf(e.inst); flip = dot(x.a.xyz, cross(x.b.xyz, x.c.xyz)) < 0.0; }
    let cnt = min(e.count, end - o);
    for (var t = lane * 3u; t < cnt; t += 48u) {
      let a = srcAt(e.first + t); let b = srcAt(e.first + t + 1u); let c = srcAt(e.first + t + 2u);
      dst[o + t] = tag | a;
      dst[o + t + 1u] = tag | select(b, c, flip);
      dst[o + t + 2u] = tag | select(c, b, flip);
    }
  }
}
@compute @workgroup_size(64) fn fill(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) { fillRange(g.x, n.x, 0u); }
@compute @workgroup_size(64) fn fillLate(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) { fillRange(g.x, n.x, atomicLoad(&ctr[CG + ${G.early}u])); }
`; };
