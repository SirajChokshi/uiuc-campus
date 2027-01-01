// Cuts a decoded coarse cell along the footprints of the finer cells inside it, once, so that each footprint can be
// shown or hidden by rewriting the bands of its clusters.
//
//   splitPiece(piece, rects, opts?) -> { piece, of, ofI, from, tagged, groups }
//     piece   ArrayBuffer or readPiece() result; the result comes back in the same form
//     rects   [[x0, z0, x1, z1], ...]. Where rects overlap, the earlier one wins.
//     of      Int32Array, rect of each cluster, -1 outside every rect
//     ofI     Int32Array, rect of each instance, by its position
//     from    Int32Array, cluster of the input each cluster came from. Ascending, so a range stays a range.
//     tagged  opts.tagged (or piece.tagged) with its cluster ranges moved. Instance ranges stay as they were.
//     groups  { at, list }: list[at[r] .. at[r + 1]) are the clusters of rect r
//   opts
//     tagged  { objects, iobjects } of the input
//     whole   true: clusters are not cut and go to the rect that holds their anchor. For finer cells that own
//             whole buildings by anchor.
//     owners  { key: rect }: tagged objects and instances with that key go whole to that rect
//     spill   metres outside every rect that go to the nearest rect
//     minNear clusters whose near edge is nearer than this are left whole, with rect -1
//     geopack true: lay out geopack for the result
import { octEncode, readPiece, writePiece } from './format.js';
import { cutAhead } from './big-cells-cut.js';
import { prepack } from './geopack-codec.js';
import { prepare } from './ultra/ufast-split.js';

/** Metres a triangle may reach over a border without being cut. */
export const SNAP = 0.01;
const MOST = 384;
let map = new Int32Array(4096), seen = new Int32Array(4096), gen = 0;

const grow = (a, n) => {
  if (n <= a.length) return a;
  const b = new a.constructor(Math.max(n, a.length * 2));
  b.set(a);
  return b;
};

function unOct(w, out) {
  let u = ((w << 16) >> 16) / 32767, v = (w >> 16) / 32767;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; }
  const l = Math.hypot(u, v, z) || 1;
  out[0] = u / l; out[1] = v / l; out[2] = z / l;
}

/** Rects in a grid, each list ascending. */
function index(rects, spill = 0) {
  const n = rects.length, R = new Float64Array(n * 4);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, live = 0;
  for (let i = 0; i < n; i++) {
    const r = rects[i] ?? [], a = Math.fround(+r[0]), b = Math.fround(+r[1]), c = Math.fround(+r[2]), d = Math.fround(+r[3]);
    if (!(c > a && d > b) || !Number.isFinite(a + b + c + d)) { R.set([Infinity, Infinity, -Infinity, -Infinity], i * 4); continue; }
    R.set([a, b, c, d], i * 4);
    x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d);
    live++;
  }
  const side = live > 8 ? Math.min(64, Math.ceil(Math.sqrt(live))) : 1;
  const sx = live ? (x1 - x0) / side : 1, sz = live ? (z1 - z0) / side : 1;
  const ix = (x) => Math.max(0, Math.min(side - 1, Math.floor((x - x0) / sx))), iz = (z) => Math.max(0, Math.min(side - 1, Math.floor((z - z0) / sz)));
  const cells = Array.from({ length: side * side }, () => []);
  for (let i = 0; i < n; i++) {
    if (!(R[i * 4 + 2] > R[i * 4])) continue;
    for (let j = iz(R[i * 4 + 1] - SNAP); j <= iz(R[i * 4 + 3] + SNAP); j++) for (let k = ix(R[i * 4] - SNAP); k <= ix(R[i * 4 + 2] + SNAP); k++) cells[j * side + k].push(i);
  }
  const stamp = new Int32Array(n);
  let gen = 0;
  const inside = (x, z) => {
    if (!live || x < x0 || x > x1 || z < z0 || z > z1) return -1;
    const l = cells[iz(z) * side + ix(x)];
    let edge = -1;
    for (let k = 0; k < l.length; k++) {
      const i = l[k], o = i * 4;
      if (x < R[o] || x > R[o + 2] || z < R[o + 1] || z > R[o + 3]) continue;
      if (x < R[o + 2] && z < R[o + 3]) return i;
      if (edge < 0) edge = i;
    }
    return edge;
  };
  return {
    R,
    /** Rect of a point. The far border belongs to it where no other rect begins there. */
    at(x, z) {
      const i = inside(x, z);
      if (i >= 0 || !spill || !live) return i;
      let best = -1, bd = spill;
      for (let k = 0; k < n; k++) {
        const o = k * 4, d = Math.hypot(Math.max(R[o] - x, 0, x - R[o + 2]), Math.max(R[o + 1] - z, 0, z - R[o + 3]));
        if (d <= bd && (best < 0 || d < bd)) { best = k; bd = d; }
      }
      return best;
    },
    near(a, b, c, d, out) {
      out.length = 0;
      if (!live || c < x0 || a > x1 || d < z0 || b > z1) return out;
      const i0 = ix(a), i1 = ix(c), j0 = iz(b), j1 = iz(d);
      gen++;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const l = cells[j * side + i];
        for (let k = 0; k < l.length; k++) {
          const r = l[k], o = r * 4;
          if (stamp[r] === gen) continue;
          stamp[r] = gen;
          if (c >= R[o] - SNAP && a <= R[o + 2] + SNAP && d >= R[o + 1] - SNAP && b <= R[o + 3] + SNAP) out.push(r);
        }
      }
      if (i0 !== i1 || j0 !== j1) out.sort((p, q) => p - q);
      return out;
    },
  };
}

