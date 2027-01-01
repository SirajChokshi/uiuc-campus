// Breaks a keyed thing of the scenery into pieces drawn in the engine's own geometry.
//
//   const S = app.shatter;
//   const sig = S.sign(key);                    // names what `read` would take now; '' when nothing is resident
//   const shape = await S.read(key, frame);     // frame: world -> the thing's own frame, 12 numbers in three rows
//   const cut = S.cut(shape, chunks);           // chunks: arrays of triangle indices into shape.pos; may be done ahead
//   const B = S.make(cut);
//   B.place(i, m); B.flush(); B.free();         // m: world transform of piece i, or null to hide it
//
// Triangles are read back from the GPU only for things asked about. Pieces share the source's vertices and
// cluster records, so they keep its materials, tint and shadow casters; only index lists are new.

import { FAMILY } from './format.js';
import { HEAD, WIDE } from './geopack-codec.js';

const NONE = 0xffffffff;
/** Fewest and most triangles a shape may hold, and the most indices one cluster takes. */
export const LEAST = 12, MOST = 12000;
const RUN = 384;
/** Bytes of decoded geometry kept. */
const KEEP = 6e6;
const CONTACT = 120;
const CUT = 0, RIDE = 1, LEAF = 2, DROP = 3;
const SAME = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);

/** a * b for 3x4 row-major transforms. */
export function times(a, b, out = new Float64Array(12)) {
  for (let r = 0; r < 12; r += 4) for (let q = 0; q < 4; q++) out[r + q] = a[r] * b[q] + a[r + 1] * b[4 + q] + a[r + 2] * b[8 + q] + (q === 3 ? a[r + 3] : 0);
  return out;
}

/** Byte offset and width of a cluster's indices. */
const idxAt = (f, packed) => (packed ? f & 0x7fffffff : f * 2);
const idxWide = (f, packed) => (!packed || f >= WIDE ? 2 : 1);
/** Byte offset of a cluster's vertices. */
const vertAt = (b, packed) => (packed ? b * 4 : b * 32);

/**
 * Decodes clusters into { rec, idx, pos, first, nv }: `idx` holds local indices per cluster from `first[c]`,
 * `pos` the positions of the vertices each cluster reaches, shared between clusters with one base.
 * `I` and `V` are the bytes read, starting at byte `i0` and `v0` of their arenas. Null when they make no sense.
 */
export function decode(rec, I, i0, V, v0, packed) {
  const n = rec.length / 16, f = new Float32Array(rec.buffer, rec.byteOffset, rec.length);
  const i8 = new Uint8Array(I), i16 = new Uint16Array(I), vw = new Uint32Array(V), vf = new Float32Array(V);
  let total = 0;
  for (let c = 0; c < n; c++) total += rec[c * 16 + 5];
  const idx = new Uint16Array(total), first = new Uint32Array(n + 1), top = new Map();
  for (let c = 0, o = 0; c < n; c++) {
    const t = c * 16, at = idxAt(rec[t + 4], packed) - i0, w = idxWide(rec[t + 4], packed), k = rec[t + 5];
    if (at < 0 || at + k * w > I.byteLength) return null;
    let m = top.get(rec[t + 6]) ?? 0;
    for (let i = 0; i < k; i++) { const x = w === 2 ? i16[(at >> 1) + i] : i8[at + i]; idx[o++] = x; if (x > m) m = x; }
    top.set(rec[t + 6], m); first[c + 1] = o;
  }
  let nv = 0;
  const start = new Map();
  for (const [b, m] of top) { if (m > 1023) return null; start.set(b, nv); nv += m + 1; }
  const pos = new Float32Array(nv * 3), pw = new Uint32Array(pos.buffer);
  for (const [b, m] of top) {
    const o = start.get(b) * 3, at = (vertAt(b, packed) - v0) >> 2;
    if (at < 0) return null;
    if (!packed) {
      if ((at + (m + 1) * 8) > vw.length) return null;
      for (let i = 0; i <= m; i++) { pos[o + i * 3] = vf[at + i * 8]; pos[o + i * 3 + 1] = vf[at + i * 8 + 1]; pos[o + i * 3 + 2] = vf[at + i * 8 + 2]; }
      continue;
    }
    if (at + HEAD > vw.length) return null;
    const stride = (vw[at] >>> 21) & 511;
    if (at + HEAD + ((stride * (m + 1) + 31) >> 5) > vw.length) return null;
    for (let k = 0; k < 3; k++) {
      const D = vw[at + k], off = D & 255, w = (D >>> 8) & 63, sh = (D >>> 16) & 31, base = vw[at + 8 + k];
      for (let i = 0; i <= m; i++) {
        const bit = i * stride + off, j = at + HEAD + (bit >>> 5), s = bit & 31;
        let x = (vw[j] >>> s) | (s ? vw[j + 1] << (32 - s) : 0);
        if (w < 32) x &= (1 << w) - 1;
        pw[o + i * 3 + k] = D >= 0x80000000 ? vw[at + base + x] : base + (x << sh);
      }
    }
  }
  const from = new Uint32Array(n);
  for (let c = 0; c < n; c++) {
    const t = c * 16;
    from[c] = start.get(rec[t + 6]);
    if (first[c + 1] === first[c]) continue;
    // A stand-in device may answer with zeros; real vertices lie inside their cluster's sphere.
    const v = (from[c] + idx[first[c]]) * 3, r = f[t + 3] * 1.01 + 0.01;
    if (!(Math.abs(pos[v] - f[t]) <= r && Math.abs(pos[v + 1] - f[t + 1]) <= r && Math.abs(pos[v + 2] - f[t + 2]) <= r) || !(f[t + 3] > 0)) return null;
  }
  return { rec, f, idx, first, from, pos, bytes: rec.byteLength + idx.byteLength + pos.byteLength + 8 * n };
}

