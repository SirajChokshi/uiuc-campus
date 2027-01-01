// Composes the dapple map around the eye from crown masks shared per tree model and turn (bake/dtrees-dapple.mjs).
// Masks are baked for one sun. For any other sun each tree takes the mask seen from the matching bearing, set about
// its crown's centre and stretched for the change in elevation.

import { openCover } from './ycover.js';

const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The light basis of the cascades. */
export function basis(sun) { const Z = unit(sun); return ((X) => ({ X, Y: cross(Z, X), Z }))(unit(cross(Math.abs(Z[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0], Z))); }

/** Record of one tree: f32 x, y, z of its foot, u16 model, u16 yaw (turn / 65536), u16 across, u16 up (1/4096). */
export const STAMP_REC = 20;

const RIM = 3;          // depth cells kept around a stamp for its rim
const OUT = 1.2, IN = 1.6; // depth cells outside and inside the crown's outline over which the rim fades

/** Two-pass chamfer distance, in cells, from the cells where `seed` holds. */
function chamfer(seed, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : 1e3;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 1e3 : d[y * w + x]);
  for (const k of [1, -1]) for (let n = 0; n < w * h; n++) {
    const i = k > 0 ? n : w * h - 1 - n, x = i % w, y = (i / w) | 0;
    if (d[i]) d[i] = Math.min(d[i], at(x - k, y) + 1, at(x, y - k) + 1, at(x - k, y - k) + 1.414, at(x + k, y - k) + 1.414);
  }
  return d;
}

/**
 * How much of a stamp applies around its outline, on a grid RIM cells wider than its depth cells, with depth spans
 * carried out into that border. The map hands over to the ordinary shadow across the rim.
 */
function rimOf(dep, cw, ch) {
  const w = cw + 2 * RIM, h = ch + 2 * RIM, n = w * h, has = new Uint8Array(n), span = new Uint16Array(n * 2);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const o = (y * cw + x) * 2, i = (y + RIM) * w + x + RIM;
    if (dep[o + 1]) { has[i] = 1; span[i * 2] = dep[o]; span[i * 2 + 1] = dep[o] + dep[o + 1]; }
  }
  // Gaps inside a crown count as covered; only what is open to the outside lies beyond the outline.
  const open = new Uint8Array(n), todo = [0]; open[0] = 1;
  while (todo.length) {
    const i = todo.pop(), x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !open[j] && !has[j]) { open[j] = 1; todo.push(j); }
  }
  const din = chamfer(open, w, h), dout = chamfer(open.map((v) => 1 - v), w, h);
  let most = 0; for (const v of din) most = Math.max(most, v);
  // Small crowns reach full weight nearer their outline.
  const inner = Math.min(IN, Math.max(0.5, most * 0.6)), wt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, ((open[i] ? 0.5 - dout[i] : din[i] - 0.5) + OUT) / (OUT + inner)));
    wt[i] = t * t * (3 - 2 * t);
  }
  // Carry spans outward, and into gaps, from the nearest covered cells.
  let got = has;
  for (let pass = 0; pass < RIM + 6; pass++) {
    const next = got.slice(); let grew = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (got[i]) continue;
      let a = 1e3, b = -1;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const j = v * w + u; if (got[j]) { a = Math.min(a, span[j * 2]); b = Math.max(b, span[j * 2 + 1]); }
      }
      if (b >= 0) { span[i * 2] = a; span[i * 2 + 1] = b; next[i] = 1; grew = true; }
    }
    got = next; if (!grew) break;
  }
  return { w, h, wt, span };
}

/** Rim weight at (x, y) in the stamp's depth cells. */
function rimAt(R, x, y) {
  const fx = x + RIM - 0.5, fy = y + RIM - 0.5, i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= R.w - 1 || j >= R.h - 1) return 0;
  const u = fx - i, v = fy - j, o = j * R.w + i, W = R.wt;
  return (W[o] * (1 - u) + W[o + 1] * u) * (1 - v) + (W[o + R.w] * (1 - u) + W[o + R.w + 1] * u) * v;
}

