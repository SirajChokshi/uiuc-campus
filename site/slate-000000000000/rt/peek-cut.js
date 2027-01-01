// Leaves the stand-in rooms of a landmark out of the main view while a view into its interior is open.
//
// Which triangles go is decided on the CPU. As static pieces are uploaded, the triangles of watched materials near
// watched boxes are noted. Opening a view picks from those notes the triangles of its materials whose centre lies
// in a `clear` box and in no `keep` box, and hands the GPU one bit per triangle of each cluster concerned. After
// the index lists are filled, a pass makes exactly those triangles degenerate.
//
// The pass reads no geometry and has no search loop, early exit or `continue`: on Apple GPUs a material search
// with an early return, followed by a `continue`, let every material through.
//
//   globalThis.__peekWatch     [{ hero, lists, boxes }] set before the engine loads, so that early pieces are noted
//   cut.watch(list)            adds [{ mats, clear }] for pieces still to come
//   cut.prepare()              builds the pipelines and tries them on made-up lists; on a wrong result `error` is set
//                              and the cut stays off
//   cut.set(id, { mats, clear, keep })  mats: global material rows; boxes: [{ min, max }]
//   cut.set(id, null)
//   cut.took(id)               how many triangles `id` leaves out
//   cut.warm(key, { mats, clear, keep })  chooses ahead for a later `set` with the same `key`; null forgets it
import { counters, G } from './render-cull.js';

const GROUPS = 128, NB = 32, NONE = 0xffffffff;
/** Words per table slot (first index, vertex base, index count, offset of the mask) and slots per bucket. */
const SLOT = 4, WAYS = 4;
/** Metres around watched boxes in which triangles are noted. Refitting moves boxes by a metre at most. */
const MARGIN = 2;
/** Milliseconds views wait for the self-test. */
const PATIENCE = 20000;
const GLASSY = new Set([4, 97, 98, 99]);

// The names live gives stand-in rooms, and those it adopts when a newer exterior renames them.
const STAND_IN = /^emissive_.*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby)/i;
const HUNG = /neon|poster|decal|sticker|vinyl|sign/i;
const ROOMY = /room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby|foyer|shop|store|fit|floor|wall|ceil|backdrop|props/i;
const stem = (n) => n.toLowerCase().replace(/^emissive_always_/, 'emissive_').replace(/([._-]?(v|r|rev)?\d+)+$/, '').replace(/_(deep|back|rear|far|near|front|inner|outer|main|new|alt|lower|ground)$/, '').replace(/furniture|furnishings|furnishing/, 'furn').replace(/(room|window|wall|floor)s\b/, '$1');

/**
 * Whether material `n` of a watched landmark may be one of its stand-ins. `lists` holds the names each form of its
 * sites gives, empty where a form gives none. `rows` are [name, row, family].
 */
export function mayStand(lists, rows) {
  const stems = new Set(lists.flat().map(stem)), have = new Set(rows.map((r) => stem(r[0])));
  const usual = lists.some((l) => !l.length), lost = lists.some((l) => l.some((n) => !have.has(stem(n))));
  return (n, f) => {
    if (stems.has(stem(n))) return true;
    if (HUNG.test(n)) return false;
    if (usual && (STAND_IN.test(n) || f === 100)) return true;
    return lost && ((/^emissive_/i.test(n) && ROOMY.test(n)) || /^(interior|inside|lobby)(_|$)|_(interior|inside)$/i.test(n));
  };
}

