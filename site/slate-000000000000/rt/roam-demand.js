// Where each texture of a decoded piece is drawn and how large its mapping is. Measured in the decode workers,
// so no table has to be baked and any codec or overlay is covered.

/** Floats per row: texture, box min xyz, box max xyz, metres per uv unit, near, far, group x, group z. */
export const ROW = 12;
export const OPEN = 1e9;
/** Floats per instance row: x, y, z, scale, model, near, far. */
export const INST = 7;
/** Floats per material in the table `materials` builds: uv scale x, y and four textures (-1 for none). */
export const MAT = 6;

const SLOTS = ['color', 'normal', 'orm', 'emissive'];
const ANISO = 8;
/** Share of the mapped area allowed to be stretched further than the value kept. */
const STRAY = 0.02;
const BINS = 96, LOW = -6, PER = 8; // 2^-8 .. 2^8 metres per uv
const binOf = (s) => Math.max(0, Math.min(BINS - 1, Math.ceil((Math.log2(s) - LOW) * PER)));
const valOf = (b) => 2 ** (b / PER + LOW);

/** What measuring needs of a layer's materials. `map` turns local texture indices into global ones. */
export function materials(list, map) {
  const T = new Float32Array(list.length * MAT);
  list.forEach((m, i) => {
    const o = i * MAT;
    T[o] = m.uv?.[0] ?? 1; T[o + 1] = m.uv?.[1] ?? 1;
    SLOTS.forEach((k, s) => { const l = m.tex?.[k]; T[o + 2 + s] = l >= 0 && map[l] !== undefined ? map[l] : -1; });
  });
  return T;
}

const step = (d) => (d <= 0 ? 0 : d >= 1e5 ? 255 : 1 + Math.round(Math.log2(d + 1) * 1.5));

class Rows {
  constructor(grid) { this.grid = grid; this.map = new Map(); }
  at(id, x, z, near, far, gx, gz) {
    const G = this.grid, n = step(near), f = step(far);
    const cell = G ? ((Math.floor(x / G) & 1023) << 10) | (Math.floor(z / G) & 1023) : 0;
    const key = (id * 1048576 + cell) * 4096 + (n & 63) * 64 + (f & 63);
    let r = this.map.get(key);
    if (!r) this.map.set(key, (r = { id, b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], near, far, gx, gz, bins: new Float32Array(BINS), sum: 0, top: 0 }));
    else if (n || f < 255) {
      const d = Math.hypot(gx - r.gx, gz - r.gz);
      r.near = Math.min(r.near, Math.max(0, near - d)); r.far = Math.max(r.far, far + d);
    }
    return r;
  }
  grow(r, x0, y0, z0, x1, y1, z1) {
    const b = r.b;
    if (x0 < b[0]) b[0] = x0; if (y0 < b[1]) b[1] = y0; if (z0 < b[2]) b[2] = z0;
    if (x1 > b[3]) b[3] = x1; if (y1 > b[4]) b[4] = y1; if (z1 > b[5]) b[5] = z1;
  }
  done() {
    const out = new Float32Array(this.map.size * ROW);
    let o = 0;
    for (const r of this.map.values()) {
      let acc = 0, k = r.top;
      for (; k > 0; k--) { acc += r.bins[k]; if (acc >= r.sum * STRAY) break; }
      out[o] = r.id; out.set(r.b, o + 1); out[o + 7] = valOf(k);
      out[o + 8] = r.near; out[o + 9] = Math.min(r.far, OPEN); out[o + 10] = r.gx; out[o + 11] = r.gz;
      o += ROW;
    }
    return out;
  }
}

/**
 * Rows of piece `p`. `M` is the layer's material table. `grid` 0 measures a model in its own frame.
 * Returns { rows, inst }.
 */
