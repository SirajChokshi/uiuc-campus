// Recombines sky light, sun bounce and lamp light into gi's volume for any hour and weather.
// Shared by rt/ultra/r-tod-gi.js, its worker and bake/r-tod-gi-check.mjs.
//
// The shipped volume E holds light at the baked hour. ultra/gi/split holds sun bounce for a few key sun directions,
// the baked one among them.
//   sky   = (E - baked bounce) * skyNow / skyHome, turned with the dome
//   light = sky + strengthened(bounce now * keyNow / keyHome) + lamps

export const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 16385 }, (_, i) => { const v = i / 16384; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
export const enc = (v) => ENC[v >= 1 ? 16384 : v > 0 ? (v * 16384 + 0.5) | 0 : 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sat = (v) => clamp(v, 0, 1);

/** Height of layer k over the base, as gi-core reads it. */
export const layerHeight = (map, k) => map[0] + map[1] * (Math.exp(map[2] * k) - 1);
/** Base height of a gi tier at world (x, z). */
export function baseAt(t, x, z) {
  const lx = clamp((x - t.x0) / t.step / t.lat, 0, t.lw - 1), lz = clamp((z - t.z0) / t.step / t.lat, 0, t.lh - 1);
  const i = Math.min(t.lw - 2, lx | 0), j = Math.min(t.lh - 2, lz | 0), u = lx - i, v = lz - j, k = j * t.lw + i, B = t.base;
  return (B[k] * (1 - u) + B[k + 1] * u) * (1 - v) + (B[k + t.lw] * (1 - u) + B[k + t.lw + 1] * u) * v;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/**
 * The keys that serve direction d: [a, b, weight of b, scale]. Keys run from morning to evening. Between them two
 * blend; beyond either end, and for the moon, the nearest serves, scaled by the ratio of the sines of elevation.
 */
export function between(keys, d, moon = false) {
  let near = 0;
  for (let i = 1; i < keys.length; i++) if (dot(keys[i].dir, d) > dot(keys[near].dir, d)) near = i;
  const one = (i) => [i, i, 0, Math.min(1.5, Math.max(0, d[1]) / keys[i].dir[1])];
  if (moon || keys.length < 2) return one(near);
  let best = -2, out = null;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i].dir, b = keys[i + 1].dir, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const raw = ((d[0] - a[0]) * e[0] + (d[1] - a[1]) * e[1] + (d[2] - a[2]) * e[2]) / (dot(e, e) || 1), t = sat(raw);
    const m = [a[0] + e[0] * t, a[1] + e[1] * t, a[2] + e[2] * t], c = dot(m, d) / (Math.hypot(...m) || 1);
    if (c > best) { best = c; out = raw < 0 && i === 0 ? one(0) : raw > 1 && i === keys.length - 2 ? one(i + 1) : [i, i + 1, t, 1]; }
  }
  return out;
}

/** Factor on bounce of luminance lb beside sky of luminance ls, as bake/gi-calib-bounce.mjs strengthens it. */
export function boost(K, ls, lb) {
  if (!K || lb < 1e-7) return 1;
  const lf = ls + lb, s = lb / lf, sure = sat((s - 0.03) / 0.07), q = sat((s - 0.1) / 0.4);
  return 1 + Math.min((K.gain + (K.least - K.gain) * q * q * (3 - 2 * q) - 1) * sure, ((K.most - 1) * lf) / lb);
}

/** Extra bounce from snow-covered ground, per face. */
const SNOW = [0.5, 0.5, 0.1, 1.6, 0.5, 0.5];
/** Least share of the baked light kept as sky where the coarse bounce overshoots. */
const LEAST = 0.25, TRUST = 2.5;

/** The raw bounce that boost(K, ls, ·) turns into `b`. */
export function unboost(K, ls, b) {
  if (!K || b < 1e-7) return b;
  let r = b / K.least;
  for (let i = 0; i < 3; i++) r = b / boost(K, ls, r);
  return r;
}

// ---- the dome
// Light of a clear dome on an open side face over that on open ground: base + lean * ((1 + cos) / 2)^2, by sun height.
const DOME = [[0.2, 0.62, 0.85], [0.35, 0.57, 0.83], [0.5, 0.56, 0.69], [0.65, 0.55, 0.53], [0.8, 0.55, 0.38]];
const EVEN = [0.79, 0.79, 1, 0.16, 0.79, 0.79];
/** Light of the clear dome around sun d on the six faces. */
export function dome(d) {
  let i = 0; while (i < DOME.length - 2 && DOME[i + 1][0] < d[1]) i++;
  const A = DOME[i], B = DOME[i + 1], t = sat((d[1] - A[0]) / (B[0] - A[0])), base = A[1] + (B[1] - A[1]) * t, lean = A[2] + (B[2] - A[2]) * t;
  const h = Math.hypot(d[0], d[2]) || 1, at = (c) => base + lean * ((1 + c) / 2) ** 2, x = d[0] / h, z = d[2] / h;
  return [at(x), at(-x), 1, 0.16, at(z), at(-z)];
}
/** Usual colour of sky light on side, upward and downward faces, over the colour of the open sky. */
const SIDE = [1.03, 1, 0.94], SKY_HUE = [SIDE, SIDE, [0.98, 1, 1.04], [1, 1.02, 0.87], SIDE, SIDE];

/**
 * Under a low sun more of the sky's light comes from near the horizon, where buildings and trees hide it, so ground
 * between them gets less than the dome baked for 30 degrees gives. `open` and `shut` are the share of sky light left on upward
 * faces in the open and where little sky is seen; `from`..`full` and `late` are sines of sun elevation. Toward
 * sunset, where nearly all ground lies in shade, `rest` of the effect is left.
 */
export const LOW = { from: 0.42, full: 0.22, late: [0.12, 0.2], rest: 0.35, open: 0.88, shut: 0.6, seen: [0.45, 0.85] };
const ease = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** The mixer's input for a tod state. `home` is tod.home, `hooks` tod.hooks. */
export function input(J, S, home, hooks = {}) {
  const oc = hooks.overcast ?? {}, g = hooks.gain ?? {}, one = [1, 1, 1];
  return {
    dir: [...S.dir], moon: !!S.moon,
    key: [0, 1, 2].map((c) => (S.key[c] / home.key[c]) * J.light[c]),
    sky: [0, 1, 2].map((c) => (S.sky[c] / home.sky[c]) * J.sky[c]),
    // The moon's sky and twilight have no bright side either.
    even: sat(Math.max(oc.flat ?? S.overcast ?? 0, S.moon ? 1 : (S.night ?? 0) * 0.7)),
    snow: sat(oc.ground ?? S.snow ?? 0),
    away: sat(S.away ?? 1),
    lamps: hooks.lamps ? (S.lamps ?? 0) * (hooks.lamps.gain ?? 1) : 0,
    gs: g.sky ?? one, gb: g.sun ?? one,
  };
}

/** Turns an input into the numbers a pass needs. */
export function plan(J, s) {
  const [a, b, t, k] = between(J.keys, s.dir, s.moon);
  const sky = [0, 1, 2].map((c) => (s.sky[c] / J.sky[c]) * s.gs[c]);
  // Bounce was traced under the baked sun, so it scales by the ratio of the two suns.
  const key = [0, 1, 2].map((c) => (Math.max(0, s.key[c] * s.gb[c]) / J.light[c]) * k);
  const ls = lum(...sky), lk = lum(...key);
  // Overall level against the baked one; carried in gi's gain so that texels keep their range.
  const level = Math.max(0.02, J.mix * ls + (1 - J.mix) * lk + (s.lamps ? s.lampLevel ?? 0 : 0));
  // How the dome's lean changes per face. The baked sky leans toward the baked sun.
  const H = dome(J.keys[J.anchor].dir), N = s.moon ? H : dome(s.dir);
  const lean = H.map((h, f) => (N[f] + (EVEN[f] - N[f]) * s.even) / h);
  // Only while the sun is up and the sky clear.
  const low = s.moon ? 0 : ease(LOW.from, LOW.full, s.dir[1]) * (LOW.rest + (1 - LOW.rest) * ease(LOW.late[0], LOW.late[1], s.dir[1])) * (1 - sat(s.even)) * ease(0.05, 0.4, lum(...s.key) / lum(...J.light));
  return { a, b, t, sky, key, lean, low, snow: SNOW.map((v) => 1 + s.snow * v), away: s.away, lamps: s.lamps, level, mean: [0, 1, 2].map((c) => J.mix * sky[c] + (1 - J.mix) * key[c]) };
}

/** The constant cube beyond the volume for plan P, in the units of the texels times scale. */
export function outerCube(J, P, cube) {
  const out = new Array(18), A = J.keys[J.anchor].mean, a = J.keys[P.a].mean, b = J.keys[P.b].mean, C = J.tint;
  for (let f = 0; f < 6; f++) {
    const now = a[f] + (b[f] - a[f]) * P.t;
    for (let c = 0; c < 3; c++) {
      const e = cube[f * 3 + c], h = A[f] * C[c], s = Math.max(e - h, e * LEAST);
      const r = (s * P.sky[c] * P.lean[f] * P.snow[f] * (f === 2 ? 1 - (1 - LOW.open) * (P.low ?? 0) : 1) + now * C[c] * P.key[c] + 1e-5) / (s + h + 1e-5);
      out[f * 3 + c] = (e * (1 + (r - 1) * P.away)) / P.level;
    }
  }
  return out;
}

// ---- ultra/gi/split (dgi-split.mjs, version 2, lum8)
export const undelta = (b, from = 0, n = b.length) => { let v = 0; for (let i = from; i < from + n; i++) b[i] = v = (v + b[i]) & 255; return b; };
export const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

/** Indices of the keys in the order the sun crosses the sky. */
export function keyOrder(P) {
  if (P.version !== 2 || P.encoding !== 'lum8') throw new Error('unknown split format');
  const order = P.keys.map((_, i) => i);
  if (P.keys.every((k) => k.hour !== undefined)) order.sort((a, b) => P.keys[a].hour - P.keys[b].hour);
  else order.sort((a, b) => P.keys[b].sun[0] - P.keys[a].sun[0]);
  return order;
}

/** The keys plan P reads. */
export const keysOf = (J, P) => (P ? [...new Set([J.anchor, P.a, P.b])] : []);

function describe(P, order, V, size) {
  const C = P.chroma, [cx, cy, cz] = P.tiers[1].n, low = cx * cz * Math.min(3, cy);
  const keys = order.map((ki, k) => ({ dir: P.keys[ki].sun, h: P.keys[ki].hour, mean: [0, 1, 2, 3, 4, 5].map((f) => { let s = 0; const o = k * size + f * cx * cy * cz; for (let i = 0; i < low; i++) s += LIN[V[o + i]]; return (s / low) * P.scale; }) }));
  const grids = P.tiers.map((t) => ({ x0: t.x0, z0: t.z0, step: t.step, n: t.n, heights: Array.from({ length: t.n[1] }, (_, y) => layerHeight(t.map, y)) }));
  grids[0].tile = P.keys[0].fine.tiles.n;
  return { keys, anchor: order.indexOf(0), grids, sky: P.amb, light: P.light, scale: P.scale, bounce: P.bounce, mix: 0.55, tint: C.mean, chroma: { x0: C.x0, z0: C.z0, step: C.step, w: C.w, h: C.h } };
}

/**
 * Reads what every place needs of a split folder: the colour map and the coarse keys. The fine keys stay out;
 * T.tiles takes them tile by tile. get(file) resolves to an ArrayBuffer.
 */
export async function openSplit(P, get) {
  const order = keyOrder(P), t = P.tiers[1], size = t.n[0] * t.n[1] * t.n[2] * 6, C = P.chroma, cn = C.w * C.h;
  const T = { v: [null, new Uint8Array(size * order.length)], c: null, tiles: order.map(() => new Map()) };
  await Promise.all([
    get(C.file).then(inflate).then((b) => { undelta(b, 0, cn); undelta(b, cn, cn); T.c = b; }),
    ...order.map((ki, k) => get(P.keys[ki].coarse.vol.file).then(inflate).then((b) => T.v[1].set(undelta(b), k * size))),
  ]);
  return { J: describe(P, order, T.v[1], size), T };
}

/**
 * Reads a whole split folder. get(file) resolves to an ArrayBuffer. Returns { J, T }: J describes the keys in order
 * of the day, T holds per tier the luminance bytes [key][face][y][z][x] and the colour map.
 */
export async function loadSplit(P, get) {
  const order = keyOrder(P), files = new Map(), file = (f) => files.get(f) ?? files.set(f, get(f)).get(f);
  const [nx, ny, nz] = P.tiers[0].n, size = nx * ny * nz * 6, V = new Uint8Array(size * order.length), jobs = [openSplit(P, file)];
  order.forEach((ki, k) => {
    const I = P.keys[ki].fine.tiles, n = I.n, base = k * size;
    for (const [id, [off, len, f = I.file]] of Object.entries(I.at)) jobs.push(file(f).then((buf) => inflate(new Uint8Array(buf, off, len))).then((raw) => {
      const b = undelta(raw), [i, j] = id.split('_').map(Number), w = Math.min(n, nx - i * n);
      for (let l = 0; l < ny * 6; l++) for (let z = 0; z < n && j * n + z < nz; z++) V.set(b.subarray((l * n + z) * n, (l * n + z) * n + w), base + (l * nz + j * n + z) * nx + i * n);
    }));
  });
  const [{ J, T }] = await Promise.all(jobs);
  return { J, T: { v: [V, T.v[1]], c: T.c } };
}

/** The cells [x0, z0, x1, z1] (inclusive) of key grid G that block B of tier t reads. */
export function cellsOf(G, t, B) {
  const span = (at, o, count, n) => { const c = (k) => Math.min(n - 2, clamp((at + k * o) / G.step, 0, n - 1) | 0); return [c(0), c(count - 1) + 1]; };
  const [x0, x1] = span(t.x0 + B.x * t.step - G.x0, t.step, B.nx, G.n[0]), [z0, z1] = span(t.z0 + B.z * t.step - G.z0, t.step, B.nz, G.n[2]);
  return [x0, z0, x1, z1];
}

/** Ids of the fine key tiles that cover those cells. */
export function keyTiles(G, [x0, z0, x1, z1]) {
  const n = G.tile, out = [];
  for (let j = Math.floor(z0 / n); j <= Math.floor(z1 / n); j++) for (let i = Math.floor(x0 / n); i <= Math.floor(x1 / n); i++) out.push(`${i}_${j}`);
  return out;
}

export class Mixer {
  /** M: { scale, tiers, bounce }. T may be null: then only a global rescale. */
  constructor(J, M, T) {
    this.J = J; this.M = M; this.T = T; this.lamps = new Map();
    if (!T) return;
    this.K = M.bounce ?? J.bounce ?? null; this.baked = J.bounce ?? null;
    const sl = lum(...J.sky);
    this.skyHue = SKY_HUE.map((h) => { const c = h.map((v, i) => (v * J.sky[i]) / sl), l = lum(...c); return c.map((v) => v / l); });
    this.grids = J.grids.map((G, g) => ({ G, n: G.n[0] * G.n[1] * G.n[2] * 6, v: T.v[g], tiles: !g && T.tiles ? T.tiles : null }));
    this.slab = new Float32Array(0); this.row = new Float32Array(0);
  }

  set(P) { this.P = P; }

  /** Where fine positions fall on a grid axis. */
  static axis(count, at, o, step, n) {
    const i0 = new Int32Array(count), w = new Float32Array(count);
    for (let k = 0; k < count; k++) { const c = clamp((at + k * o) / step, 0, n - 1); i0[k] = Math.min(n - 2, c | 0); w[k] = c - i0[k]; }
    return { i0, w };
  }

  /** The part of key grid Q under block B, with its tint. */
  patch(Q, B) {
    const G = Q.G, t = this.M.tiers[B.tier], C = this.J.chroma, cn = C.w * C.h, c = this.T.c;
    const X = Mixer.axis(B.nx, t.x0 + B.x * t.step - G.x0, t.step, G.step, G.n[0]), Z = Mixer.axis(B.nz, t.z0 + B.z * t.step - G.z0, t.step, G.step, G.n[2]);
    const x0 = X.i0[0], z0 = Z.i0[0], w = X.i0[B.nx - 1] + 2 - x0, h = Z.i0[B.nz - 1] + 2 - z0, tint = new Float32Array(w * h * 3);
    for (let k = 0; k < B.nx; k++) X.i0[k] -= x0;
    for (let k = 0; k < B.nz; k++) Z.i0[k] -= z0;
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
      const fx = clamp((G.x0 + (x0 + x) * G.step - C.x0) / C.step, 0, C.w - 1), fz = clamp((G.z0 + (z0 + z) * G.step - C.z0) / C.step, 0, C.h - 1);
      const i = Math.min(C.w - 2, fx | 0), j = Math.min(C.h - 2, fz | 0), u = fx - i, v = fz - j;
      const at = (o) => { const q = o + j * C.w + i; return ((c[q] * (1 - u) + c[q + 1] * u) * (1 - v) + (c[q + C.w] * (1 - u) + c[q + C.w + 1] * u) * v) / 127.5; };
      const r = at(0), b = at(cn), o = (z * w + x) * 3;
      tint[o] = r; tint[o + 1] = Math.max(0, 1 - 0.2126 * r - 0.0722 * b) / 0.7152; tint[o + 2] = b;
    }
    return { X, Z, x0, z0, w, h, tint, keys: [] };
  }

  /** Gathers key k under a patch out of the resident tiles. */
  gather(Q, A, k) {
    const n = Q.G.tile, L = Q.G.n[1] * 6, { x0, z0, w, h } = A, out = new Uint8Array(w * h * L), held = Q.tiles[k];
    for (let j = Math.floor(z0 / n); j * n < z0 + h; j++) for (let i = Math.floor(x0 / n); i * n < x0 + w; i++) {
      const b = held.get(`${i}_${j}`);
      if (!b) continue;
      const xa = Math.max(x0, i * n), xb = Math.min(x0 + w, i * n + n), za = Math.max(z0, j * n), zb = Math.min(z0 + h, j * n + n);
      for (let l = 0; l < L; l++) for (let z = za; z < zb; z++) {
        const s = (l * n + z - j * n) * n + xa - i * n;
        out.set(b.subarray(s, s + xb - xa), (l * h + z - z0) * w + xa - x0);
      }
    }
    return (A.keys[k] = out);
  }

  /**
   * Relights one layer of one face of a block.
   * B: { tier, x, z, nx, nz, stride, src, at(face, y) } with (x, z) the block's first probe in its tier.
   */
  layer(B, f, y, out, dst = 0) {
    const P = this.P, t = this.M.tiers[B.tier], src = B.src, o0 = B.at(f, y), keep = 1 - P.away, inv = 1 / P.level, sc = this.M.scale, K = this.K, K0 = this.baked;
    const g0 = P.mean[0] * inv, g1 = P.mean[1] * inv, g2 = P.mean[2] * inv;
    const L = P.lamps > 0 ? this.lamps.get(B.id) : null, lk = L ? (P.lamps * inv * L.top) / (Math.PI * sc) : 0;
    const Q = this.grids?.[Math.min(B.tier, this.grids.length - 1)];
    let X, Z, R, row, T, cx = 0, H0 = 1, H1 = 1, H2 = 1;
    if (Q) {
      const G = Q.G, [gx, cy, cz] = G.n, A = B.patch ??= this.patch(Q, B);
      X = A.X; Z = A.Z; T = A.tint; cx = A.w;
      const hgt = layerHeight(t.map, y); let j = 0;
      while (j < cy - 2 && G.heights[j + 1] <= hgt) j++;
      const v = sat((hgt - G.heights[j]) / (G.heights[j + 1] - G.heights[j])), s = this.J.scale, w = P.t;
      let VH, VA, VB, h, a, b, col, stride;
      if (Q.tiles) {
        VH = A.keys[this.J.anchor] ?? this.gather(Q, A, this.J.anchor); VA = A.keys[P.a] ?? this.gather(Q, A, P.a); VB = A.keys[P.b] ?? this.gather(Q, A, P.b);
        col = cx * A.h; stride = cx; h = a = b = (f * cy + j) * col;
      } else {
        VH = VA = VB = Q.v; col = gx * cz; stride = gx;
        const o = (f * cy + j) * col + A.z0 * gx + A.x0;
        h = this.J.anchor * Q.n + o; a = P.a * Q.n + o; b = P.b * Q.n + o;
      }
      if (this.slab.length < cx * A.h * 2) { this.slab = new Float32Array(cx * A.h * 2); this.row = new Float32Array(cx * A.h * 2); }
      R = this.slab; row = this.row;
      for (let z = 0, q = 0; z < A.h; z++) for (let x = 0, c = z * stride; x < cx; x++, c++, q += 2) {
        const d = c + col;
        R[q] = (LIN[VH[h + c]] * (1 - v) + LIN[VH[h + d]] * v) * s;
        R[q + 1] = ((LIN[VA[a + c]] * (1 - w) + LIN[VB[b + c]] * w) * (1 - v) + (LIN[VA[a + d]] * (1 - w) + LIN[VB[b + d]] * w) * v) * s;
      }
      [H0, H1, H2] = this.skyHue[f];
    }
    const sn = P.snow[f], s0 = P.sky[0] * sn, s1 = P.sky[1] * sn, s2 = P.sky[2] * sn, lean = P.lean[f] - 1, down = inv / sc;
    const low = f === 2 ? P.low ?? 0 : 0, shut = (1 - LOW.shut) * low, open = (1 - LOW.open) * low, v0 = LOW.seen[0] * 255, vk = 1 / ((LOW.seen[1] - LOW.seen[0]) * 255);
    const k0 = P.key[0] * sn, k1 = P.key[1] * sn, k2 = P.key[2] * sn, kl = lum(k0, k1, k2);
    for (let z = 0; z < B.nz; z++) {
      let zc = 0;
      if (Q) {
        zc = Z.i0[z] * cx; const v = Z.w[z];
        for (let c = (zc + X.i0[0]) * 2, e = (zc + X.i0[B.nx - 1] + 2) * 2; c < e; c++) row[c] = R[c] + (R[c + cx * 2] - R[c]) * v;
      }
      let o = o0 + z * B.stride * 4, q = dst + z * B.nx * 4;
      for (let x = 0; x < B.nx; x++, o += 4, q += 4) {
        const e0 = LIN[src[o]], e1 = LIN[src[o + 1]], e2 = LIN[src[o + 2]];
        let r, g, b;
        if (Q) {
          const cell = zc + X.i0[x], i = cell * 2, u = X.w[x], ti = cell * 3;
          const E0 = e0 * sc, E1 = e1 * sc, E2 = e2 * sc, le = lum(E0, E1, E2);
          let hb = row[i] + (row[i + 2] - row[i]) * u, nb = row[i + 1] + (row[i + 3] - row[i + 1]) * u;
          if (!K0 && K) hb *= boost(K, Math.max(le - hb, 0), hb);
          // Sky is what the baked light holds beyond the baked bounce. Where bounce was most of it, the colour
          // left over is unreliable, so it leans on the usual colour of sky light on that face.
          const ls = Math.max(le - hb, le * LEAST), cut = le > 1e-6 ? 1 - ls / le : 0, trust = 1 - Math.min(1, cut * TRUST);
          const own = le > 1e-6 ? (ls / le) * trust : 0, usual = ls * (1 - trust);
          let w = 1 + lean * Math.min(1, (src[o + 3] / 255) * 2.5);
          if (low > 0) { const u2 = sat((src[o + 3] - v0) * vk); w *= 1 - (shut + (open - shut) * u2 * u2 * (3 - 2 * u2)); }
          r = (E0 * own + H0 * usual) * s0 * w; g = (E1 * own + H1 * usual) * s1 * w; b = (E2 * own + H2 * usual) * s2 * w;
          if (nb > 1e-7 && kl > 0) {
            // The stored boost belongs to the baked levels; apply it again for these.
            if (K) { nb = (K0 ? unboost(K0, ls, nb) : nb) * kl; nb *= boost(K, lum(r, g, b), nb); } else nb *= kl;
            const m = nb / kl;
            r += T[ti] * k0 * m; g += T[ti + 1] * k1 * m; b += T[ti + 2] * k2 * m;
          }
          r *= down; g *= down; b *= down;
        } else { r = e0 * g0; g = e1 * g1; b = e2 * g2; }
        if (L) { const l = ((y * B.nz + z) * B.nx + x) * 18 + f * 3; r += SQ[L.q[l]] * lk; g += SQ[L.q[l + 1]] * lk; b += SQ[L.q[l + 2]] * lk; }
        if (keep > 0) { r += (e0 * inv - r) * keep; g += (e1 * inv - g) * keep; b += (e2 * inv - b) * keep; }
        out[q] = enc(r); out[q + 1] = enc(g); out[q + 2] = enc(b); out[q + 3] = src[o + 3];
      }
    }
  }
}

