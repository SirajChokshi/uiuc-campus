// Buildings that stand among tree crowns along the sun's beam. The composed dapple map (dtrees-stamps.js) merges
// every crown on one beam into a single depth span, and the cascades see only the first caster, so a house between
// two crowns, or beside one, let sunlight through onto the ground behind it. Here each cell of a composed block
// learns where a building first crosses its beam, from the shelter map r-wet bakes (ultra/r-wet/cover.json).
// Beyond that depth the scene's own shadow takes over, which keeps the building's true outline. Roofs and walls
// on the sunny side keep their dapple.
//
// Only tiles that hold such a cell change. They are marked by the lowest bit of their base depth, and each cell
// gives six low bits (one of each rim weight, two of thickness) to that depth. Other readers of the record see
// the same values within a step.
// Switch: off=ycover, read at load.

export const COVER = {
  least: 14,    // m² a solid must cover to count; trunks and posts cover less
  margin: 2.5,  // metres behind the first hit where the scene's shadow takes over
  stride: 0.7,  // metres between samples along the beam
  keep: 24,     // shelter tiles held per worker
};
const AHEAD = 3, PAST = 4, OVER = 8, LEVELS = 63, BLOCK = 8, NONE = -1e9;

// ---- shelter map

const guess = (a, i, w) => {
  const x = i % w;
  if (i < w) return x ? a[i - 1] : 0;
  if (!x) return a[i - w];
  const l = a[i - 1], u = a[i - w], d = a[i - w - 1];
  return Math.max(Math.min(l, u), Math.min(Math.max(l, u), l + u - d));
};

/** Ground lattice and metres of solid cover per cell of one inflated shelter tile, of either version. */
export function readCover(C, b) {
  const N = C.tiles.n, side = C.lat + 1, h = new Float32Array(N * N);
  if (C.version === 1) {
    const g = new Float32Array(b.slice(0, side * side * 4).buffer);
    for (let i = 0; i < h.length; i++) h[i] = b[side * side * 4 + i] * C.step;
    return { g, h };
  }
  // Version 2 (r-wet-cover-codec.js): varint lattice, then planes.
  const F = C.format, q = new Int32Array(side * side), g = new Float32Array(side * side), P = {};
  let at = 0;
  for (let i = 0; i < q.length; i++) {
    let v = 0, s = 0, c;
    do { c = b[at++]; v |= (c & 127) << s; s += 7; } while (c & 128);
    q[i] = guess(q, i, side) + ((v >>> 1) ^ -(v & 1)); g[i] = q[i] / F.gq;
  }
  for (const k of Object.keys(F.f)) {
    const w = F.n / F.f[k], a = new Uint8Array(w * w), mode = b[at++];
    if (mode === 0) a.fill(b[at++]);
    else if (mode === 1) { a.set(b.subarray(at, at + a.length)); at += a.length; }
    else { for (let i = 0; i < a.length; i++) a[i] = (b[at + i] + guess(a, i, w)) & 255; at += a.length; }
    P[k] = a;
    if (P.roof && P.solid) break;
  }
  const f = F.f.solid, w = N / f;
  for (let i = 0; i < h.length; i++) {
    if (!P.roof[i]) continue;
    const c = P.solid[(((i / N) | 0) / f | 0) * w + ((i % N) / f | 0)];
    h[i] = c <= 16 ? c : c <= 32 ? 16 + (c - 16) * 2 : 48 + (c - 32) * 4;
  }
  return { g, h };
}

export const knowsCover = (C) => !!C?.tiles?.at && C.lat > 0 && (C.version === 1 ? C.step > 0 : C.version === 2 && C.format?.f?.roof === 1 && C.format.f.solid > 0 && C.format.n === C.tiles.n);

