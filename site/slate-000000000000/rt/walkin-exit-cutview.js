// Keeps part of a hidden building drawn in the main view: what of its exterior stands before the doorway one is
// about to leave by. Clusters reaching into that space stay drawn while their key is hidden, and after the index
// lists are filled their triangles outside it are made degenerate.
//
//   app.carve.porch.prepare()
//   app.carve.porch.set({ keys, x0, z0, cell, w, h, data, at, most })   data: Float32Array(w*h*4)
//   app.carve.porch.set(null)
//   app.carve.porch.follow(ms)    spends up to `ms` choosing clusters for what was set
//   app.carve.porch.shield        where kept parts stand now, laid out as `set` takes it, or null
// Per cell [lo, hi, cutLo, cutHi]: a triangle stays when its centre lies between lo and hi and outside cutLo..cutHi.
// `most` bounds the triangles of the clusters kept; those nearest `at` ([x, z]) come first.
//
// The pass has no search loop, early exit or `continue`, and is tried on made-up lists before use, as rt/peek-cut.js
// does: on Apple GPUs a search with an early return miscompiled.
import { counters, G, NB } from './render-cull.js';
import { packBlock } from './geopack-codec.js';
import { isPacked } from './mxvpack-wgsl.js';

const GROUPS = 256, NONE = 0xffffffff;
/** Words per table slot (first index, vertex base, index count, 1) and slots per bucket. */
const SLOT = 4, WAYS = 4;
const PATIENCE = 20000;
/** Milliseconds spent choosing in one frame unless told otherwise. */
const SLICE = 1;
/** Metres around kept clusters that screen masks leave alone. */
const RIM = 0.1;
/** Stand-in rooms behind glass, far shells and films over walls. */
const SKIP = /^(shadow|caster)|occluder|farshell|far_shell|^emissive_.*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby|foyer|shop|hall|office|atlas|floor|near|mid|wear|display|menu|counter)|(^|_)(interior|inside|lobby)(_|$)|weather|grime|stain|decal|halo|glow/i;

/** Whether a material of a layer may stay drawn. */
export function keeps(m) {
  if (!m) return true;
  const f = m.family;
  if (f === 100 || f === 5 || f === 2 || f === 'decal' || f === 'ground') return false;
  return !SKIP.test(String(m.name ?? '').split('/').pop());
}

