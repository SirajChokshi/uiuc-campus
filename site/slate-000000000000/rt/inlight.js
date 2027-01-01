// Clears scenery out of the volume an occupied interior takes, until the data names its buildings.
// After the index lists of the main view are filled, triangles inside the volume are made degenerate.
// Nothing runs and no pipeline changes while no volume is set.
//
//   app.carve.set({ x0, z0, cell, w, h, data })   data: Float32Array(w*h*4), per cell [lo, hi, core, ground]
//   app.carve.set(null)
// A triangle goes when its centre lies inside a span. Level ground up to `ground` stays; the screen mask clears it inside.
import { counters, G, NB } from './render-cull.js';
import { HEAD } from './geopack-codec.js';
import { beside, createCut } from './peek-cut.js';

const PACKED = /* wgsl */`
fn bits(at: u32, b0: u32, d: u32) -> u32 {
  let b = b0 + (d & 255u); let j = at + ${HEAD}u + (b >> 5u); let s = b & 31u;
  let x = (vw[j] >> s) | ((vw[j + 1u] << (31u - s)) << 1u);
  return extractBits(x, 0u, (d >> 8u) & 63u);
}
fn word(at: u32, b: u32, f: u32) -> f32 { let d = vw[at + f]; return bitcast<f32>(vw[at + f + 8u] + (bits(at, b, d) << ((d >> 16u) & 31u))); }
fn vert(at: u32, i: u32) -> vec3f { let b = i * ((vw[at] >> 21u) & 511u); return vec3f(word(at, b, 0u), word(at, b, 1u), word(at, b, 2u)); }`;
const PLAIN = `fn vert(at: u32, i: u32) -> vec3f { let o = (at + i) * 8u; return bitcast<vec3f>(vec3u(vw[o], vw[o + 1u], vw[o + 2u])); }`;

const code = (L, packed) => {
  const { g, bin } = counters(L.banks);
  return /* wgsl */`
const NB = ${NB}u; const CG = ${g}u; const CBIN = ${bin}u; const T_INST = ${L.inst}u; const NONE = 0xffffffffu;
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };
struct M { at: vec4f, size: vec4u };   // at: x0, z0, 1/cell; size: w, h, entries, indices
@group(0) @binding(0) var<uniform> M0: M;
@group(0) @binding(1) var<storage, read> cells: array<vec4f>;
@group(0) @binding(2) var<storage, read> vw: array<u32>;
@group(0) @binding(3) var<storage, read> tab: array<vec4u>;
@group(0) @binding(4) var<storage, read> ent: array<E>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var<storage, read> ctr: array<u32>;
${packed ? PACKED : PLAIN}
var<private> xa: vec4f; var<private> xb: vec4f; var<private> xc: vec4f;
fn world(e: E, i: u32) -> vec3f {
  let p = vert(e.base, i & 1023u);
  if (e.inst == NONE) { return p; }
  let q = vec4f(p, 1.0);
  return vec3f(dot(xa, q), dot(xb, q), dot(xc, q));
}
fn inside(p: vec3f, level: bool) -> bool {
  let c = floor((p.xz - M0.at.xy) * M0.at.z);
  if (any(c < vec2f(0.0)) || c.x >= f32(M0.size.x) || c.y >= f32(M0.size.y)) { return false; }
  let v = cells[u32(c.y) * M0.size.x + u32(c.x)];
  return p.y >= v.x && p.y <= v.y && !(level && p.y <= v.w);
}
fn run(g: u32, groups: u32, from_: u32) {
  let total = min(ctr[CG], M0.size.z);
  let lane = g & 15u;
  let lo = M0.at.xy; let hi = lo + vec2f(M0.size.xy) / M0.at.z;
  for (var i = from_ + (g >> 4u); i < total; i += groups * 4u) {
    let e = ent[i];
    let bk = e.bucket & 0xffffu; let kind = bk % NB;
    if (kind >= 8u || e.count < 3u) { continue; }
    let b0 = ctr[bk * 8u + 2u];
    var o = e.out;
    if (kind < 5u && e.key != NONE) { o += ctr[CBIN + e.key * 2u + 1u]; } else { o += b0; }
    let end = b0 + ctr[bk * 8u];
    if (o >= end) { continue; }
    if (e.inst != NONE) { let k = T_INST + e.inst * 4u; xa = bitcast<vec4f>(tab[k]); xb = bitcast<vec4f>(tab[k + 1u]); xc = bitcast<vec4f>(tab[k + 2u]); }
    let cnt = min(e.count, end - o);
    for (var t = lane * 3u; t + 2u < cnt; t += 48u) {
      let ia = dst[o + t];
      let a = world(e, ia); let b = world(e, dst[o + t + 1u]); let c = world(e, dst[o + t + 2u]);
      let m = (a + b + c) / 3.0;
      if (any(m.xz < lo) || any(m.xz > hi)) { continue; }
      let n = cross(b - a, c - a);
      if (inside(m, abs(n.y) > 0.7 * length(n))) { dst[o + t + 1u] = ia; dst[o + t + 2u] = ia; }
    }
  }
}
@compute @workgroup_size(64) fn early(@builtin(global_invocation_id) g: vec3u) { run(g.x, 1024u, 0u); }
@compute @workgroup_size(64) fn late(@builtin(global_invocation_id) g: vec3u) { run(g.x, 1024u, ctr[CG + ${G.early}u]); }
`;
};