/** Rect of the point (x, z), as splitPiece assigns it. */
export const rectAt = (rects) => index(rects).at;

// ---- clipping. A polygon is a flat list of [x, z, b1, b2, corner]; corner is 0..2 or -1 on a cut.
const W = 5;

/** Cuts `poly` at axis = at. Both halves share the cut points, computed the same way from either side. */
function halve(poly, axis, at, lo, hi) {
  const n = poly.length / W;
  for (let k = 0; k < n; k++) {
    const a = k * W, b = ((k + 1) % n) * W, da = poly[a + axis] - at, db = poly[b + axis] - at;
    if (da <= 0) for (let j = 0; j < W; j++) lo.push(poly[a + j]);
    if (da >= 0) for (let j = 0; j < W; j++) hi.push(poly[a + j]);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const flip = da > db, p = flip ? b : a, q = flip ? a : b;
      const t = (at - poly[p + axis]) / (poly[q + axis] - poly[p + axis]);
      for (let j = 0; j < 4; j++) {
        const v = j === axis ? at : poly[p + j] + (poly[q + j] - poly[p + j]) * t;
        lo.push(v); hi.push(v);
      }
      lo.push(-1); hi.push(-1);
    }
  }
}

/** Area of a polygon in the barycentric plane, so that upright triangles count. */
function area(poly) {
  let s = 0;
  const n = poly.length / W;
  for (let k = 1; k + 1 < n; k++) s += (poly[k * W + 2] - poly[2]) * (poly[(k + 1) * W + 3] - poly[3]) - (poly[(k + 1) * W + 2] - poly[2]) * (poly[k * W + 3] - poly[3]);
  return Math.abs(s);
}

/** Whether the box of a triangle or cluster reaches into rect o. One lying along a border counts. */
function reaches(R, o, x0, z0, x1, z1) {
  const x = x1 - x0 <= 2 * SNAP ? x1 >= R[o] - SNAP && x0 <= R[o + 2] + SNAP : x1 > R[o] + SNAP && x0 < R[o + 2] - SNAP;
  const z = z1 - z0 <= 2 * SNAP ? z1 >= R[o + 1] - SNAP && z0 <= R[o + 3] + SNAP : z1 > R[o + 1] + SNAP && z0 < R[o + 3] - SNAP;
  return x && z;
}

