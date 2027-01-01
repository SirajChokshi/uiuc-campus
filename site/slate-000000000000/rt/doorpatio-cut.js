// Cuts static scenery by kind out of the space an occupied interior takes. Stands in for rt/inlight.js's pass while
// the volume handed to `app.carve.set` carries `cut`:
//   cut: { grid: Float32Array(w*h*8), give }
// Per cell of the grid: [ground lo, ground hi, held lo, held hi], [room lo, room hi, growth lo, growth hi].
// `give` is what rt/hide.js's `give` takes; its `cuts` names each cluster's class.

import { counters, G, NB } from './render-cull.js';
import { extend } from './doorpatio.js';

/** Classes of static clusters. */
export const CUT = { none: 0, ground: 1, fence: 2, thing: 3, growth: 4 };

const code = (L, vert) => {
  const { g, bin } = counters(L.banks);
  return /* wgsl */`
const NB = ${NB}u; const CG = ${g}u; const CBIN = ${bin}u; const NONE = 0xffffffffu;
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };
struct M { at: vec4f, size: vec4u };   // at: x0, z0, 1/cell; size: w, h, entries, classes
@group(0) @binding(0) var<uniform> M0: M;
@group(0) @binding(1) var<storage, read> cells: array<vec4f>;
@group(0) @binding(2) var<storage, read> vw: array<u32>;
@group(0) @binding(3) var<storage, read> kinds: array<vec2u>;
@group(0) @binding(4) var<storage, read> ent: array<E>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var<storage, read> ctr: array<u32>;
${vert}
fn kindOf(first: u32) -> u32 {
  var a = 0u; var z = M0.size.w;
  while (a < z) {
    let m = (a + z) / 2u; let k = kinds[m];
    if (k.x == first) { return k.y; }
    if (k.x < first) { a = m + 1u; } else { z = m; }
  }
  return 0u;
}
fn within(y: f32, s: vec2f) -> bool { return y >= s.x && y <= s.y; }
fn cellAt(p: vec3f) -> i32 {
  let c = floor((p.xz - M0.at.xy) * M0.at.z);
  if (any(c < vec2f(0.0)) || c.x >= f32(M0.size.x) || c.y >= f32(M0.size.y)) { return -1; }
  return i32((u32(c.y) * M0.size.x + u32(c.x)) * 2u);
}
fn goes(kind: u32, p: vec3f, level: bool) -> bool {
  let i = cellAt(p);
  if (i < 0) { return false; }
  let a = cells[i]; let b = cells[i + 1];
  switch kind {
    case ${CUT.ground}u: { return within(p.y, a.xy); }
    case ${CUT.fence}u: { return within(p.y, a.xy) || (!level && (within(p.y, a.zw) || within(p.y, b.xy))); }
    case ${CUT.thing}u: { return within(p.y, a.zw) || within(p.y, b.xy); }
    default: { return within(p.y, a.zw) || within(p.y, b.zw) || within(p.y, a.xy); }
  }
}
fn run(g: u32, groups: u32, from_: u32) {
  let total = min(ctr[CG], M0.size.z);
  let lane = g & 15u;
  let lo = M0.at.xy; let hi = lo + vec2f(M0.size.xy) / M0.at.z;
  for (var i = from_ + (g >> 4u); i < total; i += groups * 4u) {
    let e = ent[i];
    let bk = e.bucket & 0xffffu; let kd = bk % NB;
    if (kd >= 8u || e.count < 3u || e.inst != NONE) { continue; }
    let kind = kindOf(e.first);
    if (kind == 0u) { continue; }
    let b0 = ctr[bk * 8u + 2u];
    var o = e.out;
    if (kd < 5u && e.key != NONE) { o += ctr[CBIN + (e.key & 0xffffu) * 2u + 1u]; } else { o += b0; }
    let end = b0 + ctr[bk * 8u];
    if (o >= end) { continue; }
    let cnt = min(e.count, end - o);
    for (var t = lane * 3u; t + 2u < cnt; t += 48u) {
      let ia = dst[o + t];
      let a = vert(e.base, ia & 1023u); let b = vert(e.base, dst[o + t + 1u] & 1023u); let c = vert(e.base, dst[o + t + 2u] & 1023u);
      let m = (a + b + c) / 3.0;
      if (any(m.xz < lo) || any(m.xz > hi)) { continue; }
      let n = cross(b - a, c - a);
      if (goes(kind, m, abs(n.y) > 0.7 * length(n))) { dst[o + t + 1u] = ia; dst[o + t + 2u] = ia; }
    }
  }
}
@compute @workgroup_size(64) fn early(@builtin(global_invocation_id) g: vec3u) { run(g.x, 1024u, 0u); }
@compute @workgroup_size(64) fn late(@builtin(global_invocation_id) g: vec3u) { run(g.x, 1024u, ctr[CG + ${G.early}u]); }
`;
};