/** What becomes of a cluster: cut into pieces, carried along by the nearest piece, or left out. */
export function roleOf(info, family, low, flat) {
  const pass = info & 3;
  if (pass === 3) return RIDE;
  if (family === CONTACT || family === FAMILY.decal || family === FAMILY.ground) return DROP;
  if (pass === 2) return low && flat ? DROP : RIDE;
  return family === FAMILY.foliage || (info & 32) ? LEAF : CUT;
}

/**
 * Picks the distance whose level of detail is cut: the nearest that shows enough and not too much.
 * parts: [{ near, far, tris }]. Returns that distance, or -1.
 */
export function pick(parts) {
  const starts = [...new Set(parts.map((p) => p.near))].sort((a, b) => a - b);
  for (const d of starts) {
    let n = 0;
    for (const p of parts) if (d >= p.near && d < p.far) n += p.tris;
    if (n >= LEAST && n <= MOST * 1.5) return d;
  }
  return -1;
}

/** Joins decoded parts into one soup in the frame `frame`. parts: [{ g, m, d }]. */
export function assemble(parts, frame, familyOf) {
  const list = [];
  let solid = 0, leaf = 0;
  const roles = parts.map((P) => {
    const { g } = P, M = times(frame, P.m), n = g.from.length, role = new Int8Array(n).fill(-1);
    P.M = M;
    for (let c = 0; c < n; c++) {
      const t = c * 16, k = (g.first[c + 1] - g.first[c]) / 3;
      if (!k || P.d < g.f[t + 8] || P.d >= g.f[t + 9]) continue;
      const x = g.f[t], y = g.f[t + 1], z = g.f[t + 2], r = g.f[t + 3] / 255, e = g.rec[t + 14];
      const up = M[4] * x + M[5] * y + M[6] * z + M[7];
      const ey = (Math.abs(M[4]) * (e & 255) + Math.abs(M[5]) * ((e >> 8) & 255) + Math.abs(M[6]) * ((e >> 16) & 255)) * r;
      const R = (role[c] = roleOf(g.rec[t + 13], familyOf(g.rec[t + 7]), up < 0.25, ey < 0.08));
      if (R === CUT) solid += k; else if (R === LEAF) leaf += k;
    }
    return role;
  });
  const count = solid >= LEAST ? solid : solid + leaf;
  if (count < LEAST || count > MOST) return null;
  const pos = new Float32Array(count * 9), owner = new Int32Array(count), ride = [];
  let o = 0;
  parts.forEach((P, p) => {
    const { g, M } = P;
    for (let c = 0; c < g.from.length; c++) {
      let R = roles[p][c];
      if (R < 0 || R === DROP) continue;
      if (R === LEAF) R = solid >= LEAST ? RIDE : CUT;
      const id = list.length;
      list.push({ p, c, at: o, n: (g.first[c + 1] - g.first[c]) / 3, ride: R === RIDE });
      if (R === RIDE) { ride.push(id); continue; }
      for (let i = g.first[c]; i < g.first[c + 1]; i += 3, o++) {
        owner[o] = id;
        for (let k = 0; k < 3; k++) {
          const v = (g.from[c] + g.idx[i + k]) * 3, x = g.pos[v], y = g.pos[v + 1], z = g.pos[v + 2], w = o * 9 + k * 3;
          pos[w] = M[0] * x + M[1] * y + M[2] * z + M[3]; pos[w + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; pos[w + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
        }
      }
    }
  });
  return { pos, count, owner, list, ride, parts };
}

/** The piece each triangle of every listed cluster goes to: per listed cluster an Int16Array, -1 for none. */
export function assign(S, chunks) {
  const of = S.list.map((l) => new Int16Array(l.n).fill(-1));
  chunks.forEach((tris, i) => { for (const t of tris) { const id = S.owner[t]; of[id][t - S.list[id].at] = i; } });
  if (!S.ride.length) return of;
  // A sample of the cut surface tells riders which piece they sit on.
  const P = S.pos, step = Math.max(1, Math.floor(S.count / 400)), pts = [], who = [];
  chunks.forEach((tris, i) => {
    for (let k = 0; k < tris.length; k += step) {
      const o = tris[k] * 9;
      for (let a = 0; a < 3; a++) pts.push((P[o + a] + P[o + 3 + a] + P[o + 6 + a]) / 3);
      who.push(i);
    }
  });
  const Q = Float32Array.from(pts);
  const nearest = (x, y, z) => {
    let best = Infinity, b = 0;
    for (let q = 0, o = 0; q < who.length; q++, o += 3) {
      const dx = Q[o] - x, dy = Q[o + 1] - y, dz = Q[o + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; b = who[q]; }
    }
    return b;
  };
  for (const id of S.ride) {
    const l = S.list[id], { g, M } = S.parts[l.p], c = l.c;
    for (let k = 0; k < l.n; k++) {
      let x = 0, y = 0, z = 0;
      for (let j = 0; j < 3; j++) { const v = (g.from[c] + g.idx[g.first[c] + k * 3 + j]) * 3; x += g.pos[v]; y += g.pos[v + 1]; z += g.pos[v + 2]; }
      x /= 3; y /= 3; z /= 3;
      of[id][k] = nearest(M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]);
    }
  }
  return of;
}

/** Sphere and packed half extents of a run of indices, as render-alloc.js measures them. */
function bounds(P, idx, first, n, base, out) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = first; i < first + n; i++) {
    const v = (base + idx[i]) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = Math.fround((x0 + x1) / 2), cy = Math.fround((y0 + y1) / 2), cz = Math.fround((z0 + z1) / 2);
  const eps = 0.005 + Math.max(Math.abs(cx), Math.abs(cy), Math.abs(cz)) * 2e-6;
  const ex = Math.max(x1 - cx, cx - x0) + eps, ey = Math.max(y1 - cy, cy - y0) + eps, ez = Math.max(z1 - cz, cz - z0) + eps;
  const r = Math.fround(Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.0001), k = 255 / r;
  out[0] = cx; out[1] = cy; out[2] = cz; out[3] = r;
  out[4] = Math.min(255, Math.ceil(ex * k)) | (Math.min(255, Math.ceil(ey * k)) << 8) | (Math.min(255, Math.ceil(ez * k)) << 16);
}

