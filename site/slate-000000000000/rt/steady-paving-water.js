// Water over the ground. Ballast, gravel and slabs under it keep their depth, so that they stay hidden.

const CELL = 8, EDGE = 0.01, SHALLOW = 0.02, DEEP = 3;
const key = (i, j) => (i + 8192) * 16384 + j + 8192;

export const isWater = (m) => /^water\./.test(m?.name ?? '');

/** The triangles of `piece` whose material `of` marks, nine numbers each. */
export function waterTris(piece, of, matBase = 0) {
  const { buf, cluster: K } = piece;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
  const sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16), vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8);
  const runs = piece.runs?.[0] === K.count ? piece.runs : null, out = [];
  for (let c = 0; c < K.count; c++) {
    const o = c * 12, f = su[o + 4], e = f + su[o + 5] - 2, b = su[o + 6];
    if ((su[o + 7] & 3) === 3 || su[o + 5] < 3) continue;
    if (runs) {
      let r = runs[c + 1];
      const end = runs[c + 2];
      while (r < end && !of[matBase + runs[r]]) r += 2;
      if (r >= end) continue;
    }
    for (let i = f; i < e; i += 3) {
      const a = b + si[i];
      if (!of[matBase + sv[a * 16 + 14]]) continue;
      const p = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
      if (Math.abs((vf[q] - vf[p]) * (vf[r + 2] - vf[p + 2]) - (vf[r] - vf[p]) * (vf[q + 2] - vf[p + 2])) < 1e-6) continue;
      out.push(vf[p], vf[p + 1], vf[p + 2], vf[q], vf[q + 1], vf[q + 2], vf[r], vf[r + 1], vf[r + 2]);
    }
  }
  return Float32Array.from(out);
}

/** Water of the loaded ground, in 8 m squares. */
export function waterMap() {
  const cells = new Map(), seen = new Set();
  let tris = new Float32Array(9 * 256), n = 0, links = 0;
  const covers = (x, y, z) => {
    const c = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return false;
    for (let k = 0; k < c.l.length; k++) {
      const o = c.l[k], ax = tris[o], az = tris[o + 2], ux = tris[o + 3] - ax, uz = tris[o + 5] - az, vx = tris[o + 6] - ax, vz = tris[o + 8] - az, d = ux * vz - vx * uz;
      const u = ((x - ax) * vz - vx * (z - az)) / d, v = (ux * (z - az) - (x - ax) * uz) / d;
      if (u < -EDGE || v < -EDGE || u + v > 1 + EDGE) continue;
      const h = tris[o + 1] + u * (tris[o + 4] - tris[o + 1]) + v * (tris[o + 7] - tris[o + 1]) - y;
      if (h >= -SHALLOW && h < DEEP) return true;
    }
    return false;
  };
  return {
    /** A lower `rank` wins over a higher one. */
    add(t, rank = 0) {
      if (!t.length) return;
      const id = `${t.length}:${t[0]}:${t[1]}:${t[2]}:${t[t.length - 3]}:${t[t.length - 1]}`;
      if (seen.has(id)) return;
      seen.add(id);
      if (n + t.length > tris.length) { const x = new Float32Array(Math.max(n + t.length, tris.length * 2)); x.set(tris.subarray(0, n)); tris = x; }
      const from = n;
      tris.set(t, n);
      n += t.length;
      for (let o = from; o < n; o += 9) {
        const i0 = Math.floor(Math.min(tris[o], tris[o + 3], tris[o + 6]) / CELL), i1 = Math.floor(Math.max(tris[o], tris[o + 3], tris[o + 6]) / CELL);
        const j0 = Math.floor(Math.min(tris[o + 2], tris[o + 5], tris[o + 8]) / CELL), j1 = Math.floor(Math.max(tris[o + 2], tris[o + 5], tris[o + 8]) / CELL);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = key(i, j);
          let c = cells.get(k);
          if (!c) cells.set(k, (c = { rank, l: [] }));
          if (rank > c.rank) continue;
          if (rank < c.rank) { links -= c.l.length; c.rank = rank; c.l = []; }
          c.l.push(o);
          links++;
        }
      }
    },
    /** Whether water may lie around x, z within r. */
    near(x, z, r) {
      if (!cells.size) return false;
      const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (cells.has(key(i, j))) return true;
      return false;
    },
    /** Whether the triangle at `p`, `q`, `r` of `vf` lies under water. */
    over(vf, p, q, r) {
      const x = (vf[p] + vf[q] + vf[r]) / 3, y = (vf[p + 1] + vf[q + 1] + vf[r + 1]) / 3, z = (vf[p + 2] + vf[q + 2] + vf[r + 2]) / 3;
      if (covers(x, y, z)) return true;
      for (let k = 0; k < 3; k++) {
        const a = k === 0 ? p : k === 1 ? q : r, b = k === 0 ? q : k === 1 ? r : p;
        if (covers(x + (vf[a] - x) * 0.8, y + (vf[a + 1] - y) * 0.8, z + (vf[a + 2] - z) * 0.8)) return true;
        if (covers((vf[a] + vf[b] + x) / 3, (vf[a + 1] + vf[b + 1] + y) / 3, (vf[a + 2] + vf[b + 2] + z) / 3)) return true;
      }
      const ax = vf[p], az = vf[p + 2], ux = vf[q] - ax, uz = vf[q + 2] - az, vx = vf[r] - ax, vz = vf[r + 2] - az, d = ux * vz - vx * uz;
      if (Math.abs(d) < 1e-6) return false;
      const i0 = Math.floor((ax + Math.min(0, ux, vx)) / CELL), i1 = Math.floor((ax + Math.max(0, ux, vx)) / CELL);
      const j0 = Math.floor((az + Math.min(0, uz, vz)) / CELL), j1 = Math.floor((az + Math.max(0, uz, vz)) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = cells.get(key(i, j));
        if (!c) continue;
        for (let k = 0; k < c.l.length; k++) for (let e = 0; e < 9; e += 3) {
          const o = c.l[k] + e, u = ((tris[o] - ax) * vz - vx * (tris[o + 2] - az)) / d, v = (ux * (tris[o + 2] - az) - (tris[o] - ax) * uz) / d;
          if (u <= EDGE || v <= EDGE || u + v >= 1 - EDGE) continue;
          const h = tris[o + 1] - vf[p + 1] - u * (vf[q + 1] - vf[p + 1]) - v * (vf[r + 1] - vf[p + 1]);
          if (h >= -SHALLOW && h < DEEP) return true;
        }
      }
      return false;
    },
    get bytes() { return tris.byteLength + links * 8; },
  };
}