const hash = (k) => { const h = Math.imul(k ^ (k >>> 16), 0x2c1b3c6d) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
const HASH = (k) => `let x0 = (${k} ^ (${k} >> 16u)) * 0x2c1b3c6du; let hs = x0 ^ (x0 >> 13u);`;

/** Table of clusters for the pass. `list`: [{ first, base, count }], each `first` once. */
export function table(list) {
  for (let size = 2 ** Math.ceil(Math.log2(list.length / 2 + 16)); ; size *= 2) {
    const T = new Uint32Array(size * WAYS * SLOT), fill = new Uint8Array(size);
    let ok = true;
    for (const c of list) {
      const h = hash(c.first) & (size - 1);
      if (fill[h] === WAYS) { ok = false; break; }
      const o = (h * WAYS + fill[h]++) * SLOT;
      T[o] = c.first; T[o + 1] = c.base; T[o + 2] = c.count; T[o + 3] = 1;
    }
    if (ok) return { T, size };
  }
}

const code = (L, vert) => {
  const { g, bin } = counters(L.banks);
  const way = (k) => { const s = `(h + ${k * SLOT}u)`; return `  hit |= select(0u, T[${s} + 3u], (T[${s}] == e.first) & (T[${s} + 1u] == e.base) & (T[${s} + 2u] == e.count + select(0u, (e.key >> 24u) * 3u, e.key != 0xffffffffu)));`; };
  return /* wgsl */`
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };
// at: x0, z0, 1/cell; size: w, h, entries, bucket mask; span: lowest first, highest first
struct M { at: vec4f, size: vec4u, span: vec4u };
@group(0) @binding(0) var<uniform> M0: M;
@group(0) @binding(1) var<storage, read> cells: array<vec4f>;
@group(0) @binding(2) var<storage, read> vw: array<u32>;
@group(0) @binding(3) var<storage, read> T: array<u32>;
@group(0) @binding(4) var<storage, read> ent: array<E>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var<storage, read> ctr: array<u32>;
${vert}
fn find(e: E) -> u32 {
  ${HASH('e.first')}
  let h = (hs & M0.size.w) * ${SLOT * WAYS}u;
  var hit = 0u;
${Array.from({ length: WAYS }, (_, k) => way(k)).join('\n')}
  return hit;
}
fn stays(p: vec3f) -> bool {
  let n = vec2f(M0.size.xy);
  let c = floor((p.xz - M0.at.xy) * M0.at.z);
  let inside = (c.x >= 0.0) & (c.y >= 0.0) & (c.x < n.x) & (c.y < n.y);
  let q = vec2u(clamp(c, vec2f(0.0), n - 1.0));
  let v = cells[q.y * M0.size.x + q.x];
  return inside & (p.y >= v.x) & (p.y <= v.y) & !((p.y >= v.z) & (p.y <= v.w));
}
fn one(i: u32, lane: u32) {
  let e = ent[i];
  let bk = e.bucket & 0xffffu;
  let kind = bk % ${NB}u;
  if ((e.first >= M0.span.x) & (e.first <= M0.span.y) & (kind < 8u) & (e.inst == 0xffffffffu) & (e.count >= 3u)) {
    if (find(e) != 0u) {
      let b0 = ctr[bk * 8u + 2u];
      let end = b0 + ctr[bk * 8u];
      var o = e.out + b0;
      if ((kind < 5u) & (e.key != 0xffffffffu)) { o = e.out + ctr[${bin}u + (e.key & 0xffffu) * 2u + 1u]; }
      let cnt = min(e.count, end - min(o, end)) / 3u;
      for (var t = lane; t < cnt; t += 16u) {
        let at = o + t * 3u;
        let ia = dst[at];
        let a = vert(e.base, ia & 1023u); let b = vert(e.base, dst[at + 1u] & 1023u); let c = vert(e.base, dst[at + 2u] & 1023u);
        // The high bits of an index name the entry that wrote it.
        if (!stays((a + b + c) / 3.0) & ((ia >> 10u) == i)) { dst[at + 1u] = ia; dst[at + 2u] = ia; }
      }
    }
  }
}
fn run(g: u32, from_: u32) {
  let total = min(ctr[${g}u], M0.size.z);
  for (var i = from_ + (g >> 4u); i < total; i += ${GROUPS * 4}u) { one(i, g & 15u); }
}
@compute @workgroup_size(64) fn early(@builtin(global_invocation_id) g: vec3u) { run(g.x, 0u); }
@compute @workgroup_size(64) fn late(@builtin(global_invocation_id) g: vec3u) { run(g.x, ctr[${g + G.early}u]); }
`;
};

// ---- Leaving kept parts out of rt/inlight.js's own carver, which clears everything inside a building's footprint
// when one of its shells has no key. The table rides behind that carver's cells, as floats: [mask, 0, 0, 0], then
// per slot [low 16 bits, high 16 bits, 1 for a cluster or 2 for an instance, 0]. `M0.at.w` is 1 while it is there.

/** `code` of that carver, passing over what `spared` lists. Unchanged where its shape is unknown. */
export function sparing(src) {
  const head = 'fn run(g: u32, groups: u32, from_: u32) {', at = 'if (kind >= 8u || e.count < 3u) { continue; }';
  if (!src.includes(head) || !src.includes(at)) return src;
  const way = (k) => `{ let s = cells[h + ${k}u]; hit |= select(0u, 1u, (s.x == lo16) & (s.y == hi16) & (s.z == kd)); }`;
  const fn = `fn spared(e: E) -> bool {
  var hit = 0u;
  if (M0.at.w > 0.5) {
    let o = M0.size.x * M0.size.y;
    let id = select(e.inst, e.first, e.inst == NONE);
    let kd = select(2.0, 1.0, e.inst == NONE);
    let lo16 = f32(id & 0xffffu); let hi16 = f32(id >> 16u);
    ${HASH('id')}
    let h = o + 1u + (hs & u32(cells[o].x)) * ${WAYS}u;
    ${Array.from({ length: WAYS }, (_, k) => way(k)).join('\n    ')}
  }
  return hit != 0u;
}
`;
  return src.replace(head, () => fn + head).replace(at, () => `${at}\n    if (spared(e)) { continue; }`);
}

/** The cells of volume `v` followed by the table `sparing` reads. `list`: [[id, kind], ...]. */
export function spared(v, list) {
  const n = v.w * v.h * 4;
  for (let size = 2 ** Math.ceil(Math.log2(list.length / 2 + 16)); ; size *= 2) {
    const out = new Float32Array(n + 4 + size * WAYS * 4), fill = new Uint8Array(size);
    out.set(v.data.subarray(0, n)); out[n] = size - 1;
    let ok = true;
    for (const [id, kind] of list) {
      const h = hash(id) & (size - 1);
      if (fill[h] === WAYS) { ok = false; break; }
      const o = n + 4 + (h * WAYS + fill[h]++) * 4;
      out[o] = id & 0xffff; out[o + 1] = id >>> 16; out[o + 2] = kind;
    }
    if (ok) return { ...v, data: out, spare: true };
  }
}

/** Whether a point lies in the kept space of `V`. */
export function stays(V, x, y, z) {
  const i = Math.floor((x - V.x0) / V.cell), j = Math.floor((z - V.z0) / V.cell);
  if (i < 0 || j < 0 || i >= V.w || j >= V.h) return false;
  const k = (j * V.w + i) * 4, d = V.data;
  return y >= d[k] && y <= d[k + 1] && !(y >= d[k + 2] && y <= d[k + 3]);
}

/** Whether any kept space lies in the box. */
export function reaches(V, x0, y0, z0, x1, y1, z1) {
  const i0 = Math.max(0, Math.floor((x0 - V.x0) / V.cell)), i1 = Math.min(V.w - 1, Math.floor((x1 - V.x0) / V.cell));
  const j0 = Math.max(0, Math.floor((z0 - V.z0) / V.cell)), j1 = Math.min(V.h - 1, Math.floor((z1 - V.z0) / V.cell));
  const d = V.data, step = Math.max(1, Math.floor(Math.max(i1 - i0, j1 - j0) / 12));
  for (let j = j0; j <= j1; j = j < j1 ? Math.min(j1, j + step) : j1 + 1) for (let i = i0; i <= i1; i = i < i1 ? Math.min(i1, i + step) : i1 + 1) {
    const k = (j * V.w + i) * 4, lo = Math.max(y0, d[k]), hi = Math.min(y1, d[k + 1]);
    if (lo <= hi && !(lo >= d[k + 2] && hi <= d[k + 3])) return true;
  }
  return false;
}

/** Runs `steps` to its end. */
export const whole = (steps) => { for (;;) { const r = steps.next(); if (r.done) return r.value; } };

/** Chooses the clusters and instances of `V.keys` that reach into `V`, in steps. `live` maps keys to pieces of rt/hide.js. */
export function* choosing(V, live, ok) {
  const found = [], inst = [];
  const X1 = V.x0 + V.w * V.cell, Z1 = V.z0 + V.h * V.cell;
  const [ax, az] = V.at ?? [(V.x0 + X1) / 2, (V.z0 + Z1) / 2];
  let n = 0;
  for (const key of V.keys) for (const P of [...(live.get(key) ?? [])]) {
    const e = P.keys.get(key), f = P.cf, u = P.rec;
    if (!e) continue;
    for (let k = 0; k < e.c.length; k += 2) for (let j = e.c[k]; j < e.c[k] + e.c[k + 1]; j++) {
      if ((++n & 63) === 0) yield;
      if ((P.info[j] & 3) === 3 || P.count[j] < 3) continue;
      const t = j * 16, r = f[t + 3] / 255, w = u[t + 14], ex = (w & 255) * r + 0.05, ey = ((w >> 8) & 255) * r + 0.05, ez = ((w >> 16) & 255) * r + 0.05;
      const x = f[t], y = f[t + 1], z = f[t + 2];
      if (x + ex < V.x0 || z + ez < V.z0 || x - ex > X1 || z - ez > Z1) continue;
      if (!ok(u[t + 7]) || !reaches(V, x - ex, y - ey, z - ez, x + ex, y + ey, z + ez)) continue;
      found.push({ key, P, j, tris: P.count[j] / 3, d: Math.hypot(Math.max(0, Math.abs(x - ax) - ex), Math.max(0, Math.abs(z - az) - ez)), fine: f[t + 8] <= 0, box: [x - ex, y - ey, z - ez, x + ex, y + ey, z + ez] });
    }
    const b = P.ib;
    for (let k = 0; k < e.i.length; k += 2) for (let j = e.i[k]; j < e.i[k] + e.i[k + 1]; j++) {
      if ((++n & 63) === 0) yield;
      const o = j * 6;
      if (stays(V, b[o], b[o + 1], b[o + 2]) && stays(V, b[o] - b[o + 3] * 0.7, b[o + 1], b[o + 2] - b[o + 5] * 0.7) && stays(V, b[o] + b[o + 3] * 0.7, b[o + 1], b[o + 2] + b[o + 5] * 0.7)) inst.push({ key, P, j, box: [b[o] - b[o + 3], b[o + 1] - b[o + 4], b[o + 2] - b[o + 5], b[o] + b[o + 3], b[o + 1] + b[o + 4], b[o + 2] + b[o + 5]] });
    }
  }
  yield;
  found.sort((p, q) => p.d - q.d);
  let tris = 0, cut = false;
  const kept = [];
  for (const q of found) {
    if (q.fine && tris + q.tris > (V.most ?? Infinity) && tris > 0) { cut = true; break; }
    if (q.fine) tris += q.tris;
    kept.push(q);
  }
  yield;
  const shield = yield* shielding(V, [...kept.filter((q) => q.fine), ...inst]);
  yield;
  return { V, kept, inst, tris, cut, shield };
}
export const choose = (V, live, ok) => whole(choosing(V, live, ok));

/** The part of `V` that the boxes of `parts` fill, cropped to them. Null when they fill none. */
function* shielding(V, parts) {
  if (!parts.length) return null;
  const inv = 1 / V.cell, ci = (x) => Math.floor((x - V.x0) * inv), cj = (z) => Math.floor((z - V.z0) * inv);
  let a0 = V.w, b0 = V.h, a1 = -1, b1 = -1;
  for (const { box: B } of parts) {
    a0 = Math.min(a0, ci(B[0] - RIM)); b0 = Math.min(b0, cj(B[2] - RIM)); a1 = Math.max(a1, ci(B[3] + RIM)); b1 = Math.max(b1, cj(B[5] + RIM));
  }
  a0 = Math.max(0, a0); b0 = Math.max(0, b0); a1 = Math.min(V.w - 1, a1); b1 = Math.min(V.h - 1, b1);
  const w = a1 - a0 + 1, h = b1 - b0 + 1;
  if (w <= 0 || h <= 0) return null;
  const data = new Float32Array(w * h * 4), src = V.data;
  for (let j = 0; j < h; j++) {
    data.set(src.subarray(((j + b0) * V.w + a0) * 4, ((j + b0) * V.w + a1 + 1) * 4), j * w * 4);
    for (let o = j * w * 4, e = o + w * 4; o < e; o += 4) { data[o] = 1e9; data[o + 1] = -1e9; }
  }
  yield;
  let n = 0;
  for (const { box: B } of parts) {
    const i0 = Math.max(a0, ci(B[0] - RIM)) - a0, i1 = Math.min(a1, ci(B[3] + RIM)) - a0, j0 = Math.max(b0, cj(B[2] - RIM)) - b0, j1 = Math.min(b1, cj(B[5] + RIM)) - b0;
    const y0 = B[1] - RIM, y1 = B[4] + RIM;
    for (let j = j0; j <= j1; j++) {
      for (let o = (j * w + i0) * 4, e = (j * w + i1) * 4; o <= e; o += 4) { if (y0 < data[o]) data[o] = y0; if (y1 > data[o + 1]) data[o + 1] = y1; }
      if ((n += i1 - i0 + 1) > 4096) { n = 0; yield; }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < h; j++) {
    for (let o = j * w * 4, s = ((j + b0) * V.w + a0) * 4, e = o + w * 4; o < e; o += 4, s += 4) {
      const l = Math.max(data[o], src[s]), t = Math.min(data[o + 1], src[s + 1]);
      if (l > t) { data[o] = 1e9; data[o + 1] = -1e9; continue; }
      data[o] = l; data[o + 1] = t;
      if (l < lo) lo = l;
      if (t > hi) hi = t;
    }
    if ((j & 31) === 31) yield;
  }
  if (lo > hi) return null;
  const x0 = V.x0 + a0 * V.cell, z0 = V.z0 + b0 * V.cell;
  return { x0, z0, cell: V.cell, w, h, data, box: [x0, lo, z0, x0 + w * V.cell, hi, z0 + h * V.cell] };
}

const uniforms = (V, entries, size, list) => {
  const U = new Float32Array(12), I = new Uint32Array(U.buffer);
  let lo = NONE, hi = 0;
  for (const c of list) { if (c.first < lo) lo = c.first; if (c.first > hi) hi = c.first; }
  U[0] = V.x0; U[1] = V.z0; U[2] = 1 / V.cell;
  I[4] = V.w; I[5] = V.h; I[6] = entries; I[7] = size - 1; I[8] = lo; I[9] = hi;
  return U;
};

/** Made-up index lists for the self-test, and what each kernel must leave of them. */
export function trial(L, packed) {
  const { g, bin, size } = counters(L.banks), C = new Uint32Array(size), last = (L.banks - 1) * NB;
  // Four cells by two: kept, kept but cut in the middle, off, kept.
  const V = { x0: 100, z0: 200, cell: 2, w: 4, h: 2, data: new Float32Array(32) };
  for (let c = 0; c < 8; c++) V.data.set(c % 4 === 2 ? [1e9, -1e9, 1e9, -1e9] : c % 4 === 1 ? [1, 20, 5, 9] : [1, 20, 1e9, -1e9], c * 4);
  const NV = 96, vf = new Float32Array(NV * 8), vu = new Uint32Array(vf.buffer);
  for (let t = 0; t < NV / 3; t++) {
    const x = 98.5 + (t % 11) * 1.13 + 0.07, z = 199.6 + ((t * 7) % 9) * 0.61 + 0.03, y = 0.5 + ((t * 5) % 13) * 1.71;
    vf.set([x - 0.1, y, z], t * 24); vf.set([x + 0.1, y, z], t * 24 + 8); vf.set([x, y + 0.15, z + 0.06], t * 24 + 16);
  }
  let verts = vu, base = 0;
  if (packed) { verts = new Uint32Array(16 + NV * 8 + 40); base = 8; packBlock(vu, 0, NV, verts, base); }
  const mid = (t, a) => (vf[t * 24 + a] + vf[t * 24 + 8 + a] + vf[t * 24 + 16 + a]) / 3;
  const crowd = [];
  for (let k = 100000; crowd.length < 3; k += 37) if ((hash(k) & 15) === 5) crowd.push(k);
  const E = [], add = (first, count, o = {}) => E.push({ first, count, bk: 0, key: NONE, inst: NONE, tag: 0, listed: true, hit: true, ...o });
  add(4000, 384, { key: 3 });
  add(9000, 60, { key: 3, listed: false, hit: false });
  add(0x80001000, 150, { key: 5 });
  add(20000, 90, { key: 5, as: { base: 999 }, hit: false });
  add(50000, 30, { key: 9, inst: 4, hit: false });
  add(crowd[0], 96, { key: 9 });
  add(60000, 384, { bk: last + 1, key: 70, tag: 40 << 16 });
  const early = E.length;
  add(crowd[1], 192, { bk: 3, key: 400 });
  add(crowd[2], 99, { bk: 3, key: 401 });
  add(70000, 120, { bk: 5 });
  add(80000, 120, { bk: 8, hit: false });
  let o = 96;
  const bins = new Map();
  for (const bk of new Set(E.map((e) => e.bk))) {
    C[bk * 8 + 2] = o;
    for (const e of E.filter((q) => q.bk === bk).sort((a, b) => a.key - b.key)) {
      if (bk % NB < 5 && e.key !== NONE) {
        if (!bins.has(e.key)) { bins.set(e.key, o); C[bin + e.key * 2 + 1] = o; }
        e.out = o - bins.get(e.key);
      } else e.out = o - C[bk * 8 + 2];
      e.at = o; o += e.count; C[bk * 8] += e.count;
    }
  }
  const I = new Uint32Array(o + 48).fill(7), want = I.slice(), wantLate = I.slice(), ent = [], list = [];
  E.forEach((e, i) => {
    ent.push(base, e.inst, 0, e.first, e.count, e.out, e.bk | e.tag, e.key);
    for (let t = 0; t < e.count / 3; t++) {
      const q = (t + i * 5) % (NV / 3), at = e.at + t * 3, a = (i << 10) | (q * 3);
      I.set([a, a + 1, a + 2], at);
      const left = e.hit && !stays(V, mid(q, 0), mid(q, 1), mid(q, 2)) ? [a, a, a] : [a, a + 1, a + 2];
      want.set(left, at); wantLate.set(i >= early ? left : [a, a + 1, a + 2], at);
    }
    if (e.listed) list.push({ first: e.first, base, count: e.count, ...e.as });
  });
  C[g] = E.length; C[g + G.early] = early;
  const { T, size: n } = table(list);
  return { U: uniforms(V, E.length, n, list), cells: V.data, verts, T, E: Uint32Array.from(ent), C, I, want, wantLate };
}

/** Has rt/inlight.js's own carver pass over kept parts. Wraps it before any other wrapper does. */
export function spares(api) {
  const set = api.set;
  let v = null, list = [];
  const put = () => set.call(api, v && list.length ? spared(v, list) : v);
  api.set = (next) => { v = next ?? null; put(); };
  api.spare = (next) => { const was = list.length; list = next; if (v && (was || list.length)) put(); };
  /** How many parts are passed over now. */
  api.spared = () => (v ? list.length : 0);
  return api;
}

/** Runs the kept parts beside `carve`. `vert` is WGSL reading a vertex; `plain` is what `spares` returned. */
export function withPorch(carve, app, L, vert, now, plain = {}) {
  const d = app.device, packed = isPacked(vert);
  const stats = { clusters: 0, tris: 0, instances: 0, trimmed: false, runs: 0, spared: 0, changes: 0, worst: 0, tested: false, error: '' };
  let P = null, started = false, ready = false, ubuf = null, cells = null, list = null, group = null, seen = [];
  let V = null, got = null, job = null, X = null, H = null, held = new Set(), dirty = false, moved = false, count = 0, U = null, shield = null, spare = [];
  const known = new Map();
  const ok = (m) => {
    let v = known.get(m);
    if (v === undefined) {
      v = true;
      const B = app.loader?.bases ?? [];
      for (let k = B.length - 1; k >= 0; k--) if (m >= B[k][0]) { v = keeps(app.layers?.[k]?.materials?.[m - B[k][0]]); break; }
      known.set(m, v);
    }
    return v;
  };
  const join = () => {
    if (X || !app.renderer?.hide?.extend) return X;
    H = app.renderer.hide;
    X = H.extend((api, inner) => {
      const { add, drop } = api;
      api.add = (id, a) => { add(id, a); const Q = V && inner.pieces.get(id); if (Q && V.keys.some((k) => Q.keys.has(k))) dirty = true; };
      api.drop = (id) => {
        const Q = inner.pieces.get(id);
        if (Q && V?.keys.some((k) => Q.keys.has(k))) { dirty = true; if (held.delete(Q)) moved = true; }
        drop(id);
      };
      return inner;
    });
    H.onChange?.((key) => { if (got?.V.keys.includes(key)) moved = true; });
    return X;
  };

  const bind = (all) => d.createBindGroup({ layout: P.layout, entries: all.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  async function prove() {
    const S = trial(L, packed), made = [], bytes = S.I.byteLength;
    const buf = (a, usage) => { const b = d.createBuffer({ label: 'walkin-porch trial', size: a.byteLength, usage: usage | 8 }); made.push(b); d.queue.writeBuffer(b, 0, a); return b; };
    try {
      const u = buf(S.U, 0x40), c = buf(S.cells, 0x80), v = buf(S.verts, 0x80), t = buf(S.T, 0x80), e = buf(S.E, 0x80), k = buf(S.C, 0x80);
      const back = d.createBuffer({ size: bytes * 2, usage: 9 }); made.push(back);
      const enc = d.createCommandEncoder();
      [P.early, P.late].forEach((pipe, n) => {
        const i = buf(S.I, 0x84), p = enc.beginComputePass();
        p.setBindGroup(0, bind([u, c, v, t, e, i, k]));
        p.setPipeline(pipe); p.dispatchWorkgroups(4); p.end();
        enc.copyBufferToBuffer(i, 0, back, n * bytes, bytes);
      });
      d.queue.submit([enc.finish()]);
      await back.mapAsync(1);
      const r = new Uint32Array(back.getMappedRange()), n = S.I.length;
      let bad = 0;
      for (let q = 0; q < n; q++) { if (r[q] !== S.want[q]) bad++; if (r[n + q] !== S.wantLate[q]) bad++; }
      return bad;
    } finally { for (const b of made) b.destroy(); }
  }
  const start = () => {
    if (started) return;
    started = true;
    const fail = (e) => { ready = false; stats.error = String(e?.message ?? e); console.warn(`walkin-porch: ${stats.error}`); };
    let late = 0;
    (async () => {
      const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
      const layout = d.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'read-only-storage'), b(4, 'read-only-storage'), b(5, 'storage'), b(6, 'read-only-storage')] });
      const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), module = d.createShaderModule({ label: 'walkin-porch', code: code(L, vert) });
      ubuf = d.createBuffer({ size: 48, usage: 0x48 });
      P = { layout };
      [P.early, P.late] = await Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'walkin-porch', layout: pl, compute: { module, entryPoint } })));
      // Measuring tools stub the device, which then runs nothing.
      if (!app.stub) {
        late = setTimeout(() => fail('self-test took too long'), PATIENCE);
        const bad = await prove();
        if (bad) throw new Error(`self-test: ${bad} indices wrong`);
        stats.tested = true;
      }
      stats.error = ''; ready = true;
    })().catch(fail).finally(() => clearTimeout(late));
  };
  const fill = (buf, data, label) => {
    const bytes = Math.max(16, data.byteLength);
    if (!buf || buf.size < bytes) { buf?.destroy(); buf = d.createBuffer({ label, size: Math.ceil((bytes * 1.25) / 16) * 16, usage: 0x88 }); group = null; }
    if (data.byteLength) d.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
    return buf;
  };

  Object.defineProperty(stats, 'spared', { enumerable: true, get: () => plain.spared?.() ?? 0 });

  /** Brings hiding and the pass in line with what was chosen and which of its keys are hidden. */
  const apply = (fresh) => {
    moved = false;
    if (!X) return;
    const was = held, before = spare.length;
    const by = new Map(), of = (Q) => { let s = by.get(Q); if (!s) by.set(Q, (s = { c: [], i: [] })); return s; };
    const chosen = [], next = [];
    if (got) {
      const off = new Set(got.V.keys.filter((k) => H.isHidden(k)));
      for (const q of got.kept) {
        if (X.pieces.get(q.P.id) !== q.P) continue;
        of(q.P).c.push(q.j);
        if (!off.has(q.key)) continue;
        const t = q.j * 16, first = q.P.rec[t + 4];
        chosen.push({ first, base: q.P.rec[t + 6], count: q.P.count[q.j] });
        next.push([first, 1]);
      }
      for (const q of got.inst) {
        if (X.pieces.get(q.P.id) !== q.P) continue;
        of(q.P).i.push(q.j);
        if (off.has(q.key)) next.push([q.P.ia + q.j, 2]);
      }
    }
    held = new Set(by.keys());
    if (fresh) {
      for (const Q of was) Q.spare = null;
      for (const [Q, s] of by) Q.spare = s;
      for (const Q of new Set([...was, ...held])) X.apply(Q, false);
      X.flush();
      if (got) cells = fill(cells, got.V.data, 'walkin-porch-cells');
    }
    count = chosen.length;
    if (count) {
      const { T, size } = table(chosen);
      list = fill(list, T, 'walkin-porch-kept');
      U = uniforms(got.V, 0, size, chosen);
      d.queue.writeBuffer(ubuf, 0, U);
    }
    spare = next;
    shield = next.length ? got.shield : null;
    Object.assign(stats, { clusters: count, tris: got?.tris ?? 0, instances: got?.inst.length ?? 0, trimmed: !!got?.cut });
    plain.spare?.(spare);
    // Whoever reuses frames watches this.
    if (fresh && (before || spare.length) && app.hiding) { app.hiding.version++; stats.changes++; }
  };

  const work = (ms) => {
    if (!V || !ready || !join()) return;
    if (dirty && !job) { dirty = false; job = choosing(V, X.live, ok); }
    if (!job) return;
    const t0 = performance.now();
    for (;;) {
      const r = job.next();
      if (r.done) { job = null; got = r.value; apply(true); break; }
      if (performance.now() - t0 >= ms) break;
    }
    stats.worst = Math.max(stats.worst, performance.now() - t0);
  };

  const porch = {
    stats,
    get ready() { return ready; },
    /** Whether clusters are still being chosen. */
    get busy() { return !!V && (dirty || !!job) && !stats.error; },
    get shield() { if (moved) apply(false); return shield; },
    prepare: start,
    set(v) {
      if (v === V) return;
      V = v ?? null; job = null; dirty = !!V;
      if (V) { start(); return; }
      if (got) { got = null; apply(true); }
    },
    /** Goes on choosing, and brings in scenery that arrived since. */
    follow(ms = SLICE) { if (moved) apply(false); work(ms); },
  };
  const on = Object.getOwnPropertyDescriptor(carve, 'on').get, run = carve.run, prepare = carve.prepare;
  Object.defineProperty(carve, 'on', { configurable: true, get: () => { if (moved) apply(false); return count > 0 || on.call(carve); } });
  carve.porch = porch;
  carve.prepare = () => { prepare?.call(carve); start(); };
  carve.run = (p, late) => {
    run.call(carve, p, late);
    if (!count || !ready) return;
    const n = now(), all = [ubuf, cells, n.verts, list, n.ent, n.idx, n.ctr];
    if (!group || all.some((x, i) => x !== seen[i])) { seen = all; group = bind(all); }
    const I = new Uint32Array(U.buffer);
    if (I[6] !== n.entries) { I[6] = n.entries; d.queue.writeBuffer(ubuf, 0, U); }
    p.setBindGroup(0, group); p.setPipeline(late ? P.late : P.early); p.dispatchWorkgroups(GROUPS);
    if (!late) stats.runs++;
  };
  return carve;
}
