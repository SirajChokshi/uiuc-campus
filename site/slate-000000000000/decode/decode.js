// fc1: decoder for compressed slate pieces written by bake/d-codec.mjs. Self-contained; runs in workers and Node.
//
// A stored piece is 'FC1\0', the inflated length, then deflate-raw. Inside, each channel is a column of integer
// residuals against a prediction from earlier vertices. Plain and deflated slate pieces pass through unchanged.
// Every piece stands alone, so `init` has nothing to load and `meta` is only a size hint.

const SLATE = 0x31544c53, FC1 = 0x00314346;
const LANES = 13; // x y z | nx ny | u v | r g b a | material extra
const STRIDE = [32, 4, 48, 64], NAMES = ['vert', 'index', 'cluster', 'inst'];
// Predictors.
const PREV = 0, NEAR = 1, PARA = 2, ECHO = 3, FLOW = 4, MID = 5, AXIS = 6;
const FOLD = 4;

export async function init(_shared) {}

/** `bytes`: the stored range. Returns what readPiece returns: { buf, vert, index, cluster, inst }. */
export async function decode(bytes, meta) {
  const b = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const h = new DataView(b.buffer, b.byteOffset, b.byteLength), magic = b.byteLength >= 8 ? h.getUint32(0, true) : 0;
  if (magic === FC1) { const n = h.getUint32(4, true); if (n > 2 ** 30) throw new Error('fc1: too large'); return read(expand(await inflate(b.subarray(8), n))); }
  if (magic === SLATE) return read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return read((await inflate(b, meta?.raw)).buffer);
}

const zlib = globalThis.process?.getBuiltinModule?.('node:zlib');

async function inflate(b, size) {
  if (zlib) { const o = zlib.inflateRawSync(b, { chunkSize: Math.max(size || 65536, 64) }); return o.byteOffset === 0 && o.byteLength === o.buffer.byteLength ? new Uint8Array(o.buffer) : new Uint8Array(o); }
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
  w.write(b).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader();
  let out = new Uint8Array(size || b.byteLength * 4), at = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    if (at + value.length > out.length) { const g = new Uint8Array(Math.max(out.length * 2, at + value.length)); g.set(out.subarray(0, at)); out = g; }
    out.set(value, at); at += value.length;
  }
  return at === out.length ? out : out.slice(0, at);
}

function read(buf) {
  const h = new Uint32Array(buf, 0, 4);
  if (h[0] !== SLATE) throw new Error('fc1: not a slate piece');
  const t = new Uint32Array(buf, 16, h[1] * 4), p = { buf };
  for (let k = 0; k < 4; k++) {
    p[NAMES[k]] = { off: 0, bytes: 0, count: 0 };
    for (let i = 0; i < h[1]; i++) if (t[i * 4] === k + 1) p[NAMES[k]] = { off: t[i * 4 + 1], bytes: t[i * 4 + 2], count: t[i * 4 + 2] / STRIDE[k] };
  }
  return p;
}
function layout(counts) {
  const offs = []; let end = 80;
  for (let k = 0; k < 4; k++) { offs.push(end); end += (counts[k] * STRIDE[k] + 15) & ~15; }
  const out = new ArrayBuffer(end), H = new Uint32Array(out, 0, 20);
  H[0] = SLATE; H[1] = 4; H[2] = end;
  for (let k = 0; k < 4; k++) { H[4 + k * 4] = k + 1; H[5 + k * 4] = offs[k]; H[6 + k * 4] = counts[k] * STRIDE[k]; }
  return { out, offs };
}