/**
 * Lays out the pieces: one group of clusters per piece and part. Indices are 16-bit and rec[t + 4] is relative
 * to the start of `idx`.
 */
export function layout(S, chunks, packed) {
  const of = assign(S, chunks), groups = [];
  let total = 0, nC = 0;
  // Clusters that read the same vertices the same way may share a run.
  const kinds = S.parts.map(({ g }) => {
    const seen = new Map(), kind = new Int32Array(g.from.length);
    for (let c = 0; c < kind.length; c++) {
      const k = `${g.rec[c * 16 + 6]}:${g.rec[c * 16 + 13]}:${g.rec[c * 16 + 7]}`;
      if (!seen.has(k)) seen.set(k, seen.size);
      kind[c] = seen.get(k);
    }
    return kind;
  });
  const lists = S.parts.map(() => []);
  S.list.forEach((l, id) => lists[l.p].push(id));
  for (let i = 0; i < chunks.length; i++) for (let p = 0; p < S.parts.length; p++) {
    const g = S.parts[p].g, runs = new Map(), open = [];
    for (const id of lists[p]) {
      const l = S.list[id], a = of[id], kind = kinds[p][l.c];
      let r = runs.get(kind);
      for (let k = 0; k < l.n; k++) {
        if (a[k] !== i) continue;
        if (!r || r.n + 3 > RUN) { r = { c: l.c, idx: new Uint16Array(RUN), n: 0 }; runs.set(kind, r); open.push(r); }
        const s = g.first[l.c] + k * 3;
        r.idx[r.n++] = g.idx[s]; r.idx[r.n++] = g.idx[s + 1]; r.idx[r.n++] = g.idx[s + 2]; total += 3;
      }
    }
    if (open.length) { groups.push({ piece: i, p, open }); nC += open.length; }
  }
  const rec = new Uint32Array(nC * 16), f = new Float32Array(rec.buffer), idx = new Uint16Array(total + (total & 1)), bb = new Float64Array(6);
  let c = 0, o = 0, blend = 0;
  for (const G of groups) {
    const g = S.parts[G.p].g;
    G.first = c; G.n = G.open.length; G.lo = [1e9, 1e9, 1e9]; G.hi = [-1e9, -1e9, -1e9];
    for (const r of G.open) {
      const t = c++ * 16, n = r.n;
      rec.set(g.rec.subarray(r.c * 16, r.c * 16 + 16), t);
      idx.set(r.idx.subarray(0, n), o);
      bounds(g.pos, idx, o, n, g.from[r.c], bb);
      f[t] = bb[0]; f[t + 1] = bb[1]; f[t + 2] = bb[2]; f[t + 3] = bb[3]; rec[t + 14] = bb[4];
      for (let k = 0; k < 3; k++) { G.lo[k] = Math.min(G.lo[k], bb[k] - bb[3]); G.hi[k] = Math.max(G.hi[k], bb[k] + bb[3]); }
      // Drawn as an instance at every distance, without fading.
      rec[t + 4] = packed ? (o * 2) | WIDE : o; rec[t + 5] = n; f[t + 8] = 0; f[t + 9] = 1e30; rec[t + 13] = (rec[t + 13] | 4) & ~16;
      if ((rec[t + 13] & 3) === 2) blend++;
      o += n;
    }
    delete G.open;
  }
  return { rec, idx, groups, nC, blend };
}