const hash = (k) => { const h = Math.imul(k ^ (k >>> 16), 0x2c1b3c6d) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

const way = (k) => {
  const s = `(h + ${k * SLOT}u)`;
  return `  mask |= select(0u, T[${s} + 3u], (T[${s}] == e.first) & (T[${s} + 1u] == e.base) & (T[${s} + 2u] == e.count + select(0u, (e.key >> 24u) * 3u, e.key != 0xffffffffu)));`;
};

const code = (L) => {
  const { g, bin } = counters(L.banks);
  return /* wgsl */`
struct E { base: u32, inst: u32, matBase: u32, first: u32, count: u32, out: u32, bucket: u32, key: u32 };
@group(0) @binding(0) var<uniform> U: vec4u;   // bucket mask, entries, lowest first, highest first
@group(0) @binding(1) var<storage, read> T: array<u32>;
@group(0) @binding(2) var<storage, read> ent: array<E>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;
@group(0) @binding(4) var<storage, read> ctr: array<u32>;

fn find(e: E) -> u32 {
  let x = (e.first ^ (e.first >> 16u)) * 0x2c1b3c6du;
  let h = ((x ^ (x >> 13u)) & U.x) * ${SLOT * WAYS}u;
  var mask = 0u;
${Array.from({ length: WAYS }, (_, k) => way(k)).join('\n')}
  return mask;
}
fn one(i: u32, lane: u32) {
  let e = ent[i];
  let bk = e.bucket & 0xffffu;
  let kind = bk % ${NB}u;
  if ((e.first >= U.z) & (e.first <= U.w) & (kind < 8u) & (e.inst == 0xffffffffu) & (e.count >= 3u)) {
    let mask = find(e);
    if (mask != 0u) {
      let b0 = ctr[bk * 8u + 2u];
      let end = b0 + ctr[bk * 8u];
      var o = e.out + b0;
      if ((kind < 5u) & (e.key != 0xffffffffu)) { o = e.out + ctr[${bin}u + (e.key & 0xffffu) * 2u + 1u]; }
      let cnt = min(min(e.count, end - min(o, end)), 384u) / 3u;
      for (var t = lane; t < cnt; t += 16u) {
        let at = o + t * 3u;
        let a = dst[at];
        let q = t + select(0u, (e.key >> 16u) & 127u, e.key != 0xffffffffu);
        let bit = (T[mask + (q >> 5u)] >> (q & 31u)) & 1u;
        // The high bits of an index name the entry that wrote it.
        if ((bit == 1u) & ((a >> 10u) == i)) {
          dst[at + 1u] = a;
          dst[at + 2u] = a;
        }
      }
    }
  }
}
fn run(g: u32, from_: u32) {
  let total = min(ctr[${g}u], U.y);
  for (var i = from_ + (g >> 4u); i < total; i += ${GROUPS * 4}u) { one(i, g & 15u); }
}
@compute @workgroup_size(64) fn early(@builtin(global_invocation_id) g: vec3u) { run(g.x, 0u); }
@compute @workgroup_size(64) fn late(@builtin(global_invocation_id) g: vec3u) { run(g.x, ctr[${g + G.early}u]); }
`;
};

const inBox = (b, x, y, z) => x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2];
const famOf = (m) => (typeof m.family === 'number' ? m.family & 255 : 0);

/** Table of chosen clusters for the pass. `list`: [{ first, base, count, mask }]. Each `first` once. */
export function table(list) {
  const words = list.reduce((n, c) => n + c.mask.length, 0);
  for (let size = 2 ** Math.ceil(Math.log2(list.length / 2 + 16)); ; size *= 2) {
    const T = new Uint32Array(size * WAYS * SLOT + words), fill = new Uint8Array(size);
    let at = size * WAYS * SLOT, ok = true;
    for (const c of list) {
      const h = hash(c.first) & (size - 1);
      if (fill[h] === WAYS) { ok = false; break; }
      T.set([c.first, c.base, c.count, at], (h * WAYS + fill[h]++) * SLOT);
      T.set(c.mask, at); at += c.mask.length;
    }
    if (ok) return { T, size };
  }
}

/** The triangles of noted clusters that `site` removes. */
export function choose(site, clusters) {
  const out = [];
  for (const c of clusters) {
    if (c.hi[0] < site.lo[0] || c.lo[0] > site.hi[0] || c.hi[2] < site.lo[2] || c.lo[2] > site.hi[2] || c.hi[1] < site.lo[1] || c.lo[1] > site.hi[1]) continue;
    let mask = null, n = 0;
    for (let k = c.from; k < c.to; k++) {
      if (!site.mats.has(c.mat[k])) continue;
      const x = c.mid[k * 3], y = c.mid[k * 3 + 1], z = c.mid[k * 3 + 2];
      if (!site.clear.some((b) => inBox(b, x, y, z)) || site.keep.some((b) => inBox(b, x, y, z))) continue;
      mask ??= new Uint32Array(Math.ceil(c.count / 96));
      const t = c.tri[k];
      mask[t >> 5] |= 1 << (t & 31); n++;
    }
    if (mask) out.push({ first: c.first, base: c.base, count: c.count, mask, n });
  }
  return out;
}

const bounds = (boxes, m = 0) => ({ lo: [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k])) - m), hi: [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k])) + m) });

