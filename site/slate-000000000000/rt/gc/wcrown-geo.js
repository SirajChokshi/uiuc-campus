// Regroups the clusters of tree models in the decode worker, so that each holds leaves that lie together.
// bake/dtrees-kit.mjs writes thinned leaves in random order, which leaves every cluster spanning the whole crown.
// Triangles and vertices stay as they were. `piece.wcBox` carries the bounds the original clusters gave the model,
// which the tree vertex code reads as its height.
import { readPiece, writePiece } from '../format.js';
import { bounds } from '../render-alloc.js';
import { prepack } from '../geopack-codec.js';

export const WOOD = 1, BLADE = 2, CARD = 3;
const MOST = 384;

/** What each material of a layer is to the regrouping, or null when the layer holds no crowns. */
export function kinds(materials) {
  const k = new Uint8Array(materials.length);
  let any = false;
  materials.forEach((m, i) => {
    const p = (m.param ?? 0) >>> 0, fl = m.flags ?? 0, mark = (p >>> 20) & 15, mode = (p >>> 8) & 15;
    const leaf = m.family === 'foliage' || m.family === 3;
    if (!(fl & 128) || (fl & 16)) return;
    if (leaf && mark === 10 && mode >= 1 && mode <= 3) { k[i] = mode === 1 ? BLADE : CARD; any = true; }
    else if (!leaf && (m.family === 'standard' || m.family === 0 || m.family === undefined) && (mark === 11 || mark === 0)) k[i] = WOOD;
  });
  return any ? k : null;
}

