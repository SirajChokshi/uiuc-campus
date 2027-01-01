// Tile format of the shelter and ground map (cover.json version 2), shared by bake/r-wet-gen.mjs and r-wet-cover.js.
// A tile is deflate-raw over:
//   lattice: (lat+1)^2 heights in 1/20 m, as zigzag varints of the error of a planar guess
//   planes, in the order of `format.f`, each: u8 mode (0 one value follows, 1 bytes follow, 2 bytes less the guess
//   from left and above), then the bytes. A plane of `f` metres a cell holds (n/f)^2 cells.
//   `roof` marks where solid cover stands and `solid` how high, `dense` how thick crowns are and `crown` how high.

export const KIND = { unknown: 0, road: 1, paved: 2, grass: 3, crop: 4, gravel: 5, soil: 6, woods: 7, water: 8 };
export const KINDS = Object.keys(KIND);

export const V2 = {
  n: 128, lat: 16, gq: 20,
  /** Metres a cell of each plane. */
  f: { roof: 1, solid: 2, dense: 2, crown: 4, kind: 1, low: 2 },
  /** Steps of `low` over 0..1. */
  lows: 8,
  /** Steps of crown density. */
  dens: 3,
};
export const PLANES = Object.keys(V2.f);

/** Metres above ground of solid cover code c (0 none): 1 m steps to 16 m, 2 m to 48 m, then 4 m. */
export const solidOf = (c) => (c <= 16 ? c : c <= 32 ? 16 + (c - 16) * 2 : 48 + (c - 32) * 4);
export const solidCode = (t) => (t <= 16 ? Math.max(2, Math.round(t)) : t <= 48 ? 16 + Math.round((t - 16) / 2) : Math.min(255, 32 + Math.round((t - 48) / 4)));
/** Metres above ground of crown code c: 3 m steps. */
export const crownOf = (c) => c * 3;
export const crownCode = (t) => Math.min(11, Math.max(1, Math.round(t / 3)));

const guess = (a, i, w) => {
  const x = i % w;
  if (i < w) return x ? a[i - 1] : 0;
  if (!x) return a[i - w];
  const l = a[i - 1], u = a[i - w], d = a[i - w - 1];
  return Math.max(Math.min(l, u), Math.min(Math.max(l, u), l + u - d));
};

/** Decodes one inflated tile. Returns { g, planes: { name: Uint8Array } }. */
export function decodeTile(b, F = V2) {
  const side = F.lat + 1, q = new Int32Array(side * side), g = new Float32Array(side * side);
  let at = 0;
  for (let i = 0; i < q.length; i++) {
    let v = 0, s = 0, c;
    do { c = b[at++]; v |= (c & 127) << s; s += 7; } while (c & 128);
    q[i] = guess(q, i, side) + ((v >>> 1) ^ -(v & 1));
    g[i] = q[i] / F.gq;
  }
  const planes = {};
  for (const k of Object.keys(F.f)) {
    const w = F.n / F.f[k], a = new Uint8Array(w * w), mode = b[at++];
    if (mode === 0) a.fill(b[at++]);
    else if (mode === 1) { a.set(b.subarray(at, at + a.length)); at += a.length; }
    else { for (let i = 0; i < a.length; i++) a[i] = (b[at + i] + guess(a, i, w)) & 255; at += a.length; }
    planes[k] = a;
  }
  return { g, planes };
}

/** Lattice bytes and, per plane, the candidate encodings. The baker keeps the smallest. */
export function encodeLattice(g, F = V2) {
  const side = F.lat + 1, q = Int32Array.from(g, (v) => Math.round(v * F.gq)), out = [];
  for (let i = 0; i < q.length; i++) {
    const e = q[i] - guess(q, i, side);
    let v = ((e << 1) ^ (e >> 31)) >>> 0;
    while (v > 127) { out.push((v & 127) | 128); v >>>= 7; }
    out.push(v);
  }
  return Uint8Array.from(out);
}
export function encodePlane(a, w) {
  if (a.every((v) => v === a[0])) return [Uint8Array.of(0, a[0])];
  const raw = new Uint8Array(a.length + 1), res = new Uint8Array(a.length + 1);
  raw[0] = 1; raw.set(a, 1); res[0] = 2;
  for (let i = 0; i < a.length; i++) res[i + 1] = (a[i] - guess(a, i, w)) & 255;
  return [raw, res];
}