/** Absolute roof heights of a tile without trunks and posts, or null when nothing stands there. */
export function roofs(C, { g, h }) {
  const N = C.tiles.n, L = C.lat, S = N / L, least = COVER.least / (C.cell * C.cell);
  const top = new Float32Array(N * N).fill(NONE), seen = new Uint8Array(N * N), list = new Int32Array(N * N);
  const B = Math.ceil(N / BLOCK), peak = new Float32Array(B * B).fill(NONE);
  let most = NONE;
  for (let s = 0; s < N * N; s++) {
    if (!h[s] || seen[s]) continue;
    let n = 0, edge = false; list[n++] = s; seen[s] = 1;
    for (let k = 0; k < n; k++) {
      const i = list[k], x = i % N, z = (i / N) | 0;
      if (!x || !z || x === N - 1 || z === N - 1) edge = true;
      for (let e = 0; e < 4; e++) {
        const j = e === 0 ? (x ? i - 1 : -1) : e === 1 ? (x < N - 1 ? i + 1 : -1) : e === 2 ? i - N : i + N;
        if (j >= 0 && j < N * N && h[j] && !seen[j]) { seen[j] = 1; list[n++] = j; }
      }
    }
    // A piece cut by the tile's border may belong to a building next door.
    if (n < (edge ? least / 3 : least)) continue;
    for (let k = 0; k < n; k++) {
      const i = list[k], x = i % N, z = (i / N) | 0, gx = (x + 0.5) / S, gz = (z + 0.5) / S, a = Math.min(L - 1, gx | 0), b = Math.min(L - 1, gz | 0), u = gx - a, v = gz - b, o = b * (L + 1) + a;
      const y = (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + L + 1] * (1 - u) + g[o + L + 2] * u) * v + h[i];
      top[i] = y;
      const p = ((z / BLOCK) | 0) * B + ((x / BLOCK) | 0);
      if (y > peak[p]) peak[p] = y;
      if (y > most) most = y;
    }
  }
  return most > NONE ? { top, peak, B, most } : null;
}

// ---- record

/**
 * Layouts of a tile record. `low` is the first of the two thickness bits lent; `stride` the words per record when
 * more follow the cells, and `moved(tab, r, metres)` carries those along when a record's base drops.
 * `stems` leaves the lowest thickness bit to ydapple.js, which marks trunk cells with it.
 */
const PLAIN = { low: 8 }, STEMS = { low: 9 };
const bitsOf = (L) => [16, 20, 24, 28, L.low, L.low + 1];
const BITS = bitsOf(PLAIN), STEM_BITS = bitsOf(STEMS);
const bits = (L) => (L.low === 9 ? STEM_BITS : BITS);
/** Thickness with the lent bits clear. */
const coarse = (th, L) => (L.low === 9 ? Math.min(249, Math.max(8, (th + 7) & ~7)) | (th & 1) : Math.min(252, (th + 3) & ~3));

/** Cell word `w` of a marked tile, carrying code `c` (0 none). */
export function pack(w, c, L = PLAIN) {
  let th = (w >> 8) & 255; if (!th) return w;
  th = coarse(th, L);
  let o = ((w & 255) | (th << 8)) >>> 0;
  for (let s = 16; s < 32; s += 4) o = (o | (Math.round((((w >>> s) & 15) * 7) / 15) << (s + 1))) >>> 0;
  const B = bits(L);
  for (let k = 0; k < 6; k++) if ((c >> k) & 1) o = (o | (1 << B[k])) >>> 0;
  return o;
}
export const unpack = (w, L = PLAIN) => bits(L).reduce((c, b, k) => c | (((w >>> b) & 1) << k), 0);
export const STEM_LAYOUT = STEMS;
/** Depth behind `front` that code c stands for, given the stored thickness. */
export const cutoff = (c, thick) => ((c - 1) / (LEVELS - 1)) * (thick + OVER);

// ---- tracing

/**
 * Opens the shelter map beside the dapple map at `url`. `load` inflates a file or a range { url, off, len }.
 * Resolves to null where there is none.
 */
export async function openCover(M, url, load, L = PLAIN) {
  const at = (f) => new URL(`../r-wet/${f}`, url).href;
  let C;
  try { C = await (await fetch(at('cover.json'))).json(); } catch { return null; }
  return knowsCover(C) ? cover(M, C, (r) => load({ url: at(r[2] ?? C.tiles.file), off: r[0], len: r[1] }), L) : null;
}