// ---- columns
class In {
  constructor(b, at = 0) { this.b = b; this.at = at; }
  u() {
    const b = this.b; let c = b[this.at++];
    if (c < 128) return c;
    let v = c & 127, s = 7;
    do { if (this.at >= b.length || s > 28) throw new Error('fc1: bad number'); c = b[this.at++]; v |= (c & 127) << s; s += 7; } while (c & 128);
    return v >>> 0;
  }
  s() { const v = this.u(); return (v >>> 1) ^ -(v & 1); }
  /** n signed values. */
  col(n, out) {
    const b = this.b, tag = b[this.at++];
    let at = this.at;
    if (n > 2 ** 27) throw new Error('fc1: bad column');
    const fresh = !out;
    if (fresh) out = new Int32Array(n);
    if (tag === 0) { if (!fresh) out.fill(0, 0, n); return out; }
    if (tag <= 4) {
      if (at + n * tag > b.length) throw new Error('fc1: short column');
      const o1 = at + n, o2 = o1 + n, o3 = o2 + n;
      if (tag === 1) for (let i = 0; i < n; i++) { const v = b[at + i]; out[i] = (v >>> 1) ^ -(v & 1); }
      else if (tag === 2) for (let i = 0; i < n; i++) { const v = b[at + i] | (b[o1 + i] << 8); out[i] = (v >>> 1) ^ -(v & 1); }
      else if (tag === 3) for (let i = 0; i < n; i++) { const v = b[at + i] | (b[o1 + i] << 8) | (b[o2 + i] << 16); out[i] = (v >>> 1) ^ -(v & 1); }
      else for (let i = 0; i < n; i++) { const v = b[at + i] | (b[o1 + i] << 8) | (b[o2 + i] << 16) | (b[o3 + i] << 24); out[i] = (v >>> 1) ^ -(v & 1); }
      this.at = at + n * tag;
      return out;
    }
    if (tag === 6) { const v = this.s(); out.fill(v, 0, n); return out; }
    for (let i = 0; i < n;) {
      let v = b[at++];
      if (v > 127) {
        let c = b[at++]; v = (v & 127) | ((c & 127) << 7);
        if (c > 127) { c = b[at++]; v |= (c & 127) << 14; if (c > 127) { c = b[at++]; v |= (c & 127) << 21; if (c > 127) v |= b[at++] << 28; } }
      }
      if (v !== 0) { v = (v - 1) | 0; out[i++] = (v >>> 1) ^ -(v & 1); continue; }
      this.at = at; const k = this.u(); at = this.at;
      if (k === 0xffffffff) { out[i++] = -2147483648; continue; }
      const e = i + k + FOLD;
      if (e > n) throw new Error('fc1: bad run');
      if (!fresh) out.fill(0, i, e);
      i = e;
    }
    if (at > b.length) throw new Error('fc1: short column');
    this.at = at;
    return out;
  }
  /** n exact words. */
  words(n) { const c = this.col(n); let v = 0; for (let i = 0; i < n; i++) c[i] = v = (v + c[i]) | 0; return c; }
}
const unord = (o) => (o < 0 ? o ^ 0x7fffffff : o);

// ---- topology
/**
 * For every vertex: A, a neighbour already known (the vertex before when there is none); B and C such that the
 * vertex is expected at A + B - C, or -1; and its role: 0 opens a loose triangle, 1 and 2 follow in it, 3 other.
 */
// Scratch memory reused between pieces; decoding is synchronous once inflated.
const pool = [];
function scratch(i, n, T = Int32Array) {
  let a = pool[i];
  if (!a || a.length < n) a = pool[i] = new T(Math.max(n, 4096, (a?.length ?? 0) * 1.5 | 0));
  return a;
}
const release = () => { if (pool[0]?.length > 1 << 20) pool.length = 0; };
const TK = new Int32Array(2048), TO = new Int32Array(2048), TG = new Int32Array(2048);
let tgen = 0;

function topology(I, first, count, base, nc, nv) {
  const A = scratch(0, nv), B = scratch(1, nv), C = scratch(2, nv), R = scratch(3, nv, Uint8Array);
  B.fill(-1, 0, nv); C.fill(-1, 0, nv);
  const key = TK, opp = TO, gen = TG;
  let next = 0;
  for (let c = 0; c < nc; c++) {
    const f = first[c], e = f + count[c], o = base[c], g = ++tgen;
    for (let i = f; i < e; i += 3) {
      const x = o + I[i], y = o + I[i + 1], z = o + I[i + 2];
      if (x >= next) {
        // Loose triangle.
        A[next] = next ? next - 1 : -1; R[next++] = 0;
        if (y >= next) { A[next] = x; R[next++] = 1; if (z >= next) { A[next] = y; B[next] = x; R[next++] = 2; } }
        else if (z >= next) { A[next] = x; R[next++] = 3; }
      } else if (y >= next) {
        if (z >= next) { A[next] = x; R[next++] = 1; if (z >= next) { A[next] = y; B[next] = x; R[next++] = 2; } }
        else { A[next] = x; R[next++] = 3; }
      } else if (z >= next) {
        const k = (I[i + 1] << 12) | I[i], s = Math.imul(k, 0x9e3779b1) >>> 21;
        A[next] = x; B[next] = y; R[next] = 3;
        if (gen[s] === g && key[s] === k) C[next] = opp[s];
        next++;
      }
      const i0 = I[i], i1 = I[i + 1], i2 = I[i + 2];
      let k = (i0 << 12) | i1, s = Math.imul(k, 0x9e3779b1) >>> 21; key[s] = k; opp[s] = z; gen[s] = g;
      k = (i1 << 12) | i2; s = Math.imul(k, 0x9e3779b1) >>> 21; key[s] = k; opp[s] = x; gen[s] = g;
      k = (i2 << 12) | i0; s = Math.imul(k, 0x9e3779b1) >>> 21; key[s] = k; opp[s] = y; gen[s] = g;
    }
  }
  return { A, B, C, R };
}

