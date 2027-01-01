// Height of the ground that has been loaded around landmarks and facades, so that they know which of their faces lie
// low. Each square keeps the highest height of the first piece that reaches it. The decode worker samples the
// pieces, and squares already known are skipped.

const CELL = 8, NEAR = 200, NONE = -32768, SAMPLES = 12, BLOCK = 8;
const clamp = (v) => (v < NONE + 1 ? NONE + 1 : v > 32767 ? 32767 : v);

/** The bounds of the 8 m squares under `piece`, then [i, j, y] of those under the faces whose material `of` marks. */
export function groundSamples(piece, of, matBase = 0) {
  const { buf, cluster: K } = piece;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12), sf = new Float32Array(buf, K.off, K.count * 12);
  const sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16), vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8);
  const runs = piece.runs?.[0] === K.count ? piece.runs : null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let o = 0; o < su.length; o += 12) {
    if (su[o + 7] !== 0 || su[o + 5] < 3) continue;
    const s = sf[o + 3];
    x0 = Math.min(x0, sf[o] - s); x1 = Math.max(x1, sf[o] + s); z0 = Math.min(z0, sf[o + 2] - s); z1 = Math.max(z1, sf[o + 2] + s);
  }
  if (!(x1 >= x0 && z1 >= z0)) return new Float32Array(0);
  const ox = Math.max(-2000, Math.floor(x0 / CELL)), oz = Math.max(-2000, Math.floor(z0 / CELL));
  const w = Math.min(2000, Math.floor(x1 / CELL)) - ox + 1, d = Math.min(2000, Math.floor(z1 / CELL)) - oz + 1;
  if (w <= 0 || d <= 0) return new Float32Array(0);
  const h = new Float32Array(w * d).fill(-Infinity);
  let n = 0;
  const put = (i, j, y) => {
    if (i < 0 || j < 0 || i >= w || j >= d) return;
    const k = j * w + i;
    if (h[k] === -Infinity) n++;
    if (y > h[k]) h[k] = y;
  };
  for (let c = 0; c < K.count; c++) {
    const o = c * 12, m = su[o + 5];
    if (su[o + 7] !== 0 || m < 3) continue;
    const f = su[o + 4], b = su[o + 6], s = sf[o + 3];
    let from = f, to = f + m - 2;
    if (runs) {
      let r = runs[c + 1];
      const end = runs[c + 2];
      while (r < end && !of[matBase + runs[r]]) r += 2;
      if (r >= end) continue;
      from = runs[r + 1];
      let l = end - 2;
      while (l > r && !of[matBase + runs[l]]) l -= 2;
      if (l + 2 < end) to = Math.min(to, runs[l + 3]);
    }
    const most = Math.max(SAMPLES, 8 * (s / CELL + 1) ** 2);
    const step = 3 * Math.max(1, Math.floor((to - from) / 3 / most));
    for (let i = from; i < to; i += step) {
      const a = b + si[i];
      if (!of[matBase + sv[a * 16 + 14]]) continue;
      const p = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
      const ax = vf[p], ay = vf[p + 1], az = vf[p + 2], bx = vf[q], by = vf[q + 1], bz = vf[q + 2], cx = vf[r], cy = vf[r + 1], cz = vf[r + 2];
      const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az, det = ux * vz - vx * uz;
      if (det > -1e-6) continue;
      put(Math.floor((ax + bx + cx) / 3 / CELL) - ox, Math.floor((az + bz + cz) / 3 / CELL) - oz, (ay + by + cy) / 3);
      if (det > -CELL * CELL) continue;
      const inv = 1 / det, uy = by - ay, vy = cy - ay;
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - CELL / 2) / CELL) - oz), j1 = Math.min(d - 1, Math.floor((Math.max(az, bz, cz) - CELL / 2) / CELL) - oz);
      for (let j = j0; j <= j1; j++) {
        const mz = (j + oz) * CELL + CELL / 2;
        let lo = Infinity, hi = -Infinity;
        if ((az <= mz) !== (bz <= mz)) { const x = ax + (mz - az) / (bz - az) * ux; lo = x; hi = x; }
        if ((bz <= mz) !== (cz <= mz)) { const x = bx + (mz - bz) / (cz - bz) * (cx - bx); if (x < lo) lo = x; if (x > hi) hi = x; }
        if ((cz <= mz) !== (az <= mz)) { const x = cx + (mz - cz) / (az - cz) * (ax - cx); if (x < lo) lo = x; if (x > hi) hi = x; }
        if (lo > hi) continue;
        const z = mz - az, i1 = Math.min(w - 1, Math.floor((hi - CELL / 2) / CELL + 1e-3) - ox);
        for (let k = Math.max(0, Math.ceil((lo - CELL / 2) / CELL - 1e-3) - ox); k <= i1; k++) {
          const x = (k + ox) * CELL + CELL / 2 - ax;
          put(k, j, ay + ((x * vz - vx * z) * uy + (ux * z - x * uz) * vy) * inv);
        }
      }
    }
  }
  const out = new Float32Array(n * 3 + 4);
  out[0] = ox; out[1] = oz; out[2] = ox + w - 1; out[3] = oz + d - 1;
  for (let k = 0, t = 4; k < h.length; k++) {
    if (h[k] === -Infinity) continue;
    out[t++] = ox + (k % w); out[t++] = oz + Math.floor(k / w); out[t++] = h[k];
  }
  return out;
}

