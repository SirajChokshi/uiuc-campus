// Drops scenery that no opening of an occupied interior can show. The embedder hands over, for one frame, the
// tiles of depth it wrote where the room's walls cover the view (src/cutover/inmask-cover.ts).
// Clusters wholly behind that cover are dropped in the first culling pass, from this frame's cover and also when
// their box crosses the screen edge or the near plane. Single triangles behind it are then made degenerate.
//
//   app.inmask.prepare()
//   app.inmask.use({ tiles, cols, rows, cull, tris })   before the frame's culling; holds for that frame only.
//       tiles: storage buffer of one f32 depth per tile, row by row from the top; above 1 where open.
//   app.inmask.stats                      { dropped, cut } triangles of the latest frame read back
//
// The kernels are built on first need and stand in for the renderer's own only on such frames.
import { counters, G, NB } from './render-cull.js';
import { HEAD } from './geopack-codec.js';
import { cullWGSL as faster } from './gc/core-cull.js';

/** Spare counters: indices of dropped clusters, and of cut triangles. */
const DROPPED = 12, CUT = 13;
const HEADW = 80, LEVELS = 10;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`inmask: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };

/** Levels of the pyramid over a grid of tiles. */
export function levels(w, h) {
  const list = [];
  let at = HEADW;
  for (;;) {
    list.push({ w, h, at }); at += w * h;
    if ((w === 1 && h === 1) || list.length === LEVELS) break;
    w = Math.ceil(w / 2); h = Math.ceil(h / 2);
  }
  return { list, size: at };
}

export const PYR = /* wgsl */`
@group(0) @binding(0) var<storage, read> tiles: array<f32>;
@group(0) @binding(1) var<storage, read_write> pyr: array<f32>;
@compute @workgroup_size(64) fn base(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < u32(pyr[16]) * u32(pyr[17])) { pyr[${HEADW}u + g.x] = tiles[g.x]; }
}
// Every coarser level in turn, in one workgroup.
@compute @workgroup_size(256) fn reduce(@builtin(local_invocation_index) i: u32) {
  let count = u32(pyr[18]);
  for (var l = 1u; l < ${LEVELS}u; l++) {
    if (l < count) {
      let a = 36u + l * 4u; let b = a + 4u;
      let p = vec3u(vec3f(pyr[a], pyr[a + 1u], pyr[a + 2u])); let q = vec3u(vec3f(pyr[b], pyr[b + 1u], pyr[b + 2u]));
      for (var k = i; k < q.x * q.y; k += 256u) {
        let s = vec2u(k % q.x, k / q.x) * 2u; let t = min(s + 1u, p.xy - 1u);
        pyr[q.z + k] = max(max(pyr[p.z + s.y * p.x + s.x], pyr[p.z + s.y * p.x + t.x]), max(pyr[p.z + t.y * p.x + s.x], pyr[p.z + t.y * p.x + t.x]));
      }
    }
    storageBarrier();
  }
}`;

// Layout of `im`: 0..15 view-projection; 16 cols, rows, levels, near; 20 screen w, h, proj[10], proj[14];
// 24 eye; 28 forward; 32 right per ndc x; 36 up per ndc y; 40.. per level w, h, offset, 0.
const COMMON = (group, binding) => /* wgsl */`
@group(${group}) @binding(${binding}) var<storage, read> im: array<vec4f>;
var<private> imM: mat4x4f; var<private> imG: vec4f; var<private> imS: vec4f;
fn imLoad() { imM = mat4x4f(im[0], im[1], im[2], im[3]); imG = im[4]; imS = im[5]; }
fn imAt(l: vec3u, x: u32, y: u32) -> f32 { let i = l.z + y * l.x + x; return im[i >> 2u][i & 3u]; }
fn imLv(l: u32) -> vec3u { return vec3u(im[10u + l].xyz); }
fn imZ(w: f32) -> f32 { return imS.w / w - imS.z; }
/** Level whose texels number at most about n along the longer side. */
fn imLevel(r: vec4u, n: f32) -> u32 { return min(u32(max(ceil(log2(f32(max(r.z - r.x, r.w - r.y) + 1u) / n)), 0.0)), u32(imG.z) - 1u); }
/** Tile range of an ndc rectangle, one pixel wider. */
fn imRect(lo: vec2f, hi: vec2f) -> vec4u {
  let size = imG.xy; let pad = size / imS.xy;
  let a = vec2f(lo.x, -hi.y) * 0.5 + 0.5; let b = vec2f(hi.x, -lo.y) * 0.5 + 0.5;
  return vec4u(vec2u(clamp(a * size - pad, vec2f(0.0), size - 1.0)), vec2u(clamp(b * size + pad, vec2f(0.0), size - 1.0)));
}
/** Whether every tile of r is covered nearer than z, reading about n x n texels. */
fn imCovered(r: vec4u, z: f32, n: f32) -> bool {
  let l = imLevel(r, n); let L = imLv(l);
  let a = r.xy >> vec2u(l); let b = r.zw >> vec2u(l);
  let mid = (r.xy + r.zw) / 2u;
  if (imAt(imLv(0u), mid.x, mid.y) >= z) { return false; }
  for (var y = a.y; y <= b.y; y++) { for (var x = a.x; x <= b.x; x++) { if (imAt(L, x, y) >= z) { return false; } } }
  return true;
}`;

const BOX = /* wgsl */`
/** Least view depth at which rays through the tiles of r can meet the box. */
fn imEnter(r: vec4u, lo: vec3f, hi: vec3f, w0: f32) -> f32 {
  let a = vec2f(r.xy) / imG.xy; let b = vec2f(r.zw + 1u) / imG.xy;
  let R = im[8].xyz; let V = im[9].xyz;
  let ra = R * (a.x * 2.0 - 1.0); let rb = R * (b.x * 2.0 - 1.0); let ua = V * (1.0 - b.y * 2.0); let ub = V * (1.0 - a.y * 2.0);
  let f = im[7].xyz;
  let dmin = f + min(ra, rb) + min(ua, ub); let dmax = f + max(ra, rb) + max(ua, ub);
  // Along each axis on which the box lies wholly to one side of the eye.
  let up = select(vec3f(0.0), select(vec3f(1e30), lo / max(dmax, vec3f(1e-6)), dmax > vec3f(1e-6)), lo > vec3f(0.0));
  let dn = select(vec3f(0.0), select(vec3f(1e30), hi / min(dmin, vec3f(-1e-6)), dmin < vec3f(-1e-6)), hi < vec3f(0.0));
  let w = max(up, dn);
  return max(w0, max(w.x, max(w.y, w.z)));
}
/** Whether the box shows in none of the tiles of r, judged by where it enters each part of r. */
fn imBehind(r: vec4u, c: vec3f, e: vec3f, w0: f32, w1: f32) -> bool {
  let eye = im[6].xyz; let lo = c - e - eye; let hi = c + e - eye;
  let l = imLevel(r, 4.0); let L = imLv(l); let s = 1u << l;
  let a = r.xy >> vec2u(l); let b = r.zw >> vec2u(l);
  for (var y = a.y; y <= b.y; y++) {
    for (var x = a.x; x <= b.x; x++) {
      let q = vec4u(max(r.xy, vec2u(x, y) * s), min(r.zw, vec2u(x, y) * s + s - 1u));
      let w = imEnter(q, lo, hi, w0);
      if (w > w1) { continue; }
      let z = imZ(w);
      if (imAt(L, x, y) >= z && (l == 0u || !imCovered(q, z, 4.0))) { return false; }
    }
  }
  return true;
}
fn imHides(c: vec3f, e: vec3f) -> bool {
  imLoad();
  let o = imM * vec4f(c, 1.0);
  let ax = imM[0] * e.x; let ay = imM[1] * e.y; let az = imM[2] * e.z;
  let rw = abs(ax.w) + abs(ay.w) + abs(az.w);
  let wmin = o.w - rw; let wmax = o.w + rw; let near = imG.w;
  if (wmax < near) { return false; }
  var lo = vec2f(-1.0); var hi = vec2f(1.0);
  if (wmin > near) {
    lo = vec2f(1e9); hi = vec2f(-1e9);
    for (var i = 0u; i < 8u; i++) {
      let s = vec3f(select(-1.0, 1.0, (i & 1u) != 0u), select(-1.0, 1.0, (i & 2u) != 0u), select(-1.0, 1.0, (i & 4u) != 0u));
      let q = o + ax * s.x + ay * s.y + az * s.z;
      let p = q.xy / q.w;
      lo = min(lo, p); hi = max(hi, p);
    }
    if (any(lo > vec2f(1.001)) || any(hi < vec2f(-1.001))) { return true; }
  }
  let r = imRect(lo, hi);
  let w0 = max(wmin, near);
  if (imCovered(r, imZ(w0), 6.0)) { return true; }
  // Deep boxes, such as ground reaching under the eye, may enter each part of the view only far off.
  if (max(r.z - r.x, r.w - r.y) < 8u || wmax - w0 < max(2.0, w0)) { return false; }
  return imBehind(r, c, e, w0, wmax);
}
fn imDrop(c: Cl, p: vec3f, e: vec3f) -> bool {
  if (mode(4u) || !imHides(p, e)) { return false; }
  drop(c); atomicAdd(&ctr[CG + ${DROPPED}u], c.count);
  return true;
}
`;

/** The renderer's culling with the cover's test after its own, for the clusters that would be drawn. */
export function cullPatch(src) {
  const head = 'fn mainTest(ci: u32, c: Cl, p: vec3f, e: vec3f, inst: u32) {';
  let s = swap(src, head, `${COMMON(1, 0)}\n${BOX}\n${head}`);
  s = swap(s, '  emit(c, inst, pass_, p);\n}', '  if (imDrop(c, p, e)) { return; }\n  emit(c, inst, pass_, p);\n}');
  return swap(s, 'emit(c, inst, select(3u + pass_, 2u, pass_ == 2u), p);', 'if (imDrop(c, p, e)) { continue; }\n    emit(c, inst, select(3u + pass_, 2u, pass_ == 2u), p);');
}

const PACKED = /* wgsl */`
fn bits(at: u32, b0: u32, d: u32) -> u32 {
  let b = b0 + (d & 255u); let j = at + ${HEAD}u + (b >> 5u); let s = b & 31u;
  let x = (vw[j] >> s) | ((vw[j + 1u] << (31u - s)) << 1u);
  return extractBits(x, 0u, (d >> 8u) & 63u);
}
fn stride(at: u32) -> u32 { return (vw[at] >> 21u) & 511u; }
fn word(at: u32, b: u32, f: u32) -> f32 { let d = vw[at + f]; return bitcast<f32>(vw[at + f + 8u] + (bits(at, b, d) << ((d >> 16u) & 31u))); }
fn vert(at: u32, i: u32) -> vec3f { let b = i * stride(at); return vec3f(word(at, b, 0u), word(at, b, 1u), word(at, b, 2u)); }
fn matOf(at: u32, i: u32) -> u32 {
  let d = vw[at + 7u]; let base = vw[at + 15u]; let x = bits(at, i * stride(at), d);
  if ((d & 0x80000000u) != 0u) { return vw[at + base + x] & 0xffffu; }
  return (base + (x << ((d >> 16u) & 31u))) & 0xffffu;
}`;
const PLAIN = `fn vert(at: u32, i: u32) -> vec3f { let o = (at + i) * 8u; return bitcast<vec3f>(vec3u(vw[o], vw[o + 1u], vw[o + 2u])); }
fn matOf(at: u32, i: u32) -> u32 { return vw[(at + i) * 8u + 7u] & 0xffffu; }`;

const fl = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));

/** How far a material's vertices may move, as the engine pads its clusters. Negative: leave its triangles be. */
export function reachWGSL(o) {
  if (!o?.moves) return 'fn reach(k: u32, p: u32) -> f32 { return 0.0; }';
  const out = [];
  if (o.wind) out.push(`if ((fl & 64u) != 0u${o.wind.all ? ' || fam == 3u' : ''}) { r = max(r, ${fl(Math.max(0.6, 0.6 * (o.wind.strength ?? 1)))}); }`);
  for (const v of o.vertex ?? []) {
    const cond = v.families?.length ? v.families.map((f) => `fam == ${f}u`).join(' || ') : v.all ? 'true' : '(fl & 128u) != 0u';
    const body = String(v.body ?? ''), reach = v.reach ?? 0.5;
    if (body.includes('if (mode == 4u)') && body.includes('leafShape')) {
      // Tree impostors turn about their trunk.
      const wind = +(/let fadeK = [^;]*\* ([0-9.]+);/.exec(body)?.[1] ?? 4);
      out.push(`if (${cond}) { if (((p >> 20u) & 15u) == 10u && ((p >> 8u) & 15u) == 4u) { return -1.0; } r = max(r, ${fl(Math.max(reach, 0.6 + 0.3 * wind))}); }`);
    } else if (reach <= 0.05) out.push(`if (${cond}) { r = max(r, ${fl(reach)}); }`);
    else out.push(`if (${cond}) { return -1.0; }`);
  }
  return `fn reach(k: u32, p: u32) -> f32 { let fam = k & 255u; let fl = k >> 8u; var r = 0.0;\n${out.join('\n')}\nreturn r; }`;
}

export function trisWGSL(L, packed, o) {
  const { g, bin } = counters(L.banks);
  return /* wgsl */`