/** Adds residuals in place for one lane under predictor `how`. */
function undo(Q, n, how, t, flow) {
  const { A, B, C, R } = t;
  switch (how) {
    case PREV: { let p = Q[0]; for (let v = 1; v < n; v++) Q[v] = p = (Q[v] + p) | 0; return; }
    case NEAR: for (let v = 1; v < n; v++) Q[v] = (Q[v] + Q[A[v]]) | 0; return;
    case PARA: for (let v = 1; v < n; v++) { const c = C[v]; let a = Q[A[v]]; if (c >= 0) a = (a + Q[B[v]] - Q[c]) | 0; Q[v] = (Q[v] + a) | 0; } return;
    case MID: for (let v = 1; v < n; v++) { const c = C[v], b = B[v], a = Q[A[v]]; Q[v] = (Q[v] + (c >= 0 ? a + Q[b] - Q[c] : b >= 0 ? (a + Q[b]) >> 1 : a)) | 0; } return;
    case ECHO: {
      const echo = new Int32Array(4);
      for (let v = 1; v < n; v++) {
        const c = C[v], a = Q[A[v]];
        if (c >= 0) Q[v] = (Q[v] + a + Q[B[v]] - Q[c]) | 0;
        else { const r = R[v], q = (Q[v] + a + echo[r]) | 0; Q[v] = q; echo[r] = (q - a) | 0; }
      }
      return;
    }
    case FLOW: flowLane(Q, Q, n, t, flow, false); return;
    case AXIS: axisLane(Q, Q, n, t, flow, false); return;
    default: throw new Error('fc1: bad predictor');
  }
}

/** A coordinate that follows position along the gradient last seen for its material and facing. */
function flowLane(Q, D, n, t, flow, enc) {
  const { A, B, C } = t, { X, Y, Z, slot } = flow, G = new Float64Array(flow.slots * 3);
  if (enc && n) D[0] = Q[0];
  for (let v = 1; v < n; v++) {
    const a = A[v], c = C[v], g = slot[v] * 3;
    let p;
    if (c >= 0) p = (Q[a] + Q[B[v]] - Q[c]) | 0;
    else p = (Q[a] + Math.round(G[g] * (X[v] - X[a]) + G[g + 1] * (Y[v] - Y[a]) + G[g + 2] * (Z[v] - Z[a]))) | 0;
    let q;
    if (enc) { q = Q[v]; D[v] = (q - p) | 0; } else q = Q[v] = (p + D[v]) | 0;
    const b = B[v];
    if (b >= 0 && c < 0) {
      const ux = X[a] - X[b], uy = Y[a] - Y[b], uz = Z[a] - Z[b], wx = X[v] - X[b], wy = Y[v] - Y[b], wz = Z[v] - Z[b];
      const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz, det = uu * ww - uw * uw;
      if (det > 1e-6 * uu * ww) {
        const du = Q[a] - Q[b], dw = q - Q[b], s = (du * ww - dw * uw) / det, r = (dw * uu - du * uw) / det;
        G[g] = s * ux + r * wx; G[g + 1] = s * uy + r * wy; G[g + 2] = s * uz + r * wz;
      }
    }
  }
}

/**
 * A coordinate projected from one world axis. Each loose face names its axis, or keeps the last one used for its
 * facing; the offset from the projection is remembered per facing and axis.
 */
function axisLane(Q, D, n, t, flow, enc) {
  const { A, B, C, R } = t, P = [flow.X, flow.Y, flow.Z], { face, scale, dirs } = flow, k = flow.k;
  const last = new Int8Array(6), off = new Int32Array(42), seen = new Uint8Array(42);
  for (let o = 0; o < 6; o++) last[o] = k ? (o === 2 || o === 3 ? 5 : 3) : o < 2 ? (o ? 5 : 6) : o < 4 ? 1 : o === 4 ? 1 : 2;
  let j = 0, d = 0, o = 0, start = 0, ax = P[0], f = 0;
  for (let v = 0; v < n; v++) {
    const a = A[v], c = C[v], r = R[v];
    let p;
    if (r === 0) {
      o = face[v]; start = v;
      if (v + 1 < n && R[v + 1] === 1) {
        if (enc) { d = flow.choose(v, o, last[o]); dirs[j++] = d === last[o] ? 0 : d + 1; }
        else { const e = dirs[j++]; d = e ? e - 1 : last[o]; }
        last[o] = d;
      } else d = last[o];
      ax = P[d ? (d - 1) >> 1 : 0]; f = d ? ((d & 1) ? 1 : -1) * scale[v] : 0;
      const m = o * 7 + d;
      p = d && seen[m] ? (off[m] + Math.round(ax[v] * f)) | 0 : a < 0 ? 0 : Q[a];
    } else if (c >= 0) p = (Q[a] + Q[B[v]] - Q[c]) | 0;
    else if (r === 1 && a !== start) { start = a; p = (Q[a] + Math.round((ax[v] - ax[a]) * f)) | 0; }
    else if (r === 3) p = (Q[a] + Math.round((ax[v] - ax[a]) * f)) | 0;
    else p = (Q[start] + Math.round((ax[v] - ax[start]) * f)) | 0;
    let q;
    if (enc) { q = Q[v]; D[v] = (q - p) | 0; } else q = Q[v] = (p + D[v]) | 0;
    if (r === 0 && d) { const m = o * 7 + d; off[m] = (q - Math.round(ax[v] * f)) | 0; seen[m] = 1; }
  }
}