export function cover(M, C, read, L = PLAIN) {
  const N = C.tiles.n, span = N * C.cell, INFO = M.info, TM = M.tile * M.texel, CM = TM / INFO, STRIDE = 1 + INFO * INFO;
  const held = new Map(), key = (i, j) => i * 65536 + j;
  const tile = (i, j) => {
    const k = key(i, j); let t = held.get(k);
    if (t) { held.delete(k); held.set(k, t); return t.p; }
    const r = C.tiles.at[`${i}_${j}`];
    if (!r) return null;
    t = { v: null }; t.p = read(r).then((b) => (t.v = roofs(C, readCover(C, b))), () => null);
    held.set(k, t);
    return t.p;
  };

  /** Marks the cells of composed block `c` (layout of chunkOf) whose beams cross a building. */
  async function apply(data, c, B) {
    const len = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true);
    const tab = new Uint32Array(data.buffer, data.byteOffset + 4, len / 4), tf = new Float32Array(tab.buffer, tab.byteOffset, tab.length);
    const [gw, gh] = c.grid, head = gw * gh, { X, Y, Z } = B;
    const list = [];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let q = 0; q < head; q++) {
      if (!tab[q]) continue;
      const r = head + (tab[q] - 1) * (L.stride ?? STRIDE), base = tf[r];
      let lo = Infinity, hi = -Infinity;
      for (let k = 1; k < STRIDE; k++) {
        const w = tab[r + k], th = (w >> 8) & 255; if (!th) continue;
        const f = base + (w & 255) * M.step;
        if (f < lo) lo = f; if (f + th * M.step > hi) hi = f + th * M.step;
      }
      if (lo > hi) continue;
      lo -= AHEAD; hi += PAST;
      const u = (c.origin[0] + (q % gw)) * TM, v = (c.origin[1] + ((q / gw) | 0)) * TM;
      const box = [Infinity, -Infinity, Infinity, -Infinity]; let low = Infinity;
      for (let e = 0; e < 8; e++) {
        const a = u + (e & 1) * TM, b = v + ((e >> 1) & 1) * TM, d = e & 4 ? hi : lo;
        const x = X[0] * a + Y[0] * b - Z[0] * d, y = X[1] * a + Y[1] * b - Z[1] * d, z = X[2] * a + Y[2] * b - Z[2] * d;
        box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], z); low = Math.min(low, y);
      }
      x0 = Math.min(x0, box[0]); x1 = Math.max(x1, box[1]); z0 = Math.min(z0, box[2]); z1 = Math.max(z1, box[3]);
      list.push({ r, base, u, v, box, low });
    }
    if (!list.length) return 0;
    const i0 = Math.floor((x0 - C.x0) / span), i1 = Math.floor((x1 - C.x0) / span), j0 = Math.floor((z0 - C.z0) / span), j1 = Math.floor((z1 - C.z0) / span);
    const W = i1 - i0 + 1, H = j1 - j0 + 1;
    if (W * H > 64) return 0;
    const near = await Promise.all(Array.from({ length: W * H }, (_, k) => tile(i0 + (k % W), j0 + ((k / W) | 0))));
    for (const k of held.keys()) { if (held.size <= COVER.keep) break; held.delete(k); }
    if (!near.some(Boolean)) return 0;

    const inv = 1 / C.cell;
    /** Whether any roof in the box rises above y. */
    const rises = (box, y) => {
      const a0 = Math.floor((box[0] - C.x0) * inv), a1 = Math.floor((box[1] - C.x0) * inv), b0 = Math.floor((box[2] - C.z0) * inv), b1 = Math.floor((box[3] - C.z0) * inv);
      for (let b = Math.floor(b0 / BLOCK) * BLOCK; b <= b1; b += BLOCK) for (let a = Math.floor(a0 / BLOCK) * BLOCK; a <= a1; a += BLOCK) {
        const i = Math.floor(a / N), j = Math.floor(b / N), t = near[(j - j0) * W + i - i0];
        if (t && t.most > y && t.peak[(((b - j * N) / BLOCK) | 0) * t.B + (((a - i * N) / BLOCK) | 0)] > y) return true;
      }
      return false;
    };
    // Steps along the beam in shelter cells. A march above every roof of a block jumps to where it leaves the block.
    const st = COVER.stride, sx = -Z[0] * st * inv, sy = -Z[1] * st, sz = -Z[2] * st * inv;
    const leave = (p, v, o) => (v > 1e-9 ? (o + BLOCK - p) / v : v < -1e-9 ? (o - p) / v : 1e9);
    const first = (x, y, z, n) => {
      for (let k = 0; k <= n;) {
        const px = x + sx * k, py = y + sy * k, pz = z + sz * k, a = Math.floor(px), b = Math.floor(pz), i = Math.floor(a / N), j = Math.floor(b / N), t = near[(j - j0) * W + i - i0];
        const u = a - i * N, v = b - j * N, bu = (u / BLOCK) | 0, bv = (v / BLOCK) | 0;
        const m = Math.floor(Math.min(leave(px, sx, i * N + bu * BLOCK), leave(pz, sz, j * N + bv * BLOCK))) + 1;
        if (!t || t.peak[bv * t.B + bu] <= py + sy * m) { k += m; continue; }
        for (const e = Math.min(n, k + m - 1); k <= e; k++) {
          const c = Math.min(N - 1, Math.max(0, Math.floor(x + sx * k) - i * N)), r = Math.min(N - 1, Math.max(0, Math.floor(z + sz * k) - j * N));
          if (y + sy * k < t.top[r * N + c]) return k;
        }
      }
      return -1;
    };

    const codes = new Uint8Array(STRIDE); let marked = 0;
    for (const t of list) {
      if (!rises(t.box, t.low)) continue;
      let any = false, base = t.base, shift = 0;
      // Zero has no mantissa to mark.
      if (base === 0) { shift = 5; base = -5 * M.step; }
      codes.fill(0);
      for (let k = 1; k < STRIDE; k++) {
        const w = tab[t.r + k], th = (w >> 8) & 255; if (!th) continue;
        const u = t.u + (((k - 1) % INFO) + 0.5) * CM, v = t.v + (((k - 1) / INFO | 0) + 0.5) * CM;
        const f = t.base + (w & 255) * M.step, d0 = f - AHEAD;
        const hit = first((X[0] * u + Y[0] * v - Z[0] * d0 - C.x0) * inv, X[1] * u + Y[1] * v - Z[1] * d0, (X[2] * u + Y[2] * v - Z[2] * d0 - C.z0) * inv, ((th * M.step + AHEAD + PAST) / st) | 0);
        if (hit < 0) continue;
        const range = (coarse(th, L) & ~1) * M.step + OVER;
        codes[k] = 1 + Math.min(LEVELS - 1, Math.ceil((Math.max(0, hit * st - AHEAD + COVER.margin) / range) * (LEVELS - 1)));
        any = true;
      }
      if (!any) continue;
      for (let k = 1; k < STRIDE; k++) {
        const w = tab[t.r + k]; if (!((w >> 8) & 255)) continue;
        tab[t.r + k] = pack(((w & ~255) | Math.min(254, (w & 255) + shift)) >>> 0, codes[k], L);
      }
      if (shift) L.moved?.(tab, t.r, shift * M.step);
      tf[t.r] = base; tab[t.r] = (tab[t.r] | 1) >>> 0;
      marked++;
    }
    return marked;
  }
  return { apply };
}