/** [first index, count, base] of each record render.js makes of a piece's clusters. */
function spansOf(su, si) {
  const out = new Uint32Array((su.length / 12) * 3);
  let k = 0, more = null;
  for (let o = 0; o < su.length; o += 12) {
    const f = su[o + 4], n = su[o + 5] - (su[o + 5] % 3), b = su[o + 6];
    if (!n) continue;
    let big = n > 384;
    for (let i = f; !big && i < f + n; i++) big = si[i] > 1023;
    if (big) {
      more ??= Array.from(out.subarray(0, k));
      for (let j = 0; j < n; j += 384) more.push(f + j, Math.min(384, n - j), b);
    } else if (more) more.push(f, n, b);
    else { out[k++] = f; out[k++] = n; out[k++] = b; }
  }
  return more ?? out.subarray(0, k);
}

/**
 * Made-up index lists for the self-test, and what each kernel must leave of them. `want` is for `early`,
 * `wantLate` for `late`, which starts partway.
 */
export function trial(L) {
  const { g, bin, size } = counters(L.banks), C = new Uint32Array(size), list = [], E = [], last = (L.banks - 1) * NB;
  const some = (t) => t % 3 === 1 || t > 100, every = () => true;
  // Three keys that share a bucket of the smallest table, so that later ways are read.
  const crowd = [];
  for (let k = 100000; crowd.length < 3; k += 37) if ((hash(k) & 15) === 5) crowd.push(k);
  const add = (first, count, o = {}) => E.push({ first, count, bk: 0, key: NONE, inst: NONE, base: 100, tag: 0, listed: o.pick, as: {}, ...o });
  add(4000, 384, { key: 3, pick: some });
  add(9000, 60, { key: 3 });
  add(0x80001000, 150, { key: 5, pick: every });
  add(20000, 90, { key: 5, listed: every, as: { base: 999 } });
  add(30000, 90, { key: 9, listed: every, as: { count: 93 } });
  add(50000, 30, { key: 9, inst: 4, listed: every });
  add(crowd[0], 96, { key: 9, pick: some });
  add(60000, 384, { bk: last + 1, key: 70, pick: some, tag: 40 << 16 });
  const early = E.length;
  add(crowd[1], 192, { bk: 3, key: 400, pick: every });
  add(crowd[2], 99, { bk: 3, key: 401, pick: some });
  add(70000, 120, { bk: 5, pick: some });
  add(80000, 120, { bk: 8, listed: every });
  add(100, 30, { bk: 9 });

  // Ranges start some way in, and bins have offsets of their own, as in a real frame.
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
  const I = new Uint32Array(o + 48).fill(7), want = I.slice(), wantLate = I.slice(), ent = [];
  E.forEach((e, i) => {
    ent.push(e.base, e.inst, 0, e.first, e.count, e.out, e.bk | e.tag, e.key);
    const mask = new Uint32Array(Math.ceil(e.count / 96));
    for (let t = 0; t < e.count / 3; t++) {
      const at = e.at + t * 3, a = (i << 10) | ((t * 3) & 511);
      I.set([a, a + 1, a + 2], at);
      const gone = e.pick?.(t) ? [a, a, a] : [a, a + 1, a + 2];
      want.set(gone, at); wantLate.set(i >= early ? gone : [a, a + 1, a + 2], at);
      if (e.listed?.(t)) mask[t >> 5] |= 1 << (t & 31);
    }
    if (e.listed) list.push({ first: e.first, base: e.base, count: e.count, mask, ...e.as });
  });
  C[g] = E.length; C[g + G.early] = early;
  return { E: Uint32Array.from(ent), C, I, want, wantLate, list };
}

const range = (list) => {
  let lo = NONE, hi = 0;
  for (const c of list) { if (c.first < lo) lo = c.first; if (c.first > hi) hi = c.first; }
  return [lo, hi];
};