const tileOf = (i, j) => ((i >> 3) + 2048) * 4096 + (j >> 3) + 2048;

/** `spots` are [x, z] of the landmarks, or [x, z, reach] of other cells. Without them every square is kept. */
export function groundHeights(spots = null) {
  const tiles = new Map(), kept = spots && new Set();
  for (const [x, z, r = NEAR] of spots ?? []) {
    for (let j = Math.floor((z - r) / CELL) >> 3; j <= Math.floor((z + r) / CELL) >> 3; j++) for (let i = Math.floor((x - r) / CELL) >> 3; i <= Math.floor((x + r) / CELL) >> 3; i++) kept.add(tileOf(i * BLOCK, j * BLOCK));
  }
  let last = -1, tile = null;
  const at = (i, j) => {
    const k = tileOf(i, j);
    if (k !== last) { last = k; tile = tiles.get(k) ?? null; }
    return tile;
  };
  const cell = (i, j) => {
    const t = at(i, j);
    if (!t) return NaN;
    const v = t.h[(j & 7) * BLOCK + (i & 7)];
    return v === NONE ? NaN : v / 100;
  };
  const fill = (s) => {
    if (s.length < 4) return;
    let open = false;
    for (let j = s[1] >> 3; j <= s[3] >> 3 && !open; j++) for (let i = s[0] >> 3; i <= s[2] >> 3; i++) {
      const k = tileOf(i * BLOCK, j * BLOCK);
      if ((!kept || kept.has(k)) && (tiles.get(k)?.n ?? 0) < BLOCK * BLOCK) { open = true; break; }
    }
    if (!open) return;
    for (let q = 4; q < s.length; q += 3) {
      const i = s[q], j = s[q + 1], y = s[q + 2];
      let t = at(i, j);
      if (!t) {
        if (kept && !kept.has(last)) continue;
        t = tile = { h: new Int16Array(BLOCK * BLOCK).fill(NONE), n: 0, top: -Infinity };
        tiles.set(last, t);
      }
      const k = (j & 7) * BLOCK + (i & 7);
      if (t.h[k] !== NONE) continue;
      t.h[k] = clamp(Math.round(y * 100));
      t.n++;
      if (y > t.top) t.top = y;
    }
  };
  let sampled = null;
  return {
    fill,
    /** The samples of the next piece. */
    next(s) { sampled = s ?? null; },
    /** Notes the faces of `piece` whose material `of` marks. */
    add(piece, matBase, of) { fill(sampled ?? groundSamples(piece, of, matBase)); sampled = null; },
    /** Height at x, z, or NaN where no ground was loaded. Under a building the ground beside it counts. */
    at(x, z) {
      const i = Math.floor(x / CELL), j = Math.floor(z / CELL), v = cell(i, j);
      if (v === v) return v;
      for (let k = 1; k <= 2; k++) for (let s = 0; s < 4; s++) {
        const u = cell(i + (s === 0 ? k : s === 1 ? -k : 0), j + (s === 2 ? k : s === 3 ? -k : 0));
        if (u === u) return u;
      }
      return NaN;
    },
    /** Highest ground around x, z within r, or Infinity where some of it is unknown. */
    over(x, z, r) {
      let y = -Infinity;
      for (let j = Math.floor((z - r) / CELL) >> 3; j <= Math.floor((z + r) / CELL) >> 3; j++) for (let i = Math.floor((x - r) / CELL) >> 3; i <= Math.floor((x + r) / CELL) >> 3; i++) {
        const t = tiles.get(tileOf(i * BLOCK, j * BLOCK));
        if (!t || t.n < BLOCK * BLOCK) return Infinity;
        if (t.top > y) y = t.top;
      }
      return y;
    },
    get bytes() { return tiles.size * BLOCK * BLOCK * 2; },
  };
}

/** Lowest vertex of `piece` around each 8 m square, for pieces that load before the ground. */
export function localFeet(piece) {
  const { buf, cluster: K } = piece;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
  const vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8), low = new Map();
  const key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (let o = 0; o < su.length; o += 12) {
    if (su[o + 7] !== 0) continue;
    const f = su[o + 4], e = f + su[o + 5], b = su[o + 6];
    for (let i = f; i < e; i++) {
      const a = (b + si[i]) * 8, k = key(Math.floor(vf[a] / CELL), Math.floor(vf[a + 2] / CELL)), y = vf[a + 1];
      if (!(low.get(k) <= y)) low.set(k, y);
    }
  }
  const out = new Float32Array(low.size * 3);
  let t = 0;
  for (const [k, y] of low) { out[t++] = Math.floor(k / 8192) - 4096; out[t++] = (k % 8192) - 4096; out[t++] = y; }
  return out;
}

/** Height of the lowest vertex of `feet` within one square of x, z. */
export function feetAt(feet) {
  const key = (i, j) => (i + 4096) * 8192 + j + 4096, low = new Map(), near = new Map();
  for (let t = 0; t < feet.length; t += 3) low.set(key(feet[t], feet[t + 1]), feet[t + 2]);
  return (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = key(i, j);
    let y = near.get(k);
    if (y !== undefined) return y;
    y = Infinity;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const w = low.get(key(i + u, j + v)); if (w < y) y = w; }
    if (y === Infinity) y = NaN;
    near.set(k, y);
    return y;
  };
}