import { withCut } from './doorpatio-cut.js';
import { spares, sparing, withPorch } from './walkin-exit-cutview.js';
/** `now()` gives { verts, tab, ent, idx, ctr, entries, indices }. */
// peek's cut runs beside whichever carver is in use.
export function createCarve(app, L, packed, now) { const b = spares(plainCarve(app, L, packed, now)), c = withPorch(withCut(b, app, L, packed ? PACKED : PLAIN, now), app, L, packed ? PACKED : PLAIN, now, b); return app.peek ? beside(c, (app.peek.cut = createCut(app, L, packed, now))) : c; }
function plainCarve(app, L, packed, now) {
  const d = app.device, U = new Float32Array(8), I = new Uint32Array(U.buffer);
  let on = false, ready = false, started = false, P = null, ubuf = null, cells = null, group = null, seen = [];
  const start = () => {
    started = true;
    const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
    const layout = d.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'read-only-storage'), b(4, 'read-only-storage'), b(5, 'storage'), b(6, 'read-only-storage')] });
    const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), module = d.createShaderModule({ label: 'inlight-carve', code: sparing(code(L, packed)) });
    ubuf = d.createBuffer({ size: 32, usage: 0x48 });
    P = { layout };
    Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'inlight-carve', layout: pl, compute: { module, entryPoint } })))
      .then(([a, c]) => { P.early = a; P.late = c; ready = true; }, (e) => { api.error = String(e?.message ?? e); app.fail?.(e); });
  };
  // instreet may search only the clusters culling found near the volume.
  const listed = app.instreet?.carve(sparing(code(L, packed)), () => { const n = now(); return { ...n, ubuf, cells, sync() { I[6] = n.entries; I[7] = n.indices; d.queue.writeBuffer(ubuf, 0, U); } }; });
  const api = {
    error: '',
    get on() { return on; },
    get ready() { return ready; },
    prepare() { if (!started) { start(); listed?.build(); } },
    set(v) {
      on = !!v; listed?.set(v);
      if (!v) return;
      api.prepare();
      const bytes = v.spare ? v.data.byteLength : v.w * v.h * 16;
      if (!cells || cells.size < bytes) { cells?.destroy(); cells = d.createBuffer({ label: 'inlight-cells', size: Math.ceil(bytes * 1.25 / 16) * 16, usage: 0x88 }); group = null; }
      d.queue.writeBuffer(cells, 0, v.data, 0, bytes / 4);
      U[0] = v.x0; U[1] = v.z0; U[2] = 1 / v.cell; U[3] = v.spare ? 1 : 0; I[4] = v.w; I[5] = v.h;
      d.queue.writeBuffer(ubuf, 0, U);
    },
    run(p, late) {
      if (!on || !ready || listed?.run(p, late)) return;
      const n = now(), list = [ubuf, cells, n.verts, n.tab, n.ent, n.idx, n.ctr];
      if (!group || list.some((x, i) => x !== seen[i])) {
        seen = list;
        group = d.createBindGroup({ layout: P.layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) });
        I[6] = n.entries; I[7] = n.indices; d.queue.writeBuffer(ubuf, 0, U);
      }
      p.setBindGroup(0, group); p.setPipeline(late ? P.late : P.early); p.dispatchWorkgroups(1024);
    },
  };
  return api;
}