/** A block of probes whose texels lie in `src` as [face][y][z][x]. */
export function block(id, tier, x, z, nx, ny, nz, src, stride = nx, rows = nz, first = 0) {
  return { id, tier, x, z, nx, ny, nz, src, stride, at: (f, y) => first + (f * ny + y) * rows * stride * 4 };
}

/** The grid handed to a lamp source for block B. */
export function gridOf(M, B) {
  const t = M.tiers[B.tier], x0 = t.x0 + B.x * t.step, z0 = t.z0 + B.z * t.step;
  return { x0, z0, step: t.step, nx: B.nx, ny: B.ny, nz: B.nz, y: (i, j, k) => baseAt(t, x0 + i * t.step, z0 + k * t.step) + layerHeight(t.map, j) };
}

const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);

/** Runs passes over a set of blocks, handing back layers. Used in the worker and, without one, on the page. */
export class Pass {
  constructor(J, M, terms) { this.X = new Mixer(J, M, terms); this.blocks = new Map(); }
  add(b) { const B = block(b.id, b.tier, b.x, b.z, b.nx, b.ny, b.nz, typeof b.src === 'string' ? this.blocks.get(b.src).src : b.src, b.stride, b.rows, b.first); B.gen = b.gen; this.blocks.set(b.id, B); }
  drop(id) { this.blocks.delete(id); this.X.lamps.delete(id); }
  lamp(id, data) {
    if (!data) { this.X.lamps.delete(id); return; }
    let top = 1e-4; for (let i = 0; i < data.length; i++) if (data[i] > top) top = data[i];
    const q = new Uint8Array(data.length); for (let i = 0; i < data.length; i++) q[i] = Math.round(Math.sqrt(Math.max(0, data[i]) / top) * 255);
    this.X.lamps.set(id, { q, top });
  }
  /** Every layer of block `id`, [face][y][z][x]. */
  whole(P, id) {
    const B = this.blocks.get(id), n = B.nx * B.nz * 4, out = new Uint8Array(n * B.ny * 6);
    if (P) this.X.set(P);
    for (let f = 0, o = 0; f < 6; f++) for (let y = 0; y < B.ny; y++, o += n) {
      if (P) this.X.layer(B, f, y, out, o);
      else for (let z = 0; z < B.nz; z++) { const s = B.at(f, y) + z * B.stride * 4; out.set(B.src.subarray(s, s + B.nx * 4), o + z * B.nx * 4); }
    }
    return out;
  }
  /** Yields { id, gen, f, y, b } for every layer of the named blocks, low layers first. */
  *run(P, ids) {
    if (P) this.X.set(P);
    const list = (ids ?? [...this.blocks.keys()]).map((i) => this.blocks.get(i)).filter(Boolean).sort((a, b) => a.tier - b.tier);
    for (const tier of [...new Set(list.map((b) => b.tier))]) {
      const mine = list.filter((b) => b.tier === tier);
      for (let y = 0; y < mine[0].ny; y++) for (const B of mine) for (let f = 0; f < 6; f++) {
        const b = new Uint8Array(B.nx * B.nz * 4);
        if (P === null) for (let z = 0; z < B.nz; z++) { const o = B.at(f, y) + z * B.stride * 4; b.set(B.src.subarray(o, o + B.nx * 4), z * B.nx * 4); }
        else this.X.layer(B, f, y, b);
        yield { id: B.id, gen: B.gen, f, y, b };
      }
    }
  }
}