// ---- shader

/** Adds the test to the lookup of composed map M. Without `on` marked tiles are only read. Code of another shape comes back as it is. */
export function coverWGSL(code, M, on = true) {
  const rim = 'let c4 = vec4f((vec4u(cw) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u)) / 15.0;';
  const enter = 'if (d < enter) { return vec2f(0.0); }', head = 'fn leafDapUnder(';
  if (!code.includes(rim) || !code.includes(enter) || !code.includes(head)) return code;
  const low = M.yd ? 9 : 8, kept = M.yd ? 248 : 252;
  const fns = `fn leafDapRim(rec: u32, cw: u32) -> vec4f {
  let c = (vec4u(cw) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u);
  return select(vec4f(c) / 15.0, vec4f(c >> vec4u(1u)) / 7.0, (leafDapTab[rec] & 1u) != 0u);
}
/** Whether a building crosses the beam inside the crowns' span, ahead of depth s behind their front. */
fn leafDapHid(rec: u32, cw: u32, s: f32, step: f32) -> bool {
  if ((leafDapTab[rec] & 1u) == 0u) { return false; }
  let c = ((cw >> 16u) & 1u) | ((cw >> 19u) & 2u) | ((cw >> 22u) & 4u) | ((cw >> 25u) & 8u) | ((cw >> ${low - 4}u) & 48u);
  return c != 0u && s > f32(max(c, 1u) - 1u) / ${(LEVELS - 1).toFixed(1)} * (f32((cw >> 8u) & ${kept}u) * step + ${OVER.toFixed(1)});
}
`;
  return code.replace(rim, 'let c4 = leafDapRim(rec, cw);')
    .replace(enter, on ? `${enter}\n  if (leafDapHid(rec, cw, d - front, ${M.step.toFixed(4)})) { return vec2f(0.0); }` : enter)
    .replace(head, fns + head);
}