const NB = ${NB}u; const CG = ${g}u; const CBIN = ${bin}u; const T_INST = ${L.inst}u; const T_MAT = ${L.mat}u; const NONE = 0xffffffffu;
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };
@group(0) @binding(0) var<storage, read> vw: array<u32>;
@group(0) @binding(1) var<storage, read> tab: array<vec4u>;
@group(0) @binding(2) var<storage, read> ent: array<E>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;
@group(0) @binding(4) var<storage, read_write> ctr: array<atomic<u32>>;
${COMMON(0, 5)}
${packed ? PACKED : PLAIN}
${reachWGSL(o)}
var<private> xa: vec4f; var<private> xb: vec4f; var<private> xc: vec4f;
var<private> moved: bool;
var<workgroup> gone: atomic<u32>;
fn world(e: E, i: u32) -> vec3f {
  let p = vert(e.base, i & 1023u);
  if (!moved) { return p; }
  let q = vec4f(p, 1.0);
  return vec3f(dot(xa, q), dot(xb, q), dot(xc, q));
}
fn reachOf(e: E, i: u32) -> f32 { let m = T_MAT + (e.matBase + matOf(e.base, i & 1023u)) * 4u; return reach(tab[m + 1u].w, tab[m + 3u].w); }
fn hidden(a: vec3f, b: vec3f, c: vec3f, pad: f32) -> bool {
  let near = imG.w;
  if (pad > 0.0) {
    let lo3 = min(a, min(b, c)); let hi3 = max(a, max(b, c));
    let e = (hi3 - lo3) * 0.5 + pad;
    let o = imM * vec4f((lo3 + hi3) * 0.5, 1.0);
    let ax = abs(imM[0].xyw) * e.x + abs(imM[1].xyw) * e.y + abs(imM[2].xyw) * e.z;
    let w = o.w - ax.z;
    if (w <= near) { return false; }
    let w1 = o.w + ax.z;
    let l = o.xy - ax.xy; let h = o.xy + ax.xy;
    let lo = min(l / w, l / w1); let hi = max(h / w, h / w1);
    if (any(lo > vec2f(1.001)) || any(hi < vec2f(-1.001))) { return true; }
    return imCovered(imRect(lo, hi), imZ(w), 2.0);
  }
  let p = imM * vec4f(a, 1.0); let q = imM * vec4f(b, 1.0); let s = imM * vec4f(c, 1.0);
  // Wholly outside one side of the view.
  if ((p.x > p.w && q.x > q.w && s.x > s.w) || (p.x < -p.w && q.x < -q.w && s.x < -s.w) || (p.y > p.w && q.y > q.w && s.y > s.w) || (p.y < -p.w && q.y < -q.w && s.y < -s.w)) { return true; }
  let w = min(p.w, min(q.w, s.w));
  if (w <= near) { return false; }
  let u = p.xy / p.w; let v = q.xy / q.w; let t = s.xy / s.w;
  return imCovered(imRect(min(u, min(v, t)), max(u, max(v, t))), imZ(w), 2.0);
}
fn run(g: u32, groups: u32, from_: u32) {
  let total = min(atomicLoad(&ctr[CG]), arrayLength(&ent));
  let lane = g & 31u;
  imLoad();
  var n = 0u;
  for (var i = from_ + (g >> 5u); i < total; i += groups * 2u) {
    let e = ent[i];
    let bk = e.bucket & 0xffffu; let kind = bk % NB;
    if (kind >= 8u || e.count < 3u) { continue; }
    let b0 = atomicLoad(&ctr[bk * 8u + 2u]);
    var o = e.out;
    if (kind < 5u && e.key != NONE) { o += atomicLoad(&ctr[CBIN + e.key * 2u + 1u]); } else { o += b0; }
    let end = b0 + atomicLoad(&ctr[bk * 8u]);
    if (o >= end) { continue; }
    moved = e.inst != NONE;
    if (moved) { let k = T_INST + e.inst * 4u; xa = bitcast<vec4f>(tab[k]); xb = bitcast<vec4f>(tab[k + 1u]); xc = bitcast<vec4f>(tab[k + 2u]); }
    let cnt = min(e.count, end - o);
    var last = 0xffffffffu; var pad = 0.0;
    for (var t = lane * 3u; t + 2u < cnt; t += 96u) {
      let ia = dst[o + t]; let ib = dst[o + t + 1u]; let ic = dst[o + t + 2u];
      if (ia == ib) { continue; }
      let mk = matOf(e.base, ia & 1023u);
      if (mk != last) { last = mk; pad = reachOf(e, ia); }
      if (pad < 0.0) { continue; }
      if (hidden(world(e, ia), world(e, ib), world(e, ic), pad)) { dst[o + t + 1u] = ia; dst[o + t + 2u] = ia; n += 3u; }
    }
  }
  if (n > 0u) { atomicAdd(&gone, n); }
}
fn total_(l: u32) { workgroupBarrier(); if (l == 0u) { let n = atomicLoad(&gone); if (n > 0u) { atomicAdd(&ctr[CG + ${CUT}u], n); } } }
@compute @workgroup_size(64) fn early(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u, @builtin(local_invocation_index) l: u32) { run(g.x, n.x, 0u); total_(l); }
@compute @workgroup_size(64) fn late(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u, @builtin(local_invocation_index) l: u32) { run(g.x, n.x, atomicLoad(&ctr[CG + ${G.early}u])); total_(l); }
`;
}

/**
 * `R`: { src, layout, config, now() -> { verts, tab, ent, idx, ctr } }.
 * Returns the handle the renderer calls around its culling.
 */
export function createInmask(app, L, packed, R) {
  const d = app.device, H = new Float32Array(HEADW);
  let started = false, cutAsked = false, K = null, T = null, Y = null, now = null, live = false, G = null, tg = null, seen = [];
  const api = {
    error: '', stats: { dropped: 0, cut: 0 },
    /** For tools: the counters, and the words holding dropped and cut indices. */
    get counters() { const g = counters(L.banks).g; return { buf: R.now().ctr, banks: L.banks, dropped: g + DROPPED, cut: g + CUT }; },
    get ready() { return !!Y && !!(K || T); },
    prepare() { if (!started) start(); },
    use(v) { now = v && v.tiles && v.cols > 0 && v.rows > 0 ? v : null; if (now) { api.prepare(); if (now.tris && !cutAsked) cutStart(); } },
  };
  const fail = (e) => { api.error = String(e?.message ?? e).slice(0, 300); console.warn('[inmask]', api.error); };
  const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
  const build = (label, layout, groups, code, names) => {
    const pl = d.createPipelineLayout({ bindGroupLayouts: groups }), module = d.createShaderModule({ label, code });
    return Promise.all(names.map((entryPoint) => d.createComputePipelineAsync({ label: `${label}-${entryPoint}`, layout: pl, compute: { module, entryPoint } })))
      .then((list) => ({ layout, ...Object.fromEntries(names.map((n, i) => [n, list[i]])) }));
  };
  function start() {
    started = true;
    const ro = 'read-only-storage', rw = 'storage';
    const yl = d.createBindGroupLayout({ entries: [b(0, ro), b(1, rw)] });
    build('inmask-pyr', yl, [yl], PYR, ['base', 'reduce']).then((x) => { Y = x; }, fail);
    try {
      let src = R.src;
      if (app.gc?.core?.on && app.on?.('gc-core-cull') !== false) { try { src = faster(src); } catch { /* the plain kernels serve */ } }
      const kl = d.createBindGroupLayout({ entries: [b(0, ro)] });
      build('inmask-cull', kl, [R.layout, kl], cullPatch(src), ['cullStatic', 'expand', 'cullLate']).then((x) => { K = x; }, fail);
    } catch (e) { fail(e); }
  }
  function cutStart() {
    cutAsked = true;
    const ro = 'read-only-storage', rw = 'storage';
    const tl = d.createBindGroupLayout({ entries: [b(0, ro), b(1, ro), b(2, ro), b(3, rw), b(4, rw), b(5, ro)] });
    build('inmask-tris', tl, [tl], trisWGSL(L, packed, R.config), ['early', 'late']).then((x) => { T = x; }, fail);
  }
  function fit(v) {
    if (G && G.tiles === v.tiles && G.cols === v.cols && G.rows === v.rows) return G;
    if (!G || G.cols !== v.cols || G.rows !== v.rows) {
      G?.buf.destroy();
      const { list, size } = levels(v.cols, v.rows);
      G = { cols: v.cols, rows: v.rows, list, buf: d.createBuffer({ label: 'inmask-pyr', size: Math.ceil(size / 4) * 16, usage: 0x88 }), k: null };
      H.fill(0); H[16] = v.cols; H[17] = v.rows; H[18] = list.length;
      list.forEach((l, i) => H.set([l.w, l.h, l.at], 40 + i * 4));
    }
    G.tiles = v.tiles;
    G.y = d.createBindGroup({ layout: Y.layout, entries: [{ binding: 0, resource: { buffer: v.tiles } }, { binding: 1, resource: { buffer: G.buf } }] });
    return G;
  }
  return {
    api,
    /** Opens the frame's culling and returns the kernels to cull with. */
    kernels(p, C, f) {
      live = false;
      if (!now) return C;
      if (!app.solo || !Y) { now = null; return C; }
      const g = fit(now), P = f.proj, V = f.view;
      H.set(f.viewProj, 0);
      H[19] = P[14] / P[10]; H[20] = f.width; H[21] = f.height; H[22] = P[10]; H[23] = P[14];
      for (let i = 0; i < 3; i++) {
        const r = V[i * 4], u = V[i * 4 + 1], k = V[i * 4 + 2];
        H[24 + i] = f.eye[i];
        // Jitter shifts clip x by -proj[8] for each unit of depth.
        H[28 + i] = -k + (r * P[8]) / P[0] + (u * P[9]) / P[5];
        H[32 + i] = r / P[0]; H[36 + i] = u / P[5];
      }
      d.queue.writeBuffer(g.buf, 0, H);
      p.setBindGroup(0, g.y);
      p.setPipeline(Y.base); p.dispatchWorkgroups(Math.ceil((g.cols * g.rows) / 64));
      p.setPipeline(Y.reduce); p.dispatchWorkgroups(1);
      live = true;
      if (!K || !now.cull) return C;
      g.k ??= d.createBindGroup({ layout: K.layout, entries: [{ binding: 0, resource: { buffer: g.buf } }] });
      p.setBindGroup(1, g.k);
      return (K.all ??= { ...C, cullStatic: K.cullStatic, expand: K.expand, cullLate: K.cullLate });
    },
    /** The same for the second culling pass. */
    later(p, C) {
      if (!live || !now.cull || !K || !G.k) return C;
      p.setBindGroup(1, G.k);
      return K.all ?? C;
    },
    tris(p, late, groups) {
      if (!live || !T || !now.tris) return;
      const n = R.now(), list = [n.verts, n.tab, n.ent, n.idx, n.ctr, G.buf];
      if (!tg || list.some((x, i) => x !== seen[i])) { seen = list; tg = d.createBindGroup({ layout: T.layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) }); }
      p.setBindGroup(0, tg); p.setPipeline(late ? T.late : T.early); p.dispatchWorkgroups(Math.min(late ? 256 : 1024, groups * 2));
    },
    end() { now = null; live = false; },
    read(u, at) { api.stats.dropped = u[at + DROPPED] / 3; api.stats.cut = u[at + CUT] / 3; },
  };
}