/** Grows a typed array. */
class Buf {
  constructor(T, n) { this.T = T; this.a = new T(Math.max(n, 64)); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const b = new this.T(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  view() { return this.a.subarray(0, this.n); }
}

/**
 * `opt`: { kinds: Uint8Array, most: indices per cluster }.
 * Returns a new piece, or `p` itself when there is nothing worth regrouping.
 */
/** Regroups the result of a decode job. */
export function regrouped([r, move], j) {
  if (j.split || r.parts.length !== 1) return [r, move];
  const p = r.parts[0], q = regroup(p, { kinds: j.wcrown });
  if (q === p) return [r, move];
  const G = p.geopack, old = new Set([p.buf, ...(G ? [G.words, G.idx, G.rec, G.dir].map((a) => a.buffer) : [])]);
  r.parts = [q];
  const next = [q.buf, ...move.filter((b) => !old.has(b))];
  if (j.geopack) prepack(r.parts, next);
  if (r.g) r.g[2] = Math.ceil((q.geopack ? q.geopack.rec.length / 2 : q.cluster.count) * 1.15);
  return [r, next];
}

export function regroup(p, opt) {
  try { return build(p, opt); } catch { return p; }
}
function build(p, opt) {
  const nv = p.vert.count, nc = p.cluster.count;
  if (nc < 4 || p.inst.count || !nv) return p;
  const U = new Uint32Array(p.buf, p.vert.off, nv * 8), F = new Float32Array(p.buf, p.vert.off, nv * 8);
  const I = new Uint32Array(p.buf, p.index.off, p.index.count);
  const K = new Uint32Array(p.buf, p.cluster.off, nc * 12);
  const K_ = opt.kinds, most = opt.most ?? MOST;

  const groups = new Map(), keep = [];
  for (let c = 0; c < nc * 12; c += 12) {
    const f = K[c + 4], n = K[c + 5] - (K[c + 5] % 3), b = K[c + 6], pass = K[c + 7];
    if (!n) continue;
    const mat = U[(b + I[f]) * 8 + 7] & 0xffff, kind = K_[mat] ?? 0;
    let ok = kind > 0 && pass <= 1 && n <= MOST;
    for (let i = f; ok && i < f + n; i++) if ((U[(b + I[i]) * 8 + 7] & 0xffff) !== mat) ok = false;
    if (!ok) { keep.push(c); continue; }
    const key = `${mat}|${pass}|${K[c + 8]}|${K[c + 9]}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { c, kind, list: [], n: 0 }));
    g.list.push(c); g.n += n;
  }
  for (const [key, g] of groups) if (g.list.length < 4) { keep.push(...g.list); groups.delete(key); }
  if (!groups.size) return p;

  // Bounds as render.js derives them.
  const bb = new Float64Array(6), box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let c = 0; c < nc * 12; c += 12) {
    const f = K[c + 4], n = K[c + 5] - (K[c + 5] % 3);
    if (!n) continue;
    if (n > MOST) return p;
    bounds(F, I, f, n, K[c + 6], bb);
    for (let a = 0; a < 3; a++) { const m = Math.fround(bb[a]), r = Math.fround(bb[3]); box[a] = Math.min(box[a], m - r); box[a + 3] = Math.max(box[a + 3], m + r); }
  }

  const OV = new Buf(Uint32Array, nv * 8 + 4096), OI = new Buf(Uint32Array, I.length + 1024), OK = new Buf(Uint32Array, nc * 12 + 1200);
  const map = new Int32Array(nv).fill(-1);
  let OF = new Float32Array(OK.a.buffer);
  const used = new Int32Array(MOST);
  let nu = 0;
  /** Writes one cluster from absolute indices `T[s..e)`. */
  const emit = (c, T, s, e) => {
    const base = OV.n >> 3, first = OI.n;
    OI.room(e - s); OV.room((e - s) * 8); OK.room(12);
    let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity, hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity;
    for (let i = s; i < e; i++) {
      const v = T[i];
      let l = map[v];
      if (l < 0) {
        l = map[v] = (OV.n >> 3) - base; used[nu++] = v;
        const o = v * 8;
        for (let j = 0; j < 8; j++) OV.a[OV.n++] = U[o + j];
        const x = F[o], y = F[o + 1], z = F[o + 2];
        if (x < lo0) lo0 = x; if (x > hi0) hi0 = x; if (y < lo1) lo1 = y; if (y > hi1) hi1 = y; if (z < lo2) lo2 = z; if (z > hi2) hi2 = z;
      }
      OI.a[OI.n++] = l;
    }
    for (let i = 0; i < nu; i++) map[used[i]] = -1;
    nu = 0;
    const o = OK.n; OK.a.set(K.subarray(c, c + 12), o); OK.n += 12;
    if (OF.buffer !== OK.a.buffer) OF = new Float32Array(OK.a.buffer);
    const of = OF;
    of[o] = (lo0 + hi0) / 2; of[o + 1] = (lo1 + hi1) / 2; of[o + 2] = (lo2 + hi2) / 2; of[o + 3] = Math.hypot(hi0 - lo0, hi1 - lo1, hi2 - lo2) / 2 + 0.01;
    OK.a[o + 4] = first; OK.a[o + 5] = e - s; OK.a[o + 6] = base;
    of[o + 10] = of[o]; of[o + 11] = of[o + 2];
  };

  const tmp = new Uint32Array(MOST);
  for (const c of keep.sort((a, b) => a - b)) {
    const f = K[c + 4], n = K[c + 5] - (K[c + 5] % 3), b = K[c + 6];
    for (let i = 0; i < n; i++) tmp[i] = b + I[f + i];
    emit(c, tmp, 0, n);
    OK.a.set(K.subarray(c, c + 4), OK.n - 12); OK.a[OK.n - 2] = K[c + 10]; OK.a[OK.n - 1] = K[c + 11];
  }

  for (const g of groups.values()) {
    const T = new Uint32Array(g.n);
    let at = 0;
    for (const c of g.list) { const f = K[c + 4], n = K[c + 5] - (K[c + 5] % 3), b = K[c + 6]; for (let i = 0; i < n; i++) T[at++] = b + I[f + i]; }
    split(T, F, most, g.kind, (A, s, e) => emit(g.c, A, s, e));
  }
  const out = readPiece(writePiece({ vert: OV.view(), index: OI.view(), cluster: OK.view() }));
  out.wcBox = box;
  return out;
}

/** Splits triangles into compact runs of at most `most` indices, keeping connected leaves and cards whole. */
function split(T, F, most, kind, put) {
  const nt = T.length / 3;
  if (!nt) return;
  const nv = F.length >> 3;
  const par = new Int32Array(nv).fill(-1);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < T.length; i++) par[T[i]] = T[i];
  if (kind !== WOOD) for (let i = 0; i < T.length; i += 3) { const a = find(T[i]); par[find(T[i + 1])] = a; par[find(T[i + 2])] = a; }
  // Units: connected pieces, or single triangles where a piece is large.
  const id = new Int32Array(nv).fill(-1), of = new Int32Array(nt), size = new Int32Array(nt * 2);
  let nu = 0;
  for (let t = 0; t < nt; t++) {
    const r = kind === WOOD ? -1 : find(T[t * 3]);
    let u = r < 0 ? -1 : id[r];
    if (u < 0) { u = nu++; if (r >= 0) id[r] = u; }
    of[t] = u; size[u]++;
  }
  const big = Uint8Array.from(size.subarray(0, nu), (n) => (n > 24 ? 1 : 0));
  size.fill(0);
  for (let t = 0; t < nt; t++) { if (big[of[t]]) of[t] = nu++; size[of[t]]++; }
  const start = new Int32Array(nu + 1);
  for (let u = 0; u < nu; u++) start[u + 1] = start[u] + size[u];
  const fill = start.slice(0, nu), tri = new Int32Array(nt), C = new Float32Array(nu * 3);
  for (let t = 0; t < nt; t++) {
    const u = of[t]; tri[fill[u]++] = t;
    for (let k = 0; k < 3; k++) { const o = T[t * 3 + k] * 8; C[u * 3] += F[o]; C[u * 3 + 1] += F[o + 1]; C[u * 3 + 2] += F[o + 2]; }
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let live = 0;
  for (let u = 0; u < nu; u++) {
    if (!size[u]) continue;
    live++;
    const k = 1 / (size[u] * 3);
    for (let j = 0; j < 3; j++) { const v = (C[u * 3 + j] *= k); if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  }
  const sc = [0, 1, 2].map((j) => 1023 / Math.max(hi[j] - lo[j], 1e-6));
  // Units in Morton order; the key holds 30 bits of place above 22 of unit.
  const keys = new Float64Array(live);
  for (let u = 0, i = 0; u < nu; u++) {
    if (!size[u]) continue;
    const m = (spread((C[u * 3] - lo[0]) * sc[0]) | (spread((C[u * 3 + 1] - lo[1]) * sc[1]) << 1) | (spread((C[u * 3 + 2] - lo[2]) * sc[2]) << 2)) >>> 0;
    keys[i++] = m * 4194304 + u;
  }
  keys.sort();
  const L = new Int32Array(live), pre = new Int32Array(live + 1);
  for (let i = 0; i < live; i++) { L[i] = keys[i] % 4194304; pre[i + 1] = pre[i] + size[L[i]]; }
  const out = new Uint32Array(T.length), cap = Math.floor(most / 3);
  let w = 0;
  const go = (a, b) => {
    const n = pre[b] - pre[a];
    if (n <= cap) {
      const s = w;
      for (let i = a; i < b; i++) for (let j = start[L[i]]; j < start[L[i] + 1]; j++) { const t = tri[j] * 3; out[w++] = T[t]; out[w++] = T[t + 1]; out[w++] = T[t + 2]; }
      put(out, s, w);
      return;
    }
    const parts = Math.ceil(n / cap), want = pre[a] + (Math.floor(parts / 2) / parts) * n;
    let x = a + 1, y = b - 1;
    while (x < y) { const h = (x + y) >> 1; if (pre[h] < want) x = h + 1; else y = h; }
    go(a, x); go(x, b);
  };
  go(0, live);
}
function spread(v) { v &= 1023; v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; }
