// Keeps the buffer of merge-pack.js in step with the textures it holds. Whatever writes one of them after the
// first copy (queue writes, copies recorded in an encoder, render or compute passes) has those texels copied
// again, so no plugin has to announce that its texture changes.

const STORE = 0x08, TARGET = 0x10, SLOT = 256, SLOTS = 256, WORDS = [1, 1, 2, 4];
const PUT = ['dst[at.o.w + i] = pack4x8unorm(c);', 'dst[at.o.w + i] = pack4x8unorm(vec4f(enc(c.rgb), c.a));',
  'dst[at.o.w + i * 2u] = pack2x16float(c.rg); dst[at.o.w + i * 2u + 1u] = pack2x16float(c.ba);',
  'let u = bitcast<vec4u>(c); dst[at.o.w + i * 4u] = u.x; dst[at.o.w + i * 4u + 1u] = u.y; dst[at.o.w + i * 4u + 2u] = u.z; dst[at.o.w + i * 4u + 3u] = u.w;'];

const SHADER = (k) => /* wgsl */`
struct At { o: vec4u, r: vec4u }; // origin and first word of the level; size
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> at: At;
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= at.r.x || g.y >= at.r.y) { return; }
  let n = textureDimensions(src); let p = g + at.o.xyz;
  let c = textureLoad(src, p.xy, p.z, 0);
  let i = (p.z * n.y + p.y) * n.x + p.x;
  ${PUT[k]}
}`;

const list3 = (v) => typeof v?.[Symbol.iterator] === 'function';
const origin = (v) => (!v ? [0, 0, 0] : list3(v) ? [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0] : [v.x ?? 0, v.y ?? 0, v.z ?? 0]);
const extent = (v) => (list3(v) ? [v[0], v[1] ?? 1, v[2] ?? 1] : [v?.width ?? 0, v?.height ?? 1, v?.depthOrArrayLayers ?? 1]);

/** The object whose methods every caller reaches: the prototype of a real WebGPU object, else the object. */
const home = (o, C) => (C && o instanceof C ? C.prototype : o);
function wrap(o, k, f) {
  const g = o?.[k];
  if (typeof g !== 'function') return;
  o[k] = function (...a) { return f.call(this, g, a); };
}

// One set of hooks per prototype, shared by every packer on the page.
const hooked = new WeakMap();
function hooks(o, make) {
  let H = hooked.get(o);
  if (!H) { hooked.set(o, (H = { list: [] })); make(H.list); }
  return H.list;
}

/** Notes bind groups that hold storage textures. Call before plugins make theirs. */
export function watchGroups(d, views) {
  const groups = new WeakMap(), D = d.inner ?? globalThis.GPUDevice?.prototype ?? d;
  const texOf = (r) => (r && typeof r === 'object' ? views.get(r) ?? (r.usage !== undefined && r.format ? { t: r, desc: {} } : null) : null);
  wrap(D, 'createBindGroup', function (g, a) {
    const out = g.apply(this, a), E = a[0]?.entries;
    if (out && E) {
      let hit = null;
      for (const e of E) { const v = texOf(e?.resource); if (v && v.t.usage & STORE) (hit ??= []).push(v); }
      if (hit) groups.set(out, hit);
    }
    return out;
  });
  return groups;
}

/**
 * Copies `all` ([{ t, k, w, h, n, mips, at, e }]) into `buf` now and follows later writes.
 * `stats` counts the writes followed. Returns { fill, stats }.
 */