/** Splits `poly` into the part inside rect o and the parts outside it. */
function cutOut(poly, R, o, out) {
  let rest = poly;
  for (let k = 0; k < 4; k++) {
    const axis = k & 1, at = R[o + k], lo = [], hi = [];
    let min = Infinity, max = -Infinity;
    for (let j = axis; j < rest.length; j += W) { min = Math.min(min, rest[j]); max = Math.max(max, rest[j]); }
    if (k < 2 ? min >= at - SNAP : max <= at + SNAP) continue;
    if (k < 2 ? max <= at + SNAP : min >= at - SNAP) { out.push(rest); return null; }
    halve(rest, axis, at, lo, hi);
    const outside = k < 2 ? lo : hi;
    rest = k < 2 ? hi : lo;
    if (outside.length >= 3 * W && area(outside) > 1e-7) out.push(outside);
    if (rest.length < 3 * W || area(rest) <= 1e-7) return null;
  }
  return rest;
}

function groupsOf(of, n) {
  const at = new Int32Array(n + 1);
  for (let i = 0; i < of.length; i++) if (of[i] >= 0) at[of[i] + 1]++;
  for (let i = 0; i < n; i++) at[i + 1] += at[i];
  const list = new Int32Array(at[n]), fill = at.slice(0, n);
  for (let i = 0; i < of.length; i++) if (of[i] >= 0) list[fill[of[i]]++] = i;
  return { at, list };
}

/** `tagged` of a piece whose cluster c became the clusters start[c] .. start[c + 1]. */
export function retag(tagged, start, first = 0) {
  if (!tagged) return tagged ?? null;
  const n = start.length - 1, end = (c) => start[Math.max(0, Math.min(n, c - first))];
  const objects = (tagged.objects ?? []).map((r) => {
    if (!Array.isArray(r) || !Number.isInteger(r[1]) || !Number.isInteger(r[2])) return r;
    const a = end(r[1]), b = end(r[1] + r[2]), q = r.slice();
    q[1] = a; q[2] = b - a;
    return q;
  }).filter((r) => !Array.isArray(r) || r[2] > 0);
  return { ...tagged, objects };
}

function owned(rows, owners, n, first) {
  if (!owners || !Array.isArray(rows)) return null;
  const get = owners instanceof Map ? (k) => owners.get(k) : (k) => (Object.hasOwn(owners, k) ? owners[k] : undefined);
  let out = null;
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const o = get(r[0]);
    if (!Number.isInteger(o)) continue;
    out ??= new Int32Array(n).fill(-2);
    for (let k = Math.max(0, r[1] - first), e = Math.min(n, r[1] + r[2] - first); k < e; k++) out[k] = o;
  }
  return out;
}

