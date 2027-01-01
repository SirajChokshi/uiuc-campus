// Lets fuel aprons down onto the paving beneath them as their geometry arrives.
// The game pours each apron (family 17, param 2) 1-2 cm over the drives and slabs under it. That step drew a dark
// line of screen occlusion along the apron's edge. Each apron vertex over other paving of the same piece is lowered
// to a few millimetres above it; the rest of the apron follows its lowered neighbours, so the sheet stays smooth.

import { readPiece } from '../format.js';
import { repackMoved } from '../big-cells-moved.js';
import { dropAhead } from '../big-cells-records.js';

export const APRON = {
  keep: 0.005,   // metres left between apron and paving
  most: 0.03,    // larger gaps are real steps
  far: 160,      // metres from which a level of detail is left alone
  cell: 1,       // metres per bucket of the search
};

const INSIDE = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
const NONE = 0, UNDER = 1, OVER = 2;
/** What a material is to the settling. */
export const roleOf = (fam, param) => (fam === 17 && param === 2 ? OVER : fam === 16 || fam === 17 ? UNDER : NONE);

/** Lowers apron vertices of piece `p` in place. `role(material)` gives roleOf. Returns how many moved. `mark` gets 1 at each. */
export function settle(p, role, mark = null, roles = null) {
  const nv = p.vert?.count ?? 0, nc = p.cluster?.count ?? 0;
  if (!nv || !nc) return 0;
  const f = new Float32Array(p.buf, p.vert.off, nv * 8), u = new Uint32Array(p.buf, p.vert.off, nv * 8);
  const C = new Uint32Array(p.buf, p.cluster.off, nc * 12), I = new Uint32Array(p.buf, p.index.off, p.index.count);
  const roleAt = (v) => role(u[v * 8 + 7] & 0xffff);
  let any = false;
  if (roles) { for (let v = 0; v < nv && !any; v++) any = roles[u[v * 8 + 7] & 0xffff] === OVER; }
  else for (let v = 0; v < nv && !any; v++) any = roleAt(v) === OVER;
  if (!any) return 0;
  const R = new Uint8Array(nv), F = new Float32Array(p.buf, p.cluster.off, nc * 12);
  for (let v = 0; v < nv; v++) R[v] = roleAt(v);
  const over = [], later = [];
  for (let c = 0; c < nc * 12; c += 12) {
    // Beyond the reach of screen occlusion the step does not show.
    if ((C[c + 7] & 3) !== 0 || F[c + 8] > APRON.far) continue;
    const b = C[c + 6];
    for (let i = C[c + 4], e = i + C[c + 5] - 2; i < e; i += 3) {
      const r = R[b + I[i]];
      if (r === OVER) over.push(b + I[i], b + I[i + 1], b + I[i + 2]); else if (r === UNDER) later.push(b, i);
    }
  }
  if (!over.length || !later.length) return 0;

  // Apron vertices, welded by place so that split copies move together.
  const weld = new Map(), node = new Int32Array(nv).fill(-1), X = [], Y = [], Z = [], edges = [], tris = [];
  const S = APRON.cell;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const id = (v) => {
    let k = node[v];
    if (k >= 0) return k;
    const x = f[v * 8], y = f[v * 8 + 1], z = f[v * 8 + 2], key = `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}`;
    k = weld.get(key);
    if (k === undefined) { k = X.length; weld.set(key, k); X.push(x); Y.push(y); Z.push(z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    node[v] = k;
    return k;
  };
  for (let i = 0; i < over.length; i += 3) { const a = id(over[i]), d = id(over[i + 1]), g = id(over[i + 2]); edges.push(a, d, d, g, g, a); tris.push(a, d, g); }

  const gw = Math.floor((x1 - x0) / S) + 1, gh = Math.floor((z1 - z0) / S) + 1;
  if (gw * gh > 1 << 18) return 0;
  const bins = new Array(gw * gh);
  for (let i = 0; i < later.length; i += 2) {
    const b = later[i], j = later[i + 1], a = (b + I[j]) * 8, d = (b + I[j + 1]) * 8, g = (b + I[j + 2]) * 8;
    const lo = Math.min(f[a], f[d], f[g]), hi = Math.max(f[a], f[d], f[g]), lz = Math.min(f[a + 2], f[d + 2], f[g + 2]), hz = Math.max(f[a + 2], f[d + 2], f[g + 2]);
    if (hi < x0 || lo > x1 || hz < z0 || lz > z1) continue;
    const i0 = Math.max(0, Math.floor((lo - x0) / S)), i1 = Math.min(gw - 1, Math.floor((hi - x0) / S)), j0 = Math.max(0, Math.floor((lz - z0) / S)), j1 = Math.min(gh - 1, Math.floor((hz - z0) / S));
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) (bins[j * gw + q] ??= []).push(a, d, g);
  }

  /** Height of (x, y, z) over the nearest paving beneath, or Infinity. */
  const gapAt = (x, y, z) => {
    const T = bins[Math.min(gh - 1, Math.max(0, Math.floor((z - z0) / S))) * gw + Math.min(gw - 1, Math.max(0, Math.floor((x - x0) / S)))];
    let gap = Infinity;
    if (T) for (let t = 0; t < T.length; t += 3) {
      const a = T[t], d = T[t + 1], g = T[t + 2];
      const ux = f[d] - f[a], uz = f[d + 2] - f[a + 2], vx = f[g] - f[a], vz = f[g + 2] - f[a + 2], det = ux * vz - vx * uz;
      if (Math.abs(det) < 1e-8) continue;
      const px = x - f[a], pz = z - f[a + 2], s = (px * vz - vx * pz) / det, r = (ux * pz - px * uz) / det;
      if (s < -1e-3 || r < -1e-3 || s + r > 1.001) continue;
      const h = y - (f[a + 1] + s * (f[d + 1] - f[a + 1]) + r * (f[g + 1] - f[a + 1]));
      if (h > -0.005 && h < gap) gap = h;
    }
    return gap;
  };
  const n = X.length, drop = new Float32Array(n).fill(-1);
  let found = 0;
  const limit = (k, gap) => { if (gap > APRON.most) return; const v = Math.max(0, gap - APRON.keep); if (drop[k] < 0) { drop[k] = v; found++; } else if (v < drop[k]) drop[k] = v; };
  for (let k = 0; k < n; k++) limit(k, gapAt(X[k], Y[k], Z[k]));
  // Paving may rise inside a triangle of the apron.
  for (let t = 0; t < tris.length; t += 3) for (const w of INSIDE) {
    const a = tris[t], d = tris[t + 1], g = tris[t + 2], at = (A) => A[a] * w[0] + A[d] * w[1] + A[g] * w[2];
    const gap = gapAt(at(X), at(Y), at(Z));
    limit(a, gap); limit(d, gap); limit(g, gap);
  }
  if (!found) return 0;

  // Spread outward over the apron from the vertices that found paving.
  const deg = new Int32Array(n + 1);
  for (let e = 0; e < edges.length; e++) deg[edges[e] + 1]++;
  for (let k = 0; k < n; k++) deg[k + 1] += deg[k];
  const adj = new Int32Array(edges.length), fill = deg.slice(0, n);
  for (let e = 0; e < edges.length; e += 2) { adj[fill[edges[e]]++] = edges[e + 1]; adj[fill[edges[e + 1]]++] = edges[e]; }
  let front = [];
  for (let k = 0; k < n; k++) if (drop[k] >= 0) front.push(k);
  const sum = new Float32Array(n), cnt = new Uint16Array(n);
  while (front.length) {
    const next = [];
    for (const k of front) for (let e = deg[k]; e < deg[k + 1]; e++) { const m = adj[e]; if (drop[m] >= 0) continue; if (!cnt[m]++) next.push(m); sum[m] += drop[k]; }
    for (const m of next) drop[m] = sum[m] / cnt[m];
    front = next;
  }

  let moved = 0;
  for (let v = 0; v < nv; v++) { const k = node[v]; if (k >= 0 && drop[k] > 0) { f[v * 8 + 1] -= drop[k]; moved++; if (mark) mark[v] = 1; } }
  return moved;
}

const done = new WeakSet();

/** Settles aprons in the pieces the renderer takes from now on (`app.xgasPiece`). Returns counters, or null without aprons. */
export function settleAprons(app) {
  const has = (l) => (l.materials ?? []).some((m) => roleOf(m?.family, m?.param) === OVER);
  if (!(app?.layers ?? []).some(has)) return null;
  const stats = { pieces: 0, moved: 0, ms: 0 };
  let layers = null;
  // The loader lays the materials of the layers end to end. Other plugins may add some while loading, so count late.
  const index = () => {
    layers = new Map();
    let row = 0;
    for (const l of app.layers) { const M = l.materials ?? []; if (has(l)) layers.set(row, Uint8Array.from(M, (m) => roleOf(m?.family, m?.param))); row += M.length; }
  };
  app.xgasPiece = (piece, base) => {
    if (!layers) index();
    const roles = layers.get(base);
    if (!roles) return piece;
    if (piece instanceof ArrayBuffer) piece = readPiece(piece);
    if (done.has(piece.buf)) return piece;
    done.add(piece.buf);
    const t = performance.now();
    try {
      const pre = piece.geopack ?? piece.repack, mark = pre?.ahead ? new Uint8Array(piece.vert.count) : null;
      const m = settle(piece, (i) => roles[i] ?? NONE, mark, roles);
      // A layout packed ahead holds the old heights.
      if (m) {
        const whole = !!piece.geopack;
        piece.geopack = piece.repack = undefined;
        dropAhead(piece);
        stats.pieces++; stats.moved += m;
        const g = mark ? repackMoved(piece, pre, mark) : null;
        if (g) piece[whole ? 'geopack' : 'repack'] = g;
      }
    } catch (e) { console.warn('xgas: apron left as baked', e); }
    stats.ms += performance.now() - t;
    return piece;
  };
  return stats;
}