/** Reads stamps.bin: per stamp a 4-bit distance map, then depth spans on a coarser grid. */
export function readStamps(S, bytes) {
  return S.list.map(([u0, v0, w, h, off, lo]) => {
    const n = w * h, cw = Math.ceil(w / S.cell), ch = Math.ceil(h / S.cell), vis = new Uint8Array(n);
    for (let i = 0; i < n; i++) vis[i] = ((bytes[off + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17;
    const at = off + ((n + 1) >> 1), dep = bytes.subarray(at, at + cw * ch * 2);
    return { u0, v0, w, h, cw, ch, vis, dep, lo, rim: rimOf(dep, cw, ch) };
  });
}

/** Places every tree's mask in the space of sun basis B. */
export function place(M, stamps, recs, B) {
  const S = M.stamps, B0 = basis(M.sun), T = S.turns, dv = new DataView(recs.buffer, recs.byteOffset, recs.byteLength), out = [];
  // Turning the sun by `turn` about +y is the same as turning each tree back by as much.
  const turn = Math.atan2(B0.Z[2], B0.Z[0]) - Math.atan2(B.Z[2], B.Z[0]);
  const ext = (b, r, h) => Math.hypot(h * b.Y[1], r * Math.hypot(b.Y[0], b.Y[2])), deep = (b, r, h) => Math.hypot(h * b.Z[1], r * Math.hypot(b.Z[0], b.Z[2]));
  for (let o = 0; o + STAMP_REC <= recs.byteLength; o += STAMP_REC) {
    const m = dv.getUint16(o + 12, true), [cy, r, h] = S.models[m], yaw = (dv.getUint16(o + 14, true) / 65536) * 2 * Math.PI;
    const sh = dv.getUint16(o + 16, true) / 4096, sv = dv.getUint16(o + 18, true) / 4096;
    const k = ((Math.round(((yaw - turn) / (2 * Math.PI)) * T) % T) + T) % T, s = stamps[m * T + k];
    const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true) + cy * sv, z = dv.getFloat32(o + 8, true);
    const R = r * sh, H = h * sv, kv = ext(B, R, H) / ext(B0, r, h), kd = deep(B, R, H) / deep(B0, r, h);
    const t = { s, su: S.texel * sh, sv: S.texel * kv, kd, d: -dot(B.Z, x, y, z), d0: -B0.Z[1] * cy };
    t.a = dot(B.X, x, y, z) + s.u0 * sh; t.b = dot(B.Y, x, y, z) + (s.v0 - B0.Y[1] * cy) * kv;
    t.A = t.a + s.w * t.su; t.B = t.b + s.h * t.sv;
    t.mu = RIM * S.cell * t.su; t.mv = RIM * S.cell * t.sv;
    out.push(t);
  }
  return out;
}

/**
 * Returns tile(i, j) -> { rec, vis } or null. Each cell word holds front depth and thickness in its low bytes and,
 * in its upper 16 bits, how much of the map applies at the cell's four corners. A corner that touches an empty
 * cell is 0, so the map always fades out before it ends.
 */
export function composer(M, trees) {
  const S = M.stamps, TILE = M.tile, INFO = M.info, TM = TILE * M.texel, STRIDE = 1 + INFO * INFO, bins = new Map(), B = 8, CM = TM / INFO;
  for (const t of trees) for (let j = Math.floor((t.b - t.mv) / TM / B); j <= Math.floor((t.B + t.mv) / TM / B); j++) for (let k = Math.floor((t.a - t.mu) / TM / B); k <= Math.floor((t.A + t.mu) / TM / B); k++) {
    const q = key(k, j); let l = bins.get(q); if (!l) bins.set(q, (l = [])); l.push(t);
  }
  const G = INFO + 1, lo = new Float32Array(INFO * INFO), hi = new Float32Array(INFO * INFO), wt = new Uint8Array(G * G), own = new Uint8Array(G * G);
  return (i, j) => {
    const l = bins.get(key(Math.floor(i / B), Math.floor(j / B))); if (!l) return null;
    const u0 = i * TM, v0 = j * TM;
    let vis = null;
    for (const t of l) {
      if (t.A + t.mu <= u0 || t.a - t.mu >= u0 + TM || t.B + t.mv <= v0 || t.b - t.mv >= v0 + TM) continue;
      const s = t.s, R = s.rim, cu = S.cell * t.su, cv = S.cell * t.sv;
      // Corners come from whole-grid indices, so that neighbouring tiles agree on them.
      let any = false;
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const q = Math.round(rimAt(R, ((i * INFO + x) * CM - t.a) / cu, ((j * INFO + y) * CM - t.b) / cv) * 15);
        own[y * G + x] = q; if (q) any = true;
      }
      if (!any) continue;
      if (!vis) { vis = new Float32Array(TILE * TILE).fill(1); lo.fill(1e9); hi.fill(-1e9); wt.fill(0); }
      for (let k = 0; k < G * G; k++) if (own[k] > wt[k]) wt[k] = own[k];
      for (let y = 0; y < INFO; y++) for (let x = 0; x < INFO; x++) {
        const k = y * G + x; if (!(own[k] | own[k + 1] | own[k + G] | own[k + G + 1])) continue;
        // Widest span over the cell and a margin around it.
        const cx0 = Math.floor(((i * INFO + x - 0.5) * CM - t.a) / cu) + RIM, cx1 = Math.floor(((i * INFO + x + 1.5) * CM - t.a) / cu) + RIM;
        const cy0 = Math.floor(((j * INFO + y - 0.5) * CM - t.b) / cv) + RIM, cy1 = Math.floor(((j * INFO + y + 1.5) * CM - t.b) / cv) + RIM;
        let a = 1e3, b = -1;
        for (let cy = Math.max(0, cy0); cy <= Math.min(R.h - 1, cy1); cy++) for (let cx = Math.max(0, cx0); cx <= Math.min(R.w - 1, cx1); cx++) {
          const o = (cy * R.w + cx) * 2; if (!R.span[o + 1]) continue;
          if (R.span[o] < a) a = R.span[o]; if (R.span[o + 1] > b) b = R.span[o + 1];
        }
        if (b < 0) continue;
        const c = y * INFO + x, f = t.d + (s.lo + a * S.step - t.d0) * t.kd, g = t.d + (s.lo + b * S.step - t.d0) * t.kd;
        if (f < lo[c]) lo[c] = f; if (g > hi[c]) hi[c] = g;
      }
      const x0 = Math.max(0, Math.floor((t.a - u0) / M.texel)), x1 = Math.min(TILE - 1, Math.ceil((t.A - u0) / M.texel));
      const y0 = Math.max(0, Math.floor((t.b - v0) / M.texel)), y1 = Math.min(TILE - 1, Math.ceil((t.B - v0) / M.texel));
      for (let y = y0; y <= y1; y++) {
        const fy = (v0 + (y + 0.5) * M.texel - t.b) / t.sv - 0.5; if (fy < 0 || fy >= s.h - 1) continue;
        const Y = fy | 0, wy = fy - Y;
        for (let x = x0; x <= x1; x++) {
          const fx = (u0 + (x + 0.5) * M.texel - t.a) / t.su - 0.5; if (fx < 0 || fx >= s.w - 1) continue;
          const X = fx | 0, wx = fx - X, o = Y * s.w + X, V = s.vis;
          const v = ((V[o] * (1 - wx) + V[o + 1] * wx) * (1 - wy) + (V[o + s.w] * (1 - wx) + V[o + s.w + 1] * wx) * wy) / 255, q = y * TILE + x;
          if (v < vis[q]) vis[q] = v;
        }
      }
    }
    if (!vis) return null;
    const out = new Uint8Array(TILE * TILE);
    for (let q = 0; q < out.length; q++) out[q] = Math.round(vis[q] * 255);
    const rec = new Uint32Array(STRIDE), rf = new Float32Array(rec.buffer);
    let base = 1e9; for (const v of lo) base = Math.min(base, v);
    base = Math.floor(base) - 1; rf[0] = base;
    for (let c = 0; c < INFO * INFO; c++) {
      if (lo[c] > 1e8) continue;
      const e = Math.min(254, Math.max(0, Math.floor((lo[c] - base) / M.step))), th = Math.min(255, Math.max(1, Math.ceil((hi[c] - base) / M.step) - e));
      const k = ((c / INFO) | 0) * G + (c % INFO);
      rec[1 + c] = (e | (th << 8) | (wt[k] << 16) | (wt[k + 1] << 20) | (wt[k + G] << 24) | (wt[k + G + 1] << 28)) >>> 0;
    }
    return { rec, vis: out };
  };
}

/** Builds block `c` ({ origin, grid, slots }) in the layout of a baked chunk. Tiles beyond `slots` are left out. */
export function chunkOf(M, tile, c) {
  const TILE = M.tile, PAD = M.pad, CELL = TILE + 2 * PAD, STRIDE = 1 + M.info * M.info, [w, h] = c.grid, head = w * h;
  const cache = new Map(), at = (i, j) => { const k = key(i, j); if (!cache.has(k)) cache.set(k, tile(i, j)); return cache.get(k); };
  const list = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = at(c.origin[0] + i, c.origin[1] + j); if (t && list.length < c.slots) list.push([i, j, t]); }
  const nb = (head + c.slots * STRIDE) * 4, out = new Uint8Array(4 + nb + c.slots * CELL * CELL).fill(255);
  out.fill(0, 0, 4 + nb);
  new DataView(out.buffer).setUint32(0, nb, true);
  const tab = new Uint32Array(out.buffer, 4, nb / 4), px = out.subarray(4 + nb);
  list.forEach(([i, j, t], s) => {
    tab[j * w + i] = s + 1; tab.set(t.rec, head + s * STRIDE);
    const o = s * CELL * CELL, I = c.origin[0] + i, J = c.origin[1] + j;
    for (let y = 0; y < TILE; y++) px.set(t.vis.subarray(y * TILE, y * TILE + TILE), o + (y + PAD) * CELL + PAD);
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      if (y >= PAD && y < PAD + TILE && x === PAD) x = PAD + TILE;
      const X = x - PAD, Y = y - PAD, di = X < 0 ? -1 : X >= TILE ? 1 : 0, dj = Y < 0 ? -1 : Y >= TILE ? 1 : 0, n = at(I + di, J + dj);
      if (n) px[o + y * CELL + x] = n.vis[(Y - dj * TILE) * TILE + X - di * TILE];
    }
  });
  return out;
}

const held = new Map();
/** Worker entry: fetches masks and trees once per worker and composes block `c` for `sun`. */
export async function stamped({ url, sun, c }, load) {
  if (!held.has(url)) held.set(url, (async () => {
    const m = await (await fetch(url)).json(), at = (f) => new URL(f, url).href;
    const walls = openCover(m, url, load);
    const [a, recs] = await Promise.all([load(at(m.stamps.file)), load(at(m.stamps.trees))]);
    const H0 = { m, recs, stamps: readStamps(m.stamps, a), sun: '', tile: null };
    H0.walls = await walls;
    return H0;
  })());
  const H = await held.get(url), k = sun.join();
  if (H.sun !== k) { H.sun = k; H.tile = composer(H.m, place(H.m, H.stamps, H.recs, basis(sun))); }
  const data = chunkOf(H.m, H.tile, c);
  if (H.walls) await H.walls.apply(data, c, basis(sun));
  return { data };
}
