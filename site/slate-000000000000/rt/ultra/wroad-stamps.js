// Indexes road stamps one 32 m block at a time, when the block comes into reach, in place of all of them at boot.
// Gives road-stream.js's windowed() the same cells and rows that indexing everything up front would.

const BLOCK = 16; // cells per block side, as in road-stream.js
const ext = (src, o) => { const c = src[o + 2], s = src[o + 3], w = Math.abs(0.5 / src[o + 4]), h = 0.5 / src[o + 5]; return [Math.abs(c) * w + Math.abs(s) * h, Math.abs(s) * w + Math.abs(c) * h]; };

/** Buckets each stamp into the blocks its bounds touch: ids[first[k] .. first[k + 1]] belong to block k. */
function bucket(src, n, x0, z0, size, bw, bh) {
  const each = (f) => {
    for (let i = 0; i < n; i++) {
      const o = i * 10, [ex, ez] = ext(src, o), x = src[o] - x0, z = src[o + 1] - z0;
      if (!(ex < 1e3 && ez < 1e3)) continue;
      const i0 = Math.max(0, Math.floor((x - ex) / size)), i1 = Math.min(bw - 1, Math.floor((x + ex) / size));
      const j0 = Math.max(0, Math.floor((z - ez) / size)), j1 = Math.min(bh - 1, Math.floor((z + ez) / size));
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) f(j * bw + q, i);
    }
  };
  const first = new Uint32Array(bw * bh + 1);
  each((k) => { first[k + 1]++; });
  for (let k = 0; k < bw * bh; k++) first[k + 1] += first[k];
  const ids = new Uint32Array(first[bw * bh]), fill = first.slice(0, bw * bh);
  each((k, i) => { ids[fill[k]++] = i; });
  return [first, ids];
}

/** Returns { rows, blocks } for windowed(). `blocks` maps "i_j" to that block's cells, built when asked. */
export function lazyStamps(plan, P, S, { grid, gw, gh, RANK, ORDER }) {
  const { x0, z0 } = P.field, n = P.stamps ?? 0, base = (P.stampAt ?? 0) * 4, size = BLOCK * grid;
  const bw = Math.ceil(gw / BLOCK), bh = Math.ceil(gh / BLOCK), { cell: S0, pad, size: atlas } = S;
  // Only the ten values each stamp uses are kept; the rows the shader reads are worked out per block.
  const src = new Float32Array(n * 10);
  for (let i = 0; i < n; i++) for (let c = 0; c < 10; c++) src[i * 10 + c] = plan[base + i * 12 + c];
  const [first, ids] = bucket(src, n, x0, z0, size, bw, bh);
  const one = new Float32Array(12);
  const rows = {
    subarray(a) {
      const o = (a / 12) * 10, x = src[o], z = src[o + 1], c = src[o + 2], s = src[o + 3], iu = src[o + 4], iv = src[o + 5], cell = src[o + 8], r = Math.floor(cell / 4);
      one.set([x, z, c * iu, s * iu, -s * iv, c * iv, src[o + 6], 0, ((cell - r * 4) * S0 + pad) / atlas, (r * S0 + pad) / atlas, 0.5 * Math.log2(Math.abs(iu * iv)), src[o + 7] * 8 + src[o + 9]]);
      return one;
    },
  };
  const build = (bi, bj, list) => {
    const cells = new Map(), q0 = bi * BLOCK, r0 = bj * BLOCK, q1 = Math.min(gw, q0 + BLOCK) - 1, r1 = Math.min(gh, r0 + BLOCK) - 1;
    for (const i of list) {
      const o = i * 10, x = src[o], z = src[o + 1], c = src[o + 2], s = src[o + 3], str = src[o + 6], kind = src[o + 7];
      const w = Math.abs(0.5 / src[o + 4]), h = 0.5 / src[o + 5], [ex, ez] = ext(src, o), r = (grid / 2) * (Math.abs(c) + Math.abs(s));
      const ja = Math.max(r0, Math.floor((z - ez - z0) / grid)), jb = Math.min(r1, Math.floor((z + ez - z0) / grid));
      const qa = Math.max(q0, Math.floor((x - ex - x0) / grid)), qb = Math.min(q1, Math.floor((x + ex - x0) / grid));
      for (let j = ja; j <= jb; j++) for (let q = qa; q <= qb; q++) {
        const dx = x0 + (q + 0.5) * grid - x, dz = z0 + (j + 0.5) * grid - z;
        if (Math.abs(dx * c + dz * s) > w + r || Math.abs(dz * c - dx * s) > h + r) continue;
        const key = (j - r0) * BLOCK + q - q0; let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push([i, RANK[kind] + str * 0.5, ORDER[kind]]);
      }
    }
    const out = [];
    for (const [key, l] of cells) {
      if (l.length > 4) l.sort((a, b) => b[1] - a[1]).length = 4;
      out.push([key % BLOCK, Math.floor(key / BLOCK), l.sort((a, b) => a[2] - b[2]).map((e) => e[0])]);
    }
    return out;
  };
  const at = (k) => { const [i, j] = k.split('_').map(Number); return [i, j, i >= 0 && j >= 0 && i < bw && j < bh ? j * bw + i : -1]; };
  const any = (b) => b >= 0 && first[b + 1] > first[b];
  const bytes = src.byteLength + first.byteLength + ids.byteLength;
  return { rows, bytes, blocks: { has: (k) => any(at(k)[2]), get: (k) => { const [i, j, b] = at(k); return any(b) ? build(i, j, ids.subarray(first[b], first[b + 1])) : undefined; } } };
}