export function measure(p, M, grid) {
  const f = new Float32Array(p.buf, p.vert.off, p.vert.count * 8), u = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8);
  const I = new Uint32Array(p.buf, p.index.off, p.index.count);
  const cf = new Float32Array(p.buf, p.cluster.off, p.cluster.count * 12), cu = new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12);
  const R = new Rows(grid), nm = M.length / MAT, held = [];
  for (let c = 0; c < cu.length; c += 12) {
    if ((cu[c + 7] & 3) === 3) continue;
    const first = cu[c + 4], end = first + cu[c + 5], base = cu[c + 6];
    const near = Math.max(0, cf[c + 8] || 0), far = cf[c + 9] > 0 ? cf[c + 9] : OPEN, gx = grid ? cf[c + 10] : 0, gz = grid ? cf[c + 11] : 0;
    let lastM = -1, lastK = -1;
    held.length = 0;
    for (let i = first; i + 2 < end; i += 3) {
      const a = (base + I[i]) * 8, m = u[a + 7] & 0xffff;
      if (m >= nm) continue;
      const t = m * MAT;
      if (M[t + 2] < 0 && M[t + 3] < 0 && M[t + 4] < 0 && M[t + 5] < 0) continue;
      const b = (base + I[i + 1]) * 8, d = (base + I[i + 2]) * 8;
      const x0 = f[a], y0 = f[a + 1], z0 = f[a + 2];
      const e1x = f[b] - x0, e1y = f[b + 1] - y0, e1z = f[b + 2] - z0, e2x = f[d] - x0, e2y = f[d + 1] - y0, e2z = f[d + 2] - z0;
      const u1 = (f[b + 4] - f[a + 4]) * M[t], v1 = (f[b + 5] - f[a + 5]) * M[t + 1], u2 = (f[d + 4] - f[a + 4]) * M[t], v2 = (f[d + 5] - f[a + 5]) * M[t + 1];
      const det = u1 * v2 - u2 * v1, ad = Math.abs(det);
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, area = Math.sqrt(nx * nx + ny * ny + nz * nz);
      // A face with one uv shows a single texel at any level.
      if (!(area > 1e-8) || !(ad > 1e-12)) continue;
      const k = 1 / det;
      const tx = (v2 * e1x - v1 * e2x) * k, ty = (v2 * e1y - v1 * e2y) * k, tz = (v2 * e1z - v1 * e2z) * k;
      const bx = (u1 * e2x - u2 * e1x) * k, by = (u1 * e2y - u2 * e1y) * k, bz = (u1 * e2z - u2 * e1z) * k;
      const A = tx * tx + ty * ty + tz * tz, B = bx * bx + by * by + bz * bz, C = tx * bx + ty * by + tz * bz, h = (A - B) / 2;
      const big = Math.sqrt((A + B) / 2 + Math.sqrt(h * h + C * C));
      const s = Math.min(big, (area / ad / big) * ANISO);
      if (!(s > 0)) continue;
      const bin = binOf(s), w = area;
      const lx = Math.min(x0, f[b], f[d]), hx = Math.max(x0, f[b], f[d]), ly = Math.min(y0, f[b + 1], f[d + 1]), hy = Math.max(y0, f[b + 1], f[d + 1]), lz = Math.min(z0, f[b + 2], f[d + 2]), hz = Math.max(z0, f[b + 2], f[d + 2]);
      const put = (cx, cz, X0, Z0, X1, Z1) => {
        const key = grid ? Math.floor(cx / grid) * 65536 + Math.floor(cz / grid) : 0;
        if (m !== lastM || key !== lastK) {
          lastM = m; lastK = key; held.length = 0;
          for (let q = 2; q < 6; q++) { const id = M[t + q]; if (id >= 0 && (q === 2 || id !== M[t + 2])) held.push(R.at(id, cx, cz, near, far, gx, gz)); }
        }
        for (let q = 0; q < held.length; q++) { const r = held[q]; R.grow(r, X0, ly, Z0, X1, hy, Z1); r.bins[bin] += w; r.sum += w; if (bin > r.top) r.top = bin; }
      };
      const span = Math.max(hx - lx, hz - lz);
      if (!grid || span <= grid || span > grid * 16) { put((lx + hx) / 2, (lz + hz) / 2, lx, lz, hx, hz); continue; }
      for (let gi = Math.floor(lx / grid); gi <= Math.floor(hx / grid); gi++) for (let gj = Math.floor(lz / grid); gj <= Math.floor(hz / grid); gj++)
        put((gi + 0.5) * grid, (gj + 0.5) * grid, Math.max(lx, gi * grid), Math.max(lz, gj * grid), Math.min(hx, (gi + 1) * grid), Math.min(hz, (gj + 1) * grid));
    }
  }
  const n = grid ? p.inst.count : 0, inst = new Float32Array(n * INST);
  if (n) {
    const F = new Float32Array(p.buf, p.inst.off, n * 16), U = new Uint32Array(p.buf, p.inst.off, n * 16);
    for (let i = 0; i < n; i++) {
      const o = i * 16, q = i * INST;
      inst[q] = F[o + 3]; inst[q + 1] = F[o + 7]; inst[q + 2] = F[o + 11];
      inst[q + 3] = Math.max(Math.hypot(F[o], F[o + 4], F[o + 8]), Math.hypot(F[o + 1], F[o + 5], F[o + 9]), Math.hypot(F[o + 2], F[o + 6], F[o + 10]));
      inst[q + 4] = U[o + 12]; inst[q + 5] = Math.max(0, F[o + 14] || 0); inst[q + 6] = F[o + 15] > 0 ? F[o + 15] : OPEN;
    }
  }
  return { rows: R.done(), inst };
}