/** `now()` gives { ent, idx, ctr, entries }. */
export function createCut(app, L, packed, now) {
  const d = app.device, U = new Uint32Array(4), sites = new Map(), pieces = new Map(), kept = new Map();
  let P = null, ubuf = null, data = null, group = null, seen = [], started = false, dirty = false;
  // Watched material rows and the boxes around which their triangles are noted.
  let watched = null;
  const rowsOf = new Map();
  const zones = [], local = new Uint8Array(65536);
  let tri = new Uint16Array(8192), mat = new Uint32Array(8192), mid = new Float32Array(24576);
  const grown = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
  const watch = (mats, boxes) => {
    if (!mats.length || !boxes.length) return;
    watched ??= new Set();
    const each = boxes.map((b) => bounds([b], MARGIN));
    const z = { ...bounds(boxes, MARGIN), mats: new Set(mats), boxes: each, flat: Float64Array.from(each.flatMap((b) => [...b.lo, ...b.hi])), m0: Math.min(...mats), m1: Math.max(...mats) };
    for (const m of mats) watched.add(m);
    zones.push(z);
  };
  const learn = () => {
    if (watched) return;
    watched = new Set();
    const rows = new Map();
    let at = 0;
    (app.layers ?? []).forEach((Ly, i) => {
      const base = app.loader?.bases?.[i]?.[0] ?? at;
      rowsOf.set(base, Math.min(65536, Ly.materials?.length ?? 0));
      (Ly.materials ?? []).forEach((m, k) => {
        const n = m.name ?? '', cut = n.indexOf('/'), f = famOf(m);
        if (cut < 1 || GLASSY.has(f)) return;
        const h = n.slice(0, cut);
        (rows.get(h) ?? rows.set(h, []).get(h)).push([n.slice(cut + 1), base + k, f]);
      });
      at += Ly.materials?.length ?? 0;
    });
    for (const w of globalThis.__peekWatch ?? []) {
      const mine = rows.get(w.hero) ?? [], may = mayStand(w.lists ?? [[]], mine);
      watch(mine.filter(([n, , f]) => may(n, f)).map((r) => r[1]), w.boxes ?? []);
    }
  };
  const meets = (B, o, x, y, z, r) => x + r >= B[o] && x - r <= B[o + 3] && y + r >= B[o + 1] && y - r <= B[o + 4] && z + r >= B[o + 2] && z - r <= B[o + 5];
  const meetsAny = (B, x, y, z, r) => { for (let o = 0; o < B.length; o += 6) if (meets(B, o, x, y, z, r)) return true; return false; };

  const siteOf = (v) => {
    const had = v.key && kept.get(v.key);
    if (had) return had;
    const s = { mats: new Set(v.mats), clear: v.clear, keep: v.keep ?? [], ...bounds(v.clear), got: new Map(), tris: 0 };
    if (v.key) kept.set(v.key, s);
    return s;
  };
  const chosen = (s, id, cl) => { let got = s.got.get(id); if (!got) s.got.set(id, (got = choose(s, cl))); return got; };

  const fill = () => {
    dirty = false;
    const had = new Map();
    let tris = 0;
    for (const s of sites.values()) {
      s.tris = 0;
      for (const [id, cl] of pieces) {
        for (const c of chosen(s, id, cl)) {
          s.tris += c.n;
          const was = had.get(c.first);
          if (!was) { had.set(c.first, c); tris += c.n; continue; }
          const mask = was.mask.map((w, k) => w | c.mask[k]);
          let n = 0;
          for (const w of mask) for (let v = w; v; v &= v - 1) n++;
          tris += n - was.n; had.set(c.first, { ...c, mask, n });
        }
      }
    }
    const list = [...had.values()];
    api.clusters = list.length; api.tris = tris;
    U[0] = 0;
    if (!list.length || !ubuf) return;
    const { T, size } = table(list);
    if (!data || data.size < T.byteLength) { data?.destroy(); data = d.createBuffer({ label: 'peek-cut', size: Math.max(4096, T.byteLength * 2), usage: 0x88 }); group = null; }
    d.queue.writeBuffer(data, 0, T);
    U.set([size - 1, U[1], ...range(list)]);
    d.queue.writeBuffer(ubuf, 0, U);
  };

  /** Runs both kernels over made-up lists. Returns how many indices came out wrong. */
  async function prove() {
    const X = trial(L), { T, size } = table(X.list), made = [], bytes = X.I.byteLength;
    const buf = (a, usage) => { const b = d.createBuffer({ label: 'peek-cut trial', size: a.byteLength, usage: usage | 8 }); made.push(b); d.queue.writeBuffer(b, 0, a); return b; };
    try {
      const u = buf(Uint32Array.of(size - 1, X.E.length / 8, ...range(X.list)), 0x40), t = buf(T, 0x80), e = buf(X.E, 0x80), c = buf(X.C, 0x80);
      const back = d.createBuffer({ size: bytes * 2, usage: 9 }); made.push(back);
      const enc = d.createCommandEncoder();
      [P.early, P.late].forEach((pipe, k) => {
        const i = buf(X.I, 0x84), p = enc.beginComputePass();
        p.setBindGroup(0, d.createBindGroup({ layout: P.layout, entries: [u, t, e, i, c].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
        p.setPipeline(pipe); p.dispatchWorkgroups(4); p.end();
        enc.copyBufferToBuffer(i, 0, back, k * bytes, bytes);
      });
      d.queue.submit([enc.finish()]);
      await back.mapAsync(1);
      const got = new Uint32Array(back.getMappedRange()), n = X.I.length;
      let bad = 0;
      for (let k = 0; k < n; k++) { if (got[k] !== X.want[k]) bad++; if (got[n + k] !== X.wantLate[k]) bad++; }
      return bad;
    } finally { for (const b of made) b.destroy(); }
  }

  function note(id, matBase, sv, vf, si, su, rec) {
    learn();
    const nc = rec.length / 16;
    if (!zones.length || !nc) return;
    const top = matBase + (rowsOf.get(matBase) ?? 65536);
    const mine = zones.filter((q) => q.m1 >= matBase && q.m0 < top);
    if (!mine.length) return;
    const cf = new Float32Array(rec.buffer, rec.byteOffset, rec.length);
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let j = 0; j < nc * 16; j += 16) {
      const x = cf[j], y = cf[j + 1], z = cf[j + 2], r = cf[j + 3];
      if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r;
      if (y - r < y0) y0 = y - r; if (y + r > y1) y1 = y + r;
      if (z - r < z0) z0 = z - r; if (z + r > z1) z1 = z + r;
    }
    const near = mine.filter((q) => x1 >= q.lo[0] && x0 <= q.hi[0] && y1 >= q.lo[1] && y0 <= q.hi[1] && z1 >= q.lo[2] && z0 <= q.hi[2]);
    if (!near.length) return;
    const spans = spansOf(su, si);
    if (spans.length !== nc * 3) return;
    const mark = (v) => { for (const q of near) for (const m of q.mats) if (m >= matBase && m < top) local[m - matBase] = v; };
    mark(1);
    let out = null, c = 0;
    const here = [];
    try {
      for (let k = 0; k < nc; k++) {
        const t = k * 16, x = cf[t], y = cf[t + 1], z = cf[t + 2], r = cf[t + 3];
        if ((rec[t + 13] & 3) === 3) continue;
        here.length = 0;
        for (const q of near) if (meetsAny(q.flat, x, y, z, r)) here.push(q);
        if (!here.length) continue;
        const f = spans[k * 3], n = spans[k * 3 + 1], b = spans[k * 3 + 2], sole = near.length === 1 ? here[0].flat : null, from = c, whole = !!sole && meetsAny(sole, x, y, z, -r);
        if (c + 128 > tri.length) { tri = grown(tri); mat = grown(mat); mid = grown(mid); }
        for (let i = 0; i + 2 < n; i += 3) {
          const A = (b + si[f + i]) * 8, l = sv[A + 7] & 0xffff;
          if (!local[l]) continue;
          const B = (b + si[f + i + 1]) * 8, C = (b + si[f + i + 2]) * 8;
          const cx = (vf[A] + vf[B] + vf[C]) / 3, cy = (vf[A + 1] + vf[B + 1] + vf[C + 1]) / 3, cz = (vf[A + 2] + vf[B + 2] + vf[C + 2]) / 3;
          if (sole ? !whole && !meetsAny(sole, cx, cy, cz, 0) : !here.some((q) => q.mats.has(matBase + l) && meetsAny(q.flat, cx, cy, cz, 0))) continue;
          tri[c] = i / 3; mat[c] = matBase + l; mid[c * 3] = cx; mid[c * 3 + 1] = cy; mid[c * 3 + 2] = cz; c++;
        }
        if (c > from) (out ??= []).push({ first: rec[t + 4], base: rec[t + 6], count: rec[t + 5], lo: [x - r, y - r, z - r], hi: [x + r, y + r, z + r], from, to: c, tri: null, mat: null, mid: null });
      }
    } finally { mark(0); }
    if (!out) return;
    const T = tri.slice(0, c), M = mat.slice(0, c), D = mid.slice(0, c * 3);
    for (const q of out) { q.tri = T; q.mat = M; q.mid = D; }
    api.noted += c;
    pieces.set(id, out); if (sites.size) dirty = true;
  }

  const api = {
    error: '', ready: false, runs: 0, clusters: 0, tris: 0, noted: 0, noteMs: 0, noteWorst: 0, version: 2, tested: false,
    get on() { if (dirty && api.ready) fill(); return api.ready && U[0] > 0; },
    watch(list) {
      learn();
      for (const { mats = [], clear = [] } of list) {
        // What the early list already covers needs no second zone.
        const known = zones.some((z) => mats.every((m) => z.mats.has(m)) && clear.every((b) => z.boxes.some((q) => [0, 1, 2].every((k) => b.min[k] >= q.lo[k] && b.max[k] <= q.hi[k]))));
        if (!known) watch(mats, clear);
      }
    },
    /** A static piece was uploaded: its vertices and indices, `su` its clusters and `rec` the records made of them. */
    added(...a) {
      const t0 = performance.now();
      try { note(...a); } catch (e) { console.warn(`peek-cut: ${e?.message ?? e}`); }
      const ms = performance.now() - t0;
      api.noteMs += ms;
      if (ms > api.noteWorst) api.noteWorst = ms;
    },
    dropped(id) {
      const cl = pieces.get(id);
      if (!cl) return;
      api.noted -= cl[0].tri.length;
      pieces.delete(id);
      for (const s of sites.values()) { if (s.got.get(id)?.length) dirty = true; s.got.delete(id); }
      for (const s of kept.values()) s.got.delete(id);
    },
    prepare() {
      if (started) return;
      started = true;
      const fail = (e) => { api.ready = false; api.error = String(e?.message ?? e); console.warn(`peek-cut: ${api.error}`); };
      let late = 0;
      (async () => {
        const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
        const layout = d.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'storage'), b(4, 'read-only-storage')] });
        const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), module = d.createShaderModule({ label: 'peek-cut', code: code(L) });
        ubuf = d.createBuffer({ size: 16, usage: 0x48 });
        P = { layout };
        dirty = true;
        [P.early, P.late] = await Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'peek-cut', layout: pl, compute: { module, entryPoint } })));
        // Measuring tools stub the device, which then runs nothing.
        if (!app.stub) {
          // Views wait for an answer; without one in time they open with the cut off.
          late = setTimeout(() => fail('self-test took too long'), PATIENCE);
          const bad = await prove();
          if (bad) throw new Error(`self-test: ${bad} indices wrong`);
          api.tested = true;
        }
        api.error = ''; api.ready = true;
      })().catch(fail).finally(() => clearTimeout(late));
    },
    set(id, v) {
      if (!v?.mats?.length || !v.clear?.length) { if (sites.delete(id)) dirty = true; return; }
      api.prepare();
      sites.set(id, siteOf(v));
      dirty = true;
    },
    warm(key, v) {
      if (!v) { kept.delete(key); return; }
      if (!v.mats?.length || !v.clear?.length) return;
      const s = siteOf({ ...v, key });
      for (const [id, cl] of pieces) chosen(s, id, cl);
    },
    took(id) { if (dirty && api.ready) fill(); return sites.get(id)?.tris ?? 0; },
    clear() { sites.clear(); dirty = true; },
    run(p, late) {
      if (!api.on) return;
      const n = now(), list = [ubuf, data, n.ent, n.idx, n.ctr];
      if (!group || list.some((x, i) => x !== seen[i])) {
        seen = list;
        group = d.createBindGroup({ layout: P.layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) });
      }
      if (U[1] !== n.entries) { U[1] = n.entries; d.queue.writeBuffer(ubuf, 0, U); }
      p.setBindGroup(0, group); p.setPipeline(late ? P.late : P.early); p.dispatchWorkgroups(GROUPS);
      if (!late) api.runs++;
    },
  };
  return api;
}

/** Runs the cut beside `carve`, the pass render.js calls after filling its index lists. */
export function beside(carve, cut) {
  return {
    ...carve, cut,
    get error() { return carve.error; },
    get on() { return carve.on || cut.on; },
    get ready() { return carve.ready; },
    run(p, late) { carve.run(p, late); cut.run(p, late); },
  };
}
