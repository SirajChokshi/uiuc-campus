// The decode worker measures the clusters of a piece ahead, so the main thread reads no triangle of a cluster that
// stayed whole and only the material runs of one that was split. The bounds are those bounds() of render-alloc.js gives.

import { bounds } from './render-alloc.js';
import { keptCount, sameIndices } from './big-cells-kept.js';

/** first, count, base, top, cx, cy, cz, r, packed extents, 1 when one material. */
const W = 10, E = 7;

/** Extents of each material run, in the order of `runs`. */
function runExtents(p, R) {
  const nc = p.cluster.count, out = new Float32Array(((R.length - nc - 2) >> 1) * (E + 1)), u = new Uint32Array(out.buffer);
  const si = new Uint32Array(p.buf, p.index.off, p.index.count), su = new Uint32Array(p.buf, p.cluster.off, nc * 12), vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8);
  let k = 0;
  for (let c = 0; c < nc; c++) {
    const a = R[c + 1], z = R[c + 2], o = c * 12, stop = su[o + 4] + su[o + 5] - (su[o + 5] % 3), base = su[o + 6];
    for (let r = a; r < z; r += 2) {
      const e = r + 2 < z ? R[r + 3] : stop;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, top = 0;
      for (let i = R[r + 1]; i < e; i++) {
        if (si[i] > top) top = si[i];
        const v = (base + si[i]) * 8, x = vf[v], y = vf[v + 1], w = vf[v + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (w < z0) z0 = w; if (w > z1) z1 = w;
      }
      out[k++] = x0; out[k++] = y0; out[k++] = z0; out[k++] = x1; out[k++] = y1; out[k++] = z1; u[k++] = top;
    }
  }
  return out;
}

/** For the decode worker: gives each decoded piece its cluster measures and adds them to the transfer list. */
export function measureAhead(parts, move) {
  for (const p of parts) {
    const nc = p.cluster.count, nv = p.vert.count;
    if (!nc || !p.index.count) continue;
    try {
      const si = new Uint32Array(p.buf, p.index.off, p.index.count), su = new Uint32Array(p.buf, p.cluster.off, nc * 12);
      const sv = new Uint32Array(p.buf, p.vert.off, nv * 8), vf = new Float32Array(p.buf, p.vert.off, nv * 8);
      const u = new Uint32Array(nc * W), f = new Float32Array(u.buffer), bb = new Float64Array(6);
      let ok = true;
      for (let c = 0; c < nc && ok; c++) {
        const o = c * 12, t = c * W, a = su[o + 4], n = su[o + 5] - (su[o + 5] % 3), b = su[o + 6];
        u[t] = a; u[t + 1] = n; u[t + 2] = b;
        if (!n) continue;
        let top = 0;
        for (let i = a; i < a + n; i++) if (si[i] > top) top = si[i];
        if (a + n > si.length || b + top >= nv) { ok = false; break; }
        const m = sv[(b + si[a]) * 8 + 7] & 0xffff;
        let one = 1;
        for (let i = a + 3; i < a + n; i += 3) if ((sv[(b + si[i]) * 8 + 7] & 0xffff) !== m) { one = 0; break; }
        bounds(vf, si, a, n, b, bb);
        u[t + 3] = top;
        f[t + 4] = bb[0]; f[t + 5] = bb[1]; f[t + 6] = bb[2]; f[t + 7] = bb[3];
        u[t + 8] = bb[4]; u[t + 9] = one;
      }
      if (!ok) continue;
      p.ahead = u; p.aheadPacked = !!p.geopack;
      move.push(u.buffer);
      if (p.runs) { p.aheadRuns = runExtents(p, p.runs); move.push(p.aheadRuns.buffer); }
    } catch { /* left to the main thread */ }
  }
}

/** Adds the measures of the pieces in `cmds` to their transfer list. */
export function moveAhead(cmds, move, packed) {
  let seen = null;
  const add = (a) => {
    if (!a?.buffer.byteLength) return;
    seen ??= new Set(move);
    if (!seen.has(a.buffer)) { seen.add(a.buffer); move.push(a.buffer); }
  };
  const one = (p) => {
    if (!p || p instanceof ArrayBuffer) return;
    add(p.ahead); add(p.aheadRuns);
    if (packed) add(p.geopack?.ahead);
  };
  for (const c of cmds) { if (c.levels) for (const l of c.levels) one(l.piece); else one(c.piece); }
}

/** Drops the measures of `p` after its vertices moved. */
export function dropAhead(p) { p.ahead = undefined; p.aheadRuns = undefined; }

/** The bounds() of extents x0..z1. */
export function boundsOf(x0, y0, z0, x1, y1, z1, out) {
  const cx = Math.fround((x0 + x1) / 2), cy = Math.fround((y0 + y1) / 2), cz = Math.fround((z0 + z1) / 2);
  const eps = 0.005 + Math.max(Math.abs(cx), Math.abs(cy), Math.abs(cz)) * 2e-6;
  const ex = Math.max(x1 - cx, cx - x0) + eps, ey = Math.max(y1 - cy, cy - y0) + eps, ez = Math.max(z1 - cz, cz - z0) + eps;
  const r = Math.fround(Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.0001), k = 255 / r;
  out[0] = cx; out[1] = cy; out[2] = cz; out[3] = r;
  out[4] = Math.min(255, Math.ceil(ex * k)) | (Math.min(255, Math.ceil(ey * k)) << 8) | (Math.min(255, Math.ceil(ez * k)) << 16);
  return out;
}