export function splitPiece(piece, rects, opts = {}) {
  const raw = piece instanceof ArrayBuffer, p = raw ? readPiece(piece) : piece;
  const list = rects ?? [], spill = opts.spill ?? 0, X = index(list, spill), R = X.R;
  const nc = p.cluster.count, ni = p.inst.count;
  const tagged = opts.tagged ?? p.tagged ?? null, first = opts.first ?? 0;
  const ownC = owned(tagged?.objects, opts.owners, nc, first), ownI = owned(tagged?.iobjects, opts.owners, ni, 0);
  const minNear = opts.minNear ?? -Infinity;
  let nGroups = list.length;
  if (ownC) for (let i = 0; i < nc; i++) if (ownC[i] >= nGroups) nGroups = ownC[i] + 1;

  const ofI = new Int32Array(ni);
  if (ni) {
    const f = new Float32Array(p.buf, p.inst.off, ni * 16);
    for (let i = 0; i < ni; i++) ofI[i] = ownI && ownI[i] !== -2 ? ownI[i] : X.at(f[i * 16 + 3], f[i * 16 + 11]);
  }

  const cu = new Uint32Array(p.buf, p.cluster.off, nc * 12), cf = new Float32Array(p.buf, p.cluster.off, nc * 12);
  const si = new Uint32Array(p.buf, p.index.off, p.index.count);
  const vu = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8), vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8);
  const whole = new Int32Array(nc), start = new Int32Array(nc + 1);
  const cand = [], tc = [], near = new Map();
  let cut = false;

  const triOwner = (a, b, c) => {
    const ax = vf[a * 8], az = vf[a * 8 + 2], bx = vf[b * 8], bz = vf[b * 8 + 2], cx = vf[c * 8], cz = vf[c * 8 + 2];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    let other = false, hit = -1;
    for (let k = 0; k < cand.length; k++) {
      const r = cand[k], o = r * 4;
      if (x0 >= R[o] - SNAP && z0 >= R[o + 1] - SNAP && x1 <= R[o + 2] + SNAP && z1 <= R[o + 3] + SNAP) return r;
      if (reaches(R, o, x0, z0, x1, z1)) { hit = r; break; }
    }
    if (hit < 0) return X.at((ax + bx + cx) / 3, (az + bz + cz) / 3);
    tc.length = 0;
    for (let k = 0; k < cand.length; k++) {
      const r = cand[k], o = r * 4;
      if (x1 >= R[o] - SNAP && x0 <= R[o + 2] + SNAP && z1 >= R[o + 1] - SNAP && z0 <= R[o + 3] + SNAP) { tc.push(r); if (r !== hit) other = true; }
    }
    if (spill && !other && X.at(ax, az) === hit && X.at(bx, bz) === hit && X.at(cx, cz) === hit) return hit;
    return -2;
  };

  for (let c = 0; c < nc; c++) {
    const o = c * 12, f0 = cu[o + 4], n = cu[o + 5] - (cu[o + 5] % 3), base = cu[o + 6];
    let w;
    if (ownC && ownC[c] !== -2) w = ownC[c];
    else if (cf[o + 8] < minNear) w = -1;
    else if (opts.anchor && (Math.abs(cf[o + 10] - opts.anchor[0]) > SNAP || Math.abs(cf[o + 11] - opts.anchor[1]) > SNAP)) w = -1;
    else if (opts.whole) w = X.at(cf[o + 10], cf[o + 11]);
    else if (!n) w = X.at(cf[o], cf[o + 2]);
    else {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let t = 0; t < n; t++) {
        const v = (base + si[f0 + t]) * 8, x = vf[v], z = vf[v + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      X.near(x0, z0, x1, z1, cand);
      w = -1;
      for (let k = 0; k < cand.length; k++) {
        const r = cand[k], q = r * 4;
        if (x0 >= R[q] - SNAP && z0 >= R[q + 1] - SNAP && x1 <= R[q + 2] + SNAP && z1 <= R[q + 3] + SNAP) { w = r; break; }
        if (reaches(R, q, x0, z0, x1, z1)) { w = -2; break; }
      }
      if (w === -1 && (cand.length || spill)) w = -2;
      if (w === -2) {
        let one = -3;
        for (let t = 0; t < n; t += 3) {
          const r = triOwner(base + si[f0 + t], base + si[f0 + t + 1], base + si[f0 + t + 2]);
          if (r === -2 || (one !== -3 && r !== one)) { one = -2; break; }
          one = r;
        }
        w = one;
        if (w === -2) near.set(c, cand.slice());
      }
    }
    whole[c] = w;
    if (w === -2) cut = true;
  }

  if (!cut) {
    for (let c = 0; c <= nc; c++) start[c] = c;
    const res = { piece, of: whole, ofI, from: start.slice(0, nc), tagged: tagged && first ? retag(tagged, start, first) : tagged, groups: groupsOf(whole, nGroups) };
    if (opts.geopack && !p.geopack) {
      prepack([p], []);
      if (raw) res.geopack = p.geopack;
    }
    return res;
  }

  let ov = new Uint32Array(Math.max(1024, Math.ceil(p.vert.count * 1.2)) * 8), ovf = new Float32Array(ov.buffer), nv = 0;
  let oi = new Uint32Array(Math.max(1024, Math.ceil(p.index.count * 1.2))), ni2 = 0;
  let oc = new Uint32Array(Math.max(16, nc * 2) * 12), ocf = new Float32Array(oc.buffer), nk = 0;
  let of = new Int32Array(Math.max(16, nc * 2)), from = new Int32Array(of.length);
  const roomV = (k) => { if ((nv + k) * 8 > ov.length) { ov = grow(ov, (nv + k) * 8); ovf = new Float32Array(ov.buffer); } };
  const roomC = () => {
    if ((nk + 1) * 12 > oc.length) { oc = grow(oc, (nk + 1) * 12); ocf = new Float32Array(oc.buffer); }
    of = grow(of, nk + 1); from = grow(from, nk + 1);
  };
  map = grow(map, p.vert.count); seen = grow(seen, p.vert.count);

  const emit = (c, r, vb, ib, pad) => {
    roomC();
    const o = c * 12, t = nk * 12;
    for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
    oc[t + 4] = ib; oc[t + 5] = ni2 - ib; oc[t + 6] = vb;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let v = vb * 8; v < nv * 8; v += 8) {
      const x = ovf[v], y = ovf[v + 1], z = ovf[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
    let rr = 0;
    for (let v = vb * 8; v < nv * 8; v += 8) { const x = ovf[v] - mx, y = ovf[v + 1] - my, z = ovf[v + 2] - mz, l = x * x + y * y + z * z; if (l > rr) rr = l; }
    ocf[t] = mx; ocf[t + 1] = my; ocf[t + 2] = mz; ocf[t + 3] = Math.sqrt(rr) + pad;
    of[nk] = r; from[nk] = c;
    nk++;
  };

  const n0 = [0, 0, 0], n1 = [0, 0, 0], n2 = [0, 0, 0];
  const blend = (a, b, c, u, v) => {
    const w = 1 - u - v, t = nv * 8;
    roomV(1);
    for (const k of [0, 1, 2, 4, 5]) ovf[t + k] = vf[a * 8 + k] * w + vf[b * 8 + k] * u + vf[c * 8 + k] * v;
    const na = vu[a * 8 + 3], nb = vu[b * 8 + 3], nd = vu[c * 8 + 3];
    if (na === nb && nb === nd) ov[t + 3] = na;
    else {
      unOct(na, n0); unOct(nb, n1); unOct(nd, n2);
      const x = n0[0] * w + n1[0] * u + n2[0] * v, y = n0[1] * w + n1[1] * u + n2[1] * v, z = n0[2] * w + n1[2] * u + n2[2] * v;
      ov[t + 3] = Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-6 ? octEncode(x, y, z) : na;
    }
    const ka = vu[a * 8 + 6], kb = vu[b * 8 + 6], kc = vu[c * 8 + 6];
    if (ka === kb && kb === kc) ov[t + 6] = ka;
    else {
      let col = 0;
      for (let s = 0; s < 32; s += 8) col |= Math.max(0, Math.min(255, Math.round(((ka >>> s) & 255) * w + ((kb >>> s) & 255) * u + ((kc >>> s) & 255) * v))) << s;
      ov[t + 6] = col >>> 0;
    }
    // The extra bits are flat per triangle and come from its first corner.
    ov[t + 7] = vu[a * 8 + 7];
    return nv++;
  };

  const bins = new Map(), binList = [], cuts = new Map(), order = [];
  const bin = (r) => {
    let b = bins.get(r);
    if (!b) { bins.set(r, (b = { r, tris: [] })); binList.push(b); }
    return b;
  };
  const fan = (r, poly, a, b, c) => {
    const B = bin(r).tris, src = [a, b, c];
    for (let k = 1; k + 1 < poly.length / W; k++) {
      const i = k * W, j = i + W;
      const s = (poly[i + 2] - poly[2]) * (poly[j + 3] - poly[3]) - (poly[j + 2] - poly[2]) * (poly[i + 3] - poly[3]);
      if (Math.abs(s) < 1e-8) continue;
      B.push(-1 - a, b, c);
      for (const q of [0, i, j]) B.push(poly[q + 4] >= 0 ? src[poly[q + 4]] : -1, poly[q + 2], poly[q + 3], poly[q], poly[q + 1]);
    }
  };

  for (let c = 0; c < nc; c++) {
    start[c] = nk;
    const o = c * 12, f0 = cu[o + 4], n = cu[o + 5] - (cu[o + 5] % 3), base = cu[o + 6];
    if (whole[c] !== -2) {
      roomC();
      oi = grow(oi, ni2 + n);
      const vb = nv, ib = ni2, t = nk * 12;
      let top = 0;
      for (let k = 0; k < n; k++) if (si[f0 + k] > top) top = si[f0 + k];
      if (n && top < 1024 && base + top < p.vert.count) {
        roomV(top + 1);
        ov.set(vu.subarray(base * 8, (base + top + 1) * 8), nv * 8);
        oi.set(si.subarray(f0, f0 + n), ni2);
        nv += top + 1; ni2 += n;
      } else {
        roomV(n);
        gen++;
        for (let k = 0; k < n; k++) {
          const v = base + si[f0 + k];
          if (seen[v] !== gen) {
            seen[v] = gen; map[v] = nv - vb;
            for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
            nv++;
          }
          oi[ni2++] = map[v];
        }
      }
      for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
      oc[t + 4] = ib; oc[t + 5] = n; oc[t + 6] = vb;
      of[nk] = whole[c]; from[nk] = c;
      nk++;
      continue;
    }
    bins.clear(); binList.length = 0;
    const own = near.get(c);
    cand.length = 0;
    for (let k = 0; k < own.length; k++) cand.push(own[k]);
    let rr = 0;
    for (let t = 0; t < n; t += 3) {
      const a = base + si[f0 + t], b = base + si[f0 + t + 1], d = base + si[f0 + t + 2];
      for (let k = 0; k < 3; k++) { const v = (base + si[f0 + t + k]) * 8, x = vf[v] - cf[o], y = vf[v + 1] - cf[o + 1], z = vf[v + 2] - cf[o + 2], l = x * x + y * y + z * z; if (l > rr) rr = l; }
      const r = triOwner(a, b, d);
      if (r !== -2) { bin(r).tris.push(a, b, d); continue; }
      let rest = [[vf[a * 8], vf[a * 8 + 2], 0, 0, 0, vf[b * 8], vf[b * 8 + 2], 1, 0, 1, vf[d * 8], vf[d * 8 + 2], 0, 1, 2]];
      for (let k = 0; k < tc.length && rest.length; k++) {
        const next = [];
        for (const poly of rest) { const inside = cutOut(poly, R, tc[k] * 4, next); if (inside) fan(tc[k], inside, a, b, d); }
        rest = next;
      }
      for (const poly of rest) {
        let x = 0, z = 0;
        const m = poly.length / W;
        for (let k = 0; k < m; k++) { x += poly[k * W]; z += poly[k * W + 1]; }
        fan(X.at(x / m, z / m), poly, a, b, d);
      }
    }
    const pad = Math.max(0, cf[o + 3] - Math.sqrt(rr));
    for (const { r, tris } of binList) {
      if (!tris.length) continue;
      let vb = nv, ib = ni2;
      gen++;
      cuts.clear();
      order.length = 0;
      let count = 0;
      for (let t = 0; t < tris.length;) {
        const whole3 = tris[t] >= 0;
        for (let k = 0; k < 3; k++) {
          const v = whole3 ? tris[t + k] : tris[t + 3 + k * 5];
          if (v >= 0 && seen[v] !== gen) { seen[v] = gen; order.push(v); }
        }
        count += 3;
        t += whole3 ? 3 : 18;
      }
      const sorted = Int32Array.from(order).sort();
      oi = grow(oi, ni2 + count);
      if (count <= MOST) {
        roomV(order.length);
        for (let k = 0; k < sorted.length; k++) {
          const v = sorted[k];
          map[v] = k;
          for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
          nv++;
        }
      } else gen++;
      for (let t = 0; t < tris.length;) {
        if (ni2 - ib + 3 > MOST) { emit(c, r, vb, ib, pad); vb = nv; ib = ni2; gen++; cuts.clear(); }
        roomV(4);
        if (tris[t] >= 0) {
          for (let k = 0; k < 3; k++) {
            const v = tris[t + k];
            if (seen[v] !== gen) {
              seen[v] = gen; map[v] = nv - vb;
              for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
              nv++;
            }
            oi[ni2++] = map[v];
          }
          t += 3;
          continue;
        }
        const a = -1 - tris[t], b = tris[t + 1], d = tris[t + 2];
        const flat = vu[a * 8 + 7] === vu[b * 8 + 7] && vu[a * 8 + 7] === vu[d * 8 + 7];
        for (let k = 0; k < 3; k++) {
          const q = t + 3 + k * 5, v = tris[q];
          if (v >= 0) {
            if (seen[v] !== gen) {
              seen[v] = gen; map[v] = nv - vb;
              for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
              nv++;
            }
            if (!flat && k === 0 && vu[v * 8 + 7] !== vu[a * 8 + 7]) {
              for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
              ov[nv * 8 + 7] = vu[a * 8 + 7];
              oi[ni2++] = nv++ - vb;
            } else oi[ni2++] = map[v];
          } else {
            const u = tris[q + 1], w = tris[q + 2];
            const key = u === 0 ? `${Math.min(a, d)},${Math.max(a, d)}` : w === 0 ? `${Math.min(a, b)},${Math.max(a, b)}` : Math.abs(u + w - 1) < 1e-9 ? `${Math.min(b, d)},${Math.max(b, d)}` : '';
            const id = key && `${key},${tris[q + 3]},${tris[q + 4]},${vu[a * 8 + 7]}`;
            const had = id ? cuts.get(id) : undefined;
            if (had !== undefined) { oi[ni2++] = had; continue; }
            const e = blend(a, b, d, u, w);
            ovf[e * 8] = tris[q + 3]; ovf[e * 8 + 2] = tris[q + 4];
            if (id) cuts.set(id, e - vb);
            oi[ni2++] = e - vb;
          }
        }
        t += 18;
      }
      emit(c, r, vb, ib, pad);
    }
    if (nk === start[c]) {
      // Nothing survived the cut: the cluster stays, empty, so that ranges keep their place.
      roomC();
      const t = nk * 12;
      for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
      oc[t + 4] = ni2; oc[t + 5] = 0; oc[t + 6] = nv;
      of[nk] = X.at(cf[o], cf[o + 2]); from[nk] = c;
      nk++;
    }
  }
  start[nc] = nk;

  const buf = writePiece({ vert: ov.subarray(0, nv * 8), index: oi.subarray(0, ni2), cluster: oc.subarray(0, nk * 12), inst: new Uint8Array(p.buf, p.inst.off, ni * 64) });
  const moved = retag(tagged, start, first);
  of = of.slice(0, nk); from = from.slice(0, nk);
  let out = buf;
  if (!raw) {
    out = { ...p, ...readPiece(buf) };
    delete out.geopack; delete out.runs; delete out.paving;
    if (p.geopack || opts.geopack) prepack([out], []);
    if (p.runs) prepare([out], []);
    if (p.tagged) out.tagged = moved;
  }
  const res = { piece: out, of, ofI, from, tagged: moved, groups: groupsOf(of, nGroups) };
  if (raw && opts.geopack) { const q = readPiece(buf); prepack([q], []); res.geopack = q.geopack; }
  return res;
}
const wholeSplit = splitPiece;
splitPiece = cutAhead(wholeSplit);

/**
 * For the decode worker. `cover` is { rects, ...opts }. Returns the split piece and what describes it.
 * A failure leaves the piece whole, so that it still loads.
 */
export function coverPiece(p, cover) {
  const t = performance.now();
  try {
    const r = splitPiece(p, cover.rects, cover);
    return { piece: r.piece, cover: r, ms: performance.now() - t };
  } catch (e) {
    return { piece: p, cover: null, error: String(e?.message ?? e), ms: performance.now() - t };
  }
}

/** Gives each part of a split piece its own `cover` and adds those arrays to the transfer list. */
export function coverParts(parts, cover, rects, move, ids = null) {
  let at = 0;
  for (const q of parts) {
    const n = q.cluster.count;
    const of = cover.of.slice(at, at + n), from = cover.from.slice(at, at + n);
    const ofI = q.inst.count ? cover.ofI.slice(0, q.inst.count) : new Int32Array(0);
    const groups = groupsOf(of, rects);
    q.cover = { of, ofI, from, groups, ids };
    move.push(of.buffer, ofI.buffer, from.buffer, groups.at.buffer, groups.list.buffer);
    at += n;
  }
}