/** Which way a normal mostly faces, from its octahedral pair. */
function facing(u, v, one) {
  let x = u / one, y = v / one; const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; }
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  return ay > ax && ay > az ? (y > 0 ? 2 : 3) : ax > az ? (x > 0 ? 0 : 1) : z > 0 ? 4 : 5;
}
/** Gradient memory per material and facing. `rank` numbers the piece's materials. */
function slots(rank, nm, nx, ny, one, n) {
  const slot = scratch(22, n);
  let lx = 1e9, ly = 0, f = 0;
  for (let v = 0; v < n; v++) {
    if (nx[v] !== lx || ny[v] !== ly) { lx = nx[v]; ly = ny[v]; f = facing(lx, ly, one); }
    slot[v] = rank[v] * 6 + f;
  }
  return { slot, slots: nm * 6 };
}

function axes(rank, per, nx, ny, one, n) {
  const face = scratch(23, n, Uint8Array), scale = scratch(24, n, Float64Array);
  let lx = 1e9, ly = 0, f = 0;
  for (let v = 0; v < n; v++) {
    if (nx[v] !== lx || ny[v] !== ly) { lx = nx[v]; ly = ny[v]; f = facing(lx, ly, one); }
    face[v] = f; scale[v] = per[rank[v]];
  }
  return { face, scale };
}

const rankOf = new Int32Array(65536);

function indices(I, tc, ic, first, count, per, nc) {
  let j = 0;
  for (let c = 0; c < nc; c++) {
    let next = 0, x = 0, y = 0, z = 0;
    for (let i = first[c], e = i + count[c]; i < e; i += 3) {
      const k = tc[i / 3 | 0];
      let a, b, d;
      if (k === 0) { a = next; b = next + 1; d = next + 2; next += 3; }
      else if (k <= 3) { if (k === 1) { a = z; b = y; } else if (k === 2) { a = x; b = z; } else { a = y; b = x; } d = next++; }
      else {
        let q = ic[j++]; a = q ? next - q : next++;
        q = ic[j++]; b = q ? next - q : next++;
        q = ic[j++]; d = q ? next - q : next++;
        if (!(a >= 0 && b >= 0 && d >= 0)) throw new Error('fc1: bad index');
      }
      if (next > per[c]) throw new Error('fc1: bad index');
      I[i] = x = a; I[i + 1] = y = b; I[i + 2] = z = d;
    }
    if (next !== per[c]) throw new Error('fc1: bad index');
  }
}

/** Corners that sit where an earlier one does: code 0 none, 1 the same distance back as before, else a change of it. */
function weld(code, n) {
  let d = 0;
  for (let v = 0; v < n; v++) {
    const c = code[v];
    if (c === 0) { code[v] = -1; continue; }
    if (c !== 1) d += c > 0 ? c - 1 : c;
    if (d <= 0 || d > v) throw new Error('fc1: bad weld');
    code[v] = v - d;
  }
  return code;
}
function undoWeld(Q, n, how, t, W) {
  const { A, B, C } = t;
  for (let v = 1; v < n; v++) {
    const w = W[v];
    if (w >= 0) { Q[v] = Q[w]; continue; }
    let a = Q[A[v]];
    if (how === PREV) a = Q[v - 1];
    else if (how === PARA) { const c = C[v]; if (c >= 0) a = (a + Q[B[v]] - Q[c]) | 0; }
    Q[v] = (Q[v] + a) | 0;
  }
}