/** Family of each material row; rows follow the layers' order. */
function families(layers) {
  const spans = [];
  let at = 0;
  for (const L of layers ?? []) { const n = L.materials?.length ?? 0; if (n) spans.push([at, L.materials]); at += n; }
  return (row) => {
    for (let i = spans.length - 1; i >= 0; i--) if (row >= spans[i][0]) {
      const m = spans[i][1][row - spans[i][0]]?.family;
      return typeof m === 'number' ? m : FAMILY[m ?? 'standard'] ?? 0;
    }
    return 0;
  };
}

/**
 * R: what the renderer lends.
 *   device, packed, verts, idx, cls (arenas), instR, handles, models, lowest, top (spare model ids),
 *   instances(at, words), dropModel(id), changed(insts, clusters, blend), stir()
 * `of(key)` lists a key's resident parts: [{ id, inst?: Uint32Array(16), rec?: Uint32Array }].
 */
export function createShatter(app, R, of) {
  const d = R.device, kept = new Map(), live = new Set();
  let held = 0, familyOf = null;
  const stats = { reads: 0, failed: 0, keptKB: 0, made: 0, refused: 0, live: 0, pieces: 0, lost: 0 };

  /** Resident parts of `key` with the bands they show in. */
  function partsOf(key) {
    const out = [];
    for (const q of of(key)) {
      const h = R.handles.get(q.id);
      if (!h) continue;
      if (q.inst) {
        const f = new Float32Array(q.inst.buffer, q.inst.byteOffset, 16), M = R.models.get(q.inst[12]);
        for (const l of M?.levels ?? []) {
          const near = Math.max(f[14], l.near), far = Math.min(f[15], l.far);
          if (l.nC && far > near) out.push({ h: l, m: Float64Array.from(f.subarray(0, 12)), tint: q.inst[13], near, far, tris: l.tris / 3, rec: null, name: `${l.id}` });
        }
      } else {
        const f = new Float32Array(q.rec.buffer, q.rec.byteOffset, q.rec.length), bands = new Map();
        for (let t = 0; t < f.length; t += 16) {
          const k = `${f[t + 8]}:${f[t + 9]}`;
          let b = bands.get(k);
          if (!b) bands.set(k, (b = { near: f[t + 8], far: f[t + 9], tris: 0 }));
          if ((q.rec[t + 13] & 3) < 2) b.tris += q.rec[t + 5] / 3;
        }
        for (const b of bands.values()) out.push({ h, m: SAME, tint: NONE, ...b, rec: q.rec, name: `${h.id}/${q.at}` });
      }
    }
    return out;
  }
  function chosen(key) {
    const all = partsOf(key), at = pick(all);
    if (at < 0) return [];
    const seen = new Set(), out = [];
    for (const p of all) {
      if (at < p.near || at >= p.far) continue;
      if (p.rec) { if (seen.has(p.name)) continue; seen.add(p.name); }
      out.push({ ...p, d: at });
    }
    return out;
  }
  const signOf = (list) => list.map((p) => `${p.name}@${p.d}`).join();

  async function fetch(ranges) {
    let size = 0;
    for (const r of ranges) { r.to = size; size += r.n; }
    if (!size) return [];
    const b = d.createBuffer({ label: 'shatter-read', size, usage: 9 }), e = d.createCommandEncoder({ label: 'shatter' });
    for (const r of ranges) if (r.n) e.copyBufferToBuffer(r.A.buf, r.at, b, r.to, r.n);
    d.queue.submit([e.finish()]);
    try {
      await b.mapAsync(1);
      const all = b.getMappedRange();
      return ranges.map((r) => all.slice(r.to, r.to + r.n));
    } finally { b.destroy(); }
  }

  function load(p) {
    const had = kept.get(p.name);
    if (had) { kept.delete(p.name); kept.set(p.name, had); return had.job; }
    const h = p.h, K = { h, g: null, job: null };
    let i0 = h.ia * 4, i1 = i0 + h.nW * 4, v0 = h.va * 32, v1 = v0 + h.nV * 32;
    if (p.rec) {
      let a = Infinity, z = 0, lo = Infinity, hi = 0;
      for (let t = 0; t < p.rec.length; t += 16) {
        const s = idxAt(p.rec[t + 4], R.packed), v = vertAt(p.rec[t + 6], R.packed);
        a = Math.min(a, s); z = Math.max(z, s + p.rec[t + 5] * idxWide(p.rec[t + 4], R.packed)); lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
      i0 = Math.max(i0, a & ~3); i1 = Math.min(i1, (z + 3) & ~3); v0 = Math.max(v0, lo & ~3); v1 = Math.min(v1, hi + (1024 * 8 + HEAD + 8) * 4);
    }
    const ranges = [{ A: R.idx, at: i0, n: Math.max(0, i1 - i0) }, { A: R.verts, at: v0, n: Math.max(0, v1 - v0) }];
    if (!p.rec) ranges.push({ A: R.cls, at: h.ca * 64, n: h.nC * 64 });
    stats.reads++;
    K.job = fetch(ranges).then(([I, V, C]) => {
      if (R.handles.get(h.id) !== h) return null;
      K.g = decode(p.rec ?? new Uint32Array(C), I, i0, V, v0, R.packed);
      if (!K.g) { stats.failed++; return null; }
      if (kept.get(p.name) === K) { held += K.g.bytes; trim(); }
      return K.g;
    }).catch(() => { stats.failed++; if (kept.get(p.name) === K) kept.delete(p.name); return null; });
    kept.set(p.name, K);
    return K.job;
  }
  const forget = (name, K) => { kept.delete(name); if (K.g) held -= K.g.bytes; stats.keptKB = Math.round(held / 1024); };
  function trim() {
    for (const [name, K] of kept) { if (held <= KEEP) break; if (K.g) forget(name, K); }
    stats.keptKB = Math.round(held / 1024);
  }

  const tmp = new Float64Array(12), dead = new Uint32Array(16).fill(NONE);
  return {
    stats,
    /** Names the geometry `read` would take for `key` now. */
    sign: (key) => signOf(chosen(key)),

    /** The triangles of `key` in the frame `frame` maps the world into, or null. */
    async read(key, frame) {
      const list = chosen(key);
      if (!list.length) return null;
      const got = await Promise.all(list.map(load));
      if (got.some((g) => !g) || list.some((p) => R.handles.get(p.h.id) !== p.h)) return null;
      familyOf ??= families(app.layers);
      const S = assemble(list.map((p, i) => ({ ...p, g: got[i] })), frame, familyOf);
      if (!S) return null;
      // Copies of one model standing alike in their frames come apart alike.
      const like = `${signOf(list)}|${S.parts.map((p) => Array.from(p.M, (v, i) => Math.round(v * (i % 4 === 3 ? 50 : 100))).join()).join(';')}`;
      return { ...S, sign: signOf(list), like, alive: () => list.every((p) => R.handles.get(p.h.id) === p.h) };
    },

    /** Lays out the pieces of `S` ahead of need. `like` is an earlier cut of a shape with the same `like`. */
    cut: (S, chunks, like) => ({ S: { parts: S.parts.map(({ h, m, tint }) => ({ h, m, tint })), alive: S.alive }, n: chunks.length, L: like?.L ?? layout(S, chunks, R.packed) }),

    /** Makes the pieces of a cut, hidden until placed. Null when there is no room or the source has gone. */
    make({ S, n: count, L }) {
      const n = L.groups.length;
      if (!n || !S.alive()) return null;
      const ids = [];
      for (let id = R.top - 1; id >= R.lowest && ids.length < n; id--) if (!R.models.has(id)) ids.push(id);
      const nW = L.idx.length >> 1;
      const at = ids.length === n ? R.instR.alloc(n) : -1, ia = at < 0 ? -1 : R.idx.alloc(nW), ca = ia < 0 ? -1 : R.cls.alloc(L.nC);
      if (ca < 0) {
        if (at >= 0) R.instR.release(at, n);
        if (ia >= 0) R.idx.release(ia, nW);
        stats.refused++;
        return null;
      }
      const shift = R.packed ? ia * 4 : ia * 2, rec = L.rec.slice();
      for (let t = 4; t < rec.length; t += 16) rec[t] += shift;
      R.idx.write(ia, L.idx); R.cls.write(ca, rec);
      const u = new Uint32Array(n * 16), f = new Float32Array(u.buffer), mine = Array.from({ length: count }, () => []);
      L.groups.forEach((G, k) => {
        R.models.set(ids[k], { levels: [{ ca: ca + G.first, nC: G.n, near: 0, far: 1e30, lo: G.lo, hi: G.hi }], most: G.n });
        mine[G.piece].push({ id: ids[k], k, m: S.parts[G.p].m });
        u[k * 16 + 12] = NONE; u[k * 16 + 13] = S.parts[G.p].tint; f[k * 16 + 15] = 1e30; u[k * 16 + 15] &= ~1;
      });
      R.instances(at, u);
      R.changed(n, L.nC, L.blend);
      stats.made++; stats.live++; stats.pieces += count;
      let dirty = false;
      const B = {
        gone: false,
        /** Carries piece `i` by the world transform `m`; null hides it. */
        place(i, m) {
          if (B.gone) return;
          for (const G of mine[i]) {
            const t = G.k * 16;
            if (m) { f.set(times(m, G.m, tmp), t); u[t + 12] = G.id; } else if (u[t + 12] === NONE) continue; else u[t + 12] = NONE;
            dirty = true;
          }
        },
        flush() { if (dirty && !B.gone) { dirty = false; R.instances(at, u); R.stir(); } },
        free() {
          if (B.gone) return;
          B.gone = true; live.delete(B);
          for (let k = 0; k < n; k++) R.instances(at + k, dead);
          R.instR.release(at, n);
          R.cls.write(ca, new Uint32Array(L.nC * 16)); R.cls.release(ca, L.nC); R.idx.release(ia, nW);
          for (const id of ids) R.dropModel(id);
          R.changed(-n, -L.nC, -L.blend);
          stats.live--; stats.pieces -= count;
        },
        uses: (h) => S.parts.some((p) => p.h === h),
      };
      live.add(B);
      return B;
    },

    /** A resident piece is about to go. */
    drop(h) {
      if (live.size) for (const B of live) if (B.uses(h)) { stats.lost++; B.free(); }
      if (kept.size) for (const [name, K] of kept) if (K.h === h) forget(name, K);
    },
  };
}