/** Wraps rt/inlight.js's carver. `vert` is its WGSL for reading a vertex. */
export function withCut(api, app, L, vert, now) {
  const d = app.device, U = new Float32Array(8), I = new Uint32Array(U.buffer);
  let P = null, started = false, ready = false, ubuf = null, cells = null, kinds = null, group = null, seen = [], cur = null, stamp = -1, count = 0;
  const H = () => extend(app.renderer?.hide);
  const stats = { given: 0, cut: 0, error: '' };
  // instreet may search only the clusters culling found near the volume.
  const listed = app.instreet?.carve(code(L, vert), () => { const n = now(); return { ...n, ubuf, cells, tab: kinds, sync() { I[6] = n.entries; d.queue.writeBuffer(ubuf, 0, U); } }; });
  /** The four spans of each cell as one, in the form instreet bounds. */
  const spans = (v) => {
    const g = v.cut.grid, data = new Float32Array(v.w * v.h * 4);
    for (let i = 0; i < v.w * v.h; i++) {
      let lo = Infinity, hi = -Infinity;
      for (let k = i * 8; k < i * 8 + 8; k += 2) if (g[k] <= g[k + 1]) { lo = Math.min(lo, g[k]); hi = Math.max(hi, g[k + 1]); }
      data[i * 4] = lo; data[i * 4 + 1] = hi;
    }
    return { x0: v.x0, z0: v.z0, cell: v.cell, w: v.w, h: v.h, data };
  };
  const start = () => {
    if (started) return;
    started = true;
    listed?.build();
    const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
    const layout = d.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'read-only-storage'), b(4, 'read-only-storage'), b(5, 'storage'), b(6, 'read-only-storage')] });
    const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), module = d.createShaderModule({ label: 'doorpatio-cut', code: code(L, vert) });
    ubuf = d.createBuffer({ size: 32, usage: 0x48 });
    P = { layout };
    Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'doorpatio-cut', layout: pl, compute: { module, entryPoint } })))
      .then(([a, c]) => { P.early = a; P.late = c; ready = true; }, (e) => { stats.error = String(e?.message ?? e); app.fail?.(e); });
  };
  const fill = (buf, data, label) => {
    const bytes = Math.max(16, data.byteLength);
    if (!buf || buf.size < bytes) { buf?.destroy(); buf = d.createBuffer({ label, size: Math.ceil((bytes * 1.25) / 16) * 16, usage: 0x88 }); group = null; }
    if (data.byteLength) d.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
    return buf;
  };
  const refresh = () => {
    const h = H();
    if (stamp === h.giveStamp()) return;
    stamp = h.giveStamp();
    const list = h.giveClasses();
    count = stats.cut = list.length / 2;
    kinds = fill(kinds, list, 'doorpatio-kinds');
    I[7] = count; d.queue.writeBuffer(ubuf, 0, U);
  };
  const old = { set: api.set, run: api.run, prepare: api.prepare };
  const was = Object.getOwnPropertyDescriptor(api, 'on').get, wasReady = Object.getOwnPropertyDescriptor(api, 'ready').get;
  Object.defineProperties(api, {
    on: { get: () => !!cur || was.call(api) },
    ready: { get: () => (cur ? ready : wasReady.call(api)) },
  });
  api.doorpatio = stats;
  api.prepare = () => { old.prepare(); start(); };
  api.set = (v) => {
    const h = H();
    if (!v?.cut || !h?.give) {
      if (cur) { cur = null; h?.give(null); stats.given = stats.cut = 0; }
      old.set(v);
      return;
    }
    old.set(null);
    if (cur === v) return;
    cur = v;
    start();
    stats.given = h.give(v.cut.give);
    cells = fill(cells, v.cut.grid, 'doorpatio-cells');
    U[0] = v.x0; U[1] = v.z0; U[2] = 1 / v.cell; I[4] = v.w; I[5] = v.h;
    stamp = -1;
    refresh();
    listed?.set(spans(v));
  };
  api.run = (p, late) => {
    if (!cur) { old.run(p, late); return; }
    if (!ready) return;
    if (!late) refresh();
    if (!count || listed?.run(p, late)) return;
    const n = now(), list = [ubuf, cells, n.verts, kinds, n.ent, n.idx, n.ctr];
    if (!group || list.some((x, i) => x !== seen[i])) {
      seen = list;
      group = d.createBindGroup({ layout: P.layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    }
    if (I[6] !== n.entries) { I[6] = n.entries; d.queue.writeBuffer(ubuf, 0, U); }
    p.setBindGroup(0, group); p.setPipeline(late ? P.late : P.early); p.dispatchWorkgroups(1024);
  };
  return api;
}