function merge(D, R, S0, S1, n) { let i = 0, j = 0; for (let v = 0; v < n; v++) { const k = R[v] ? 1 : 0; D[v] = k ? S1[j] : S0[i]; j += k; i += 1 - k; } }
function startsOf(R, n) { let s = 0; for (let v = 0; v < n; v++) if (!R[v]) s++; return s; }
class Lanes {
  constructor(r, t, n) { this.r = r; this.t = t; this.n = n; this.how = new Uint8Array(LANES); this.starts = -1; for (let k = 0; k < LANES; k++) this.how[k] = r.u(); }
  kind(k) { return this.how[k] & 15; }
  get(k, flow, W) {
    const r = this.r, n = this.n, h = this.how[k], D = scratch(4 + k, n);
    if (h & 16) {
      // Residuals of the corners that open faces are kept apart from the rest.
      if (this.starts < 0) this.starts = startsOf(this.t.R, n);
      const s = this.starts, S0 = r.col(s, scratch(20, s)), S1 = r.col(n - s, scratch(21, n - s));
      merge(D, this.t.R, S0, S1, n);
    } else {
      if (r.b[r.at] === 0 && h <= PARA) { r.at++; D.fill(0, 0, n); return D; }
      r.col(n, D);
    }
    if (W) undoWeld(D, n, h & 15, this.t, W); else undo(D, n, h & 15, this.t, flow);
    return D;
  }
}

function putIds(vu, M, E, n) { for (let v = 0; v < n; v++) vu[v * 8 + 7] = (M[v] & 0xffff) | (E[v] << 16); }
function putPos(vf, vu, X, Y, Z, s, n) {
  if (s) for (let v = 0, f = 0; v < n; v++, f += 8) { vf[f] = X[v] * s; vf[f + 1] = Y[v] * s; vf[f + 2] = Z[v] * s; }
  else for (let v = 0, f = 0; v < n; v++, f += 8) { vu[f] = unord(X[v]); vu[f + 1] = unord(Y[v]); vu[f + 2] = unord(Z[v]); }
}
function putTable(vu, at, tb, q, n) { for (let v = 0; v < n; v++) vu[v * 8 + at] = tb[q[v]]; }
function putNrm(vu, x, y, sh, n) { for (let v = 0; v < n; v++) vu[v * 8 + 3] = ((x[v] << sh) & 0xffff) | ((y[v] << sh) << 16); }
const moreOf = new Uint8Array(65536);
function putNrmBy(vu, x, y, M, sh, n) { for (let v = 0; v < n; v++) { const m = moreOf[M[v] & 0xffff]; x[v] <<= m; y[v] <<= m; vu[v * 8 + 3] = ((x[v] << sh) & 0xffff) | ((y[v] << sh) << 16); } }
function getNrm(vu, x, y, n) { for (let v = 0; v < n; v++) { const w = vu[v * 8 + 3]; x[v] = (w << 16) >> 16; y[v] = w >> 16; } }
function ranks(rank, M, n) { for (let v = 0; v < n; v++) rank[v] = rankOf[M[v] & 0xffff]; }
function putUv(vf, vu, U, W, steps, rank, n) {
  for (let v = 0; v < n; v++) {
    const s = steps[rank[v]];
    if (s) { vf[v * 8 + 4] = U[v] * s; vf[v * 8 + 5] = W[v] * s; } else { vu[v * 8 + 4] = unord(U[v]); vu[v * 8 + 5] = unord(W[v]); }
  }
}
function ungreen(a, b, c, n) { for (let v = 0; v < n; v++) { a[v] += b[v]; c[v] += b[v]; } }
function putCol(vu, a, b, c, d, cs, n) {
  if (!cs) { for (let v = 0; v < n; v++) vu[v * 8 + 6] = a[v] | (b[v] << 8) | (c[v] << 16) | (d[v] << 24); return; }
  const up = new Uint8Array(256); for (let x = 0; x < 256 >> cs; x++) up[x] = (x << cs) | (x >> (8 - 2 * cs));
  for (let v = 0; v < n; v++) vu[v * 8 + 6] = up[a[v]] | (up[b[v]] << 8) | (up[c[v]] << 16) | (up[d[v]] << 24);
}