/** Where the extents of the runs of a split piece are kept until the next piece is split. */
let now = new Float32Array(1 << 12), next = new Float32Array(1 << 12), nowU = new Uint32Array(now.buffer), nextU = new Uint32Array(next.buffer), split = null, splitR = null, splitOf = null, fromU = null;
const grow = (a, n) => { const x = new Float32Array(Math.max(n, a.length * 2)); x.set(a); return x; };
const runAt = (nc, r) => ((r - nc - 2) >> 1) * E;

export const EXTENT = E;

/** Extents of the runs of `p`, or null. */
export function extentsOf(p) {
  if (p === split) return splitOf?.aheadRuns ? now : null;
  return p.aheadPacked && !p.geopack ? null : p.aheadRuns ?? null;
}

/** Starts the extents of the piece that is being split from `p`. False when `p` has none. */
export function splitExtents(p, len) {
  const s = extentsOf(p);
  if (!s) return false;
  fromU = p === split ? nowU : new Uint32Array(s.buffer, s.byteOffset, s.length);
  if (next.length < len) { next = grow(next, len); nextU = new Uint32Array(next.buffer); }
  return true;
}

/** Copies the extents of `count` runs from run `a` of `p` to run `b` of the split piece. */
export function copyExtents(p, a, b, count) {
  if (count > 0) next.set(extentsOf(p).subarray(a * E, (a + count) * E), b * E);
}

/** Joins run `a` of `p` to run `b` of the split piece. `first` starts that run. */
export function joinExtent(p, a, b, first) {
  const s = extentsOf(p), su = fromU, i = a * E, o = b * E;
  if (first) { for (let k = 0; k < E; k++) nextU[o + k] = su[i + k]; return; }
  if (s[i] < next[o]) next[o] = s[i]; if (s[i + 1] < next[o + 1]) next[o + 1] = s[i + 1]; if (s[i + 2] < next[o + 2]) next[o + 2] = s[i + 2];
  if (s[i + 3] > next[o + 3]) next[o + 3] = s[i + 3]; if (s[i + 4] > next[o + 4]) next[o + 4] = s[i + 4]; if (s[i + 5] > next[o + 5]) next[o + 5] = s[i + 5];
  if (su[i + 6] > nextU[o + 6]) nextU[o + 6] = su[i + 6];
}

/** `out` is the split piece with runs `R`, or null when its extents were not kept. */
export function splitDone(p, out, R) {
  splitOf = out ? (p === split ? splitOf : p) : null;
  split = out; splitR = R;
  if (!out) return;
  const f = now, u = nowU;
  now = next; nowU = nextU; next = f; nextU = u;
}

let map = new Int32Array(1 << 12);
const reader = {
  u: null, f: null, k: 0, n: 0, R: null, X: null, Xu: null, nc: 0, kept: 0, old: null, I: null,
  /** The measure of cluster c of the piece, or -1. */
  find(c, a, n, b) {
    const u = this.u;
    for (let j = this.k, e = Math.min(this.n, j + 8); j < e; j++) {
      const t = j * W;
      if (u[t] === a && u[t + 1] === n && u[t + 2] === b && (a + n <= this.kept || sameIndices(this.old, this.I, a, n))) { map[c] = t; this.k = j + 1; return t; }
    }
    map[c] = this.R && this.R[c + 2] > this.R[c + 1] ? -2 : -1;
    return map[c];
  },
  top(t, c) {
    if (t >= 0) return this.u[t + 3];
    let m = 0;
    for (let i = runAt(this.nc, this.R[c + 1]), e = runAt(this.nc, this.R[c + 2]); i < e; i += E) if (this.Xu[i + 6] > m) m = this.Xu[i + 6];
    return m;
  },
  of(c) { return map[c]; },
  bounds(t, c, out) {
    if (t >= 0) { const f = this.f; out[0] = f[t + 4]; out[1] = f[t + 5]; out[2] = f[t + 6]; out[3] = f[t + 7]; out[4] = this.u[t + 8]; return; }
    const X = this.X;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = runAt(this.nc, this.R[c + 1]), e = runAt(this.nc, this.R[c + 2]); i < e; i += E) {
      if (X[i] < x0) x0 = X[i]; if (X[i + 1] < y0) y0 = X[i + 1]; if (X[i + 2] < z0) z0 = X[i + 2];
      if (X[i + 3] > x1) x1 = X[i + 3]; if (X[i + 4] > y1) y1 = X[i + 4]; if (X[i + 5] > z1) z1 = X[i + 5];
    }
    boundsOf(x0, y0, z0, x1, y1, z1, out);
  },
  one(t, c) { return t >= 0 ? this.u[t + 9] === 1 : this.R[c + 2] - this.R[c + 1] === 2; },
};

/** Reads the measures of `src` for `piece`, which is `src` or a split of it. Null without them. */
export function aheadReader(src, piece) {
  const u = src.ahead;
  // Whoever drops the layout packed ahead has moved vertices.
  if (src.aheadPacked && !src.geopack) return null;
  if (!u?.length || u.length !== src.cluster.count * W || piece.vert.count !== src.vert.count) return null;
  const nc = piece.cluster.count;
  if (map.length < nc) map = new Int32Array(nc * 2);
  reader.u = u; reader.f = new Float32Array(u.buffer, u.byteOffset, u.length);
  reader.k = 0; reader.n = src.cluster.count; reader.nc = nc;
  reader.kept = keptCount(src, piece);
  reader.old = new Uint32Array(src.buf, src.index.off, src.index.count);
  reader.I = new Uint32Array(piece.buf, piece.index.off, piece.index.count);
  const ok = piece === split && splitOf === src && !!src.aheadRuns && splitR[0] === nc;
  reader.R = ok ? splitR : null; reader.X = ok ? now : null; reader.Xu = ok ? nowU : null;
  return reader;
}