/** Adds the rows of instanced models to a cell's own. `levels(i)` lists { near, far, rows } of local model i. */
export function place(rows, inst, levels, grid) {
  if (!inst.length) return rows;
  const R = new Rows(grid);
  for (let i = 0; i < inst.length; i += INST) {
    const x = inst[i], y = inst[i + 1], z = inst[i + 2], s = inst[i + 3];
    for (const l of levels(inst[i + 4]) ?? []) {
      const L = l.rows;
      if (!L) continue;
      for (let o = 0; o < L.length; o += ROW) {
        const near = Math.max(inst[i + 5], l.near, L[o + 8]), far = Math.min(inst[i + 6], l.far > 0 ? l.far : OPEN, L[o + 9]);
        if (near >= far) continue;
        const r = Math.hypot(Math.max(-L[o + 1], L[o + 4], 0), Math.max(-L[o + 3], L[o + 6], 0)) * s;
        const e = R.at(L[o], x, z, near, far, x, z);
        R.grow(e, x - r, y + L[o + 2] * s, z - r, x + r, y + L[o + 5] * s, z + r);
        const k = binOf(L[o + 7] * s); e.bins[k] += r * r + 0.01; e.sum += r * r + 0.01; if (k > e.top) e.top = k;
      }
    }
  }
  const more = R.done(), out = new Float32Array(rows.length + more.length);
  out.set(rows); out.set(more, rows.length);
  return out;
}

/** The textures rows name and the box around them. */
export function index(R) {
  const ids = new Set(), b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let o = 0; o < R.length; o += ROW) { ids.add(R[o]); b[0] = Math.min(b[0], R[o + 1]); b[1] = Math.min(b[1], R[o + 3]); b[2] = Math.max(b[2], R[o + 4]); b[3] = Math.max(b[3], R[o + 6]); }
  return { R, ids: Int32Array.from(ids), b, w: new Float32Array(ids.size), h: new Float32Array(ids.size), s: new Float32Array(ids.size), x: NaN, z: NaN, y: NaN };
}

const CLOSE = 1.5, LEAD = 16, FADE = 0.08;

/**
 * Largest stretch over distance per texture, into `want` along the way from (x, z) by (ax, az) and into `here` from
 * (x, z) alone. Multiplied by the focal length in pixels this is texels across.
 */
export function scan(R, x, y, z, ax, az, want, here, seen) {
  const len2 = ax * ax + az * az;
  for (let o = 0; o < R.length; o += ROW) {
    const id = R[o], s = R[o + 7];
    const x0 = R[o + 1], y0 = R[o + 2], z0 = R[o + 3], x1 = R[o + 4], y1 = R[o + 5], z1 = R[o + 6];
    const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0, dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
    const d = Math.max(CLOSE, Math.sqrt(dx * dx + dy * dy + dz * dz));
    const near = R[o + 8] * (1 - FADE), far = R[o + 9] * (1 + FADE), banded = near > 0 || far < OPEN;
    const g = banded ? Math.hypot(x - R[o + 10], z - R[o + 11]) : 0;
    let v = 0;
    if (!banded || (g >= near && g < far)) {
      v = s / d; if (v > here[id]) here[id] = v;
      if (seen) { const w = x1 - x0, h = y1 - y0, l = z1 - z0; seen[id] += Math.min(1, (w * h + h * l + w * l) / (4 * d * d)) + 0.02; }
    }
    else if (g >= near - LEAD && g < far + LEAD) v = s / d;
    if (len2 > 0) {
      let t = (((x0 + x1) / 2 - x) * ax + ((z0 + z1) / 2 - z) * az) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = x + ax * t, pz = z + az * t;
      const qx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0, qz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
      const e = s / Math.max(CLOSE, Math.sqrt(qx * qx + dy * dy + qz * qz));
      if (e > v) {
        if (!banded) v = e;
        else {
          const g1 = Math.hypot(x + ax - R[o + 10], z + az - R[o + 11]), gm = Math.hypot(px - R[o + 10], pz - R[o + 11]);
          if (Math.max(g, g1) >= near - LEAD && Math.min(g, g1, gm) < far + LEAD) v = e;
        }
      }
    }
    if (v > want[id]) want[id] = v;
  }
}