function vertices(r, t, nv, flags, vf, vu) {
  const L = new Lanes(r, t, nv), k5 = L.kind(5), k6 = L.kind(6);
  const M = L.get(11, null), E = L.get(12, null);
  putIds(vu, M, E, nv);
  const ps = flags & 2 ? 0 : 2 ** r.s();
  let X, Y, Z;
  if (flags & 64) {
    const W = weld(r.col(nv, scratch(30, nv)), nv);
    X = L.get(0, null, W); Y = L.get(1, null, W); Z = L.get(2, null, W);
  } else { X = L.get(0, null); Y = L.get(1, null); Z = L.get(2, null); }
  putPos(vf, vu, X, Y, Z, ps, nv);
  const flows = k5 === FLOW || k6 === FLOW, axial = k5 === AXIS || k6 === AXIS;
  const sh = r.u();
  let nx = null, ny = null, one = 32767;
  if (sh === 99) {
    // A table of exact normals.
    const tb = r.words(r.u());
    putTable(vu, 3, tb, L.get(3, null), nv);
    if (flows || axial) { nx = scratch(26, nv); ny = scratch(27, nv); getNrm(vu, nx, ny, nv); }
  } else if (sh === 98) {
    // Some materials keep fewer bits.
    const base = r.u(), n = r.u(), ms = r.words(n), ss = r.col(n);
    for (let i = 0; i < n; i++) moreOf[ms[i] & 0xffff] = ss[i];
    nx = L.get(3, null); ny = L.get(4, null); putNrmBy(vu, nx, ny, M, base, nv);
    for (let i = 0; i < n; i++) moreOf[ms[i] & 0xffff] = 0;
    one = 32767 >> base;
  } else { nx = L.get(3, null); ny = L.get(4, null); putNrm(vu, nx, ny, sh, nv); one = 32767 >> sh; }
  // Texture coordinates: a grid per material, 0 exact.
  const nm = r.u(), mm = r.words(nm), me = r.col(nm), steps = new Float64Array(nm), rank = scratch(25, nv);
  for (let i = 0; i < nm; i++) { steps[i] = me[i] === 127 ? 0 : 2 ** me[i]; rankOf[mm[i] & 0xffff] = i; }
  ranks(rank, M, nv);
  let flow = null, ax = null;
  if (flows) { const s = slots(rank, nm, nx, ny, one, nv); flow = { X, Y, Z, slot: s.slot, slots: s.slots }; }
  if (axial) {
    const sc = r.col(nm), per = new Float64Array(nm);
    for (let i = 0; i < nm; i++) per[i] = sc[i] / 4096;
    const s = axes(rank, per, nx, ny, one, nv); ax = { X, Y, Z, face: s.face, scale: s.scale, k: 0, dirs: null };
  }
  let U, W;
  for (let k = 5; k < 7; k++) {
    let q;
    if (L.kind(k) === AXIS) { ax.k = k - 5; ax.dirs = r.col(r.u()); q = L.get(k, ax); } else q = L.get(k, flow);
    if (k === 5) U = q; else W = q;
  }
  putUv(vf, vu, U, W, steps, rank, nv);
  if (flags & 32) { const n = r.u(), at = r.words(n), a = r.words(n), b = r.words(n); for (let i = 0; i < n; i++) { vu[at[i] * 8 + 4] = a[i]; vu[at[i] * 8 + 5] = b[i]; } }
  if (flags & 8) { const tb = r.words(r.u()); putTable(vu, 6, tb, L.get(7, null), nv); }
  else {
    const cs = r.u(), a = L.get(7, null), b = L.get(8, null), c = L.get(9, null), d = L.get(10, null);
    if (cs & 8) ungreen(a, b, c, nv);
    putCol(vu, a, b, c, d, cs & 7, nv);
  }
}

// ---- leaf cards
// Small connected pieces of foliage. Each names a template of uvs and triangles and stores a centre, two axes
// mapping uv to position, and one normal and light sample, with slopes across larger cards.

/** Centred, scaled template coordinates. */
function frame(uv, at, n, A, B) {
  let mu = 0, mv = 0;
  for (let i = 0; i < n; i++) { mu += uv[(at + i) * 2] / n; mv += uv[(at + i) * 2 + 1] / n; }
  let uu = 0, ww = 0;
  for (let i = 0; i < n; i++) { const a = uv[(at + i) * 2] - mu, b = uv[(at + i) * 2 + 1] - mv; uu += a * a; ww += b * b; }
  const su = Math.sqrt(uu / n) || 1, sv = Math.sqrt(ww / n) || 1;
  for (let i = 0; i < n; i++) { A[at + i] = (uv[(at + i) * 2] - mu) / su; B[at + i] = (uv[(at + i) * 2 + 1] - mv) / sv; }
}
function oct(x, y, z) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s, v = y / s;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; }
  return (Math.round(u * 32767) & 0xffff) | ((Math.round(v * 32767) & 0xffff) << 16);
}
const NCH = 10; // normal x y, colour r g b a, four sun nibbles