export function follower(W, all, buf, stats = { writes: 0, copies: 0, texels: 0, names: [] }) {
  const { d, views } = W, q = d.queue, G = globalThis;
  const Q = home(q, G.GPUQueue), E = G.GPUCommandEncoder?.prototype ?? W.encoder, R = G.GPURenderPassEncoder?.prototype ?? W.render, C = G.GPUComputePassEncoder?.prototype ?? W.compute;
  const byTex = new Map();
  const texOf = (r) => views.get(r) ?? (r && byTex.has(r) ? { t: r, desc: {} } : null);

  const layout = d.createBindGroupLayout({ entries: [
    { binding: 0, visibility: 4, texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' } },
    { binding: 1, visibility: 4, buffer: { type: 'storage' } },
    { binding: 2, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
  ] });
  const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), pipes = [];
  const pipe = (k) => (pipes[k] ??= d.createComputePipeline({ label: 'merge-pack', layout: pl, compute: { module: W.mk({ code: SHADER(k) }), entryPoint: 'main' } }));

  // Fixed slots copy whole levels; the ring after them carries rectangles of queued writes.
  const levels = [];
  for (const P of all) {
    P.levels = []; P.seen = false;
    let o = P.at;
    for (let l = 0; l < P.mips; l++) {
      const L = { P, l, o, w: Math.max(1, P.w >> l), h: Math.max(1, P.h >> l), slot: levels.length, dirty: null, group: null };
      P.levels.push(L); levels.push(L); o += L.w * L.h * P.n * WORDS[P.k];
    }
    byTex.set(P.t, P);
  }
  const U = new Uint32Array((levels.length + SLOTS) * (SLOT / 4)), ubuf = d.createBuffer({ label: 'merge-pack-at', size: U.byteLength, usage: 0x48 });
  const put = (s, L, [x, y, z, w, h]) => U.set([x, y, z, L.o, w, h, 0, 0], s * (SLOT / 4));
  for (const L of levels) put(L.slot, L, [0, 0, 0, L.w, L.h]);
  q.writeBuffer(ubuf, 0, U, 0, levels.length * (SLOT / 4));
  const group = (L) => (L.group ??= d.createBindGroup({ layout, entries: [
    { binding: 0, resource: L.P.t.createView({ dimension: '2d-array', baseMipLevel: L.l, mipLevelCount: 1 }) },
    { binding: 1, resource: { buffer: buf } }, { binding: 2, resource: { buffer: ubuf, size: 32 } }] }));
  const copy = (pass, L, s, w, h, n) => {
    pass.setPipeline(pipe(L.P.k)); pass.setBindGroup(0, group(L), [s * SLOT]);
    pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8), n);
  };
  const whole = (enc, list) => {
    if (!list.length) return;
    const pass = enc.beginComputePass({ label: 'merge-pack' });
    for (const L of list) copy(pass, L, L.slot, L.w, L.h, L.P.n);
    pass.end();
  };

  const submit = Q.submit, send = (enc) => submit.call(q, [enc.finish()]);
  let dirty = [];
  const flush = () => {
    if (!dirty.length) return;
    const list = dirty; dirty = [];
    for (let i = 0; i < list.length; i += SLOTS) {
      const part = list.slice(i, i + SLOTS), enc = d.createCommandEncoder({ label: 'merge-pack' }), pass = enc.beginComputePass({ label: 'merge-pack' });
      part.forEach((L, j) => {
        const [x0, y0, z0, x1, y1, z1] = L.dirty; L.dirty = null;
        put(levels.length + j, L, [x0, y0, z0, x1 - x0, y1 - y0]);
        copy(pass, L, levels.length + j, x1 - x0, y1 - y0, z1 - z0);
        stats.copies++; stats.texels += (x1 - x0) * (y1 - y0) * (z1 - z0);
      });
      pass.end();
      q.writeBuffer(ubuf, levels.length * SLOT, U, levels.length * (SLOT / 4), part.length * (SLOT / 4));
      send(enc);
    }
  };
  const note = (P) => { stats.writes++; if (!P.seen) { P.seen = true; stats.names.push(P.e.name); } };

  const F = {
    wrote(to, size) {
      const P = byTex.get(to?.texture), L = P?.levels[to.mipLevel ?? 0];
      if (!L) return;
      note(P);
      const [x, y, z] = origin(to.origin), [w, h, n] = extent(size);
      const r = [x, y, z, Math.min(L.w, x + w), Math.min(L.h, y + h), Math.min(P.n, z + n)];
      if (r[3] <= r[0] || r[4] <= r[1] || r[5] <= r[2]) return;
      if (L.dirty) { const o = L.dirty; for (let i = 0; i < 3; i++) { o[i] = Math.min(o[i], r[i]); o[i + 3] = Math.max(o[i + 3], r[i + 3]); } }
      else { L.dirty = r; dirty.push(L); }
    },
    flush,
    copied(enc, to) {
      const P = byTex.get(to?.texture), L = P?.levels[to.mipLevel ?? 0];
      if (L) { note(P); stats.copies++; whole(enc, [L]); }
    },
    /** Levels a pass may have written through these views. */
    touched(list, out = []) {
      for (const v of list) {
        const P = v && byTex.get(v.t); if (!P) continue;
        note(P);
        const b = v.desc.baseMipLevel ?? 0, n = v.desc.mipLevelCount ?? P.mips - b;
        for (const L of P.levels.slice(b, b + n)) if (!out.includes(L)) out.push(L);
      }
      return out;
    },
    texOf, has: (t) => byTex.has(t), whole: (enc, list) => { stats.copies += list.length; whole(enc, list); },
    gone(t) { const P = byTex.get(t); if (P) { byTex.delete(t); dirty = dirty.filter((L) => L.P !== P); } },
    groups: W.groups,
  };

  hooks(Q, (list) => {
    wrap(Q, 'writeTexture', function (g, a) { const r = g.apply(this, a); for (const f of list) f.wrote(a[0], a[3]); return r; });
    wrap(Q, 'copyExternalImageToTexture', function (g, a) { const r = g.apply(this, a); for (const f of list) f.wrote(a[1], a[2]); return r; });
    wrap(Q, 'submit', function (g, a) { for (const f of list) f.flush(); return g.apply(this, a); });
  }).push(F);
  if (E) hooks(E, (list) => {
    for (const k of ['copyTextureToTexture', 'copyBufferToTexture']) wrap(E, k, function (g, a) { const r = g.apply(this, a); for (const f of list) f.copied(this, a[1]); return r; });
  }).push(F);
  const T = G.GPUTexture?.prototype;
  if (T) hooks(T, (list) => wrap(T, 'destroy', function (g, a) { for (const f of list) f.gone(this); return g.apply(this, a); })).push(F);

  // Passes that may write a packed texture are followed by a copy once they end.
  const follow = (P, k, open) => hooks(P, (list) => {
    const live = new WeakMap();
    wrap(E, k, function (g, a) {
      const pass = g.apply(this, a);
      if (a[0]?.label !== 'merge-pack') { const s = open(list, a[0]); if (s) { s.enc = this; live.set(pass, s); } }
      return pass;
    });
    if (k === 'beginComputePass') {
      const set = P.setBindGroup;
      P.setBindGroup = function (i, b, ...rest) {
        const s = b && live.get(this);
        if (s) for (const f of list) { const v = f.groups?.get(b); if (v) (s.hit ??= new Map()).set(f, f.touched(v, s.hit.get(f) ?? [])); }
        return set.call(this, i, b, ...rest);
      };
    }
    const end = P.end;
    P.end = function () {
      const r = end.call(this), s = live.get(this);
      if (s?.hit) for (const [f, L] of s.hit) if (L.length) f.whole(s.enc, L);
      return r;
    };
  }).push(F);
  if (E && R && all.some((P) => P.t.usage & TARGET)) follow(R, 'beginRenderPass', (list, desc) => {
    let hit = null;
    for (const c of desc?.colorAttachments ?? []) if (c) for (const f of list) for (const r of [c.view, c.resolveTarget]) {
      const v = r && f.texOf(r);
      if (v && f.has(v.t)) (hit ??= new Map()).set(f, f.touched([v], hit.get(f) ?? []));
    }
    return hit && { hit };
  });
  if (E && C && W.groups && all.some((P) => P.t.usage & STORE)) follow(C, 'beginComputePass', () => ({ hit: null }));

  return { stats, fill() { const enc = d.createCommandEncoder({ label: 'merge-pack' }); whole(enc, levels); send(enc); } };
}