// ---- spots shipped with the data: textures[i].where = [[x, y, z, radius, metres per uv, far, near?], ...].

export const SPOT = 7;

/** A texture's spots, seven numbers each, or null without any. A flat list is read six numbers a spot. */
export function spotsOf(w) {
  if (!Array.isArray(w) || !w.length) return null;
  const nested = Array.isArray(w[0]);
  if (!nested && w.length % 6) return null;
  const n = nested ? w.length : w.length / 6, out = new Float32Array(n * SPOT);
  let o = 0;
  for (let i = 0; i < n; i++) {
    const s = nested ? w[i] : w.slice(i * 6, i * 6 + 6);
    if (!Array.isArray(s) || s.length < 6 || !(s[4] > 0) || !s.slice(0, 6).every(Number.isFinite)) continue;
    for (let k = 0; k < 6; k++) out[o + k] = s[k];
    out[o + 6] = s[6] > 0 ? s[6] : 0;
    o += SPOT;
  }
  return o ? out.subarray(0, o) : null;
}

/** Most metres of look-ahead taken off a spot's distance in every direction. */
const LEADMAX = 20;

/**
 * Demand of one texture's spots, as stretch over distance. Returns [ahead, here, seen]: `ahead` also covers the way
 * (ax, az) the eye is travelling; `seen` weighs how much of the view the texture covers and whether it lies in front.
 */
export function spotDemand(S, x, y, z, lead, fx, fz, out, ax = 0, az = 0) {
  let a = 0, h = 0, seen = 0;
  const len2 = ax * ax + az * az;
  for (let i = 0; i < S.length; i += SPOT) {
    const dx = S[i] - x, dy = S[i + 1] - y, dz = S[i + 2] - z, r = S[i + 3], s = S[i + 4], far = S[i + 5], near = S[i + 6];
    const c = Math.sqrt(dx * dx + dy * dy + dz * dz), d = Math.max(1, c - r);
    if (d <= far) {
      const v = s / Math.max(near, d);
      if (v > h) h = v;
      const cover = Math.min(1, (r * r) / Math.max(1, c * c)) + 0.02, front = c <= r || (dx * fx + dz * fz) > -0.2 * c ? 1 : 0.5;
      seen += cover * front;
    }
    let e = Math.max(1, d - Math.min(lead, LEADMAX, d / 4));
    if (len2 > 0) {
      let t = (dx * ax + dz * az) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = dx - ax * t, qz = dz - az * t, q = Math.max(1, Math.sqrt(qx * qx + dy * dy + qz * qz) - r);
      if (q < e) e = q;
    }
    if (e <= far) { const v = s / Math.max(near, e); if (v > a) a = v; }
  }
  out[0] = a; out[1] = h; out[2] = seen;
  return out;
}

/** The distance beyond which nothing of a piece shows, for its own clusters and per model ([model, far, ...]), and the box [x0, z0, x1, z1] of the points it is measured from. */
export function reachOf(p) {
  const cf = new Float32Array(p.buf, p.cluster.off, p.cluster.count * 12), cu = new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12);
  let far = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const hold = (x, z) => { if (x < box[0]) box[0] = x; if (z < box[1]) box[1] = z; if (x > box[2]) box[2] = x; if (z > box[3]) box[3] = z; };
  for (let c = 0; c < cu.length; c += 12) if (cu[c + 5]) { far = Math.max(far, cf[c + 9] > 0 ? cf[c + 9] : OPEN); hold(cf[c + 10], cf[c + 11]); }
  const n = p.inst.count, by = new Map();
  if (n) {
    const F = new Float32Array(p.buf, p.inst.off, n * 16), U = new Uint32Array(p.buf, p.inst.off, n * 16);
    for (let i = 0; i < n * 16; i += 16) { const f = F[i + 15] > 0 ? F[i + 15] : OPEN, m = U[i + 12]; if (!(by.get(m) >= f)) by.set(m, f); hold(F[i + 3], F[i + 11]); }
  }
  return { far: Math.min(far, OPEN), inst: [...by].flat(), box };
}