function cards(r, head, first, count, base, per, nc, vf, vu, I) {
  const { perC, nT, gOf } = head;
  const G = [];
  for (let g = 0, n = r.u(); g < n; g++) {
    const mat = r.u(), kind = r.u(), big = r.u(), size = r.u() / 65536, drop = r.u(), nq = r.u(), fq = r.u(), cardsN = r.u();
    G.push({ mat, kind, big, step: Math.max(0.002, size / 24), fs: size / fq, rs: size / 12, drop, nq, n: cardsN, top: 255 >> drop });
  }
  // Templates.
  const tn = r.col(nT), ti = r.col(nT), tv = new Int32Array(nT + 1), tt = new Int32Array(nT + 1);
  for (let i = 0; i < nT; i++) { tv[i + 1] = tv[i] + tn[i]; tt[i + 1] = tt[i] + ti[i]; }
  const uv = r.words(tv[nT] * 2), tix = r.col(tt[nT]), A = new Float64Array(tv[nT]), B = new Float64Array(tv[nT]);
  for (let i = 0; i < nT; i++) frame(uv, tv[i], tn[i], A, B);
  let total = 0; for (const g of G) total += g.n;
  const which = r.col(total);
  // Per group columns.
  for (const g of G) {
    const n = g.n;
    g.c = [r.words(n), r.words(n), r.words(n)];
    g.ax = [r.col(n), r.col(n), r.col(n), r.col(n), r.col(n), r.col(n)];
    g.res = g.big ? r.col(r.u()) : null;
    g.ch = g.kind === 2 ? [r.words(n)] : Array.from({ length: NCH }, () => r.words(n));
    if (g.kind === 1 && g.big) { g.sn = r.col(n * 6); g.sl = [r.col(n * 8), r.col(n * 8)]; }
    g.at = 0; g.ri = 0;
    g.up = new Uint8Array(256); for (let x = 0; x <= g.top; x++) g.up[x] = Math.round((x * 255) / g.top);
  }
  const F = new Float64Array(9), L = new Float64Array(8);
  let w = 0;
  for (let c = 0; c < nc; c++) {
    if (!perC[c]) continue;
    const g = G[gOf[c]];
    let v = per[c], i = first[c] + count[c];
    const end = v + perC[c];
    while (v < end) {
      const t = which[w++], k = g.at++, t0 = tv[t], n = tn[t];
      if (!(k < g.n) || v + n > end) throw new Error('fc1: bad card');
      for (let a = 0; a < 3; a++) { F[a * 3] = g.c[a][k] * g.step; F[a * 3 + 1] = g.ax[a * 2][k] * g.fs; F[a * 3 + 2] = g.ax[a * 2 + 1][k] * g.fs; }
      let nx = 0, ny = 1, nz = 0, nw = oct(0, 1, 0), col = -1, id = g.mat;
      if (g.kind === 2) id = g.mat | (g.ch[0][k] << 26);
      else {
        nx = g.ch[0][k] / g.nq; ny = g.ch[1][k] / g.nq; nz = 1 - Math.abs(nx) - Math.abs(ny);
        const s = Math.max(-nz, 0); nx += nx >= 0 ? -s : s; ny += ny >= 0 ? -s : s;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
        nw = oct(nx, ny, nz);
        for (let q = 0; q < 8; q++) L[q] = g.ch[q + 2][k];
        col = g.up[L[0]] | (g.up[L[1]] << 8) | (g.up[L[2]] << 16) | (g.up[L[3]] << 24);
        id = g.mat | (L[4] << 16) | (L[5] << 20) | (L[6] << 24) | (L[7] << 28);
      }
      for (let j = 0; j < n; j++) {
        const a = A[t0 + j], b = B[t0 + j], f = (base[c] + v + j) * 8;
        let x = F[0] + F[1] * a + F[2] * b, y = F[3] + F[4] * a + F[5] * b, z = F[6] + F[7] * a + F[8] * b;
        if (g.big) { x += g.res[g.ri++] * g.rs; y += g.res[g.ri++] * g.rs; z += g.res[g.ri++] * g.rs; }
        vf[f] = x; vf[f + 1] = y; vf[f + 2] = z;
        vf[f + 4] = uv[(t0 + j) * 2] / 4096; vf[f + 5] = uv[(t0 + j) * 2 + 1] / 4096;
        if (g.big && g.kind === 1) {
          const s = g.sn, o = k * 6;
          vu[f + 3] = oct(nx + (s[o] * a + s[o + 1] * b) / 8, ny + (s[o + 2] * a + s[o + 3] * b) / 8, nz + (s[o + 4] * a + s[o + 5] * b) / 8);
          let cc = 0, e = g.mat;
          for (let q = 0; q < 8; q++) {
            const S = g.sl[q >> 2], p = k * 8 + (q & 3) * 2, top = q < 4 ? g.top : 15;
            let m = Math.round(L[q] + S[p] * a + S[p + 1] * b); m = m < 0 ? 0 : m > top ? top : m;
            if (q < 4) cc |= g.up[m] << (q * 8); else e |= m << (q * 4);
          }
          vu[f + 6] = cc; vu[f + 7] = e;
        } else { vu[f + 3] = nw; vu[f + 6] = col; vu[f + 7] = id; }
      }
      for (let j = tt[t]; j < tt[t + 1]; j++) I[i++] = v + tix[j];
      v += n;
    }
  }
}

// ---- the piece
function expand(b) {
  const r = new In(b);
  if (r.u() !== 1) throw new Error('fc1: unknown version');
  const nv = r.u(), ni = r.u(), nc = r.u(), nn = r.u(), flags = r.u();
  if (nv * 32 + ni * 4 + nc * 48 + nn * 64 > 2 ** 30) throw new Error('fc1: too large');
  const { out, offs } = layout([nv, ni, nc, nn]);
  const vf = new Float32Array(out, offs[0], nv * 8), vu = new Uint32Array(out, offs[0], nv * 8), I = new Uint32Array(out, offs[1], ni);
  const cf = new Float32Array(out, offs[2], nc * 12), cu = new Uint32Array(out, offs[2], nc * 12);
  const nu = new Int32Array(out, offs[3], nn * 16);

  // Clusters.
  // With leaf cards, `count` and `per` cover the plain part of each cluster and the cards follow it.
  const count = r.col(nc), per = r.col(nc), first = new Int32Array(nc), base = new Int32Array(nc);
  let head = null, gnv = nv, gni = ni;
  if (flags & 16) {
    head = { countC: r.col(nc), perC: r.col(nc), gOf: r.words(nc), nT: r.u(), first: new Int32Array(nc), base: new Int32Array(nc) };
    gnv = gni = 0;
  }
  for (let c = 0, f = 0, o = 0; c < nc; c++) {
    first[c] = f; base[c] = o;
    if (head) { head.first[c] = gni; head.base[c] = gnv; gni += count[c]; gnv += per[c]; f += head.countC[c]; o += head.perC[c]; }
    f += count[c]; o += per[c];
    if (f > ni || o > nv || count[c] % 3) throw new Error('fc1: bad cluster');
  }
  const nt = r.u(), tab = [r.words(nt), r.words(nt), r.words(nt)], ti = r.words(nc);
  const ng = r.u(), gx = r.words(ng), gz = r.words(ng), gi = r.words(nc);
  const bs = flags & 4 ? null : 2 ** r.s(), bnd = [r.col(nc), r.col(nc), r.col(nc), r.col(nc)];
  const acc = [0, 0, 0];
  for (let c = 0; c < nc; c++) {
    const o = c * 12, t = ti[c], g = gi[c];
    for (let k = 0; k < 3; k++) { acc[k] = (acc[k] + bnd[k][c]) | 0; if (bs) cf[o + k] = acc[k] * bs; else cu[o + k] = unord(acc[k]); }
    if (bs) cf[o + 3] = bnd[3][c] * bs; else cu[o + 3] = unord(bnd[3][c]);
    cu[o + 4] = first[c]; cu[o + 5] = count[c] + (head ? head.countC[c] : 0); cu[o + 6] = base[c];
    cu[o + 7] = tab[0][t]; cu[o + 8] = tab[1][t]; cu[o + 9] = tab[2][t];
    cu[o + 10] = gx[g]; cu[o + 11] = gz[g];
  }

  // Indices, one code per triangle: 0 three new corners; 1-3 across an edge of the triangle before with one new
  // corner; else each corner follows, 0 for a new one or how far back.
  const tc = r.col(gni / 3, scratch(28, gni / 3)), nic = r.u(), ic = r.col(nic, scratch(29, nic));
  if (nic > gni) throw new Error('fc1: bad index');
  const gf = head ? head.first : first, gb = head ? head.base : base;
  indices(I, tc, ic, gf, count, per, nc);
  if (gnv) vertices(r, topology(I, gf, count, gb, nc, gnv), gnv, flags, vf, vu);
  if (head) {
    for (let c = nc - 1; c >= 0; c--) {
      if (count[c]) I.copyWithin(first[c], gf[c], gf[c] + count[c]);
      if (per[c]) vu.copyWithin(base[c] * 8, gb[c] * 8, (gb[c] + per[c]) * 8);
    }
    cards(r, head, first, count, base, per, nc, vf, vu, I);
  }

  // Instances.
  if (nn) {
    const ex = r.u(), ts = ex ? 0 : 2 ** r.s(), rs = ex ? 0 : 2 ** r.s(), nf = new Float32Array(out, offs[3], nn * 16);
    for (let k = 0; k < 16; k++) {
      const c = r.words(nn);
      if (!ex && k < 12) { const s = (k & 3) === 3 ? ts : rs; for (let i = 0; i < nn; i++) nf[i * 16 + k] = c[i] * s; }
      else for (let i = 0; i < nn; i++) nu[i * 16 + k] = ex && k < 12 ? unord(c[i]) : c[i];
    }
  }
  release();
  return out;
}

/** Shared with the encoder. */
export const internals = { FC1, LANES, PREV, NEAR, PARA, ECHO, FLOW, MID, AXIS, FOLD, topology, flowLane, axisLane, axes, slots, frame, oct, expand, read };
